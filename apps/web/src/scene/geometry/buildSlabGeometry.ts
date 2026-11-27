import * as THREE from 'three';
import {
  pointInPolygon,
  type DetectedRoom,
  type Point2DMm,
  type SlabCutout,
} from '@house-plan/shared';

const MM_TO_M = 0.001;
const MIN_CROSS_SQ = 1e-12;

interface SlabBuilder {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
  vertexCount: number;
}

function pushVertex(
  b: SlabBuilder,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  u: number,
  v: number,
): number {
  b.positions.push(x, y, z);
  b.normals.push(nx, ny, nz);
  b.uvs.push(u, v);
  return b.vertexCount++;
}

function addTri(
  b: SlabBuilder,
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  uv0: [number, number],
  uv1: [number, number],
  uv2: [number, number],
  targetNormal: THREE.Vector3,
): void {
  const e1 = new THREE.Vector3().subVectors(p1, p0);
  const e2 = new THREE.Vector3().subVectors(p2, p0);
  const cross = new THREE.Vector3().crossVectors(e1, e2);
  if (cross.lengthSq() < MIN_CROSS_SQ) return;

  const flip = cross.dot(targetNormal) < 0;
  const n = targetNormal.clone().normalize();
  const i0 = pushVertex(b, p0.x, p0.y, p0.z, n.x, n.y, n.z, uv0[0], uv0[1]);
  const i1 = pushVertex(b, p1.x, p1.y, p1.z, n.x, n.y, n.z, uv1[0], uv1[1]);
  const i2 = pushVertex(b, p2.x, p2.y, p2.z, n.x, n.y, n.z, uv2[0], uv2[1]);
  if (flip) b.indices.push(i0, i2, i1);
  else b.indices.push(i0, i1, i2);
}

function addQuad(
  b: SlabBuilder,
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  uv0: [number, number],
  uv1: [number, number],
  uv2: [number, number],
  uv3: [number, number],
  targetNormal: THREE.Vector3,
): void {
  addTri(b, p0, p1, p2, uv0, uv1, uv2, targetNormal);
  addTri(b, p0, p2, p3, uv0, uv2, uv3, targetNormal);
}

export function getCutoutCornersMm(cutout: SlabCutout): Point2DMm[] {
  const halfW = cutout.widthMm / 2;
  const halfD = cutout.depthMm / 2;
  const rad = (cutout.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const localCorners = [
    { x: -halfW, z: -halfD },
    { x: halfW, z: -halfD },
    { x: halfW, z: halfD },
    { x: -halfW, z: halfD },
  ];

  return localCorners.map((c) => ({
    x: Math.round(cutout.position.x + c.x * cos - c.z * sin),
    z: Math.round(cutout.position.z + c.x * sin + c.z * cos),
  }));
}

function signedArea2D(poly: Point2DMm[]): number {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

function addLoopWalls(
  b: SlabBuilder,
  poly: Point2DMm[],
  topY: number,
  bottomY: number,
  faceInward: boolean,
): void {
  // Orient poly CCW in (x, z)
  const pts = signedArea2D(poly) >= 0 ? poly : [...poly].reverse();
  const ySpan = topY - bottomY;

  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const c = pts[(i + 1) % pts.length]!;
    const dx = c.x - a.x;
    const dz = c.z - a.z;
    const lenMm = Math.hypot(dx, dz);
    if (lenMm < 5) continue;

    // For CCW in (x, z), outward normal is (+dz, 0, -dx); inward is (-dz, 0, +dx)
    const nx = faceInward ? -dz / lenMm : dz / lenMm;
    const nz = faceInward ? dx / lenMm : -dx / lenMm;
    const n = new THREE.Vector3(nx, 0, nz);

    const p0 = new THREE.Vector3(a.x * MM_TO_M, bottomY, a.z * MM_TO_M);
    const p1 = new THREE.Vector3(c.x * MM_TO_M, bottomY, c.z * MM_TO_M);
    const p2 = new THREE.Vector3(c.x * MM_TO_M, topY, c.z * MM_TO_M);
    const p3 = new THREE.Vector3(a.x * MM_TO_M, topY, a.z * MM_TO_M);

    const lenM = lenMm * MM_TO_M;
    addQuad(b, p0, p1, p2, p3, [0, 0], [lenM, 0], [lenM, ySpan], [0, ySpan], n);
  }
}

/**
 * Builds watertight structural slab geometry for a detected room polygon,
 * punching clean 3D holes for any SlabCutouts whose footprint sits inside the room.
 */
export function buildRoomSlabGeometry(
  room: DetectedRoom,
  slabThicknessMm: number,
  cutouts: SlabCutout[],
): THREE.BufferGeometry {
  const b: SlabBuilder = {
    positions: [],
    normals: [],
    uvs: [],
    indices: [],
    vertexCount: 0,
  };

  const outerPoly = signedArea2D(room.polygon) >= 0 ? room.polygon : [...room.polygon].reverse();
  const contour = outerPoly.map((p) => new THREE.Vector2(p.x, p.z));

  const holePolys: Point2DMm[][] = [];
  for (const cutout of cutouts) {
    const corners = getCutoutCornersMm(cutout);
    const allInside = corners.every((c) => pointInPolygon(c, outerPoly));
    const centerInside = pointInPolygon(cutout.position, outerPoly);
    if (allInside || centerInside) {
      // Only include cutout holes strictly inside this room polygon without self-overlap
      if (allInside) {
        const cw = signedArea2D(corners) <= 0 ? corners : [...corners].reverse();
        holePolys.push(cw);
      }
    }
  }

  const holes2D = holePolys.map((h) => h.map((p) => new THREE.Vector2(p.x, p.z)));
  const allPts = [...contour, ...holes2D.flat()];
  const faces = THREE.ShapeUtils.triangulateShape(contour, holes2D);

  const topY = 0;
  const bottomY = -Math.max(50, slabThicknessMm) * MM_TO_M;
  const up3 = new THREE.Vector3(0, 1, 0);
  const down3 = new THREE.Vector3(0, -1, 0);

  for (const tri of faces) {
    const a2 = allPts[tri[0]!]!;
    const b2 = allPts[tri[1]!]!;
    const c2 = allPts[tri[2]!]!;

    const u0: [number, number] = [a2.x * MM_TO_M, a2.y * MM_TO_M];
    const u1: [number, number] = [b2.x * MM_TO_M, b2.y * MM_TO_M];
    const u2: [number, number] = [c2.x * MM_TO_M, c2.y * MM_TO_M];

    // Top surface (y = 0)
    addTri(
      b,
      new THREE.Vector3(a2.x * MM_TO_M, topY, a2.y * MM_TO_M),
      new THREE.Vector3(b2.x * MM_TO_M, topY, b2.y * MM_TO_M),
      new THREE.Vector3(c2.x * MM_TO_M, topY, c2.y * MM_TO_M),
      u0,
      u1,
      u2,
      up3,
    );

    // Bottom ceiling soffit (y = -slabThicknessMm)
    addTri(
      b,
      new THREE.Vector3(a2.x * MM_TO_M, bottomY, a2.y * MM_TO_M),
      new THREE.Vector3(c2.x * MM_TO_M, bottomY, c2.y * MM_TO_M),
      new THREE.Vector3(b2.x * MM_TO_M, bottomY, b2.y * MM_TO_M),
      u0,
      u2,
      u1,
      down3,
    );
  }

  // Outer perimeter edge skirt
  addLoopWalls(b, outerPoly, topY, bottomY, false);

  // Inner stairwell cutout edge walls (facing INTO the cutout opening)
  for (const holePoly of holePolys) {
    addLoopWalls(b, holePoly, topY, bottomY, true);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(b.normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
  geom.setIndex(b.indices);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}
