#!/usr/bin/env tsx
/**
 * Offline Lyrics Prep CLI for Musical Lotto (M15)
 *
 * Reads all 90 songs from `data/show.json` (artist, title, measured duration) and queries
 * the open LRCLIB API (https://lrclib.net) politely to save offline `.lrc` (or `.txt` fallback)
 * files into `media/lyrics/<n>.lrc` (ignored by Git, automatically bundled by Windows packaging).
 *
 * Usage:
 *   npx tsx scripts/fetch-lyrics.ts
 *   npx tsx scripts/fetch-lyrics.ts --only 1,19,80 --dry-run
 *   npx tsx scripts/fetch-lyrics.ts --force
 */

import fs from 'node:fs';
import path from 'node:path';
import type { ShowConfig, SongEntry } from '../src/types/show.ts';

interface CliOptions {
  only: Set<number> | null;
  force: boolean;
  dryRun: boolean;
  showPath: string;
  lyricsDir: string;
  reportPath: string;
  delayMs: number;
}

interface LrcLibRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

type FetchOutcomeStatus = 'synced' | 'plain' | 'skipped-existing' | 'not-found' | 'error';

interface FetchResultRow {
  n: number;
  artist: string;
  title: string;
  duration: number | null;
  status: FetchOutcomeStatus;
  fileWritten: string | null;
  matchedBy: 'exact' | 'search' | null;
  remixFlag: boolean;
  note: string;
}

const USER_AGENT = 'MusicalLottoLyricsPrep/1.0 (https://github.com/KoryakinYurij/agent-harness-kit)';
const REMIX_PATTERN =
  /\b(remix|redrum|bootleg|mashup|vip|edit|club\s*mix|radio\s*mix|extended\s*mix|cover|ремикс|кавер)\b/i;

function parseArgs(argv: string[]): CliOptions {
  const root = process.cwd();
  const opts: CliOptions = {
    only: null,
    force: false,
    dryRun: false,
    showPath: path.join(root, 'data', 'show.json'),
    lyricsDir: path.join(root, 'media', 'lyrics'),
    reportPath: path.join(root, 'data', 'lyrics-report.md'),
    delayMs: 260,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--force') {
      opts.force = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--only' && argv[i + 1]) {
      const nums = argv[++i]
        .split(',')
        .map((s) => Number.parseInt(s.trim(), 10))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 90);
      opts.only = new Set(nums);
    } else if (arg.startsWith('--only=')) {
      const nums = arg
        .slice('--only='.length)
        .split(',')
        .map((s) => Number.parseInt(s.trim(), 10))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 90);
      opts.only = new Set(nums);
    } else if (arg === '--show' && argv[i + 1]) {
      opts.showPath = path.resolve(argv[++i]);
    } else if (arg === '--out' && argv[i + 1]) {
      opts.lyricsDir = path.resolve(argv[++i]);
    }
  }

  return opts;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cleanQueryTerm(raw: string): string {
  return raw
    .replace(/\([^)]*(remix|redrum|remaster|live|version|edit|radio|official|feat\.?[^)]*)\)/gi, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectRemixOrEdit(song: SongEntry): boolean {
  const combined = `${song.artist} ${song.title} ${song.file ?? ''} ${song.note ?? ''}`;
  return REMIX_PATTERN.test(combined);
}

async function fetchJson<T>(url: string, timeoutMs = 12000): Promise<{ status: number; data: T | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { status: res.status, data: null };
    }
    const data = (await res.json()) as T;
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

function pickBestSearchCandidate(
  candidates: LrcLibRecord[],
  targetDurationSec: number | null,
): LrcLibRecord | null {
  if (candidates.length === 0) return null;

  const scored = candidates
    .filter((item) => Boolean(item.syncedLyrics?.trim() || item.plainLyrics?.trim()))
    .map((item) => {
      let score = 0;
      if (item.syncedLyrics?.trim()) score += 100;
      else if (item.plainLyrics?.trim()) score += 40;

      if (targetDurationSec && typeof item.duration === 'number' && Number.isFinite(item.duration)) {
        const diff = Math.abs(item.duration - targetDurationSec);
        if (diff <= 4) score += 45;
        else if (diff <= 10) score += 28;
        else if (diff <= 20) score += 10;
        else score -= Math.min(35, diff * 0.5);
      }

      return { item, score };
    })
    .sort((a, b) => b.score - a.score);

  return scored[0]?.item ?? null;
}

async function lookupLyricsForSong(song: SongEntry): Promise<{
  record: LrcLibRecord | null;
  matchedBy: 'exact' | 'search' | null;
  errorMsg?: string;
}> {
  const artist = song.artist.trim();
  const title = song.title.trim();
  const roundedDuration =
    typeof song.duration === 'number' && Number.isFinite(song.duration) && song.duration > 10
      ? Math.round(song.duration)
      : null;

  try {
    let exactPlainFallback: LrcLibRecord | null = null;

    // 1. Exact LRCLIB `/api/get` with artist + title (+ duration if known)
    if (artist && title) {
      const params = new URLSearchParams({
        artist_name: artist,
        track_name: title,
      });
      if (roundedDuration) {
        params.set('duration', String(roundedDuration));
      }
      const exactRes = await fetchJson<LrcLibRecord>(
        `https://lrclib.net/api/get?${params.toString()}`,
      );
      if (exactRes.data?.syncedLyrics?.trim()) {
        return { record: exactRes.data, matchedBy: 'exact' };
      }
      if (exactRes.data?.plainLyrics?.trim()) {
        exactPlainFallback = exactRes.data;
      }
    }

    // 2. Fallback `/api/search` using cleaned query string (also upgrades plain-only exact match if synced exists)
    const cleanedArtist = cleanQueryTerm(artist);
    const cleanedTitle = cleanQueryTerm(title);
    const query = [cleanedArtist || artist, cleanedTitle || title].filter(Boolean).join(' ');
    if (query) {
      const searchParams = new URLSearchParams({ q: query });
      const searchRes = await fetchJson<LrcLibRecord[]>(
        `https://lrclib.net/api/search?${searchParams.toString()}`,
      );
      if (Array.isArray(searchRes.data) && searchRes.data.length > 0) {
        const best = pickBestSearchCandidate(searchRes.data, roundedDuration);
        if (best?.syncedLyrics?.trim()) {
          return { record: best, matchedBy: 'search' };
        }
        if (!exactPlainFallback && best?.plainLyrics?.trim()) {
          return { record: best, matchedBy: 'search' };
        }
      }
    }

    if (exactPlainFallback) {
      return { record: exactPlainFallback, matchedBy: 'exact' };
    }

    return { record: null, matchedBy: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { record: null, matchedBy: null, errorMsg: msg };
  }
}

function buildMarkdownReport(rows: FetchResultRow[], dryRun: boolean): string {
  const synced = rows.filter((r) => r.status === 'synced');
  const plain = rows.filter((r) => r.status === 'plain');
  const skipped = rows.filter((r) => r.status === 'skipped-existing');
  const missing = rows.filter((r) => r.status === 'not-found' || r.status === 'error');
  const remixes = rows.filter((r) => r.remixFlag);

  const lines: string[] = [
    '# Отчёт загрузки офлайн-текстов песен (`media/lyrics/`)',
    '',
    `- Дата: ${new Date().toISOString()}`,
    `- Режим: ${dryRun ? 'dry-run (файлы не записывались)' : 'запись в media/lyrics/'}`,
    `- Всего обработано треков: **${rows.length}**`,
    `- Синхронизированные (\`.lrc\`): **${synced.length}**`,
    `- Только обычный текст (\`.txt\`): **${plain.length}**`,
    `- Пропущено (уже существуют): **${skipped.length}**`,
    `- Не найдено / ошибки: **${missing.length}**`,
    `- Ремиксы / эдиты (проверить \`[offset:]\` на репетиции): **${remixes.length}**`,
    '',
  ];

  if (remixes.length > 0) {
    lines.push('## Треки-ремиксы / эдиты — проверить тайминг (`[offset:±ms]`)');
    lines.push('');
    for (const r of remixes) {
      lines.push(`- **#${r.n}** ${r.artist} — ${r.title} (${r.status}${r.fileWritten ? `, \`${r.fileWritten}\`` : ''})`);
    }
    lines.push('');
  }

  if (plain.length > 0) {
    lines.push('## Только обычный текст (`.txt`, без таймкодов)');
    lines.push('');
    for (const r of plain) {
      lines.push(`- **#${r.n}** ${r.artist} — ${r.title}`);
    }
    lines.push('');
  }

  if (missing.length > 0) {
    lines.push('## Не найдено в LRCLIB');
    lines.push('');
    for (const r of missing) {
      lines.push(`- **#${r.n}** ${r.artist} — ${r.title}${r.note ? ` — ${r.note}` : ''}`);
    }
    lines.push('');
  }

  lines.push('## Полная таблица');
  lines.push('');
  lines.push('| № | Исполнитель | Название | Статус | Источник | Примечание |');
  lines.push('| :--- | :--- | :--- | :--- | :--- | :--- |');
  for (const r of rows) {
    lines.push(
      `| ${r.n} | ${r.artist.replace(/\|/g, '\\|')} | ${r.title.replace(/\|/g, '\\|')} | ${r.status} | ${r.matchedBy ?? '—'} | ${r.note.replace(/\|/g, '\\|')} |`,
    );
  }
  lines.push('');

  return lines.join('\n');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(opts.showPath)) {
    console.error(`[fetch-lyrics] Файл шоу не найден: ${opts.showPath}`);
    process.exit(1);
  }

  const show = JSON.parse(fs.readFileSync(opts.showPath, 'utf8')) as ShowConfig;
  const songs = show.songs
    .filter((s) => !opts.only || opts.only.has(s.n))
    .sort((a, b) => a.n - b.n);

  if (songs.length === 0) {
    console.log('[fetch-lyrics] Нет песен, соответствующих фильтру.');
    return;
  }

  if (!opts.dryRun) {
    fs.mkdirSync(opts.lyricsDir, { recursive: true });
  }

  console.log(
    `[fetch-lyrics] Старт: ${songs.length} трек(ов)${opts.dryRun ? ' [DRY-RUN]' : ''}${opts.force ? ' [FORCE]' : ''}`,
  );

  const results: FetchResultRow[] = [];

  for (let i = 0; i < songs.length; i++) {
    const song = songs[i];
    const remixFlag = detectRemixOrEdit(song);
    const lrcPath = path.join(opts.lyricsDir, `${song.n}.lrc`);
    const txtPath = path.join(opts.lyricsDir, `${song.n}.txt`);

    if (!opts.force && (fs.existsSync(lrcPath) || fs.existsSync(txtPath))) {
      const existingName = fs.existsSync(lrcPath) ? `${song.n}.lrc` : `${song.n}.txt`;
      results.push({
        n: song.n,
        artist: song.artist,
        title: song.title,
        duration: song.duration ?? null,
        status: 'skipped-existing',
        fileWritten: existingName,
        matchedBy: null,
        remixFlag,
        note: 'Файл уже существует (используйте --force для перезаписи)',
      });
      console.log(`  [#${String(song.n).padStart(2, '0')}] SKIP    ${song.artist} — ${song.title} (${existingName})`);
      continue;
    }

    const { record, matchedBy, errorMsg } = await lookupLyricsForSong(song);

    if (errorMsg) {
      results.push({
        n: song.n,
        artist: song.artist,
        title: song.title,
        duration: song.duration ?? null,
        status: 'error',
        fileWritten: null,
        matchedBy: null,
        remixFlag,
        note: `Ошибка сети: ${errorMsg}`,
      });
      console.log(`  [#${String(song.n).padStart(2, '0')}] ERROR   ${song.artist} — ${song.title} (${errorMsg})`);
    } else if (record?.syncedLyrics?.trim()) {
      const outName = `${song.n}.lrc`;
      if (!opts.dryRun) {
        fs.writeFileSync(lrcPath, `${record.syncedLyrics.trim()}\n`, 'utf8');
        if (fs.existsSync(txtPath)) {
          fs.unlinkSync(txtPath);
        }
      }
      const note = remixFlag ? 'Проверить [offset:] (ремикс/эдит)' : 'Synced LRC';
      results.push({
        n: song.n,
        artist: song.artist,
        title: song.title,
        duration: song.duration ?? null,
        status: 'synced',
        fileWritten: outName,
        matchedBy,
        remixFlag,
        note,
      });
      console.log(
        `  [#${String(song.n).padStart(2, '0')}] LRC     ${song.artist} — ${song.title} [${matchedBy}]${remixFlag ? ' [REMIX CHECK]' : ''}`,
      );
    } else if (record?.plainLyrics?.trim()) {
      const outName = `${song.n}.txt`;
      if (!opts.dryRun) {
        fs.writeFileSync(txtPath, `${record.plainLyrics.trim()}\n`, 'utf8');
        if (fs.existsSync(lrcPath)) {
          fs.unlinkSync(lrcPath);
        }
      }
      results.push({
        n: song.n,
        artist: song.artist,
        title: song.title,
        duration: song.duration ?? null,
        status: 'plain',
        fileWritten: outName,
        matchedBy,
        remixFlag,
        note: 'Только обычный текст (без таймкодов)',
      });
      console.log(`  [#${String(song.n).padStart(2, '0')}] TXT     ${song.artist} — ${song.title} [${matchedBy}]`);
    } else {
      results.push({
        n: song.n,
        artist: song.artist,
        title: song.title,
        duration: song.duration ?? null,
        status: 'not-found',
        fileWritten: null,
        matchedBy: null,
        remixFlag,
        note: 'Нет записи в LRCLIB',
      });
      console.log(`  [#${String(song.n).padStart(2, '0')}] MISSING ${song.artist} — ${song.title}`);
    }

    if (i < songs.length - 1) {
      await sleep(opts.delayMs);
    }
  }

  const syncedCount = results.filter((r) => r.status === 'synced').length;
  const plainCount = results.filter((r) => r.status === 'plain').length;
  const skippedCount = results.filter((r) => r.status === 'skipped-existing').length;
  const missingCount = results.filter((r) => r.status === 'not-found' || r.status === 'error').length;
  const remixCount = results.filter((r) => r.remixFlag).length;

  console.log('\n--- Итоговый отчёт ---');
  console.log(`  Synced .lrc:  ${syncedCount}`);
  console.log(`  Plain  .txt:  ${plainCount}`);
  console.log(`  Пропущено:    ${skippedCount}`);
  console.log(`  Не найдено:   ${missingCount}`);
  console.log(`  Ремиксы:      ${remixCount}`);

  if (!opts.dryRun) {
    fs.mkdirSync(path.dirname(opts.reportPath), { recursive: true });
    fs.writeFileSync(opts.reportPath, buildMarkdownReport(results, false), 'utf8');
    console.log(`  Отчёт сохранён: ${path.relative(process.cwd(), opts.reportPath)}`);
  } else {
    console.log('  Режим --dry-run: файлы media/lyrics/ и data/lyrics-report.md не изменялись.');
  }
}

main().catch((err) => {
  console.error('[fetch-lyrics] Непредвиденная ошибка:', err);
  process.exit(1);
});
