import { create } from 'zustand';
import {
  applyPlannedChangesPreview,
  applyVisibleToBuyPlannedChanges,
  commitPlannedChanges,
  computeBlueprintCalibration,
  convertPlacedToPlannedItem,
  convertPlannedToPlacedItem,
  createDefaultFloor,
  createPlacedItemFromCatalog,
  createPlannedItemFromCatalog,
  ensureProjectVariants,
  findRoomWallAndColumnTargets,
  formatFloorName,
  getActiveVariant,
  getFloorPlacedItems,
  getPlacedItemOwnership,
  getPlannedChangesFor,
  hasPlannedChanges,
  normalizeAngleDeg,
  removePlannedChangeReferences,
  roomCeilingHeightAt,
  syncCeilingItemElevations,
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
  type ColumnFinishZone,
  type CreateCatalogItemInput,
  type CreateDoorPresetInput,
  type CreateMaterialPackInput,
  type CreateWindowPresetInput,
  type DetectedRoom,
  type DoorPreset,
  type DroppedCeilingZone,
  type Floor,
  type ItemOwnership,
  type LayoutVariant,
  type LightFixture,
  type LightFixtureKind,
  type MaterialPack,
  type MepPoint,
  type MepPointKind,
  type MobileInboxItem,
  type Opening,
  type OpeningKind,
  type PlacedItem,
  type PlannedItem,
  type PlannedReplaceFate,
  type Point2DMm,
  type Point3DMm,
  type Project,
  type RoomOverride,
  type SlabCutout,
  type SnapGuideSegment,
  type StackOption,
  type Stair,
  type StructuralColumn,
  type SunSettings,
  type WallFinishZone,
  type WindowPreset,
  type UnitSystem,
  type UpdateCatalogItemInput,
  type VisionItemProposal,
  type Wall,
  type WallKind,
} from '@house-plan/shared';
import { apiClient, ProjectConflictError } from '../api/client';
import { prepareBlueprintFile } from '../utils/pdfToPng';

export type ToolId =
  | 'view'
  | 'select'
  | 'wall'
  | 'room'
  | 'door'
  | 'window'
  | 'stair'
  | 'cutout'
  | 'measure';
export type CameraMode = 'orbit' | 'top' | 'walk';
export type LeftTab = 'build' | 'catalog' | 'to_buy' | 'materials' | 'plan';

export type Selection =
  | { kind: 'wall'; id: string }
  | { kind: 'opening'; id: string }
  | { kind: 'stair'; id: string }
  | { kind: 'cutout'; id: string }
  | { kind: 'room'; id: string }
  | { kind: 'item'; id: string }
  | { kind: 'column'; id: string }
  | { kind: 'soffit'; id: string }
  | { kind: 'light'; id: string }
  | { kind: 'mep'; id: string }
  | null;

export interface PlacingPreviewState {
  position: Point2DMm;
  elevationMm: number;
  rotationDeg: number;
  snapLabel: string | null;
}

export interface PlannedChangePickMode {
  toBuyItemId: string;
  kind: 'replaces' | 'moves';
}

export interface EditingPlannedMoveState {
  toBuyItemId: string;
  movedItemId: string;
  position: Point2DMm;
  rotationDeg: number;
  elevationMm: number;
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
    | 'currency'
    | 'ownership'
    | 'visibleOnPlan'
    | 'haEntityId'
    | 'brand'
    | 'store'
    | 'productUrl'
    | 'notes'
    | 'lightOn'
    | 'lightLumensOverride'
    | 'openAmount'
    | 'locked'
  >
> & {
  priceCents?: number | null;
  planGroup?: string | null;
  hostItemId?: string | null;
  hostSurfaceId?: string | null;
};

export interface PlannedItemPatch {
  planGroup?: string | null;
  priceCents?: number | null;
  store?: string;
  notes?: string;
}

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

export type WallVisibilityMode = 'solid' | 'fade' | 'cut';
export type CeilingVisibilityMode = 'auto' | 'on' | 'off';

export interface DisplaySettings {
  ghostFloorBelow: boolean;
  showDoorSwings: boolean;
  showRoomAreas: boolean;
  showGrid: boolean;
  gridSnapEnabled: boolean;
  gridStepMm: number;
  showClearances: boolean;
  showMepLayer: boolean;
  wallVisibility: WallVisibilityMode;
  showSunShadows: boolean;
  /** auto = visible in Walk mode only; on = always (still one-sided); off = never */
  ceilingVisibility: CeilingVisibilityMode;
  /** Horizontal section ("peel") height above the active floor in mm; null = off */
  sectionHeightMm: number | null;
}

const DISPLAY_SETTINGS_STORAGE_KEY = 'house-plan:display-settings:v1';

const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  ghostFloorBelow: true,
  showDoorSwings: true,
  showRoomAreas: true,
  showGrid: true,
  gridSnapEnabled: true,
  gridStepMm: 50,
  showClearances: false,
  showMepLayer: false,
  wallVisibility: 'fade',
  showSunShadows: true,
  ceilingVisibility: 'auto',
  sectionHeightMm: null,
};

function loadSavedDisplaySettings(): DisplaySettings {
  if (typeof window === 'undefined') return { ...DEFAULT_DISPLAY_SETTINGS };
  try {
    const raw = window.localStorage.getItem(DISPLAY_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DISPLAY_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<DisplaySettings>;
    const validWallMode =
      parsed.wallVisibility === 'solid' ||
      parsed.wallVisibility === 'fade' ||
      parsed.wallVisibility === 'cut'
        ? parsed.wallVisibility
        : DEFAULT_DISPLAY_SETTINGS.wallVisibility;
    return {
      ghostFloorBelow:
        typeof parsed.ghostFloorBelow === 'boolean'
          ? parsed.ghostFloorBelow
          : DEFAULT_DISPLAY_SETTINGS.ghostFloorBelow,
      showDoorSwings:
        typeof parsed.showDoorSwings === 'boolean'
          ? parsed.showDoorSwings
          : DEFAULT_DISPLAY_SETTINGS.showDoorSwings,
      showRoomAreas:
        typeof parsed.showRoomAreas === 'boolean'
          ? parsed.showRoomAreas
          : DEFAULT_DISPLAY_SETTINGS.showRoomAreas,
      showGrid:
        typeof parsed.showGrid === 'boolean'
          ? parsed.showGrid
          : DEFAULT_DISPLAY_SETTINGS.showGrid,
      gridSnapEnabled:
        typeof parsed.gridSnapEnabled === 'boolean'
          ? parsed.gridSnapEnabled
          : DEFAULT_DISPLAY_SETTINGS.gridSnapEnabled,
      gridStepMm:
        typeof parsed.gridStepMm === 'number' && parsed.gridStepMm > 0
          ? parsed.gridStepMm
          : DEFAULT_DISPLAY_SETTINGS.gridStepMm,
      showClearances:
        typeof parsed.showClearances === 'boolean'
          ? parsed.showClearances
          : DEFAULT_DISPLAY_SETTINGS.showClearances,
      showMepLayer:
        typeof parsed.showMepLayer === 'boolean'
          ? parsed.showMepLayer
          : DEFAULT_DISPLAY_SETTINGS.showMepLayer,
      wallVisibility: validWallMode,
      showSunShadows:
        typeof parsed.showSunShadows === 'boolean'
          ? parsed.showSunShadows
          : DEFAULT_DISPLAY_SETTINGS.showSunShadows,
      ceilingVisibility:
        parsed.ceilingVisibility === 'auto' ||
        parsed.ceilingVisibility === 'on' ||
        parsed.ceilingVisibility === 'off'
          ? parsed.ceilingVisibility
          : DEFAULT_DISPLAY_SETTINGS.ceilingVisibility,
      sectionHeightMm:
        typeof parsed.sectionHeightMm === 'number' && parsed.sectionHeightMm > 0
          ? Math.round(parsed.sectionHeightMm)
          : null,
    };
  } catch {
    return { ...DEFAULT_DISPLAY_SETTINGS };
  }
}

function saveDisplaySettings(next: DisplaySettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISPLAY_SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

const MAX_HISTORY_STEPS = 100;
const SAVE_DEBOUNCE_MS = 450;

let pendingSaveTimer: ReturnType<typeof setTimeout> | null = null;
let lastSaveGeneration = 0;
let inFlightSave = false;
let saveQueuedAfterInFlight = false;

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
    case 'column':
      return (floor.columns ?? []).some((c) => c.id === selection.id);
    case 'soffit':
      return (floor.droppedCeilings ?? []).some((z) => z.id === selection.id);
    case 'light':
      return (floor.lights ?? []).some((l) => l.id === selection.id);
    case 'mep':
      return (floor.mepPoints ?? []).some((m) => m.id === selection.id);
    case 'room':
      return true;
  }
}

export interface EditorState {
  project: Project | null;
  loadingProject: boolean;
  saveState: SaveState;
  saveError: string | null;
  saveConflict: Project | null;

  past: Project[];
  future: Project[];

  activeTool: ToolId;
  cameraMode: CameraMode;
  cameraFitTick: number;
  zenMode: boolean;
  leftSidebarOpen: boolean;
  leftTab: LeftTab;
  selection: Selection;
  focusedRoomId: string | null;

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
  doorPresets: DoorPreset[];
  windowPresets: WindowPreset[];
  placingDoorPresetId: string | null;
  placingWindowPresetId: string | null;
  placingCatalogItemId: string | null;
  placingPlannedItemId: string | null;
  placingRotationDeg: number;
  placingPreview: PlacingPreviewState | null;
  bomDrawerOpen: boolean;
  createCatalogModalOpen: boolean;
  editingCatalogItemId: string | null;
  enhancingCatalogItemId: string | null;
  measureStart: Point3DMm | null;
  measureEnd: Point3DMm | null;
  measureHover: Point3DMm | null;
  activeSnapGuides: SnapGuideSegment[];
  activeStackSurfaceIndex: number;
  activeStackOptions: StackOption[];
  activeStackHostId: string | null;
  activeStackSelectedSurfaceId: string | null;

  aiStatus: AiProvidersStatus | null;
  assetJobs: AssetJob[];
  mobileInbox: MobileInboxItem[];
  phoneSyncOpen: boolean;
  autoTracingWalls: boolean;
  autoTracePreview: AutoTracePreviewState | null;
  studioImportPrefill: StudioImportPrefill | null;

  // Phase 4: PBR Materials, Lighting, Walkthrough, MEP & Ergonomics
  materials: MaterialPack[];
  materialsLoading: boolean;
  activePaintMaterialId: string | null;
  customMaterialModalOpen: boolean;
  lightingPanelOpen: boolean;
  coverFrameOpen: boolean;
  mepPlacementKind: MepPointKind | null;
  walkthroughEyeHeightMm: number;
  walkthroughFovDeg: number;
  placingWalkPin: 'drag' | 'click' | null;
  walkSpawnPoint: Point2DMm | null;
  leftSidebarWidthPx: number;
  rightInspectorWidthPx: number;
  bomDrawerWidthPx: number;
  readOnlyMode: boolean;

  // Planned changes on to-buy items (ephemeral screen state, never saved)
  plannedChangePickMode: PlannedChangePickMode | null;
  editingPlannedMove: EditingPlannedMoveState | null;
  plannedChangePreviewItemId: string | null;
  pendingOwnershipCommitItemId: string | null;

  toasts: ToastItem[];

  // Lifecycle & persistence
  loadProject: (id: string) => Promise<void>;
  openLoadedProject: (project: Project, options?: { startInTopPlan?: boolean; leftTab?: LeftTab }) => void;
  openSharedProject: (project: Project, materials: MaterialPack[]) => void;
  closeProject: () => Promise<void>;
  flushSave: () => Promise<void>;
  refreshProjectFromServer: () => Promise<void>;
  resolveConflictReload: () => void;
  resolveConflictOverwrite: () => Promise<void>;

  // History & low-level mutation
  mutateProject: (updater: (project: Project) => Project | null, options?: { pushHistory?: boolean }) => void;
  pushUndoSnapshot: (snapshot: Project) => void;
  undo: () => void;
  redo: () => void;

  // UI & View state
  setTool: (tool: ToolId) => void;
  setCameraMode: (mode: CameraMode) => void;
  setPlacingWalkPin: (mode: 'drag' | 'click' | null) => void;
  enterWalkAtPoint: (pt: Point2DMm) => void;
  toggleCameraMode: () => void;
  triggerFitCamera: () => void;
  toggleZenMode: () => void;
  setZenMode: (value: boolean) => void;
  toggleLeftSidebar: () => void;
  setLeftTab: (tab: LeftTab) => void;
  setSelection: (selection: Selection) => void;
  setFocusedRoomId: (roomId: string | null) => void;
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
  updateWall: (wallId: string, patch: { thicknessMm?: number; heightMm?: number; kind?: WallKind; lengthMm?: number; angleDeg?: number; locked?: boolean; baseboardEnabled?: boolean }) => void;
  addWallFinishZone: (wallId: string, zone: Omit<WallFinishZone, 'id'>) => void;
  updateWallFinishZone: (
    wallId: string,
    zoneId: string,
    patch: Partial<Omit<WallFinishZone, 'id'>>,
  ) => void;
  deleteWallFinishZone: (wallId: string, zoneId: string) => void;
  applyRoomWallFinishZone: (
    room: DetectedRoom,
    zone: { materialId: string; fromHeightMm: number; toHeightMm: number },
  ) => void;
  clearRoomWallFinishZones: (roomId: string) => void;
  moveWallEndpoint: (wallId: string, endpoint: 'start' | 'end', nextPoint: Point2DMm, pushHistory?: boolean) => void;
  deleteWall: (wallId: string) => void;

  addOpening: (wallId: string, offsetAlongWallMm: number, kind: OpeningKind) => Opening | null;
  updateOpening: (
    openingId: string,
    patch: Partial<
      Pick<
        Opening,
        | 'kind'
        | 'offsetAlongWallMm'
        | 'widthMm'
        | 'heightMm'
        | 'sillHeightMm'
        | 'hingeSide'
        | 'swingDirection'
        | 'swingAngleDeg'
        | 'doorStyle'
        | 'doorPanelStyle'
        | 'handleFinish'
        | 'leafColorHex'
        | 'frameColorHex'
        | 'frameThicknessMm'
        | 'windowStyle'
        | 'windowPanelCount'
        | 'windowMullionStyle'
        | 'windowGlassType'
        | 'sillColorHex'
        | 'windowCoveringType'
        | 'windowCoveringOpenPct'
        | 'windowCoveringColorHex'
        | 'isOpen'
        | 'locked'
      >
    >,
  ) => void;
  deleteOpening: (openingId: string) => void;
  startPlacingDoorPreset: (presetId: string | null) => void;
  startPlacingWindowPreset: (presetId: string | null) => void;
  loadDoorPresets: () => Promise<void>;
  saveDoorPreset: (input: CreateDoorPresetInput) => Promise<DoorPreset | null>;
  deleteDoorPreset: (id: string) => Promise<void>;
  applyDoorStyleToAllFloorDoors: (
    patch: Partial<
      Pick<
        Opening,
        'doorStyle' | 'doorPanelStyle' | 'handleFinish' | 'leafColorHex' | 'frameColorHex' | 'frameThicknessMm'
      >
    >,
  ) => void;
  loadWindowPresets: () => Promise<void>;
  saveWindowPreset: (input: CreateWindowPresetInput) => Promise<WindowPreset | null>;
  deleteWindowPreset: (id: string) => Promise<void>;
  applyWindowStyleToAllFloorWindows: (
    patch: Partial<
      Pick<
        Opening,
        | 'windowStyle'
        | 'windowPanelCount'
        | 'windowMullionStyle'
        | 'windowGlassType'
        | 'frameColorHex'
        | 'sillColorHex'
        | 'frameThicknessMm'
        | 'windowCoveringType'
        | 'windowCoveringOpenPct'
        | 'windowCoveringColorHex'
      >
    >,
  ) => void;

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
  startPlacingPlannedItem: (plannedItemId: string) => void;
  cancelPlacingCatalogItem: () => void;
  addCatalogItemToPlan: (catalogItemId: string, options?: { planGroup?: string }) => PlannedItem | null;
  unplacePlannedItem: (itemId: string) => void;
  deletePlannedItem: (plannedItemId: string) => void;
  updatePlannedItem: (plannedItemId: string, patch: PlannedItemPatch) => void;
  markPlannedItemOwned: (itemId: string, kind: 'placed' | 'unplaced') => void;
  togglePlanItemVisibility: (itemId: string) => void;
  soloPlanItem: (itemId: string) => void;
  setAllPlanItemsVisibility: (visible: boolean, floorId?: string) => void;
  setPlanGroupVisibility: (groupName: string | null, visible: boolean, floorId?: string) => void;
  rotatePlacingItem: (deltaDeg?: number) => void;
  setPlacingPreview: (preview: PlacingPreviewState | null) => void;
  setActiveSnapGuides: (guides: SnapGuideSegment[]) => void;
  stepStackSurfaceIndex: (delta: number) => void;
  setActiveStackState: (
    state: {
      hostId: string | null;
      selectedSurfaceId: string | null;
      options: StackOption[];
    } | null,
  ) => void;
  placeCatalogItem: (
    catalogItemId: string,
    position: Point2DMm,
    overrides?: Partial<
      Pick<
        PlacedItem,
        | 'rotationDeg'
        | 'elevationMm'
        | 'widthMm'
        | 'depthMm'
        | 'heightMm'
        | 'locked'
        | 'hostItemId'
        | 'hostSurfaceId'
      >
    >,
  ) => PlacedItem | null;
  updatePlacedItem: (itemId: string, patch: PlacedItemPatch) => void;
  movePlacedItem: (
    itemId: string,
    position: Point2DMm,
    elevationMm: number,
    rotationDeg: number,
    pushHistory?: boolean,
    hostInfo?: { hostItemId?: string; hostSurfaceId?: string },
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
  openEnhanceCatalogModal: (itemId: string) => void;
  closeEnhanceCatalogModal: () => void;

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

  // Phase 4: PBR Materials, Columns, Dropped Ceilings, Sun/Lights, Walkthrough, MEP & Ergonomics
  loadMaterials: () => Promise<void>;
  createProceduralMaterial: (input: CreateMaterialPackInput, activatePaint?: boolean) => Promise<MaterialPack | null>;
  createCustomPhotoMaterial: (formData: FormData, activatePaint?: boolean) => Promise<MaterialPack | null>;
  downloadCc0Material: (cc0Id: string) => Promise<MaterialPack | null>;
  renameMaterial: (id: string, name: string) => Promise<void>;
  deleteMaterial: (id: string) => Promise<void>;
  setActivePaintMaterialId: (materialId: string | null) => void;
  setCustomMaterialModalOpen: (open: boolean) => void;
  paintWallMaterial: (wallId: string, side: 'left' | 'right' | 'both', materialId: string | null) => void;
  setRoomFinish: (
    roomId: string,
    anchor: Point2DMm,
    patch: Partial<Pick<RoomOverride, 'floorMaterialId' | 'ceilingMaterialId' | 'ceilingHeightMm' | 'baseboardMaterialId' | 'baseboardHeightMm'>>,
  ) => void;
  addStructuralColumn: (position?: Point2DMm) => StructuralColumn | null;
  updateStructuralColumn: (columnId: string, patch: Partial<Omit<StructuralColumn, 'id'>>) => void;
  deleteStructuralColumn: (columnId: string) => void;
  addDroppedCeiling: (position?: Point2DMm) => DroppedCeilingZone | null;
  updateDroppedCeiling: (soffitId: string, patch: Partial<Omit<DroppedCeilingZone, 'id'>>) => void;
  deleteDroppedCeiling: (soffitId: string) => void;
  setLightingPanelOpen: (open: boolean) => void;
  setCoverFrameOpen: (open: boolean) => void;
  updateSunSettings: (patch: Partial<SunSettings>) => void;
  setNorthAngleDeg: (deg: number) => void;
  addLightFixture: (kind: LightFixtureKind, position?: Point2DMm) => LightFixture | null;
  updateLightFixture: (lightId: string, patch: Partial<Omit<LightFixture, 'id'>>) => void;
  deleteLightFixture: (lightId: string) => void;
  setMepPlacementKind: (kind: MepPointKind | null) => void;
  addMepPoint: (kind: MepPointKind, position: Point2DMm, hostWallId?: string | null, elevationMm?: number) => MepPoint | null;
  updateMepPoint: (mepId: string, patch: Partial<Omit<MepPoint, 'id'>>) => void;
  deleteMepPoint: (mepId: string) => void;
  setWalkthroughEyeHeightMm: (mm: number) => void;
  setWalkthroughFovDeg: (deg: number) => void;
  setLeftSidebarWidthPx: (px: number) => void;
  setRightInspectorWidthPx: (px: number) => void;
  setBomDrawerWidthPx: (px: number) => void;
  setReadOnlyMode: (value: boolean) => void;
  nudgeSelectedItem: (dxMm: number, dzMm: number) => void;

  // Planned changes on to-buy items
  startPickingPlannedChange: (toBuyItemId: string, kind: 'replaces' | 'moves') => void;
  cancelPickingPlannedChange: () => void;
  pickOwnedItemForPlannedChange: (ownedItemId: string) => void;
  removePlannedReplace: (toBuyItemId: string, targetItemId: string) => void;
  setPlannedReplaceFate: (toBuyItemId: string, targetItemId: string, fate: PlannedReplaceFate) => void;
  startEditingPlannedMove: (toBuyItemId: string, movedItemId: string) => void;
  updateEditingPlannedMove: (
    patch: Partial<Pick<EditingPlannedMoveState, 'position' | 'rotationDeg' | 'elevationMm'>>,
  ) => void;
  commitEditingPlannedMove: () => void;
  cancelEditingPlannedMove: () => void;
  removePlannedMove: (toBuyItemId: string, targetItemId: string) => void;
  setPlannedChangePreview: (itemId: string | null) => void;
  requestMarkItemOwned: (itemId: string) => void;
  confirmApplyPlannedChanges: (itemId: string) => void;
  confirmKeepLayoutAsIs: (itemId: string) => void;
  cancelOwnershipCommit: () => void;

  // Toasts
  pushToast: (tone: ToastItem['tone'], message: string) => void;
  dismissToast: (id: string) => void;
}

type StoreSetState = (
  partial: Partial<EditorState> | ((state: EditorState) => Partial<EditorState>),
) => void;

async function runAutosaveNow(getState: () => EditorState, setState: StoreSetState, gen: number) {
  if (getState().saveConflict !== null) return;
  const current = getState().project;
  if (!current) return;

  if (inFlightSave) {
    saveQueuedAfterInFlight = true;
    return;
  }

  inFlightSave = true;
  try {
    const saved = await apiClient.updateProject(current);
    setState((s) => ({
      project:
        s.project && s.project.id === saved.id
          ? { ...s.project, updatedAt: saved.updatedAt }
          : s.project,
      plannedChangePreviewItemId: null,
      ...(gen === lastSaveGeneration && !saveQueuedAfterInFlight
        ? { saveState: 'saved', saveError: null }
        : {}),
    }));
  } catch (err) {
    if (err instanceof ProjectConflictError) {
      if (pendingSaveTimer) {
        clearTimeout(pendingSaveTimer);
        pendingSaveTimer = null;
      }
      saveQueuedAfterInFlight = false;
      setState({
        saveConflict: ensureProjectVariants(err.current),
        saveState: 'error',
        saveError: err.message,
      });
    } else if (gen === lastSaveGeneration) {
      const message = err instanceof Error ? err.message : 'Failed to save changes.';
      setState({ saveState: 'error', saveError: message });
      getState().pushToast('error', `Autosave failed: ${message}`);
    }
  } finally {
    inFlightSave = false;
    if (saveQueuedAfterInFlight && getState().saveConflict === null && getState().project) {
      saveQueuedAfterInFlight = false;
      const nextGen = lastSaveGeneration;
      void runAutosaveNow(getState, setState, nextGen);
    }
  }
}

function scheduleAutosave(getState: () => EditorState, setState: StoreSetState) {
  if (getState().saveConflict !== null) {
    return;
  }
  if (pendingSaveTimer) {
    clearTimeout(pendingSaveTimer);
  }
  const gen = ++lastSaveGeneration;
  setState({ saveState: 'saving', saveError: null });

  pendingSaveTimer = setTimeout(() => {
    pendingSaveTimer = null;
    void runAutosaveNow(getState, setState, gen);
  }, SAVE_DEBOUNCE_MS);
}

const PLAN_VISIBILITY_STORAGE_PREFIX = 'house-plan:planVis:';

function readSavedPlanVisibility(projectId: string): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(`${PLAN_VISIBILITY_STORAGE_PREFIX}${projectId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'boolean') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeSavedPlanVisibility(project: Project): void {
  if (typeof window === 'undefined') return;
  try {
    const map: Record<string, boolean> = {};
    for (const variant of project.variants ?? []) {
      for (const item of variant.items) {
        if (getPlacedItemOwnership(item) === 'to_buy') {
          map[`${variant.id}:${item.id}`] = item.visibleOnPlan === true;
        }
      }
    }
    window.localStorage.setItem(
      `${PLAN_VISIBILITY_STORAGE_PREFIX}${project.id}`,
      JSON.stringify(map),
    );
  } catch {
    // Ignore storage quota / private mode
  }
}

function applyInitialPlanVisibility(project: Project): Project & { activeVariantId: string; variants: LayoutVariant[] } {
  const normalized = ensureProjectVariants(project);
  const saved = readSavedPlanVisibility(normalized.id);
  return {
    ...normalized,
    variants: normalized.variants.map((variant) => ({
      ...variant,
      items: variant.items.map((item) => {
        if (getPlacedItemOwnership(item) !== 'to_buy') return item;
        const remembered = saved[`${variant.id}:${item.id}`];
        if (remembered !== undefined) {
          return { ...item, visibleOnPlan: remembered };
        }
        // Default state for planned items is hidden unless explicitly shown
        return { ...item, visibleOnPlan: item.visibleOnPlan === true };
      }),
    })),
  };
}

export const useEditorStore = create<EditorState>((set, get) => ({
  project: null,
  loadingProject: false,
  saveState: 'idle',
  saveError: null,
  saveConflict: null,

  past: [],
  future: [],

  activeTool: 'select',
  cameraMode: 'orbit',
  cameraFitTick: 0,
  zenMode: false,
  leftSidebarOpen: true,
  leftTab: 'build',
  selection: null,
  focusedRoomId: null,

  commandPaletteOpen: false,
  shortcutsOpen: false,
  calibrationModalOpen: false,

  display: loadSavedDisplaySettings(),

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
  doorPresets: [],
  windowPresets: [],
  placingDoorPresetId: null,
  placingWindowPresetId: null,
  placingCatalogItemId: null,
  placingPlannedItemId: null,
  placingRotationDeg: 0,
  placingPreview: null,
  bomDrawerOpen: false,
  createCatalogModalOpen: false,
  editingCatalogItemId: null,
  enhancingCatalogItemId: null,
  measureStart: null,
  measureEnd: null,
  measureHover: null,
  activeSnapGuides: [],
  activeStackSurfaceIndex: 0,
  activeStackOptions: [],
  activeStackHostId: null,
  activeStackSelectedSurfaceId: null,

  aiStatus: null,
  assetJobs: [],
  mobileInbox: [],
  phoneSyncOpen: false,
  autoTracingWalls: false,
  autoTracePreview: null,
  studioImportPrefill: null,

  materials: [],
  materialsLoading: false,
  activePaintMaterialId: null,
  customMaterialModalOpen: false,
  lightingPanelOpen: false,
  coverFrameOpen: false,
  mepPlacementKind: null,
  walkthroughEyeHeightMm: 1700,
  walkthroughFovDeg: 65,
  placingWalkPin: null,
  walkSpawnPoint: null,
  leftSidebarWidthPx: 260,
  rightInspectorWidthPx: 276,
  bomDrawerWidthPx: 340,
  readOnlyMode: false,

  plannedChangePickMode: null,
  editingPlannedMove: null,
  plannedChangePreviewItemId: null,
  pendingOwnershipCommitItemId: null,

  toasts: [],

  async loadProject(id: string) {
    if (pendingSaveTimer) {
      clearTimeout(pendingSaveTimer);
      pendingSaveTimer = null;
    }
    saveQueuedAfterInFlight = false;
    set({ loadingProject: true, saveError: null, saveConflict: null });
    try {
      const loaded = applyInitialPlanVisibility(await apiClient.getProject(id));
      set({
        project: loaded,
        loadingProject: false,
        saveState: 'saved',
        saveError: null,
        saveConflict: null,
        past: [],
        future: [],
        selection: null,
        focusedRoomId: null,
        activeTool: 'select',
        cameraMode: 'orbit',
        wallChainStart: null,
        typedLengthBuffer: '',
        placingCatalogItemId: null,
        placingPreview: null,
        activeSnapGuides: [],
  activeStackSurfaceIndex: 0,
  activeStackOptions: [],
  activeStackHostId: null,
  activeStackSelectedSurfaceId: null,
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
      if (get().materials.length === 0) {
        void get().loadMaterials();
      }
      void get().loadDoorPresets();
      void get().loadWindowPresets();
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
    saveQueuedAfterInFlight = false;
    const normalized = applyInitialPlanVisibility(project);
    set({
      project: normalized,
      loadingProject: false,
      saveState: 'saved',
      saveError: null,
      saveConflict: null,
      past: [],
      future: [],
      selection: null,
      focusedRoomId: null,
      activeTool: 'select',
      cameraMode: options?.startInTopPlan ? 'top' : 'orbit',
      leftTab: options?.leftTab ?? 'build',
      wallChainStart: null,
      typedLengthBuffer: '',
      placingCatalogItemId: null,
      placingPreview: null,
      activeSnapGuides: [],
  activeStackSurfaceIndex: 0,
  activeStackOptions: [],
  activeStackHostId: null,
  activeStackSelectedSurfaceId: null,
      bomDrawerOpen: false,
      createCatalogModalOpen: false,
      editingCatalogItemId: null,
      measureStart: null,
      measureEnd: null,
      measureHover: null,
      calibration: { active: false, p1Px: null, p2Px: null, autoDeskew: false },
      calibrationModalOpen: false,
      plannedChangePickMode: null,
      editingPlannedMove: null,
      plannedChangePreviewItemId: null,
      pendingOwnershipCommitItemId: null,
      cameraFitTick: get().cameraFitTick + 1,
    });
    if (get().catalogItems.length === 0) {
      void get().loadCatalog();
    }
    if (get().materials.length === 0) {
      void get().loadMaterials();
    }
  },

  openSharedProject(project, materials) {
    if (pendingSaveTimer) {
      clearTimeout(pendingSaveTimer);
      pendingSaveTimer = null;
    }
    saveQueuedAfterInFlight = false;
    const normalized = ensureProjectVariants(project);
    set({
      project: normalized,
      materials,
      materialsLoading: false,
      loadingProject: false,
      readOnlyMode: true,
      saveState: 'saved',
      saveError: null,
      saveConflict: null,
      past: [],
      future: [],
      selection: null,
      focusedRoomId: null,
      activeTool: 'view',
      cameraMode: 'orbit',
      placingWalkPin: null,
      walkSpawnPoint: null,
      wallChainStart: null,
      typedLengthBuffer: '',
      placingCatalogItemId: null,
      placingPreview: null,
      activePaintMaterialId: null,
      mepPlacementKind: null,
      activeSnapGuides: [],
      activeStackSurfaceIndex: 0,
      activeStackOptions: [],
      activeStackHostId: null,
      activeStackSelectedSurfaceId: null,
      bomDrawerOpen: false,
      createCatalogModalOpen: false,
      editingCatalogItemId: null,
      measureStart: null,
      measureEnd: null,
      measureHover: null,
      calibration: { active: false, p1Px: null, p2Px: null, autoDeskew: false },
      calibrationModalOpen: false,
      plannedChangePickMode: null,
      editingPlannedMove: null,
      plannedChangePreviewItemId: null,
      pendingOwnershipCommitItemId: null,
      cameraFitTick: get().cameraFitTick + 1,
    });
  },

  async flushSave() {
    if (pendingSaveTimer) {
      clearTimeout(pendingSaveTimer);
      pendingSaveTimer = null;
    }
    const { project, saveState, saveConflict } = get();
    if (!project || saveConflict !== null || saveState !== 'saving' || inFlightSave) return;
    const gen = ++lastSaveGeneration;
    inFlightSave = true;
    try {
      const saved = await apiClient.updateProject(project);
      set((s) => ({
        project:
          s.project && s.project.id === saved.id
            ? { ...s.project, updatedAt: saved.updatedAt }
            : s.project,
        ...(gen === lastSaveGeneration ? { saveState: 'saved', saveError: null } : {}),
      }));
    } catch (err) {
      if (err instanceof ProjectConflictError) {
        saveQueuedAfterInFlight = false;
        set({
          saveConflict: ensureProjectVariants(err.current),
          saveState: 'error',
          saveError: err.message,
        });
      } else {
        const message = err instanceof Error ? err.message : 'Failed to save changes.';
        set({ saveState: 'error', saveError: message });
      }
    } finally {
      inFlightSave = false;
    }
  },

  async refreshProjectFromServer() {
    const initial = get();
    if (!initial.project || initial.loadingProject || initial.saveConflict !== null) return;
    const projectId = initial.project.id;
    let remote: Project;
    try {
      remote = ensureProjectVariants(await apiClient.getProject(projectId));
    } catch {
      return;
    }
    const latest = get();
    if (!latest.project || latest.project.id !== projectId || latest.saveConflict !== null) return;
    if (remote.updatedAt <= latest.project.updatedAt) return;

    const hasPendingSave =
      pendingSaveTimer !== null ||
      inFlightSave ||
      saveQueuedAfterInFlight ||
      latest.saveState === 'saving';

    if (hasPendingSave) {
      if (pendingSaveTimer) {
        clearTimeout(pendingSaveTimer);
        pendingSaveTimer = null;
      }
      saveQueuedAfterInFlight = false;
      set({
        saveConflict: remote,
        saveState: 'error',
        saveError: 'This project was changed somewhere else.',
      });
      return;
    }

    const nextSelection = isSelectionValid(remote, latest.selection)
      ? latest.selection
      : null;
    set({
      project: remote,
      selection: nextSelection,
      past: [],
      future: [],
      saveState: 'saved',
      saveError: null,
    });
    get().pushToast('info', 'Updated from elsewhere');
  },

  resolveConflictReload() {
    const { saveConflict, selection } = get();
    if (!saveConflict) return;
    if (pendingSaveTimer) {
      clearTimeout(pendingSaveTimer);
      pendingSaveTimer = null;
    }
    saveQueuedAfterInFlight = false;
    const normalized = ensureProjectVariants(saveConflict);
    const nextSelection = isSelectionValid(normalized, selection) ? selection : null;
    set({
      project: normalized,
      selection: nextSelection,
      past: [],
      future: [],
      saveConflict: null,
      saveState: 'saved',
      saveError: null,
    });
    get().pushToast('info', 'Reloaded latest project.');
  },

  async resolveConflictOverwrite() {
    const { project, saveConflict } = get();
    if (!project || !saveConflict) return;
    if (pendingSaveTimer) {
      clearTimeout(pendingSaveTimer);
      pendingSaveTimer = null;
    }
    saveQueuedAfterInFlight = false;
    const gen = ++lastSaveGeneration;
    set({ saveState: 'saving', saveError: null });
    inFlightSave = true;
    try {
      const saved = await apiClient.updateProject(project, {
        ifMatch: saveConflict.updatedAt,
      });
      set((s) => ({
        project:
          s.project && s.project.id === saved.id
            ? { ...s.project, updatedAt: saved.updatedAt }
            : s.project,
        saveConflict: null,
        ...(gen === lastSaveGeneration ? { saveState: 'saved', saveError: null } : {}),
      }));
      get().pushToast('success', 'Saved your version.');
    } catch (err) {
      if (err instanceof ProjectConflictError) {
        set({
          saveConflict: ensureProjectVariants(err.current),
          saveState: 'error',
          saveError: err.message,
        });
      } else {
        const message = err instanceof Error ? err.message : 'Failed to save changes.';
        set({ saveState: 'error', saveError: message });
        get().pushToast('error', `Overwrite failed: ${message}`);
      }
    } finally {
      inFlightSave = false;
    }
  },

  async closeProject() {
    await get().flushSave();
    saveQueuedAfterInFlight = false;
    set({
      project: null,
      saveConflict: null,
      saveError: null,
      selection: null,
      hoveringSelectedObject: false,
      past: [],
      future: [],
      wallChainStart: null,
      typedLengthBuffer: '',
      placingCatalogItemId: null,
      placingPreview: null,
      activeSnapGuides: [],
  activeStackSurfaceIndex: 0,
  activeStackOptions: [],
  activeStackHostId: null,
  activeStackSelectedSurfaceId: null,
      bomDrawerOpen: false,
      createCatalogModalOpen: false,
      editingCatalogItemId: null,
      measureStart: null,
      measureEnd: null,
      measureHover: null,
      calibrationModalOpen: false,
      calibration: { active: false, p1Px: null, p2Px: null, autoDeskew: false },
      plannedChangePickMode: null,
      editingPlannedMove: null,
      plannedChangePreviewItemId: null,
      pendingOwnershipCommitItemId: null,
    });
  },

  mutateProject(updater, options) {
    if (get().readOnlyMode) return;
    const pushHistory = options?.pushHistory ?? true;
    const current = get().project;
    if (!current) return;
    const updated = updater(current);
    if (!updated) return;
    const next = syncCeilingItemElevations(updated);

    if (pushHistory) {
      const nextPast = [...get().past, current].slice(-MAX_HISTORY_STEPS);
      set({ project: next, past: nextPast, future: [], plannedChangePreviewItemId: null });
    } else {
      set({ project: next, plannedChangePreviewItemId: null });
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
      selection: tool === 'view' ? null : s.selection,
      hoveringSelectedObject: false,
      wallChainStart: null,
      typedLengthBuffer: '',
      placingCatalogItemId: null,
      placingPreview: null,
      placingDoorPresetId: tool === 'door' ? s.placingDoorPresetId : null,
      placingWindowPresetId: tool === 'window' ? s.placingWindowPresetId : null,
      activeSnapGuides: [],
  activeStackSurfaceIndex: 0,
  activeStackOptions: [],
  activeStackHostId: null,
  activeStackSelectedSurfaceId: null,
      measureStart: tool === 'measure' ? s.measureStart : null,
      measureEnd: tool === 'measure' ? s.measureEnd : null,
      measureHover: tool === 'measure' ? s.measureHover : null,
    }));
  },

  startPlacingDoorPreset(presetId) {
    set({
      activeTool: 'door',
      placingDoorPresetId: presetId,
      placingWindowPresetId: null,
      placingCatalogItemId: null,
      placingPreview: null,
      activePaintMaterialId: null,
      mepPlacementKind: null,
    });
  },

  startPlacingWindowPreset(presetId) {
    set({
      activeTool: 'window',
      placingWindowPresetId: presetId,
      placingDoorPresetId: null,
      placingCatalogItemId: null,
      placingPreview: null,
      activePaintMaterialId: null,
      mepPlacementKind: null,
    });
  },

  setCameraMode(mode) {
    set({
      cameraMode: mode,
      placingWalkPin: null,
      ...(mode !== 'walk' ? { walkSpawnPoint: null } : {}),
    });
  },

  setPlacingWalkPin(mode) {
    set((s) => ({
      placingWalkPin: mode,
      ...(mode
        ? {
            placingCatalogItemId: null,
            placingPreview: null,
            placingDoorPresetId: null,
            placingWindowPresetId: null,
            activePaintMaterialId: null,
            mepPlacementKind: null,
            cameraMode: s.cameraMode === 'walk' ? 'orbit' : s.cameraMode,
          }
        : {}),
    }));
  },

  enterWalkAtPoint(pt) {
    set((s) => ({
      walkSpawnPoint: { x: Math.round(pt.x), z: Math.round(pt.z) },
      placingWalkPin: null,
      cameraMode: 'walk',
      cameraFitTick: s.cameraFitTick + 1,
    }));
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
    set((s) => {
      const keepsPreview =
        selection?.kind === 'item' &&
        s.plannedChangePreviewItemId !== null &&
        selection.id === s.plannedChangePreviewItemId;
      return {
        selection,
        hoveringSelectedObject: selection === null ? false : s.hoveringSelectedObject,
        bomDrawerOpen: selection !== null ? false : s.bomDrawerOpen,
        plannedChangePickMode: null,
        editingPlannedMove: null,
        plannedChangePreviewItemId: keepsPreview ? s.plannedChangePreviewItemId : null,
      };
    });
  },

  setFocusedRoomId(roomId) {
    set((s) => ({
      focusedRoomId: roomId,
      selection: roomId !== s.focusedRoomId ? null : s.selection,
      hoveringSelectedObject: false,
      activeSnapGuides: [],
  activeStackSurfaceIndex: 0,
  activeStackOptions: [],
  activeStackHostId: null,
  activeStackSelectedSurfaceId: null,
    }));
  },

  setDraggingHandle(isDraggingHandle) {
    set({ isDraggingHandle });
  },

  setHoveringSelectedObject(hoveringSelectedObject) {
    set({ hoveringSelectedObject });
  },

  setDisplayOption(key, value) {
    set((s) => {
      const next = { ...s.display, [key]: value };
      saveDisplaySettings(next);
      return { display: next };
    });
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
    if (!get().readOnlyMode) {
      scheduleAutosave(get, set);
    }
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
          baseboardEnabled:
            patch.baseboardEnabled !== undefined ? patch.baseboardEnabled : wall.baseboardEnabled,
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

  addWallFinishZone(wallId, zone) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        walls: floor.walls.map((w) => {
          if (w.id !== wallId || w.locked) return w;
          const nextZone: WallFinishZone = {
            ...zone,
            id: makeId('wzone'),
            fromHeightMm: Math.max(0, Math.min(w.heightMm - 50, Math.round(zone.fromHeightMm))),
            toHeightMm: Math.max(50, Math.min(w.heightMm, Math.round(zone.toHeightMm))),
          };
          return { ...w, finishZones: [...(w.finishZones ?? []), nextZone] };
        }),
      })),
    );
  },

  applyRoomWallFinishZone(room, zone) {
    let wallFaceCount = 0;
    let columnCount = 0;
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => {
        const targets = findRoomWallAndColumnTargets(room, floor.walls, floor.columns ?? []);
        wallFaceCount = targets.wallFaces.length;
        columnCount = targets.columnIds.length;

        const targetsByWall = new Map<string, typeof targets.wallFaces>();
        for (const t of targets.wallFaces) {
          const list = targetsByWall.get(t.wallId) ?? [];
          list.push(t);
          targetsByWall.set(t.wallId, list);
        }
        const colIdSet = new Set(targets.columnIds);

        return {
          ...floor,
          walls: floor.walls.map((w) => {
            const existing = (w.finishZones ?? []).filter((z) => z.roomId !== room.id);
            const wallTargets = targetsByWall.get(w.id);
            if (!wallTargets || wallTargets.length === 0) {
              return existing.length === (w.finishZones ?? []).length
                ? w
                : { ...w, finishZones: existing };
            }
            const nextFrom = Math.max(0, Math.min(w.heightMm - 20, Math.round(zone.fromHeightMm)));
            const nextTo = Math.max(nextFrom + 20, Math.min(w.heightMm, Math.round(zone.toHeightMm)));
            const added: WallFinishZone[] = wallTargets.map((t) => ({
              id: makeId('wzone'),
              side: t.side,
              materialId: zone.materialId,
              fromHeightMm: nextFrom,
              toHeightMm: nextTo,
              ...(t.startMm !== undefined ? { startMm: t.startMm } : {}),
              ...(t.endMm !== undefined ? { endMm: t.endMm } : {}),
              roomId: room.id,
            }));
            return { ...w, finishZones: [...existing, ...added] };
          }),
          columns: (floor.columns ?? []).map((col) => {
            const existing = (col.finishZones ?? []).filter((z) => z.roomId !== room.id);
            if (!colIdSet.has(col.id)) {
              return existing.length === (col.finishZones ?? []).length
                ? col
                : { ...col, finishZones: existing };
            }
            const nextFrom = Math.max(0, Math.min(col.heightMm - 20, Math.round(zone.fromHeightMm)));
            const nextTo = Math.max(nextFrom + 20, Math.min(col.heightMm, Math.round(zone.toHeightMm)));
            const added: ColumnFinishZone = {
              id: makeId('czone'),
              materialId: zone.materialId,
              fromHeightMm: nextFrom,
              toHeightMm: nextTo,
              roomId: room.id,
            };
            return { ...col, finishZones: [...existing, added] };
          }),
        };
      }),
    );
    get().pushToast(
      'success',
      `Applied finish to ${wallFaceCount} wall face${wallFaceCount === 1 ? '' : 's'}${
        columnCount > 0 ? ` & ${columnCount} pillar${columnCount === 1 ? '' : 's'}` : ''
      } in ${room.name}.`,
    );
  },

  clearRoomWallFinishZones(roomId) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        walls: floor.walls.map((w) => {
          if (!w.finishZones?.some((z) => z.roomId === roomId)) return w;
          return { ...w, finishZones: w.finishZones.filter((z) => z.roomId !== roomId) };
        }),
        columns: (floor.columns ?? []).map((col) => {
          if (!col.finishZones?.some((z) => z.roomId === roomId)) return col;
          return { ...col, finishZones: col.finishZones.filter((z) => z.roomId !== roomId) };
        }),
      })),
    );
  },

  updateWallFinishZone(wallId, zoneId, patch) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        walls: floor.walls.map((w) => {
          if (w.id !== wallId || w.locked) return w;
          const wallLen = Math.round(wallLengthMm(w));
          return {
            ...w,
            finishZones: (w.finishZones ?? []).map((z) => {
              if (z.id !== zoneId) return z;
              const nextFrom =
                patch.fromHeightMm !== undefined
                  ? Math.max(0, Math.min(w.heightMm - 20, Math.round(patch.fromHeightMm)))
                  : z.fromHeightMm;
              const nextTo =
                patch.toHeightMm !== undefined
                  ? Math.max(nextFrom + 20, Math.min(w.heightMm, Math.round(patch.toHeightMm)))
                  : Math.max(nextFrom + 20, z.toHeightMm);
              const nextStart =
                'startMm' in patch
                  ? patch.startMm !== undefined
                    ? Math.max(0, Math.min(wallLen - 50, Math.round(patch.startMm)))
                    : undefined
                  : z.startMm;
              const nextEnd =
                'endMm' in patch
                  ? patch.endMm !== undefined
                    ? Math.max((nextStart ?? 0) + 50, Math.min(wallLen, Math.round(patch.endMm)))
                    : undefined
                  : z.endMm;
              return {
                ...z,
                ...patch,
                fromHeightMm: nextFrom,
                toHeightMm: nextTo,
                startMm: nextStart,
                endMm: nextEnd,
              };
            }),
          };
        }),
      })),
    );
  },

  deleteWallFinishZone(wallId, zoneId) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        walls: floor.walls.map((w) => {
          if (w.id !== wallId || w.locked) return w;
          return {
            ...w,
            finishZones: (w.finishZones ?? []).filter((z) => z.id !== zoneId),
          };
        }),
      })),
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

    const doorPreset =
      kind === 'door' && get().placingDoorPresetId
        ? get().doorPresets.find((d) => d.id === get().placingDoorPresetId) ?? null
        : null;
    const windowPreset =
      kind === 'window' && get().placingWindowPresetId
        ? get().windowPresets.find((w) => w.id === get().placingWindowPresetId) ?? null
        : null;

    const defaults =
      kind === 'door'
        ? {
            widthMm: doorPreset?.widthMm ?? 900,
            heightMm: doorPreset?.heightMm ?? 2100,
            sillHeightMm: 0,
            swingAngleDeg: 90,
          }
        : kind === 'window'
          ? {
              widthMm: windowPreset?.widthMm ?? 1400,
              heightMm: windowPreset?.heightMm ?? 1200,
              sillHeightMm: windowPreset?.sillHeightMm ?? 900,
              swingAngleDeg: 0,
            }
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
      ...(doorPreset
        ? {
            doorStyle: doorPreset.doorStyle,
            doorPanelStyle: doorPreset.doorPanelStyle,
            leafColorHex: doorPreset.leafColorHex,
            frameColorHex: doorPreset.frameColorHex,
            handleFinish: doorPreset.handleFinish,
            frameThicknessMm: doorPreset.frameThicknessMm,
          }
        : {}),
      ...(windowPreset
        ? {
            windowStyle: windowPreset.windowStyle,
            windowPanelCount: windowPreset.windowPanelCount,
            windowMullionStyle: windowPreset.windowMullionStyle,
            windowGlassType: windowPreset.windowGlassType,
            frameColorHex: windowPreset.frameColorHex,
            sillColorHex: windowPreset.sillColorHex,
            frameThicknessMm: windowPreset.frameThicknessMm,
            windowCoveringType: windowPreset.windowCoveringType,
            windowCoveringOpenPct: windowPreset.windowCoveringOpenPct,
            windowCoveringColorHex: windowPreset.windowCoveringColorHex,
          }
        : {}),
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
    set({
      selection: { kind: 'opening', id: check.opening.id },
      activeTool: 'select',
      placingDoorPresetId: null,
      placingWindowPresetId: null,
    });
    if (check.clamped) {
      get().pushToast('info', 'Opening snapped cleanly within wall clearances.');
    }
    return check.opening;
  },

  updateOpening(openingId, patch) {
    const patchKeys = Object.keys(patch);
    const isPureLiveInteractiveToggle =
      patchKeys.length === 1 &&
      (patch.isOpen !== undefined || patch.windowCoveringOpenPct !== undefined);
    if (isPureLiveInteractiveToggle && get().readOnlyMode) {
      // Allow interactive door/window/shutter open/close during View-Only tours without modifying saved layout
      set((s) => {
        if (!s.project) return s;
        return {
          project: updateActiveFloorInProject(s.project, (floor) => ({
            ...floor,
            openings: floor.openings.map((o) =>
              o.id === openingId
                ? {
                    ...o,
                    ...(patch.isOpen !== undefined ? { isOpen: patch.isOpen } : {}),
                    ...(patch.windowCoveringOpenPct !== undefined
                      ? {
                          windowCoveringOpenPct: Math.max(
                            0,
                            Math.min(100, Math.round(patch.windowCoveringOpenPct)),
                          ),
                        }
                      : {}),
                  }
                : o,
            ),
          })),
        };
      });
      return;
    }

    let feedback: { tone: ToastItem['tone']; message: string } | null = null;
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => {
        const current = floor.openings.find((o) => o.id === openingId);
        if (!current) return floor;
        if (isPureLiveInteractiveToggle) {
          return {
            ...floor,
            openings: floor.openings.map((o) =>
              o.id === openingId
                ? {
                    ...o,
                    ...(patch.isOpen !== undefined ? { isOpen: patch.isOpen } : {}),
                    ...(patch.windowCoveringOpenPct !== undefined
                      ? {
                          windowCoveringOpenPct: Math.max(
                            0,
                            Math.min(100, Math.round(patch.windowCoveringOpenPct)),
                          ),
                        }
                      : {}),
                  }
                : o,
            ),
          };
        }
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

        const nextFrameThicknessMm =
          patch.frameThicknessMm !== undefined
            ? Math.max(0, Math.min(120, Math.round(patch.frameThicknessMm)))
            : current.frameThicknessMm;
        const nextKind = patch.kind ?? current.kind;
        const effectiveFrameMm =
          nextKind === 'door' || nextKind === 'window' ? (nextFrameThicknessMm ?? 45) : 0;
        const minWidthMm = Math.max(250, effectiveFrameMm * 2 + 200);

        const nextCandidate: Opening = {
          ...current,
          ...patch,
          frameThicknessMm: nextFrameThicknessMm,
          offsetAlongWallMm:
            patch.offsetAlongWallMm !== undefined
              ? Math.max(0, Math.round(patch.offsetAlongWallMm))
              : current.offsetAlongWallMm,
          widthMm:
            patch.widthMm !== undefined
              ? Math.max(minWidthMm, Math.round(patch.widthMm))
              : Math.max(minWidthMm, current.widthMm),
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

  async loadDoorPresets() {
    try {
      const presets = await apiClient.listDoorPresets();
      set({ doorPresets: presets });
    } catch {
      // Non-fatal
    }
  },

  async saveDoorPreset(input) {
    try {
      const created = await apiClient.createDoorPreset(input);
      set((s) => ({ doorPresets: [created, ...s.doorPresets] }));
      get().pushToast('success', `Saved "${created.name}" to My Doors!`);
      return created;
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : 'Could not save door preset.');
      return null;
    }
  },

  async deleteDoorPreset(id) {
    try {
      await apiClient.deleteDoorPreset(id);
      set((s) => ({ doorPresets: s.doorPresets.filter((d) => d.id !== id) }));
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : 'Could not delete door preset.');
    }
  },

  applyDoorStyleToAllFloorDoors(patch) {
    let updatedCount = 0;
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        openings: floor.openings.map((o) => {
          if (o.kind !== 'door' || o.locked) return o;
          updatedCount += 1;
          return { ...o, ...patch };
        }),
      })),
    );
    if (updatedCount > 0) {
      get().pushToast('success', `Applied door style to ${updatedCount} unlocked door${updatedCount === 1 ? '' : 's'}.`);
    } else {
      get().pushToast('info', 'No unlocked doors on this floor to update.');
    }
  },

  async loadWindowPresets() {
    try {
      const presets = await apiClient.listWindowPresets();
      set({ windowPresets: presets });
    } catch {
      // Non-fatal
    }
  },

  async saveWindowPreset(input) {
    try {
      const created = await apiClient.createWindowPreset(input);
      set((s) => ({ windowPresets: [created, ...s.windowPresets] }));
      get().pushToast('success', `Saved "${created.name}" to My Windows!`);
      return created;
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : 'Could not save window preset.');
      return null;
    }
  },

  async deleteWindowPreset(id) {
    try {
      await apiClient.deleteWindowPreset(id);
      set((s) => ({ windowPresets: s.windowPresets.filter((w) => w.id !== id) }));
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : 'Could not delete window preset.');
    }
  },

  applyWindowStyleToAllFloorWindows(patch) {
    let updatedCount = 0;
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        openings: floor.openings.map((o) => {
          if (o.kind !== 'window' || o.locked) return o;
          updatedCount += 1;
          return { ...o, ...patch };
        }),
      })),
    );
    if (updatedCount > 0) {
      get().pushToast(
        'success',
        `Applied window style to ${updatedCount} unlocked window${updatedCount === 1 ? '' : 's'}.`,
      );
    } else {
      get().pushToast('info', 'No unlocked windows on this floor to update.');
    }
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
    if (!name.trim()) return;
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
              idx === existingIdx ? { ...r, name, anchor } : r,
            ),
          };
        }
        return {
          ...floor,
          roomOverrides: [...floor.roomOverrides, { id: roomId, name, anchor }],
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
      case 'column':
        get().deleteStructuralColumn(selection.id);
        break;
      case 'soffit':
        get().deleteDroppedCeiling(selection.id);
        break;
      case 'light':
        get().deleteLightFixture(selection.id);
        break;
      case 'mep':
        get().deleteMepPoint(selection.id);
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
      // Sync visual/geometry updates to any already-placed instances of this catalog item
      const currentProject = get().project;
      if (
        currentProject?.variants?.some((v) =>
          v.items.some((it) => it.catalogItemId === id),
        )
      ) {
        get().mutateProject((p) => ({
          ...p,
          variants: (p.variants ?? []).map((v) => ({
            ...v,
            items: v.items.map((it) =>
              it.catalogItemId !== id
                ? it
                : {
                    ...it,
                    name: updated.name,
                    recipe: updated.recipe,
                    renderMode: updated.renderMode,
                    primaryColor: updated.primaryColor,
                    accentColor: updated.accentColor,
                    materialSpec: updated.materialSpec,
                    compoundParts: updated.compoundParts,
                    hangBelowMm: updated.hangBelowMm,
                    dimensionSource: updated.dimensionSource
                      ? { ...updated.dimensionSource }
                      : undefined,
                    specSources: updated.specSources ? [...updated.specSources] : undefined,
                    brand: updated.brand,
                    productUrl: updated.productUrl,
                    stackSurfaces: updated.stackSurfaces,
                    light: updated.light
                      ? { ...updated.light, offsetMm: { ...updated.light.offsetMm } }
                      : undefined,
                    defaultOpenAmount: updated.defaultOpenAmount,
                    noCollision: updated.noCollision,
                    modelAsset: updated.modelAsset,
                    photoTextureUrl: updated.photoTextureUrl,
                    faceTextures: updated.faceTextures,
                    sourcePhotoUrl: updated.sourcePhotoUrl,
                    ...(patch.widthMm !== undefined ? { widthMm: updated.widthMm } : {}),
                    ...(patch.depthMm !== undefined ? { depthMm: updated.depthMm } : {}),
                    ...(patch.heightMm !== undefined ? { heightMm: updated.heightMm } : {}),
                  },
            ),
          })),
        }));
      }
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
      placingPlannedItemId: null,
      placingRotationDeg: 0,
      placingPreview: null,
      activeTool: 'select',
      selection: null,
      bomDrawerOpen: false,
      activeSnapGuides: [],
      activeStackSurfaceIndex: 0,
      activeStackOptions: [],
      activeStackHostId: null,
      activeStackSelectedSurfaceId: null,
    });
  },

  startPlacingPlannedItem(plannedItemId) {
    const { project } = get();
    if (!project) return;
    const variant = getActiveVariant(project);
    const planned = (variant.plannedItems ?? []).find((p) => p.id === plannedItemId);
    if (!planned) return;
    set({
      placingCatalogItemId: planned.catalogItemId,
      placingPlannedItemId: planned.id,
      placingRotationDeg: 0,
      placingPreview: null,
      activeTool: 'select',
      selection: null,
      bomDrawerOpen: false,
      activeSnapGuides: [],
      activeStackSurfaceIndex: 0,
      activeStackOptions: [],
      activeStackHostId: null,
      activeStackSelectedSurfaceId: null,
    });
  },

  cancelPlacingCatalogItem() {
    set({
      placingCatalogItemId: null,
      placingPlannedItemId: null,
      placingPreview: null,
      activeSnapGuides: [],
      activeStackSurfaceIndex: 0,
      activeStackOptions: [],
      activeStackHostId: null,
      activeStackSelectedSurfaceId: null,
    });
  },

  addCatalogItemToPlan(catalogItemId, options = {}) {
    const { project, catalogItems } = get();
    if (!project) return null;
    const catItem = catalogItems.find((c) => c.id === catalogItemId);
    if (!catItem) return null;
    const planned = createPlannedItemFromCatalog(catItem, makeId('plan'), {
      planGroup: options.planGroup?.trim() || undefined,
    });
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        plannedItems: [...(variant.plannedItems ?? []), planned],
      })),
    );
    get().pushToast('success', `Added "${catItem.name}" to Plan to Buy.`);
    return planned;
  },

  unplacePlannedItem(itemId) {
    const { project, selection } = get();
    if (!project) return;
    const variant = getActiveVariant(project);
    const placed = variant.items.find((i) => i.id === itemId);
    if (!placed) return;
    const planned = convertPlacedToPlannedItem(placed);
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (v) => ({
        ...v,
        items: v.items.filter((i) => i.id !== itemId),
        plannedItems: [...(v.plannedItems ?? []), planned],
      })),
    );
    if (selection?.kind === 'item' && selection.id === itemId) {
      set({ selection: null });
    }
    get().pushToast('info', `Moved "${placed.name}" off floor plan (kept in Plan to Buy).`);
  },

  deletePlannedItem(plannedItemId) {
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        plannedItems: (variant.plannedItems ?? []).filter((item) => item.id !== plannedItemId),
      })),
    );
    set((s) => ({
      placingPlannedItemId: s.placingPlannedItemId === plannedItemId ? null : s.placingPlannedItemId,
    }));
  },

  updatePlannedItem(plannedItemId, patch) {
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        plannedItems: (variant.plannedItems ?? []).map((item) => {
          if (item.id !== plannedItemId) return item;
          const nextGroup =
            patch.planGroup === null
              ? undefined
              : patch.planGroup !== undefined
                ? patch.planGroup.trim() || undefined
                : item.planGroup;
          const nextPrice =
            patch.priceCents === null
              ? undefined
              : patch.priceCents !== undefined
                ? Math.max(0, Math.round(patch.priceCents))
                : item.priceCents;
          return {
            ...item,
            planGroup: nextGroup,
            priceCents: nextPrice,
            store: patch.store !== undefined ? patch.store.trim() || undefined : item.store,
            notes: patch.notes !== undefined ? patch.notes.trim() || undefined : item.notes,
          };
        }),
      })),
    );
  },

  markPlannedItemOwned(itemId, kind) {
    if (kind === 'placed') {
      get().mutateProject((p) =>
        updateActiveVariantInProject(p, (variant) => ({
          ...variant,
          items: variant.items.map((item) => {
            if (item.id !== itemId) return item;
            const { plannedChanges: _pc, planGroup: _pg, ...rest } = item;
            void _pc;
            void _pg;
            return { ...rest, ownership: 'owned' as ItemOwnership, visibleOnPlan: true };
          }),
        })),
      );
      get().pushToast('success', 'Marked item as Owned.');
      return;
    }
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        plannedItems: (variant.plannedItems ?? []).filter((item) => item.id !== itemId),
      })),
    );
    get().pushToast('success', 'Marked as Owned and removed from Plan to Buy.');
  },

  togglePlanItemVisibility(itemId) {
    const { project, readOnlyMode, selection } = get();
    if (!project) return;
    const apply = (p: Project) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        items: variant.items.map((item) =>
          item.id === itemId ? { ...item, visibleOnPlan: item.visibleOnPlan === false } : item,
        ),
      }));

    if (readOnlyMode) {
      set((s) => {
        if (!s.project) return s;
        const next = apply(s.project);
        writeSavedPlanVisibility(next);
        return { project: next };
      });
    } else {
      get().mutateProject(apply);
      const updated = get().project;
      if (updated) writeSavedPlanVisibility(updated);
    }
    if (selection?.kind === 'item' && selection.id === itemId) {
      set({ selection: null });
    }
  },

  soloPlanItem(itemId) {
    const { project, readOnlyMode, selection } = get();
    if (!project) return;
    const apply = (p: Project) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        items: variant.items.map((item) => {
          if (getPlacedItemOwnership(item) !== 'to_buy') return item;
          return { ...item, visibleOnPlan: item.id === itemId };
        }),
      }));

    if (readOnlyMode) {
      set((s) => {
        if (!s.project) return s;
        const next = apply(s.project);
        writeSavedPlanVisibility(next);
        return { project: next };
      });
    } else {
      get().mutateProject(apply);
      const updated = get().project;
      if (updated) writeSavedPlanVisibility(updated);
    }
    if (selection?.kind === 'item' && selection.id !== itemId) {
      set({ selection: null });
    }
  },

  setAllPlanItemsVisibility(visible, floorId) {
    const { project, readOnlyMode, selection } = get();
    if (!project) return;
    const apply = (p: Project) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        items: variant.items.map((item) => {
          if (getPlacedItemOwnership(item) !== 'to_buy') return item;
          if (floorId && item.floorId !== floorId) return item;
          return { ...item, visibleOnPlan: visible };
        }),
      }));

    if (readOnlyMode) {
      set((s) => {
        if (!s.project) return s;
        const next = apply(s.project);
        writeSavedPlanVisibility(next);
        return { project: next };
      });
    } else {
      get().mutateProject(apply);
      const updated = get().project;
      if (updated) writeSavedPlanVisibility(updated);
    }
    if (!visible && selection?.kind === 'item') {
      set({ selection: null });
    }
  },

  setPlanGroupVisibility(groupName, visible, floorId) {
    const { project, readOnlyMode, selection } = get();
    if (!project) return;
    const normalizedGroup = groupName?.trim() || null;
    const apply = (p: Project) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        items: variant.items.map((item) => {
          if (getPlacedItemOwnership(item) !== 'to_buy') return item;
          if (floorId && item.floorId !== floorId) return item;
          const itemGroup = item.planGroup?.trim() || null;
          if (itemGroup !== normalizedGroup) return item;
          return { ...item, visibleOnPlan: visible };
        }),
      }));

    if (readOnlyMode) {
      set((s) => {
        if (!s.project) return s;
        const next = apply(s.project);
        writeSavedPlanVisibility(next);
        return { project: next };
      });
    } else {
      get().mutateProject(apply);
      const updated = get().project;
      if (updated) writeSavedPlanVisibility(updated);
    }
    if (!visible && selection?.kind === 'item') {
      set({ selection: null });
    }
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

  stepStackSurfaceIndex(delta) {
    set((s) => {
      const len = s.activeStackOptions.length;
      if (len <= 1) return s;
      const next = (((s.activeStackSurfaceIndex + delta) % len) + len) % len;
      return { activeStackSurfaceIndex: next };
    });
  },

  setActiveStackState(state) {
    if (!state || state.options.length === 0) {
      const cur = get();
      if (
        cur.activeStackOptions.length === 0 &&
        cur.activeStackHostId === null &&
        cur.activeStackSurfaceIndex === 0
      ) {
        return;
      }
      set({
        activeStackSurfaceIndex: 0,
        activeStackOptions: [],
        activeStackHostId: null,
        activeStackSelectedSurfaceId: null,
      });
      return;
    }
    set((s) => {
      const hostChanged = s.activeStackHostId !== state.hostId;
      return {
        activeStackSurfaceIndex: hostChanged ? 0 : s.activeStackSurfaceIndex,
        activeStackOptions: state.options,
        activeStackHostId: state.hostId,
        activeStackSelectedSurfaceId: state.selectedSurfaceId,
      };
    });
  },

  placeCatalogItem(catalogItemId, position, overrides = {}) {
    const { project, catalogItems, placingRotationDeg, placingPlannedItemId } = get();
    if (!project) return null;
    const activeFloor = getActiveFloorFromProject(project);
    const activeVariant = getActiveVariant(project);
    const pendingPlanned = placingPlannedItemId
      ? (activeVariant.plannedItems ?? []).find((p) => p.id === placingPlannedItemId)
      : undefined;

    let placed: PlacedItem;
    if (pendingPlanned) {
      placed = convertPlannedToPlacedItem(pendingPlanned, activeFloor.id, position, {
        rotationDeg: overrides.rotationDeg ?? placingRotationDeg,
        elevationMm: overrides.elevationMm,
        hostItemId: overrides.hostItemId,
        hostSurfaceId: overrides.hostSurfaceId,
      });
    } else {
      const catItem = catalogItems.find((c) => c.id === catalogItemId);
      if (!catItem) return null;
      placed = createPlacedItemFromCatalog(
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
          hostItemId: overrides.hostItemId,
          hostSurfaceId: overrides.hostSurfaceId,
        },
      );
    }

    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        items: [...variant.items, placed],
        plannedItems: pendingPlanned
          ? (variant.plannedItems ?? []).filter((item) => item.id !== pendingPlanned.id)
          : variant.plannedItems,
      })),
    );
    const afterPlace = get().project;
    if (afterPlace) writeSavedPlanVisibility(afterPlace);
    set({
      placingCatalogItemId: null,
      placingPlannedItemId: null,
      placingPreview: null,
      activeSnapGuides: [],
      activeStackSurfaceIndex: 0,
      activeStackOptions: [],
      activeStackHostId: null,
      activeStackSelectedSurfaceId: null,
      selection: { kind: 'item', id: placed.id },
      bomDrawerOpen: false,
    });
    return placed;
  },

  updatePlacedItem(itemId, patch) {
    const isInteractiveOnlyPatch =
      Object.keys(patch).length > 0 &&
      Object.keys(patch).every(
        (k) => k === 'lightOn' || k === 'lightLumensOverride' || k === 'openAmount',
      );

    if (isInteractiveOnlyPatch && get().readOnlyMode) {
      // Allow interactive lamp switching/dimming and item open/close during Mobile View-Only tours
      const {
        priceCents: _p,
        planGroup: _g,
        hostItemId: _h,
        hostSurfaceId: _hs,
        ...safePatch
      } = patch;
      void _p;
      void _g;
      void _h;
      void _hs;
      set((s) => {
        if (!s.project) return s;
        return {
          project: updateActiveVariantInProject(s.project, (variant) => ({
            ...variant,
            items: variant.items.map((item) =>
              item.id === itemId ? { ...item, ...safePatch } : item,
            ),
          })),
        };
      });
      return;
    }

    let blockedLocked = false;
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (variant) => ({
        ...variant,
        items: variant.items.map((item) => {
          if (item.id !== itemId) return item;
          if (item.locked && patch.locked === undefined && !isInteractiveOnlyPatch) {
            blockedLocked = true;
            return item;
          }
          const {
            priceCents: patchPrice,
            planGroup: patchGroup,
            hostItemId: patchHostItemId,
            hostSurfaceId: patchHostSurfaceId,
            ...restPatch
          } = patch;
          const clearPlanned = restPatch.ownership === 'owned';
          return {
            ...item,
            ...restPatch,
            ...(clearPlanned ? { plannedChanges: undefined } : {}),
            ...(patchHostItemId !== undefined
              ? { hostItemId: patchHostItemId ?? undefined }
              : {}),
            ...(patchHostSurfaceId !== undefined
              ? { hostSurfaceId: patchHostSurfaceId ?? undefined }
              : {}),
            priceCents:
              patchPrice === null
                ? undefined
                : patchPrice !== undefined
                  ? Math.max(0, Math.round(patchPrice))
                  : item.priceCents,
            planGroup:
              patchGroup === null
                ? undefined
                : patchGroup !== undefined
                  ? patchGroup.trim() || undefined
                  : item.planGroup,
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

  movePlacedItem(itemId, position, elevationMm, rotationDeg, pushHistory = false, hostInfo) {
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
              ...(hostInfo !== undefined
                ? {
                    hostItemId: hostInfo.hostItemId,
                    hostSurfaceId: hostInfo.hostSurfaceId,
                  }
                : {}),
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
    const { plannedChanges: _pc, ...sourceWithoutPlanned } = source;
    void _pc;
    const clone: PlacedItem = {
      ...sourceWithoutPlanned,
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
      updateActiveVariantInProject(p, (variant) =>
        removePlannedChangeReferences(
          {
            ...variant,
            items: variant.items.filter((i) => i.id !== itemId),
          },
          itemId,
        ),
      ),
    );
    set((s) => ({
      ...(s.selection?.kind === 'item' && s.selection.id === itemId ? { selection: null } : {}),
      ...(s.plannedChangePreviewItemId === itemId ? { plannedChangePreviewItemId: null } : {}),
      ...(s.plannedChangePickMode?.toBuyItemId === itemId ? { plannedChangePickMode: null } : {}),
      ...(s.editingPlannedMove &&
      (s.editingPlannedMove.toBuyItemId === itemId || s.editingPlannedMove.movedItemId === itemId)
        ? { editingPlannedMove: null }
        : {}),
    }));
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
  activeStackSurfaceIndex: 0,
  activeStackOptions: [],
  activeStackHostId: null,
  activeStackSelectedSurfaceId: null,
      selection: s.selection?.kind === 'item' ? null : s.selection,
      plannedChangePickMode: null,
      editingPlannedMove: null,
      plannedChangePreviewItemId: null,
      pendingOwnershipCommitItemId: null,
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
  activeStackSurfaceIndex: 0,
  activeStackOptions: [],
  activeStackHostId: null,
  activeStackSelectedSurfaceId: null,
      selection: s.selection?.kind === 'item' ? null : s.selection,
      plannedChangePickMode: null,
      editingPlannedMove: null,
      plannedChangePreviewItemId: null,
      pendingOwnershipCommitItemId: null,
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
  activeStackSurfaceIndex: 0,
  activeStackOptions: [],
  activeStackHostId: null,
  activeStackSelectedSurfaceId: null,
      selection: s.selection?.kind === 'item' ? null : s.selection,
      plannedChangePickMode: null,
      editingPlannedMove: null,
      plannedChangePreviewItemId: null,
      pendingOwnershipCommitItemId: null,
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

  openEnhanceCatalogModal(itemId) {
    set({ enhancingCatalogItemId: itemId });
  },

  closeEnhanceCatalogModal() {
    set({ enhancingCatalogItemId: null });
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
        leftTab: 'plan',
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
      await apiClient.deleteMobileInboxItem(id);
      set((s) => ({
        mobileInbox: s.mobileInbox.filter((m) => m.id !== id),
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
        leftTab: 'plan',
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

  // --- Phase 4: PBR Materials, Columns, Dropped Ceilings, Sun/Lights, Walkthrough, MEP & Ergonomics ---

  async loadMaterials() {
    set({ materialsLoading: true });
    try {
      const materials = await apiClient.listMaterials();
      set({ materials, materialsLoading: false });
    } catch (err) {
      set({ materialsLoading: false });
      get().pushToast('error', err instanceof Error ? err.message : 'Failed to load materials.');
    }
  },

  async createProceduralMaterial(input, activatePaint = true) {
    try {
      const created = await apiClient.createMaterial(input);
      set((s) => ({
        materials: [created, ...s.materials.filter((m) => m.id !== created.id)],
        activePaintMaterialId: activatePaint ? created.id : s.activePaintMaterialId,
      }));
      get().pushToast(
        'success',
        activatePaint
          ? `Created "${created.name}" — click any floor or wall to paint.`
          : `Saved "${created.name}" to library.`,
      );
      return created;
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : 'Could not create material.');
      return null;
    }
  },

  async createCustomPhotoMaterial(formData, activatePaint = false) {
    try {
      const created = await apiClient.uploadCustomMaterialPhoto(formData);
      set((s) => ({
        materials: [created, ...s.materials.filter((m) => m.id !== created.id)],
        customMaterialModalOpen: false,
        activePaintMaterialId: activatePaint ? created.id : s.activePaintMaterialId,
      }));
      get().pushToast(
        'success',
        activatePaint
          ? `Saved "${created.name}" — click any wall or floor to paint.`
          : `Saved "${created.name}" to My Samples.`,
      );
      return created;
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : 'Could not create custom material.');
      return null;
    }
  },

  async downloadCc0Material(cc0Id) {
    try {
      const downloaded = await apiClient.downloadCc0Material(cc0Id);
      set((s) => ({
        materials: [downloaded, ...s.materials.filter((m) => m.id !== downloaded.id)],
      }));
      get().pushToast('success', `Cached "${downloaded.name}" locally for offline use.`);
      return downloaded;
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : 'Failed to download CC0 material.');
      return null;
    }
  },

  async renameMaterial(id, name) {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      const updated = await apiClient.renameMaterial(id, trimmed);
      set((s) => ({
        materials: s.materials.map((m) => (m.id === id ? updated : m)),
      }));
      get().pushToast('success', `Renamed material to "${updated.name}".`);
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : 'Could not rename material.');
    }
  },

  async deleteMaterial(id) {
    try {
      await apiClient.deleteMaterial(id);
      set((s) => ({
        materials: s.materials.filter((m) => m.id !== id),
        activePaintMaterialId: s.activePaintMaterialId === id ? null : s.activePaintMaterialId,
      }));
      get().pushToast('info', 'Removed material sample.');
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : 'Failed to delete material.');
    }
  },

  setActivePaintMaterialId(materialId) {
    set({
      activePaintMaterialId: materialId,
      activeTool: 'select',
      placingCatalogItemId: null,
      mepPlacementKind: null,
    });
  },

  setCustomMaterialModalOpen(open) {
    set({ customMaterialModalOpen: open });
  },

  paintWallMaterial(wallId, side, materialId) {
    const nextMatId = materialId ?? undefined;
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (floor) => ({
        ...floor,
        walls: floor.walls.map((w) => {
          if (w.id !== wallId) return w;
          if (side === 'both') {
            return { ...w, materialLeftId: nextMatId, materialRightId: nextMatId };
          }
          if (side === 'left') {
            return { ...w, materialLeftId: nextMatId };
          }
          return { ...w, materialRightId: nextMatId };
        }),
      })),
    );
  },

  setRoomFinish(roomId, anchor, patch) {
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
              idx === existingIdx ? { ...r, ...patch, anchor } : r,
            ),
          };
        }
        return {
          ...floor,
          roomOverrides: [
            ...floor.roomOverrides,
            { id: roomId, name: 'Room', anchor, ...patch },
          ],
        };
      }),
    );
  },

  addStructuralColumn(position) {
    const project = get().project;
    if (!project) return null;
    const floor = getActiveFloorFromProject(project);
    const center = floor.walls.length > 0
      ? {
          x: Math.round(floor.walls.reduce((s, w) => s + (w.start.x + w.end.x) * 0.5, 0) / floor.walls.length),
          z: Math.round(floor.walls.reduce((s, w) => s + (w.start.z + w.end.z) * 0.5, 0) / floor.walls.length),
        }
      : { x: 0, z: 0 };
    const col: StructuralColumn = {
      id: makeId('col'),
      position: position
        ? { x: Math.round(position.x), z: Math.round(position.z) }
        : { x: center.x - 1200, z: center.z - 800 },
      widthMm: 400,
      depthMm: 400,
      heightMm: floor.ceilingHeightMm,
      rotationDeg: 0,
      materialId: 'mat-stone-terrazzo',
      label: 'Structural Pillar',
      locked: false,
    };
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (f) => ({
        ...f,
        columns: [...(f.columns ?? []), col],
      })),
    );
    set({ selection: { kind: 'column', id: col.id }, activeTool: 'select' });
    get().pushToast('success', `Placed ${col.label ?? 'Pillar'} (${col.widthMm / 10} × ${col.depthMm / 10} cm).`);
    return col;
  },

  updateStructuralColumn(columnId, patch) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (f) => ({
        ...f,
        columns: (f.columns ?? []).map((c) => {
          if (c.id !== columnId) return c;
          return {
            ...c,
            ...patch,
            widthMm: patch.widthMm !== undefined ? Math.max(100, Math.round(patch.widthMm)) : c.widthMm,
            depthMm: patch.depthMm !== undefined ? Math.max(100, Math.round(patch.depthMm)) : c.depthMm,
            heightMm: patch.heightMm !== undefined ? Math.max(500, Math.round(patch.heightMm)) : c.heightMm,
          };
        }),
      })),
    );
  },

  deleteStructuralColumn(columnId) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (f) => ({
        ...f,
        columns: (f.columns ?? []).filter((c) => c.id !== columnId),
      })),
    );
    set((s) => (s.selection?.id === columnId ? { selection: null } : s));
  },

  addDroppedCeiling(position) {
    const project = get().project;
    if (!project) return null;
    const floor = getActiveFloorFromProject(project);
    const center = floor.walls.length > 0
      ? {
          x: Math.round(floor.walls.reduce((s, w) => s + (w.start.x + w.end.x) * 0.5, 0) / floor.walls.length),
          z: Math.round(floor.walls.reduce((s, w) => s + (w.start.z + w.end.z) * 0.5, 0) / floor.walls.length),
        }
      : { x: 0, z: 0 };
    const soffit: DroppedCeilingZone = {
      id: makeId('soffit'),
      name: 'AC / Kitchen Soffit',
      position: position
        ? { x: Math.round(position.x), z: Math.round(position.z) }
        : { x: center.x, z: center.z - 1200 },
      widthMm: 2800,
      depthMm: 800,
      ceilingHeightMm: Math.max(2100, floor.ceilingHeightMm - 350),
      materialId: 'mat-plaster-warm',
      locked: false,
    };
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (f) => ({
        ...f,
        droppedCeilings: [...(f.droppedCeilings ?? []), soffit],
      })),
    );
    set({ selection: { kind: 'soffit', id: soffit.id }, activeTool: 'select' });
    get().pushToast('success', `Added dropped ceiling zone (clear ${soffit.ceilingHeightMm / 10} cm).`);
    return soffit;
  },

  updateDroppedCeiling(soffitId, patch) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (f) => ({
        ...f,
        droppedCeilings: (f.droppedCeilings ?? []).map((z) => {
          if (z.id !== soffitId) return z;
          return {
            ...z,
            ...patch,
            widthMm: patch.widthMm !== undefined ? Math.max(200, Math.round(patch.widthMm)) : z.widthMm,
            depthMm: patch.depthMm !== undefined ? Math.max(200, Math.round(patch.depthMm)) : z.depthMm,
            ceilingHeightMm:
              patch.ceilingHeightMm !== undefined
                ? Math.max(1800, Math.min(f.ceilingHeightMm - 50, Math.round(patch.ceilingHeightMm)))
                : z.ceilingHeightMm,
          };
        }),
      })),
    );
  },

  deleteDroppedCeiling(soffitId) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (f) => ({
        ...f,
        droppedCeilings: (f.droppedCeilings ?? []).filter((z) => z.id !== soffitId),
      })),
    );
    set((s) => (s.selection?.id === soffitId ? { selection: null } : s));
  },

  setLightingPanelOpen(open) {
    set({ lightingPanelOpen: open });
  },

  setCoverFrameOpen(open) {
    set({ coverFrameOpen: open });
  },

  updateSunSettings(patch) {
    const apply = (p: Project): Project => {
      const current: SunSettings = p.sunSettings ?? {
        timeOfDayHours: 14.5,
        intensity: 1.35,
        environmentPreset: 'clear_daylight',
        shadowsEnabled: true,
      };
      return {
        ...p,
        sunSettings: { ...current, ...patch },
      };
    };
    if (get().readOnlyMode) {
      set((s) => (s.project ? { project: apply(s.project) } : s));
      return;
    }
    get().mutateProject(apply);
  },

  setNorthAngleDeg(deg) {
    const normalized = Math.round(((deg % 360) + 360) % 360);
    if (get().readOnlyMode) {
      set((s) => (s.project ? { project: { ...s.project, northAngleDeg: normalized } } : s));
      return;
    }
    get().mutateProject((p) => ({
      ...p,
      northAngleDeg: normalized,
    }));
  },

  addLightFixture(kind, position) {
    const project = get().project;
    if (!project) return null;
    const floor = getActiveFloorFromProject(project);
    const defaultName =
      kind === 'pendant'
        ? 'Dining Pendant'
        : kind === 'recessed_spot'
          ? 'Recessed Downlight'
          : kind === 'wall_sconce'
            ? 'Wall Sconce'
            : kind === 'led_strip'
              ? 'Cove LED Strip'
              : 'Floor Lamp';
    const center = floor.walls.length > 0
      ? {
          x: Math.round(floor.walls.reduce((s, w) => s + (w.start.x + w.end.x) * 0.5, 0) / floor.walls.length),
          z: Math.round(floor.walls.reduce((s, w) => s + (w.start.z + w.end.z) * 0.5, 0) / floor.walls.length),
        }
      : { x: 0, z: 0 };
    const lightPos = position
      ? { x: Math.round(position.x), z: Math.round(position.z) }
      : center;
    const ceilMm = roomCeilingHeightAt(floor, lightPos);
    const defaultElev =
      kind === 'pendant'
        ? Math.max(1900, ceilMm - 600)
        : kind === 'recessed_spot'
          ? ceilMm - 20
          : kind === 'wall_sconce'
            ? 1750
            : kind === 'led_strip'
              ? ceilMm - 80
              : 1550;
    const light: LightFixture = {
      id: makeId('light'),
      kind,
      name: defaultName,
      position: lightPos,
      elevationMm: defaultElev,
      lumens: kind === 'pendant' ? 1200 : kind === 'recessed_spot' ? 900 : 650,
      kelvin: kind === 'pendant' ? 2700 : kind === 'recessed_spot' ? 3000 : 2700,
      enabled: true,
      beamAngleDeg: kind === 'recessed_spot' ? 65 : 120,
      locked: false,
    };
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (f) => ({
        ...f,
        lights: [...(f.lights ?? []), light],
      })),
    );
    set({ selection: { kind: 'light', id: light.id }, activeTool: 'select' });
    get().pushToast('success', `Added ${light.name} (${light.kelvin}K, ${light.lumens} lm).`);
    return light;
  },

  updateLightFixture(lightId, patch) {
    const apply = (p: Project): Project =>
      updateActiveFloorInProject(p, (f) => ({
        ...f,
        lights: (f.lights ?? []).map((l) => (l.id === lightId ? { ...l, ...patch } : l)),
      }));
    const patchKeys = Object.keys(patch);
    const isInteractiveToggle =
      patchKeys.length > 0 && patchKeys.every((k) => k === 'enabled' || k === 'lumens');
    if (isInteractiveToggle && get().readOnlyMode) {
      set((s) => (s.project ? { project: apply(s.project) } : s));
      return;
    }
    get().mutateProject(apply);
  },

  deleteLightFixture(lightId) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (f) => ({
        ...f,
        lights: (f.lights ?? []).filter((l) => l.id !== lightId),
      })),
    );
    set((s) => (s.selection?.id === lightId ? { selection: null } : s));
  },

  setMepPlacementKind(kind) {
    set((s) => ({
      mepPlacementKind: kind,
      activeTool: 'select',
      activePaintMaterialId: null,
      placingCatalogItemId: null,
      display: kind ? { ...s.display, showMepLayer: true } : s.display,
    }));
  },

  addMepPoint(kind, position, hostWallId = null, elevationMm) {
    const project = get().project;
    if (!project) return null;
    const floor = getActiveFloorFromProject(project);
    const defaultElev =
      elevationMm ??
      (kind === 'outlet'
        ? 300
        : kind === 'switch'
          ? 1050
          : kind === 'ceiling_light'
            ? floor.ceilingHeightMm
            : kind === 'ac_indoor'
              ? Math.min(2300, floor.ceilingHeightMm - 350)
              : kind === 'ac_outdoor'
                ? 400
                : kind === 'water_supply'
                  ? 550
                  : 450);
    const labelMap: Record<MepPointKind, string> = {
      outlet: 'Duplex Outlet (16A)',
      switch: 'Light Switch',
      ceiling_light: 'Ceiling Light Point',
      ac_indoor: 'Split AC Indoor Unit',
      ac_outdoor: 'AC Condenser',
      water_supply: 'Water Supply Valve',
      drain: 'Drain Point (Ø50)',
    };
    const mep: MepPoint = {
      id: makeId('mep'),
      kind,
      label: labelMap[kind],
      position: { x: Math.round(position.x), z: Math.round(position.z) },
      elevationMm: Math.round(defaultElev),
      hostWallId: hostWallId ?? undefined,
      circuit: kind === 'ac_indoor' || kind === 'ac_outdoor' ? 'HVAC-1' : kind === 'water_supply' || kind === 'drain' ? 'PLUMB-1' : 'C-01',
      spec: kind === 'outlet' ? '16A · 230V · GFCI' : '',
      locked: false,
    };
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (f) => ({
        ...f,
        mepPoints: [...(f.mepPoints ?? []), mep],
      })),
    );
    set((s) => ({
      selection: { kind: 'mep', id: mep.id },
      mepPlacementKind: null,
      display: { ...s.display, showMepLayer: true },
    }));
    get().pushToast('success', `Placed ${mep.label} at +${Math.round(mep.elevationMm / 10)} cm.`);
    return mep;
  },

  updateMepPoint(mepId, patch) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (f) => ({
        ...f,
        mepPoints: (f.mepPoints ?? []).map((m) =>
          m.id === mepId
            ? {
                ...m,
                ...patch,
                elevationMm:
                  patch.elevationMm !== undefined ? Math.max(0, Math.round(patch.elevationMm)) : m.elevationMm,
              }
            : m,
        ),
      })),
    );
  },

  deleteMepPoint(mepId) {
    get().mutateProject((p) =>
      updateActiveFloorInProject(p, (f) => ({
        ...f,
        mepPoints: (f.mepPoints ?? []).filter((m) => m.id !== mepId),
      })),
    );
    set((s) => (s.selection?.id === mepId ? { selection: null } : s));
  },

  setWalkthroughEyeHeightMm(mm) {
    set({ walkthroughEyeHeightMm: Math.max(1100, Math.min(2100, Math.round(mm))) });
  },

  setWalkthroughFovDeg(deg) {
    set({ walkthroughFovDeg: Math.max(45, Math.min(90, Math.round(deg))) });
  },

  setLeftSidebarWidthPx(px) {
    set({ leftSidebarWidthPx: Math.max(220, Math.min(400, Math.round(px))) });
  },

  setRightInspectorWidthPx(px) {
    set({ rightInspectorWidthPx: Math.max(240, Math.min(420, Math.round(px))) });
  },

  setBomDrawerWidthPx(px) {
    set({ bomDrawerWidthPx: Math.max(280, Math.min(520, Math.round(px))) });
  },

  setReadOnlyMode(value) {
    set({ readOnlyMode: value });
  },

  nudgeSelectedItem(dxMm, dzMm) {
    const { project, selection, editingPlannedMove } = get();
    if (editingPlannedMove) {
      get().updateEditingPlannedMove({
        position: {
          x: Math.round(editingPlannedMove.position.x + dxMm),
          z: Math.round(editingPlannedMove.position.z + dzMm),
        },
      });
      return;
    }
    if (!project || !selection) return;
    if (selection.kind === 'item') {
      const floor = getActiveFloorFromProject(project);
      const item = getFloorPlacedItems(project, floor.id).find((i) => i.id === selection.id);
      if (!item || item.locked) return;
      get().movePlacedItem(
        item.id,
        { x: Math.round(item.position.x + dxMm), z: Math.round(item.position.z + dzMm) },
        item.elevationMm,
        item.rotationDeg,
        true,
      );
    } else if (selection.kind === 'column') {
      const floor = getActiveFloorFromProject(project);
      const col = (floor.columns ?? []).find((c) => c.id === selection.id);
      if (!col || col.locked) return;
      get().updateStructuralColumn(col.id, {
        position: { x: Math.round(col.position.x + dxMm), z: Math.round(col.position.z + dzMm) },
      });
    } else if (selection.kind === 'soffit') {
      const floor = getActiveFloorFromProject(project);
      const z = (floor.droppedCeilings ?? []).find((s) => s.id === selection.id);
      if (!z || z.locked) return;
      get().updateDroppedCeiling(z.id, {
        position: { x: Math.round(z.position.x + dxMm), z: Math.round(z.position.z + dzMm) },
      });
    } else if (selection.kind === 'light') {
      const floor = getActiveFloorFromProject(project);
      const l = (floor.lights ?? []).find((x) => x.id === selection.id);
      if (!l || l.locked) return;
      get().updateLightFixture(l.id, {
        position: { x: Math.round(l.position.x + dxMm), z: Math.round(l.position.z + dzMm) },
      });
    } else if (selection.kind === 'mep') {
      const floor = getActiveFloorFromProject(project);
      const m = (floor.mepPoints ?? []).find((x) => x.id === selection.id);
      if (!m || m.locked) return;
      get().updateMepPoint(m.id, {
        position: { x: Math.round(m.position.x + dxMm), z: Math.round(m.position.z + dzMm) },
      });
    }
  },

  startPickingPlannedChange(toBuyItemId, kind) {
    const { project, readOnlyMode } = get();
    if (!project || readOnlyMode) return;
    const item = getActiveVariant(project).items.find((i) => i.id === toBuyItemId);
    if (!item || getPlacedItemOwnership(item) !== 'to_buy') return;
    set({
      plannedChangePickMode: { toBuyItemId, kind },
      editingPlannedMove: null,
      plannedChangePreviewItemId: null,
      activeTool: 'select',
      placingCatalogItemId: null,
      placingPreview: null,
    });
  },

  cancelPickingPlannedChange() {
    set({ plannedChangePickMode: null });
  },

  pickOwnedItemForPlannedChange(ownedItemId) {
    const { project, plannedChangePickMode } = get();
    if (!project || !plannedChangePickMode) return;
    const { toBuyItemId, kind } = plannedChangePickMode;
    if (ownedItemId === toBuyItemId) return;
    const variant = getActiveVariant(project);
    const toBuy = variant.items.find((i) => i.id === toBuyItemId);
    const target = variant.items.find((i) => i.id === ownedItemId);
    if (!toBuy || getPlacedItemOwnership(toBuy) !== 'to_buy') return;
    if (!target || getPlacedItemOwnership(target) !== 'owned') {
      get().pushToast('warning', 'Pick an owned item on the plan.');
      return;
    }

    if (kind === 'replaces') {
      const existingReplaces = toBuy.plannedChanges?.replaces ?? [];
      if (existingReplaces.some((r) => r.itemId === ownedItemId)) {
        set({ plannedChangePickMode: null });
        return;
      }
      if (existingReplaces.length >= 8) {
        get().pushToast('warning', 'Maximum of 8 replaced items per purchase.');
        set({ plannedChangePickMode: null });
        return;
      }
      get().mutateProject((p) =>
        updateActiveVariantInProject(p, (v) => ({
          ...v,
          items: v.items.map((it) => {
            if (it.id !== toBuyItemId) return it;
            const prev = it.plannedChanges;
            const nextReplaces = [...(prev?.replaces ?? []), { itemId: ownedItemId, fate: 'store' as PlannedReplaceFate }];
            const nextMoves = (prev?.moves ?? []).filter((m) => m.itemId !== ownedItemId);
            return {
              ...it,
              plannedChanges: {
                replaces: nextReplaces,
                ...(nextMoves.length > 0 ? { moves: nextMoves } : {}),
              },
            };
          }),
        })),
      );
      set({ plannedChangePickMode: null });
      return;
    }

    // kind === 'moves'
    const existingMoves = toBuy.plannedChanges?.moves ?? [];
    const existingMove = existingMoves.find((m) => m.itemId === ownedItemId);
    if (!existingMove && existingMoves.length >= 8) {
      get().pushToast('warning', 'Maximum of 8 moved items per purchase.');
      set({ plannedChangePickMode: null });
      return;
    }
    set({
      plannedChangePickMode: null,
      editingPlannedMove: {
        toBuyItemId,
        movedItemId: ownedItemId,
        position: existingMove
          ? { x: existingMove.position.x, z: existingMove.position.z }
          : { x: target.position.x, z: target.position.z },
        rotationDeg: existingMove ? existingMove.rotationDeg : target.rotationDeg,
        elevationMm: existingMove?.elevationMm ?? target.elevationMm,
      },
    });
  },

  removePlannedReplace(toBuyItemId, targetItemId) {
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (v) => ({
        ...v,
        items: v.items.map((it) => {
          if (it.id !== toBuyItemId || !it.plannedChanges) return it;
          const nextReplaces = (it.plannedChanges.replaces ?? []).filter(
            (r) => r.itemId !== targetItemId,
          );
          const nextMoves = it.plannedChanges.moves ?? [];
          if (nextReplaces.length === 0 && nextMoves.length === 0) {
            const { plannedChanges: _pc, ...rest } = it;
            void _pc;
            return rest;
          }
          return {
            ...it,
            plannedChanges: {
              ...(nextReplaces.length > 0 ? { replaces: nextReplaces } : {}),
              ...(nextMoves.length > 0 ? { moves: nextMoves } : {}),
            },
          };
        }),
      })),
    );
  },

  setPlannedReplaceFate(toBuyItemId, targetItemId, fate) {
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (v) => ({
        ...v,
        items: v.items.map((it) => {
          if (it.id !== toBuyItemId || !it.plannedChanges?.replaces) return it;
          return {
            ...it,
            plannedChanges: {
              ...it.plannedChanges,
              replaces: it.plannedChanges.replaces.map((r) =>
                r.itemId === targetItemId ? { ...r, fate } : r,
              ),
            },
          };
        }),
      })),
    );
  },

  startEditingPlannedMove(toBuyItemId, movedItemId) {
    const { project, readOnlyMode } = get();
    if (!project || readOnlyMode) return;
    const variant = getActiveVariant(project);
    const toBuy = variant.items.find((i) => i.id === toBuyItemId);
    const target = variant.items.find((i) => i.id === movedItemId);
    if (!toBuy || !target) return;
    const existing = toBuy.plannedChanges?.moves?.find((m) => m.itemId === movedItemId);
    set({
      plannedChangePickMode: null,
      plannedChangePreviewItemId: null,
      editingPlannedMove: {
        toBuyItemId,
        movedItemId,
        position: existing
          ? { x: existing.position.x, z: existing.position.z }
          : { x: target.position.x, z: target.position.z },
        rotationDeg: existing ? existing.rotationDeg : target.rotationDeg,
        elevationMm: existing?.elevationMm ?? target.elevationMm,
      },
    });
  },

  updateEditingPlannedMove(patch) {
    set((s) => {
      if (!s.editingPlannedMove) return s;
      return {
        editingPlannedMove: {
          ...s.editingPlannedMove,
          ...(patch.position
            ? { position: { x: Math.round(patch.position.x), z: Math.round(patch.position.z) } }
            : {}),
          ...(patch.rotationDeg !== undefined
            ? { rotationDeg: normalizeAngleDeg(patch.rotationDeg) }
            : {}),
          ...(patch.elevationMm !== undefined
            ? { elevationMm: Math.max(0, Math.round(patch.elevationMm)) }
            : {}),
        },
      };
    });
  },

  commitEditingPlannedMove() {
    const { editingPlannedMove } = get();
    if (!editingPlannedMove) return;
    const { toBuyItemId, movedItemId, position, rotationDeg, elevationMm } = editingPlannedMove;
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (v) => ({
        ...v,
        items: v.items.map((it) => {
          if (it.id !== toBuyItemId) return it;
          const prev = it.plannedChanges;
          const nextReplaces = (prev?.replaces ?? []).filter((r) => r.itemId !== movedItemId);
          const filteredMoves = (prev?.moves ?? []).filter((m) => m.itemId !== movedItemId);
          const nextMoves = [
            ...filteredMoves,
            {
              itemId: movedItemId,
              position: { x: Math.round(position.x), z: Math.round(position.z) },
              rotationDeg: normalizeAngleDeg(rotationDeg),
              elevationMm: Math.max(0, Math.round(elevationMm)),
            },
          ];
          return {
            ...it,
            plannedChanges: {
              ...(nextReplaces.length > 0 ? { replaces: nextReplaces } : {}),
              moves: nextMoves,
            },
          };
        }),
      })),
    );
    set({ editingPlannedMove: null });
  },

  cancelEditingPlannedMove() {
    set({ editingPlannedMove: null });
  },

  removePlannedMove(toBuyItemId, targetItemId) {
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (v) => ({
        ...v,
        items: v.items.map((it) => {
          if (it.id !== toBuyItemId || !it.plannedChanges) return it;
          const nextReplaces = it.plannedChanges.replaces ?? [];
          const nextMoves = (it.plannedChanges.moves ?? []).filter(
            (m) => m.itemId !== targetItemId,
          );
          if (nextReplaces.length === 0 && nextMoves.length === 0) {
            const { plannedChanges: _pc, ...rest } = it;
            void _pc;
            return rest;
          }
          return {
            ...it,
            plannedChanges: {
              ...(nextReplaces.length > 0 ? { replaces: nextReplaces } : {}),
              ...(nextMoves.length > 0 ? { moves: nextMoves } : {}),
            },
          };
        }),
      })),
    );
    set((s) =>
      s.editingPlannedMove?.toBuyItemId === toBuyItemId &&
      s.editingPlannedMove?.movedItemId === targetItemId
        ? { editingPlannedMove: null }
        : s,
    );
  },

  setPlannedChangePreview(itemId) {
    if (itemId === null) {
      set({ plannedChangePreviewItemId: null });
      return;
    }
    const { project } = get();
    if (!project) return;
    const item = getActiveVariant(project).items.find((i) => i.id === itemId);
    if (!item || getPlacedItemOwnership(item) !== 'to_buy' || !hasPlannedChanges(item)) {
      set({ plannedChangePreviewItemId: null });
      return;
    }
    set({
      plannedChangePreviewItemId: itemId,
      plannedChangePickMode: null,
      editingPlannedMove: null,
    });
  },

  requestMarkItemOwned(itemId) {
    const { project, readOnlyMode } = get();
    if (!project || readOnlyMode) return;
    const variant = getActiveVariant(project);
    const item = variant.items.find((i) => i.id === itemId);
    if (!item) return;
    const resolved = getPlannedChangesFor(variant, itemId);
    if (resolved.replaces.length > 0 || resolved.moves.length > 0) {
      set({ pendingOwnershipCommitItemId: itemId });
      return;
    }
    get().markPlannedItemOwned(itemId, 'placed');
  },

  confirmApplyPlannedChanges(itemId) {
    const { project, readOnlyMode } = get();
    if (!project || readOnlyMode) return;
    get().mutateProject((p) =>
      updateActiveVariantInProject(p, (variant) => commitPlannedChanges(variant, itemId)),
    );
    set({
      pendingOwnershipCommitItemId: null,
      plannedChangePreviewItemId: null,
      plannedChangePickMode: null,
      editingPlannedMove: null,
    });
    get().pushToast('success', 'Applied planned changes and marked item as Owned.');
  },

  confirmKeepLayoutAsIs(itemId) {
    get().markPlannedItemOwned(itemId, 'placed');
    set({
      pendingOwnershipCommitItemId: null,
      plannedChangePreviewItemId: null,
      plannedChangePickMode: null,
      editingPlannedMove: null,
    });
  },

  cancelOwnershipCommit() {
    set({ pendingOwnershipCommitItemId: null });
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

export function getEffectiveFloorPlacedItems(
  project: Project,
  floorId: string,
  previewItemId: string | null,
): PlacedItem[] {
  const variant = getActiveVariant(project);
  if (previewItemId) {
    return applyPlannedChangesPreview(variant.items, previewItemId).filter(
      (item) => item.floorId === floorId && item.visibleOnPlan !== false,
    );
  }
  return applyVisibleToBuyPlannedChanges(variant.items).filter(
    (item) => item.floorId === floorId && item.visibleOnPlan !== false,
  );
}

export function getWallDirectionUnit(wall: Wall) {
  return wallDirection(wall);
}
