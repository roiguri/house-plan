import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import {
  computeWallFootprints,
  detectRooms,
  getEffectiveSlabCutouts,
  type DetectedRoom,
  type Floor,
  type MaterialPack,
  type Opening,
  type RoomOverride,
  type SlabCutout,
  type Wall,
  type WallFootprint,
} from '@house-plan/shared';
import { buildWallGeometry } from '../geometry/buildWallGeometry';
import { buildRoomSlabGeometry, getCutoutCornersMm } from '../geometry/buildSlabGeometry';
import { createPbrMaterialFromPack } from '../materials/pbrMaterialFactory';
import { useEditorStore } from '../../store/useEditorStore';
import { publishLiveDrawBadge } from './SceneHtmlOverlay';

const MM_TO_M = 0.001;
const EMPTY_OPENINGS: Opening[] = [];

function findRoomOverride(room: DetectedRoom, overrides: RoomOverride[]): RoomOverride | null {
  return (
    overrides.find(
      (r) =>
        r.id === room.id ||
        Math.hypot(r.anchor.x - room.centroid.x, r.anchor.z - room.centroid.z) < 400,
    ) ?? null
  );
}

interface SingleWallMeshProps {
  wall: Wall;
  footprint: WallFootprint;
  openings: Opening[];
  floorElevationMm: number;
  floorCenterM: [number, number];
  materialById: Map<string, MaterialPack>;
  selected: boolean;
  ghost: boolean;
  onSelect: () => void;
}

function SingleWallMesh({
  wall,
  footprint,
  openings,
  floorElevationMm,
  floorCenterM,
  materialById,
  selected,
  ghost,
  onSelect,
}: SingleWallMeshProps) {
  const geometry = useMemo(() => {
    return buildWallGeometry(wall, footprint, openings);
  }, [wall, footprint, openings]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  const isLockedSelection = selected && Boolean(wall.locked) && !ghost;
  const leftPack = wall.materialLeftId ? materialById.get(wall.materialLeftId) ?? null : null;
  const rightPack = wall.materialRightId ? materialById.get(wall.materialRightId) ?? null : null;

  const materials = useMemo(() => {
    if (ghost) {
      const m = new THREE.MeshStandardMaterial({
        color: '#5B8FB9',
        transparent: true,
        opacity: 0.18,
        roughness: 0.9,
        depthWrite: false,
      });
      return [m, m, m, m];
    }

    const tintHex = isLockedSelection ? '#FEF3C7' : selected ? '#DCE7FD' : null;
    const leftFallback = wall.kind === 'exterior' ? '#FAF9F6' : '#F1EFEA';
    const rightFallback = '#F1EFEA';
    const capColor = isLockedSelection ? '#FDE68A' : selected ? '#B6CEFA' : '#E5E0D6';
    const topCutColor = isLockedSelection
      ? '#B45309'
      : selected
        ? '#2F5FD0'
        : wall.kind === 'exterior'
          ? '#4A4640'
          : '#6B655D';

    const leftMat = createPbrMaterialFromPack(leftPack, {
      fallbackColor: leftFallback,
      fallbackRoughness: 0.88,
      tintHex,
    });
    const rightMat = createPbrMaterialFromPack(rightPack, {
      fallbackColor: rightFallback,
      fallbackRoughness: 0.9,
      tintHex,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: capColor,
      roughness: 0.92,
      metalness: 0.0,
    });
    const topMat = new THREE.MeshStandardMaterial({
      color: topCutColor,
      roughness: 0.78,
      metalness: 0.02,
    });
    return [leftMat, rightMat, capMat, topMat];
  }, [ghost, selected, isLockedSelection, wall.kind, leftPack, rightPack]);

  useEffect(() => {
    return () => {
      const unique = new Set(materials);
      unique.forEach((m) => m.dispose());
    };
  }, [materials]);

  const topY = wall.heightMm * MM_TO_M + 0.004;
  const outlinePts = useMemo<[number, number, number][]>(() => {
    const sl: [number, number, number] = [footprint.startLeft.x * MM_TO_M, topY, footprint.startLeft.z * MM_TO_M];
    const el: [number, number, number] = [footprint.endLeft.x * MM_TO_M, topY, footprint.endLeft.z * MM_TO_M];
    const er: [number, number, number] = [footprint.endRight.x * MM_TO_M, topY, footprint.endRight.z * MM_TO_M];
    const sr: [number, number, number] = [footprint.startRight.x * MM_TO_M, topY, footprint.startRight.z * MM_TO_M];
    return [sl, el, er, sr, sl];
  }, [footprint, topY]);

  const activeTool = useEditorStore((s) => s.activeTool);
  const activePaintMaterialId = useEditorStore((s) => s.activePaintMaterialId);
  const paintWallMaterial = useEditorStore((s) => s.paintWallMaterial);
  const mepPlacementKind = useEditorStore((s) => s.mepPlacementKind);
  const addMepPoint = useEditorStore((s) => s.addMepPoint);
  const cutawayWalls = useEditorStore((s) => s.display.cutawayWalls);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const recordMeasurePoint = useEditorStore((s) => s.recordMeasurePoint);
  const setMeasureHover = useEditorStore((s) => s.setMeasureHover);
  const setHoveringSelectedObject = useEditorStore((s) => s.setHoveringSelectedObject);

  const wallGroupRef = useRef<THREE.Group>(null);
  const wallMidX = ((wall.start.x + wall.end.x) * 0.5) * MM_TO_M;
  const wallMidZ = ((wall.start.z + wall.end.z) * 0.5) * MM_TO_M;

  // View-angle cutaway walls in orbit mode
  useFrame((state) => {
    const grp = wallGroupRef.current;
    if (!grp) return;
    if (ghost || !cutawayWalls || cameraMode !== 'orbit') {
      if (Math.abs(grp.scale.y - 1) > 0.002) {
        grp.scale.y = THREE.MathUtils.lerp(grp.scale.y, 1, 0.18);
      } else {
        grp.scale.y = 1;
      }
      return;
    }
    const camX = state.camera.position.x;
    const camZ = state.camera.position.z;
    const toCamX = camX - floorCenterM[0];
    const toCamZ = camZ - floorCenterM[1];
    const toWallX = wallMidX - floorCenterM[0];
    const toWallZ = wallMidZ - floorCenterM[1];
    const dot = toCamX * toWallX + toCamZ * toWallZ;
    const targetScaleY = dot > 0.4 ? 0.36 : 1;
    grp.scale.y = THREE.MathUtils.lerp(grp.scale.y, targetScaleY, 0.16);
  });

  const hoveredRef = useRef(false);
  const ownsHoverLockRef = useRef(false);
  const lockedAttemptCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!ghost && activeTool === 'select' && hoveredRef.current && selected && wall.locked) {
      ownsHoverLockRef.current = true;
      setHoveringSelectedObject(true);
      if (document.body.style.cursor !== 'grabbing') {
        document.body.style.cursor = 'not-allowed';
      }
    } else if (ownsHoverLockRef.current) {
      ownsHoverLockRef.current = false;
      setHoveringSelectedObject(false);
    }
  }, [selected, wall.locked, activeTool, ghost, setHoveringSelectedObject]);

  useEffect(() => {
    return () => {
      lockedAttemptCleanupRef.current?.();
      lockedAttemptCleanupRef.current = null;
      hoveredRef.current = false;
      if (ownsHoverLockRef.current) {
        ownsHoverLockRef.current = false;
        setHoveringSelectedObject(false);
      }
      if (document.body.style.cursor === 'not-allowed') {
        document.body.style.cursor = '';
      }
    };
  }, [setHoveringSelectedObject]);

  return (
    <group ref={wallGroupRef}>
      <mesh
        geometry={geometry}
        material={materials}
        castShadow={!ghost}
        receiveShadow={!ghost}
        onPointerOver={(e) => {
          if (ghost || activeTool !== 'select' || !selected || !wall.locked) return;
          e.stopPropagation();
          hoveredRef.current = true;
          ownsHoverLockRef.current = true;
          setHoveringSelectedObject(true);
          if (document.body.style.cursor !== 'grabbing') {
            document.body.style.cursor = 'not-allowed';
          }
        }}
        onPointerOut={(e) => {
          hoveredRef.current = false;
          if (ownsHoverLockRef.current && !(e.buttons & 1)) {
            ownsHoverLockRef.current = false;
            setHoveringSelectedObject(false);
          }
          if (!(e.buttons & 1) && document.body.style.cursor === 'not-allowed') {
            document.body.style.cursor = '';
          }
        }}
        onPointerDown={(e) => {
          if (ghost || activeTool !== 'select' || e.button !== 0 || !selected || !wall.locked) {
            return;
          }
          e.stopPropagation();
          lockedAttemptCleanupRef.current?.();
          const startX = e.clientX;
          const startY = e.clientY;
          let shown = false;
          const midX = ((wall.start.x + wall.end.x) * 0.5) * MM_TO_M;
          const midZ = ((wall.start.z + wall.end.z) * 0.5) * MM_TO_M;
          const topBadgeY = (floorElevationMm + wall.heightMm) * MM_TO_M + 0.28;
          const onMove = (ev: PointerEvent) => {
            if (!shown && Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 5) {
              shown = true;
              publishLiveDrawBadge({
                worldPos: [midX, topBadgeY, midZ],
                text: 'Locked · unlock in Inspector',
                tone: 'warning',
              });
            }
          };
          const cleanup = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', cleanup);
            if (shown) publishLiveDrawBadge(null);
            if (!hoveredRef.current && ownsHoverLockRef.current) {
              ownsHoverLockRef.current = false;
              setHoveringSelectedObject(false);
            }
            if (!hoveredRef.current && document.body.style.cursor === 'not-allowed') {
              document.body.style.cursor = '';
            }
            if (lockedAttemptCleanupRef.current === cleanup) {
              lockedAttemptCleanupRef.current = null;
            }
          };
          lockedAttemptCleanupRef.current = cleanup;
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', cleanup);
        }}
        onPointerMove={(e) => {
          if (ghost || activeTool !== 'measure') return;
          e.stopPropagation();
          setMeasureHover({
            x: Math.round(e.point.x / MM_TO_M),
            y: Math.max(0, Math.round(e.point.y / MM_TO_M) - floorElevationMm),
            z: Math.round(e.point.z / MM_TO_M),
          });
        }}
        onClick={(e) => {
          if (ghost) return;
          if (activeTool === 'measure') {
            e.stopPropagation();
            recordMeasurePoint({
              x: Math.round(e.point.x / MM_TO_M),
              y: Math.max(0, Math.round(e.point.y / MM_TO_M) - floorElevationMm),
              z: Math.round(e.point.z / MM_TO_M),
            });
            return;
          }
          if (mepPlacementKind) {
            e.stopPropagation();
            addMepPoint(
              mepPlacementKind,
              {
                x: Math.round(e.point.x / MM_TO_M),
                z: Math.round(e.point.z / MM_TO_M),
              },
              wall.id,
            );
            return;
          }
          if (activePaintMaterialId) {
            e.stopPropagation();
            const matIdx = e.face?.materialIndex;
            const side = matIdx === 0 ? 'left' : matIdx === 1 ? 'right' : 'both';
            paintWallMaterial(wall.id, e.shiftKey ? 'both' : side, activePaintMaterialId);
            return;
          }
          if (activeTool !== 'select') return;
          e.stopPropagation();
          if (e.delta <= 5) {
            onSelect();
          }
        }}
      />
      {(selected || ghost) && (
        <Line
          points={outlinePts}
          color={ghost ? '#5B8FB9' : isLockedSelection ? '#B45309' : '#2F5FD0'}
          lineWidth={ghost ? 2.0 : 2.25}
          transparent={ghost}
          opacity={ghost ? 0.88 : 1}
        />
      )}
    </group>
  );
}

interface FloorSlabsProps {
  floor: Floor;
  floorBelow: Floor | null;
  materialById: Map<string, MaterialPack>;
  ghost: boolean;
}

function buildRoomBaseboardSegments(
  room: DetectedRoom,
  heightMm: number,
): Array<{ cx: number; cy: number; cz: number; lenM: number; rotY: number }> {
  if (heightMm <= 0 || room.polygon.length < 3) return [];
  const segs: Array<{ cx: number; cy: number; cz: number; lenM: number; rotY: number }> = [];
  const hM = heightMm * MM_TO_M;
  const insetMm = 6; // 6mm proud inward from wall face to eliminate Z-fighting
  const n = room.polygon.length;

  // Determine polygon winding so inward normal points toward room interior
  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const a = room.polygon[i]!;
    const b = room.polygon[(i + 1) % n]!;
    signedArea += a.x * b.z - b.x * a.z;
  }
  const windingSign = signedArea >= 0 ? 1 : -1;

  for (let i = 0; i < n; i++) {
    const a = room.polygon[i]!;
    const b = room.polygon[(i + 1) % n]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenMm = Math.hypot(dx, dz);
    if (lenMm < 80) continue;
    const nx = (-dz / lenMm) * windingSign;
    const nz = (dx / lenMm) * windingSign;
    const midX = (a.x + b.x) * 0.5 + nx * insetMm;
    const midZ = (a.z + b.z) * 0.5 + nz * insetMm;
    const rotY = -Math.atan2(dz, dx);
    segs.push({
      cx: midX * MM_TO_M,
      cy: hM * 0.5 + 0.002,
      cz: midZ * MM_TO_M,
      lenM: Math.max(0.05, (lenMm - 14) * MM_TO_M),
      rotY,
    });
  }
  return segs;
}

function FloorSlabs({ floor, floorBelow, materialById, ghost }: FloorSlabsProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const activePaintMaterialId = useEditorStore((s) => s.activePaintMaterialId);
  const setRoomFinish = useEditorStore((s) => s.setRoomFinish);
  const mepPlacementKind = useEditorStore((s) => s.mepPlacementKind);
  const addMepPoint = useEditorStore((s) => s.addMepPoint);
  const recordMeasurePoint = useEditorStore((s) => s.recordMeasurePoint);
  const setMeasureHover = useEditorStore((s) => s.setMeasureHover);
  const cutouts = useMemo(() => getEffectiveSlabCutouts(floor, floorBelow), [floor, floorBelow]);
  const rooms = useMemo(() => detectRooms(floor.walls, floor.roomOverrides), [floor.walls, floor.roomOverrides]);

  const slabGeometries = useMemo(() => {
    return rooms.map((room) => buildRoomSlabGeometry(room, floor.slabThicknessMm, cutouts));
  }, [rooms, floor.slabThicknessMm, cutouts]);

  useEffect(() => {
    return () => {
      slabGeometries.forEach((g) => g.dispose());
    };
  }, [slabGeometries]);

  const roomMaterials = useMemo(() => {
    return rooms.map((room) => {
      if (ghost) {
        return {
          slab: new THREE.MeshStandardMaterial({
            color: '#5B8FB9',
            roughness: 0.88,
            metalness: 0.0,
            transparent: true,
            opacity: 0.1,
            depthWrite: false,
          }),
          baseboard: null as THREE.MeshStandardMaterial | null,
          baseboardHeightMm: 0,
        };
      }
      const ov = findRoomOverride(room, floor.roomOverrides);
      const floorPack = ov?.floorMaterialId ? materialById.get(ov.floorMaterialId) ?? null : null;
      const baseboardPackId = ov?.baseboardMaterialId ?? ov?.floorMaterialId ?? null;
      const baseboardPack = baseboardPackId ? materialById.get(baseboardPackId) ?? null : null;
      const baseboardHeightMm = ov?.baseboardHeightMm ?? (ov?.floorMaterialId ? 80 : 0);
      return {
        slab: createPbrMaterialFromPack(floorPack, {
          fallbackColor: '#DFD6C5',
          fallbackRoughness: 0.86,
        }),
        baseboard:
          baseboardHeightMm > 0
            ? createPbrMaterialFromPack(baseboardPack, {
                fallbackColor: '#D6CEBF',
                fallbackRoughness: 0.72,
              })
            : null,
        baseboardHeightMm,
      };
    });
  }, [rooms, floor.roomOverrides, materialById, ghost]);

  useEffect(() => {
    return () => {
      roomMaterials.forEach((entry) => {
        entry.slab.dispose();
        entry.baseboard?.dispose();
      });
    };
  }, [roomMaterials]);

  if (rooms.length === 0) return null;

  return (
    <group>
      {slabGeometries.map((geom, i) => {
        const room = rooms[i]!;
        const mats = roomMaterials[i]!;
        const baseboardSegs =
          !ghost && mats.baseboard && mats.baseboardHeightMm > 0
            ? buildRoomBaseboardSegments(room, mats.baseboardHeightMm)
            : [];
        return (
          <group key={room.id}>
            <mesh
              geometry={geom}
              material={mats.slab}
              receiveShadow={!ghost}
              castShadow={false}
              onPointerMove={(e) => {
                if (ghost || activeTool !== 'measure') return;
                e.stopPropagation();
                setMeasureHover({
                  x: Math.round(e.point.x / MM_TO_M),
                  y: 0,
                  z: Math.round(e.point.z / MM_TO_M),
                });
              }}
              onClick={(e) => {
                if (ghost) return;
                if (activeTool === 'measure') {
                  e.stopPropagation();
                  recordMeasurePoint({
                    x: Math.round(e.point.x / MM_TO_M),
                    y: 0,
                    z: Math.round(e.point.z / MM_TO_M),
                  });
                  return;
                }
                if (mepPlacementKind) {
                  e.stopPropagation();
                  addMepPoint(
                    mepPlacementKind,
                    {
                      x: Math.round(e.point.x / MM_TO_M),
                      z: Math.round(e.point.z / MM_TO_M),
                    },
                    null,
                  );
                  return;
                }
                if (activePaintMaterialId) {
                  e.stopPropagation();
                  const ov = findRoomOverride(room, floor.roomOverrides);
                  setRoomFinish(room.id, room.centroid, {
                    floorMaterialId: activePaintMaterialId,
                    baseboardMaterialId: ov?.baseboardMaterialId ?? activePaintMaterialId,
                    baseboardHeightMm: ov?.baseboardHeightMm ?? 80,
                  });
                }
              }}
            />
            {baseboardSegs.map((seg, idx) => (
              <mesh
                key={`${room.id}-bb-${idx}`}
                position={[seg.cx, seg.cy, seg.cz]}
                rotation={[0, seg.rotY, 0]}
                material={mats.baseboard!}
                receiveShadow
                castShadow={false}
              >
                <boxGeometry args={[seg.lenM, mats.baseboardHeightMm * MM_TO_M, 0.012]} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

interface CutoutOverlaysProps {
  cutouts: SlabCutout[];
  selectedId: string | null;
  onSelectCutout: (id: string) => void;
}

function CutoutOverlays({ cutouts, selectedId, onSelectCutout }: CutoutOverlaysProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  return (
    <group>
      {cutouts.map((c) => {
        const isManual = !c.id.startsWith('auto-stair-cutout-');
        const corners = getCutoutCornersMm(c);
        const pts: [number, number, number][] = [
          ...corners.map((p): [number, number, number] => [p.x * MM_TO_M, 0.008, p.z * MM_TO_M]),
          [corners[0]!.x * MM_TO_M, 0.008, corners[0]!.z * MM_TO_M],
        ];
        const diag: [number, number, number][] = [
          pts[0]!,
          pts[2]!,
        ];
        const diag2: [number, number, number][] = [
          pts[1]!,
          pts[3]!,
        ];
        const isSelected = selectedId === c.id;
        return (
          <group key={c.id}>
            <Line
              points={pts}
              color={isSelected ? '#2F5FD0' : '#B45309'}
              lineWidth={isSelected ? 2.2 : 1.3}
              dashed
              dashSize={0.18}
              gapSize={0.1}
            />
            <Line
              points={diag}
              color={isSelected ? '#2F5FD0' : '#8C877E'}
              lineWidth={1}
              transparent
              opacity={0.45}
            />
            <Line
              points={diag2}
              color={isSelected ? '#2F5FD0' : '#8C877E'}
              lineWidth={1}
              transparent
              opacity={0.45}
            />
            {isManual && (
              <mesh
                position={[c.position.x * MM_TO_M, 0.01, c.position.z * MM_TO_M]}
                rotation={[-Math.PI / 2, 0, -(c.rotationDeg * Math.PI) / 180]}
                onClick={(e) => {
                  if (activeTool !== 'select') return;
                  e.stopPropagation();
                  onSelectCutout(c.id);
                }}
              >
                <planeGeometry args={[c.widthMm * MM_TO_M, c.depthMm * MM_TO_M]} />
                <meshBasicMaterial
                  color={isSelected ? '#2F5FD0' : '#B45309'}
                  transparent
                  opacity={isSelected ? 0.16 : 0.05}
                  depthWrite={false}
                />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}

interface WallsMeshProps {
  floor: Floor;
  floorBelow: Floor | null;
  elevationMm: number;
  ghost?: boolean;
}

export function WallsMesh({ floor, floorBelow, elevationMm, ghost = false }: WallsMeshProps) {
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);
  const materialsList = useEditorStore((s) => s.materials);

  const materialById = useMemo(() => {
    const map = new Map<string, MaterialPack>();
    for (const m of materialsList) {
      map.set(m.id, m);
    }
    return map;
  }, [materialsList]);

  const floorCenterM = useMemo<[number, number]>(() => {
    if (floor.walls.length === 0) return [0, 0];
    let sx = 0;
    let sz = 0;
    for (const w of floor.walls) {
      sx += (w.start.x + w.end.x) * 0.5;
      sz += (w.start.z + w.end.z) * 0.5;
    }
    return [(sx / floor.walls.length) * MM_TO_M, (sz / floor.walls.length) * MM_TO_M];
  }, [floor.walls]);

  const footprints = useMemo(() => computeWallFootprints(floor.walls), [floor.walls]);
  const cutouts = useMemo(() => getEffectiveSlabCutouts(floor, floorBelow), [floor, floorBelow]);
  const openingsByWallId = useMemo(() => {
    const map = new Map<string, Opening[]>();
    for (const op of floor.openings) {
      const list = map.get(op.wallId);
      if (list) list.push(op);
      else map.set(op.wallId, [op]);
    }
    return map;
  }, [floor.openings]);

  return (
    <group position={[0, elevationMm * MM_TO_M, 0]}>
      <FloorSlabs floor={floor} floorBelow={floorBelow} materialById={materialById} ghost={ghost} />

      {!ghost && (
        <CutoutOverlays
          cutouts={cutouts}
          selectedId={selection?.kind === 'cutout' ? selection.id : null}
          onSelectCutout={(id) => setSelection({ kind: 'cutout', id })}
        />
      )}

      {floor.walls.map((wall) => {
        const fp = footprints.get(wall.id);
        if (!fp) return null;
        const wallOpenings = openingsByWallId.get(wall.id) ?? EMPTY_OPENINGS;
        const isSelected = !ghost && selection?.kind === 'wall' && selection.id === wall.id;

        return (
          <SingleWallMesh
            key={wall.id}
            wall={wall}
            footprint={fp}
            openings={wallOpenings}
            floorElevationMm={elevationMm}
            floorCenterM={floorCenterM}
            materialById={materialById}
            selected={isSelected}
            ghost={ghost}
            onSelect={() => setSelection({ kind: 'wall', id: wall.id })}
          />
        );
      })}
    </group>
  );
}
