import { useEffect, useRef, useState } from 'react';
import { Crosshair, Headphones, Play, Save, Square } from 'lucide-react';
import { useShowStore } from '../store/useShowStore';
import { pflEngine } from '../engine/audioEngine';
import { formatSeconds, formatSecondsPrecise } from '../utils/mdParser';

export function CueEditorDrawer() {
  const { show, selectedPrepSong, updateSong, setSelectedPrepSong, showToast } = useShowStore();
  const song = show.songs.find((s) => s.n === selectedPrepSong) ?? show.songs[0];

  const [artist, setArtist] = useState(song.artist);
  const [title, setTitle] = useState(song.title);
  const [cue, setCue] = useState<number>(song.cue ?? 0);
  const [gainDb, setGainDb] = useState<number>(song.gainDb);
  const [fadeInMs, setFadeInMs] = useState<string>(
    song.fadeInMs !== null && song.fadeInMs !== undefined ? String(song.fadeInMs) : '',
  );
  const [note, setNote] = useState(song.note ?? '');
  const [selectedFile, setSelectedFile] = useState<string>(song.file ?? '');
  const [availableSongFiles, setAvailableSongFiles] = useState<string[]>([]);
  const [pflPlaying, setPflPlaying] = useState(false);
  const auditionPending = useRef(false);
  const [pflTime, setPflTime] = useState<number>(song.cue ?? 0);
  const [pflDuration, setPflDuration] = useState<number>(song.duration ?? 210);

  // Load local media/songs inventory once so DJ can assign files directly from UI
  useEffect(() => {
    void fetch('/api/media-inventory')
      .then((res) => (res.ok ? (res.json() as Promise<{ songs: string[] }>) : null))
      .then((inv) => {
        if (inv && Array.isArray(inv.songs)) {
          setAvailableSongFiles(inv.songs);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setArtist(song.artist);
    setTitle(song.title);
    setCue(song.cue ?? 0);
    setGainDb(song.gainDb);
    setFadeInMs(song.fadeInMs !== null && song.fadeInMs !== undefined ? String(song.fadeInMs) : '');
    setNote(song.note ?? '');
    setSelectedFile(song.file ?? '');
    setPflTime(song.cue ?? 0);
    setPflDuration(song.duration ?? 210);
    pflEngine.stop();
    setPflPlaying(false);
  }, [song]);

  // Live PFL playhead ticker (10Hz)
  useEffect(() => {
    if (!pflPlaying) return;
    const id = window.setInterval(() => {
      if (!pflEngine.isPlaying()) {
        setPflPlaying(false);
        return;
      }
      setPflTime(pflEngine.getCurrentTime());
      setPflDuration(pflEngine.getDuration(song.duration ?? 210));
    }, 100);
    return () => window.clearInterval(id);
  }, [pflPlaying, song.duration]);

  const handleAudition = async () => {
    if (auditionPending.current) return;
    auditionPending.current = true;
    const targetFile = selectedFile || null;
    try {
      const played = await pflEngine.play(
        { ...song, file: targetFile, fileExists: Boolean(targetFile && (
          availableSongFiles.includes(targetFile) || (targetFile === song.file && song.fileExists)
        )), gainDb },
        cue,
        show.behavior.pflDeviceId,
        show.behavior.outputDeviceId,
        show.behavior.demoSoundcheckMode,
      );
      if (played) {
        setPflTime(cue);
        setPflPlaying(true);
      }
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'Не удалось запустить предпрослушку.');
    } finally {
      auditionPending.current = false;
    }
  };

  const handleStopPfl = () => {
    pflEngine.stop();
    setPflPlaying(false);
  };

  // ArrowLeft / ArrowRight cue nudge (+/-0.5s, Shift +/-1.0s) + Space toggles PFL preview
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.repeat || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const delta = (e.shiftKey ? 1.0 : 0.5) * (e.key === 'ArrowRight' ? 1 : -1);
        setCue((prev) => Math.max(0, Math.round((prev + delta) * 10) / 10));
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (pflPlaying) {
          handleStopPfl();
        } else {
          void handleAudition();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pflPlaying, cue, gainDb, selectedFile, song, availableSongFiles, show.behavior.pflDeviceId, show.behavior.outputDeviceId, show.behavior.demoSoundcheckMode]);

  // Stop PFL cleanly when leaving Prep mode
  useEffect(() => {
    return () => pflEngine.stop();
  }, []);

  const handleNudge = (delta: number) => {
    setCue((prev) => Math.max(0, Math.round((prev + delta) * 10) / 10));
  };

  const handleMarkHere = () => {
    const current = pflEngine.getCurrentTime();
    if (current >= 0) {
      setCue(Math.round(current * 10) / 10);
    }
  };

  const handleSave = async () => {
    const parsedFade = fadeInMs.trim() === '' ? null : Math.max(0, Number(fadeInMs));
    const trimmedFile = selectedFile.trim() || null;
    await updateSong({
      ...song,
      file: trimmedFile,
      artist: artist.trim(),
      title: title.trim() || song.title,
      cue: Math.max(0, Math.round(cue * 10) / 10),
      gainDb: Math.round(gainDb * 10) / 10,
      fadeInMs: parsedFade !== null && Number.isFinite(parsedFade) ? parsedFade : null,
      note: note.trim(),
    });
  };

  const inputClass =
    'w-full px-3 py-1.5 rounded-xl bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)] text-xs text-[var(--md-sys-color-on-surface)] m3-transition focus:outline-none focus:border-[var(--md-sys-color-tertiary)] focus:ring-1 focus:ring-[var(--md-sys-color-tertiary)]';

  const pflProgressPct = pflDuration > 0 ? Math.min(100, Math.max(0, (pflTime / pflDuration) * 100)) : 0;
  const pflSliderBg = `linear-gradient(to right, var(--md-sys-color-tertiary) ${Math.round(pflProgressPct)}%, var(--md-sys-color-surface-container-lowest) ${Math.round(pflProgressPct)}%)`;

  return (
    <section
      aria-label="Редактор cue и предпрослушка в наушники"
      data-testid="cue-editor-panel"
      className="shrink-0 mx-4 mb-3 rounded-2xl bg-[var(--md-sys-color-surface-container-high)] ring-1 ring-[var(--md-sys-color-tertiary)]/35 px-4 py-3 shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-display font-mono-tabular text-sm font-bold text-[var(--md-sys-color-tertiary)] shrink-0">
            Редактор трека №{song.n}
          </span>
          <span aria-hidden="true" className="text-[var(--md-sys-color-outline)]">·</span>

          {availableSongFiles.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <label htmlFor="cue-file-select" className="sr-only">
                Аудиофайл из папки media/songs
              </label>
              <select
                id="cue-file-select"
                value={selectedFile}
                onChange={(e) => setSelectedFile(e.target.value)}
                className="h-7 px-2.5 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)] text-xs text-[var(--md-sys-color-on-surface)] max-w-[240px]"
              >
                <option value="">Без файла (режим саундчека)</option>
                {availableSongFiles.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <span className="text-xs text-[var(--md-sys-color-on-surface-variant)] truncate">
              {song.file ? `Файл: ${song.file}` : 'Режим саундчека (папка media/songs пуста)'}
            </span>
          )}

          {song.measuredLufs ? (
            <span className="hidden xl:inline text-xs font-mono-tabular text-[var(--md-sys-color-on-surface-variant)]">
              · {song.measuredLufs.toFixed(1)} LUFS
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-full border border-[var(--md-sys-color-outline-variant)] overflow-hidden bg-[var(--md-sys-color-surface-container)]">
            <button
              type="button"
              onClick={() => setSelectedPrepSong(Math.max(1, song.n - 1))}
              className="px-3 py-1 text-xs text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)] m3-transition cursor-pointer"
            >
              ← Пред.
            </button>
            <button
              type="button"
              onClick={() => setSelectedPrepSong(Math.min(90, song.n + 1))}
              className="px-3 py-1 text-xs border-l border-[var(--md-sys-color-outline-variant)] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)] m3-transition cursor-pointer"
            >
              След. →
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleSave()}
            className="h-8 flex items-center gap-1.5 px-4 rounded-full bg-[var(--md-sys-color-primary)] hover:brightness-105 active:scale-[0.98] text-[var(--md-sys-color-on-primary)] text-xs font-bold m3-transition cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Сохранить трек</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-3 items-end">
        <div className="col-span-3">
          <label
            htmlFor="cue-artist"
            className="block text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)] mb-1"
          >
            Артист
          </label>
          <input
            id="cue-artist"
            type="text"
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            className={inputClass}
          />
        </div>

        <div className="col-span-3">
          <label
            htmlFor="cue-title"
            className="block text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)] mb-1"
          >
            Название песни
          </label>
          <input
            id="cue-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClass}
          />
        </div>

        {/* Cue controls */}
        <div className="col-span-3">
          <div className="flex items-center justify-between text-[11px] text-[var(--md-sys-color-on-surface-variant)] mb-1">
            <label htmlFor="cue-seconds">Старт (cue · ←/→ ±0.5с)</label>
            <span className="font-mono-tabular font-semibold text-[var(--md-sys-color-tertiary)]">
              {formatSecondsPrecise(cue)}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleNudge(-1)}
              className="px-2 py-1.5 rounded-full bg-[var(--md-sys-color-surface-container)] hover:bg-[var(--md-sys-color-surface-container-highest)] text-[11px] font-mono-tabular text-[var(--md-sys-color-on-surface)] m3-transition cursor-pointer"
            >
              −1
            </button>
            <button
              type="button"
              onClick={() => handleNudge(-0.5)}
              className="px-2 py-1.5 rounded-full bg-[var(--md-sys-color-surface-container)] hover:bg-[var(--md-sys-color-surface-container-highest)] text-[11px] font-mono-tabular text-[var(--md-sys-color-on-surface)] m3-transition cursor-pointer"
            >
              −0.5
            </button>
            <input
              id="cue-seconds"
              type="number"
              step={0.1}
              min={0}
              value={cue}
              onChange={(e) => setCue(Math.max(0, Number(e.target.value) || 0))}
              className="w-16 px-2 py-1.5 rounded-xl bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)] text-xs font-mono-tabular text-[var(--md-sys-color-on-surface)] text-center focus:outline-none focus:border-[var(--md-sys-color-tertiary)]"
            />
            <button
              type="button"
              onClick={() => handleNudge(0.5)}
              className="px-2 py-1.5 rounded-full bg-[var(--md-sys-color-surface-container)] hover:bg-[var(--md-sys-color-surface-container-highest)] text-[11px] font-mono-tabular text-[var(--md-sys-color-on-surface)] m3-transition cursor-pointer"
            >
              +0.5
            </button>
            <button
              type="button"
              onClick={() => handleNudge(1)}
              className="px-2 py-1.5 rounded-full bg-[var(--md-sys-color-surface-container)] hover:bg-[var(--md-sys-color-surface-container-highest)] text-[11px] font-mono-tabular text-[var(--md-sys-color-on-surface)] m3-transition cursor-pointer"
            >
              +1
            </button>
          </div>
        </div>

        {/* Trim + FadeIn */}
        <div className="col-span-3 flex items-end gap-2">
          <div className="w-20">
            <label
              htmlFor="cue-trim"
              className="block text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)] mb-1"
            >
              Trim (дБ)
            </label>
            <input
              id="cue-trim"
              type="number"
              step={0.5}
              min={-18}
              max={12}
              value={gainDb}
              onChange={(e) => setGainDb(Number(e.target.value) || 0)}
              className={`${inputClass} font-mono-tabular`}
            />
          </div>
          <div className="flex-1">
            <label
              htmlFor="cue-fadein"
              className="block text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)] mb-1"
            >
              Fade-in (мс, 0=удар)
            </label>
            <input
              id="cue-fadein"
              type="number"
              step={50}
              min={0}
              max={5000}
              placeholder="по умолч."
              value={fadeInMs}
              onChange={(e) => setFadeInMs(e.target.value)}
              className={`${inputClass} font-mono-tabular`}
            />
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[340px]">
          <span className="flex items-center gap-1.5 text-xs text-[var(--md-sys-color-on-surface-variant)] shrink-0">
            <Headphones className="w-3.5 h-3.5 text-[var(--md-sys-color-tertiary)]" />
            <span>PFL:</span>
          </span>

          {!pflPlaying ? (
            <button
              type="button"
              data-testid="pfl-play-btn"
              onClick={() => void handleAudition()}
              className="h-7 flex items-center gap-1.5 px-3 rounded-full bg-[var(--md-sys-color-secondary-container)] hover:brightness-110 text-[var(--md-sys-color-on-secondary-container)] text-xs font-medium m3-transition shrink-0 cursor-pointer"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Слушать (Space)</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="pfl-stop-btn"
              onClick={handleStopPfl}
              className="h-7 flex items-center gap-1.5 px-3 rounded-full bg-[var(--md-sys-color-panic)] hover:bg-[var(--md-sys-color-panic-hover)] text-white text-xs font-semibold m3-transition shrink-0 cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Стоп PFL</span>
            </button>
          )}

          {/* Live PFL Timecode + Scrub Slider */}
          <div className="flex items-center gap-2 flex-1 max-w-[260px]">
            <span
              data-testid="pfl-live-timecode"
              className="font-mono-tabular text-[11px] font-semibold text-[var(--md-sys-color-tertiary)] w-11 text-right shrink-0"
            >
              {formatSecondsPrecise(pflTime)}
            </span>
            <label htmlFor="pfl-scrub-slider" className="sr-only">
              Позиция предпрослушки PFL
            </label>
            <input
              id="pfl-scrub-slider"
              type="range"
              min={0}
              max={Math.max(10, Math.round(pflDuration))}
              step={0.5}
              value={Math.min(pflDuration, pflTime)}
              onChange={(e) => {
                const nextSec = Number(e.target.value);
                setPflTime(nextSec);
                if (pflPlaying) pflEngine.seek(nextSec);
              }}
              style={{ background: pflSliderBg }}
              className="m3-slider flex-1 cursor-pointer"
            />
            <span className="font-mono-tabular text-[10.5px] text-[var(--md-sys-color-on-surface-variant)] shrink-0">
              {formatSeconds(pflDuration)}
            </span>
          </div>

          <button
            type="button"
            onClick={handleMarkHere}
            disabled={!pflPlaying}
            className="h-7 flex items-center gap-1.5 px-3 rounded-full border border-[var(--md-sys-color-outline-variant)] hover:border-[var(--md-sys-color-tertiary)] text-[var(--md-sys-color-on-surface)] text-xs font-medium m3-transition disabled:opacity-40 shrink-0 cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5 text-[var(--md-sys-color-tertiary)]" />
            <span>Старт здесь</span>
          </button>
        </div>

        <div className="flex items-center gap-2 flex-1 max-w-sm">
          <label
            htmlFor="cue-note"
            className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)] shrink-0"
          >
            Заметка:
          </label>
          <input
            id="cue-note"
            type="text"
            placeholder="Например: припев с ударных"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>
    </section>
  );
}
