import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import type { DisplaySnapshot, DisplaySongInfo, DisplayTheme } from '../types/show';
import { LottoSyncClient } from '../sync/syncChannel';
import { NewYearBackdrop } from '../display/NewYearBackdrop';
import { SnowCanvas } from '../display/SnowCanvas';
import { DisplayPreviewBar } from '../display/DisplayPreviewBar';
import { BarrelBoard } from '../display/BarrelBoard';
import { RecentBarrelsStrip } from '../display/RecentBarrelsStrip';
import { FestiveOrnamentsSvg } from '../display/FestiveOrnamentsSvg';
import { NowPlayingStage, type NowPlayingTransitionPhase } from '../display/NowPlayingStage';
import { clearLyricsCache, type PreviewLyricsMode } from '../display/LyricsPanel';
import { computeBassEqEnergy } from '../display/barrel3dMath';
import {
  buildPreviewSnapshot,
  clampBarrelNumber,
  clampProjectorBrightness,
  createInitialPreviewState,
  generateSimulatedEqFrame,
  pickRandomBarrels,
} from '../display/previewState';
import {
  DEFAULT_NEW_YEAR_THEME,
  PROJECTOR_BRIGHTNESS_DEFAULT,
  PROJECTOR_BRIGHTNESS_STORAGE_KEY,
  type DisplayCatalogSong,
  type DisplayPreviewScene,
  type DisplayPreviewState,
} from '../display/types';

function readInitialPreviewEnabled(embedded: boolean): boolean {
  if (embedded || typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('preview') === '1';
  } catch {
    return false;
  }
}

function readStoredBrightness(): number {
  if (typeof window === 'undefined') return PROJECTOR_BRIGHTNESS_DEFAULT;
  try {
    const raw = window.localStorage.getItem(PROJECTOR_BRIGHTNESS_STORAGE_KEY);
    if (!raw) return PROJECTOR_BRIGHTNESS_DEFAULT;
    const parsed = Number.parseFloat(raw);
    return clampProjectorBrightness(parsed);
  } catch {
    return PROJECTOR_BRIGHTNESS_DEFAULT;
  }
}

/**
 * Fullscreen Audience Projector Board (/display)
 * - ZERO AudioContext, ZERO sound emitted.
 * - Themeable via /theme/theme.json & /theme/new-year-bg.jpg without rebuild.
 * - Syncs instantaneously via BroadcastChannel + WebSocket snapshot fallback.
 * - 32-band 60fps Canvas equalizer interpolated from 30Hz AnalyserNode frames with smooth decay.
 * - Hidden Preview Sandbox (`?preview=1` or `Shift+P`) operates strictly locally without mutating server state.
 */
interface DisplayPageProps {
  embedded?: boolean;
}

export function DisplayPage({ embedded = false }: DisplayPageProps) {
  const [theme, setTheme] = useState<DisplayTheme>(DEFAULT_NEW_YEAR_THEME);
  const [catalog, setCatalog] = useState<DisplayCatalogSong[]>([]);
  const [lyricsInventory, setLyricsInventory] = useState<ReadonlySet<string> | null>(null);
  const [liveSnapshot, setLiveSnapshot] = useState<DisplaySnapshot>({
    seq: 0,
    gameId: '',
    calledNumbers: [],
    lastCalledNumber: null,
    activeSong: null,
    playbackPhase: 'locked',
    showTitlesOnDisplay: true,
    bannerVisible: false,
    updatedAt: '',
  });
  const [preview, setPreview] = useState<DisplayPreviewState>(() =>
    createInitialPreviewState(readInitialPreviewEnabled(embedded)),
  );
  const [projectorBrightness, setProjectorBrightness] = useState<number>(readStoredBrightness);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetBandsRef = useRef<number[]>(new Array(32).fill(0));
  const smoothedBandsRef = useRef<number[]>(new Array(32).fill(0));
  const eqActiveRef = useRef<boolean>(false);
  const eqEnergyRef = useRef<number>(0);
  const externalTimeSecRef = useRef<{ timeSec: number; updatedAtMs: number } | null>(null);
  const lastEqTimeRef = useRef<number>(0);
  const lastSeqRef = useRef<number>(-1);
  const lastGameIdRef = useRef<string>('');
  const lastActiveSongNumberRef = useRef<number | null>(null);
  const mouseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enterRaf2Ref = useRef<number>(0);
  const previewEnabledRef = useRef<boolean>(preview.enabled);

  useEffect(() => {
    previewEnabledRef.current = preview.enabled;
  }, [preview.enabled]);

  // Persist projector brightness calibration locally for venue use
  const handleBrightnessChange = useCallback((nextValue: number) => {
    const clamped = clampProjectorBrightness(nextValue);
    setProjectorBrightness(clamped);
    try {
      window.localStorage.setItem(PROJECTOR_BRIGHTNESS_STORAGE_KEY, String(clamped));
    } catch {
      // ignore storage restrictions
    }
  }, []);

  // Load swappable theme config
  useEffect(() => {
    void fetch('/api/theme')
      .then((res) => (res.ok ? (res.json() as Promise<DisplayTheme>) : null))
      .then((loaded) => {
        if (loaded && loaded.colors) setTheme(loaded);
      })
      .catch(() => {});
  }, []);

  // Shift+P keyboard shortcut toggles discreet preview sandbox
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.code === 'KeyP') {
        ev.preventDefault();
        setPreview((prev) => ({ ...prev, enabled: !prev.enabled }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Sync via BroadcastChannel + WebSocket + initial HTTP fallback on reload
  useEffect(() => {
    const applySnapshot = (incoming: DisplaySnapshot) => {
      if (
        incoming.gameId === lastGameIdRef.current &&
        incoming.seq < lastSeqRef.current
      ) {
        return;
      }
      lastSeqRef.current = incoming.seq;
      lastGameIdRef.current = incoming.gameId;
      const incomingSongNum = incoming.activeSong?.n ?? null;
      if (incomingSongNum !== lastActiveSongNumberRef.current || incoming.playbackPhase !== 'song') {
        lastActiveSongNumberRef.current = incomingSongNum;
        externalTimeSecRef.current = null;
      }
      const maybeTime = (incoming as DisplaySnapshot & { currentTimeSec?: unknown }).currentTimeSec;
      if (typeof maybeTime === 'number' && Number.isFinite(maybeTime)) {
        externalTimeSecRef.current = { timeSec: maybeTime, updatedAtMs: performance.now() };
      }
      setLiveSnapshot(incoming);
    };

    const loadLyricsInventory = () => {
      void fetch('/api/media-inventory')
        .then((res) => (res.ok ? (res.json() as Promise<{ lyrics?: unknown }>) : null))
        .then((data) => {
          if (data && Array.isArray(data.lyrics)) {
            setLyricsInventory(
              new Set(data.lyrics.filter((item): item is string => typeof item === 'string')),
            );
          } else {
            setLyricsInventory(new Set());
          }
        })
        .catch(() => {
          setLyricsInventory((prev) => prev ?? new Set());
        });
    };

    const loadShowCatalog = () => {
      void fetch('/api/show')
        .then((res) => (res.ok ? res.json() : null))
        .then((show) => {
          if (show && Array.isArray(show.songs)) {
            setCatalog(
              show.songs.map((s: { n: number; artist?: string; title?: string; cue?: number | null }) => ({
                n: s.n,
                artist: s.artist ?? '',
                title: s.title ?? '',
                cue: s.cue ?? null,
              })),
            );
          }
        })
        .catch(() => {});
    };

    loadLyricsInventory();

    const sync = new LottoSyncClient('display', {
      onSnapshot: applySnapshot,
      onEqFrame: (bands, active) => {
        if (previewEnabledRef.current) return;
        eqActiveRef.current = active;
        lastEqTimeRef.current = performance.now();
        for (let i = 0; i < 32; i++) {
          targetBandsRef.current[i] = bands[i] ?? 0;
        }
      },
      onShowUpdated: () => {
        void fetch('/api/theme')
          .then((res) => (res.ok ? (res.json() as Promise<DisplayTheme>) : null))
          .then((loaded) => {
            if (loaded && loaded.colors) setTheme(loaded);
          })
          .catch(() => {});
        clearLyricsCache();
        loadShowCatalog();
        loadLyricsInventory();
        sync.sendHello();
      },
    });

    // Hydrate from server API immediately on cold reload in case console hasn't replied yet
    void Promise.all([fetch('/api/game-state'), fetch('/api/show')])
      .then(async ([gRes, sRes]) => {
        if (!gRes.ok || !sRes.ok) return;
        const game = await gRes.json();
        const show = await sRes.json();
        if (Array.isArray(show.songs)) {
          setCatalog(
            show.songs.map((s: { n: number; artist?: string; title?: string; cue?: number | null }) => ({
              n: s.n,
              artist: s.artist ?? '',
              title: s.title ?? '',
              cue: s.cue ?? null,
            })),
          );
        }
        const activeSongEntry =
          game.activeSongNumber !== null
            ? show.songs.find((s: { n: number }) => s.n === game.activeSongNumber) ?? null
            : null;
        applySnapshot({
          seq: game.seq ?? 0,
          gameId: game.gameId ?? '',
          calledNumbers: Array.isArray(game.calledOrder)
            ? game.calledOrder.map((c: { n: number }) => c.n)
            : [],
          lastCalledNumber: game.lastCalledNumber ?? null,
          activeSong: activeSongEntry
            ? {
                n: activeSongEntry.n,
                artist: activeSongEntry.artist,
                title: activeSongEntry.title,
                displayLabel: activeSongEntry.artist
                  ? `${activeSongEntry.artist} — ${activeSongEntry.title}`
                  : activeSongEntry.title,
              }
            : null,
          playbackPhase: game.playbackPhase ?? 'locked',
          showTitlesOnDisplay: game.showTitlesOnDisplay ?? true,
          bannerVisible: game.playbackPhase === 'song' && activeSongEntry !== null,
          updatedAt: game.updatedAt ?? '',
        });
      })
      .catch(() => {});

    return () => sync.dispose();
  }, []);

  // Track fullscreen state
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Compute effective snapshot (strictly local override in preview mode)
  const snapshot = useMemo<DisplaySnapshot>(
    () => (preview.enabled ? buildPreviewSnapshot(preview, catalog) : liveSnapshot),
    [preview, catalog, liveSnapshot],
  );

  const isStageTakeover = Boolean(snapshot.bannerVisible && snapshot.activeSong);

  // Drive simulated 32-band EQ frames locally when preview mode is active
  useEffect(() => {
    if (!preview.enabled) return;

    if (!preview.simulateEq || !isStageTakeover) {
      eqActiveRef.current = false;
      for (let i = 0; i < 32; i++) {
        targetBandsRef.current[i] = 0;
      }
      return;
    }

    let timerId = 0;
    const step = () => {
      const now = performance.now();
      generateSimulatedEqFrame(now / 1000, targetBandsRef.current);
      eqActiveRef.current = true;
      lastEqTimeRef.current = now;
      timerId = window.setTimeout(step, 33);
    };
    step();

    return () => {
      window.clearTimeout(timerId);
    };
  }, [preview.enabled, preview.simulateEq, isStageTakeover]);

  // 60fps interpolated Canvas 32-band equalizer with smooth gravity settling when idle
  useEffect(() => {
    let rafId = 0;
    const render = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const rect = canvas.getBoundingClientRect();
          const targetW = Math.max(1, Math.round(rect.width * dpr));
          const targetH = Math.max(1, Math.round(rect.height * dpr));
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }

          ctx.clearRect(0, 0, targetW, targetH);

          const now = performance.now();
          const stale = now - lastEqTimeRef.current > 350;
          const isLive = eqActiveRef.current && !stale;

          const barCount = 32;
          const gap = Math.max(4, Math.round(targetW * 0.006));
          const barWidth = (targetW - gap * (barCount - 1)) / barCount;

          const grad = ctx.createLinearGradient(0, targetH, 0, 0);
          grad.addColorStop(0, theme.colors.eqStart);
          grad.addColorStop(1, theme.colors.eqEnd);
          ctx.fillStyle = grad;

          for (let i = 0; i < barCount; i++) {
            const rawTarget = isLive ? (targetBandsRef.current[i] ?? 0) / 255 : 0;
            const prev = smoothedBandsRef.current[i];
            // Fast attack, smooth decay
            const next =
              rawTarget > prev
                ? prev + (rawTarget - prev) * 0.45
                : prev * 0.86;
            smoothedBandsRef.current[i] = next < 0.008 ? 0 : next;

            const h = Math.max(4 * dpr, smoothedBandsRef.current[i] * targetH);
            const x = i * (barWidth + gap);
            const y = targetH - h;
            const radius = Math.min(barWidth / 2, 4 * dpr);

            ctx.beginPath();
            ctx.roundRect(x, y, barWidth, h, [radius, radius, 2, 2]);
            ctx.fill();
          }

          // Feed normalized bass energy to HeroBarrel3D ref (zero React re-renders)
          eqEnergyRef.current = computeBassEqEnergy(smoothedBandsRef.current, isLive, true);
        }
      }
      rafId = window.requestAnimationFrame(render);
    };

    if (isStageTakeover) {
      rafId = window.requestAnimationFrame(render);
    } else {
      eqEnergyRef.current = 0;
    }
    return () => {
      window.cancelAnimationFrame(rafId);
      eqEnergyRef.current = 0;
    };
  }, [isStageTakeover, theme.colors.eqEnd, theme.colors.eqStart]);

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      const winWithScreens = window as Window & {
        getScreenDetails?: () => Promise<{ currentScreen: unknown }>;
      };
      if (typeof winWithScreens.getScreenDetails === 'function') {
        try {
          const details = await winWithScreens.getScreenDetails();
          const el = document.documentElement as HTMLElement & {
            requestFullscreen: (opts?: { screen?: unknown }) => Promise<void>;
          };
          await el.requestFullscreen({ screen: details.currentScreen });
          return;
        } catch {
          // fallback to standard fullscreen
        }
      }
      await document.documentElement.requestFullscreen();
    } catch {
      // ignore if disallowed
    }
  };

  const handleMouseMove = () => {
    setShowControls(true);
    if (mouseTimerRef.current) clearTimeout(mouseTimerRef.current);
    mouseTimerRef.current = setTimeout(() => setShowControls(false), 2400);
  };

  // Preview toolbar handlers (strictly local state)
  const handlePreviewSceneChange = useCallback((scene: DisplayPreviewScene) => {
    setPreview((prev) => ({ ...prev, scene }));
  }, []);

  const handlePreviewBarrelChange = useCallback((barrelNumber: number) => {
    setPreview((prev) => ({ ...prev, barrelNumber: clampBarrelNumber(barrelNumber) }));
  }, []);

  const handlePreviewMarkRandom12 = useCallback(() => {
    setPreview((prev) => {
      const fresh = pickRandomBarrels(12, []);
      return {
        ...prev,
        calledNumbers: fresh,
        barrelNumber: fresh[fresh.length - 1] ?? prev.barrelNumber,
      };
    });
  }, []);

  const handlePreviewReset = useCallback(() => {
    setPreview((prev) => ({
      ...prev,
      scene: 'grid',
      calledNumbers: [],
      barrelNumber: 16,
    }));
  }, []);

  const handlePreviewToggleEq = useCallback(() => {
    setPreview((prev) => ({ ...prev, simulateEq: !prev.simulateEq }));
  }, []);

  const handlePreviewClose = useCallback(() => {
    setPreview((prev) => ({ ...prev, enabled: false }));
  }, []);

  const activeNumber = snapshot.playbackPhase === 'song' ? snapshot.activeSong?.n ?? null : null;
  const [renderedSong, setRenderedSong] = useState<DisplaySongInfo | null>(
    isStageTakeover ? snapshot.activeSong : null,
  );
  const [stagePhase, setStagePhase] = useState<NowPlayingTransitionPhase>(
    isStageTakeover ? 'entered' : 'exiting',
  );

  // Smooth compositor-only mount/enter/exit choreography without external runtime dependencies
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (isStageTakeover && snapshot.activeSong) {
      setRenderedSong(snapshot.activeSong);
      if (prefersReduced) {
        setStagePhase('entered');
        return;
      }
      setStagePhase((prev) => (prev === 'entered' ? 'entered' : 'entering'));
      const raf1 = window.requestAnimationFrame(() => {
        const raf2 = window.requestAnimationFrame(() => {
          setStagePhase('entered');
        });
        enterRaf2Ref.current = raf2;
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (enterRaf2Ref.current) {
          window.cancelAnimationFrame(enterRaf2Ref.current);
          enterRaf2Ref.current = 0;
        }
      };
    }

    if (renderedSong) {
      setStagePhase('exiting');
      const exitDelayMs = prefersReduced ? 20 : 420;
      const timer = window.setTimeout(() => {
        setRenderedSong(null);
      }, exitDelayMs);
      return () => window.clearTimeout(timer);
    }
  }, [isStageTakeover, snapshot.activeSong]);

  const previewLyricsMode: PreviewLyricsMode = !preview.enabled
    ? 'live'
    : preview.scene === 'song-lyrics'
      ? 'lyrics'
      : 'plain';

  const activeSongCue = useMemo<number | null>(() => {
    const n = (snapshot.activeSong ?? renderedSong)?.n;
    if (!n) return null;
    const match = catalog.find((s) => s.n === n);
    return typeof match?.cue === 'number' && Number.isFinite(match.cue) ? match.cue : null;
  }, [catalog, snapshot.activeSong, renderedSong]);

  const rootStyle = {
    '--display-projector-brightness': String(projectorBrightness),
    backgroundColor: '#E5DCCB',
    color: theme.colors.textPrimary,
    fontFamily: theme.fonts.body,
  } as CSSProperties;

  return (
    <div
      data-testid="audience-display-root"
      data-called-count={snapshot.calledNumbers.length}
      data-preview-mode={preview.enabled ? 'true' : 'false'}
      data-stage-mode={isStageTakeover ? 'now-playing' : 'grid'}
      onMouseMove={handleMouseMove}
      style={rootStyle}
      className={`relative ${embedded ? 'h-full w-full' : 'h-screen w-screen'} overflow-hidden flex flex-col select-none`}
    >
      {/* Photorealistic studio spruce + warm golden bokeh backdrop with projector brightness trim */}
      <NewYearBackdrop theme={theme} brightness={projectorBrightness} />

      {/* Subtle atmospheric snowfall & warm golden bokeh overlay */}
      <SnowCanvas embedded={embedded} />

      {/* Delicate handcrafted SVG holiday ornaments strictly in upper outer margins */}
      <FestiveOrnamentsSvg embedded={embedded} brightness={projectorBrightness} />

      {/* Calibrated 90-barrel board stage — smoothly recedes via compositor-only transform+opacity during Now Playing */}
      <div
        data-testid="display-grid-stage"
        aria-hidden={isStageTakeover ? 'true' : undefined}
        style={{
          opacity: isStageTakeover ? 0.14 : 1,
          transform: isStageTakeover
            ? 'scale(0.92) translateY(14px)'
            : 'scale(1) translateY(0px)',
        }}
        className={`relative z-10 flex-1 min-h-0 flex flex-col transition-[transform,opacity] duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[transform,opacity] ${
          embedded ? 'px-[9.5%] pt-[6.5%] pb-[7.2%]' : 'px-[11.2%] pt-[8.4%] pb-[9.2%]'
        }`}
      >
        <div
          style={{
            filter: `brightness(var(--display-projector-brightness, ${projectorBrightness}))`,
          }}
          className="flex-1 min-h-0 flex flex-col"
        >
          {/* Festive editorial header centered in the clear cream corridor between upper spruce corners */}
          <header
            data-testid="display-board-header"
            className={`mx-auto w-full ${
              embedded ? 'max-w-[68%] mb-2' : 'max-w-[64%] mb-2.5 md:mb-3'
            } flex items-center justify-center gap-3 md:gap-4 shrink-0`}
          >
            <span
              aria-hidden="true"
              className="hidden sm:block h-px flex-1 max-w-[96px] bg-gradient-to-r from-transparent to-[#B8882F]/65"
            />
            <span
              aria-hidden="true"
              className="hidden sm:block w-1.5 h-1.5 rotate-45 bg-[#C69538]/85 shrink-0"
            />
            <h1
              style={{ fontFamily: theme.fonts.display, color: theme.colors.textPrimary }}
              className={`${
                embedded
                  ? 'text-lg md:text-xl lg:text-2xl'
                  : 'text-xl md:text-2xl lg:text-3xl xl:text-[2.1rem]'
              } font-extrabold tracking-tight leading-none whitespace-nowrap`}
            >
              Музыкальное лото
            </h1>
            <span
              aria-hidden="true"
              className="hidden sm:block w-1.5 h-1.5 rotate-45 bg-[#C69538]/85 shrink-0"
            />
            <span
              aria-hidden="true"
              className="hidden sm:block h-px flex-1 max-w-[96px] bg-gradient-to-l from-transparent to-[#B8882F]/65"
            />
          </header>

          {/* Fullscreen 10 x 9 Grid of 90 Barrels («бегунки») */}
          <BarrelBoard
            calledNumbers={snapshot.calledNumbers}
            activeNumber={activeNumber}
            lastCalledNumber={snapshot.lastCalledNumber}
            theme={theme}
            embedded={embedded}
          />

          {/* Compact bottom safe strip: Last 5 Called Barrels + unboxed counter */}
          <RecentBarrelsStrip
            calledNumbers={snapshot.calledNumbers}
            activeNumber={activeNumber}
            theme={theme}
            embedded={embedded}
          />
        </div>
      </div>

      {/* Fullscreen Now Playing Stage Takeover (M14 + M13 + M15 — root sibling so WebGL stays filter-free) */}
      {renderedSong && (
        <NowPlayingStage
          song={renderedSong}
          cueSec={activeSongCue}
          playbackPhase={snapshot.playbackPhase}
          stagePhase={stagePhase}
          theme={theme}
          projectorBrightness={projectorBrightness}
          embedded={embedded}
          previewLyricsMode={previewLyricsMode}
          lyricsInventory={lyricsInventory}
          eqCanvasRef={canvasRef}
          eqEnergyRef={eqEnergyRef}
          externalTimeSecRef={externalTimeSecRef}
        />
      )}

      {/* Hidden-by-default Preview & Projector Calibration Bar (?preview=1 or Shift+P) */}
      {preview.enabled && (
        <DisplayPreviewBar
          preview={preview}
          brightness={projectorBrightness}
          embedded={embedded}
          onSceneChange={handlePreviewSceneChange}
          onBarrelChange={handlePreviewBarrelChange}
          onMarkRandom12={handlePreviewMarkRandom12}
          onResetPreview={handlePreviewReset}
          onToggleSimulateEq={handlePreviewToggleEq}
          onBrightnessChange={handleBrightnessChange}
          onClose={handlePreviewClose}
        />
      )}

      {/* Discreet fullscreen toggle (appears only on mouse movement) */}
      <button
        type="button"
        onClick={() => void handleToggleFullscreen()}
        aria-label={isFullscreen ? 'Выйти из полноэкранного режима' : 'Развернуть табло во весь экран'}
        className={`${embedded ? 'absolute' : 'fixed'} top-4 right-4 z-30 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#153B2E]/90 border border-[#DFB459]/45 text-xs font-medium text-[#FAF4E8] shadow-md transition-opacity cursor-pointer whitespace-nowrap ${
          showControls ? 'opacity-100' : 'opacity-0 focus:opacity-100'
        }`}
      >
        {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        <span>{isFullscreen ? 'Свернуть' : 'Во весь экран (F11)'}</span>
      </button>
    </div>
  );
}
