import { useRef } from 'react';
import {
  AlertOctagon,
  ExternalLink,
  Lock,
  Monitor,
  Play,
  RotateCcw,
  SkipForward,
  Square,
  Unlock,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { useShowStore } from '../store/useShowStore';
import { formatSeconds } from '../utils/mdParser';

interface TopTransportBarProps {
  onOpenDisplayTab: () => void;
  onOpenDisplayWindow: () => void;
  onOpenSettings: () => void;
}

export function TopTransportBar({
  onOpenDisplayTab,
  onOpenDisplayWindow,
  onOpenSettings,
}: TopTransportBarProps) {
  const {
    show,
    engine,
    workspaceMode,
    masterVolume,
    bgVolume,
    deckStatus,
    setWorkspaceMode,
    setMasterVolume,
    setBgVolume,
    startLiveShow,
    stopSong,
    repeatSong,
    panic,
    returnBg,
    nextBg,
  } = useShowStore();

  const previousBgVolume = useRef(bgVolume || 0.85);
  const bgMuted = bgVolume === 0;
  const changeBgVolume = (level: number) => {
    if (level > 0) previousBgVolume.current = level;
    setBgVolume(level);
  };

  const activeSong =
    engine.activeSongNumber !== null
      ? show.songs.find((s) => s.n === engine.activeSongNumber) ?? null
      : null;

  const isLocked = engine.phase === 'locked';
  const isSongPlaying = engine.phase === 'song' && activeSong !== null;
  const isBgPlaying = engine.phase === 'background';
  const isSilence = engine.phase === 'silence';
  const timerOver45 = isSongPlaying && deckStatus.elapsedFromCue >= show.behavior.autoStopSec;

  const songProgress =
    isSongPlaying && deckStatus.duration > 0
      ? Math.min(100, Math.max(0, (deckStatus.currentTime / deckStatus.duration) * 100))
      : 0;

  const bgSliderBg = `linear-gradient(to right, var(--md-sys-color-primary) ${Math.round(bgVolume * 100)}%, var(--md-sys-color-surface-container-highest) ${Math.round(bgVolume * 100)}%)`;
  const masterSliderBg = `linear-gradient(to right, var(--md-sys-color-primary) ${Math.round(masterVolume * 100)}%, var(--md-sys-color-surface-container-highest) ${Math.round(masterVolume * 100)}%)`;

  return (
    <header className="shrink-0 bg-[var(--md-sys-color-surface-container-low)] px-4 py-2.5">
      <div className="flex items-center justify-between gap-2.5">
        {/* Zone 1: Brand + Background Deck (M3 Tonal Surface) */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex flex-col shrink-0 pr-2.5 border-r border-[var(--md-sys-color-outline-variant)]/50">
            <span className="font-display text-[14px] font-bold tracking-tight text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
              Музыкальное лото
            </span>
            <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
              {isLocked
                ? 'Ожидание старта'
                : isSongPlaying
                  ? 'В эфире песня'
                  : isBgPlaying
                    ? (bgMuted ? 'Фон выключен' : 'Играет фон')
                    : 'Тишина (Panic)'}
              {show.behavior.demoSoundcheckMode ? ' · Саундчек' : ''}
            </span>
          </div>

          {/* Background Deck Controls (M3 Surface Container) */}
          <div className="flex items-center gap-1.5 shrink-0 bg-[var(--md-sys-color-surface-container)] rounded-2xl px-2.5 py-1.5">
            <div className="w-[74px] 2xl:w-[104px] overflow-hidden shrink-0">
              <div className="flex items-center gap-1 text-[10.5px] text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                <span>Фон</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-[var(--md-sys-color-on-surface)]">
                  {formatSeconds(deckStatus.bgCurrentTime)}
                </span>
              </div>
              <div
                className="text-[11px] font-medium text-[var(--md-sys-color-on-surface)] truncate"
                title={deckStatus.bgTitle}
              >
                {deckStatus.bgTitle}
              </div>
            </div>

            <button
              type="button"
              onClick={() => void returnBg()}
              aria-label="Вернуть фоновую музыку (клавиша B)"
              title="Вернуть фон (B)"
              className={`h-8 min-w-8 px-2.5 rounded-full text-xs font-semibold m3-transition whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)] ${
                isBgPlaying
                  ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                  : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)]'
              }`}
            >
              B
            </button>

            <button
              type="button"
              onClick={() => void nextBg()}
              aria-label="Следующий фоновый трек (клавиша N)"
              title="Следующий фоновый трек (N)"
              className="h-8 w-8 rounded-full flex items-center justify-center bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)] m3-transition shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)]"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center gap-1 pl-1.5 border-l border-[var(--md-sys-color-outline-variant)]/50">
              <button
                type="button"
                onClick={() => changeBgVolume(bgMuted ? previousBgVolume.current : 0)}
                aria-label={bgMuted ? 'Включить фон' : 'Выключить фон'}
                title={bgMuted ? 'Включить фон' : 'Выключить фон'}
                className={`h-8 w-8 rounded-full grid place-items-center cursor-pointer shrink-0 m3-transition focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)] ${bgMuted ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]' : 'hover:bg-[var(--md-sys-color-surface-container-highest)]'}`}
              >
                {bgMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <div className="hidden xl:flex items-center">
                <label className="sr-only" htmlFor="bg-volume-slider">
                  Громкость фона
                </label>
                <input
                  id="bg-volume-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={bgVolume}
                  onChange={(e) => changeBgVolume(Number(e.target.value))}
                  style={{ background: bgSliderBg }}
                  className="m3-slider w-12 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Zone 2: NOW PLAYING Focal Deck (M3 Tonal Hero Container) */}
        <div
          data-testid="now-playing-bar"
          className={`flex-1 max-w-[660px] min-w-[300px] rounded-2xl px-3.5 py-2 m3-transition ${
            isSongPlaying
              ? 'bg-[var(--md-sys-color-primary-container)]/70 ring-1 ring-[var(--md-sys-color-primary)]/45'
              : isSilence
                ? 'bg-[var(--md-sys-color-error-container)]/55 ring-1 ring-[var(--md-sys-color-error)]/40'
                : 'bg-[var(--md-sys-color-surface-container-high)]'
          }`}
        >
          {isSongPlaying && activeSong ? (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="font-mono-tabular text-base font-bold text-[var(--md-sys-color-primary)] shrink-0">
                    №{activeSong.n}
                  </span>
                  <span
                    className="font-display text-sm font-semibold text-[var(--md-sys-color-on-primary-container)] truncate"
                    title={activeSong.artist ? `${activeSong.artist} — ${activeSong.title}` : activeSong.title}
                  >
                    {activeSong.artist ? `${activeSong.artist} — ${activeSong.title}` : activeSong.title}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  {/* M3 Linear Progress Indicator */}
                  <div className="flex-1 h-1.5 bg-[var(--md-sys-color-surface-container-lowest)]/60 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[var(--md-sys-color-primary)] rounded-full transition-[width] duration-150"
                      style={{ width: `${songProgress}%` }}
                    />
                  </div>
                  {activeSong.note && (
                    <span
                      className="hidden xl:inline-block max-w-[160px] truncate text-[10.5px] font-medium text-[var(--md-sys-color-tertiary)]"
                      title={`Заметка: ${activeSong.note}`}
                    >
                      {activeSong.note}
                    </span>
                  )}
                  <span
                    data-testid="song-elapsed-timer"
                    className={`font-mono-tabular text-xs font-semibold shrink-0 ${
                      timerOver45
                        ? 'text-[var(--md-sys-color-tertiary)]'
                        : 'text-[var(--md-sys-color-on-primary-container)]'
                    }`}
                  >
                    +{formatSeconds(deckStatus.elapsedFromCue)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void repeatSong()}
                  aria-label="Повторить текущую песню с точки старта (клавиша R)"
                  title="Повтор с cue (R)"
                  className="h-8 flex items-center gap-1 px-2.5 rounded-full bg-[var(--md-sys-color-surface-container-lowest)]/45 hover:bg-[var(--md-sys-color-surface-container-lowest)]/70 text-[var(--md-sys-color-on-primary-container)] text-xs font-medium m3-transition whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>R</span>
                </button>
                <button
                  type="button"
                  onClick={() => void stopSong()}
                  aria-label="Остановить песню и вернуть фон (клавиша Пробел)"
                  title="Стоп и возврат фона (Space)"
                  className="h-8 flex items-center gap-1.5 px-3 rounded-full bg-[var(--md-sys-color-primary)] hover:brightness-105 active:scale-[0.98] text-[var(--md-sys-color-on-primary)] text-xs font-bold m3-transition whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Стоп</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 py-0.5">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                  Сейчас в эфире
                </div>
                <div
                  className={`text-sm font-medium truncate ${
                    isSilence
                      ? 'text-[var(--md-sys-color-on-error-container)]'
                      : 'text-[var(--md-sys-color-on-surface)]'
                  }`}
                >
                  {isLocked
                    ? 'Аудио заблокировано — нажмите «Начать шоу»'
                    : isSilence
                      ? 'Тишина после PANIC — нажмите B для фона или введите номер'
                      : 'Звучит фон — введите номер бочонка и Enter'}
                </div>
              </div>
              {isLocked && (
                <button
                  type="button"
                  onClick={() => void startLiveShow()}
                  className="h-9 flex items-center gap-1.5 px-4 rounded-full bg-[var(--md-sys-color-primary)] hover:brightness-105 active:scale-[0.98] text-[var(--md-sys-color-on-primary)] text-xs font-bold m3-transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Начать шоу</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Zone 3: Master + VU + Audio Output + M3 Segmented Mode + Split Display + PANIC */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Master Volume + Live Peak VU (M3 Tonal Pill) */}
          <div className="hidden lg:flex items-center gap-2 bg-[var(--md-sys-color-surface-container)] rounded-full px-3 h-9">
            <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Master</span>
            <label className="sr-only" htmlFor="master-volume-slider">
              Общая громкость Master
            </label>
            <input
              id="master-volume-slider"
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={masterVolume}
              onChange={(e) => setMasterVolume(Number(e.target.value))}
              style={{ background: masterSliderBg }}
              className="m3-slider w-12 cursor-pointer"
            />
            <div
              aria-label="Индикатор выходного уровня Master"
              data-testid="master-vu-meter"
              title={`Уровень выхода · Лимитер GR: ${deckStatus.limiterGainReductionDb.toFixed(1)} дБ`}
              className="flex items-end gap-[2px] h-3.5"
            >
              {[0.12, 0.28, 0.45, 0.62, 0.78, 0.92].map((threshold, idx) => {
                const lit = deckStatus.masterPeak >= threshold;
                const colorClass =
                  idx >= 5
                    ? 'bg-[var(--md-sys-color-panic-hover)]'
                    : idx >= 4
                      ? 'bg-[var(--md-sys-color-tertiary)]'
                      : 'bg-[var(--md-sys-color-primary)]';
                return (
                  <span
                    key={idx}
                    className={`w-[3px] rounded-full transition-opacity duration-75 ${
                      lit ? `${colorClass} opacity-100` : 'bg-[var(--md-sys-color-outline-variant)]/50 opacity-45'
                    }`}
                    style={{ height: `${55 + idx * 9}%` }}
                  />
                );
              })}
            </div>
            <span className="font-mono-tabular text-[11px] font-medium text-[var(--md-sys-color-on-surface)] w-7 text-right">
              {Math.round(masterVolume * 100)}%
            </span>
          </div>

          {/* Output device compact icon button (expands label only on 2xl+) */}
          <button
            type="button"
            onClick={onOpenSettings}
            title={`Аудиовыход: ${deckStatus.outputDeviceLabel}. Нажмите для настроек.`}
            aria-label={`Текущее устройство вывода: ${deckStatus.outputDeviceLabel}`}
            className="hidden xl:flex items-center justify-center gap-1.5 h-9 px-2.5 2xl:max-w-[140px] bg-[var(--md-sys-color-surface-container)] hover:bg-[var(--md-sys-color-surface-container-high)] rounded-full text-xs text-[var(--md-sys-color-on-surface)] m3-transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)]"
          >
            <Volume2 className="w-3.5 h-3.5 text-[var(--md-sys-color-primary)] shrink-0" />
            <span className="hidden 2xl:inline truncate">{deckStatus.outputDeviceLabel}</span>
          </button>

          {/* M3 Segmented Button: Show vs Prep */}
          <div
            role="group"
            aria-label="Режим работы пульта"
            className="flex items-center h-9 rounded-full border border-[var(--md-sys-color-outline-variant)] overflow-hidden bg-[var(--md-sys-color-surface-container-low)] shrink-0"
          >
            <button
              type="button"
              onClick={() => setWorkspaceMode('live')}
              className={`h-full flex items-center gap-1.5 px-3 text-xs font-medium m3-transition whitespace-nowrap shrink-0 cursor-pointer ${
                workspaceMode === 'live'
                  ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                  : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-on-surface)]'
              }`}
            >
              <Lock className="w-3 h-3" />
              <span>Шоу</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('prep')}
              className={`h-full flex items-center gap-1.5 px-3 text-xs font-medium border-l border-[var(--md-sys-color-outline-variant)] m3-transition whitespace-nowrap shrink-0 cursor-pointer ${
                workspaceMode === 'prep'
                  ? 'bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)] font-semibold'
                  : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-on-surface)]'
              }`}
            >
              {workspaceMode === 'prep' ? <Unlock className="w-3 h-3" /> : <Wrench className="w-3 h-3" />}
              <span>Подготовка</span>
            </button>
          </div>

          {/* M3 Connected Split Button: Audience Display Tab + Separate Window */}
          <div
            role="group"
            aria-label="Табло зрителей"
            className="flex items-center h-9 rounded-full bg-[var(--md-sys-color-surface-container-high)] overflow-hidden shrink-0"
          >
            <button
              type="button"
              data-testid="switch-to-display-tab-btn"
              onClick={onOpenDisplayTab}
              title="Открыть табло вкладкой в этом окне (звук продолжит играть)"
              aria-label="Переключиться на вкладку табло зрителей"
              className="h-full flex items-center gap-1.5 pl-3 pr-2.5 hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface)] text-xs font-medium m3-transition whitespace-nowrap cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5 text-[var(--md-sys-color-tertiary)]" />
              <span>Табло</span>
            </button>
            <button
              type="button"
              data-testid="open-display-window-btn"
              onClick={onOpenDisplayWindow}
              title="Открыть табло в отдельном окне (для второго экрана / проектора)"
              aria-label="Открыть табло зрителей в отдельном окне"
              className="h-full flex items-center justify-center pl-2 pr-2.5 border-l border-[var(--md-sys-color-outline-variant)]/70 hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-tertiary)] m3-transition cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* M3 Filled Error Button: PANIC */}
          <button
            type="button"
            onClick={() => void panic()}
            aria-label="PANIC: плавно убрать весь звук в тишину (двойной Esc)"
            title="Плавно всё в тишину (двойной Esc). Повторное нажатие — мгновенная тишина."
            className="h-9 flex items-center gap-1.5 px-4 rounded-full bg-[var(--md-sys-color-panic)] hover:bg-[var(--md-sys-color-panic-hover)] active:scale-[0.97] text-white text-xs font-bold tracking-wide m3-transition whitespace-nowrap shrink-0 cursor-pointer shadow-sm focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-error)]"
          >
            <AlertOctagon className="w-3.5 h-3.5" />
            <span>PANIC</span>
          </button>
        </div>
      </div>
    </header>
  );
}
