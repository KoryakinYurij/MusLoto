import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BARREL_DIMENSIONS,
  buildBarrelLatheProfile,
  buildBrassHoopProfile,
  buildMedallionBezelProfile,
  computeBassEqEnergy,
  createBarrelAnimationState,
  detectSoftwareGlRenderer,
  evaluateBarrelBodyRadius,
  getBarrelNumberLayout,
  stepBarrelAnimationInPlace,
  triggerBarrelEntranceInPlace,
} from './barrel3dMath';

test('buildBarrelLatheProfile builds a closed symmetric turned barrel with waist bulge and carved grooves', () => {
  const profile = buildBarrelLatheProfile(36);
  assert.ok(profile.length >= 40, 'profile should have smooth lathe resolution');

  // Starts and ends on the central axis (r === 0) inside the recessed end-cap wells
  assert.equal(profile[0].r, 0);
  assert.equal(profile[profile.length - 1].r, 0);
  assert.ok(Math.abs(profile[0].y + profile[profile.length - 1].y) < 1e-6, 'top and bottom recesses are symmetric');

  // Every point has finite coordinates and non-negative radius
  for (const pt of profile) {
    assert.ok(Number.isFinite(pt.r) && pt.r >= 0, `invalid r: ${pt.r}`);
    assert.ok(Number.isFinite(pt.y), `invalid y: ${pt.y}`);
    assert.ok(Math.abs(pt.y) <= BARREL_DIMENSIONS.halfHeight + 1e-6);
  }

  // Barrel waist is noticeably wider than shoulders and ends (convex turned form, not a flat cylinder)
  const waistR = evaluateBarrelBodyRadius(0);
  const shoulderR = evaluateBarrelBodyRadius(0.95);
  const grooveR = evaluateBarrelBodyRadius(0.745);
  const adjacentGrooveR = evaluateBarrelBodyRadius(0.68);
  assert.ok(waistR > shoulderR + 0.04, `waist (${waistR}) should bulge wider than shoulder (${shoulderR})`);
  assert.ok(grooveR < adjacentGrooveR, `carved groove (${grooveR}) should indent relative to adjacent wood (${adjacentGrooveR})`);

  // Verify BARREL_DIMENSIONS.grooveY aligns with the carved v-groove Y position (|t| = 0.745 * bodySpanY)
  const expectedGrooveY = 0.745 * (BARREL_DIMENSIONS.halfHeight - 0.075 - 0.035);
  assert.ok(
    Math.abs(BARREL_DIMENSIONS.grooveY - expectedGrooveY) < 0.005,
    `grooveY (${BARREL_DIMENSIONS.grooveY}) should match carved groove (${expectedGrooveY})`,
  );
});

test('buildBrassHoopProfile and buildMedallionBezelProfile generate valid chamfered lathe profiles', () => {
  const hoop = buildBrassHoopProfile(0.58, 0.07, 0.64, 0.7);
  assert.ok(hoop.length >= 6);
  assert.ok(Math.max(...hoop.map((p) => p.r)) > 0.7);
  assert.ok(Math.min(...hoop.map((p) => p.y)) < 0.58);
  assert.ok(Math.max(...hoop.map((p) => p.y)) > 0.58);

  const bezel = buildMedallionBezelProfile(0.41, 0.47, 0.08);
  assert.ok(bezel.length >= 6);
  for (const pt of bezel) {
    assert.ok(pt.r >= 0.41 - 1e-6 && pt.r <= 0.47 + 1e-6);
    assert.ok(pt.y >= 0 && pt.y <= 0.08 + 1e-6);
  }
});

test('getBarrelNumberLayout scales single-digit (7) and wide double-digit (88) clearly inside the medallion', () => {
  const layout7 = getBarrelNumberLayout(7, 512, 'front');
  const layout16 = getBarrelNumberLayout(16, 512, 'front');
  const layout88 = getBarrelNumberLayout(88, 512, 'front');
  const cap88 = getBarrelNumberLayout(88, 512, 'cap');

  assert.equal(layout7.text, '7');
  assert.equal(layout16.text, '16');
  assert.equal(layout88.text, '88');

  // Single digit should be larger than wide double-digit; narrow 16 slightly larger than wide 88
  assert.ok(layout7.fontSizePx > layout16.fontSizePx, '7 should be larger than 16');
  assert.ok(layout16.fontSizePx > layout88.fontSizePx, '16 should be slightly larger than wide 88');
  assert.ok(layout88.fontSizePx >= 200, '88 should remain monumental on a 512px texture');
  assert.ok(layout88.maxWidthPx <= 360, '88 maxWidth must fit safely inside the engraved gold ring');
  assert.ok(cap88.fontSizePx < layout88.fontSizePx, 'top cap font is slightly more compact than hero front face');

  // Clamping out-of-range inputs
  assert.equal(getBarrelNumberLayout(0, 512).text, '1');
  assert.equal(getBarrelNumberLayout(125, 512).text, '90');
  assert.equal(getBarrelNumberLayout(Number.NaN, 512).text, '1');
});

test('detectSoftwareGlRenderer accurately identifies software WebGL drivers and real GPUs', () => {
  assert.equal(detectSoftwareGlRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)))'), true);
  assert.equal(detectSoftwareGlRenderer('llvmpipe (LLVM 15.0.7, 256 bits)'), true);
  assert.equal(detectSoftwareGlRenderer('Microsoft Basic Render Driver'), true);
  assert.equal(detectSoftwareGlRenderer(''), true);
  assert.equal(detectSoftwareGlRenderer(null), true);

  assert.equal(detectSoftwareGlRenderer('ANGLE (Apple, Apple M2 Pro, OpenGL 4.1)'), false);
  assert.equal(detectSoftwareGlRenderer('NVIDIA GeForce RTX 4070/PCIe/SSE2'), false);
  assert.equal(detectSoftwareGlRenderer('AMD Radeon RX 6800 XT'), false);
});

test('computeBassEqEnergy computes bounded zero-allocation bass energy and returns 0 when inactive', () => {
  const quiet = new Array(32).fill(0);
  const loud = new Array(32).fill(0);
  loud[0] = 0.9;
  loud[1] = 0.85;
  loud[2] = 0.8;
  loud[3] = 0.7;
  loud[4] = 0.5;

  assert.equal(computeBassEqEnergy(loud, false), 0);
  assert.equal(computeBassEqEnergy(quiet, true), 0);
  const loudEnergy = computeBassEqEnergy(loud, true);
  assert.ok(loudEnergy > 0.5 && loudEnergy <= 1, `expected strong bass energy, got ${loudEnergy}`);

  // Raw uint8 mode (0..255)
  const rawBands = new Uint8Array(32);
  rawBands.fill(255, 0, 8);
  assert.equal(computeBassEqEnergy(rawBands, true, false), 1);
});

test('stepBarrelAnimationInPlace damps entrance smoothly, responds to EQ energy, and respects reducedMotion', () => {
  const anim = createBarrelAnimationState(false);
  assert.ok(anim.entranceX > 0.5);
  assert.ok(anim.scale < 1);

  for (let i = 0; i < 60; i++) {
    stepBarrelAnimationInPlace(anim, 0.8, 1 / 60, false);
  }

  assert.ok(Math.abs(anim.entranceX) < 0.02, `entranceX should settle near 0, got ${anim.entranceX}`);
  assert.ok(Math.abs(1 - anim.scale) < 0.02, `scale should settle near 1, got ${anim.scale}`);
  assert.ok(anim.rimBoost > 0.5, 'active EQ energy should boost golden rim');
  assert.ok(anim.brassEmissive > 0.15, 'active EQ energy should brighten brass shimmer');

  // Triggering a new barrel re-applies entrance glide
  triggerBarrelEntranceInPlace(anim, false);
  assert.ok(anim.entranceX > 0.4);

  // Reduced motion holds steady static hero pose
  const reduced = createBarrelAnimationState(true);
  triggerBarrelEntranceInPlace(reduced, true);
  stepBarrelAnimationInPlace(reduced, 0.5, 0.05, true);
  assert.equal(reduced.posX, 0);
  assert.equal(reduced.posY, 0);
  assert.equal(reduced.scale, 1);
});
