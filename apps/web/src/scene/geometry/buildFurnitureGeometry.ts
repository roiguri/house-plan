import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  resolvePartMotionToMeters,
  type CompoundPart,
  type PlacedItem,
  type ResolvedPartMotion,
} from '@house-plan/shared';

const MM_TO_M = 0.001;

export interface FurniturePart {
  geometry: THREE.BufferGeometry;
  color: string;
  roughness: number;
  metalness: number;
  opacity?: number;
  transparent?: boolean;
  isPhotoSurface?: boolean;
  isGlow?: boolean;
  motion?: ResolvedPartMotion;
}

export type FurnitureGeometryInput = Pick<
  PlacedItem,
  'recipe' | 'widthMm' | 'depthMm' | 'heightMm' | 'primaryColor' | 'accentColor'
> & {
  renderMode?: PlacedItem['renderMode'];
  compoundParts?: CompoundPart[];
};

function ensureIndexed(geom: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geom.getIndex()) {
    const pos = geom.getAttribute('position');
    const count = pos.count;
    const indices =
      count > 65_535 ? new Uint32Array(count) : new Uint16Array(count);
    for (let i = 0; i < count; i++) {
      indices[i] = i;
    }
    geom.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  return geom;
}

function makeBox(
  wM: number,
  hM: number,
  dM: number,
  cxM: number,
  cyM: number,
  czM: number,
): THREE.BufferGeometry {
  const safeW = Math.max(0.012, wM);
  const safeH = Math.max(0.012, hM);
  const safeD = Math.max(0.012, dM);
  const geom = new THREE.BoxGeometry(safeW, safeH, safeD);
  geom.translate(cxM, cyM, czM);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function makeRoundedBox(
  wM: number,
  hM: number,
  dM: number,
  cxM: number,
  cyM: number,
  czM: number,
  radiusM = 0.018,
  segments = 2,
): THREE.BufferGeometry {
  const safeW = Math.max(0.015, wM);
  const safeH = Math.max(0.012, hM);
  const safeD = Math.max(0.015, dM);
  const clampedRadius = Math.max(
    0.002,
    Math.min(radiusM, safeW * 0.34, safeH * 0.34, safeD * 0.34),
  );
  const geom = ensureIndexed(
    new RoundedBoxGeometry(safeW, safeH, safeD, segments, clampedRadius),
  );
  geom.translate(cxM, cyM, czM);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function makeCylinder(
  topRadiusM: number,
  bottomRadiusM: number,
  hM: number,
  cxM: number,
  cyM: number,
  czM: number,
  radialSegments = 16,
): THREE.BufferGeometry {
  const safeTop = Math.max(0.008, topRadiusM);
  const safeBot = Math.max(0.008, bottomRadiusM);
  const safeH = Math.max(0.015, hM);
  const geom = new THREE.CylinderGeometry(safeTop, safeBot, safeH, radialSegments);
  geom.translate(cxM, cyM, czM);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function makeEllipsoid(
  wM: number,
  hM: number,
  dM: number,
  cxM: number,
  cyM: number,
  czM: number,
): THREE.BufferGeometry {
  const sx = Math.max(0.015, wM);
  const sy = Math.max(0.015, hM);
  const sz = Math.max(0.015, dM);
  const geom = new THREE.SphereGeometry(0.5, 24, 16);
  geom.scale(sx, sy, sz);
  const norm = geom.getAttribute('normal');
  for (let i = 0; i < norm.count; i++) {
    const nx = norm.getX(i) / sx;
    const ny = norm.getY(i) / sy;
    const nz = norm.getZ(i) / sz;
    const len = Math.hypot(nx, ny, nz) || 1;
    norm.setXYZ(i, nx / len, ny / len, nz / len);
  }
  norm.needsUpdate = true;
  geom.translate(cxM, cyM, czM);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function sanitizeNormals(geom: THREE.BufferGeometry): THREE.BufferGeometry {
  const norm = geom.getAttribute('normal');
  if (!norm) {
    geom.computeVertexNormals();
    return geom;
  }
  let patched = false;
  for (let i = 0; i < norm.count; i++) {
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    const len = Math.hypot(nx, ny, nz);
    if (!Number.isFinite(len) || len < 1e-4) {
      norm.setXYZ(i, 0, 1, 0);
      patched = true;
    } else if (Math.abs(len - 1) > 0.02) {
      norm.setXYZ(i, nx / len, ny / len, nz / len);
      patched = true;
    }
  }
  if (patched) norm.needsUpdate = true;
  return geom;
}

function makeDome(wM: number, hM: number, dM: number): THREE.BufferGeometry {
  const sx = Math.max(0.015, wM);
  const sy = Math.max(0.015, hM);
  const sz = Math.max(0.015, dM);
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.0005, -0.5)];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (Math.PI * 0.5);
    pts.push(new THREE.Vector2(Math.max(0.0005, Math.cos(t) * 0.5), -0.5 + Math.sin(t)));
  }
  const geom = ensureIndexed(new THREE.LatheGeometry(pts, 24));
  geom.scale(sx, sy, sz);
  geom.computeVertexNormals();
  return sanitizeNormals(geom);
}

function makeLathePart(
  wM: number,
  hM: number,
  dM: number,
  profile?: Array<{ r: number; y: number }>,
): THREE.BufferGeometry {
  const sx = Math.max(0.015, wM);
  const sy = Math.max(0.015, hM);
  const sz = Math.max(0.015, dM);
  const baseR = Math.min(sx, sz);

  if (!profile || profile.length < 2) {
    return makeCylinder(baseR * 0.45, baseR * 0.35, sy, 0, 0, 0, 20);
  }

  const pts: THREE.Vector2[] = [];
  const firstY = (profile[0]!.y - 0.5) * sy;
  if (profile[0]!.r > 0.002) {
    pts.push(new THREE.Vector2(0.0005, firstY));
  }
  for (const p of profile) {
    pts.push(new THREE.Vector2(Math.max(0.0005, p.r * baseR), (p.y - 0.5) * sy));
  }
  const last = profile[profile.length - 1]!;
  if (last.r > 0.002) {
    pts.push(new THREE.Vector2(0.0005, (last.y - 0.5) * sy));
  }

  const geom = ensureIndexed(new THREE.LatheGeometry(pts, 24));
  if (baseR > 0.001 && (Math.abs(sx - baseR) > 0.002 || Math.abs(sz - baseR) > 0.002)) {
    geom.scale(sx / baseR, 1, sz / baseR);
  }
  geom.computeVertexNormals();
  return sanitizeNormals(geom);
}

function makeExtrudePart(
  wM: number,
  hM: number,
  dM: number,
  polygon?: Array<{ x: number; y: number }>,
  bevelM = 0.008,
): THREE.BufferGeometry {
  const sx = Math.max(0.015, wM);
  const sy = Math.max(0.015, hM);
  const sz = Math.max(0.012, dM);

  if (!polygon || polygon.length < 3) {
    return makeRoundedBox(sx, sy, sz, 0, 0, 0, bevelM, 2);
  }

  const shape = new THREE.Shape();
  shape.moveTo(polygon[0]!.x * sx, polygon[0]!.y * sy);
  for (let i = 1; i < polygon.length; i++) {
    shape.lineTo(polygon[i]!.x * sx, polygon[i]!.y * sy);
  }
  shape.closePath();

  const safeBevel = Math.max(0, Math.min(bevelM, sx * 0.12, sy * 0.12, sz * 0.28));
  const depth = Math.max(0.008, sz - safeBevel * 2);
  const geom = ensureIndexed(
    new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: safeBevel >= 0.002,
      bevelThickness: safeBevel,
      bevelSize: safeBevel,
      bevelSegments: 2,
      curveSegments: 8,
    }),
  );
  geom.translate(0, 0, -depth * 0.5);
  geom.computeVertexNormals();
  return geom;
}

function makeTubePart(
  wM: number,
  hM: number,
  dM: number,
  path?: Array<{ x: number; y: number; z: number }>,
  tubeRadiusFrac = 0.08,
): THREE.BufferGeometry {
  const sx = Math.max(0.015, wM);
  const sy = Math.max(0.015, hM);
  const sz = Math.max(0.015, dM);

  const pts: THREE.Vector3[] = [];
  for (const p of path ?? []) {
    const v = new THREE.Vector3(p.x * sx, p.y * sy, p.z * sz);
    if (pts.length === 0 || pts[pts.length - 1]!.distanceTo(v) > 0.002) {
      pts.push(v);
    }
  }
  if (pts.length < 2) {
    const r = Math.max(0.006, Math.min(sx, sz) * 0.2);
    return makeCylinder(r, r, sy, 0, 0, 0, 14);
  }

  const curve = new THREE.CatmullRomCurve3(pts);
  const radius = Math.max(0.005, Math.min(0.18, tubeRadiusFrac * Math.min(sx, sy, sz)));
  const tubularSegments = Math.max(12, Math.min(48, pts.length * 8));
  const geom = ensureIndexed(new THREE.TubeGeometry(curve, tubularSegments, radius, 12, false));
  geom.computeVertexNormals();
  return geom;
}

function addPart(
  parts: FurniturePart[],
  wM: number,
  hM: number,
  dM: number,
  cxM: number,
  cyM: number,
  czM: number,
  color: string,
  roughness = 0.78,
  metalness = 0.04,
  opacity?: number,
  isPhotoSurface?: boolean,
): void {
  parts.push({
    geometry: makeBox(wM, hM, dM, cxM, cyM, czM),
    color,
    roughness,
    metalness,
    opacity,
    transparent: opacity !== undefined && opacity < 1,
    isPhotoSurface,
  });
}

function addRoundedPart(
  parts: FurniturePart[],
  wM: number,
  hM: number,
  dM: number,
  cxM: number,
  cyM: number,
  czM: number,
  color: string,
  roughness = 0.78,
  metalness = 0.04,
  radiusM = 0.02,
  opacity?: number,
  isPhotoSurface?: boolean,
): void {
  parts.push({
    geometry: makeRoundedBox(wM, hM, dM, cxM, cyM, czM, radiusM, 2),
    color,
    roughness,
    metalness,
    opacity,
    transparent: opacity !== undefined && opacity < 1,
    isPhotoSurface,
  });
}

function addTaperedLegs(
  parts: FurniturePart[],
  wM: number,
  dM: number,
  legH: number,
  legSize: number,
  inset: number,
  color: string,
): void {
  const ox = Math.max(legSize * 0.6, wM * 0.5 - inset - legSize * 0.5);
  const oz = Math.max(legSize * 0.6, dM * 0.5 - inset - legSize * 0.5);
  const topR = legSize * 0.55;
  const botR = legSize * 0.36;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push({
        geometry: makeCylinder(topR, botR, legH, sx * ox, legH * 0.5, sz * oz, 12),
        color,
        roughness: 0.68,
        metalness: 0.06,
      });
    }
  }
}

export function buildCompoundFurnitureParts(
  item: Pick<FurnitureGeometryInput, 'widthMm' | 'depthMm' | 'heightMm'>,
  compoundParts: CompoundPart[],
): FurniturePart[] {
  const wM = Math.max(0.02, item.widthMm * MM_TO_M);
  const dM = Math.max(0.02, item.depthMm * MM_TO_M);
  const hM = Math.max(0.015, item.heightMm * MM_TO_M);

  const built: FurniturePart[] = compoundParts.map((spec) => {
    const pw = Math.max(0.015, spec.widthFrac * wM);
    const ph = Math.max(0.015, spec.heightFrac * hM);
    const pd = Math.max(0.015, spec.depthFrac * dM);
    const cx = spec.cxFrac * wM;
    const rawCy = spec.cyFrac * hM;
    const cy = Math.max(ph * 0.5, rawCy);
    const cz = spec.czFrac * dM;

    let geometry: THREE.BufferGeometry;
    switch (spec.shape) {
      case 'rounded_box':
        geometry = makeRoundedBox(pw, ph, pd, 0, 0, 0, (spec.bevelMm ?? 18) * MM_TO_M, 2);
        break;
      case 'cylinder': {
        const r = Math.min(pw, pd) * 0.5;
        geometry = makeCylinder(r, r, ph, 0, 0, 0, 18);
        break;
      }
      case 'tapered_cylinder': {
        const topR = Math.min(pw, pd) * 0.52;
        const botR = Math.min(pw, pd) * 0.35;
        geometry = makeCylinder(topR, botR, ph, 0, 0, 0, 16);
        break;
      }
      case 'sphere':
        geometry = makeEllipsoid(pw, ph, pd, 0, 0, 0);
        break;
      case 'dome':
        geometry = makeDome(pw, ph, pd);
        break;
      case 'lathe':
        geometry = makeLathePart(pw, ph, pd, spec.profile);
        break;
      case 'extrude':
        geometry = makeExtrudePart(pw, ph, pd, spec.polygon, (spec.bevelMm ?? 10) * MM_TO_M);
        break;
      case 'tube':
        geometry = makeTubePart(pw, ph, pd, spec.path, spec.tubeRadiusFrac);
        break;
      case 'box':
      default:
        geometry = makeBox(pw, ph, pd, 0, 0, 0);
        break;
    }

    if (spec.rotXDeg) geometry.rotateX((spec.rotXDeg * Math.PI) / 180);
    if (spec.rotYDeg) geometry.rotateY((spec.rotYDeg * Math.PI) / 180);
    if (spec.rotZDeg) geometry.rotateZ((spec.rotZDeg * Math.PI) / 180);
    geometry.translate(cx, cy, cz);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    return {
      geometry,
      color: spec.color,
      roughness: spec.roughness,
      metalness: spec.metalness,
      opacity: spec.opacity,
      transparent: spec.opacity !== undefined && spec.opacity < 1,
      isPhotoSurface: spec.role === 'photo_surface',
      isGlow: spec.role === 'glow',
    };
  });

  // Ground assembly tightly to min.y = 0
  let minY = Infinity;
  for (const part of built) {
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) {
      minY = Math.min(minY, part.geometry.boundingBox.min.y);
    }
  }
  const groundShiftY = Number.isFinite(minY) && Math.abs(minY) > 1e-4 ? minY : 0;
  if (groundShiftY !== 0) {
    for (const part of built) {
      part.geometry.translate(0, -groundShiftY, 0);
      part.geometry.computeBoundingBox();
      part.geometry.computeBoundingSphere();
    }
  }

  for (let i = 0; i < built.length; i++) {
    const spec = compoundParts[i];
    if (spec?.motion) {
      built[i]!.motion = resolvePartMotionToMeters(
        spec.motion,
        wM,
        hM,
        dM,
        groundShiftY,
      );
    }
  }

  return built;
}

function buildPhotoFacedBoxParts(
  wM: number,
  dM: number,
  hM: number,
  primary: string,
): FurniturePart[] {
  const parts: FurniturePart[] = [];
  const faceD = Math.min(0.016, Math.max(0.012, dM * 0.08));
  const bodyD = Math.max(0.015, dM - faceD);
  // Carcass/frame spanning [-dM/2 .. dM/2 - faceD]
  addRoundedPart(parts, wM, hM, bodyD, 0, hM * 0.5, -faceD * 0.5, primary, 0.72, 0.04, 0.006);
  // Crisp front elevation photo plane at +Z
  addPart(
    parts,
    Math.max(0.04, wM - 0.012),
    Math.max(0.04, hM - 0.012),
    faceD,
    0,
    hM * 0.5,
    dM * 0.5 - faceD * 0.5,
    '#FFFFFF',
    0.78,
    0.02,
    undefined,
    true,
  );
  return parts;
}

export function buildFurnitureParts(item: FurnitureGeometryInput): FurniturePart[] {
  if (item.renderMode === 'compound' && item.compoundParts && item.compoundParts.length > 0) {
    return buildCompoundFurnitureParts(item, item.compoundParts);
  }

  const wM = Math.max(0.02, item.widthMm * MM_TO_M);
  const dM = Math.max(0.02, item.depthMm * MM_TO_M);
  const hM = Math.max(0.015, item.heightMm * MM_TO_M);
  const primary = item.primaryColor || '#E4DDD2';
  const accent = item.accentColor || '#C7A27C';

  if (
    item.renderMode === 'photo_mapped' &&
    item.recipe !== 'rug' &&
    item.recipe !== 'wall_art' &&
    item.recipe !== 'mirror'
  ) {
    return buildPhotoFacedBoxParts(wM, dM, hM, primary);
  }

  const parts: FurniturePart[] = [];

  switch (item.recipe) {
    case 'sofa':
    case 'armchair': {
      const legH = Math.min(0.14, hM * 0.17);
      const seatH = Math.min(0.24, hM * 0.3);
      const armW = Math.min(0.16, wM * 0.14);
      const backD = Math.min(0.2, dM * 0.24);
      addTaperedLegs(parts, wM, dM, legH, 0.052, 0.05, accent);
      // Beveled base platform
      addRoundedPart(parts, wM, 0.12, dM, 0, legH + 0.06, 0, accent, 0.72, 0.03, 0.016);
      // Soft pillowed seat cushions spanning inner width
      const innerSeatW = Math.max(0.1, wM - armW * 2);
      const cushionCount = item.recipe === 'sofa' && innerSeatW > 1.2 ? 3 : 1;
      const eachW = (innerSeatW - 0.015 * (cushionCount - 1)) / cushionCount;
      for (let c = 0; c < cushionCount; c++) {
        const cx = -innerSeatW * 0.5 + eachW * 0.5 + c * (eachW + 0.015);
        addRoundedPart(
          parts,
          eachW,
          seatH,
          Math.max(0.1, dM - backD * 0.5),
          cx,
          legH + 0.12 + seatH * 0.5,
          backD * 0.25,
          primary,
          0.88,
          0.02,
          0.032,
        );
      }
      // Sculpted rounded backrest at -Z
      addRoundedPart(
        parts,
        wM,
        Math.max(0.15, hM - legH),
        backD,
        0,
        legH + (hM - legH) * 0.5,
        -dM * 0.5 + backD * 0.5,
        primary,
        0.88,
        0.02,
        0.032,
      );
      // Sculpted left & right armrests
      const armH = Math.min(hM * 0.72, legH + seatH + 0.24);
      addRoundedPart(parts, armW, armH - legH, dM, -wM * 0.5 + armW * 0.5, legH + (armH - legH) * 0.5, 0, primary, 0.88, 0.02, 0.028);
      addRoundedPart(parts, armW, armH - legH, dM, wM * 0.5 - armW * 0.5, legH + (armH - legH) * 0.5, 0, primary, 0.88, 0.02, 0.028);
      break;
    }

    case 'bed': {
      const legH = 0.12;
      const frameH = 0.2;
      const mattressH = Math.min(0.26, hM * 0.28);
      const headD = Math.min(0.14, dM * 0.08);
      addTaperedLegs(parts, wM, dM, legH, 0.06, 0.06, accent);
      addRoundedPart(parts, wM, frameH, dM, 0, legH + frameH * 0.5, 0, accent, 0.72, 0.03, 0.02);
      addRoundedPart(parts, wM, hM - legH, headD, 0, legH + (hM - legH) * 0.5, -dM * 0.5 + headD * 0.5, primary, 0.84, 0.02, 0.028);
      const matY = legH + frameH;
      const matD = Math.max(0.4, dM - headD);
      addRoundedPart(parts, wM * 0.96, mattressH, matD, 0, matY + mattressH * 0.5, headD * 0.5, '#FAF8F5', 0.9, 0.01, 0.035);
      const pillowW = Math.min(0.62, wM * 0.34);
      const pillowD = Math.min(0.38, matD * 0.24);
      const pillowY = matY + mattressH + 0.05;
      addRoundedPart(parts, pillowW, 0.1, pillowD, -wM * 0.22, pillowY, -dM * 0.5 + headD + pillowD * 0.65, primary, 0.9, 0.01, 0.025);
      addRoundedPart(parts, pillowW, 0.1, pillowD, wM * 0.22, pillowY, -dM * 0.5 + headD + pillowD * 0.65, primary, 0.9, 0.01, 0.025);
      break;
    }

    case 'dining_table':
    case 'coffee_table':
    case 'desk': {
      const topH = Math.min(0.055, hM * 0.15);
      const legH = Math.max(0.04, hM - topH);
      const legSize = item.recipe === 'coffee_table' ? 0.044 : 0.058;
      addTaperedLegs(parts, wM, dM, legH, legSize, 0.06, accent);
      addRoundedPart(parts, wM, topH, dM, 0, hM - topH * 0.5, 0, primary, 0.68, 0.05, 0.014);
      if (item.recipe === 'desk') {
        addPart(parts, wM * 0.86, 0.07, dM * 0.84, 0, hM - topH - 0.035, 0, accent, 0.72);
      }
      break;
    }

    case 'chair': {
      const seatY = hM * 0.52;
      const seatH = 0.045;
      const legSize = 0.038;
      addTaperedLegs(parts, wM, dM, seatY - seatH * 0.5, legSize, 0.03, primary);
      addRoundedPart(parts, wM, seatH, dM, 0, seatY, 0, accent, 0.84, 0.02, 0.015);
      addRoundedPart(parts, wM, hM - seatY, 0.045, 0, seatY + (hM - seatY) * 0.5, -dM * 0.5 + 0.025, primary, 0.72, 0.03, 0.014);
      break;
    }

    case 'wardrobe':
    case 'kitchen_tall_cabinet': {
      const plinthH = 0.08;
      const doorD = 0.024;
      const bodyD = Math.max(0.1, dM - doorD);
      addPart(parts, wM * 0.96, plinthH, bodyD * 0.92, 0, plinthH * 0.5, -doorD * 0.5, '#6B655D', 0.85);
      addPart(parts, wM, hM - plinthH, bodyD, 0, plinthH + (hM - plinthH) * 0.5, -doorD * 0.5, primary, 0.78);
      const leaves = wM > 1.3 ? 3 : 2;
      const leafW = wM / leaves;
      for (let i = 0; i < leaves; i++) {
        const lx = -wM * 0.5 + leafW * (i + 0.5);
        addRoundedPart(parts, leafW - 0.008, hM - plinthH - 0.02, doorD, lx, plinthH + (hM - plinthH) * 0.5, dM * 0.5 - doorD * 0.5, primary, 0.72, 0.04, 0.006);
        addPart(parts, 0.018, 0.22, 0.018, lx + leafW * 0.34, Math.min(hM - 0.2, 1.15), dM * 0.5 - 0.005, accent, 0.45, 0.3);
      }
      break;
    }

    case 'sideboard': {
      const plinthH = Math.min(0.12, hM * 0.16);
      const topH = 0.035;
      const doorD = 0.024;
      const bodyH = Math.max(0.12, hM - plinthH - topH);
      const bodyD = Math.max(0.1, dM - doorD);
      addPart(parts, wM * 0.94, plinthH, bodyD * 0.88, 0, plinthH * 0.5, -doorD * 0.5, accent, 0.72, 0.12);
      addRoundedPart(parts, wM, bodyH, bodyD, 0, plinthH + bodyH * 0.5, -doorD * 0.5, primary, 0.74, 0.04, 0.008);
      addRoundedPart(parts, wM, topH, dM, 0, hM - topH * 0.5, 0, accent, 0.62, 0.05, 0.008);
      const doors = wM >= 1.4 ? 3 : 2;
      const doorW = wM / doors;
      for (let i = 0; i < doors; i++) {
        const dx = -wM * 0.5 + doorW * (i + 0.5);
        addRoundedPart(parts, doorW - 0.01, bodyH - 0.02, doorD, dx, plinthH + bodyH * 0.5, dM * 0.5 - doorD * 0.5, primary, 0.68, 0.04, 0.006);
        addPart(parts, 0.016, 0.1, 0.018, dx + doorW * 0.32, plinthH + bodyH * 0.68, dM * 0.5 - 0.004, '#B89763', 0.35, 0.68);
      }
      break;
    }

    case 'tv_console':
    case 'bookshelf': {
      const plinthH = 0.07;
      const sideT = 0.035;
      addPart(parts, wM * 0.94, plinthH, dM * 0.88, 0, plinthH * 0.5, 0, accent, 0.78);
      addPart(parts, sideT, hM - plinthH, dM, -wM * 0.5 + sideT * 0.5, plinthH + (hM - plinthH) * 0.5, 0, primary, 0.72);
      addPart(parts, sideT, hM - plinthH, dM, wM * 0.5 - sideT * 0.5, plinthH + (hM - plinthH) * 0.5, 0, primary, 0.72);
      addPart(parts, wM, hM - plinthH, 0.024, 0, plinthH + (hM - plinthH) * 0.5, -dM * 0.5 + 0.012, accent, 0.78);
      const shelfCount = item.recipe === 'bookshelf' ? 5 : 2;
      const innerW = Math.max(0.08, wM - sideT * 2);
      for (let s = 0; s < shelfCount; s++) {
        const sy = plinthH + ((hM - plinthH - 0.03) * s) / Math.max(1, shelfCount - 1) + 0.015;
        addPart(parts, innerW, 0.03, dM, 0, sy, 0, primary, 0.72);
      }
      if (item.recipe === 'tv_console') {
        addPart(parts, innerW * 0.6, hM - plinthH - 0.06, dM * 0.86, 0, plinthH + (hM - plinthH) * 0.5, 0, accent, 0.78);
      }
      break;
    }

    case 'kitchen_base_cabinet':
    case 'kitchen_island': {
      const toeH = 0.1;
      const topH = 0.045;
      const carcassD = Math.max(0.1, dM - 0.03);
      addPart(parts, wM * 0.96, toeH, carcassD * 0.86, 0, toeH * 0.5, -0.015, '#57534E', 0.85);
      addPart(parts, wM * 0.98, Math.max(0.05, hM - toeH - topH), carcassD, 0, toeH + (hM - toeH - topH) * 0.5, 0, primary, 0.72);
      addRoundedPart(parts, wM, topH, dM, 0, hM - topH * 0.5, 0, accent, 0.45, 0.06, 0.008);
      break;
    }

    case 'kitchen_wall_cabinet': {
      const doorD = 0.022;
      addPart(parts, wM, hM, Math.max(0.06, dM - doorD), 0, hM * 0.5, -doorD * 0.5, primary, 0.75);
      addPart(parts, wM - 0.01, hM - 0.01, doorD, 0, hM * 0.5, dM * 0.5 - doorD * 0.5, accent, 0.68);
      break;
    }

    case 'fridge': {
      const baseH = 0.04;
      const doorD = 0.045;
      const bodyD = Math.max(0.12, dM - doorD);
      addPart(parts, wM * 0.96, baseH, bodyD * 0.92, 0, baseH * 0.5, -doorD * 0.5, accent, 0.6, 0.4);
      addPart(parts, wM, hM - baseH, bodyD, 0, baseH + (hM - baseH) * 0.5, -doorD * 0.5, primary, 0.36, 0.45);
      addRoundedPart(parts, wM * 0.485, hM - baseH - 0.02, doorD, -wM * 0.25, baseH + (hM - baseH) * 0.5, dM * 0.5 - doorD * 0.5, primary, 0.32, 0.5, 0.01);
      addRoundedPart(parts, wM * 0.485, hM - baseH - 0.02, doorD, wM * 0.25, baseH + (hM - baseH) * 0.5, dM * 0.5 - doorD * 0.5, primary, 0.32, 0.5, 0.01);
      break;
    }

    case 'oven_range': {
      const topH = 0.04;
      addPart(parts, wM, hM - topH, dM, 0, (hM - topH) * 0.5, 0, primary, 0.4, 0.4);
      addPart(parts, wM, topH, dM, 0, hM - topH * 0.5, 0, accent, 0.22, 0.25);
      addPart(parts, wM * 0.78, hM * 0.46, 0.024, 0, hM * 0.44, dM * 0.5 - 0.008, '#262422', 0.18, 0.3);
      addPart(parts, wM * 0.72, 0.025, 0.032, 0, hM * 0.72, dM * 0.5 - 0.012, accent, 0.35, 0.55);
      break;
    }

    case 'dishwasher':
    case 'washer_dryer': {
      addPart(parts, wM, hM, dM, 0, hM * 0.5, 0, primary, 0.5, 0.2);
      addPart(parts, wM * 0.92, 0.11, 0.02, 0, hM - 0.075, dM * 0.5 - 0.008, accent, 0.4, 0.3);
      if (item.recipe === 'washer_dryer') {
        const drumGeom = makeCylinder(
          Math.min(wM, hM) * 0.24,
          Math.min(wM, hM) * 0.24,
          0.025,
          0,
          0,
          0,
          20,
        );
        drumGeom.rotateX(Math.PI / 2);
        drumGeom.translate(0, hM * 0.45, dM * 0.5 - 0.008);
        drumGeom.computeBoundingBox();
        drumGeom.computeBoundingSphere();
        parts.push({
          geometry: drumGeom,
          color: '#4A4640',
          roughness: 0.25,
          metalness: 0.35,
        });
      }
      break;
    }

    case 'toilet': {
      const tankD = Math.min(0.2, dM * 0.34);
      const seatH = Math.min(0.42, hM * 0.54);
      addRoundedPart(parts, wM, hM, tankD, 0, hM * 0.5, -dM * 0.5 + tankD * 0.5, primary, 0.28, 0.05, 0.02);
      addRoundedPart(parts, wM * 0.92, seatH, dM - tankD * 0.6, 0, seatH * 0.5, tankD * 0.3, primary, 0.28, 0.05, 0.04);
      addRoundedPart(parts, wM * 0.88, 0.035, Math.max(0.18, dM - tankD), 0, seatH + 0.018, tankD * 0.4, accent, 0.32, 0.04, 0.015);
      break;
    }

    case 'vanity_sink': {
      const plinthH = 0.08;
      const topH = 0.055;
      const faucetH = 0.12;
      const cabinetH = Math.max(0.2, hM - plinthH - topH - faucetH);
      addPart(parts, wM * 0.92, plinthH, dM * 0.86, 0, plinthH * 0.5, 0, '#57534E', 0.85);
      addPart(parts, wM, cabinetH, dM, 0, plinthH + cabinetH * 0.5, 0, primary, 0.74);
      addRoundedPart(parts, wM, topH, dM, 0, plinthH + cabinetH + topH * 0.5, 0, accent, 0.26, 0.05, 0.01);
      addPart(parts, 0.04, faucetH, 0.08, 0, hM - faucetH * 0.5, -dM * 0.34, '#8C877E', 0.25, 0.65);
      break;
    }

    case 'bathtub': {
      const wallT = 0.08;
      addPart(parts, wM, hM * 0.24, dM, 0, hM * 0.12, 0, primary, 0.26);
      addRoundedPart(parts, wM, hM, wallT, 0, hM * 0.5, -dM * 0.5 + wallT * 0.5, primary, 0.26, 0.04, 0.018);
      addRoundedPart(parts, wM, hM, wallT, 0, hM * 0.5, dM * 0.5 - wallT * 0.5, primary, 0.26, 0.04, 0.018);
      addRoundedPart(parts, wallT, hM, dM, -wM * 0.5 + wallT * 0.5, hM * 0.5, 0, primary, 0.26, 0.04, 0.018);
      addRoundedPart(parts, wallT, hM, dM, wM * 0.5 - wallT * 0.5, hM * 0.5, 0, primary, 0.26, 0.04, 0.018);
      break;
    }

    case 'shower_enclosure': {
      const trayH = 0.07;
      addPart(parts, wM, trayH, dM, 0, trayH * 0.5, 0, primary, 0.55);
      addPart(parts, 0.035, hM, 0.035, wM * 0.5 - 0.02, hM * 0.5, dM * 0.5 - 0.02, '#8C877E', 0.3, 0.6);
      addPart(parts, wM, hM - trayH, 0.02, 0, trayH + (hM - trayH) * 0.5, dM * 0.5 - 0.01, accent, 0.14, 0.1, 0.28);
      addPart(parts, 0.02, hM - trayH, dM, wM * 0.5 - 0.01, trayH + (hM - trayH) * 0.5, 0, accent, 0.14, 0.1, 0.28);
      break;
    }

    case 'lamp': {
      const baseH = hM * 0.24;
      const shadeH = hM * 0.44;
      parts.push({
        geometry: makeCylinder(Math.min(wM, dM) * 0.26, Math.min(wM, dM) * 0.3, baseH, 0, baseH * 0.5, 0, 16),
        color: accent,
        roughness: 0.42,
        metalness: 0.45,
      });
      parts.push({
        geometry: makeCylinder(0.02, 0.02, hM * 0.44, 0, baseH + hM * 0.2, 0, 12),
        color: accent,
        roughness: 0.32,
        metalness: 0.6,
      });
      parts.push({
        geometry: makeEllipsoid(wM, shadeH, dM, 0, hM - shadeH * 0.5, 0),
        color: primary,
        roughness: 0.88,
        metalness: 0.02,
      });
      break;
    }

    case 'rug': {
      const totalH = Math.max(0.018, hM);
      const baseH = Math.max(0.012, Math.min(totalH - 0.005, totalH * 0.62));
      const pileH = Math.max(0.012, totalH - 0.005);
      const pileCy = totalH - pileH * 0.5;
      addRoundedPart(parts, wM, baseH, dM, 0, baseH * 0.5, 0, accent, 0.94, 0.01, 0.006);
      addPart(
        parts,
        Math.max(0.05, wM - 0.024),
        pileH,
        Math.max(0.05, dM - 0.024),
        0,
        pileCy,
        0,
        primary,
        0.96,
        0.01,
        undefined,
        true,
      );
      break;
    }

    case 'wall_art': {
      const frameT = Math.min(0.045, wM * 0.08, hM * 0.08);
      // Perimeter frame spanning exact wM x hM x dM
      addPart(parts, wM, frameT, dM, 0, hM - frameT * 0.5, 0, accent, 0.65, 0.06);
      addPart(parts, wM, frameT, dM, 0, frameT * 0.5, 0, accent, 0.65, 0.06);
      addPart(parts, frameT, hM, dM, -wM * 0.5 + frameT * 0.5, hM * 0.5, 0, accent, 0.65, 0.06);
      addPart(parts, frameT, hM, dM, wM * 0.5 - frameT * 0.5, hM * 0.5, 0, accent, 0.65, 0.06);
      // Inset photo canvas
      addPart(
        parts,
        Math.max(0.04, wM - frameT * 1.4),
        Math.max(0.04, hM - frameT * 1.4),
        Math.max(0.014, dM * 0.65),
        0,
        hM * 0.5,
        dM * 0.12,
        primary,
        0.78,
        0.02,
        undefined,
        true,
      );
      break;
    }

    case 'mirror': {
      const rim = Math.min(0.035, wM * 0.06, hM * 0.06);
      addRoundedPart(parts, wM, hM, dM * 0.85, 0, hM * 0.5, -dM * 0.06, accent, 0.35, 0.65, 0.014);
      addRoundedPart(
        parts,
        Math.max(0.04, wM - rim * 1.3),
        Math.max(0.04, hM - rim * 1.3),
        Math.max(0.014, dM * 0.72),
        0,
        hM * 0.5,
        dM * 0.14,
        primary,
        0.08,
        0.86,
        0.008,
        undefined,
        true,
      );
      break;
    }

    case 'plant': {
      const potH = Math.min(0.45, hM * 0.34);
      const potR = Math.min(wM, dM) * 0.28;
      parts.push({
        geometry: makeCylinder(potR, potR * 0.72, potH, 0, potH * 0.5, 0, 16),
        color: accent,
        roughness: 0.76,
        metalness: 0.04,
      });
      parts.push({
        geometry: makeCylinder(potR * 0.16, potR * 0.2, Math.max(0.08, hM * 0.42), 0, potH * 0.7 + hM * 0.21, 0, 10),
        color: '#6E553D',
        roughness: 0.86,
        metalness: 0.02,
      });
      const canopyH = Math.max(0.15, hM - potH * 0.7);
      parts.push({
        geometry: makeEllipsoid(wM, canopyH, dM, 0, hM - canopyH * 0.5, 0),
        color: primary,
        roughness: 0.88,
        metalness: 0.02,
      });
      break;
    }

    case 'generic_box':
    default: {
      const plinthH = Math.min(0.05, hM * 0.1);
      addPart(parts, wM * 0.94, plinthH, dM * 0.94, 0, plinthH * 0.5, 0, '#6B655D', 0.85);
      addRoundedPart(parts, wM, Math.max(0.03, hM - plinthH), dM, 0, plinthH + (hM - plinthH) * 0.5, 0, primary, 0.76, 0.04, 0.01);
      addPart(parts, wM * 0.96, 0.02, dM * 0.96, 0, hM - 0.01, 0, accent, 0.72);
      break;
    }
  }

  return parts;
}
