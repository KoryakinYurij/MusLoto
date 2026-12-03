export interface LyricLine {
  /** Timestamp in seconds (adjusted by `[offset:]`), or `null` for unsynced plain-text lines */
  timeSec: number | null;
  /** Singable lyric text */
  text: string;
}

export interface LyricsMetadata {
  artist?: string;
  title?: string;
  album?: string;
}

export interface ParsedLyrics {
  format: 'lrc' | 'plain';
  lines: LyricLine[];
  /** Raw `[offset:±ms]` header value in milliseconds (positive shifts lyrics earlier) */
  offsetMs: number;
  metadata: LyricsMetadata;
}

export interface LyricWindowSlot {
  /** Index into `lines` */
  index: number;
  /** Relative position around the active line (-1 = previous, 0 = active, +1/+2 = upcoming) */
  role: 'previous' | 'active' | 'upcoming-1' | 'upcoming-2';
  line: LyricLine;
}

const TIMESTAMP_TAG_GLOBAL = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const TIMESTAMP_TAG_SINGLE = /^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]$/;
const METADATA_TAG_LINE = /^\s*\[([a-zA-Z]+)\s*:\s*([^\]]*)\]\s*$/;
const ENHANCED_WORD_TAG = /<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g;

/**
 * Parses a single LRC timestamp tag (`[mm:ss]`, `[mm:ss.xx]`, `[mm:ss.xxx]`, or `[mm:ss:xx]`)
 * into seconds. Returns `null` if invalid.
 */
export function parseLrcTimestamp(tag: string): number | null {
  const match = TIMESTAMP_TAG_SINGLE.exec(tag.trim());
  if (!match) return null;

  const minutes = Number.parseInt(match[1], 10);
  const seconds = Number.parseInt(match[2], 10);
  const fracRaw = match[3];

  if (!Number.isFinite(minutes) || !Number.isFinite(seconds) || seconds >= 60) {
    return null;
  }

  let fractionSec = 0;
  if (fracRaw) {
    if (fracRaw.length === 1) {
      fractionSec = Number.parseInt(fracRaw, 10) / 10;
    } else if (fracRaw.length === 2) {
      fractionSec = Number.parseInt(fracRaw, 10) / 100;
    } else {
      fractionSec = Number.parseInt(fracRaw, 10) / 1000;
    }
  }

  return minutes * 60 + seconds + fractionSec;
}

/**
 * Parses `.lrc` synchronized lyrics or plain `.txt` lyrics into a normalized structure.
 *
 * - Supports `[mm:ss.xx]`, `[mm:ss.xxx]`, `[mm:ss]`
 * - Expands multiple timestamps per line (`[00:45.00][01:30.00] Припев`)
 * - Applies `[offset:±ms]` per LRC spec (`+500` shifts lyrics 0.5s earlier, `-500` shifts 0.5s later)
 * - Extracts `[ar:]`, `[ti:]`, `[al:]` metadata headers
 * - Falls back cleanly to `format: 'plain'` when no valid LRC timestamps exist
 */
export function parseLyrics(rawText: string): ParsedLyrics {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const rawLines = cleaned.split(/\r?\n/);

  let offsetMs = 0;
  const metadata: LyricsMetadata = {};
  const rawTimedEntries: Array<{ rawTimeSec: number; text: string; order: number }> = [];
  const plainFallbackLines: string[] = [];

  let orderCounter = 0;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Collect all valid LRC timestamps anywhere at the start/in the line
    const timestamps: number[] = [];
    TIMESTAMP_TAG_GLOBAL.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = TIMESTAMP_TAG_GLOBAL.exec(trimmed)) !== null) {
      const parsed = parseLrcTimestamp(match[0]);
      if (parsed !== null) {
        timestamps.push(parsed);
      }
    }

    if (timestamps.length > 0) {
      const lyricText = trimmed
        .replace(TIMESTAMP_TAG_GLOBAL, '')
        .replace(ENHANCED_WORD_TAG, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (lyricText.length > 0) {
        for (const rawTimeSec of timestamps) {
          rawTimedEntries.push({
            rawTimeSec,
            text: lyricText,
            order: orderCounter++,
          });
        }
      }
      continue;
    }

    // Check metadata tag lines like [ar:Artist], [ti:Title], [offset:+500]
    const metaMatch = METADATA_TAG_LINE.exec(trimmed);
    if (metaMatch) {
      const key = metaMatch[1].toLowerCase();
      const val = metaMatch[2].trim();
      if (key === 'offset') {
        const parsedOffset = Number.parseInt(val, 10);
        if (Number.isFinite(parsedOffset)) {
          offsetMs = parsedOffset;
        }
      } else if (key === 'ar' && val) {
        metadata.artist = val;
      } else if (key === 'ti' && val) {
        metadata.title = val;
      } else if (key === 'al' && val) {
        metadata.album = val;
      }
      continue;
    }

    plainFallbackLines.push(trimmed);
  }

  if (rawTimedEntries.length > 0) {
    const offsetSec = offsetMs / 1000;
    const adjusted = rawTimedEntries
      .map((entry) => ({
        timeSec: Math.max(0, Math.round((entry.rawTimeSec - offsetSec) * 1000) / 1000),
        text: entry.text,
        order: entry.order,
      }))
      .sort((a, b) => (a.timeSec !== b.timeSec ? a.timeSec - b.timeSec : a.order - b.order));

    return {
      format: 'lrc',
      lines: adjusted.map(({ timeSec, text }) => ({ timeSec, text })),
      offsetMs,
      metadata,
    };
  }

  return {
    format: 'plain',
    lines: plainFallbackLines.map((text) => ({ timeSec: null, text })),
    offsetMs: 0,
    metadata,
  };
}

/**
 * Returns the index of the active lyric line at `currentTimeSec` with configurable beat lookahead
 * (default `+0.25s` so guests see the next line right on time to sing together).
 *
 * - Returns `-1` if `lines` is empty or playback hasn't reached the first timestamp yet.
 * - For plain-text lyrics (`timeSec === null`), returns `0` when non-empty.
 */
export function getActiveLyricIndex(
  lines: readonly LyricLine[],
  currentTimeSec: number,
  lookaheadSec = 0.25,
): number {
  if (lines.length === 0) return -1;

  // Check if plain-text (no timestamps)
  if (lines[0].timeSec === null) {
    return 0;
  }

  const safeTime = Number.isFinite(currentTimeSec) ? currentTimeSec : 0;
  const safeLookahead = Number.isFinite(lookaheadSec) ? lookaheadSec : 0;
  const targetTime = safeTime + safeLookahead;

  let activeIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].timeSec;
    if (t === null) continue;
    if (t <= targetTime) {
      activeIdx = i;
    } else {
      break;
    }
  }
  return activeIdx;
}

/**
 * Computes the focused 4-line sing-along window around `activeIndex`:
 * - 1 previous dimmed line (`activeIndex - 1`, when available)
 * - 1 monumental active line (`activeIndex`)
 * - 2 upcoming preview lines (`activeIndex + 1`, `activeIndex + 2`)
 *
 * Before the first line triggers (`activeIndex === -1`), cleanly previews the opening lines.
 */
export function buildLyricWindow(
  lines: readonly LyricLine[],
  activeIndex: number,
): LyricWindowSlot[] {
  if (lines.length === 0) return [];

  if (activeIndex < 0) {
    const opening: LyricWindowSlot[] = [];
    if (lines[0]) {
      opening.push({ index: 0, role: 'upcoming-1', line: lines[0] });
    }
    if (lines[1]) {
      opening.push({ index: 1, role: 'upcoming-2', line: lines[1] });
    }
    if (lines[2]) {
      opening.push({ index: 2, role: 'upcoming-2', line: lines[2] });
    }
    return opening;
  }

  const clamped = Math.min(lines.length - 1, activeIndex);
  const slots: LyricWindowSlot[] = [];

  if (clamped - 1 >= 0) {
    slots.push({ index: clamped - 1, role: 'previous', line: lines[clamped - 1] });
  }
  slots.push({ index: clamped, role: 'active', line: lines[clamped] });
  if (clamped + 1 < lines.length) {
    slots.push({ index: clamped + 1, role: 'upcoming-1', line: lines[clamped + 1] });
  }
  if (clamped + 2 < lines.length) {
    slots.push({ index: clamped + 2, role: 'upcoming-2', line: lines[clamped + 2] });
  }

  return slots;
}

/**
 * Builds deterministic looping preview `.lrc` lines from safe festive copy for `?preview=1`.
 */
export function buildPreviewDemoLyrics(sampleLines: readonly string[], intervalSec = 3.2): ParsedLyrics {
  const safeInterval = Math.max(1, intervalSec);
  return {
    format: 'lrc',
    offsetMs: 0,
    metadata: { title: 'Новогоднее лото' },
    lines: sampleLines.map((text, idx) => ({
      timeSec: Math.round(idx * safeInterval * 100) / 100,
      text,
    })),
  };
}
