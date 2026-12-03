import { useMemo, type CSSProperties } from 'react';
import type { DisplayTheme } from '../types/show';
import {
  NUMBERS_90,
  getBarrelTileVisualState,
  type BarrelTileVisualState,
} from './boardHelpers';

interface BarrelBoardProps {
  calledNumbers: readonly number[];
  activeNumber: number | null;
  lastCalledNumber: number | null;
  theme: DisplayTheme;
  embedded?: boolean;
}

function getTileStyle(
  state: BarrelTileVisualState,
  theme: DisplayTheme,
): CSSProperties {
  const radius = theme.borderRadius || '12px';

  switch (state) {
    case 'active':
      return {
        borderRadius: radius,
        background: `linear-gradient(155deg, #1E5341 0%, ${theme.colors.activeBg || '#153B2E'} 58%, #0E2A20 100%)`,
        borderColor: '#E8C067',
        color: theme.colors.activeText || '#FAF4E8',
        fontFamily: theme.fonts.display,
        boxShadow:
          'inset 0 1.5px 0 rgba(255, 248, 224, 0.35), 0 0 0 2px rgba(250, 242, 219, 0.88), 0 10px 24px rgba(21, 59, 46, 0.34)',
      };
    case 'latest':
      return {
        borderRadius: radius,
        background:
          'linear-gradient(150deg, #F5D684 0%, #E3B048 46%, #C78D25 100%)',
        borderColor: '#8C2634',
        color: theme.colors.calledText || '#16261E',
        fontFamily: theme.fonts.display,
        boxShadow:
          'inset 0 1.5px 0 rgba(255, 253, 240, 0.92), inset 0 -2px 0 rgba(126, 77, 12, 0.30), 0 0 0 2px rgba(251, 241, 212, 0.96), 0 0 0 4.5px rgba(140, 38, 52, 0.44), 0 8px 22px rgba(140, 38, 52, 0.25)',
      };
    case 'called':
      return {
        borderRadius: radius,
        background:
          'linear-gradient(155deg, #EBC46B 0%, #DBA742 48%, #C28A28 100%)',
        borderColor: '#9E6E1B',
        color: theme.colors.calledText || '#16261E',
        fontFamily: theme.fonts.display,
        boxShadow:
          'inset 0 1.5px 0 rgba(255, 250, 228, 0.78), inset 0 -2px 0 rgba(118, 76, 11, 0.32), 0 3px 9px rgba(132, 88, 18, 0.22), 0 1px 2px rgba(92, 58, 8, 0.16)',
      };
    case 'uncalled':
    default:
      return {
        borderRadius: radius,
        background:
          'linear-gradient(180deg, rgba(255, 252, 246, 0.89) 0%, rgba(249, 243, 232, 0.84) 100%)',
        borderColor: theme.colors.surfaceBorder || 'rgba(176, 138, 66, 0.36)',
        color: '#264135',
        fontFamily: theme.fonts.display,
        boxShadow:
          'inset 0 1px 0 rgba(255, 255, 255, 0.92), 0 1px 2px rgba(74, 56, 26, 0.07)',
      };
  }
}

/**
 * Festive 10×9 grid of 90 Musical Lotto barrels («бегунки»).
 * - Warm champagne-ivory uncalled tiles, saturated gilded-brass called tiles with starlight micro-glint,
 *   and elevated cranberry-gold halo on the latest drawn barrel.
 * - Uses compositor-only transform/opacity transitions (zero layout animations).
 */
export function BarrelBoard({
  calledNumbers,
  activeNumber,
  lastCalledNumber,
  theme,
  embedded = false,
}: BarrelBoardProps) {
  const calledSet = useMemo(() => new Set(calledNumbers), [calledNumbers]);

  return (
    <main
      data-testid="display-barrel-grid"
      aria-label="Игровое поле на 90 бочонков"
      className={`flex-1 min-h-0 grid grid-cols-10 grid-rows-9 ${
        embedded
          ? 'gap-1 sm:gap-1.5 lg:gap-2'
          : 'gap-1.5 md:gap-2 lg:gap-2.5 xl:gap-3'
      }`}
    >
      {NUMBERS_90.map((n) => {
        const visualState = getBarrelTileVisualState(
          n,
          calledSet,
          activeNumber,
          lastCalledNumber,
        );
        const isCalled = calledSet.has(n);
        const isActive = visualState === 'active';
        const isLatest = visualState === 'latest';
        const isGilded = isCalled || isActive;

        return (
          <div
            key={n}
            data-testid={`display-barrel-${n}`}
            data-called={isCalled ? 'true' : 'false'}
            data-active={isActive ? 'true' : 'false'}
            data-latest={isLatest ? 'true' : 'false'}
            data-tile-state={visualState}
            style={getTileStyle(visualState, theme)}
            className={`relative flex items-center justify-center transition-[transform,opacity] duration-300 ease-out ${
              isActive
                ? 'border-2 scale-[1.045] z-20'
                : isLatest
                  ? 'border-2 scale-[1.03] z-10'
                  : isCalled
                    ? 'border-[1.5px]'
                    : 'border'
            }`}
          >
            {/* Subtle compositor-only pulsing halo ring for the most recently drawn barrel */}
            {isLatest && (
              <span
                aria-hidden="true"
                style={{ borderRadius: theme.borderRadius || '12px' }}
                className="ny-latest-halo pointer-events-none absolute -inset-[3px] border-2 border-[#E6B856]"
              />
            )}

            {/* Delicate gilded metallic specular sheen on called tiles */}
            {isCalled && !isActive && (
              <span
                aria-hidden="true"
                style={{
                  borderRadius: theme.borderRadius || '12px',
                  background:
                    'linear-gradient(180deg, rgba(255, 250, 232, 0.34) 0%, rgba(255, 250, 232, 0) 48%)',
                }}
                className="pointer-events-none absolute inset-[1px]"
              />
            )}

            {/* Subtle 4-point festive starlight micro-detail in upper-right corner of gilded tiles */}
            {isGilded && (
              <svg
                aria-hidden="true"
                viewBox="0 0 12 12"
                className={`pointer-events-none absolute ${
                  embedded
                    ? 'top-0.5 right-0.5 w-2 h-2'
                    : 'top-1 right-1 w-2.5 h-2.5 lg:w-3 lg:h-3'
                }`}
              >
                <path
                  d="M6 0.6 L7.15 4.85 L11.4 6 L7.15 7.15 L6 11.4 L4.85 7.15 L0.6 6 L4.85 4.85 Z"
                  fill={
                    isActive
                      ? '#F5D68A'
                      : isLatest
                        ? '#8C2634'
                        : 'rgba(255, 250, 230, 0.85)'
                  }
                />
              </svg>
            )}

            {/* High-contrast tabular barrel numeral */}
            <span
              style={{
                fontVariantNumeric: 'tabular-nums',
                textShadow:
                  isCalled && !isActive
                    ? '0 1px 0 rgba(255, 246, 218, 0.42)'
                    : undefined,
              }}
              className={`relative leading-none tracking-tight ${
                isGilded ? 'font-extrabold' : 'font-bold'
              } ${
                embedded
                  ? 'text-[clamp(0.9rem,1.55vw,1.9rem)]'
                  : 'text-[clamp(1.2rem,2.15vw,2.7rem)]'
              }`}
            >
              {n}
            </span>
          </div>
        );
      })}
    </main>
  );
}
