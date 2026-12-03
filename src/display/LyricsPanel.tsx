import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { DisplayTheme, PlaybackPhase } from '../types/show';
import {
  buildLyricWindow,
  buildPreviewDemoLyrics,
  getActiveLyricIndex,
  parseLyrics,
  type ParsedLyrics,
} from './lyricsParser';
import { PREVIEW_SAMPLE_LYRICS } from './types';

export type PreviewLyricsMode = 'live' | 'lyrics' | 'plain';

export interface SongLyricsState {
  parsed: ParsedLyrics | null;
  isPreviewDemo: boolean;
}

const lyricsCache = new Map<string, ParsedLyrics>();

/** Clears in-memory parsed lyrics cache (e.g. after SHOW_UPDATED / rehearsal `.lrc` edit). */
export function clearLyricsCache(): void {
  lyricsCache.clear();
}

/**
 * Loads offline lyrics from `/media/lyrics/<n>.lrc` (or `.txt` fallback) using the server's
 * `/api/media-inventory` file list so missing lyrics NEVER cause noisy 404 console errors.
 */
export function useSongLyrics(
  songNumber: number | null,
  previewMode: PreviewLyricsMode,
  lyricsInventory: ReadonlySet<string> | null,
): SongLyricsState {
  const [liveLyrics, setLiveLyrics] = useState<ParsedLyrics | null>(null);

  const previewDemo = useMemo(
    () => buildPreviewDemoLyrics(PREVIEW_SAMPLE_LYRICS, 3.4),
    [],
  );

  useEffect(() => {
    if (previewMode !== 'live' || songNumber === null) {
      setLiveLyrics(null);
      return;
    }

    let cancelled = false;

    const resolveAndLoad = async () => {
      let files = lyricsInventory;
      if (!files) {
        try {
          const invRes = await fetch('/api/media-inventory');
          if (invRes.ok) {
            const data = (await invRes.json()) as { lyrics?: unknown };
            if (Array.isArray(data.lyrics)) {
              files = new Set(data.lyrics.filter((f): f is string => typeof f === 'string'));
            }
          }
        } catch {
          // offline or unavailable — treat as no lyrics
        }
      }

      if (cancelled || !files || files.size === 0) {
        if (!cancelled) setLiveLyrics(null);
        return;
      }

      const lrcName = `${songNumber}.lrc`;
      const txtName = `${songNumber}.txt`;
      const chosenFile = files.has(lrcName) ? lrcName : files.has(txtName) ? txtName : null;

      if (!chosenFile) {
        if (!cancelled) setLiveLyrics(null);
        return;
      }

      const cached = lyricsCache.get(chosenFile);
      if (cached) {
        if (!cancelled) setLiveLyrics(cached);
        return;
      }

      // Clear previous song's lyrics immediately while fetching the next song's file
      if (!cancelled) setLiveLyrics(null);

      try {
        const res = await fetch(`/media/lyrics/${encodeURIComponent(chosenFile)}`);
        if (!res.ok) {
          if (!cancelled) setLiveLyrics(null);
          return;
        }
        const raw = await res.text();
        const parsed = parseLyrics(raw);
        if (parsed.lines.length > 0) {
          lyricsCache.set(chosenFile, parsed);
          if (!cancelled) setLiveLyrics(parsed);
        } else if (!cancelled) {
          setLiveLyrics(null);
        }
      } catch {
        if (!cancelled) setLiveLyrics(null);
      }
    };

    void resolveAndLoad();
    return () => {
      cancelled = true;
    };
  }, [songNumber, previewMode, lyricsInventory]);

  if (previewMode === 'lyrics') {
    return { parsed: previewDemo, isPreviewDemo: true };
  }
  if (previewMode === 'plain') {
    return { parsed: null, isPreviewDemo: false };
  }
  return { parsed: liveLyrics, isPreviewDemo: false };
}

export interface LyricsPanelProps {
  songNumber: number;
  parsed: ParsedLyrics;
  cueSec: number | null;
  playbackPhase: PlaybackPhase;
  isPreviewDemo?: boolean;
  /** Optional forward-compatible external deck time ref (seconds) */
  externalTimeSecRef?: RefObject<{ timeSec: number; updatedAtMs: number } | null>;
  theme: DisplayTheme;
  embedded?: boolean;
}

const PREVIEW_INITIAL_OFFSET_SEC = 3.5;

/**
 * Apple Music / Yandex Music style sing-along karaoke lyrics panel (Bottom-Left zone).
 * - Focused 4-line window (1 previous dimmed, 1 monumental active, 2 upcoming preview).
 * - Syncs autonomously to `song.cue + elapsedSec` (or locks to `externalTimeSecRef` if provided).
 * - Zero `backdrop-filter`; compositor-only `transform`/`opacity` glide; respects `prefers-reduced-motion`.
 */
export function LyricsPanel({
  songNumber,
  parsed,
  cueSec,
  playbackPhase,
  isPreviewDemo = false,
  externalTimeSecRef,
  theme,
  embedded = false,
}: LyricsPanelProps) {
  const startCue = Math.max(0, typeof cueSec === 'number' && Number.isFinite(cueSec) ? cueSec : 0);

  const [activeIndex, setActiveIndex] = useState<number>(() => {
    if (parsed.format === 'plain') return 0;
    const initialTime = isPreviewDemo ? PREVIEW_INITIAL_OFFSET_SEC : startCue;
    return getActiveLyricIndex(parsed.lines, initialTime, 0.25);
  });

  const activeIndexRef = useRef<number>(activeIndex);
  activeIndexRef.current = activeIndex;

  // Reset & run smooth RAF sync clock whenever the song, lyrics, or cue changes
  useEffect(() => {
    if (parsed.lines.length === 0) {
      setActiveIndex(-1);
      return;
    }

    if (parsed.format === 'plain') {
      setActiveIndex(0);
      if (parsed.lines.length <= 4 || playbackPhase !== 'song') return;

      // Gentle stanza advancement for long plain-text lyrics without timestamps
      const pageStepSec = 10;
      const startedAt = performance.now();
      let rafId = 0;

      const tickPlain = (nowMs: number) => {
        const elapsedSec = (nowMs - startedAt) / 1000;
        const nextLineIdx = Math.min(
          parsed.lines.length - 1,
          Math.floor(elapsedSec / pageStepSec) * 2,
        );
        if (nextLineIdx !== activeIndexRef.current) {
          activeIndexRef.current = nextLineIdx;
          setActiveIndex(nextLineIdx);
        }
        rafId = window.requestAnimationFrame(tickPlain);
      };

      rafId = window.requestAnimationFrame(tickPlain);
      return () => window.cancelAnimationFrame(rafId);
    }

    const initialTime = isPreviewDemo ? PREVIEW_INITIAL_OFFSET_SEC : startCue;
    const initialIdx = getActiveLyricIndex(parsed.lines, initialTime, 0.25);
    activeIndexRef.current = initialIdx;
    setActiveIndex(initialIdx);

    if (playbackPhase !== 'song') return;

    const startedAtMs = performance.now();
    const lastTimestamp = parsed.lines[parsed.lines.length - 1]?.timeSec ?? 0;
    const previewLoopDuration = Math.max(12, lastTimestamp + 3.4);
    let rafId = 0;

    const tickLrc = (nowMs: number) => {
      let currentSec: number;
      const ext = externalTimeSecRef?.current;
      if (!isPreviewDemo && ext && Number.isFinite(ext.timeSec) && nowMs - ext.updatedAtMs < 1200) {
        currentSec = Math.max(0, ext.timeSec);
      } else if (isPreviewDemo) {
        const elapsedSec = (nowMs - startedAtMs) / 1000;
        currentSec = (PREVIEW_INITIAL_OFFSET_SEC + elapsedSec) % previewLoopDuration;
      } else {
        currentSec = startCue + (nowMs - startedAtMs) / 1000;
      }

      const nextIdx = getActiveLyricIndex(parsed.lines, currentSec, 0.25);
      if (nextIdx !== activeIndexRef.current) {
        activeIndexRef.current = nextIdx;
        setActiveIndex(nextIdx);
      }
      rafId = window.requestAnimationFrame(tickLrc);
    };

    rafId = window.requestAnimationFrame(tickLrc);
    return () => window.cancelAnimationFrame(rafId);
  }, [songNumber, parsed, startCue, playbackPhase, isPreviewDemo, externalTimeSecRef]);

  const windowSlots = useMemo(
    () => buildLyricWindow(parsed.lines, activeIndex),
    [parsed.lines, activeIndex],
  );

  if (parsed.lines.length === 0) return null;

  if (parsed.format === 'plain') {
    const startIdx = Math.max(0, Math.min(parsed.lines.length - 4, activeIndex));
    const visiblePlain = parsed.lines.slice(startIdx, startIdx + 4);

    return (
      <section
        data-testid="display-lyrics-panel"
        data-lyrics-format="plain"
        aria-label="Текст песни"
        className="relative flex flex-col justify-center gap-2.5 md:gap-3.5 py-2"
      >
        {visiblePlain.map((line, i) => (
          <p
            key={`${songNumber}-plain-${startIdx + i}`}
            style={{
              fontFamily: theme.fonts.display,
              color: i === 0 ? theme.colors.textPrimary : '#294539',
              opacity: i === 0 ? 0.96 : i === 1 ? 0.84 : i === 2 ? 0.68 : 0.48,
            }}
            className={`${
              embedded
                ? 'text-[clamp(0.98rem,1.45vw,1.45rem)]'
                : 'text-[clamp(1.25rem,1.95vw,2.05rem)]'
            } font-bold leading-snug tracking-tight transition-[transform,opacity] duration-500 ease-out`}
          >
            {line.text}
          </p>
        ))}
      </section>
    );
  }

  return (
    <section
      data-testid="display-lyrics-panel"
      data-lyrics-format="lrc"
      data-active-lyric-index={activeIndex}
      aria-label="Синхронизированный текст песни"
      aria-live="polite"
      className="relative flex flex-col justify-center gap-2 md:gap-3 py-1"
    >
      {windowSlots.map((slot) => {
        const isActive = slot.role === 'active';
        const isPrev = slot.role === 'previous';
        const isNext1 = slot.role === 'upcoming-1';

        const opacity = isActive ? 1 : isNext1 ? 0.68 : isPrev ? 0.42 : 0.32;
        const translateY = isPrev ? '-2px' : isActive ? '0px' : isNext1 ? '2px' : '4px';

        return (
          <div
            key={`${songNumber}-lrc-${slot.index}`}
            data-lyric-role={slot.role}
            style={{
              opacity,
              transform: `translateY(${translateY})`,
              background: isActive
                ? 'linear-gradient(90deg, rgba(255, 250, 240, 0.80) 0%, rgba(255, 250, 240, 0.56) 66%, rgba(255, 250, 240, 0) 100%)'
                : 'transparent',
              borderLeftColor: isActive ? theme.colors.accent : 'transparent',
            }}
            className={`transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] rounded-r-xl ${
              isActive
                ? 'border-l-[4px] pl-4 pr-3 py-2 md:py-2.5'
                : 'border-l-[4px] pl-4 pr-3 py-0.5'
            }`}
          >
            <p
              style={{
                fontFamily: theme.fonts.display,
                color: isActive ? '#113327' : theme.colors.textPrimary,
                textWrap: 'balance',
              }}
              className={
                isActive
                  ? `${
                      embedded
                        ? 'text-[clamp(1.15rem,1.85vw,1.9rem)]'
                        : 'text-[clamp(1.5rem,2.45vw,2.65rem)]'
                    } font-extrabold leading-[1.18] tracking-tight`
                  : isNext1
                    ? `${
                        embedded
                          ? 'text-[clamp(0.9rem,1.25vw,1.25rem)]'
                          : 'text-[clamp(1.1rem,1.55vw,1.6rem)]'
                      } font-bold leading-snug tracking-tight`
                    : `${
                        embedded
                          ? 'text-[clamp(0.82rem,1.08vw,1.08rem)]'
                          : 'text-[clamp(0.98rem,1.3vw,1.32rem)]'
                      } font-semibold leading-snug tracking-tight`
              }
            >
              {slot.line.text}
            </p>
          </div>
        );
      })}
    </section>
  );
}
