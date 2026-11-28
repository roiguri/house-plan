import { useMemo, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { Grid } from '@react-three/drei';
import * as THREE from 'three';
import { computeFloorElevationsMm, getFloorPlacedItems } from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';
import { SceneCameraRig } from './SceneCameraRig';
import { BlueprintPlane } from './BlueprintPlane';
import { WallsMesh } from './WallsMesh';
import { OpeningsMesh } from './OpeningsMesh';
import { StairsMesh } from './StairsMesh';
import { PlacedItemsMesh } from './PlacedItemsMesh';
import { Phase4ArchitectureMesh } from './Phase4ArchitectureMesh';
import { CadOverlays3D } from './CadOverlays3D';
import { InteractionLayer } from './InteractionLayer';
import { ProjectionSync, SceneHtmlOverlay } from './SceneHtmlOverlay';

const MM_TO_M = 0.001;

export function StudioCanvas() {
  const project = useEditorStore((s) => s.project);
  const display = useEditorStore((s) => s.display);
  const setSelection = useEditorStore((s) => s.setSelection);
  const activeTool = useEditorStore((s) => s.activeTool);
  const calibrationActive = useEditorStore((s) => s.calibration.active);
  const placingCatalogItemId = useEditorStore((s) => s.placingCatalogItemId);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const sortedFloors = useMemo(() => {
    if (!project) return [];
    return [...project.floors].sort((a, b) => a.levelIndex - b.levelIndex);
  }, [project]);

  const elevations = useMemo(
    () => (project ? computeFloorElevationsMm(project.floors) : new Map<string, number>()),
    [project],
  );

  if (!project) return null;

  const activeFloor =
    sortedFloors.find((f) => f.id === project.activeFloorId) ?? sortedFloors[0]!;
  const activeIdx = sortedFloors.findIndex((f) => f.id === activeFloor.id);
  const floorBelow = activeIdx > 0 ? sortedFloors[activeIdx - 1]! : null;
  const activeFloorItems = getFloorPlacedItems(project, activeFloor.id);

  const activeElevationMm = elevations.get(activeFloor.id) ?? 0;
  const activeYM = activeElevationMm * MM_TO_M;
  const belowElevationMm = floorBelow ? elevations.get(floorBelow.id) ?? 0 : 0;

  const cursorStyle =
    calibrationActive || placingCatalogItemId || activeTool !== 'select'
      ? 'crosshair'
      : 'default';

  return (
    <div
      className="studio-stage-bg relative h-full w-full select-none"
      style={{ cursor: cursorStyle }}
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
        gl={{
          antialias: true,
          preserveDrawingBuffer: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.04,
        }}
        onPointerMissed={(e) => {
          const down = pointerDownPosRef.current;
          const dist = down ? Math.hypot(e.clientX - down.x, e.clientY - down.y) : 0;
          if (e.button === 0 && dist <= 5 && activeTool === 'select' && !calibrationActive) {
            setSelection(null);
          }
        }}
      >
        <color attach="background" args={['#F5F3EE']} />

        {/* Bright architectural studio daylight lighting */}
        <ambientLight intensity={0.85} color="#FFFDF9" />
        <hemisphereLight args={['#FFFFFF', '#E5DFD3', 0.65]} />
        <directionalLight
          position={[14, 24, 11]}
          intensity={1.35}
          color="#FFFBF4"
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-bias={-0.0004}
          shadow-camera-left={-20}
          shadow-camera-right={20}
          shadow-camera-top={20}
          shadow-camera-bottom={-20}
          shadow-camera-near={1}
          shadow-camera-far={70}
        />
        <directionalLight position={[-12, 14, -10]} intensity={0.35} color="#EDF2FA" />

        <SceneCameraRig />
        <ProjectionSync />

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
        {floorBelow && display.ghostFloorBelow && (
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

        {/* Active floor architectural maquette */}
        <WallsMesh
          floor={activeFloor}
          floorBelow={floorBelow}
          elevationMm={activeElevationMm}
        />
        <OpeningsMesh floor={activeFloor} elevationMm={activeElevationMm} />
        <StairsMesh floor={activeFloor} elevationMm={activeElevationMm} />
        <Phase4ArchitectureMesh floor={activeFloor} elevationMm={activeElevationMm} />
        <PlacedItemsMesh floor={activeFloor} elevationMm={activeElevationMm} />
        <CadOverlays3D
          floor={activeFloor}
          elevationMm={activeElevationMm}
          placedItems={activeFloorItems}
        />

        {/* CAD interaction hit plane, snap indicators, wall-end handles */}
        <InteractionLayer floor={activeFloor} elevationMm={activeElevationMm} />
      </Canvas>

      {/* Projected 2D DOM overlay for room labels, selected badges, and drawing callouts */}
      <SceneHtmlOverlay />
    </div>
  );
}
