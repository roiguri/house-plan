import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import {
  computeBaseboardInsetMm,
  computeWallFootprints,
  detectRooms,
  getEffectiveSlabCutouts,
  getFloorPlacedItems,
  isPointInRoom,
  snapItemOnHostWall,
  snapPlacedItem,
  wallDirection,
  wallLeftNormal,
  type DetectedRoom,
  type Floor,
  type MaterialPack,
  type Opening,
  type RoomOverride,
  type SlabCutout,
  type StructuralColumn,
  type Wall,
  type WallFinishZone,
  type WallFootprint,
} from '@house-plan/shared';
import { buildWallGeometry } from '../geometry/buildWallGeometry';
import { buildRoomSlabGeometry, getCutoutCornersMm } from '../geometry/buildSlabGeometry';
import { createPbrMaterialFromPack } from '../materials/pbrMaterialFactory';
import { activeOrbitTargetM, isWallForegroundOccluder } from '../wallOcclusion';
import { useEditorStore } from '../../store/useEditorStore';
import { publishLiveDrawBadge } from './SceneHtmlOverlay';

const MM_TO_M = 0.001;
const EMPTY_OPENINGS: Opening[] = [];

function buildWallFinishZoneGeometry(
  wall: Wall,
  zone: WallFinishZone,
  openings: Opening[],
): THREE.ShapeGeometry | null {
  const wallLenMm = Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z);
  if (wallLenMm < 40) return null;

  const x0Mm = Math.max(0, Math.min(wallLenMm - 20, zone.startMm ?? 0));
  const x1Mm = Math.max(x0Mm + 20, Math.min(wallLenMm, zone.endMm ?? wallLenMm));
  const y0Mm = Math.max(0, Math.min(wall.heightMm - 20, zone.fromHeightMm));
  const y1Mm = Math.max(y0Mm + 20, Math.min(wall.heightMm, zone.toHeightMm));

  const x0 = x0Mm * MM_TO_M;
  const x1 = x1Mm * MM_TO_M;
  const y0 = y0Mm * MM_TO_M;
  const y1 = y1Mm * MM_TO_M;

  // For 'left' face, mesh is rotated Math.PI around Y so local +Z normal points along +leftNormal.
  // Mirroring X in shape space keeps world positions aligned with [x0..x1].
  const isLeft = zone.side === 'left';
  const sx0 = isLeft ? -x1 : x0;
  const sx1 = isLeft ? -x0 : x1;

  const shape = new THREE.Shape();
  shape.moveTo(sx0, y0);
  shape.lineTo(sx1, y0);
  shape.lineTo(sx1, y1);
  shape.lineTo(sx0, y1);
  shape.closePath();

  // Subtract any overlapping door / window / archway cutouts cleanly
  const eps = 0.002;
  for (const op of openings) {
    const ox0 = Math.max(x0 + eps, op.offsetAlongWallMm * MM_TO_M);
    const ox1 = Math.min(x1 - eps, (op.offsetAlongWallMm + op.widthMm) * MM_TO_M);
    const oy0 = Math.max(y0 + eps, op.sillHeightMm * MM_TO_M);
    const oy1 = Math.min(y1 - eps, (op.sillHeightMm + op.heightMm) * MM_TO_M);
    if (ox1 <= ox0 + 0.01 || oy1 <= oy0 + 0.01) continue;

    const hx0 = isLeft ? -ox1 : ox0;
    const hx1 = isLeft ? -ox0 : ox1;
    const hole = new THREE.Path();
    hole.moveTo(hx0, oy0);
    hole.lineTo(hx0, oy1);
    hole.lineTo(hx1, oy1);
    hole.lineTo(hx1, oy0);
    hole.closePath();
    shape.holes.push(hole);
  }

  const geom = new THREE.ShapeGeometry(shape);
  // Assign exact world-meter UVs so tiles keep their true physical cm dimensions
  const pos = geom.attributes.position;
  if (pos) {
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = isLeft ? -pos.getX(i) : pos.getX(i);
      uvs[i * 2 + 1] = pos.getY(i);
    }
    geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  return geom;
}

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

  const wallRotY = useMemo(() => {
    const dir = wallDirection(wall);
    return -Math.atan2(dir.z, dir.x);
  }, [wall]);

  const zoneEntries = useMemo(() => {
    if (ghost || !wall.finishZones || wall.finishZones.length === 0) return [];
    const out: Array<{
      zone: WallFinishZone;
      geometry: THREE.ShapeGeometry;
      material: THREE.MeshStandardMaterial;
    }> = [];
    for (const zone of wall.finishZones) {
      const geom = buildWallFinishZoneGeometry(wall, zone, openings);
      if (!geom) continue;
      const pack = materialById.get(zone.materialId) ?? null;
      const mat = createPbrMaterialFromPack(pack, {
        fallbackColor: '#E5E0D6',
        fallbackRoughness: 0.65,
      });
      out.push({ zone, geometry: geom, material: mat });
    }
    return out;
  }, [ghost, wall, openings, materialById]);

  useEffect(() => {
    return () => {
      for (const entry of zoneEntries) {
        entry.geometry.dispose();
        entry.material.dispose();
      }
    };
  }, [zoneEntries]);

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
  const wallVisibility = useEditorStore((s) => s.display.wallVisibility);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const recordMeasurePoint = useEditorStore((s) => s.recordMeasurePoint);
  const setMeasureHover = useEditorStore((s) => s.setMeasureHover);
  const setHoveringSelectedObject = useEditorStore((s) => s.setHoveringSelectedObject);

  const wallGroupRef = useRef<THREE.Group>(null);
  const opacityRef = useRef(1);
  const isFadedRef = useRef(false);

  // View-angle wall transparency (Fade) or dollhouse cutaway (Cut) in 3D Orbit mode
  useFrame((state) => {
    const grp = wallGroupRef.current;
    if (!grp) return;

    const shouldEvaluate = !ghost && !selected && cameraMode === 'orbit' && wallVisibility !== 'solid';
    const targetX = activeOrbitTargetM.x || floorCenterM[0];
    const targetZ = activeOrbitTargetM.z || floorCenterM[1];
    const isOccluder =
      shouldEvaluate &&
      isWallForegroundOccluder(wall, state.camera.position.x, state.camera.position.z, targetX, targetZ);

    // 1. Cutaway height scale
    const targetScaleY = isOccluder && wallVisibility === 'cut' ? 0.36 : 1;
    if (Math.abs(grp.scale.y - targetScaleY) > 0.002) {
      grp.scale.y = THREE.MathUtils.lerp(grp.scale.y, targetScaleY, 0.18);
    } else {
      grp.scale.y = targetScaleY;
    }

    // 2. Semi-transparent foreground wall fade
    if (!ghost) {
      const targetOpacity = isOccluder && wallVisibility === 'fade' ? 0.16 : 1;
      const nextOpacity =
        Math.abs(opacityRef.current - targetOpacity) > 0.005
          ? THREE.MathUtils.lerp(opacityRef.current, targetOpacity, 0.2)
          : targetOpacity;
      opacityRef.current = nextOpacity;
      isFadedRef.current = nextOpacity < 0.5;

      const isTranslucent = nextOpacity < 0.99;
      for (const mat of materials) {
        if (mat.opacity !== nextOpacity || mat.transparent !== isTranslucent) {
          mat.opacity = nextOpacity;
          mat.transparent = isTranslucent;
          mat.depthWrite = !isTranslucent;
          mat.needsUpdate = true;
        }
      }
      for (const entry of zoneEntries) {
        const zMat = entry.material;
        if (zMat.opacity !== nextOpacity || zMat.transparent !== isTranslucent) {
          zMat.opacity = nextOpacity;
          zMat.transparent = isTranslucent;
          zMat.depthWrite = !isTranslucent;
          zMat.needsUpdate = true;
        }
      }
    }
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
          if (ghost) return;
          const st = useEditorStore.getState();
          if (st.placingCatalogItemId && !isFadedRef.current && st.project) {
            const catItem = st.catalogItems.find((c) => c.id === st.placingCatalogItemId);
            const activeFloor =
              st.project.floors.find((f) => f.id === st.project!.activeFloorId) ??
              st.project.floors[0];
            if (catItem && activeFloor) {
              e.stopPropagation();
              const rawMm = {
                x: Math.round(e.point.x / MM_TO_M),
                z: Math.round(e.point.z / MM_TO_M),
              };
              const floorItems = getFloorPlacedItems(st.project, activeFloor.id);
              const snapOpts = {
                gridStepMm: st.display.gridSnapEnabled ? st.display.gridStepMm : 0,
                freeMove: Boolean(e.shiftKey),
                ceilingHeightMm: activeFloor.ceilingHeightMm,
                baseboardDepthMm: computeBaseboardInsetMm(
                  activeFloor,
                  rawMm,
                  catItem.defaultElevationMm,
                ),
                columns: activeFloor.columns,
              };
              if (catItem.mountType === 'wall') {
                const dir = wallDirection(wall);
                const leftN = wallLeftNormal(wall);
                const relX = rawMm.x - wall.start.x;
                const relZ = rawMm.z - wall.start.z;
                const rawAlongMm = relX * dir.x + relZ * dir.z;
                const sideSign: 1 | -1 = relX * leftN.x + relZ * leftN.z >= 0 ? 1 : -1;
                const rawElevMm = Math.round(e.point.y / MM_TO_M) - floorElevationMm - catItem.heightMm / 2;
                const snapped = snapItemOnHostWall(
                  catItem,
                  wall,
                  sideSign,
                  rawAlongMm,
                  rawElevMm,
                  activeFloor.walls,
                  floorItems,
                  snapOpts,
                );
                st.setPlacingPreview({
                  position: snapped.position,
                  elevationMm: snapped.elevationMm,
                  rotationDeg: snapped.rotationDeg,
                  snapLabel: snapped.snapLabel,
                });
                st.setActiveSnapGuides(snapped.guides);
                return;
              }
              const snapped = snapPlacedItem(
                {
                  position: rawMm,
                  elevationMm: catItem.defaultElevationMm,
                  rotationDeg: st.placingRotationDeg,
                  widthMm: catItem.widthMm,
                  depthMm: catItem.depthMm,
                  heightMm: catItem.heightMm,
                  mountType: catItem.mountType,
                },
                activeFloor.walls,
                floorItems,
                snapOpts,
              );
              st.setPlacingPreview({
                position: snapped.position,
                elevationMm: snapped.elevationMm,
                rotationDeg: snapped.rotationDeg,
                snapLabel: snapped.snapLabel,
              });
              st.setActiveSnapGuides(snapped.guides);
              return;
            }
          }
          if (activeTool !== 'measure') return;
          e.stopPropagation();
          setMeasureHover({
            x: Math.round(e.point.x / MM_TO_M),
            y: Math.max(0, Math.round(e.point.y / MM_TO_M) - floorElevationMm),
            z: Math.round(e.point.z / MM_TO_M),
          });
        }}
        onClick={(e) => {
          if (ghost) return;
          const st = useEditorStore.getState();
          if (st.placingCatalogItemId && !isFadedRef.current && st.project) {
            const catItem = st.catalogItems.find((c) => c.id === st.placingCatalogItemId);
            const activeFloor =
              st.project.floors.find((f) => f.id === st.project!.activeFloorId) ??
              st.project.floors[0];
            if (catItem && activeFloor) {
              e.stopPropagation();
              const rawMm = {
                x: Math.round(e.point.x / MM_TO_M),
                z: Math.round(e.point.z / MM_TO_M),
              };
              const floorItems = getFloorPlacedItems(st.project, activeFloor.id);
              const snapOpts = {
                gridStepMm: st.display.gridSnapEnabled ? st.display.gridStepMm : 0,
                freeMove: Boolean(e.shiftKey),
                ceilingHeightMm: activeFloor.ceilingHeightMm,
                baseboardDepthMm: computeBaseboardInsetMm(
                  activeFloor,
                  rawMm,
                  catItem.defaultElevationMm,
                ),
                columns: activeFloor.columns,
              };
              if (catItem.mountType === 'wall') {
                const dir = wallDirection(wall);
                const leftN = wallLeftNormal(wall);
                const relX = rawMm.x - wall.start.x;
                const relZ = rawMm.z - wall.start.z;
                const rawAlongMm = relX * dir.x + relZ * dir.z;
                const sideSign: 1 | -1 = relX * leftN.x + relZ * leftN.z >= 0 ? 1 : -1;
                const rawElevMm = Math.round(e.point.y / MM_TO_M) - floorElevationMm - catItem.heightMm / 2;
                const snapped = snapItemOnHostWall(
                  catItem,
                  wall,
                  sideSign,
                  rawAlongMm,
                  rawElevMm,
                  activeFloor.walls,
                  floorItems,
                  snapOpts,
                );
                st.placeCatalogItem(st.placingCatalogItemId, snapped.position, {
                  elevationMm: snapped.elevationMm,
                  rotationDeg: snapped.rotationDeg,
                });
                publishLiveDrawBadge(null);
                return;
              }
              const snapped = snapPlacedItem(
                {
                  position: rawMm,
                  elevationMm: catItem.defaultElevationMm,
                  rotationDeg: st.placingRotationDeg,
                  widthMm: catItem.widthMm,
                  depthMm: catItem.depthMm,
                  heightMm: catItem.heightMm,
                  mountType: catItem.mountType,
                },
                activeFloor.walls,
                floorItems,
                snapOpts,
              );
              st.placeCatalogItem(st.placingCatalogItemId, snapped.position, {
                elevationMm: snapped.elevationMm,
                rotationDeg: snapped.rotationDeg,
              });
              publishLiveDrawBadge(null);
              return;
            }
          }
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
          // Click-through faded foreground walls so user can select furniture inside the room
          if (isFadedRef.current) return;
          e.stopPropagation();
          if (e.delta <= 5) {
            onSelect();
          }
        }}
      />
      {zoneEntries.length > 0 && (
        <group
          position={[wall.start.x * MM_TO_M, 0, wall.start.z * MM_TO_M]}
          rotation={[0, wallRotY, 0]}
        >
          {zoneEntries.map(({ zone, geometry: zGeom, material: zMat }) => {
            const zOffsetM = (wall.thicknessMm * 0.5 + 2) * MM_TO_M;
            const isLeft = zone.side === 'left';
            return (
              <mesh
                key={zone.id}
                geometry={zGeom}
                material={zMat}
                position={[0, 0, isLeft ? -zOffsetM : zOffsetM]}
                rotation={[0, isLeft ? Math.PI : 0, 0]}
                receiveShadow
              />
            );
          })}
        </group>
      )}
      {(selected || ghost || (wallVisibility === 'fade' && cameraMode === 'orbit')) && (
        <Line
          points={outlinePts}
          color={
            ghost
              ? '#5B8FB9'
              : selected
                ? isLockedSelection
                  ? '#B45309'
                  : '#2F5FD0'
                : '#8C877E'
          }
          lineWidth={ghost ? 2.0 : selected ? 2.25 : 1.0}
          transparent={ghost || !selected}
          opacity={ghost ? 0.88 : selected ? 1 : 0.38}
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

function subtractIntervals(
  start: number,
  end: number,
  blocked: Array<[number, number]>,
): Array<[number, number]> {
  if (end <= start) return [];
  const sorted = blocked
    .map(([a, b]): [number, number] => [Math.max(start, Math.min(a, b)), Math.min(end, Math.max(a, b))])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);

  const result: Array<[number, number]> = [];
  let cursor = start;
  for (const [bStart, bEnd] of sorted) {
    if (bStart > cursor + 20) {
      result.push([cursor, bStart]);
    }
    cursor = Math.max(cursor, bEnd);
  }
  if (end > cursor + 20) {
    result.push([cursor, end]);
  }
  return result;
}

function buildRoomBaseboardSegments(
  room: DetectedRoom,
  heightMm: number,
  walls: Wall[],
  openings: Opening[],
  columns: StructuralColumn[] = [],
): Array<{ cx: number; cy: number; cz: number; lenM: number; rotY: number }> {
  if (heightMm <= 0 || room.polygon.length < 3) return [];
  const segs: Array<{ cx: number; cy: number; cz: number; lenM: number; rotY: number }> = [];
  const hM = heightMm * MM_TO_M;
  const baseboardDepthMm = 14;

  const isEndpointAttached = (pt: { x: number; z: number }, selfId: string): boolean => {
    for (const other of walls) {
      if (other.id === selfId) continue;
      const oDx = other.end.x - other.start.x;
      const oDz = other.end.z - other.start.z;
      const oLenSq = oDx * oDx + oDz * oDz;
      if (oLenSq < 1) continue;
      const t = Math.max(
        0,
        Math.min(1, ((pt.x - other.start.x) * oDx + (pt.z - other.start.z) * oDz) / oLenSq),
      );
      const projX = other.start.x + t * oDx;
      const projZ = other.start.z + t * oDz;
      if (Math.hypot(pt.x - projX, pt.z - projZ) <= other.thicknessMm * 0.5 + 45) {
        return true;
      }
    }
    return false;
  };

  // 1. Unified wall-face baseboard solver (handles outer walls, shared inner walls,
  //    peninsula/divider tails like office->living, and both concave & convex corners)
  for (const w of walls) {
    if (w.baseboardEnabled === false) continue;
    const wDx = w.end.x - w.start.x;
    const wDz = w.end.z - w.start.z;
    const wLen = Math.hypot(wDx, wDz);
    if (wLen < 40) continue;

    const ux = wDx / wLen;
    const uz = wDz / wLen;
    const lnx = -uz;
    const lnz = ux;
    const rotY = -Math.atan2(wDz, wDx);
    const halfThick = w.thicknessMm * 0.5;
    const faceOffset = halfThick + baseboardDepthMm * 0.5 + 1;

    // Collect floor-level door/archway cutouts on this wall
    const openingBlocks: Array<[number, number]> = [];
    for (const op of openings) {
      if (op.wallId !== w.id || op.sillHeightMm >= heightMm) continue;
      openingBlocks.push([op.offsetAlongWallMm - 12, op.offsetAlongWallMm + op.widthMm + 12]);
    }

    for (const sideSign of [-1, 1] as const) {
      const snx = lnx * sideSign;
      const snz = lnz * sideSign;
      const blocked: Array<[number, number]> = [...openingBlocks];
      const splitPoints: number[] = [];
      let startExtent = 0;
      let endExtent = wLen;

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
          // Concave corner or T-junction on this face: trim flush to the intersecting wall's face
          blocked.push([uHit - halfProj, uHit + halfProj]);
        } else {
          // Convex outer corner or T-junction on opposite side:
          // - At wall ends, extend flush around the outer corner (no gap!)
          // - In the middle, add a split point so rooms on either side probe independently
          if (uHit <= halfThick + 40) {
            startExtent = Math.min(startExtent, uHit - halfProj - baseboardDepthMm);
          } else if (uHit >= wLen - halfThick - 40) {
            endExtent = Math.max(endExtent, uHit + halfProj + baseboardDepthMm);
          } else {
            splitPoints.push(uHit);
          }
        }
      }

      const baseIntervals = subtractIntervals(startExtent, endExtent, blocked);
      const sortedSplits = [...splitPoints].sort((a, b) => a - b);

      // Subdivide intervals at opposite-side T-junctions so each room segment probes cleanly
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

      for (const [segStart, segEnd] of finalIntervals) {
        const segLen = segEnd - segStart;
        if (segLen < 25) continue;
        const midT = (segStart + segEnd) * 0.5;
        const probeDist = halfThick + 45;
        const probePt = {
          x: w.start.x + ux * midT + snx * probeDist,
          z: w.start.z + uz * midT + snz * probeDist,
        };
        if (!isPointInRoom(probePt, room.polygon)) continue;

        const cx = w.start.x + ux * midT + snx * faceOffset;
        const cz = w.start.z + uz * midT + snz * faceOffset;
        segs.push({
          cx: cx * MM_TO_M,
          cy: hM * 0.5 + 0.002,
          cz: cz * MM_TO_M,
          lenM: segLen * MM_TO_M,
          rotY,
        });
      }
    }

    // Exposed free-standing / peninsula wall end caps
    const capLen = w.thicknessMm + baseboardDepthMm * 2;
    const capRotY = rotY + Math.PI * 0.5;
    if (!isEndpointAttached(w.start, w.id)) {
      const probePt = { x: w.start.x - ux * 45, z: w.start.z - uz * 45 };
      if (isPointInRoom(probePt, room.polygon)) {
        const capX = w.start.x - ux * (baseboardDepthMm * 0.5 + 1);
        const capZ = w.start.z - uz * (baseboardDepthMm * 0.5 + 1);
        segs.push({
          cx: capX * MM_TO_M,
          cy: hM * 0.5 + 0.002,
          cz: capZ * MM_TO_M,
          lenM: capLen * MM_TO_M,
          rotY: capRotY,
        });
      }
    }
    if (!isEndpointAttached(w.end, w.id)) {
      const probePt = { x: w.end.x + ux * 45, z: w.end.z + uz * 45 };
      if (isPointInRoom(probePt, room.polygon)) {
        const capX = w.end.x + ux * (baseboardDepthMm * 0.5 + 1);
        const capZ = w.end.z + uz * (baseboardDepthMm * 0.5 + 1);
        segs.push({
          cx: capX * MM_TO_M,
          cy: hM * 0.5 + 0.002,
          cz: capZ * MM_TO_M,
          lenM: capLen * MM_TO_M,
          rotY: capRotY,
        });
      }
    }
  }

  // 2. Structural pillars inside or bordering this room (wrap exposed interior faces)
  for (const col of columns) {
    if (col.baseboardEnabled === false) continue;
    const rad = ((col.rotationDeg ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const hw = col.widthMm * 0.5;
    const hd = col.depthMm * 0.5;

    const localToWorld = (lx: number, lz: number) => ({
      x: col.position.x + lx * cos + lz * sin,
      z: col.position.z - lx * sin + lz * cos,
    });

    const faces = [
      { lx: 0, lz: hd + baseboardDepthMm * 0.5 + 1, checkLz: hd + 35, lenMm: col.widthMm + baseboardDepthMm * 2, rotY: rad },
      { lx: 0, lz: -(hd + baseboardDepthMm * 0.5 + 1), checkLz: -(hd + 35), lenMm: col.widthMm + baseboardDepthMm * 2, rotY: rad },
      { lx: hw + baseboardDepthMm * 0.5 + 1, lz: 0, checkLx: hw + 35, lenMm: col.depthMm + baseboardDepthMm * 2, rotY: rad + Math.PI * 0.5 },
      { lx: -(hw + baseboardDepthMm * 0.5 + 1), lz: 0, checkLx: -(hw + 35), lenMm: col.depthMm + baseboardDepthMm * 2, rotY: rad + Math.PI * 0.5 },
    ];

    for (const face of faces) {
      const checkPt = localToWorld(face.checkLx ?? 0, face.checkLz ?? 0);
      if (!isPointInRoom(checkPt, room.polygon)) continue;
      const worldPt = localToWorld(face.lx, face.lz);
      segs.push({
        cx: worldPt.x * MM_TO_M,
        cy: hM * 0.5 + 0.002,
        cz: worldPt.z * MM_TO_M,
        lenM: face.lenMm * MM_TO_M,
        rotY: face.rotY,
      });
    }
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
            ? buildRoomBaseboardSegments(
                room,
                mats.baseboardHeightMm,
                floor.walls,
                floor.openings,
                floor.columns ?? [],
              )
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
                <boxGeometry args={[seg.lenM, mats.baseboardHeightMm * MM_TO_M, 0.014]} />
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
