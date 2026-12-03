import type { DisplaySnapshot, DisplayTheme } from '../types/show';

export type DisplayPreviewScene = 'grid' | 'song-lyrics' | 'song-plain';

export interface DisplayCatalogSong {
  n: number;
  artist: string;
  title: string;
  cue?: number | null;
}

export interface DisplayPreviewState {
  enabled: boolean;
  scene: DisplayPreviewScene;
  barrelNumber: number;
  calledNumbers: number[];
  simulateEq: boolean;
}

export interface DisplayViewState {
  snapshot: DisplaySnapshot;
  isPreview: boolean;
  previewScene: DisplayPreviewScene;
  hasPreviewLyrics: boolean;
  projectorBrightness: number;
}

export const PROJECTOR_BRIGHTNESS_MIN = 0.78;
export const PROJECTOR_BRIGHTNESS_MAX = 1.05;
export const PROJECTOR_BRIGHTNESS_DEFAULT = 0.95;
export const PROJECTOR_BRIGHTNESS_STORAGE_KEY = 'musloto.display.projectorBrightness';

export const NEW_YEAR_FALLBACK_GRADIENT =
  'radial-gradient(ellipse at 50% 48%, #ECE4D7 0%, #E3D8C6 58%, #D5C7B0 100%)';

export const DEFAULT_NEW_YEAR_THEME: DisplayTheme = {
  id: 'new-year-champagne-spruce',
  name: 'Новогоднее шампанское и ель',
  background: {
    type: 'image',
    value: NEW_YEAR_FALLBACK_GRADIENT,
    mediaUrl: '/theme/new-year-bg.jpg',
  },
  colors: {
    surface: 'rgba(255, 250, 242, 0.90)',
    surfaceBorder: 'rgba(176, 138, 66, 0.34)',
    textPrimary: '#153B2E',
    textMuted: '#4B554E',
    accent: '#C69538',
    accentText: '#1A1E1B',
    calledBg: '#D4A442',
    calledText: '#182921',
    calledStrike: 'rgba(21, 59, 46, 0.28)',
    activeBg: '#153B2E',
    activeText: '#FAF4E8',
    eqStart: '#C69538',
    eqEnd: '#153B2E',
  },
  fonts: {
    display: "'Manrope', sans-serif",
    body: "'Golos Text', sans-serif",
    mono: "'JetBrains Mono', monospace",
  },
  borderRadius: '12px',
};

export const PREVIEW_SAMPLE_LYRICS: readonly string[] = [
  'Зажигаем звёзды, поднимаем звон бокалов,',
  'Вместе подпеваем самый главный зимний хит!',
  'Выпадает номер — зал сияет тёплым светом,',
  'Праздничное лото этой ночью нас объединит.',
  'Крутится бочонок, в зале музыка играет,',
  'С Новым годом, друзья — пусть удача победит!',
];
