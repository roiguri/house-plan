import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import {
  computeWallFootprints,
  detectRooms,
  getEffectiveSlabCutouts,
  type Floor,
  type Opening,
  type SlabCutout,
  type Wall,
  type WallFootprint,
} from '@house-plan/shared';
import { buildWallGeometry } from '../geometry/buildWallGeometry';
import { buildRoomSlabGeometry, getCutoutCornersMm } from '../geometry/buildSlabGeometry';
import { useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;
const EMPTY_OPENINGS: Opening[] = [];

interface SingleWallMeshProps {
  wall: Wall;
  footprint: WallFootprint;
  openings: Opening[];
  floorElevationMm: number;
  selected: boolean;
  ghost: boolean;
  onSelect: () => void;
}

function SingleWallMesh({
  wall,
  footprint,
  openings,
  floorElevationMm,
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

    const leftColor = selected
      ? '#DCE7FD'
      : wall.kind === 'exterior'
        ? '#FAF9F6'
        : '#F1EFEA';
    const rightColor = selected ? '#DCE7FD' : '#F1EFEA';
    const capColor = selected ? '#B6CEFA' : '#E5E0D6';
    const topCutColor = selected
      ? '#2F5FD0'
      : wall.kind === 'exterior'
        ? '#4A4640'
        : '#6B655D';

    const leftMat = new THREE.MeshStandardMaterial({
      color: leftColor,
      roughness: 0.88,
      metalness: 0.0,
    });
    const rightMat = new THREE.MeshStandardMaterial({
      color: rightColor,
      roughness: 0.9,
      metalness: 0.0,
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
  }, [ghost, selected, wall.kind]);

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
  const recordMeasurePoint = useEditorStore((s) => s.recordMeasurePoint);
  const setMeasureHover = useEditorStore((s) => s.setMeasureHover);

  return (
    <group>
      <mesh
        geometry={geometry}
        material={materials}
        castShadow={!ghost}
        receiveShadow={!ghost}
        onPointerMove={(e) => {
          if (ghost || activeTool !== 'measure') return;
          e.stopPropagation();
          setMeasureHover({
            x: Math.round(e.point.x / MM_TO_M),
            y: Math.max(0, Math.round(e.point.y / MM_TO_M) - floorElevationMm),
            z: Math.round(e.point.z / MM_TO_M),
          });
        }}
        onClick={(e) => {
          if (ghost) return;
          if (activeTool === 'measure') {
            e.stopPropagation();
            recordMeasurePoint({
              x: Math.round(e.point.x / MM_TO_M),
              y: Math.max(0, Math.round(e.point.y / MM_TO_M) - floorElevationMm),
              z: Math.round(e.point.z / MM_TO_M),
            });
            return;
          }
          if (activeTool !== 'select') return;
          e.stopPropagation();
          onSelect();
        }}
      />
      {(selected || ghost) && (
        <Line
          points={outlinePts}
          color={ghost ? '#5B8FB9' : '#2F5FD0'}
          lineWidth={ghost ? 2.0 : 2.25}
          transparent={ghost}
          opacity={ghost ? 0.88 : 1}
        />
      )}
    </group>
  );
}

interface FloorSlabsProps {
  floor: Floor;
  floorBelow: Floor | null;
  ghost: boolean;
}

function FloorSlabs({ floor, floorBelow, ghost }: FloorSlabsProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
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

  const slabMaterial = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: ghost ? '#5B8FB9' : '#DFD6C5',
      roughness: 0.88,
      metalness: 0.0,
      transparent: ghost,
      opacity: ghost ? 0.1 : 1,
      depthWrite: !ghost,
    });
  }, [ghost]);

  useEffect(() => {
    return () => {
      slabMaterial.dispose();
    };
  }, [slabMaterial]);

  if (rooms.length === 0) return null;

  return (
    <group>
      {slabGeometries.map((geom, i) => (
        <mesh
          key={rooms[i]!.id}
          geometry={geom}
          material={slabMaterial}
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
            if (ghost || activeTool !== 'measure') return;
            e.stopPropagation();
            recordMeasurePoint({
              x: Math.round(e.point.x / MM_TO_M),
              y: 0,
              z: Math.round(e.point.z / MM_TO_M),
            });
          }}
        />
      ))}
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
      <FloorSlabs floor={floor} floorBelow={floorBelow} ghost={ghost} />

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
            selected={isSelected}
            ghost={ghost}
            onSelect={() => setSelection({ kind: 'wall', id: wall.id })}
          />
        );
      })}
    </group>
  );
}
