import { useEffect, useMemo } from 'react';
import {
  ChevronLeft,
  Eye,
  ExternalLink,
  Layers,
  Maximize2,
  X,
  Zap,
} from 'lucide-react';
import {
  detectRooms,
  ensureProjectVariants,
  formatArea,
  formatLength,
  formatPriceCents,
  getActiveVariant,
  getFloorPlacedItems,
} from '@house-plan/shared';
import { StudioCanvas } from '../scene/components/StudioCanvas';
import { useEditorStore } from '../store/useEditorStore';

interface Mobile3DViewerProps {
  projectId: string;
  onBack: () => void;
}

export function Mobile3DViewer({ projectId, onBack }: Mobile3DViewerProps) {
  const project = useEditorStore((s) => s.project);
  const loadingProject = useEditorStore((s) => s.loadingProject);
  const loadProject = useEditorStore((s) => s.loadProject);
  const closeProject = useEditorStore((s) => s.closeProject);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const setCameraMode = useEditorStore((s) => s.setCameraMode);
  const triggerFitCamera = useEditorStore((s) => s.triggerFitCamera);
  const setActiveFloor = useEditorStore((s) => s.setActiveFloor);
  const switchVariant = useEditorStore((s) => s.switchVariant);
  const display = useEditorStore((s) => s.display);
  const setDisplayOption = useEditorStore((s) => s.setDisplayOption);
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);
  const setReadOnlyMode = useEditorStore((s) => s.setReadOnlyMode);

  useEffect(() => {
    setReadOnlyMode(true);
    void loadProject(projectId);
    return () => {
      setReadOnlyMode(false);
      void closeProject();
    };
  }, [projectId, loadProject, closeProject, setReadOnlyMode]);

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
  const selectedMep =
    activeFloor && selection?.kind === 'mep'
      ? (activeFloor.mepPoints ?? []).find((m) => m.id === selection.id) ?? null
      : null;

  const unit = project?.unitSystem ?? 'cm';

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#F4F3EF] text-[#18181B]">
      {/* Slim Mobile Viewer Top Bar */}
      <header className="z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#E5E2DC] bg-[#FFFFFF]/95 px-2.5 backdrop-blur-xs">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onBack}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] text-[#18181B]"
            aria-label="Back to projects"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold text-[#18181B]">
              {project?.name ?? 'Loading…'}
            </div>
            <div className="text-[10px] font-medium text-[#57534E]">
              View Only · Pinch/Drag to Explore
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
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
          </div>
          <button
            type="button"
            onClick={triggerFitCamera}
            aria-label="Fit view"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2DC] bg-white text-[#57534E]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Full-Screen Touch 3D Canvas */}
      <div className="relative min-h-0 flex-1 overflow-hidden touch-none">
        {loadingProject || !project ? (
          <div className="flex h-full items-center justify-center text-[13px] text-[#57534E]">
            Loading 3D house plan…
          </div>
        ) : (
          <StudioCanvas />
        )}

        {/* Compact Mobile Floating Controls Bar */}
        {project && normalized && activeFloor && (
          <div className="pointer-events-auto absolute right-2.5 bottom-3 left-2.5 z-20 flex flex-wrap items-center justify-center gap-1.5">
            {/* Floor Picker */}
            {project.floors.length > 1 && (
              <div className="flex items-center gap-1 rounded-full border border-[#E5E2DC] bg-white/95 px-2.5 py-1 shadow-sm backdrop-blur-xs">
                <Layers className="h-3.5 w-3.5 text-[#57534E]" />
                <select
                  aria-label="Select floor"
                  value={activeFloor.id}
                  onChange={(e) => setActiveFloor(e.target.value)}
                  className="bg-transparent text-[11.5px] font-semibold text-[#18181B] focus:outline-none"
                >
                  {project.floors.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Variant Picker */}
            {normalized.variants.length > 1 && activeVariant && (
              <div className="flex items-center rounded-full border border-[#E5E2DC] bg-white/95 px-2.5 py-1 shadow-sm backdrop-blur-xs">
                <select
                  aria-label="Select layout variant"
                  value={activeVariant.id}
                  onChange={(e) => switchVariant(e.target.value)}
                  className="max-w-[130px] bg-transparent text-[11.5px] font-semibold text-[#18181B] focus:outline-none"
                >
                  {normalized.variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Wall Fade Toggle */}
            <button
              type="button"
              onClick={() =>
                setDisplayOption(
                  'wallVisibility',
                  display.wallVisibility === 'fade' ? 'solid' : 'fade',
                )
              }
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11.5px] font-semibold shadow-sm backdrop-blur-xs ${
                display.wallVisibility === 'fade'
                  ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                  : 'border-[#E5E2DC] bg-white/95 text-[#18181B]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              {display.wallVisibility === 'fade' ? 'Walls: Fade' : 'Walls: Solid'}
            </button>

            {/* MEP Layer Toggle */}
            <button
              type="button"
              onClick={() => setDisplayOption('showMepLayer', !display.showMepLayer)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11.5px] font-semibold shadow-sm backdrop-blur-xs ${
                display.showMepLayer
                  ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                  : 'border-[#E5E2DC] bg-white/95 text-[#18181B]'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              MEP
            </button>
          </div>
        )}

        {/* View-Only Selection Bottom Sheet (Room / Furniture / MEP) */}
        {(selectedRoom || selectedItem || selectedMep) && (
          <div className="pointer-events-auto absolute right-3 bottom-16 left-3 z-30 rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF]/97 p-3.5 shadow-lg backdrop-blur-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
                  {selectedRoom ? 'Room Info' : selectedItem ? 'Item Details' : 'MEP Point'}
                </div>
                <div className="truncate text-[14px] font-semibold text-[#18181B]">
                  {selectedRoom?.name ?? selectedItem?.name ?? selectedMep?.label}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelection(null)}
                className="rounded-md p-1 text-[#57534E] hover:bg-[#F7F6F3]"
                aria-label="Close details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedRoom && (
              <div className="mt-2 flex items-center gap-4 font-mono text-[12px] tabular-nums text-[#57534E]">
                <span>Area: <strong className="text-[#18181B]">{formatArea(selectedRoom.areaMm2, unit)}</strong></span>
                <span>Perimeter: <strong className="text-[#18181B]">{formatLength(Math.round(selectedRoom.perimeterMm), unit)}</strong></span>
              </div>
            )}

            {selectedItem && (
              <div className="mt-2 space-y-1 text-[12px] text-[#57534E]">
                <div className="font-mono tabular-nums text-[#18181B]">
                  {formatLength(selectedItem.widthMm, unit)} × {formatLength(selectedItem.depthMm, unit)} × {formatLength(selectedItem.heightMm, unit)}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedItem.priceCents !== undefined && (
                    <span className="font-mono font-semibold text-[#1E7F5C]">
                      {formatPriceCents(selectedItem.priceCents, selectedItem.currency)}
                    </span>
                  )}
                  {(selectedItem.store || selectedItem.brand) && (
                    <span>{selectedItem.store ?? selectedItem.brand}</span>
                  )}
                  {selectedItem.productUrl && (
                    <a
                      href={selectedItem.productUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#2F5FD0] underline"
                    >
                      Link <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {selectedMep && (
              <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-[12px] tabular-nums text-[#57534E]">
                <span>Height: <strong className="text-[#18181B]">+{formatLength(selectedMep.elevationMm, unit)}</strong></span>
                {selectedMep.circuit && <span>Circuit: <strong className="text-[#18181B]">{selectedMep.circuit}</strong></span>}
                {selectedMep.spec && <span>{selectedMep.spec}</span>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
