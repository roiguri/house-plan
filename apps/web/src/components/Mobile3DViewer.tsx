import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  ChevronLeft,
  Copy,
  ExternalLink,
  Focus,
  Loader2,
  Lock,
  Maximize2,
  Paintbrush,
  Pencil,
  Plus,
  Redo2,
  RotateCw,
  Ruler,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import {
  DEFAULT_DOOR_FRAME_THICKNESS_MM,
  DEFAULT_WINDOW_FRAME_THICKNESS_MM,
  computeOpeningWallSegment,
  detectRooms,
  effectiveOpenAmount,
  ensureProjectVariants,
  formatArea,
  formatLength,
  formatPriceCents,
  getActiveVariant,
  getCatalogItemOwnership,
  getFloorPlacedItems,
  getPlacedItemOwnership,
  getVariantPlanToBuyEntries,
  itemHasMotion,
  type ItemOwnership,
} from '@house-plan/shared';
import { StudioCanvas } from '../scene/components/StudioCanvas';
import { walkJoystickInput } from '../scene/components/SceneCameraRig';
import { apiClient } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import { CatalogThumbnail } from './CatalogThumbnail';
import { CreateCatalogItemModal } from './CreateCatalogItemModal';
import { EnhanceCatalogItemModal } from './EnhanceCatalogItemModal';
import { MobileBottomDock, type MobileSheetId } from './mobile/MobileBottomDock';
import { MobileBottomSheet, type MobileSheetDetent } from './mobile/MobileBottomSheet';
import { MobileMaterialsSheet } from './mobile/MobileMaterialsSheet';
import { MobileSceneSheet } from './mobile/MobileSceneSheet';
import { MobileToBuySheet } from './mobile/MobileToBuySheet';
import { PlannedChangesSection } from './PlannedChangesSection';

interface Mobile3DViewerProps {
  projectId: string;
  onBack: () => void;
  onOpenSnap?: () => void;
}

export function Mobile3DViewer({ projectId, onBack, onOpenSnap }: Mobile3DViewerProps) {
  const project = useEditorStore((s) => s.project);
  const loadingProject = useEditorStore((s) => s.loadingProject);
  const focusedRoomId = useEditorStore((s) => s.focusedRoomId);
  const setFocusedRoomId = useEditorStore((s) => s.setFocusedRoomId);
  const loadProject = useEditorStore((s) => s.loadProject);
  const closeProject = useEditorStore((s) => s.closeProject);
  const loadCatalog = useEditorStore((s) => s.loadCatalog);
  const catalogItems = useEditorStore((s) => s.catalogItems);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const setCameraMode = useEditorStore((s) => s.setCameraMode);
  const triggerFitCamera = useEditorStore((s) => s.triggerFitCamera);
  const display = useEditorStore((s) => s.display);
  const activeTool = useEditorStore((s) => s.activeTool);
  const setTool = useEditorStore((s) => s.setTool);
  const measureStart = useEditorStore((s) => s.measureStart);
  const measureEnd = useEditorStore((s) => s.measureEnd);
  const clearMeasure = useEditorStore((s) => s.clearMeasure);
  const materials = useEditorStore((s) => s.materials);
  const loadMaterials = useEditorStore((s) => s.loadMaterials);
  const activePaintMaterialId = useEditorStore((s) => s.activePaintMaterialId);
  const setActivePaintMaterialId = useEditorStore((s) => s.setActivePaintMaterialId);
  const setRoomFinish = useEditorStore((s) => s.setRoomFinish);
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);
  const setReadOnlyMode = useEditorStore((s) => s.setReadOnlyMode);
  const placingCatalogItemId = useEditorStore((s) => s.placingCatalogItemId);
  const startPlacingCatalogItem = useEditorStore((s) => s.startPlacingCatalogItem);
  const cancelPlacingCatalogItem = useEditorStore((s) => s.cancelPlacingCatalogItem);
  const rotatePlacingItem = useEditorStore((s) => s.rotatePlacingItem);
  const rotatePlacedItem = useEditorStore((s) => s.rotatePlacedItem);
  const duplicatePlacedItem = useEditorStore((s) => s.duplicatePlacedItem);
  const deletePlacedItem = useEditorStore((s) => s.deletePlacedItem);
  const deleteCatalogItem = useEditorStore((s) => s.deleteCatalogItem);
  const openCreateCatalogModal = useEditorStore((s) => s.openCreateCatalogModal);
  const openEnhanceCatalogModal = useEditorStore((s) => s.openEnhanceCatalogModal);
  const activeStackOptions = useEditorStore((s) => s.activeStackOptions);
  const activeStackSurfaceIndex = useEditorStore((s) => s.activeStackSurfaceIndex);
  const stepStackSurfaceIndex = useEditorStore((s) => s.stepStackSurfaceIndex);
  const updatePlacedItem = useEditorStore((s) => s.updatePlacedItem);
  const updateOpening = useEditorStore((s) => s.updateOpening);
  const doorPresets = useEditorStore((s) => s.doorPresets);
  const saveDoorPreset = useEditorStore((s) => s.saveDoorPreset);
  const deleteDoorPreset = useEditorStore((s) => s.deleteDoorPreset);
  const windowPresets = useEditorStore((s) => s.windowPresets);
  const saveWindowPreset = useEditorStore((s) => s.saveWindowPreset);
  const deleteWindowPreset = useEditorStore((s) => s.deleteWindowPreset);
  const pushToast = useEditorStore((s) => s.pushToast);
  const nudgeSelectedItem = useEditorStore((s) => s.nudgeSelectedItem);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const pastCount = useEditorStore((s) => s.past.length);
  const futureCount = useEditorStore((s) => s.future.length);
  const placingWalkPin = useEditorStore((s) => s.placingWalkPin);
  const setPlacingWalkPin = useEditorStore((s) => s.setPlacingWalkPin);
  const [pegmanDragPos, setPegmanDragPos] = useState<{ x: number; y: number } | null>(null);

  const [editMode, setEditMode] = useState(false);
  const setCoverFrameOpen = useEditorStore((s) => s.setCoverFrameOpen);
  const [activeSheet, setActiveSheet] = useState<MobileSheetId>(null);
  const [sheetDetent, setSheetDetent] = useState<MobileSheetDetent>('peek');
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [addTab, setAddTab] = useState<'catalog' | 'paint'>('catalog');
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogScope, setCatalogScope] = useState<'all' | 'mine' | 'general'>('mine');
  const [catalogOwnershipFilter, setCatalogOwnershipFilter] = useState<'all' | ItemOwnership>('all');
  const [confirmDeleteCatalogId, setConfirmDeleteCatalogId] = useState<string | null>(null);
  const [matchingDoorPhoto, setMatchingDoorPhoto] = useState(false);
  const [doorAiHint, setDoorAiHint] = useState('');
  const [lastDoorMatchSummary, setLastDoorMatchSummary] = useState<{
    openingId: string;
    label: string;
    leafColorHex: string;
    frameColorHex: string;
    reasoning?: string;
  } | null>(null);
  const [savingDoorPreset, setSavingDoorPreset] = useState(false);
  const [doorPresetName, setDoorPresetName] = useState('');
  const [matchingWindowPhoto, setMatchingWindowPhoto] = useState(false);
  const [windowAiHint, setWindowAiHint] = useState('');
  const [lastWindowMatchSummary, setLastWindowMatchSummary] = useState<{
    openingId: string;
    label: string;
    frameColorHex: string;
    reasoning?: string;
  } | null>(null);
  const [savingWindowPreset, setSavingWindowPreset] = useState(false);
  const [windowPresetName, setWindowPresetName] = useState('');
  const [dimW, setDimW] = useState('');
  const [dimD, setDimD] = useState('');
  const [dimH, setDimH] = useState('');
  const [doorTotalWCm, setDoorTotalWCm] = useState('');
  const [doorLeafWCm, setDoorLeafWCm] = useState('');
  const [doorFrameMm, setDoorFrameMm] = useState('');
  const [winHeightCm, setWinHeightCm] = useState('');
  const [winSillCm, setWinSillCm] = useState('');
  const [openingStartCm, setOpeningStartCm] = useState('');
  const [openingEndCm, setOpeningEndCm] = useState('');

  useEffect(() => {
    setReadOnlyMode(true);
    void loadProject(projectId);
    void loadCatalog();
    return () => {
      cancelPlacingCatalogItem();
      setReadOnlyMode(false);
      void closeProject();
    };
  }, [projectId, loadProject, loadCatalog, closeProject, setReadOnlyMode, cancelPlacingCatalogItem]);

  useEffect(() => {
    setReadOnlyMode(!editMode);
    if (!editMode) {
      cancelPlacingCatalogItem();
      setCatalogOpen(false);
    }
  }, [editMode, setReadOnlyMode, cancelPlacingCatalogItem]);

  useEffect(() => {
    setSheetDetent('peek');
  }, [selection?.id]);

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
  useEffect(() => {
    setSheetDetent('peek');
  }, [selection?.kind, selection?.id]);

  const selectedItem =
    project && activeFloor && selection?.kind === 'item'
      ? getFloorPlacedItems(project, activeFloor.id, { includeHidden: true }).find(
          (i) => i.id === selection.id,
        ) ?? null
      : null;

  useEffect(() => {
    if (!selectedItem) return;
    setDimW(String(Number((selectedItem.widthMm / 10).toFixed(1))));
    setDimD(String(Number((selectedItem.depthMm / 10).toFixed(1))));
    setDimH(String(Number((selectedItem.heightMm / 10).toFixed(1))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedItem?.id, selectedItem?.widthMm, selectedItem?.depthMm, selectedItem?.heightMm]);

  const commitDimensionCm = (field: 'widthMm' | 'depthMm' | 'heightMm', raw: string) => {
    if (!selectedItem || selectedItem.locked) return;
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      setDimW(String(Number((selectedItem.widthMm / 10).toFixed(1))));
      setDimD(String(Number((selectedItem.depthMm / 10).toFixed(1))));
      setDimH(String(Number((selectedItem.heightMm / 10).toFixed(1))));
      return;
    }
    const maxMm = field === 'widthMm' ? 6000 : field === 'depthMm' ? 4000 : 3500;
    const nextMm = Math.max(50, Math.min(maxMm, Math.round(parsed * 10)));
    if (nextMm !== selectedItem[field]) {
      updatePlacedItem(selectedItem.id, { [field]: nextMm });
    }
  };
  const selectedMep =
    activeFloor && selection?.kind === 'mep'
      ? (activeFloor.mepPoints ?? []).find((m) => m.id === selection.id) ?? null
      : null;
  const selectedOpening =
    activeFloor && selection?.kind === 'opening'
      ? activeFloor.openings.find((o) => o.id === selection.id) ?? null
      : null;
  const selectedOpeningWall =
    activeFloor && selectedOpening
      ? activeFloor.walls.find((w) => w.id === selectedOpening.wallId) ?? null
      : null;

  useEffect(() => {
    if (!selectedOpening) return;
    if (selectedOpeningWall && activeFloor) {
      const seg = computeOpeningWallSegment(selectedOpening, selectedOpeningWall, activeFloor.walls);
      setOpeningStartCm(String(Number((seg.distFromStartMm / 10).toFixed(1))));
      setOpeningEndCm(String(Number((seg.distFromEndMm / 10).toFixed(1))));
    } else {
      setOpeningStartCm(String(Number((selectedOpening.offsetAlongWallMm / 10).toFixed(1))));
    }
    if (selectedOpening.kind !== 'door' && selectedOpening.kind !== 'window') return;
    const defaultFrame =
      selectedOpening.kind === 'window'
        ? DEFAULT_WINDOW_FRAME_THICKNESS_MM
        : DEFAULT_DOOR_FRAME_THICKNESS_MM;
    const fMm = selectedOpening.frameThicknessMm ?? defaultFrame;
    const innerMm = Math.max(200, selectedOpening.widthMm - fMm * 2);
    setDoorTotalWCm(String(Number((selectedOpening.widthMm / 10).toFixed(1))));
    setDoorLeafWCm(String(Number((innerMm / 10).toFixed(1))));
    setDoorFrameMm(String(fMm));
    setWinHeightCm(String(Number((selectedOpening.heightMm / 10).toFixed(1))));
    setWinSillCm(String(Number((selectedOpening.sillHeightMm / 10).toFixed(1))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedOpening?.id,
    selectedOpening?.widthMm,
    selectedOpening?.heightMm,
    selectedOpening?.sillHeightMm,
    selectedOpening?.offsetAlongWallMm,
    selectedOpening?.frameThicknessMm,
    selectedOpeningWall?.id,
  ]);

  const commitOpeningOffsetCm = (side: 'start' | 'end', raw: string) => {
    if (!selectedOpening || !selectedOpeningWall || !activeFloor || selectedOpening.locked) return;
    const seg = computeOpeningWallSegment(selectedOpening, selectedOpeningWall, activeFloor.walls);
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setOpeningStartCm(String(Number((seg.distFromStartMm / 10).toFixed(1))));
      setOpeningEndCm(String(Number((seg.distFromEndMm / 10).toFixed(1))));
      return;
    }
    const mm = Math.round(parsed * 10);
    const nextOffset =
      side === 'start'
        ? seg.segmentStartMm + mm
        : Math.max(seg.segmentStartMm, seg.segmentEndMm - selectedOpening.widthMm - mm);
    if (nextOffset !== selectedOpening.offsetAlongWallMm) {
      updateOpening(selectedOpening.id, { offsetAlongWallMm: nextOffset });
    }
  };

  const commitDoorDimension = (
    field: 'totalCm' | 'leafCm' | 'frameMm' | 'heightCm' | 'sillCm',
    raw: string,
  ) => {
    if (
      !selectedOpening ||
      (selectedOpening.kind !== 'door' && selectedOpening.kind !== 'window') ||
      selectedOpening.locked
    ) {
      return;
    }
    const defaultFrame =
      selectedOpening.kind === 'window'
        ? DEFAULT_WINDOW_FRAME_THICKNESS_MM
        : DEFAULT_DOOR_FRAME_THICKNESS_MM;
    const curFrame = selectedOpening.frameThicknessMm ?? defaultFrame;
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      const innerMm = Math.max(200, selectedOpening.widthMm - curFrame * 2);
      setDoorTotalWCm(String(Number((selectedOpening.widthMm / 10).toFixed(1))));
      setDoorLeafWCm(String(Number((innerMm / 10).toFixed(1))));
      setDoorFrameMm(String(curFrame));
      setWinHeightCm(String(Number((selectedOpening.heightMm / 10).toFixed(1))));
      setWinSillCm(String(Number((selectedOpening.sillHeightMm / 10).toFixed(1))));
      return;
    }
    if (field === 'totalCm') {
      const nextWidthMm = Math.max(curFrame * 2 + 200, Math.min(6000, Math.round(parsed * 10)));
      if (nextWidthMm !== selectedOpening.widthMm) {
        updateOpening(selectedOpening.id, { widthMm: nextWidthMm });
      }
    } else if (field === 'leafCm') {
      const nextInnerMm = Math.max(200, Math.min(6000 - curFrame * 2, Math.round(parsed * 10)));
      const nextWidthMm = nextInnerMm + curFrame * 2;
      if (nextWidthMm !== selectedOpening.widthMm) {
        updateOpening(selectedOpening.id, { widthMm: nextWidthMm });
      }
    } else if (field === 'heightCm') {
      const nextHeightMm = Math.max(300, Math.min(3500, Math.round(parsed * 10)));
      if (nextHeightMm !== selectedOpening.heightMm) {
        updateOpening(selectedOpening.id, { heightMm: nextHeightMm });
      }
    } else if (field === 'sillCm') {
      const nextSillMm = Math.max(0, Math.min(2400, Math.round(parsed * 10)));
      if (nextSillMm !== selectedOpening.sillHeightMm) {
        updateOpening(selectedOpening.id, { sillHeightMm: nextSillMm });
      }
    } else {
      const nextFrameMm = Math.max(0, Math.min(100, Math.round(parsed)));
      if (nextFrameMm !== curFrame) {
        updateOpening(selectedOpening.id, { frameThicknessMm: nextFrameMm });
      }
    }
  };

  const handleMobileMatchWindowFile = async (file: File) => {
    if (
      !selectedOpening ||
      selectedOpening.kind !== 'window' ||
      selectedOpening.locked ||
      matchingWindowPhoto
    ) {
      return;
    }
    setMatchingWindowPhoto(true);
    try {
      const uploaded = await apiClient.uploadPhoto(file, file.name || 'mobile-window.jpg');
      const match = await apiClient.matchWindowFromPhoto({
        photoUrl: uploaded.url,
        hintText: windowAiHint.trim() || undefined,
      });
      updateOpening(selectedOpening.id, {
        windowStyle: match.windowStyle,
        windowPanelCount: match.windowPanelCount,
        windowMullionStyle: match.windowMullionStyle,
        windowGlassType: match.windowGlassType,
        frameColorHex: match.frameColorHex,
        sillColorHex: match.sillColorHex ?? selectedOpening.sillColorHex,
        frameThicknessMm: match.frameThicknessMm ?? selectedOpening.frameThicknessMm,
        windowCoveringType: match.windowCoveringType ?? selectedOpening.windowCoveringType,
        windowCoveringOpenPct:
          match.windowCoveringOpenPct ?? selectedOpening.windowCoveringOpenPct,
        windowCoveringColorHex:
          match.windowCoveringColorHex ?? selectedOpening.windowCoveringColorHex,
      });
      const styleLbl =
        match.windowStyle === 'casement'
          ? `Swing (${match.windowPanelCount})`
          : match.windowStyle === 'sliding'
            ? `Slide (${match.windowPanelCount})`
            : match.windowStyle === 'awning'
              ? 'Tilt'
              : 'Fixed';
      const summaryLabel = `${styleLbl} · ${match.windowGlassType} · Frame ${
        match.frameThicknessMm
          ? `${(match.frameThicknessMm / 10).toFixed(1)} cm`
          : match.frameColorHex
      }${match.windowCoveringType === 'roller_shutter' ? ' · Shutter' : ''}`;
      setLastWindowMatchSummary({
        openingId: selectedOpening.id,
        label: summaryLabel,
        frameColorHex: match.frameColorHex,
        reasoning: match.reasoning,
      });
      pushToast('success', `AI Applied: ${summaryLabel}`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Window photo match failed.');
    } finally {
      setMatchingWindowPhoto(false);
    }
  };

  const handleMobileMatchDoorFile = async (file: File) => {
    if (!selectedOpening || selectedOpening.kind !== 'door' || selectedOpening.locked || matchingDoorPhoto) {
      return;
    }
    setMatchingDoorPhoto(true);
    try {
      const uploaded = await apiClient.uploadPhoto(file, file.name || 'mobile-door.jpg');
      const match = await apiClient.matchDoorFromPhoto({
        photoUrl: uploaded.url,
        hintText: doorAiHint.trim() || undefined,
      });
      updateOpening(selectedOpening.id, {
        doorStyle: match.doorStyle,
        doorPanelStyle: match.doorPanelStyle,
        leafColorHex: match.leafColorHex,
        frameColorHex: match.frameColorHex,
        handleFinish: match.handleFinish,
      });
      const doorSummary = `${match.doorStyle} · ${match.doorPanelStyle} · ${match.handleFinish}`;
      setLastDoorMatchSummary({
        openingId: selectedOpening.id,
        label: doorSummary,
        leafColorHex: match.leafColorHex,
        frameColorHex: match.frameColorHex,
        reasoning: match.reasoning,
      });
      pushToast('success', `AI Applied: ${doorSummary}`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Door photo match failed.');
    } finally {
      setMatchingDoorPhoto(false);
    }
  };

  const placingItem = placingCatalogItemId
    ? catalogItems.find((c) => c.id === placingCatalogItemId) ?? null
    : null;

  const myCatalogCount = useMemo(
    () => catalogItems.filter((c) => !c.isBuiltIn).length,
    [catalogItems],
  );
  const effectiveCatalogScope: 'all' | 'mine' | 'general' =
    catalogScope === 'mine' && myCatalogCount === 0 ? 'general' : catalogScope;

  const filteredCatalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    return catalogItems.filter((item) => {
      if (effectiveCatalogScope === 'mine' && item.isBuiltIn) return false;
      if (effectiveCatalogScope === 'general' && !item.isBuiltIn) return false;
      if (
        effectiveCatalogScope !== 'general' &&
        catalogOwnershipFilter !== 'all' &&
        getCatalogItemOwnership(item) !== catalogOwnershipFilter
      ) {
        return false;
      }
      if (!q) return true;
      return `${item.name} ${item.category} ${item.brand ?? ''}`.toLowerCase().includes(q);
    });
  }, [catalogItems, catalogQuery, effectiveCatalogScope, catalogOwnershipFilter]);

  const toBuyCount = useMemo(() => {
    if (!activeVariant) return 0;
    return getVariantPlanToBuyEntries(activeVariant).length;
  }, [activeVariant]);

  const unit = project?.unitSystem ?? 'cm';

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#F4F3EF] text-[#18181B]">
      {/* Slim Mobile Viewer Top Bar */}
      <header className="z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#E5E2DC] bg-[#FFFFFF]/95 px-2.5 backdrop-blur-xs">
        <div className="flex min-w-0 flex-1 items-center gap-2">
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
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {/* Compact 3D / Plan / Walk pill */}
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
              data-testid="mobile-camera-mode-walk"
              onPointerDown={(e) => {
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                const startX = e.clientX;
                const startY = e.clientY;
                let dragging = false;

                const onMove = (ev: PointerEvent) => {
                  if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 6) {
                    dragging = true;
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
              aria-pressed={cameraMode === 'walk' || placingWalkPin !== null}
              aria-label="Drop Pegman to walk in any room"
              className={`touch-none flex items-center justify-center rounded-md px-2 py-1 transition-all select-none ${
                cameraMode === 'walk'
                  ? 'bg-white text-[#2F5FD0] shadow-xs'
                  : placingWalkPin
                    ? 'bg-[#FEF3C7] text-[#B45309] shadow-xs ring-1 ring-[#F59E0B]/50'
                    : 'text-[#D97706]'
              } ${placingWalkPin === 'drag' ? 'opacity-40' : ''}`}
            >
              <svg
                viewBox="0 0 20 20"
                className="h-3.5 w-3.5 shrink-0"
                fill="currentColor"
                aria-hidden="true"
              >
                <circle cx="10" cy="4.2" r="2.35" />
                <path d="M6.4 8.2c0-.9.75-1.6 1.65-1.6h3.9c.9 0 1.65.7 1.65 1.6v3.6a.9.9 0 0 1-1.8 0V9.1h-.5v8.1a1 1 0 0 1-2 0v-3.9h-.6v3.9a1 1 0 0 1-2 0V9.1h-.5v2.7a.9.9 0 0 1-1.8 0V8.2Z" />
              </svg>
            </button>
          </div>

          {pegmanDragPos && (
            <div
              className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full drop-shadow-md"
              style={{ left: pegmanDragPos.x, top: pegmanDragPos.y - 12 }}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-9 w-9 -rotate-12 text-[#F59E0B]"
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

          {/* Single Edit / Done toggle */}
          <button
            type="button"
            onClick={() => {
              if (editMode) {
                setEditMode(false);
                setActivePaintMaterialId(null);
                setCatalogOpen(false);
              } else {
                setEditMode(true);
              }
            }}
            className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11.5px] font-semibold transition-colors ${
              editMode
                ? 'bg-[#2F5FD0] text-white shadow-xs'
                : 'border border-[#E5E2DC] bg-[#F7F6F3] text-[#18181B]'
            }`}
          >
            {editMode ? (
              <span>Done</span>
            ) : (
              <>
                <Pencil className="h-3 w-3" />
                <span>Edit</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Full-Screen Touch 3D Canvas */}
      <div
        className="relative min-h-0 flex-1 overflow-hidden touch-none"
        onPointerDownCapture={(e) => {
          if (sheetDetent === 'expanded') {
            const target = e.target as HTMLElement | null;
            if (target && !target.closest('[data-detent]')) {
              setSheetDetent('peek');
            }
          }
        }}
      >
        {loadingProject || !project ? (
          <div className="flex h-full items-center justify-center text-[13px] text-[#57534E]">
            Loading 3D house plan…
          </div>
        ) : (
          <StudioCanvas />
        )}

        {/* Active Placement HUD (1-finger places, 2-fingers zoom/pan) */}
        {editMode && placingItem && (
          <div className="pointer-events-auto absolute top-2.5 right-3 left-3 z-30 flex items-center justify-between gap-2 rounded-xl border border-[#1E7F5C]/40 bg-[#FFFFFF]/96 px-3 py-2 shadow-md backdrop-blur-xs">
            <div className="min-w-0">
              <div className="truncate text-[12px] font-semibold text-[#1E7F5C]">
                Placing: {placingItem.name}
              </div>
              <div className="text-[10.5px] text-[#57534E]">
                Tap floor to place · 2 fingers to zoom/pan
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => rotatePlacingItem(90)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[11px] font-semibold text-[#18181B]"
              >
                <RotateCw className="h-3 w-3" />
                90°
              </button>
              <button
                type="button"
                onClick={cancelPlacingCatalogItem}
                className="rounded-lg bg-[#C83232]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#C83232]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Active Paint Mode HUD */}
        {editMode && activePaintMaterialId && !placingItem && (
          (() => {
            const paintMat = materials.find((m) => m.id === activePaintMaterialId);
            return (
              <div className="pointer-events-auto absolute top-2.5 right-3 left-3 z-30 flex items-center justify-between gap-2 rounded-xl border border-[#2F5FD0]/40 bg-[#FFFFFF]/96 px-3 py-2 shadow-md backdrop-blur-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-6 w-6 shrink-0 rounded-md border border-black/15"
                    style={{ backgroundColor: paintMat?.colorHex ?? '#D4D0C7' }}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-semibold text-[#18181B]">
                      Painting: {paintMat?.name ?? 'Material'}
                    </div>
                    <div className="text-[10.5px] text-[#57534E]">
                      Tap wall, floor, or ceiling to apply
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAddTab('paint');
                      setCatalogOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[11px] font-semibold text-[#18181B]"
                  >
                    <Paintbrush className="h-3 w-3" />
                    Change
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePaintMaterialId(null)}
                    className="rounded-lg bg-[#2F5FD0] px-2.5 py-1.5 text-[11px] font-semibold text-white"
                  >
                    Done
                  </button>
                </div>
              </div>
            );
          })()
        )}

        {/* Active Measure Tool HUD */}
        {activeTool === 'measure' && !placingItem && !activePaintMaterialId && (
          (() => {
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
              <div className="pointer-events-auto absolute top-2.5 right-3 left-3 z-30 flex items-center justify-between gap-2 rounded-xl border border-[#2F5FD0]/40 bg-[#FFFFFF]/96 px-3 py-2 shadow-md backdrop-blur-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <Ruler className="h-4 w-4 shrink-0 text-[#2F5FD0]" />
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-semibold text-[#18181B]">
                      {distMm !== null ? (
                        <span className="font-mono tabular-nums text-[#2F5FD0]">
                          {formatLength(distMm, unit)}
                        </span>
                      ) : measureStart ? (
                        'Tap second point'
                      ) : (
                        'Tap first point to measure'
                      )}
                    </div>
                    <div className="text-[10.5px] text-[#57534E]">
                      Tap any 2 surfaces or floor points
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {measureStart && (
                    <button
                      type="button"
                      onClick={clearMeasure}
                      className="rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[11px] font-semibold text-[#18181B]"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      clearMeasure();
                      setTool('select');
                    }}
                    className="rounded-lg bg-[#1C1917] px-2.5 py-1.5 text-[11px] font-semibold text-white"
                  >
                    Done
                  </button>
                </div>
              </div>
            );
          })()
        )}

        {/* Edit Mode Quick Undo/Redo Floating Buttons (top-right when no top HUD pill is active) */}
        {editMode && !placingItem && !activePaintMaterialId && activeTool !== 'measure' && (
          <div className="pointer-events-auto absolute top-2.5 right-2.5 z-20 flex items-center gap-1">
            <button
              type="button"
              disabled={pastCount === 0}
              onClick={undo}
              aria-label="Undo"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2DC] bg-white/95 text-[#18181B] shadow-xs disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={futureCount === 0}
              onClick={redo}
              aria-label="Redo"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2DC] bg-white/95 text-[#18181B] shadow-xs disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Subtle Floating Fit-View Recenter Button (like Google Maps) */}
        {project && !catalogOpen && !activeSheet && !selectedRoom && !selectedItem && !selectedOpening && !selectedMep && cameraMode !== 'walk' && (
          <button
            type="button"
            onClick={triggerFitCamera}
            aria-label="Fit view"
            className="pointer-events-auto absolute right-3 bottom-20 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-[#E5E2DC] bg-[#FFFFFF]/92 text-[#57534E] shadow-md backdrop-blur-xs active:scale-95"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        )}

        {/* Clean 4-Button Mobile Thumb Action Dock (hides when an object is selected so selection bar takes its place) */}
        {project && normalized && activeFloor && !catalogOpen && !activeSheet && !selectedRoom && !selectedItem && !selectedOpening && !selectedMep && cameraMode !== 'walk' && (
          <MobileBottomDock
            editMode={editMode}
            activeSheet={activeSheet}
            measureActive={activeTool === 'measure'}
            paintActive={Boolean(activePaintMaterialId)}
            displayCustomized={
              Boolean(focusedRoomId) ||
              display.sectionHeightMm !== null ||
              display.ceilingVisibility !== 'auto' ||
              display.wallVisibility !== 'fade' ||
              display.showMepLayer ||
              !display.showRoomAreas
            }
            toBuyCount={toBuyCount}
            onOpenAdd={() => {
              setActiveSheet(null);
              void loadCatalog();
              if (materials.length === 0) void loadMaterials();
              setAddTab(activePaintMaterialId ? 'paint' : 'catalog');
              setSheetDetent('peek');
              setCatalogOpen(true);
            }}
            onToggleSheet={(sheet) => {
              if (sheet === 'to_buy' && catalogItems.length === 0) {
                void loadCatalog();
              }
              setSheetDetent('peek');
              setActiveSheet((cur) => (cur === sheet ? null : sheet));
            }}
            onToggleMeasure={() => {
              setActiveSheet(null);
              setActivePaintMaterialId(null);
              if (activeTool === 'measure') {
                clearMeasure();
                setTool('select');
              } else {
                setSelection(null);
                setTool('measure');
              }
            }}
            onOpenSnap={onOpenSnap}
          />
        )}

        {/* Mobile Bottom Sheets (Unified Scene + Clean Plan to Buy) */}
        {project && normalized && activeFloor && (
          <>
            <MobileSceneSheet
              open={activeSheet === 'scene'}
              onClose={() => setActiveSheet(null)}
              detent={sheetDetent}
              onDetentChange={setSheetDetent}
              project={project}
              rooms={rooms}
              floors={project.floors}
              activeFloor={activeFloor}
              variants={normalized.variants}
              activeVariant={activeVariant}
              onOpenCoverFrame={() => setCoverFrameOpen(true)}
            />
            <MobileToBuySheet
              open={activeSheet === 'to_buy'}
              onClose={() => setActiveSheet(null)}
              detent={sheetDetent}
              onDetentChange={setSheetDetent}
              onStartPlace={() => {
                if (!editMode) setEditMode(true);
              }}
            />
          </>
        )}

        {/* Mobile Walk-mode thumb joystick (push to walk; drag the view to look around) */}
        {cameraMode === 'walk' && !catalogOpen && <MobileWalkJoystick />}

        {/* Mobile Stack Surface Stepper ("Shelf ▲▼") when multiple surfaces fit under drag/place */}
        {activeStackOptions.length > 1 && (() => {
          const len = activeStackOptions.length;
          const idx = ((activeStackSurfaceIndex % len) + len) % len;
          const activeOpt = activeStackOptions[idx];
          return (
            <div className="pointer-events-auto absolute top-14 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border border-[#1E7F5C]/40 bg-[#FFFFFF]/95 px-2.5 py-1 shadow-md backdrop-blur-xs">
              <span className="text-[11px] font-semibold text-[#1E7F5C]">
                Shelf: {activeOpt?.label || `${idx + 1}/${len}`}
              </span>
              <button
                type="button"
                aria-label="Higher shelf"
                onClick={() => stepStackSurfaceIndex(-1)}
                className="rounded-full border border-[#E5E2DC] bg-[#F7F6F3] px-1.5 py-0.5 text-[10px] font-bold text-[#18181B] active:bg-[#EDF2FA]"
              >
                ▲
              </button>
              <button
                type="button"
                aria-label="Lower shelf"
                onClick={() => stepStackSurfaceIndex(1)}
                className="rounded-full border border-[#E5E2DC] bg-[#F7F6F3] px-1.5 py-0.5 text-[10px] font-bold text-[#18181B] active:bg-[#EDF2FA]"
              >
                ▼
              </button>
            </div>
          );
        })()}

        {/* Mobile Selection / Edit Bottom Sheet (Draggable Peek ↔ Expanded + frosted glass) */}
        <MobileBottomSheet
          open={Boolean(
            (selectedRoom || selectedItem || selectedOpening || selectedMep) &&
              !catalogOpen &&
              !placingItem &&
              !activeSheet,
          )}
          onClose={() => setSelection(null)}
          detent={sheetDetent}
          onDetentChange={setSheetDetent}
          peekMaxHeight="110px"
          expandedMaxHeight="60vh"
          zIndexClass="z-30"
          testId="mobile-selection-sheet"
          header={
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSheetDetent((d) => (d === 'expanded' ? 'peek' : 'expanded'))}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <div className="min-w-0 flex-1">
                  {sheetDetent === 'expanded' && (
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
                      {selectedRoom
                        ? 'Room Info'
                        : selectedItem
                          ? 'Item Details'
                          : selectedOpening
                            ? `${selectedOpening.kind} Details`
                            : 'MEP Point'}
                    </div>
                  )}
                  <div className="truncate text-[13.5px] font-semibold capitalize text-[#18181B]">
                    {selectedRoom?.name ??
                      selectedItem?.name ??
                      (selectedOpening
                        ? `${selectedOpening.doorStyle ?? 'single'} ${selectedOpening.kind}`
                        : selectedMep?.label)}
                  </div>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-1">
                {selectedItem?.light && (
                  <button
                    type="button"
                    onClick={() =>
                      updatePlacedItem(selectedItem.id, {
                        lightOn: !(selectedItem.lightOn ?? true),
                      })
                    }
                    className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                      selectedItem.lightOn !== false
                        ? 'border-[#B45309]/40 bg-[#FEF3C7] text-[#B45309]'
                        : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#18181B]'
                    }`}
                  >
                    {selectedItem.lightOn !== false ? 'Turn off' : 'Turn on'}
                  </button>
                )}
                {selectedItem && itemHasMotion(selectedItem) && (
                  <button
                    type="button"
                    onClick={() => {
                      const isOpen = effectiveOpenAmount(selectedItem) >= 0.5;
                      updatePlacedItem(selectedItem.id, { openAmount: isOpen ? 0 : 1 });
                    }}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                      effectiveOpenAmount(selectedItem) >= 0.5
                        ? 'border-[#2F5FD0]/40 bg-[#EDF2FA] text-[#2F5FD0]'
                        : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#18181B]'
                    }`}
                  >
                    {effectiveOpenAmount(selectedItem) >= 0.5 ? 'Close' : 'Open'}
                  </button>
                )}
                {selectedItem && (
                  <>
                    {editMode && (
                      <button
                        type="button"
                        onClick={() => {
                          const current = getPlacedItemOwnership(selectedItem);
                          if (current === 'to_buy') {
                            useEditorStore.getState().requestMarkItemOwned(selectedItem.id);
                          } else {
                            updatePlacedItem(selectedItem.id, {
                              ownership: 'to_buy',
                              visibleOnPlan: true,
                            });
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                          getPlacedItemOwnership(selectedItem) === 'to_buy'
                            ? 'border-[#2F5FD0]/35 bg-[#EDF2FA] text-[#2F5FD0]'
                            : 'border-[#1E7F5C]/30 bg-[#E7F5EE] text-[#1E7F5C]'
                        }`}
                      >
                        <ShoppingBag className="h-3 w-3" />
                        {getPlacedItemOwnership(selectedItem) === 'to_buy' ? 'To Buy' : 'Owned'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        updatePlacedItem(selectedItem.id, { locked: !selectedItem.locked })
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                        selectedItem.locked
                          ? 'border-[#B45309]/40 bg-[#FEF3C7] text-[#B45309]'
                          : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#18181B]'
                      }`}
                      aria-label={selectedItem.locked ? 'Unlock item' : 'Lock item'}
                    >
                      {selectedItem.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    </button>
                  </>
                )}
                {selectedOpening && (
                  <button
                    type="button"
                    onClick={() =>
                      updateOpening(selectedOpening.id, { locked: !selectedOpening.locked })
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                      selectedOpening.locked
                        ? 'border-[#B45309]/40 bg-[#FEF3C7] text-[#B45309]'
                        : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#18181B]'
                    }`}
                    aria-label={selectedOpening.locked ? 'Unlock opening' : 'Lock opening'}
                  >
                    {selectedOpening.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelection(null)}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F7F6F3] text-[#57534E]"
                  aria-label="Close details"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          }
        >
          {sheetDetent === 'expanded' && (
            <div className="flex-1 overflow-y-auto px-4 py-2.5 pb-6">
            {selectedRoom && activeFloor && (
              <div className="mt-2 space-y-2.5">
                <div className="flex items-center gap-4 font-mono text-[12px] tabular-nums text-[#57534E]">
                  <span>Area: <strong className="text-[#18181B]">{formatArea(selectedRoom.areaMm2, unit)}</strong></span>
                  <span>Perimeter: <strong className="text-[#18181B]">{formatLength(Math.round(selectedRoom.perimeterMm), unit)}</strong></span>
                </div>
                {editMode && (() => {
                  const ov = activeFloor.roomOverrides.find((o) => o.id === selectedRoom.id);
                  const roomCeilMm = ov?.ceilingHeightMm ?? activeFloor.ceilingHeightMm;
                  return (
                    <div className="space-y-2 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#57534E]">Ceiling Height</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            inputMode="decimal"
                            min={180}
                            max={600}
                            step={5}
                            value={Math.round(roomCeilMm / 10)}
                            onChange={(e) => {
                              const cm = Number(e.target.value);
                              if (!Number.isFinite(cm) || cm < 150 || cm > 800) return;
                              setRoomFinish(selectedRoom.id, selectedRoom.centroid, {
                                ceilingHeightMm: Math.round(cm * 10),
                              });
                            }}
                            className="w-16 rounded-lg border border-[#D4D0C7] bg-white px-2 py-1 text-right font-mono text-[12px] tabular-nums text-[#18181B]"
                          />
                          <span className="text-[11px] text-[#8C877E]">cm</span>
                          {ov?.ceilingHeightMm !== undefined && (
                            <button
                              type="button"
                              onClick={() =>
                                setRoomFinish(selectedRoom.id, selectedRoom.centroid, {
                                  ceilingHeightMm: undefined,
                                })
                              }
                              className="text-[10.5px] font-semibold text-[#2F5FD0]"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="block text-[10.5px] font-semibold text-[#57534E]">Floor Material</span>
                          <select
                            value={ov?.floorMaterialId ?? ''}
                            onChange={(e) =>
                              setRoomFinish(selectedRoom.id, selectedRoom.centroid, {
                                floorMaterialId: e.target.value || undefined,
                              })
                            }
                            className="w-full rounded-lg border border-[#D4D0C7] bg-white px-2 py-1.5 text-[11.5px] text-[#18181B]"
                          >
                            <option value="">Default</option>
                            {materials.map((m) => (
                              <option key={m.id} value={m.id}>{m.name}</option>
                            ))}
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="block text-[10.5px] font-semibold text-[#57534E]">Ceiling Material</span>
                          <select
                            value={ov?.ceilingMaterialId ?? ''}
                            onChange={(e) =>
                              setRoomFinish(selectedRoom.id, selectedRoom.centroid, {
                                ceilingMaterialId: e.target.value || undefined,
                              })
                            }
                            className="w-full rounded-lg border border-[#D4D0C7] bg-white px-2 py-1.5 text-[11.5px] text-[#18181B]"
                          >
                            <option value="">Default White</option>
                            {materials.map((m) => (
                              <option key={m.id} value={m.id}>{m.name}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>
                  );
                })()}
                <button
                  type="button"
                  onClick={() =>
                    setFocusedRoomId(focusedRoomId === selectedRoom.id ? null : selectedRoom.id)
                  }
                  className={`flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[12px] font-semibold ${
                    focusedRoomId === selectedRoom.id
                      ? 'border-[#2F5FD0]/40 bg-[#EDF2FA] text-[#2F5FD0]'
                      : 'border-[#1C1917] bg-[#1C1917] text-white'
                  }`}
                >
                  <Focus className="h-3.5 w-3.5" />
                  {focusedRoomId === selectedRoom.id ? 'Show Whole Floor' : 'Isolate & Edit Room'}
                </button>
              </div>
            )}

            {selectedItem && (
              <div className="mt-2 space-y-2.5 text-[12px] text-[#57534E]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono tabular-nums text-[#18181B]">
                    {formatLength(selectedItem.widthMm, unit)} × {formatLength(selectedItem.depthMm, unit)} × {formatLength(selectedItem.heightMm, unit)}
                  </span>
                  <div className="flex items-center gap-2">
                    {selectedItem.priceCents !== undefined && (
                      <span className="font-mono font-semibold text-[#1E7F5C]">
                        {formatPriceCents(selectedItem.priceCents, selectedItem.currency)}
                      </span>
                    )}
                    {selectedItem.productUrl && (
                      <a
                        href={selectedItem.productUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 font-medium text-[#2F5FD0] underline"
                      >
                        Link <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>

                <PlannedChangesSection
                  item={selectedItem}
                  readOnly={!editMode}
                  onStartPickOrEdit={() => setSheetDetent('peek')}
                />

                {/* Mobile Edit Actions */}
                {editMode && (
                  <div className="space-y-2 border-t border-[#E5E2DC] pt-2.5">
                    <div className="grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(selectedItem.locked)}
                        onClick={() => rotatePlacedItem(selectedItem.id, 90)}
                        className="flex items-center justify-center gap-1 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] py-1.5 text-[11px] font-semibold text-[#18181B] disabled:opacity-40"
                      >
                        <RotateCw className="h-3 w-3" /> 90°
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePlacedItem(selectedItem.id, { locked: !selectedItem.locked })
                        }
                        className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] font-semibold ${
                          selectedItem.locked
                            ? 'border-[#B45309]/40 bg-[#FEF3C7] text-[#B45309]'
                            : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#18181B]'
                        }`}
                      >
                        {selectedItem.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                        {selectedItem.locked ? 'Locked' : 'Lock'}
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicatePlacedItem(selectedItem.id)}
                        className="flex items-center justify-center gap-1 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] py-1.5 text-[11px] font-semibold text-[#18181B]"
                      >
                        <Copy className="h-3 w-3" /> Copy
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(selectedItem.locked)}
                        onClick={() => deletePlacedItem(selectedItem.id)}
                        className="flex items-center justify-center gap-1 rounded-lg border border-[#C83232]/25 bg-[#C83232]/8 py-1.5 text-[11px] font-semibold text-[#C83232] disabled:opacity-40"
                      >
                        <Trash2 className="h-3 w-3" /> Del
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {catalogItems.some((c) => c.id === selectedItem.catalogItemId && !c.isBuiltIn) && (
                        <button
                          type="button"
                          onClick={() => openCreateCatalogModal(selectedItem.catalogItemId)}
                          className="flex items-center justify-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-white py-1.5 text-[11.5px] font-semibold text-[#18181B] active:bg-[#F7F6F3]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit Catalog
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEnhanceCatalogModal(selectedItem.catalogItemId)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border border-[#2F5FD0]/30 bg-[#EDF2FA] py-1.5 text-[11.5px] font-semibold text-[#2F5FD0] hover:bg-[#DCE7FD] ${
                          catalogItems.some((c) => c.id === selectedItem.catalogItemId && !c.isBuiltIn)
                            ? ''
                            : 'col-span-2'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Enhance AI
                      </button>
                    </div>

                    {!selectedItem.locked && (
                      <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#F7F6F3] p-1.5">
                        {(
                          [
                            ['W (cm)', 'widthMm', dimW, setDimW],
                            ['D (cm)', 'depthMm', dimD, setDimD],
                            ['H (cm)', 'heightMm', dimH, setDimH],
                          ] as const
                        ).map(([lbl, field, val, setter]) => (
                          <label key={field} className="flex flex-col gap-0.5">
                            <span className="text-[9.5px] font-semibold uppercase tracking-wide text-[#8C877E]">
                              {lbl}
                            </span>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="5"
                              value={val}
                              onChange={(e) => setter(e.target.value)}
                              onBlur={() => commitDimensionCm(field, val)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  commitDimensionCm(field, val);
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                              className="w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 font-mono text-[12px] font-semibold tabular-nums text-[#18181B] focus:border-[#2F5FD0] focus:outline-none"
                            />
                          </label>
                        ))}
                      </div>
                    )}

                    {!selectedItem.locked && (
                      <div className="space-y-1.5 rounded-lg bg-[#F7F6F3] p-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#57534E]">
                            Rotation
                          </span>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              inputMode="numeric"
                              aria-label="Rotation degrees"
                              value={Math.round(((selectedItem.rotationDeg % 360) + 360) % 360)}
                              onChange={(e) => {
                                const v = parseFloat(e.target.value);
                                if (Number.isFinite(v)) {
                                  updatePlacedItem(selectedItem.id, {
                                    rotationDeg: ((v % 360) + 360) % 360,
                                  });
                                }
                              }}
                              className="w-14 rounded-md border border-[#E5E2DC] bg-white px-1.5 py-0.5 text-right font-mono text-[11.5px] font-semibold tabular-nums text-[#18181B]"
                            />
                            <span className="font-mono text-[11px] text-[#57534E]">°</span>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={359}
                          step={1}
                          aria-label="Rotation slider"
                          value={Math.round(((selectedItem.rotationDeg % 360) + 360) % 360)}
                          onChange={(e) =>
                            updatePlacedItem(selectedItem.id, {
                              rotationDeg: Number(e.target.value),
                            })
                          }
                          className="h-1.5 w-full cursor-pointer accent-[#2F5FD0]"
                        />
                        <div className="grid grid-cols-6 gap-1">
                          {[-45, -15, -5, 5, 15, 45].map((delta) => (
                            <button
                              key={delta}
                              type="button"
                              onClick={() => rotatePlacedItem(selectedItem.id, delta)}
                              className="rounded border border-[#E5E2DC] bg-white py-1 font-mono text-[10px] font-semibold tabular-nums text-[#18181B] active:bg-[#EDF2FA]"
                            >
                              {delta > 0 ? `+${delta}°` : `${delta}°`}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {!selectedItem.locked && selectedItem.mountType === 'ceiling' && (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F7F6F3] px-2.5 py-1.5">
                        <span className="text-[10.5px] font-medium text-[#57534E]">
                          Hangs from ceiling
                        </span>
                        <span className="font-mono text-[10.5px] font-medium tabular-nums text-[#57534E]">
                          Bottom at <strong className="text-[#18181B]">{formatLength(selectedItem.elevationMm, unit)}</strong>
                        </span>
                      </div>
                    )}

                    {!selectedItem.locked && selectedItem.mountType === 'floor' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F7F6F3] px-2.5 py-1.5">
                        <span className="font-mono text-[10.5px] font-medium tabular-nums text-[#57534E]">
                          Height: <strong className="text-[#18181B]">{formatLength(selectedItem.elevationMm, unit)}</strong>
                        </span>
                        <div className="flex items-center gap-1">
                          {selectedItem.elevationMm > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                updatePlacedItem(selectedItem.id, {
                                  elevationMm: 0,
                                  hostItemId: null,
                                  hostSurfaceId: null,
                                })
                              }
                              className="rounded-md border border-[#1E7F5C]/35 bg-[#E7F5EE] px-2 py-1 text-[10.5px] font-semibold text-[#1E7F5C]"
                            >
                              Put on floor
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const nextElev = Math.max(0, selectedItem.elevationMm - 50);
                              updatePlacedItem(selectedItem.id, {
                                elevationMm: nextElev,
                                ...(nextElev === 0 ? { hostItemId: null, hostSurfaceId: null } : {}),
                              });
                            }}
                            aria-label="Lower 5 cm"
                            className="rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#18181B]"
                          >
                            ↓ 5cm
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const maxElev = Math.max(
                                0,
                                (activeFloor?.ceilingHeightMm ?? 2700) - selectedItem.heightMm,
                              );
                              updatePlacedItem(selectedItem.id, {
                                elevationMm: Math.min(maxElev, selectedItem.elevationMm + 50),
                              });
                            }}
                            aria-label="Raise 5 cm"
                            className="rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#18181B]"
                          >
                            ↑ 5cm
                          </button>
                        </div>
                      </div>
                    )}

                    {!selectedItem.locked && selectedItem.mountType === 'wall' && (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F7F6F3] px-2.5 py-1.5">
                        <span className="font-mono text-[10.5px] font-medium tabular-nums text-[#57534E]">
                          Height: <strong className="text-[#18181B]">{formatLength(selectedItem.elevationMm, unit)}</strong>
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updatePlacedItem(selectedItem.id, {
                                elevationMm: Math.max(0, selectedItem.elevationMm - 50),
                              })
                            }
                            aria-label="Lower 5 cm"
                            className="rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#18181B]"
                          >
                            ↓ 5cm
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const maxElev = Math.max(
                                0,
                                (activeFloor?.ceilingHeightMm ?? 2700) - selectedItem.heightMm,
                              );
                              updatePlacedItem(selectedItem.id, {
                                elevationMm: Math.min(maxElev, selectedItem.elevationMm + 50),
                              });
                            }}
                            aria-label="Raise 5 cm"
                            className="rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#18181B]"
                          >
                            ↑ 5cm
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const maxElev = Math.max(
                                0,
                                (activeFloor?.ceilingHeightMm ?? 2700) - selectedItem.heightMm,
                              );
                              updatePlacedItem(selectedItem.id, { elevationMm: maxElev });
                            }}
                            aria-label="Flush to ceiling"
                            className="rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#2F5FD0]"
                          >
                            Top
                          </button>
                        </div>
                      </div>
                    )}

                    {!selectedItem.locked && (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F7F6F3] px-2.5 py-1.5">
                        <span className="text-[10.5px] font-medium text-[#57534E]">Nudge 5 cm</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => nudgeSelectedItem(-50, 0)}
                            aria-label="Nudge left"
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#E5E2DC] bg-white text-[#18181B]"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => nudgeSelectedItem(0, -50)}
                            aria-label="Nudge up"
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#E5E2DC] bg-white text-[#18181B]"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => nudgeSelectedItem(0, 50)}
                            aria-label="Nudge down"
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#E5E2DC] bg-white text-[#18181B]"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => nudgeSelectedItem(50, 0)}
                            aria-label="Nudge right"
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#E5E2DC] bg-white text-[#18181B]"
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {selectedOpening && (
              <div className="mt-2 space-y-2 text-[12px] text-[#57534E]">
                <div className="flex items-center justify-between gap-2 font-mono tabular-nums text-[#18181B]">
                  {selectedOpening.kind === 'door' || selectedOpening.kind === 'window' ? (
                    <div className="flex flex-col leading-tight">
                      <span className="text-[11.5px] font-semibold">
                        Total {formatLength(selectedOpening.widthMm, unit)} × {formatLength(selectedOpening.heightMm, unit)}
                      </span>
                      <span className="text-[10.5px] text-[#57534E]">
                        {selectedOpening.kind === 'window' ? 'Inner' : 'Leaf'}{' '}
                        {formatLength(
                          Math.max(
                            200,
                            selectedOpening.widthMm -
                              (selectedOpening.frameThicknessMm ??
                                (selectedOpening.kind === 'window'
                                  ? DEFAULT_WINDOW_FRAME_THICKNESS_MM
                                  : DEFAULT_DOOR_FRAME_THICKNESS_MM)) *
                                2,
                          ),
                          unit,
                        )}
                        {selectedOpening.kind === 'window'
                          ? ` · Floor ${formatLength(selectedOpening.sillHeightMm, unit)}`
                          : ''}{' '}
                        · Frame{' '}
                        {selectedOpening.frameThicknessMm ??
                          (selectedOpening.kind === 'window'
                            ? DEFAULT_WINDOW_FRAME_THICKNESS_MM
                            : DEFAULT_DOOR_FRAME_THICKNESS_MM)}{' '}
                        mm
                      </span>
                    </div>
                  ) : (
                    <span>
                      {formatLength(selectedOpening.widthMm, unit)} × {formatLength(selectedOpening.heightMm, unit)}
                    </span>
                  )}
                  <div className="flex items-center gap-1.5 font-sans">
                    {editMode && (
                      <button
                        type="button"
                        onClick={() =>
                          updateOpening(selectedOpening.id, {
                            locked: !selectedOpening.locked,
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold ${
                          selectedOpening.locked
                            ? 'border-[#B45309]/40 bg-[#FEF3C7] text-[#B45309]'
                            : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#18181B]'
                        }`}
                      >
                        {selectedOpening.locked ? (
                          <Lock className="h-3 w-3" />
                        ) : (
                          <Unlock className="h-3 w-3" />
                        )}
                        {selectedOpening.locked ? 'Locked' : 'Lock'}
                      </button>
                    )}
                    {selectedOpening.kind === 'door' && (
                      <button
                        type="button"
                        onClick={() =>
                          updateOpening(selectedOpening.id, {
                            isOpen: selectedOpening.isOpen === false,
                          })
                        }
                        className="rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-[11px] font-semibold text-[#18181B]"
                      >
                        {selectedOpening.isOpen === false ? 'Open Door' : 'Close Door'}
                      </button>
                    )}
                    {selectedOpening.kind === 'window' &&
                      (selectedOpening.windowStyle ?? 'sliding') !== 'fixed' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateOpening(selectedOpening.id, {
                              isOpen: selectedOpening.isOpen !== true,
                            })
                          }
                          className="rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-[11px] font-semibold text-[#18181B]"
                        >
                          {selectedOpening.isOpen === true ? 'Close' : 'Open'}
                        </button>
                      )}
                  </div>
                </div>

                {selectedOpening.kind === 'window' &&
                  selectedOpening.windowCoveringType === 'roller_shutter' && (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F7F6F3] px-2 py-1">
                      <span className="text-[10.5px] font-semibold text-[#57534E]">
                        Shutter ({selectedOpening.windowCoveringOpenPct ?? 50}%)
                      </span>
                      <div className="flex items-center gap-1">
                        {(
                          [
                            [0, 'Closed'],
                            [50, '50%'],
                            [100, 'Open'],
                          ] as const
                        ).map(([pct, lbl]) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() =>
                              updateOpening(selectedOpening.id, { windowCoveringOpenPct: pct })
                            }
                            className={`rounded border px-2 py-0.5 text-[10.5px] font-semibold ${
                              (selectedOpening.windowCoveringOpenPct ?? 50) === pct
                                ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                                : 'border-[#E5E2DC] bg-white text-[#18181B]'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                {editMode && !selectedOpening.locked && selectedOpeningWall && (
                  <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-1.5 rounded-lg bg-[#F7F6F3] p-1.5">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[9.5px] font-semibold uppercase tracking-wide text-[#8C877E]">
                        ← Start (cm)
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        value={openingStartCm}
                        onChange={(e) => setOpeningStartCm(e.target.value)}
                        onBlur={() => commitOpeningOffsetCm('start', openingStartCm)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            commitOpeningOffsetCm('start', openingStartCm);
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        className="w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 font-mono text-[12px] font-semibold tabular-nums text-[#18181B] focus:border-[#2F5FD0] focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[9.5px] font-semibold uppercase tracking-wide text-[#8C877E]">
                        End → (cm)
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        value={openingEndCm}
                        onChange={(e) => setOpeningEndCm(e.target.value)}
                        onBlur={() => commitOpeningOffsetCm('end', openingEndCm)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            commitOpeningOffsetCm('end', openingEndCm);
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        className="w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 font-mono text-[12px] font-semibold tabular-nums text-[#18181B] focus:border-[#2F5FD0] focus:outline-none"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (!activeFloor) return;
                        const seg = computeOpeningWallSegment(
                          selectedOpening,
                          selectedOpeningWall,
                          activeFloor.walls,
                        );
                        updateOpening(selectedOpening.id, {
                          offsetAlongWallMm: Math.round(
                            seg.segmentStartMm +
                              (seg.segmentLengthMm - selectedOpening.widthMm) * 0.5,
                          ),
                        });
                      }}
                      className="rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11px] font-semibold text-[#2F5FD0]"
                    >
                      Center
                    </button>
                  </div>
                )}

                {editMode && selectedOpening.kind === 'door' && !selectedOpening.locked && (
                  <div className="space-y-2 border-t border-[#E5E2DC] pt-2">
                    <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#F7F6F3] p-1.5">
                      {(
                        [
                          ['Total W (cm)', 'totalCm', doorTotalWCm, setDoorTotalWCm, 40],
                          ['Leaf W (cm)', 'leafCm', doorLeafWCm, setDoorLeafWCm, 20],
                          ['Frame (mm)', 'frameMm', doorFrameMm, setDoorFrameMm, 0],
                        ] as const
                      ).map(([lbl, field, val, setter, minVal]) => (
                        <label key={field} className="flex flex-col gap-0.5">
                          <span className="text-[9.5px] font-semibold uppercase tracking-wide text-[#8C877E]">
                            {lbl}
                          </span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={minVal}
                            value={val}
                            onChange={(e) => setter(e.target.value)}
                            onBlur={() => commitDoorDimension(field, val)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                commitDoorDimension(field, val);
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                            className="w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 font-mono text-[12px] font-semibold tabular-nums text-[#18181B] focus:border-[#2F5FD0] focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#EFECE6] p-0.5 text-[11px]">
                      {(['single', 'double', 'sliding'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => updateOpening(selectedOpening.id, { doorStyle: st })}
                          className={`rounded-md py-1 font-semibold capitalize ${
                            (selectedOpening.doorStyle ?? 'single') === st
                              ? 'bg-white text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#EFECE6] p-0.5 text-[10.5px]">
                      {(
                        [
                          ['flush', 'Flush'],
                          ['framed', 'Framed'],
                          ['glass', 'Glass'],
                          ['louvered', 'Louver'],
                        ] as const
                      ).map(([pId, pLbl]) => (
                        <button
                          key={pId}
                          type="button"
                          onClick={() => updateOpening(selectedOpening.id, { doorPanelStyle: pId })}
                          className={`rounded-md py-1 font-semibold ${
                            (selectedOpening.doorPanelStyle ?? 'flush') === pId
                              ? 'bg-white text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {pLbl}
                        </button>
                      ))}
                    </div>

                    <input
                      type="text"
                      value={doorAiHint}
                      onChange={(e) => setDoorAiHint(e.target.value)}
                      placeholder="Optional AI hint (e.g. single framed, black handle)"
                      className="w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11px] text-[#18181B] placeholder:text-[#8C877E] focus:border-[#2F5FD0] focus:outline-none"
                    />

                    <div className="grid grid-cols-2 gap-1.5">
                      <label
                        className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#2F5FD0] py-2 text-[11.5px] font-semibold text-white ${
                          matchingDoorPhoto ? 'pointer-events-none opacity-60' : ''
                        }`}
                      >
                        {matchingDoorPhoto ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Camera className="h-3.5 w-3.5" />
                        )}
                        <span>{matchingDoorPhoto ? 'Matching…' : 'Snap Door'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleMobileMatchDoorFile(f);
                          }}
                        />
                      </label>
                      <label
                        className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[#2F5FD0]/35 bg-[#EDF2FA] py-2 text-[11.5px] font-semibold text-[#2F5FD0] ${
                          matchingDoorPhoto ? 'pointer-events-none opacity-60' : ''
                        }`}
                      >
                        <span>Gallery Match</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleMobileMatchDoorFile(f);
                          }}
                        />
                      </label>
                    </div>

                    {lastDoorMatchSummary &&
                      lastDoorMatchSummary.openingId === selectedOpening.id && (
                        <div className="space-y-1 rounded-lg border border-[#1E7F5C]/30 bg-[#1E7F5C]/8 p-2 text-[11px]">
                          <div className="flex items-center gap-1.5 font-semibold text-[#1E7F5C]">
                            <span
                              className="h-3 w-3 shrink-0 rounded-full border"
                              style={{
                                backgroundColor: lastDoorMatchSummary.leafColorHex,
                                borderColor: lastDoorMatchSummary.frameColorHex,
                              }}
                            />
                            <span className="capitalize">Applied: {lastDoorMatchSummary.label}</span>
                          </div>
                          {lastDoorMatchSummary.reasoning && (
                            <p className="text-[10.5px] leading-snug text-[#57534E]">
                              {lastDoorMatchSummary.reasoning}
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setDoorPresetName('Matched Door');
                              setSavingDoorPreset(true);
                            }}
                            className="text-[10.5px] font-semibold text-[#2F5FD0]"
                          >
                            + Save this match to My Doors
                          </button>
                        </div>
                      )}

                    {/* Mobile My Doors Presets */}
                    <div className="space-y-1.5 border-t border-[#E5E2DC] pt-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
                          My Doors ({doorPresets.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setDoorPresetName(
                              `${selectedOpening.doorStyle === 'double' ? 'Double' : selectedOpening.doorStyle === 'sliding' ? 'Sliding' : 'Interior'} Door`,
                            );
                            setSavingDoorPreset((v) => !v);
                          }}
                          className="text-[11px] font-semibold text-[#2F5FD0]"
                        >
                          {savingDoorPreset ? 'Cancel' : '+ Save Current'}
                        </button>
                      </div>

                      {savingDoorPreset && (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const name = doorPresetName.trim();
                            if (!name) return;
                            await saveDoorPreset({
                              name,
                              doorStyle: selectedOpening.doorStyle ?? 'single',
                              doorPanelStyle: selectedOpening.doorPanelStyle ?? 'flush',
                              leafColorHex: selectedOpening.leafColorHex ?? '#C7A27C',
                              frameColorHex: selectedOpening.frameColorHex ?? '#9B7A58',
                              handleFinish: selectedOpening.handleFinish ?? 'nickel',
                              frameThicknessMm:
                                selectedOpening.frameThicknessMm ?? DEFAULT_DOOR_FRAME_THICKNESS_MM,
                              widthMm: selectedOpening.widthMm,
                              heightMm: selectedOpening.heightMm,
                            });
                            setSavingDoorPreset(false);
                            setDoorPresetName('');
                          }}
                          className="flex gap-1"
                        >
                          <input
                            type="text"
                            value={doorPresetName}
                            onChange={(e) => setDoorPresetName(e.target.value)}
                            placeholder="Door name…"
                            className="min-w-0 flex-1 rounded-md border border-[#2F5FD0] bg-white px-2 py-1 text-[11.5px] text-[#18181B]"
                          />
                          <button
                            type="submit"
                            className="rounded-md bg-[#1C1917] px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            Save
                          </button>
                        </form>
                      )}

                      {doorPresets.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {doorPresets.map((preset) => (
                            <div
                              key={preset.id}
                              className="inline-flex items-center gap-1 rounded-full border border-[#E5E2DC] bg-[#F7F6F3] py-0.5 pr-1 pl-1.5 text-[11px]"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  updateOpening(selectedOpening.id, {
                                    doorStyle: preset.doorStyle,
                                    doorPanelStyle: preset.doorPanelStyle,
                                    leafColorHex: preset.leafColorHex,
                                    frameColorHex: preset.frameColorHex,
                                    handleFinish: preset.handleFinish,
                                    frameThicknessMm:
                                      preset.frameThicknessMm ?? DEFAULT_DOOR_FRAME_THICKNESS_MM,
                                  })
                                }
                                className="inline-flex items-center gap-1 font-medium text-[#18181B]"
                              >
                                <span
                                  className="h-3 w-3 rounded-full border"
                                  style={{
                                    backgroundColor: preset.leafColorHex,
                                    borderColor: preset.frameColorHex,
                                  }}
                                />
                                <span className="max-w-[100px] truncate">{preset.name}</span>
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${preset.name}`}
                                onClick={() => void deleteDoorPreset(preset.id)}
                                className="rounded-full p-0.5 text-[#8C877E]"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {editMode && selectedOpening.kind === 'window' && !selectedOpening.locked && (
                  <div className="space-y-2 border-t border-[#E5E2DC] pt-2">
                    <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#F7F6F3] p-1.5">
                      {(
                        [
                          ['Total W (cm)', 'totalCm', doorTotalWCm, setDoorTotalWCm, 40],
                          ['Inner W (cm)', 'leafCm', doorLeafWCm, setDoorLeafWCm, 20],
                          ['Frame (mm)', 'frameMm', doorFrameMm, setDoorFrameMm, 0],
                        ] as const
                      ).map(([lbl, field, val, setter, minVal]) => (
                        <label key={field} className="flex flex-col gap-0.5">
                          <span className="text-[9.5px] font-semibold uppercase tracking-wide text-[#8C877E]">
                            {lbl}
                          </span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={minVal}
                            value={val}
                            onChange={(e) => setter(e.target.value)}
                            onBlur={() => commitDoorDimension(field, val)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                commitDoorDimension(field, val);
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                            className="w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 font-mono text-[12px] font-semibold tabular-nums text-[#18181B] focus:border-[#2F5FD0] focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#F7F6F3] p-1.5">
                      {(
                        [
                          ['Height (cm)', 'heightCm', winHeightCm, setWinHeightCm, 30],
                          ['From Floor (cm)', 'sillCm', winSillCm, setWinSillCm, 0],
                        ] as const
                      ).map(([lbl, field, val, setter, minVal]) => (
                        <label key={field} className="flex flex-col gap-0.5">
                          <span className="text-[9.5px] font-semibold uppercase tracking-wide text-[#8C877E]">
                            {lbl}
                          </span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={minVal}
                            value={val}
                            onChange={(e) => setter(e.target.value)}
                            onBlur={() => commitDoorDimension(field, val)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                commitDoorDimension(field, val);
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                            className="w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 font-mono text-[12px] font-semibold tabular-nums text-[#18181B] focus:border-[#2F5FD0] focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>

                    <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#EFECE6] p-0.5 text-[10.5px]">
                      {(
                        [
                          ['fixed', 'Fixed'],
                          ['sliding', 'Slide'],
                          ['casement', 'Swing'],
                          ['awning', 'Tilt'],
                        ] as const
                      ).map(([stVal, lbl]) => (
                        <button
                          key={stVal}
                          type="button"
                          onClick={() =>
                            updateOpening(selectedOpening.id, {
                              windowStyle: stVal,
                              windowPanelCount:
                                stVal === 'sliding'
                                  ? Math.max(2, Math.min(4, selectedOpening.windowPanelCount ?? 2))
                                  : stVal === 'casement'
                                    ? Math.max(1, Math.min(2, selectedOpening.windowPanelCount ?? 1))
                                    : 1,
                              isOpen: stVal === 'fixed' ? false : selectedOpening.isOpen,
                            })
                          }
                          className={`rounded-md py-1 font-semibold ${
                            (selectedOpening.windowStyle ?? 'sliding') === stVal
                              ? 'bg-white text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    {(selectedOpening.windowStyle ?? 'sliding') === 'sliding' && (
                      <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#EFECE6] p-0.5 text-[11px]">
                        {([2, 3, 4] as const).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() =>
                              updateOpening(selectedOpening.id, { windowPanelCount: cnt })
                            }
                            className={`rounded-md py-1 font-semibold ${
                              (selectedOpening.windowPanelCount ?? 2) === cnt
                                ? 'bg-white text-[#18181B] shadow-xs'
                                : 'text-[#57534E]'
                            }`}
                          >
                            {cnt} Panels
                          </button>
                        ))}
                      </div>
                    )}

                    {selectedOpening.windowStyle === 'casement' && (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#EFECE6] p-0.5 text-[11px]">
                          {([1, 2] as const).map((cnt) => (
                            <button
                              key={cnt}
                              type="button"
                              onClick={() =>
                                updateOpening(selectedOpening.id, { windowPanelCount: cnt })
                              }
                              className={`rounded-md py-1 font-semibold ${
                                (selectedOpening.windowPanelCount ?? 1) === cnt
                                  ? 'bg-white text-[#18181B] shadow-xs'
                                  : 'text-[#57534E]'
                              }`}
                            >
                              {cnt === 1 ? 'Single (1)' : 'Double (2)'}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-1 text-[11px]">
                          {(selectedOpening.windowPanelCount ?? 1) === 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateOpening(selectedOpening.id, {
                                  hingeSide: selectedOpening.hingeSide === 'left' ? 'right' : 'left',
                                })
                              }
                              className="rounded-md border border-[#E5E2DC] bg-[#F7F6F3] py-1 font-semibold text-[#18181B]"
                            >
                              Flip Hinge
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              updateOpening(selectedOpening.id, {
                                swingDirection:
                                  selectedOpening.swingDirection === 'inward'
                                    ? 'outward'
                                    : 'inward',
                              })
                            }
                            className={`rounded-md border border-[#E5E2DC] bg-[#F7F6F3] py-1 font-semibold text-[#2F5FD0] ${
                              (selectedOpening.windowPanelCount ?? 1) === 2 ? 'col-span-2' : ''
                            }`}
                          >
                            Swing: {selectedOpening.swingDirection === 'inward' ? 'Inward' : 'Outward'}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#EFECE6] p-0.5 text-[10.5px]">
                      {(
                        [
                          ['clear', 'Clear'],
                          ['frosted', 'Frosted'],
                          ['tinted', 'Tinted'],
                        ] as const
                      ).map(([gVal, lbl]) => (
                        <button
                          key={gVal}
                          type="button"
                          onClick={() =>
                            updateOpening(selectedOpening.id, { windowGlassType: gVal })
                          }
                          className={`rounded-md py-1 font-semibold ${
                            (selectedOpening.windowGlassType ?? 'clear') === gVal
                              ? 'bg-white text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#EFECE6] p-0.5 text-[10.5px]">
                      {(
                        [
                          ['none', 'No Shutter'],
                          ['roller_shutter', 'Roller Shutter'],
                        ] as const
                      ).map(([covVal, lbl]) => (
                        <button
                          key={covVal}
                          type="button"
                          onClick={() =>
                            updateOpening(selectedOpening.id, {
                              windowCoveringType: covVal,
                              windowCoveringOpenPct:
                                covVal === 'none'
                                  ? undefined
                                  : (selectedOpening.windowCoveringOpenPct ?? 50),
                            })
                          }
                          className={`rounded-md py-1 font-semibold ${
                            (selectedOpening.windowCoveringType ?? 'none') === covVal
                              ? 'bg-white text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    <input
                      type="text"
                      value={windowAiHint}
                      onChange={(e) => setWindowAiHint(e.target.value)}
                      placeholder="Optional AI hint (e.g. single swing, frosted glass)"
                      className="w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11px] text-[#18181B] placeholder:text-[#8C877E] focus:border-[#2F5FD0] focus:outline-none"
                    />

                    <div className="grid grid-cols-2 gap-1.5">
                      <label
                        className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#2F5FD0] py-2 text-[11.5px] font-semibold text-white ${
                          matchingWindowPhoto ? 'pointer-events-none opacity-60' : ''
                        }`}
                      >
                        {matchingWindowPhoto ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Camera className="h-3.5 w-3.5" />
                        )}
                        <span>{matchingWindowPhoto ? 'Matching…' : 'Snap Window'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleMobileMatchWindowFile(f);
                          }}
                        />
                      </label>
                      <label
                        className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[#2F5FD0]/35 bg-[#EDF2FA] py-2 text-[11.5px] font-semibold text-[#2F5FD0] ${
                          matchingWindowPhoto ? 'pointer-events-none opacity-60' : ''
                        }`}
                      >
                        <span>Gallery Match</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleMobileMatchWindowFile(f);
                          }}
                        />
                      </label>
                    </div>

                    {lastWindowMatchSummary &&
                      lastWindowMatchSummary.openingId === selectedOpening.id && (
                        <div className="space-y-1 rounded-lg border border-[#1E7F5C]/30 bg-[#1E7F5C]/8 p-2 text-[11px]">
                          <div className="flex items-center gap-1.5 font-semibold text-[#1E7F5C]">
                            <span
                              className="h-3 w-3 shrink-0 rounded-sm border border-[#18181B]/20"
                              style={{ backgroundColor: lastWindowMatchSummary.frameColorHex }}
                            />
                            <span>Applied: {lastWindowMatchSummary.label}</span>
                          </div>
                          {lastWindowMatchSummary.reasoning && (
                            <p className="text-[10.5px] leading-snug text-[#57534E]">
                              {lastWindowMatchSummary.reasoning}
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setWindowPresetName(
                                lastWindowMatchSummary.label.split(' · ')[0] ?? 'Matched Window',
                              );
                              setSavingWindowPreset(true);
                            }}
                            className="text-[10.5px] font-semibold text-[#2F5FD0]"
                          >
                            + Save this match to My Windows
                          </button>
                        </div>
                      )}

                    {/* Mobile My Windows Presets */}
                    <div className="space-y-1.5 border-t border-[#E5E2DC] pt-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
                          My Windows ({windowPresets.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const st = selectedOpening.windowStyle ?? 'sliding';
                            const cnt = selectedOpening.windowPanelCount ?? 2;
                            setWindowPresetName(
                              st === 'sliding' ? `${cnt}-Panel Slider` : 'Window Preset',
                            );
                            setSavingWindowPreset((v) => !v);
                          }}
                          className="text-[11px] font-semibold text-[#2F5FD0]"
                        >
                          {savingWindowPreset ? 'Cancel' : '+ Save Current'}
                        </button>
                      </div>

                      {savingWindowPreset && (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const name = windowPresetName.trim();
                            if (!name) return;
                            await saveWindowPreset({
                              name,
                              windowStyle: selectedOpening.windowStyle ?? 'sliding',
                              windowPanelCount: selectedOpening.windowPanelCount ?? 2,
                              windowMullionStyle: selectedOpening.windowMullionStyle ?? 'none',
                              windowGlassType: selectedOpening.windowGlassType ?? 'clear',
                              frameColorHex: selectedOpening.frameColorHex ?? '#4B4843',
                              sillColorHex: selectedOpening.sillColorHex,
                              frameThicknessMm:
                                selectedOpening.frameThicknessMm ??
                                DEFAULT_WINDOW_FRAME_THICKNESS_MM,
                              windowCoveringType: selectedOpening.windowCoveringType ?? 'none',
                              windowCoveringOpenPct: selectedOpening.windowCoveringOpenPct,
                              windowCoveringColorHex: selectedOpening.windowCoveringColorHex,
                              widthMm: selectedOpening.widthMm,
                              heightMm: selectedOpening.heightMm,
                              sillHeightMm: selectedOpening.sillHeightMm,
                            });
                            setSavingWindowPreset(false);
                            setWindowPresetName('');
                          }}
                          className="flex gap-1"
                        >
                          <input
                            type="text"
                            value={windowPresetName}
                            onChange={(e) => setWindowPresetName(e.target.value)}
                            placeholder="Window name…"
                            className="min-w-0 flex-1 rounded-md border border-[#2F5FD0] bg-white px-2 py-1 text-[11.5px] text-[#18181B]"
                          />
                          <button
                            type="submit"
                            className="rounded-md bg-[#1C1917] px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            Save
                          </button>
                        </form>
                      )}

                      {windowPresets.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {windowPresets.map((preset) => (
                            <div
                              key={preset.id}
                              className="inline-flex items-center gap-1 rounded-full border border-[#E5E2DC] bg-[#F7F6F3] py-0.5 pr-1 pl-1.5 text-[11px]"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  updateOpening(selectedOpening.id, {
                                    windowStyle: preset.windowStyle,
                                    windowPanelCount: preset.windowPanelCount,
                                    windowMullionStyle: preset.windowMullionStyle,
                                    windowGlassType: preset.windowGlassType,
                                    frameColorHex: preset.frameColorHex,
                                    sillColorHex: preset.sillColorHex,
                                    frameThicknessMm:
                                      preset.frameThicknessMm ??
                                      DEFAULT_WINDOW_FRAME_THICKNESS_MM,
                                    windowCoveringType: preset.windowCoveringType ?? 'none',
                                    windowCoveringOpenPct: preset.windowCoveringOpenPct,
                                    windowCoveringColorHex: preset.windowCoveringColorHex,
                                  })
                                }
                                className="inline-flex items-center gap-1 font-medium text-[#18181B]"
                              >
                                <span
                                  className="h-3 w-3 rounded-sm border-2"
                                  style={{
                                    backgroundColor:
                                      preset.windowGlassType === 'tinted'
                                        ? '#556573'
                                        : preset.windowGlassType === 'frosted'
                                          ? '#E5ECF0'
                                          : '#DCEEFB',
                                    borderColor: preset.frameColorHex,
                                  }}
                                />
                                <span className="max-w-[100px] truncate">{preset.name}</span>
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${preset.name}`}
                                onClick={() => void deleteWindowPreset(preset.id)}
                                className="rounded-full p-0.5 text-[#8C877E]"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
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
        </MobileBottomSheet>

        {/* Unified Mobile Add Sheet (Catalog | Paint | Snap) */}
        <MobileBottomSheet
          open={editMode && catalogOpen}
          onClose={() => setCatalogOpen(false)}
          detent={sheetDetent}
          onDetentChange={setSheetDetent}
          peekMaxHeight="36vh"
          expandedMaxHeight="64vh"
          zIndexClass="z-40"
          testId="mobile-add-sheet"
          header={
            <div className="flex w-full items-center justify-between gap-2">
              <div className={`grid flex-1 gap-1 rounded-xl bg-[#EFECE6] p-0.5 text-[12px] ${onOpenSnap ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <button
                  type="button"
                  onClick={() => setAddTab('catalog')}
                  className={`rounded-lg py-1 font-semibold transition-colors ${
                    addTab === 'catalog' ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#57534E]'
                  }`}
                >
                  Catalog
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (materials.length === 0) void loadMaterials();
                    setAddTab('paint');
                  }}
                  className={`rounded-lg py-1 font-semibold transition-colors ${
                    addTab === 'paint' ? 'bg-white text-[#2F5FD0] shadow-xs' : 'text-[#57534E]'
                  }`}
                >
                  Paint
                </button>
                {onOpenSnap && (
                  <button
                    type="button"
                    onClick={() => {
                      setCatalogOpen(false);
                      onOpenSnap();
                    }}
                    className="rounded-lg py-1 font-semibold text-[#57534E] active:bg-white"
                  >
                    Snap
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCatalogOpen(false)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F7F6F3] text-[#57534E]"
                aria-label="Close add sheet"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          }
        >
          {addTab === 'paint' ? (
            <MobileMaterialsSheet open embedded onClose={() => setCatalogOpen(false)} />
          ) : (
            <>
              <div className="space-y-2 border-b border-[#E5E2DC] px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#8C877E]" />
                    <input
                      type="text"
                      value={catalogQuery}
                      onChange={(e) => setCatalogQuery(e.target.value)}
                      placeholder="Search furniture…"
                      className="w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] py-1.5 pr-3 pl-8 text-[12.5px] text-[#18181B]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateCatalogModal(null)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#1C1917] px-2.5 py-1.5 text-[11.5px] font-semibold text-white active:scale-95"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New
                  </button>
                </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#EFECE6] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCatalogScope('mine')}
                    className={`rounded-md py-1 font-semibold ${
                      effectiveCatalogScope === 'mine' ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#57534E]'
                    }`}
                  >
                    My Items ({myCatalogCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCatalogScope('general')}
                    className={`rounded-md py-1 font-semibold ${
                      effectiveCatalogScope === 'general' ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#57534E]'
                    }`}
                  >
                    General
                  </button>
                  <button
                    type="button"
                    onClick={() => setCatalogScope('all')}
                    className={`rounded-md py-1 font-semibold ${
                      effectiveCatalogScope === 'all' ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#57534E]'
                    }`}
                  >
                    All
                  </button>
                </div>
                {effectiveCatalogScope !== 'general' && (
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#F7F6F3] p-0.5 text-[10.5px]">
                    {(['all', 'owned', 'to_buy'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setCatalogOwnershipFilter(opt)}
                        className={`rounded-md py-1 font-medium ${
                          catalogOwnershipFilter === opt
                            ? 'bg-white text-[#18181B] shadow-xs'
                            : 'text-[#57534E]'
                        }`}
                      >
                        {opt === 'all' ? 'All Status' : opt === 'owned' ? 'Owned' : 'To Buy'}
                      </button>
                    ))}
                  </div>
                )}
            </div>

            <div className="grid flex-1 grid-cols-2 gap-2 overflow-y-auto p-3">
              {filteredCatalog.map((item) => {
                const isConfirming = confirmDeleteCatalogId === item.id;
                return (
                  <div
                    key={item.id}
                    className="relative flex flex-col items-center rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/60 p-2 text-left hover:border-[#2F5FD0]"
                  >
                    <button
                      type="button"
                      aria-label={`Enhance ${item.name} with AI`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteCatalogId(null);
                        openEnhanceCatalogModal(item.id);
                      }}
                      className="absolute top-1.5 left-1.5 z-10 inline-flex items-center gap-0.5 rounded-md border border-[#E5E2DC] bg-white/95 px-1.5 py-0.5 text-[10px] font-semibold text-[#2F5FD0] shadow-xs active:bg-[#EDF2FA]"
                    >
                      <Sparkles className="h-3 w-3" />
                    </button>
                    {!item.isBuiltIn && (
                      <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1">
                        {!isConfirming && (
                          <button
                            type="button"
                            aria-label={`Edit ${item.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteCatalogId(null);
                              openCreateCatalogModal(item.id);
                            }}
                            className="inline-flex items-center rounded-md border border-[#E5E2DC] bg-white/95 px-1.5 py-0.5 text-[10px] font-semibold text-[#57534E] shadow-xs active:bg-[#EDF2FA] active:text-[#2F5FD0]"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={isConfirming ? `Confirm delete ${item.name}` : `Delete ${item.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isConfirming) {
                              setConfirmDeleteCatalogId(null);
                              void deleteCatalogItem(item.id);
                            } else {
                              setConfirmDeleteCatalogId(item.id);
                            }
                          }}
                          className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold shadow-xs ${
                            isConfirming
                              ? 'border-[#C83232] bg-[#C83232] text-white'
                              : 'border-[#E5E2DC] bg-white/95 text-[#8C877E] hover:text-[#C83232]'
                          }`}
                        >
                          <Trash2 className="h-3 w-3" />
                          {isConfirming && <span>Delete?</span>}
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteCatalogId(null);
                        startPlacingCatalogItem(item.id);
                        setCatalogOpen(false);
                      }}
                      className="flex w-full flex-col items-center text-left"
                    >
                      <div className="flex h-20 w-full items-center justify-center rounded-lg bg-white p-1">
                        <CatalogThumbnail item={item} alt={item.name} className="h-18 w-24" />
                      </div>
                      <div className="mt-1.5 w-full truncate text-[11.5px] font-semibold text-[#18181B]">
                        {item.name}
                      </div>
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="font-mono-num truncate text-[10px] text-[#57534E]">
                          {formatLength(item.widthMm, unit)} × {formatLength(item.depthMm, unit)}
                        </span>
                        {!item.isBuiltIn && (
                          <span
                            className={`shrink-0 rounded px-1 py-0.2 text-[9px] font-semibold ${
                              getCatalogItemOwnership(item) === 'to_buy'
                                ? 'bg-[#EDF2FA] text-[#2F5FD0]'
                                : 'bg-[#E7F5EE] text-[#1E7F5C]'
                            }`}
                          >
                            {getCatalogItemOwnership(item) === 'to_buy' ? 'To Buy' : 'Owned'}
                          </span>
                        )}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
            </>
          )}
        </MobileBottomSheet>
      </div>
      <CreateCatalogItemModal />
      <EnhanceCatalogItemModal />
    </div>
  );
}

const JOYSTICK_RADIUS_PX = 42;
const JOYSTICK_DEADZONE = 0.12;

/**
 * Virtual thumb joystick for mobile Walk mode: push up to walk forward, sideways to strafe.
 * Analog — the further you push, the faster you walk. Drag the 3D view itself to look around.
 */
function MobileWalkJoystick() {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const centerRef = useRef<{ x: number; y: number } | null>(null);

  const reset = () => {
    centerRef.current = null;
    walkJoystickInput.forward = 0;
    walkJoystickInput.strafe = 0;
    setKnob({ x: 0, y: 0 });
    setActive(false);
  };

  useEffect(() => () => {
    walkJoystickInput.forward = 0;
    walkJoystickInput.strafe = 0;
  }, []);

  const update = (clientX: number, clientY: number) => {
    const c = centerRef.current;
    if (!c) return;
    let dx = clientX - c.x;
    let dy = clientY - c.y;
    const dist = Math.hypot(dx, dy);
    if (dist > JOYSTICK_RADIUS_PX) {
      dx = (dx / dist) * JOYSTICK_RADIUS_PX;
      dy = (dy / dist) * JOYSTICK_RADIUS_PX;
    }
    setKnob({ x: dx, y: dy });
    const nx = dx / JOYSTICK_RADIUS_PX;
    const ny = dy / JOYSTICK_RADIUS_PX;
    const mag = Math.hypot(nx, ny);
    if (mag < JOYSTICK_DEADZONE) {
      walkJoystickInput.forward = 0;
      walkJoystickInput.strafe = 0;
      return;
    }
    // Rescale so movement ramps smoothly from 0 just outside the deadzone
    const scale = (mag - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE) / mag;
    walkJoystickInput.forward = -ny * scale;
    walkJoystickInput.strafe = nx * scale;
  };

  return (
    <div
      data-testid="mobile-walk-joystick"
      className="pointer-events-auto absolute right-5 bottom-36 z-30 select-none"
      style={{ touchAction: 'none' }}
    >
      <div
        role="slider"
        aria-label="Walk joystick"
        aria-valuetext="Push to walk"
        className={`relative flex h-28 w-28 items-center justify-center rounded-full border shadow-md backdrop-blur-xs transition-colors ${
          active ? 'border-[#2F5FD0]/50 bg-[#EDF2FA]/80' : 'border-[#E5E2DC] bg-white/70'
        }`}
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          centerRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          e.currentTarget.setPointerCapture(e.pointerId);
          setActive(true);
          update(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!centerRef.current) return;
          e.stopPropagation();
          update(e.clientX, e.clientY);
        }}
        onPointerUp={reset}
        onPointerCancel={reset}
        onLostPointerCapture={reset}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className="pointer-events-none absolute top-1.5 text-[9px] font-semibold text-[#8C877E]">▲</span>
        <span className="pointer-events-none absolute bottom-1.5 text-[9px] font-semibold text-[#8C877E]">▼</span>
        <span className="pointer-events-none absolute left-2 text-[9px] font-semibold text-[#8C877E]">◀</span>
        <span className="pointer-events-none absolute right-2 text-[9px] font-semibold text-[#8C877E]">▶</span>
        <div
          className={`pointer-events-none h-12 w-12 rounded-full border shadow-lg ${
            active ? 'border-[#2F5FD0] bg-[#2F5FD0]' : 'border-[#D4D0C7] bg-white'
          }`}
          style={{
            transform: `translate(${knob.x}px, ${knob.y}px)`,
            transition: active ? 'none' : 'transform 160ms ease-out',
          }}
        />
      </div>
    </div>
  );
}
