import { Activity, Minus, Plus, RotateCcw, Shuffle, SunMedium, X } from 'lucide-react';
import { clampBarrelNumber } from './previewState';
import type { DisplayPreviewScene, DisplayPreviewState } from './types';

interface DisplayPreviewBarProps {
  preview: DisplayPreviewState;
  brightness: number;
  embedded?: boolean;
  onSceneChange: (scene: DisplayPreviewScene) => void;
  onBarrelChange: (barrelNumber: number) => void;
  onMarkRandom12: () => void;
  onResetPreview: () => void;
  onToggleSimulateEq: () => void;
  onBrightnessChange: (nextBrightness: number) => void;
  onClose: () => void;
}

const SCENE_OPTIONS: ReadonlyArray<{ id: DisplayPreviewScene; label: string }> = [
  { id: 'grid', label: 'Сетка (фон)' },
  { id: 'song-lyrics', label: 'Песня + текст' },
  { id: 'song-plain', label: 'Песня без текста' },
];

/**
 * Discreet Display Preview & Projector Calibration Toolbar.
 * Hidden by default in live projector mode; opens ONLY via `?preview=1` or `Shift+P`.
 * Operates strictly on local preview state — never mutates server `data/game-state.json`.
 */
export function DisplayPreviewBar({
  preview,
  brightness,
  embedded = false,
  onSceneChange,
  onBarrelChange,
  onMarkRandom12,
  onResetPreview,
  onToggleSimulateEq,
  onBrightnessChange,
  onClose,
}: DisplayPreviewBarProps) {
  const brightnessPercent = Math.round(brightness * 100);

  return (
    <aside
      data-testid="display-preview-bar"
      aria-label="Панель предпросмотра табло"
      className={`${
        embedded ? 'absolute' : 'fixed'
      } top-3 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100%-1.5rem)] rounded-xl border border-[#DFB459]/45 bg-[#132921]/95 px-3 py-2 text-[#FAF4E8] shadow-xl`}
    >
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs">
        {/* Scene Switcher */}
        <div
          role="group"
          aria-label="Режим сцены предпросмотра"
          className="flex items-center gap-1 rounded-lg bg-[#0C1D17] p-0.5 border border-[#DFB459]/20"
        >
          {SCENE_OPTIONS.map((opt) => {
            const active = preview.scene === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSceneChange(opt.id)}
                className={`px-2.5 py-1.5 rounded-md font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#D4A442] text-[#14231C] font-semibold'
                    : 'text-[#E7DFCF] hover:bg-[#1B3A2F]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Barrel 1..90 Picker */}
        <div className="flex items-center gap-1">
          <span className="text-[#C8C0B0] whitespace-nowrap shrink-0">Бочонок:</span>
          <button
            type="button"
            aria-label="Предыдущий бочонок"
            onClick={() =>
              onBarrelChange(preview.barrelNumber <= 1 ? 90 : preview.barrelNumber - 1)
            }
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#DFB459]/30 bg-[#1B3A2F] text-[#FAF4E8] hover:bg-[#244B3D] transition-colors cursor-pointer shrink-0"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            type="number"
            min={1}
            max={90}
            value={preview.barrelNumber}
            aria-label="Номер тестового бочонка"
            onChange={(e) => {
              const parsed = Number.parseInt(e.target.value, 10);
              if (Number.isFinite(parsed)) {
                onBarrelChange(clampBarrelNumber(parsed));
              }
            }}
            className="font-mono-tabular h-7 w-13 rounded-md border border-[#DFB459]/35 bg-[#0C1D17] px-1.5 text-center text-xs font-bold text-[#FAF4E8] focus:outline-none focus:ring-2 focus:ring-[#DFB459]"
          />
          <button
            type="button"
            aria-label="Следующий бочонок"
            onClick={() =>
              onBarrelChange(preview.barrelNumber >= 90 ? 1 : preview.barrelNumber + 1)
            }
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#DFB459]/30 bg-[#1B3A2F] text-[#FAF4E8] hover:bg-[#244B3D] transition-colors cursor-pointer shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Quick 12 Random & Reset */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onMarkRandom12}
            className="flex items-center gap-1.5 rounded-md border border-[#DFB459]/35 bg-[#1B3A2F] px-2.5 py-1.5 font-medium text-[#FAF4E8] hover:bg-[#244B3D] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Shuffle className="h-3.5 w-3.5 text-[#DFB459]" />
            <span>Отметить 12 случайных</span>
          </button>
          <button
            type="button"
            onClick={onResetPreview}
            className="flex items-center gap-1.5 rounded-md border border-[#DFB459]/25 bg-[#0C1D17] px-2.5 py-1.5 font-medium text-[#E7DFCF] hover:bg-[#1B3A2F] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#C8C0B0]" />
            <span>Сбросить тест</span>
          </button>
        </div>

        {/* Simulated EQ Toggle */}
        <button
          type="button"
          aria-pressed={preview.simulateEq}
          aria-label="Симуляция EQ"
          onClick={onToggleSimulateEq}
          className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            preview.simulateEq
              ? 'border-[#DFB459]/70 bg-[#D4A442]/20 text-[#F5D68A]'
              : 'border-[#DFB459]/25 bg-[#0C1D17] text-[#B7B0A2] hover:bg-[#1B3A2F]'
          }`}
        >
          <Activity className="h-3.5 w-3.5" />
          <span>{preview.simulateEq ? 'EQ: Вкл' : 'EQ: Выкл'}</span>
        </button>

        {/* Projector Brightness Calibration (80%–105%, persisted in localStorage) */}
        <div className="flex items-center gap-2 rounded-md border border-[#DFB459]/20 bg-[#0C1D17] px-2.5 py-1">
          <SunMedium className="h-3.5 w-3.5 text-[#DFB459] shrink-0" />
          <label
            htmlFor="display-projector-brightness"
            className="text-[#C8C0B0] whitespace-nowrap shrink-0"
          >
            Яркость
          </label>
          <input
            id="display-projector-brightness"
            type="range"
            min={80}
            max={105}
            step={1}
            value={brightnessPercent}
            aria-label="Яркость проектора"
            onChange={(e) => {
              const pct = Number.parseInt(e.target.value, 10);
              if (Number.isFinite(pct)) {
                onBrightnessChange(pct / 100);
              }
            }}
            className="w-20 accent-[#D4A442] cursor-pointer"
          />
          <span className="font-mono-tabular w-9 text-right font-semibold text-[#FAF4E8]">
            {brightnessPercent}%
          </span>
        </div>

        {/* Close Preview */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть предпросмотр (Shift+P)"
          title="Закрыть предпросмотр (Shift+P)"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#DFB459]/25 bg-[#0C1D17] text-[#E7DFCF] hover:bg-[#8C2634] hover:border-[#8C2634] transition-colors cursor-pointer shrink-0"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
}
