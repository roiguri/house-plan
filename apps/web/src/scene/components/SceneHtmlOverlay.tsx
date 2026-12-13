import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  applyDistanceCalloutEdit,
  compute3DMeasure,
  computeFloorElevationsMm,
  computeItemDistanceCallouts,
  computeOpeningWallSegment,
  detectRooms,
  evaluateFloorClearances,
  formatArea,
  formatLength,
  getActiveVariant,
  getPlannedChangesFor,
  parseLength,
  wallDirection,
  wallLengthMm,
  type DistanceCallout,
} from '@house-plan/shared';
import { getEffectiveFloorPlacedItems, useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;

type ProjectionListener = (vpMatrix: THREE.Matrix4, width: number, height: number) => void;
const projectionListeners = new Set<ProjectionListener>();
let lastProjection: { vpMatrix: THREE.Matrix4; width: number; height: number } | null = null;

export interface LiveDrawBadgeState {
  worldPos: [number, number, number];
  text: string;
  accentText?: string;
  tone?: 'default' | 'warning';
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
  offsetYpx = 0,
}: {
  position: [number, number, number];
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  offsetYpx?: number;
}) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const posRef = useRef(position);
  posRef.current = position;
  const offsetRef = useRef(offsetYpx);
  offsetRef.current = offsetYpx;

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
      const y = (-vec.y * 0.5 + 0.5) * height + offsetRef.current;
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
  const focusedRoomId = useEditorStore((s) => s.focusedRoomId);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const showRoomAreas = useEditorStore((s) => s.display.showRoomAreas);
  const showClearances = useEditorStore((s) => s.display.showClearances);
  const placingCatalogItemId = useEditorStore((s) => s.placingCatalogItemId);
  const isDraggingHandle = useEditorStore((s) => s.isDraggingHandle);
  const activeTool = useEditorStore((s) => s.activeTool);
  const activePaintMaterialId = useEditorStore((s) => s.activePaintMaterialId);
  const mepPlacementKind = useEditorStore((s) => s.mepPlacementKind);
  const measureStart = useEditorStore((s) => s.measureStart);
  const measureEnd = useEditorStore((s) => s.measureEnd);
  const measureHover = useEditorStore((s) => s.measureHover);
  const plannedChangePreviewItemId = useEditorStore((s) => s.plannedChangePreviewItemId);
  const setSelection = useEditorStore((s) => s.setSelection);
  const movePlacedItem = useEditorStore((s) => s.movePlacedItem);
  const updateOpening = useEditorStore((s) => s.updateOpening);
  const pushToast = useEditorStore((s) => s.pushToast);

  const [drawBadge, setDrawBadge] = useState<LiveDrawBadgeState | null>(null);
  const [editingCalloutId, setEditingCalloutId] = useState<string | null>(null);
  const [calloutDraft, setCalloutDraft] = useState('');
  const [editingOpeningSide, setEditingOpeningSide] = useState<'left' | 'right' | 'floor' | null>(
    null,
  );
  const [openingDistDraft, setOpeningDistDraft] = useState('');

  useEffect(() => {
    setEditingCalloutId(null);
    setEditingOpeningSide(null);
  }, [selection?.kind, selection?.id]);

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

  const rooms = useMemo(() => {
    if (!activeFloor) return [];
    const all = detectRooms(activeFloor.walls, activeFloor.roomOverrides);
    return focusedRoomId ? all.filter((r) => r.id === focusedRoomId) : all;
  }, [activeFloor, focusedRoomId]);

  const placedItems = useMemo(
    () =>
      project && activeFloor
        ? getEffectiveFloorPlacedItems(project, activeFloor.id, plannedChangePreviewItemId)
        : [],
    [project, activeFloor, plannedChangePreviewItemId],
  );

  const replacedBadges = useMemo(() => {
    if (
      !project ||
      !activeFloor ||
      plannedChangePreviewItemId ||
      cameraMode === 'walk' ||
      selection?.kind !== 'item'
    ) {
      return [];
    }
    const visibleIds = new Set(placedItems.map((p) => p.id));
    const variant = getActiveVariant(project);
    const changes = getPlannedChangesFor(variant, selection.id);
    return changes.replaces
      .filter((r) => r.item.floorId === activeFloor.id && visibleIds.has(r.item.id))
      .map((r) => r.item);
  }, [project, activeFloor, placedItems, plannedChangePreviewItemId, cameraMode, selection]);

  const selectedItem = useMemo(() => {
    if (selection?.kind !== 'item') return null;
    return placedItems.find((i) => i.id === selection.id) ?? null;
  }, [selection, placedItems]);

  const distanceCallouts = useMemo(() => {
    if (!activeFloor || !selectedItem) return [];
    return computeItemDistanceCallouts(selectedItem, activeFloor.walls, placedItems);
  }, [activeFloor, selectedItem, placedItems]);

  const clearancesVisible =
    showClearances || Boolean(placingCatalogItemId) || isDraggingHandle;

  const clearanceBadges = useMemo(() => {
    if (!activeFloor || !clearancesVisible || placedItems.length === 0) return [];
    const raw = evaluateFloorClearances(activeFloor, placedItems);
    const placedAnchors: Array<{ x: number; z: number }> = [];
    return raw.slice(0, 6).map((issue) => {
      let overlapCount = 0;
      for (const prev of placedAnchors) {
        if (Math.hypot(prev.x - issue.anchor.x, prev.z - issue.anchor.z) < 1100) {
          overlapCount += 1;
        }
      }
      placedAnchors.push(issue.anchor);
      return {
        issue,
        offsetYpx: -overlapCount * 32,
      };
    });
  }, [activeFloor, clearancesVisible, placedItems]);

  if (!project || !activeFloor) return null;

  const commitCalloutEdit = (callout: DistanceCallout) => {
    setEditingCalloutId(null);
    if (!selectedItem) return;
    if (selectedItem.locked) {
      pushToast('warning', 'Item is locked — unlock it in the Inspector to move.');
      return;
    }
    const parsedMm = parseLength(calloutDraft, project.unitSystem);
    if (parsedMm === null || parsedMm < 0) return;
    const nextPos = applyDistanceCalloutEdit(selectedItem, callout, parsedMm);
    movePlacedItem(
      selectedItem.id,
      nextPos,
      selectedItem.elevationMm,
      selectedItem.rotationDeg,
      true,
    );
  };

  const activeMeasureEnd = activeTool === 'measure' ? measureEnd ?? measureHover : null;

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
              interactive={activeTool === 'select' && !activePaintMaterialId && !mepPlacementKind}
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
          <div
            className={`font-mono-num inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium shadow-xs whitespace-nowrap ${
              selectedWall.locked
                ? 'border-[#B45309]/45 bg-[#FFFBEB]/95 text-[#B45309]'
                : 'border-[#2F5FD0]/35 bg-[#FFFFFF]/95 text-[#2F5FD0]'
            }`}
          >
            {selectedWall.locked && <Lock className="h-3 w-3 shrink-0" />}
            <span>
              {selectedWall.locked ? 'Locked · ' : ''}
              {formatLength(wallLengthMm(selectedWall), unitSystem)} · {selectedWall.thicknessMm / 10} cm
            </span>
          </div>
        </ProjectedPin>
      )}

      {/* Selected Opening Wall-End Clearances (room-local clear segment, clickable to type exact distance from either side) */}
      {selectedOpening && openingWall && activeFloor && (() => {
        const dir = wallDirection(openingWall);
        const seg = computeOpeningWallSegment(selectedOpening, openingWall, activeFloor.walls);
        const distLeftMm = seg.distFromStartMm;
        const distRightMm = seg.distFromEndMm;
        const leftMidMm = seg.segmentStartMm + distLeftMm * 0.5;
        const rightMidMm = selectedOpening.offsetAlongWallMm + selectedOpening.widthMm + distRightMm * 0.5;
        const winCenterMm = selectedOpening.offsetAlongWallMm + selectedOpening.widthMm * 0.5;

        const commitOpeningSideEdit = (side: 'left' | 'right' | 'floor') => {
          const parsedMm = parseLength(openingDistDraft, unitSystem);
          setEditingOpeningSide(null);
          if (parsedMm === null || parsedMm < 0) return;
          if (side === 'floor') {
            updateOpening(selectedOpening.id, { sillHeightMm: Math.round(parsedMm) });
            return;
          }
          const nextOffset =
            side === 'left'
              ? Math.round(seg.segmentStartMm + parsedMm)
              : Math.max(
                  seg.segmentStartMm,
                  Math.round(seg.segmentEndMm - selectedOpening.widthMm - parsedMm),
                );
          updateOpening(selectedOpening.id, { offsetAlongWallMm: nextOffset });
        };

        return (
          <>
            <ProjectedPin
              position={[
                (openingWall.start.x + dir.x * leftMidMm) * MM_TO_M,
                yM + 0.35,
                (openingWall.start.z + dir.z * leftMidMm) * MM_TO_M,
              ]}
              interactive
            >
              {editingOpeningSide === 'left' ? (
                <input
                  type="text"
                  autoFocus
                  aria-label="Distance from wall start"
                  value={openingDistDraft}
                  onChange={(e) => setOpeningDistDraft(e.target.value)}
                  onBlur={() => commitOpeningSideEdit('left')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitOpeningSideEdit('left');
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setEditingOpeningSide(null);
                    }
                  }}
                  className="font-mono-num w-20 rounded border border-[#2F5FD0] bg-[#FFFFFF] px-1.5 py-0.5 text-center text-[11px] font-semibold text-[#18181B] shadow-sm outline-none"
                />
              ) : (
                <button
                  type="button"
                  title="Click to type exact distance from wall start"
                  onClick={() => {
                    if (selectedOpening.locked) {
                      pushToast('warning', 'Opening is locked — unlock it in the Inspector to move.');
                      return;
                    }
                    setOpeningDistDraft(formatLength(distLeftMm, unitSystem));
                    setEditingOpeningSide('left');
                  }}
                  className="font-mono-num rounded border border-[#2F5FD0]/40 bg-[#FFFFFF]/95 px-1.5 py-0.5 text-[10.5px] font-semibold text-[#2F5FD0] shadow-xs whitespace-nowrap transition-colors hover:border-[#2F5FD0] hover:bg-[#EDF2FA]"
                >
                  ← {formatLength(distLeftMm, unitSystem)}
                </button>
              )}
            </ProjectedPin>
            <ProjectedPin
              position={[
                (openingWall.start.x + dir.x * rightMidMm) * MM_TO_M,
                yM + 0.35,
                (openingWall.start.z + dir.z * rightMidMm) * MM_TO_M,
              ]}
              interactive
            >
              {editingOpeningSide === 'right' ? (
                <input
                  type="text"
                  autoFocus
                  aria-label="Distance from wall end"
                  value={openingDistDraft}
                  onChange={(e) => setOpeningDistDraft(e.target.value)}
                  onBlur={() => commitOpeningSideEdit('right')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitOpeningSideEdit('right');
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setEditingOpeningSide(null);
                    }
                  }}
                  className="font-mono-num w-20 rounded border border-[#2F5FD0] bg-[#FFFFFF] px-1.5 py-0.5 text-center text-[11px] font-semibold text-[#18181B] shadow-sm outline-none"
                />
              ) : (
                <button
                  type="button"
                  title="Click to type exact distance from wall end"
                  onClick={() => {
                    if (selectedOpening.locked) {
                      pushToast('warning', 'Opening is locked — unlock it in the Inspector to move.');
                      return;
                    }
                    setOpeningDistDraft(formatLength(distRightMm, unitSystem));
                    setEditingOpeningSide('right');
                  }}
                  className="font-mono-num rounded border border-[#2F5FD0]/40 bg-[#FFFFFF]/95 px-1.5 py-0.5 text-[10.5px] font-semibold text-[#2F5FD0] shadow-xs whitespace-nowrap transition-colors hover:border-[#2F5FD0] hover:bg-[#EDF2FA]"
                >
                  {formatLength(distRightMm, unitSystem)} →
                </button>
              )}
            </ProjectedPin>
            {selectedOpening.kind === 'window' && (
              <ProjectedPin
                position={[
                  (openingWall.start.x + dir.x * winCenterMm) * MM_TO_M,
                  yM + Math.max(0.22, selectedOpening.sillHeightMm * 0.5 * MM_TO_M),
                  (openingWall.start.z + dir.z * winCenterMm) * MM_TO_M,
                ]}
                interactive
              >
                {editingOpeningSide === 'floor' ? (
                  <input
                    type="text"
                    autoFocus
                    aria-label="Distance from floor"
                    value={openingDistDraft}
                    onChange={(e) => setOpeningDistDraft(e.target.value)}
                    onBlur={() => commitOpeningSideEdit('floor')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitOpeningSideEdit('floor');
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setEditingOpeningSide(null);
                      }
                    }}
                    className="font-mono-num w-20 rounded border border-[#2F5FD0] bg-[#FFFFFF] px-1.5 py-0.5 text-center text-[11px] font-semibold text-[#18181B] shadow-sm outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    title="Click to type exact distance from floor"
                    onClick={() => {
                      if (selectedOpening.locked) {
                        pushToast('warning', 'Window is locked — unlock it in the Inspector to move.');
                        return;
                      }
                      setOpeningDistDraft(formatLength(selectedOpening.sillHeightMm, unitSystem));
                      setEditingOpeningSide('floor');
                    }}
                    className="font-mono-num rounded border border-[#2F5FD0]/40 bg-[#FFFFFF]/95 px-1.5 py-0.5 text-[10.5px] font-semibold text-[#2F5FD0] shadow-xs whitespace-nowrap transition-colors hover:border-[#2F5FD0] hover:bg-[#EDF2FA]"
                  >
                    ↑ {formatLength(selectedOpening.sillHeightMm, unitSystem)}
                  </button>
                )}
              </ProjectedPin>
            )}
          </>
        );
      })()}

      {/* Selected Item Lock Badge */}
      {selectedItem?.locked && (
        <ProjectedPin
          position={[
            selectedItem.position.x * MM_TO_M,
            yM + (selectedItem.elevationMm + selectedItem.heightMm) * MM_TO_M + 0.22,
            selectedItem.position.z * MM_TO_M,
          ]}
        >
          <div className="inline-flex items-center gap-1 rounded-full border border-[#B45309]/45 bg-[#FFFBEB]/96 px-2 py-0.5 text-[11px] font-semibold text-[#B45309] shadow-xs whitespace-nowrap">
            <Lock className="h-3 w-3 shrink-0" />
            <span>Locked</span>
          </div>
        </ProjectedPin>
      )}

      {/* Selected Item Pending 3D Mesh Job Indicator */}
      {selectedItem?.pendingMeshJobId && (
        <ProjectedPin
          position={[
            selectedItem.position.x * MM_TO_M,
            yM + (selectedItem.elevationMm + selectedItem.heightMm) * MM_TO_M + 0.34,
            selectedItem.position.z * MM_TO_M,
          ]}
        >
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#2F5FD0]/40 bg-[#EDF2FA]/96 px-2.5 py-0.5 text-[11px] font-medium text-[#2F5FD0] shadow-xs whitespace-nowrap">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#2F5FD0]" />
            <span>Upgrading HD 3D mesh…</span>
          </div>
        </ProjectedPin>
      )}

      {/* Live Clickable & Editable Distance Callout Pills for Selected Item */}
      {selectedItem &&
        distanceCallouts.map((callout) => {
          const midX = (callout.from.x + callout.to.x) * 0.5 * MM_TO_M;
          const midZ = (callout.from.z + callout.to.z) * 0.5 * MM_TO_M;
          const isEditing = editingCalloutId === callout.id;
          return (
            <ProjectedPin
              key={callout.id}
              position={[midX, yM + 0.08, midZ]}
              interactive
            >
              {isEditing ? (
                <input
                  type="text"
                  autoFocus
                  aria-label="Edit distance gap"
                  value={calloutDraft}
                  onChange={(e) => setCalloutDraft(e.target.value)}
                  onBlur={() => commitCalloutEdit(callout)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitCalloutEdit(callout);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setEditingCalloutId(null);
                    }
                  }}
                  className="font-mono-num w-20 rounded border border-[#2F5FD0] bg-[#FFFFFF] px-1.5 py-0.5 text-center text-[11px] font-semibold text-[#18181B] shadow-sm outline-none"
                />
              ) : (
                <button
                  type="button"
                  title={`Click to set exact distance to ${callout.targetLabel}`}
                  onClick={() => {
                    if (selectedItem.locked) {
                      pushToast('warning', 'Item is locked — unlock it in the Inspector to move.');
                      return;
                    }
                    setCalloutDraft(formatLength(callout.distanceMm, unitSystem));
                    setEditingCalloutId(callout.id);
                  }}
                  className="font-mono-num rounded border border-[#2F5FD0]/40 bg-[#FFFFFF]/95 px-1.5 py-0.5 text-[11px] font-semibold text-[#2F5FD0] shadow-xs whitespace-nowrap transition-colors hover:border-[#2F5FD0] hover:bg-[#EDF2FA]"
                >
                  {formatLength(callout.distanceMm, unitSystem)}
                </button>
              )}
            </ProjectedPin>
          );
        })}

      {/* Auto-offset Real-Time Clearance Warning Pills */}
      {clearanceBadges.map(({ issue, offsetYpx }) => {
        const isError = issue.severity === 'error';
        const metricLabel =
          issue.kind === 'narrow_walkway'
            ? `${formatLength(issue.overlapOrGapMm, unitSystem)} (min 80 cm)`
            : `${formatLength(issue.overlapOrGapMm, unitSystem)} overlap`;
        return (
          <ProjectedPin
            key={issue.id}
            position={[issue.anchor.x * MM_TO_M, yM + 0.65, issue.anchor.z * MM_TO_M]}
            interactive={activeTool === 'select'}
            offsetYpx={offsetYpx}
          >
            <button
              type="button"
              onClick={() => {
                if (activeTool === 'select' && issue.itemIds[0]) {
                  setSelection({ kind: 'item', id: issue.itemIds[0] });
                }
              }}
              className={`hidden md:flex items-center gap-1.5 rounded-full border bg-[#FFFFFF]/96 px-2.5 py-1 text-[11px] font-medium shadow-sm whitespace-nowrap transition-colors ${
                isError
                  ? 'border-[#C83232]/40 text-[#C83232] hover:border-[#C83232]'
                  : 'border-[#B45309]/40 text-[#B45309] hover:border-[#B45309]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isError ? 'bg-[#C83232]' : 'bg-[#B45309]'
                }`}
              />
              <span className="font-semibold text-[#18181B]">{issue.title}</span>
              <span className="font-mono-num">{metricLabel}</span>
            </button>
          </ProjectedPin>
        );
      })}

      {/* "replaced" labels for owned items replaced by the selected to-buy item */}
      {replacedBadges.map((item) => (
        <ProjectedPin
          key={`replaced-badge-${item.id}`}
          position={[
            item.position.x * MM_TO_M,
            yM + (item.elevationMm - (item.hangBelowMm ?? 0) + item.heightMm + 140) * MM_TO_M,
            item.position.z * MM_TO_M,
          ]}
        >
          <div className="rounded-full border border-[#C83232]/50 bg-[#C83232] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white uppercase shadow-sm whitespace-nowrap">
            replaced
          </div>
        </ProjectedPin>
      ))}

      {/* 3D Tape Measure Readout */}
      {activeTool === 'measure' && measureStart && activeMeasureEnd && (() => {
        const res = compute3DMeasure(measureStart, activeMeasureEnd);
        const mx = ((measureStart.x + activeMeasureEnd.x) * 0.5) * MM_TO_M;
        const my = yM + ((measureStart.y + activeMeasureEnd.y) * 0.5) * MM_TO_M + 0.14;
        const mz = ((measureStart.z + activeMeasureEnd.z) * 0.5) * MM_TO_M;
        return (
          <ProjectedPin position={[mx, my, mz]}>
            <div className="font-mono-num flex items-center gap-1.5 rounded-md border border-[#2F5FD0]/40 bg-[#FFFFFF]/96 px-2 py-0.5 text-[11px] font-semibold text-[#2F5FD0] shadow-sm whitespace-nowrap">
              <span>{formatLength(res.distanceMm, unitSystem)}</span>
              {res.verticalMm >= 10 && (
                <span className="text-[10px] font-medium text-[#57534E]">
                  (H {formatLength(res.horizontalMm, unitSystem)} · V {formatLength(res.verticalMm, unitSystem)})
                </span>
              )}
            </div>
          </ProjectedPin>
        );
      })()}

      {/* Live Wall/Room Drawing Dimension or Lock Feedback Badge */}
      {drawBadge && (
        <ProjectedPin position={drawBadge.worldPos}>
          {drawBadge.tone === 'warning' ? (
            <div className="inline-flex items-center gap-1 rounded-full border border-[#B45309]/45 bg-[#FFFBEB]/96 px-2.5 py-0.5 text-[11px] font-semibold text-[#B45309] shadow-sm whitespace-nowrap">
              <Lock className="h-3 w-3 shrink-0" />
              <span>{drawBadge.text}</span>
            </div>
          ) : (
            <div className="font-mono-num rounded-md border border-[#1C1917]/20 bg-[#1C1917]/90 px-2 py-0.5 text-[11px] font-medium text-white shadow-sm whitespace-nowrap">
              {drawBadge.accentText ? (
                <span className="text-[#4ADE80]">{drawBadge.accentText}</span>
              ) : (
                drawBadge.text
              )}
            </div>
          )}
        </ProjectedPin>
      )}
    </div>
  );
}
