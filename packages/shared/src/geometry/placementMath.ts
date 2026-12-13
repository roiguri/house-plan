import type {
  CatalogCategory,
  Floor,
  MountType,
  PlacedItem,
  Point2DMm,
  StackSurface,
  StackSurfaceRect,
  StructuralColumn,
  Wall,
} from '../schemas.js';
import { detectRooms, isPointInRoom } from './roomSolver.js';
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
  /** Protrusion of room baseboard / base tiles from bare wall face (e.g. 15 mm). */
  baseboardDepthMm?: number;
  /** Structural pillars/columns on the active floor for flush snapping & anti-collision. */
  columns?: StructuralColumn[];
  /** Index into sorted stack surface options (highest-first, wraps modulo length). */
  stackSurfaceIndex?: number;
  /** Ceiling height (mm) at a plan point — used to hang ceiling-mounted items. */
  resolveCeilingHeightMm?: (point: Point2DMm) => number;
}

/**
 * Returns the inward baseboard/base-tile protrusion (15 mm) when `pos` lies inside a room
 * with active baseboards and the item's bottom (`elevationMm`) is below the baseboard top.
 */
export function computeBaseboardInsetMm(
  floor: Pick<Floor, 'walls' | 'roomOverrides'>,
  pos: Point2DMm,
  elevationMm: number,
): number {
  if (elevationMm >= 200 || floor.roomOverrides.length === 0) return 0;
  const rooms = detectRooms(floor.walls, floor.roomOverrides);
  for (const room of rooms) {
    if (!isPointInRoom(pos, room.polygon, 80)) continue;
    const ov = floor.roomOverrides.find(
      (r) =>
        r.id === room.id ||
        Math.hypot(r.anchor.x - room.centroid.x, r.anchor.z - room.centroid.z) < 400,
    );
    const baseboardHeightMm = ov?.baseboardHeightMm ?? (ov?.floorMaterialId ? 80 : 0);
    if (baseboardHeightMm > 0 && elevationMm < baseboardHeightMm) {
      return 15; // 14 mm baseboard depth + 1 mm wall clearance
    }
    return 0;
  }
  return 0;
}

export interface ItemSnapCandidate {
  id?: string;
  position: Point2DMm;
  elevationMm: number;
  rotationDeg: number;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  hangBelowMm?: number;
  mountType: MountType;
}

export interface StackOption {
  hostItemId: string;
  surfaceId: string;
  label: string | null;
  heightMm: number;
  rect: StackSurfaceRect;
}

export interface ItemSnapResult {
  position: Point2DMm;
  elevationMm: number;
  rotationDeg: number;
  snappedTo: 'wall' | 'stack' | 'align' | 'grid' | 'none';
  snapLabel: string | null;
  guides: SnapGuideSegment[];
  hostItemId?: string;
  hostSurfaceId?: string;
  stackOptions?: StackOption[];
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

const WALL_HOST_RECIPES = new Set(['bookshelf', 'kitchen_wall_cabinet']);
const NO_DEFAULT_STACK_CATEGORIES = new Set<CatalogCategory>([
  'plants',
  'decor',
  'lighting',
  'electronics',
]);

export const FLOOR_STACK_HOST_ID = '__floor__';
export const FLOOR_STACK_SURFACE_ID = 'floor';

export function resolveStackSurfaces(
  item: Pick<
    PlacedItem,
    'widthMm' | 'depthMm' | 'heightMm' | 'mountType' | 'recipe' | 'stackSurfaces' | 'noCollision'
  > & { category?: CatalogCategory },
): StackSurface[] {
  if (item.stackSurfaces !== undefined) {
    return item.stackSurfaces;
  }
  if (item.noCollision) {
    return [];
  }
  if (item.mountType === 'ceiling') {
    return [];
  }
  if (item.category && NO_DEFAULT_STACK_CATEGORIES.has(item.category)) {
    return [];
  }
  if (item.mountType === 'wall' && !WALL_HOST_RECIPES.has(item.recipe)) {
    return [];
  }
  return [
    {
      id: 'top',
      heightMm: item.heightMm,
      rect: {
        cxMm: 0,
        czMm: 0,
        widthMm: item.widthMm,
        depthMm: item.depthMm,
      },
    },
  ];
}

function toLocalInFootprint(pt: Point2DMm, fp: ItemFootprint2D): Point2DFloat {
  const dx = pt.x - fp.center.x;
  const dz = pt.z - fp.center.z;
  return {
    x: dx * fp.axisX.x + dz * fp.axisX.z,
    z: dx * fp.axisZ.x + dz * fp.axisZ.z,
  };
}

function isLocalInsideRect(local: Point2DFloat, rect: StackSurfaceRect): boolean {
  return (
    Math.abs(local.x - rect.cxMm) <= rect.widthMm / 2 &&
    Math.abs(local.z - rect.czMm) <= rect.depthMm / 2
  );
}

function snapAlongHostWall(
  wall: Wall,
  len: number,
  dir: Point2DFloat,
  faceN: Point2DFloat,
  rawAlongMm: number,
  elevationMm: number,
  candidate: Pick<ItemSnapCandidate, 'id' | 'widthMm' | 'depthMm' | 'heightMm'>,
  allWalls: Wall[],
  otherItems: PlacedItem[],
  gridStepMm: number,
  freeMove: boolean,
  baseboardDepthMm = 0,
  columns: StructuralColumn[] = [],
): {
  alongMm: number;
  posX: number;
  posZ: number;
  label: string | null;
  guides: SnapGuideSegment[];
} {
  const halfW = candidate.widthMm / 2;
  const halfD = candidate.depthMm / 2;
  const effectiveBaseboardMm = elevationMm < 200 ? Math.max(0, baseboardDepthMm) : 0;
  const centerOffset = wall.thicknessMm / 2 + effectiveBaseboardMm + halfD;

  const toWorld = (along: number) => ({
    x: Math.round(wall.start.x + dir.x * along + faceN.x * centerOffset),
    z: Math.round(wall.start.z + dir.z * along + faceN.z * centerOffset),
  });

  let alongMm = Math.max(0, Math.min(len, rawAlongMm));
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

  if (freeMove) {
    const p = toWorld(alongMm);
    return { alongMm, posX: p.x, posZ: p.z, label: null, guides };
  }

  let bestAlong: number | null = null;
  let bestDelta = 155;
  let bestLabel: string | null = null;
  let alignGuideTarget: Point2DMm | null = null;

  const tryCandidate = (targetAlong: number, label: string, maxDist = 155, guidePt?: Point2DMm) => {
    const d = Math.abs(targetAlong - alongMm);
    if (d <= maxDist && d < bestDelta) {
      bestDelta = d;
      bestAlong = targetAlong;
      bestLabel = label;
      alignGuideTarget = guidePt ?? null;
    }
  };

  // 1. Corner flush against any perpendicular wall (exact 0 mm gap to inner face!)
  let minAllowedAlong = 0;
  let maxAllowedAlong = len;
  for (const w2 of allWalls) {
    if (w2.id === wall.id) continue;
    const len2 = wallLengthMm(w2);
    if (len2 < 50) continue;
    const dir2 = wallDirection(w2);
    if (Math.abs(dir.x * dir2.x + dir.z * dir2.z) > 0.25) continue;

    // Intersect host wall centerline with perpendicular wall w2 centerline
    const denom = dir.x * dir2.z - dir.z * dir2.x;
    if (Math.abs(denom) < 1e-4) continue;
    const rx = w2.start.x - wall.start.x;
    const rz = w2.start.z - wall.start.z;
    const tHost = (rx * dir2.z - rz * dir2.x) / denom;
    const tOther = (rx * dir.z - rz * dir.x) / denom;
    if (tHost < -250 || tHost > len + 250 || tOther < -250 || tOther > len2 + 250) continue;

    // Check which side of w2 our cabinet is on (or if w2 is near start vs end of host wall)
    const offsetClear = w2.thicknessMm / 2 + effectiveBaseboardMm + halfW;
    if (tHost <= len * 0.5) {
      const flushStart = tHost + offsetClear;
      minAllowedAlong = Math.max(minAllowedAlong, flushStart);
      tryCandidate(flushStart, 'Corner flush', 190);
    } else {
      const flushEnd = tHost - offsetClear;
      maxAllowedAlong = Math.min(maxAllowedAlong, flushEnd);
      tryCandidate(flushEnd, 'Corner flush', 190);
    }
  }

  // 2. Open wall-end flush (align outer edge of cabinet flush with wall start/end)
  if (len >= candidate.widthMm) {
    tryCandidate(halfW, 'Wall edge flush', 140);
    tryCandidate(len - halfW, 'Wall edge flush', 140);
  }

  // 2b. Structural pillars protruding from or adjacent to the host wall
  interface PillarInterval {
    minAlong: number;
    maxAlong: number;
    center: Point2DMm;
    label: string;
  }
  const wallPillars: PillarInterval[] = [];
  for (const col of columns) {
    if (elevationMm >= col.heightMm) continue;
    const fp = getItemFootprint2D(col);
    let minAlong = Infinity;
    let maxAlong = -Infinity;
    let minPerp = Infinity;
    let maxPerp = -Infinity;
    for (const c of fp.corners) {
      const rx = c.x - wall.start.x;
      const rz = c.z - wall.start.z;
      const a = rx * dir.x + rz * dir.z;
      const p = rx * faceN.x + rz * faceN.z;
      if (a < minAlong) minAlong = a;
      if (a > maxAlong) maxAlong = a;
      if (p < minPerp) minPerp = p;
      if (p > maxPerp) maxPerp = p;
    }
    // Pillar intersects the item's depth corridor on this side of the wall
    if (maxPerp > wall.thicknessMm / 2 + 5 && minPerp < centerOffset + halfD - 5) {
      const label = col.label?.trim() ? `Flush to ${col.label.trim()}` : 'Pillar flush';
      wallPillars.push({ minAlong, maxAlong, center: col.position, label });
      tryCandidate(maxAlong + halfW, label, 165, col.position);
      tryCandidate(minAlong - halfW, label, 165, col.position);
    }
  }

  // 3. Neighbor side-by-side 0-mm flush & vertical-stack edge alignment along the same wall
  interface WallNeighbor {
    item: PlacedItem;
    along: number;
    halfW: number;
    sameVerticalBand: boolean;
  }
  const sameWallNeighbors: WallNeighbor[] = [];
  for (const other of otherItems) {
    if (other.id === candidate.id) continue;
    const otherFp = getItemFootprint2D(other);
    if (Math.abs(otherFp.axisX.x * dir.x + otherFp.axisX.z * dir.z) < 0.92) continue;
    const relOtherPerp =
      (other.position.x - wall.start.x) * faceN.x + (other.position.z - wall.start.z) * faceN.z;
    if (relOtherPerp < 0 || Math.abs(relOtherPerp - (wall.thicknessMm / 2 + other.depthMm / 2)) > 280) {
      continue;
    }

    const otherAlong =
      (other.position.x - wall.start.x) * dir.x + (other.position.z - wall.start.z) * dir.z;
    const sameBand =
      other.elevationMm < elevationMm + candidate.heightMm - 5 &&
      other.elevationMm + other.heightMm > elevationMm + 5;
    sameWallNeighbors.push({
      item: other,
      along: otherAlong,
      halfW: other.widthMm / 2,
      sameVerticalBand: sameBand,
    });

    if (sameBand) {
      // Exact 0-mm side-by-side flush left/right
      tryCandidate(
        otherAlong + other.widthMm / 2 + halfW,
        `Flush to ${other.name}`,
        155,
        other.position,
      );
      tryCandidate(
        otherAlong - other.widthMm / 2 - halfW,
        `Flush to ${other.name}`,
        155,
        other.position,
      );
    } else {
      // Align left/right edges with base or upper cabinets in another vertical band
      tryCandidate(
        otherAlong - other.widthMm / 2 + halfW,
        `Edge aligned (${other.name})`,
        110,
        other.position,
      );
      tryCandidate(
        otherAlong + other.widthMm / 2 - halfW,
        `Edge aligned (${other.name})`,
        110,
        other.position,
      );
    }
  }

  if (bestAlong !== null) {
    alongMm = bestAlong;
  } else if (gridStepMm > 0) {
    alongMm = Math.round(alongMm / gridStepMm) * gridStepMm;
  }

  // Clamp inside perpendicular corner walls so cabinets never penetrate into corner walls
  if (minAllowedAlong <= maxAllowedAlong) {
    if (alongMm < minAllowedAlong && rawAlongMm >= minAllowedAlong - 240) {
      alongMm = minAllowedAlong;
      bestLabel = bestLabel ?? 'Corner flush';
    } else if (alongMm > maxAllowedAlong && rawAlongMm <= maxAllowedAlong + 240) {
      alongMm = maxAllowedAlong;
      bestLabel = bestLabel ?? 'Corner flush';
    }
  }

  // Prevent accidental overlap with structural pillars along this wall
  for (const p of wallPillars) {
    const colCenterAlong = (p.minAlong + p.maxAlong) * 0.5;
    const colHalfW = (p.maxAlong - p.minAlong) * 0.5;
    const minSep = halfW + colHalfW;
    if (Math.abs(alongMm - colCenterAlong) < minSep - 1) {
      const pushRight = p.maxAlong + halfW;
      const pushLeft = p.minAlong - halfW;
      const candidateAlong =
        Math.abs(rawAlongMm - pushRight) <= Math.abs(rawAlongMm - pushLeft) ? pushRight : pushLeft;
      if (candidateAlong >= minAllowedAlong - 5 && candidateAlong <= maxAllowedAlong + 5) {
        alongMm = candidateAlong;
        bestLabel = p.label;
        alignGuideTarget = p.center;
      }
    }
  }

  // Prevent accidental overlap with same-band neighbors by pushing to nearest flush edge
  for (const n of sameWallNeighbors) {
    if (!n.sameVerticalBand) continue;
    const minSep = halfW + n.halfW;
    const diff = alongMm - n.along;
    if (Math.abs(diff) < minSep - 1) {
      const pushRight = n.along + minSep;
      const pushLeft = n.along - minSep;
      const candidateAlong =
        Math.abs(rawAlongMm - pushRight) <= Math.abs(rawAlongMm - pushLeft) ? pushRight : pushLeft;
      if (candidateAlong >= minAllowedAlong - 5 && candidateAlong <= maxAllowedAlong + 5) {
        alongMm = candidateAlong;
        bestLabel = `Flush to ${n.item.name}`;
        alignGuideTarget = n.item.position;
      }
    }
  }

  const p = toWorld(alongMm);
  if (alignGuideTarget) {
    guides.push({ from: p, to: alignGuideTarget, kind: 'align' });
  }

  return { alongMm, posX: p.x, posZ: p.z, label: bestLabel, guides };
}

function snapWallElevationMm(
  rawElevationMm: number,
  candidate: Pick<ItemSnapCandidate, 'id' | 'heightMm' | 'mountType'>,
  otherItems: PlacedItem[],
  ceilingHeightMm: number,
  gridStepMm: number,
  freeMove: boolean,
): { elevationMm: number; label: string | null } {
  const maxElevMm = Math.max(0, ceilingHeightMm - candidate.heightMm);
  if (freeMove) {
    return {
      elevationMm: Math.max(0, Math.min(maxElevMm, Math.round(rawElevationMm))),
      label: null,
    };
  }

  let bestElev: number | null = null;
  let bestDelta = 125;
  let bestLabel: string | null = null;

  const tryElev = (targetMm: number, label: string, maxDist: number) => {
    const clamped = Math.max(0, Math.min(maxElevMm, Math.round(targetMm)));
    const d = Math.abs(clamped - rawElevationMm);
    if (d <= maxDist && d < bestDelta) {
      bestDelta = d;
      bestElev = clamped;
      bestLabel = label;
    }
  };

  // 1. Align top edge or bottom edge with neighboring wall-mounted cabinets
  for (const other of otherItems) {
    if (other.id === candidate.id || other.mountType !== 'wall') continue;
    const otherTopMm = other.elevationMm + other.heightMm;
    // Top-line alignment (works even when cabinets have different heights!)
    tryElev(otherTopMm - candidate.heightMm, 'Top aligned', 125);
    // Bottom-line alignment
    tryElev(other.elevationMm, 'Bottom aligned', 105);
  }

  // 2. Flush to ceiling or floor
  tryElev(maxElevMm, 'Flush to ceiling', 75);
  if (rawElevationMm <= 40) {
    tryElev(0, 'Floor', 40);
  }

  if (bestElev !== null) {
    return { elevationMm: bestElev, label: bestLabel };
  }

  const vStep = gridStepMm > 0 ? Math.min(gridStepMm, 50) : 10;
  const snapped = Math.round(rawElevationMm / vStep) * vStep;
  return {
    elevationMm: Math.max(0, Math.min(maxElevMm, snapped)),
    label: null,
  };
}

export interface HostWallSnapResult {
  position: Point2DMm;
  elevationMm: number;
  rotationDeg: number;
  alongMm: number;
  snapLabel: string;
  guides: SnapGuideSegment[];
}

/**
 * Pure vertical+horizontal snapping for a wall-mounted item sliding on a known host wall.
 * Handles corner flush, open wall-end flush, 0-mm side-by-side neighbor snap, anti-collision,
 * base-cabinet edge alignment, and vertical top-line / bottom-line / ceiling alignment.
 */
export function snapItemOnHostWall(
  candidate: Pick<ItemSnapCandidate, 'id' | 'widthMm' | 'depthMm' | 'heightMm' | 'mountType'>,
  hostWall: Wall,
  sideSign: 1 | -1,
  rawAlongMm: number,
  rawElevationMm: number,
  allWalls: Wall[],
  otherItems: PlacedItem[],
  options: ItemSnapOptions,
): HostWallSnapResult {
  const ceilingHeightMm = options.ceilingHeightMm ?? 2700;
  const len = wallLengthMm(hostWall);
  const dir = wallDirection(hostWall);
  const leftN = wallLeftNormal(hostWall);
  const faceN: Point2DFloat = { x: leftN.x * sideSign, z: leftN.z * sideSign };
  const rotationDeg = normalizeAngleDeg((Math.atan2(-faceN.x, faceN.z) * 180) / Math.PI);

  const vert = snapWallElevationMm(
    rawElevationMm,
    candidate,
    otherItems,
    ceilingHeightMm,
    options.gridStepMm,
    Boolean(options.freeMove),
  );

  const horiz = snapAlongHostWall(
    hostWall,
    len,
    dir,
    faceN,
    rawAlongMm,
    vert.elevationMm,
    candidate,
    allWalls,
    otherItems,
    options.gridStepMm,
    Boolean(options.freeMove),
    options.baseboardDepthMm ?? 0,
    options.columns ?? [],
  );

  const elevCm = Math.round(vert.elevationMm / 10);
  const parts: string[] = [];
  if (horiz.label) parts.push(horiz.label);
  if (vert.label) parts.push(vert.label);
  parts.push(`↑ ${elevCm} cm`);

  return {
    position: { x: horiz.posX, z: horiz.posZ },
    elevationMm: vert.elevationMm,
    rotationDeg,
    alongMm: horiz.alongMm,
    snapLabel: parts.join(' · '),
    guides: horiz.guides,
  };
}

function snapCeilingItem(
  candidate: ItemSnapCandidate,
  otherItems: PlacedItem[],
  options: ItemSnapOptions,
): ItemSnapResult {
  let posX = Math.round(candidate.position.x);
  let posZ = Math.round(candidate.position.z);
  const rotationDeg = normalizeAngleDeg(candidate.rotationDeg);
  const guides: SnapGuideSegment[] = [];
  let snappedTo: ItemSnapResult['snappedTo'] = 'none';

  if (!options.freeMove) {
    // Align only to other ceiling-mounted items (no wall snapping, no stacking)
    const alignRadius = options.alignRadiusMm ?? 140;
    let bestDx = 0;
    let bestDxAbs = alignRadius;
    let alignX: PlacedItem | null = null;
    let bestDz = 0;
    let bestDzAbs = alignRadius;
    let alignZ: PlacedItem | null = null;
    for (const other of otherItems) {
      if (other.id === candidate.id || other.mountType !== 'ceiling') continue;
      const dx = other.position.x - posX;
      const dz = other.position.z - posZ;
      if (Math.abs(dx) <= bestDxAbs) {
        bestDxAbs = Math.abs(dx);
        bestDx = dx;
        alignX = other;
      }
      if (Math.abs(dz) <= bestDzAbs) {
        bestDzAbs = Math.abs(dz);
        bestDz = dz;
        alignZ = other;
      }
    }
    if (alignX) {
      posX = Math.round(posX + bestDx);
      guides.push({ from: { x: posX, z: posZ }, to: { x: posX, z: alignX.position.z }, kind: 'align' });
    } else if (options.gridStepMm > 0) {
      posX = Math.round(posX / options.gridStepMm) * options.gridStepMm;
    }
    if (alignZ) {
      posZ = Math.round(posZ + bestDz);
      guides.push({ from: { x: posX, z: posZ }, to: { x: alignZ.position.x, z: posZ }, kind: 'align' });
    } else if (options.gridStepMm > 0) {
      posZ = Math.round(posZ / options.gridStepMm) * options.gridStepMm;
    }
    snappedTo = alignX || alignZ ? 'align' : options.gridStepMm > 0 ? 'grid' : 'none';
  }

  const ceilMm =
    options.resolveCeilingHeightMm?.({ x: posX, z: posZ }) ?? options.ceilingHeightMm ?? 2700;
  const elevationMm = Math.max(0, Math.round(ceilMm - candidate.heightMm));

  return {
    position: { x: posX, z: posZ },
    elevationMm,
    rotationDeg,
    snappedTo,
    snapLabel: `CEILING MOUNT · ${Math.round(ceilMm / 10)} cm${snappedTo === 'align' ? ' · ALIGN' : ''}`,
    guides,
  };
}

export function snapPlacedItem(
  candidate: ItemSnapCandidate,
  walls: Wall[],
  otherItems: PlacedItem[],
  options: ItemSnapOptions,
): ItemSnapResult {
  if (candidate.mountType === 'ceiling') {
    return snapCeilingItem(candidate, otherItems, options);
  }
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
    const candidatesHere: Array<{
      host: PlacedItem;
      surface: StackSurface;
      worldH: number;
    }> = [];
    const needMm = candidate.heightMm - (candidate.hangBelowMm ?? 0);

    for (const other of otherItems) {
      if (other.id === candidate.id) continue;
      const otherFp = getItemFootprint2D(other);
      const local = toLocalInFootprint({ x: posX, z: posZ }, otherFp);
      const surfaces = resolveStackSurfaces(other);
      if (surfaces.length === 0) continue;

      const containing = surfaces
        .filter((s) => isLocalInsideRect(local, s.rect))
        .sort((a, b) => a.heightMm - b.heightMm);

      const otherBaseMm = other.elevationMm - (other.hangBelowMm ?? 0);

      for (let idx = 0; idx < containing.length; idx++) {
        const s = containing[idx]!;
        const worldH = otherBaseMm + s.heightMm;
        if (worldH <= 0) continue;

        let nextAboveWorldH = ceilingHeightMm;
        for (let nextIdx = idx + 1; nextIdx < containing.length; nextIdx++) {
          const above = containing[nextIdx]!;
          if (above.heightMm > s.heightMm) {
            nextAboveWorldH = otherBaseMm + above.heightMm;
            break;
          }
        }
        const headroom = nextAboveWorldH - worldH;
        if (needMm > headroom) continue;

        candidatesHere.push({ host: other, surface: s, worldH });
      }
    }

    if (candidatesHere.length > 0) {
      candidatesHere.sort((a, b) => b.worldH - a.worldH);
      const stackOptions: StackOption[] = candidatesHere.map((c) => ({
        hostItemId: c.host.id,
        surfaceId: c.surface.id,
        label: c.surface.label ?? null,
        heightMm: Math.round(c.worldH),
        rect: c.surface.rect,
      }));
      if (candidate.mountType === 'floor') {
        stackOptions.push({
          hostItemId: FLOOR_STACK_HOST_ID,
          surfaceId: FLOOR_STACK_SURFACE_ID,
          label: 'Floor',
          heightMm: 0,
          rect: {
            cxMm: 0,
            czMm: 0,
            widthMm: candidate.widthMm,
            depthMm: candidate.depthMm,
          },
        });
      }

      const rawIdx = options.stackSurfaceIndex ?? 0;
      const pickedIdx = ((rawIdx % stackOptions.length) + stackOptions.length) % stackOptions.length;
      if (pickedIdx >= candidatesHere.length) {
        return {
          position: { x: posX, z: posZ },
          elevationMm: 0,
          rotationDeg,
          snappedTo: 'stack',
          snapLabel: 'FLOOR (0 CM)',
          guides: [],
          hostItemId: undefined,
          hostSurfaceId: FLOOR_STACK_SURFACE_ID,
          stackOptions,
        };
      }

      const pick = candidatesHere[pickedIdx]!;
      const surfaceSuffix = pick.surface.label
        ? ` · ${pick.surface.label.toUpperCase()}`
        : '';

      return {
        position: { x: posX, z: posZ },
        elevationMm: Math.round(pick.worldH),
        rotationDeg,
        snappedTo: 'stack',
        snapLabel: `STACK ON ${pick.host.name.toUpperCase()}${surfaceSuffix}`,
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
        hostItemId: pick.host.id,
        hostSurfaceId: pick.surface.id,
        stackOptions,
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
    rotationDeg = normalizeAngleDeg((Math.atan2(-faceN.x, faceN.z) * 180) / Math.PI);

    if (candidate.mountType === 'wall' && elevationMm === 0) {
      elevationMm = 1450;
    }

    let elevLabel: string | null = null;
    if (candidate.mountType === 'wall') {
      const vert = snapWallElevationMm(
        elevationMm,
        candidate,
        otherItems,
        ceilingHeightMm,
        options.gridStepMm,
        false,
      );
      elevationMm = vert.elevationMm;
      elevLabel = vert.label;
    }

    const horiz = snapAlongHostWall(
      wall,
      len,
      dir,
      faceN,
      alongMm,
      elevationMm,
      candidate,
      walls,
      otherItems,
      options.gridStepMm,
      false,
      options.baseboardDepthMm ?? 0,
      options.columns ?? [],
    );
    posX = horiz.posX;
    posZ = horiz.posZ;

    const labelParts: string[] = [];
    if (horiz.label) {
      labelParts.push(horiz.label);
    } else {
      labelParts.push(candidate.mountType === 'wall' ? 'WALL MOUNT SNAP' : 'WALL SNAP');
    }
    if (elevLabel) labelParts.push(elevLabel);

    return {
      position: { x: posX, z: posZ },
      elevationMm,
      rotationDeg,
      snappedTo: 'wall',
      snapLabel: labelParts.join(' · '),
      guides: horiz.guides,
      snappedWallId: wall.id,
    };
  }

  // 2b. Freestanding structural pillar face snap (snap back of item flush against any of a pillar's 4 faces)
  const columns = options.columns ?? [];
  if (columns.length > 0) {
    interface PillarFaceHit {
      col: StructuralColumn;
      faceN: Point2DFloat;
      posX: number;
      posZ: number;
      rotationDeg: number;
      delta: number;
    }
    let bestPillarHit: PillarFaceHit | null = null;
    for (const col of columns) {
      if (elevationMm >= col.heightMm) continue;
      const fp = getItemFootprint2D(col);
      const dx = posX - fp.center.x;
      const dz = posZ - fp.center.z;
      const lx = dx * fp.axisX.x + dz * fp.axisX.z;
      const lz = dx * fp.axisZ.x + dz * fp.axisZ.z;

      const faces: Array<{
        normal: Point2DFloat;
        along: number;
        maxAlong: number;
        distFromCenter: number;
        faceDist: number;
      }> = [
        { normal: fp.axisZ, along: lx, maxAlong: fp.halfW + 120, distFromCenter: lz, faceDist: fp.halfD },
        { normal: { x: -fp.axisZ.x, z: -fp.axisZ.z }, along: lx, maxAlong: fp.halfW + 120, distFromCenter: -lz, faceDist: fp.halfD },
        { normal: fp.axisX, along: lz, maxAlong: fp.halfD + 120, distFromCenter: lx, faceDist: fp.halfW },
        { normal: { x: -fp.axisX.x, z: -fp.axisX.z }, along: lz, maxAlong: fp.halfD + 120, distFromCenter: -lx, faceDist: fp.halfW },
      ];

      for (const f of faces) {
        if (Math.abs(f.along) > f.maxAlong) continue;
        const distToFace = f.distFromCenter - f.faceDist;
        if (distToFace < -f.faceDist * 0.5 || distToFace > halfD + 160) continue;
        const delta = Math.abs(distToFace - halfD);
        if (!bestPillarHit || delta < bestPillarHit.delta) {
          const push = halfD - distToFace;
          bestPillarHit = {
            col,
            faceN: f.normal,
            posX: Math.round(posX + f.normal.x * push),
            posZ: Math.round(posZ + f.normal.z * push),
            rotationDeg: normalizeAngleDeg((Math.atan2(-f.normal.x, f.normal.z) * 180) / Math.PI),
            delta,
          };
        }
      }
    }

    if (bestPillarHit) {
      return {
        position: { x: bestPillarHit.posX, z: bestPillarHit.posZ },
        elevationMm,
        rotationDeg: bestPillarHit.rotationDeg,
        snappedTo: 'wall',
        snapLabel: bestPillarHit.col.label?.trim()
          ? `FLUSH TO ${bestPillarHit.col.label.trim().toUpperCase()}`
          : 'PILLAR SNAP',
        guides: [
          {
            from: { x: bestPillarHit.posX, z: bestPillarHit.posZ },
            to: bestPillarHit.col.position,
            kind: 'wall',
          },
        ],
      };
    }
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
