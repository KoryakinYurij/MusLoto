interface FestiveOrnamentsSvgProps {
  brightness: number;
  embedded?: boolean;
}

/**
 * Handcrafted inline SVG holiday ornaments hanging delicately in the upper outer safe margins.
 * - Strictly confined to outer <8.5% horizontal gutters so they never overlap the header or 1–90 board.
 * - Gentle CSS transform-only sway respects `prefers-reduced-motion`.
 */
export function FestiveOrnamentsSvg({
  brightness,
  embedded = false,
}: FestiveOrnamentsSvgProps) {
  const filterStyle = {
    filter: `brightness(var(--display-projector-brightness, ${brightness}))`,
  };

  return (
    <div
      aria-hidden="true"
      style={filterStyle}
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none"
    >
      {/* Upper-Left Hanging Gold & Cranberry Ornaments (confined strictly inside outer left margin) */}
      <svg
        data-testid="festive-ornaments-left"
        viewBox="0 0 120 280"
        fill="none"
        className={`absolute top-0 ${
          embedded ? 'left-[0.6%] w-[6.6%]' : 'left-[1%] w-[7.8%]'
        } max-w-[140px] h-auto`}
      >
        <defs>
          <radialGradient id="ny-gold-bauble-l" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FFF5D6" />
            <stop offset="32%" stopColor="#E6BD63" />
            <stop offset="72%" stopColor="#B98222" />
            <stop offset="100%" stopColor="#724B0F" />
          </radialGradient>
          <radialGradient id="ny-cranberry-bauble-l" cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#CC5A69" />
            <stop offset="36%" stopColor="#8C2634" />
            <stop offset="82%" stopColor="#5D1620" />
            <stop offset="100%" stopColor="#3C0C13" />
          </radialGradient>
          <linearGradient id="ny-brass-cap-l" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#8C5F15" />
            <stop offset="40%" stopColor="#F5DC98" />
            <stop offset="100%" stopColor="#9A6B1B" />
          </linearGradient>
        </defs>

        {/* Ornament 1: Longer antique-gold teardrop finial */}
        <g
          className="ny-ornament-sway-a"
          style={{ transformOrigin: '36px 0px' }}
        >
          <line
            x1="36"
            y1="0"
            x2="36"
            y2="146"
            stroke="#B8872E"
            strokeWidth="1.25"
            strokeOpacity="0.82"
          />
          {/* Small star charm along the thread */}
          <path
            d="M36 74 L37.7 80.3 L44 82 L37.7 83.7 L36 90 L34.3 83.7 L28 82 L34.3 80.3 Z"
            fill="#E7BE65"
            fillOpacity="0.9"
          />
          {/* Hanging loop & brass crown cap */}
          <circle
            cx="36"
            cy="149"
            r="4"
            stroke="#C7963A"
            strokeWidth="1.5"
          />
          <rect
            x="29.5"
            y="153"
            width="13"
            height="7"
            rx="2"
            fill="url(#ny-brass-cap-l)"
          />
          {/* Teardrop gold finial body */}
          <path
            d="M36 160 C50 160 57 174 55 190 C53 206 43 218 36 232 C29 218 19 206 17 190 C15 174 22 160 36 160 Z"
            fill="url(#ny-gold-bauble-l)"
            stroke="#9A6A18"
            strokeWidth="0.9"
          />
          {/* Delicate filigree waist arc & specular highlight */}
          <path
            d="M19 186 Q36 196 53 186"
            stroke="#FFF4D1"
            strokeWidth="1.1"
            strokeOpacity="0.58"
            fill="none"
          />
          <ellipse
            cx="29"
            cy="176"
            rx="3.5"
            ry="7"
            transform="rotate(-14 29 176)"
            fill="#FFF9E6"
            fillOpacity="0.55"
          />
          <circle cx="36" cy="236" r="2.6" fill="#D5A13E" />
        </g>

        {/* Ornament 2: Shorter muted cranberry sphere */}
        <g
          className="ny-ornament-sway-b"
          style={{ transformOrigin: '86px 0px' }}
        >
          <line
            x1="86"
            y1="0"
            x2="86"
            y2="92"
            stroke="#B8872E"
            strokeWidth="1.15"
            strokeOpacity="0.78"
          />
          <circle
            cx="86"
            cy="95"
            r="3.2"
            stroke="#C7963A"
            strokeWidth="1.35"
          />
          <rect
            x="80.5"
            y="98.5"
            width="11"
            height="6"
            rx="1.8"
            fill="url(#ny-brass-cap-l)"
          />
          <circle
            cx="86"
            cy="121"
            r="17.5"
            fill="url(#ny-cranberry-bauble-l)"
            stroke="#5C1621"
            strokeWidth="0.8"
          />
          {/* Specular crescent */}
          <ellipse
            cx="80"
            cy="114"
            rx="3.6"
            ry="6.2"
            transform="rotate(-24 80 114)"
            fill="#FFDDE2"
            fillOpacity="0.34"
          />
          {/* Subtle gold star inlay */}
          <path
            d="M86 116 L87.1 119.9 L91 121 L87.1 122.1 L86 126 L84.9 122.1 L81 121 L84.9 119.9 Z"
            fill="#F4D78C"
            fillOpacity="0.75"
          />
        </g>
      </svg>

      {/* Upper-Right Hanging Gold & Cranberry Ornaments (confined strictly inside outer right margin) */}
      <svg
        data-testid="festive-ornaments-right"
        viewBox="0 0 120 280"
        fill="none"
        className={`absolute top-0 ${
          embedded ? 'right-[0.6%] w-[6.6%]' : 'right-[1%] w-[7.8%]'
        } max-w-[140px] h-auto`}
      >
        <defs>
          <radialGradient id="ny-gold-bauble-r" cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#FFF5D6" />
            <stop offset="34%" stopColor="#E6BD63" />
            <stop offset="74%" stopColor="#B88222" />
            <stop offset="100%" stopColor="#724B0F" />
          </radialGradient>
          <radialGradient id="ny-cranberry-bauble-r" cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#CC5A69" />
            <stop offset="36%" stopColor="#8C2634" />
            <stop offset="82%" stopColor="#5D1620" />
            <stop offset="100%" stopColor="#3C0C13" />
          </radialGradient>
          <linearGradient id="ny-brass-cap-r" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#8C5F15" />
            <stop offset="40%" stopColor="#F5DC98" />
            <stop offset="100%" stopColor="#9A6B1B" />
          </linearGradient>
        </defs>

        {/* Ornament 1 (inner-right): Shorter fluted gold sphere */}
        <g
          className="ny-ornament-sway-c"
          style={{ transformOrigin: '34px 0px' }}
        >
          <line
            x1="34"
            y1="0"
            x2="34"
            y2="98"
            stroke="#B8872E"
            strokeWidth="1.15"
            strokeOpacity="0.78"
          />
          <circle
            cx="34"
            cy="101"
            r="3.2"
            stroke="#C7963A"
            strokeWidth="1.35"
          />
          <rect
            x="28.5"
            y="104.5"
            width="11"
            height="6"
            rx="1.8"
            fill="url(#ny-brass-cap-r)"
          />
          <circle
            cx="34"
            cy="127"
            r="17"
            fill="url(#ny-gold-bauble-r)"
            stroke="#9A6A18"
            strokeWidth="0.8"
          />
          {/* Subtle vertical ribbing lines */}
          <path
            d="M34 110 C28 119 28 135 34 144 M34 110 C40 119 40 135 34 144"
            stroke="#FFF5D6"
            strokeWidth="0.85"
            strokeOpacity="0.45"
            fill="none"
          />
          <ellipse
            cx="28"
            cy="120"
            rx="3.2"
            ry="5.8"
            transform="rotate(-22 28 120)"
            fill="#FFF9E6"
            fillOpacity="0.52"
          />
        </g>

        {/* Ornament 2 (outer-right): Longer cranberry finial with gold band */}
        <g
          className="ny-ornament-sway-a"
          style={{ transformOrigin: '84px 0px' }}
        >
          <line
            x1="84"
            y1="0"
            x2="84"
            y2="152"
            stroke="#B8872E"
            strokeWidth="1.25"
            strokeOpacity="0.82"
          />
          <path
            d="M84 82 L85.6 87.9 L91.5 89.5 L85.6 91.1 L84 97 L82.4 91.1 L76.5 89.5 L82.4 87.9 Z"
            fill="#E7BE65"
            fillOpacity="0.88"
          />
          <circle
            cx="84"
            cy="155"
            r="4"
            stroke="#C7963A"
            strokeWidth="1.5"
          />
          <rect
            x="77.5"
            y="159"
            width="13"
            height="7"
            rx="2"
            fill="url(#ny-brass-cap-r)"
          />
          <path
            d="M84 166 C98 166 105 180 103 196 C101 212 91 224 84 238 C77 224 67 212 65 196 C63 180 70 166 84 166 Z"
            fill="url(#ny-cranberry-bauble-r)"
            stroke="#5A1520"
            strokeWidth="0.9"
          />
          <path
            d="M67 192 Q84 202 101 192"
            stroke="#EBC46B"
            strokeWidth="1.4"
            strokeOpacity="0.82"
            fill="none"
          />
          <ellipse
            cx="77"
            cy="182"
            rx="3.4"
            ry="6.8"
            transform="rotate(-14 77 182)"
            fill="#FFDDE2"
            fillOpacity="0.34"
          />
          <circle cx="84" cy="242" r="2.6" fill="#D5A13E" />
        </g>
      </svg>
    </div>
  );
}
