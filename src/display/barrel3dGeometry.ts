import * as THREE from 'three';
import {
  BARREL_DIMENSIONS,
  buildBarrelLatheProfile,
  buildBrassHoopProfile,
  buildMedallionBezelProfile,
  getBarrelNumberLayout,
} from './barrel3dMath';

export interface HeroBarrelRig {
  /** Root group containing the 9+ part turned wooden & brass barrel */
  barrelGroup: THREE.Group;
  /** Grounded studio contact shadow disc (kept beneath the floating barrel) */
  contactShadowMesh: THREE.Mesh;
  /** Brass materials whose subtle warm emissive shimmer responds to live EQ energy */
  reactiveBrassMaterials: THREE.MeshPhysicalMaterial[];
  /** Regenerates dynamic front & top-cap number textures and disposes previous GPU textures */
  updateNumber: (barrelNumber: number) => void;
  /** Releases every geometry, material, and CanvasTexture owned by this rig */
  dispose: () => void;
}

/** Deterministic fast PRNG for consistent procedural wood grain across mounts */
function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates procedural turned birch/beech hardwood albedo (sRGB) and roughness/bump (linear) textures.
 * Zero external image dependencies.
 */
function createWoodTextures(maxAnisotropy: number): {
  albedoMap: THREE.CanvasTexture;
  roughnessBumpMap: THREE.CanvasTexture;
} {
  const width = 512;
  const height = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d');

  if (aCtx && rCtx) {
    // Rich natural honey-beech / amber birch hardwood base tone (pops cleanly off warm cream backdrop)
    const baseGrad = aCtx.createLinearGradient(0, 0, width, 0);
    baseGrad.addColorStop(0, '#BA8046');
    baseGrad.addColorStop(0.24, '#CA9256');
    baseGrad.addColorStop(0.52, '#AD733B');
    baseGrad.addColorStop(0.76, '#C48B50');
    baseGrad.addColorStop(1, '#BA8046');
    aCtx.fillStyle = baseGrad;
    aCtx.fillRect(0, 0, width, height);

    // Base satin-matte wood roughness (values ~160–215 in 0..255)
    rCtx.fillStyle = 'rgb(184, 184, 184)';
    rCtx.fillRect(0, 0, width, height);

    const rand = createSeededRng(20261201);

    // Vertical organic hardwood cathedral grain bands (seamless horizontally via 2*PI harmonics)
    for (let x = 0; x < width; x++) {
      const u = (x / width) * Math.PI * 2;
      const bandA = Math.sin(u * 5 + 0.4) * 0.5 + 0.5;
      const bandB = Math.sin(u * 13 + Math.sin(u * 3) * 1.4) * 0.5 + 0.5;
      const fine = Math.sin(u * 37 + 1.2) * 0.5 + 0.5;
      const fiber = bandA * 0.42 + bandB * 0.38 + fine * 0.2;

      if (fiber > 0.55) {
        const alpha = (fiber - 0.55) * 0.58;
        aCtx.fillStyle = `rgba(98, 56, 22, ${alpha.toFixed(3)})`;
        aCtx.fillRect(x, 0, 1, height);

        const rAlpha = (fiber - 0.55) * 0.62;
        rCtx.fillStyle = `rgba(232, 232, 232, ${rAlpha.toFixed(3)})`;
        rCtx.fillRect(x, 0, 1, height);
      } else if (fiber < 0.36) {
        const alpha = (0.36 - fiber) * 0.42;
        aCtx.fillStyle = `rgba(229, 184, 126, ${alpha.toFixed(3)})`;
        aCtx.fillRect(x, 0, 1, height);

        const rAlpha = (0.36 - fiber) * 0.45;
        rCtx.fillStyle = `rgba(136, 136, 136, ${rAlpha.toFixed(3)})`;
        rCtx.fillRect(x, 0, 1, height);
      }
    }

    // Sinusoidal wood grain streaks and medullary hardwood rays
    for (let i = 0; i < 145; i++) {
      const startX = rand() * width;
      const strokeW = 0.8 + rand() * 2.1;
      const phase = rand() * Math.PI * 2;
      const amp = 2 + rand() * 7;
      const dark = rand() > 0.32;

      aCtx.strokeStyle = dark
        ? `rgba(88, 48, 18, ${(0.14 + rand() * 0.18).toFixed(3)})`
        : `rgba(232, 190, 136, ${(0.09 + rand() * 0.13).toFixed(3)})`;
      aCtx.lineWidth = strokeW;
      rCtx.strokeStyle = dark ? 'rgba(224, 224, 224, 0.24)' : 'rgba(136, 136, 136, 0.18)';
      rCtx.lineWidth = strokeW;

      aCtx.beginPath();
      rCtx.beginPath();
      for (let y = 0; y <= height; y += 24) {
        const wave = Math.sin((y / height) * Math.PI * 2 + phase) * amp;
        const px = startX + wave;
        if (y === 0) {
          aCtx.moveTo(px, y);
          rCtx.moveTo(px, y);
        } else {
          aCtx.lineTo(px, y);
          rCtx.lineTo(px, y);
        }
      }
      aCtx.stroke();
      rCtx.stroke();
    }

    // Delicate horizontal lathe-turned wood rings (authentic wood-turning micro-lines)
    for (let y = 0; y < height; y += 3) {
      const n = rand();
      if (n > 0.58) {
        const alpha = (n - 0.58) * 0.18;
        aCtx.fillStyle = `rgba(82, 46, 18, ${alpha.toFixed(3)})`;
        aCtx.fillRect(0, y, width, 1);
        rCtx.fillStyle = `rgba(218, 218, 218, ${(alpha * 1.6).toFixed(3)})`;
        rCtx.fillRect(0, y, width, 1);
      }
    }

    // Ambient occlusion darkening near top/bottom shoulders & carved lathe grooves
    const verticalAo = aCtx.createLinearGradient(0, 0, 0, height);
    verticalAo.addColorStop(0, 'rgba(62, 34, 12, 0.34)');
    verticalAo.addColorStop(0.14, 'rgba(62, 34, 12, 0.12)');
    verticalAo.addColorStop(0.5, 'rgba(245, 218, 174, 0.07)');
    verticalAo.addColorStop(0.86, 'rgba(62, 34, 12, 0.12)');
    verticalAo.addColorStop(1, 'rgba(62, 34, 12, 0.34)');
    aCtx.fillStyle = verticalAo;
    aCtx.fillRect(0, 0, width, height);
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.anisotropy = maxAnisotropy;
  albedoMap.needsUpdate = true;

  const roughnessBumpMap = new THREE.CanvasTexture(roughCanvas);
  roughnessBumpMap.colorSpace = THREE.NoColorSpace;
  roughnessBumpMap.wrapS = THREE.RepeatWrapping;
  roughnessBumpMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessBumpMap.anisotropy = maxAnisotropy;
  roughnessBumpMap.needsUpdate = true;

  return { albedoMap, roughnessBumpMap };
}

/**
 * Draws optically centered digits with exact manual kerning so both single digits (`7`)
 * and wide double digits (`88`) stay crisp and centered on every browser engine.
 */
function drawCenteredBarrelDigits(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  letterSpacingPx: number,
  maxWidthPx: number,
  mode: 'fill' | 'stroke' = 'fill',
): void {
  if (text.length <= 1 || letterSpacingPx === 0) {
    if (mode === 'stroke') {
      ctx.strokeText(text, cx, cy, maxWidthPx);
    } else {
      ctx.fillText(text, cx, cy, maxWidthPx);
    }
    return;
  }

  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const rawTotal = widths.reduce((sum, w) => sum + w, 0) + letterSpacingPx * (chars.length - 1);
  const fitScale = rawTotal > maxWidthPx ? maxWidthPx / rawTotal : 1;

  ctx.save();
  ctx.translate(cx, cy);
  if (fitScale < 1) {
    ctx.scale(fitScale, 1);
  }

  let cursorX = -rawTotal / 2;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    if (mode === 'stroke') {
      ctx.strokeText(chars[i], cursorX, 0);
    } else {
      ctx.fillText(chars[i], cursorX, 0);
    }
    cursorX += widths[i] + letterSpacingPx;
  }
  ctx.restore();
}

/**
 * Generates a high-DPI (512x512) ivory/cream medallion or end-cap CanvasTexture
 * with engraved antique-gold rings and a razor-sharp high-contrast dark-spruce numeral (`1`–`90`).
 */
export function createBarrelNumberTexture(
  barrelNumber: number,
  maxAnisotropy: number,
  variant: 'front' | 'cap',
): THREE.CanvasTexture {
  const size = 512;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Warm lacquered cream/ivory parchment disc
    const bgGrad = ctx.createRadialGradient(cx - 28, cy - 36, 26, cx, cy, size * 0.52);
    bgGrad.addColorStop(0, '#FFFBF2');
    bgGrad.addColorStop(0.62, '#F7EEDB');
    bgGrad.addColorStop(0.9, '#E9D9BB');
    bgGrad.addColorStop(1, '#D7C19B');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size, size);

    // Subtle concentric lathe-turn wood polish rings on the cream inlay
    ctx.strokeStyle = 'rgba(176, 138, 66, 0.08)';
    ctx.lineWidth = 1.5;
    for (let r = 36; r < 238; r += 18) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Outer engraved antique-gold double border
    ctx.strokeStyle = '#B8862D';
    ctx.lineWidth = variant === 'front' ? 9 : 11;
    ctx.beginPath();
    ctx.arc(cx, cy, 224, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(235, 198, 114, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 214, 0, Math.PI * 2);
    ctx.stroke();

    // Inner delicate spruce-gold hairline framing the numeral
    ctx.strokeStyle = 'rgba(21, 59, 46, 0.24)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 200, 0, Math.PI * 2);
    ctx.stroke();

    // Four fine festive gold cardinal diamond accents along the ring
    const diamondR = 214;
    const diamondSize = variant === 'front' ? 7 : 6;
    ctx.fillStyle = '#B8862D';
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2;
      const dx = cx + Math.cos(ang) * diamondR;
      const dy = cy + Math.sin(ang) * diamondR;
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-diamondSize / 2, -diamondSize / 2, diamondSize, diamondSize);
      ctx.restore();
    }

    // High-contrast crisp numeral (1..90) sized for 15–20m projector legibility
    const layout = getBarrelNumberLayout(barrelNumber, size, variant);
    ctx.font = `800 ${layout.fontSizePx}px 'Manrope', 'Golos Text', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const textY = cy + layout.centerYOffsetPx;

    // Subtle warm paper-emboss lower highlight
    ctx.fillStyle = 'rgba(255, 252, 245, 0.82)';
    drawCenteredBarrelDigits(
      ctx,
      layout.text,
      cx,
      textY + 4,
      layout.letterSpacingPx,
      layout.maxWidthPx,
    );

    // Primary deep spruce-espresso ink numeral (>= 10:1 contrast on warm cream)
    ctx.fillStyle = '#123328';
    drawCenteredBarrelDigits(
      ctx,
      layout.text,
      cx,
      textY,
      layout.letterSpacingPx,
      layout.maxWidthPx,
    );

    // Subtle deep-spruce crisp hairline contour on both single- and double-digit numerals
    ctx.strokeStyle = 'rgba(20, 44, 34, 0.16)';
    ctx.lineWidth = 2;
    drawCenteredBarrelDigits(
      ctx,
      layout.text,
      cx,
      textY,
      layout.letterSpacingPx,
      layout.maxWidthPx,
      'stroke',
    );
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Soft radial warm-spruce/espresso contact shadow beneath the floating barrel */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, size * 0.48);
    grad.addColorStop(0, 'rgba(24, 22, 16, 0.72)');
    grad.addColorStop(0.38, 'rgba(32, 30, 22, 0.42)');
    grad.addColorStop(0.72, 'rgba(46, 40, 28, 0.14)');
    grad.addColorStop(1, 'rgba(46, 40, 28, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Assembles the composite 10-part procedural 3D wooden+brass Russian lotto barrel (`THREE.Group`)
 * plus its studio contact shadow plane and clean disposal/number-update controllers.
 */
export function buildHeroBarrelRig(
  initialNumber: number,
  maxAnisotropy: number,
  castShadow: boolean,
): HeroBarrelRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const { albedoMap, roughnessBumpMap } = createWoodTextures(maxAnisotropy);
  ownedTextures.push(albedoMap, roughnessBumpMap);

  const woodMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: albedoMap,
      roughnessMap: roughnessBumpMap,
      bumpMap: roughnessBumpMap,
      bumpScale: 0.022,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.42,
    }),
  );

  // Brushed antique-brass hoops (roughness delta >= 0.5 vs wood!)
  const hoopBrassMaterial = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdcb052,
      metalness: 0.92,
      roughness: 0.22,
      clearcoat: 0.35,
      clearcoatRoughness: 0.24,
      emissive: new THREE.Color(0x9a6b1a),
      emissiveIntensity: 0.05,
      envMapIntensity: 1.35,
    }),
  );

  // Slightly brighter turned gold medallion bezel
  const bezelBrassMaterial = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6be63,
      metalness: 0.94,
      roughness: 0.18,
      clearcoat: 0.45,
      clearcoatRoughness: 0.18,
      emissive: new THREE.Color(0xa6731e),
      emissiveIntensity: 0.06,
      envMapIntensity: 1.45,
    }),
  );

  // Fine inlaid groove gold trim
  const trimBrassMaterial = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xc99638,
      metalness: 0.88,
      roughness: 0.26,
      emissive: new THREE.Color(0x7c5312),
      emissiveIntensity: 0.04,
      envMapIntensity: 1.2,
    }),
  );

  let frontNumberTexture = createBarrelNumberTexture(initialNumber, maxAnisotropy, 'front');
  let capNumberTexture = createBarrelNumberTexture(initialNumber, maxAnisotropy, 'cap');

  const frontFaceMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: frontNumberTexture,
      roughness: 0.52,
      metalness: 0.02,
      envMapIntensity: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const topCapMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: capNumberTexture,
      roughness: 0.58,
      metalness: 0.03,
      envMapIntensity: 0.65,
    }),
  );

  const bottomCapMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeedfc2,
      roughness: 0.66,
      metalness: 0.02,
      envMapIntensity: 0.55,
    }),
  );

  const barrelGroup = new THREE.Group();
  barrelGroup.name = 'RussianLottoHeroBarrel';

  // 1. Primary Silhouette: Turned Birch/Beech Wooden Barrel Body (LatheGeometry)
  const lathePoints = buildBarrelLatheProfile(36).map((pt) => new THREE.Vector2(pt.r, pt.y));
  const bodyGeo = trackGeo(new THREE.LatheGeometry(lathePoints, 56));
  bodyGeo.computeVertexNormals();
  const bodyMesh = new THREE.Mesh(bodyGeo, woodMaterial);
  bodyMesh.name = 'BarrelWoodBody';
  bodyMesh.castShadow = castShadow;
  bodyMesh.receiveShadow = castShadow;
  barrelGroup.add(bodyMesh);

  // 2. Top Recessed Ivory End-Cap with Dynamic Barrel Number & Engraved Gold Ring
  const capRadius = BARREL_DIMENSIONS.endInnerRadius + 0.004;
  const topCapGeo = trackGeo(new THREE.CircleGeometry(capRadius, 48));
  const topCapMesh = new THREE.Mesh(topCapGeo, topCapMaterial);
  topCapMesh.name = 'BarrelTopCap';
  topCapMesh.rotation.x = -Math.PI / 2;
  topCapMesh.position.y = BARREL_DIMENSIONS.halfHeight - BARREL_DIMENSIONS.endCapRecess + 0.008;
  topCapMesh.receiveShadow = castShadow;
  barrelGroup.add(topCapMesh);

  // 3. Bottom Recessed Cream End-Cap
  const bottomCapGeo = trackGeo(new THREE.CircleGeometry(capRadius, 48));
  const bottomCapMesh = new THREE.Mesh(bottomCapGeo, bottomCapMaterial);
  bottomCapMesh.name = 'BarrelBottomCap';
  bottomCapMesh.rotation.x = Math.PI / 2;
  bottomCapMesh.position.y = -(BARREL_DIMENSIONS.halfHeight - BARREL_DIMENSIONS.endCapRecess + 0.008);
  barrelGroup.add(bottomCapMesh);

  // 4 & 5. Upper & Lower Chamfered Brushed-Brass Hoops
  const upperHoopPts = buildBrassHoopProfile(
    BARREL_DIMENSIONS.hoopY,
    BARREL_DIMENSIONS.hoopHalfHeight,
    0.648,
    0.718,
  ).map((pt) => new THREE.Vector2(pt.r, pt.y));
  const upperHoopGeo = trackGeo(new THREE.LatheGeometry(upperHoopPts, 56));
  upperHoopGeo.computeVertexNormals();
  const upperHoopMesh = new THREE.Mesh(upperHoopGeo, hoopBrassMaterial);
  upperHoopMesh.name = 'UpperBrassHoop';
  upperHoopMesh.castShadow = castShadow;
  upperHoopMesh.receiveShadow = castShadow;
  barrelGroup.add(upperHoopMesh);

  const lowerHoopPts = buildBrassHoopProfile(
    -BARREL_DIMENSIONS.hoopY,
    BARREL_DIMENSIONS.hoopHalfHeight,
    0.648,
    0.718,
  ).map((pt) => new THREE.Vector2(pt.r, pt.y));
  const lowerHoopGeo = trackGeo(new THREE.LatheGeometry(lowerHoopPts, 56));
  lowerHoopGeo.computeVertexNormals();
  const lowerHoopMesh = new THREE.Mesh(lowerHoopGeo, hoopBrassMaterial);
  lowerHoopMesh.name = 'LowerBrassHoop';
  lowerHoopMesh.castShadow = castShadow;
  lowerHoopMesh.receiveShadow = castShadow;
  barrelGroup.add(lowerHoopMesh);

  // 6 & 7. Upper & Lower Fine Antique-Gold Decorative Groove Trim Rings (seated cleanly in the carved v-groove)
  const grooveTrimGeo = trackGeo(new THREE.TorusGeometry(0.656, 0.014, 14, 56));
  const upperGrooveTrim = new THREE.Mesh(grooveTrimGeo, trimBrassMaterial);
  upperGrooveTrim.name = 'UpperGrooveGoldTrim';
  upperGrooveTrim.rotation.x = Math.PI / 2;
  upperGrooveTrim.position.y = BARREL_DIMENSIONS.grooveY;
  barrelGroup.add(upperGrooveTrim);

  const lowerGrooveTrim = new THREE.Mesh(grooveTrimGeo, trimBrassMaterial);
  lowerGrooveTrim.name = 'LowerGrooveGoldTrim';
  lowerGrooveTrim.rotation.x = Math.PI / 2;
  lowerGrooveTrim.position.y = -BARREL_DIMENSIONS.grooveY;
  barrelGroup.add(lowerGrooveTrim);

  // 8. Top Cap Recessed Brass Rim Ring (delicate heirloom bevel framing the top cap)
  const topRimGeo = trackGeo(new THREE.TorusGeometry(BARREL_DIMENSIONS.endInnerRadius + 0.008, 0.013, 14, 48));
  const topRimMesh = new THREE.Mesh(topRimGeo, trimBrassMaterial);
  topRimMesh.name = 'TopCapBrassRim';
  topRimMesh.rotation.x = Math.PI / 2;
  topRimMesh.position.y = BARREL_DIMENSIONS.halfHeight - 0.012;
  barrelGroup.add(topRimMesh);

  // 9. Sculpted Front Hero Medallion Brass Bezel (deeply seated into the curved barrel belly -> zero gap!)
  const bezelPts = buildMedallionBezelProfile(0.425, 0.482, 0.252).map(
    (pt) => new THREE.Vector2(pt.r, pt.y),
  );
  const frontBezelGeo = trackGeo(new THREE.LatheGeometry(bezelPts, 56));
  frontBezelGeo.computeVertexNormals();
  const frontBezelMesh = new THREE.Mesh(frontBezelGeo, bezelBrassMaterial);
  frontBezelMesh.name = 'FrontMedallionBezel';
  frontBezelMesh.rotation.x = Math.PI / 2;
  frontBezelMesh.position.set(0, 0, 0.53);
  frontBezelMesh.castShadow = castShadow;
  frontBezelMesh.receiveShadow = castShadow;
  barrelGroup.add(frontBezelMesh);

  // 10. Front Hero High-DPI Number Medallion Face (cleanly recessed just inside the brass lip)
  const frontFaceGeo = trackGeo(new THREE.CircleGeometry(0.432, 56));
  const frontFaceMesh = new THREE.Mesh(frontFaceGeo, frontFaceMaterial);
  frontFaceMesh.name = 'FrontMedallionNumberFace';
  frontFaceMesh.position.set(0, 0, 0.772);
  frontFaceMesh.receiveShadow = castShadow;
  barrelGroup.add(frontFaceMesh);

  // Soft radial studio contact shadow beneath the floating barrel
  const shadowTexture = createContactShadowTexture();
  ownedTextures.push(shadowTexture);
  const contactShadowGeo = trackGeo(new THREE.CircleGeometry(1.16, 40));
  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
  );
  const contactShadowMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadowMesh.name = 'StudioContactShadow';
  contactShadowMesh.rotation.x = -Math.PI / 2;
  contactShadowMesh.position.set(0, BARREL_DIMENSIONS.contactShadowY, 0);

  const updateNumber = (nextNumber: number) => {
    const nextFront = createBarrelNumberTexture(nextNumber, maxAnisotropy, 'front');
    const nextCap = createBarrelNumberTexture(nextNumber, maxAnisotropy, 'cap');

    const prevFront = frontNumberTexture;
    const prevCap = capNumberTexture;

    frontNumberTexture = nextFront;
    capNumberTexture = nextCap;

    frontFaceMaterial.map = nextFront;
    frontFaceMaterial.needsUpdate = true;

    topCapMaterial.map = nextCap;
    topCapMaterial.needsUpdate = true;

    // Immediately dispose superseded GPU CanvasTextures to prevent leaks
    prevFront.dispose();
    prevCap.dispose();
  };

  const dispose = () => {
    frontNumberTexture.dispose();
    capNumberTexture.dispose();
    for (const tex of ownedTextures) {
      tex.dispose();
    }
    for (const mat of materials) {
      mat.dispose();
    }
    for (const geo of geometries) {
      geo.dispose();
    }
  };

  return {
    barrelGroup,
    contactShadowMesh,
    reactiveBrassMaterials: [hoopBrassMaterial, bezelBrassMaterial, trimBrassMaterial],
    updateNumber,
    dispose,
  };
}
