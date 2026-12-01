import type { BackgroundEntry, JingleEntry, ShowConfig, SongEntry } from '../types/show';
import {
  buildScaledCurve,
  dbToGain,
  type DeckId,
  type EngineCommand,
  type RampCurve,
} from './stateMachine';

export interface AudioDeckStatus {
  currentTime: number;
  duration: number;
  elapsedFromCue: number;
  bgTitle: string;
  bgCurrentTime: number;
  bgDuration: number;
  lastLatencyMs: number | null;
  limiterGainReductionDb: number;
  limiterMode: 'worklet' | 'compressor';
  masterPeak: number;
  contextState: AudioContextState | 'uninitialized';
  outputDeviceLabel: string;
}

export interface AudioOutputDeviceInfo {
  deviceId: string;
  label: string;
}

interface SongDeckHardware {
  id: DeckId;
  audio: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  trim: GainNode;
  fader: GainNode;
  prewarmedSong: number | null;
  prewarmedCue: number;
  prewarmToken: number;
  playingSongNumber: number | null;
  playingCue: number;
  playToken: number;
  hasStarted: boolean;
  ready: boolean;
  demoStop?: () => void;
  demoStartedAt?: number;
  demoCue?: number;
}

interface BgDeckHardware {
  id: DeckId;
  audio: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  trim: GainNode;
  fader: GainNode;
  trackIndex: number | null;
  demoStop?: () => void;
  demoOffsetSec: number;
  demoStartedAt?: number;
}

type AudioClockEventKey = string;

interface ScheduledClockEvent {
  node: ConstantSourceNode;
  cancelled: boolean;
}

function waitForMediaEvent(audio: HTMLMediaElement, event: 'loadedmetadata' | 'seeked' | 'canplay', signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      audio.removeEventListener(event, success);
      audio.removeEventListener('error', failed);
      signal?.removeEventListener('abort', failed);
    };
    const success = () => {
      cleanup();
      resolve();
    };
    const failed = () => {
      cleanup();
      reject(new Error('Ошибка загрузки аудио'));
    };
    const timer = setTimeout(failed, 4000);
    audio.addEventListener(event, success, { once: true });
    audio.addEventListener('error', failed, { once: true });
    signal?.addEventListener('abort', failed, { once: true });
    if (audio.error || signal?.aborted) failed();
  });
}

/**
 * Live Web Audio Engine for Musical Lotto DJ Console.
 * - 2 persistent Song <audio> decks + 2 persistent BG <audio> decks (MediaElementAudioSourceNode)
 * - Pre-decoded AudioBuffer jingles
 * - AudioWorklet 4ms Lookahead Peak Limiter with automatic safe DynamicsCompressorNode fallback
 * - Scaled equal-power fades via cancelAndHoldAtTime (zero mid-fade jump clicks)
 * - Audio-clock ConstantSourceNode.onended scheduling (immune to hidden-tab setTimeout throttling)
 * - Built-in melodic Demo/Soundcheck synth when physical MP3 files are not yet dropped into media/
 */
export class LottoAudioEngine {
  private ctx: AudioContext | null = null;
  private songBus: GainNode | null = null;
  private bgBus: GainNode | null = null;
  private duckBus: GainNode | null = null;
  private jingleBus: GainNode | null = null;
  private masterHeadroom: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterTimeData: Uint8Array<ArrayBuffer> | null = null;
  private limiterMode: 'worklet' | 'compressor' = 'compressor';
  private limiterGainReductionDb = 0;

  private songDecks: Record<DeckId, SongDeckHardware> | null = null;
  private bgDecks: Record<DeckId, BgDeckHardware> | null = null;
  private jingleBuffers = new Map<string, AudioBuffer>();
  private activeJingleNodes = new Map<string, { stop: () => void }>();

  private clockEvents = new Map<AudioClockEventKey, ScheduledClockEvent>();
  private fftData: Uint8Array<ArrayBuffer> | null = null;
  private eqBands = new Array<number>(32).fill(0);

  private showConfig: ShowConfig | null = null;
  private bgVolume = 0.85;
  private bgBusActive = false;
  private masterVolume = 0.92;
  private currentBgIndex = 0;
  private lastBgIndex = -1;
  private activeSongDeckId: DeckId | null = null;
  private activeBgDeckId: DeckId = 'A';
  private lastLatencyMs: number | null = null;
  private outputDeviceLabel = 'Системный выход по умолчанию';

  private onSongNaturalEnd?: () => void;
  private onSongStarted?: (songNumber: number) => void;
  private onSongFailed?: (songNumber: number) => void;
  private onJingleEnd?: (instanceId: string) => void;
  private onContextAlert?: (state: AudioContextState, message: string | null) => void;
  private onBgDeckAutoAdvanced?: (nextDeck: DeckId) => void;

  public setCallbacks(cbs: {
    onSongNaturalEnd?: () => void;
    onSongStarted?: (songNumber: number) => void;
    onSongFailed?: (songNumber: number) => void;
    onJingleEnd?: (instanceId: string) => void;
    onContextAlert?: (state: AudioContextState, message: string | null) => void;
    onBgDeckAutoAdvanced?: (nextDeck: DeckId) => void;
  }) {
    this.onSongNaturalEnd = cbs.onSongNaturalEnd;
    this.onSongStarted = cbs.onSongStarted;
    this.onSongFailed = cbs.onSongFailed;
    this.onJingleEnd = cbs.onJingleEnd;
    this.onContextAlert = cbs.onContextAlert;
    this.onBgDeckAutoAdvanced = cbs.onBgDeckAutoAdvanced;
  }

  public setShowConfig(config: ShowConfig) {
    this.showConfig = config;
    if (this.ctx) {
      void this.preloadJingles(config.jingles);
    }
  }

  public getCurrentTime(): number {
    return this.ctx ? this.ctx.currentTime : performance.now() / 1000;
  }

  public getOutputDeviceId(): string | null {
    if (!this.ctx) return null;
    const ctx = this.ctx as AudioContext & { sinkId?: string | object };
    return typeof ctx.sinkId === 'string' ? ctx.sinkId : '';
  }

  public async init(): Promise<void> {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      return;
    }

    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;

    ctx.onstatechange = () => {
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') {
        this.onContextAlert?.(
          this.ctx.state,
          'Аудиодвижок приостановлен системой (возможно, переключился HDMI/аудиовыход). Нажмите «Возобновить звук».',
        );
      } else if (this.ctx.state === 'running') {
        this.onContextAlert?.('running', null);
      }
    };

    if (navigator.mediaDevices && 'ondevicechange' in navigator.mediaDevices) {
      navigator.mediaDevices.ondevicechange = () => {
        if (this.ctx && this.ctx.state !== 'running') {
          this.onContextAlert?.(
            this.ctx.state,
            'Обнаружено изменение аудиоустройств (HDMI / USB). Проверьте выбранный выход.',
          );
        }
      };
    }

    // Buses
    const songBus = ctx.createGain();
    const bgBus = ctx.createGain();
    bgBus.gain.value = 0;

    const duckBus = ctx.createGain();
    duckBus.gain.value = 1;

    const jingleBus = ctx.createGain();
    jingleBus.gain.value = 1;

    // -1 dB master headroom before limiter so song + jingle overlap stays clean
    const masterHeadroom = ctx.createGain();
    masterHeadroom.gain.value = dbToGain(-1.0);

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.masterVolume;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;
    this.fftData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    const masterAnalyser = ctx.createAnalyser();
    masterAnalyser.fftSize = 256;
    this.masterTimeData = new Uint8Array(new ArrayBuffer(masterAnalyser.fftSize));

    // Tap Song Bus into AnalyserNode (visual EQ strictly reflects song bus!)
    songBus.connect(analyser);
    songBus.connect(duckBus);
    bgBus.connect(duckBus);
    duckBus.connect(masterHeadroom);
    jingleBus.connect(masterHeadroom);
    masterHeadroom.connect(masterGain);

    // Master Limiter: prefer AudioWorklet Lookahead Peak Limiter, fallback to safe DynamicsCompressorNode
    let limiterNode: AudioNode;
    try {
      await ctx.audioWorklet.addModule('/worklets/lookahead-limiter.js');
      const worklet = new AudioWorkletNode(ctx, 'lookahead-limiter', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      worklet.port.onmessage = (ev) => {
        if (typeof ev.data?.gainReductionDb === 'number') {
          this.limiterGainReductionDb = ev.data.gainReductionDb;
        }
      };
      limiterNode = worklet;
      this.limiterMode = 'worklet';
    } catch {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -1.5;
      comp.knee.value = 0;
      comp.ratio.value = 20;
      comp.attack.value = 0.002;
      comp.release.value = 0.1;
      limiterNode = comp;
      this.limiterMode = 'compressor';
    }

    masterGain.connect(limiterNode);
    limiterNode.connect(masterAnalyser);
    limiterNode.connect(ctx.destination);

    this.songBus = songBus;
    this.bgBus = bgBus;
    this.duckBus = duckBus;
    this.jingleBus = jingleBus;
    this.masterHeadroom = masterHeadroom;
    this.masterGain = masterGain;
    this.analyser = analyser;
    this.masterAnalyser = masterAnalyser;

    // Create 2 persistent Song <audio> decks + 2 persistent BG <audio> decks ONCE
    this.songDecks = {
      A: this.createSongDeck(ctx, 'A', songBus),
      B: this.createSongDeck(ctx, 'B', songBus),
    };
    this.bgDecks = {
      A: this.createBgDeck(ctx, 'A', bgBus),
      B: this.createBgDeck(ctx, 'B', bgBus),
    };

    if (this.showConfig) {
      if (this.showConfig.behavior.outputDeviceId) {
        await this.setOutputDevice(this.showConfig.behavior.outputDeviceId).catch(() => {
          this.outputDeviceLabel = 'Системный выход (выбранный ранее недоступен)';
        });
      }
      void this.preloadJingles(this.showConfig.jingles);
    }

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  }

  private createSongDeck(ctx: AudioContext, id: DeckId, bus: GainNode): SongDeckHardware {
    const audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    const source = ctx.createMediaElementSource(audio);
    const trim = ctx.createGain();
    const fader = ctx.createGain();
    fader.gain.value = 0;
    source.connect(trim);
    trim.connect(fader);
    fader.connect(bus);

    audio.addEventListener('ended', () => {
      if (this.activeSongDeckId === id && this.songDecks?.[id].hasStarted) {
        this.onSongNaturalEnd?.();
      }
    });
    audio.addEventListener('error', () => {
      const deck = this.songDecks?.[id];
      if (this.activeSongDeckId === id && deck?.hasStarted && deck.playingSongNumber !== null) {
        this.onSongFailed?.(deck.playingSongNumber);
      }
    });

    return {
      id,
      audio,
      source,
      trim,
      fader,
      prewarmedSong: null,
      prewarmedCue: 0,
      prewarmToken: 0,
      playingSongNumber: null,
      playingCue: 0,
      playToken: 0,
      hasStarted: false,
      ready: false,
    };
  }

  private createBgDeck(ctx: AudioContext, id: DeckId, bus: GainNode): BgDeckHardware {
    const audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    const source = ctx.createMediaElementSource(audio);
    const trim = ctx.createGain();
    const fader = ctx.createGain();
    fader.gain.value = id === 'A' ? 1 : 0;
    source.connect(trim);
    trim.connect(fader);
    fader.connect(bus);

    audio.addEventListener('ended', () => {
      if (this.activeBgDeckId === id) {
        const shouldPlay = this.bgBusActive || this.showConfig?.behavior.bgPauseMode === 'radio';
        this.crossfadeToNextBackground(this.showConfig?.timings.bgCrossfadeSec ?? 4.0, shouldPlay);
        this.onBgDeckAutoAdvanced?.(this.activeBgDeckId);
      }
    });

    return {
      id,
      audio,
      source,
      trim,
      fader,
      trackIndex: null,
      demoOffsetSec: 0,
    };
  }

  public async resumeContext(): Promise<void> {
    if (!this.ctx) {
      await this.init();
      return;
    }
    if (this.ctx.state !== 'running') {
      await this.ctx.resume();
    }
  }

  public setMasterVolume(value: number) {
    this.masterVolume = Math.max(0, Math.min(1, value));
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.safeHold(this.masterGain.gain, now);
      this.masterGain.gain.linearRampToValueAtTime(this.masterVolume, now + 0.03);
    }
  }

  public setBgVolume(value: number) {
    this.bgVolume = Math.max(0, Math.min(1, value));
    if (this.ctx && this.bgBus && this.bgBusActive) {
      const now = this.ctx.currentTime;
      this.safeHold(this.bgBus.gain, now);
      this.bgBus.gain.linearRampToValueAtTime(this.bgVolume, now + 0.04);
    }
  }

  public async listOutputDevices(requestMicPermission = false): Promise<{
    devices: AudioOutputDeviceInfo[];
    supported: boolean;
    needsPermission: boolean;
  }> {
    const supported =
      typeof AudioContext !== 'undefined' &&
      'setSinkId' in AudioContext.prototype &&
      Boolean(navigator.mediaDevices?.enumerateDevices);

    if (!supported) {
      return { devices: [], supported: false, needsPermission: false };
    }

    if (requestMicPermission && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      } catch {
        // User denied permission; enumerate anyway
      }
    }

    const all = await navigator.mediaDevices.enumerateDevices();
    const outputs = all.filter((d) => d.kind === 'audiooutput');
    const needsPermission = outputs.length > 0 && outputs.every((d) => !d.label);

    return {
      devices: outputs.map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || (d.deviceId === 'default' ? 'Системный выход по умолчанию' : `Аудиовыход #${idx + 1}`),
      })),
      supported: true,
      needsPermission,
    };
  }

  public async setOutputDevice(deviceId: string, label?: string): Promise<boolean> {
    if (!this.ctx) {
      this.outputDeviceLabel = label || (deviceId ? 'Выбранный аудиовыход' : 'Системный выход по умолчанию');
      return true;
    }
    const ctxWithSink = this.ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (typeof ctxWithSink.setSinkId !== 'function') {
      return false;
    }
    try {
      await ctxWithSink.setSinkId(deviceId || '');
      this.outputDeviceLabel = label || (deviceId ? 'Выбранный аудиовыход' : 'Системный выход по умолчанию');
      return true;
    } catch {
      this.outputDeviceLabel = 'Системный выход (ошибка переключения)';
      return false;
    }
  }

  /**
   * Schedule a cancellable callback tightly locked to the Web Audio clock
   * via a silent ConstantSourceNode (immune to hidden-window setTimeout throttling).
   */
  private scheduleAudioClockEvent(key: AudioClockEventKey, targetAudioTime: number, fn: () => void) {
    this.cancelAudioClockEvent(key);
    if (!this.ctx) {
      fn();
      return;
    }
    const now = this.ctx.currentTime;
    if (targetAudioTime <= now + 0.005) {
      fn();
      return;
    }

    const src = this.ctx.createConstantSource();
    const silent = this.ctx.createGain();
    silent.gain.value = 0;
    src.connect(silent);
    silent.connect(this.ctx.destination);

    const record: ScheduledClockEvent = { node: src, cancelled: false };
    this.clockEvents.set(key, record);

    src.onended = () => {
      try {
        src.disconnect();
        silent.disconnect();
      } catch {
        // ignore
      }
      if (!record.cancelled && this.clockEvents.get(key) === record) {
        this.clockEvents.delete(key);
        fn();
      }
    };

    src.start(now);
    src.stop(targetAudioTime);
  }

  private cancelAudioClockEvent(key: AudioClockEventKey) {
    const existing = this.clockEvents.get(key);
    if (!existing) return;
    existing.cancelled = true;
    this.clockEvents.delete(key);
    try {
      existing.node.onended = null;
      existing.node.stop();
      existing.node.disconnect();
    } catch {
      // ignore already stopped
    }
  }

  private safeHold(param: AudioParam, now: number) {
    const paramWithHold = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
    if (typeof paramWithHold.cancelAndHoldAtTime === 'function') {
      paramWithHold.cancelAndHoldAtTime(now);
    } else {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
    }
  }

  private scheduleScaledCurve(
    param: AudioParam,
    from: number,
    to: number,
    startAt: number,
    duration: number,
    curve: RampCurve,
  ) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const safeStart = Math.max(now + 0.005, startAt);
    const safeDur = Math.max(0.01, duration); // >=10ms micro-ramp prevents zero-crossing clicks

    this.safeHold(param, now);
    param.setValueAtTime(from, safeStart);
    try {
      const values = buildScaledCurve(from, to, curve, 128);
      param.setValueCurveAtTime(values, safeStart, safeDur);
    } catch {
      param.linearRampToValueAtTime(to, safeStart + safeDur);
    }
  }

  /**
   * Pre-warm standby song deck on every digit press with cancellation token.
   * Strictly follows loadedmetadata -> currentTime = cue -> seeked + canplay.
   */
  public prewarmSong(songNumber: number) {
    if (!this.ctx || !this.songDecks || !this.showConfig) return;
    const song = this.showConfig.songs.find((s) => s.n === songNumber);
    if (!song || !song.file || !song.fileExists) return;

    const standbyId: DeckId = this.activeSongDeckId === 'A' ? 'B' : 'A';
    const deck = this.songDecks[standbyId];
    const cue = Math.max(0, song.cue ?? 0);

    if (deck.prewarmedSong === songNumber && deck.prewarmedCue === cue && deck.ready) {
      return;
    }

    const token = ++deck.prewarmToken;
    deck.prewarmedSong = songNumber;
    deck.prewarmedCue = cue;
    deck.ready = false;

    const url = `/media/songs/${encodeURIComponent(song.file)}`;
    const audio = deck.audio;

    const onCanPlay = () => {
      if (deck.prewarmToken !== token) return;
      deck.ready = true;
    };

    const seekToCue = () => {
      if (deck.prewarmToken !== token) return;
      const targetCue = Number.isFinite(audio.duration) ? Math.min(cue, Math.max(0, audio.duration - 0.5)) : cue;
      if (Math.abs(audio.currentTime - targetCue) > 0.05) {
        audio.addEventListener(
          'seeked',
          () => {
            if (deck.prewarmToken !== token) return;
            if (audio.readyState >= 3) onCanPlay();
            else audio.addEventListener('canplay', onCanPlay, { once: true });
          },
          { once: true },
        );
        audio.currentTime = targetCue;
      } else {
        onCanPlay();
      }
    };

    audio.pause();
    audio.src = url;
    audio.load();

    if (audio.readyState >= 1) {
      seekToCue();
    } else {
      audio.addEventListener('loadedmetadata', seekToCue, { once: true });
    }
  }

  public async executeCommands(commands: EngineCommand[], pressPerfNow?: number): Promise<void> {
    if (!this.ctx) {
      await this.init();
    }
    if (!this.ctx) return;

    for (const cmd of commands) {
      switch (cmd.type) {
        case 'RESUME_AUDIO': {
          if (this.ctx.state !== 'running') {
            await this.ctx.resume();
          }
          break;
        }
        case 'START_BG': {
          this.cancelAudioClockEvent('bg-pause');
          this.cancelAudioClockEvent('bg-start');
          this.activeBgDeckId = cmd.deck;
          const delay = cmd.startAt - this.ctx.currentTime;
          if (delay > 0.015) {
            this.scheduleAudioClockEvent('bg-start', cmd.startAt, () => {
              this.startBackgroundDeck(cmd.deck, cmd.fadeInSec, cmd.resumeFromPause);
            });
          } else {
            this.startBackgroundDeck(cmd.deck, cmd.fadeInSec, cmd.resumeFromPause);
          }
          break;
        }
        case 'FADE_BG_BUS': {
          this.cancelAudioClockEvent('bg-start');
          this.cancelAudioClockEvent('bg-pause');
          if (cmd.to <= 0.001) {
            this.bgBusActive = false;
          }
          if (this.bgBus) {
            this.scheduleScaledCurve(
              this.bgBus.gain,
              cmd.from * this.bgVolume,
              cmd.to * this.bgVolume,
              cmd.startAt,
              cmd.duration,
              cmd.curve,
            );
            if (cmd.pauseWhenDone) {
              this.scheduleAudioClockEvent('bg-pause', cmd.startAt + cmd.duration + 0.03, () => {
                this.pauseBackgroundDecks();
              });
            }
          }
          break;
        }
        case 'NEXT_BG_TRACK': {
          this.crossfadeToNextBackground(cmd.crossfadeSec, cmd.playAudio);
          break;
        }
        case 'START_SONG': {
          this.activeSongDeckId = cmd.deck;
          this.cancelAudioClockEvent(`song-pause-${cmd.deck}`);
          this.cancelAudioClockEvent(`song-start-${cmd.deck}`);
          const delay = cmd.startAt - this.ctx.currentTime;
          if (delay > 0.015) {
            this.scheduleAudioClockEvent(`song-start-${cmd.deck}`, cmd.startAt, () => {
              void this.playSongOnDeck(cmd.deck, cmd.songNumber, cmd.fadeInSec, pressPerfNow);
            });
          } else {
            void this.playSongOnDeck(cmd.deck, cmd.songNumber, cmd.fadeInSec, pressPerfNow);
          }
          break;
        }
        case 'FADE_SONG_DECK': {
          this.cancelAudioClockEvent(`song-start-${cmd.deck}`);
          this.cancelAudioClockEvent(`song-pause-${cmd.deck}`);
          const deck = this.songDecks?.[cmd.deck];
          if (deck) {
            // Invalidate any pending async load on this fading-out deck
            deck.playToken++;
            deck.prewarmToken++;
            if (this.activeSongDeckId === cmd.deck && cmd.to <= 0.001) {
              this.activeSongDeckId = null;
            }
            this.scheduleScaledCurve(
              deck.fader.gain,
              cmd.from,
              cmd.to,
              cmd.startAt,
              cmd.duration,
              cmd.curve,
            );
            if (cmd.pauseWhenDone) {
              this.scheduleAudioClockEvent(`song-pause-${cmd.deck}`, cmd.startAt + cmd.duration + 0.03, () => {
                this.stopSongDeckHardware(deck);
              });
            }
          }
          break;
        }
        case 'FADE_DUCK': {
          if (this.duckBus) {
            this.scheduleScaledCurve(
              this.duckBus.gain,
              cmd.from,
              cmd.to,
              cmd.startAt,
              cmd.duration,
              'linear',
            );
          }
          break;
        }
        case 'PLAY_JINGLE': {
          this.playJingleOverlay(cmd.instanceId, cmd.jingleId);
          break;
        }
        case 'STOP_ALL_JINGLES': {
          this.stopAllJingles();
          break;
        }
        case 'HARD_MUTE_ALL': {
          this.hardMuteAll();
          break;
        }
      }
    }
  }

  private async playSongOnDeck(
    deckId: DeckId,
    songNumber: number,
    fadeInSec: number,
    pressPerfNow?: number,
  ) {
    if (!this.ctx || !this.songDecks || !this.showConfig) return;
    const deck = this.songDecks[deckId];
    const song = this.showConfig.songs.find((s) => s.n === songNumber);
    if (!song) {
      this.onSongFailed?.(songNumber);
      return;
    }

    this.stopSongDeckHardware(deck);
    const myPlayToken = ++deck.playToken;
    const isCurrent = () => deck.playToken === myPlayToken && this.activeSongDeckId === deckId;
    const cue = Math.max(0, song.cue ?? 0);
    deck.playingSongNumber = songNumber;
    deck.playingCue = cue;

    try {
      deck.trim.gain.setValueAtTime(dbToGain(song.gainDb ?? 0), this.ctx.currentTime);
      if (song.file && song.fileExists) {
        const audio = deck.audio;
        const url = `/media/songs/${encodeURIComponent(song.file)}`;
        if (deck.prewarmedSong !== songNumber || audio.getAttribute('src') !== url || audio.error) {
          ++deck.prewarmToken;
          deck.prewarmedSong = songNumber;
          deck.prewarmedCue = cue;
          audio.src = url;
          audio.load();
        }
        if (audio.readyState < 1) await waitForMediaEvent(audio, 'loadedmetadata');
        if (!isCurrent()) return;
        if (Number.isFinite(audio.duration) && cue >= audio.duration) throw new Error('Cue beyond end');
        if (audio.seeking || Math.abs(audio.currentTime - cue) > 0.05) {
          audio.currentTime = cue;
          if (audio.seeking) await waitForMediaEvent(audio, 'seeked');
        }
        if (!isCurrent()) return;
        if (audio.readyState < 3) await waitForMediaEvent(audio, 'canplay');
        if (!isCurrent()) return;

        this.scheduleScaledCurve(deck.fader.gain, 0, 1, this.ctx.currentTime, fadeInSec, 'equal-power-in');
        await audio.play();
        if (!isCurrent()) return;
        if (pressPerfNow !== undefined) this.lastLatencyMs = Math.round(performance.now() - pressPerfNow);
      } else if (this.showConfig.behavior.demoSoundcheckMode) {
        this.startDemoSongSynth(deck, song, fadeInSec, pressPerfNow);
      } else {
        throw new Error('Audio file missing');
      }
    } catch {
      if (isCurrent()) this.onSongFailed?.(songNumber);
      return;
    }
    deck.hasStarted = true;
    this.onSongStarted?.(songNumber);
  }

  private startDemoSongSynth(
    deck: SongDeckHardware,
    song: SongEntry,
    fadeInSec: number,
    pressPerfNow?: number,
  ) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Musical chord + bass pulse unique to barrel number 1..90
    const rootMidi = 48 + ((song.n * 7) % 19);
    const rootFreq = 440 * Math.pow(2, (rootMidi - 69) / 12);
    const intervals = song.n % 2 === 0 ? [1, 1.25, 1.5, 2] : [1, 1.2, 1.5, 1.8];

    const subGain = ctx.createGain();
    subGain.gain.value = 0.28;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800 + (song.n % 6) * 350;

    subGain.connect(filter);
    filter.connect(deck.trim);

    const oscs: OscillatorNode[] = [];
    intervals.forEach((ratio, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : idx === 3 ? 'triangle' : 'sine';
      osc.frequency.value = rootFreq * ratio;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.35 : 0.22;
      osc.connect(g);
      g.connect(subGain);
      osc.start(now);
      oscs.push(osc);
    });

    // Rhythmic LFO pulse so the 32-band visualizer dances vibrantly
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 1.9 + (song.n % 5) * 0.25;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 950;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start(now);

    this.scheduleScaledCurve(deck.fader.gain, 0, 1, now, fadeInSec, 'equal-power-in');
    deck.demoStartedAt = now;
    deck.demoCue = song.cue ?? 0;
    deck.demoStop = () => {
      try {
        lfo.stop();
        lfo.disconnect();
        oscs.forEach((o) => {
          o.stop();
          o.disconnect();
        });
        subGain.disconnect();
        filter.disconnect();
      } catch {
        // ignore
      }
      deck.demoStop = undefined;
      deck.demoStartedAt = undefined;
    };

    if (pressPerfNow !== undefined) {
      this.lastLatencyMs = Math.round(performance.now() - pressPerfNow);
    }
  }

  private stopSongDeckHardware(deck: SongDeckHardware) {
    deck.hasStarted = false;
    try {
      deck.audio.pause();
    } catch {
      // ignore
    }
    if (deck.demoStop) {
      deck.demoStop();
    }
  }

  private pickRandomBgIndex(): number {
    const list = this.showConfig?.background ?? [];
    if (list.length <= 1) return 0;
    let candidate = Math.floor(Math.random() * list.length);
    if (candidate === this.lastBgIndex) {
      candidate = (candidate + 1) % list.length;
    }
    this.lastBgIndex = candidate;
    return candidate;
  }

  private startBackgroundDeck(deckId: DeckId, fadeInSec: number, resumeFromPause: boolean) {
    if (!this.ctx || !this.bgDecks || !this.bgBus || !this.showConfig) return;
    const deck = this.bgDecks[deckId];
    const otherId: DeckId = deckId === 'A' ? 'B' : 'A';
    const other = this.bgDecks[otherId];
    const now = this.ctx.currentTime;

    if (deck.trackIndex === null) {
      this.currentBgIndex = this.pickRandomBgIndex();
      deck.trackIndex = this.currentBgIndex;
    }

    const bgEntry: BackgroundEntry | undefined = this.showConfig.background[deck.trackIndex];
    deck.trim.gain.setValueAtTime(dbToGain(bgEntry?.gainDb ?? -4), now);
    deck.fader.gain.setValueAtTime(1, now);
    other.fader.gain.setValueAtTime(0, now);

    if (bgEntry?.file && bgEntry.fileExists) {
      const targetUrl = `/media/background/${encodeURIComponent(bgEntry.file)}`;
      if (!resumeFromPause || !deck.audio.src.endsWith(targetUrl)) {
        deck.audio.src = targetUrl;
        deck.audio.load();
      }
      void deck.audio.play().catch(() => {});
    } else if (this.showConfig.behavior.demoSoundcheckMode) {
      if (!deck.demoStop) {
        this.startDemoBgSynth(deck, deck.trackIndex);
      }
    }

    this.bgBusActive = true;
    this.scheduleScaledCurve(
      this.bgBus.gain,
      this.bgBus.gain.value,
      this.bgVolume,
      now,
      fadeInSec,
      'equal-power-in',
    );
  }

  private startDemoBgSynth(deck: BgDeckHardware, index: number) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Warm subtle ambient lounge pad
    const roots = [130.81, 146.83, 164.81, 174.61];
    const base = roots[index % roots.length];
    const freqs = [base, base * 1.25, base * 1.5, base * 1.875];

    const padGain = ctx.createGain();
    padGain.gain.value = 0.09;
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 620;
    padGain.connect(lpf);
    lpf.connect(deck.trim);

    const oscs = freqs.map((f) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(padGain);
      o.start(now);
      return o;
    });

    deck.demoStartedAt = now;
    deck.demoStop = () => {
      if (deck.demoStartedAt !== undefined) {
        deck.demoOffsetSec += ctx.currentTime - deck.demoStartedAt;
      }
      try {
        oscs.forEach((o) => {
          o.stop();
          o.disconnect();
        });
        padGain.disconnect();
        lpf.disconnect();
      } catch {
        // ignore
      }
      deck.demoStop = undefined;
      deck.demoStartedAt = undefined;
    };
  }

  private pauseBackgroundDecks() {
    if (!this.bgDecks) return;
    for (const id of ['A', 'B'] as const) {
      try {
        this.bgDecks[id].audio.pause();
      } catch {
        // ignore
      }
      if (this.bgDecks[id].demoStop) {
        this.bgDecks[id].demoStop!();
      }
    }
  }

  private crossfadeToNextBackground(crossfadeSec: number, playAudio = true) {
    if (!this.ctx || !this.bgDecks || !this.showConfig) return;
    const fromId = this.activeBgDeckId;
    const toId: DeckId = fromId === 'A' ? 'B' : 'A';
    const fromDeck = this.bgDecks[fromId];
    const toDeck = this.bgDecks[toId];
    const now = this.ctx.currentTime;

    this.activeBgDeckId = toId;
    const nextIdx = this.pickRandomBgIndex();
    this.currentBgIndex = nextIdx;
    toDeck.trackIndex = nextIdx;
    toDeck.demoOffsetSec = 0;

    const entry = this.showConfig.background[nextIdx];
    toDeck.trim.gain.setValueAtTime(dbToGain(entry?.gainDb ?? -4), now);

    if (!playAudio) {
      // Silently advance queued track without emitting audio (e.g. during PANIC silence or song pause)
      try {
        fromDeck.audio.pause();
      } catch {
        // ignore
      }
      if (fromDeck.demoStop) fromDeck.demoStop();
      fromDeck.fader.gain.setValueAtTime(0, now);
      toDeck.fader.gain.setValueAtTime(1, now);
      return;
    }

    if (entry?.file && entry.fileExists) {
      toDeck.audio.src = `/media/background/${encodeURIComponent(entry.file)}`;
      toDeck.audio.load();
      void toDeck.audio.play().catch(() => {});
    } else if (this.showConfig.behavior.demoSoundcheckMode) {
      if (toDeck.demoStop) toDeck.demoStop();
      this.startDemoBgSynth(toDeck, nextIdx);
    }

    this.scheduleScaledCurve(fromDeck.fader.gain, fromDeck.fader.gain.value, 0, now, crossfadeSec, 'equal-power-out');
    this.scheduleScaledCurve(toDeck.fader.gain, 0, 1, now, crossfadeSec, 'equal-power-in');

    this.scheduleAudioClockEvent(`bg-xfade-stop-${fromId}`, now + crossfadeSec + 0.05, () => {
      try {
        fromDeck.audio.pause();
      } catch {
        // ignore
      }
      if (fromDeck.demoStop) fromDeck.demoStop();
    });
  }

  public async preloadJingles(jingles: JingleEntry[]) {
    if (!this.ctx) return;
    for (const j of jingles) {
      if (!j.file || !j.fileExists) continue;
      try {
        const resp = await fetch(`/media/jingles/${encodeURIComponent(j.file)}`);
        if (!resp.ok) continue;
        const arr = await resp.arrayBuffer();
        const decoded = await this.ctx.decodeAudioData(arr);
        this.jingleBuffers.set(j.id, decoded);
      } catch {
        // Ignore single broken jingle; preflight will flag it
      }
    }
  }

  public getJingleDuration(jingleId: string): number {
    const buf = this.jingleBuffers.get(jingleId);
    return buf ? buf.duration : 1.8;
  }

  private playJingleOverlay(instanceId: string, jingleId: string) {
    if (!this.ctx || !this.jingleBus || !this.showConfig) return;
    const jingle = this.showConfig.jingles.find((j) => j.id === jingleId);
    const gainLinear = dbToGain(jingle?.gainDb ?? 0);

    const decoded = this.jingleBuffers.get(jingleId);
    if (decoded) {
      const src = this.ctx.createBufferSource();
      src.buffer = decoded;
      const g = this.ctx.createGain();
      g.gain.value = gainLinear;
      src.connect(g);
      g.connect(this.jingleBus);

      src.onended = () => {
        this.activeJingleNodes.delete(instanceId);
        try {
          src.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
        this.onJingleEnd?.(instanceId);
      };

      this.activeJingleNodes.set(instanceId, {
        stop: () => {
          try {
            src.onended = null;
            src.stop();
            src.disconnect();
          } catch {
            // ignore
          }
        },
      });
      src.start();
      return;
    }

    // Demo soundcheck chime / fanfare synth when no real jingle file is present
    if (this.showConfig.behavior.demoSoundcheckMode) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const idx = Math.max(0, this.showConfig.jingles.findIndex((j) => j.id === jingleId));
      const notes = [
        [523.25, 659.25, 783.99, 1046.5],
        [440, 554.37, 659.25, 880],
        [392, 493.88, 587.33, 783.99],
        [587.33, 739.99, 880, 1174.66],
      ][idx % 4];

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.26 * gainLinear, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
      g.connect(this.jingleBus);

      const oscs: OscillatorNode[] = [];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        osc.connect(g);
        osc.start(now + i * 0.14);
        osc.stop(now + 1.7);
        oscs.push(osc);
      });

      this.activeJingleNodes.set(instanceId, {
        stop: () => {
          oscs.forEach((o) => {
            try {
              o.stop();
              o.disconnect();
            } catch {
              // ignore
            }
          });
          try {
            g.disconnect();
          } catch {
            // ignore
          }
        },
      });

      this.scheduleAudioClockEvent(`jingle-end-${instanceId}`, now + 1.75, () => {
        this.activeJingleNodes.delete(instanceId);
        this.onJingleEnd?.(instanceId);
      });
    }
  }

  private stopAllJingles() {
    for (const [id, handle] of this.activeJingleNodes.entries()) {
      handle.stop();
      this.cancelAudioClockEvent(`jingle-end-${id}`);
    }
    this.activeJingleNodes.clear();
  }

  private hardMuteAll() {
    this.bgBusActive = false;
    this.activeSongDeckId = null;
    for (const key of Array.from(this.clockEvents.keys())) {
      this.cancelAudioClockEvent(key);
    }
    this.stopAllJingles();
    if (this.songDecks) {
      this.songDecks.A.playToken++;
      this.songDecks.B.playToken++;
    }
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.bgBus) {
        this.safeHold(this.bgBus.gain, now);
        this.bgBus.gain.linearRampToValueAtTime(0, now + 0.015);
      }
      if (this.songDecks) {
        for (const id of ['A', 'B'] as const) {
          this.safeHold(this.songDecks[id].fader.gain, now);
          this.songDecks[id].fader.gain.linearRampToValueAtTime(0, now + 0.015);
        }
      }
      if (this.duckBus) {
        this.safeHold(this.duckBus.gain, now);
        this.duckBus.gain.setValueAtTime(1, now + 0.02);
      }
    }
    setTimeout(() => {
      if (this.songDecks) {
        this.stopSongDeckHardware(this.songDecks.A);
        this.stopSongDeckHardware(this.songDecks.B);
      }
      this.pauseBackgroundDecks();
    }, 30);
  }

  /**
   * Sample 32 frequency bands (0..255) from Song Bus AnalyserNode for /display visualizer.
   */
  public sampleEqBands(): number[] {
    if (!this.analyser || !this.fftData) {
      return this.eqBands;
    }
    this.analyser.getByteFrequencyData(this.fftData);
    const binCount = this.fftData.length; // 128
    const usableBins = Math.min(96, binCount);
    const bands = this.eqBands;

    for (let i = 0; i < 32; i++) {
      // Slightly logarithmic distribution across frequency spectrum
      const start = Math.floor(Math.pow(i / 32, 1.35) * usableBins);
      const end = Math.max(start + 1, Math.floor(Math.pow((i + 1) / 32, 1.35) * usableBins));
      let sum = 0;
      for (let b = start; b < end && b < binCount; b++) {
        sum += this.fftData[b];
      }
      bands[i] = Math.round(sum / Math.max(1, end - start));
    }
    return bands;
  }

  public getStatus(): AudioDeckStatus {
    const activeDeck = this.activeSongDeckId && this.songDecks ? this.songDecks[this.activeSongDeckId] : null;
    const activeBg = this.bgDecks ? this.bgDecks[this.activeBgDeckId] : null;
    const bgEntry =
      activeBg && activeBg.trackIndex !== null && this.showConfig
        ? this.showConfig.background[activeBg.trackIndex]
        : this.showConfig?.background[0];

    let currentTime = 0;
    let duration = 0;
    let elapsedFromCue = 0;

    if (activeDeck) {
      if (activeDeck.demoStartedAt !== undefined && this.ctx) {
        elapsedFromCue = Math.max(0, this.ctx.currentTime - activeDeck.demoStartedAt);
        currentTime = (activeDeck.demoCue ?? 0) + elapsedFromCue;
        duration = 210;
      } else {
        currentTime = activeDeck.audio.currentTime || 0;
        duration = Number.isFinite(activeDeck.audio.duration) ? activeDeck.audio.duration : 0;
        const cue = activeDeck.playingCue ?? 0;
        elapsedFromCue = Math.max(0, currentTime - cue);
      }
    }

    let bgCurrentTime = 0;
    let bgDuration = bgEntry?.duration ?? 240;
    if (activeBg) {
      if (activeBg.demoStartedAt !== undefined && this.ctx) {
        bgCurrentTime = (activeBg.demoOffsetSec + (this.ctx.currentTime - activeBg.demoStartedAt)) % bgDuration;
      } else if (activeBg.audio.src) {
        bgCurrentTime = activeBg.audio.currentTime || 0;
        if (Number.isFinite(activeBg.audio.duration)) bgDuration = activeBg.audio.duration;
      } else {
        bgCurrentTime = activeBg.demoOffsetSec % bgDuration;
      }
    }

    let masterPeak = 0;
    if (this.masterAnalyser && this.masterTimeData) {
      this.masterAnalyser.getByteTimeDomainData(this.masterTimeData);
      for (let i = 0; i < this.masterTimeData.length; i++) {
        const dev = Math.abs(this.masterTimeData[i] - 128) / 128;
        if (dev > masterPeak) masterPeak = dev;
      }
    }

    return {
      currentTime,
      duration,
      elapsedFromCue,
      bgTitle: bgEntry?.title ?? 'Фоновый плейлист',
      bgCurrentTime,
      bgDuration,
      lastLatencyMs: this.lastLatencyMs,
      limiterGainReductionDb: this.limiterGainReductionDb,
      limiterMode: this.limiterMode,
      masterPeak: Math.min(1, masterPeak * 1.45),
      contextState: this.ctx ? this.ctx.state : 'uninitialized',
      outputDeviceLabel: this.outputDeviceLabel,
    };
  }

  /**
   * Preflight helper: verify that a real MP3 opens and seeks within <= 0.3s of its configured cue.
   */
  public async verifySongSeek(song: SongEntry): Promise<{
    ok: boolean;
    duration: number | null;
    seekDeltaSec: number | null;
    error?: string;
  }> {
    if (!song.file || !song.fileExists) {
      return { ok: false, duration: null, seekDeltaSec: null, error: 'Файл отсутствует на диске' };
    }
    const cue = song.cue ?? 0;
    const audio = document.createElement('audio');
    audio.preload = 'metadata';

    try {
      audio.src = `/media/songs/${encodeURIComponent(song.file)}`;
      audio.load();
      if (audio.readyState < 1) await waitForMediaEvent(audio, 'loadedmetadata');
      const duration = Number.isFinite(audio.duration) ? audio.duration : null;
      if (duration !== null && cue >= duration) {
        return { ok: false, duration, seekDeltaSec: null, error: `Cue (${cue}с) за пределами трека (${duration.toFixed(1)}с)` };
      }
      if (Math.abs(audio.currentTime - cue) > 0.01) {
        audio.currentTime = cue;
        if (audio.seeking) await waitForMediaEvent(audio, 'seeked');
      }
      const delta = Math.abs(audio.currentTime - cue);
      return {
        ok: delta <= 0.3,
        duration,
        seekDeltaSec: Math.round(delta * 1000) / 1000,
        error: delta > 0.3 ? `Погрешность seek ${delta.toFixed(2)}с (> 0.3с)` : undefined,
      };
    } catch {
      return { ok: false, duration: null, seekDeltaSec: null, error: 'Ошибка загрузки аудио или перехода к точке старта' };
    } finally {
      audio.removeAttribute('src');
      audio.load();
    }
  }
}

/**
 * Isolated Pre-Fade Listen (PFL) Headphone Audition Engine for the Cue Editor.
 * Uses a completely separate AudioContext with its own setSinkId so cue editing never bleeds into the PA.
 */
export class PflAudioEngine {
  private ctx: AudioContext | null = null;
  private audio: HTMLAudioElement | null = null;
  private gainNode: GainNode | null = null;
  private demoStop?: () => void;
  private demoStartedAt?: number;
  private demoStartOffset = 0;
  private audition: AbortController | null = null;

  public async play(song: SongEntry, startSec: number, pflDeviceId: string, outputDeviceId: string, demoMode: boolean) {
    this.stop();
    if (!pflDeviceId || pflDeviceId === 'default' || pflDeviceId === 'communications') {
      throw new Error('Для PFL выберите отдельный выход на наушники в настройках.');
    }
    if (!song.fileExists && !demoMode) throw new Error('Аудиофайл для предпрослушки отсутствует.');

    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.audio = document.createElement('audio');
      this.audio.preload = 'auto';
      this.audio.crossOrigin = 'anonymous';
      const src = this.ctx.createMediaElementSource(this.audio);
      this.gainNode = this.ctx.createGain();
      src.connect(this.gainNode);
      this.gainNode.connect(this.ctx.destination);
    }

    const ctxWithSink = this.ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (typeof ctxWithSink.setSinkId !== 'function' || !navigator.mediaDevices) {
      throw new Error('Этот браузер не может направить PFL на отдельный аудиовыход.');
    }
    const audition = new AbortController();
    const { signal } = audition;
    this.audition = audition;

    try {
      if (this.ctx.state !== 'running') await this.ctx.resume();
      if (signal.aborted) return false;
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
      if (signal.aborted) return false;
      const headphones = devices.find((d) => d.deviceId === pflDeviceId);
      if (!headphones) throw new Error('Выбранный выход PFL недоступен. Переподключите наушники и проверьте настройки.');
      const liveOutput = audioEngine.getOutputDeviceId() ?? outputDeviceId;
      const pa = devices.find((d) => d.deviceId === (liveOutput || 'default'));
      if (pflDeviceId === liveOutput || pflDeviceId === outputDeviceId ||
          (headphones.groupId && headphones.groupId === pa?.groupId)) {
        throw new Error('Для PFL и звука в зал нужны разные аудиовыходы.');
      }
      try {
        await ctxWithSink.setSinkId(pflDeviceId);
      } catch {
        throw new Error('Не удалось переключить PFL на наушники. Проверьте выбранное устройство.');
      }
      if (signal.aborted) return false;
      navigator.mediaDevices.addEventListener('devicechange', () => this.stop(), { signal });

      this.gainNode?.gain.setValueAtTime(dbToGain(song.gainDb ?? 0), this.ctx.currentTime);
      if (song.file && song.fileExists && this.audio) {
        const audio = this.audio;
        audio.src = `/media/songs/${encodeURIComponent(song.file)}`;
        audio.load();
        if (audio.readyState < 1) await waitForMediaEvent(audio, 'loadedmetadata', signal);
        if (signal.aborted) return false;
        if (Number.isFinite(audio.duration) && startSec >= audio.duration) {
          throw new Error('Точка старта за пределами аудиофайла.');
        }
        audio.currentTime = Math.max(0, startSec);
        if (audio.seeking) await waitForMediaEvent(audio, 'seeked', signal);
        if (signal.aborted) return false;
        await audio.play();
        return !signal.aborted;
      }

      this.startDemo(startSec, song.n);
      return true;
    } catch (error) {
      if (signal.aborted) return false;
      this.stop();
      throw error;
    }
  }

  private startDemo(startSec: number, songNumber: number) {
    if (this.ctx && this.gainNode) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const rootMidi = 50 + ((songNumber * 5) % 17);
      const freq = 440 * Math.pow(2, (rootMidi - 69) / 12);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = 0.2;
      osc.connect(g);
      g.connect(this.gainNode);
      osc.start(now);
      this.demoStartedAt = now;
      this.demoStartOffset = startSec;
      this.demoStop = () => {
        try {
          osc.stop();
          osc.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
        this.demoStop = undefined;
        this.demoStartedAt = undefined;
      };
    }
  }

  public getCurrentTime(): number {
    if (this.demoStartedAt !== undefined && this.ctx) {
      return this.demoStartOffset + (this.ctx.currentTime - this.demoStartedAt);
    }
    return this.audio?.currentTime ?? 0;
  }

  public isPlaying(): boolean {
    return this.demoStop !== undefined || Boolean(this.audio && !this.audio.paused && !this.audio.ended);
  }

  public getDuration(fallbackDuration = 210): number {
    if (this.demoStartedAt !== undefined) {
      return fallbackDuration;
    }
    if (this.audio && Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
      return this.audio.duration;
    }
    return fallbackDuration;
  }

  public seek(targetSec: number) {
    const safe = Math.max(0, targetSec);
    if (this.demoStartedAt !== undefined && this.ctx) {
      this.demoStartOffset = safe;
      this.demoStartedAt = this.ctx.currentTime;
      return;
    }
    if (this.audio && this.audio.readyState >= 1) {
      this.audio.currentTime = Number.isFinite(this.audio.duration)
        ? Math.min(safe, Math.max(0, this.audio.duration - 0.2))
        : safe;
    }
  }

  public stop() {
    this.audition?.abort();
    this.audition = null;
    try {
      this.audio?.pause();
    } catch {
      // ignore
    }
    if (this.demoStop) {
      this.demoStop();
    }
  }
}

export const audioEngine = new LottoAudioEngine();
export const pflEngine = new PflAudioEngine();
