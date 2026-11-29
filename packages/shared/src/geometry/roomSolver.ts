import type { Floor, PlacedItem, Point2DMm, RoomOverride, SlabCutout, Wall } from '../schemas.js';
import type { Point2DFloat } from './wallMath.js';

export interface DetectedRoom {
  id: string;
  name: string;
  polygon: Point2DMm[];
  areaMm2: number;
  perimeterMm: number;
  centroid: Point2DMm;
}

const VERTEX_SNAP_MM = 5;
const MIN_ROOM_AREA_MM2 = 100_000; // 0.1 m²
const OVERRIDE_FALLBACK_RADIUS_MM = 1500;

interface SplitSegment {
  a: Point2DMm;
  b: Point2DMm;
}

function dist(a: Point2DFloat, b: Point2DFloat): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function segmentIntersectionParams(
  a: Point2DFloat,
  b: Point2DFloat,
  c: Point2DFloat,
  d: Point2DFloat,
): { ta: number; tb: number } | null {
  const rX = b.x - a.x;
  const rZ = b.z - a.z;
  const sX = d.x - c.x;
  const sZ = d.z - c.z;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-6) return null;

  const qpX = c.x - a.x;
  const qpZ = c.z - a.z;
  const ta = (qpX * sZ - qpZ * sX) / denom;
  const tb = (qpX * rZ - qpZ * rX) / denom;
  if (ta >= -0.005 && ta <= 1.005 && tb >= -0.005 && tb <= 1.005) {
    return {
      ta: Math.max(0, Math.min(1, ta)),
      tb: Math.max(0, Math.min(1, tb)),
    };
  }
  return null;
}

function projectParamOnSegment(pt: Point2DFloat, a: Point2DFloat, b: Point2DFloat): number | null {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1) return null;
  const t = ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / lenSq;
  if (t <= 0 || t >= 1) return null;
  const projX = a.x + dx * t;
  const projZ = a.z + dz * t;
  if (Math.hypot(pt.x - projX, pt.z - projZ) <= VERTEX_SNAP_MM) {
    return t;
  }
  return null;
}

/**
 * Signed Shoelace area in standard CCW math coordinates where y_up = -z.
 * Positive => interior minimal room polygon; Negative => unbounded exterior boundary.
 */
function signedPolygonAreaMm2(poly: Point2DMm[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i]!;
    const p2 = poly[(i + 1) % poly.length]!;
    const y1 = -p1.z;
    const y2 = -p2.z;
    sum += p1.x * y2 - p2.x * y1;
  }
  return sum / 2;
}

function computePolygonCentroid(poly: Point2DMm[], signedAreaMm2: number): Point2DMm {
  if (Math.abs(signedAreaMm2) < 1e-3 || poly.length === 0) {
    return { x: 0, z: 0 };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i]!;
    const p2 = poly[(i + 1) % poly.length]!;
    const y1 = -p1.z;
    const y2 = -p2.z;
    const cross = p1.x * y2 - p2.x * y1;
    cx += (p1.x + p2.x) * cross;
    cy += (y1 + y2) * cross;
  }
  const factor = 6 * signedAreaMm2;
  return {
    x: Math.round(cx / factor),
    z: Math.round(-(cy / factor)),
  };
}

export function pointInPolygon(pt: Point2DFloat, poly: Point2DMm[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i]!.x;
    const zi = poly[i]!.z;
    const xj = poly[j]!.x;
    const zj = poly[j]!.z;
    const intersect =
      zi > pt.z !== zj > pt.z &&
      pt.x < ((xj - xi) * (pt.z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function detectRooms(walls: Wall[], roomOverrides: RoomOverride[] = []): DetectedRoom[] {
  const validWalls = walls.filter((w) => dist(w.start, w.end) >= 10);
  if (validWalls.length < 3) return [];

  // 1. Canonicalize close vertices across all walls
  const canonicalPts: Point2DMm[] = [];
  const snapVertex = (p: Point2DFloat): Point2DMm => {
    for (const existing of canonicalPts) {
      if (dist(p, existing) <= VERTEX_SNAP_MM) return existing;
    }
    const snapped = { x: Math.round(p.x), z: Math.round(p.z) };
    canonicalPts.push(snapped);
    return snapped;
  };

  const baseSegments: SplitSegment[] = validWalls.map((w) => ({
    a: snapVertex(w.start),
    b: snapVertex(w.end),
  }));

  // 2. Split segments at all proper wall-wall intersections and T-junctions
  const splitParams: number[][] = baseSegments.map(() => [0, 1]);
  for (let i = 0; i < baseSegments.length; i++) {
    for (let j = i + 1; j < baseSegments.length; j++) {
      const si = baseSegments[i]!;
      const sj = baseSegments[j]!;
      const inter = segmentIntersectionParams(si.a, si.b, sj.a, sj.b);
      if (inter) {
        const pt = {
          x: Math.round(si.a.x + (si.b.x - si.a.x) * inter.ta),
          z: Math.round(si.a.z + (si.b.z - si.a.z) * inter.ta),
        };
        const snapped = snapVertex(pt);
        const ti = projectParamOnSegment(snapped, si.a, si.b) ?? inter.ta;
        const tj = projectParamOnSegment(snapped, sj.a, sj.b) ?? inter.tb;
        if (ti > 0.001 && ti < 0.999) splitParams[i]!.push(ti);
        if (tj > 0.001 && tj < 0.999) splitParams[j]!.push(tj);
      }
      for (const pt of [sj.a, sj.b]) {
        const t = projectParamOnSegment(pt, si.a, si.b);
        if (t !== null) splitParams[i]!.push(t);
      }
      for (const pt of [si.a, si.b]) {
        const t = projectParamOnSegment(pt, sj.a, sj.b);
        if (t !== null) splitParams[j]!.push(t);
      }
    }
  }

  // 3. Build deduplicated vertex & undirected edge graph
  const vertexIds = new Map<string, number>();
  const vertices: Point2DMm[] = [];
  const getVertexId = (pt: Point2DFloat): number => {
    const snapped = snapVertex(pt);
    const key = `${snapped.x},${snapped.z}`;
    const existing = vertexIds.get(key);
    if (existing !== undefined) return existing;
    const id = vertices.length;
    vertices.push(snapped);
    vertexIds.set(key, id);
    return id;
  };

  const edgeKeys = new Set<string>();
  const adj = new Map<number, Set<number>>();
  const addEdge = (u: number, v: number) => {
    if (u === v) return;
    const lo = Math.min(u, v);
    const hi = Math.max(u, v);
    const key = `${lo}->${hi}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    if (!adj.has(u)) adj.set(u, new Set());
    if (!adj.has(v)) adj.set(v, new Set());
    adj.get(u)!.add(v);
    adj.get(v)!.add(u);
  };

  for (let i = 0; i < baseSegments.length; i++) {
    const seg = baseSegments[i]!;
    const params = [...splitParams[i]!].sort((a, b) => a - b);
    const deduped: number[] = [0];
    for (const p of params) {
      const prev = deduped[deduped.length - 1]!;
      const len = dist(seg.a, seg.b);
      if ((p - prev) * len > VERTEX_SNAP_MM) {
        deduped.push(p);
      }
    }
    if (deduped[deduped.length - 1]! < 0.999) {
      if ((1 - deduped[deduped.length - 1]!) * dist(seg.a, seg.b) > VERTEX_SNAP_MM) {
        deduped.push(1);
      } else {
        deduped[deduped.length - 1] = 1;
      }
    }

    for (let k = 0; k < deduped.length - 1; k++) {
      const t1 = deduped[k]!;
      const t2 = deduped[k + 1]!;
      const u = getVertexId({
        x: seg.a.x + (seg.b.x - seg.a.x) * t1,
        z: seg.a.z + (seg.b.z - seg.a.z) * t1,
      });
      const v = getVertexId({
        x: seg.a.x + (seg.b.x - seg.a.x) * t2,
        z: seg.a.z + (seg.b.z - seg.a.z) * t2,
      });
      addEdge(u, v);
    }
  }

  // 4. Prune dead-end degree <= 1 vertices iteratively
  let changed = true;
  while (changed) {
    changed = false;
    for (const [v, neighbors] of adj.entries()) {
      if (neighbors.size <= 1) {
        for (const n of neighbors) {
          adj.get(n)?.delete(v);
        }
        adj.delete(v);
        changed = true;
      }
    }
  }

  if (adj.size < 3) return [];

  // 5. Sort outgoing half-edges at each vertex by CCW polar angle (y_up = -z)
  const sortedNeighbors = new Map<number, number[]>();
  for (const [u, neighborSet] of adj.entries()) {
    const pU = vertices[u]!;
    const list = [...neighborSet].sort((v1, v2) => {
      const p1 = vertices[v1]!;
      const p2 = vertices[v2]!;
      let a1 = Math.atan2(-(p1.z - pU.z), p1.x - pU.x);
      let a2 = Math.atan2(-(p2.z - pU.z), p2.x - pU.x);
      if (a1 < 0) a1 += Math.PI * 2;
      if (a2 < 0) a2 += Math.PI * 2;
      return a1 - a2;
    });
    sortedNeighbors.set(u, list);
  }

  // 6. Trace minimal CCW cycles via half-edge traversal
  const visitedDirected = new Set<string>();
  const rawFaces: { poly: Point2DMm[]; areaMm2: number; perimeterMm: number; centroid: Point2DMm }[] = [];

  for (const [u, neighbors] of sortedNeighbors.entries()) {
    for (const v of neighbors) {
      const startKey = `${u}->${v}`;
      if (visitedDirected.has(startKey)) continue;

      const cycleVertices: number[] = [];
      let currU = u;
      let currV = v;
      let guard = 0;
      let closed = false;

      while (guard < 500) {
        guard++;
        const edgeKey = `${currU}->${currV}`;
        if (visitedDirected.has(edgeKey)) {
          if (currU === u && currV === v && cycleVertices.length >= 3) {
            closed = true;
          }
          break;
        }
        visitedDirected.add(edgeKey);
        cycleVertices.push(currU);

        const nextNeighbors = sortedNeighbors.get(currV);
        if (!nextNeighbors || nextNeighbors.length < 2) break;
        const revIdx = nextNeighbors.indexOf(currU);
        if (revIdx === -1) break;
        const nextIdx = (revIdx - 1 + nextNeighbors.length) % nextNeighbors.length;
        const nextW = nextNeighbors[nextIdx]!;
        currU = currV;
        currV = nextW;
      }

      if (!closed) continue;

      const poly = cycleVertices.map((idx) => vertices[idx]!);
      const signedArea = signedPolygonAreaMm2(poly);
      if (signedArea <= MIN_ROOM_AREA_MM2) continue;

      let perimeterMm = 0;
      for (let i = 0; i < poly.length; i++) {
        perimeterMm += dist(poly[i]!, poly[(i + 1) % poly.length]!);
      }

      rawFaces.push({
        poly,
        areaMm2: Math.round(signedArea),
        perimeterMm: Math.round(perimeterMm),
        centroid: computePolygonCentroid(poly, signedArea),
      });
    }
  }

  // Sort deterministically top-to-bottom (z) then left-to-right (x)
  rawFaces.sort((a, b) => a.centroid.z - b.centroid.z || a.centroid.x - b.centroid.x);

  // 7. Match persistent room overrides (point-in-polygon first, then nearest within threshold)
  const usedOverrideIds = new Set<string>();
  const detected: DetectedRoom[] = rawFaces.map((face, index) => {
    let matched: RoomOverride | undefined;

    for (const ov of roomOverrides) {
      if (usedOverrideIds.has(ov.id)) continue;
      if (pointInPolygon(ov.anchor, face.poly)) {
        matched = ov;
        break;
      }
    }

    if (!matched) {
      let bestDist = OVERRIDE_FALLBACK_RADIUS_MM;
      for (const ov of roomOverrides) {
        if (usedOverrideIds.has(ov.id)) continue;
        const d = dist(ov.anchor, face.centroid);
        if (d <= bestDist) {
          bestDist = d;
          matched = ov;
        }
      }
    }

    if (matched) {
      usedOverrideIds.add(matched.id);
    }

    return {
      id: matched?.id ?? `room-auto-${index + 1}`,
      name: matched?.name ?? `Room ${index + 1}`,
      polygon: face.poly,
      areaMm2: face.areaMm2,
      perimeterMm: face.perimeterMm,
      centroid: face.centroid,
    };
  });

  return detected;
}

/**
 * Combines explicit slab cutouts on `floor` with auto-generated stairwell cutouts
 * projected up from `floorBelow.stairs` when `autoCutSlabAbove === true`.
 */
export function getEffectiveSlabCutouts(floor: Floor, floorBelow?: Floor | null): SlabCutout[] {
  const cutouts: SlabCutout[] = [...floor.slabCutouts];
  if (!floorBelow) return cutouts;

  for (const stair of floorBelow.stairs) {
    if (!stair.autoCutSlabAbove) continue;
    cutouts.push({
      id: `auto-stair-cutout-${stair.id}`,
      position: stair.position,
      widthMm: stair.widthMm,
      depthMm: stair.runMm,
      rotationDeg: stair.rotationDeg,
      label: 'Stairwell',
    });
  }

  return cutouts;
}

function pointToSegmentDistMm(pt: Point2DFloat, a: Point2DFloat, b: Point2DFloat): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(pt.x - a.x, pt.z - a.z);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / lenSq));
  return Math.hypot(pt.x - (a.x + dx * t), pt.z - (a.z + dz * t));
}

/**
 * Returns true if `pt` lies inside `polygon` or within `marginMm` of its boundary.
 */
export function isPointInRoom(
  pt: Point2DMm,
  polygon: Point2DMm[],
  marginMm = 0,
): boolean {
  if (polygon.length < 3) return false;
  if (pointInPolygon(pt, polygon)) return true;
  if (marginMm <= 0) return false;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    if (pointToSegmentDistMm(pt, a, b) <= marginMm) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the set of wall IDs that form the boundary of `room` or lie inside it.
 */
export function getRoomWallIds(room: DetectedRoom, walls: Wall[]): Set<string> {
  const ids = new Set<string>();
  const poly = room.polygon;
  if (poly.length < 3) return ids;

  for (const wall of walls) {
    const wdx = wall.end.x - wall.start.x;
    const wdz = wall.end.z - wall.start.z;
    const wLen = Math.hypot(wdx, wdz);
    if (wLen < 1) continue;
    const wux = wdx / wLen;
    const wuz = wdz / wLen;

    // 1. Interior partition wall whose midpoint is inside the room
    const wMid: Point2DMm = {
      x: Math.round((wall.start.x + wall.end.x) * 0.5),
      z: Math.round((wall.start.z + wall.end.z) * 0.5),
    };
    if (pointInPolygon(wMid, poly)) {
      ids.add(wall.id);
      continue;
    }

    // 2. Boundary wall collinear with at least one edge of the room polygon
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i]!;
      const p2 = poly[(i + 1) % poly.length]!;
      const edx = p2.x - p1.x;
      const edz = p2.z - p1.z;
      const eLen = Math.hypot(edx, edz);
      if (eLen < 1) continue;
      const dot = Math.abs((edx / eLen) * wux + (edz / eLen) * wuz);
      if (dot < 0.92) continue;

      const eMid = { x: (p1.x + p2.x) * 0.5, z: (p1.z + p2.z) * 0.5 };
      if (pointToSegmentDistMm(eMid, wall.start, wall.end) <= 45) {
        ids.add(wall.id);
        break;
      }
    }
  }
  return ids;
}

/**
 * Returns true if a placed furniture/catalog item belongs inside `room`.
 * Uses a small 80 mm margin so items mounted on the inner face of a room wall
 * are included while items on the opposite side of a shared wall are excluded.
 */
export function isPlacedItemInRoom(item: PlacedItem, room: DetectedRoom): boolean {
  return isPointInRoom(item.position, room.polygon, 80);
}

/**
 * Returns a filtered copy of `floor` containing only geometry belonging to `room`,
 * for Room Focus (Edit by Room) isolation and room-scoped snapping.
 */
export function filterFloorToRoom(floor: Floor, room: DetectedRoom): Floor {
  const wallIds = getRoomWallIds(room, floor.walls);
  const wallById = new Map(floor.walls.map((w) => [w.id, w]));

  const filteredWalls = floor.walls.filter((w) => wallIds.has(w.id));
  const filteredOpenings = floor.openings.filter((op) => {
    if (!wallIds.has(op.wallId)) return false;
    const w = wallById.get(op.wallId);
    if (!w) return false;
    const dx = w.end.x - w.start.x;
    const dz = w.end.z - w.start.z;
    const len = Math.hypot(dx, dz);
    if (len < 1) return false;
    const t = Math.max(0, Math.min(1, (op.offsetAlongWallMm + op.widthMm * 0.5) / len));
    const center: Point2DMm = {
      x: Math.round(w.start.x + dx * t),
      z: Math.round(w.start.z + dz * t),
    };
    return isPointInRoom(center, room.polygon, Math.max(200, op.widthMm * 0.5 + 100));
  });

  return {
    ...floor,
    walls: filteredWalls,
    openings: filteredOpenings,
    stairs: floor.stairs.filter((s) => isPointInRoom(s.position, room.polygon, 300)),
    slabCutouts: floor.slabCutouts.filter((c) => isPointInRoom(c.position, room.polygon, 300)),
    columns: (floor.columns ?? []).filter((c) =>
      isPointInRoom(c.position, room.polygon, Math.max(c.widthMm, c.depthMm) * 0.5 + 120),
    ),
    droppedCeilings: (floor.droppedCeilings ?? []).filter((dc) =>
      isPointInRoom(dc.position, room.polygon, 150),
    ),
    lights: (floor.lights ?? []).filter((l) =>
      isPointInRoom(l.position, room.polygon, 150),
    ),
    mepPoints: (floor.mepPoints ?? []).filter((m) =>
      isPointInRoom(m.position, room.polygon, 250),
    ),
  };
}

export interface RoomWallFaceTarget {
  wallId: string;
  side: 'left' | 'right';
  startMm?: number;
  endMm?: number;
}

export interface RoomFinishTargets {
  wallFaces: RoomWallFaceTarget[];
  columnIds: string[];
}

function subtractIntervals1D(
  start: number,
  end: number,
  blocked: Array<[number, number]>,
): Array<[number, number]> {
  let intervals: Array<[number, number]> = [[start, end]];
  for (const [bStart, bEnd] of blocked) {
    const next: Array<[number, number]> = [];
    for (const [iStart, iEnd] of intervals) {
      if (bEnd <= iStart || bStart >= iEnd) {
        next.push([iStart, iEnd]);
      } else {
        if (bStart > iStart) next.push([iStart, bStart]);
        if (bEnd < iEnd) next.push([bEnd, iEnd]);
      }
    }
    intervals = next;
  }
  return intervals;
}

/**
 * Finds every wall face (clipped to the exact sub-span facing this room) and every
 * structural column belonging to a detected room so room-wide wall/tile finishes
 * can be applied cleanly without spilling into adjacent rooms.
 */
export function findRoomWallAndColumnTargets(
  room: DetectedRoom,
  walls: Wall[],
  columns: Array<{
    id: string;
    position: Point2DMm;
    widthMm: number;
    depthMm: number;
    rotationDeg?: number;
  }> = [],
): RoomFinishTargets {
  const wallFaces: RoomWallFaceTarget[] = [];

  for (const w of walls) {
    const dx = w.end.x - w.start.x;
    const dz = w.end.z - w.start.z;
    const wLen = Math.hypot(dx, dz);
    if (wLen < 30) continue;

    const ux = dx / wLen;
    const uz = dz / wLen;
    // Matches wallLeftNormal: { x: dir.z, z: -dir.x }
    const leftNx = uz;
    const leftNz = -ux;
    const halfThick = w.thicknessMm * 0.5;

    for (const side of ['left', 'right'] as const) {
      const sign = side === 'left' ? 1 : -1;
      const snx = leftNx * sign;
      const snz = leftNz * sign;

      const blocked: Array<[number, number]> = [];
      const splitPoints: number[] = [];

      for (const other of walls) {
        if (other.id === w.id) continue;
        const oDx = other.end.x - other.start.x;
        const oDz = other.end.z - other.start.z;
        const oLen = Math.hypot(oDx, oDz);
        if (oLen < 1) continue;

        const oUx = oDx / oLen;
        const oUz = oDz / oLen;
        const crossMag = Math.abs(ux * oUz - uz * oUx);
        if (crossMag < 0.15) continue;

        const sDx = other.start.x - w.start.x;
        const sDz = other.start.z - w.start.z;
        const eDx = other.end.x - w.start.x;
        const eDz = other.end.z - w.start.z;

        const u1 = sDx * ux + sDz * uz;
        const v1 = sDx * snx + sDz * snz;
        const u2 = eDx * ux + eDz * uz;
        const v2 = eDx * snx + eDz * snz;

        const touchTol = halfThick + other.thicknessMm * 0.5 + 30;
        const denom = v2 - v1;
        const tSeg = Math.abs(denom) > 1e-6 ? Math.max(0, Math.min(1, -v1 / denom)) : 0.5;
        const uHit = u1 + tSeg * (u2 - u1);
        const vHit = v1 + tSeg * (v2 - v1);

        if (Math.abs(vHit) > touchTol) continue;
        if (uHit < -touchTol || uHit > wLen + touchTol) continue;

        const halfProj = Math.min(
          other.thicknessMm * 1.5,
          (other.thicknessMm * 0.5) / Math.max(0.35, crossMag),
        );

        const protrudesIntoThisSide = v1 > halfThick + 12 || v2 > halfThick + 12;
        if (protrudesIntoThisSide) {
          blocked.push([uHit - halfProj, uHit + halfProj]);
        } else if (uHit > halfThick + 40 && uHit < wLen - halfThick - 40) {
          splitPoints.push(uHit);
        }
      }

      const baseIntervals = subtractIntervals1D(0, wLen, blocked);
      const sortedSplits = [...splitPoints].sort((a, b) => a - b);

      const finalIntervals: Array<[number, number]> = [];
      for (const [a, b] of baseIntervals) {
        let cur = a;
        for (const sp of sortedSplits) {
          if (sp > cur + 20 && sp < b - 20) {
            finalIntervals.push([cur, sp]);
            cur = sp;
          }
        }
        finalIntervals.push([cur, b]);
      }

      // Merge contiguous intervals that both probe inside this room
      const matched: Array<[number, number]> = [];
      for (const [segStart, segEnd] of finalIntervals) {
        if (segEnd - segStart < 30) continue;
        const midT = (segStart + segEnd) * 0.5;
        const probeDist = halfThick + 45;
        const probePt: Point2DMm = {
          x: Math.round(w.start.x + ux * midT + snx * probeDist),
          z: Math.round(w.start.z + uz * midT + snz * probeDist),
        };
        if (!isPointInRoom(probePt, room.polygon)) continue;
        const prev = matched[matched.length - 1];
        if (prev && Math.abs(prev[1] - segStart) < 25) {
          prev[1] = segEnd;
        } else {
          matched.push([segStart, segEnd]);
        }
      }

      for (const [segStart, segEnd] of matched) {
        const startMm = Math.max(0, Math.round(segStart));
        const endMm = Math.min(Math.round(wLen), Math.round(segEnd));
        if (endMm - startMm < 30) continue;
        const isFullWall = startMm <= w.thicknessMm + 30 && endMm >= Math.round(wLen) - w.thicknessMm - 30;
        wallFaces.push({
          wallId: w.id,
          side,
          ...(isFullWall ? {} : { startMm, endMm }),
        });
      }
    }
  }

  const columnIds: string[] = [];
  for (const col of columns) {
    const rad = ((col.rotationDeg ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const hw = col.widthMm * 0.5;
    const hd = col.depthMm * 0.5;
    const localToWorld = (lx: number, lz: number): Point2DMm => ({
      x: Math.round(col.position.x + lx * cos + lz * sin),
      z: Math.round(col.position.z - lx * sin + lz * cos),
    });

    const probes: Point2DMm[] = [
      col.position,
      localToWorld(0, hd + 35),
      localToWorld(0, -(hd + 35)),
      localToWorld(hw + 35, 0),
      localToWorld(-(hw + 35), 0),
    ];
    if (probes.some((p) => isPointInRoom(p, room.polygon))) {
      columnIds.push(col.id);
    }
  }

  return { wallFaces, columnIds };
}
