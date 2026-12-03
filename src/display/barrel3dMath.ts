import { clampBarrelNumber } from './previewState';

export interface BarrelLathePoint {
  /** Radial distance from the vertical Y axis (>= 0) */
  r: number;
  /** Vertical coordinate along the barrel's central axis */
  y: number;
}

export interface BarrelNumberTypographyLayout {
  barrelNumber: number;
  text: string;
  fontSizePx: number;
  centerYOffsetPx: number;
  letterSpacingPx: number;
  maxWidthPx: number;
}

export interface BarrelAnimationState {
  elapsedSec: number;
  entranceX: number;
  entranceRotY: number;
  scale: number;
  smoothedEnergy: number;
  posX: number;
  posY: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  rimBoost: number;
  brassEmissive: number;
  shadowScale: number;
  shadowOpacity: number;
}

/** Shared physical proportions of the turned Russian lotto barrel (Three.js world units) */
export const BARREL_DIMENSIONS = {
  halfHeight: 1.04,
  endCapRecess: 0.055,
  waistRadius: 0.735,
  shoulderRadius: 0.65,
  endOuterRadius: 0.565,
  endInnerRadius: 0.455,
  hoopY: 0.585,
  hoopHalfHeight: 0.068,
  grooveY: 0.693,
  medallionRadius: 0.482,
  medallionZ: 0.53,
  contactShadowY: -1.16,
} as const;

const SOFTWARE_GL_REGEX = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;

/**
 * Pure detector for software WebGL renderers (SwiftShader, llvmpipe, WARP, etc.).
 * Empty or missing renderer strings default to software-safe pacing.
 */
export function detectSoftwareGlRenderer(rendererString: string | null | undefined): boolean {
  if (!rendererString || rendererString.trim().length === 0) {
    return true;
  }
  return SOFTWARE_GL_REGEX.test(rendererString);
}

/**
 * Computes the outer radius of the turned barrel body at normalized vertical position `t` in [-1, 1].
 * Authentic Russian lotto barrels feature a gently convex turned hardwood waist tapering softly toward the shoulders.
 */
export function evaluateBarrelBodyRadius(t: number): number {
  const clamped = Math.max(-1, Math.min(1, t));
  const absT = Math.abs(clamped);
  // Smooth convex lathe profile peaking at the waist (t = 0)
  const bulge = Math.cos(absT * Math.PI * 0.46);
  const baseRadius =
    BARREL_DIMENSIONS.shoulderRadius +
    (BARREL_DIMENSIONS.waistRadius - BARREL_DIMENSIONS.shoulderRadius) * Math.pow(Math.max(0, bulge), 1.35);

  // Carved decorative v-grooves near both shoulders (|t| ~ 0.745)
  const grooveDist = Math.abs(absT - 0.745);
  const grooveDepth = grooveDist < 0.048 ? (1 - grooveDist / 0.048) * 0.042 : 0;

  // Fine secondary turned bead groove near the brass hoop seat (|t| ~ 0.46)
  const beadDist = Math.abs(absT - 0.46);
  const beadDepth = beadDist < 0.026 ? (1 - beadDist / 0.026) * 0.015 : 0;

  return Math.max(0.1, baseRadius - grooveDepth - beadDepth);
}

/**
 * Generates the complete closed 2D lathe profile (from bottom recess center to top recess center)
 * for `THREE.LatheGeometry` with chamfered shoulders, recessed end-cap wells, and carved grooves.
 */
export function buildBarrelLatheProfile(bodySteps = 34): BarrelLathePoint[] {
  const steps = Math.max(12, Math.round(bodySteps));
  const { halfHeight, endCapRecess, endOuterRadius, endInnerRadius } = BARREL_DIMENSIONS;
  const recessY = halfHeight - endCapRecess;
  const shoulderChamferY = halfHeight - 0.075;
  const bodySpanY = shoulderChamferY - 0.035;

  const points: BarrelLathePoint[] = [
    // Bottom recessed end-cap well
    { r: 0, y: -recessY },
    { r: endInnerRadius - 0.01, y: -recessY },
    { r: endInnerRadius, y: -halfHeight + 0.014 },
    { r: endInnerRadius + 0.024, y: -halfHeight },
    { r: endOuterRadius - 0.03, y: -halfHeight },
    // Lower chamfered shoulder
    { r: endOuterRadius + 0.012, y: -halfHeight + 0.018 },
    { r: endOuterRadius + 0.052, y: -shoulderChamferY },
  ];

  // Turned wooden body from lower shoulder to upper shoulder
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const t = -1 + frac * 2;
    const y = t * bodySpanY;
    const r = evaluateBarrelBodyRadius(t);
    points.push({ r, y });
  }

  // Upper chamfered shoulder and recessed end-cap well
  points.push(
    { r: endOuterRadius + 0.052, y: shoulderChamferY },
    { r: endOuterRadius + 0.012, y: halfHeight - 0.018 },
    { r: endOuterRadius - 0.03, y: halfHeight },
    { r: endInnerRadius + 0.024, y: halfHeight },
    { r: endInnerRadius, y: halfHeight - 0.014 },
    { r: endInnerRadius - 0.01, y: recessY },
    { r: 0, y: recessY },
  );

  return points;
}

/**
 * Generates a beveled 2D lathe profile for a brushed-brass barrel hoop
 * so specular highlights roll smoothly across chamfered metal shoulders.
 */
export function buildBrassHoopProfile(
  yCenter: number,
  halfWidth: number,
  innerRadius: number,
  outerRadius: number,
): BarrelLathePoint[] {
  const safeInner = Math.max(0.05, innerRadius);
  const safeOuter = Math.max(safeInner + 0.008, outerRadius);
  const chamfer = Math.min(halfWidth * 0.28, (safeOuter - safeInner) * 0.75);
  const crown = safeOuter + 0.006;

  return [
    { r: safeInner, y: yCenter - halfWidth },
    { r: safeOuter - chamfer * 0.4, y: yCenter - halfWidth },
    { r: safeOuter, y: yCenter - halfWidth + chamfer },
    { r: crown, y: yCenter - halfWidth * 0.28 },
    { r: crown, y: yCenter + halfWidth * 0.28 },
    { r: safeOuter, y: yCenter + halfWidth - chamfer },
    { r: safeOuter - chamfer * 0.4, y: yCenter + halfWidth },
    { r: safeInner, y: yCenter + halfWidth },
  ];
}

/**
 * Generates a beveled 2D lathe profile for the front circular brass medallion bezel.
 * The returned profile revolves around its local Y axis (rotated +90deg on X to face +Z).
 */
export function buildMedallionBezelProfile(
  innerRadius: number,
  outerRadius: number,
  depth: number,
): BarrelLathePoint[] {
  const safeInner = Math.max(0.05, innerRadius);
  const safeOuter = Math.max(safeInner + 0.015, outerRadius);
  const safeDepth = Math.max(0.02, depth);
  const lipRadius = safeInner + (safeOuter - safeInner) * 0.42;

  return [
    { r: safeInner, y: 0 },
    { r: safeOuter, y: 0 },
    { r: safeOuter, y: safeDepth * 0.45 },
    { r: safeOuter - 0.014, y: safeDepth * 0.85 },
    { r: lipRadius, y: safeDepth },
    { r: safeInner + 0.01, y: safeDepth * 0.92 },
    { r: safeInner, y: safeDepth * 0.68 },
    { r: safeInner, y: 0 },
  ];
}

/**
 * Computes optical typography sizing for barrel numbers `1`–`90` on a square high-DPI canvas.
 * Ensures single-digit (`7`) and wide double-digit (`88`) numbers both look crisp, monumental,
 * and well-centered inside the engraved gold medallion ring with zero clipping.
 */
export function getBarrelNumberLayout(
  barrelNumber: number,
  canvasSize = 512,
  variant: 'front' | 'cap' = 'front',
): BarrelNumberTypographyLayout {
  const safeNumber = clampBarrelNumber(barrelNumber);
  const text = String(safeNumber);
  const isSingleDigit = safeNumber < 10;
  const wideDigitsCount = (text.match(/[023689]/g) ?? []).length;
  const isExtraWide = !isSingleDigit && wideDigitsCount === 2;
  const isNarrowPair = !isSingleDigit && text.includes('1');

  const scaleFactor = variant === 'front' ? 1 : 0.9;

  let baseRatio: number;
  let letterSpacingRatio: number;
  if (isSingleDigit) {
    baseRatio = 0.56;
    letterSpacingRatio = 0;
  } else if (isExtraWide) {
    baseRatio = 0.445;
    letterSpacingRatio = -0.018;
  } else if (isNarrowPair) {
    baseRatio = 0.485;
    letterSpacingRatio = -0.01;
  } else {
    baseRatio = 0.465;
    letterSpacingRatio = -0.014;
  }

  return {
    barrelNumber: safeNumber,
    text,
    fontSizePx: Math.round(canvasSize * baseRatio * scaleFactor),
    centerYOffsetPx: Math.round(canvasSize * 0.022),
    letterSpacingPx: Math.round(canvasSize * letterSpacingRatio * scaleFactor),
    maxWidthPx: Math.round(canvasSize * (variant === 'front' ? 0.68 : 0.64)),
  };
}

/**
 * Extracts normalized warm bass / low-mid energy `[0..1]` from a 32-band EQ buffer
 * (pre-normalized 0..1 values or raw uint8 0..255 values). Performs zero allocations.
 */
export function computeBassEqEnergy(
  bands: ArrayLike<number> | null | undefined,
  isLive: boolean,
  normalizedInput = true,
): number {
  if (!isLive || !bands || bands.length === 0) return 0;

  const sampleCount = Math.min(8, bands.length);
  let weightedSum = 0;
  let weightTotal = 0;
  const divisor = normalizedInput ? 1 : 255;

  for (let i = 0; i < sampleCount; i++) {
    const raw = Number(bands[i] ?? 0);
    if (!Number.isFinite(raw)) continue;
    const clamped = Math.max(0, Math.min(1, raw / divisor));
    const weight = i < 4 ? 1.45 : 0.85;
    weightedSum += clamped * weight;
    weightTotal += weight;
  }

  if (weightTotal <= 0) return 0;
  const energy = weightedSum / weightTotal;
  return Math.max(0, Math.min(1, energy));
}

export function createBarrelAnimationState(reducedMotion = false): BarrelAnimationState {
  return {
    elapsedSec: 0,
    entranceX: reducedMotion ? 0 : 0.68,
    entranceRotY: reducedMotion ? 0 : -0.58,
    scale: reducedMotion ? 1 : 0.86,
    smoothedEnergy: 0,
    posX: reducedMotion ? 0 : 0.68,
    posY: 0,
    rotX: 0.22,
    rotY: reducedMotion ? -0.05 : -0.58,
    rotZ: -0.03,
    rimBoost: 0,
    brassEmissive: 0.05,
    shadowScale: 1,
    shadowOpacity: 0.5,
  };
}

/** Triggers a smooth entrance glide when a new barrel number is drawn. */
export function triggerBarrelEntranceInPlace(
  state: BarrelAnimationState,
  reducedMotion: boolean,
): void {
  if (reducedMotion) {
    state.entranceX = 0;
    state.entranceRotY = 0;
    state.scale = 1;
    return;
  }
  state.entranceX = 0.52;
  state.entranceRotY = -0.46;
  state.scale = 0.9;
}

/**
 * Advances barrel entrance damping, gentle floating sway, and audio-reactive golden shimmer in place.
 * Strictly zero heap allocations per frame.
 */
export function stepBarrelAnimationInPlace(
  state: BarrelAnimationState,
  targetEnergy: number,
  dtSec: number,
  reducedMotion: boolean,
): void {
  const safeDt = Number.isFinite(dtSec) ? Math.max(0, Math.min(0.1, dtSec)) : 0;
  const clampedEnergy = Number.isFinite(targetEnergy)
    ? Math.max(0, Math.min(1, targetEnergy))
    : 0;

  const baseRotX = 0.22;
  const baseRotY = -0.05;
  const baseRotZ = -0.03;

  if (reducedMotion) {
    state.entranceX = 0;
    state.entranceRotY = 0;
    state.scale = 1;
    state.smoothedEnergy = clampedEnergy * 0.35;
    state.posX = 0;
    state.posY = 0;
    state.rotX = baseRotX;
    state.rotY = baseRotY;
    state.rotZ = baseRotZ;
    state.rimBoost = state.smoothedEnergy * 0.5;
    state.brassEmissive = 0.05 + state.smoothedEnergy * 0.14;
    state.shadowScale = 1;
    state.shadowOpacity = 0.5;
    return;
  }

  state.elapsedSec += safeDt;

  // Frame-rate independent exponential damping (1 - e^(-lambda * dt))
  const entranceAlpha = 1 - Math.exp(-5.6 * safeDt);
  const energyLambda = clampedEnergy > state.smoothedEnergy ? 14 : 5.5;
  const energyAlpha = 1 - Math.exp(-energyLambda * safeDt);

  state.entranceX += (0 - state.entranceX) * entranceAlpha;
  state.entranceRotY += (0 - state.entranceRotY) * entranceAlpha;
  state.scale += (1 - state.scale) * entranceAlpha;
  state.smoothedEnergy += (clampedEnergy - state.smoothedEnergy) * energyAlpha;

  if (Math.abs(state.entranceX) < 0.0005) state.entranceX = 0;
  if (Math.abs(state.entranceRotY) < 0.0005) state.entranceRotY = 0;
  if (Math.abs(1 - state.scale) < 0.0005) state.scale = 1;

  const t = state.elapsedSec;
  const bob = Math.sin(t * 1.35) * 0.045;
  const swayY = Math.sin(t * 0.72) * 0.085;
  const swayX = Math.cos(t * 0.56) * 0.036;
  const swayZ = Math.sin(t * 0.48 + 0.6) * 0.022;

  state.posX = state.entranceX;
  state.posY = bob;
  state.rotX = baseRotX + swayX;
  state.rotY = baseRotY + swayY + state.entranceRotY;
  state.rotZ = baseRotZ + swayZ;

  // Subtle warm brass sheen & rim light response to live EQ bass energy
  state.rimBoost = state.smoothedEnergy * 0.85;
  state.brassEmissive = 0.05 + state.smoothedEnergy * 0.24;

  // Contact shadow breathes gently inverse to vertical hover height
  state.shadowScale = 1 - bob * 0.65;
  state.shadowOpacity = Math.max(0.38, Math.min(0.56, 0.5 - bob * 0.65));
}
