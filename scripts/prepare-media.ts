#!/usr/bin/env tsx
/**
 * prepare-media CLI — prepares 90 songs + background + jingles for live Musical Lotto:
 * 1. Parses customer MD cue sheet (tolerant, reports every unparsed/duplicate line).
 * 2. Matches audio files from source directory (by number or normalized title).
 * 3. Encodes non-destructive copies to MP3 CBR 320k 44.1kHz for accurate seeking.
 * 4. Verifies CBR via ffprobe and measures EBU R128 integrated loudness + True Peak.
 * 5. Writes gainDb = min(-16 - input_i, -1.5 - input_tp) into data/show.json (preserving manual cues).
 *
 * Usage:
 *   npx tsx scripts/prepare-media.ts --md path/to/songs.md --src path/to/raw-audio [--overwrite-cues]
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  parseMdCueSheet,
  matchSongToFiles,
  computeSafeGainDb,
} from '../src/utils/mdParser.ts';
import { createDefaultShowConfig, type ShowConfig } from '../src/types/show.ts';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SHOW_PATH = path.join(DATA_DIR, 'show.json');
const MEDIA_SONGS_DIR = path.join(ROOT, 'media', 'songs');
const MEDIA_BG_DIR = path.join(ROOT, 'media', 'background');
const MEDIA_JINGLES_DIR = path.join(ROOT, 'media', 'jingles');

const AUDIO_EXTS = new Set(['.mp3', '.m4a', '.wav', '.flac', '.aac', '.ogg', '.opus']);

function parseArgs(argv: string[]) {
  const args: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--md' && argv[i + 1]) args.md = argv[++i];
    else if (a === '--src' && argv[i + 1]) args.src = argv[++i];
    else if (a === '--bg-src' && argv[i + 1]) args.bgSrc = argv[++i];
    else if (a === '--jingles-src' && argv[i + 1]) args.jinglesSrc = argv[++i];
    else if (a === '--target-lufs' && argv[i + 1]) args.targetLufs = argv[++i];
    else if (a === '--overwrite-cues') args.overwriteCues = true;
  }
  return args;
}

function assertFfmpegInstalled() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
  } catch {
    console.error('ОШИБКА: ffmpeg и ffprobe должны быть установлены и доступны в PATH.');
    process.exit(1);
  }
}

function transcodeToCbr(srcPath: string, destPath: string) {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      srcPath,
      '-vn',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '320k',
      '-ar',
      '44100',
      '-write_xing',
      '0',
      destPath,
    ],
    { stdio: 'inherit' },
  );
}

function probeAudio(filePath: string): { duration: number; cbrVerified: boolean } {
  const out = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'a:0',
      '-show_entries',
      'format=duration,bit_rate:stream=codec_name,bit_rate,sample_rate',
      '-of',
      'json',
      filePath,
    ],
    { encoding: 'utf8' },
  );
  const json = JSON.parse(out);
  const duration = Number(json?.format?.duration ?? 0);
  const streamRate = Number(json?.streams?.[0]?.bit_rate ?? 0);
  const cbrVerified = streamRate >= 315000 && streamRate <= 325000;
  return { duration: Math.round(duration * 100) / 100, cbrVerified };
}

function measureLoudnessSafe(filePath: string): { inputI: number; inputTp: number } {
  const res = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-i',
      filePath,
      '-af',
      'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  );
  if (res.error) {
    throw res.error;
  }
  return extractLoudnormJson(res.stderr || '');
}

function extractLoudnormJson(text: string): { inputI: number; inputTp: number } {
  const match = text.match(/\{[\s\S]*?"input_i"[\s\S]*?\}/);
  if (!match) {
    throw new Error('Не удалось извлечь JSON замера loudnorm из вывода ffmpeg');
  }
  const data = JSON.parse(match[0]);
  return {
    inputI: Number(data.input_i),
    inputTp: Number(data.input_tp),
  };
}

function atomicWriteJson(filePath: string, data: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const targetLufs = args.targetLufs ? Number(args.targetLufs) : -16;

  if (!args.md && !args.src && !args.bgSrc && !args.jinglesSrc) {
    console.log(
      'Использование: npx tsx scripts/prepare-media.ts --md <songs.md> --src <songs-dir> [--bg-src <bg-dir>] [--jingles-src <jingles-dir>] [--overwrite-cues]',
    );
    process.exit(0);
  }

  let show: ShowConfig = fs.existsSync(SHOW_PATH)
    ? JSON.parse(fs.readFileSync(SHOW_PATH, 'utf8'))
    : createDefaultShowConfig();

  if (typeof args.md === 'string') {
    const mdText = fs.readFileSync(path.resolve(args.md), 'utf8');
    const report = parseMdCueSheet(mdText);
    console.log(`\n=== Импорт MD: распознано ${report.parsed.length} строк ===`);
    if (report.duplicates.length > 0) {
      console.warn(`ВНИМАНИЕ — дубликаты номеров: ${report.duplicates.join(', ')}`);
    }
    if (report.unparsed.length > 0) {
      console.warn(`ВНИМАНИЕ — нераспознанные строки (${report.unparsed.length}):`);
      for (const u of report.unparsed) {
        console.warn(`  Строка ${u.lineNumber}: ${u.reason} -> "${u.raw}"`);
      }
    }

    for (const item of report.parsed) {
      const slot = show.songs.find((s) => s.n === item.n);
      if (!slot) continue;
      slot.artist = item.artist;
      slot.title = item.title;
      if (args.overwriteCues || slot.cue === null) {
        slot.cue = item.cue;
      }
    }
  }

  if (typeof args.src === 'string') {
    assertFfmpegInstalled();
    const srcDir = path.resolve(args.src);
    const rawFiles = fs
      .readdirSync(srcDir)
      .filter((f) => AUDIO_EXTS.has(path.extname(f).toLowerCase()));

    fs.mkdirSync(MEDIA_SONGS_DIR, { recursive: true });
    const unmatched: number[] = [];
    const ambiguous: Array<{ n: number; candidates: string[] }> = [];

    for (const song of show.songs) {
      const match = matchSongToFiles(song.n, song.artist, song.title, rawFiles);
      if (match.ambiguous.length > 0) {
        ambiguous.push({ n: song.n, candidates: match.ambiguous });
        continue;
      }
      if (!match.matched) {
        unmatched.push(song.n);
        continue;
      }

      const srcFile = path.join(srcDir, match.matched);
      const outName = `${String(song.n).padStart(2, '0')}.mp3`;
      const outPath = path.join(MEDIA_SONGS_DIR, outName);

      console.log(`[#${song.n}] Конвертация CBR 320k + замер EBU R128: ${match.matched} -> ${outName}`);
      transcodeToCbr(srcFile, outPath);
      const probe = probeAudio(outPath);
      const { inputI, inputTp } = measureLoudnessSafe(outPath);
      const clamped = computeSafeGainDb(inputI, inputTp, targetLufs, -1.5);

      song.file = outName;
      song.duration = probe.duration;
      song.cbrVerified = probe.cbrVerified;
      song.measuredLufs = inputI;
      song.measuredTp = inputTp;
      song.gainDb = clamped.gainDb;
      song.fileExists = true;

      if (clamped.peakLimited) {
        console.log(`  ↳ Ограничение по True Peak: gainDb=${clamped.gainDb} dB (ожидаемый пик ${clamped.expectedTruePeak} dBTP)`);
      }
    }

    console.log('\n=== Итог обработки песен ===');
    if (unmatched.length > 0) {
      console.warn(`Не найдены файлы для номеров (${unmatched.length}): ${unmatched.join(', ')}`);
    }
    if (ambiguous.length > 0) {
      console.warn('Неоднозначные совпадения (требуется ручное решение):');
      for (const a of ambiguous) {
        console.warn(`  #${a.n}: ${a.candidates.join(' | ')}`);
      }
    }
  }

  if (typeof args.bgSrc === 'string') {
    assertFfmpegInstalled();
    const bgSrcDir = path.resolve(args.bgSrc);
    const bgFiles = fs
      .readdirSync(bgSrcDir)
      .filter((f) => AUDIO_EXTS.has(path.extname(f).toLowerCase()))
      .sort();

    fs.mkdirSync(MEDIA_BG_DIR, { recursive: true });
    show.background = bgFiles.map((file, idx) => {
      const outName = `bg-${String(idx + 1).padStart(2, '0')}.mp3`;
      const outPath = path.join(MEDIA_BG_DIR, outName);
      console.log(`[Фон #${idx + 1}] Конвертация + нормализация: ${file} -> ${outName}`);
      transcodeToCbr(path.join(bgSrcDir, file), outPath);
      const probe = probeAudio(outPath);
      const { inputI, inputTp } = measureLoudnessSafe(outPath);
      const clamped = computeSafeGainDb(inputI, inputTp, targetLufs - 4, -1.5);
      return {
        id: `bg-${idx + 1}`,
        file: outName,
        title: path.basename(file, path.extname(file)),
        gainDb: clamped.gainDb,
        duration: probe.duration,
        fileExists: true,
      };
    });
  }

  if (typeof args.jinglesSrc === 'string') {
    assertFfmpegInstalled();
    const jSrcDir = path.resolve(args.jinglesSrc);
    const jFiles = fs
      .readdirSync(jSrcDir)
      .filter((f) => AUDIO_EXTS.has(path.extname(f).toLowerCase()))
      .sort();

    fs.mkdirSync(MEDIA_JINGLES_DIR, { recursive: true });
    jFiles.slice(0, show.jingles.length).forEach((file, idx) => {
      const slot = show.jingles[idx];
      const outName = `${slot.key.toLowerCase()}.mp3`;
      const outPath = path.join(MEDIA_JINGLES_DIR, outName);
      console.log(`[Перебивка ${slot.key}] Конвертация + нормализация: ${file} -> ${outName}`);
      transcodeToCbr(path.join(jSrcDir, file), outPath);
      const { inputI, inputTp } = measureLoudnessSafe(outPath);
      const clamped = computeSafeGainDb(inputI, inputTp, targetLufs, -1.5);
      slot.file = outName;
      slot.gainDb = clamped.gainDb;
      slot.fileExists = true;
    });
  }

  show.updatedAt = new Date().toISOString();
  atomicWriteJson(SHOW_PATH, show);
  console.log(`\nГотово: ${SHOW_PATH} обновлён.`);
}

main();
