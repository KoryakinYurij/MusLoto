import { useState } from 'react';
import {
  CheckCircle2,
  CornerDownLeft,
  Download,
  Eye,
  EyeOff,
  FileText,
  Printer,
  RotateCcw,
  Settings,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { useShowStore } from '../store/useShowStore';
import { formatSeconds } from '../utils/mdParser';

interface ControlSidebarProps {
  onOpenPreflight: () => void;
  onOpenMdImport: () => void;
  onOpenSettings: () => void;
}

const MODE_LABELS: Record<'duck' | 'solo' | 'cut', string> = {
  duck: 'duck −12 дБ',
  solo: 'solo',
  cut: 'поверх',
};

export function ControlSidebar({
  onOpenPreflight,
  onOpenMdImport,
  onOpenSettings,
}: ControlSidebarProps) {
  const {
    show,
    engine,
    workspaceMode,
    inputBuffer,
    inputFlashError,
    preflightReport,
    submitInputBuffer,
    clearInput,
    fireJingle,
    undoLastBarrel,
    startNewGame,
    toggleShowTitlesOnDisplay,
  } = useShowStore();

  const [confirmReset, setConfirmReset] = useState(false);

  const typedNumber = inputBuffer ? Number(inputBuffer) : null;
  const previewSong =
    typedNumber && typedNumber >= 1 && typedNumber <= 90
      ? show.songs.find((s) => s.n === typedNumber) ?? null
      : null;

  const previewAlreadyCalledIndex =
    previewSong !== null
      ? engine.calledOrder.findIndex((c) => c.n === previewSong.n)
      : -1;

  const activeJingleIds = new Set(engine.activeJingles.map((j) => j.jingleId));

  const handleExportCsv = () => {
    const header = 'Порядок,Номер,Артист,Название,Старт_сек,Время_выпадения';
    const rows = engine.calledOrder.map((entry, idx) => {
      const song = show.songs.find((s) => s.n === entry.n);
      const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
      return [
        idx + 1,
        entry.n,
        escape(song?.artist ?? ''),
        escape(song?.title ?? ''),
        song?.cue ?? '',
        escape(entry.calledAt),
      ].join(',');
    });
    const csv = '\uFEFF' + [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lotto-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside
      aria-label="Панель ввода, перебивок и истории"
      className="w-[388px] xl:w-[416px] shrink-0 bg-[var(--md-sys-color-surface-container-low)] border-l border-[var(--md-sys-color-outline-variant)]/40 flex flex-col overflow-hidden"
    >
      {/* 1. Quick Numeric Launch (M3 Elevated Tonal Surface Card) */}
      <div className="px-4 pt-3.5 pb-3">
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="font-display font-semibold text-[var(--md-sys-color-on-surface)]">
            Быстрый запуск (0–9, затем Enter)
          </span>
          <span className="font-mono-tabular text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
            Esc · очистить
          </span>
        </div>

        <div
          data-testid="number-entry-box"
          className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 m3-transition ${
            inputFlashError
              ? 'bg-[var(--md-sys-color-error-container)]/50 ring-2 ring-[var(--md-sys-color-error)] animate-error-flash'
              : previewSong
                ? 'bg-[var(--md-sys-color-surface-container-high)] ring-2 ring-[var(--md-sys-color-primary)]/70'
                : 'bg-[var(--md-sys-color-surface-container-high)]'
          }`}
        >
          <div className="w-12 shrink-0">
            <span
              data-testid="input-buffer-value"
              className={`font-mono-tabular text-[28px] leading-none font-bold tracking-tight ${
                inputBuffer
                  ? 'text-[var(--md-sys-color-primary)]'
                  : 'text-[var(--md-sys-color-on-surface-variant)]/35'
              }`}
            >
              {inputBuffer || '——'}
            </span>
          </div>

          <div className="flex-1 min-w-0">
            {previewSong ? (
              <>
                <div className="font-display text-sm font-semibold text-[var(--md-sys-color-on-surface)] truncate">
                  {previewSong.artist
                    ? `${previewSong.artist} — ${previewSong.title}`
                    : previewSong.title}
                </div>
                <div className="flex items-center gap-2 text-[11px] text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                  <span className="font-mono-tabular">Старт {formatSeconds(previewSong.cue)}</span>
                  <span aria-hidden="true">·</span>
                  {previewAlreadyCalledIndex >= 0 ? (
                    <span className="text-[var(--md-sys-color-tertiary)] font-medium">
                      Уже выпадал (#{previewAlreadyCalledIndex + 1})
                    </span>
                  ) : !previewSong.fileExists && !show.behavior.demoSoundcheckMode ? (
                    <span className="text-[var(--md-sys-color-error)] font-medium">Нет файла</span>
                  ) : (
                    <span className="text-[var(--md-sys-color-primary)] font-medium">Готов к старту</span>
                  )}
                </div>
              </>
            ) : inputBuffer ? (
              <div className="text-xs font-medium text-[var(--md-sys-color-error)]">
                Введите номер от 1 до 90
              </div>
            ) : (
              <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]/80 leading-snug">
                Набирайте цифры на клавиатуре — дека прогревается автоматически
              </div>
            )}
          </div>

          {inputBuffer && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={clearInput}
                aria-label="Очистить ввод номера"
                className="h-8 w-8 rounded-full flex items-center justify-center bg-[var(--md-sys-color-surface-container-highest)] hover:brightness-110 text-[var(--md-sys-color-on-surface)] m3-transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void submitInputBuffer()}
                aria-label="Запустить введённый номер"
                className="h-8 flex items-center gap-1 px-3 rounded-full bg-[var(--md-sys-color-primary)] hover:brightness-105 text-[var(--md-sys-color-on-primary)] text-xs font-bold m3-transition cursor-pointer"
              >
                <CornerDownLeft className="w-3.5 h-3.5" />
                <span>Enter</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. Jingles Matrix (F1–F8) — M3 Tonal Tactile Pads */}
      <div className="px-4 py-3 border-t border-[var(--md-sys-color-outline-variant)]/35">
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="font-display font-semibold text-[var(--md-sys-color-on-surface)]">
            Перебивки (F1–F8)
          </span>
          <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
            Оверлей поверх эфира
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {show.jingles.slice(0, 8).map((jingle) => {
            const isActive = activeJingleIds.has(jingle.id);
            const isAvailable = Boolean(jingle.fileExists || show.behavior.demoSoundcheckMode);

            return (
              <button
                key={jingle.id}
                type="button"
                data-testid={`jingle-pad-${jingle.key}`}
                onClick={() => void fireJingle(jingle)}
                disabled={!isAvailable}
                aria-label={`Перебивка ${jingle.key}: ${jingle.label}, режим ${MODE_LABELS[jingle.mode]}`}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left m3-transition active:scale-[0.98] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-tertiary)] ${
                  isActive
                    ? 'bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)] ring-1 ring-[var(--md-sys-color-tertiary)]'
                    : 'bg-[var(--md-sys-color-surface-container)] hover:bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">{jingle.label}</div>
                  <div
                    className={`text-[10.5px] ${
                      isActive
                        ? 'text-[var(--md-sys-color-on-tertiary-container)]/80'
                        : 'text-[var(--md-sys-color-on-surface-variant)]/80'
                    }`}
                  >
                    {MODE_LABELS[jingle.mode]}
                  </div>
                </div>
                <span
                  className={`font-mono-tabular text-[11px] font-bold shrink-0 ${
                    isActive
                      ? 'text-[var(--md-sys-color-tertiary)]'
                      : 'text-[var(--md-sys-color-on-surface-variant)]'
                  }`}
                >
                  {jingle.key}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. M3 Action & Filter Controls Strip */}
      <div className="px-4 py-2.5 border-t border-[var(--md-sys-color-outline-variant)]/35 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void toggleShowTitlesOnDisplay()}
          aria-pressed={!show.behavior.showTitlesOnDisplay}
          aria-label="Переключить показ названий песен на табло зрителей"
          className={`h-8 flex items-center gap-1.5 px-3 rounded-full text-xs font-medium m3-transition whitespace-nowrap shrink-0 cursor-pointer ${
            show.behavior.showTitlesOnDisplay
              ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] hover:brightness-110'
              : 'bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)] ring-1 ring-[var(--md-sys-color-tertiary)]/60'
          }`}
        >
          {show.behavior.showTitlesOnDisplay ? (
            <>
              <Eye className="w-3.5 h-3.5 text-[var(--md-sys-color-primary)]" />
              <span>Названия: Вкл (T)</span>
            </>
          ) : (
            <>
              <EyeOff className="w-3.5 h-3.5 text-[var(--md-sys-color-tertiary)]" />
              <span>Названия скрыты (T)</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenPreflight}
          className={`h-8 flex items-center gap-1.5 px-3 rounded-full text-xs font-medium m3-transition whitespace-nowrap shrink-0 cursor-pointer ${
            preflightReport?.ok
              ? 'bg-[var(--md-sys-color-primary-container)]/75 text-[var(--md-sys-color-on-primary-container)]'
              : 'bg-[var(--md-sys-color-surface-container-high)] hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface)]'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Preflight</span>
        </button>

        <button
          type="button"
          onClick={onOpenMdImport}
          disabled={workspaceMode === 'live'}
          title={
            workspaceMode === 'live'
              ? 'Переключитесь в режим «Подготовка» для импорта MD'
              : 'Импорт секунд старта из MD-файла'
          }
          className="h-8 flex items-center gap-1.5 px-3 rounded-full bg-[var(--md-sys-color-surface-container-high)] hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface)] text-xs font-medium m3-transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Импорт MD</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Открыть настройки фейдов и аудиовыхода"
          className="h-8 flex items-center gap-1.5 px-3 rounded-full bg-[var(--md-sys-color-surface-container-high)] hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface)] text-xs font-medium m3-transition whitespace-nowrap shrink-0 cursor-pointer"
        >
          {workspaceMode === 'prep' ? <Sliders className="w-3.5 h-3.5" /> : <Settings className="w-3.5 h-3.5" />}
          <span>Настройки</span>
        </button>
      </div>

      {/* 4. History List (Draw Order) */}
      <div className="flex-1 min-h-0 flex flex-col px-4 pt-3 pb-3 border-t border-[var(--md-sys-color-outline-variant)]/35">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="font-display text-xs font-semibold text-[var(--md-sys-color-on-surface)]">
            История выпадения ({engine.calledOrder.length})
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void undoLastBarrel()}
              disabled={engine.calledOrder.length === 0}
              aria-label="Отменить последний вычеркнутый бочонок (Ctrl+Z)"
              title="Снять отметку с последнего бочонка (Ctrl+Z, звук не трогает)"
              className="h-7 flex items-center gap-1 px-2.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface)] text-[11px] font-medium m3-transition disabled:opacity-35 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Ctrl+Z</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={engine.calledOrder.length === 0}
              aria-label="Экспортировать журнал вызванных номеров в CSV"
              title="Экспорт журнала в CSV для проверки карточек"
              className="h-7 flex items-center gap-1 px-2.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface)] text-[11px] font-medium m3-transition disabled:opacity-35 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>CSV</span>
            </button>
            <a
              href="/print"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Открыть печатную шпаргалку на A4"
              title="Печатная шпаргалка на A4 (резервный план)"
              className="h-7 flex items-center gap-1 px-2.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface)] text-[11px] font-medium m3-transition"
            >
              <Printer className="w-3 h-3" />
              <span>A4</span>
            </a>
          </div>
        </div>

        <div
          data-testid="called-history-list"
          className="m3-scroll flex-1 min-h-0 overflow-y-auto bg-[var(--md-sys-color-surface-container-lowest)] rounded-2xl divide-y divide-[var(--md-sys-color-outline-variant)]/25"
        >
          {engine.calledOrder.length === 0 ? (
            <div className="h-full flex items-center justify-center p-5 text-center text-xs text-[var(--md-sys-color-on-surface-variant)]/65">
              Бочонки ещё не выпадали. Наберите номер и нажмите Enter.
            </div>
          ) : (
            [...engine.calledOrder].reverse().map((entry, revIdx) => {
              const orderNum = engine.calledOrder.length - revIdx;
              const song = show.songs.find((s) => s.n === entry.n);
              const isCurrent = engine.activeSongNumber === entry.n && engine.phase === 'song';
              const timeStr = new Date(entry.calledAt).toLocaleTimeString('ru-RU', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });

              return (
                <div
                  key={`${entry.n}-${orderNum}`}
                  className={`flex items-center justify-between gap-2 px-3 py-2 text-xs m3-transition ${
                    isCurrent ? 'bg-[var(--md-sys-color-primary-container)]/50' : ''
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-tabular text-[11px] text-[var(--md-sys-color-on-surface-variant)]/65 w-6 shrink-0">
                      #{orderNum}
                    </span>
                    <span
                      className={`font-mono-tabular font-bold w-7 shrink-0 ${
                        isCurrent
                          ? 'text-[var(--md-sys-color-primary)]'
                          : 'text-[var(--md-sys-color-on-surface)]'
                      }`}
                    >
                      {entry.n}
                    </span>
                    <span
                      className={`truncate ${
                        isCurrent
                          ? 'text-[var(--md-sys-color-on-primary-container)] font-medium'
                          : 'text-[var(--md-sys-color-on-surface-variant)]'
                      }`}
                    >
                      {song ? (song.artist ? `${song.artist} — ${song.title}` : song.title) : `Песня ${entry.n}`}
                    </span>
                  </div>
                  <span className="font-mono-tabular text-[10px] text-[var(--md-sys-color-on-surface-variant)]/60 shrink-0">
                    {timeStr}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {/* New Game Confirmation Footer */}
        <div className="mt-2.5 flex items-center justify-between gap-2 min-h-[32px]">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              disabled={workspaceMode === 'live' && engine.calledOrder.length === 0}
              className="flex items-center gap-1.5 px-2.5 py-1 -ml-2.5 rounded-full text-xs text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-error-container)]/40 hover:text-[var(--md-sys-color-error)] m3-transition cursor-pointer disabled:opacity-35"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Новая игра</span>
            </button>
          ) : (
            <div className="w-full flex items-center justify-between gap-2 bg-[var(--md-sys-color-error-container)]/75 rounded-2xl px-3 py-1.5">
              <span className="text-xs font-medium text-[var(--md-sys-color-on-error-container)]">
                Очистить табло и историю?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface-container-lowest)]/50 text-[var(--md-sys-color-on-error-container)] text-xs font-medium cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    void startNewGame();
                  }}
                  className="px-3 py-1 rounded-full bg-[var(--md-sys-color-panic)] hover:bg-[var(--md-sys-color-panic-hover)] text-white text-xs font-semibold cursor-pointer"
                >
                  Сбросить
                </button>
              </div>
            </div>
          )}

          {!confirmReset && (
            <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]/65">
              Space · стоп · R · повтор · T · назв. · / · поиск
            </span>
          )}
        </div>
      </div>
    </aside>
  );
}
