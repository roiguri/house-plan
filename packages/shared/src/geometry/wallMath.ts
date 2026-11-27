import type { BlueprintUnderlay, Opening, Point2DMm, Wall } from '../schemas.js';

export interface Point2DFloat {
  x: number;
  z: number;
}

export interface WallFootprint {
  wallId: string;
  lengthMm: number;
  dir: Point2DFloat;
  leftNormal: Point2DFloat;
  startLeft: Point2DFloat;
  endLeft: Point2DFloat;
  endRight: Point2DFloat;
  startRight: Point2DFloat;
  startLeftU: number;
  endLeftU: number;
  startRightU: number;
  endRightU: number;
}

export interface SnapResult {
  point: Point2DMm;
  snappedTo: 'endpoint' | 'wall' | 'grid' | 'none';
  snappedWallId?: string;
}

export interface OpeningValidationResult {
  opening: Opening;
  clamped: boolean;
  valid: boolean;
  reason?: string;
}

const ENDPOINT_CLUSTER_TOLERANCE_MM = 5;
const MIN_OPENING_END_MARGIN_MM = 50;

export function wallLengthMm(wall: Pick<Wall, 'start' | 'end'>): number {
  return Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z);
}

export function wallAngleDeg(wall: Pick<Wall, 'start' | 'end'>): number {
  const rad = Math.atan2(wall.end.z - wall.start.z, wall.end.x - wall.start.x);
  return (rad * 180) / Math.PI;
}

export function wallDirection(wall: Pick<Wall, 'start' | 'end'>): Point2DFloat {
  const len = wallLengthMm(wall);
  if (len < 1e-6) return { x: 1, z: 0 };
  return {
    x: (wall.end.x - wall.start.x) / len,
    z: (wall.end.z - wall.start.z) / len,
  };
}

/**
 * Left normal in plan (x = East, z = South): facing East (+x), left is North (-z).
 * Matches 3D Y-up cross product Y × dir.
 */
export function wallLeftNormal(wall: Pick<Wall, 'start' | 'end'>): Point2DFloat {
  const dir = wallDirection(wall);
  return { x: dir.z, z: -dir.x };
}

export function projectPointOntoSegment(
  pt: Point2DFloat,
  a: Point2DFloat,
  b: Point2DFloat,
): { alongMm: number; perpDistMm: number; projected: Point2DFloat; lengthMm: number } {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) {
    return { alongMm: 0, perpDistMm: Math.hypot(pt.x - a.x, pt.z - a.z), projected: { ...a }, lengthMm: 0 };
  }
  const ux = dx / len;
  const uz = dz / len;
  const relX = pt.x - a.x;
  const relZ = pt.z - a.z;
  const rawAlong = relX * ux + relZ * uz;
  const clampedAlong = Math.max(0, Math.min(len, rawAlong));
  const projected = { x: a.x + ux * clampedAlong, z: a.z + uz * clampedAlong };
  return {
    alongMm: clampedAlong,
    perpDistMm: Math.hypot(pt.x - projected.x, pt.z - projected.z),
    projected,
    lengthMm: len,
  };
}

export function snapPoint2D(
  pt: Point2DFloat,
  walls: Wall[],
  gridStepMm: number,
  endpointSnapRadiusMm = 300,
  excludeWallId?: string,
): SnapResult {
  let bestEndpoint: Point2DMm | null = null;
  let bestEndpointDist = endpointSnapRadiusMm;

  for (const wall of walls) {
    if (wall.id === excludeWallId) continue;
    for (const candidate of [wall.start, wall.end]) {
      const dist = Math.hypot(pt.x - candidate.x, pt.z - candidate.z);
      if (dist <= bestEndpointDist) {
        bestEndpointDist = dist;
        bestEndpoint = { x: candidate.x, z: candidate.z };
      }
    }
  }
  if (bestEndpoint) {
    return { point: bestEndpoint, snappedTo: 'endpoint' };
  }

  let bestWallPt: Point2DMm | null = null;
  let bestWallId: string | undefined;
  let bestWallDist = endpointSnapRadiusMm * 0.8;
  for (const wall of walls) {
    if (wall.id === excludeWallId) continue;
    const proj = projectPointOntoSegment(pt, wall.start, wall.end);
    if (proj.perpDistMm <= bestWallDist) {
      bestWallDist = proj.perpDistMm;
      bestWallPt = { x: Math.round(proj.projected.x), z: Math.round(proj.projected.z) };
      bestWallId = wall.id;
    }
  }
  if (bestWallPt && bestWallId) {
    return { point: bestWallPt, snappedTo: 'wall', snappedWallId: bestWallId };
  }

  if (gridStepMm > 0) {
    return {
      point: {
        x: Math.round(pt.x / gridStepMm) * gridStepMm,
        z: Math.round(pt.z / gridStepMm) * gridStepMm,
      },
      snappedTo: 'grid',
    };
  }

  return {
    point: { x: Math.round(pt.x), z: Math.round(pt.z) },
    snappedTo: 'none',
  };
}

export function constrainWallAngle(start: Point2DMm, end: Point2DFloat, stepDeg = 15): Point2DMm {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-3 || stepDeg <= 0) {
    return { x: Math.round(end.x), z: Math.round(end.z) };
  }
  const angleDeg = (Math.atan2(dz, dx) * 180) / Math.PI;
  const snappedRad = ((Math.round(angleDeg / stepDeg) * stepDeg) * Math.PI) / 180;
  return {
    x: Math.round(start.x + Math.cos(snappedRad) * len),
    z: Math.round(start.z + Math.sin(snappedRad) * len),
  };
}

interface JunctionBranch {
  wall: Wall;
  isStart: boolean;
  outDir: Point2DFloat;
  outLeftNormal: Point2DFloat;
  angleCcw: number;
}

function angleCcw(dir: Point2DFloat): number {
  const raw = Math.atan2(-dir.z, dir.x);
  return raw < 0 ? raw + Math.PI * 2 : raw;
}

function intersectOffsetRays(
  p1: Point2DFloat,
  d1: Point2DFloat,
  p2: Point2DFloat,
  d2: Point2DFloat,
  maxAbsT: number,
): number {
  const denom = d1.x * d2.z - d1.z * d2.x;
  if (Math.abs(denom) < 1e-4) {
    return 0;
  }
  const dx = p2.x - p1.x;
  const dz = p2.z - p1.z;
  const t1 = (dx * d2.z - dz * d2.x) / denom;
  if (!Number.isFinite(t1)) return 0;
  return Math.max(-maxAbsT, Math.min(maxAbsT, t1));
}

/**
 * Computes exact mitered corner quads & signed along-wall miter offsets for every wall.
 * Handles unjoined ends, L-corners, collinear 180° joins, T/X-junctions, mid-segment T-junctions,
 * and clamps acute spikes safely.
 */
export function computeWallFootprints(walls: Wall[]): Map<string, WallFootprint> {
  const footprints = new Map<string, WallFootprint>();

  // Initialize square-end footprints first
  for (const wall of walls) {
    const len = wallLengthMm(wall);
    const dir = wallDirection(wall);
    const leftNormal = wallLeftNormal(wall);
    const halfT = wall.thicknessMm / 2;

    footprints.set(wall.id, {
      wallId: wall.id,
      lengthMm: len,
      dir,
      leftNormal,
      startLeft: { x: wall.start.x + leftNormal.x * halfT, z: wall.start.z + leftNormal.z * halfT },
      endLeft: { x: wall.end.x + leftNormal.x * halfT, z: wall.end.z + leftNormal.z * halfT },
      endRight: { x: wall.end.x - leftNormal.x * halfT, z: wall.end.z - leftNormal.z * halfT },
      startRight: { x: wall.start.x - leftNormal.x * halfT, z: wall.start.z - leftNormal.z * halfT },
      startLeftU: 0,
      endLeftU: 0,
      startRightU: 0,
      endRightU: 0,
    });
  }

  // Cluster endpoints within ENDPOINT_CLUSTER_TOLERANCE_MM
  interface NodeCluster {
    anchor: Point2DFloat;
    branches: JunctionBranch[];
  }
  const clusters: NodeCluster[] = [];

  const addBranch = (pt: Point2DMm, wall: Wall, isStart: boolean) => {
    const len = wallLengthMm(wall);
    if (len < 1) return;
    const baseDir = wallDirection(wall);
    const outDir = isStart ? baseDir : { x: -baseDir.x, z: -baseDir.z };
    const outLeftNormal = { x: outDir.z, z: -outDir.x };
    const branch: JunctionBranch = {
      wall,
      isStart,
      outDir,
      outLeftNormal,
      angleCcw: angleCcw(outDir),
    };

    for (const cluster of clusters) {
      if (Math.hypot(pt.x - cluster.anchor.x, pt.z - cluster.anchor.z) <= ENDPOINT_CLUSTER_TOLERANCE_MM) {
        cluster.branches.push(branch);
        return;
      }
    }
    clusters.push({ anchor: { x: pt.x, z: pt.z }, branches: [branch] });
  };

  for (const wall of walls) {
    addBranch(wall.start, wall, true);
    addBranch(wall.end, wall, false);
  }

  for (const cluster of clusters) {
    if (cluster.branches.length < 2) {
      // Check if an unjoined endpoint meets the interior of another wall (mid-segment T-junction)
      const solo = cluster.branches[0];
      if (!solo) continue;
      for (const host of walls) {
        if (host.id === solo.wall.id) continue;
        const proj = projectPointOntoSegment(cluster.anchor, host.start, host.end);
        if (
          proj.perpDistMm <= ENDPOINT_CLUSTER_TOLERANCE_MM &&
          proj.alongMm > ENDPOINT_CLUSTER_TOLERANCE_MM &&
          proj.alongMm < proj.lengthMm - ENDPOINT_CLUSTER_TOLERANCE_MM
        ) {
          const fp = footprints.get(solo.wall.id)!;
          const hostN = wallLeftNormal(host);
          const hostD = wallDirection(host);
          const hostHalf = host.thicknessMm / 2;
          const soloHalf = solo.wall.thicknessMm / 2;
          const dot = solo.outDir.x * hostN.x + solo.outDir.z * hostN.z;
          const faceNormal = dot >= 0 ? hostN : { x: -hostN.x, z: -hostN.z };
          const facePoint = {
            x: proj.projected.x + faceNormal.x * hostHalf,
            z: proj.projected.z + faceNormal.z * hostHalf,
          };
          const maxT = Math.max(solo.wall.thicknessMm, host.thicknessMm) * 2;
          const tLeft = intersectOffsetRays(
            { x: cluster.anchor.x + solo.outLeftNormal.x * soloHalf, z: cluster.anchor.z + solo.outLeftNormal.z * soloHalf },
            solo.outDir,
            facePoint,
            hostD,
            maxT,
          );
          const tRight = intersectOffsetRays(
            { x: cluster.anchor.x - solo.outLeftNormal.x * soloHalf, z: cluster.anchor.z - solo.outLeftNormal.z * soloHalf },
            solo.outDir,
            facePoint,
            hostD,
            maxT,
          );
          if (solo.isStart) {
            fp.startLeftU = tLeft;
            fp.startRightU = tRight;
            fp.startLeft = {
              x: cluster.anchor.x + fp.leftNormal.x * soloHalf + fp.dir.x * tLeft,
              z: cluster.anchor.z + fp.leftNormal.z * soloHalf + fp.dir.z * tLeft,
            };
            fp.startRight = {
              x: cluster.anchor.x - fp.leftNormal.x * soloHalf + fp.dir.x * tRight,
              z: cluster.anchor.z - fp.leftNormal.z * soloHalf + fp.dir.z * tRight,
            };
          } else {
            fp.endLeftU = -tRight;
            fp.endRightU = -tLeft;
            fp.endLeft = {
              x: cluster.anchor.x + fp.leftNormal.x * soloHalf + fp.dir.x * (-tRight),
              z: cluster.anchor.z + fp.leftNormal.z * soloHalf + fp.dir.z * (-tRight),
            };
            fp.endRight = {
              x: cluster.anchor.x - fp.leftNormal.x * soloHalf + fp.dir.x * (-tLeft),
              z: cluster.anchor.z - fp.leftNormal.z * soloHalf + fp.dir.z * (-tLeft),
            };
          }
          break;
        }
      }
      continue;
    }

    const sorted = [...cluster.branches].sort((a, b) => a.angleCcw - b.angleCcw);
    const n = sorted.length;

    for (let i = 0; i < n; i++) {
      const curr = sorted[i]!;
      const leftNeighbor = sorted[(i + 1) % n]!;
      const rightNeighbor = sorted[(i - 1 + n) % n]!;

      const fp = footprints.get(curr.wall.id)!;
      const halfC = curr.wall.thicknessMm / 2;

      // Left face of `curr` (viewed outward from junction) meets Right face of `leftNeighbor`
      const halfL = leftNeighbor.wall.thicknessMm / 2;
      const maxTL = Math.max(curr.wall.thicknessMm, leftNeighbor.wall.thicknessMm) * 3;
      const pCurrLeft = {
        x: cluster.anchor.x + curr.outLeftNormal.x * halfC,
        z: cluster.anchor.z + curr.outLeftNormal.z * halfC,
      };
      const pOtherRight = {
        x: cluster.anchor.x - leftNeighbor.outLeftNormal.x * halfL,
        z: cluster.anchor.z - leftNeighbor.outLeftNormal.z * halfL,
      };
      const tOutLeft = intersectOffsetRays(pCurrLeft, curr.outDir, pOtherRight, leftNeighbor.outDir, maxTL);

      // Right face of `curr` (viewed outward from junction) meets Left face of `rightNeighbor`
      const halfR = rightNeighbor.wall.thicknessMm / 2;
      const maxTR = Math.max(curr.wall.thicknessMm, rightNeighbor.wall.thicknessMm) * 3;
      const pCurrRight = {
        x: cluster.anchor.x - curr.outLeftNormal.x * halfC,
        z: cluster.anchor.z - curr.outLeftNormal.z * halfC,
      };
      const pOtherLeft = {
        x: cluster.anchor.x + rightNeighbor.outLeftNormal.x * halfR,
        z: cluster.anchor.z + rightNeighbor.outLeftNormal.z * halfR,
      };
      const tOutRight = intersectOffsetRays(pCurrRight, curr.outDir, pOtherLeft, rightNeighbor.outDir, maxTR);

      if (curr.isStart) {
        // outDir === wall.dir; outLeftNormal === wall.leftNormal
        fp.startLeftU = tOutLeft;
        fp.startRightU = tOutRight;
        fp.startLeft = {
          x: pCurrLeft.x + curr.outDir.x * tOutLeft,
          z: pCurrLeft.z + curr.outDir.z * tOutLeft,
        };
        fp.startRight = {
          x: pCurrRight.x + curr.outDir.x * tOutRight,
          z: pCurrRight.z + curr.outDir.z * tOutRight,
        };
      } else {
        // outDir === -wall.dir; outLeftNormal === -wall.leftNormal
        // Therefore: outLeft corresponds to wall.endRight, outRight corresponds to wall.endLeft!
        fp.endRightU = -tOutLeft;
        fp.endLeftU = -tOutRight;
        fp.endRight = {
          x: pCurrLeft.x + curr.outDir.x * tOutLeft,
          z: pCurrLeft.z + curr.outDir.z * tOutLeft,
        };
        fp.endLeft = {
          x: pCurrRight.x + curr.outDir.x * tOutRight,
          z: pCurrRight.z + curr.outDir.z * tOutRight,
        };
      }
    }
  }

  return footprints;
}

export function validateAndClampOpening(
  opening: Opening,
  wall: Wall,
  siblingOpenings: Opening[],
): OpeningValidationResult {
  const len = Math.floor(wallLengthMm(wall));
  const maxAllowedWidth = len - MIN_OPENING_END_MARGIN_MM * 2;
  if (maxAllowedWidth < 200) {
    return {
      opening,
      clamped: false,
      valid: false,
      reason: 'Wall is too short to fit an opening cleanly.',
    };
  }

  let clamped = false;
  let widthMm = Math.round(opening.widthMm);
  if (widthMm > maxAllowedWidth) {
    widthMm = maxAllowedWidth;
    clamped = true;
  }

  let sillHeightMm = Math.max(0, Math.round(opening.sillHeightMm));
  if (opening.kind === 'door' || opening.kind === 'archway') {
    if (sillHeightMm !== 0) {
      sillHeightMm = 0;
      clamped = true;
    }
  }

  const maxOpeningHeight = Math.max(200, wall.heightMm - sillHeightMm - 20);
  let heightMm = Math.round(opening.heightMm);
  if (sillHeightMm + heightMm > wall.heightMm - 20) {
    heightMm = maxOpeningHeight;
    clamped = true;
  }

  const maxOffset = Math.max(MIN_OPENING_END_MARGIN_MM, len - widthMm - MIN_OPENING_END_MARGIN_MM);
  let offsetAlongWallMm = Math.round(opening.offsetAlongWallMm);
  if (offsetAlongWallMm < MIN_OPENING_END_MARGIN_MM) {
    offsetAlongWallMm = MIN_OPENING_END_MARGIN_MM;
    clamped = true;
  } else if (offsetAlongWallMm > maxOffset) {
    offsetAlongWallMm = maxOffset;
    clamped = true;
  }

  const candidate: Opening = {
    ...opening,
    widthMm,
    heightMm,
    sillHeightMm,
    offsetAlongWallMm,
  };

  for (const sibling of siblingOpenings) {
    if (sibling.id === opening.id || sibling.wallId !== wall.id) continue;
    const aStart = candidate.offsetAlongWallMm;
    const aEnd = aStart + candidate.widthMm;
    const bStart = sibling.offsetAlongWallMm - 30;
    const bEnd = sibling.offsetAlongWallMm + sibling.widthMm + 30;
    if (aStart < bEnd && aEnd > bStart) {
      return {
        opening: candidate,
        clamped,
        valid: false,
        reason: 'Opening overlaps an existing door or window on this wall.',
      };
    }
  }

  return { opening: candidate, clamped, valid: true };
}

export function computeBlueprintCalibration(
  p1Px: { x: number; y: number },
  p2Px: { x: number; y: number },
  knownDistanceMm: number,
  autoDeskew = false,
): { mmPerPixel: number; pixelSpan: number; deskewRotationDeg: number } {
  const dx = p2Px.x - p1Px.x;
  const dy = p2Px.y - p1Px.y;
  const pixelSpan = Math.hypot(dx, dy);
  if (pixelSpan < 1e-3 || knownDistanceMm <= 0) {
    return { mmPerPixel: 10, pixelSpan: 0, deskewRotationDeg: 0 };
  }

  let deskewRotationDeg = 0;
  if (autoDeskew) {
    const rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const nearestCardinal = Math.round(rawDeg / 90) * 90;
    deskewRotationDeg = Number((nearestCardinal - rawDeg).toFixed(2));
  }

  return {
    mmPerPixel: knownDistanceMm / pixelSpan,
    pixelSpan,
    deskewRotationDeg,
  };
}

export function getBlueprintDimensionsMm(bp: BlueprintUnderlay): { widthMm: number; depthMm: number } {
  return {
    widthMm: Math.round(bp.imageWidthPx * bp.mmPerPixel),
    depthMm: Math.round(bp.imageHeightPx * bp.mmPerPixel),
  };
}
