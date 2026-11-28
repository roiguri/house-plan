import type { MountType, PlacedItem, Point2DMm, Wall } from '../schemas.js';
import {
  computeWallFootprints,
  projectPointOntoSegment,
  wallDirection,
  wallLeftNormal,
  wallLengthMm,
  type Point2DFloat,
} from './wallMath.js';

export interface ItemFootprint2D {
  center: Point2DMm;
  halfW: number;
  halfD: number;
  axisX: Point2DFloat;
  axisZ: Point2DFloat;
  corners: [Point2DFloat, Point2DFloat, Point2DFloat, Point2DFloat];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface SnapGuideSegment {
  from: Point2DMm;
  to: Point2DMm;
  kind: 'wall' | 'align' | 'stack';
}

export interface ItemSnapOptions {
  gridStepMm: number;
  wallSnapRadiusMm?: number;
  alignRadiusMm?: number;
  freeMove?: boolean;
  ceilingHeightMm?: number;
}

export interface ItemSnapCandidate {
  id?: string;
  position: Point2DMm;
  elevationMm: number;
  rotationDeg: number;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  mountType: MountType;
}

export interface ItemSnapResult {
  position: Point2DMm;
  elevationMm: number;
  rotationDeg: number;
  snappedTo: 'wall' | 'stack' | 'align' | 'grid' | 'none';
  snapLabel: string | null;
  guides: SnapGuideSegment[];
  hostItemId?: string;
  snappedWallId?: string;
}

export interface DistanceCallout {
  id: string;
  axis: 'x' | 'z';
  sign: -1 | 1;
  distanceMm: number;
  from: Point2DMm;
  to: Point2DMm;
  targetKind: 'wall' | 'item';
  targetLabel: string;
}

export interface Point3DMm {
  x: number;
  y: number;
  z: number;
}

export interface Measure3DResult {
  distanceMm: number;
  horizontalMm: number;
  verticalMm: number;
  deltaXMm: number;
  deltaYMm: number;
  deltaZMm: number;
}

export function normalizeAngleDeg(deg: number): number {
  const mod = ((deg % 360) + 360) % 360;
  return Object.is(mod, -0) ? 0 : mod;
}

export function snapAngleDeg(deg: number, stepDeg = 15): number {
  if (stepDeg <= 0) return normalizeAngleDeg(deg);
  return normalizeAngleDeg(Math.round(deg / stepDeg) * stepDeg);
}

/**
 * Matches Three.js Y-up rotation `rotation={[0, -(rotationDeg * Math.PI) / 180, 0]}`:
 * - local +X (right side)  = (cos θ, sin θ)
 * - local +Z (front face)  = (-sin θ, cos θ)
 */
export function getItemFootprint2D(
  item: Pick<PlacedItem, 'position' | 'widthMm' | 'depthMm' | 'rotationDeg'>,
): ItemFootprint2D {
  const theta = (item.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const axisX: Point2DFloat = { x: cos, z: sin };
  const axisZ: Point2DFloat = { x: -sin, z: cos };
  const halfW = item.widthMm / 2;
  const halfD = item.depthMm / 2;

  const toWorld = (lx: number, lz: number): Point2DFloat => ({
    x: item.position.x + lx * axisX.x + lz * axisZ.x,
    z: item.position.z + lx * axisX.z + lz * axisZ.z,
  });

  const c0 = toWorld(-halfW, -halfD);
  const c1 = toWorld(halfW, -halfD);
  const c2 = toWorld(halfW, halfD);
  const c3 = toWorld(-halfW, halfD);

  return {
    center: { x: Math.round(item.position.x), z: Math.round(item.position.z) },
    halfW,
    halfD,
    axisX,
    axisZ,
    corners: [c0, c1, c2, c3],
    minX: Math.min(c0.x, c1.x, c2.x, c3.x),
    maxX: Math.max(c0.x, c1.x, c2.x, c3.x),
    minZ: Math.min(c0.z, c1.z, c2.z, c3.z),
    maxZ: Math.max(c0.z, c1.z, c2.z, c3.z),
  };
}

function isPointInsideItemFootprint(pt: Point2DMm, fp: ItemFootprint2D): boolean {
  const dx = pt.x - fp.center.x;
  const dz = pt.z - fp.center.z;
  const localX = dx * fp.axisX.x + dz * fp.axisX.z;
  const localZ = dx * fp.axisZ.x + dz * fp.axisZ.z;
  return Math.abs(localX) <= fp.halfW && Math.abs(localZ) <= fp.halfD;
}

export function snapPlacedItem(
  candidate: ItemSnapCandidate,
  walls: Wall[],
  otherItems: PlacedItem[],
  options: ItemSnapOptions,
): ItemSnapResult {
  const ceilingHeightMm = options.ceilingHeightMm ?? 2700;
  let posX = Math.round(candidate.position.x);
  let posZ = Math.round(candidate.position.z);
  let elevationMm = Math.max(0, Math.round(candidate.elevationMm));
  let rotationDeg = normalizeAngleDeg(candidate.rotationDeg);

  if (options.freeMove) {
    return {
      position: { x: posX, z: posZ },
      elevationMm,
      rotationDeg,
      snappedTo: 'none',
      snapLabel: null,
      guides: [],
    };
  }

  // 1. Vertical surface stacking (lamps, small tabletop/counter items)
  const allowSurfaceStack =
    candidate.mountType === 'surface' ||
    (candidate.mountType === 'floor' &&
      candidate.widthMm <= 1000 &&
      candidate.depthMm <= 1000 &&
      candidate.heightMm <= 900);

  if (allowSurfaceStack) {
    let bestHost: PlacedItem | null = null;
    let bestTopMm = 0;

    for (const other of otherItems) {
      if (other.id === candidate.id || other.mountType === 'wall') continue;
      const topMm = other.elevationMm + other.heightMm;
      if (topMm <= 0 || topMm + candidate.heightMm > ceilingHeightMm) continue;
      const otherFp = getItemFootprint2D(other);
      if (isPointInsideItemFootprint({ x: posX, z: posZ }, otherFp) && topMm > bestTopMm) {
        bestTopMm = topMm;
        bestHost = other;
      }
    }

    if (bestHost) {
      return {
        position: { x: posX, z: posZ },
        elevationMm: Math.round(bestTopMm),
        rotationDeg,
        snappedTo: 'stack',
        snapLabel: `STACK ON ${bestHost.name.toUpperCase()}`,
        guides: [
          {
            from: { x: posX - 180, z: posZ },
            to: { x: posX + 180, z: posZ },
            kind: 'stack',
          },
          {
            from: { x: posX, z: posZ - 180 },
            to: { x: posX, z: posZ + 180 },
            kind: 'stack',
          },
        ],
        hostItemId: bestHost.id,
      };
    }

    if (candidate.mountType === 'surface') {
      elevationMm = 0;
    }
  }

  // 2. Wall-face flush & wall-mount snap
  const wallSnapRadius =
    options.wallSnapRadiusMm ?? (candidate.mountType === 'wall' ? 280 : 220);
  const halfD = candidate.depthMm / 2;

  interface WallHit {
    wall: Wall;
    len: number;
    dir: Point2DFloat;
    faceN: Point2DFloat;
    alongMm: number;
    deltaToFlush: number;
  }

  let bestWallHit: WallHit | null = null;

  for (const wall of walls) {
    const len = wallLengthMm(wall);
    if (len < 50) continue;
    const dir = wallDirection(wall);
    const leftN = wallLeftNormal(wall);
    const relX = posX - wall.start.x;
    const relZ = posZ - wall.start.z;
    const rawAlong = relX * dir.x + relZ * dir.z;
    if (rawAlong < -150 || rawAlong > len + 150) continue;

    const signedPerp = relX * leftN.x + relZ * leftN.z;
    const sideSign = signedPerp >= 0 ? 1 : -1;
    const faceN: Point2DFloat = { x: leftN.x * sideSign, z: leftN.z * sideSign };
    const distToFace = Math.abs(signedPerp) - wall.thicknessMm / 2;

    if (distToFace < -wall.thicknessMm * 0.5 || distToFace > halfD + wallSnapRadius) {
      continue;
    }

    const deltaToFlush = Math.abs(distToFace - halfD);
    if (!bestWallHit || deltaToFlush < bestWallHit.deltaToFlush) {
      bestWallHit = {
        wall,
        len,
        dir,
        faceN,
        alongMm: Math.max(0, Math.min(len, rawAlong)),
        deltaToFlush,
      };
    }
  }

  if (bestWallHit) {
    const { wall, len, dir, faceN, alongMm } = bestWallHit;
    const projPoint: Point2DFloat = {
      x: wall.start.x + dir.x * alongMm,
      z: wall.start.z + dir.z * alongMm,
    };
    const centerOffset = wall.thicknessMm / 2 + halfD;
    posX = Math.round(projPoint.x + faceN.x * centerOffset);
    posZ = Math.round(projPoint.z + faceN.z * centerOffset);
    rotationDeg = normalizeAngleDeg((Math.atan2(-faceN.x, faceN.z) * 180) / Math.PI);

    if (candidate.mountType === 'wall' && elevationMm === 0) {
      elevationMm = 1450;
    }

    // Optional corner flush check against any perpendicular wall
    const halfW = candidate.widthMm / 2;
    for (const w2 of walls) {
      if (w2.id === wall.id) continue;
      const len2 = wallLengthMm(w2);
      if (len2 < 50) continue;
      const dir2 = wallDirection(w2);
      if (Math.abs(dir.x * dir2.x + dir.z * dir2.z) > 0.25) continue;
      const leftN2 = wallLeftNormal(w2);
      const rel2X = posX - w2.start.x;
      const rel2Z = posZ - w2.start.z;
      const along2 = rel2X * dir2.x + rel2Z * dir2.z;
      if (along2 < -150 || along2 > len2 + 150) continue;

      const signedPerp2 = rel2X * leftN2.x + rel2Z * leftN2.z;
      const sideSign2 = signedPerp2 >= 0 ? 1 : -1;
      const faceN2: Point2DFloat = { x: leftN2.x * sideSign2, z: leftN2.z * sideSign2 };
      const distToFace2 = Math.abs(signedPerp2) - w2.thicknessMm / 2;
      if (distToFace2 >= -w2.thicknessMm * 0.5 && distToFace2 <= halfW + wallSnapRadius) {
        const push2 = w2.thicknessMm / 2 + halfW - distToFace2;
        posX = Math.round(posX + faceN2.x * push2);
        posZ = Math.round(posZ + faceN2.z * push2);
        break;
      }
    }

    const guides: SnapGuideSegment[] = [
      {
        from: {
          x: Math.round(wall.start.x + faceN.x * (wall.thicknessMm / 2)),
          z: Math.round(wall.start.z + faceN.z * (wall.thicknessMm / 2)),
        },
        to: {
          x: Math.round(wall.start.x + dir.x * len + faceN.x * (wall.thicknessMm / 2)),
          z: Math.round(wall.start.z + dir.z * len + faceN.z * (wall.thicknessMm / 2)),
        },
        kind: 'wall',
      },
    ];

    // Also allow flush side-by-side snap along the wall tangent with an adjacent aligned item
    let bestAlongDelta = 80;
    let tangentShift = 0;
    let alignTarget: PlacedItem | null = null;
    for (const other of otherItems) {
      if (other.id === candidate.id) continue;
      const otherFp = getItemFootprint2D(other);
      if (Math.abs(otherFp.axisX.x * dir.x + otherFp.axisX.z * dir.z) < 0.95) continue;
      const relOtherPerp =
        (other.position.x - wall.start.x) * faceN.x + (other.position.z - wall.start.z) * faceN.z;
      if (Math.abs(relOtherPerp - (wall.thicknessMm / 2 + other.depthMm / 2)) > 160) continue;

      const candAlong = (posX - wall.start.x) * dir.x + (posZ - wall.start.z) * dir.z;
      const otherAlong =
        (other.position.x - wall.start.x) * dir.x + (other.position.z - wall.start.z) * dir.z;
      const flushRight = otherAlong + other.widthMm / 2 + halfW - candAlong;
      const flushLeft = otherAlong - other.widthMm / 2 - halfW - candAlong;
      for (const delta of [flushRight, flushLeft]) {
        if (Math.abs(delta) < Math.abs(bestAlongDelta)) {
          bestAlongDelta = delta;
          tangentShift = delta;
          alignTarget = other;
        }
      }
    }

    if (alignTarget && Math.abs(tangentShift) > 0) {
      posX = Math.round(posX + dir.x * tangentShift);
      posZ = Math.round(posZ + dir.z * tangentShift);
      guides.push({
        from: { x: posX, z: posZ },
        to: { x: alignTarget.position.x, z: alignTarget.position.z },
        kind: 'align',
      });
    }

    return {
      position: { x: posX, z: posZ },
      elevationMm,
      rotationDeg,
      snappedTo: 'wall',
      snapLabel: candidate.mountType === 'wall' ? 'WALL MOUNT SNAP' : 'WALL SNAP',
      guides,
      snappedWallId: wall.id,
    };
  }

  // 3. Neighbor edge & center alignment guides
  const alignRadius = options.alignRadiusMm ?? 140;
  const candFp = getItemFootprint2D({
    position: { x: posX, z: posZ },
    widthMm: candidate.widthMm,
    depthMm: candidate.depthMm,
    rotationDeg,
  });
  const halfSpanX = (candFp.maxX - candFp.minX) / 2;
  const halfSpanZ = (candFp.maxZ - candFp.minZ) / 2;

  let bestDx = 0;
  let bestDxAbs = alignRadius;
  let alignXTarget: PlacedItem | null = null;
  let bestDz = 0;
  let bestDzAbs = alignRadius;
  let alignZTarget: PlacedItem | null = null;

  for (const other of otherItems) {
    if (other.id === candidate.id) continue;
    const otherFp = getItemFootprint2D(other);
    const candXs = [posX - halfSpanX, posX, posX + halfSpanX];
    const otherXs = [otherFp.minX, otherFp.center.x, otherFp.maxX];
    for (const cx of candXs) {
      for (const ox of otherXs) {
        const d = ox - cx;
        if (Math.abs(d) <= bestDxAbs) {
          bestDxAbs = Math.abs(d);
          bestDx = d;
          alignXTarget = other;
        }
      }
    }

    const candZs = [posZ - halfSpanZ, posZ, posZ + halfSpanZ];
    const otherZs = [otherFp.minZ, otherFp.center.z, otherFp.maxZ];
    for (const cz of candZs) {
      for (const oz of otherZs) {
        const d = oz - cz;
        if (Math.abs(d) <= bestDzAbs) {
          bestDzAbs = Math.abs(d);
          bestDz = d;
          alignZTarget = other;
        }
      }
    }
  }

  const guides: SnapGuideSegment[] = [];
  if (alignXTarget) {
    posX = Math.round(posX + bestDx);
    guides.push({
      from: { x: posX, z: posZ },
      to: { x: posX, z: alignXTarget.position.z },
      kind: 'align',
    });
  }
  if (alignZTarget) {
    posZ = Math.round(posZ + bestDz);
    guides.push({
      from: { x: posX, z: posZ },
      to: { x: alignZTarget.position.x, z: posZ },
      kind: 'align',
    });
  }

  if (alignXTarget || alignZTarget) {
    if (!alignXTarget && options.gridStepMm > 0) {
      posX = Math.round(posX / options.gridStepMm) * options.gridStepMm;
    }
    if (!alignZTarget && options.gridStepMm > 0) {
      posZ = Math.round(posZ / options.gridStepMm) * options.gridStepMm;
    }
    return {
      position: { x: posX, z: posZ },
      elevationMm,
      rotationDeg,
      snappedTo: 'align',
      snapLabel: 'ALIGN SNAP',
      guides,
    };
  }

  // 4. Grid fallback
  if (options.gridStepMm > 0) {
    return {
      position: {
        x: Math.round(posX / options.gridStepMm) * options.gridStepMm,
        z: Math.round(posZ / options.gridStepMm) * options.gridStepMm,
      },
      elevationMm,
      rotationDeg,
      snappedTo: 'grid',
      snapLabel: null,
      guides: [],
    };
  }

  return {
    position: { x: posX, z: posZ },
    elevationMm,
    rotationDeg,
    snappedTo: 'none',
    snapLabel: null,
    guides: [],
  };
}

function clipSegmentToSlab(
  a: Point2DFloat,
  b: Point2DFloat,
  orthoAxis: 'x' | 'z',
  minOrtho: number,
  maxOrtho: number,
): [Point2DFloat, Point2DFloat] | null {
  const ao = a[orthoAxis];
  const bo = b[orthoAxis];
  const doVal = bo - ao;
  let t0 = 0;
  let t1 = 1;

  if (Math.abs(doVal) < 1e-6) {
    if (ao < minOrtho || ao > maxOrtho) return null;
  } else {
    const r0 = (minOrtho - ao) / doVal;
    const r1 = (maxOrtho - ao) / doVal;
    const tLow = Math.min(r0, r1);
    const tHigh = Math.max(r0, r1);
    t0 = Math.max(t0, tLow);
    t1 = Math.min(t1, tHigh);
    if (t0 > t1) return null;
  }

  return [
    { x: a.x + (b.x - a.x) * t0, z: a.z + (b.z - a.z) * t0 },
    { x: a.x + (b.x - a.x) * t1, z: a.z + (b.z - a.z) * t1 },
  ];
}

interface DirectionalTarget {
  polygon: Point2DFloat[];
  kind: 'wall' | 'item';
  label: string;
}

function findDirectionalHit(
  itemFp: ItemFootprint2D,
  targets: DirectionalTarget[],
  axis: 'x' | 'z',
  sign: -1 | 1,
  maxDistanceMm: number,
): DistanceCallout | null {
  const orthoAxis: 'x' | 'z' = axis === 'x' ? 'z' : 'x';
  const itemMin = axis === 'x' ? itemFp.minX : itemFp.minZ;
  const itemMax = axis === 'x' ? itemFp.maxX : itemFp.maxZ;
  const originCoord = sign > 0 ? itemMax : itemMin;

  const orthoMin = (axis === 'x' ? itemFp.minZ : itemFp.minX) + 5;
  const orthoMax = (axis === 'x' ? itemFp.maxZ : itemFp.maxX) - 5;
  if (orthoMax <= orthoMin) return null;

  let bestDist = maxDistanceMm;
  let bestHitCoord = 0;
  let bestTarget: DirectionalTarget | null = null;

  for (const target of targets) {
    const poly = target.polygon;
    for (let i = 0; i < poly.length; i++) {
      const p0 = poly[i]!;
      const p1 = poly[(i + 1) % poly.length]!;
      const clipped = clipSegmentToSlab(p0, p1, orthoAxis, orthoMin, orthoMax);
      if (!clipped) continue;

      for (const pt of clipped) {
        const coord = pt[axis];
        const dist = sign > 0 ? coord - originCoord : originCoord - coord;
        if (dist >= 10 && dist < bestDist) {
          bestDist = dist;
          bestHitCoord = coord;
          bestTarget = target;
        }
      }
    }
  }

  if (!bestTarget) return null;

  const midOrtho = Math.round((orthoMin + orthoMax) / 2);
  const from: Point2DMm =
    axis === 'x'
      ? { x: Math.round(originCoord), z: midOrtho }
      : { x: midOrtho, z: Math.round(originCoord) };
  const to: Point2DMm =
    axis === 'x'
      ? { x: Math.round(bestHitCoord), z: midOrtho }
      : { x: midOrtho, z: Math.round(bestHitCoord) };

  return {
    id: `${axis}-${sign > 0 ? 'pos' : 'neg'}`,
    axis,
    sign,
    distanceMm: Math.round(bestDist),
    from,
    to,
    targetKind: bestTarget.kind,
    targetLabel: bestTarget.label,
  };
}

export function computeItemDistanceCallouts(
  selectedItem: PlacedItem,
  walls: Wall[],
  otherItems: PlacedItem[],
  maxDistanceMm = 6000,
): DistanceCallout[] {
  const itemFp = getItemFootprint2D(selectedItem);
  const wallFootprints = computeWallFootprints(walls);
  const targets: DirectionalTarget[] = [];

  for (const wall of walls) {
    if (selectedItem.elevationMm >= wall.heightMm) continue;
    const fp = wallFootprints.get(wall.id);
    if (!fp) continue;
    targets.push({
      polygon: [fp.startLeft, fp.endLeft, fp.endRight, fp.startRight],
      kind: 'wall',
      label: `${wall.kind} wall`,
    });
  }

  for (const other of otherItems) {
    if (other.id === selectedItem.id) continue;
    const verticalOverlap =
      selectedItem.elevationMm + 10 < other.elevationMm + other.heightMm &&
      other.elevationMm + 10 < selectedItem.elevationMm + selectedItem.heightMm;
    if (!verticalOverlap) continue;
    const fp = getItemFootprint2D(other);
    targets.push({
      polygon: fp.corners,
      kind: 'item',
      label: other.name,
    });
  }

  const dirs: Array<{ axis: 'x' | 'z'; sign: -1 | 1 }> = [
    { axis: 'x', sign: -1 },
    { axis: 'x', sign: 1 },
    { axis: 'z', sign: -1 },
    { axis: 'z', sign: 1 },
  ];

  const callouts: DistanceCallout[] = [];
  for (const d of dirs) {
    const hit = findDirectionalHit(itemFp, targets, d.axis, d.sign, maxDistanceMm);
    if (hit) callouts.push(hit);
  }
  return callouts;
}

export function applyDistanceCalloutEdit(
  item: Pick<PlacedItem, 'position'>,
  callout: DistanceCallout,
  desiredGapMm: number,
): Point2DMm {
  const clampedGap = Math.max(0, Math.round(desiredGapMm));
  const delta = callout.sign * (callout.distanceMm - clampedGap);
  return {
    x: callout.axis === 'x' ? Math.round(item.position.x + delta) : item.position.x,
    z: callout.axis === 'z' ? Math.round(item.position.z + delta) : item.position.z,
  };
}

export function compute3DMeasure(a: Point3DMm, b: Point3DMm): Measure3DResult {
  const dx = Math.round(b.x - a.x);
  const dy = Math.round(b.y - a.y);
  const dz = Math.round(b.z - a.z);
  return {
    distanceMm: Math.round(Math.hypot(dx, dy, dz)),
    horizontalMm: Math.round(Math.hypot(dx, dz)),
    verticalMm: Math.abs(dy),
    deltaXMm: dx,
    deltaYMm: dy,
    deltaZMm: dz,
  };
}

// Re-export projectPointOntoSegment for consumer convenience if imported directly from placementMath
export { projectPointOntoSegment };
