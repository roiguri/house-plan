import { create } from 'zustand';
import {
  computeBlueprintCalibration,
  createDefaultFloor,
  createPlacedItemFromCatalog,
  ensureProjectVariants,
  formatFloorName,
  getActiveVariant,
  getFloorPlacedItems,
  normalizeAngleDeg,
  validateAndClampOpening,
  wallAngleDeg,
  wallDirection,
  wallLengthMm,
  type AiProvidersStatus,
  type AssetJob,
  type AutoTraceFloorDraft,
  type AutoTraceWallsProposal,
  type BlueprintUnderlay,
  type CatalogItem,
  type CreateCatalogItemInput,
  type Floor,
  type LayoutVariant,
  type MobileInboxItem,
  type Opening,
  type OpeningKind,
  type PlacedItem,
  type Point2DMm,
  type Point3DMm,
  type Project,
  type SlabCutout,
  type SnapGuideSegment,
  type Stair,
  type UnitSystem,
  type UpdateCatalogItemInput,
  type VisionItemProposal,
  type Wall,
  type WallKind,
} from '@house-plan/shared';
import { apiClient } from '../api/client';
import { prepareBlueprintFile } from '../utils/pdfToPng';

export type ToolId =
  | 'select'
  | 'wall'
  | 'room'
  | 'door'
  | 'window'
  | 'stair'
  | 'cutout'
  | 'measure';
export type CameraMode = 'orbit' | 'top';
export type LeftTab = 'floors' | 'blueprint' | 'catalog';

export type Selection =
  | { kind: 'wall'; id: string }
  | { kind: 'opening'; id: string }
  | { kind: 'stair'; id: string }
  | { kind: 'cutout'; id: string }
  | { kind: 'room'; id: string }
  | { kind: 'item'; id: string }
  | null;

export interface PlacingPreviewState {
  position: Point2DMm;
  elevationMm: number;
  rotationDeg: number;
  snapLabel: string | null;
}

export type PlacedItemPatch = Partial<
  Pick<
    PlacedItem,
    | 'name'
    | 'position'
    | 'elevationMm'
    | 'rotationDeg'
    | 'widthMm'
    | 'depthMm'
    | 'heightMm'
    | 'primaryColor'
    | 'accentColor'
    | 'materialSpec'
    | 'priceCents'
    | 'currency'
    | 'brand'
    | 'store'
    | 'productUrl'
    | 'notes'
    | 'locked'
  >
>;

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export interface StudioImportPrefill {
  photoUrl: string;
  label?: string;
  proposal?: VisionItemProposal;
  inboxId?: string;
}

export interface AutoTracePreviewState {
  proposal: AutoTraceWallsProposal;
  draft: AutoTraceFloorDraft;
}

export interface ToastItem {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export interface CalibrationSession {
  active: boolean;
  p1Px: { x: number; y: number } | null;
  p2Px: { x: number; y: number } | null;
  autoDeskew: boolean;
}

export interface DisplaySettings {
  ghostFloorBelow: boolean;
  showDoorSwings: boolean;
  showRoomAreas: boolean;
  showGrid: boolean;
  gridSnapEnabled: boolean;
  gridStepMm: number;
  showClearances: boolean;
}

const MAX_HISTORY_STEPS = 100;
const SAVE_DEBOUNCE_MS = 450;

let pendingSaveTimer: ReturnType<typeof setTimeout> | null = null;
let lastSaveGeneration = 0;

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function getActiveFloorFromProject(project: Project): Floor {
  return project.floors.find((f) => f.id === project.activeFloorId) ?? project.floors[0]!;
}

function updateActiveFloorInProject(
  project: Project,
  updater: (floor: Floor) => Floor,
): Project {
  const active = getActiveFloorFromProject(project);
  return {
    ...project,
    floors: project.floors.map((f) => (f.id === active.id ? updater(f) : f)),
  };
}

function updateActiveVariantInProject(
  project: Project,
  updater: (variant: LayoutVariant) => LayoutVariant,
): Project {
  const normalized = ensureProjectVariants(project);
  const active = getActiveVariant(normalized);
  return {
    ...normalized,
    variants: normalized.variants.map((v) => (v.id === active.id ? updater(v) : v)),
  };
}

function isSelectionValid(project: Project, selection: Selection): boolean {
  if (!selection) return true;
  const floor = getActiveFloorFromProject(project);
  switch (selection.kind) {
    case 'wall':
      return floor.walls.some((w) => w.id === selection.id);
    case 'opening':
      return floor.openings.some((o) => o.id === selection.id);
    case 'stair':
      return floor.stairs.some((s) => s.id === selection.id);
    case 'cutout':
      return floor.slabCutouts.some((c) => c.id === selection.id);
    case 'item':
      return getFloorPlacedItems(project, floor.id).some((item) => item.id === selection.id);
    case 'room':
      return true;
  }
}

export interface EditorState {
  project: Project | null;
  loadingProject: boolean;
  saveState: SaveState;
  saveError: string | null;

  past: Project[];
  future: Project[];

  activeTool: ToolId;
  cameraMode: CameraMode;
  cameraFitTick: number;
  zenMode: boolean;
  leftSidebarOpen: boolean;
  leftTab: LeftTab;
  selection: Selection;

  commandPaletteOpen: boolean;
  shortcutsOpen: boolean;
  calibrationModalOpen: boolean;

  display: DisplaySettings;
  calibration: CalibrationSession;

  wallChainStart: Point2DMm | null;
  typedLengthBuffer: string;
  isDraggingHandle: boolean;
  hoveringSelectedObject: boolean;

  catalogItems: CatalogItem[];
  catalogLoading: boolean;
  placingCatalogItemId: string | null;
  placingRotationDeg: number;
  placingPreview: PlacingPreviewState | null;
  bomDrawerOpen: boolean;
  createCatalogModalOpen: boolean;
  editingCatalogItemId: string | null;
  measureStart: Point3DMm | null;
  measureEnd: Point3DMm | null;
  measureHover: Point3DMm | null;
  activeSnapGuides: SnapGuideSegment[];

  aiStatus: AiProvidersStatus | null;
  assetJobs: AssetJob[];
  mobileInbox: MobileInboxItem[];
  phoneSyncOpen: boolean;
  autoTracingWalls: boolean;
  autoTracePreview: AutoTracePreviewState | null;
  studioImportPrefill: StudioImportPrefill | null;

  toasts: ToastItem[];

  // Lifecycle & persistence
  loadProject: (id: string) => Promise<void>;
  openLoadedProject: (project: Project, options?: { startInTopPlan?: boolean; leftTab?: LeftTab }) => void;
  closeProject: () => Promise<void>;
  flushSave: () => Promise<void>;

  // History & low-level mutation
  mutateProject: (updater: (project: Project) => Project | null, options?: { pushHistory?: boolean }) => void;
  pushUndoSnapshot: (snapshot: Project) => void;
  undo: () => void;
  redo: () => void;

  // UI & View state
  setTool: (tool: ToolId) => void;
  setCameraMode: (mode: CameraMode) => void;
  toggleCameraMode: () => void;
  triggerFitCamera: () => void;
  toggleZenMode: () => void;
  setZenMode: (value: boolean) => void;
  toggleLeftSidebar: () => void;
  setLeftTab: (tab: LeftTab) => void;
  setSelection: (selection: Selection) => void;
  setDraggingHandle: (dragging: boolean) => void;
  setHoveringSelectedObject: (hovering: boolean) => void;
  setDisplayOption: <K extends keyof DisplaySettings>(key: K, value: DisplaySettings[K]) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setCalibrationModalOpen: (open: boolean) => void;

  // Wall drawing helpers
  setWallChainStart: (pt: Point2DMm | null) => void;
  appendTypedDigit: (ch: string) => void;
  backspaceTypedLength: () => void;
  clearTypedLength: () => void;

  // Project & Floor operations
  setProjectName: (name: string) => void;
  setUnitSystem: (unit: UnitSystem) => void;
  setActiveFloor: (floorId: string) => void;
  addFloor: () => void;
  deleteFloor: (floorId: string) => void;
  updateActiveFloorMeta: (patch: { name?: string; ceilingHeightMm?: number; slabThicknessMm?: number }) => void;

  // Geometry operations
  addWall: (
    start: Point2DMm,
    end: Point2DMm,
    options?: { kind?: WallKind; thicknessMm?: number; heightMm?: number; select?: boolean },
  ) => Wall | null;
  addRoomRectangle: (cornerA: Point2DMm, cornerB: Point2DMm, kind?: WallKind) => void;
  updateWall: (wallId: string, patch: { thicknessMm?: number; heightMm?: number; kind?: WallKind; lengthMm?: number; angleDeg?: number; locked?: boolean }) => void;
  moveWallEndpoint: (wallId: string, endpoint: 'start' | 'end', nextPoint: Point2DMm, pushHistory?: boolean) => void;
  deleteWall: (wallId: string) => void;

  addOpening: (wallId: string, offsetAlongWallMm: number, kind: OpeningKind) => Opening | null;
  updateOpening: (
    openingId: string,
    patch: Partial<Pick<Opening, 'kind' | 'offsetAlongWallMm' | 'widthMm' | 'heightMm' | 'sillHeightMm' | 'hingeSide' | 'swingDirection' | 'swingAngleDeg' | 'locked'>>,
  ) => void;
  deleteOpening: (openingId: string) => void;

  addStair: (position: Point2DMm, rotationDeg?: number) => Stair | null;
  updateStair: (stairId: string, patch: Partial<Omit<Stair, 'id' | 'type'>>) => void;
  deleteStair: (stairId: string) => void;

  addSlabCutout: (position: Point2DMm) => SlabCutout | null;
  updateSlabCutout: (cutoutId: string, patch: Partial<Omit<SlabCutout, 'id'>>) => void;
  deleteSlabCutout: (cutoutId: string) => void;

  setRoomName: (roomId: string, name: string, anchor: Point2DMm) => void;
  deleteSelected: () => void;

  // Catalog CRUD
  loadCatalog: () => Promise<void>;
  createCatalogItem: (input: CreateCatalogItemInput) => Promise<CatalogItem | null>;
  updateCatalogItem: (id: string, patch: UpdateCatalogItemInput) => Promise<CatalogItem | null>;
  deleteCatalogItem: (id: string) => Promise<void>;

  // Placed item placement & editing
  startPlacingCatalogItem: (catalogItemId: string) => void;
  cancelPlacingCatalogItem: () => void;
  rotatePlacingItem: (deltaDeg?: number) => void;
  setPlacingPreview: (preview: PlacingPreviewState | null) => void;
  setActiveSnapGuides: (guides: SnapGuideSegment[]) => void;
  placeCatalogItem: (
    catalogItemId: string,
    position: Point2DMm,
    overrides?: Partial<Pick<PlacedItem, 'rotationDeg' | 'elevationMm' | 'widthMm' | 'depthMm' | 'heightMm' | 'locked'>>,
  ) => PlacedItem | null;
  updatePlacedItem: (itemId: string, patch: PlacedItemPatch) => void;
  movePlacedItem: (
    itemId: string,
    position: Point2DMm,
    elevationMm: number,
    rotationDeg: number,
    pushHistory?: boolean,
  ) => void;
  rotatePlacedItem: (itemId: string, deltaDeg?: number) => void;
  duplicatePlacedItem: (itemId: string) => void;
  deletePlacedItem: (itemId: string) => void;

  // Layout variants & right-edge BOM drawer
  switchVariant: (variantId: string) => void;
  createVariant: (name: string, duplicateFromId?: string) => void;
  renameVariant: (variantId: string, name: string) => void;
  deleteVariant: (variantId: string) => void;
  setBomDrawerOpen: (open: boolean) => void;
  openCreateCatalogModal: (editId?: string | null) => void;
  closeCreateCatalogModal: () => void;

  // 3D tape measure
  recordMeasurePoint: (pt: Point3DMm) => void;
  setMeasureHover: (pt: Point3DMm | null) => void;
  clearMeasure: () => void;

  // Blueprint operations
  uploadBlueprintToActiveFloor: (file: File) => Promise<void>;
  updateBlueprint: (patch: Partial<Omit<BlueprintUnderlay, 'assetId' | 'url' | 'originalFileName' | 'imageWidthPx' | 'imageHeightPx'>>) => void;
  removeBlueprint: () => void;
  startCalibration: () => void;
  cancelCalibration: () => void;
  recordCalibrationPixelPoint: (px: { x: number; y: number }) => void;
  setCalibrationAutoDeskew: (enabled: boolean) => void;
  applyCalibration: (knownDistanceMm: number) => void;

  // Phase 3 AI, async 3D mesh jobs, Auto-Trace & LAN Companion
  loadAiStatus: () => Promise<void>;
  pollAssetJobs: () => Promise<void>;
  startImageTo3DJob: (payload: {
    catalogItemId?: string;
    sourcePhotoUrl: string;
    promptHint?: string;
    widthMm: number;
    depthMm: number;
    heightMm: number;
    primaryColor?: string;
    accentColor?: string;
  }) => Promise<AssetJob | null>;
  openQuickItemStudioFromInbox: (item: MobileInboxItem) => void;
  setPhoneSyncOpen: (open: boolean) => void;
  loadMobileInbox: () => Promise<void>;
  dismissMobileInboxItem: (id: string) => Promise<void>;
  loadMobileBlueprintToActiveFloor: (item: MobileInboxItem) => Promise<void>;
  runAutoTraceWalls: (hintText?: string) => Promise<void>;
  applyAutoTraceDraft: (mode: 'replace' | 'merge') => void;
  clearAutoTracePreview: () => void;

  // Toasts
  pushToast: (tone: ToastItem['tone'], message: string) => void;
  dismissToast: (id: string) => void;
}

function scheduleAutosave(getState: () => EditorState, setState: (partial: Partial<EditorState>) => void) {
  if (pendingSaveTimer) {
    clearTimeout(pendingSaveTimer);
  }
  const gen = ++lastSaveGeneration;
  setState({ saveState: 'saving', saveError: null });

  pendingSaveTimer = setTimeout(async () => {
    pendingSaveTimer = null;
    const current = getState().project;
    if (!current) return;
    try {
      const saved = await apiClient.updateProject(current);
      if (gen === lastSaveGeneration) {
        setState({ saveState: 'saved', saveError: null });
      }
      void saved;
    } catch (err) {
      if (gen === lastSaveGeneration) {
        const message = err instanceof Error ? err.message : 'Failed to save changes.';
        setState({ saveState: 'error', saveError: message });
        getState().pushToast('error', `Autosave failed: ${message}`);
      }
    }
  }, SAVE_DEBOUNCE_MS);
}

export const useEditorStore = create<EditorState>((set, get) => ({
  project: null,
  loadingProject: false,
  saveState: 'idle',
  saveError: null,

  past: [],
  future: [],

  activeTool: 'select',
  cameraMode: 'orbit',
  cameraFitTick: 0,
  zenMode: false,
  leftSidebarOpen: true,
  leftTab: 'floors',
  selection: null,

  commandPaletteOpen: false,
  shortcutsOpen: false,
  calibrationModalOpen: false,

  display: {
    ghostFloorBelow: true,
    showDoorSwings: true,
    showRoomAreas: true,
    showGrid: true,
    gridSnapEnabled: true,
    gridStepMm: 50,
    showClearances: true,
  },

  calibration: {
    active: false,
    p1Px: null,
    p2Px: null,
    autoDeskew: false,
  },

  wallChainStart: null,
  typedLengthBuffer: '',
  isDraggingHandle: false,
  hoveringSelectedObject: false,

  catalogItems: [],
  catalogLoading: false,
  placingCatalogItemId: null,
  placingRotationDeg: 0,
  placingPreview: null,
  bomDrawerOpen: false,
  createCatalogModalOpen: false,
  editingCatalogItemId: null,
  measureStart: null,
  measureEnd: null,
  measureHover: null,
  activeSnapGuides: [],

  aiStatus: null,
  assetJobs: [],
  mobileInbox: [],
  phoneSyncOpen: false,
  autoTracingWalls: false,
  autoTracePreview: null,
  studioImportPrefill: null,

  toasts: [],

  async loadProject(id: string) {
    set({ loadingProject: true, saveError: null });
    try {
      const loaded = ensureProjectVariants(await apiClient.getProject(id));
      set({
        project: loaded,
        loadingProject: false,
        saveState: 'saved',
        past: [],
        future: [],
        selection: null,
        activeTool: 'select',
        cameraMode: 'orbit',
        wallChainStart: null,
        typedLengthBuffer: '',
        placingCatalogItemId: null,
        placingPreview: null,
        activeSnapGuides: [],
        bomDrawerOpen: false,
        createCatalogModalOpen: false,
        editingCatalogItemId: null,
        measureStart: null,
        measureEnd: null,
        measureHover: null,
        calibration: { active: false, p1Px: null, p2Px: null, autoDeskew: false },
        calibrationModalOpen: false,
        cameraFitTick: get().cameraFitTick + 1,
      });
      if (get().catalogItems.length === 0) {
        void get().loadCatalog();
      }
    } catch (err) {
      set({ loadingProject: false });
      get().pushToast('error', err instanceof Error ? err.message : 'Could not load project.');
      throw err;
    }
  },

  openLoadedProject(project, options) {
    if (pendingSaveTimer) {
      clearTimeout(pendingSaveTimer);
      pendingSaveTimer = null;
    }
    const normalized = ensureProjectVariants(project);
    set({
      project: normalized,
      loadingProject: false,
      saveState: 'saved',
      saveError: null,
      past: [],
      future: [],
      selection: null,
      activeTool: 'select',
      cameraMode: options?.startInTopPlan ? 'top' : 'orbit',
      leftTab: options?.leftTab ?? 'floors',
      wallChainStart: null,
      typedLengthBuffer: '',
      placingCatalogItemId: null,
      placingPreview: null,
      activeSnapGuides: [],
      bomDrawerOpen: false,
      createCatalogModalOpen: false,
      editingCatalogItemId: null,
      measureStart: null,
      measureEnd: null,
      measureHover: null,
      calibration: { active: false, p1Px: null, p2Px: null, autoDeskew: false },
      calibrationModalOpen: false,
      cameraFitTick: get().cameraFitTick + 1,
    });
    if (get().catalogItems.length === 0) {
      void get().loadCatalog();
    }
  },

  async flushSave() {
    if (pendingSaveTimer) {
      clearTimeout(pendingSaveTimer);
      pendingSaveTimer = null;
    }
    const { project, saveState } = get();
    if (!project || saveState !== 'saving') return;
    try {
      await apiClient.updateProject(project);
      set({ saveState: 'saved', saveError: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save changes.';
      set({ saveState: 'error', saveError: message });
    }
  },

  async closeProject() {
    await get().flushSave();
    set({
      project: null,
      selection: null,
      hoveringSelectedObject: false,
      past: [],
      future: [],
      wallChainStart: null,
      typedLengthBuffer: '',
      placingCatalogItemId: null,
      placingPreview: null,
      activeSnapGuides: [],
      bomDrawerOpen: false,
      createCatalogModalOpen: false,
      editingCatalogItemId: null,
      measureStart: null,
      measureEnd: null,
      measureHover: null,
      calibrationModalOpen: false,
      calibration: { active: false, p1Px: null, p2Px: null, autoDeskew: false },
    });
  },

  mutateProject(updater, options) {
    const pushHistory = options?.pushHistory ?? true;
    const current = get().project;
    if (!current) return;
    const next = updater(current);
    if (!next) return;

    if (pushHistory) {
      const nextPast = [...get().past, current].slice(-MAX_HISTORY_STEPS);
      set({ project: next, past: nextPast, future: [] });
    } else {
      set({ project: next });
    }
    scheduleAutosave(get, set);
  },

  pushUndoSnapshot(snapshot) {
    const nextPast = [...get().past, snapshot].slice(-MAX_HISTORY_STEPS);
    set({ past: nextPast, future: [] });
  },

  undo() {
    const { past, project, future, selection } = get();
    if (!project || past.length === 0) return;
    const previous = past[past.length - 1]!;
    const nextPast = past.slice(0, -1);
    const nextFuture = [project, ...future].slice(0, MAX_HISTORY_STEPS);
    set({
      project: previous,
      past: nextPast,
      future: nextFuture,
      selection: isSelectionValid(previous, selection) ? selection : null,
    });
    scheduleAutosave(get, set);
  },

  redo() {
    const { past, project, future, selection } = get();
    if (!project || future.length === 0) return;
    const next = future[0]!;
    const nextFuture = future.slice(1);
    const nextPast = [...past, project].slice(-MAX_HISTORY_STEPS);
    set({
      project: next,
      past: nextPast,
      future: nextFuture,
      selection: isSelectionValid(next, selection) ? selection : null,
    });
    scheduleAutosave(get, set);
  },

  setTool(tool) {
    set((s) => ({
      activeTool: tool,
      hoveringSelectedObject: false,
      wallChainStart: null,
      typedLengthBuffer: '',
      placingCatalogItemId: null,
      placingPreview: null,
      activeSnapGuides: [],
      measureStart: tool === 'measure' ? s.measureStart : null,
      measureEnd: tool === 'measure' ? s.measureEnd : null,
      measureHover: tool === 'measure' ? s.measureHover : null,
    }));
  },

  setCameraMode(mode) {
    set({ cameraMode: mode });
  },

  toggleCameraMode() {
    set((s) => ({ cameraMode: s.cameraMode === 'orbit' ? 'top' : 'orbit' }));
  },

  triggerFitCamera() {
    set((s) => ({ cameraFitTick: s.cameraFitTick + 1 }));
  },

  toggleZenMode() {
    set((s) => ({ zenMode: !s.zenMode }));
  },

  setZenMode(value) {
    set({ zenMode: value });
  },

  toggleLeftSidebar() {
    set((s) => ({ leftSidebarOpen: !s.leftSidebarOpen }));
  },

  setLeftTab(tab) {
    set({ leftTab: tab, leftSidebarOpen: true });
  },

  setSelection(selection) {
    set((s) => ({
      selection,
      hoveringSelectedObject: selection === null ? false : s.hoveringSelectedObject,
      bomDrawerOpen: selection !== null ? false : s.bomDrawerOpen,
    }));
  },

  setDraggingHandle(isDraggingHandle) {
    set({ isDraggingHandle });
  },

  setHoveringSelectedObject(hoveringSelectedObject) {
    set({ hoveringSelectedObject });
  },

  setDisplayOption(key, value) {
    set((s) => ({ display: { ...s.display, [key]: value } }));
  },

  setCommandPaletteOpen(open) {
    set({ commandPaletteOpen: open });
  },

  setShortcutsOpen(open) {
    set({ shortcutsOpen: open });
  },

  setCalibrationModalOpen(open) {
    set({ calibrationModalOpen: open });
  },

  setWallChainStart(pt) {
    set({ wallChainStart: pt, typedLengthBuffer: '' });
  },

  appendTypedDigit(ch) {
    set((s) => ({ typedLengthBuffer: `${s.typedLengthBuffer}${ch}`.slice(0, 16) }));
  },

  backspaceTypedLength() {
    set((s) => ({ typedLengthBuffer: s.typedLengthBuffer.slice(0, -1) }));
  },

  clearTypedLength() {
    set({ typedLengthBuffer: '' });
  },

  setProjectName(name) {
    const trimmed = name.trim();
    if (!trimmed) return;
    get().mutateProject((p) => ({ ...p, name: trimmed }));
  },

  setUnitSystem(unitSystem) {
    get().mutateProject((p) => ({ ...p, unitSystem }));
  },

  setActiveFloor(floorId) {
    const project = get().project;
    if (!project || !project.floors.some((f) => f.id === floorId)) return;
    set({
      project: { ...project, activeFloorId: floorId },
      selection: null,
      hoveringSelectedObject: false,
      wallChainStart: null,
      typedLengthBuffer: '',
    });
    scheduleAutosave(get, set);
  },

  addFloor() {
    get().mutateProject((p) => {
      const highestIndex = p.floors.reduce((max, f) => Math.max(max, f.levelIndex), 0);
      const nextIndex = highestIndex + 1;
      const newFloor = createDefaultFloor(
        makeId('floor'),
        nextIndex,
        formatFloorName(nextIndex),
        {
          ceilingHeightMm: p.defaultWallHeightMm,
          slabThicknessMm: p.slabThicknessMm,
        },
      );
      return {
        ...p,
        activeFloorId: newFloor.id,
        floors: [...p.floors, newFloor],
      };
    });
    set({ selection: null, wallChainStart: null, typedLengthBuffer: '' });
    get().pushToast('success', 'Added new floor above.');
  },

  deleteFloor(floorId) {
    const current = get().project;
    if (!current || current.floors.length <= 1) {
      get().pushToast('warning', 'A project must keep at least one floor.');
      return;
    }
    get().mutateProject((p) => {
      const remaining = p.floors.filter((f) => f.id !== floorId);
      const nextActive = remaining.some((f) => f.id === p.activeFloorId)
        ? p.activeFloorId
        : remaining[0]!.id;
      return { ...p, floors: remaining, activeFloorId: nextActive };
    });
    set({ selection: null });
  },

  updateActiveFloorMeta(patch) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        name: patch.name !== undefined && patch.name.trim() ? patch.name.trim() : floor.name,
        ceilingHeightMm:
          patch.ceilingHeightMm !== undefined
            ? Math.max(1200, Math.round(patch.ceilingHeightMm))
            : floor.ceilingHeightMm,
        slabThicknessMm:
          patch.slabThicknessMm !== undefined
            ? Math.max(50, Math.round(patch.slabThicknessMm))
            : floor.slabThicknessMm,
      })),
    );
  },

  addWall(start, end, options) {
    const project = get().project;
    if (!project) return null;
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    if (Math.hypot(dx, dz) < 100) {
      get().pushToast('warning', 'Wall must be at least 10 cm long.');
      return null;
    }
    const activeFloor = getActiveFloorFromProject(project);
    const kind = options?.kind ?? 'interior';
    const thicknessMm =
      options?.thicknessMm ??
      (kind === 'exterior'
        ? project.defaultExteriorWallThicknessMm
        : kind === 'partition'
          ? 100
          : project.defaultInteriorWallThicknessMm);
    const heightMm = options?.heightMm ?? activeFloor.ceilingHeightMm;
    const newWall: Wall = {
      id: makeId('wall'),
      start: { x: Math.round(start.x), z: Math.round(start.z) },
      end: { x: Math.round(end.x), z: Math.round(end.z) },
      thicknessMm: Math.round(thicknessMm),
      heightMm: Math.round(heightMm),
      kind,
    };

    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        walls: [...floor.walls, newWall],
      })),
    );
    if (options?.select) {
      set({ selection: { kind: 'wall', id: newWall.id } });
    }
    return newWall;
  },

  addRoomRectangle(cornerA, cornerB, kind = 'exterior') {
    const project = get().project;
    if (!project) return;
    const minX = Math.round(Math.min(cornerA.x, cornerB.x));
    const maxX = Math.round(Math.max(cornerA.x, cornerB.x));
    const minZ = Math.round(Math.min(cornerA.z, cornerB.z));
    const maxZ = Math.round(Math.max(cornerA.z, cornerB.z));
    if (maxX - minX < 600 || maxZ - minZ < 600) {
      get().pushToast('warning', 'Room footprint must be at least 60 × 60 cm.');
      return;
    }
    const activeFloor = getActiveFloorFromProject(project);
    const thicknessMm =
      kind === 'exterior'
        ? project.defaultExteriorWallThicknessMm
        : project.defaultInteriorWallThicknessMm;
    const heightMm = activeFloor.ceilingHeightMm;
    const tl = { x: minX, z: minZ };
    const tr = { x: maxX, z: minZ };
    const br = { x: maxX, z: maxZ };
    const bl = { x: minX, z: maxZ };
    const newWalls: Wall[] = [
      { id: makeId('wall'), start: tl, end: tr, thicknessMm, heightMm, kind },
      { id: makeId('wall'), start: tr, end: br, thicknessMm, heightMm, kind },
      { id: makeId('wall'), start: br, end: bl, thicknessMm, heightMm, kind },
      { id: makeId('wall'), start: bl, end: tl, thicknessMm, heightMm, kind },
    ];
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        walls: [...floor.walls, ...newWalls],
      })),
    );
    set({ activeTool: 'select', selection: { kind: 'wall', id: newWalls[0]!.id } });
    get().pushToast('success', 'Created 4-wall room enclosure.');
  },

  updateWall(wallId, patch) {
    let clampedNotice: string | null = null;
    let blockedLocked = false;
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => {
        const wall = floor.walls.find((w) => w.id === wallId);
        if (!wall) return floor;

        if (wall.locked && patch.locked === undefined) {
          blockedLocked = true;
          return floor;
        }

        let nextEnd = { ...wall.end };
        const currentLen = Math.max(100, wallLengthMm(wall));
        const currentAngle = wallAngleDeg(wall);

        if (patch.lengthMm !== undefined || patch.angleDeg !== undefined) {
          const targetLen =
            patch.lengthMm !== undefined ? Math.max(100, Math.round(patch.lengthMm)) : currentLen;
          const targetRad =
            ((patch.angleDeg !== undefined ? patch.angleDeg : currentAngle) * Math.PI) / 180;
          nextEnd = {
            x: Math.round(wall.start.x + Math.cos(targetRad) * targetLen),
            z: Math.round(wall.start.z + Math.sin(targetRad) * targetLen),
          };
        }

        const updatedWall: Wall = {
          ...wall,
          end: nextEnd,
          thicknessMm:
            patch.thicknessMm !== undefined
              ? Math.max(50, Math.min(1000, Math.round(patch.thicknessMm)))
              : wall.thicknessMm,
          heightMm:
            patch.heightMm !== undefined
              ? Math.max(500, Math.min(8000, Math.round(patch.heightMm)))
              : wall.heightMm,
          kind: patch.kind ?? wall.kind,
          locked: patch.locked ?? wall.locked,
        };

        // Re-clamp openings on this wall to keep geometry strictly valid.
        const updatedOpenings: Opening[] = [];
        const acceptedSiblings: Opening[] = [];
        for (const op of floor.openings) {
          if (op.wallId !== wallId) {
            updatedOpenings.push(op);
            continue;
          }
          const check = validateAndClampOpening(op, updatedWall, acceptedSiblings);
          if (check.valid) {
            if (check.clamped) {
              clampedNotice = 'Adjusted opening position/size to fit updated wall.';
            }
            updatedOpenings.push(check.opening);
            acceptedSiblings.push(check.opening);
          } else {
            clampedNotice = check.reason ?? 'Removed opening that no longer fits wall.';
          }
        }

        return {
          ...floor,
          walls: floor.walls.map((w) => (w.id === wallId ? updatedWall : w)),
          openings: updatedOpenings,
        };
      }),
    );
    if (blockedLocked) {
      get().pushToast('warning', 'Wall is locked — unlock it in the Inspector to edit.');
    } else if (clampedNotice) {
      get().pushToast('warning', clampedNotice);
    }
  },

  moveWallEndpoint(wallId, endpoint, nextPoint, pushHistory = false) {
    get().mutateProject(
      (p) =>
        updateActiveFloorInProject(p, (floor) => {
          const wall = floor.walls.find((w) => w.id === wallId);
          if (!wall || wall.locked) return floor;
          const rounded = { x: Math.round(nextPoint.x), z: Math.round(nextPoint.z) };
          const candidate: Wall = {
            ...wall,
            start: endpoint === 'start' ? rounded : wall.start,
            end: endpoint === 'end' ? rounded : wall.end,
          };
          if (wallLengthMm(candidate) < 100) return floor;
          return {
            ...floor,
            walls: floor.walls.map((w) => (w.id === wallId ? candidate : w)),
          };
        }),
      { pushHistory },
    );
  },

  deleteWall(wallId) {
    const project = get().project;
    if (project) {
      const floor = getActiveFloorFromProject(project);
      const wall = floor.walls.find((w) => w.id === wallId);
      if (wall?.locked) {
        get().pushToast('warning', 'Wall is locked — unlock it in the Inspector before deleting.');
        return;
      }
    }
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        walls: floor.walls.filter((w) => w.id !== wallId),
        openings: floor.openings.filter((o) => o.wallId !== wallId),
      })),
    );
    set((s) => (s.selection?.id === wallId ? { selection: null } : s));
  },

  addOpening(wallId, offsetAlongWallMm, kind) {
    const project = get().project;
    if (!project) return null;
    const floor = getActiveFloorFromProject(project);
    const wall = floor.walls.find((w) => w.id === wallId);
    if (!wall) return null;

    const defaults =
      kind === 'door'
        ? { widthMm: 900, heightMm: 2100, sillHeightMm: 0, swingAngleDeg: 90 }
        : kind === 'window'
          ? { widthMm: 1400, heightMm: 1200, sillHeightMm: 900, swingAngleDeg: 0 }
          : { widthMm: 1200, heightMm: 2200, sillHeightMm: 0, swingAngleDeg: 0 };

    const rawCandidate: Opening = {
      id: makeId('open'),
      wallId,
      kind,
      offsetAlongWallMm: Math.max(0, Math.round(offsetAlongWallMm - defaults.widthMm / 2)),
      widthMm: defaults.widthMm,
      heightMm: Math.min(defaults.heightMm, Math.max(800, wall.heightMm - 100)),
      sillHeightMm: defaults.sillHeightMm,
      hingeSide: 'left',
      swingDirection: 'inward',
      swingAngleDeg: defaults.swingAngleDeg,
    };

    const siblingOpenings = floor.openings.filter((o) => o.wallId === wallId);
    const check = validateAndClampOpening(rawCandidate, wall, siblingOpenings);
    if (!check.valid) {
      get().pushToast('warning', check.reason ?? 'Opening cannot fit at that position.');
      return null;
    }

    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (fl) => ({
        ...fl,
        openings: [...fl.openings, check.opening],
      })),
    );
    set({ selection: { kind: 'opening', id: check.opening.id }, activeTool: 'select' });
    if (check.clamped) {
      get().pushToast('info', 'Opening snapped cleanly within wall clearances.');
    }
    return check.opening;
  },

  updateOpening(openingId, patch) {
    let feedback: { tone: ToastItem['tone']; message: string } | null = null;
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => {
        const current = floor.openings.find((o) => o.id === openingId);
        if (!current) return floor;
        if (current.locked && patch.locked === undefined) {
          feedback = {
            tone: 'warning',
            message: 'Opening is locked — unlock it in the Inspector to edit.',
          };
          return floor;
        }
        const wall = floor.walls.find((w) => w.id === current.wallId);
        if (!wall) return floor;

        if (patch.locked !== undefined && Object.keys(patch).length === 1) {
          return {
            ...floor,
            openings: floor.openings.map((o) =>
              o.id === openingId ? { ...o, locked: patch.locked } : o,
            ),
          };
        }

        const nextCandidate: Opening = {
          ...current,
          ...patch,
          offsetAlongWallMm:
            patch.offsetAlongWallMm !== undefined
              ? Math.max(0, Math.round(patch.offsetAlongWallMm))
              : current.offsetAlongWallMm,
          widthMm:
            patch.widthMm !== undefined
              ? Math.max(250, Math.round(patch.widthMm))
              : current.widthMm,
          heightMm:
            patch.heightMm !== undefined
              ? Math.max(250, Math.round(patch.heightMm))
              : current.heightMm,
          sillHeightMm:
            patch.sillHeightMm !== undefined
              ? Math.max(0, Math.round(patch.sillHeightMm))
              : current.sillHeightMm,
        };

        const siblings = floor.openings.filter((o) => o.wallId === wall.id && o.id !== openingId);
        const check = validateAndClampOpening(nextCandidate, wall, siblings);
        if (!check.valid) {
          feedback = {
            tone: 'warning',
            message: check.reason ?? 'Update would overlap another opening or exceed wall bounds.',
          };
          return floor;
        }
        if (check.clamped) {
          feedback = { tone: 'info', message: 'Opening dimensions clamped to fit wall bounds.' };
        }
        return {
          ...floor,
          openings: floor.openings.map((o) => (o.id === openingId ? check.opening : o)),
        };
      }),
    );
    if (feedback) {
      const msg: { tone: ToastItem['tone']; message: string } = feedback;
      get().pushToast(msg.tone, msg.message);
    }
  },

  deleteOpening(openingId) {
    const project = get().project;
    if (project) {
      const floor = getActiveFloorFromProject(project);
      const current = floor.openings.find((o) => o.id === openingId);
      if (current?.locked) {
        get().pushToast('warning', 'Opening is locked — unlock it in the Inspector before deleting.');
        return;
      }
    }
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        openings: floor.openings.filter((o) => o.id !== openingId),
      })),
    );
    set((s) => (s.selection?.id === openingId ? { selection: null } : s));
  },

  addStair(position, rotationDeg = 0) {
    const project = get().project;
    if (!project) return null;
    const floor = getActiveFloorFromProject(project);
    const stair: Stair = {
      id: makeId('stair'),
      type: 'straight',
      position: { x: Math.round(position.x), z: Math.round(position.z) },
      rotationDeg,
      widthMm: 1000,
      runMm: 4200,
      riseMm: floor.ceilingHeightMm + floor.slabThicknessMm,
      riserCount: 16,
      autoCutSlabAbove: true,
    };
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (fl) => ({
        ...fl,
        stairs: [...fl.stairs, stair],
      })),
    );
    set({ selection: { kind: 'stair', id: stair.id }, activeTool: 'select' });
    return stair;
  },

  updateStair(stairId, patch) {
    let blockedLocked = false;
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        stairs: floor.stairs.map((st) => {
          if (st.id !== stairId) return st;
          if (st.locked && patch.locked === undefined) {
            blockedLocked = true;
            return st;
          }
          return {
            ...st,
            ...patch,
            widthMm:
              patch.widthMm !== undefined
                ? Math.max(600, Math.round(patch.widthMm))
                : st.widthMm,
            runMm:
              patch.runMm !== undefined ? Math.max(1000, Math.round(patch.runMm)) : st.runMm,
            riseMm:
              patch.riseMm !== undefined ? Math.max(500, Math.round(patch.riseMm)) : st.riseMm,
            riserCount:
              patch.riserCount !== undefined
                ? Math.max(2, Math.min(60, Math.round(patch.riserCount)))
                : st.riserCount,
          };
        }),
      })),
    );
    if (blockedLocked) {
      get().pushToast('warning', 'Staircase is locked — unlock it in the Inspector to edit.');
    }
  },

  deleteStair(stairId) {
    const project = get().project;
    if (project) {
      const floor = getActiveFloorFromProject(project);
      const stair = floor.stairs.find((st) => st.id === stairId);
      if (stair?.locked) {
        get().pushToast('warning', 'Staircase is locked — unlock it in the Inspector before deleting.');
        return;
      }
    }
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        stairs: floor.stairs.filter((st) => st.id !== stairId),
      })),
    );
    set((s) => (s.selection?.id === stairId ? { selection: null } : s));
  },

  addSlabCutout(position) {
    const project = get().project;
    if (!project) return null;
    const cutout: SlabCutout = {
      id: makeId('cutout'),
      position: { x: Math.round(position.x), z: Math.round(position.z) },
      widthMm: 1200,
      depthMm: 2800,
      rotationDeg: 0,
      label: 'Slab Opening',
    };
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        slabCutouts: [...floor.slabCutouts, cutout],
      })),
    );
    set({ selection: { kind: 'cutout', id: cutout.id }, activeTool: 'select' });
    return cutout;
  },

  updateSlabCutout(cutoutId, patch) {
    let blockedLocked = false;
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        slabCutouts: floor.slabCutouts.map((c) => {
          if (c.id !== cutoutId) return c;
          if (c.locked && patch.locked === undefined) {
            blockedLocked = true;
            return c;
          }
          return {
            ...c,
            ...patch,
            widthMm:
              patch.widthMm !== undefined ? Math.max(300, Math.round(patch.widthMm)) : c.widthMm,
            depthMm:
              patch.depthMm !== undefined ? Math.max(300, Math.round(patch.depthMm)) : c.depthMm,
          };
        }),
      })),
    );
    if (blockedLocked) {
      get().pushToast('warning', 'Cutout is locked — unlock it in the Inspector to edit.');
    }
  },

  deleteSlabCutout(cutoutId) {
    const project = get().project;
    if (project) {
      const floor = getActiveFloorFromProject(project);
      const cutout = floor.slabCutouts.find((c) => c.id === cutoutId);
      if (cutout?.locked) {
        get().pushToast('warning', 'Cutout is locked — unlock it in the Inspector before deleting.');
        return;
      }
    }
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        slabCutouts: floor.slabCutouts.filter((c) => c.id !== cutoutId),
      })),
    );
    set((s) => (s.selection?.id === cutoutId ? { selection: null } : s));
  },

  setRoomName(roomId, name, anchor) {
    const trimmed = name.trim();
    if (!trimmed) return;
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => {
        const existingIdx = floor.roomOverrides.findIndex(
          (r) =>
            r.id === roomId ||
            Math.hypot(r.anchor.x - anchor.x, r.anchor.z - anchor.z) < 400,
        );
        if (existingIdx >= 0) {
          return {
            ...floor,
            roomOverrides: floor.roomOverrides.map((r, idx) =>
              idx === existingIdx ? { ...r, name: trimmed, anchor } : r,
            ),
          };
        }
        return {
          ...floor,
          roomOverrides: [...floor.roomOverrides, { id: roomId, name: trimmed, anchor }],
        };
      }),
    );
  },

  deleteSelected() {
    const { selection } = get();
    if (!selection) return;
    switch (selection.kind) {
      case 'wall':
        get().deleteWall(selection.id);
        break;
      case 'opening':
        get().deleteOpening(selection.id);
        break;
      case 'stair':
        get().deleteStair(selection.id);
        break;
      case 'cutout':
        get().deleteSlabCutout(selection.id);
        break;
      case 'item':
        get().deletePlacedItem(selection.id);
        break;
      case 'room':
        set({ selection: null });
        break;
    }
  },

  async loadCatalog() {
    set({ catalogLoading: true });
    try {
      const catalogItems = await apiClient.listCatalog();
      set({ catalogItems, catalogLoading: false });
    } catch (err) {
      set({ catalogLoading: false });
      get().pushToast(
        'error',
        err instanceof Error ? err.message : 'Could not load personal catalog.',
      );
    }
  },

  async createCatalogItem(input) {
    try {
      const created = await apiClient.createCatalogItem(input);
      set((s) => ({
        catalogItems: [created, ...s.catalogItems],
      }));
      get().pushToast('success', `Added "${created.name}" to catalog.`);
      return created;
    } catch (err) {
      get().pushToast(
        'error',
        err instanceof Error ? err.message : 'Could not create catalog item.',
      );
      return null;
    }
  },

  async updateCatalogItem(id, patch) {
    try {
      const updated = await apiClient.updateCatalogItem(id, patch);
      set((s) => ({
        catalogItems: s.catalogItems.map((c) => (c.id === id ? updated : c)),
      }));
      get().pushToast('success', `Updated "${updated.name}".`);
      return updated;
    } catch (err) {
      get().pushToast(
        'error',
        err instanceof Error ? err.message : 'Could not update catalog item.',
      );
      return null;
    }
  },

  async deleteCatalogItem(id) {
    try {
      await apiClient.deleteCatalogItem(id);
      set((s) => ({
        catalogItems: s.catalogItems.filter((c) => c.id !== id),
        placingCatalogItemId: s.placingCatalogItemId === id ? null : s.placingCatalogItemId,
      }));
      get().pushToast('info', 'Removed item from catalog.');
    } catch (err) {
      get().pushToast(
        'error',
        err instanceof Error ? err.message : 'Could not delete catalog item.',
      );
    }
  },

  startPlacingCatalogItem(catalogItemId) {
    set({
      placingCatalogItemId: catalogItemId,
      placingRotationDeg: 0,
      placingPreview: null,
      activeTool: 'select',
      selection: null,
      bomDrawerOpen: false,
      activeSnapGuides: [],
    });
  },

  cancelPlacingCatalogItem() {
    set({
      placingCatalogItemId: null,
      placingPreview: null,
      activeSnapGuides: [],
    });
  },

  rotatePlacingItem(deltaDeg = 90) {
    set((s) => {
      const nextRot = normalizeAngleDeg(s.placingRotationDeg + deltaDeg);
      return {
        placingRotationDeg: nextRot,
        placingPreview: s.placingPreview ? { ...s.placingPreview, rotationDeg: nextRot } : null,
      };
    });
  },

  setPlacingPreview(placingPreview) {
    set({ placingPreview });
  },

  setActiveSnapGuides(activeSnapGuides) {
    set({ activeSnapGuides });
  },

  placeCatalogItem(catalogItemId, position, overrides = {}) {
    const { project, catalogItems, placingRotationDeg } = get();
    if (!project) return null;
    const catItem = catalogItems.find((c) => c.id === catalogItemId);
    if (!catItem) return null;
    const activeFloor = getActiveFloorFromProject(project);

    const placed = createPlacedItemFromCatalog(
      catItem,
      makeId('item'),
      activeFloor.id,
      position,
      {
        rotationDeg: overrides.rotationDeg ?? placingRotationDeg,
        elevationMm: overrides.elevationMm,
        widthMm: overrides.widthMm,
        depthMm: overrides.depthMm,
        heightMm: overrides.heightMm,
        locked: overrides.locked,
      },
    );

    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        items: [...variant.items, placed],
      })),
    );
    set({
      placingCatalogItemId: null,
      placingPreview: null,
      activeSnapGuides: [],
      selection: { kind: 'item', id: placed.id },
      bomDrawerOpen: false,
    });
    return placed;
  },

  updatePlacedItem(itemId, patch) {
    let blockedLocked = false;
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        items: variant.items.map((item) => {
          if (item.id !== itemId) return item;
          if (item.locked && patch.locked === undefined) {
            blockedLocked = true;
            return item;
          }
          return {
            ...item,
            ...patch,
            widthMm:
              patch.widthMm !== undefined
                ? Math.max(50, Math.round(patch.widthMm))
                : item.widthMm,
            depthMm:
              patch.depthMm !== undefined
                ? Math.max(50, Math.round(patch.depthMm))
                : item.depthMm,
            heightMm:
              patch.heightMm !== undefined
                ? Math.max(50, Math.round(patch.heightMm))
                : item.heightMm,
            elevationMm:
              patch.elevationMm !== undefined
                ? Math.max(0, Math.round(patch.elevationMm))
                : item.elevationMm,
            rotationDeg:
              patch.rotationDeg !== undefined
                ? normalizeAngleDeg(patch.rotationDeg)
                : item.rotationDeg,
          };
        }),
      })),
    );
    if (blockedLocked) {
      get().pushToast('warning', 'Item is locked — unlock it in the Inspector to edit.');
    }
  },

  movePlacedItem(itemId, position, elevationMm, rotationDeg, pushHistory = false) {
    get().mutateProject(
      (p) =>
        updateActiveVariantInProject(p, (variant) => ({
          ...variant,
          items: variant.items.map((item) => {
            if (item.id !== itemId || item.locked) return item;
            return {
              ...item,
              position: { x: Math.round(position.x), z: Math.round(position.z) },
              elevationMm: Math.max(0, Math.round(elevationMm)),
              rotationDeg: normalizeAngleDeg(rotationDeg),
            };
          }),
        })),
      { pushHistory },
    );
  },

  rotatePlacedItem(itemId, deltaDeg = 90) {
    let blockedLocked = false;
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        items: variant.items.map((item) => {
          if (item.id !== itemId) return item;
          if (item.locked) {
            blockedLocked = true;
            return item;
          }
          return {
            ...item,
            rotationDeg: normalizeAngleDeg(item.rotationDeg + deltaDeg),
          };
        }),
      })),
    );
    if (blockedLocked) {
      get().pushToast('warning', 'Item is locked — unlock it in the Inspector to rotate.');
    }
  },

  duplicatePlacedItem(itemId) {
    const project = get().project;
    if (!project) return;
    const activeVar = getActiveVariant(project);
    const source = activeVar.items.find((i) => i.id === itemId);
    if (!source) return;
    const clone: PlacedItem = {
      ...source,
      id: makeId('item'),
      position: { x: source.position.x + 250, z: source.position.z + 250 },
      locked: false,
      clearanceZones: { ...source.clearanceZones },
    };
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        items: [...variant.items, clone],
      })),
    );
    set({ selection: { kind: 'item', id: clone.id }, bomDrawerOpen: false });
  },

  deletePlacedItem(itemId) {
    const project = get().project;
    if (project) {
      const target = getActiveVariant(project).items.find((i) => i.id === itemId);
      if (target?.locked) {
        get().pushToast('warning', 'Item is locked — unlock it in the Inspector before deleting.');
        return;
      }
    }
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        items: variant.items.filter((i) => i.id !== itemId),
      })),
    );
    set((s) => (s.selection?.kind === 'item' && s.selection.id === itemId ? { selection: null } : s));
  },

  switchVariant(variantId) {
    const project = get().project;
    if (!project) return;
    const normalized = ensureProjectVariants(project);
    if (!normalized.variants.some((v) => v.id === variantId)) return;
    get().mutateProject((p) => ({
      ...ensureProjectVariants(p),
      activeVariantId: variantId,
    }));
    set((s) => ({
      activeSnapGuides: [],
      selection: s.selection?.kind === 'item' ? null : s.selection,
    }));
  },

  createVariant(name, duplicateFromId) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const newId = makeId('var');
    get().mutateProject((p) => {
      const normalized = ensureProjectVariants(p);
      const source = duplicateFromId
        ? normalized.variants.find((v) => v.id === duplicateFromId)
        : undefined;
      const clonedItems: PlacedItem[] = source
        ? source.items.map((item) => ({
            ...item,
            id: makeId('item'),
            clearanceZones: { ...item.clearanceZones },
          }))
        : [];
      const nextVar: LayoutVariant = {
        id: newId,
        name: trimmed,
        items: clonedItems,
      };
      return {
        ...normalized,
        activeVariantId: newId,
        variants: [...normalized.variants, nextVar],
      };
    });
    set((s) => ({
      activeSnapGuides: [],
      selection: s.selection?.kind === 'item' ? null : s.selection,
    }));
    get().pushToast('success', `Switched to "${trimmed}".`);
  },

  renameVariant(variantId, name) {
    const trimmed = name.trim();
    if (!trimmed) return;
    get().mutateProject((p) => {
      const normalized = ensureProjectVariants(p);
      return {
        ...normalized,
        variants: normalized.variants.map((v) =>
          v.id === variantId ? { ...v, name: trimmed } : v,
        ),
      };
    });
  },

  deleteVariant(variantId) {
    const project = get().project;
    if (!project) return;
    const normalized = ensureProjectVariants(project);
    if (normalized.variants.length <= 1) {
      get().pushToast('warning', 'At least one layout variant is required.');
      return;
    }
    const remaining = normalized.variants.filter((v) => v.id !== variantId);
    const nextActiveId =
      normalized.activeVariantId === variantId ? remaining[0]!.id : normalized.activeVariantId;
    get().mutateProject((p) => {
      const n = ensureProjectVariants(p);
      return {
        ...n,
        variants: n.variants.filter((v) => v.id !== variantId),
        activeVariantId: nextActiveId,
      };
    });
    set((s) => ({
      activeSnapGuides: [],
      selection: s.selection?.kind === 'item' ? null : s.selection,
    }));
  },

  setBomDrawerOpen(bomDrawerOpen) {
    set((s) => ({
      bomDrawerOpen,
      selection: bomDrawerOpen ? null : s.selection,
    }));
  },

  openCreateCatalogModal(editId = null) {
    set({
      createCatalogModalOpen: true,
      editingCatalogItemId: editId ?? null,
      studioImportPrefill: editId ? null : get().studioImportPrefill,
    });
  },

  closeCreateCatalogModal() {
    set({
      createCatalogModalOpen: false,
      editingCatalogItemId: null,
      studioImportPrefill: null,
    });
  },

  recordMeasurePoint(pt) {
    const { measureStart, measureEnd } = get();
    const rounded: Point3DMm = {
      x: Math.round(pt.x),
      y: Math.round(pt.y),
      z: Math.round(pt.z),
    };
    if (!measureStart || measureEnd) {
      set({ measureStart: rounded, measureEnd: null });
    } else {
      set({ measureEnd: rounded });
    }
  },

  setMeasureHover(measureHover) {
    set({ measureHover });
  },

  clearMeasure() {
    set({ measureStart: null, measureEnd: null, measureHover: null });
  },

  async uploadBlueprintToActiveFloor(file) {
    const project = get().project;
    if (!project) return;
    try {
      const prepared = await prepareBlueprintFile(file);
      const uploaded = await apiClient.uploadBlueprint(
        project.id,
        prepared.blob,
        prepared.widthPx,
        prepared.heightPx,
        prepared.originalName,
      );

      // Default initial scale before calibration: ~12m wide centered at (0, 0).
      const imageWidthPx = uploaded.widthPx ?? prepared.widthPx;
      const imageHeightPx = uploaded.heightPx ?? prepared.heightPx;
      const defaultMmPerPixel = Math.max(1, 14_000 / Math.max(imageWidthPx, 1));

      const blueprint: BlueprintUnderlay = {
        assetId: uploaded.assetId,
        url: uploaded.url,
        originalFileName: uploaded.originalFileName,
        imageWidthPx,
        imageHeightPx,
        mmPerPixel: defaultMmPerPixel,
        offsetXMm: 0,
        offsetZMm: 0,
        rotationDeg: 0,
        opacity: 0.65,
        visible: true,
        locked: false,
      };

      get().mutateProject((p) =>
        updateActiveFloorInProject(p, (floor) => ({
          ...floor,
          blueprint,
        })),
      );
      set({
        leftTab: 'blueprint',
        leftSidebarOpen: true,
        cameraMode: 'top',
        cameraFitTick: get().cameraFitTick + 1,
      });
      get().pushToast('success', 'Blueprint imported — use 2-Point Calibration to set exact scale.');
    } catch (err) {
      get().pushToast(
        'error',
        err instanceof Error ? err.message : 'Failed to upload blueprint.',
      );
    }
  },

  updateBlueprint(patch) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => {
        if (!floor.blueprint) return floor;
        return {
          ...floor,
          blueprint: {
            ...floor.blueprint,
            ...patch,
          },
        };
      }),
    );
  },

  removeBlueprint() {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        blueprint: null,
      })),
    );
    set({
      calibration: { active: false, p1Px: null, p2Px: null, autoDeskew: false },
      calibrationModalOpen: false,
    });
  },

  startCalibration() {
    const project = get().project;
    if (!project) return;
    const floor = getActiveFloorFromProject(project);
    if (!floor.blueprint) {
      get().pushToast('warning', 'Import a blueprint image first before calibrating.');
      return;
    }
    set({
      cameraMode: 'top',
      activeTool: 'select',
      calibration: {
        active: true,
        p1Px: null,
        p2Px: null,
        autoDeskew: false,
      },
      calibrationModalOpen: false,
    });
    get().pushToast('info', 'Click Point A and Point B along a known dimension on the blueprint.');
  },

  cancelCalibration() {
    set({
      calibration: { active: false, p1Px: null, p2Px: null, autoDeskew: false },
      calibrationModalOpen: false,
    });
  },

  recordCalibrationPixelPoint(px) {
    const { calibration } = get();
    if (!calibration.active) return;
    if (!calibration.p1Px) {
      set({
        calibration: { ...calibration, p1Px: px },
      });
      return;
    }
    if (Math.hypot(px.x - calibration.p1Px.x, px.y - calibration.p1Px.y) < 4) {
      get().pushToast('warning', 'Pick two distinct points on the blueprint.');
      return;
    }
    set({
      calibration: { ...calibration, p2Px: px },
      calibrationModalOpen: true,
    });
  },

  setCalibrationAutoDeskew(autoDeskew) {
    set((s) => ({ calibration: { ...s.calibration, autoDeskew } }));
  },

  applyCalibration(knownDistanceMm) {
    const { calibration, project } = get();
    if (!project || !calibration.p1Px || !calibration.p2Px) return;
    const floor = getActiveFloorFromProject(project);
    if (!floor.blueprint) return;

    const result = computeBlueprintCalibration(
      calibration.p1Px,
      calibration.p2Px,
      knownDistanceMm,
      calibration.autoDeskew,
    );

    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (fl) => {
        if (!fl.blueprint) return fl;
        return {
          ...fl,
          blueprint: {
            ...fl.blueprint,
            mmPerPixel: result.mmPerPixel,
            rotationDeg: calibration.autoDeskew
              ? fl.blueprint.rotationDeg + result.deskewRotationDeg
              : fl.blueprint.rotationDeg,
          },
        };
      }),
    );

    set({
      calibration: { active: false, p1Px: null, p2Px: null, autoDeskew: false },
      calibrationModalOpen: false,
      cameraFitTick: get().cameraFitTick + 1,
    });
    get().pushToast(
      'success',
      `Blueprint calibrated (${result.mmPerPixel.toFixed(2)} mm/px). Ready to trace walls.`,
    );
  },

  async loadAiStatus() {
    try {
      const aiStatus = await apiClient.getAiStatus();
      set({ aiStatus });
    } catch {
      // Non-fatal in offline UI
    }
  },

  async pollAssetJobs() {
    try {
      const jobs = await apiClient.listAssetJobs();
      const prevJobs = get().assetJobs;
      const newlyReady = jobs.filter((job) => {
        if (job.status !== 'ready' || !job.resultModelAsset) return false;
        const before = prevJobs.find((p) => p.id === job.id);
        if (before && before.status === 'ready') return false;
        const catMatch = job.catalogItemId
          ? get().catalogItems.find((c) => c.id === job.catalogItemId)
          : undefined;
        return Boolean(
          catMatch && (catMatch.renderMode !== 'mesh_glb' || catMatch.pendingMeshJobId === job.id),
        );
      });

      set({ assetJobs: jobs });

      if (newlyReady.length > 0) {
        const readyByCatalogId = new Map<string, AssetJob>();
        const readyByJobId = new Map<string, AssetJob>();
        for (const job of newlyReady) {
          readyByJobId.set(job.id, job);
          if (job.catalogItemId) readyByCatalogId.set(job.catalogItemId, job);
        }

        set((s) => ({
          catalogItems: s.catalogItems.map((cat) => {
            const matchedJob = readyByCatalogId.get(cat.id) ?? (cat.pendingMeshJobId ? readyByJobId.get(cat.pendingMeshJobId) : undefined);
            if (!matchedJob?.resultModelAsset) return cat;
            return {
              ...cat,
              renderMode: 'mesh_glb',
              modelAsset: matchedJob.resultModelAsset,
              pendingMeshJobId: undefined,
            };
          }),
        }));

        const proj = get().project;
        if (proj) {
          get().mutateProject(
            (p) => {
              const normalized = ensureProjectVariants(p);
              let changed = false;
              const nextVariants = normalized.variants.map((variant) => {
                const nextItems = variant.items.map((item) => {
                  const matchedJob =
                    (item.pendingMeshJobId ? readyByJobId.get(item.pendingMeshJobId) : undefined) ??
                    (readyByCatalogId.get(item.catalogItemId) && item.renderMode !== 'mesh_glb'
                      ? readyByCatalogId.get(item.catalogItemId)
                      : undefined);
                  if (!matchedJob?.resultModelAsset) return item;
                  changed = true;
                  return {
                    ...item,
                    renderMode: 'mesh_glb' as const,
                    modelAsset: matchedJob.resultModelAsset,
                    pendingMeshJobId: undefined,
                  };
                });
                return { ...variant, items: nextItems };
              });
              return changed ? { ...normalized, variants: nextVariants } : null;
            },
            { pushHistory: false },
          );
        }

        get().pushToast(
          'success',
          `HD 3D Mesh ready (${newlyReady.length === 1 ? 'updated in catalog & room' : `${newlyReady.length} items upgraded`}).`,
        );
      }
    } catch {
      // Transient polling error ignored
    }
  },

  async startImageTo3DJob(payload) {
    try {
      const job = await apiClient.createImageTo3DJob(payload);
      set((s) => ({
        assetJobs: [job, ...s.assetJobs.filter((j) => j.id !== job.id)],
        catalogItems: payload.catalogItemId
          ? s.catalogItems.map((cat) =>
              cat.id === payload.catalogItemId ? { ...cat, pendingMeshJobId: job.id } : cat,
            )
          : s.catalogItems,
      }));
      get().pushToast('info', 'Generating HD 3D mesh in background — you can keep designing.');
      return job;
    } catch (err) {
      get().pushToast(
        'error',
        err instanceof Error ? err.message : 'Could not queue 3D mesh upgrade.',
      );
      return null;
    }
  },

  openQuickItemStudioFromInbox(inboxItem) {
    set({
      studioImportPrefill: {
        photoUrl: inboxItem.photoUrl,
        label: inboxItem.label,
        proposal: inboxItem.proposal,
        inboxId: inboxItem.id,
      },
      editingCatalogItemId: null,
      createCatalogModalOpen: true,
      phoneSyncOpen: false,
    });
  },

  setPhoneSyncOpen(phoneSyncOpen) {
    set({ phoneSyncOpen });
    if (phoneSyncOpen) {
      void get().loadMobileInbox();
    }
  },

  async loadMobileInbox() {
    try {
      const mobileInbox = await apiClient.listMobileInbox();
      set({ mobileInbox });
    } catch {
      // Ignore transient offline error
    }
  },

  async dismissMobileInboxItem(id) {
    try {
      const updated = await apiClient.updateMobileInboxStatus(id, 'dismissed');
      set((s) => ({
        mobileInbox: s.mobileInbox.map((m) => (m.id === id ? updated : m)),
      }));
    } catch {
      // Ignore error
    }
  },

  async loadMobileBlueprintToActiveFloor(inboxItem) {
    const project = get().project;
    if (!project) return;
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not decode uploaded mobile image.'));
        el.src = inboxItem.photoUrl;
      });

      const wPx = Math.max(200, img.naturalWidth || 1200);
      const hPx = Math.max(200, img.naturalHeight || 900);
      const mmPerPixel = Math.max(1, 14_000 / wPx);

      const blueprint: BlueprintUnderlay = {
        assetId: inboxItem.id,
        url: inboxItem.photoUrl,
        originalFileName: inboxItem.originalFileName,
        imageWidthPx: wPx,
        imageHeightPx: hPx,
        mmPerPixel,
        offsetXMm: 0,
        offsetZMm: 0,
        rotationDeg: 0,
        opacity: 0.65,
        visible: true,
        locked: false,
      };

      get().mutateProject((p) =>
        updateActiveFloorInProject(p, (fl) => ({ ...fl, blueprint })),
      );
      await apiClient.updateMobileInboxStatus(inboxItem.id, 'imported');
      set((s) => ({
        mobileInbox: s.mobileInbox.map((m) =>
          m.id === inboxItem.id ? { ...m, status: 'imported' } : m,
        ),
        phoneSyncOpen: false,
        leftTab: 'blueprint',
        leftSidebarOpen: true,
        cameraMode: 'top',
        cameraFitTick: s.cameraFitTick + 1,
      }));
      get().pushToast('success', 'Loaded phone sketch onto active floor — calibrate or Auto-Trace!');
    } catch (err) {
      get().pushToast(
        'error',
        err instanceof Error ? err.message : 'Failed loading phone sketch as blueprint.',
      );
    }
  },

  async runAutoTraceWalls(hintText) {
    const project = get().project;
    if (!project) return;
    const floor = getActiveFloorFromProject(project);
    if (!floor.blueprint) {
      get().pushToast('warning', 'Upload and calibrate a floor plan image first.');
      return;
    }

    set({ autoTracingWalls: true });
    try {
      const result = await apiClient.autoTraceDraftWalls(project.id, floor.id, hintText);
      set({
        autoTracingWalls: false,
        autoTracePreview: result,
        cameraMode: 'top',
      });
      get().pushToast(
        'info',
        `Detected ${result.draft.walls.length} walls & ${result.draft.roomOverrides.length} rooms — review and click Apply.`,
      );
    } catch (err) {
      set({ autoTracingWalls: false });
      get().pushToast(
        'error',
        err instanceof Error ? err.message : 'Auto-trace draft walls failed.',
      );
    }
  },

  applyAutoTraceDraft(mode) {
    const preview = get().autoTracePreview;
    if (!preview) return;
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => {
        if (mode === 'replace') {
          return {
            ...floor,
            walls: preview.draft.walls,
            openings: preview.draft.openings,
            roomOverrides: preview.draft.roomOverrides,
          };
        }
        return {
          ...floor,
          walls: [...floor.walls, ...preview.draft.walls],
          openings: [...floor.openings, ...preview.draft.openings],
          roomOverrides: [...floor.roomOverrides, ...preview.draft.roomOverrides],
        };
      }),
    );
    set({ autoTracePreview: null, cameraFitTick: get().cameraFitTick + 1 });
    get().pushToast(
      'success',
      `Added ${preview.draft.walls.length} traced draft walls to active floor.`,
    );
  },

  clearAutoTracePreview() {
    set({ autoTracePreview: null });
  },

  pushToast(tone, message) {
    const id = makeId('toast');
    set((s) => ({
      toasts: [...s.toasts.slice(-3), { id, tone, message }],
    }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 4500);
  },

  dismissToast(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));

// Helper exports for UI components
export function useActiveFloor(): Floor | null {
  return useEditorStore((s) => (s.project ? getActiveFloorFromProject(s.project) : null));
}

export function getWallDirectionUnit(wall: Wall) {
  return wallDirection(wall);
}
