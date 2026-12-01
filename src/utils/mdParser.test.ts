import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCueTime,
  parseMdCueSheet,
  computeSafeGainDb,
  matchSongToFiles,
} from './mdParser';

test('parseCueTime handles seconds, decimals, mm:ss and unit suffixes', () => {
  assert.equal(parseCueTime('72'), 72);
  assert.equal(parseCueTime('72.5'), 72.5);
  assert.equal(parseCueTime('1:12'), 72);
  assert.equal(parseCueTime('01:12.5'), 72.5);
  assert.equal(parseCueTime('45с'), 45);
  assert.equal(parseCueTime('1:65'), null);
  assert.equal(parseCueTime('abc'), null);
});

test('parseMdCueSheet parses mixed formats and reports unrecognized lines without silent skipping', () => {
  const md = [
    '# Список песен для музыкального лото',
    '',
    '1. Queen - Bohemian Rhapsody 1:04',
    '47) Кино — Перемен! 51.5',
    '- ABBA — Dancing Queen (42)',
    '| 12 | Звери | Районы-кварталы | 0:33 |',
    'Строка без времени старта вообще',
    '95. Номер вне диапазона 12',
  ].join('\n');

  const report = parseMdCueSheet(md);
  assert.equal(report.parsed.length, 4);
  assert.equal(report.unparsed.length, 2);

  assert.deepEqual(
    report.parsed.map((s) => ({ n: s.n, artist: s.artist, title: s.title, cue: s.cue })),
    [
      { n: 1, artist: 'Queen', title: 'Bohemian Rhapsody', cue: 64 },
      { n: 47, artist: 'Кино', title: 'Перемен!', cue: 51.5 },
      { n: 1, artist: 'ABBA', title: 'Dancing Queen', cue: 42 },
      { n: 12, artist: 'Звери', title: 'Районы-кварталы', cue: 33 },
    ],
  );
  assert.deepEqual(report.duplicates, [1]);
});

test('computeSafeGainDb enforces True Peak ceiling on quiet dynamic tracks', () => {
  // Loud track (-9 LUFS, -0.2 dBTP) -> attenuated by -7 dB to -16 LUFS
  const loud = computeSafeGainDb(-9, -0.2, -16, -1.5);
  assert.equal(loud.gainDb, -7);
  assert.equal(loud.peakLimited, false);

  // Quiet ballad (-22 LUFS, -1.0 dBTP) -> desired +6 dB would hit +5 dBTP!
  // Clamped to -1.5 - (-1.0) = -0.5 dB so peaks never exceed -1.5 dBTP
  const quiet = computeSafeGainDb(-22, -1.0, -16, -1.5);
  assert.equal(quiet.gainDb, -0.5);
  assert.equal(quiet.peakLimited, true);
  assert.equal(quiet.expectedTruePeak, -1.5);
});

test('matchSongToFiles matches by number first, then normalized title, and reports ambiguity', () => {
  const files = ['47 - Kino - Peremen.mp3', 'Queen - Bohemian Rhapsody (Remaster).mp3', 'dup_a.mp3', 'dup_b.mp3'];
  assert.equal(matchSongToFiles(47, 'Кино', 'Перемен', files).matched, '47 - Kino - Peremen.mp3');
  assert.equal(
    matchSongToFiles(1, 'Queen', 'Bohemian Rhapsody', files).matched,
    'Queen - Bohemian Rhapsody (Remaster).mp3',
  );
  const amb = matchSongToFiles(5, '', 'dup', files);
  assert.equal(amb.matched, null);
  assert.equal(amb.ambiguous.length, 2);
});
