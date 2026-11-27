import { useMemo } from 'react';
import { Line, Html } from '@react-three/drei';
import {
  formatLength,
  wallDirection,
  wallLengthMm,
  type Floor,
  type Opening,
  type Wall,
} from '@house-plan/shared';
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
  const unitSystem = useEditorStore((s) => s.project?.unitSystem ?? 'cm');
  const activeTool = useEditorStore((s) => s.activeTool);

  const dir = useMemo(() => wallDirection(wall), [wall]);
  const wallLenMm = wallLengthMm(wall);

  const centerAlongMm = opening.offsetAlongWallMm + opening.widthMm * 0.5;
  const cxM = (wall.start.x + dir.x * centerAlongMm) * MM_TO_M;
  const czM = (wall.start.z + dir.z * centerAlongMm) * MM_TO_M;
  const sillM = opening.sillHeightMm * MM_TO_M;
  const heightM = opening.heightMm * MM_TO_M;
  const widthM = opening.widthMm * MM_TO_M;
  const thicknessM = wall.thicknessMm * MM_TO_M;

  // Rotation around +Y mapping local +X to wall.dir and local +Z to -leftNormal (Right)
  const wallAngleRad = Math.atan2(dir.z, dir.x);
  const rotY = -wallAngleRad;

  const frameThickness = 0.045;
  const frameDepth = thicknessM + 0.016;

  // Hinge pivot in local opening coordinates (-widthM/2 .. +widthM/2 along X, -thicknessM/2..+thicknessM/2 along Z)
  const swingSideSign = opening.swingDirection === 'inward' ? -1 : 1; // inward = leftNormal (-Z local)
  const hingeX = opening.hingeSide === 'left' ? -widthM * 0.5 + 0.02 : widthM * 0.5 - 0.02;
  const hingeZ = swingSideSign * (thicknessM * 0.5);
  const leafSpan = Math.max(0.2, widthM - 0.04);
  const swingRad = (Math.min(180, Math.max(5, opening.swingAngleDeg)) * Math.PI) / 180;

  // Determine pivot rotation around +Y so leaf swings toward hingeZ side across the opening
  const doorPivotRotY =
    opening.hingeSide === 'left'
      ? swingSideSign < 0
        ? swingRad
        : -swingRad
      : swingSideSign < 0
        ? Math.PI - swingRad
        : Math.PI + swingRad;

  const arcPoints = useMemo<[number, number, number][]>(() => {
    if (opening.kind !== 'door' || !showSwings) return [];
    const pts: [number, number, number][] = [[hingeX, 0.012, hingeZ]];
    const startA = opening.hingeSide === 'left' ? 0 : Math.PI;
    const endA =
      opening.hingeSide === 'left'
        ? swingSideSign < 0
          ? -swingRad
          : swingRad
        : swingSideSign < 0
          ? Math.PI + swingRad
          : Math.PI - swingRad;

    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = startA + (endA - startA) * t;
      pts.push([hingeX + Math.cos(a) * leafSpan, 0.012, hingeZ + Math.sin(a) * leafSpan]);
    }
    pts.push([hingeX, 0.012, hingeZ]);
    return pts;
  }, [opening.kind, showSwings, hingeX, hingeZ, leafSpan, swingRad, swingSideSign, opening.hingeSide]);

  // Wall-end clearance metrics when selected
  const distLeftMm = opening.offsetAlongWallMm;
  const distRightMm = Math.max(0, Math.round(wallLenMm - (opening.offsetAlongWallMm + opening.widthMm)));

  const selectHandler = (e: { stopPropagation: () => void }) => {
    if (activeTool !== 'select') return;
    e.stopPropagation();
    onSelect();
  };

  const woodColor = selected ? '#B9926C' : '#C7A27C';
  const trimColor = selected ? '#2F5FD0' : '#9B7A58';

  return (
    <group position={[cxM, 0, czM]} rotation={[0, rotY, 0]}>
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

      {/* Door leaf + hardware */}
      {opening.kind === 'door' && (
        <group position={[hingeX, sillM, hingeZ]} rotation={[0, doorPivotRotY, 0]}>
          <mesh
            position={[leafSpan * 0.5, heightM * 0.5 - 0.01, 0]}
            castShadow
            receiveShadow
            onClick={selectHandler}
          >
            <boxGeometry args={[leafSpan, heightM - 0.03, 0.042]} />
            <meshStandardMaterial color={woodColor} roughness={0.62} />
          </mesh>
          {/* Brushed nickel lever handle */}
          <mesh position={[leafSpan - 0.09, Math.min(1.02, heightM * 0.48), 0.03]} onClick={selectHandler}>
            <boxGeometry args={[0.11, 0.022, 0.045]} />
            <meshStandardMaterial color="#8A857C" metalness={0.7} roughness={0.3} />
          </mesh>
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
              color={selected ? '#D7E8FB' : '#E7F1F8'}
              transparent
              opacity={0.38}
              roughness={0.08}
              metalness={0.05}
              reflectivity={0.9}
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

      {/* Architectural 3D swing clearance arc */}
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

      {/* Selected wall-end distance badges matching Mockup 06 */}
      {selected && (
        <>
          <Html
            position={[-widthM * 0.5 - Math.max(0.45, Math.min(1.4, distLeftMm * MM_TO_M * 0.4)), 0.25, 0.35]}
            center
            style={{ pointerEvents: 'none' }}
          >
            <div className="font-mono-num rounded border border-[#2F5FD0]/35 bg-[#FFFFFF]/95 px-1.5 py-0.5 text-[10px] font-medium text-[#2F5FD0] shadow-xs whitespace-nowrap">
              ← {formatLength(distLeftMm, unitSystem)}
            </div>
          </Html>
          <Html
            position={[widthM * 0.5 + Math.max(0.45, Math.min(1.4, distRightMm * MM_TO_M * 0.4)), 0.25, 0.35]}
            center
            style={{ pointerEvents: 'none' }}
          >
            <div className="font-mono-num rounded border border-[#2F5FD0]/35 bg-[#FFFFFF]/95 px-1.5 py-0.5 text-[10px] font-medium text-[#2F5FD0] shadow-xs whitespace-nowrap">
              {formatLength(distRightMm, unitSystem)} →
            </div>
          </Html>
        </>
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
