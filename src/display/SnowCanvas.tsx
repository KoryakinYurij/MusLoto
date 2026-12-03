import { useEffect, useRef } from 'react';

interface SnowCanvasProps {
  embedded?: boolean;
}

interface Particle {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
  baseAlpha: number;
  twinkleFreq: number;
  kind: 'snow' | 'bokeh';
}

function createSprite(
  size: number,
  stops: ReadonlyArray<[number, string]>,
): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const sctx = sprite.getContext('2d');
  if (sctx) {
    const half = size / 2;
    const grad = sctx.createRadialGradient(half, half, 0, half, half, half);
    for (const [offset, color] of stops) {
      grad.addColorStop(offset, color);
    }
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, size, size);
  }
  return sprite;
}

function createParticles(width: number, height: number, countScale: number): Particle[] {
  const snowCount = Math.max(12, Math.round(26 * countScale));
  const bokehCount = Math.max(8, Math.round(14 * countScale));
  const particles: Particle[] = [];

  // Deterministic LCG so particle composition looks balanced on every venue screen
  let seed = 20261231;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < snowCount; i++) {
    particles.push({
      x: rand() * width,
      y: rand() * height,
      radius: 2.0 + rand() * 2.4,
      speedY: 11 + rand() * 14,
      driftAmp: 10 + rand() * 18,
      driftFreq: 0.35 + rand() * 0.45,
      phase: rand() * Math.PI * 2,
      baseAlpha: 0.42 + rand() * 0.36,
      twinkleFreq: 0.5 + rand() * 0.6,
      kind: 'snow',
    });
  }

  for (let i = 0; i < bokehCount; i++) {
    // Gently bias golden bokeh flecks toward the spruce-framed perimeter
    const edgeBand = rand();
    let x = rand() * width;
    let y = rand() * height;
    if (edgeBand < 0.38) {
      x = rand() < 0.5 ? rand() * width * 0.16 : width * (0.84 + rand() * 0.16);
    } else if (edgeBand < 0.74) {
      y = rand() < 0.5 ? rand() * height * 0.16 : height * (0.84 + rand() * 0.16);
    }

    particles.push({
      x,
      y,
      radius: 4.0 + rand() * 6.0,
      speedY: 4 + rand() * 7,
      driftAmp: 6 + rand() * 12,
      driftFreq: 0.2 + rand() * 0.3,
      phase: rand() * Math.PI * 2,
      baseAlpha: 0.16 + rand() * 0.2,
      twinkleFreq: 0.65 + rand() * 0.9,
      kind: 'bokeh',
    });
  }

  return particles;
}

const TARGET_FRAME_INTERVAL_MS = 33; // ~30fps gentle atmospheric snowfall (low CPU/GPU budget)

/**
 * Lightweight transparent 2D canvas overlay rendering slow, sparse snow motes
 * and warm antique-gold bokeh flecks using pre-rendered offscreen sprites.
 * - Zero per-frame allocations & zero layout reads inside requestAnimationFrame.
 * - Respects `prefers-reduced-motion: reduce` (renders a single quiet thinned frame and stops).
 * - Pauses automatically when the tab/window is hidden.
 */
export function SnowCanvas({ embedded = false }: SnowCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const snowSprite = createSprite(24, [
      [0, 'rgba(255, 253, 248, 1)'],
      [0.55, 'rgba(252, 246, 234, 0.55)'],
      [1, 'rgba(252, 246, 234, 0)'],
    ]);
    const bokehSprite = createSprite(36, [
      [0, 'rgba(248, 222, 152, 1)'],
      [0.5, 'rgba(214, 166, 72, 0.55)'],
      [1, 'rgba(214, 166, 72, 0)'],
    ]);

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    let width = 1;
    let height = 1;
    let particles: Particle[] = [];
    let rafId = 0;
    let lastDrawMs = 0;

    const drawFrame = (timeSec: number, dtSec: number) => {
      ctx.clearRect(0, 0, width, height);

      const step = reducedMotion ? 2 : 1;
      for (let i = 0; i < particles.length; i += step) {
        const p = particles[i];
        if (!reducedMotion && dtSec > 0) {
          p.y += p.speedY * dtSec;
          if (p.y - p.radius * 2 > height) {
            p.y = -p.radius * 2;
          }
        }

        const swayX = p.x + Math.sin(timeSec * p.driftFreq + p.phase) * p.driftAmp;
        const wrapX = ((swayX % width) + width) % width;
        const twinkle = 0.72 + 0.28 * Math.sin(timeSec * p.twinkleFreq + p.phase);
        const alpha = p.baseAlpha * twinkle;
        const diam = p.radius * 2;

        ctx.globalAlpha = alpha;
        ctx.drawImage(
          p.kind === 'bokeh' ? bokehSprite : snowSprite,
          wrapX - p.radius,
          p.y - p.radius,
          diam,
          diam,
        );
      }
      ctx.globalAlpha = 1;
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (nowMs: number) => {
      if (reducedMotion || document.visibilityState === 'hidden') {
        rafId = 0;
        return;
      }
      if (lastDrawMs === 0 || nowMs - lastDrawMs >= TARGET_FRAME_INTERVAL_MS) {
        const dtSec = lastDrawMs > 0 ? Math.min(0.08, (nowMs - lastDrawMs) / 1000) : 0;
        lastDrawMs = nowMs;
        drawFrame(nowMs / 1000, dtSec);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const startOrRenderStatic = () => {
      stopLoop();
      if (reducedMotion) {
        drawFrame(0, 0);
      } else if (document.visibilityState === 'visible') {
        lastDrawMs = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const syncSize = (nextW: number, nextH: number) => {
      const safeW = Math.max(1, Math.round(nextW));
      const safeH = Math.max(1, Math.round(nextH));
      if (safeW === width && safeH === height && particles.length > 0) {
        return;
      }
      width = safeW;
      height = safeH;
      canvas.width = width;
      canvas.height = height;

      const areaScale = embedded
        ? 0.6
        : Math.min(1.1, Math.max(0.7, (width * height) / (1920 * 1080)));
      particles = createParticles(width, height, areaScale);
      startOrRenderStatic();
    };

    const initialRect = canvas.getBoundingClientRect();
    syncSize(initialRect.width || window.innerWidth, initialRect.height || window.innerHeight);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        syncSize(entry.contentRect.width, entry.contentRect.height);
      });
      observer.observe(canvas);
    }

    const onMotionChange = (ev: MediaQueryListEvent) => {
      reducedMotion = ev.matches;
      startOrRenderStatic();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        startOrRenderStatic();
      } else {
        stopLoop();
      }
    };

    motionQuery.addEventListener('change', onMotionChange);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stopLoop();
      observer?.disconnect();
      motionQuery.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [embedded]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="display-snow-canvas"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[5] h-full w-full block"
    />
  );
}
