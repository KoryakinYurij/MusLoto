import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLyricWindow,
  buildPreviewDemoLyrics,
  getActiveLyricIndex,
  parseLrcTimestamp,
  parseLyrics,
} from './lyricsParser';

test('parseLrcTimestamp supports [mm:ss], [mm:ss.xx], [mm:ss.xxx], and rejects invalid tags', () => {
  assert.equal(parseLrcTimestamp('[00:41]'), 41);
  assert.equal(parseLrcTimestamp('[01:12.50]'), 72.5);
  assert.equal(parseLrcTimestamp('[02:05.125]'), 125.125);
  assert.equal(parseLrcTimestamp('[00:08.5]'), 8.5);
  assert.equal(parseLrcTimestamp('[00:65.00]'), null);
  assert.equal(parseLrcTimestamp('not-a-tag'), null);
});

test('parseLyrics parses standard LRC metadata, timestamps, and strips enhanced word tags', () => {
  const sample = `\uFEFF[ar:Новогодний хор]
[ti:Зимняя песня]
[al:Праздник]
[00:10.00] Первая строка куплета
[00:14.50] <00:14.50> Вторая <00:15.20> строка
[00:19.00]
[00:21.250] Третья строка финала`;

  const parsed = parseLyrics(sample);
  assert.equal(parsed.format, 'lrc');
  assert.equal(parsed.metadata.artist, 'Новогодний хор');
  assert.equal(parsed.metadata.title, 'Зимняя песня');
  assert.equal(parsed.metadata.album, 'Праздник');
  assert.equal(parsed.lines.length, 3);
  assert.deepEqual(parsed.lines[0], { timeSec: 10, text: 'Первая строка куплета' });
  assert.deepEqual(parsed.lines[1], { timeSec: 14.5, text: 'Вторая строка' });
  assert.deepEqual(parsed.lines[2], { timeSec: 21.25, text: 'Третья строка финала' });
});

test('parseLyrics expands multi-timestamp chorus lines and sorts chronologically', () => {
  const sample = `[00:20.00] Куплет первый
[00:45.00][01:30.00] Главный припев вместе
[01:05.00] Куплет второй`;

  const parsed = parseLyrics(sample);
  assert.equal(parsed.format, 'lrc');
  assert.equal(parsed.lines.length, 4);
  assert.deepEqual(
    parsed.lines.map((l) => [l.timeSec, l.text]),
    [
      [20, 'Куплет первый'],
      [45, 'Главный припев вместе'],
      [65, 'Куплет второй'],
      [90, 'Главный припев вместе'],
    ],
  );
});

test('parseLyrics applies positive and negative [offset:±ms] tags accurately', () => {
  const earlier = parseLyrics(`[offset:+500]\n[00:10.00] Строка раньше\n[00:00.20] Самое начало`);
  assert.equal(earlier.offsetMs, 500);
  assert.equal(earlier.lines[0].timeSec, 0); // clamped >= 0
  assert.equal(earlier.lines[1].timeSec, 9.5); // 10.0 - 0.5 = 9.5

  const later = parseLyrics(`[offset:-750]\n[00:10.00] Строка позже`);
  assert.equal(later.offsetMs, -750);
  assert.equal(later.lines[0].timeSec, 10.75); // 10.0 - (-0.75) = 10.75
});

test('parseLyrics falls back cleanly to plain-text lines when no timestamps are present', () => {
  const plain = `[ti:Без таймкодов]

Строка первая
Строка вторая

Строка третья`;

  const parsed = parseLyrics(plain);
  assert.equal(parsed.format, 'plain');
  assert.equal(parsed.lines.length, 3);
  assert.equal(parsed.lines[0].timeSec, null);
  assert.equal(parsed.lines[0].text, 'Строка первая');
  assert.equal(getActiveLyricIndex(parsed.lines, 41), 0);
});

test('getActiveLyricIndex immediately highlights the cue-offset chorus line (e.g. cue = 41s) with beat lookahead', () => {
  const sample = `[00:12.00] Вступление куплета
[00:38.50] Подводка к припеву
[00:41.15] Главная строчка припева на 41-й секунде
[00:45.80] Вторая строчка припева
[00:50.20] Третья строчка припева`;

  const parsed = parseLyrics(sample);

  // Starting playback at cue = 41.0s with default +0.25s lookahead reaches 41.25s -> immediately highlights index 2!
  assert.equal(getActiveLyricIndex(parsed.lines, 41.0), 2);
  // Before first line triggers (at 5s) -> returns -1
  assert.equal(getActiveLyricIndex(parsed.lines, 5.0), -1);
  // Advancing 5 seconds past cue (46.0s) -> highlights index 3
  assert.equal(getActiveLyricIndex(parsed.lines, 46.0), 3);

  // Window around active index 2 includes previous (1), active (2), upcoming-1 (3), upcoming-2 (4)
  const win = buildLyricWindow(parsed.lines, 2);
  assert.deepEqual(
    win.map((s) => [s.index, s.role]),
    [
      [1, 'previous'],
      [2, 'active'],
      [3, 'upcoming-1'],
      [4, 'upcoming-2'],
    ],
  );

  // Opening preview window before first line (-1) shows upcoming opening lines
  const openingWin = buildLyricWindow(parsed.lines, -1);
  assert.equal(openingWin[0].index, 0);
  assert.equal(openingWin[0].role, 'upcoming-1');

  // Preview demo helper builds valid timed LRC lines
  const demo = buildPreviewDemoLyrics(['Линия 1', 'Линия 2', 'Линия 3'], 3);
  assert.equal(demo.format, 'lrc');
  assert.equal(demo.lines[1].timeSec, 3);
  assert.equal(getActiveLyricIndex(demo.lines, 3.1), 1);
});
