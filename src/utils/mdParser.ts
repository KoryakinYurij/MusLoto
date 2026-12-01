export interface ParsedMdSong {
  lineNumber: number;
  raw: string;
  n: number;
  artist: string;
  title: string;
  cue: number;
}

export interface UnparsedMdLine {
  lineNumber: number;
  raw: string;
  reason: string;
}

export interface MdParseReport {
  parsed: ParsedMdSong[];
  unparsed: UnparsedMdLine[];
  duplicates: number[];
}

export interface GainClampResult {
  gainDb: number;
  peakLimited: boolean;
  expectedTruePeak: number;
}

/**
 * Parse a time token like "72", "72.5", "1:12", "01:12.5", "72s", "72с" into seconds.
 */
export function parseCueTime(token: string): number | null {
  const cleaned = token
    .trim()
    .replace(/^[\(\[\-—–:|]+/, '')
    .replace(/[\)\].,;]+$/, '')
    .replace(/(?:sec|сек|s|с)$/i, '')
    .trim();

  if (!cleaned) return null;

  // MM:SS(.ms) or HH:MM:SS(.ms)
  if (/^\d{1,2}:\d{2}(?:\.\d+)?$/.test(cleaned)) {
    const [mStr, sStr] = cleaned.split(':');
    const minutes = Number(mStr);
    const seconds = Number(sStr);
    if (!Number.isFinite(minutes) || !Number.isFinite(seconds) || seconds >= 60) {
      return null;
    }
    return Math.round((minutes * 60 + seconds) * 100) / 100;
  }

  if (/^\d+(?:[.,]\d+)?$/.test(cleaned)) {
    const val = Number(cleaned.replace(',', '.'));
    if (!Number.isFinite(val) || val < 0 || val > 7200) return null;
    return Math.round(val * 100) / 100;
  }

  return null;
}

/**
 * Tolerant parser for customer MD cue sheet.
 * Every non-empty non-heading line is either parsed or explicitly reported in `unparsed`.
 */
export function parseMdCueSheet(markdown: string): MdParseReport {
  const lines = markdown.split(/\r?\n/);
  const parsed: ParsedMdSong[] = [];
  const unparsed: UnparsedMdLine[] = [];
  const seenNumbers = new Set<number>();
  const duplicates = new Set<number>();

  let sequentialCounter = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();

    // Skip blank lines, markdown headers, horizontal rules, table divider rows
    if (
      !trimmed ||
      /^#{1,6}\s/.test(trimmed) ||
      /^[-*_]{3,}$/.test(trimmed) ||
      /^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed)
    ) {
      continue;
    }

    // Handle markdown table rows: | 47 | Кино — Перемен | 51 | or | 47 | Кино | Перемен | 0:51 |
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const cells = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim())
        .filter((c) => c.length > 0);

      // Skip table header rows like | № | Песня | Старт |
      if (cells.length >= 2 && /^(?:№|#|номер|num)/i.test(cells[0])) {
        continue;
      }

      if (cells.length >= 2) {
        const cue = parseCueTime(cells[cells.length - 1]);
        if (cue === null) {
          unparsed.push({ lineNumber, raw, reason: 'Не найдена секунда старта в последнем столбце таблицы' });
          continue;
        }
        let n: number | null = null;
        let startIdx = 0;
        if (/^\d{1,3}$/.test(cells[0])) {
          n = Number(cells[0]);
          startIdx = 1;
        } else {
          sequentialCounter++;
          n = sequentialCounter;
        }

        const middle = cells.slice(startIdx, cells.length - 1);
        const { artist, title } = splitArtistTitle(middle.join(' — '));
        if (!title) {
          unparsed.push({ lineNumber, raw, reason: 'Пустое название песни' });
          continue;
        }
        if (n < 1 || n > 90) {
          unparsed.push({ lineNumber, raw, reason: `Номер ${n} вне диапазона 1–90` });
          continue;
        }
        if (seenNumbers.has(n)) duplicates.add(n);
        seenNumbers.add(n);
        parsed.push({ lineNumber, raw, n, artist, title, cue });
        continue;
      }
    }

    // Strip leading markdown list marker (- , * , + )
    let body = trimmed.replace(/^[-*+]\s+/, '').trim();

    // Extract optional leading track number: "47. ", "47) ", "#47 ", "№47 "
    let explicitNumber: number | null = null;
    const leadNumMatch = body.match(/^(?:[№#]\s*)?(\d{1,3})(?:[.)]\s+|\s+[-—–]\s+|\s+)/);
    if (leadNumMatch) {
      const candidate = Number(leadNumMatch[1]);
      // Only treat as barrel number if remainder still has text + cue
      const remainder = body.slice(leadNumMatch[0].length).trim();
      if (remainder.length > 0) {
        explicitNumber = candidate;
        body = remainder;
      }
    }

    // Extract cue time from the end of the line (supports "... 72", "... 72.5", "... 1:12", "... (1:12)", "... — 72с")
    const endCueMatch = body.match(/(?:[\s—–\-:|(\[]+)(\d{1,2}:\d{2}(?:\.\d+)?|\d+(?:[.,]\d+)?)\s*(?:sec|сек|s|с)?\s*[\)\]]*\s*$/i);
    if (!endCueMatch) {
      unparsed.push({ lineNumber, raw, reason: 'В конце строки не найдено время старта (сек или мм:сс)' });
      continue;
    }

    const cue = parseCueTime(endCueMatch[1]);
    if (cue === null) {
      unparsed.push({ lineNumber, raw, reason: `Некорректное значение времени старта: "${endCueMatch[1]}"` });
      continue;
    }

    const titlePart = body
      .slice(0, body.length - endCueMatch[0].length)
      .replace(/[\s—–\-:|]+$/, '')
      .trim();

    if (!titlePart) {
      unparsed.push({ lineNumber, raw, reason: 'Не найдено название песни перед временем старта' });
      continue;
    }

    let n: number;
    if (explicitNumber !== null) {
      n = explicitNumber;
    } else {
      sequentialCounter++;
      n = sequentialCounter;
    }

    if (n < 1 || n > 90) {
      unparsed.push({ lineNumber, raw, reason: `Номер ${n} вне диапазона 1–90` });
      continue;
    }

    const { artist, title } = splitArtistTitle(titlePart);
    if (seenNumbers.has(n)) duplicates.add(n);
    seenNumbers.add(n);

    parsed.push({
      lineNumber,
      raw,
      n,
      artist,
      title,
      cue,
    });
  }

  return {
    parsed,
    unparsed,
    duplicates: Array.from(duplicates).sort((a, b) => a - b),
  };
}

export function splitArtistTitle(rawTitle: string): { artist: string; title: string } {
  const cleaned = rawTitle.replace(/\*\*/g, '').replace(/`/g, '').trim();
  const sepMatch = cleaned.match(/^(.+?)\s+[—–-]\s+(.+)$/);
  if (sepMatch) {
    return {
      artist: sepMatch[1].trim(),
      title: sepMatch[2].trim(),
    };
  }
  return { artist: '', title: cleaned };
}

/**
 * Normalize string for fuzzy filename <-> song title matching (lowercase, strip brackets & punctuation).
 */
export function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/i, '') // strip file extension
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ') // strip parentheticals
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
    .trim();
}

export interface FileMatchResult {
  matched: string | null;
  ambiguous: string[];
}

export function matchSongToFiles(
  n: number,
  artist: string,
  title: string,
  availableFiles: string[],
): FileMatchResult {
  // 1. Match by leading track number in filename (e.g., "47.mp3", "47 - Kino.mp3", "047_song.mp3")
  const byNumber = availableFiles.filter((file) => {
    const m = file.match(/^0*(\d{1,3})(?:[^0-9]|$)/);
    return m !== null && Number(m[1]) === n;
  });
  if (byNumber.length === 1) return { matched: byNumber[0], ambiguous: [] };
  if (byNumber.length > 1) return { matched: null, ambiguous: byNumber };

  // 2. Match by normalized title / artist+title
  const normTitle = normalizeForMatch(title);
  const normFull = normalizeForMatch(`${artist} ${title}`);
  if (!normTitle) return { matched: null, ambiguous: [] };

  const exact = availableFiles.filter((file) => {
    const nf = normalizeForMatch(file);
    return nf === normFull || nf === normTitle;
  });
  if (exact.length === 1) return { matched: exact[0], ambiguous: [] };
  if (exact.length > 1) return { matched: null, ambiguous: exact };

  const partial = availableFiles.filter((file) => {
    const nf = normalizeForMatch(file);
    return nf.includes(normTitle) || (normFull.length >= 6 && normFull.includes(nf));
  });
  if (partial.length === 1) return { matched: partial[0], ambiguous: [] };
  if (partial.length > 1) return { matched: null, ambiguous: partial };

  return { matched: null, ambiguous: [] };
}

/**
 * EBU R128 loudness normalization with True Peak headroom protection.
 * Prevents quiet high-dynamic-range tracks from clipping above maxTruePeak when boosted.
 */
export function computeSafeGainDb(
  inputI: number,
  inputTp: number,
  targetLufs = -16,
  maxTruePeak = -1.5,
): GainClampResult {
  const desiredGain = targetLufs - inputI;
  const maxSafeGain = maxTruePeak - inputTp;
  const clamped = Math.min(desiredGain, maxSafeGain);
  // Also cap extreme single-track swings to [-18, +12] dB
  const gainDb = Math.round(Math.max(-18, Math.min(12, clamped)) * 100) / 100;
  const peakLimited = desiredGain > maxSafeGain;
  const expectedTruePeak = Math.round((inputTp + gainDb) * 100) / 100;

  return { gainDb, peakLimited, expectedTruePeak };
}

export function formatSeconds(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '—';
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const rem = Math.floor(clamped % 60);
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function formatSecondsPrecise(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '—';
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const rem = (clamped % 60).toFixed(1).padStart(4, '0');
  return `${mins}:${rem}`;
}
