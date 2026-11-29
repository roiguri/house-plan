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
  const n = room.polygon.length;

  // Determine polygon winding so inward normal points toward room interior
  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const a = room.polygon[i]!;
    const b = room.polygon[(i + 1) % n]!;
    signedArea += a.x * b.z - b.x * a.z;
  }
  const windingSign = signedArea >= 0 ? 1 : -1;
  const perimeterWallIds = new Set<string>();

  for (let i = 0; i < n; i++) {
    const a = room.polygon[i]!;
    const b = room.polygon[(i + 1) % n]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenMm = Math.hypot(dx, dz);
    if (lenMm < 80) continue;

    const ux = dx / lenMm;
    const uz = dz / lenMm;
    const nx = -uz * windingSign;
    const nz = ux * windingSign;
    const rotY = -Math.atan2(dz, dx);

    // Find walls collinear with this room centerline edge to get exact wall thickness & door cutouts
    let maxWallThicknessMm = 0;
    const blockedIntervals: Array<[number, number]> = [];

    for (const w of walls) {
      const wDx = w.end.x - w.start.x;
      const wDz = w.end.z - w.start.z;
      const wLen = Math.hypot(wDx, wDz);
      if (wLen < 1) continue;

      // Perpendicular distance from wall endpoints to edge line (a -> b)
      const distStart = Math.abs((w.start.x - a.x) * (-uz) + (w.start.z - a.z) * ux);
      const distEnd = Math.abs((w.end.x - a.x) * (-uz) + (w.end.z - a.z) * ux);
      if (distStart > 45 || distEnd > 45) continue;

      const t0 = (w.start.x - a.x) * ux + (w.start.z - a.z) * uz;
      const t1 = (w.end.x - a.x) * ux + (w.end.z - a.z) * uz;
      const overlap = Math.min(Math.max(t0, t1), lenMm) - Math.max(Math.min(t0, t1), 0);
      if (overlap < 60) continue;

      perimeterWallIds.add(w.id);
      maxWallThicknessMm = Math.max(maxWallThicknessMm, w.thicknessMm);

      // If this specific wall has baseboards explicitly disabled, block its span
      if (w.baseboardEnabled === false) {
        blockedIntervals.push([Math.min(t0, t1), Math.max(t0, t1)]);
        continue;
      }

      // Subtract floor-level openings (doors, archways) so baseboards stop at door jambs
      const wUx = wDx / wLen;
      const wUz = wDz / wLen;
      for (const op of openings) {
        if (op.wallId !== w.id || op.sillHeightMm >= heightMm) continue;
        const opStartX = w.start.x + wUx * op.offsetAlongWallMm;
        const opStartZ = w.start.z + wUz * op.offsetAlongWallMm;
        const opEndX = w.start.x + wUx * (op.offsetAlongWallMm + op.widthMm);
        const opEndZ = w.start.z + wUz * (op.offsetAlongWallMm + op.widthMm);

        const ot0 = (opStartX - a.x) * ux + (opStartZ - a.z) * uz;
        const ot1 = (opEndX - a.x) * ux + (opEndZ - a.z) * uz;
        const padMm = 12; // clear door casing jamb
        blockedIntervals.push([Math.min(ot0, ot1) - padMm, Math.max(ot0, ot1) + padMm]);
      }
    }

    const halfWallMm = (maxWallThicknessMm > 0 ? maxWallThicknessMm : 100) * 0.5;
    // Place baseboard flush against the interior wall face (center = halfWall + halfDepth + 1mm)
    const insetMm = halfWallMm + baseboardDepthMm * 0.5 + 1;
    // Trim ends inward so baseboards meet cleanly at room corners without poking into perpendicular walls
    const cornerTrimMm = halfWallMm;
    const intervals = subtractIntervals(cornerTrimMm, lenMm - cornerTrimMm, blockedIntervals);

    for (const [segStart, segEnd] of intervals) {
      const segLen = segEnd - segStart;
      if (segLen < 40) continue;
      const midT = (segStart + segEnd) * 0.5;
      const midX = a.x + ux * midT + nx * insetMm;
      const midZ = a.z + uz * midT + nz * insetMm;
      segs.push({
        cx: midX * MM_TO_M,
        cy: hM * 0.5 + 0.002,
        cz: midZ * MM_TO_M,
        lenM: segLen * MM_TO_M,
        rotY,
      });
    }
  }

  // 2. Free-standing / peninsula interior divider walls inside this room (both faces + free end caps)
  const isEndpointAttached = (pt: { x: number; z: number }, selfId: string): boolean => {
    for (const other of walls) {
      if (other.id === selfId) continue;
      const oDx = other.end.x - other.start.x;
      const oDz = other.end.z - other.start.z;
      const oLenSq = oDx * oDx + oDz * oDz;
      if (oLenSq < 1) continue;
      const t = Math.max(0, Math.min(1, ((pt.x - other.start.x) * oDx + (pt.z - other.start.z) * oDz) / oLenSq));
      const projX = other.start.x + t * oDx;
      const projZ = other.start.z + t * oDz;
      if (Math.hypot(pt.x - projX, pt.z - projZ) <= other.thicknessMm * 0.5 + 45) {
        return true;
      }
    }
    return false;
  };

  for (const w of walls) {
    if (perimeterWallIds.has(w.id) || w.baseboardEnabled === false) continue;
    const wDx = w.end.x - w.start.x;
    const wDz = w.end.z - w.start.z;
    const wLen = Math.hypot(wDx, wDz);
    if (wLen < 80) continue;

    const midPt = { x: (w.start.x + w.end.x) * 0.5, z: (w.start.z + w.end.z) * 0.5 };
    if (!isPointInRoom(midPt, room.polygon)) continue;

    const ux = wDx / wLen;
    const uz = wDz / wLen;
    const lnx = -uz;
    const lnz = ux;
    const rotY = -Math.atan2(wDz, wDx);
    const halfThick = w.thicknessMm * 0.5;
    const faceOffset = halfThick + baseboardDepthMm * 0.5 + 1;

    const blocked: Array<[number, number]> = [];
    for (const op of openings) {
      if (op.wallId !== w.id || op.sillHeightMm >= heightMm) continue;
      blocked.push([op.offsetAlongWallMm - 12, op.offsetAlongWallMm + op.widthMm + 12]);
    }
    const startAttached = isEndpointAttached(w.start, w.id);
    const endAttached = isEndpointAttached(w.end, w.id);
    const startTrim = startAttached ? halfThick : 0;
    const endTrim = endAttached ? halfThick : 0;
    const intervals = subtractIntervals(startTrim, wLen - endTrim, blocked);

    for (const sideSign of [-1, 1] as const) {
      for (const [segStart, segEnd] of intervals) {
        const segLen = segEnd - segStart;
        if (segLen < 40) continue;
        const midT = (segStart + segEnd) * 0.5;
        const cx = w.start.x + ux * midT + lnx * sideSign * faceOffset;
        const cz = w.start.z + uz * midT + lnz * sideSign * faceOffset;
        segs.push({
          cx: cx * MM_TO_M,
          cy: hM * 0.5 + 0.002,
          cz: cz * MM_TO_M,
          lenM: segLen * MM_TO_M,
          rotY,
        });
      }
    }

    // Exposed peninsula end-cap baseboards
    const capLen = w.thicknessMm + baseboardDepthMm * 2;
    const capRotY = rotY + Math.PI * 0.5;
    if (!startAttached) {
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
    if (!endAttached) {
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

  // 3. Structural pillars inside or bordering this room (wrap exposed interior faces)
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
      // +Z and -Z faces (span widthMm)
      { lx: 0, lz: hd + baseboardDepthMm * 0.5 + 1, checkLz: hd + 35, lenMm: col.widthMm + baseboardDepthMm * 2, rotY: rad },
      { lx: 0, lz: -(hd + baseboardDepthMm * 0.5 + 1), checkLz: -(hd + 35), lenMm: col.widthMm + baseboardDepthMm * 2, rotY: rad },
      // +X and -X faces (span depthMm)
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
