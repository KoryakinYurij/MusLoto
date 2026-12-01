import { useEffect, useState } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import type { ShowConfig } from '../types/show';
import { formatSeconds } from '../utils/mdParser';

export function PrintCheatSheetPage() {
  const [show, setShow] = useState<ShowConfig | null>(null);

  useEffect(() => {
    void fetch('/api/show')
      .then((res) => (res.ok ? (res.json() as Promise<ShowConfig>) : null))
      .then((data) => {
        if (data) setShow(data);
      })
      .catch(() => {});
  }, []);

  if (!show) {
    return (
      <div className="min-h-screen bg-white text-slate-900 p-8 text-sm">
        Загрузка шпаргалки на 90 песен...
      </div>
    );
  }

  const leftHalf = show.songs.slice(0, 45);
  const rightHalf = show.songs.slice(45, 90);

  return (
    <div className="min-h-screen bg-white text-slate-900 p-6 max-w-[210mm] mx-auto">
      <div className="no-print flex items-center justify-between mb-6 pb-3 border-b border-slate-200">
        <a
          href="/console"
          className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Назад в пульт</span>
        </a>
        <button
          type="button"
          onClick={() => window.print()}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>Печать на A4</span>
        </button>
      </div>

      <header className="flex items-baseline justify-between mb-3 pb-1.5 border-b-2 border-slate-900">
        <h1 className="font-display text-lg font-bold">
          Музыкальное лото — резервная шпаргалка диджея (1–90)
        </h1>
        <span className="font-mono-tabular text-xs text-slate-500">
          Обновлено: {new Date(show.updatedAt).toLocaleDateString('ru-RU')}
        </span>
      </header>

      <div className="grid grid-cols-2 gap-4 text-[10px] leading-snug">
        {[leftHalf, rightHalf].map((col, idx) => (
          <table key={idx} className="w-full border-collapse">
            <thead>
              <tr className="border-b border-slate-400 text-left text-slate-600">
                <th className="py-0.5 pr-1.5 w-6">№</th>
                <th className="py-0.5 pr-1.5">Песня</th>
                <th className="py-0.5 text-right w-11">Старт</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {col.map((song) => (
                <tr key={song.n}>
                  <td className="py-0.5 pr-1.5 font-mono-tabular font-bold">{song.n}</td>
                  <td className="py-0.5 pr-1.5 truncate max-w-[68mm]">
                    {song.artist ? `${song.artist} — ${song.title}` : song.title}
                  </td>
                  <td className="py-0.5 text-right font-mono-tabular font-semibold">
                    {formatSeconds(song.cue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </div>
  );
}
