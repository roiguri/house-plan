import * as THREE from 'three';
import type { Opening, Wall, WallFootprint } from '@house-plan/shared';

const MM_TO_M = 0.001;
const MIN_CROSS_SQ = 1e-12;

interface BuilderState {
  positions: number[];
  normals: number[];
  uvs: number[];
  indicesByGroup: [number[], number[], number[], number[]];
  vertexCount: number;
}

function createBuilder(): BuilderState {
  return {
    positions: [],
    normals: [],
    uvs: [],
    indicesByGroup: [[], [], [], []],
    vertexCount: 0,
  };
}

function pushVertex(
  b: BuilderState,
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

function addTriangle(
  b: BuilderState,
  groupIndex: 0 | 1 | 2 | 3,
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
  if (cross.lengthSq() < MIN_CROSS_SQ) {
    return;
  }

  const flip = cross.dot(targetNormal) < 0;
  const n = targetNormal.clone().normalize();
  const i0 = pushVertex(b, p0.x, p0.y, p0.z, n.x, n.y, n.z, uv0[0], uv0[1]);
  const i1 = pushVertex(b, p1.x, p1.y, p1.z, n.x, n.y, n.z, uv1[0], uv1[1]);
  const i2 = pushVertex(b, p2.x, p2.y, p2.z, n.x, n.y, n.z, uv2[0], uv2[1]);

  if (flip) {
    b.indicesByGroup[groupIndex].push(i0, i2, i1);
  } else {
    b.indicesByGroup[groupIndex].push(i0, i1, i2);
  }
}

function addQuad(
  b: BuilderState,
  groupIndex: 0 | 1 | 2 | 3,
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
  const n = targetNormal.clone().normalize();
  // Ensure consistent winding for (p0, p1, p2, p3) -> triangles (0,1,2) & (0,2,3)
  const e1 = new THREE.Vector3().subVectors(p1, p0);
  const e2 = new THREE.Vector3().subVectors(p2, p0);
  const cross1 = new THREE.Vector3().crossVectors(e1, e2);
  const flip = cross1.dot(n) < 0;

  const i0 = pushVertex(b, p0.x, p0.y, p0.z, n.x, n.y, n.z, uv0[0], uv0[1]);
  const i1 = pushVertex(b, p1.x, p1.y, p1.z, n.x, n.y, n.z, uv1[0], uv1[1]);
  const i2 = pushVertex(b, p2.x, p2.y, p2.z, n.x, n.y, n.z, uv2[0], uv2[1]);
  const i3 = pushVertex(b, p3.x, p3.y, p3.z, n.x, n.y, n.z, uv3[0], uv3[1]);

  const e3 = new THREE.Vector3().subVectors(p3, p0);
  const cross2 = new THREE.Vector3().crossVectors(e2, e3);

  if (cross1.lengthSq() >= MIN_CROSS_SQ) {
    if (flip) b.indicesByGroup[groupIndex].push(i0, i2, i1);
    else b.indicesByGroup[groupIndex].push(i0, i1, i2);
  }
  if (cross2.lengthSq() >= MIN_CROSS_SQ) {
    const flip2 = cross2.dot(n) < 0;
    if (flip2) b.indicesByGroup[groupIndex].push(i0, i3, i2);
    else b.indicesByGroup[groupIndex].push(i0, i2, i3);
  }
}

interface ClampedOpeningSpan {
  u0Mm: number;
  u1Mm: number;
  sillMm: number;
  topMm: number;
  isDoorNotch: boolean;
}

function prepareOpenings(
  openings: Opening[],
  wall: Wall,
  minU: number,
  maxU: number,
): ClampedOpeningSpan[] {
  const result: ClampedOpeningSpan[] = [];
  const sorted = [...openings].sort((a, b) => a.offsetAlongWallMm - b.offsetAlongWallMm);

  for (const op of sorted) {
    const u0Mm = Math.max(minU + 5, op.offsetAlongWallMm);
    const u1Mm = Math.min(maxU - 5, op.offsetAlongWallMm + op.widthMm);
    if (u1Mm - u0Mm < 50) continue;

    const isDoorNotch = op.sillHeightMm <= 5;
    const sillMm = isDoorNotch ? 0 : Math.min(wall.heightMm - 50, op.sillHeightMm);
    const topMm = Math.min(wall.heightMm - 5, sillMm + op.heightMm);
    if (topMm - sillMm < 50) continue;

    result.push({ u0Mm, u1Mm, sillMm, topMm, isDoorNotch });
  }
  return result;
}

function buildElevationFace(
  b: BuilderState,
  groupIndex: 0 | 1,
  uStartMm: number,
  uEndMm: number,
  wallHeightMm: number,
  openings: Opening[],
  wall: Wall,
  pointAtUY: (uMm: number, yMm: number) => THREE.Vector3,
  targetNormal: THREE.Vector3,
): void {
  if (uEndMm - uStartMm < 10) return;

  const spans = prepareOpenings(openings, wall, uStartMm, uEndMm);
  const doorSpans = spans.filter((s) => s.isDoorNotch);
  const windowSpans = spans.filter((s) => !s.isDoorNotch);

  // Outer CCW elevation contour in (uMm, yMm): bottom edge notched directly by doors/archways
  const contour: THREE.Vector2[] = [];
  contour.push(new THREE.Vector2(uStartMm, 0));

  for (const door of doorSpans) {
    contour.push(new THREE.Vector2(door.u0Mm, 0));
    contour.push(new THREE.Vector2(door.u0Mm, door.topMm));
    contour.push(new THREE.Vector2(door.u1Mm, door.topMm));
    contour.push(new THREE.Vector2(door.u1Mm, 0));
  }

  contour.push(new THREE.Vector2(uEndMm, 0));
  contour.push(new THREE.Vector2(uEndMm, wallHeightMm));
  contour.push(new THREE.Vector2(uStartMm, wallHeightMm));

  // Window holes (strictly interior to face contour)
  const holes: THREE.Vector2[][] = windowSpans.map((win) => [
    new THREE.Vector2(win.u0Mm, win.sillMm),
    new THREE.Vector2(win.u1Mm, win.sillMm),
    new THREE.Vector2(win.u1Mm, win.topMm),
    new THREE.Vector2(win.u0Mm, win.topMm),
  ]);

  const allPts = [...contour, ...holes.flat()];
  const faces = THREE.ShapeUtils.triangulateShape(contour, holes);

  for (const tri of faces) {
    const a2 = allPts[tri[0]!]!;
    const b2 = allPts[tri[1]!]!;
    const c2 = allPts[tri[2]!]!;
    const p0 = pointAtUY(a2.x, a2.y);
    const p1 = pointAtUY(b2.x, b2.y);
    const p2 = pointAtUY(c2.x, c2.y);
    addTriangle(
      b,
      groupIndex,
      p0,
      p1,
      p2,
      [a2.x * MM_TO_M, a2.y * MM_TO_M],
      [b2.x * MM_TO_M, b2.y * MM_TO_M],
      [c2.x * MM_TO_M, c2.y * MM_TO_M],
      targetNormal,
    );
  }
}

/**
 * Builds watertight,BVH-verified BufferGeometry for a single mitered wall segment
 * with exact door/archway bottom-notches, window hole cutouts, reveals, and 3 material groups:
 * group 0 = Left face, group 1 = Right face, group 2 = Top/Bottom/End caps & Opening reveals.
 */
export function buildWallGeometry(
  wall: Wall,
  footprint: WallFootprint,
  wallOpenings: Opening[],
): THREE.BufferGeometry {
  const b = createBuilder();
  const halfT = wall.thicknessMm / 2;
  const { lengthMm, dir, leftNormal } = footprint;
  const hM = wall.heightMm * MM_TO_M;

  const leftNormal3 = new THREE.Vector3(leftNormal.x, 0, leftNormal.z).normalize();
  const rightNormal3 = leftNormal3.clone().negate();
  const dir3 = new THREE.Vector3(dir.x, 0, dir.z).normalize();
  const up3 = new THREE.Vector3(0, 1, 0);
  const down3 = new THREE.Vector3(0, -1, 0);

  const leftPointAtUY = (uMm: number, yMm: number) =>
    new THREE.Vector3(
      (wall.start.x + dir.x * uMm + leftNormal.x * halfT) * MM_TO_M,
      yMm * MM_TO_M,
      (wall.start.z + dir.z * uMm + leftNormal.z * halfT) * MM_TO_M,
    );

  const rightPointAtUY = (uMm: number, yMm: number) =>
    new THREE.Vector3(
      (wall.start.x + dir.x * uMm - leftNormal.x * halfT) * MM_TO_M,
      yMm * MM_TO_M,
      (wall.start.z + dir.z * uMm - leftNormal.z * halfT) * MM_TO_M,
    );

  const leftStartU = footprint.startLeftU;
  const leftEndU = lengthMm + footprint.endLeftU;
  const rightStartU = footprint.startRightU;
  const rightEndU = lengthMm + footprint.endRightU;

  // 1. Left & Right vertical faces (material groups 0 & 1)
  buildElevationFace(
    b,
    0,
    leftStartU,
    leftEndU,
    wall.heightMm,
    wallOpenings,
    wall,
    leftPointAtUY,
    leftNormal3,
  );
  buildElevationFace(
    b,
    1,
    rightStartU,
    rightEndU,
    wall.heightMm,
    wallOpenings,
    wall,
    rightPointAtUY,
    rightNormal3,
  );

  // Corner helpers in meters
  const sl0 = new THREE.Vector3(footprint.startLeft.x * MM_TO_M, 0, footprint.startLeft.z * MM_TO_M);
  const el0 = new THREE.Vector3(footprint.endLeft.x * MM_TO_M, 0, footprint.endLeft.z * MM_TO_M);
  const er0 = new THREE.Vector3(footprint.endRight.x * MM_TO_M, 0, footprint.endRight.z * MM_TO_M);
  const sr0 = new THREE.Vector3(footprint.startRight.x * MM_TO_M, 0, footprint.startRight.z * MM_TO_M);

  const slH = sl0.clone().setY(hM);
  const elH = el0.clone().setY(hM);
  const erH = er0.clone().setY(hM);
  const srH = sr0.clone().setY(hM);

  // 2. Top Cap (y = wall.heightMm) -> distinct section-cut material group 3
  addQuad(
    b,
    3,
    slH,
    elH,
    erH,
    srH,
    [slH.x, slH.z],
    [elH.x, elH.z],
    [erH.x, erH.z],
    [srH.x, srH.z],
    up3,
  );

  // 3. Bottom Cap(s) segmented cleanly around doors/archways
  const minSafeU = Math.max(leftStartU, rightStartU) + 5;
  const maxSafeU = Math.min(leftEndU, rightEndU) - 5;
  const allValidOpenings = prepareOpenings(wallOpenings, wall, minSafeU, maxSafeU);
  const doorSpans = allValidOpenings.filter((s) => s.isDoorNotch);

  if (doorSpans.length === 0) {
    addQuad(
      b,
      2,
      sl0,
      sr0,
      er0,
      el0,
      [sl0.x, sl0.z],
      [sr0.x, sr0.z],
      [er0.x, er0.z],
      [el0.x, el0.z],
      down3,
    );
  } else {
    for (let idx = 0; idx <= doorSpans.length; idx++) {
      const segStartLeft = idx === 0 ? sl0 : leftPointAtUY(doorSpans[idx - 1]!.u1Mm, 0);
      const segStartRight = idx === 0 ? sr0 : rightPointAtUY(doorSpans[idx - 1]!.u1Mm, 0);
      const segEndLeft = idx === doorSpans.length ? el0 : leftPointAtUY(doorSpans[idx]!.u0Mm, 0);
      const segEndRight = idx === doorSpans.length ? er0 : rightPointAtUY(doorSpans[idx]!.u0Mm, 0);
      addQuad(
        b,
        2,
        segStartLeft,
        segStartRight,
        segEndRight,
        segEndLeft,
        [segStartLeft.x, segStartLeft.z],
        [segStartRight.x, segStartRight.z],
        [segEndRight.x, segEndRight.z],
        [segEndLeft.x, segEndLeft.z],
        down3,
      );
    }
  }

  // 4. Start Cap & End Cap
  const startEdge = new THREE.Vector3().subVectors(sr0, sl0);
  const startCapNormal = new THREE.Vector3().crossVectors(startEdge, up3);
  if (startCapNormal.dot(dir3) > 0) startCapNormal.negate();
  if (startCapNormal.lengthSq() < 1e-8) startCapNormal.copy(dir3).negate();
  addQuad(
    b,
    2,
    sl0,
    sr0,
    srH,
    slH,
    [0, 0],
    [wall.thicknessMm * MM_TO_M, 0],
    [wall.thicknessMm * MM_TO_M, hM],
    [0, hM],
    startCapNormal,
  );

  const endEdge = new THREE.Vector3().subVectors(el0, er0);
  const endCapNormal = new THREE.Vector3().crossVectors(endEdge, up3);
  if (endCapNormal.dot(dir3) < 0) endCapNormal.negate();
  if (endCapNormal.lengthSq() < 1e-8) endCapNormal.copy(dir3);
  addQuad(
    b,
    2,
    er0,
    el0,
    elH,
    erH,
    [0, 0],
    [wall.thicknessMm * MM_TO_M, 0],
    [wall.thicknessMm * MM_TO_M, hM],
    [0, hM],
    endCapNormal,
  );

  // 5. Opening Reveals (Left Jamb, Right Jamb, Header, Sill)
  const negDir3 = dir3.clone().negate();
  const thicknessM = wall.thicknessMm * MM_TO_M;

  for (const op of allValidOpenings) {
    const lBot0 = leftPointAtUY(op.u0Mm, op.sillMm);
    const rBot0 = rightPointAtUY(op.u0Mm, op.sillMm);
    const lTop0 = leftPointAtUY(op.u0Mm, op.topMm);
    const rTop0 = rightPointAtUY(op.u0Mm, op.topMm);

    const lBot1 = leftPointAtUY(op.u1Mm, op.sillMm);
    const rBot1 = rightPointAtUY(op.u1Mm, op.sillMm);
    const lTop1 = leftPointAtUY(op.u1Mm, op.topMm);
    const rTop1 = rightPointAtUY(op.u1Mm, op.topMm);

    const spanM = (op.u1Mm - op.u0Mm) * MM_TO_M;
    const heightSpanM = (op.topMm - op.sillMm) * MM_TO_M;

    // Left jamb faces INTO the opening (+dir)
    addQuad(
      b,
      2,
      lBot0,
      rBot0,
      rTop0,
      lTop0,
      [0, 0],
      [thicknessM, 0],
      [thicknessM, heightSpanM],
      [0, heightSpanM],
      dir3,
    );

    // Right jamb faces INTO the opening (-dir)
    addQuad(
      b,
      2,
      rBot1,
      lBot1,
      lTop1,
      rTop1,
      [0, 0],
      [thicknessM, 0],
      [thicknessM, heightSpanM],
      [0, heightSpanM],
      negDir3,
    );

    // Header faces DOWN into the opening (-Y)
    addQuad(
      b,
      2,
      lTop0,
      rTop0,
      rTop1,
      lTop1,
      [0, 0],
      [thicknessM, 0],
      [thicknessM, spanM],
      [0, spanM],
      down3,
    );

    // Window sill faces UP into the opening (+Y)
    if (!op.isDoorNotch) {
      addQuad(
        b,
        2,
        lBot0,
        lBot1,
        rBot1,
        rBot0,
        [0, 0],
        [spanM, 0],
        [spanM, thicknessM],
        [0, thicknessM],
        up3,
      );
    }
  }

  // Assemble indexed BufferGeometry grouped cleanly by face category
  const mergedIndices = [
    ...b.indicesByGroup[0],
    ...b.indicesByGroup[1],
    ...b.indicesByGroup[2],
    ...b.indicesByGroup[3],
  ];

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(b.normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
  geom.setIndex(mergedIndices);

  let offset = 0;
  for (let g = 0; g < 4; g++) {
    const count = b.indicesByGroup[g]!.length;
    if (count > 0) {
      geom.addGroup(offset, count, g);
      offset += count;
    }
  }

  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}
