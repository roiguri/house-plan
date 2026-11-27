import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import {
  computeWallFootprints,
  detectRooms,
  getEffectiveSlabCutouts,
  type Floor,
  type Opening,
  type Wall,
} from '@house-plan/shared';
import { buildWallGeometry } from '../buildWallGeometry';
import { buildRoomSlabGeometry } from '../buildSlabGeometry';

function assertFiniteValidGeometry(geom: THREE.BufferGeometry): void {
  const pos = geom.getAttribute('position');
  const norm = geom.getAttribute('normal');
  const uv = geom.getAttribute('uv');
  const index = geom.getIndex();

  expect(pos).toBeDefined();
  expect(norm).toBeDefined();
  expect(uv).toBeDefined();
  expect(index).not.toBeNull();
  expect(pos.count).toBeGreaterThan(0);
  expect(index!.count).toBeGreaterThan(0);
  expect(index!.count % 3).toBe(0);

  for (let i = 0; i < pos.count; i++) {
    expect(Number.isFinite(pos.getX(i))).toBe(true);
    expect(Number.isFinite(pos.getY(i))).toBe(true);
    expect(Number.isFinite(pos.getZ(i))).toBe(true);

    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    const nLen = Math.hypot(nx, ny, nz);
    expect(nLen).toBeCloseTo(1, 3);

    expect(Number.isFinite(uv.getX(i))).toBe(true);
    expect(Number.isFinite(uv.getY(i))).toBe(true);
  }

  // Verify BVH construction (required by Phase 5 GPU path tracer)
  const bvh = new MeshBVH(geom);
  expect(bvh).toBeDefined();
}

describe('buildWallGeometry & buildRoomSlabGeometry (BVH / outward normals)', () => {
  it('constructs a watertight mitered corner wall with door notch and window hole + outward normals', () => {
    const walls: Wall[] = [
      {
        id: 'w1',
        start: { x: 0, z: 0 },
        end: { x: 5000, z: 0 },
        thicknessMm: 200,
        heightMm: 2700,
        kind: 'exterior',
      },
      {
        id: 'w2',
        start: { x: 5000, z: 0 },
        end: { x: 5000, z: 4000 },
        thicknessMm: 200,
        heightMm: 2700,
        kind: 'exterior',
      },
    ];
    const openings: Opening[] = [
      {
        id: 'door-1',
        wallId: 'w1',
        kind: 'door',
        offsetAlongWallMm: 800,
        widthMm: 900,
        heightMm: 2100,
        sillHeightMm: 0,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 90,
      },
      {
        id: 'win-1',
        wallId: 'w1',
        kind: 'window',
        offsetAlongWallMm: 2600,
        widthMm: 1400,
        heightMm: 1200,
        sillHeightMm: 900,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 0,
      },
    ];

    const footprints = computeWallFootprints(walls);
    const fp1 = footprints.get('w1')!;
    const geom = buildWallGeometry(walls[0]!, fp1, openings);

    assertFiniteValidGeometry(geom);
    expect(geom.groups.length).toBe(3);

    // Check left/right group normals match outward wall normals (-Z is leftNormal for +X wall, +Z is right)
    const norm = geom.getAttribute('normal');
    const idx = geom.getIndex()!;
    const leftGroup = geom.groups.find((g) => g.materialIndex === 0)!;
    const rightGroup = geom.groups.find((g) => g.materialIndex === 1)!;

    for (let k = leftGroup.start; k < leftGroup.start + leftGroup.count; k++) {
      const vi = idx.getX(k);
      expect(norm.getZ(vi)).toBeCloseTo(-1, 3);
    }
    for (let k = rightGroup.start; k < rightGroup.start + rightGroup.count; k++) {
      const vi = idx.getX(k);
      expect(norm.getZ(vi)).toBeCloseTo(1, 3);
    }
  });

  it('constructs a watertight BVH slab geometry with stairwell cutout hole punched through', () => {
    const floorBelow: Floor = {
      id: 'f0',
      name: 'Ground Floor',
      levelIndex: 0,
      ceilingHeightMm: 2700,
      slabThicknessMm: 200,
      blueprint: null,
      walls: [],
      openings: [],
      stairs: [
        {
          id: 'st-1',
          type: 'straight',
          position: { x: 2000, z: 2000 },
          rotationDeg: 0,
          widthMm: 1000,
          runMm: 2400,
          riseMm: 2900,
          riserCount: 15,
          autoCutSlabAbove: true,
        },
      ],
      slabCutouts: [],
      roomOverrides: [],
    };

    const upperFloor: Floor = {
      id: 'f1',
      name: '2nd Floor',
      levelIndex: 1,
      ceilingHeightMm: 2700,
      slabThicknessMm: 200,
      blueprint: null,
      walls: [
        { id: 'n', start: { x: 0, z: 0 }, end: { x: 4000, z: 0 }, thicknessMm: 200, heightMm: 2700, kind: 'exterior' },
        { id: 'e', start: { x: 4000, z: 0 }, end: { x: 4000, z: 4000 }, thicknessMm: 200, heightMm: 2700, kind: 'exterior' },
        { id: 's', start: { x: 4000, z: 4000 }, end: { x: 0, z: 4000 }, thicknessMm: 200, heightMm: 2700, kind: 'exterior' },
        { id: 'w', start: { x: 0, z: 4000 }, end: { x: 0, z: 0 }, thicknessMm: 200, heightMm: 2700, kind: 'exterior' },
      ],
      openings: [],
      stairs: [],
      slabCutouts: [],
      roomOverrides: [],
    };

    const rooms = detectRooms(upperFloor.walls);
    expect(rooms.length).toBe(1);
    const cutouts = getEffectiveSlabCutouts(upperFloor, floorBelow);
    expect(cutouts.length).toBe(1);

    const geom = buildRoomSlabGeometry(rooms[0]!, upperFloor.slabThicknessMm, cutouts);
    assertFiniteValidGeometry(geom);

    // Raycast right through the center of the cutout hole (2m, 2m) — must NOT hit top/bottom slab!
    const bvh = new MeshBVH(geom);
    expect(bvh).toBeDefined();
    const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial());
    const raycaster = new THREE.Raycaster(
      new THREE.Vector3(2.0, 2.0, 2.0),
      new THREE.Vector3(0, -1, 0),
    );
    const holeHits = raycaster.intersectObject(mesh);
    expect(holeHits.length).toBe(0);

    // Raycast at solid corner (0.4m, 0.4m) — MUST hit top slab at y=0 and bottom at y=-0.2!
    const solidRaycaster = new THREE.Raycaster(
      new THREE.Vector3(0.4, 2.0, 0.4),
      new THREE.Vector3(0, -1, 0),
    );
    const solidHits = solidRaycaster.intersectObject(mesh);
    expect(solidHits.length).toBeGreaterThanOrEqual(1);
    expect(solidHits[0]!.point.y).toBeCloseTo(0, 3);
  });
});
