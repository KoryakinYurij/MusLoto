import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NUMBERS_90,
  formatCalledCounter,
  getBarrelTileVisualState,
  getRecentCalledBarrels,
} from './boardHelpers';

test('NUMBERS_90 contains sequential barrel numbers 1..90', () => {
  assert.equal(NUMBERS_90.length, 90);
  assert.equal(NUMBERS_90[0], 1);
  assert.equal(NUMBERS_90[89], 90);
});

test('getRecentCalledBarrels returns up to 5 most recent valid barrels newest-first', () => {
  assert.deepEqual(getRecentCalledBarrels([]), []);
  assert.deepEqual(getRecentCalledBarrels([7, 16, 47]), [47, 16, 7]);
  assert.deepEqual(
    getRecentCalledBarrels([3, 12, 24, 35, 48, 61, 77, 89]),
    [89, 77, 61, 48, 35],
  );
  assert.deepEqual(getRecentCalledBarrels([1, 2, 3, 4], 0), []);
});

test('getRecentCalledBarrels handles undo (pop) and individual unmark cleanly', () => {
  const history = [5, 19, 33, 47, 62, 81];
  assert.deepEqual(getRecentCalledBarrels(history), [81, 62, 47, 33, 19]);

  // Simulate Ctrl+Z undo of last barrel (81)
  const afterUndo = history.slice(0, -1);
  assert.deepEqual(getRecentCalledBarrels(afterUndo), [62, 47, 33, 19, 5]);

  // Simulate right-click unmark of barrel 47 in the middle
  const afterUnmark = afterUndo.filter((n) => n !== 47);
  assert.deepEqual(getRecentCalledBarrels(afterUnmark), [62, 33, 19, 5]);
});

test('getRecentCalledBarrels deduplicates keeping most recent occurrence and ignores invalid entries', () => {
  assert.deepEqual(
    getRecentCalledBarrels([0, -5, 12, 91, 47, 12, Number.NaN, 8.5, 90]),
    [90, 12, 47],
  );
});

test('getBarrelTileVisualState prioritizes active > latest > called > uncalled', () => {
  const called = new Set<number>([7, 16, 47]);

  assert.equal(getBarrelTileVisualState(1, called, null, 47), 'uncalled');
  assert.equal(getBarrelTileVisualState(7, called, null, 47), 'called');
  assert.equal(getBarrelTileVisualState(47, called, null, 47), 'latest');
  assert.equal(getBarrelTileVisualState(47, called, 47, 47), 'active');
  assert.equal(getBarrelTileVisualState(16, called, 16, 47), 'active');
  // Uncalled tile must stay uncalled even if stale lastCalledNumber points to it
  assert.equal(getBarrelTileVisualState(88, called, null, 88), 'uncalled');
});

test('formatCalledCounter formats valid counts and clamps out-of-range inputs', () => {
  assert.equal(formatCalledCounter(0), 'Выпало 0 из 90');
  assert.equal(formatCalledCounter(12), 'Выпало 12 из 90');
  assert.equal(formatCalledCounter(90), 'Выпало 90 из 90');
  assert.equal(formatCalledCounter(-4), 'Выпало 0 из 90');
  assert.equal(formatCalledCounter(120), 'Выпало 90 из 90');
  assert.equal(formatCalledCounter(Number.NaN), 'Выпало 0 из 90');
});
