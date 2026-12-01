export type JingleMode = 'duck' | 'solo' | 'cut';
export type BgPauseMode = 'pause' | 'radio';
export type PlaybackPhase = 'locked' | 'background' | 'song' | 'silence';
export type WorkspaceMode = 'live' | 'prep';

export interface SongEntry {
  n: number; // 1..90
  file: string | null; // relative to media/songs/ e.g. "47-kino.mp3"
  artist: string;
  title: string;
  cue: number | null; // start second, null if not set
  fadeInMs?: number | null; // optional per-track override (0 = punch start >= 10ms)
  gainDb: number; // EBU R128 + True Peak clamped trim
  measuredLufs?: number | null;
  measuredTp?: number | null;
  duration?: number | null; // seconds
  cbrVerified?: boolean;
  note?: string;
  fileExists?: boolean; // populated dynamically by server inventory
}

export interface BackgroundEntry {
  id: string;
  file: string | null; // relative to media/background/
  title: string;
  gainDb: number;
  duration?: number | null;
  fileExists?: boolean;
}

export interface JingleEntry {
  id: string;
  label: string;
  key: string; // F1..F8
  file: string | null; // relative to media/jingles/
  mode: JingleMode;
  gainDb: number;
  fileExists?: boolean;
}

export interface TimingsConfig {
  bgFadeOutSec: number; // 1.2
  songStartDelaySec: number; // 0.3
  songFadeInSec: number; // 0.4
  songCrossfadeSec: number; // 0.8
  songFadeOutSec: number; // 1.5
  bgReturnDelaySec: number; // 0.5
  bgFadeInSec: number; // 2.0
  panicFadeSec: number; // 1.0
  bgCrossfadeSec: number; // 4.0
  duckLevelDb: number; // -12
  duckAttackSec: number; // 0.3
  duckReleaseSec: number; // 1.0
}

export interface BehaviorConfig {
  bgPauseMode: BgPauseMode;
  autoStopEnabled: boolean;
  autoStopSec: number; // 45
  showTitlesOnDisplay: boolean;
  demoSoundcheckMode: boolean; // synthesized audio fallback when MP3 files are absent
  outputDeviceId: string; // '' = system default
  pflDeviceId: string; // '' = preview disabled until an explicit output is selected
  activeTheme: string;
  showDiagnosticsOverlay: boolean;
}

export interface ShowConfig {
  version: number;
  updatedAt: string;
  songs: SongEntry[];
  background: BackgroundEntry[];
  jingles: JingleEntry[];
  timings: TimingsConfig;
  behavior: BehaviorConfig;
}

export interface CalledEntry {
  n: number;
  calledAt: string; // ISO timestamp
}

export interface GameState {
  gameId: string;
  seq: number;
  calledOrder: CalledEntry[];
  activeSongNumber: number | null;
  playbackPhase: PlaybackPhase;
  showTitlesOnDisplay: boolean;
  lastCalledNumber: number | null;
  updatedAt: string;
}

export interface DisplaySongInfo {
  n: number;
  artist: string;
  title: string;
  displayLabel: string;
}

export interface DisplaySnapshot {
  seq: number;
  gameId: string;
  calledNumbers: number[];
  lastCalledNumber: number | null;
  activeSong: DisplaySongInfo | null;
  playbackPhase: PlaybackPhase;
  showTitlesOnDisplay: boolean;
  bannerVisible: boolean;
  updatedAt: string;
}

export type SyncMessage =
  | { type: 'DISPLAY_HELLO'; sentAt: number }
  | { type: 'STATE_SNAPSHOT'; snapshot: DisplaySnapshot }
  | { type: 'EQ_FRAME'; bands: number[]; active: boolean; sentAt: number }
  | { type: 'SHOW_UPDATED'; updatedAt: string };

export interface DisplayTheme {
  id: string;
  name: string;
  background: {
    type: 'gradient' | 'image' | 'video' | 'solid';
    value: string;
    mediaUrl?: string | null;
  };
  colors: {
    surface: string;
    surfaceBorder: string;
    textPrimary: string;
    textMuted: string;
    accent: string;
    accentText: string;
    calledBg: string;
    calledText: string;
    calledStrike: string;
    activeBg: string;
    activeText: string;
    eqStart: string;
    eqEnd: string;
  };
  fonts: {
    display: string;
    body: string;
    mono: string;
  };
  borderRadius: string;
}

export interface PreflightIssue {
  severity: 'error' | 'warn';
  scope: 'song' | 'background' | 'jingle' | 'audio' | 'cbr';
  item?: string;
  message: string;
}

export interface PreflightReport {
  checkedAt: string;
  ok: boolean;
  demoMode: boolean;
  songsChecked: number;
  songsWithFiles: number;
  songsWithValidCue: number;
  songsCbrVerified: number;
  seekChecksPassed: number;
  seekChecksTotal: number;
  backgroundReady: number;
  jinglesReady: number;
  outputDeviceLabel: string;
  issues: PreflightIssue[];
}

export const DEFAULT_TIMINGS: TimingsConfig = {
  bgFadeOutSec: 1.2,
  songStartDelaySec: 0.3,
  songFadeInSec: 0.4,
  songCrossfadeSec: 0.8,
  songFadeOutSec: 1.5,
  bgReturnDelaySec: 0.5,
  bgFadeInSec: 2.0,
  panicFadeSec: 1.0,
  bgCrossfadeSec: 4.0,
  duckLevelDb: -12,
  duckAttackSec: 0.3,
  duckReleaseSec: 1.0,
};

export const DEFAULT_BEHAVIOR: BehaviorConfig = {
  bgPauseMode: 'pause',
  autoStopEnabled: false,
  autoStopSec: 45,
  showTitlesOnDisplay: true,
  demoSoundcheckMode: true,
  outputDeviceId: '',
  pflDeviceId: '',
  activeTheme: 'concert-slate-gold',
  showDiagnosticsOverlay: false,
};

const SEED_TRACKS: Array<[string, string, number]> = [
  ['Queen', 'Bohemian Rhapsody', 64],
  ['Кино', 'Группа крови', 38],
  ['ABBA', 'Dancing Queen', 42],
  ['Земфира', 'Искала', 31],
  ['Michael Jackson', 'Billie Jean', 55],
  ['Руки Вверх!', 'Крошка моя', 28],
  ['a-ha', 'Take On Me', 51],
  ['Мумий Тролль', 'Владивосток 2000', 44],
  ['Bon Jovi', "It's My Life", 36],
  ['Ленинград', 'Экспонат', 49],
  ['Nirvana', 'Smells Like Teen Spirit', 46],
  ['Звери', 'Районы-кварталы', 33],
  ['Daft Punk', 'Get Lucky', 58],
  ['Би-2', 'Полковнику никто не пишет', 41],
  ['Whitney Houston', 'I Wanna Dance with Somebody', 52],
  ['Дискотека Авария', 'Новогодняя', 37],
  ['AC/DC', 'Highway to Hell', 34],
  ['Сплин', 'Выхода нет', 29],
  ['Modern Talking', 'Cheri Cheri Lady', 45],
  ['Иванушки International', 'Тополиный пух', 39],
  ['The Weeknd', 'Blinding Lights', 47],
  ['Король и Шут', 'Лесник', 35],
  ['Madonna', 'Like a Prayer', 53],
  ['Баста', 'Сансара', 61],
  ['Coldplay', 'Viva La Vida', 40],
  ['Валерий Меладзе', 'Салют, Вера', 48],
  ['Eurythmics', 'Sweet Dreams', 30],
  ['МакSим', 'Знаешь ли ты', 43],
  ['Imagine Dragons', 'Believer', 38],
  ['Тату', 'Нас не догонят', 32],
  ['Bee Gees', "Stayin' Alive", 41],
  ['Агата Кристи', 'Как на войне', 36],
  ['Dua Lipa', 'Levitating', 44],
  ['Отпетые Мошенники', 'Люби меня, люби', 27],
  ['Guns N’ Roses', "Sweet Child O' Mine", 56],
  ['Жуки', 'Батарейка', 29],
  ['Shakira', 'Whenever, Wherever', 49],
  ['ДДТ', 'Что такое осень', 46],
  ['Bruno Mars', 'Uptown Funk', 54],
  ['Гости из будущего', 'Беги от меня', 38],
  ['Linkin Park', 'Numb', 42],
  ['Чайф', 'Аргентина — Ямайка 5:0', 35],
  ['Lady Gaga', 'Bad Romance', 50],
  ['Мираж', 'Музыка нас связала', 40],
  ['Metallica', 'Nothing Else Matters', 62],
  ['Наутилус Помпилиус', 'Прогулки по воде', 47],
  ['Кино', 'Перемен!', 51],
  ['Rihanna', 'Umbrella', 45],
  ['Ласковый май', 'Белые розы', 39],
  ['Depeche Mode', 'Enjoy the Silence', 48],
  ['Сектор Газа', 'Лирика', 34],
  ['Adele', 'Rolling in the Deep', 53],
  ['Любэ', 'Конь', 41],
  ['Rammstein', 'Du Hast', 57],
  ['ВИА Гра', 'Попытка № 5', 36],
  ['Scorpions', 'Wind of Change', 60],
  ['Ария', 'Беспечный ангел', 49],
  ['Måneskin', 'Beggin’', 31],
  ['Нюша', 'Выбирать чудо', 43],
  ['Elton John', 'I’m Still Standing', 37],
  ['Браво', 'Вася', 26],
  ['Katy Perry', 'Firework', 48],
  ['Гражданская оборона', 'Всё идёт по плану', 44],
  ['Oasis', 'Wonderwall', 52],
  ['Полина Гагарина', 'Спектакль окончен', 46],
  ['Europe', 'The Final Countdown', 59],
  ['Чиж & Co', 'О любви', 38],
  ['Avicii', 'Wake Me Up', 50],
  ['Сергей Лазарев', 'В самое сердце', 42],
  ['Red Hot Chili Peppers', 'Californication', 47],
  ['Танцы Минус', 'Город', 35],
  ['Britney Spears', 'Toxic', 39],
  ['Ляпис Трубецкой', 'В платье белом', 33],
  ['Pink Floyd', 'Another Brick in the Wall', 58],
  ['Егор Крид', 'Самая самая', 31],
  ['George Michael', 'Careless Whisper', 45],
  ['Ночные Снайперы', '31-я весна', 40],
  ['Maroon 5', 'Moves Like Jagger', 43],
  ['Алла Пугачёва', 'Миллион алых роз', 54],
  ['Backstreet Boys', 'I Want It That Way', 46],
  ['Дима Билан', 'Невозможное возможно', 38],
  ['The Rolling Stones', 'Paint It, Black', 32],
  ['Юрий Шатунов', 'Седая ночь', 44],
  ['Ed Sheeran', 'Shape of You', 49],
  ['Анна Асти', 'Царица', 37],
  ['Rick Astley', 'Never Gonna Give You Up', 41],
  ['Смысловые Галлюцинации', 'Вечно молодой', 36],
  ['Sia', 'Chandelier', 51],
  ['Игорь Николаев', 'Выпьем за любовь', 43],
  ['Queen', 'We Are the Champions', 47],
];

export function createDefaultShowConfig(): ShowConfig {
  const songs: SongEntry[] = SEED_TRACKS.map(([artist, title, cue], idx) => ({
    n: idx + 1,
    file: null,
    artist,
    title,
    cue,
    fadeInMs: null,
    gainDb: 0,
    measuredLufs: -16,
    measuredTp: -1.5,
    duration: 210,
    cbrVerified: false,
    note: '',
    fileExists: false,
  }));

  const background: BackgroundEntry[] = [
    { id: 'bg-1', file: null, title: 'Лаунж-фон 01 (саундчек)', gainDb: -4, duration: 240, fileExists: false },
    { id: 'bg-2', file: null, title: 'Лаунж-фон 02 (саундчек)', gainDb: -4, duration: 240, fileExists: false },
    { id: 'bg-3', file: null, title: 'Лаунж-фон 03 (саундчек)', gainDb: -4, duration: 240, fileExists: false },
  ];

  const jingles: JingleEntry[] = [
    { id: 'j1', label: 'Фанфары', key: 'F1', file: null, mode: 'duck', gainDb: 0, fileExists: false },
    { id: 'j2', label: 'Аплодисменты', key: 'F2', file: null, mode: 'duck', gainDb: 0, fileExists: false },
    { id: 'j3', label: 'Барабанная дробь', key: 'F3', file: null, mode: 'solo', gainDb: 0, fileExists: false },
    { id: 'j4', label: 'Бинго! Победа', key: 'F4', file: null, mode: 'solo', gainDb: 0, fileExists: false },
    { id: 'j5', label: 'Отбивка раунда', key: 'F5', file: null, mode: 'duck', gainDb: 0, fileExists: false },
    { id: 'j6', label: 'Смех / шутка', key: 'F6', file: null, mode: 'cut', gainDb: 0, fileExists: false },
    { id: 'j7', label: 'Интрига', key: 'F7', file: null, mode: 'duck', gainDb: 0, fileExists: false },
    { id: 'j8', label: 'Финал вечера', key: 'F8', file: null, mode: 'solo', gainDb: 0, fileExists: false },
  ];

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    songs,
    background,
    jingles,
    timings: { ...DEFAULT_TIMINGS },
    behavior: { ...DEFAULT_BEHAVIOR },
  };
}

export function createDefaultGameState(): GameState {
  return {
    gameId: `game-${Date.now()}`,
    seq: 1,
    calledOrder: [],
    activeSongNumber: null,
    playbackPhase: 'locked',
    showTitlesOnDisplay: true,
    lastCalledNumber: null,
    updatedAt: new Date().toISOString(),
  };
}
