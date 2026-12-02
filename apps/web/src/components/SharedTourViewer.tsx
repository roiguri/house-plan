import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Eye,
  Lightbulb,
  Loader2,
  Maximize2,
  Ruler,
  X,
} from 'lucide-react';
import {
  detectRooms,
  effectiveOpenAmount,
  ensureProjectVariants,
  formatArea,
  formatLength,
  formatPriceCents,
  getActiveVariant,
  getFloorPlacedItems,
  itemHasMotion,
  type ShareLink,
} from '@house-plan/shared';
import { apiClient } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import { StudioCanvas } from '../scene/components/StudioCanvas';
import { walkJoystickInput } from '../scene/components/SceneCameraRig';
import { WalkthroughHud } from './LightingStudyPanel';
import { MobileBottomDock, type MobileSheetId } from './mobile/MobileBottomDock';
import { MobileDisplaySheet } from './mobile/MobileDisplaySheet';
import { MobileLightingSheet } from './mobile/MobileLightingSheet';

interface SharedTourViewerProps {
  token: string;
}

function SharedTouchWalkJoystick() {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const maxRadius = 36;

  useEffect(() => {
    return () => {
      walkJoystickInput.forward = 0;
      walkJoystickInput.strafe = 0;
    };
  }, []);

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let dx = clientX - (rect.left + rect.width / 2);
    let dy = clientY - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnob({ x: dx, y: dy });
    const nx = dx / maxRadius;
    const ny = -dy / maxRadius;
    walkJoystickInput.strafe = Math.abs(nx) < 0.08 ? 0 : nx;
    walkJoystickInput.forward = Math.abs(ny) < 0.08 ? 0 : ny;
  };

  const reset = () => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0 });
    walkJoystickInput.forward = 0;
    walkJoystickInput.strafe = 0;
  };

  return (
    <div
      ref={padRef}
      role="application"
      aria-label="Walk movement joystick"
      className="pointer-events-auto absolute bottom-6 left-5 z-20 flex h-28 w-28 touch-none items-center justify-center rounded-full border border-[#E5E2DC] bg-[#FFFFFF]/80 shadow-lg backdrop-blur-md select-none sm:hidden"
      onPointerDown={(e) => {
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        reset();
      }}
      onPointerCancel={reset}
    >
      <div
        className="flex h-12 w-12 items-center justify-center rounded-full border border-[#2F5FD0]/40 bg-[#2F5FD0] text-[10px] font-bold text-white shadow-md"
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      >
        MOVE
      </div>
    </div>
  );
}

export function SharedTourViewer({ token }: SharedTourViewerProps) {
  const project = useEditorStore((s) => s.project);
  const openSharedProject = useEditorStore((s) => s.openSharedProject);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const setCameraMode = useEditorStore((s) => s.setCameraMode);
  const triggerFitCamera = useEditorStore((s) => s.triggerFitCamera);
  const placingWalkPin = useEditorStore((s) => s.placingWalkPin);
  const setPlacingWalkPin = useEditorStore((s) => s.setPlacingWalkPin);
  const display = useEditorStore((s) => s.display);
  const focusedRoomId = useEditorStore((s) => s.focusedRoomId);
  const activeTool = useEditorStore((s) => s.activeTool);
  const setTool = useEditorStore((s) => s.setTool);
  const measureStart = useEditorStore((s) => s.measureStart);
  const measureEnd = useEditorStore((s) => s.measureEnd);
  const clearMeasure = useEditorStore((s) => s.clearMeasure);
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);
  const updatePlacedItem = useEditorStore((s) => s.updatePlacedItem);

  const [shareMeta, setShareMeta] = useState<ShareLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeSheet, setActiveSheet] = useState<MobileSheetId>(null);
  const [pegmanDragPos, setPegmanDragPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);
    apiClient
      .getSharedProject(token)
      .then((payload) => {
        if (cancelled) return;
        setShareMeta(payload.share);
        openSharedProject(payload.project, payload.materials);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'This share link is invalid or has expired.',
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, openSharedProject]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const s = useEditorStore.getState();
      if (s.placingWalkPin) {
        s.setPlacingWalkPin(null);
      } else if (s.cameraMode === 'walk') {
        s.setCameraMode('orbit');
      } else if (s.activeTool === 'measure') {
        s.clearMeasure();
        s.setTool('view');
      } else if (s.selection) {
        s.setSelection(null);
      } else {
        setActiveSheet(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const normalized = useMemo(
    () => (project ? ensureProjectVariants(project) : null),
    [project],
  );
  const activeVariant = useMemo(
    () => (normalized ? getActiveVariant(normalized) : null),
    [normalized],
  );
  const activeFloor = useMemo(() => {
    if (!project) return null;
    return project.floors.find((f) => f.id === project.activeFloorId) ?? project.floors[0] ?? null;
  }, [project]);
  const rooms = useMemo(
    () => (activeFloor ? detectRooms(activeFloor.walls, activeFloor.roomOverrides) : []),
    [activeFloor],
  );

  const selectedRoom =
    selection?.kind === 'room' ? rooms.find((r) => r.id === selection.id) ?? null : null;
  const selectedItem =
    project && activeFloor && selection?.kind === 'item'
      ? getFloorPlacedItems(project, activeFloor.id).find((i) => i.id === selection.id) ?? null
      : null;

  const unit = project?.unitSystem ?? 'cm';

  if (loading) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[#F7F6F3] text-[#57534E]">
        <img
          src="/icons/icon-192.png"
          alt="House Plan"
          className="h-12 w-12 rounded-xl shadow-sm"
        />
        <div className="flex items-center gap-2 text-[13px] font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-[#2F5FD0]" />
          Loading 3D tour…
        </div>
      </div>
    );
  }

  if (errorMessage || !project || !normalized || !activeFloor) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#F7F6F3] p-6">
        <div className="w-full max-w-sm rounded-2xl border border-[#E5E2DC] bg-white p-6 text-center shadow-lg">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#FEF2F2] text-[#B91C1C]">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h1 className="text-[15px] font-semibold text-[#18181B]">Tour Unavailable</h1>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#57534E]">
            {errorMessage ?? 'This share link is invalid, expired, or has been revoked.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="shared-tour-viewer"
      className="fixed inset-0 flex flex-col bg-[#F4F3EF] text-[#18181B]"
    >
      {/* Clean Slim Shared Tour Top Bar */}
      <header className="z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#E5E2DC] bg-[#FFFFFF]/95 px-3 backdrop-blur-xs">
        <div className="flex min-w-0 items-center gap-2">
          <img
            src="/icons/icon-192.png"
            alt="House Plan"
            className="h-7 w-7 shrink-0 rounded-lg border border-black/10 object-cover"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13px] font-semibold text-[#18181B]">
                {project.name}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#EDF2FA] px-2 py-0.5 text-[10px] font-semibold text-[#2F5FD0]">
                <Eye className="h-2.5 w-2.5" />
                View Only
              </span>
            </div>
            {shareMeta?.label && (
              <div className="truncate text-[10px] text-[#8C877E]">{shareMeta.label}</div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex rounded-lg bg-[#EFECE6] p-0.5">
            <button
              type="button"
              onClick={() => setCameraMode('orbit')}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                cameraMode === 'orbit' ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#57534E]'
              }`}
            >
              3D
            </button>
            <button
              type="button"
              onClick={() => setCameraMode('top')}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                cameraMode === 'top' ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#57534E]'
              }`}
            >
              Plan
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                const startX = e.clientX;
                const startY = e.clientY;
                let dragging = false;

                const onMove = (ev: PointerEvent) => {
                  if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 6) {
                    dragging = true;
                    setActiveSheet(null);
                    setPlacingWalkPin('drag');
                  }
                  if (dragging) {
                    setPegmanDragPos({ x: ev.clientX, y: ev.clientY });
                  }
                };

                const finish = (cancelled: boolean) => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                  window.removeEventListener('pointercancel', onCancel);
                  setPegmanDragPos(null);
                  if (cancelled) {
                    if (dragging) setPlacingWalkPin(null);
                    return;
                  }
                  if (!dragging) {
                    setActiveSheet(null);
                    if (cameraMode === 'walk') {
                      setCameraMode('orbit');
                    } else if (placingWalkPin === 'click') {
                      setPlacingWalkPin(null);
                    } else {
                      setPlacingWalkPin('click');
                    }
                  }
                };
                const onUp = () => finish(false);
                const onCancel = () => finish(true);

                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                window.addEventListener('pointercancel', onCancel);
              }}
              aria-label="Drop Pegman to walk in any room"
              title="Drag & drop onto any room to walk inside (or click to pick a spot)"
              className={`touch-none flex items-center justify-center rounded-md px-1.5 py-1 transition-all select-none ${
                cameraMode === 'walk'
                  ? 'bg-white text-[#2F5FD0] shadow-xs'
                  : placingWalkPin
                    ? 'bg-[#FEF3C7] text-[#B45309] shadow-xs ring-1 ring-[#F59E0B]/50'
                    : 'text-[#D97706]'
              } ${placingWalkPin === 'drag' ? 'opacity-40' : 'cursor-grab'}`}
            >
              <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="currentColor" aria-hidden="true">
                <circle cx="10" cy="4.2" r="2.35" />
                <path d="M6.4 8.2c0-.9.75-1.6 1.65-1.6h3.9c.9 0 1.65.7 1.65 1.6v3.6a.9.9 0 0 1-1.8 0V9.1h-.5v8.1a1 1 0 0 1-2 0v-3.9h-.6v3.9a1 1 0 0 1-2 0V9.1h-.5v2.7a.9.9 0 0 1-1.8 0V8.2Z" />
              </svg>
            </button>
          </div>

          {pegmanDragPos && (
            <div
              className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full drop-shadow-md"
              style={{ left: pegmanDragPos.x, top: pegmanDragPos.y - 8 }}
            >
              <svg viewBox="0 0 24 24" className="h-8 w-8 -rotate-12 text-[#F59E0B]" fill="currentColor" aria-hidden="true">
                <circle cx="12" cy="5" r="2.8" stroke="#92400E" strokeWidth="1" />
                <path
                  d="M7.6 9.8c0-1.1.9-2 2-2h4.8c1.1 0 2 .9 2 2v4.3a1.05 1.05 0 0 1-2.1 0v-3.2h-.6v9.6a1.2 1.2 0 0 1-2.4 0v-4.6h-.6v4.6a1.2 1.2 0 0 1-2.4 0v-9.6h-.6v3.2a1.05 1.05 0 0 1-2.1 0V9.8Z"
                  stroke="#92400E"
                  strokeWidth="0.9"
                />
              </svg>
            </div>
          )}

          <button
            type="button"
            onClick={triggerFitCamera}
            aria-label="Fit view"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2DC] bg-white text-[#57534E] hover:text-[#18181B]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Full-Screen Interactive 3D Tour Canvas */}
      <div className="relative min-h-0 flex-1 overflow-hidden touch-none">
        <StudioCanvas />
        <WalkthroughHud />
        {cameraMode === 'walk' && <SharedTouchWalkJoystick />}

        {/* Active Measure HUD */}
        {activeTool === 'measure' && (() => {
          const distMm =
            measureStart && measureEnd
              ? Math.round(
                  Math.hypot(
                    measureEnd.x - measureStart.x,
                    measureEnd.y - measureStart.y,
                    measureEnd.z - measureStart.z,
                  ),
                )
              : null;
          return (
            <div className="pointer-events-auto absolute top-3 left-1/2 z-30 flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 items-center justify-between gap-2 rounded-xl border border-[#2F5FD0]/40 bg-[#FFFFFF]/96 px-3.5 py-2 shadow-md backdrop-blur-xs">
              <div className="flex min-w-0 items-center gap-2">
                <Ruler className="h-4 w-4 shrink-0 text-[#2F5FD0]" />
                <span className="truncate text-[12px] font-semibold text-[#18181B]">
                  {distMm !== null ? (
                    <span className="font-mono tabular-nums text-[#2F5FD0]">
                      {formatLength(distMm, unit)}
                    </span>
                  ) : measureStart ? (
                    'Click/tap second point'
                  ) : (
                    'Click/tap 2 points to measure'
                  )}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {measureStart && (
                  <button
                    type="button"
                    onClick={clearMeasure}
                    className="rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-[11px] font-semibold text-[#18181B]"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    clearMeasure();
                    setTool('view');
                  }}
                  className="rounded-lg bg-[#1C1917] px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  Done
                </button>
              </div>
            </div>
          );
        })()}

        {/* Clean Read-Only Selection Card */}
        {(selectedRoom || selectedItem) && !activeSheet && cameraMode !== 'walk' && (
          <div className="pointer-events-auto absolute right-3 bottom-20 left-3 z-20 mx-auto max-w-md rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF]/96 p-3 shadow-lg backdrop-blur-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold text-[#18181B]">
                  {selectedRoom ? selectedRoom.name : selectedItem?.name}
                </div>
                {selectedRoom && (
                  <div className="mt-0.5 font-mono text-[11.5px] tabular-nums text-[#57534E]">
                    {formatArea(selectedRoom.areaMm2, unit)} · Perimeter{' '}
                    {formatLength(Math.round(selectedRoom.perimeterMm), unit)}
                  </div>
                )}
                {selectedItem && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11.5px] tabular-nums text-[#57534E]">
                    <span>
                      {formatLength(selectedItem.widthMm, unit)} ×{' '}
                      {formatLength(selectedItem.depthMm, unit)} ×{' '}
                      {formatLength(selectedItem.heightMm, unit)}
                    </span>
                    {shareMeta?.showPrices && selectedItem.priceCents !== undefined && (
                      <span className="font-semibold text-[#1E7F5C]">
                        {formatPriceCents(selectedItem.priceCents, selectedItem.currency)}
                      </span>
                    )}
                    {shareMeta?.showPrices && selectedItem.productUrl && (
                      <a
                        href={selectedItem.productUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 font-sans font-medium text-[#2F5FD0] underline"
                      >
                        Link <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {selectedItem?.light && (
                  <button
                    type="button"
                    onClick={() =>
                      updatePlacedItem(selectedItem.id, {
                        lightOn: !(selectedItem.lightOn ?? true),
                      })
                    }
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      selectedItem.lightOn !== false
                        ? 'bg-[#FEF3C7] text-[#B45309]'
                        : 'bg-[#EFECE6] text-[#57534E]'
                    }`}
                  >
                    <Lightbulb className="h-3 w-3" />
                    {selectedItem.lightOn !== false ? 'On' : 'Off'}
                  </button>
                )}
                {selectedItem && itemHasMotion(selectedItem) && (
                  <button
                    type="button"
                    onClick={() =>
                      updatePlacedItem(selectedItem.id, {
                        openAmount: effectiveOpenAmount(selectedItem) < 0.5 ? 1 : 0,
                      })
                    }
                    className="rounded-full border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-[11px] font-semibold text-[#18181B]"
                  >
                    {effectiveOpenAmount(selectedItem) >= 0.5 ? 'Close' : 'Open'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelection(null)}
                  aria-label="Close card"
                  className="rounded-md p-1 text-[#57534E] hover:bg-[#F7F6F3]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Centered Bottom Dock (Display, Lights, Measure) */}
        {!activeSheet && cameraMode !== 'walk' && (
          <MobileBottomDock
            editMode={false}
            activeSheet={activeSheet}
            measureActive={activeTool === 'measure'}
            paintActive={false}
            displayCustomized={
              Boolean(focusedRoomId) ||
              display.sectionHeightMm !== null ||
              display.ceilingVisibility !== 'auto' ||
              display.wallVisibility !== 'fade' ||
              display.showMepLayer ||
              !display.showRoomAreas
            }
            onAddCatalog={() => undefined}
            onToggleSheet={(sheet) =>
              setActiveSheet((cur) => (cur === sheet ? null : sheet))
            }
            onToggleMeasure={() => {
              setActiveSheet(null);
              if (activeTool === 'measure') {
                clearMeasure();
                setTool('view');
              } else {
                setSelection(null);
                setTool('measure');
              }
            }}
          />
        )}

        <MobileDisplaySheet
          open={activeSheet === 'display'}
          onClose={() => setActiveSheet(null)}
          rooms={rooms}
          floors={project.floors}
          activeFloor={activeFloor}
          variants={shareMeta?.allowVariantSwitch ? normalized.variants : []}
          activeVariant={activeVariant}
        />
        <MobileLightingSheet
          open={activeSheet === 'lights'}
          onClose={() => setActiveSheet(null)}
          project={project}
          activeFloor={activeFloor}
        />
      </div>
    </div>
  );
}
