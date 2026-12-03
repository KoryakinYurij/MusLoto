import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPreviewSnapshot,
  clampBarrelNumber,
  clampProjectorBrightness,
  createInitialPreviewState,
  generateSimulatedEqFrame,
  pickRandomBarrels,
} from './previewState';
import {
  PROJECTOR_BRIGHTNESS_DEFAULT,
  PROJECTOR_BRIGHTNESS_MAX,
  PROJECTOR_BRIGHTNESS_MIN,
} from './types';

test('clampProjectorBrightness enforces projector-safe range and handles invalid inputs', () => {
  assert.equal(clampProjectorBrightness(0.5), PROJECTOR_BRIGHTNESS_MIN);
  assert.equal(clampProjectorBrightness(1.4), PROJECTOR_BRIGHTNESS_MAX);
  assert.equal(clampProjectorBrightness(0.95), 0.95);
  assert.equal(clampProjectorBrightness(Number.NaN), PROJECTOR_BRIGHTNESS_DEFAULT);
  assert.equal(clampProjectorBrightness(Number.POSITIVE_INFINITY), PROJECTOR_BRIGHTNESS_DEFAULT);
});

test('clampBarrelNumber bounds barrel values cleanly to 1..90', () => {
  assert.equal(clampBarrelNumber(0), 1);
  assert.equal(clampBarrelNumber(-10), 1);
  assert.equal(clampBarrelNumber(95), 90);
  assert.equal(clampBarrelNumber(47.4), 47);
  assert.equal(clampBarrelNumber(Number.NaN), 1);
});

test('pickRandomBarrels returns 12 unique valid barrels excluding already called ones', () => {
  let seed = 42;
  const deterministicRng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const existing = [1, 16, 47, 90];
  const picked = pickRandomBarrels(12, existing, deterministicRng);
  assert.equal(picked.length, 12);
  assert.equal(new Set(picked).size, 12);
  for (const n of picked) {
    assert.ok(n >= 1 && n <= 90);
    assert.ok(!existing.includes(n));
  }
});

test('buildPreviewSnapshot reflects grid, song-lyrics, and song-plain scenes without mutating input', () => {
  const catalog = [
    { n: 16, artist: 'Дискотека Авария', title: 'Новогодняя', cue: 37 },
    { n: 47, artist: 'Кино', title: 'Перемен!', cue: 51 },
  ];

  const base = createInitialPreviewState(true);
  const gridSnap = buildPreviewSnapshot(base, catalog);
  assert.equal(gridSnap.bannerVisible, false);
  assert.equal(gridSnap.activeSong, null);
  assert.equal(gridSnap.playbackPhase, 'background');
  assert.equal(gridSnap.gameId, 'preview-sandbox');

  const songLyricsSnap = buildPreviewSnapshot(
    { ...base, scene: 'song-lyrics', barrelNumber: 47, calledNumbers: [1, 16] },
    catalog,
  );
  assert.equal(songLyricsSnap.bannerVisible, true);
  assert.equal(songLyricsSnap.playbackPhase, 'song');
  assert.equal(songLyricsSnap.activeSong?.n, 47);
  assert.equal(songLyricsSnap.activeSong?.artist, 'Кино');
  assert.equal(songLyricsSnap.activeSong?.title, 'Перемен!');
  assert.deepEqual(songLyricsSnap.calledNumbers, [1, 16, 47]);
  assert.equal(songLyricsSnap.lastCalledNumber, 47);

  const songPlainSnap = buildPreviewSnapshot(
    { ...base, scene: 'song-plain', barrelNumber: 16, calledNumbers: [16] },
    catalog,
  );
  assert.equal(songPlainSnap.bannerVisible, true);
  assert.equal(songPlainSnap.activeSong?.n, 16);
  assert.deepEqual(songPlainSnap.calledNumbers, [16]);
});

test('generateSimulatedEqFrame fills 32 valid uint8 audio bands in place', () => {
  const bands = new Array<number>(32).fill(0);
  generateSimulatedEqFrame(1.25, bands);
  assert.equal(bands.length, 32);
  let nonZero = 0;
  for (const b of bands) {
    assert.ok(Number.isInteger(b) && b >= 0 && b <= 255);
    if (b > 0) nonZero++;
  }
  assert.ok(nonZero >= 20);
});
