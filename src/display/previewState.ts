import type { DisplaySnapshot } from '../types/show';
import {
  PROJECTOR_BRIGHTNESS_DEFAULT,
  PROJECTOR_BRIGHTNESS_MAX,
  PROJECTOR_BRIGHTNESS_MIN,
  type DisplayCatalogSong,
  type DisplayPreviewState,
} from './types';

export function clampProjectorBrightness(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return PROJECTOR_BRIGHTNESS_DEFAULT;
  }
  const clamped = Math.min(PROJECTOR_BRIGHTNESS_MAX, Math.max(PROJECTOR_BRIGHTNESS_MIN, value));
  return Math.round(clamped * 100) / 100;
}

export function clampBarrelNumber(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 1;
  }
  return Math.min(90, Math.max(1, Math.round(value)));
}

/**
 * Picks up to `count` unique barrel numbers in 1..90, preserving chronological draw order.
 */
export function pickRandomBarrels(
  count: number,
  existing: readonly number[] = [],
  rng: () => number = Math.random,
): number[] {
  const safeCount = Math.max(0, Math.min(90, Math.floor(count)));
  const used = new Set<number>();
  for (const n of existing) {
    if (Number.isInteger(n) && n >= 1 && n <= 90) {
      used.add(n);
    }
  }

  const pool: number[] = [];
  for (let n = 1; n <= 90; n++) {
    if (!used.has(n)) pool.push(n);
  }

  // Fisher-Yates partial shuffle
  const toPick = Math.min(safeCount, pool.length);
  const picked: number[] = [];
  for (let i = 0; i < toPick; i++) {
    const j = i + Math.floor(rng() * (pool.length - i));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
    picked.push(pool[i]);
  }
  return picked;
}

export function createInitialPreviewState(enabled: boolean): DisplayPreviewState {
  return {
    enabled,
    scene: 'grid',
    barrelNumber: 16,
    calledNumbers: [],
    simulateEq: true,
  };
}

/**
 * Builds a pure client-side preview DisplaySnapshot without mutating server game-state.json.
 */
export function buildPreviewSnapshot(
  preview: DisplayPreviewState,
  catalog: readonly DisplayCatalogSong[],
): DisplaySnapshot {
  const barrel = clampBarrelNumber(preview.barrelNumber);
  const isSongScene = preview.scene === 'song-lyrics' || preview.scene === 'song-plain';

  const baseCalled = preview.calledNumbers.filter(
    (n, idx, arr) => Number.isInteger(n) && n >= 1 && n <= 90 && arr.indexOf(n) === idx,
  );
  const calledNumbers =
    isSongScene && !baseCalled.includes(barrel) ? [...baseCalled, barrel] : baseCalled;

  const catalogSong = catalog.find((s) => s.n === barrel);
  const artist = catalogSong?.artist?.trim() || 'Дискотека Авария';
  const title = catalogSong?.title?.trim() || `Новогодняя (бочонок №${barrel})`;
  const displayLabel = artist ? `${artist} — ${title}` : title;

  const lastCalledNumber =
    isSongScene
      ? barrel
      : calledNumbers.length > 0
        ? calledNumbers[calledNumbers.length - 1]
        : null;

  return {
    seq: 0,
    gameId: 'preview-sandbox',
    calledNumbers,
    lastCalledNumber,
    activeSong: isSongScene
      ? {
          n: barrel,
          artist,
          title,
          displayLabel,
        }
      : null,
    playbackPhase: isSongScene ? 'song' : 'background',
    showTitlesOnDisplay: true,
    bannerVisible: isSongScene,
    updatedAt: 'preview',
  };
}

/**
 * Populates a 32-band simulated musical spectrum in-place (zero allocations per frame).
 */
export function generateSimulatedEqFrame(timeSec: number, outBands: number[]): void {
  const beat = Math.pow(0.5 + 0.5 * Math.sin(timeSec * Math.PI * 2.15), 2.2);
  const groove = 0.5 + 0.5 * Math.sin(timeSec * 3.4);
  const shimmer = 0.5 + 0.5 * Math.sin(timeSec * 7.8);

  for (let i = 0; i < 32; i++) {
    const norm = i / 31;
    // Bass weight on lower bands, melodic midrange swell, light treble sparkle
    const bassEnvelope = Math.exp(-norm * 4.2) * (0.45 + 0.55 * beat);
    const midEnvelope =
      Math.exp(-Math.pow((norm - 0.42) / 0.24, 2)) *
      (0.32 + 0.48 * (0.5 + 0.5 * Math.sin(timeSec * 4.1 + i * 0.48)) * (0.65 + 0.35 * groove));
    const trebleEnvelope =
      Math.exp(-Math.pow((norm - 0.8) / 0.22, 2)) *
      (0.14 + 0.34 * (0.5 + 0.5 * Math.sin(timeSec * 9.3 + i * 0.85)) * shimmer);

    const energy = Math.min(1, Math.max(0.05, bassEnvelope + midEnvelope + trebleEnvelope));
    outBands[i] = Math.round(energy * 255);
  }
}
