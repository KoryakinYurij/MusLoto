import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clampBarrelNumber } from './previewState';
import {
  createBarrelAnimationState,
  detectSoftwareGlRenderer,
  stepBarrelAnimationInPlace,
  triggerBarrelEntranceInPlace,
} from './barrel3dMath';
import { buildHeroBarrelRig, type HeroBarrelRig } from './barrel3dGeometry';
import { HeroBarrel2DFallback } from './HeroBarrel2DFallback';

export { HeroBarrel2DFallback };

export interface HeroBarrel3DProps {
  /** Active Russian lotto barrel number (1–90) */
  barrelNumber: number;
  /** Mutable ref holding normalized bass EQ energy [0..1] — read per frame without React re-renders */
  eqEnergyRef?: RefObject<number>;
  /** Compact sizing hint when mounted inside the Console's embedded Display tab */
  embedded?: boolean;
  className?: string;
}

interface WebGlProbeResult {
  supported: boolean;
  isSoftwareGl: boolean;
}

const CONTEXT_LOST_FALLBACK_MS = 1500;
let cachedWebGlProbe: WebGlProbeResult | null = null;

function probeWebGl2(): WebGlProbeResult {
  if (cachedWebGlProbe) {
    return cachedWebGlProbe;
  }
  if (typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      cachedWebGlProbe = { supported: false, isSoftwareGl: true };
      return cachedWebGlProbe;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpuString = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedWebGlProbe = {
      supported: true,
      isSoftwareGl: detectSoftwareGlRenderer(gpuString),
    };
    return cachedWebGlProbe;
  } catch {
    cachedWebGlProbe = { supported: false, isSoftwareGl: true };
    return cachedWebGlProbe;
  }
}

/**
 * Broadcast-quality 3D turned wooden + brushed-brass Russian Lotto barrel in Three.js.
 * - Mounted once inside an isolated WebGL `<div ref={mountRef} />` with transparent alpha canvas.
 * - Studio PBR lighting (`RoomEnvironment` + 3-point rig, `ACESFilmicToneMapping`, `SRGBColorSpace`).
 * - Dynamically swaps high-DPI `1`–`90` CanvasTextures with immediate `.dispose()` of old textures.
 * - Software-WebGL safe (`isSoftwareGl` detection, pixelRatio 1, shadowMap off, `afterDraw` fenceSync pacing).
 * - Zero React re-renders and zero heap allocations inside the render loop; respects `prefers-reduced-motion`.
 * - Automatic 2D handcrafted SVG fallback when WebGL2 is unavailable.
 */
export function HeroBarrel3D({
  barrelNumber,
  eqEnergyRef,
  embedded = false,
  className = '',
}: HeroBarrel3DProps) {
  const safeNumber = clampBarrelNumber(barrelNumber);
  const probe = useMemo(() => probeWebGl2(), []);
  const [useFallback, setUseFallback] = useState<boolean>(() => !probe.supported);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const barrelNumberRef = useRef<number>(safeNumber);
  const eqEnergyPropRef = useRef<RefObject<number> | undefined>(eqEnergyRef);
  const embeddedRef = useRef<boolean>(embedded);
  const rigRef = useRef<HeroBarrelRig | null>(null);
  const animStateRef = useRef(createBarrelAnimationState(false));
  const reducedMotionRef = useRef<boolean>(false);
  const requestRenderRef = useRef<(() => void) | null>(null);

  eqEnergyPropRef.current = eqEnergyRef;
  embeddedRef.current = embedded;

  // Update dynamic barrel number texture & trigger damped entrance without recreating WebGLRenderer
  useEffect(() => {
    const prev = barrelNumberRef.current;
    barrelNumberRef.current = safeNumber;
    if (rigRef.current && prev !== safeNumber) {
      rigRef.current.updateNumber(safeNumber);
      triggerBarrelEntranceInPlace(animStateRef.current, reducedMotionRef.current);
      requestRenderRef.current?.();
    }
  }, [safeNumber]);

  // Mount Three.js WebGLRenderer & scene once
  useEffect(() => {
    if (useFallback) return;
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = probe.isSoftwareGl;
    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    reducedMotionRef.current = Boolean(motionQuery?.matches);
    animStateRef.current = createBarrelAnimationState(reducedMotionRef.current);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setUseFallback(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.setAttribute('aria-hidden', 'true');
    container.replaceChildren(canvas);

    const scene = new THREE.Scene();

    const initialRect = container.getBoundingClientRect();
    const initW = Math.max(120, Math.round(initialRect.width || (embeddedRef.current ? 210 : 300)));
    const initH = Math.max(120, Math.round(initialRect.height || (embeddedRef.current ? 220 : 320)));

    const camera = new THREE.PerspectiveCamera(34, initW / initH, 0.1, 30);
    camera.position.set(0, 0.34, 4.65);
    camera.lookAt(0, -0.04, 0);
    renderer.setSize(initW, initH, false);

    // Procedural Studio Environment Map (RoomEnvironment + PMREMGenerator)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRenderTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Calibrated 3-Point Warm/Cool Studio Lighting Rig (sculpts turned wood without washing it out)
    const hemiLight = new THREE.HemisphereLight(0xe2ecf8, 0x6e4c2d, 0.56);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff0d4, 1.55);
    keyLight.position.set(3.4, 3.8, 3.8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.camera.left = -2.4;
      keyLight.shadow.camera.right = 2.4;
      keyLight.shadow.camera.top = 2.4;
      keyLight.shadow.camera.bottom = -2.4;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    // Warm festive gold rim light (intensity responds gently to live bass EQ energy)
    const baseRimIntensity = 1.15;
    const rimLight = new THREE.DirectionalLight(0xffd47a, baseRimIntensity);
    rimLight.position.set(-3.4, 2.0, -2.8);
    scene.add(rimLight);

    // Gentle front fill so the ivory number medallion stays crisp while wood keeps sculpted shadow depth
    const frontFillLight = new THREE.DirectionalLight(0xfff8ea, 0.26);
    frontFillLight.position.set(-1.5, -0.6, 3.8);
    scene.add(frontFillLight);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const rig = buildHeroBarrelRig(barrelNumberRef.current, maxAnisotropy, !isSoftwareGl);
    rigRef.current = rig;
    scene.add(rig.barrelGroup);
    scene.add(rig.contactShadowMesh);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let disposed = false;
    let contextLost = false;
    let frameId = 0;
    let timerId = 0;
    let contextLostTimerId = 0;
    let activeSync: WebGLSync | null = null;
    let renderBusy = false;
    let renderDirty = false;
    let lastTimestamp = performance.now();

    const releasePendingSync = () => {
      if (!activeSync) return;
      const gl = renderer.getContext() as WebGL2RenderingContext | null;
      if (gl && typeof gl.deleteSync === 'function' && !gl.isContextLost()) {
        gl.deleteSync(activeSync);
      }
      activeSync = null;
    };

    const cancelScheduledWork = () => {
      window.cancelAnimationFrame(frameId);
      frameId = 0;
      window.clearTimeout(timerId);
      timerId = 0;
      releasePendingSync();
      renderBusy = false;
    };

    const applyPoseAndRender = (nowMs: number) => {
      if (disposed || contextLost) return;
      const dtSec = Math.min(0.1, Math.max(0, (nowMs - lastTimestamp) / 1000));
      lastTimestamp = nowMs;

      const energy = eqEnergyPropRef.current?.current ?? 0;
      const anim = animStateRef.current;
      stepBarrelAnimationInPlace(anim, energy, dtSec, reducedMotionRef.current);

      rig.barrelGroup.position.set(anim.posX, anim.posY, 0);
      rig.barrelGroup.rotation.set(anim.rotX, anim.rotY, anim.rotZ);
      rig.barrelGroup.scale.setScalar(anim.scale);

      rimLight.intensity = baseRimIntensity + anim.rimBoost;
      for (let i = 0; i < rig.reactiveBrassMaterials.length; i++) {
        rig.reactiveBrassMaterials[i].emissiveIntensity = anim.brassEmissive;
      }

      rig.contactShadowMesh.scale.setScalar(anim.shadowScale);
      (rig.contactShadowMesh.material as THREE.MeshBasicMaterial).opacity = anim.shadowOpacity;

      renderer.render(scene, camera);
      container.setAttribute('data-rendered-number', String(barrelNumberRef.current));
    };

    // Software-WebGL GPU command fence pacing (prevents starving headless Chromium / weak laptops)
    const afterDraw = (cb: () => void) => {
      if (disposed || contextLost) return;
      releasePendingSync();
      const gl = renderer.getContext() as WebGL2RenderingContext | null;
      if (!gl || typeof gl.fenceSync !== 'function' || gl.isContextLost()) {
        timerId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      activeSync = sync;
      gl.flush();
      const startedWaitAt = performance.now();
      const poll = () => {
        if (disposed || contextLost || activeSync !== sync) {
          releasePendingSync();
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        const timedOut = performance.now() - startedWaitAt > 140;
        if (status === gl.UNSIGNALED && !timedOut) {
          timerId = window.setTimeout(poll, 5);
        } else {
          releasePendingSync();
          timerId = window.setTimeout(cb, 80);
        }
      };
      timerId = window.setTimeout(poll, 5);
    };

    const requestOnDemandRender = () => {
      if (disposed || contextLost) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame((ts) => {
        renderDirty = false;
        applyPoseAndRender(ts);
        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed && !contextLost) {
            requestOnDemandRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const tick = () => {
      if (disposed || contextLost || reducedMotionRef.current) return;
      applyPoseAndRender(performance.now());
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    const startLoopOrStatic = (alreadyRenderedInitialFrame = false) => {
      cancelScheduledWork();
      lastTimestamp = performance.now();
      if (reducedMotionRef.current) {
        if (!alreadyRenderedInitialFrame) {
          requestOnDemandRender();
        }
      } else if (alreadyRenderedInitialFrame && isSoftwareGl) {
        // Respect software-GL fence pacing right after the first mount frame
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    requestRenderRef.current = () => {
      if (disposed || contextLost) return;
      if (reducedMotionRef.current) {
        requestOnDemandRender();
      } else {
        // Immediately render updated barrel texture & restart paced loop so number switches are instant
        startLoopOrStatic(false);
      }
    };

    // Refresh number texture once local @fontsource/manrope finishes activating
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(() => {
        if (disposed || !rigRef.current) return;
        rigRef.current.updateNumber(barrelNumberRef.current);
        if (reducedMotionRef.current) {
          requestOnDemandRender();
        }
      });
    }

    // ResizeObserver keeps aspect ratio and sharpness locked to container bounds
    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed || contextLost) return;
      const entry = entries[0];
      if (!entry) return;
      const nextW = Math.max(100, Math.round(entry.contentRect.width));
      const nextH = Math.max(100, Math.round(entry.contentRect.height));
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(nextW, nextH, false);
      if (reducedMotionRef.current) {
        requestOnDemandRender();
      }
    });
    resizeObserver.observe(container);

    const onMotionChange = (ev: MediaQueryListEvent) => {
      reducedMotionRef.current = ev.matches;
      startLoopOrStatic(false);
    };
    motionQuery?.addEventListener('change', onMotionChange);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      contextLost = true;
      cancelScheduledWork();
      window.clearTimeout(contextLostTimerId);
      // Automatically switch to handcrafted 2D SVG barrel if WebGL context does not restore promptly
      contextLostTimerId = window.setTimeout(() => {
        if (!disposed && contextLost) {
          setUseFallback(true);
        }
      }, CONTEXT_LOST_FALLBACK_MS);
    };
    const onContextRestored = () => {
      window.clearTimeout(contextLostTimerId);
      contextLostTimerId = 0;
      contextLost = false;
      startLoopOrStatic(false);
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);
    canvas.addEventListener('webglcontextrestored', onContextRestored, false);

    // Draw initial frame once and launch properly paced loop (zero back-to-back software-GL draws)
    applyPoseAndRender(performance.now());
    startLoopOrStatic(true);

    return () => {
      disposed = true;
      requestRenderRef.current = null;
      rigRef.current = null;
      cancelScheduledWork();
      window.clearTimeout(contextLostTimerId);
      resizeObserver.disconnect();
      motionQuery?.removeEventListener('change', onMotionChange);
      canvas.removeEventListener('webglcontextlost', onContextLost, false);
      canvas.removeEventListener('webglcontextrestored', onContextRestored, false);

      scene.remove(rig.barrelGroup);
      scene.remove(rig.contactShadowMesh);
      rig.dispose();
      envRenderTarget.dispose();
      const gl = renderer.getContext();
      renderer.dispose();
      if (!contextLost && gl && !gl.isContextLost()) {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      container.replaceChildren();
    };
  }, [probe.isSoftwareGl, useFallback]);

  const renderMode = useFallback
    ? 'svg-fallback'
    : probe.isSoftwareGl
      ? 'webgl2-software'
      : 'webgl2-gpu';

  return (
    <div
      data-testid="hero-barrel-3d"
      data-barrel-number={safeNumber}
      data-render-mode={renderMode}
      className={`relative flex items-center justify-center select-none ${className}`}
    >
      {useFallback ? (
        <HeroBarrel2DFallback barrelNumber={safeNumber} />
      ) : (
        <div ref={mountRef} className="h-full w-full" />
      )}
    </div>
  );
}
