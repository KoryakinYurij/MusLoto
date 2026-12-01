import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Play,
  RotateCcw,
  Search,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { useShowStore } from '../store/useShowStore';
import { formatSeconds } from '../utils/mdParser';

interface ContextMenuState {
  n: number;
  x: number;
  y: number;
}

export function BarrelGrid() {
  const {
    show,
    engine,
    workspaceMode,
    selectedPrepSong,
    inputBuffer,
    deckStatus,
    playSongNumber,
    setSelectedPrepSong,
    setWorkspaceMode,
    unmarkBarrel,
    markBarrelSilently,
  } = useShowStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const calledIndexMap = new Map<number, number>();
  engine.calledOrder.forEach((entry, idx) => {
    calledIndexMap.set(entry.n, idx + 1);
  });

  const typedNumber = inputBuffer ? Number(inputBuffer) : null;
  const activeProgress =
    engine.phase === 'song' && deckStatus.duration > 0
      ? Math.min(100, Math.max(0, (deckStatus.currentTime / deckStatus.duration) * 100))
      : 0;

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const matchedNumbers = new Set<number>();
  if (trimmedQuery) {
    for (const s of show.songs) {
      const hay = `${s.n} ${s.artist} ${s.title} ${s.note ?? ''}`.toLowerCase();
      if (hay.includes(trimmedQuery)) {
        matchedNumbers.add(s.n);
      }
    }
  }

  const contextSong =
    contextMenu !== null
      ? show.songs.find((s) => s.n === contextMenu.n) ?? null
      : null;
  const contextIsCalled = contextMenu !== null && calledIndexMap.has(contextMenu.n);

  return (
    <section
      aria-label="Сетка 90 песен"
      className="flex-1 min-w-0 flex flex-col bg-[var(--md-sys-color-surface)] px-4 pt-2.5 pb-3.5 overflow-hidden relative"
    >
      {/* Clean unboxed M3 metadata bar + quick search */}
      <div className="flex items-center justify-between gap-3 mb-2 px-0.5 text-xs text-[var(--md-sys-color-on-surface-variant)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-display font-semibold text-[13px] text-[var(--md-sys-color-on-surface)] shrink-0">
            Бочонки 1–90
          </span>
          <span aria-hidden="true" className="opacity-50">·</span>
          <span className="shrink-0">
            Сыграно{' '}
            <strong className="font-mono-tabular text-[var(--md-sys-color-on-surface)]">
              {engine.calledOrder.length} / 90
            </strong>
          </span>
          <span aria-hidden="true" className="hidden xl:inline opacity-50">·</span>
          <span className="hidden xl:inline truncate">
            {workspaceMode === 'prep'
              ? 'Клик открывает трек в редакторе cue (Space — наушники)'
              : 'Номер + Enter, клик или ПКМ по плитке'}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {/* Quick Song Search (shortcut `/`) */}
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[var(--md-sys-color-on-surface-variant)] absolute left-2.5 pointer-events-none" />
            <label htmlFor="barrel-search-input" className="sr-only">
              Поиск песни по артисту или названию (клавиша /)
            </label>
            <input
              id="barrel-search-input"
              data-testid="barrel-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearchQuery('');
                  (e.target as HTMLInputElement).blur();
                }
              }}
              placeholder="Поиск трека (/)"
              className="h-7 w-40 xl:w-48 pl-8 pr-7 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)]/60 text-xs text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)]/60 focus:outline-none focus:border-[var(--md-sys-color-primary)] m3-transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Очистить поиск"
                className="absolute right-1.5 p-0.5 rounded-full hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {trimmedQuery ? (
            <span
              data-testid="search-match-count"
              className="font-mono-tabular text-[11px] font-semibold text-[var(--md-sys-color-tertiary)]"
            >
              Найдено: {matchedNumbers.size}
            </span>
          ) : (
            <div className="hidden 2xl:flex items-center gap-3 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
              <span className="text-[var(--md-sys-color-primary)] font-medium">Играет</span>
              <span className="opacity-70">Сыграна (#порядок)</span>
              <span className="text-[var(--md-sys-color-tertiary)]">▲ Нет cue</span>
              <span className="text-[var(--md-sys-color-error)]">✕ Нет файла</span>
            </div>
          )}
        </div>
      </div>

      {/* 10 columns x 9 rows — M3 Borderless Tonal Filled Cards */}
      <div
        data-testid="console-barrel-grid"
        className="flex-1 grid grid-cols-10 grid-rows-9 gap-2 min-h-0"
      >
        {show.songs.map((song) => {
          const isPlaying = engine.phase === 'song' && engine.activeSongNumber === song.n;
          const callOrder = calledIndexMap.get(song.n);
          const isCalled = callOrder !== undefined;
          const isMissingFile = !song.fileExists && !show.behavior.demoSoundcheckMode;
          const isMissingCue = song.cue === null;
          const isTypedMatch = typedNumber === song.n;
          const isPrepSelected = workspaceMode === 'prep' && selectedPrepSong === song.n;
          const isPendingRepeat = engine.pendingRepeatNumber === song.n;
          const isSearchMatch = trimmedQuery ? matchedNumbers.has(song.n) : false;
          const isSearchDimmed = Boolean(trimmedQuery) && !isSearchMatch;

          // M3 Tonal Surface Roles with clear booth legibility for called tiles
          let cardClass =
            'bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-high)]';

          if (isPlaying) {
            cardClass =
              'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] ring-2 ring-[var(--md-sys-color-primary)] shadow-md';
          } else if (isMissingFile) {
            cardClass =
              'bg-[var(--md-sys-color-error-container)]/65 text-[var(--md-sys-color-on-error-container)] hover:bg-[var(--md-sys-color-error-container)]/85';
          } else if (isMissingCue) {
            cardClass =
              'bg-[var(--md-sys-color-tertiary-container)]/60 text-[var(--md-sys-color-on-tertiary-container)] hover:bg-[var(--md-sys-color-tertiary-container)]/80';
          } else if (isCalled) {
            cardClass =
              'bg-[var(--md-sys-color-surface-container-lowest)] text-[var(--md-sys-color-on-surface-variant)]/70 ring-1 ring-inset ring-[var(--md-sys-color-outline-variant)]/35 hover:bg-[var(--md-sys-color-surface-container-low)] hover:text-[var(--md-sys-color-on-surface)]';
          }

          if (isSearchMatch) {
            cardClass +=
              ' ring-2 ring-[var(--md-sys-color-tertiary)] bg-[var(--md-sys-color-tertiary-container)]/45';
          } else if (isPrepSelected) {
            cardClass +=
              ' ring-2 ring-[var(--md-sys-color-tertiary)] ring-offset-2 ring-offset-[var(--md-sys-color-surface)]';
          } else if ((isTypedMatch || isPendingRepeat) && !isPlaying) {
            cardClass +=
              ' ring-2 ring-[var(--md-sys-color-primary)] ring-offset-2 ring-offset-[var(--md-sys-color-surface)] bg-[var(--md-sys-color-surface-container-highest)]';
          }

          if (isSearchDimmed) {
            cardClass += ' opacity-25';
          }

          const fullLabel = song.artist ? `${song.artist} — ${song.title}` : song.title;

          return (
            <button
              key={song.n}
              type="button"
              data-testid={`barrel-tile-${song.n}`}
              data-state={
                isPlaying
                  ? 'playing'
                  : isMissingFile
                    ? 'missing-file'
                    : isMissingCue
                      ? 'missing-cue'
                      : isCalled
                        ? 'called'
                        : 'ready'
              }
              data-search-match={isSearchMatch ? 'true' : 'false'}
              onClick={() => {
                if (workspaceMode === 'prep') {
                  setSelectedPrepSong(song.n);
                } else {
                  void playSongNumber(song.n);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                const menuW = 224;
                const menuH = 164;
                const x = Math.min(e.clientX, window.innerWidth - menuW - 12);
                const y = Math.min(e.clientY, window.innerHeight - menuH - 12);
                setContextMenu({ n: song.n, x: Math.max(8, x), y: Math.max(8, y) });
              }}
              aria-label={`Бочонок ${song.n}: ${fullLabel}${isCalled ? `, сыгран ${callOrder}-м` : ''}${isPlaying ? ', играет сейчас' : ''}`}
              title={`№${song.n} · ${fullLabel} · старт ${formatSeconds(song.cue)}${song.note ? ` · ${song.note}` : ''}`}
              className={`relative flex flex-col justify-between p-2 rounded-xl text-left m3-transition active:scale-[0.97] overflow-hidden cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)] ${cardClass}`}
            >
              <div className="flex items-start justify-between gap-1 w-full">
                <span
                  className={`font-display font-bold leading-none font-mono-tabular ${
                    isPlaying
                      ? 'text-base text-[var(--md-sys-color-on-primary-container)]'
                      : 'text-[15px]'
                  }`}
                >
                  {song.n}
                </span>

                {isPlaying ? (
                  <Play className="w-3 h-3 text-[var(--md-sys-color-primary)] fill-current shrink-0" />
                ) : isMissingFile ? (
                  <VolumeX className="w-3 h-3 text-[var(--md-sys-color-error)] shrink-0" />
                ) : isMissingCue ? (
                  <AlertTriangle className="w-3 h-3 text-[var(--md-sys-color-tertiary)] shrink-0" />
                ) : isCalled ? (
                  <span className="font-mono-tabular text-[10px] font-semibold text-[var(--md-sys-color-tertiary)]/90 leading-none">
                    #{callOrder}
                  </span>
                ) : (
                  <span className="font-mono-tabular text-[10px] text-[var(--md-sys-color-on-surface-variant)]/75 leading-none">
                    {formatSeconds(song.cue)}
                  </span>
                )}
              </div>

              <div
                className={`text-[10.5px] leading-tight truncate w-full ${
                  isPlaying
                    ? 'text-[var(--md-sys-color-on-primary-container)] font-semibold'
                    : isCalled
                      ? 'line-through opacity-80'
                      : 'text-[var(--md-sys-color-on-surface-variant)]'
                }`}
              >
                {song.title || song.artist || 'Без названия'}
              </div>

              {isPlaying && (
                <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--md-sys-color-surface-container-lowest)]/50">
                  <div
                    className="h-full bg-[var(--md-sys-color-primary)] transition-[width] duration-150"
                    style={{ width: `${activeProgress}%` }}
                  />
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Right-click Barrel Context Menu (M3 Menu Surface) */}
      {contextMenu && contextSong && (
        <div
          role="menu"
          data-testid="barrel-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-56 rounded-2xl bg-[var(--md-sys-color-surface-container-highest)] border border-[var(--md-sys-color-outline-variant)]/60 py-1.5 shadow-2xl text-xs"
        >
          <div className="px-3 py-1.5 border-b border-[var(--md-sys-color-outline-variant)]/40 mb-1">
            <div className="font-mono-tabular font-bold text-[var(--md-sys-color-primary)]">
              Бочонок №{contextSong.n}
            </div>
            <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] truncate">
              {contextSong.artist ? `${contextSong.artist} — ${contextSong.title}` : contextSong.title}
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const n = contextSong.n;
              setContextMenu(null);
              void playSongNumber(n, true);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 text-[var(--md-sys-color-primary)]" />
            <span>{contextIsCalled ? 'Запустить повторно' : 'Запустить песню'}</span>
          </button>

          {contextIsCalled ? (
            <button
              type="button"
              role="menuitem"
              data-testid="ctx-unmark-barrel"
              onClick={() => {
                const n = contextSong.n;
                setContextMenu(null);
                unmarkBarrel(n);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-[var(--md-sys-color-tertiary)] hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Снять отметку (без звука)</span>
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              data-testid="ctx-mark-silent"
              onClick={() => {
                const n = contextSong.n;
                setContextMenu(null);
                markBarrelSilently(n);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
            >
              <Check className="w-3.5 h-3.5 text-[var(--md-sys-color-primary)]" />
              <span>Отметить без звука</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const n = contextSong.n;
              setContextMenu(null);
              setSelectedPrepSong(n);
              setWorkspaceMode('prep');
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-on-surface)] cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Редактировать cue</span>
          </button>
        </div>
      )}
    </section>
  );
}
