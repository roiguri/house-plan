import { useEffect, useMemo } from 'react';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import {
  computeItemDistanceCallouts,
  evaluateFloorClearances,
  type Floor,
  type PlacedItem,
  type Point2DMm,
} from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;

function ClearanceZoneFill({
  polygon,
  color,
  opacity,
}: {
  polygon: Point2DMm[];
  color: string;
  opacity: number;
}) {
  const geometry = useMemo(() => {
    if (polygon.length < 3) return null;
    const shape = new THREE.Shape();
    shape.moveTo(polygon[0]!.x * MM_TO_M, -polygon[0]!.z * MM_TO_M);
    for (let i = 1; i < polygon.length; i++) {
      shape.lineTo(polygon[i]!.x * MM_TO_M, -polygon[i]!.z * MM_TO_M);
    }
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }, [polygon]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  const outlinePts = useMemo<[number, number, number][]>(() => {
    if (polygon.length < 3) return [];
    const pts = polygon.map((p): [number, number, number] => [p.x * MM_TO_M, 0.018, p.z * MM_TO_M]);
    pts.push([polygon[0]!.x * MM_TO_M, 0.018, polygon[0]!.z * MM_TO_M]);
    return pts;
  }, [polygon]);

  if (!geometry) return null;

  return (
    <group>
      <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]}>
        <meshBasicMaterial
          color={color}
          transparent
          opacity={opacity}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <Line
        points={outlinePts}
        color={color}
        lineWidth={1.6}
        dashed
        dashSize={0.14}
        gapSize={0.08}
      />
    </group>
  );
}

interface CadOverlays3DProps {
  floor: Floor;
  elevationMm: number;
  placedItems: PlacedItem[];
}

export function CadOverlays3D({ floor, elevationMm, placedItems }: CadOverlays3DProps) {
  const selection = useEditorStore((s) => s.selection);
  const display = useEditorStore((s) => s.display);
  const placingCatalogItemId = useEditorStore((s) => s.placingCatalogItemId);
  const isDraggingHandle = useEditorStore((s) => s.isDraggingHandle);
  const activeTool = useEditorStore((s) => s.activeTool);
  const activeSnapGuides = useEditorStore((s) => s.activeSnapGuides);
  const measureStart = useEditorStore((s) => s.measureStart);
  const measureEnd = useEditorStore((s) => s.measureEnd);
  const measureHover = useEditorStore((s) => s.measureHover);

  const selectedItem = useMemo(() => {
    if (selection?.kind !== 'item') return null;
    return placedItems.find((i) => i.id === selection.id) ?? null;
  }, [selection, placedItems]);

  const callouts = useMemo(() => {
    if (!selectedItem) return [];
    return computeItemDistanceCallouts(selectedItem, floor.walls, placedItems);
  }, [selectedItem, floor.walls, placedItems]);

  const clearancesVisible =
    display.showClearances || Boolean(placingCatalogItemId) || isDraggingHandle;

  const clearanceIssues = useMemo(() => {
    if (!clearancesVisible || placedItems.length === 0) return [];
    return evaluateFloorClearances(floor, placedItems);
  }, [clearancesVisible, floor, placedItems]);

  const activeMeasureEnd = activeTool === 'measure' ? measureEnd ?? measureHover : null;

  return (
    <group position={[0, elevationMm * MM_TO_M, 0]}>
      {/* Live snap alignment / wall flush guides */}
      {activeSnapGuides.map((guide, i) => (
        <Line
          key={`snap-${i}`}
          points={[
            [guide.from.x * MM_TO_M, 0.024, guide.from.z * MM_TO_M],
            [guide.to.x * MM_TO_M, 0.024, guide.to.z * MM_TO_M],
          ]}
          color={guide.kind === 'align' ? '#2F5FD0' : '#1E7F5C'}
          lineWidth={1.8}
          dashed
          dashSize={0.15}
          gapSize={0.08}
        />
      ))}

      {/* Live clickable distance witness lines for selected placed item */}
      {callouts.map((c) => {
        const y = 0.026;
        const tickHalf = 0.07;
        const tickFromA: [number, number, number] =
          c.axis === 'x'
            ? [c.from.x * MM_TO_M, y, c.from.z * MM_TO_M - tickHalf]
            : [c.from.x * MM_TO_M - tickHalf, y, c.from.z * MM_TO_M];
        const tickFromB: [number, number, number] =
          c.axis === 'x'
            ? [c.from.x * MM_TO_M, y, c.from.z * MM_TO_M + tickHalf]
            : [c.from.x * MM_TO_M + tickHalf, y, c.from.z * MM_TO_M];
        const tickToA: [number, number, number] =
          c.axis === 'x'
            ? [c.to.x * MM_TO_M, y, c.to.z * MM_TO_M - tickHalf]
            : [c.to.x * MM_TO_M - tickHalf, y, c.to.z * MM_TO_M];
        const tickToB: [number, number, number] =
          c.axis === 'x'
            ? [c.to.x * MM_TO_M, y, c.to.z * MM_TO_M + tickHalf]
            : [c.to.x * MM_TO_M + tickHalf, y, c.to.z * MM_TO_M];

        return (
          <group key={c.id}>
            <Line
              points={[
                [c.from.x * MM_TO_M, y, c.from.z * MM_TO_M],
                [c.to.x * MM_TO_M, y, c.to.z * MM_TO_M],
              ]}
              color="#2F5FD0"
              lineWidth={1.6}
            />
            <Line points={[tickFromA, tickFromB]} color="#2F5FD0" lineWidth={1.6} />
            <Line points={[tickToA, tickToB]} color="#2F5FD0" lineWidth={1.6} />
          </group>
        );
      })}

      {/* Real-time collision, door-swing, pull-out, and walkway clearance overlays */}
      {clearanceIssues.map((issue) => (
        <ClearanceZoneFill
          key={issue.id}
          polygon={issue.zonePolygon}
          color={issue.severity === 'error' ? '#C83232' : '#B45309'}
          opacity={issue.severity === 'error' ? 0.16 : 0.14}
        />
      ))}

      {/* 3D Tape-Measure overlay */}
      {activeTool === 'measure' && measureStart && (
        <group>
          <mesh
            position={[
              measureStart.x * MM_TO_M,
              measureStart.y * MM_TO_M + 0.02,
              measureStart.z * MM_TO_M,
            ]}
          >
            <sphereGeometry args={[0.055, 16, 16]} />
            <meshBasicMaterial color="#2F5FD0" />
          </mesh>

          {activeMeasureEnd && (
            <>
              <mesh
                position={[
                  activeMeasureEnd.x * MM_TO_M,
                  activeMeasureEnd.y * MM_TO_M + 0.02,
                  activeMeasureEnd.z * MM_TO_M,
                ]}
              >
                <sphereGeometry args={[0.055, 16, 16]} />
                <meshBasicMaterial color="#2F5FD0" />
              </mesh>
              <Line
                points={[
                  [
                    measureStart.x * MM_TO_M,
                    measureStart.y * MM_TO_M + 0.02,
                    measureStart.z * MM_TO_M,
                  ],
                  [
                    activeMeasureEnd.x * MM_TO_M,
                    activeMeasureEnd.y * MM_TO_M + 0.02,
                    activeMeasureEnd.z * MM_TO_M,
                  ],
                ]}
                color="#2F5FD0"
                lineWidth={2.5}
              />
              {Math.abs(activeMeasureEnd.y - measureStart.y) >= 15 && (
                <Line
                  points={[
                    [
                      measureStart.x * MM_TO_M,
                      measureStart.y * MM_TO_M + 0.02,
                      measureStart.z * MM_TO_M,
                    ],
                    [
                      activeMeasureEnd.x * MM_TO_M,
                      measureStart.y * MM_TO_M + 0.02,
                      activeMeasureEnd.z * MM_TO_M,
                    ],
                    [
                      activeMeasureEnd.x * MM_TO_M,
                      activeMeasureEnd.y * MM_TO_M + 0.02,
                      activeMeasureEnd.z * MM_TO_M,
                    ],
                  ]}
                  color="#57534E"
                  lineWidth={1.3}
                  dashed
                  dashSize={0.12}
                  gapSize={0.07}
                />
              )}
            </>
          )}
        </group>
      )}
    </group>
  );
}
