import type { Floor, Opening, PlacedItem, Point2DMm, Wall } from '../schemas.js';
import { getItemFootprint2D, type ItemFootprint2D } from './placementMath.js';
import {
  computeWallFootprints,
  wallDirection,
  wallLeftNormal,
  type Point2DFloat,
} from './wallMath.js';

export type ClearanceIssueKind =
  | 'item_wall_overlap'
  | 'item_item_overlap'
  | 'door_swing_conflict'
  | 'clearance_zone_blocked'
  | 'narrow_walkway';

export type ClearanceSeverity = 'error' | 'warning';

export interface ClearanceIssue {
  id: string;
  kind: ClearanceIssueKind;
  severity: ClearanceSeverity;
  itemIds: string[];
  title: string;
  detail: string;
  overlapOrGapMm: number;
  anchor: Point2DMm;
  zonePolygon: Point2DMm[];
}

export function verticalIntervalsOverlap(
  aElevMm: number,
  aHeightMm: number,
  bElevMm: number,
  bHeightMm: number,
  toleranceMm = 10,
): boolean {
  return (
    aElevMm + toleranceMm < bElevMm + bHeightMm &&
    bElevMm + toleranceMm < aElevMm + aHeightMm
  );
}

/**
 * Matches `OpeningsMesh.tsx` 3D door leaf geometry & swing arc coordinates exactly.
 */
function buildDoorSwingGeometryPoints(
  opening: Opening,
  wall: Wall,
  steps = 8,
): { hinge: Point2DMm; arc: Point2DMm[] } {
  const dir = wallDirection(wall);
  const leftN = wallLeftNormal(wall);
  const centerAlong = opening.offsetAlongWallMm + opening.widthMm * 0.5;
  const cx = wall.start.x + dir.x * centerAlong;
  const cz = wall.start.z + dir.z * centerAlong;

  const toWorld = (lx: number, lz: number): Point2DMm => ({
    x: Math.round(cx + lx * dir.x - lz * leftN.x),
    z: Math.round(cz + lx * dir.z - lz * leftN.z),
  });

  const swingSideSign = opening.swingDirection === 'inward' ? 1 : -1;
  const hingeX = opening.hingeSide === 'left' ? -opening.widthMm * 0.5 + 20 : opening.widthMm * 0.5 - 20;
  const hingeZ = swingSideSign * (wall.thicknessMm * 0.5);
  const leafSpan = Math.max(200, opening.widthMm - 40);
  const swingRad = (Math.min(180, Math.max(5, opening.swingAngleDeg)) * Math.PI) / 180;

  const doorPivotRotY =
    opening.hingeSide === 'left'
      ? swingSideSign > 0
        ? -swingRad
        : swingRad
      : swingSideSign > 0
        ? Math.PI + swingRad
        : Math.PI - swingRad;

  const startA = opening.hingeSide === 'left' ? 0 : Math.PI;
  const endA = doorPivotRotY;

  const hinge = toWorld(hingeX, hingeZ);
  const arc: Point2DMm[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = startA + (endA - startA) * t;
    arc.push(toWorld(hingeX + Math.cos(a) * leafSpan, hingeZ - Math.sin(a) * leafSpan));
  }
  return { hinge, arc };
}

export function getDoorSwingPolygonMm(
  opening: Opening,
  wall: Wall,
  steps = 8,
): Point2DMm[] {
  const { hinge, arc } = buildDoorSwingGeometryPoints(opening, wall, steps);
  return [hinge, ...arc];
}

export function getDoorSwingWedgesMm(
  opening: Opening,
  wall: Wall,
  steps = 8,
): Point2DMm[][] {
  const { hinge, arc } = buildDoorSwingGeometryPoints(opening, wall, steps);
  const wedges: Point2DMm[][] = [];
  for (let i = 0; i < arc.length - 1; i++) {
    wedges.push([hinge, arc[i]!, arc[i + 1]!]);
  }
  return wedges;
}

function projectPolyOnAxis(
  poly: Point2DFloat[],
  nx: number,
  nz: number,
): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const pt of poly) {
    const p = pt.x * nx + pt.z * nz;
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return { min, max };
}

export function satPolygonOverlapMm(polyA: Point2DFloat[], polyB: Point2DFloat[]): number {
  if (polyA.length < 3 || polyB.length < 3) return 0;
  let minOverlap = Infinity;

  const checkAxes = (poly: Point2DFloat[]) => {
    for (let i = 0; i < poly.length; i++) {
      const p0 = poly[i]!;
      const p1 = poly[(i + 1) % poly.length]!;
      const ex = p1.x - p0.x;
      const ez = p1.z - p0.z;
      const len = Math.hypot(ex, ez);
      if (len < 1e-6) continue;
      const nx = -ez / len;
      const nz = ex / len;
      const projA = projectPolyOnAxis(polyA, nx, nz);
      const projB = projectPolyOnAxis(polyB, nx, nz);
      const overlap = Math.min(projA.max, projB.max) - Math.max(projA.min, projB.min);
      if (overlap <= 0) {
        return 0;
      }
      if (overlap < minOverlap) {
        minOverlap = overlap;
      }
    }
    return minOverlap;
  };

  if (checkAxes(polyA) === 0) return 0;
  if (checkAxes(polyB) === 0) return 0;
  return Number.isFinite(minOverlap) ? minOverlap : 0;
}

function closestPointOnSeg(pt: Point2DFloat, a: Point2DFloat, b: Point2DFloat): Point2DFloat {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return { ...a };
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / lenSq));
  return { x: a.x + dx * t, z: a.z + dz * t };
}

export function polygonMinDistanceMm(
  polyA: Point2DFloat[],
  polyB: Point2DFloat[],
): { distanceMm: number; midpoint: Point2DMm; closestA: Point2DMm; closestB: Point2DMm } {
  if (satPolygonOverlapMm(polyA, polyB) > 0) {
    const cx = Math.round(polyA.reduce((s, p) => s + p.x, 0) / polyA.length);
    const cz = Math.round(polyA.reduce((s, p) => s + p.z, 0) / polyA.length);
    return {
      distanceMm: 0,
      midpoint: { x: cx, z: cz },
      closestA: { x: cx, z: cz },
      closestB: { x: cx, z: cz },
    };
  }

  let bestDist = Infinity;
  let bestA: Point2DFloat = polyA[0]!;
  let bestB: Point2DFloat = polyB[0]!;

  for (const ptA of polyA) {
    for (let i = 0; i < polyB.length; i++) {
      const candidate = closestPointOnSeg(ptA, polyB[i]!, polyB[(i + 1) % polyB.length]!);
      const d = Math.hypot(ptA.x - candidate.x, ptA.z - candidate.z);
      if (d < bestDist) {
        bestDist = d;
        bestA = ptA;
        bestB = candidate;
      }
    }
  }

  for (const ptB of polyB) {
    for (let i = 0; i < polyA.length; i++) {
      const candidate = closestPointOnSeg(ptB, polyA[i]!, polyA[(i + 1) % polyA.length]!);
      const d = Math.hypot(ptB.x - candidate.x, ptB.z - candidate.z);
      if (d < bestDist) {
        bestDist = d;
        bestA = candidate;
        bestB = ptB;
      }
    }
  }

  return {
    distanceMm: Math.round(bestDist),
    midpoint: { x: Math.round((bestA.x + bestB.x) / 2), z: Math.round((bestA.z + bestB.z) / 2) },
    closestA: { x: Math.round(bestA.x), z: Math.round(bestA.z) },
    closestB: { x: Math.round(bestB.x), z: Math.round(bestB.z) },
  };
}

function roundPoly(poly: Point2DFloat[]): Point2DMm[] {
  return poly.map((p) => ({ x: Math.round(p.x), z: Math.round(p.z) }));
}

function polyCentroid(poly: Point2DFloat[]): Point2DMm {
  return {
    x: Math.round(poly.reduce((s, p) => s + p.x, 0) / Math.max(1, poly.length)),
    z: Math.round(poly.reduce((s, p) => s + p.z, 0) / Math.max(1, poly.length)),
  };
}

function buildSideZonePolygon(
  item: PlacedItem,
  side: 'front' | 'back' | 'left' | 'right',
  depthMm: number,
): Point2DMm[] {
  const fp = getItemFootprint2D(item);
  const toWorld = (lx: number, lz: number): Point2DMm => ({
    x: Math.round(fp.center.x + lx * fp.axisX.x + lz * fp.axisZ.x),
    z: Math.round(fp.center.z + lx * fp.axisX.z + lz * fp.axisZ.z),
  });

  switch (side) {
    case 'front':
      return [
        toWorld(-fp.halfW, fp.halfD),
        toWorld(fp.halfW, fp.halfD),
        toWorld(fp.halfW, fp.halfD + depthMm),
        toWorld(-fp.halfW, fp.halfD + depthMm),
      ];
    case 'back':
      return [
        toWorld(-fp.halfW, -fp.halfD - depthMm),
        toWorld(fp.halfW, -fp.halfD - depthMm),
        toWorld(fp.halfW, -fp.halfD),
        toWorld(-fp.halfW, -fp.halfD),
      ];
    case 'left':
      return [
        toWorld(-fp.halfW - depthMm, -fp.halfD),
        toWorld(-fp.halfW, -fp.halfD),
        toWorld(-fp.halfW, fp.halfD),
        toWorld(-fp.halfW - depthMm, fp.halfD),
      ];
    case 'right':
      return [
        toWorld(fp.halfW, -fp.halfD),
        toWorld(fp.halfW + depthMm, -fp.halfD),
        toWorld(fp.halfW + depthMm, fp.halfD),
        toWorld(fp.halfW, fp.halfD),
      ];
  }
}

function isPointInsideItemFootprint2D(pt: Point2DFloat, fp: ItemFootprint2D): boolean {
  const dx = pt.x - fp.center.x;
  const dz = pt.z - fp.center.z;
  const lx = dx * fp.axisX.x + dz * fp.axisX.z;
  const lz = dx * fp.axisZ.x + dz * fp.axisZ.z;
  return Math.abs(lx) <= fp.halfW + 5 && Math.abs(lz) <= fp.halfD + 5;
}

function isErgonomicAdjacentPair(
  a: PlacedItem,
  b: PlacedItem,
  distMm: number,
  fpA: ItemFootprint2D,
  fpB: ItemFootprint2D,
): boolean {
  if (a.category === 'plants' || b.category === 'plants') {
    return true;
  }
  const recipes = new Set([a.recipe, b.recipe]);
  if (
    recipes.has('chair') &&
    (recipes.has('dining_table') || recipes.has('desk') || recipes.has('kitchen_island'))
  ) {
    return true;
  }
  if (
    a.recipe === 'chair' &&
    b.recipe === 'chair' &&
    fpA.axisZ.x * fpB.axisZ.x + fpA.axisZ.z * fpB.axisZ.z > 0.9 &&
    distMm <= 700
  ) {
    return true;
  }
  if (
    recipes.has('coffee_table') &&
    (recipes.has('sofa') || recipes.has('armchair'))
  ) {
    return true;
  }
  if (a.recipe === 'bed' && b.category === 'bedroom') return true;
  if (b.recipe === 'bed' && a.category === 'bedroom') return true;
  const kitchenOrAppliance = (cat: string) => cat === 'kitchen' || cat === 'appliances';
  if (kitchenOrAppliance(a.category) && kitchenOrAppliance(b.category)) {
    const sameFacing = fpA.axisZ.x * fpB.axisZ.x + fpA.axisZ.z * fpB.axisZ.z > 0.9;
    const perpOffset = Math.abs(
      (b.position.x - a.position.x) * fpA.axisZ.x +
        (b.position.z - a.position.z) * fpA.axisZ.z,
    );
    if (sameFacing && perpOffset < 200) {
      return true;
    }
    if (distMm < 250) {
      return true;
    }
  }
  if (a.category === 'seating' && b.category === 'seating' && distMm < 300) {
    return true;
  }
  return false;
}

function itemBottomMm(item: Pick<PlacedItem, 'elevationMm' | 'hangBelowMm'>): number {
  return item.elevationMm - (item.hangBelowMm ?? 0);
}

function makePairKey(idA: string, idB: string): string {
  return idA < idB ? `${idA}::${idB}` : `${idB}::${idA}`;
}

export function evaluateFloorClearances(
  floor: Floor,
  items: PlacedItem[],
  minWalkwayMm = 800,
): ClearanceIssue[] {
  const issues: ClearanceIssue[] = [];
  const wallFootprints = computeWallFootprints(floor.walls);
  const footprints = new Map(items.map((item) => [item.id, getItemFootprint2D(item)]));
  const overlappingPairs = new Set<string>();

  const wallPolys = floor.walls
    .map((wall) => {
      const fp = wallFootprints.get(wall.id);
      if (!fp) return null;
      return {
        wall,
        poly: [fp.startLeft, fp.endLeft, fp.endRight, fp.startRight] as Point2DFloat[],
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  // 1. Item <-> Wall overlap
  for (const item of items) {
    const itemPoly = footprints.get(item.id)!.corners;
    for (const { wall, poly } of wallPolys) {
      if (item.elevationMm >= wall.heightMm) continue;
      const depth = satPolygonOverlapMm(itemPoly, poly);
      if (depth > 15) {
        const rounded = Math.round(depth);
        issues.push({
          id: `wall-overlap:${item.id}:${wall.id}`,
          kind: 'item_wall_overlap',
          severity: 'error',
          itemIds: [item.id],
          title: 'Wall Overlap',
          detail: `${item.name} overlaps ${wall.kind} wall by ${rounded} mm`,
          overlapOrGapMm: rounded,
          anchor: item.position,
          zonePolygon: roundPoly(itemPoly),
        });
      }
    }
  }

  // 2. Item <-> Item overlap
  for (let i = 0; i < items.length; i++) {
    const a = items[i]!;
    if (a.noCollision) continue;
    const polyA = footprints.get(a.id)!.corners;
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j]!;
      if (b.noCollision) continue;
      if (
        !verticalIntervalsOverlap(
          itemBottomMm(a),
          a.heightMm,
          itemBottomMm(b),
          b.heightMm,
        )
      ) {
        continue;
      }
      const polyB = footprints.get(b.id)!.corners;
      const depth = satPolygonOverlapMm(polyA, polyB);
      if (depth > 15) {
        overlappingPairs.add(makePairKey(a.id, b.id));
        const rounded = Math.round(depth);
        issues.push({
          id: `item-overlap:${a.id}:${b.id}`,
          kind: 'item_item_overlap',
          severity: 'error',
          itemIds: [a.id, b.id],
          title: 'Item Collision',
          detail: `${a.name} overlaps ${b.name} by ${rounded} mm`,
          overlapOrGapMm: rounded,
          anchor: {
            x: Math.round((a.position.x + b.position.x) / 2),
            z: Math.round((a.position.z + b.position.z) / 2),
          },
          zonePolygon: roundPoly(polyA),
        });
      }
    }
  }

  // 3. Door Swing Conflict
  const wallMap = new Map(floor.walls.map((w) => [w.id, w]));
  for (const opening of floor.openings) {
    if (opening.kind !== 'door' || opening.swingAngleDeg <= 0) continue;
    const wall = wallMap.get(opening.wallId);
    if (!wall) continue;
    const wedges = getDoorSwingWedgesMm(opening, wall);
    const swingPoly = getDoorSwingPolygonMm(opening, wall);

    for (const item of items) {
      if (item.noCollision) continue;
      if (
        !verticalIntervalsOverlap(
          itemBottomMm(item),
          item.heightMm,
          opening.sillHeightMm,
          opening.heightMm,
        )
      ) {
        continue;
      }
      const itemPoly = footprints.get(item.id)!.corners;
      let maxDepth = 0;
      for (const wedge of wedges) {
        const d = satPolygonOverlapMm(itemPoly, wedge);
        if (d > maxDepth) maxDepth = d;
      }
      if (maxDepth > 15) {
        const rounded = Math.round(maxDepth);
        issues.push({
          id: `door-conflict:${opening.id}:${item.id}`,
          kind: 'door_swing_conflict',
          severity: 'error',
          itemIds: [item.id],
          title: 'Door Swing Conflict',
          detail: `${item.name} blocks door swing (${rounded} mm overlap)`,
          overlapOrGapMm: rounded,
          anchor: polyCentroid(swingPoly),
          zonePolygon: swingPoly,
        });
      }
    }
  }

  // 4. Functional Pull-Out / Access Clearance Zones Blocked
  const sideEntries = ['front', 'back', 'left', 'right'] as const;
  for (const item of items) {
    if (item.noCollision) continue;
    const zones = item.clearanceZones;
    const sideDepths: Record<(typeof sideEntries)[number], number | undefined> = {
      front: zones.frontMm,
      back: zones.backMm,
      left: zones.leftMm,
      right: zones.rightMm,
    };

    for (const side of sideEntries) {
      const depthMm = sideDepths[side];
      if (!depthMm || depthMm <= 0) continue;
      const zonePoly = buildSideZonePolygon(item, side, depthMm);

      for (const { wall, poly } of wallPolys) {
        if (item.elevationMm >= wall.heightMm) continue;
        const overlap = satPolygonOverlapMm(zonePoly, poly);
        if (overlap > 20) {
          const rounded = Math.round(overlap);
          issues.push({
            id: `zone-wall:${item.id}:${side}:${wall.id}`,
            kind: 'clearance_zone_blocked',
            severity: 'warning',
            itemIds: [item.id],
            title: 'Access Clearance Blocked',
            detail: `${item.name} ${side} clearance blocked by ${wall.kind} wall (${rounded} mm)`,
            overlapOrGapMm: rounded,
            anchor: polyCentroid(zonePoly),
            zonePolygon: zonePoly,
          });
        }
      }

      for (const other of items) {
        if (other.id === item.id || other.noCollision) continue;
        if (other.category === 'plants' && side !== 'front') continue;
        if (item.recipe === 'desk' && side === 'front' && other.recipe === 'chair') continue;
        if (item.recipe === 'bed' && (side === 'left' || side === 'right') && other.category === 'bedroom') continue;
        if ((item.recipe === 'sofa' || item.recipe === 'armchair') && side === 'front' && other.recipe === 'coffee_table') continue;
        if (
          !verticalIntervalsOverlap(
            itemBottomMm(item),
            item.heightMm,
            itemBottomMm(other),
            other.heightMm,
          )
        ) {
          continue;
        }
        const otherPoly = footprints.get(other.id)!.corners;
        const overlap = satPolygonOverlapMm(zonePoly, otherPoly);
        if (overlap > 20) {
          const rounded = Math.round(overlap);
          issues.push({
            id: `zone-item:${item.id}:${side}:${other.id}`,
            kind: 'clearance_zone_blocked',
            severity: 'warning',
            itemIds: [item.id, other.id],
            title: 'Access Clearance Blocked',
            detail: `${other.name} encroaches on ${item.name} ${side} clearance (${rounded} mm)`,
            overlapOrGapMm: rounded,
            anchor: polyCentroid(zonePoly),
            zonePolygon: zonePoly,
          });
        }
      }
    }
  }

  // 5. Narrow Walkways (< 800 mm default)
  const walkwayObstructors = items.filter(
    (item) =>
      !item.noCollision &&
      item.mountType === 'floor' &&
      item.elevationMm < 500 &&
      item.heightMm >= 350,
  );

  const buildCorridorQuad = (a: Point2DMm, b: Point2DMm, halfWidthMm = 140): Point2DMm[] => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1) return [a, a, a, a];
    const nx = (-dz / len) * halfWidthMm;
    const nz = (dx / len) * halfWidthMm;
    return [
      { x: Math.round(a.x + nx), z: Math.round(a.z + nz) },
      { x: Math.round(b.x + nx), z: Math.round(b.z + nz) },
      { x: Math.round(b.x - nx), z: Math.round(b.z - nz) },
      { x: Math.round(a.x - nx), z: Math.round(a.z - nz) },
    ];
  };

  for (let i = 0; i < walkwayObstructors.length; i++) {
    const a = walkwayObstructors[i]!;
    const fpA = footprints.get(a.id)!;
    const polyA = fpA.corners;

    for (let j = i + 1; j < walkwayObstructors.length; j++) {
      const b = walkwayObstructors[j]!;
      if (overlappingPairs.has(makePairKey(a.id, b.id))) continue;

      const fpB = footprints.get(b.id)!;
      const distRes = polygonMinDistanceMm(polyA, fpB.corners);
      if (
        distRes.distanceMm > 35 &&
        distRes.distanceMm < minWalkwayMm &&
        !isErgonomicAdjacentPair(a, b, distRes.distanceMm, fpA, fpB)
      ) {
        const occludedByThird = walkwayObstructors.some(
          (c) =>
            c.id !== a.id &&
            c.id !== b.id &&
            isPointInsideItemFootprint2D(distRes.midpoint, footprints.get(c.id)!),
        );
        if (occludedByThird) continue;
        issues.push({
          id: `walkway-items:${a.id}:${b.id}`,
          kind: 'narrow_walkway',
          severity: 'warning',
          itemIds: [a.id, b.id],
          title: 'Narrow Walkway',
          detail: `${Math.round(distRes.distanceMm / 10)} cm between ${a.name} & ${b.name} (min ${Math.round(minWalkwayMm / 10)} cm)`,
          overlapOrGapMm: distRes.distanceMm,
          anchor: distRes.midpoint,
          zonePolygon: buildCorridorQuad(distRes.closestA, distRes.closestB),
        });
      }
    }

    // Check tall/major furniture against opposing walls
    if (a.heightMm >= 550) {
      for (const { wall, poly } of wallPolys) {
        if (a.elevationMm >= wall.heightMm) continue;
        const distRes = polygonMinDistanceMm(polyA, poly);
        if (distRes.distanceMm > 200 && distRes.distanceMm < minWalkwayMm) {
          issues.push({
            id: `walkway-wall:${a.id}:${wall.id}`,
            kind: 'narrow_walkway',
            severity: 'warning',
            itemIds: [a.id],
            title: 'Narrow Walkway',
            detail: `${Math.round(distRes.distanceMm / 10)} cm walkway past ${a.name} (min ${Math.round(minWalkwayMm / 10)} cm)`,
            overlapOrGapMm: distRes.distanceMm,
            anchor: distRes.midpoint,
            zonePolygon: buildCorridorQuad(distRes.closestA, distRes.closestB),
          });
        }
      }
    }
  }

  return issues;
}
