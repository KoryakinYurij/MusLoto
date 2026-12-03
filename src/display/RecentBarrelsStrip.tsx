import { useMemo } from 'react';
import type { DisplayTheme } from '../types/show';
import { formatCalledCounter, getRecentCalledBarrels } from './boardHelpers';

interface RecentBarrelsStripProps {
  calledNumbers: readonly number[];
  activeNumber: number | null;
  theme: DisplayTheme;
  embedded?: boolean;
}

const OLDER_BARREL_COLORS = [
  '#153B2E',
  '#234639',
  '#355549',
  '#496459',
] as const;

/**
 * Refined bottom safe strip showing the 5 most recently called barrels (newest highlighted first)
 * alongside clean unboxed `Выпало X из 90` tabular typography (zero pill clutter).
 */
export function RecentBarrelsStrip({
  calledNumbers,
  activeNumber,
  theme,
  embedded = false,
}: RecentBarrelsStripProps) {
  const recentBarrels = useMemo(
    () => getRecentCalledBarrels(calledNumbers, 5),
    [calledNumbers],
  );
  const counterLabel = formatCalledCounter(calledNumbers.length, 90);

  return (
    <footer
      data-testid="display-recent-barrels"
      aria-label="Последние выпавшие бочонки и счёт игры"
      style={{
        background:
          'linear-gradient(90deg, rgba(235, 227, 213, 0) 0%, rgba(239, 232, 220, 0.76) 10%, rgba(239, 232, 220, 0.76) 90%, rgba(235, 227, 213, 0) 100%)',
      }}
      className={`mx-auto w-full ${
        embedded
          ? 'max-w-[64%] mt-2 pt-1.5 pb-0.5 px-3 gap-4'
          : 'max-w-[68%] mt-2.5 md:mt-3 pt-2 md:pt-2.5 pb-1 px-5 gap-6'
      } flex items-center justify-between border-t border-[#B08A42]/32 shrink-0`}
    >
      {/* Left: Last 5 called barrels (newest highlighted first) or quiet empty invitation */}
      <div className="flex items-center gap-2.5 md:gap-3.5 min-w-0">
        {recentBarrels.length === 0 ? (
          <p
            data-testid="display-recent-empty"
            style={{ color: theme.colors.textMuted }}
            className={`whitespace-nowrap font-medium ${
              embedded ? 'text-xs md:text-sm' : 'text-sm md:text-base lg:text-lg'
            }`}
          >
            Ожидаем первый бочонок
          </p>
        ) : (
          <>
            <span
              style={{ color: theme.colors.textMuted }}
              className={`whitespace-nowrap shrink-0 font-medium ${
                embedded ? 'text-xs md:text-sm' : 'text-sm md:text-base lg:text-lg'
              }`}
            >
              Последние:
            </span>
            <ol
              data-testid="display-recent-barrels-list"
              aria-label="Последние 5 выпавших бочонков"
              className="flex items-center gap-2 md:gap-3 min-w-0"
            >
              {recentBarrels.map((barrel, index) => {
                const isNewest = index === 0;
                const isActive = activeNumber === barrel;

                return (
                  <li
                    key={barrel}
                    data-testid={`display-recent-barrel-${index}`}
                    data-barrel={barrel}
                    data-newest={isNewest ? 'true' : 'false'}
                    className="flex items-center gap-2 md:gap-3 shrink-0"
                  >
                    {index > 0 && (
                      <span
                        aria-hidden="true"
                        className="text-[#B8892D] font-bold select-none"
                      >
                        ·
                      </span>
                    )}

                    {isNewest ? (
                      <span
                        style={{
                          fontFamily: theme.fonts.display,
                          fontVariantNumeric: 'tabular-nums',
                          background: isActive
                            ? 'linear-gradient(155deg, #1E5341 0%, #153B2E 100%)'
                            : 'linear-gradient(150deg, #F1CE78 0%, #DCA843 52%, #C48C29 100%)',
                          borderColor: isActive ? '#E5BC61' : '#8C2634',
                          color: isActive ? '#FAF4E8' : '#16261E',
                          boxShadow:
                            'inset 0 1px 0 rgba(255, 250, 232, 0.72), 0 2px 6px rgba(132, 88, 18, 0.20)',
                        }}
                        className={`inline-flex items-center justify-center rounded-lg border-[1.5px] font-extrabold leading-none whitespace-nowrap ${
                          embedded
                            ? 'min-w-[1.9rem] h-6 px-1.5 text-sm md:text-base'
                            : 'min-w-[2.35rem] md:min-w-[2.7rem] h-7 md:h-9 px-2 text-base md:text-xl lg:text-2xl'
                        }`}
                      >
                        {barrel}
                      </span>
                    ) : (
                      <span
                        style={{
                          fontFamily: theme.fonts.display,
                          fontVariantNumeric: 'tabular-nums',
                          color:
                            OLDER_BARREL_COLORS[index - 1] ??
                            OLDER_BARREL_COLORS[OLDER_BARREL_COLORS.length - 1],
                        }}
                        className={`font-bold leading-none whitespace-nowrap ${
                          embedded
                            ? 'text-sm md:text-base'
                            : 'text-base md:text-xl lg:text-2xl'
                        }`}
                      >
                        {barrel}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>

      {/* Right: Clean unboxed counter */}
      <div
        data-testid="display-called-counter"
        style={{
          color: theme.colors.textPrimary,
          fontFamily: theme.fonts.mono,
          fontVariantNumeric: 'tabular-nums',
        }}
        className={`font-semibold whitespace-nowrap shrink-0 ${
          embedded ? 'text-xs md:text-sm' : 'text-sm md:text-base lg:text-lg'
        }`}
      >
        {counterLabel}
      </div>
    </footer>
  );
}
