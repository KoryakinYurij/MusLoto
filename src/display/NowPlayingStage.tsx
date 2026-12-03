import { Suspense, lazy, type RefObject } from 'react';
import type { DisplaySongInfo, DisplayTheme, PlaybackPhase } from '../types/show';
import { HeroBarrel2DFallback } from './HeroBarrel2DFallback';
import { LyricsPanel, useSongLyrics, type PreviewLyricsMode } from './LyricsPanel';

const LazyHeroBarrel3D = lazy(() =>
  import('./HeroBarrel3D').then((m) => ({ default: m.HeroBarrel3D })),
);

export type NowPlayingTransitionPhase = 'entering' | 'entered' | 'exiting';

export interface NowPlayingStageProps {
  song: DisplaySongInfo;
  cueSec: number | null;
  playbackPhase: PlaybackPhase;
  stagePhase: NowPlayingTransitionPhase;
  theme: DisplayTheme;
  projectorBrightness: number;
  embedded?: boolean;
  previewLyricsMode: PreviewLyricsMode;
  lyricsInventory: ReadonlySet<string> | null;
  eqCanvasRef: RefObject<HTMLCanvasElement | null>;
  eqEnergyRef: RefObject<number>;
  externalTimeSecRef?: RefObject<{ timeSec: number; updatedAtMs: number } | null>;
}

/**
 * Fullscreen Broadcast «Now Playing» Stage Takeover (M14 + M13 + M15).
 *
 * Layout (per client specification — NO artist photo, titles always shown):
 * - Left Column (~60%):
 *   - Top-Left: Editorial Artist name, monumental Song Title, refined 32-band warm-gold-to-spruce EQ.
 *   - Bottom-Left (`flex-1`): Synced offline `.lrc` karaoke lyrics (`LyricsPanel`).
 *   - Graceful fallback when NO lyrics exist: vertically centers Artist + Title + taller festive EQ.
 * - Right Column (~40%, strictly filter-free & backdrop-filter-free):
 *   - Hero 3D wooden+brass lotto barrel (`HeroBarrel3D`) + clean unboxed `Бочонок N` caption.
 */
export function NowPlayingStage({
  song,
  cueSec,
  playbackPhase,
  stagePhase,
  theme,
  projectorBrightness,
  embedded = false,
  previewLyricsMode,
  lyricsInventory,
  eqCanvasRef,
  eqEnergyRef,
  externalTimeSecRef,
}: NowPlayingStageProps) {
  const { parsed: parsedLyrics, isPreviewDemo } = useSongLyrics(
    song.n,
    previewLyricsMode,
    lyricsInventory,
  );

  const hasLyrics = Boolean(parsedLyrics && parsedLyrics.lines.length > 0);
  const isVisible = stagePhase === 'entered';

  return (
    <div
      data-testid="display-now-playing-overlay"
      data-lyrics-layout={hasLyrics ? 'with-lyrics' : 'centered-no-lyrics'}
      data-stage-phase={stagePhase}
      className={`${embedded ? 'absolute' : 'fixed'} inset-0 z-20 flex items-stretch pointer-events-none select-none overflow-hidden transition-[transform,opacity] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[transform,opacity]`}
      style={{
        opacity: isVisible ? 1 : 0,
        transform: isVisible
          ? 'translateY(0px) scale(1)'
          : stagePhase === 'exiting'
            ? 'translateY(14px) scale(0.985)'
            : 'translateY(18px) scale(0.985)',
        // Warm champagne radial scrim preserves photorealistic spruce/bokeh corners with zero backdrop-filter
        background:
          'radial-gradient(ellipse 78% 76% at 48% 50%, rgba(238, 231, 218, 0.90) 0%, rgba(234, 226, 213, 0.78) 54%, rgba(234, 226, 213, 0.22) 86%, rgba(234, 226, 213, 0) 100%)',
      }}
    >
      {/* Safe broadcast stage container tucked comfortably inside the spruce/bokeh border */}
      <div
        className={`w-full h-full flex flex-row items-stretch ${
          embedded
            ? 'px-[9.4%] pt-[7.4%] pb-[7.2%] gap-5 lg:gap-7'
            : 'px-[11.6%] pt-[10.4%] pb-[9.6%] gap-8 lg:gap-12 xl:gap-14'
        }`}
      >
        {/* LEFT COLUMN (~60%): Typography + Equalizer + Synced Lyrics (brightness-calibrated independently of WebGL) */}
        <div
          style={{
            filter: `brightness(var(--display-projector-brightness, ${projectorBrightness}))`,
          }}
          className={`flex-[1.48] min-w-0 flex flex-col ${
            hasLyrics ? 'justify-between' : 'justify-center'
          }`}
        >
          {/* Top-Left Song Header & Equalizer */}
          <div className={`min-w-0 flex flex-col ${hasLyrics ? 'shrink-0 gap-3 md:gap-4' : 'gap-5 md:gap-7'}`}>
            <div className="min-w-0 flex flex-col gap-1.5 md:gap-2.5">
              {song.artist && (
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rotate-45 bg-[#C69538] shrink-0"
                  />
                  <span
                    style={{ fontFamily: theme.fonts.body, color: '#5A4929' }}
                    className={`${
                      embedded
                        ? 'text-base md:text-lg lg:text-xl'
                        : 'text-xl md:text-2xl lg:text-[1.75rem]'
                    } font-semibold tracking-tight leading-snug truncate`}
                  >
                    {song.artist}
                  </span>
                </div>
              )}

              <h2
                data-testid="display-active-title"
                style={{
                  fontFamily: theme.fonts.display,
                  color: theme.colors.textPrimary,
                  textWrap: 'balance',
                }}
                className={`${
                  embedded
                    ? hasLyrics
                      ? 'text-[clamp(1.6rem,3.0vw,2.85rem)]'
                      : 'text-[clamp(1.9rem,3.5vw,3.35rem)]'
                    : hasLyrics
                      ? 'text-[clamp(2.2rem,4.0vw,4.25rem)]'
                      : 'text-[clamp(2.75rem,4.9vw,5.1rem)]'
                } font-extrabold tracking-tight leading-[1.07] line-clamp-2`}
              >
                {song.title}
              </h2>
            </div>

            {/* Refined 32-Band Festive Warm-Gold-to-Spruce Equalizer */}
            <div
              className={`w-full ${
                hasLyrics ? 'pt-0.5' : 'pt-1'
              }`}
            >
              <canvas
                ref={eqCanvasRef}
                data-testid="display-eq-canvas"
                aria-label="Эквалайзер звучащей песни"
                className={`w-full block ${
                  hasLyrics
                    ? embedded
                      ? 'h-9 md:h-11'
                      : 'h-12 md:h-15'
                    : embedded
                      ? 'h-16 md:h-22'
                      : 'h-24 md:h-30'
                }`}
              />
              {/* Delicate antique-gold baseline rule */}
              <div
                aria-hidden="true"
                className="mt-1.5 h-[1.5px] w-full bg-gradient-to-r from-[#C69538]/75 via-[#C69538]/40 to-transparent"
              />
            </div>
          </div>

          {/* Bottom-Left Spacious Lyrics Slot (M15) */}
          {hasLyrics && parsedLyrics && (
            <div className="flex-1 min-h-0 flex flex-col justify-center mt-3 md:mt-5 overflow-hidden">
              <LyricsPanel
                songNumber={song.n}
                parsed={parsedLyrics}
                cueSec={cueSec}
                playbackPhase={playbackPhase}
                isPreviewDemo={isPreviewDemo}
                externalTimeSecRef={externalTimeSecRef}
                theme={theme}
                embedded={embedded}
              />
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (~40%, full height): Hero 3D Wooden+Brass Lotto Barrel (strictly filter-free & backdrop-filter-free) */}
        <div className="flex-1 min-w-0 flex flex-col items-center justify-center">
          <Suspense
            fallback={
              <div
                data-testid="hero-barrel-3d"
                data-barrel-number={song.n}
                data-render-mode="svg-loading"
                className={`relative flex items-center justify-center select-none ${
                  embedded
                    ? 'w-full max-w-[280px] h-[min(54vh,270px)]'
                    : 'w-full max-w-[450px] h-[min(54vh,450px)]'
                }`}
              >
                <HeroBarrel2DFallback barrelNumber={song.n} />
              </div>
            }
          >
            <LazyHeroBarrel3D
              barrelNumber={song.n}
              eqEnergyRef={eqEnergyRef}
              embedded={embedded}
              className={
                embedded
                  ? 'w-full max-w-[280px] h-[min(54vh,270px)]'
                  : 'w-full max-w-[450px] h-[min(54vh,450px)]'
              }
            />
          </Suspense>

          {/* Clean unboxed editorial barrel caption */}
          <div
            style={{
              fontFamily: theme.fonts.display,
              color: theme.colors.textPrimary,
              filter: `brightness(var(--display-projector-brightness, ${projectorBrightness}))`,
            }}
            className={`${
              embedded ? 'mt-1 text-sm md:text-base' : 'mt-2 text-lg md:text-xl lg:text-2xl'
            } font-bold tracking-tight flex items-center justify-center gap-3 whitespace-nowrap`}
          >
            <span
              aria-hidden="true"
              className="h-px w-8 md:w-12 bg-gradient-to-r from-transparent to-[#B8862D]/70"
            />
            <span className="text-[#4B554E] font-semibold">Бочонок</span>
            <span
              data-testid="display-active-number"
              className="font-mono-tabular font-extrabold text-[#123328]"
            >
              {song.n}
            </span>
            <span
              aria-hidden="true"
              className="h-px w-8 md:w-12 bg-gradient-to-l from-transparent to-[#B8862D]/70"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
