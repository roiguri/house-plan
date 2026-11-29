import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import {
  wallDirection,
  type Floor,
  type Opening,
  type Wall,
} from '@house-plan/shared';
import { activeOrbitTargetM, isWallForegroundOccluder } from '../wallOcclusion';
import { useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;

interface SingleOpeningProps {
  opening: Opening;
  wall: Wall;
  selected: boolean;
  showSwings: boolean;
  onSelect: () => void;
}

function SingleOpeningMesh({
  opening,
  wall,
  selected,
  showSwings,
  onSelect,
}: SingleOpeningProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const readOnlyMode = useEditorStore((s) => s.readOnlyMode);
  const updateOpening = useEditorStore((s) => s.updateOpening);
  const dir = useMemo(() => wallDirection(wall), [wall]);

  const centerAlongMm = opening.offsetAlongWallMm + opening.widthMm * 0.5;
  const cxM = (wall.start.x + dir.x * centerAlongMm) * MM_TO_M;
  const czM = (wall.start.z + dir.z * centerAlongMm) * MM_TO_M;
  const sillM = opening.sillHeightMm * MM_TO_M;
  const heightM = opening.heightMm * MM_TO_M;
  const widthM = opening.widthMm * MM_TO_M;
  const thicknessM = wall.thicknessMm * MM_TO_M;

  // Rotation around +Y mapping local +X to wall.dir and local +Z to -leftNormal (interior of CW perimeter)
  const rotY = -Math.atan2(dir.z, dir.x);

  const frameThickness = 0.045;
  const frameDepth = thicknessM + 0.016;

  // inward swings toward +Z local (-leftNormal); outward swings toward -Z local
  const doorStyle = opening.doorStyle ?? 'single';
  const swingSideSign = opening.swingDirection === 'inward' ? 1 : -1;
  const hingeX = opening.hingeSide === 'left' ? -widthM * 0.5 + 0.02 : widthM * 0.5 - 0.02;
  const leftHingeX = -widthM * 0.5 + 0.02;
  const rightHingeX = widthM * 0.5 - 0.02;
  const hingeZ = swingSideSign * (thicknessM * 0.5);
  const leafSpan = Math.max(0.2, widthM - 0.04);
  const halfLeafSpan = Math.max(0.16, (widthM - 0.048) * 0.5);
  const swingRad = (Math.min(180, Math.max(5, opening.swingAngleDeg)) * Math.PI) / 180;

  // Three.js rotation.y maps local (+1, 0) -> (+cos a, -sin a):
  // +Z side needs -sin(a) > 0 (negative angle); -Z side needs -sin(a) < 0 (positive angle).
  const closedPivotRotY = opening.hingeSide === 'left' ? 0 : Math.PI;
  const openPivotRotY =
    opening.hingeSide === 'left'
      ? swingSideSign > 0
        ? -swingRad
        : swingRad
      : swingSideSign > 0
        ? Math.PI + swingRad
        : Math.PI - swingRad;
  const isDoorOpen = opening.isOpen !== false;
  const targetDoorPivotRotY = isDoorOpen ? openPivotRotY : closedPivotRotY;

  const targetLeftDoubleRotY = isDoorOpen ? (swingSideSign > 0 ? -swingRad : swingRad) : 0;
  const targetRightDoubleRotY = isDoorOpen
    ? swingSideSign > 0
      ? Math.PI + swingRad
      : Math.PI - swingRad
    : Math.PI;

  const slidingPanelW = Math.max(0.2, widthM * 0.51);
  const targetSlideX = isDoorOpen ? widthM * 0.21 : -widthM * 0.235;

  const arcPoints = useMemo<[number, number, number][]>(() => {
    if (opening.kind !== 'door' || !showSwings || doorStyle === 'sliding') return [];
    if (doorStyle === 'double') {
      const pts: [number, number, number][] = [[leftHingeX, 0.012, hingeZ]];
      const endL = swingSideSign > 0 ? -swingRad : swingRad;
      for (let i = 0; i <= 14; i++) {
        const a = (endL * i) / 14;
        pts.push([leftHingeX + Math.cos(a) * halfLeafSpan, 0.012, hingeZ - Math.sin(a) * halfLeafSpan]);
      }
      pts.push([leftHingeX, 0.012, hingeZ]);
      return pts;
    }
    const pts: [number, number, number][] = [[hingeX, 0.012, hingeZ]];
    const startA = closedPivotRotY;
    const endA = openPivotRotY;

    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = startA + (endA - startA) * t;
      pts.push([hingeX + Math.cos(a) * leafSpan, 0.012, hingeZ - Math.sin(a) * leafSpan]);
    }
    pts.push([hingeX, 0.012, hingeZ]);
    return pts;
  }, [
    opening.kind,
    showSwings,
    doorStyle,
    hingeX,
    leftHingeX,
    hingeZ,
    leafSpan,
    halfLeafSpan,
    swingSideSign,
    swingRad,
    closedPivotRotY,
    openPivotRotY,
  ]);

  const rightDoubleArcPoints = useMemo<[number, number, number][]>(() => {
    if (opening.kind !== 'door' || !showSwings || doorStyle !== 'double') return [];
    const pts: [number, number, number][] = [[rightHingeX, 0.012, hingeZ]];
    const startR = Math.PI;
    const endR = swingSideSign > 0 ? Math.PI + swingRad : Math.PI - swingRad;
    for (let i = 0; i <= 14; i++) {
      const a = startR + ((endR - startR) * i) / 14;
      pts.push([rightHingeX + Math.cos(a) * halfLeafSpan, 0.012, hingeZ - Math.sin(a) * halfLeafSpan]);
    }
    pts.push([rightHingeX, 0.012, hingeZ]);
    return pts;
  }, [opening.kind, showSwings, doorStyle, rightHingeX, hingeZ, halfLeafSpan, swingSideSign, swingRad]);

  const wallVisibility = useEditorStore((s) => s.display.wallVisibility);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const openingGroupRef = useRef<THREE.Group>(null);
  const doorPivotRef = useRef<THREE.Group>(null);
  const leftDoublePivotRef = useRef<THREE.Group>(null);
  const rightDoublePivotRef = useRef<THREE.Group>(null);
  const slidingLeafRef = useRef<THREE.Group>(null);
  const currentPivotRotRef = useRef(targetDoorPivotRotY);
  const currentLeftDoubleRef = useRef(targetLeftDoubleRotY);
  const currentRightDoubleRef = useRef(targetRightDoubleRotY);
  const currentSlideXRef = useRef(targetSlideX);
  const opacityRef = useRef(1);
  const isFadedRef = useRef(false);

  useFrame((state) => {
    // Smoothly animate single / double / sliding door open/close state
    const pivot = doorPivotRef.current;
    if (pivot) {
      const cur = currentPivotRotRef.current;
      const next =
        Math.abs(cur - targetDoorPivotRotY) > 0.004
          ? THREE.MathUtils.lerp(cur, targetDoorPivotRotY, 0.18)
          : targetDoorPivotRotY;
      currentPivotRotRef.current = next;
      pivot.rotation.y = next;
    }
    if (leftDoublePivotRef.current) {
      const cur = currentLeftDoubleRef.current;
      const next =
        Math.abs(cur - targetLeftDoubleRotY) > 0.004
          ? THREE.MathUtils.lerp(cur, targetLeftDoubleRotY, 0.18)
          : targetLeftDoubleRotY;
      currentLeftDoubleRef.current = next;
      leftDoublePivotRef.current.rotation.y = next;
    }
    if (rightDoublePivotRef.current) {
      const cur = currentRightDoubleRef.current;
      const next =
        Math.abs(cur - targetRightDoubleRotY) > 0.004
          ? THREE.MathUtils.lerp(cur, targetRightDoubleRotY, 0.18)
          : targetRightDoubleRotY;
      currentRightDoubleRef.current = next;
      rightDoublePivotRef.current.rotation.y = next;
    }
    if (slidingLeafRef.current) {
      const cur = currentSlideXRef.current;
      const next =
        Math.abs(cur - targetSlideX) > 0.003
          ? THREE.MathUtils.lerp(cur, targetSlideX, 0.18)
          : targetSlideX;
      currentSlideXRef.current = next;
      slidingLeafRef.current.position.x = next;
    }

    const grp = openingGroupRef.current;
    if (!grp) return;

    const shouldEvaluate = !selected && cameraMode === 'orbit' && wallVisibility !== 'solid';
    const isOccluder =
      shouldEvaluate &&
      isWallForegroundOccluder(
        wall,
        state.camera.position.x,
        state.camera.position.z,
        activeOrbitTargetM.x,
        activeOrbitTargetM.z,
      );

    const targetScaleY = isOccluder && wallVisibility === 'cut' ? 0.36 : 1;
    if (Math.abs(grp.scale.y - targetScaleY) > 0.002) {
      grp.scale.y = THREE.MathUtils.lerp(grp.scale.y, targetScaleY, 0.18);
    } else {
      grp.scale.y = targetScaleY;
    }

    const targetOpacity = isOccluder && wallVisibility === 'fade' ? 0.16 : 1;
    const nextOpacity =
      Math.abs(opacityRef.current - targetOpacity) > 0.005
        ? THREE.MathUtils.lerp(opacityRef.current, targetOpacity, 0.2)
        : targetOpacity;
    opacityRef.current = nextOpacity;
    isFadedRef.current = nextOpacity < 0.5;

    const isTranslucent = nextOpacity < 0.99;
    grp.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const mat = child.material;
      if (!mat || Array.isArray(mat)) return;
      // Leave invisible click target and transmissive glass untouched unless fading
      if (mat instanceof THREE.MeshBasicMaterial && mat.opacity === 0) return;
      if (mat instanceof THREE.MeshPhysicalMaterial) {
        const glassOpacity = isTranslucent ? 0.1 : 0.42;
        if (mat.opacity !== glassOpacity) {
          mat.opacity = glassOpacity;
          mat.needsUpdate = true;
        }
        return;
      }
      if (mat instanceof THREE.MeshStandardMaterial) {
        if (mat.opacity !== nextOpacity || mat.transparent !== isTranslucent) {
          mat.opacity = nextOpacity;
          mat.transparent = isTranslucent;
          mat.depthWrite = !isTranslucent;
          mat.needsUpdate = true;
        }
      }
    });
  });

  const isViewOnlyMode = activeTool === 'view' || readOnlyMode;

  const selectHandler = (e: { stopPropagation: () => void; delta?: number }) => {
    if (isFadedRef.current) return;
    if (isViewOnlyMode) {
      if (opening.kind === 'door' && (e.delta ?? 0) <= 5) {
        e.stopPropagation();
        updateOpening(opening.id, { isOpen: !isDoorOpen });
      }
      return;
    }
    if (activeTool !== 'select') return;
    e.stopPropagation();
    onSelect();
  };

  const toggleDoorOpenHandler = (e: { stopPropagation: () => void }) => {
    if (activeTool !== 'select' || isFadedRef.current || opening.kind !== 'door') {
      return;
    }
    e.stopPropagation();
    updateOpening(opening.id, { isOpen: !isDoorOpen });
  };

  const woodColor = opening.leafColorHex ?? (selected ? '#B9926C' : '#C7A27C');
  const trimColor = selected ? '#2F5FD0' : (opening.frameColorHex ?? '#9B7A58');

  return (
    <group ref={openingGroupRef} position={[cxM, 0, czM]} rotation={[0, rotY, 0]}>
      {/* Perimeter casing (left jamb, right jamb, header) */}
      <mesh
        position={[-widthM * 0.5 + frameThickness * 0.5, sillM + heightM * 0.5, 0]}
        castShadow
        onClick={selectHandler}
      >
        <boxGeometry args={[frameThickness, heightM, frameDepth]} />
        <meshStandardMaterial color={trimColor} roughness={0.65} />
      </mesh>
      <mesh
        position={[widthM * 0.5 - frameThickness * 0.5, sillM + heightM * 0.5, 0]}
        castShadow
        onClick={selectHandler}
      >
        <boxGeometry args={[frameThickness, heightM, frameDepth]} />
        <meshStandardMaterial color={trimColor} roughness={0.65} />
      </mesh>
      <mesh
        position={[0, sillM + heightM - frameThickness * 0.5, 0]}
        castShadow
        onClick={selectHandler}
      >
        <boxGeometry args={[widthM, frameThickness, frameDepth]} />
        <meshStandardMaterial color={trimColor} roughness={0.65} />
      </mesh>

      {/* Bottom sill for windows */}
      {opening.kind === 'window' && (
        <mesh position={[0, sillM + frameThickness * 0.5, 0]} castShadow onClick={selectHandler}>
          <boxGeometry args={[widthM + 0.04, frameThickness * 1.1, frameDepth + 0.03]} />
          <meshStandardMaterial color={selected ? '#2F5FD0' : '#4B4843'} roughness={0.55} />
        </mesh>
      )}

      {/* Door leaves + hardware (Single, Double, or Sliding — 1-click in View mode or double-click in Select mode) */}
      {opening.kind === 'door' && doorStyle === 'single' && (
        <group ref={doorPivotRef} position={[hingeX, sillM, hingeZ]} rotation={[0, targetDoorPivotRotY, 0]}>
          <mesh
            position={[leafSpan * 0.5, heightM * 0.5 - 0.01, 0]}
            castShadow
            receiveShadow
            onClick={selectHandler}
            onDoubleClick={toggleDoorOpenHandler}
          >
            <boxGeometry args={[leafSpan, heightM - 0.03, 0.042]} />
            <meshStandardMaterial color={woodColor} roughness={0.62} />
          </mesh>
          {/* Brushed nickel lever handles on both sides of the door */}
          <mesh
            position={[leafSpan - 0.09, Math.min(1.02, heightM * 0.48), 0.034]}
            onClick={selectHandler}
            onDoubleClick={toggleDoorOpenHandler}
          >
            <boxGeometry args={[0.11, 0.022, 0.032]} />
            <meshStandardMaterial color="#8A857C" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh
            position={[leafSpan - 0.09, Math.min(1.02, heightM * 0.48), -0.034]}
            onClick={selectHandler}
            onDoubleClick={toggleDoorOpenHandler}
          >
            <boxGeometry args={[0.11, 0.022, 0.032]} />
            <meshStandardMaterial color="#8A857C" metalness={0.7} roughness={0.3} />
          </mesh>
        </group>
      )}

      {opening.kind === 'door' && doorStyle === 'double' && (
        <>
          <group
            ref={leftDoublePivotRef}
            position={[leftHingeX, sillM, hingeZ]}
            rotation={[0, targetLeftDoubleRotY, 0]}
          >
            <mesh
              position={[halfLeafSpan * 0.5, heightM * 0.5 - 0.01, 0]}
              castShadow
              receiveShadow
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
            >
              <boxGeometry args={[halfLeafSpan, heightM - 0.03, 0.04]} />
              <meshStandardMaterial color={woodColor} roughness={0.62} />
            </mesh>
            <mesh
              position={[halfLeafSpan - 0.05, Math.min(1.05, heightM * 0.5), 0.032]}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
            >
              <boxGeometry args={[0.02, 0.24, 0.028]} />
              <meshStandardMaterial color="#8A857C" metalness={0.7} roughness={0.3} />
            </mesh>
            <mesh
              position={[halfLeafSpan - 0.05, Math.min(1.05, heightM * 0.5), -0.032]}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
            >
              <boxGeometry args={[0.02, 0.24, 0.028]} />
              <meshStandardMaterial color="#8A857C" metalness={0.7} roughness={0.3} />
            </mesh>
          </group>
          <group
            ref={rightDoublePivotRef}
            position={[rightHingeX, sillM, hingeZ]}
            rotation={[0, targetRightDoubleRotY, 0]}
          >
            <mesh
              position={[halfLeafSpan * 0.5, heightM * 0.5 - 0.01, 0]}
              castShadow
              receiveShadow
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
            >
              <boxGeometry args={[halfLeafSpan, heightM - 0.03, 0.04]} />
              <meshStandardMaterial color={woodColor} roughness={0.62} />
            </mesh>
            <mesh
              position={[halfLeafSpan - 0.05, Math.min(1.05, heightM * 0.5), 0.032]}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
            >
              <boxGeometry args={[0.02, 0.24, 0.028]} />
              <meshStandardMaterial color="#8A857C" metalness={0.7} roughness={0.3} />
            </mesh>
            <mesh
              position={[halfLeafSpan - 0.05, Math.min(1.05, heightM * 0.5), -0.032]}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
            >
              <boxGeometry args={[0.02, 0.24, 0.028]} />
              <meshStandardMaterial color="#8A857C" metalness={0.7} roughness={0.3} />
            </mesh>
          </group>
        </>
      )}

      {opening.kind === 'door' && doorStyle === 'sliding' && (
        <group position={[0, sillM, 0]}>
          {/* Rear fixed panel */}
          <mesh
            position={[widthM * 0.235, heightM * 0.5 - 0.01, -0.022]}
            castShadow
            receiveShadow
            onClick={selectHandler}
            onDoubleClick={toggleDoorOpenHandler}
          >
            <boxGeometry args={[slidingPanelW, heightM - 0.03, 0.034]} />
            <meshStandardMaterial color={woodColor} roughness={0.62} />
          </mesh>
          {/* Front animated sliding panel */}
          <group ref={slidingLeafRef} position={[targetSlideX, 0, 0.022]}>
            <mesh
              position={[0, heightM * 0.5 - 0.01, 0]}
              castShadow
              receiveShadow
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
            >
              <boxGeometry args={[slidingPanelW, heightM - 0.03, 0.034]} />
              <meshStandardMaterial color={woodColor} roughness={0.62} />
            </mesh>
            <mesh
              position={[-slidingPanelW * 0.42, Math.min(1.05, heightM * 0.5), 0.024]}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
            >
              <boxGeometry args={[0.022, 0.22, 0.022]} />
              <meshStandardMaterial color="#8A857C" metalness={0.7} roughness={0.3} />
            </mesh>
            <mesh
              position={[-slidingPanelW * 0.42, Math.min(1.05, heightM * 0.5), -0.024]}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
            >
              <boxGeometry args={[0.022, 0.22, 0.022]} />
              <meshStandardMaterial color="#8A857C" metalness={0.7} roughness={0.3} />
            </mesh>
          </group>
        </group>
      )}

      {/* Window mullions + architectural physical glass */}
      {opening.kind === 'window' && (
        <group>
          {/* Center vertical mullion for wider windows */}
          {widthM >= 1.1 && (
            <mesh position={[0, sillM + heightM * 0.5, 0]} onClick={selectHandler}>
              <boxGeometry args={[0.032, heightM - frameThickness * 1.5, thicknessM * 0.5]} />
              <meshStandardMaterial color={selected ? '#2F5FD0' : '#4B4843'} roughness={0.55} />
            </mesh>
          )}
          <mesh position={[0, sillM + heightM * 0.5, 0]} onClick={selectHandler}>
            <boxGeometry args={[Math.max(0.1, widthM - frameThickness * 2), Math.max(0.1, heightM - frameThickness * 2), 0.016]} />
            <meshPhysicalMaterial
              color={selected ? '#D7E8FB' : '#EEF6FB'}
              transparent
              opacity={0.42}
              transmission={0.78}
              ior={1.5}
              thickness={0.02}
              roughness={0.06}
              metalness={0.02}
              reflectivity={0.92}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}

      {/* Invisible click hit target inside opening gap for smooth selection */}
      <mesh position={[0, sillM + heightM * 0.5, 0]} onClick={selectHandler}>
        <boxGeometry args={[widthM, heightM, thicknessM]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Architectural 3D swing clearance arc(s) */}
      {arcPoints.length > 0 && (
        <Line
          points={arcPoints}
          color={selected ? '#2F5FD0' : '#8C877E'}
          lineWidth={selected ? 2 : 1.15}
          dashed={!selected}
          dashSize={0.1}
          gapSize={0.07}
        />
      )}
      {rightDoubleArcPoints.length > 0 && (
        <Line
          points={rightDoubleArcPoints}
          color={selected ? '#2F5FD0' : '#8C877E'}
          lineWidth={selected ? 2 : 1.15}
          dashed={!selected}
          dashSize={0.1}
          gapSize={0.07}
        />
      )}
    </group>
  );
}

interface OpeningsMeshProps {
  floor: Floor;
  elevationMm: number;
}

export function OpeningsMesh({ floor, elevationMm }: OpeningsMeshProps) {
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);
  const showDoorSwings = useEditorStore((s) => s.display.showDoorSwings);

  const wallById = useMemo(() => {
    const map = new Map<string, Wall>();
    for (const w of floor.walls) map.set(w.id, w);
    return map;
  }, [floor.walls]);

  return (
    <group position={[0, elevationMm * MM_TO_M, 0]}>
      {floor.openings.map((op) => {
        const wall = wallById.get(op.wallId);
        if (!wall) return null;
        return (
          <SingleOpeningMesh
            key={op.id}
            opening={op}
            wall={wall}
            selected={selection?.kind === 'opening' && selection.id === op.id}
            showSwings={showDoorSwings}
            onSelect={() => setSelection({ kind: 'opening', id: op.id })}
          />
        );
      })}
    </group>
  );
}
