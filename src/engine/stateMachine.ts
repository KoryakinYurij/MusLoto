import type {
  CalledEntry,
  JingleMode,
  PlaybackPhase,
  TimingsConfig,
} from '../types/show';

export type DeckId = 'A' | 'B';
export type RampCurve = 'linear' | 'equal-power-in' | 'equal-power-out';

export interface GainRamp {
  startVal: number;
  targetVal: number;
  startTime: number;
  duration: number;
  curve: RampCurve;
}

export interface SongDeckState {
  id: DeckId;
  songNumber: number | null;
  playing: boolean;
  fadeRamp: GainRamp;
  pauseAt: number | null;
}

export interface BgDeckState {
  id: DeckId;
  trackIndex: number | null;
  playing: boolean;
  fadeRamp: GainRamp;
}

export interface ActiveJingle {
  instanceId: string;
  jingleId: string;
  mode: JingleMode;
  startedAt: number;
  endsAt: number;
}

export interface EngineState {
  phase: PlaybackPhase;
  activeSongDeck: DeckId | null;
  activeSongNumber: number | null;
  songDecks: Record<DeckId, SongDeckState>;
  activeBgDeck: DeckId;
  bgDecks: Record<DeckId, BgDeckState>;
  bgBusRamp: GainRamp;
  bgPaused: boolean;
  bgReturnAt: number | null;
  songBusRamp: GainRamp;
  duckRamp: GainRamp;
  activeJingles: ActiveJingle[];
  panicActive: boolean;
  panicEndsAt: number | null;
  calledOrder: CalledEntry[];
  pendingRepeatNumber: number | null;
  lastCalledNumber: number | null;
  seq: number;
}

export type EngineCommand =
  | { type: 'RESUME_AUDIO' }
  | { type: 'START_BG'; deck: DeckId; fadeInSec: number; startAt: number; resumeFromPause: boolean }
  | { type: 'FADE_BG_BUS'; from: number; to: number; startAt: number; duration: number; curve: RampCurve; pauseWhenDone: boolean }
  | { type: 'NEXT_BG_TRACK'; fromDeck: DeckId; toDeck: DeckId; crossfadeSec: number; startAt: number; playAudio: boolean }
  | {
      type: 'START_SONG';
      deck: DeckId;
      songNumber: number;
      startAt: number;
      fadeInSec: number;
      fromGain: number;
      isCrossfade: boolean;
    }
  | {
      type: 'FADE_SONG_DECK';
      deck: DeckId;
      from: number;
      to: number;
      startAt: number;
      duration: number;
      curve: RampCurve;
      pauseWhenDone: boolean;
    }
  | { type: 'FADE_DUCK'; target: 'all-non-jingle'; from: number; to: number; startAt: number; duration: number }
  | { type: 'PLAY_JINGLE'; instanceId: string; jingleId: string; mode: JingleMode; startAt: number }
  | { type: 'STOP_ALL_JINGLES' }
  | { type: 'HARD_MUTE_ALL' };

export interface TransitionResult {
  state: EngineState;
  commands: EngineCommand[];
  notice?: {
    kind: 'info' | 'warn' | 'error';
    code: 'REPEAT_CONFIRM' | 'INVALID_SONG' | 'LOCKED' | 'HARD_PANIC';
    message: string;
  };
}

export function dbToGain(db: number): number {
  if (!Number.isFinite(db)) return 1;
  if (db <= -96) return 0;
  return Math.pow(10, db / 20);
}

export function createConstantRamp(val: number, time = 0): GainRamp {
  return {
    startVal: val,
    targetVal: val,
    startTime: time,
    duration: 0,
    curve: 'linear',
  };
}

/**
 * Analytically evaluate a GainRamp at any timestamp `now`.
 * Used so mid-fade interruptions start from the exact true value with zero clicks.
 */
export function evaluateRamp(ramp: GainRamp, now: number): number {
  if (now <= ramp.startTime || ramp.duration <= 0) {
    return now >= ramp.startTime + ramp.duration ? ramp.targetVal : ramp.startVal;
  }
  const elapsed = now - ramp.startTime;
  if (elapsed >= ramp.duration) {
    return ramp.targetVal;
  }
  const t = Math.max(0, Math.min(1, elapsed / ramp.duration));
  const angle = t * 0.5 * Math.PI;
  if (ramp.curve === 'equal-power-in') {
    return ramp.startVal + (ramp.targetVal - ramp.startVal) * Math.sin(angle);
  }
  if (ramp.curve === 'equal-power-out') {
    return ramp.targetVal + (ramp.startVal - ramp.targetVal) * Math.cos(angle);
  }
  return ramp.startVal + (ramp.targetVal - ramp.startVal) * t;
}

/**
 * Generate a Float32Array equal-power curve scaled cleanly from `startVal` to `endVal`.
 * Guarantees curve[0] === startVal and curve[points-1] === endVal (eliminates jump clicks).
 */
export function buildScaledCurve(
  startVal: number,
  endVal: number,
  curve: RampCurve,
  points = 128,
): Float32Array {
  const arr = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);
    const angle = t * 0.5 * Math.PI;
    if (curve === 'equal-power-in') {
      arr[i] = startVal + (endVal - startVal) * Math.sin(angle);
    } else if (curve === 'equal-power-out') {
      arr[i] = endVal + (startVal - endVal) * Math.cos(angle);
    } else {
      arr[i] = startVal + (endVal - startVal) * t;
    }
  }
  arr[0] = startVal;
  arr[points - 1] = endVal;
  return arr;
}

export function createInitialEngineState(calledOrder: CalledEntry[] = [], seq = 1): EngineState {
  const lastCalledNumber = calledOrder.length > 0 ? calledOrder[calledOrder.length - 1].n : null;
  return {
    phase: 'locked',
    activeSongDeck: null,
    activeSongNumber: null,
    songDecks: {
      A: { id: 'A', songNumber: null, playing: false, fadeRamp: createConstantRamp(0), pauseAt: null },
      B: { id: 'B', songNumber: null, playing: false, fadeRamp: createConstantRamp(0), pauseAt: null },
    },
    activeBgDeck: 'A',
    bgDecks: {
      A: { id: 'A', trackIndex: 0, playing: false, fadeRamp: createConstantRamp(1) },
      B: { id: 'B', trackIndex: null, playing: false, fadeRamp: createConstantRamp(0) },
    },
    bgBusRamp: createConstantRamp(0),
    bgPaused: true,
    bgReturnAt: null,
    songBusRamp: createConstantRamp(1),
    duckRamp: createConstantRamp(1),
    activeJingles: [],
    panicActive: false,
    panicEndsAt: null,
    calledOrder: [...calledOrder],
    pendingRepeatNumber: null,
    lastCalledNumber,
    seq,
  };
}

/**
 * Reconcile scheduled pauses / completed panic fades / expired jingles at timestamp `now`.
 * Keeps invariants tight even under rapid command bursts.
 */
export function advanceClock(state: EngineState, now: number, timings: TimingsConfig): TransitionResult {
  const next: EngineState = {
    ...state,
    songDecks: {
      A: { ...state.songDecks.A },
      B: { ...state.songDecks.B },
    },
    bgDecks: {
      A: { ...state.bgDecks.A },
      B: { ...state.bgDecks.B },
    },
    activeJingles: [...state.activeJingles],
  };
  const commands: EngineCommand[] = [];

  for (const id of ['A', 'B'] as const) {
    const deck = next.songDecks[id];
    if (deck.playing && deck.pauseAt !== null && now >= deck.pauseAt) {
      deck.playing = false;
      deck.pauseAt = null;
      deck.fadeRamp = createConstantRamp(0, now);
    }
  }

  if (next.panicActive && next.panicEndsAt !== null && now >= next.panicEndsAt) {
    next.panicActive = false;
    next.panicEndsAt = null;
    next.bgPaused = true;
    next.bgDecks.A.playing = false;
    next.bgDecks.B.playing = false;
  }

  // Expire finished jingles and restore duck/solo gain if last overlay ended
  const beforeDuckNeed = computeDuckTarget(next.activeJingles, timings.duckLevelDb);
  const expired = next.activeJingles.filter((j) => j.endsAt <= now);
  const remaining = next.activeJingles.filter((j) => j.endsAt > now);
  if (remaining.length !== next.activeJingles.length) {
    next.activeJingles = remaining;
    const afterDuckNeed = computeDuckTarget(remaining, timings.duckLevelDb);
    if (Math.abs(afterDuckNeed - beforeDuckNeed) > 0.0001) {
      const releaseStart = Math.min(now, Math.max(...expired.map((j) => j.endsAt)));
      const currentDuck = evaluateRamp(next.duckRamp, releaseStart);
      next.duckRamp = {
        startVal: currentDuck,
        targetVal: afterDuckNeed,
        startTime: releaseStart,
        duration: timings.duckReleaseSec,
        curve: 'linear',
      };
      commands.push({
        type: 'FADE_DUCK',
        target: 'all-non-jingle',
        from: currentDuck,
        to: afterDuckNeed,
        startAt: now,
        duration: timings.duckReleaseSec,
      });
    }
  }

  return { state: next, commands };
}

function computeDuckTarget(jingles: ActiveJingle[], duckLevelDb: number): number {
  if (jingles.some((j) => j.mode === 'solo')) return 0;
  if (jingles.some((j) => j.mode === 'duck')) return dbToGain(duckLevelDb);
  return 1;
}

export function startShow(state: EngineState, now: number, timings: TimingsConfig): TransitionResult {
  const { state: base } = advanceClock(state, now, timings);
  const bgDeck = base.activeBgDeck;
  const currentBg = evaluateRamp(base.bgBusRamp, now);

  const next: EngineState = {
    ...base,
    phase: 'background',
    bgPaused: false,
    bgReturnAt: null,
    panicActive: false,
    panicEndsAt: null,
    pendingRepeatNumber: null,
    bgBusRamp: {
      startVal: currentBg,
      targetVal: 1,
      startTime: now,
      duration: Math.max(0.2, timings.bgFadeInSec * 0.6),
      curve: 'equal-power-in',
    },
    bgDecks: {
      ...base.bgDecks,
      [bgDeck]: {
        ...base.bgDecks[bgDeck],
        playing: true,
        fadeRamp: createConstantRamp(1, now),
      },
    },
    seq: base.seq + 1,
  };

  return {
    state: next,
    commands: [
      { type: 'RESUME_AUDIO' },
      {
        type: 'START_BG',
        deck: bgDeck,
        fadeInSec: Math.max(0.2, timings.bgFadeInSec * 0.6),
        startAt: now,
        resumeFromPause: false,
      },
    ],
  };
}

export interface TriggerSongOptions {
  songNumber: number;
  now: number;
  nowIso?: string;
  timings: TimingsConfig;
  bgPauseMode: 'pause' | 'radio';
  fadeInOverrideMs?: number | null;
  forceRepeat?: boolean;
  deferCall?: boolean;
  isValidSong: boolean;
}

export function triggerSong(state: EngineState, opts: TriggerSongOptions): TransitionResult {
  const {
    songNumber,
    now,
    nowIso = new Date().toISOString(),
    timings,
    bgPauseMode,
    fadeInOverrideMs,
    forceRepeat = false,
    deferCall = false,
    isValidSong,
  } = opts;

  const { state: base } = advanceClock(state, now, timings);

  if (base.phase === 'locked') {
    return {
      state: base,
      commands: [],
      notice: { kind: 'warn', code: 'LOCKED', message: 'Нажмите «Начать шоу», чтобы разблокировать звук.' },
    };
  }

  if (!isValidSong || songNumber < 1 || songNumber > 90) {
    return {
      state: { ...base, pendingRepeatNumber: null },
      commands: [],
      notice: {
        kind: 'error',
        code: 'INVALID_SONG',
        message: `Номер ${songNumber} недоступен или отсутствует аудиофайл.`,
      },
    };
  }

  const alreadyCalled = base.calledOrder.some((c) => c.n === songNumber);
  if (alreadyCalled && !forceRepeat && base.pendingRepeatNumber !== songNumber) {
    return {
      state: { ...base, pendingRepeatNumber: songNumber },
      commands: [],
      notice: {
        kind: 'warn',
        code: 'REPEAT_CONFIRM',
        message: `Бочонок №${songNumber} уже выпадал. Нажмите Enter или кликните ещё раз для повторного запуска.`,
      },
    };
  }

  const commands: EngineCommand[] = [];
  const next: EngineState = {
    ...base,
    songDecks: {
      A: { ...base.songDecks.A },
      B: { ...base.songDecks.B },
    },
    bgDecks: {
      A: { ...base.bgDecks.A },
      B: { ...base.bgDecks.B },
    },
    pendingRepeatNumber: null,
    panicActive: false,
    panicEndsAt: null,
    bgReturnAt: null,
    seq: base.seq + 1,
  };

  if (!deferCall) {
    if (!alreadyCalled) {
      next.calledOrder = [...base.calledOrder, { n: songNumber, calledAt: nowIso }];
    }
    next.lastCalledNumber = songNumber;
  }

  const isSongToSong = base.phase === 'song' && base.activeSongDeck !== null;
  const targetDeck: DeckId = base.activeSongDeck === 'A' ? 'B' : 'A';
  const prevDeck: DeckId | null = base.activeSongDeck;

  // Enforce >= 10ms minimum fade-in even on 0ms punch start to avoid zero-crossing clicks
  const rawFadeInSec =
    fadeInOverrideMs !== null && fadeInOverrideMs !== undefined
      ? fadeInOverrideMs / 1000
      : timings.songFadeInSec;
  const effectiveFadeIn = isSongToSong
    ? Math.max(0.01, timings.songCrossfadeSec)
    : Math.max(0.01, rawFadeInSec);

  if (isSongToSong && prevDeck) {
    // Song -> Song equal-power crossfade: background MUST NOT resurface!
    const prevCurrentGain = evaluateRamp(base.songDecks[prevDeck].fadeRamp, now);
    const xfade = Math.max(0.05, timings.songCrossfadeSec);

    next.songDecks[prevDeck] = {
      ...base.songDecks[prevDeck],
      playing: true,
      fadeRamp: {
        startVal: prevCurrentGain,
        targetVal: 0,
        startTime: now,
        duration: xfade,
        curve: 'equal-power-out',
      },
      pauseAt: now + xfade,
    };
    commands.push({
      type: 'FADE_SONG_DECK',
      deck: prevDeck,
      from: prevCurrentGain,
      to: 0,
      startAt: now,
      duration: xfade,
      curve: 'equal-power-out',
      pauseWhenDone: true,
    });

    const startAt = now;
    next.songDecks[targetDeck] = {
      id: targetDeck,
      songNumber,
      playing: true,
      fadeRamp: {
        startVal: 0,
        targetVal: 1,
        startTime: startAt,
        duration: xfade,
        curve: 'equal-power-in',
      },
      pauseAt: null,
    };
    commands.push({
      type: 'START_SONG',
      deck: targetDeck,
      songNumber,
      startAt,
      fadeInSec: xfade,
      fromGain: 0,
      isCrossfade: true,
    });
  } else {
    // Background or Silence -> Song
    if (base.phase === 'background') {
      const currentBgGain = evaluateRamp(base.bgBusRamp, now);
      const bgOut = Math.max(0.05, timings.bgFadeOutSec);
      const shouldPauseBg = bgPauseMode === 'pause';
      next.bgBusRamp = {
        startVal: currentBgGain,
        targetVal: 0,
        startTime: now,
        duration: bgOut,
        curve: 'equal-power-out',
      };
      next.bgPaused = shouldPauseBg;
      commands.push({
        type: 'FADE_BG_BUS',
        from: currentBgGain,
        to: 0,
        startAt: now,
        duration: bgOut,
        curve: 'equal-power-out',
        pauseWhenDone: shouldPauseBg,
      });
    }

    // Ensure the other song deck is cleanly stopped if still winding down
    if (prevDeck && base.songDecks[prevDeck].playing) {
      const prevGain = evaluateRamp(base.songDecks[prevDeck].fadeRamp, now);
      next.songDecks[prevDeck] = {
        ...base.songDecks[prevDeck],
        playing: true,
        fadeRamp: {
          startVal: prevGain,
          targetVal: 0,
          startTime: now,
          duration: 0.15,
          curve: 'linear',
        },
        pauseAt: now + 0.15,
      };
      commands.push({
        type: 'FADE_SONG_DECK',
        deck: prevDeck,
        from: prevGain,
        to: 0,
        startAt: now,
        duration: 0.15,
        curve: 'linear',
        pauseWhenDone: true,
      });
    }

    const startDelay = base.phase === 'background' ? Math.max(0, timings.songStartDelaySec) : 0;
    const startAt = now + startDelay;

    next.songDecks[targetDeck] = {
      id: targetDeck,
      songNumber,
      playing: true,
      fadeRamp: {
        startVal: 0,
        targetVal: 1,
        startTime: startAt,
        duration: effectiveFadeIn,
        curve: 'equal-power-in',
      },
      pauseAt: null,
    };
    commands.push({
      type: 'START_SONG',
      deck: targetDeck,
      songNumber,
      startAt,
      fadeInSec: effectiveFadeIn,
      fromGain: 0,
      isCrossfade: false,
    });
  }

  next.phase = 'song';
  next.activeSongDeck = targetDeck;
  next.activeSongNumber = songNumber;

  return { state: next, commands };
}

export function repeatCurrentSong(
  state: EngineState,
  now: number,
  timings: TimingsConfig,
  bgPauseMode: 'pause' | 'radio',
  fadeInOverrideMs?: number | null,
  deferCall = false,
): TransitionResult {
  if (state.activeSongNumber === null) {
    return { state, commands: [] };
  }
  return triggerSong(state, {
    songNumber: state.activeSongNumber,
    now,
    timings,
    bgPauseMode,
    fadeInOverrideMs,
    forceRepeat: true,
    deferCall,
    isValidSong: true,
  });
}

export function stopSongToBackground(
  state: EngineState,
  now: number,
  timings: TimingsConfig,
  bgPauseMode: 'pause' | 'radio',
): TransitionResult {
  const { state: base } = advanceClock(state, now, timings);
  if (base.phase !== 'song') {
    return { state: base, commands: [] };
  }

  const commands: EngineCommand[] = [];
  const next: EngineState = {
    ...base,
    phase: 'background',
    activeSongDeck: null,
    activeSongNumber: null,
    pendingRepeatNumber: null,
    songDecks: {
      A: { ...base.songDecks.A },
      B: { ...base.songDecks.B },
    },
    bgDecks: {
      A: { ...base.bgDecks.A },
      B: { ...base.bgDecks.B },
    },
    seq: base.seq + 1,
  };

  const fadeOut = Math.max(0.05, timings.songFadeOutSec);
  for (const id of ['A', 'B'] as const) {
    if (base.songDecks[id].playing) {
      const curr = evaluateRamp(base.songDecks[id].fadeRamp, now);
      next.songDecks[id] = {
        ...base.songDecks[id],
        playing: true,
        fadeRamp: {
          startVal: curr,
          targetVal: 0,
          startTime: now,
          duration: fadeOut,
          curve: 'equal-power-out',
        },
        pauseAt: now + fadeOut,
      };
      commands.push({
        type: 'FADE_SONG_DECK',
        deck: id,
        from: curr,
        to: 0,
        startAt: now,
        duration: fadeOut,
        curve: 'equal-power-out',
        pauseWhenDone: true,
      });
    }
  }

  const bgStartAt = now + Math.max(0, timings.bgReturnDelaySec);
  const bgFadeIn = Math.max(0.1, timings.bgFadeInSec);
  const currBg = evaluateRamp(base.bgBusRamp, now);

  next.bgPaused = false;
  next.bgReturnAt = bgStartAt;
  next.bgBusRamp = {
    startVal: currBg,
    targetVal: 1,
    startTime: bgStartAt,
    duration: bgFadeIn,
    curve: 'equal-power-in',
  };
  next.bgDecks[next.activeBgDeck].playing = true;

  commands.push({
    type: 'START_BG',
    deck: next.activeBgDeck,
    fadeInSec: bgFadeIn,
    startAt: bgStartAt,
    resumeFromPause: bgPauseMode === 'pause',
  });

  return { state: next, commands };
}

export function returnToBackground(
  state: EngineState,
  now: number,
  timings: TimingsConfig,
  bgPauseMode: 'pause' | 'radio',
): TransitionResult {
  const { state: base } = advanceClock(state, now, timings);
  if (base.phase === 'locked') {
    return startShow(base, now, timings);
  }
  if (base.phase === 'song') {
    return stopSongToBackground(base, now, timings, bgPauseMode);
  }
  if (base.phase === 'background' && !base.bgPaused && evaluateRamp(base.bgBusRamp, now) >= 0.99) {
    return { state: base, commands: [] };
  }

  const currBg = evaluateRamp(base.bgBusRamp, now);
  const fadeIn = Math.max(0.1, timings.bgFadeInSec);
  const next: EngineState = {
    ...base,
    phase: 'background',
    panicActive: false,
    panicEndsAt: null,
    bgPaused: false,
    bgReturnAt: now,
    bgBusRamp: {
      startVal: currBg,
      targetVal: 1,
      startTime: now,
      duration: fadeIn,
      curve: 'equal-power-in',
    },
    bgDecks: {
      ...base.bgDecks,
      [base.activeBgDeck]: {
        ...base.bgDecks[base.activeBgDeck],
        playing: true,
      },
    },
    seq: base.seq + 1,
  };

  return {
    state: next,
    commands: [
      {
        type: 'START_BG',
        deck: next.activeBgDeck,
        fadeInSec: fadeIn,
        startAt: now,
        resumeFromPause: bgPauseMode === 'pause',
      },
    ],
  };
}

export function nextBackgroundTrack(
  state: EngineState,
  now: number,
  timings: TimingsConfig,
): TransitionResult {
  const { state: base } = advanceClock(state, now, timings);
  if (base.phase === 'locked') return { state: base, commands: [] };

  const fromDeck = base.activeBgDeck;
  const toDeck: DeckId = fromDeck === 'A' ? 'B' : 'A';
  const xfade = Math.max(0.2, timings.bgCrossfadeSec);
  const shouldPlayAudio = base.phase === 'background' && !base.bgPaused;

  const next: EngineState = {
    ...base,
    activeBgDeck: toDeck,
    bgDecks: {
      ...base.bgDecks,
      [fromDeck]: {
        ...base.bgDecks[fromDeck],
        playing: false,
        fadeRamp: createConstantRamp(0, now + xfade),
      },
      [toDeck]: {
        ...base.bgDecks[toDeck],
        playing: shouldPlayAudio,
        fadeRamp: createConstantRamp(1, now + xfade),
      },
    },
  };

  return {
    state: next,
    commands: [
      {
        type: 'NEXT_BG_TRACK',
        fromDeck,
        toDeck,
        crossfadeSec: xfade,
        startAt: now,
        playAudio: shouldPlayAudio,
      },
    ],
  };
}

/**
 * Keep stateMachine.activeBgDeck aligned when a background track reaches natural `ended`.
 */
export function syncBgDeckAfterAutoAdvance(state: EngineState, nextDeck: DeckId): EngineState {
  const prevDeck: DeckId = nextDeck === 'A' ? 'B' : 'A';
  return {
    ...state,
    activeBgDeck: nextDeck,
    bgDecks: {
      ...state.bgDecks,
      [prevDeck]: { ...state.bgDecks[prevDeck], playing: false },
      [nextDeck]: { ...state.bgDecks[nextDeck], playing: state.phase === 'background' && !state.bgPaused },
    },
  };
}

export function triggerPanic(
  state: EngineState,
  now: number,
  timings: TimingsConfig,
): TransitionResult {
  const { state: base } = advanceClock(state, now, timings);
  if (base.phase === 'locked') return { state: base, commands: [] };

  // Second Panic while already fading -> immediate Hard Kill (pro QLab safeguard)
  if (base.panicActive && base.panicEndsAt !== null && now < base.panicEndsAt) {
    const next: EngineState = {
      ...base,
      phase: 'silence',
      activeSongDeck: null,
      activeSongNumber: null,
      panicActive: false,
      panicEndsAt: null,
      bgPaused: true,
      bgBusRamp: createConstantRamp(0, now),
      duckRamp: createConstantRamp(1, now),
      activeJingles: [],
      songDecks: {
        A: { ...base.songDecks.A, playing: false, pauseAt: null, fadeRamp: createConstantRamp(0, now) },
        B: { ...base.songDecks.B, playing: false, pauseAt: null, fadeRamp: createConstantRamp(0, now) },
      },
      bgDecks: {
        A: { ...base.bgDecks.A, playing: false },
        B: { ...base.bgDecks.B, playing: false },
      },
      seq: base.seq + 1,
    };
    return {
      state: next,
      commands: [{ type: 'HARD_MUTE_ALL' }, { type: 'STOP_ALL_JINGLES' }],
      notice: { kind: 'warn', code: 'HARD_PANIC', message: 'Мгновенное отключение звука (повторный PANIC).' },
    };
  }

  const panicSec = Math.max(0.05, timings.panicFadeSec);
  const commands: EngineCommand[] = [];
  const next: EngineState = {
    ...base,
    phase: 'silence',
    activeSongDeck: null,
    activeSongNumber: null,
    pendingRepeatNumber: null,
    panicActive: true,
    panicEndsAt: now + panicSec,
    bgPaused: true,
    bgReturnAt: null,
    activeJingles: [],
    duckRamp: createConstantRamp(1, now),
    songDecks: {
      A: { ...base.songDecks.A },
      B: { ...base.songDecks.B },
    },
    bgDecks: {
      A: { ...base.bgDecks.A },
      B: { ...base.bgDecks.B },
    },
    seq: base.seq + 1,
  };

  for (const id of ['A', 'B'] as const) {
    if (base.songDecks[id].playing) {
      const curr = evaluateRamp(base.songDecks[id].fadeRamp, now);
      next.songDecks[id] = {
        ...base.songDecks[id],
        playing: true,
        fadeRamp: {
          startVal: curr,
          targetVal: 0,
          startTime: now,
          duration: panicSec,
          curve: 'equal-power-out',
        },
        pauseAt: now + panicSec,
      };
      commands.push({
        type: 'FADE_SONG_DECK',
        deck: id,
        from: curr,
        to: 0,
        startAt: now,
        duration: panicSec,
        curve: 'equal-power-out',
        pauseWhenDone: true,
      });
    }
  }

  const currBg = evaluateRamp(base.bgBusRamp, now);
  if (currBg > 0.001 || !base.bgPaused) {
    next.bgBusRamp = {
      startVal: currBg,
      targetVal: 0,
      startTime: now,
      duration: panicSec,
      curve: 'equal-power-out',
    };
    commands.push({
      type: 'FADE_BG_BUS',
      from: currBg,
      to: 0,
      startAt: now,
      duration: panicSec,
      curve: 'equal-power-out',
      pauseWhenDone: true,
    });
  }

  commands.push({ type: 'STOP_ALL_JINGLES' });

  return { state: next, commands };
}

/**
 * Trigger an overlay jingle (duck, solo, or cut) without changing main playback phase.
 * Reference-counts overlapping jingles so ducking only releases when the last overlay finishes.
 */
export function triggerJingle(
  state: EngineState,
  opts: {
    instanceId: string;
    jingleId: string;
    mode: JingleMode;
    durationSec: number;
    now: number;
    timings: TimingsConfig;
  },
): TransitionResult {
  const { state: base, commands: expiryCommands } = advanceClock(state, opts.now, opts.timings);
  if (base.phase === 'locked') {
    return {
      state: base,
      commands: expiryCommands,
      notice: { kind: 'warn', code: 'LOCKED', message: 'Нажмите «Начать шоу», чтобы разблокировать звук.' },
    };
  }

  const commands: EngineCommand[] = [...expiryCommands];
  const nextJingles: ActiveJingle[] = [
    ...base.activeJingles,
    {
      instanceId: opts.instanceId,
      jingleId: opts.jingleId,
      mode: opts.mode,
      startedAt: opts.now,
      endsAt: opts.now + Math.max(0.1, opts.durationSec),
    },
  ];

  const desiredDuck = computeDuckTarget(nextJingles, opts.timings.duckLevelDb);
  const currentDuck = evaluateRamp(base.duckRamp, opts.now);
  let nextDuckRamp = base.duckRamp;

  if (Math.abs(desiredDuck - currentDuck) > 0.001) {
    nextDuckRamp = {
      startVal: currentDuck,
      targetVal: desiredDuck,
      startTime: opts.now,
      duration: opts.timings.duckAttackSec,
      curve: 'linear',
    };
    commands.push({
      type: 'FADE_DUCK',
      target: 'all-non-jingle',
      from: currentDuck,
      to: desiredDuck,
      startAt: opts.now,
      duration: opts.timings.duckAttackSec,
    });
  }

  commands.push({
    type: 'PLAY_JINGLE',
    instanceId: opts.instanceId,
    jingleId: opts.jingleId,
    mode: opts.mode,
    startAt: opts.now,
  });

  return {
    state: {
      ...base,
      activeJingles: nextJingles,
      duckRamp: nextDuckRamp,
    },
    commands,
  };
}

export function finishJingle(
  state: EngineState,
  instanceId: string,
  now: number,
  timings: TimingsConfig,
): TransitionResult {
  const remaining = state.activeJingles.filter((j) => j.instanceId !== instanceId && j.endsAt > now);
  const desiredDuck = computeDuckTarget(remaining, timings.duckLevelDb);
  const currentDuck = evaluateRamp(state.duckRamp, now);
  const commands: EngineCommand[] = [];
  let nextDuckRamp = state.duckRamp;

  if (Math.abs(desiredDuck - currentDuck) > 0.001) {
    nextDuckRamp = {
      startVal: currentDuck,
      targetVal: desiredDuck,
      startTime: now,
      duration: timings.duckReleaseSec,
      curve: 'linear',
    };
    commands.push({
      type: 'FADE_DUCK',
      target: 'all-non-jingle',
      from: currentDuck,
      to: desiredDuck,
      startAt: now,
      duration: timings.duckReleaseSec,
    });
  }

  return {
    state: {
      ...state,
      activeJingles: remaining,
      duckRamp: nextDuckRamp,
    },
    commands,
  };
}

/**
 * Ctrl+Z: Un-strike the last called barrel from history & display without touching audio playback.
 */
export function undoLastCalled(state: EngineState): TransitionResult {
  if (state.calledOrder.length === 0) {
    return { state, commands: [] };
  }
  const nextCalled = state.calledOrder.slice(0, -1);
  return {
    state: {
      ...state,
      calledOrder: nextCalled,
      lastCalledNumber: nextCalled.length > 0 ? nextCalled[nextCalled.length - 1].n : null,
      pendingRepeatNumber: null,
      seq: state.seq + 1,
    },
    commands: [],
  };
}

/**
 * Un-strike any specific barrel number from history & display without touching audio.
 */
export function unmarkCalledNumber(state: EngineState, songNumber: number): TransitionResult {
  const exists = state.calledOrder.some((c) => c.n === songNumber);
  if (!exists) return { state, commands: [] };
  const nextCalled = state.calledOrder.filter((c) => c.n !== songNumber);
  return {
    state: {
      ...state,
      calledOrder: nextCalled,
      lastCalledNumber: nextCalled.length > 0 ? nextCalled[nextCalled.length - 1].n : null,
      pendingRepeatNumber: state.pendingRepeatNumber === songNumber ? null : state.pendingRepeatNumber,
      seq: state.seq + 1,
    },
    commands: [],
  };
}

/**
 * Mark a barrel number as called on board & history silently without interrupting audio.
 */
export function markCalledSilently(
  state: EngineState,
  songNumber: number,
  nowIso = new Date().toISOString(),
): TransitionResult {
  if (songNumber < 1 || songNumber > 90) return { state, commands: [] };
  if (state.calledOrder.some((c) => c.n === songNumber)) return { state, commands: [] };
  const nextCalled = [...state.calledOrder, { n: songNumber, calledAt: nowIso }];
  return {
    state: {
      ...state,
      calledOrder: nextCalled,
      lastCalledNumber: songNumber,
      seq: state.seq + 1,
    },
    commands: [],
  };
}

export function confirmSongStarted(
  state: EngineState,
  songNumber: number,
  nowIso = new Date().toISOString(),
): TransitionResult {
  if (state.phase !== 'song' || state.activeSongNumber !== songNumber) return { state, commands: [] };
  const marked = markCalledSilently(state, songNumber, nowIso);
  if (marked.state !== state || state.lastCalledNumber === songNumber) return marked;
  return {
    state: { ...state, lastCalledNumber: songNumber, seq: state.seq + 1 },
    commands: [],
  };
}

export function resetNewGame(state: EngineState, now: number, timings: TimingsConfig): TransitionResult {
  const silenced =
    state.phase === 'song'
      ? stopSongToBackground(state, now, timings, 'pause')
      : { state, commands: [] as EngineCommand[] };

  return {
    state: {
      ...silenced.state,
      calledOrder: [],
      lastCalledNumber: null,
      pendingRepeatNumber: null,
      seq: silenced.state.seq + 1,
    },
    commands: silenced.commands,
  };
}
