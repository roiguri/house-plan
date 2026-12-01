import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import type {
  ColumnFinishZone,
  DroppedCeilingZone,
  Floor,
  MaterialPack,
  StructuralColumn,
} from '@house-plan/shared';
import { createPbrMaterialFromPack } from '../materials/pbrMaterialFactory';
import { useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;

function buildColumnFinishZoneGeometry(
  wM: number,
  dM: number,
  colHeightM: number,
  zone: ColumnFinishZone,
): THREE.BufferGeometry | null {
  const fromY = Math.max(0, zone.fromHeightMm * MM_TO_M);
  const toY = Math.min(colHeightM, zone.toHeightMm * MM_TO_M);
  if (toY <= fromY + 0.005) return null;

  const eps = 0.002;
  const hw = wM * 0.5 + eps;
  const hd = dM * 0.5 + eps;
  const y0 = fromY - colHeightM * 0.5;
  const y1 = toY - colHeightM * 0.5;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    n: [number, number, number],
    uSpan: number,
  ) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2, ...p3);
    normals.push(...n, ...n, ...n, ...n);
    uvs.push(0, fromY, uSpan, fromY, uSpan, toY, 0, toY);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // +Z face (South)
  pushQuad([-hw, y0, hd], [hw, y0, hd], [hw, y1, hd], [-hw, y1, hd], [0, 0, 1], wM);
  // -Z face (North)
  pushQuad([hw, y0, -hd], [-hw, y0, -hd], [-hw, y1, -hd], [hw, y1, -hd], [0, 0, -1], wM);
  // +X face (East)
  pushQuad([hw, y0, hd], [hw, y0, -hd], [hw, y1, -hd], [hw, y1, hd], [1, 0, 0], dM);
  // -X face (West)
  pushQuad([-hw, y0, -hd], [-hw, y0, hd], [-hw, y1, hd], [-hw, y1, -hd], [-1, 0, 0], dM);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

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

  const zoneEntries = useMemo(() => {
    if (!column.finishZones || column.finishZones.length === 0) return [];
    const out: Array<{
      zone: ColumnFinishZone;
      geometry: THREE.BufferGeometry;
      material: THREE.MeshStandardMaterial;
    }> = [];
    for (const zone of column.finishZones) {
      const geom = buildColumnFinishZoneGeometry(wM, dM, hM, zone);
      if (!geom) continue;
      const zPack = materialById.get(zone.materialId) ?? null;
      const zMat = createPbrMaterialFromPack(zPack, {
        fallbackColor: '#E5E0D6',
        fallbackRoughness: 0.65,
      });
      out.push({ zone, geometry: geom, material: zMat });
    }
    return out;
  }, [column.finishZones, wM, dM, hM, materialById]);

  useEffect(() => {
    return () => {
      for (const entry of zoneEntries) {
        entry.geometry.dispose();
        entry.material.dispose();
      }
    };
  }, [zoneEntries]);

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
      {zoneEntries.map((entry) => (
        <mesh
          key={entry.zone.id}
          geometry={entry.geometry}
          material={entry.material}
          castShadow
          receiveShadow
          onClick={(e) => {
            if (activePaintMaterialId) {
              e.stopPropagation();
              updateStructuralColumn(column.id, {
                finishZones: (column.finishZones ?? []).map((z) =>
                  z.id === entry.zone.id ? { ...z, materialId: activePaintMaterialId } : z,
                ),
              });
              return;
            }
            if (activeTool !== 'select') return;
            e.stopPropagation();
            onSelect();
          }}
        />
      ))}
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
  elevationMm: number;
  ceilingHeightMm: number;
  materialById: Map<string, MaterialPack>;
  selected: boolean;
  isTopPlan: boolean;
  onSelect: () => void;
}

function SoffitMesh({
  soffit,
  elevationMm,
  ceilingHeightMm,
  materialById,
  selected,
  isTopPlan,
  onSelect,
}: SoffitMeshProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const activePaintMaterialId = useEditorStore((s) => s.activePaintMaterialId);
  const updateDroppedCeiling = useEditorStore((s) => s.updateDroppedCeiling);
  const meshRef = useRef<THREE.Mesh>(null);

  const dropThicknessMm = Math.max(80, ceilingHeightMm - soffit.ceilingHeightMm);
  const wM = soffit.widthMm * MM_TO_M;
  const dM = soffit.depthMm * MM_TO_M;
  const hM = dropThicknessMm * MM_TO_M;
  const centerYM = (soffit.ceilingHeightMm + dropThicknessMm * 0.5) * MM_TO_M;
  const soffitTopWorldYM = (elevationMm + ceilingHeightMm) * MM_TO_M;

  // Hide the soffit solid (including its vertical sides) whenever the camera is above ceiling
  // height looking down, so you can always see unobstructed into the room from above.
  useFrame(({ camera }) => {
    if (!meshRef.current) return;
    meshRef.current.visible = camera.position.y <= soffitTopWorldYM;
  });

  // Build an open-top 5-face box (omit the +Y top cap) with FrontSide culling so you can
  // see straight through into the room from above while still seeing the soffit underside
  // and vertical drop fascia from inside / Walk mode.
  const geometry = useMemo(() => {
    const geom = new THREE.BoxGeometry(wM, hM, dM);
    const idx = geom.getIndex();
    const topGroup = geom.groups[2]; // +Y top face
    if (idx && topGroup) {
      const arr = Array.from(idx.array);
      arr.splice(topGroup.start, topGroup.count);
      geom.setIndex(arr);
      geom.clearGroups();
    }
    return geom;
  }, [wM, hM, dM]);

  const pack = soffit.materialId ? materialById.get(soffit.materialId) ?? null : null;
  const mat = useMemo(() => {
    const m = createPbrMaterialFromPack(pack, {
      fallbackColor: '#F3F0EA',
      fallbackRoughness: 0.9,
      tintHex: selected ? '#DCE7FD' : null,
      transparent: isTopPlan,
      opacity: isTopPlan ? 0.28 : 1,
    });
    m.side = THREE.FrontSide;
    return m;
  }, [pack, selected, isTopPlan]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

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
        ref={meshRef}
        geometry={geometry}
        material={mat}
        castShadow={false}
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
      />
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
  const ceilingVisibility = useEditorStore((s) => s.display.ceilingVisibility);

  const materialById = useMemo(() => {
    const map = new Map<string, MaterialPack>();
    for (const m of materials) map.set(m.id, m);
    return map;
  }, [materials]);

  const columns = floor.columns ?? [];
  const droppedCeilings = floor.droppedCeilings ?? [];
  const showCeilings =
    ceilingVisibility === 'on' || (ceilingVisibility === 'auto' && cameraMode === 'walk');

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
      {droppedCeilings.map((soffit) => {
        const isSelected = selection?.kind === 'soffit' && selection.id === soffit.id;
        if (!showCeilings && !isSelected) return null;
        return (
          <SoffitMesh
            key={soffit.id}
            soffit={soffit}
            elevationMm={elevationMm}
            ceilingHeightMm={floor.ceilingHeightMm}
            materialById={materialById}
            selected={isSelected}
            isTopPlan={cameraMode === 'top'}
            onSelect={() => setSelection({ kind: 'soffit', id: soffit.id })}
          />
        );
      })}
    </group>
  );
}
