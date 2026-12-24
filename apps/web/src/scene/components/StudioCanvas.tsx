import { useMemo, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { Grid } from '@react-three/drei';
import * as THREE from 'three';
import { Check, Eye, Focus, RotateCw, X } from 'lucide-react';
import {
  computeFloorElevationsMm,
  detectRooms,
  filterFloorToRoom,
  getActiveVariant,
  isPlacedItemInRoom,
} from '@house-plan/shared';
import { getEffectiveFloorPlacedItems, useEditorStore } from '../../store/useEditorStore';
import { SceneCameraRig } from './SceneCameraRig';
import { BlueprintPlane } from './BlueprintPlane';
import { WallsMesh } from './WallsMesh';
import { OpeningsMesh } from './OpeningsMesh';
import { StairsMesh } from './StairsMesh';
import { PlacedItemsMesh } from './PlacedItemsMesh';
import { Phase4ArchitectureMesh } from './Phase4ArchitectureMesh';
import { CeilingsMesh, SectionCapsMesh, SectionClippingController } from './CeilingsMesh';
import { Phase4LightingAndMepMesh, PhysicalSunRig } from './Phase4LightingAndMepMesh';
import { CadOverlays3D } from './CadOverlays3D';
import { InteractionLayer } from './InteractionLayer';
import { WalkPegmanLayer } from './WalkPegmanLayer';
import { ProjectionSync, SceneHtmlOverlay } from './SceneHtmlOverlay';
import { HaFloorplanCapture } from './HaFloorplanCapture';
import { CoverFrameOverlay } from '../../components/CoverFrameOverlay';

const MM_TO_M = 0.001;

export function StudioCanvas() {
  const project = useEditorStore((s) => s.project);
  const display = useEditorStore((s) => s.display);
  const setSelection = useEditorStore((s) => s.setSelection);
  const focusedRoomId = useEditorStore((s) => s.focusedRoomId);
  const setFocusedRoomId = useEditorStore((s) => s.setFocusedRoomId);
  const activeTool = useEditorStore((s) => s.activeTool);
  const readOnlyMode = useEditorStore((s) => s.readOnlyMode);
  const calibrationActive = useEditorStore((s) => s.calibration.active);
  const placingCatalogItemId = useEditorStore((s) => s.placingCatalogItemId);
  const placingWalkPin = useEditorStore((s) => s.placingWalkPin);
  const setPlacingWalkPin = useEditorStore((s) => s.setPlacingWalkPin);
  const plannedChangePickMode = useEditorStore((s) => s.plannedChangePickMode);
  const cancelPickingPlannedChange = useEditorStore((s) => s.cancelPickingPlannedChange);
  const editingPlannedMove = useEditorStore((s) => s.editingPlannedMove);
  const updateEditingPlannedMove = useEditorStore((s) => s.updateEditingPlannedMove);
  const commitEditingPlannedMove = useEditorStore((s) => s.commitEditingPlannedMove);
  const cancelEditingPlannedMove = useEditorStore((s) => s.cancelEditingPlannedMove);
  const plannedChangePreviewItemId = useEditorStore((s) => s.plannedChangePreviewItemId);
  const setPlannedChangePreview = useEditorStore((s) => s.setPlannedChangePreview);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const sortedFloors = useMemo(() => {
    if (!project) return [];
    return [...project.floors].sort((a, b) => a.levelIndex - b.levelIndex);
  }, [project]);

  const elevations = useMemo(
    () => (project ? computeFloorElevationsMm(project.floors) : new Map<string, number>()),
    [project],
  );

  const activeFloor = useMemo(() => {
    if (!project || sortedFloors.length === 0) return null;
    return sortedFloors.find((f) => f.id === project.activeFloorId) ?? sortedFloors[0] ?? null;
  }, [project, sortedFloors]);

  const activeFloorItems = useMemo(
    () =>
      project && activeFloor
        ? getEffectiveFloorPlacedItems(project, activeFloor.id, plannedChangePreviewItemId)
        : [],
    [project, activeFloor, plannedChangePreviewItemId],
  );

  const previewItemName = useMemo(() => {
    if (!project || !plannedChangePreviewItemId) return null;
    return (
      getActiveVariant(project).items.find((i) => i.id === plannedChangePreviewItemId)?.name ??
      null
    );
  }, [project, plannedChangePreviewItemId]);

  const editingMoveItemName = useMemo(() => {
    if (!project || !editingPlannedMove) return null;
    return (
      getActiveVariant(project).items.find((i) => i.id === editingPlannedMove.movedItemId)?.name ??
      null
    );
  }, [project, editingPlannedMove]);

  const focusedRoom = useMemo(() => {
    if (!activeFloor || !focusedRoomId) return null;
    return (
      detectRooms(activeFloor.walls, activeFloor.roomOverrides).find(
        (r) => r.id === focusedRoomId,
      ) ?? null
    );
  }, [activeFloor, focusedRoomId]);

  const effectiveFloor = useMemo(() => {
    if (!activeFloor) return null;
    return focusedRoom ? filterFloorToRoom(activeFloor, focusedRoom) : activeFloor;
  }, [activeFloor, focusedRoom]);

  const effectiveItems = useMemo(
    () =>
      focusedRoom
        ? activeFloorItems.filter((item) => isPlacedItemInRoom(item, focusedRoom))
        : activeFloorItems,
    [activeFloorItems, focusedRoom],
  );

  if (!project || !activeFloor || !effectiveFloor) return null;

  const activeIdx = sortedFloors.findIndex((f) => f.id === activeFloor.id);
  const floorBelow = activeIdx > 0 ? sortedFloors[activeIdx - 1]! : null;

  const activeElevationMm = elevations.get(activeFloor.id) ?? 0;
  const activeYM = activeElevationMm * MM_TO_M;
  const belowElevationMm = floorBelow ? elevations.get(floorBelow.id) ?? 0 : 0;

  const cursorStyle = placingWalkPin
    ? placingWalkPin === 'drag'
      ? 'grabbing'
      : 'crosshair'
    : calibrationActive ||
        placingCatalogItemId ||
        plannedChangePickMode ||
        (activeTool !== 'select' && activeTool !== 'view')
      ? 'crosshair'
      : activeTool === 'view'
        ? 'grab'
        : 'default';

  return (
    <div
      data-studio-canvas="true"
      className="studio-stage-bg relative h-full w-full touch-none select-none"
      style={{ cursor: cursorStyle, touchAction: 'none' }}
      onPointerDown={(e) => {
        if (e.button === 0) {
          pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
        }
      }}
      onMouseDown={(e) => {
        if (e.button === 1) {
          // Suppress browser native autoscroll so middle-mouse-button pans smoothly.
          e.preventDefault();
        }
      }}
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        style={{ touchAction: 'none' }}
        gl={{
          antialias: true,
          preserveDrawingBuffer: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.04,
        }}
        onPointerMissed={(e) => {
          const down = pointerDownPosRef.current;
          const dist = down ? Math.hypot(e.clientX - down.x, e.clientY - down.y) : 0;
          if (
            e.button === 0 &&
            dist <= 5 &&
            activeTool === 'select' &&
            !calibrationActive &&
            !plannedChangePickMode &&
            !editingPlannedMove
          ) {
            setSelection(null);
          }
        }}
      >
        {/* Physical Sun/Sky & Environment Lighting Rig */}
        <PhysicalSunRig
          northAngleDeg={project.northAngleDeg}
          sunSettings={project.sunSettings}
        />

        <SceneCameraRig />
        <ProjectionSync />
        <HaFloorplanCapture activeFloor={activeFloor} activeElevationMm={activeElevationMm} />

        {/* Matte warm alabaster drafting plane at active floor elevation */}
        <mesh
          position={[0, activeYM - 0.005, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[160, 160]} />
          <meshStandardMaterial color="#ECE9E2" roughness={0.96} metalness={0.0} />
        </mesh>

        {display.showGrid && (
          <Grid
            position={[0, activeYM + 0.004, 0]}
            args={[80, 80]}
            cellSize={0.25}
            cellThickness={0.75}
            cellColor="#CFCAC0"
            sectionSize={1}
            sectionThickness={1.35}
            sectionColor="#A6A096"
            fadeDistance={55}
            fadeStrength={1}
            infiniteGrid
          />
        )}

        {/* Blueprint underlay */}
        {activeFloor.blueprint && (
          <BlueprintPlane blueprint={activeFloor.blueprint} elevationMm={activeElevationMm} />
        )}

        {/* Ghost floor below alignment + lower-level staircase climbing through slab cutout */}
        {floorBelow && display.ghostFloorBelow && !focusedRoom && (
          <group>
            <WallsMesh
              floor={floorBelow}
              floorBelow={null}
              elevationMm={belowElevationMm}
              ghost
            />
            <StairsMesh floor={floorBelow} elevationMm={belowElevationMm} readOnly />
            <PlacedItemsMesh floor={floorBelow} elevationMm={belowElevationMm} ghost />
          </group>
        )}

        {/* Active floor architectural maquette (scoped to focusedRoom when Room Focus Mode is active) */}
        <WallsMesh
          floor={effectiveFloor}
          floorBelow={focusedRoom ? null : floorBelow}
          elevationMm={activeElevationMm}
        />
        <OpeningsMesh floor={effectiveFloor} elevationMm={activeElevationMm} />
        <StairsMesh floor={effectiveFloor} elevationMm={activeElevationMm} />
        <Phase4ArchitectureMesh floor={effectiveFloor} elevationMm={activeElevationMm} />
        <CeilingsMesh floor={effectiveFloor} elevationMm={activeElevationMm} />
        {display.sectionHeightMm !== null && (
          <SectionCapsMesh
            floor={effectiveFloor}
            elevationMm={activeElevationMm}
            sectionHeightMm={display.sectionHeightMm}
          />
        )}
        <SectionClippingController
          planeYM={
            display.sectionHeightMm !== null
              ? (activeElevationMm + display.sectionHeightMm) * MM_TO_M
              : null
          }
        />
        <Phase4LightingAndMepMesh floor={effectiveFloor} elevationMm={activeElevationMm} />
        <PlacedItemsMesh
          floor={effectiveFloor}
          elevationMm={activeElevationMm}
          focusedRoom={focusedRoom}
        />
        <CadOverlays3D
          floor={effectiveFloor}
          elevationMm={activeElevationMm}
          placedItems={effectiveItems}
        />

        {/* CAD interaction hit plane, snap indicators, wall-end handles (measure also works in view mode) */}
        {(!readOnlyMode || activeTool === 'measure') && (
          <InteractionLayer floor={effectiveFloor} elevationMm={activeElevationMm} />
        )}

        {/* Draggable Pegman drop target & 3D standing preview */}
        <WalkPegmanLayer floor={effectiveFloor} elevationMm={activeElevationMm} />
      </Canvas>

      {/* Projected 2D DOM overlay for room labels, selected badges, and drawing callouts */}
      <SceneHtmlOverlay />

      {/* 16:10 Cover Framing Viewfinder Overlay */}
      <CoverFrameOverlay />

      {/* Planned-changes Pick Mode banner */}
      {plannedChangePickMode && (
        <div className="pointer-events-auto absolute top-16 left-1/2 z-30 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-full border border-[#2F5FD0]/40 bg-[#FFFFFF]/96 px-3.5 py-1.5 text-[12px] font-medium text-[#18181B] shadow-md backdrop-blur-xs md:top-3">
          <span>
            {plannedChangePickMode.kind === 'replaces'
              ? 'Click an owned item to replace'
              : 'Click an owned item that moves'}
          </span>
          <button
            type="button"
            onClick={() => cancelPickingPlannedChange()}
            className="ml-1 inline-flex items-center gap-1 rounded-full border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-0.5 text-[11px] font-semibold text-[#57534E] hover:bg-[#EFECE6]"
          >
            Cancel (Esc)
          </button>
        </div>
      )}

      {/* Planned-move ghost editing banner */}
      {editingPlannedMove && (
        <div className="pointer-events-auto absolute top-16 left-1/2 z-30 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#2F5FD0]/40 bg-[#FFFFFF]/96 px-3.5 py-1.5 text-[12px] font-medium text-[#18181B] shadow-md backdrop-blur-xs md:top-3 md:rounded-full">
          <span>
            Drag <strong className="font-semibold text-[#2F5FD0]">{editingMoveItemName ?? 'item'}</strong> ghost to planned spot
          </span>
          <button
            type="button"
            onClick={() =>
              updateEditingPlannedMove({ rotationDeg: editingPlannedMove.rotationDeg + 90 })
            }
            className="inline-flex items-center gap-1 rounded-full border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-0.5 text-[11px] font-semibold text-[#18181B] hover:bg-[#EFECE6]"
          >
            <RotateCw className="h-3 w-3" />
            90°
          </button>
          <button
            type="button"
            onClick={() => commitEditingPlannedMove()}
            className="inline-flex items-center gap-1 rounded-full bg-[#2F5FD0] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#254DB0]"
          >
            <Check className="h-3 w-3" />
            Done
          </button>
          <button
            type="button"
            onClick={() => cancelEditingPlannedMove()}
            className="inline-flex items-center gap-1 rounded-full border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-0.5 text-[11px] font-semibold text-[#57534E] hover:bg-[#EFECE6]"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Per-item Preview banner */}
      {plannedChangePreviewItemId && !editingPlannedMove && !plannedChangePickMode && (
        <div className="pointer-events-auto absolute top-16 left-1/2 z-30 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-full border border-[#1E7F5C]/40 bg-[#E7F5EE]/96 px-3.5 py-1.5 text-[12px] font-medium text-[#1E7F5C] shadow-md backdrop-blur-xs md:top-3">
          <Eye className="h-3.5 w-3.5" />
          <span>
            Previewing after buying <strong>{previewItemName ?? 'item'}</strong>
          </span>
          <button
            type="button"
            onClick={() => setPlannedChangePreview(null)}
            className="ml-1 inline-flex items-center gap-1 rounded-full border border-[#1E7F5C]/30 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1E7F5C] hover:bg-[#F7F6F3]"
          >
            Exit preview
          </button>
        </div>
      )}

      {/* Click-to-drop Pegman banner */}
      {placingWalkPin === 'click' && (
        <div className="pointer-events-auto absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#D97706]/40 bg-[#FFFBEB]/95 px-3.5 py-1.5 text-[12px] font-medium text-[#92400E] shadow-md backdrop-blur-xs">
          <span>Click any room to drop in &amp; walk</span>
          <button
            type="button"
            onClick={() => setPlacingWalkPin(null)}
            className="ml-1 inline-flex items-center gap-1 rounded-full border border-[#FCD34D] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
          >
            Cancel (Esc)
          </button>
        </div>
      )}

      {/* Active Room Focus Banner Pill */}
      {focusedRoom && (
        <div className="pointer-events-auto absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#2F5FD0]/35 bg-[#FFFFFF]/95 px-3 py-1.5 text-[12px] font-medium text-[#18181B] shadow-md backdrop-blur-xs">
          <Focus className="h-3.5 w-3.5 text-[#2F5FD0]" />
          <span>
            Editing Room: <strong className="font-semibold text-[#2F5FD0]">{focusedRoom.name}</strong>
          </span>
          <button
            type="button"
            onClick={() => setFocusedRoomId(null)}
            className="ml-1 inline-flex items-center gap-1 rounded-full border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-0.5 text-[11px] font-semibold text-[#18181B] hover:bg-[#EFECE6]"
          >
            Show Whole Floor
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}
