export type BarrelTileVisualState = 'uncalled' | 'called' | 'latest' | 'active';

export const NUMBERS_90: readonly number[] = Array.from({ length: 90 }, (_, i) => i + 1);

/**
 * Returns up to `limit` (default 5) most recently called unique valid barrel numbers (1..90),
 * ordered newest-first so guests immediately read the latest draw at the front of the strip.
 */
export function getRecentCalledBarrels(
  calledNumbers: readonly number[],
  limit = 5,
): number[] {
  const safeLimit = Math.max(0, Math.floor(limit));
  if (safeLimit === 0 || calledNumbers.length === 0) {
    return [];
  }

  const seen = new Set<number>();
  const recent: number[] = [];

  for (let i = calledNumbers.length - 1; i >= 0 && recent.length < safeLimit; i--) {
    const n = calledNumbers[i];
    if (!Number.isInteger(n) || n < 1 || n > 90 || seen.has(n)) {
      continue;
    }
    seen.add(n);
    recent.push(n);
  }

  return recent;
}

/**
 * Classifies the visual state of a single barrel tile on the 10x9 board.
 * Priority: active (currently playing) > latest (most recently called) > called > uncalled.
 */
export function getBarrelTileVisualState(
  n: number,
  calledSet: ReadonlySet<number>,
  activeNumber: number | null,
  lastCalledNumber: number | null,
): BarrelTileVisualState {
  if (activeNumber !== null && activeNumber === n) {
    return 'active';
  }
  if (calledSet.has(n)) {
    if (lastCalledNumber !== null && lastCalledNumber === n) {
      return 'latest';
    }
    return 'called';
  }
  return 'uncalled';
}

/**
 * Formats the called barrels counter cleanly with clamped integer bounds.
 */
export function formatCalledCounter(calledCount: number, total = 90): string {
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.floor(total) : 90;
  const safeCount = Number.isFinite(calledCount)
    ? Math.min(safeTotal, Math.max(0, Math.floor(calledCount)))
    : 0;
  return `Выпало ${safeCount} из ${safeTotal}`;
}
