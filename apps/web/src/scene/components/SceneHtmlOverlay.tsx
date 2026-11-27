import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  computeFloorElevationsMm,
  detectRooms,
  formatArea,
  formatLength,
  wallDirection,
  wallLengthMm,
} from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;

type ProjectionListener = (vpMatrix: THREE.Matrix4, width: number, height: number) => void;
const projectionListeners = new Set<ProjectionListener>();
let lastProjection: { vpMatrix: THREE.Matrix4; width: number; height: number } | null = null;

export interface LiveDrawBadgeState {
  worldPos: [number, number, number];
  text: string;
  accentText?: string;
}

type DrawBadgeListener = (badge: LiveDrawBadgeState | null) => void;
const drawBadgeListeners = new Set<DrawBadgeListener>();

export function publishLiveDrawBadge(badge: LiveDrawBadgeState | null): void {
  drawBadgeListeners.forEach((fn) => fn(badge));
}

/**
 * Runs inside R3F <Canvas> at 60fps to sync camera view-projection matrix to DOM overlays
 * without using @react-three/drei <Html> (avoiding React 19 createRoot unmount races).
 */
export function ProjectionSync() {
  const { camera, size } = useThree();
  const vpMatrix = useMemo(() => new THREE.Matrix4(), []);

  useFrame(() => {
    camera.updateMatrixWorld();
    vpMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    lastProjection = { vpMatrix, width: size.width, height: size.height };
    projectionListeners.forEach((fn) => fn(vpMatrix, size.width, size.height));
  });

  return null;
}

function ProjectedPin({
  position,
  children,
  className = '',
  interactive = false,
}: {
  position: [number, number, number];
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const posRef = useRef(position);
  posRef.current = position;

  useLayoutEffect(() => {
    const vec = new THREE.Vector3();
    const update: ProjectionListener = (vpMatrix, width, height) => {
      const el = elRef.current;
      if (!el || width <= 0 || height <= 0) return;

      const [wx, wy, wz] = posRef.current;
      vec.set(wx, wy, wz).applyMatrix4(vpMatrix);

      if (vec.z < -1 || vec.z > 1 || !Number.isFinite(vec.x) || !Number.isFinite(vec.y)) {
        el.style.display = 'none';
        return;
      }

      const x = (vec.x * 0.5 + 0.5) * width;
      const y = (-vec.y * 0.5 + 0.5) * height;
      el.style.display = 'block';
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    };

    if (lastProjection) {
      update(lastProjection.vpMatrix, lastProjection.width, lastProjection.height);
    }

    projectionListeners.add(update);
    return () => {
      projectionListeners.delete(update);
    };
  }, []);

  return (
    <div
      ref={elRef}
      style={{ position: 'absolute', top: 0, left: 0, display: 'none' }}
      className={`${interactive ? 'pointer-events-auto' : 'pointer-events-none'} ${className}`}
    >
      {children}
    </div>
  );
}

export function SceneHtmlOverlay() {
  const project = useEditorStore((s) => s.project);
  const selection = useEditorStore((s) => s.selection);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const showRoomAreas = useEditorStore((s) => s.display.showRoomAreas);
  const activeTool = useEditorStore((s) => s.activeTool);
  const setSelection = useEditorStore((s) => s.setSelection);

  const [drawBadge, setDrawBadge] = useState<LiveDrawBadgeState | null>(null);

  useEffect(() => {
    drawBadgeListeners.add(setDrawBadge);
    return () => {
      drawBadgeListeners.delete(setDrawBadge);
    };
  }, []);

  const activeFloor = useMemo(() => {
    if (!project) return null;
    return project.floors.find((f) => f.id === project.activeFloorId) ?? project.floors[0] ?? null;
  }, [project]);

  const elevationMm = useMemo(() => {
    if (!project || !activeFloor) return 0;
    return computeFloorElevationsMm(project.floors).get(activeFloor.id) ?? 0;
  }, [project, activeFloor]);

  const rooms = useMemo(
    () => (activeFloor ? detectRooms(activeFloor.walls, activeFloor.roomOverrides) : []),
    [activeFloor],
  );

  if (!project || !activeFloor) return null;

  const yM = elevationMm * MM_TO_M;
  const roomLabelYM =
    cameraMode === 'orbit' ? yM + activeFloor.ceilingHeightMm * MM_TO_M * 0.42 : yM + 0.04;
  const unitSystem = project.unitSystem;

  const selectedWall =
    selection?.kind === 'wall'
      ? activeFloor.walls.find((w) => w.id === selection.id) ?? null
      : null;

  const selectedOpening =
    selection?.kind === 'opening'
      ? activeFloor.openings.find((o) => o.id === selection.id) ?? null
      : null;
  const openingWall = selectedOpening
    ? activeFloor.walls.find((w) => w.id === selectedOpening.wallId) ?? null
    : null;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {/* Room Labels */}
      {showRoomAreas &&
        rooms.map((room) => {
          const isSelected = selection?.kind === 'room' && selection.id === room.id;
          return (
            <ProjectedPin
              key={room.id}
              position={[room.centroid.x * MM_TO_M, roomLabelYM, room.centroid.z * MM_TO_M]}
              interactive={activeTool === 'select'}
            >
              <button
                type="button"
                onClick={() => {
                  if (activeTool !== 'select') return;
                  setSelection({ kind: 'room', id: room.id });
                }}
                className={`flex flex-col items-center rounded-md px-2 py-1 text-center transition-colors ${
                  isSelected
                    ? 'border border-[#2F5FD0]/60 bg-[#FFFFFF]/95 shadow-xs'
                    : 'border border-transparent bg-[#FFFFFF]/65 hover:border-[#D4D0C7] hover:bg-[#FFFFFF]/92'
                }`}
                style={{ backdropFilter: 'blur(4px)' }}
              >
                <span className="text-[11px] font-medium tracking-[-0.01em] text-[#18181B] whitespace-nowrap">
                  {room.name}
                </span>
                <span className="font-mono-num text-[10px] font-medium text-[#57534E] whitespace-nowrap">
                  {formatArea(room.areaMm2, unitSystem)}
                </span>
              </button>
            </ProjectedPin>
          );
        })}

      {/* Selected Wall Measurement Badge */}
      {selectedWall && (
        <ProjectedPin
          position={[
            ((selectedWall.start.x + selectedWall.end.x) * 0.5) * MM_TO_M,
            yM + selectedWall.heightMm * MM_TO_M + 0.18,
            ((selectedWall.start.z + selectedWall.end.z) * 0.5) * MM_TO_M,
          ]}
        >
          <div className="font-mono-num rounded border border-[#2F5FD0]/35 bg-[#FFFFFF]/95 px-2 py-0.5 text-[11px] font-medium text-[#2F5FD0] shadow-xs whitespace-nowrap">
            {formatLength(wallLengthMm(selectedWall), unitSystem)} · {selectedWall.thicknessMm / 10} cm
          </div>
        </ProjectedPin>
      )}

      {/* Selected Opening Wall-End Clearances */}
      {selectedOpening && openingWall && (() => {
        const dir = wallDirection(openingWall);
        const totalLenMm = wallLengthMm(openingWall);
        const distLeftMm = selectedOpening.offsetAlongWallMm;
        const distRightMm = Math.max(
          0,
          Math.round(totalLenMm - (selectedOpening.offsetAlongWallMm + selectedOpening.widthMm)),
        );
        const leftMidMm = distLeftMm * 0.5;
        const rightMidMm = selectedOpening.offsetAlongWallMm + selectedOpening.widthMm + distRightMm * 0.5;

        return (
          <>
            <ProjectedPin
              position={[
                (openingWall.start.x + dir.x * leftMidMm) * MM_TO_M,
                yM + 0.35,
                (openingWall.start.z + dir.z * leftMidMm) * MM_TO_M,
              ]}
            >
              <div className="font-mono-num rounded border border-[#2F5FD0]/35 bg-[#FFFFFF]/95 px-1.5 py-0.5 text-[10px] font-medium text-[#2F5FD0] shadow-xs whitespace-nowrap">
                ← {formatLength(distLeftMm, unitSystem)}
              </div>
            </ProjectedPin>
            <ProjectedPin
              position={[
                (openingWall.start.x + dir.x * rightMidMm) * MM_TO_M,
                yM + 0.35,
                (openingWall.start.z + dir.z * rightMidMm) * MM_TO_M,
              ]}
            >
              <div className="font-mono-num rounded border border-[#2F5FD0]/35 bg-[#FFFFFF]/95 px-1.5 py-0.5 text-[10px] font-medium text-[#2F5FD0] shadow-xs whitespace-nowrap">
                {formatLength(distRightMm, unitSystem)} →
              </div>
            </ProjectedPin>
          </>
        );
      })()}

      {/* Live Wall/Room Drawing Dimension Badge */}
      {drawBadge && (
        <ProjectedPin position={drawBadge.worldPos}>
          <div className="font-mono-num rounded-md border border-[#1C1917]/20 bg-[#1C1917]/90 px-2 py-0.5 text-[11px] font-medium text-white shadow-sm whitespace-nowrap">
            {drawBadge.accentText ? (
              <span className="text-[#4ADE80]">{drawBadge.accentText}</span>
            ) : (
              drawBadge.text
            )}
          </div>
        </ProjectedPin>
      )}
    </div>
  );
}
