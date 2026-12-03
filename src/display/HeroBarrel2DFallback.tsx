import { clampBarrelNumber } from './previewState';

/**
 * Handcrafted 2D SVG wooden+brass Russian lotto barrel fallback when WebGL2 is unavailable,
 * WebGL context is permanently lost, or while the lazy Three.js chunk finishes loading.
 * Zero Three.js imports and zero external assets.
 */
export function HeroBarrel2DFallback({ barrelNumber }: { barrelNumber: number }) {
  const safeNumber = clampBarrelNumber(barrelNumber);
  const text = String(safeNumber);
  const fontSize = safeNumber < 10 ? 74 : text === '88' || text === '80' || text === '90' ? 58 : 62;

  return (
    <svg
      viewBox="0 0 260 280"
      role="img"
      aria-label={`Деревянный бочонок номер ${safeNumber}`}
      className="h-full w-full block select-none"
    >
      <defs>
        <radialGradient id="ny-barrel-shadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#1B2820" stopOpacity="0.46" />
          <stop offset="60%" stopColor="#263024" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#263024" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ny-barrel-wood" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#8E5828" />
          <stop offset="22%" stopColor="#BC8248" />
          <stop offset="48%" stopColor="#CF995E" />
          <stop offset="76%" stopColor="#A96E38" />
          <stop offset="100%" stopColor="#7C4B1F" />
        </linearGradient>
        <linearGradient id="ny-barrel-brass" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#9B6E22" />
          <stop offset="28%" stopColor="#F0CF7B" />
          <stop offset="56%" stopColor="#CFA042" />
          <stop offset="82%" stopColor="#F5DC93" />
          <stop offset="100%" stopColor="#8E631D" />
        </linearGradient>
        <radialGradient id="ny-barrel-face" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#FFFBF2" />
          <stop offset="70%" stopColor="#F4E7CE" />
          <stop offset="100%" stopColor="#DFCAA4" />
        </radialGradient>
      </defs>

      {/* Grounded contact shadow */}
      <ellipse cx="130" cy="252" rx="78" ry="16" fill="url(#ny-barrel-shadow)" />

      {/* Turned wooden barrel silhouette */}
      <path
        d="M 68 48 C 46 92, 46 184, 68 228 C 86 244, 174 244, 192 228 C 214 184, 214 92, 192 48 C 174 32, 86 32, 68 48 Z"
        fill="url(#ny-barrel-wood)"
        stroke="#7D5025"
        strokeWidth="2"
      />

      {/* Recessed cream top cap */}
      <ellipse cx="130" cy="48" rx="56" ry="18" fill="#F2E4C8" stroke="#B6842C" strokeWidth="3" />
      <ellipse cx="130" cy="48" rx="45" ry="13" fill="none" stroke="#153B2E" strokeOpacity="0.24" strokeWidth="1.5" />

      {/* Carved lathe grooves */}
      <path d="M 62 72 Q 130 90 198 72" fill="none" stroke="#7A4C22" strokeWidth="2.5" strokeOpacity="0.55" />
      <path d="M 62 206 Q 130 224 198 206" fill="none" stroke="#7A4C22" strokeWidth="2.5" strokeOpacity="0.55" />

      {/* Upper & lower brushed brass hoops */}
      <path
        d="M 55 82 Q 130 100 205 82 L 207 98 Q 130 116 53 98 Z"
        fill="url(#ny-barrel-brass)"
        stroke="#865D1B"
        strokeWidth="1.4"
      />
      <path
        d="M 53 184 Q 130 202 207 184 L 205 200 Q 130 218 55 200 Z"
        fill="url(#ny-barrel-brass)"
        stroke="#865D1B"
        strokeWidth="1.4"
      />

      {/* Front brass bezel + warm ivory medallion */}
      <circle cx="130" cy="144" r="56" fill="url(#ny-barrel-brass)" stroke="#855C19" strokeWidth="2" />
      <circle cx="130" cy="144" r="49" fill="url(#ny-barrel-face)" stroke="#B8862D" strokeWidth="2.5" />
      <circle cx="130" cy="144" r="43" fill="none" stroke="#153B2E" strokeOpacity="0.22" strokeWidth="1.4" />

      {/* Razor-sharp numeral */}
      <text
        x="130"
        y="148"
        textAnchor="middle"
        dominantBaseline="central"
        fill="#123328"
        fontFamily="'Manrope', 'Golos Text', sans-serif"
        fontWeight="800"
        fontSize={fontSize}
      >
        {text}
      </text>
    </svg>
  );
}
