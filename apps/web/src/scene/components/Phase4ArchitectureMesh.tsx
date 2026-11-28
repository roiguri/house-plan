import { useEffect, useMemo } from 'react';
import { Line } from '@react-three/drei';
import type {
  DroppedCeilingZone,
  Floor,
  MaterialPack,
  StructuralColumn,
} from '@house-plan/shared';
import { createPbrMaterialFromPack } from '../materials/pbrMaterialFactory';
import { useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;

interface ColumnMeshProps {
  column: StructuralColumn;
  materialById: Map<string, MaterialPack>;
  selected: boolean;
  onSelect: () => void;
}

function ColumnMesh({ column, materialById, selected, onSelect }: ColumnMeshProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const activePaintMaterialId = useEditorStore((s) => s.activePaintMaterialId);
  const updateStructuralColumn = useEditorStore((s) => s.updateStructuralColumn);

  const pack = column.materialId ? materialById.get(column.materialId) ?? null : null;
  const mat = useMemo(
    () =>
      createPbrMaterialFromPack(pack, {
        fallbackColor: '#D2CCC2',
        fallbackRoughness: 0.85,
        tintHex: selected ? '#DCE7FD' : null,
      }),
    [pack, selected],
  );

  useEffect(() => {
    return () => {
      mat.dispose();
    };
  }, [mat]);

  const wM = column.widthMm * MM_TO_M;
  const dM = column.depthMm * MM_TO_M;
  const hM = column.heightMm * MM_TO_M;
  const rotY = -(column.rotationDeg * Math.PI) / 180;

  return (
    <group
      position={[column.position.x * MM_TO_M, hM * 0.5, column.position.z * MM_TO_M]}
      rotation={[0, rotY, 0]}
    >
      <mesh
        material={mat}
        castShadow
        receiveShadow
        onClick={(e) => {
          if (activePaintMaterialId) {
            e.stopPropagation();
            updateStructuralColumn(column.id, { materialId: activePaintMaterialId });
            return;
          }
          if (activeTool !== 'select') return;
          e.stopPropagation();
          onSelect();
        }}
      >
        <boxGeometry args={[wM, hM, dM]} />
      </mesh>
      {selected && (
        <Line
          points={[
            [-wM * 0.52, hM * 0.5 + 0.01, -dM * 0.52],
            [wM * 0.52, hM * 0.5 + 0.01, -dM * 0.52],
            [wM * 0.52, hM * 0.5 + 0.01, dM * 0.52],
            [-wM * 0.52, hM * 0.5 + 0.01, dM * 0.52],
            [-wM * 0.52, hM * 0.5 + 0.01, -dM * 0.52],
          ]}
          color="#2F5FD0"
          lineWidth={2.2}
        />
      )}
    </group>
  );
}

interface SoffitMeshProps {
  soffit: DroppedCeilingZone;
  ceilingHeightMm: number;
  materialById: Map<string, MaterialPack>;
  selected: boolean;
  isTopPlan: boolean;
  onSelect: () => void;
}

function SoffitMesh({
  soffit,
  ceilingHeightMm,
  materialById,
  selected,
  isTopPlan,
  onSelect,
}: SoffitMeshProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const activePaintMaterialId = useEditorStore((s) => s.activePaintMaterialId);
  const updateDroppedCeiling = useEditorStore((s) => s.updateDroppedCeiling);

  const dropThicknessMm = Math.max(80, ceilingHeightMm - soffit.ceilingHeightMm);
  const wM = soffit.widthMm * MM_TO_M;
  const dM = soffit.depthMm * MM_TO_M;
  const hM = dropThicknessMm * MM_TO_M;
  const centerYM = (soffit.ceilingHeightMm + dropThicknessMm * 0.5) * MM_TO_M;

  const pack = soffit.materialId ? materialById.get(soffit.materialId) ?? null : null;
  const mat = useMemo(
    () =>
      createPbrMaterialFromPack(pack, {
        fallbackColor: '#F3F0EA',
        fallbackRoughness: 0.9,
        tintHex: selected ? '#DCE7FD' : null,
        transparent: isTopPlan,
        opacity: isTopPlan ? 0.28 : 1,
      }),
    [pack, selected, isTopPlan],
  );

  useEffect(() => {
    return () => {
      mat.dispose();
    };
  }, [mat]);

  return (
    <group
      position={[soffit.position.x * MM_TO_M, centerYM, soffit.position.z * MM_TO_M]}
    >
      <mesh
        material={mat}
        castShadow={!isTopPlan}
        receiveShadow
        onClick={(e) => {
          if (activePaintMaterialId) {
            e.stopPropagation();
            updateDroppedCeiling(soffit.id, { materialId: activePaintMaterialId });
            return;
          }
          if (activeTool !== 'select') return;
          e.stopPropagation();
          onSelect();
        }}
      >
        <boxGeometry args={[wM, hM, dM]} />
      </mesh>
      <Line
        points={[
          [-wM * 0.5, -hM * 0.5 - 0.004, -dM * 0.5],
          [wM * 0.5, -hM * 0.5 - 0.004, -dM * 0.5],
          [wM * 0.5, -hM * 0.5 - 0.004, dM * 0.5],
          [-wM * 0.5, -hM * 0.5 - 0.004, dM * 0.5],
          [-wM * 0.5, -hM * 0.5 - 0.004, -dM * 0.5],
        ]}
        color={selected ? '#2F5FD0' : '#8C877E'}
        lineWidth={selected ? 2.2 : 1.1}
        dashed
        dashSize={0.14}
        gapSize={0.08}
      />
    </group>
  );
}

interface Phase4ArchitectureMeshProps {
  floor: Floor;
  elevationMm: number;
}

export function Phase4ArchitectureMesh({ floor, elevationMm }: Phase4ArchitectureMeshProps) {
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);
  const materials = useEditorStore((s) => s.materials);
  const cameraMode = useEditorStore((s) => s.cameraMode);

  const materialById = useMemo(() => {
    const map = new Map<string, MaterialPack>();
    for (const m of materials) map.set(m.id, m);
    return map;
  }, [materials]);

  const columns = floor.columns ?? [];
  const droppedCeilings = floor.droppedCeilings ?? [];

  if (columns.length === 0 && droppedCeilings.length === 0) return null;

  return (
    <group position={[0, elevationMm * MM_TO_M, 0]}>
      {columns.map((col) => (
        <ColumnMesh
          key={col.id}
          column={col}
          materialById={materialById}
          selected={selection?.kind === 'column' && selection.id === col.id}
          onSelect={() => setSelection({ kind: 'column', id: col.id })}
        />
      ))}
      {droppedCeilings.map((soffit) => (
        <SoffitMesh
          key={soffit.id}
          soffit={soffit}
          ceilingHeightMm={floor.ceilingHeightMm}
          materialById={materialById}
          selected={selection?.kind === 'soffit' && selection.id === soffit.id}
          isTopPlan={cameraMode === 'top'}
          onSelect={() => setSelection({ kind: 'soffit', id: soffit.id })}
        />
      ))}
    </group>
  );
}
