import { create } from 'zustand';
import {
  createDefaultGameState,
  createDefaultShowConfig,
  type DisplaySnapshot,
  type GameState,
  type JingleEntry,
  type PreflightReport,
  type ShowConfig,
  type SongEntry,
  type WorkspaceMode,
} from '../types/show';
import {
  advanceClock,
  confirmSongStarted,
  createInitialEngineState,
  finishJingle,
  markCalledSilently,
  nextBackgroundTrack,
  repeatCurrentSong,
  resetNewGame,
  returnToBackground,
  startShow,
  stopSongToBackground,
  syncBgDeckAfterAutoAdvance,
  triggerJingle,
  triggerPanic,
  triggerSong,
  undoLastCalled,
  unmarkCalledNumber,
  type EngineState,
} from '../engine/stateMachine';
import { audioEngine, pflEngine, type AudioDeckStatus } from '../engine/audioEngine';
import { LottoSyncClient } from '../sync/syncChannel';

const LOCAL_GAME_KEY = 'musical-lotto-game-state-v1';

export interface ToastMessage {
  id: number;
  kind: 'info' | 'warn' | 'error' | 'success';
  text: string;
}

interface ShowStore {
  loaded: boolean;
  show: ShowConfig;
  engine: EngineState;
  gameId: string;
  workspaceMode: WorkspaceMode;
  inputBuffer: string;
  inputFlashError: boolean;
  selectedPrepSong: number;
  bannerVisible: boolean;
  bannerSongNumber: number | null;
  masterVolume: number;
  bgVolume: number;
  wsConnected: boolean;
  audioAlert: string | null;
  wakeLockActive: boolean;
  preflightReport: PreflightReport | null;
  toast: ToastMessage | null;
  deckStatus: AudioDeckStatus;

  // Lifecycle
  hydrate: () => Promise<void>;
  setWorkspaceMode: (mode: WorkspaceMode) => void;
  setSelectedPrepSong: (n: number) => void;
  setMasterVolume: (v: number) => void;
  setBgVolume: (v: number) => void;
  dismissToast: () => void;
  showToast: (kind: ToastMessage['kind'], text: string) => void;

  // Input & DJ controls
  appendDigit: (digit: string) => void;
  backspaceDigit: () => void;
  clearInput: () => void;
  submitInputBuffer: () => Promise<void>;
  playSongNumber: (n: number, forceRepeat?: boolean) => Promise<void>;
  startLiveShow: () => Promise<void>;
  resumeAudioAfterAlert: () => Promise<void>;
  stopSong: () => Promise<void>;
  repeatSong: () => Promise<void>;
  panic: () => Promise<void>;
  returnBg: () => Promise<void>;
  nextBg: () => Promise<void>;
  fireJingle: (jingle: JingleEntry) => Promise<void>;
  undoLastBarrel: () => Promise<void>;
  unmarkBarrel: (n: number) => void;
  markBarrelSilently: (n: number) => void;
  startNewGame: () => Promise<void>;

  // Show config mutations
  toggleShowTitlesOnDisplay: () => Promise<void>;
  updateSong: (song: SongEntry) => Promise<void>;
  applyPersistedShow: (persisted: ShowConfig) => void;
  saveShowConfig: (nextShow: ShowConfig) => Promise<boolean>;
  setPreflightReport: (report: PreflightReport | null) => void;
  refreshDeckStatus: () => void;
  broadcastCurrentSnapshot: () => void;
  getDisplaySnapshot: () => DisplaySnapshot;
}

let syncClient: LottoSyncClient | null = null;
let bannerHideTimer: ReturnType<typeof setTimeout> | null = null;
let toastCounter = 0;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let wakeLockSentinel: {
  release: () => Promise<void>;
  addEventListener?: (event: string, cb: () => void) => void;
} | null = null;

function buildSnapshot(
  show: ShowConfig,
  engine: EngineState,
  gameId: string,
  bannerVisible: boolean,
  bannerSongNumber: number | null,
): DisplaySnapshot {
  const displayNumber = bannerVisible ? bannerSongNumber : null;
  const song =
    displayNumber !== null
      ? show.songs.find((s) => s.n === displayNumber) ?? null
      : null;

  return {
    seq: engine.seq,
    gameId,
    calledNumbers: engine.calledOrder.map((c) => c.n),
    lastCalledNumber: engine.lastCalledNumber,
    activeSong: song
      ? {
          n: song.n,
          artist: song.artist,
          title: song.title,
          displayLabel: song.artist ? `${song.artist} — ${song.title}` : song.title,
        }
      : null,
    playbackPhase: engine.phase === 'song' && !bannerVisible ? 'background' : engine.phase,
    showTitlesOnDisplay: show.behavior.showTitlesOnDisplay,
    bannerVisible: bannerVisible && song !== null,
    updatedAt: new Date().toISOString(),
  };
}

function persistGameState(show: ShowConfig, engine: EngineState, gameId: string, songStarted = false) {
  const payload: GameState = {
    gameId,
    seq: engine.seq,
    calledOrder: engine.calledOrder,
    activeSongNumber: songStarted ? engine.activeSongNumber : null,
    playbackPhase: engine.phase === 'song' && !songStarted ? 'background' : engine.phase,
    showTitlesOnDisplay: show.behavior.showTitlesOnDisplay,
    lastCalledNumber: engine.lastCalledNumber,
    updatedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(LOCAL_GAME_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota
  }

  void fetch('/api/game-state', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

async function requestWakeLock(setActive: (v: boolean) => void) {
  const nav = navigator as Navigator & {
    wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void>; addEventListener?: (e: string, cb: () => void) => void }> };
  };
  if (!nav.wakeLock) return;
  try {
    wakeLockSentinel = await nav.wakeLock.request('screen');
    setActive(true);
    wakeLockSentinel.addEventListener?.('release', () => setActive(false));
  } catch {
    setActive(false);
  }
}

export const useShowStore = create<ShowStore>((set, get) => ({
  loaded: false,
  show: createDefaultShowConfig(),
  engine: createInitialEngineState(),
  gameId: `game-${Date.now()}`,
  workspaceMode: 'live',
  inputBuffer: '',
  inputFlashError: false,
  selectedPrepSong: 1,
  bannerVisible: false,
  bannerSongNumber: null,
  masterVolume: 0.92,
  bgVolume: 0.85,
  wsConnected: false,
  audioAlert: null,
  wakeLockActive: false,
  preflightReport: null,
  toast: null,
  deckStatus: audioEngine.getStatus(),

  showToast: (kind, text) => {
    if (toastTimer) clearTimeout(toastTimer);
    const id = ++toastCounter;
    set({ toast: { id, kind, text } });
    toastTimer = setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null });
    }, 3600);
  },

  dismissToast: () => set({ toast: null }),

  getDisplaySnapshot: () => {
    const s = get();
    return buildSnapshot(s.show, s.engine, s.gameId, s.bannerVisible, s.bannerSongNumber);
  },

  broadcastCurrentSnapshot: () => {
    const snap = get().getDisplaySnapshot();
    syncClient?.publishSnapshot(snap);
  },

  hydrate: async () => {
    let loadedShow = createDefaultShowConfig();
    let loadedGame = createDefaultGameState();

    try {
      const [showRes, gameRes] = await Promise.all([fetch('/api/show'), fetch('/api/game-state')]);
      if (showRes.ok) {
        loadedShow = (await showRes.json()) as ShowConfig;
      }
      if (gameRes.ok) {
        loadedGame = (await gameRes.json()) as GameState;
      }
    } catch {
      // Fallback to localStorage mirror if server unreachable momentarily
      try {
        const raw = localStorage.getItem(LOCAL_GAME_KEY);
        if (raw) loadedGame = JSON.parse(raw) as GameState;
      } catch {
        // ignore
      }
    }

    // Compare localStorage mirror seq in case disk write was interrupted
    try {
      const raw = localStorage.getItem(LOCAL_GAME_KEY);
      if (raw) {
        const localGame = JSON.parse(raw) as GameState;
        if (localGame.gameId === loadedGame.gameId && localGame.seq > loadedGame.seq) {
          loadedGame = localGame;
        }
      }
    } catch {
      // ignore
    }

    audioEngine.setShowConfig(loadedShow);
    audioEngine.setCallbacks({
      onSongNaturalEnd: () => {
        void get().stopSong();
      },
      onSongStarted: (songNumber) => {
        const s = get();
        if (s.engine.phase !== 'song' || s.engine.activeSongNumber !== songNumber) return;
        const { state } = confirmSongStarted(s.engine, songNumber);
        set({ engine: state, bannerVisible: true, bannerSongNumber: songNumber });
        persistGameState(s.show, state, s.gameId, true);
        get().broadcastCurrentSnapshot();
      },
      onSongFailed: (songNumber) => {
        const s = get();
        if (s.engine.phase !== 'song' || s.engine.activeSongNumber !== songNumber) return;
        const res = stopSongToBackground(s.engine, audioEngine.getCurrentTime(), s.show.timings, s.show.behavior.bgPauseMode);
        set({ engine: res.state, bannerVisible: false, bannerSongNumber: null });
        void audioEngine.executeCommands(res.commands);
        persistGameState(s.show, res.state, s.gameId);
        get().broadcastCurrentSnapshot();
        get().showToast('error', `Песня №${songNumber}: ошибка воспроизведения. Проверьте файл и точку старта.`);
      },
      onJingleEnd: (instanceId) => {
        const s = get();
        const now = audioEngine.getCurrentTime();
        const res = finishJingle(s.engine, instanceId, now, s.show.timings);
        set({ engine: res.state });
        void audioEngine.executeCommands(res.commands);
      },
      onContextAlert: (_state, message) => {
        set({ audioAlert: message });
      },
      onBgDeckAutoAdvanced: (nextDeck) => {
        set((state) => ({
          engine: syncBgDeckAfterAutoAdvance(state.engine, nextDeck),
        }));
      },
    });

    const initialEngine = createInitialEngineState(loadedGame.calledOrder, loadedGame.seq);

    set({
      loaded: true,
      show: loadedShow,
      engine: initialEngine,
      gameId: loadedGame.gameId,
      bannerVisible: false,
      bannerSongNumber: null,
    });

    if (!syncClient) {
      syncClient = new LottoSyncClient('console', {
        onDisplayHello: () => {
          get().broadcastCurrentSnapshot();
        },
        onConnectionChange: (wsConnected) => set({ wsConnected }),
      });
    }

    get().broadcastCurrentSnapshot();

    // Auto-start helper for automated test sessions (?autostart=1)
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1') {
      void get().startLiveShow();
    }
  },

  setWorkspaceMode: (mode) => set({ workspaceMode: mode }),
  setSelectedPrepSong: (n) => set({ selectedPrepSong: Math.max(1, Math.min(90, n)) }),

  setMasterVolume: (v) => {
    const clamped = Math.max(0, Math.min(1, v));
    audioEngine.setMasterVolume(clamped);
    set({ masterVolume: clamped });
  },

  setBgVolume: (v) => {
    const clamped = Math.max(0, Math.min(1, v));
    audioEngine.setBgVolume(clamped);
    set({ bgVolume: clamped });
  },

  appendDigit: (digit) => {
    const current = get().inputBuffer;
    const next = current.length >= 2 ? digit : current + digit;
    set({ inputBuffer: next, inputFlashError: false });
    const parsed = Number(next);
    if (parsed >= 1 && parsed <= 90) {
      audioEngine.prewarmSong(parsed);
    }
  },

  backspaceDigit: () => {
    set((s) => ({ inputBuffer: s.inputBuffer.slice(0, -1), inputFlashError: false }));
  },

  clearInput: () => {
    set({ inputBuffer: '', inputFlashError: false });
  },

  submitInputBuffer: async () => {
    const buf = get().inputBuffer.trim();
    if (!buf) return;
    const num = Number(buf);
    if (!Number.isInteger(num) || num < 1 || num > 90) {
      set({ inputFlashError: true });
      get().showToast('error', `Номер «${buf}» вне диапазона 1–90.`);
      setTimeout(() => set({ inputFlashError: false }), 550);
      return;
    }
    await get().playSongNumber(num);
  },

  startLiveShow: async () => {
    await audioEngine.init();
    const s = get();
    const now = audioEngine.getCurrentTime();
    const res = startShow(s.engine, now, s.show.timings);
    set({ engine: res.state, audioAlert: null });
    await audioEngine.executeCommands(res.commands);
    persistGameState(s.show, res.state, s.gameId);
    get().broadcastCurrentSnapshot();
    void requestWakeLock((active) => set({ wakeLockActive: active }));
  },

  resumeAudioAfterAlert: async () => {
    await audioEngine.resumeContext();
    set({ audioAlert: null });
  },

  playSongNumber: async (n, forceRepeat = false) => {
    const pressPerfNow = performance.now();
    const s = get();
    if (s.engine.phase === 'locked') {
      await get().startLiveShow();
    }

    const latest = get();
    const song = latest.show.songs.find((item) => item.n === n);
    const isPlayable = Boolean(song && (song.fileExists || latest.show.behavior.demoSoundcheckMode));

    if (!song || !isPlayable) {
      set({ inputFlashError: true });
      get().showToast('error', `Песня №${n}: файл не найден (и демо-режим отключён).`);
      setTimeout(() => set({ inputFlashError: false }), 550);
      return;
    }

    const now = audioEngine.getCurrentTime();
    const res = triggerSong(latest.engine, {
      songNumber: n,
      now,
      timings: latest.show.timings,
      bgPauseMode: latest.show.behavior.bgPauseMode,
      fadeInOverrideMs: song.fadeInMs,
      forceRepeat,
      deferCall: true,
      isValidSong: true,
    });

    if (res.notice) {
      set({ engine: res.state });
      get().showToast(res.notice.kind, res.notice.message);
      return;
    }

    if (bannerHideTimer) {
      clearTimeout(bannerHideTimer);
      bannerHideTimer = null;
    }

    set({
      engine: res.state,
      inputBuffer: '',
      inputFlashError: false,
      bannerVisible: false,
      bannerSongNumber: null,
    });

    await audioEngine.executeCommands(res.commands, pressPerfNow);
  },

  stopSong: async () => {
    const s = get();
    if (s.engine.phase !== 'song') return;
    const lingeringSongNum = s.bannerVisible ? s.bannerSongNumber : null;
    const now = audioEngine.getCurrentTime();
    const res = stopSongToBackground(s.engine, now, s.show.timings, s.show.behavior.bgPauseMode);
    set({ engine: res.state, bannerVisible: lingeringSongNum !== null, bannerSongNumber: lingeringSongNum });
    await audioEngine.executeCommands(res.commands);
    persistGameState(s.show, res.state, s.gameId);
    get().broadcastCurrentSnapshot();

    // Keep Now Playing banner visible briefly (~2s) before dismissing smoothly
    if (bannerHideTimer) clearTimeout(bannerHideTimer);
    bannerHideTimer = setTimeout(() => {
      if (get().engine.phase !== 'song') {
        set({ bannerVisible: false, bannerSongNumber: null });
        get().broadcastCurrentSnapshot();
      }
    }, 2000);
  },

  repeatSong: async () => {
    const pressPerfNow = performance.now();
    const s = get();
    if (s.engine.activeSongNumber === null) return;
    const song = s.show.songs.find((item) => item.n === s.engine.activeSongNumber);
    const now = audioEngine.getCurrentTime();
    const res = repeatCurrentSong(
      s.engine,
      now,
      s.show.timings,
      s.show.behavior.bgPauseMode,
      song?.fadeInMs,
      true,
    );
    if (bannerHideTimer) clearTimeout(bannerHideTimer);
    set({ engine: res.state, bannerVisible: false, bannerSongNumber: null });
    await audioEngine.executeCommands(res.commands, pressPerfNow);
  },

  panic: async () => {
    pflEngine.stop();
    const s = get();
    if (s.engine.phase === 'locked') return;
    const now = audioEngine.getCurrentTime();
    const res = triggerPanic(s.engine, now, s.show.timings);
    if (bannerHideTimer) clearTimeout(bannerHideTimer);
    set({ engine: res.state, bannerVisible: false, bannerSongNumber: null, inputBuffer: '' });
    if (res.notice) {
      get().showToast(res.notice.kind, res.notice.message);
    }
    await audioEngine.executeCommands(res.commands);
    persistGameState(s.show, res.state, s.gameId);
    get().broadcastCurrentSnapshot();
  },

  returnBg: async () => {
    const s = get();
    if (s.engine.phase === 'locked') {
      await get().startLiveShow();
      return;
    }
    const now = audioEngine.getCurrentTime();
    const res = returnToBackground(s.engine, now, s.show.timings, s.show.behavior.bgPauseMode);
    if (bannerHideTimer) clearTimeout(bannerHideTimer);
    set({ engine: res.state, bannerVisible: false, bannerSongNumber: null });
    await audioEngine.executeCommands(res.commands);
    persistGameState(s.show, res.state, s.gameId);
    get().broadcastCurrentSnapshot();
  },

  nextBg: async () => {
    const s = get();
    const now = audioEngine.getCurrentTime();
    const res = nextBackgroundTrack(s.engine, now, s.show.timings);
    set({ engine: res.state });
    await audioEngine.executeCommands(res.commands);
  },

  fireJingle: async (jingle) => {
    const s = get();
    if (s.engine.phase === 'locked') {
      get().showToast('warn', 'Нажмите «Начать шоу», чтобы разблокировать звук.');
      return;
    }
    if (!jingle.fileExists && !s.show.behavior.demoSoundcheckMode) {
      get().showToast('error', `Перебивка «${jingle.label}»: файл не загружен.`);
      return;
    }
    const now = audioEngine.getCurrentTime();
    const durationSec = audioEngine.getJingleDuration(jingle.id);
    const instanceId = `${jingle.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const res = triggerJingle(s.engine, {
      instanceId,
      jingleId: jingle.id,
      mode: jingle.mode,
      durationSec,
      now,
      timings: s.show.timings,
    });
    set({ engine: res.state });
    await audioEngine.executeCommands(res.commands);
  },

  undoLastBarrel: async () => {
    const s = get();
    if (s.engine.calledOrder.length === 0) return;
    const removed = s.engine.calledOrder[s.engine.calledOrder.length - 1];
    const res = undoLastCalled(s.engine);
    set({ engine: res.state });
    persistGameState(s.show, res.state, s.gameId, s.bannerVisible);
    get().broadcastCurrentSnapshot();
    get().showToast('info', `Снята отметка с бочонка №${removed.n} (звук не прерван).`);
  },

  unmarkBarrel: (n) => {
    const s = get();
    const res = unmarkCalledNumber(s.engine, n);
    if (res.state === s.engine) return;
    set({ engine: res.state });
    persistGameState(s.show, res.state, s.gameId, s.bannerVisible);
    get().broadcastCurrentSnapshot();
    get().showToast('info', `Снята отметка с бочонка №${n} (звук не прерван).`);
  },

  markBarrelSilently: (n) => {
    const s = get();
    const res = markCalledSilently(s.engine, n);
    if (res.state === s.engine) return;
    set({ engine: res.state });
    persistGameState(s.show, res.state, s.gameId, s.bannerVisible);
    get().broadcastCurrentSnapshot();
    get().showToast('info', `Бочонок №${n} отмечен на табло без запуска звука.`);
  },

  startNewGame: async () => {
    const s = get();
    const now = audioEngine.getCurrentTime();
    const res = resetNewGame(s.engine, now, s.show.timings);
    const nextGameId = `game-${Date.now()}`;
    if (bannerHideTimer) clearTimeout(bannerHideTimer);
    set({ engine: res.state, gameId: nextGameId, bannerVisible: false, bannerSongNumber: null, inputBuffer: '' });
    await audioEngine.executeCommands(res.commands);
    persistGameState(s.show, res.state, nextGameId);
    get().broadcastCurrentSnapshot();
    get().showToast('success', 'Начата новая игра — табло очищено.');
  },

  toggleShowTitlesOnDisplay: async () => {
    const s = get();
    const nextShow: ShowConfig = {
      ...s.show,
      behavior: {
        ...s.show.behavior,
        showTitlesOnDisplay: !s.show.behavior.showTitlesOnDisplay,
      },
    };
    if (!(await get().saveShowConfig(nextShow))) return;
    const current = get();
    persistGameState(current.show, current.engine, current.gameId, current.bannerVisible);
    get().broadcastCurrentSnapshot();
  },

  updateSong: async (song) => {
    const s = get();
    const nextSongs = s.show.songs.map((item) => (item.n === song.n ? song : item));
    if (await get().saveShowConfig({ ...s.show, songs: nextSongs })) {
      get().showToast('success', `Сохранены настройки трека №${song.n} (создан автобэкап).`);
    }
  },

  applyPersistedShow: (persisted) => {
    const previous = get().show.behavior;
    if (persisted.behavior.outputDeviceId !== previous.outputDeviceId ||
        persisted.behavior.pflDeviceId !== previous.pflDeviceId) pflEngine.stop();
    audioEngine.setShowConfig(persisted);
    set({ show: persisted });
    get().broadcastCurrentSnapshot();
  },

  saveShowConfig: async (nextShow) => {
    try {
      const res = await fetch('/api/show', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextShow),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      get().applyPersistedShow((await res.json()) as ShowConfig);
      return true;
    } catch {
      get().showToast('error', 'Настройки не сохранены. Повторите сохранение.');
      return false;
    }
  },

  setPreflightReport: (report) => set({ preflightReport: report }),

  refreshDeckStatus: () => {
    const s = get();
    const now = audioEngine.getCurrentTime();
    const advanced = advanceClock(s.engine, now, s.show.timings);
    const status = audioEngine.getStatus();

    // Optional auto-stop after configured timer threshold (OFF by default)
    if (
      s.show.behavior.autoStopEnabled &&
      advanced.state.phase === 'song' &&
      status.elapsedFromCue >= s.show.behavior.autoStopSec
    ) {
      void get().stopSong();
      return;
    }

    if (advanced.commands.length > 0) {
      void audioEngine.executeCommands(advanced.commands);
    }

    set({
      engine: advanced.state,
      deckStatus: status,
    });

    // Publish 32-band EQ frame (~30fps caller loop) when song is playing
    if (advanced.state.phase === 'song') {
      const bands = audioEngine.sampleEqBands();
      syncClient?.publishEqFrame(bands, true);
    } else if (s.bannerVisible) {
      syncClient?.publishEqFrame(new Array(32).fill(0), false);
    }
  },
}));
