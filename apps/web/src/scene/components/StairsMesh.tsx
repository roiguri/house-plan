import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import { computeStairMetrics, type Floor, type Stair } from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;

interface SingleStairMeshProps {
  stair: Stair;
  selected: boolean;
  readOnly?: boolean;
  onSelect: () => void;
}

function SingleStairMesh({ stair, selected, readOnly = false, onSelect }: SingleStairMeshProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const metrics = useMemo(() => computeStairMetrics(stair), [stair]);

  const widthM = stair.widthMm * MM_TO_M;
  const runM = stair.runMm * MM_TO_M;
  const riseM = stair.riseMm * MM_TO_M;
  const riserCount = Math.max(2, stair.riserCount);
  const treadCount = riserCount - 1;
  const stepRiseM = riseM / riserCount;
  const stepRunM = runM / Math.max(1, treadCount);
  const rotY = -(stair.rotationDeg * Math.PI) / 180;

  const isSteep = metrics.ergonomics === 'steep';
  const accentColor = selected ? '#2F5FD0' : isSteep ? '#B45309' : '#C7A27C';

  const outlinePts: [number, number, number][] = [
    [-widthM * 0.5, 0.014, -runM * 0.5],
    [widthM * 0.5, 0.014, -runM * 0.5],
    [widthM * 0.5, 0.014, runM * 0.5],
    [-widthM * 0.5, 0.014, runM * 0.5],
    [-widthM * 0.5, 0.014, -runM * 0.5],
  ];

  // Handrail slope along right side
  const railLength = Math.hypot(runM, riseM);
  const railAngle = Math.atan2(riseM, runM);

  const handleClick = (e: { stopPropagation: () => void }) => {
    if (readOnly || activeTool !== 'select') return;
    e.stopPropagation();
    onSelect();
  };

  return (
    <group
      position={[stair.position.x * MM_TO_M, 0, stair.position.z * MM_TO_M]}
      rotation={[0, rotY, 0]}
    >
      {/* Side stringers */}
      <mesh
        position={[-widthM * 0.5 + 0.025, riseM * 0.5, 0]}
        rotation={[-railAngle, 0, 0]}
        castShadow
        receiveShadow
        onClick={handleClick}
      >
        <boxGeometry args={[0.045, 0.14, railLength]} />
        <meshStandardMaterial color="#F2EFE8" roughness={0.85} />
      </mesh>
      <mesh
        position={[widthM * 0.5 - 0.025, riseM * 0.5, 0]}
        rotation={[-railAngle, 0, 0]}
        castShadow
        receiveShadow
        onClick={handleClick}
      >
        <boxGeometry args={[0.045, 0.14, railLength]} />
        <meshStandardMaterial color="#F2EFE8" roughness={0.85} />
      </mesh>

      {/* Individual steps: closed riser + warm oak tread */}
      {Array.from({ length: treadCount }, (_, i) => {
        const zCenter = -runM * 0.5 + (i + 0.5) * stepRunM;
        const treadTopY = (i + 1) * stepRiseM;
        const riserZ = -runM * 0.5 + i * stepRunM;
        const riserCenterY = (i + 0.5) * stepRiseM;

        return (
          <group key={i}>
            <mesh
              position={[0, riserCenterY, riserZ + 0.01]}
              castShadow
              receiveShadow
              onClick={handleClick}
            >
              <boxGeometry args={[Math.max(0.2, widthM - 0.08), stepRiseM, 0.022]} />
              <meshStandardMaterial color="#F7F5F0" roughness={0.88} />
            </mesh>
            <mesh
              position={[0, treadTopY - 0.018, zCenter]}
              castShadow
              receiveShadow
              onClick={handleClick}
            >
              <boxGeometry args={[Math.max(0.2, widthM - 0.05), 0.036, stepRunM + 0.025]} />
              <meshStandardMaterial color={accentColor} roughness={0.62} />
            </mesh>
          </group>
        );
      })}

      {/* Final top riser joining upper landing */}
      <mesh
        position={[0, riseM - stepRiseM * 0.5, runM * 0.5 - 0.01]}
        castShadow
        receiveShadow
        onClick={handleClick}
      >
        <boxGeometry args={[Math.max(0.2, widthM - 0.08), stepRiseM, 0.022]} />
        <meshStandardMaterial color="#F7F5F0" roughness={0.88} />
      </mesh>

      {/* Slim architectural handrail */}
      <mesh
        position={[widthM * 0.5 - 0.035, riseM * 0.5 + 0.9, 0]}
        rotation={[-railAngle, 0, 0]}
        castShadow
        onClick={handleClick}
      >
        <boxGeometry args={[0.035, 0.035, railLength]} />
        <meshStandardMaterial color="#3B3935" roughness={0.5} metalness={0.2} />
      </mesh>
      {[
        [-runM * 0.5 + 0.06, 0.45],
        [0, riseM * 0.5 + 0.45],
        [runM * 0.5 - 0.06, riseM + 0.45],
      ].map(([zPos, yPos], idx) => (
        <mesh key={idx} position={[widthM * 0.5 - 0.035, yPos!, zPos!]} castShadow>
          <boxGeometry args={[0.026, 0.9, 0.026]} />
          <meshStandardMaterial color="#4D4A44" roughness={0.55} />
        </mesh>
      ))}

      {/* Plan UP direction arrow */}
      <Line
        points={[
          [0, 0.018, -runM * 0.35],
          [0, 0.018, runM * 0.35],
          [-0.14, 0.018, runM * 0.35 - 0.16],
          [0, 0.018, runM * 0.35],
          [0.14, 0.018, runM * 0.35 - 0.16],
        ]}
        color={selected ? '#2F5FD0' : '#57534E'}
        lineWidth={1.6}
      />

      {(selected || isSteep) && (
        <Line points={outlinePts} color={selected ? '#2F5FD0' : '#B45309'} lineWidth={2} />
      )}
    </group>
  );
}

interface StairsMeshProps {
  floor: Floor;
  elevationMm: number;
  readOnly?: boolean;
}

export function StairsMesh({ floor, elevationMm, readOnly = false }: StairsMeshProps) {
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);

  if (floor.stairs.length === 0) return null;

  return (
    <group position={[0, elevationMm * MM_TO_M, 0]}>
      {floor.stairs.map((stair) => (
        <SingleStairMesh
          key={stair.id}
          stair={stair}
          selected={!readOnly && selection?.kind === 'stair' && selection.id === stair.id}
          readOnly={readOnly}
          onSelect={() => setSelection({ kind: 'stair', id: stair.id })}
        />
      ))}
    </group>
  );
}
