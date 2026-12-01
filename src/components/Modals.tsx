import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Mic,
  Play,
  RefreshCw,
  Save,
  X,
  XCircle,
} from 'lucide-react';
import { useShowStore } from '../store/useShowStore';
import { audioEngine, type AudioOutputDeviceInfo } from '../engine/audioEngine';
import type { JingleMode, PreflightIssue, PreflightReport, ShowConfig } from '../types/show';
import type { MdParseReport } from '../utils/mdParser';

/** Authentic Material Design 3 Switch component */
function M3Switch({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex items-center w-11 h-6 rounded-full shrink-0 m3-transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)] ${
        checked
          ? 'bg-[var(--md-sys-color-primary)]'
          : 'bg-[var(--md-sys-color-surface-container-highest)] border border-[var(--md-sys-color-outline)]'
      }`}
    >
      <span
        className={`inline-block rounded-full m3-transition ${
          checked
            ? 'w-4 h-4 translate-x-[24px] bg-[var(--md-sys-color-on-primary)]'
            : 'w-3 h-3 translate-x-[4px] bg-[var(--md-sys-color-outline)]'
        }`}
      />
    </button>
  );
}

export function PreflightModal({ onClose }: { onClose: () => void }) {
  const { show, deckStatus, preflightReport, setPreflightReport, applyPersistedShow } = useShowStore();
  const [running, setRunning] = useState(false);

  const runChecks = async () => {
    setRunning(true);
    setPreflightReport(null);
    const issues: PreflightIssue[] = [];
    let checkedShow = show;
    try {
      const res = await fetch('/api/show', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      checkedShow = (await res.json()) as ShowConfig;
      applyPersistedShow(checkedShow);
    } catch {
      issues.push({
        severity: 'error',
        scope: 'audio',
        message: 'Не удалось сверить файлы на диске. Повторите проверку.',
      });
    }
    const demoMode = checkedShow.behavior.demoSoundcheckMode;

    let songsWithFiles = 0;
    let songsWithValidCue = 0;
    let songsCbrVerified = 0;
    let seekChecksPassed = 0;
    let seekChecksTotal = 0;

    for (const song of checkedShow.songs) {
      if (song.fileExists) {
        songsWithFiles++;
      } else if (!demoMode) {
        issues.push({
          severity: 'error',
          scope: 'song',
          item: `№${song.n}`,
          message: `Отсутствует аудиофайл для «${song.title}»`,
        });
      }

      if (song.cue !== null && song.cue >= 0) {
        if (song.duration && song.cue >= song.duration) {
          issues.push({
            severity: 'error',
            scope: 'song',
            item: `№${song.n}`,
            message: `Точка старта (${song.cue}с) больше длительности трека (${song.duration}с)`,
          });
        } else {
          songsWithValidCue++;
        }
      } else {
        issues.push({
          severity: 'warn',
          scope: 'song',
          item: `№${song.n}`,
          message: 'Не задана секунда старта (cue)',
        });
      }

      if (song.cbrVerified) {
        songsCbrVerified++;
      }

      if (song.fileExists && song.file) {
        seekChecksTotal++;
        const seekRes = await audioEngine.verifySongSeek(song);
        if (seekRes.ok) {
          seekChecksPassed++;
        } else {
          issues.push({
            severity: 'error',
            scope: 'song',
            item: `№${song.n}`,
            message: seekRes.error ?? 'Ошибка проверки seek',
          });
        }
      }
    }

    const bgReady = checkedShow.background.filter((b) => b.fileExists).length;
    if (bgReady === 0 && !demoMode) {
      issues.push({
        severity: 'error',
        scope: 'background',
        message: 'Плейлист фоновой музыки пуст (нет доступных треков)',
      });
    }

    const jinglesReady = checkedShow.jingles.filter((j) => j.fileExists).length;
    if (jinglesReady === 0 && !demoMode) {
      issues.push({
        severity: 'warn',
        scope: 'jingle',
        message: 'Не загружена ни одна перебивка (F1–F8)',
      });
    }

    if (songsWithFiles > 0 && songsCbrVerified < songsWithFiles) {
      issues.push({
        severity: 'warn',
        scope: 'cbr',
        message: `CBR 320k подтверждён у ${songsCbrVerified} из ${songsWithFiles} файлов (прогоните prepare-media для точного seek)`,
      });
    }

    if (demoMode) {
      issues.push({
        severity: 'warn',
        scope: 'audio',
        message: `Саундчек включён. Подключено ${songsWithFiles} из ${checkedShow.songs.length} песен. Перед шоу выключите саундчек и повторите проверку.`,
      });
    }

    const hasErrors = issues.some((i) => i.severity === 'error');
    const report: PreflightReport = {
      checkedAt: new Date().toLocaleTimeString('ru-RU'),
      ok: !demoMode && !hasErrors,
      demoMode,
      songsChecked: checkedShow.songs.length,
      songsWithFiles,
      songsWithValidCue,
      songsCbrVerified,
      seekChecksPassed,
      seekChecksTotal,
      backgroundReady: bgReady,
      jinglesReady,
      outputDeviceLabel: deckStatus.outputDeviceLabel,
      issues,
    };

    setPreflightReport(report);
    setRunning(false);
  };

  useEffect(() => {
    void runChecks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Предполётная проверка Preflight"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      {/* Authentic M3 Basic Dialog (rounded-[28px], Surface Container High) */}
      <div className="w-full max-w-2xl bg-[var(--md-sys-color-surface-container-high)] rounded-[28px] overflow-hidden flex flex-col max-h-[86vh] shadow-2xl">
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-[var(--md-sys-color-outline-variant)]/40">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display text-lg font-bold text-[var(--md-sys-color-on-surface)]">
              Preflight — проверка перед шоу
            </h2>
            {preflightReport && (
              <span className="font-mono-tabular text-xs text-[var(--md-sys-color-on-surface-variant)]">
                · {preflightReport.checkedAt}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть Preflight"
            className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] m3-transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="m3-scroll p-6 overflow-y-auto space-y-4">
          {preflightReport && (
            <>
              <div
                data-testid="preflight-status-banner"
                className={`flex items-center justify-between gap-3 p-4 rounded-2xl ${
                  preflightReport.ok
                    ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                    : 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
                }`}
              >
                <div className="flex items-center gap-3">
                  {preflightReport.ok ? (
                    <CheckCircle2 className="w-5 h-5 text-[var(--md-sys-color-primary)] shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 text-[var(--md-sys-color-error)] shrink-0" />
                  )}
                  <div>
                    <div className="font-display text-sm font-bold">
                    {preflightReport.ok
                      ? 'Готово к запуску'
                      : preflightReport.demoMode ? 'Саундчек — готовность к шоу не подтверждена' : 'Обнаружены проблемы перед шоу'}
                    </div>
                    <div className="text-xs opacity-85 mt-0.5">
                      Выход: {preflightReport.outputDeviceLabel} · Лимитер:{' '}
                      {deckStatus.limiterMode === 'worklet' ? 'AudioWorklet Lookahead (4 мс)' : 'DynamicsCompressor'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void runChecks()}
                  disabled={running}
                  className="h-8 flex items-center gap-1.5 px-3.5 rounded-full bg-[var(--md-sys-color-surface-container-lowest)]/45 hover:bg-[var(--md-sys-color-surface-container-lowest)]/70 text-current text-xs font-semibold m3-transition cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${running ? 'animate-spin' : ''}`} />
                  <span>Повторить</span>
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2.5 text-xs">
                {[
                  { label: 'Файлы песен', value: `${preflightReport.songsWithFiles} / ${preflightReport.songsChecked}` },
                  { label: 'Валидные cue', value: `${preflightReport.songsWithValidCue} / ${preflightReport.songsChecked}` },
                  { label: 'Фон / Перебивки', value: `${preflightReport.backgroundReady} / ${preflightReport.jinglesReady}` },
                  { label: 'Seek ≤ 0.3 с', value: `${preflightReport.seekChecksPassed} / ${preflightReport.seekChecksTotal}` },
                ].map((stat) => (
                  <div key={stat.label} className="bg-[var(--md-sys-color-surface-container)] rounded-2xl p-3.5">
                    <div className="text-[var(--md-sys-color-on-surface-variant)]">{stat.label}</div>
                    <div className="mt-1 font-mono-tabular text-lg font-bold text-[var(--md-sys-color-on-surface)]">
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              {preflightReport.issues.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[var(--md-sys-color-on-surface)]">
                    Замечания и ошибки ({preflightReport.issues.length})
                  </div>
                  <div className="m3-scroll max-h-48 overflow-y-auto bg-[var(--md-sys-color-surface-container-lowest)] rounded-2xl divide-y divide-[var(--md-sys-color-outline-variant)]/25">
                    {preflightReport.issues.map((issue, i) => (
                      <div key={i} className="flex items-start gap-2.5 px-3.5 py-2.5 text-xs">
                        {issue.severity === 'error' ? (
                          <XCircle className="w-4 h-4 text-[var(--md-sys-color-error)] shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-[var(--md-sys-color-tertiary)] shrink-0 mt-0.5" />
                        )}
                        <div className="text-[var(--md-sys-color-on-surface)]">
                          {issue.item && (
                            <span className="font-mono-tabular font-semibold mr-1.5">{issue.item}</span>
                          )}
                          <span>{issue.message}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="bg-[var(--md-sys-color-surface-container)] rounded-2xl p-4 text-xs text-[var(--md-sys-color-on-surface-variant)] space-y-1.5">
                <div className="font-display font-semibold text-[var(--md-sys-color-on-surface)]">
                  Чек-лист в день мероприятия
                </div>
                <div>• Звук на зал только по проводу (не Bluetooth), режим «Не беспокоить», сон ноутбука запрещён.</div>
                <div>• После подключения HDMI проверьте выбранное устройство вывода в верхней полосе пульта.</div>
                <div>• Выборочно проверьте на слух 10 случайных песен (попадание в секунду старта ≤ 0.5 с).</div>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end px-6 py-4 border-t border-[var(--md-sys-color-outline-variant)]/40">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 rounded-full bg-[var(--md-sys-color-primary)] hover:brightness-105 text-[var(--md-sys-color-on-primary)] text-xs font-bold m3-transition cursor-pointer"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
}

export function MdImportModal({ onClose }: { onClose: () => void }) {
  const { applyPersistedShow, showToast } = useShowStore();
  const [markdown, setMarkdown] = useState(
    `# Пример списка песен\n1. Queen — Bohemian Rhapsody 1:04\n2. Кино — Группа крови 38\n47. Кино — Перемен! 51.5`,
  );
  const [overwriteCues, setOverwriteCues] = useState(true);
  const [importing, setImporting] = useState(false);
  const [report, setReport] = useState<{ updatedCount: number; report: MdParseReport } | null>(null);

  const handleFileUpload = async (file: File) => {
    const text = await file.text();
    setMarkdown(text);
  };

  const handleImport = async () => {
    setImporting(true);
    try {
      const res = await fetch('/api/import-md', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markdown, overwriteCues }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        showToast('error', err.error ?? 'Ошибка импорта MD');
        setImporting(false);
        return;
      }
      const data = (await res.json()) as {
        updatedCount: number;
        report: MdParseReport;
        show: ShowConfig;
      };
      // Server already persisted show.json + backup in /api/import-md; sync locally without double-write
      applyPersistedShow(data.show);
      setReport({ updatedCount: data.updatedCount, report: data.report });
      showToast('success', `Импортировано ${data.updatedCount} песен из MD.`);
    } catch {
      showToast('error', 'Ошибка соединения с сервером при импорте MD.');
    }
    setImporting(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Импорт песен и секунд старта из MD-файла"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-[var(--md-sys-color-surface-container-high)] rounded-[28px] overflow-hidden flex flex-col max-h-[86vh] shadow-2xl">
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-[var(--md-sys-color-outline-variant)]/40">
          <div className="flex items-center gap-2.5">
            <FileText className="w-4 h-4 text-[var(--md-sys-color-primary)]" />
            <h2 className="font-display text-lg font-bold text-[var(--md-sys-color-on-surface)]">
              Импорт песен и cue из MD
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть импорт MD"
            className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] m3-transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="m3-scroll p-6 overflow-y-auto space-y-4">
          <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
            Поддерживаются форматы <code className="font-mono-tabular text-[var(--md-sys-color-on-surface)]">72</code>,{' '}
            <code className="font-mono-tabular text-[var(--md-sys-color-on-surface)]">72.5</code>,{' '}
            <code className="font-mono-tabular text-[var(--md-sys-color-on-surface)]">1:12</code> в конце строки (списки, таблицы и нумерация).
            Ни одна строка не пропускается молча — всё нераспознанное попадёт в отчёт.
          </p>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-[var(--md-sys-color-on-surface)]">
              <M3Switch
                checked={overwriteCues}
                onChange={setOverwriteCues}
                ariaLabel="Перезаписать существующие cue"
              />
              <span>Перезаписать существующие cue</span>
            </div>

            <label className="h-8 flex items-center px-3.5 rounded-full bg-[var(--md-sys-color-secondary-container)] hover:brightness-110 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)] m3-transition cursor-pointer">
              Загрузить .md файл
              <input
                type="file"
                accept=".md,.txt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileUpload(file);
                }}
              />
            </label>
          </div>

          <label htmlFor="md-import-textarea" className="sr-only">
            Текст MD-файла со списком песен
          </label>
          <textarea
            id="md-import-textarea"
            rows={8}
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
            className="w-full p-3.5 rounded-2xl bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)] font-mono-tabular text-xs text-[var(--md-sys-color-on-surface)] focus:outline-none focus:border-[var(--md-sys-color-primary)] focus:ring-1 focus:ring-[var(--md-sys-color-primary)]"
          />

          {report && (
            <div
              data-testid="md-import-report"
              className="bg-[var(--md-sys-color-surface-container)] rounded-2xl p-3.5 space-y-2 text-xs"
            >
              <div className="flex items-center gap-3 text-[var(--md-sys-color-on-surface)] font-medium">
                <span className="text-[var(--md-sys-color-primary)]">Распознано и обновлено: {report.updatedCount}</span>
                <span>·</span>
                <span
                  className={
                    report.report.unparsed.length > 0
                      ? 'text-[var(--md-sys-color-tertiary)]'
                      : 'text-[var(--md-sys-color-on-surface-variant)]'
                  }
                >
                  Нераспознанных строк: {report.report.unparsed.length}
                </span>
                {report.report.duplicates.length > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-[var(--md-sys-color-tertiary)]">
                      Дубликаты номеров: {report.report.duplicates.join(', ')}
                    </span>
                  </>
                )}
              </div>

              {report.report.unparsed.length > 0 && (
                <div className="m3-scroll max-h-32 overflow-y-auto divide-y divide-[var(--md-sys-color-outline-variant)]/30 border-t border-[var(--md-sys-color-outline-variant)]/30 pt-1">
                  {report.report.unparsed.map((u) => (
                    <div key={u.lineNumber} className="py-1 text-[var(--md-sys-color-tertiary)]">
                      Строка {u.lineNumber}: {u.reason} —{' '}
                      <span className="text-[var(--md-sys-color-on-surface-variant)]">{u.raw}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-[var(--md-sys-color-outline-variant)]/40">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-full hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-primary)] text-xs font-semibold m3-transition cursor-pointer"
          >
            Закрыть
          </button>
          <button
            type="button"
            onClick={() => void handleImport()}
            disabled={importing}
            className="h-9 flex items-center gap-1.5 px-5 rounded-full bg-[var(--md-sys-color-primary)] hover:brightness-105 text-[var(--md-sys-color-on-primary)] text-xs font-bold m3-transition cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{importing ? 'Импорт...' : 'Разобрать и применить'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const { show, saveShowConfig, showToast } = useShowStore();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [draft, setDraft] = useState<ShowConfig>(() => JSON.parse(JSON.stringify(show)) as ShowConfig);
  const [devices, setDevices] = useState<AudioOutputDeviceInfo[]>([]);
  const [sinkSupported, setSinkSupported] = useState(false);
  const [needsMicPerm, setNeedsMicPerm] = useState(false);
  const [mediaInventory, setMediaInventory] = useState<{ background: string[]; jingles: string[] }>({
    background: [],
    jingles: [],
  });

  const loadDevices = async (requestMic: boolean) => {
    const res = await audioEngine.listOutputDevices(requestMic);
    setDevices(res.devices);
    setSinkSupported(res.supported);
    setNeedsMicPerm(res.needsPermission);
  };

  useEffect(() => {
    void loadDevices(false);
    void fetch('/api/media-inventory')
      .then((res) => (res.ok ? (res.json() as Promise<{ background: string[]; jingles: string[] }>) : null))
      .then((inv) => {
        if (inv) {
          setMediaInventory({
            background: Array.isArray(inv.background) ? inv.background : [],
            jingles: Array.isArray(inv.jingles) ? inv.jingles : [],
          });
        }
      })
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setSaveError(false);
    if (!(await saveShowConfig(draft))) {
      setSaveError(true);
      setSaving(false);
      return;
    }
    const selectedMain = devices.find((d) => d.deviceId === draft.behavior.outputDeviceId);
    if (draft.behavior.outputDeviceId !== show.behavior.outputDeviceId &&
        !(await audioEngine.setOutputDevice(draft.behavior.outputDeviceId, selectedMain?.label))) {
      showToast('warn', 'Настройки сохранены. Выбранный выход на зал недоступен.');
    } else {
      showToast('success', 'Настройки сохранены в show.json (создан бэкап).');
    }
    onClose();
  };

  const updateTiming = (key: keyof ShowConfig['timings'], val: number) => {
    setDraft((prev) => ({
      ...prev,
      timings: { ...prev.timings, [key]: Number.isFinite(val) ? val : prev.timings[key] },
    }));
  };

  const fieldClass =
    'w-full px-3 py-2 rounded-xl bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)] text-[var(--md-sys-color-on-surface)] focus:outline-none focus:border-[var(--md-sys-color-primary)]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Настройки аудио, фейдов и перебивок"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-3xl bg-[var(--md-sys-color-surface-container-high)] rounded-[28px] overflow-hidden flex flex-col max-h-[88vh] shadow-2xl">
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-[var(--md-sys-color-outline-variant)]/40">
          <h2 className="font-display text-lg font-bold text-[var(--md-sys-color-on-surface)]">
            Настройки пульта и таймингов
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройки"
            className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] m3-transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="m3-scroll p-6 overflow-y-auto space-y-5 text-xs">
          {/* Audio Output Devices */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
                Устройства вывода (Chrome/Edge 110+)
              </h3>
              {sinkSupported && needsMicPerm && (
                <button
                  type="button"
                  onClick={() => void loadDevices(true)}
                  className="h-8 flex items-center gap-1.5 px-3 rounded-full bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)] font-medium m3-transition cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Показать названия устройств</span>
                </button>
              )}
            </div>
            <p className="text-[var(--md-sys-color-on-surface-variant)]">
              По умолчанию звук идёт на системное устройство. Чтобы увидеть названия выходов в списке, Chrome требует
              разовое разрешение микрофона (запись не ведётся).
            </p>
            {sinkSupported ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="select-pa-output" className="block text-[var(--md-sys-color-on-surface-variant)] mb-1">
                    Основной выход на зал (PA)
                  </label>
                  <select
                    id="select-pa-output"
                    value={draft.behavior.outputDeviceId}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        behavior: { ...prev.behavior, outputDeviceId: e.target.value },
                      }))
                    }
                    className={fieldClass}
                  >
                    <option value="">Системный выход по умолчанию</option>
                    {devices.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="select-pfl-output" className="block text-[var(--md-sys-color-on-surface-variant)] mb-1">
                    Наушники для предпрослушки (PFL)
                  </label>
                  <select
                    id="select-pfl-output"
                    value={draft.behavior.pflDeviceId}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        behavior: { ...prev.behavior, pflDeviceId: e.target.value },
                      }))
                    }
                    className={fieldClass}
                  >
                    <option value="">Выберите отдельный выход для PFL</option>
                    {devices.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface-variant)]">
                Выбор устройства вывода (`AudioContext.setSinkId`) в этом браузере недоступен — используется системный
                выход ОС.
              </div>
            )}
          </div>

          {/* Behavior Switches (Authentic M3 Switches) */}
          <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[var(--md-sys-color-outline-variant)]/40">
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--md-sys-color-surface-container)]">
              <div>
                <div className="text-[var(--md-sys-color-on-surface)] font-medium">Режим саундчека (демо-синтез)</div>
                <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                  Играет тестовые сигналы, если MP3 ещё не загружены
                </div>
              </div>
              <M3Switch
                checked={draft.behavior.demoSoundcheckMode}
                ariaLabel="Режим саундчека"
                onChange={(checked) =>
                  setDraft((p) => ({ ...p, behavior: { ...p.behavior, demoSoundcheckMode: checked } }))
                }
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--md-sys-color-surface-container)]">
              <div>
                <div className="text-[var(--md-sys-color-on-surface)] font-medium">Фон в режиме «радио»</div>
                <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                  Без паузы: крутится беззвучно (по умолч. — пауза)
                </div>
              </div>
              <M3Switch
                checked={draft.behavior.bgPauseMode === 'radio'}
                ariaLabel="Фон в режиме радио"
                onChange={(checked) =>
                  setDraft((p) => ({
                    ...p,
                    behavior: { ...p.behavior, bgPauseMode: checked ? 'radio' : 'pause' },
                  }))
                }
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--md-sys-color-surface-container)]">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[var(--md-sys-color-on-surface)] font-medium">
                  <span>Автостоп песни</span>
                  <label htmlFor="setting-autostop-sec" className="sr-only">
                    Порог автостопа песни в секундах
                  </label>
                  <input
                    id="setting-autostop-sec"
                    data-testid="setting-autostop-sec"
                    type="number"
                    min={5}
                    max={300}
                    step={5}
                    value={draft.behavior.autoStopSec}
                    onChange={(e) => {
                      const val = Math.max(5, Math.min(300, Number(e.target.value) || 45));
                      setDraft((p) => ({ ...p, behavior: { ...p.behavior, autoStopSec: val } }));
                    }}
                    className="w-14 px-2 py-0.5 rounded-lg bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)] font-mono-tabular text-xs text-center text-[var(--md-sys-color-on-surface)]"
                  />
                  <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">с</span>
                </div>
                <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                  По умолчанию выключен — таймер только подсвечивается
                </div>
              </div>
              <M3Switch
                checked={draft.behavior.autoStopEnabled}
                ariaLabel="Автостоп песни по таймеру"
                onChange={(checked) =>
                  setDraft((p) => ({ ...p, behavior: { ...p.behavior, autoStopEnabled: checked } }))
                }
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--md-sys-color-surface-container)]">
              <div>
                <div className="text-[var(--md-sys-color-on-surface)] font-medium">Служебный оверлей задержки</div>
                <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                  Показывает замер Enter→звук (мс) и лимитер
                </div>
              </div>
              <M3Switch
                checked={draft.behavior.showDiagnosticsOverlay}
                ariaLabel="Служебный оверлей задержки"
                onChange={(checked) =>
                  setDraft((p) => ({
                    ...p,
                    behavior: { ...p.behavior, showDiagnosticsOverlay: checked },
                  }))
                }
              />
            </div>
          </div>

          {/* Fade Timings */}
          <div className="pt-4 border-t border-[var(--md-sys-color-outline-variant)]/40 space-y-2.5">
            <h3 className="font-display text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
              Тайминги фейдов (секунды и дБ)
            </h3>
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  ['bgFadeOutSec', 'Уход фона (с)'],
                  ['songStartDelaySec', 'Задержка старта песни (с)'],
                  ['songFadeInSec', 'Fade-in песни (с)'],
                  ['songCrossfadeSec', 'Кроссфейд песня→песня (с)'],
                  ['songFadeOutSec', 'Стоп песни fade-out (с)'],
                  ['bgReturnDelaySec', 'Пауза перед возвратом фона (с)'],
                  ['bgFadeInSec', 'Возврат фона fade-in (с)'],
                  ['bgCrossfadeSec', 'Кроссфейд фона (с)'],
                  ['panicFadeSec', 'Panic fade (с)'],
                  ['duckLevelDb', 'Приглушение duck (дБ)'],
                  ['duckAttackSec', 'Атака duck (с)'],
                  ['duckReleaseSec', 'Возврат duck (с)'],
                ] as Array<[keyof ShowConfig['timings'], string]>
              ).map(([key, label]) => (
                <div key={key}>
                  <label htmlFor={`timing-${key}`} className="block text-[var(--md-sys-color-on-surface-variant)] mb-1">
                    {label}
                  </label>
                  <input
                    id={`timing-${key}`}
                    type="number"
                    step={key === 'duckLevelDb' ? 1 : 0.1}
                    value={draft.timings[key]}
                    onChange={(e) => updateTiming(key, Number(e.target.value))}
                    className={`${fieldClass} py-1.5 font-mono-tabular`}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Jingle Modes + File Assignment */}
          <div className="pt-4 border-t border-[var(--md-sys-color-outline-variant)]/40 space-y-2">
            <h3 className="font-display text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
              Перебивки (F1–F8)
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {draft.jingles.map((j, idx) => (
                <div
                  key={j.id}
                  className="flex flex-col gap-1.5 bg-[var(--md-sys-color-surface-container)] rounded-xl px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular font-bold text-[var(--md-sys-color-tertiary)] w-6">{j.key}</span>
                    <input
                      type="text"
                      aria-label={`Название перебивки ${j.key}`}
                      value={j.label}
                      onChange={(e) => {
                        const next = [...draft.jingles];
                        next[idx] = { ...j, label: e.target.value };
                        setDraft((p) => ({ ...p, jingles: next }));
                      }}
                      className="flex-1 min-w-0 bg-transparent text-[var(--md-sys-color-on-surface)] focus:outline-none"
                    />
                    <select
                      aria-label={`Режим перебивки ${j.key}`}
                      value={j.mode}
                      onChange={(e) => {
                        const next = [...draft.jingles];
                        next[idx] = { ...j, mode: e.target.value as JingleMode };
                        setDraft((p) => ({ ...p, jingles: next }));
                      }}
                      className="bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)] rounded-lg px-2 py-1 text-[11px] text-[var(--md-sys-color-on-surface)]"
                    >
                      <option value="duck">duck</option>
                      <option value="solo">solo</option>
                      <option value="cut">cut</option>
                    </select>
                  </div>
                  {mediaInventory.jingles.length > 0 && (
                    <select
                      aria-label={`Файл перебивки ${j.key}`}
                      value={j.file ?? ''}
                      onChange={(e) => {
                        const next = [...draft.jingles];
                        next[idx] = { ...j, file: e.target.value || null };
                        setDraft((p) => ({ ...p, jingles: next }));
                      }}
                      className="w-full bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)]/70 rounded-lg px-2 py-1 text-[11px] text-[var(--md-sys-color-on-surface-variant)]"
                    >
                      <option value="">Без файла (демо-сигнал)</option>
                      {mediaInventory.jingles.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ))}
            </div>
          </div>

          {mediaInventory.background.length > 0 && (
            <div className="pt-4 border-t border-[var(--md-sys-color-outline-variant)]/40 space-y-2">
              <h3 className="font-display text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
                Фоновый плейлист (media/background)
              </h3>
              <div className="space-y-1.5">
                {draft.background.map((bg, idx) => (
                  <div
                    key={bg.id}
                    className="flex items-center gap-2 bg-[var(--md-sys-color-surface-container)] rounded-xl px-3 py-2"
                  >
                    <input
                      type="text"
                      aria-label={`Название фона ${idx + 1}`}
                      value={bg.title}
                      onChange={(e) => {
                        const next = [...draft.background];
                        next[idx] = { ...bg, title: e.target.value };
                        setDraft((p) => ({ ...p, background: next }));
                      }}
                      className="flex-1 min-w-0 bg-transparent text-[var(--md-sys-color-on-surface)] focus:outline-none"
                    />
                    <select
                      aria-label={`Файл фона ${idx + 1}`}
                      value={bg.file ?? ''}
                      onChange={(e) => {
                        const next = [...draft.background];
                        next[idx] = { ...bg, file: e.target.value || null };
                        setDraft((p) => ({ ...p, background: next }));
                      }}
                      className="w-48 bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)] rounded-lg px-2 py-1 text-[11px] text-[var(--md-sys-color-on-surface)]"
                    >
                      <option value="">Без файла (демо-фон)</option>
                      {mediaInventory.background.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-[var(--md-sys-color-outline-variant)]/40">
          {saveError && <p role="alert" className="mr-auto text-xs text-[var(--md-sys-color-error)]">Настройки не сохранены. Повторите сохранение.</p>}
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-9 px-4 rounded-full hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-primary)] text-xs font-semibold m3-transition cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="h-9 flex items-center gap-1.5 px-5 rounded-full bg-[var(--md-sys-color-primary)] hover:brightness-105 text-[var(--md-sys-color-on-primary)] text-xs font-bold m3-transition cursor-pointer disabled:opacity-45"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Сохранение…' : 'Сохранить настройки'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
