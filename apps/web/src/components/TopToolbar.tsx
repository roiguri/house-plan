import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  EyeOff,
  Focus,
  Hand,
  HelpCircle,
  Maximize2,
  MousePointer2,
  Pencil,
  Plus,
  Redo2,
  Ruler,
  Share2,
  Smartphone,
  Sun,
  Trash2,
  Undo2,
  Zap,
} from 'lucide-react';
import {
  computeVariantBom,
  detectRooms,
  ensureProjectVariants,
  formatPriceCents,
  getActiveVariant,
  type UnitSystem,
} from '@house-plan/shared';
import { apiClient } from '../api/client';
import { useEditorStore, type ToolId } from '../store/useEditorStore';
import { captureStudioThumbnailBlob } from '../utils/captureThumbnail';
import { ShareProjectModal } from './ShareProjectModal';

const TOOLS: Array<{ id: ToolId; label: string; keyHint: string; icon: ComponentType<{ className?: string }> }> = [
  { id: 'select', label: 'Select', keyHint: 'V', icon: MousePointer2 },
  { id: 'view', label: 'View', keyHint: 'H', icon: Hand },
  { id: 'measure', label: 'Measure', keyHint: 'M', icon: Ruler },
];

export function TopToolbar() {
  const project = useEditorStore((s) => s.project);
  const saveState = useEditorStore((s) => s.saveState);
  const pastCount = useEditorStore((s) => s.past.length);
  const futureCount = useEditorStore((s) => s.future.length);
  const activeTool = useEditorStore((s) => s.activeTool);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const bomDrawerOpen = useEditorStore((s) => s.bomDrawerOpen);
  const focusedRoomId = useEditorStore((s) => s.focusedRoomId);
  const setFocusedRoomId = useEditorStore((s) => s.setFocusedRoomId);

  const closeProject = useEditorStore((s) => s.closeProject);
  const setProjectName = useEditorStore((s) => s.setProjectName);
  const setUnitSystem = useEditorStore((s) => s.setUnitSystem);
  const setTool = useEditorStore((s) => s.setTool);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setCameraMode = useEditorStore((s) => s.setCameraMode);
  const placingWalkPin = useEditorStore((s) => s.placingWalkPin);
  const setPlacingWalkPin = useEditorStore((s) => s.setPlacingWalkPin);
  const [pegmanDragPos, setPegmanDragPos] = useState<{ x: number; y: number } | null>(null);
  const triggerFitCamera = useEditorStore((s) => s.triggerFitCamera);
  const setShortcutsOpen = useEditorStore((s) => s.setShortcutsOpen);
  const toggleZenMode = useEditorStore((s) => s.toggleZenMode);
  const setBomDrawerOpen = useEditorStore((s) => s.setBomDrawerOpen);
  const lightingPanelOpen = useEditorStore((s) => s.lightingPanelOpen);
  const setLightingPanelOpen = useEditorStore((s) => s.setLightingPanelOpen);
  const showMepLayer = useEditorStore((s) => s.display.showMepLayer);
  const setDisplayOption = useEditorStore((s) => s.setDisplayOption);
  const setPhoneSyncOpen = useEditorStore((s) => s.setPhoneSyncOpen);
  const pendingMobileCount = useEditorStore(
    (s) => s.mobileInbox.filter((m) => m.status === 'pending').length,
  );
  const switchVariant = useEditorStore((s) => s.switchVariant);
  const createVariant = useEditorStore((s) => s.createVariant);
  const renameVariant = useEditorStore((s) => s.renameVariant);
  const deleteVariant = useEditorStore((s) => s.deleteVariant);
  const pushToast = useEditorStore((s) => s.pushToast);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [variantsOpen, setVariantsOpen] = useState(false);
  const [addingVariant, setAddingVariant] = useState(false);
  const [newVariantName, setNewVariantName] = useState('');
  const [renamingVariantId, setRenamingVariantId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [capturingCover, setCapturingCover] = useState(false);
  const variantMenuRef = useRef<HTMLDivElement | null>(null);

  const handleCaptureCover = async () => {
    if (!project || capturingCover) return;
    setCapturingCover(true);
    try {
      const blob = await captureStudioThumbnailBlob();
      await apiClient.uploadProjectThumbnail(project.id, blob);
      pushToast('success', 'Saved current view as project cover.');
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Could not save project cover thumbnail.',
      );
    } finally {
      setCapturingCover(false);
    }
  };

  useEffect(() => {
    if (!variantsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (variantMenuRef.current && !variantMenuRef.current.contains(e.target as Node)) {
        setVariantsOpen(false);
        setAddingVariant(false);
        setRenamingVariantId(null);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [variantsOpen]);

  const normalized = useMemo(() => (project ? ensureProjectVariants(project) : null), [project]);
  const activeVariant = useMemo(
    () => (normalized ? getActiveVariant(normalized) : null),
    [normalized],
  );
  const activeBom = useMemo(
    () => (activeVariant ? computeVariantBom(activeVariant) : null),
    [activeVariant],
  );
  const activeFloorRooms = useMemo(() => {
    if (!project) return [];
    const activeFloor =
      project.floors.find((f) => f.id === project.activeFloorId) ?? project.floors[0];
    return activeFloor ? detectRooms(activeFloor.walls, activeFloor.roomOverrides) : [];
  }, [project]);

  if (!project || !normalized || !activeVariant || !activeBom) return null;

  return (
    <header className="z-30 flex h-12 shrink-0 items-center justify-between gap-1.5 border-b border-[#E5E2DC] bg-[#FFFFFF] px-2.5">
      {/* Left: Back + Editable Project Name + Save Indicator + Layout Variants Switcher */}
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => void closeProject()}
          title="Back to Projects"
          aria-label="Back to Projects"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#57534E] transition-colors hover:bg-[#F7F6F3] hover:text-[#18181B]"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        {editingName ? (
          <input
            type="text"
            autoFocus
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => {
              setProjectName(nameDraft);
              setEditingName(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setProjectName(nameDraft);
                setEditingName(false);
              } else if (e.key === 'Escape') {
                setEditingName(false);
              }
            }}
            className="w-36 rounded border border-[#2F5FD0] bg-[#FFFFFF] px-2 py-0.5 text-[13px] font-semibold text-[#18181B]"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setNameDraft(project.name);
              setEditingName(true);
            }}
            title="Click to rename project"
            className="max-w-[118px] truncate rounded px-1.5 py-1 text-[13px] font-semibold tracking-[-0.01em] text-[#18181B] hover:bg-[#F7F6F3] min-[1380px]:max-w-[165px]"
          >
            {project.name}
          </button>
        )}

        <span
          className={`hidden items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium min-[1380px]:inline-flex ${
            saveState === 'saving'
              ? 'bg-[#B45309]/10 text-[#B45309]'
              : saveState === 'error'
                ? 'bg-[#C83232]/10 text-[#C83232]'
                : 'bg-[#1E7F5C]/10 text-[#1E7F5C]'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              saveState === 'saving'
                ? 'bg-[#B45309]'
                : saveState === 'error'
                  ? 'bg-[#C83232]'
                  : 'bg-[#1E7F5C]'
            }`}
          />
          {saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Error' : 'Saved'}
        </span>

        {/* Layout Variants Dropdown */}
        <div ref={variantMenuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setVariantsOpen((o) => {
                if (o) {
                  setAddingVariant(false);
                  setRenamingVariantId(null);
                }
                return !o;
              });
            }}
            aria-label="Switch Layout Variant"
            aria-expanded={variantsOpen}
            className="flex h-7 items-center gap-1.5 rounded-full border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 text-[11.5px] font-medium text-[#18181B] hover:border-[#D4D0C7] hover:bg-[#EFECE6]"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#1C1917]" />
            <span className="max-w-[110px] truncate min-[1380px]:max-w-[140px]">
              {activeVariant.name}
            </span>
            <ChevronDown className="h-3 w-3 shrink-0 text-[#57534E]" />
          </button>

          {variantsOpen && (
            <div
              role="menu"
              aria-label="Layout Variants"
              className="absolute top-9 left-0 z-50 w-72 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] p-2"
              style={{ boxShadow: 'var(--shadow-modal)' }}
            >
              <div className="px-2 py-1 text-[10.5px] font-semibold tracking-[0.06em] text-[#8C877E] uppercase">
                Layout Variants
              </div>
              <div className="mt-1 space-y-1">
                {normalized.variants.map((variant) => {
                  const isActive = variant.id === activeVariant.id;
                  const isRenaming = renamingVariantId === variant.id;
                  const varBom = computeVariantBom(variant);
                  if (isRenaming) {
                    return (
                      <form
                        key={variant.id}
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (renameDraft.trim()) {
                            renameVariant(variant.id, renameDraft);
                          }
                          setRenamingVariantId(null);
                        }}
                        className="flex items-center gap-1 rounded-lg bg-[#F7F6F3] px-1.5 py-1"
                      >
                        <input
                          type="text"
                          autoFocus
                          aria-label="Rename variant"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setRenamingVariantId(null);
                            }
                          }}
                          className="min-w-0 flex-1 rounded border border-[#2F5FD0] bg-[#FFFFFF] px-2 py-0.5 text-[12px] text-[#18181B]"
                        />
                        <button
                          type="submit"
                          className="rounded bg-[#1C1917] px-2 py-0.5 text-[11px] font-medium text-white"
                        >
                          Save
                        </button>
                      </form>
                    );
                  }
                  return (
                    <div
                      key={variant.id}
                      className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-[12px] ${
                        isActive ? 'bg-[#F7F6F3] font-semibold text-[#18181B]' : 'hover:bg-[#F7F6F3]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          switchVariant(variant.id);
                          setVariantsOpen(false);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isActive ? 'text-[#1E7F5C] opacity-100' : 'opacity-0'
                          }`}
                        />
                        <span className="truncate">{variant.name}</span>
                      </button>
                      <span className="font-mono-num shrink-0 text-[11px] text-[#57534E]">
                        {formatPriceCents(varBom.totalPricedCents, varBom.currency)}
                      </span>
                      <button
                        type="button"
                        title="Rename variant"
                        aria-label={`Rename ${variant.name}`}
                        onClick={() => {
                          setAddingVariant(false);
                          setRenamingVariantId(variant.id);
                          setRenameDraft(variant.name);
                        }}
                        className="rounded p-1 text-[#8C877E] hover:bg-[#EFECE6] hover:text-[#18181B]"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Duplicate variant"
                        onClick={() => {
                          createVariant(`${variant.name} Copy`, variant.id);
                          setVariantsOpen(false);
                        }}
                        className="rounded p-1 text-[#8C877E] hover:bg-[#EFECE6] hover:text-[#18181B]"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      {normalized.variants.length > 1 && (
                        <button
                          type="button"
                          title="Delete variant"
                          onClick={() => deleteVariant(variant.id)}
                          className="rounded p-1 text-[#8C877E] hover:bg-[#EFECE6] hover:text-[#C83232]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-2 border-t border-[#E5E2DC] pt-2">
                {addingVariant ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newVariantName.trim()) return;
                      createVariant(newVariantName, activeVariant.id);
                      setNewVariantName('');
                      setAddingVariant(false);
                      setVariantsOpen(false);
                    }}
                    className="flex gap-1"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={newVariantName}
                      onChange={(e) => setNewVariantName(e.target.value)}
                      placeholder="Option C: Open Island"
                      className="min-w-0 flex-1 rounded-md border border-[#2F5FD0] px-2 py-1 text-[12px] text-[#18181B]"
                    />
                    <button
                      type="submit"
                      className="rounded-md bg-[#1C1917] px-2.5 py-1 text-[11.5px] font-medium text-white"
                    >
                      Add
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingVariantId(null);
                      setNewVariantName(`Option ${String.fromCharCode(65 + normalized.variants.length)}: Layout`);
                      setAddingVariant(true);
                    }}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Variant (Clone Active)
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Room Focus (Edit by Room) Selector */}
        {activeFloorRooms.length > 0 && (
          <div
            className={`flex h-7 items-center gap-1 rounded-md border px-2 transition-colors ${
              focusedRoomId
                ? 'border-[#2F5FD0]/45 bg-[#EDF2FA] text-[#2F5FD0]'
                : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#18181B] hover:bg-[#EFECE6]'
            }`}
            title="Isolate and edit a single room"
          >
            <Focus className="h-3.5 w-3.5 shrink-0" />
            <select
              aria-label="Edit by room"
              value={focusedRoomId ?? ''}
              onChange={(e) => setFocusedRoomId(e.target.value || null)}
              className="max-w-[116px] cursor-pointer truncate bg-transparent text-[11.5px] font-medium focus:outline-none"
            >
              <option value="">All Rooms</option>
              {activeFloorRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Center: Compact Tool Dock + Undo/Redo */}
      <div className="flex items-center gap-1.5">
        <div
          role="toolbar"
          aria-label="CAD Drawing Tools"
          className="flex items-center rounded-lg bg-[#EFECE6] p-0.5"
        >
          {TOOLS.map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTool(t.id)}
                title={`${t.label} (${t.keyHint})`}
                aria-label={t.label}
                aria-pressed={active}
                className={`flex items-center gap-1 rounded-md px-1.5 py-1 text-[11.5px] font-medium transition-all ${
                  active
                    ? 'bg-[#1C1917] text-white shadow-xs'
                    : 'text-[#57534E] hover:text-[#18181B]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden min-[1380px]:inline">{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] p-0.5">
          <button
            type="button"
            onClick={undo}
            disabled={pastCount === 0}
            title="Undo (⌘Z)"
            aria-label="Undo"
            className="rounded p-1.5 text-[#57534E] transition-colors hover:bg-[#F7F6F3] hover:text-[#18181B] disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={futureCount === 0}
            title="Redo (⌘⇧Z)"
            aria-label="Redo"
            className="rounded p-1.5 text-[#57534E] transition-colors hover:bg-[#F7F6F3] hover:text-[#18181B] disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Right: Camera Switch, Fit, BOM Pill, Units, Shortcuts, Zen */}
      <div className="flex shrink-0 items-center gap-1">
        <div className="flex items-center rounded-lg bg-[#EFECE6] p-0.5">
          <button
            type="button"
            onClick={() => setCameraMode('orbit')}
            aria-pressed={cameraMode === 'orbit'}
            className={`rounded-md px-1.5 py-1 text-[11px] font-medium transition-all ${
              cameraMode === 'orbit'
                ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                : 'text-[#57534E] hover:text-[#18181B]'
            }`}
          >
            3D
          </button>
          <button
            type="button"
            onClick={() => setCameraMode('top')}
            aria-pressed={cameraMode === 'top'}
            className={`rounded-md px-1.5 py-1 text-[11px] font-medium transition-all ${
              cameraMode === 'top'
                ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                : 'text-[#57534E] hover:text-[#18181B]'
            }`}
          >
            Plan
          </button>
          <button
            type="button"
            data-testid="camera-mode-walk"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              const startX = e.clientX;
              const startY = e.clientY;
              let dragging = false;

              const onMove = (ev: PointerEvent) => {
                if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 5) {
                  dragging = true;
                  setPlacingWalkPin('drag');
                }
                if (dragging) {
                  setPegmanDragPos({ x: ev.clientX, y: ev.clientY });
                }
              };

              const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                setPegmanDragPos(null);
                if (!dragging) {
                  if (cameraMode === 'walk') {
                    setCameraMode('orbit');
                  } else if (placingWalkPin === 'click') {
                    setPlacingWalkPin(null);
                  } else {
                    setPlacingWalkPin('click');
                  }
                }
              };

              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            }}
            aria-pressed={cameraMode === 'walk' || placingWalkPin !== null}
            aria-label="Drop Pegman to walk in any room"
            title="Drag & drop onto any room to walk inside (or click to pick a spot · 3)"
            className={`group flex items-center justify-center rounded-md px-1.5 py-1 transition-all select-none ${
              cameraMode === 'walk'
                ? 'bg-[#FFFFFF] text-[#2F5FD0] shadow-xs'
                : placingWalkPin
                  ? 'bg-[#FEF3C7] text-[#B45309] shadow-xs ring-1 ring-[#F59E0B]/50'
                  : 'text-[#D97706] hover:bg-[#FFFFFF]/70 hover:text-[#B45309]'
            } ${placingWalkPin === 'drag' ? 'cursor-grabbing opacity-40' : 'cursor-grab'}`}
          >
            <svg
              viewBox="0 0 20 20"
              className="h-4 w-4 shrink-0"
              fill="currentColor"
              aria-hidden="true"
            >
              {/* Head */}
              <circle cx="10" cy="4.2" r="2.35" />
              {/* Shoulders & torso */}
              <path d="M6.4 8.2c0-.9.75-1.6 1.65-1.6h3.9c.9 0 1.65.7 1.65 1.6v3.6a.9.9 0 0 1-1.8 0V9.1h-.5v8.1a1 1 0 0 1-2 0v-3.9h-.6v3.9a1 1 0 0 1-2 0V9.1h-.5v2.7a.9.9 0 0 1-1.8 0V8.2Z" />
            </svg>
          </button>
        </div>

        {/* Floating Pegman following cursor while dragging from toolbar */}
        {pegmanDragPos && (
          <div
            className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full drop-shadow-md"
            style={{ left: pegmanDragPos.x, top: pegmanDragPos.y - 4 }}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-8 w-8 -rotate-12 text-[#F59E0B]"
              fill="currentColor"
              aria-hidden="true"
            >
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
          data-testid="toggle-lighting-btn"
          onClick={() => setLightingPanelOpen(!lightingPanelOpen)}
          title="Lighting & Sun Study"
          aria-label="Lighting & Sun Study"
          aria-pressed={lightingPanelOpen}
          className={`flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
            lightingPanelOpen
              ? 'border-[#D97706] bg-[#FEF3C7] text-[#B45309]'
              : 'border-[#E5E2DC] bg-[#FFFFFF] text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]'
          }`}
        >
          <Sun className="h-3.5 w-3.5" />
          <span className="hidden min-[1340px]:inline">Lights</span>
        </button>

        <button
          type="button"
          data-testid="toggle-mep-btn"
          onClick={() => setDisplayOption('showMepLayer', !showMepLayer)}
          title="Toggle Technical MEP Layer (Outlets, AC, Plumbing)"
          aria-label="Toggle MEP Layer"
          aria-pressed={showMepLayer}
          className={`flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
            showMepLayer
              ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
              : 'border-[#E5E2DC] bg-[#FFFFFF] text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]'
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          <span>MEP</span>
        </button>

        <button
          type="button"
          onClick={triggerFitCamera}
          title="Fit to Plan (F)"
          aria-label="Fit camera to floorplan"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E2DC] bg-[#FFFFFF] text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setBomDrawerOpen(!bomDrawerOpen)}
          aria-label="Toggle Shopping BOM"
          aria-pressed={bomDrawerOpen}
          className={`flex h-8 items-center gap-1.5 rounded-md border px-2 text-[11.5px] font-semibold transition-colors ${
            bomDrawerOpen
              ? 'border-[#1C1917] bg-[#1C1917] text-white'
              : 'border-[#E5E2DC] bg-[#FFFFFF] text-[#18181B] hover:border-[#D4D0C7] hover:bg-[#F7F6F3]'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              bomDrawerOpen ? 'bg-[#4ADE80]' : 'bg-[#1E7F5C]'
            }`}
          />
          <span className="font-mono-num whitespace-nowrap">
            BOM<span className="hidden min-[1400px]:inline"> · {formatPriceCents(activeBom.totalPricedCents, activeBom.currency)}</span>
          </span>
        </button>

        <select
          aria-label="Measurement Unit"
          value={project.unitSystem}
          onChange={(e) => setUnitSystem(e.target.value as UnitSystem)}
          className="font-mono-num h-8 rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-1.5 text-[11.5px] font-medium text-[#18181B] hover:border-[#D4D0C7]"
        >
          <option value="cm">cm</option>
          <option value="m">m</option>
          <option value="mm">mm</option>
          <option value="imperial">ft·in</option>
        </select>

        <button
          type="button"
          data-testid="capture-cover-btn"
          onClick={() => void handleCaptureCover()}
          disabled={capturingCover}
          title="Save current view as project cover thumbnail"
          aria-label="Set Project Cover"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E2DC] bg-[#FFFFFF] text-[#57534E] transition-colors hover:bg-[#F7F6F3] hover:text-[#18181B] disabled:opacity-50"
        >
          <Camera className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          data-testid="open-share-modal-btn"
          onClick={() => setShareModalOpen(true)}
          title="Share View-Only 3D Tour"
          aria-label="Share View-Only Tour"
          className="flex h-8 items-center gap-1 rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-2 text-[11px] font-medium text-[#57534E] transition-colors hover:border-[#2F5FD0]/40 hover:bg-[#EDF2FA]/50 hover:text-[#2F5FD0]"
        >
          <Share2 className="h-3.5 w-3.5" />
          <span className="hidden min-[1360px]:inline">Share</span>
        </button>

        <button
          type="button"
          onClick={() => setPhoneSyncOpen(true)}
          title="Phone Sync & QR Upload"
          aria-label="Phone Sync"
          className="relative flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E2DC] bg-[#FFFFFF] text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
        >
          <Smartphone className="h-3.5 w-3.5" />
          {pendingMobileCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#1E7F5C]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setShortcutsOpen(true)}
          title="Keyboard Shortcuts (?)"
          aria-label="Keyboard Shortcuts"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E2DC] bg-[#FFFFFF] text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleZenMode}
          title="Zen Mode (Tab)"
          aria-label="Zen Mode"
          className="flex h-8 items-center gap-1 rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-2 text-[11.5px] font-medium text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
        >
          <EyeOff className="h-3.5 w-3.5" />
          <span className="hidden min-[1380px]:inline">Zen</span>
        </button>
      </div>

      {shareModalOpen && (
        <ShareProjectModal
          projectId={project.id}
          projectName={project.name}
          onClose={() => setShareModalOpen(false)}
        />
      )}
    </header>
  );
}
