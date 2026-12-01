import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import type { DisplaySnapshot, DisplayTheme } from '../types/show';
import { LottoSyncClient } from '../sync/syncChannel';

const FALLBACK_THEME: DisplayTheme = {
  id: 'concert-slate-gold',
  name: 'Концертный графит и золото',
  background: {
    type: 'gradient',
    value: 'radial-gradient(ellipse at 50% 0%, #172033 0%, #0D111A 60%, #080B12 100%)',
    mediaUrl: null,
  },
  colors: {
    surface: '#141B29',
    surfaceBorder: 'rgba(255, 255, 255, 0.08)',
    textPrimary: '#F8FAFC',
    textMuted: '#94A3B8',
    accent: '#EAB308',
    accentText: '#0B0F17',
    calledBg: '#1A2233',
    calledText: '#475569',
    calledStrike: '#EAB308',
    activeBg: '#10B981',
    activeText: '#062118',
    eqStart: '#EAB308',
    eqEnd: '#10B981',
  },
  fonts: {
    display: "'Manrope', sans-serif",
    body: "'Golos Text', sans-serif",
    mono: "'JetBrains Mono', monospace",
  },
  borderRadius: '12px',
};

const NUMBERS_90 = Array.from({ length: 90 }, (_, i) => i + 1);

/**
 * Fullscreen Audience Projector Board (/display)
 * - ZERO AudioContext, ZERO sound emitted.
 * - Themeable via /theme/theme.json without touching logic.
 * - Syncs instantaneously via BroadcastChannel + WebSocket snapshot fallback.
 * - 32-band 60fps Canvas equalizer interpolated from 30Hz AnalyserNode frames with smooth decay.
 */
interface DisplayPageProps {
  embedded?: boolean;
}

export function DisplayPage({ embedded = false }: DisplayPageProps) {
  const [theme, setTheme] = useState<DisplayTheme>(FALLBACK_THEME);
  const [snapshot, setSnapshot] = useState<DisplaySnapshot>({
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
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetBandsRef = useRef<number[]>(new Array(32).fill(0));
  const smoothedBandsRef = useRef<number[]>(new Array(32).fill(0));
  const eqActiveRef = useRef<boolean>(false);
  const lastEqTimeRef = useRef<number>(0);
  const lastSeqRef = useRef<number>(-1);
  const lastGameIdRef = useRef<string>('');
  const mouseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load swappable theme config
  useEffect(() => {
    void fetch('/api/theme')
      .then((res) => (res.ok ? (res.json() as Promise<DisplayTheme>) : null))
      .then((loaded) => {
        if (loaded && loaded.colors) setTheme(loaded);
      })
      .catch(() => {});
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
      setSnapshot(incoming);
    };

    const sync = new LottoSyncClient('display', {
      onSnapshot: applySnapshot,
      onEqFrame: (bands, active) => {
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
        sync.sendHello();
      },
    });

    // Hydrate from server API immediately on cold reload in case console hasn't replied yet
    void Promise.all([fetch('/api/game-state'), fetch('/api/show')])
      .then(async ([gRes, sRes]) => {
        if (!gRes.ok || !sRes.ok) return;
        const game = await gRes.json();
        const show = await sRes.json();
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
        }
      }
      rafId = window.requestAnimationFrame(render);
    };

    if (snapshot.bannerVisible) {
      rafId = window.requestAnimationFrame(render);
    }
    return () => window.cancelAnimationFrame(rafId);
  }, [snapshot.bannerVisible, theme.colors.eqEnd, theme.colors.eqStart]);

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

  const calledSet = new Set(snapshot.calledNumbers);
  const activeNumber = snapshot.playbackPhase === 'song' ? snapshot.activeSong?.n ?? null : null;

  return (
    <div
      data-testid="audience-display-root"
      data-called-count={snapshot.calledNumbers.length}
      onMouseMove={handleMouseMove}
      style={{
        background:
          theme.background.type === 'gradient' || theme.background.type === 'solid'
            ? theme.background.value
            : '#0D111A',
        color: theme.colors.textPrimary,
        fontFamily: theme.fonts.body,
      }}
      className={`relative ${embedded ? 'h-full w-full' : 'h-screen w-screen'} overflow-hidden flex flex-col select-none p-5 md:p-7`}
    >
      {/* Optional theme image/video background */}
      {theme.background.type === 'image' && theme.background.mediaUrl && (
        <img
          src={theme.background.mediaUrl}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
        />
      )}
      {theme.background.type === 'video' && theme.background.mediaUrl && (
        <video
          src={theme.background.mediaUrl}
          autoPlay
          loop
          muted
          playsInline
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
        />
      )}

      {/* Subtle header bar */}
      <header className="relative z-10 flex items-baseline justify-between mb-4 shrink-0">
        <h1
          style={{ fontFamily: theme.fonts.display }}
          className="text-2xl md:text-3xl font-extrabold tracking-tight"
        >
          Музыкальное лото
        </h1>
        <div
          style={{ color: theme.colors.textMuted, fontFamily: theme.fonts.mono }}
          className="text-sm md:text-base font-semibold tabular-nums"
        >
          Выпало {snapshot.calledNumbers.length} из 90
        </div>
      </header>

      {/* Fullscreen 10 x 9 Grid of 90 Barrels */}
      <main
        data-testid="display-barrel-grid"
        className="relative z-10 flex-1 min-h-0 grid grid-cols-10 grid-rows-9 gap-2 md:gap-2.5"
      >
        {NUMBERS_90.map((n) => {
          const isCalled = calledSet.has(n);
          const isActive = activeNumber === n;
          const isLatest = snapshot.lastCalledNumber === n && isCalled;

          return (
            <div
              key={n}
              data-testid={`display-barrel-${n}`}
              data-called={isCalled ? 'true' : 'false'}
              data-active={isActive ? 'true' : 'false'}
              style={{
                borderRadius: theme.borderRadius,
                backgroundColor: isActive
                  ? theme.colors.activeBg
                  : isCalled
                    ? theme.colors.calledBg
                    : theme.colors.surface,
                borderColor: isActive
                  ? theme.colors.activeBg
                  : isLatest
                    ? theme.colors.accent
                    : theme.colors.surfaceBorder,
                color: isActive
                  ? theme.colors.activeText
                  : isCalled
                    ? theme.colors.calledText
                    : theme.colors.textPrimary,
                fontFamily: theme.fonts.display,
              }}
              className={`relative flex items-center justify-center border transition-transform duration-300 ${
                isActive ? 'scale-[1.04] z-10 shadow-lg' : ''
              }`}
            >
              <span className="font-mono-tabular text-2xl md:text-3xl lg:text-4xl font-extrabold leading-none">
                {n}
              </span>

              {/* Crisp diagonal strike for called barrels */}
              {isCalled && !isActive && (
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: theme.colors.calledStrike }}
                  className="pointer-events-none absolute w-[72%] h-[3px] rounded-full -rotate-18 opacity-80"
                />
              )}
            </div>
          );
        })}
      </main>

      {/* Now Playing Stage Overlay (Giant Barrel + Song Title + 32-Band Equalizer) */}
      {snapshot.bannerVisible && snapshot.activeSong && (
        <div
          data-testid="display-now-playing-overlay"
          className={`${embedded ? 'absolute' : 'fixed'} inset-x-0 bottom-0 z-20 px-6 md:px-12 pb-6 md:pb-10 pt-20 bg-gradient-to-t from-black/92 via-black/75 to-transparent flex items-end justify-center pointer-events-none`}
        >
          <div
            style={{
              backgroundColor: 'rgba(13, 17, 26, 0.94)',
              borderColor: theme.colors.accent,
              borderRadius: '20px',
            }}
            className="w-full max-w-5xl border-2 px-7 py-6 shadow-2xl flex flex-col md:flex-row items-center gap-7"
          >
            {/* Giant Barrel Number */}
            <div
              style={{
                backgroundColor: theme.colors.accent,
                color: theme.colors.accentText,
                fontFamily: theme.fonts.display,
              }}
              className="w-28 h-28 md:w-32 md:h-32 rounded-2xl flex flex-col items-center justify-center shrink-0 shadow-lg"
            >
              <span className="text-xs font-bold uppercase tracking-wider opacity-80">Бочонок</span>
              <span
                data-testid="display-active-number"
                className="font-mono-tabular text-5xl md:text-6xl font-extrabold leading-none mt-0.5"
              >
                {snapshot.activeSong.n}
              </span>
            </div>

            {/* Song Title + Live 32-Band Canvas Equalizer */}
            <div className="flex-1 min-w-0 w-full flex flex-col gap-4">
              {snapshot.showTitlesOnDisplay ? (
                <div className="min-w-0">
                  {snapshot.activeSong.artist && (
                    <div
                      style={{ color: theme.colors.textMuted }}
                      className="text-lg md:text-xl font-medium truncate"
                    >
                      {snapshot.activeSong.artist}
                    </div>
                  )}
                  <div
                    data-testid="display-active-title"
                    style={{ fontFamily: theme.fonts.display, color: theme.colors.textPrimary }}
                    className="text-3xl md:text-5xl font-extrabold tracking-tight leading-tight truncate"
                  >
                    {snapshot.activeSong.title}
                  </div>
                </div>
              ) : (
                <div
                  data-testid="display-title-hidden"
                  style={{ fontFamily: theme.fonts.display, color: theme.colors.textMuted }}
                  className="text-2xl md:text-3xl font-bold tracking-tight"
                >
                  Угадайте песню…
                </div>
              )}

              <canvas
                ref={canvasRef}
                data-testid="display-eq-canvas"
                aria-label="Эквалайзер звучащей песни"
                className="w-full h-16 md:h-20 block"
              />
            </div>
          </div>
        </div>
      )}

      {/* Discreet fullscreen toggle (appears only on mouse movement) */}
      <button
        type="button"
        onClick={() => void handleToggleFullscreen()}
        aria-label={isFullscreen ? 'Выйти из полноэкранного режима' : 'Развернуть табло во весь экран'}
        className={`${embedded ? 'absolute' : 'fixed'} top-4 right-4 z-30 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-black/70 border border-white/15 text-xs text-slate-200 transition-opacity cursor-pointer ${
          showControls ? 'opacity-100' : 'opacity-0 focus:opacity-100'
        }`}
      >
        {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        <span>{isFullscreen ? 'Свернуть' : 'Во весь экран (F11)'}</span>
      </button>
    </div>
  );
}
