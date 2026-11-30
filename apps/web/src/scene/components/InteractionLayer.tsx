import { useEffect, useMemo, useRef, useState } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import {
  computeBaseboardInsetMm,
  createCeilingHeightResolver,
  constrainWallAngle,
  formatArea,
  formatLength,
  getFloorPlacedItems,
  parseLength,
  projectPointOntoSegment,
  snapPlacedItem,
  snapPoint2D,
  validateAndClampOpening,
  wallDirection,
  type Floor,
  type Opening,
  type Point2DMm,
  type Project,
  type Wall,
} from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';
import { worldToBlueprintPixel } from './BlueprintPlane';
import { publishLiveDrawBadge } from './SceneHtmlOverlay';

const MM_TO_M = 0.001;

function intersectRayWithSegment(
  origin: Point2DMm,
  dir: { x: number; z: number },
  a: Point2DMm,
  b: Point2DMm,
): Point2DMm | null {
  const sx = b.x - a.x;
  const sz = b.z - a.z;
  const det = -dir.x * sz + dir.z * sx;
  if (Math.abs(det) < 1e-6) return null;
  const rhsX = a.x - origin.x;
  const rhsZ = a.z - origin.z;
  const tRay = (-rhsX * sz + rhsZ * sx) / det;
  const uSeg = (dir.x * rhsZ - dir.z * rhsX) / det;
  if (tRay <= 0 || uSeg < 0 || uSeg > 1) return null;
  return {
    x: Math.round(origin.x + dir.x * tRay),
    z: Math.round(origin.z + dir.z * tRay),
  };
}

function resolveSnapForWallTool(
  rawMm: Point2DMm,
  walls: Wall[],
  gridStep: number,
  wallChainStart: Point2DMm | null,
  shiftHeld: boolean,
  excludeWallId?: string,
): ReturnType<typeof snapPoint2D> {
  const snapped = snapPoint2D(rawMm, walls, gridStep, undefined, excludeWallId);
  if (!wallChainStart || snapped.snappedTo === 'endpoint') {
    return snapped;
  }

  const dx = snapped.point.x - wallChainStart.x;
  const dz = snapped.point.z - wallChainStart.z;
  if (dx === 0 && dz === 0) {
    return snapped;
  }
  const deg = (Math.atan2(dz, dx) * 180) / Math.PI;
  const nearest90 = Math.round(deg / 90) * 90;

  // Preserve wall-to-wall contact when snapping near another wall centerline
  if (snapped.snappedTo === 'wall') {
    if (!shiftHeld && snapped.snappedWallId && Math.abs(deg - nearest90) <= 6) {
      const targetWall = walls.find((w) => w.id === snapped.snappedWallId);
      if (targetWall) {
        const rad = (nearest90 * Math.PI) / 180;
        const orthoHit = intersectRayWithSegment(
          wallChainStart,
          { x: Math.cos(rad), z: Math.sin(rad) },
          targetWall.start,
          targetWall.end,
        );
        if (orthoHit) {
          return { ...snapped, point: orthoHit };
        }
      }
    }
    return snapped;
  }

  if (shiftHeld) {
    return {
      ...snapped,
      point: constrainWallAngle(wallChainStart, snapped.point, 15),
    };
  }
  if (Math.abs(deg - nearest90) <= 4) {
    return {
      ...snapped,
      point: constrainWallAngle(wallChainStart, snapped.point, 90),
    };
  }
  return snapped;
}

interface InteractionLayerProps {
  floor: Floor;
  elevationMm: number;
}

export function InteractionLayer({ floor, elevationMm }: InteractionLayerProps) {
  const project = useEditorStore((s) => s.project);
  const activeTool = useEditorStore((s) => s.activeTool);
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);
  const display = useEditorStore((s) => s.display);
  const calibration = useEditorStore((s) => s.calibration);
  const wallChainStart = useEditorStore((s) => s.wallChainStart);
  const typedLengthBuffer = useEditorStore((s) => s.typedLengthBuffer);
  const placingCatalogItemId = useEditorStore((s) => s.placingCatalogItemId);
  const catalogItems = useEditorStore((s) => s.catalogItems);
  const stepStackSurfaceIndex = useEditorStore((s) => s.stepStackSurfaceIndex);
  const setActiveStackState = useEditorStore((s) => s.setActiveStackState);
  const placingRotationDeg = useEditorStore((s) => s.placingRotationDeg);
  const autoTracePreview = useEditorStore((s) => s.autoTracePreview);

  const setWallChainStart = useEditorStore((s) => s.setWallChainStart);
  const clearTypedLength = useEditorStore((s) => s.clearTypedLength);
  const addWall = useEditorStore((s) => s.addWall);
  const addRoomRectangle = useEditorStore((s) => s.addRoomRectangle);
  const addOpening = useEditorStore((s) => s.addOpening);
  const addStair = useEditorStore((s) => s.addStair);
  const addSlabCutout = useEditorStore((s) => s.addSlabCutout);
  const moveWallEndpoint = useEditorStore((s) => s.moveWallEndpoint);
  const pushUndoSnapshot = useEditorStore((s) => s.pushUndoSnapshot);
  const setDraggingHandle = useEditorStore((s) => s.setDraggingHandle);
  const recordCalibrationPixelPoint = useEditorStore((s) => s.recordCalibrationPixelPoint);
  const placeCatalogItem = useEditorStore((s) => s.placeCatalogItem);
  const setPlacingPreview = useEditorStore((s) => s.setPlacingPreview);
  const setActiveSnapGuides = useEditorStore((s) => s.setActiveSnapGuides);
  const recordMeasurePoint = useEditorStore((s) => s.recordMeasurePoint);
  const setMeasureHover = useEditorStore((s) => s.setMeasureHover);

  const floorItems = useMemo(
    () => (project ? getFloorPlacedItems(project, floor.id) : []),
    [project, floor.id],
  );

  const [hoverSnap, setHoverSnap] = useState<ReturnType<typeof snapPoint2D> | null>(null);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [roomDragStart, setRoomDragStart] = useState<Point2DMm | null>(null);
  const [openingPreview, setOpeningPreview] = useState<{
    wall: Wall;
    offsetMm: number;
    widthMm: number;
    valid: boolean;
  } | null>(null);

  const dragEndpointRef = useRef<{
    wallId: string;
    endpoint: 'start' | 'end';
    preDragProject: Project;
  } | null>(null);

  const gridStep = display.gridSnapEnabled ? display.gridStepMm : 0;
  const ceilingAt = useMemo(() => createCeilingHeightResolver(floor), [floor]);
  const yM = elevationMm * MM_TO_M;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(true);
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const s = useEditorStore.getState();
      if ((s.isDraggingHandle || s.placingCatalogItemId) && s.activeStackOptions.length > 1) {
        if (e.key === '[' || e.key === 'PageDown') {
          e.preventDefault();
          stepStackSurfaceIndex(1);
        } else if (e.key === ']' || e.key === 'PageUp') {
          e.preventDefault();
          stepStackSurfaceIndex(-1);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(false);
    };
    const onPointerUp = () => {
      if (dragEndpointRef.current) {
        dragEndpointRef.current = null;
        setDraggingHandle(false);
        setHoverSnap(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerup', onPointerUp);
      setDraggingHandle(false);
    };
  }, [setDraggingHandle, stepStackSurfaceIndex]);

  // Type-while-drawing Enter key handler for exact numeric wall placement
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeTool !== 'wall' || !wallChainStart || !project) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'Enter' && typedLengthBuffer.trim().length > 0) {
        const parsedMm = parseLength(typedLengthBuffer, project.unitSystem);
        if (parsedMm && parsedMm >= 100) {
          e.preventDefault();
          const targetPt = hoverSnap?.point ?? {
            x: wallChainStart.x + 1000,
            z: wallChainStart.z,
          };
          const dx = targetPt.x - wallChainStart.x;
          const dz = targetPt.z - wallChainStart.z;
          const len = Math.hypot(dx, dz);
          const dirX = len > 1 ? dx / len : 1;
          const dirZ = len > 1 ? dz / len : 0;
          // Snap angle to nearest 15° when direction is nearly cardinal for clean orthographic typing
          const angleDeg = (Math.atan2(dirZ, dirX) * 180) / Math.PI;
          const cardSnapped =
            Math.abs(angleDeg % 90) <= 6 || Math.abs(Math.abs(angleDeg % 90) - 90) <= 6
              ? Math.round(angleDeg / 90) * 90
              : angleDeg;
          const rad = (cardSnapped * Math.PI) / 180;
          const endPt: Point2DMm = {
            x: Math.round(wallChainStart.x + Math.cos(rad) * parsedMm),
            z: Math.round(wallChainStart.z + Math.sin(rad) * parsedMm),
          };
          const created = addWall(wallChainStart, endPt);
          clearTypedLength();
          if (created) {
            setWallChainStart(created.end);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTool, wallChainStart, typedLengthBuffer, project, hoverSnap, addWall, clearTypedLength, setWallChainStart]);

  const computeSnappedFromEvent = (e: ThreeEvent<PointerEvent>, applyWallAngle: boolean) => {
    const rawMm = {
      x: Math.round(e.point.x / MM_TO_M),
      z: Math.round(e.point.z / MM_TO_M),
    };
    return resolveSnapForWallTool(
      rawMm,
      floor.walls,
      gridStep,
      applyWallAngle ? wallChainStart : null,
      shiftHeld,
      dragEndpointRef.current?.wallId,
    );
  };

  const findNearestOpeningTarget = (ptMm: Point2DMm, kind: 'door' | 'window') => {
    let bestWall: Wall | null = null;
    let bestAlongMm = 0;
    let bestPerp = 650; // mm snap range from wall centerline
    for (const w of floor.walls) {
      const proj = projectPointOntoSegment(ptMm, w.start, w.end);
      if (proj.perpDistMm < bestPerp) {
        bestPerp = proj.perpDistMm;
        bestWall = w;
        bestAlongMm = proj.alongMm;
      }
    }
    if (!bestWall) return null;

    const defaultW = kind === 'door' ? 900 : 1400;
    const candidate: Opening = {
      id: 'preview',
      wallId: bestWall.id,
      kind,
      offsetAlongWallMm: Math.max(0, Math.round(bestAlongMm - defaultW / 2)),
      widthMm: defaultW,
      heightMm: kind === 'door' ? 2100 : 1200,
      sillHeightMm: kind === 'door' ? 0 : 900,
      hingeSide: 'left',
      swingDirection: 'inward',
      swingAngleDeg: kind === 'door' ? 90 : 0,
    };
    const siblings = floor.openings.filter((o) => o.wallId === bestWall!.id);
    const check = validateAndClampOpening(candidate, bestWall, siblings);
    return {
      wall: bestWall,
      offsetMm: check.opening.offsetAlongWallMm,
      widthMm: check.opening.widthMm,
      valid: check.valid,
    };
  };

  const handlePlanePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (dragEndpointRef.current) {
      e.stopPropagation();
      const snapped = computeSnappedFromEvent(e, false);
      setHoverSnap(snapped);
      moveWallEndpoint(
        dragEndpointRef.current.wallId,
        dragEndpointRef.current.endpoint,
        snapped.point,
        false,
      );
      return;
    }

    if (calibration.active) {
      return;
    }

    if (placingCatalogItemId) {
      const catItem = catalogItems.find((c) => c.id === placingCatalogItemId);
      if (catItem) {
        const rawMm = { x: Math.round(e.point.x / MM_TO_M), z: Math.round(e.point.z / MM_TO_M) };
        const stackIdx = useEditorStore.getState().activeStackSurfaceIndex;
        const snapped = snapPlacedItem(
          {
            position: rawMm,
            elevationMm: catItem.defaultElevationMm,
            rotationDeg: placingRotationDeg,
            widthMm: catItem.widthMm,
            depthMm: catItem.depthMm,
            heightMm: catItem.heightMm,
            hangBelowMm: catItem.hangBelowMm,
            mountType: catItem.mountType,
          },
          floor.walls,
          floorItems,
          {
            gridStepMm: gridStep,
            freeMove: shiftHeld,
            ceilingHeightMm: floor.ceilingHeightMm,
            baseboardDepthMm: computeBaseboardInsetMm(floor, rawMm, catItem.defaultElevationMm),
            columns: floor.columns,
            stackSurfaceIndex: stackIdx,
            resolveCeilingHeightMm: ceilingAt,
          },
        );
        if (snapped.snappedTo === 'stack' && snapped.stackOptions && snapped.stackOptions.length > 0) {
          setActiveStackState({
            hostId: snapped.hostItemId ?? null,
            selectedSurfaceId: snapped.hostSurfaceId ?? null,
            options: snapped.stackOptions,
          });
        } else {
          setActiveStackState(null);
        }
        setPlacingPreview({
          position: snapped.position,
          elevationMm: snapped.elevationMm,
          rotationDeg: snapped.rotationDeg,
          snapLabel: snapped.snapLabel,
        });
        setActiveSnapGuides(snapped.guides);
        if (snapped.snapLabel) {
          publishLiveDrawBadge({
            worldPos: [
              snapped.position.x * MM_TO_M,
              (elevationMm + snapped.elevationMm - (catItem.hangBelowMm ?? 0) + catItem.heightMm + 160) * MM_TO_M,
              snapped.position.z * MM_TO_M,
            ],
            text: snapped.snapLabel,
            accentText: snapped.snapLabel,
          });
        } else {
          publishLiveDrawBadge(null);
        }
      }
      setHoverSnap(null);
      setOpeningPreview(null);
      return;
    }

    if (activeTool === 'measure') {
      const snapped = computeSnappedFromEvent(e, false);
      setHoverSnap(snapped);
      setMeasureHover({ x: snapped.point.x, y: 0, z: snapped.point.z });
      setOpeningPreview(null);
      return;
    }

    if (activeTool === 'wall' || activeTool === 'room' || activeTool === 'stair' || activeTool === 'cutout') {
      const snapped = computeSnappedFromEvent(e, activeTool === 'wall');
      setHoverSnap(snapped);
      setOpeningPreview(null);
    } else if (activeTool === 'door' || activeTool === 'window') {
      const rawMm = { x: Math.round(e.point.x / MM_TO_M), z: Math.round(e.point.z / MM_TO_M) };
      setOpeningPreview(findNearestOpeningTarget(rawMm, activeTool));
      setHoverSnap(null);
    } else {
      setHoverSnap(null);
      setOpeningPreview(null);
    }
  };

  const handlePlanePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;

    if (calibration.active && floor.blueprint) {
      e.stopPropagation();
      const px = worldToBlueprintPixel({ x: e.point.x, z: e.point.z }, floor.blueprint);
      if (px) {
        recordCalibrationPixelPoint(px);
      }
      return;
    }

    if (activeTool === 'room') {
      e.stopPropagation();
      const snapped = computeSnappedFromEvent(e, false);
      setRoomDragStart(snapped.point);
      setHoverSnap(snapped);
    }
  };

  const handlePlanePointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;

    if (dragEndpointRef.current) {
      e.stopPropagation();
      dragEndpointRef.current = null;
      setDraggingHandle(false);
      setHoverSnap(null);
      return;
    }

    if (activeTool === 'room' && roomDragStart) {
      e.stopPropagation();
      const endSnap = computeSnappedFromEvent(e, false);
      addRoomRectangle(roomDragStart, endSnap.point, 'exterior');
      setRoomDragStart(null);
    }
  };

  const handlePlaneClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.button !== 0) return;
    if (calibration.active) return;

    if (placingCatalogItemId) {
      e.stopPropagation();
      const catItem = catalogItems.find((c) => c.id === placingCatalogItemId);
      if (catItem) {
        const rawMm = { x: Math.round(e.point.x / MM_TO_M), z: Math.round(e.point.z / MM_TO_M) };
        const stackIdx = useEditorStore.getState().activeStackSurfaceIndex;
        const snapped = snapPlacedItem(
          {
            position: rawMm,
            elevationMm: catItem.defaultElevationMm,
            rotationDeg: placingRotationDeg,
            widthMm: catItem.widthMm,
            depthMm: catItem.depthMm,
            heightMm: catItem.heightMm,
            hangBelowMm: catItem.hangBelowMm,
            mountType: catItem.mountType,
          },
          floor.walls,
          floorItems,
          {
            gridStepMm: gridStep,
            freeMove: shiftHeld,
            ceilingHeightMm: floor.ceilingHeightMm,
            baseboardDepthMm: computeBaseboardInsetMm(floor, rawMm, catItem.defaultElevationMm),
            columns: floor.columns,
            stackSurfaceIndex: stackIdx,
            resolveCeilingHeightMm: ceilingAt,
          },
        );
        placeCatalogItem(placingCatalogItemId, snapped.position, {
          elevationMm: snapped.elevationMm,
          rotationDeg: snapped.rotationDeg,
          hostItemId: snapped.hostItemId,
          hostSurfaceId: snapped.hostSurfaceId,
        });
        publishLiveDrawBadge(null);
      }
      return;
    }

    if (activeTool === 'measure') {
      e.stopPropagation();
      const rawMm = { x: Math.round(e.point.x / MM_TO_M), z: Math.round(e.point.z / MM_TO_M) };
      const snapped = snapPoint2D(rawMm, floor.walls, gridStep);
      recordMeasurePoint({ x: snapped.point.x, y: 0, z: snapped.point.z });
      return;
    }

    if (activeTool === 'select') {
      if (e.delta > 5) return;
      setSelection(null);
      return;
    }

    if (activeTool === 'wall') {
      e.stopPropagation();
      const rawMm = { x: Math.round(e.point.x / MM_TO_M), z: Math.round(e.point.z / MM_TO_M) };
      const pt = resolveSnapForWallTool(
        rawMm,
        floor.walls,
        gridStep,
        wallChainStart,
        shiftHeld,
      ).point;
      if (!wallChainStart) {
        setWallChainStart(pt);
        return;
      }
      const created = addWall(wallChainStart, pt);
      if (created) {
        setWallChainStart(created.end);
      }
      return;
    }

    if (activeTool === 'door' || activeTool === 'window') {
      e.stopPropagation();
      const rawMm = { x: Math.round(e.point.x / MM_TO_M), z: Math.round(e.point.z / MM_TO_M) };
      const target = findNearestOpeningTarget(rawMm, activeTool);
      if (target) {
        addOpening(target.wall.id, target.offsetMm + target.widthMm * 0.5, activeTool);
      }
      return;
    }

    if (activeTool === 'stair') {
      e.stopPropagation();
      const rawMm = { x: Math.round(e.point.x / MM_TO_M), z: Math.round(e.point.z / MM_TO_M) };
      const pt = snapPoint2D(rawMm, floor.walls, gridStep).point;
      addStair(pt, 0);
      return;
    }

    if (activeTool === 'cutout') {
      e.stopPropagation();
      const rawMm = { x: Math.round(e.point.x / MM_TO_M), z: Math.round(e.point.z / MM_TO_M) };
      const pt = snapPoint2D(rawMm, floor.walls, gridStep).point;
      addSlabCutout(pt);
    }
  };

  const selectedWall = useMemo(
    () =>
      selection?.kind === 'wall'
        ? floor.walls.find((w) => w.id === selection.id) ?? null
        : null,
    [selection, floor.walls],
  );

  const unitSystem = project?.unitSystem ?? 'cm';

  // Live wall draw geometry preview
  const wallPreview = useMemo(() => {
    if (activeTool !== 'wall' || !wallChainStart || !hoverSnap) return null;
    const dx = hoverSnap.point.x - wallChainStart.x;
    const dz = hoverSnap.point.z - wallChainStart.z;
    const lenMm = Math.round(Math.hypot(dx, dz));
    const angleDeg = Math.round((Math.atan2(dz, dx) * 180) / Math.PI);
    return { lenMm, angleDeg, endPt: hoverSnap.point };
  }, [activeTool, wallChainStart, hoverSnap]);

  useEffect(() => {
    const snapTag = hoverSnap
      ? hoverSnap.snappedTo === 'endpoint'
        ? 'Endpoint'
        : hoverSnap.snappedTo === 'wall'
          ? 'Wall'
          : hoverSnap.snappedTo === 'grid' && gridStep > 0
            ? `Grid ${gridStep / 10} cm`
            : ''
      : '';

    if (wallPreview && wallChainStart && wallPreview.lenMm >= 100) {
      publishLiveDrawBadge({
        worldPos: [
          ((wallChainStart.x + wallPreview.endPt.x) * 0.5) * MM_TO_M,
          yM + 0.35,
          ((wallChainStart.z + wallPreview.endPt.z) * 0.5) * MM_TO_M,
        ],
        text: `${formatLength(wallPreview.lenMm, unitSystem)} · ${wallPreview.angleDeg}°${snapTag ? ` · ${snapTag}` : ''}`,
        accentText: typedLengthBuffer.length > 0 ? `Length: ${typedLengthBuffer} ↵` : undefined,
      });
      return () => publishLiveDrawBadge(null);
    }

    if (activeTool === 'room' && roomDragStart && hoverSnap) {
      const x1 = Math.min(roomDragStart.x, hoverSnap.point.x);
      const x2 = Math.max(roomDragStart.x, hoverSnap.point.x);
      const z1 = Math.min(roomDragStart.z, hoverSnap.point.z);
      const z2 = Math.max(roomDragStart.z, hoverSnap.point.z);
      const wMm = x2 - x1;
      const dMm = z2 - z1;
      if (wMm >= 200 && dMm >= 200) {
        publishLiveDrawBadge({
          worldPos: [((x1 + x2) * 0.5) * MM_TO_M, yM + 0.35, ((z1 + z2) * 0.5) * MM_TO_M],
          text: `${formatLength(wMm, unitSystem)} × ${formatLength(dMm, unitSystem)} · ${formatArea(wMm * dMm, unitSystem)}`,
        });
        return () => publishLiveDrawBadge(null);
      }
    }

    if (hoverSnap && snapTag && (activeTool === 'wall' || activeTool === 'room' || activeTool === 'stair' || activeTool === 'cutout')) {
      publishLiveDrawBadge({
        worldPos: [hoverSnap.point.x * MM_TO_M, yM + 0.28, hoverSnap.point.z * MM_TO_M],
        text: snapTag,
      });
      return () => publishLiveDrawBadge(null);
    }

    publishLiveDrawBadge(null);
    return undefined;
  }, [wallPreview, wallChainStart, activeTool, roomDragStart, hoverSnap, gridStep, typedLengthBuffer, unitSystem, yM]);

  return (
    <group>
      {/* Full-plane drafting catcher at active floor elevation */}
      <mesh
        position={[0, yM + 0.001, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={handlePlanePointerMove}
        onPointerDown={handlePlanePointerDown}
        onPointerUp={handlePlanePointerUp}
        onClick={handlePlaneClick}
        onDoubleClick={() => {
          if (activeTool === 'wall') {
            setWallChainStart(null);
          }
        }}
      >
        <planeGeometry args={[120, 120]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Endpoint drag handles when an unlocked wall is selected in Select tool */}
      {activeTool === 'select' && selectedWall && !selectedWall.locked && (
        <group>
          {(['start', 'end'] as const).map((endpoint) => {
            const pt = selectedWall[endpoint];
            return (
              <mesh
                key={endpoint}
                position={[pt.x * MM_TO_M, yM + selectedWall.heightMm * MM_TO_M + 0.04, pt.z * MM_TO_M]}
                onPointerOver={() => {
                  if (!dragEndpointRef.current) setDraggingHandle(true);
                }}
                onPointerOut={() => {
                  if (!dragEndpointRef.current) setDraggingHandle(false);
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0 || !project) return;
                  e.stopPropagation();
                  setDraggingHandle(true);
                  pushUndoSnapshot(project);
                  dragEndpointRef.current = {
                    wallId: selectedWall.id,
                    endpoint,
                    preDragProject: project,
                  };
                }}
              >
                <sphereGeometry args={[0.16, 16, 16]} />
                <meshBasicMaterial color="#2F5FD0" />
              </mesh>
            );
          })}
        </group>
      )}

      {/* High-visibility CAD snap ring + alignment crosshairs */}
      {hoverSnap && (
        <group position={[hoverSnap.point.x * MM_TO_M, yM + 0.015, hoverSnap.point.z * MM_TO_M]}>
          {(() => {
            const snapColor =
              hoverSnap.snappedTo === 'endpoint'
                ? '#1E7F5C'
                : hoverSnap.snappedTo === 'wall'
                  ? '#2F5FD0'
                  : '#57534E';
            return (
              <>
                <Line
                  points={[
                    [-1.2, 0, 0],
                    [1.2, 0, 0],
                  ]}
                  color={snapColor}
                  lineWidth={1.1}
                  transparent
                  opacity={0.55}
                />
                <Line
                  points={[
                    [0, 0, -1.2],
                    [0, 0, 1.2],
                  ]}
                  color={snapColor}
                  lineWidth={1.1}
                  transparent
                  opacity={0.55}
                />
                <mesh rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[0.09, 0.16, 24]} />
                  <meshBasicMaterial color={snapColor} />
                </mesh>
                {hoverSnap.snappedTo === 'endpoint' && (
                  <mesh rotation={[-Math.PI / 2, 0, 0]}>
                    <circleGeometry args={[0.05, 16]} />
                    <meshBasicMaterial color="#1E7F5C" />
                  </mesh>
                )}
              </>
            );
          })()}
        </group>
      )}

      {/* Wall chain preview */}
      {wallPreview && wallChainStart && (
        <Line
          points={[
            [wallChainStart.x * MM_TO_M, yM + 0.03, wallChainStart.z * MM_TO_M],
            [wallPreview.endPt.x * MM_TO_M, yM + 0.03, wallPreview.endPt.z * MM_TO_M],
          ]}
          color="#2F5FD0"
          lineWidth={3}
        />
      )}

      {/* Room drag preview */}
      {activeTool === 'room' && roomDragStart && hoverSnap && (
        <group>
          {(() => {
            const x1 = Math.min(roomDragStart.x, hoverSnap.point.x);
            const x2 = Math.max(roomDragStart.x, hoverSnap.point.x);
            const z1 = Math.min(roomDragStart.z, hoverSnap.point.z);
            const z2 = Math.max(roomDragStart.z, hoverSnap.point.z);
            const pts: [number, number, number][] = [
              [x1 * MM_TO_M, yM + 0.03, z1 * MM_TO_M],
              [x2 * MM_TO_M, yM + 0.03, z1 * MM_TO_M],
              [x2 * MM_TO_M, yM + 0.03, z2 * MM_TO_M],
              [x1 * MM_TO_M, yM + 0.03, z2 * MM_TO_M],
              [x1 * MM_TO_M, yM + 0.03, z1 * MM_TO_M],
            ];
            return <Line points={pts} color="#2F5FD0" lineWidth={2.5} />;
          })()}
        </group>
      )}

      {/* Opening hover preview on nearest wall */}
      {openingPreview && (
        (() => {
          const dir = wallDirection(openingPreview.wall);
          const midMm = openingPreview.offsetMm + openingPreview.widthMm * 0.5;
          const cx = (openingPreview.wall.start.x + dir.x * midMm) * MM_TO_M;
          const cz = (openingPreview.wall.start.z + dir.z * midMm) * MM_TO_M;
          const rotY = -Math.atan2(dir.z, dir.x);
          const color = openingPreview.valid ? '#1E7F5C' : '#C83232';
          return (
            <mesh
              position={[cx, yM + 1.05, cz]}
              rotation={[0, rotY, 0]}
            >
              <boxGeometry
                args={[
                  openingPreview.widthMm * MM_TO_M,
                  2.05,
                  (openingPreview.wall.thicknessMm + 60) * MM_TO_M,
                ]}
              />
              <meshBasicMaterial color={color} transparent opacity={0.35} depthWrite={false} />
            </mesh>
          );
        })()
      )}

      {/* Auto-Trace Draft Walls Preview */}
      {autoTracePreview && (
        <group>
          {autoTracePreview.draft.walls.map((w) => (
            <Line
              key={w.id}
              points={[
                [w.start.x * MM_TO_M, yM + 0.04, w.start.z * MM_TO_M],
                [w.end.x * MM_TO_M, yM + 0.04, w.end.z * MM_TO_M],
              ]}
              color="#1E7F5C"
              lineWidth={3}
            />
          ))}
        </group>
      )}

      {/* Stair or Cutout hover placement ghost */}
      {(activeTool === 'stair' || activeTool === 'cutout') && hoverSnap && (
        <mesh
          position={[hoverSnap.point.x * MM_TO_M, yM + 0.04, hoverSnap.point.z * MM_TO_M]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[activeTool === 'stair' ? 1.0 : 1.2, activeTool === 'stair' ? 4.2 : 2.8]} />
          <meshBasicMaterial
            color={activeTool === 'stair' ? '#1E7F5C' : '#B45309'}
            transparent
            opacity={0.28}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}
