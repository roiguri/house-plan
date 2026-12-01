import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import {
  computeWallFootprints,
  detectRooms,
  pointInPolygon,
  roomCeilingHeightMm,
  type Floor,
  type MaterialPack,
} from '@house-plan/shared';
import { createPbrMaterialFromPack } from '../materials/pbrMaterialFactory';
import { useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;
const DEFAULT_CEILING_COLOR = '#F4F2EE';
const CUT_CAP_COLOR = '#2B2926';

interface RoomCeilingProps {
  roomId: string;
  centroid: { x: number; z: number };
  polygon: Array<{ x: number; z: number }>;
  heightMm: number;
  pack: MaterialPack | null;
}

function RoomCeiling({ roomId, centroid, polygon, heightMm, pack }: RoomCeilingProps) {
  const activePaintMaterialId = useEditorStore((s) => s.activePaintMaterialId);
  const setRoomFinish = useEditorStore((s) => s.setRoomFinish);

  const geometry = useMemo(() => {
    const shape = new THREE.Shape(polygon.map((p) => new THREE.Vector2(p.x * MM_TO_M, p.z * MM_TO_M)));
    const geom = new THREE.ShapeGeometry(shape);
    // Shape lies in XY with +Z normal; rotate so shape-Y → world +Z and the normal faces down (−Y)
    geom.rotateX(Math.PI / 2);
    geom.computeVertexNormals();
    return geom;
  }, [polygon]);

  const material = useMemo(() => {
    const mat = createPbrMaterialFromPack(pack, {
      fallbackColor: DEFAULT_CEILING_COLOR,
      fallbackRoughness: 0.92,
    });
    mat.side = THREE.FrontSide;
    return mat;
  }, [pack]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  return (
    <mesh
      geometry={geometry}
      material={material}
      position={[0, heightMm * MM_TO_M, 0]}
      receiveShadow={false}
      castShadow={false}
      onClick={(e) => {
        if (!activePaintMaterialId) return;
        e.stopPropagation();
        setRoomFinish(roomId, centroid, { ceilingMaterialId: activePaintMaterialId });
      }}
    />
  );
}

interface CeilingsMeshProps {
  floor: Floor;
  elevationMm: number;
}

/**
 * Per-room ceilings rendered single-sided facing down (invisible from above, visible from inside /
 * Walk mode), plus vertical "step" faces where adjacent rooms have different ceiling heights above
 * the dividing wall.
 */
export function CeilingsMesh({ floor, elevationMm }: CeilingsMeshProps) {
  const ceilingVisibility = useEditorStore((s) => s.display.ceilingVisibility);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const materials = useEditorStore((s) => s.materials);

  const visible =
    ceilingVisibility === 'on' || (ceilingVisibility === 'auto' && cameraMode === 'walk');

  const rooms = useMemo(
    () => (visible ? detectRooms(floor.walls, floor.roomOverrides) : []),
    [visible, floor.walls, floor.roomOverrides],
  );

  const materialById = useMemo(() => {
    const map = new Map<string, MaterialPack>();
    for (const m of materials) map.set(m.id, m);
    return map;
  }, [materials]);

  const stepGeometry = useMemo(() => {
    if (!visible || rooms.length < 2) return null;
    const positions: number[] = [];
    const findRoomHeight = (pt: { x: number; z: number }): number | null => {
      for (const room of rooms) {
        if (pointInPolygon(pt, room.polygon)) return roomCeilingHeightMm(floor, room);
      }
      return null;
    };
    for (const wall of floor.walls) {
      const dx = wall.end.x - wall.start.x;
      const dz = wall.end.z - wall.start.z;
      const len = Math.hypot(dx, dz);
      if (len < 50) continue;
      const nx = dz / len;
      const nz = -dx / len;
      const off = wall.thicknessMm / 2 + 60;
      const mid = { x: wall.start.x + dx / 2, z: wall.start.z + dz / 2 };
      const hA = findRoomHeight({ x: mid.x + nx * off, z: mid.z + nz * off });
      const hB = findRoomHeight({ x: mid.x - nx * off, z: mid.z - nz * off });
      if (hA === null || hB === null || hA === hB) continue;
      const bottom = Math.max(wall.heightMm, Math.min(hA, hB));
      const top = Math.max(hA, hB);
      if (top - bottom < 5) continue;
      const y0 = bottom * MM_TO_M;
      const y1 = top * MM_TO_M;
      const ax = wall.start.x * MM_TO_M;
      const az = wall.start.z * MM_TO_M;
      const bx = wall.end.x * MM_TO_M;
      const bz = wall.end.z * MM_TO_M;
      positions.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
    }
    if (positions.length === 0) return null;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.computeVertexNormals();
    return geom;
  }, [visible, rooms, floor]);

  const stepMeshRef = useRef<THREE.Mesh>(null);
  const ceilingTopWorldYM = (elevationMm + floor.ceilingHeightMm) * MM_TO_M;

  useFrame(({ camera }) => {
    if (!stepMeshRef.current) return;
    stepMeshRef.current.visible = camera.position.y <= ceilingTopWorldYM;
  });

  useEffect(() => () => stepGeometry?.dispose(), [stepGeometry]);

  if (!visible || rooms.length === 0) return null;

  return (
    <group position={[0, elevationMm * MM_TO_M, 0]}>
      {rooms.map((room) => {
        const ov = floor.roomOverrides.find((o) => o.id === room.id);
        const pack = ov?.ceilingMaterialId ? materialById.get(ov.ceilingMaterialId) ?? null : null;
        return (
          <RoomCeiling
            key={room.id}
            roomId={room.id}
            centroid={room.centroid}
            polygon={room.polygon}
            heightMm={roomCeilingHeightMm(floor, room)}
            pack={pack}
          />
        );
      })}
      {stepGeometry && (
        <mesh ref={stepMeshRef} geometry={stepGeometry}>
          <meshStandardMaterial color={DEFAULT_CEILING_COLOR} roughness={0.92} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

interface SectionCapsMeshProps {
  floor: Floor;
  elevationMm: number;
  sectionHeightMm: number;
}

/** Flat dark "poché" caps filling the cut tops of walls and columns at the section height. */
export function SectionCapsMesh({ floor, elevationMm, sectionHeightMm }: SectionCapsMeshProps) {
  const geometry = useMemo(() => {
    const positions: number[] = [];
    const y = (sectionHeightMm - 0.5) * MM_TO_M;
    const pushQuad = (
      a: { x: number; z: number },
      b: { x: number; z: number },
      c: { x: number; z: number },
      d: { x: number; z: number },
    ) => {
      positions.push(
        a.x * MM_TO_M, y, a.z * MM_TO_M,
        b.x * MM_TO_M, y, b.z * MM_TO_M,
        c.x * MM_TO_M, y, c.z * MM_TO_M,
        a.x * MM_TO_M, y, a.z * MM_TO_M,
        c.x * MM_TO_M, y, c.z * MM_TO_M,
        d.x * MM_TO_M, y, d.z * MM_TO_M,
      );
    };

    const footprints = computeWallFootprints(floor.walls);
    for (const wall of floor.walls) {
      if (wall.heightMm <= sectionHeightMm) continue;
      const fp = footprints.get(wall.id);
      if (!fp || fp.lengthMm < 1) continue;
      const len = fp.lengthMm;
      const halfT = wall.thicknessMm / 2;

      const holes = floor.openings
        .filter(
          (op) =>
            op.wallId === wall.id &&
            op.sillHeightMm <= sectionHeightMm &&
            op.sillHeightMm + op.heightMm >= sectionHeightMm,
        )
        .map((op) => [op.offsetAlongWallMm, op.offsetAlongWallMm + op.widthMm] as [number, number])
        .sort((p, q) => p[0] - q[0]);

      const intervals: Array<[number, number]> = [];
      let cursor = 0;
      for (const [h0, h1] of holes) {
        if (h0 > cursor) intervals.push([cursor, Math.min(h0, len)]);
        cursor = Math.max(cursor, h1);
      }
      if (cursor < len) intervals.push([cursor, len]);

      const pointAt = (u: number, side: 1 | -1) => ({
        x: wall.start.x + fp.dir.x * u + fp.leftNormal.x * halfT * side,
        z: wall.start.z + fp.dir.z * u + fp.leftNormal.z * halfT * side,
      });

      for (const [u0, u1] of intervals) {
        if (u1 - u0 < 1) continue;
        const l0 = u0 <= 0 ? fp.startLeft : pointAt(u0, 1);
        const r0 = u0 <= 0 ? fp.startRight : pointAt(u0, -1);
        const l1 = u1 >= len ? fp.endLeft : pointAt(u1, 1);
        const r1 = u1 >= len ? fp.endRight : pointAt(u1, -1);
        pushQuad(l0, l1, r1, r0);
      }
    }

    for (const col of floor.columns ?? []) {
      if (col.heightMm <= sectionHeightMm) continue;
      const rad = ((col.rotationDeg ?? 0) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const hw = col.widthMm / 2;
      const hd = col.depthMm / 2;
      const toWorld = (lx: number, lz: number) => ({
        x: col.position.x + lx * cos - lz * sin,
        z: col.position.z + lx * sin + lz * cos,
      });
      pushQuad(toWorld(-hw, -hd), toWorld(hw, -hd), toWorld(hw, hd), toWorld(-hw, hd));
    }

    if (positions.length === 0) return null;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return geom;
  }, [floor.walls, floor.openings, floor.columns, sectionHeightMm]);

  useEffect(() => () => geometry?.dispose(), [geometry]);

  if (!geometry) return null;
  return (
    <group position={[0, elevationMm * MM_TO_M, 0]}>
      <mesh geometry={geometry} raycast={() => null} renderOrder={2}>
        <meshBasicMaterial color={CUT_CAP_COLOR} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/**
 * Installs one global horizontal clipping plane on the renderer (everything above `planeYM` is
 * peeled away) and filters pointer intersections so clipped-away geometry cannot be picked.
 */
export function SectionClippingController({ planeYM }: { planeYM: number | null }) {
  const gl = useThree((s) => s.gl);
  const set = useThree((s) => s.set);
  const get = useThree((s) => s.get);

  useEffect(() => {
    if (planeYM === null) {
      gl.clippingPlanes = [];
      return;
    }
    gl.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), planeYM)];
    const prevFilter = get().events.filter;
    set((state) => ({
      events: {
        ...state.events,
        filter: (items, st) => {
          const kept = items.filter((hit) => hit.point.y <= planeYM + 0.002);
          return prevFilter ? prevFilter(kept, st) : kept;
        },
      },
    }));
    return () => {
      gl.clippingPlanes = [];
      set((state) => ({ events: { ...state.events, filter: prevFilter } }));
    };
  }, [planeYM, gl, set, get]);

  return null;
}
