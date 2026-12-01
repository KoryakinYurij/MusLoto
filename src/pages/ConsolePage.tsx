import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ExternalLink, Monitor, Play, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import { useShowStore } from '../store/useShowStore';
import { TopTransportBar } from '../components/TopTransportBar';
import { BarrelGrid } from '../components/BarrelGrid';
import { ControlSidebar } from '../components/ControlSidebar';
import { CueEditorDrawer } from '../components/CueEditorDrawer';
import { MdImportModal, PreflightModal, SettingsModal } from '../components/Modals';
import { DisplayPage } from './DisplayPage';

export function ConsolePage() {
  const {
    loaded,
    show,
    engine,
    workspaceMode,
    inputBuffer,
    audioAlert,
    toast,
    deckStatus,
    hydrate,
    appendDigit,
    backspaceDigit,
    clearInput,
    submitInputBuffer,
    stopSong,
    repeatSong,
    panic,
    returnBg,
    nextBg,
    fireJingle,
    undoLastBarrel,
    startLiveShow,
    resumeAudioAfterAlert,
    refreshDeckStatus,
    toggleShowTitlesOnDisplay,
    dismissToast,
    showToast,
  } = useShowStore();

  const [preflightOpen, setPreflightOpen] = useState(false);
  const [mdImportOpen, setMdImportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [displayLinkHint, setDisplayLinkHint] = useState(false);
  const [activeView, setActiveView] = useState<'console' | 'display'>('console');

  const lastEscRef = useRef<number | null>(null);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // 30fps loop for audio deck status + 32-band EQ broadcast to /display
  useEffect(() => {
    const id = window.setInterval(() => {
      refreshDeckStatus();
    }, 33);
    return () => window.clearInterval(id);
  }, [refreshDeckStatus]);

  // Guard accidental tab close or F5 refresh during active show
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (engine.phase !== 'locked' || engine.calledOrder.length > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [engine.phase, engine.calledOrder.length]);

  // Capture emergency Escape before search, editor and dialogs handle the key.
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat) return;
      const now = performance.now();
      const previous = lastEscRef.current;
      lastEscRef.current = now;
      clearInput();
      if (useShowStore.getState().engine.panicActive || (previous !== null && now - previous <= 700)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        lastEscRef.current = null;
        void panic();
      }
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [clearInput, panic]);

  // Global keyboard controller (layout-independent via e.code for Russian/English parity)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Disable hotkeys while typing inside inputs, textareas, selects, or open modals
      if (preflightOpen || mdImportOpen || settingsOpen) {
        if (e.key === 'Escape') {
          setPreflightOpen(false);
          setMdImportOpen(false);
          setSettingsOpen(false);
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Quick search shortcut `/` (works in both Live & Prep modes)
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'Slash') {
        e.preventDefault();
        const searchEl = document.getElementById('barrel-search-input') as HTMLInputElement | null;
        searchEl?.focus();
        searchEl?.select();
        return;
      }

      // In Prep mode, lock out all live PA playback hotkeys so cue editing never hits the hall speakers
      if (workspaceMode === 'prep') {
        return;
      }

      // Suppress Space activating a focused <button>
      if (e.code === 'Space') {
        e.preventDefault();
        void stopSong();
        return;
      }

      // Ctrl+Z / Cmd+Z -> Un-strike last barrel without stopping audio
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault();
        void undoLastBarrel();
        return;
      }

      // Digits 0-9 (top row & numpad)
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key >= '0' && e.key <= '9') {
          e.preventDefault();
          appendDigit(e.key);
          return;
        }
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        void submitInputBuffer();
        return;
      }

      if (e.key === 'Backspace') {
        e.preventDefault();
        backspaceDigit();
        return;
      }

      // F1-F8 Jingles
      const fMatch = /^F([1-8])$/.exec(e.key);
      if (fMatch) {
        e.preventDefault();
        const idx = Number(fMatch[1]) - 1;
        const jingle = show.jingles[idx];
        if (jingle) {
          void fireJingle(jingle);
        }
        return;
      }

      // Layout-independent R / B / N / T (works in both QWERTY and Cyrillic ЙЦУКЕН!)
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.code === 'KeyR') {
          e.preventDefault();
          void repeatSong();
          return;
        }
        if (e.code === 'KeyB') {
          e.preventDefault();
          void returnBg();
          return;
        }
        if (e.code === 'KeyN') {
          e.preventDefault();
          void nextBg();
          return;
        }
        if (e.code === 'KeyT') {
          e.preventDefault();
          void toggleShowTitlesOnDisplay();
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    preflightOpen,
    mdImportOpen,
    settingsOpen,
    workspaceMode,
    show.jingles,
    appendDigit,
    backspaceDigit,
    submitInputBuffer,
    stopSong,
    repeatSong,
    returnBg,
    nextBg,
    fireJingle,
    undoLastBarrel,
    toggleShowTitlesOnDisplay,
  ]);

  // Launch Audience Display on secondary screen via Window Management API (Chrome 100+) with clean fallback
  const handleOpenDisplay = async () => {
    const url = `${window.location.origin}/display`;
    try {
      const winWithScreens = window as Window & {
        getScreenDetails?: () => Promise<{
          screens: Array<{
            isPrimary: boolean;
            availLeft: number;
            availTop: number;
            availWidth: number;
            availHeight: number;
          }>;
        }>;
      };

      let features = 'popup=yes,width=1280,height=720';
      if (typeof winWithScreens.getScreenDetails === 'function') {
        try {
          const details = await winWithScreens.getScreenDetails();
          const secondary = details.screens.find((s) => !s.isPrimary) ?? details.screens[0];
          if (secondary) {
            features = `popup=yes,left=${secondary.availLeft},top=${secondary.availTop},width=${secondary.availWidth},height=${secondary.availHeight}`;
          }
        } catch {
          // Permission declined or unavailable -> default popup
        }
      }

      const opened = window.open(url, 'musical-lotto-display', features);
      if (!opened) {
        setDisplayLinkHint(true);
        showToast('warn', 'Браузер заблокировал всплывающее окно — откройте табло по ссылке выше.');
      } else {
        setDisplayLinkHint(false);
        showToast('info', 'Табло открыто. Если проектор не перешёл во весь экран автоматически, нажмите F11 на окне табло.');
      }
    } catch {
      setDisplayLinkHint(true);
    }
  };

  if (!loaded) {
    return (
      <div className="h-screen w-screen bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface-variant)] flex items-center justify-center text-sm">
        Загрузка пульта диджея...
      </div>
    );
  }

  return (
    <div
      data-testid="dj-console-root"
      data-phase={engine.phase}
      className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface)]"
    >
      <TopTransportBar
        onOpenDisplayTab={() => setActiveView('display')}
        onOpenDisplayWindow={() => void handleOpenDisplay()}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* AudioContext / HDMI watchdog alert banner (M3 Tertiary Container) */}
      {audioAlert && (
        <div
          role="alert"
          className="shrink-0 bg-[var(--md-sys-color-tertiary-container)] px-4 py-2 flex items-center justify-between gap-3 text-xs text-[var(--md-sys-color-on-tertiary-container)]"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[var(--md-sys-color-tertiary)] shrink-0" />
            <span>{audioAlert}</span>
          </div>
          <button
            type="button"
            onClick={() => void resumeAudioAfterAlert()}
            className="h-7 flex items-center gap-1.5 px-3.5 rounded-full bg-[var(--md-sys-color-tertiary)] text-[var(--md-sys-color-on-tertiary)] font-bold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Возобновить звук</span>
          </button>
        </div>
      )}

      {/* Popup-blocker fallback link for /display */}
      {displayLinkHint && (
        <div className="shrink-0 bg-[var(--md-sys-color-surface-container-high)] px-4 py-2 flex items-center justify-between text-xs text-[var(--md-sys-color-on-surface)]">
          <span>
            Откройте табло вручную в новом окне и перетащите на проектор (F11):{' '}
            <a
              href="/display"
              target="_blank"
              rel="noopener noreferrer"
              className="underline text-[var(--md-sys-color-tertiary)] font-medium"
            >
              {window.location.origin}/display
            </a>
          </span>
          <button
            type="button"
            onClick={() => setDisplayLinkHint(false)}
            aria-label="Скрыть подсказку"
            className="p-1 rounded-full hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Locked State Start Show Banner (M3 Tonal Primary Container) */}
      {engine.phase === 'locked' && (
        <div className="shrink-0 bg-[var(--md-sys-color-primary-container)]/65 px-4 py-2 flex items-center justify-between gap-3">
          <div className="text-xs text-[var(--md-sys-color-on-primary-container)]">
            <strong>Готово к старту:</strong>{' '}
            {engine.calledOrder.length > 0
              ? `Восстановлена история (${engine.calledOrder.length} бочонков). Нажмите «Начать шоу» для разблокировки звука и запуска фона.`
              : 'Нажмите «Начать шоу», чтобы разблокировать Web Audio, включить защиту от сна экрана и запустить фон.'}
          </div>
          <button
            type="button"
            data-testid="start-show-btn"
            onClick={() => void startLiveShow()}
            className="h-8 flex items-center gap-1.5 px-4 rounded-full bg-[var(--md-sys-color-primary)] hover:brightness-105 active:scale-[0.98] text-[var(--md-sys-color-on-primary)] text-xs font-bold m3-transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Начать шоу</span>
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <BarrelGrid />
          {workspaceMode === 'prep' && <CueEditorDrawer />}
        </div>
        <ControlSidebar
          onOpenPreflight={() => setPreflightOpen(true)}
          onOpenMdImport={() => setMdImportOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      </main>

      {/* Optional Diagnostic Latency / Limiter Overlay (OFF by default, toggled in Settings) */}
      {show.behavior.showDiagnosticsOverlay && (
        <div
          data-testid="diagnostics-overlay"
          className="fixed bottom-3 left-3 z-30 bg-[var(--md-sys-color-surface-container-highest)]/95 rounded-full px-3.5 py-1.5 font-mono-tabular text-[11px] text-[var(--md-sys-color-on-surface)] flex items-center gap-3 shadow-lg"
        >
          <span>
            Задержка Enter→звук:{' '}
            <strong
              className={
                deckStatus.lastLatencyMs !== null && deckStatus.lastLatencyMs > 300
                  ? 'text-[var(--md-sys-color-tertiary)]'
                  : 'text-[var(--md-sys-color-primary)]'
              }
            >
              {deckStatus.lastLatencyMs !== null ? `${deckStatus.lastLatencyMs} мс` : '—'}
            </strong>
          </span>
          <span>·</span>
          <span>Лимитер: {deckStatus.limiterMode}</span>
          <span>·</span>
          <span>GR: {deckStatus.limiterGainReductionDb.toFixed(1)} дБ</span>
        </div>
      )}

      {/* M3 Snackbar Toast (centered cleanly below Top App Bar, never covering sidebar or Cue Editor) */}
      {toast && (
        <div
          role="status"
          data-testid="console-toast"
          className={`fixed top-[66px] left-1/2 -translate-x-1/2 z-40 max-w-lg flex items-center gap-3 px-4 py-2.5 rounded-2xl text-xs font-medium shadow-2xl ${
            toast.kind === 'error'
              ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
              : toast.kind === 'warn'
                ? 'bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]'
                : toast.kind === 'success'
                  ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                  : 'bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface)]'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Закрыть уведомление"
            className="p-1 rounded-full hover:bg-black/15 text-current opacity-80 hover:opacity-100 m3-transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {preflightOpen && <PreflightModal onClose={() => setPreflightOpen(false)} />}
      {mdImportOpen && <MdImportModal onClose={() => setMdImportOpen(false)} />}
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}

      {/* In-App Audience Display Tab Overlay (keeps console audio & hotkeys alive seamlessly) */}
      {activeView === 'display' && (
        <div
          data-testid="in-app-display-overlay"
          className="fixed inset-0 z-[35] bg-[#080B12] flex flex-col"
        >
          <div className="h-12 shrink-0 bg-[var(--md-sys-color-surface-container-low)] border-b border-[var(--md-sys-color-outline-variant)]/40 px-4 flex items-center justify-between gap-3">
            {/* M3 Segmented Tab Switcher: Пульт / Табло */}
            <div
              role="tablist"
              aria-label="Переключение между пультом и табло"
              className="flex items-center h-8 rounded-full border border-[var(--md-sys-color-outline-variant)] overflow-hidden bg-[var(--md-sys-color-surface-container)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={false}
                data-testid="tab-back-to-console"
                onClick={() => setActiveView('console')}
                className="h-full flex items-center gap-1.5 px-3.5 text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-high)] m3-transition cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--md-sys-color-primary)]" />
                <span>Пульт диджея</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={true}
                className="h-full flex items-center gap-1.5 px-3.5 border-l border-[var(--md-sys-color-outline-variant)] text-xs font-semibold bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)] cursor-default"
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Табло зрителей</span>
              </button>
            </div>

            {/* Live keyboard status / typed barrel indicator */}
            <div className="hidden md:flex items-center gap-2 text-xs text-[var(--md-sys-color-on-surface-variant)] min-w-0">
              {inputBuffer ? (
                <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] font-mono-tabular font-bold">
                  Ввод: №{inputBuffer} (Enter — запуск)
                </span>
              ) : engine.phase === 'locked' ? (
                <button
                  type="button"
                  onClick={() => void startLiveShow()}
                  className="h-8 flex items-center gap-1.5 px-3.5 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] font-bold cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Начать шоу (включить звук)</span>
                </button>
              ) : (
                <span className="truncate">
                  Горячие клавиши активны: 0–9 + Enter · Space — стоп · B — фон · F1–F8 — перебивки
                </span>
              )}
            </div>

            {/* Pop-out to separate window button */}
            <button
              type="button"
              onClick={() => void handleOpenDisplay()}
              title="Открыть табло в отдельном окне (для второго экрана / проектора)"
              className="h-8 flex items-center gap-1.5 px-3.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface)] text-xs font-medium m3-transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[var(--md-sys-color-tertiary)]" />
              <span>В отдельном окне</span>
            </button>
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden">
            <DisplayPage embedded />
          </div>
        </div>
      )}
    </div>
  );
}
