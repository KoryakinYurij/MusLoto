import { useEffect, useState, type CSSProperties } from 'react';
import type { DisplayTheme } from '../types/show';
import { NEW_YEAR_FALLBACK_GRADIENT } from './types';

interface NewYearBackdropProps {
  theme: DisplayTheme;
  brightness: number;
}

/**
 * Full-bleed New Year studio spruce + warm golden bokeh backdrop.
 * - Renders `/theme/new-year-bg.jpg` (served directly by Express from `theme/`)
 *   over a projector-safe warm champagne-beige radial gradient fallback.
 * - Gracefully hides failed media so zero broken image frames ever appear.
 * - Calibrates venue projector glare via `--display-projector-brightness` (0.78–1.05).
 */
export function NewYearBackdrop({ theme, brightness }: NewYearBackdropProps) {
  const mediaUrl = theme.background.mediaUrl ?? null;
  const bgType = theme.background.type;
  const fallbackBackground = theme.background.value || NEW_YEAR_FALLBACK_GRADIENT;

  const [imageLoaded, setImageLoaded] = useState(false);
  const [mediaFailed, setMediaFailed] = useState(false);

  useEffect(() => {
    setImageLoaded(false);
    setMediaFailed(false);
  }, [mediaUrl, bgType]);

  const wrapperStyle: CSSProperties = {
    background: fallbackBackground,
    filter: `brightness(var(--display-projector-brightness, ${brightness}))`,
  };

  return (
    <div
      data-testid="new-year-backdrop"
      data-bg-loaded={imageLoaded ? 'true' : 'false'}
      data-bg-failed={mediaFailed ? 'true' : 'false'}
      aria-hidden="true"
      style={wrapperStyle}
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
    >
      {/* Warm champagne fallback depth vignette (always active beneath media) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 78% 74% at 50% 48%, rgba(244, 237, 226, 0.45) 0%, rgba(226, 214, 194, 0.20) 64%, rgba(164, 138, 98, 0.16) 100%)',
        }}
      />

      {/* Photorealistic studio spruce + golden bokeh image frame */}
      {bgType === 'image' && mediaUrl && !mediaFailed && (
        <img
          src={mediaUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          decoding="async"
          onLoad={() => setImageLoaded(true)}
          onError={() => setMediaFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500 ${
            imageLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Optional user-swapped video backdrop */}
      {bgType === 'video' && mediaUrl && !mediaFailed && (
        <video
          src={mediaUrl}
          autoPlay
          loop
          muted
          playsInline
          aria-hidden="true"
          onLoadedData={() => setImageLoaded(true)}
          onError={() => setMediaFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500 ${
            imageLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Subtle warm center cushion: keeps center 15–20m legible while leaving outer spruce & bokeh crisp */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 66% at 50% 50%, rgba(238, 230, 217, 0.26) 0%, rgba(235, 226, 211, 0.08) 64%, rgba(21, 59, 46, 0.05) 100%)',
        }}
      />
    </div>
  );
}
