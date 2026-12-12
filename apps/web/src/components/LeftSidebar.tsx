import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  Armchair,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  Crosshair,
  DoorOpen,
  Droplets,
  Eye,
  EyeOff,
  FileUp,
  Hammer,
  Layers,
  Lightbulb,
  Lock,
  Map as MapIcon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Pencil,
  Plus,
  Scissors,
  Search,
  ShoppingBag,
  Sparkles,
  Square,
  SquareStack,
  Trash2,
  Unlock,
  Wind,
  Zap,
} from 'lucide-react';
import {
  CatalogCategorySchema,
  computeFloorElevationsMm,
  detectRooms,
  ensureProjectVariants,
  evaluateFloorClearances,
  formatLength,
  formatPriceCents,
  getActiveVariant,
  getCatalogItemOwnership,
  getFloorPlacedItems,
  getVariantPlanToBuyEntries,
  maxFloorCeilingHeightMm,
  type CatalogCategory,
  type ItemOwnership,
  type MepPointKind,
} from '@house-plan/shared';
import { useEditorStore, type LeftTab } from '../store/useEditorStore';
import { CatalogThumbnail } from './CatalogThumbnail';
import { LengthInput } from './LengthInput';
import { MaterialsTabContent } from './MaterialsTabContent';
import { PlanToBuyPanel } from './PlanToBuyPanel';

function StairIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 20h4v-4h4v-4h4V8h4" />
    </svg>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
  badgeText,
  badgeTone,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  badgeText?: string;
  badgeTone?: 'warning' | 'danger' | 'neutral';
}) {
  const badgeClass =
    badgeTone === 'danger'
      ? 'bg-[#C83232]/12 text-[#C83232] border-[#C83232]/25'
      : badgeTone === 'warning'
        ? 'bg-[#B45309]/12 text-[#B45309] border-[#B45309]/25'
        : 'bg-[#EFECE6] text-[#57534E] border-[#E5E2DC]';

  return (
    <label className="flex cursor-pointer items-center justify-between gap-2 py-1 text-[12px] text-[#57534E] hover:text-[#18181B]">
      <span className="flex items-center gap-1.5 truncate">
        <span>{label}</span>
        {badgeText && (
          <span
            className={`font-mono-num rounded border px-1.5 py-0.2 text-[10px] font-semibold ${badgeClass}`}
          >
            {badgeText}
          </span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-[#1C1917]' : 'bg-[#D4D0C7]'
        }`}
      >
        <span
          className={`inline-block h-3 w-3 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-3.5' : 'translate-x-0.5'
          }`}
        />
      </button>
    </label>
  );
}

const SIDEBAR_TABS: Array<{ id: LeftTab; label: string; icon: typeof Hammer }> = [
  { id: 'build', label: 'Build', icon: Hammer },
  { id: 'catalog', label: 'Catalog', icon: Armchair },
  { id: 'to_buy', label: 'To Buy', icon: ShoppingBag },
  { id: 'materials', label: 'Materials', icon: Palette },
  { id: 'plan', label: 'Plan', icon: MapIcon },
];

export function LeftSidebar() {
  const project = useEditorStore((s) => s.project);
  const leftSidebarOpen = useEditorStore((s) => s.leftSidebarOpen);
  const leftTab = useEditorStore((s) => s.leftTab);
  const activeTool = useEditorStore((s) => s.activeTool);
  const display = useEditorStore((s) => s.display);
  const calibration = useEditorStore((s) => s.calibration);

  const toggleLeftSidebar = useEditorStore((s) => s.toggleLeftSidebar);
  const setLeftTab = useEditorStore((s) => s.setLeftTab);
  const setTool = useEditorStore((s) => s.setTool);
  const setActiveFloor = useEditorStore((s) => s.setActiveFloor);
  const addFloor = useEditorStore((s) => s.addFloor);
  const deleteFloor = useEditorStore((s) => s.deleteFloor);
  const updateActiveFloorMeta = useEditorStore((s) => s.updateActiveFloorMeta);
  const setDisplayOption = useEditorStore((s) => s.setDisplayOption);
  const uploadBlueprintToActiveFloor = useEditorStore((s) => s.uploadBlueprintToActiveFloor);
  const updateBlueprint = useEditorStore((s) => s.updateBlueprint);
  const removeBlueprint = useEditorStore((s) => s.removeBlueprint);
  const startCalibration = useEditorStore((s) => s.startCalibration);
  const cancelCalibration = useEditorStore((s) => s.cancelCalibration);
  const autoTracingWalls = useEditorStore((s) => s.autoTracingWalls);
  const autoTracePreview = useEditorStore((s) => s.autoTracePreview);
  const runAutoTraceWalls = useEditorStore((s) => s.runAutoTraceWalls);
  const applyAutoTraceDraft = useEditorStore((s) => s.applyAutoTraceDraft);
  const clearAutoTracePreview = useEditorStore((s) => s.clearAutoTracePreview);

  const catalogItems = useEditorStore((s) => s.catalogItems);
  const catalogLoading = useEditorStore((s) => s.catalogLoading);
  const placingCatalogItemId = useEditorStore((s) => s.placingCatalogItemId);
  const startPlacingCatalogItem = useEditorStore((s) => s.startPlacingCatalogItem);
  const addCatalogItemToPlan = useEditorStore((s) => s.addCatalogItemToPlan);
  const cancelPlacingCatalogItem = useEditorStore((s) => s.cancelPlacingCatalogItem);
  const openCreateCatalogModal = useEditorStore((s) => s.openCreateCatalogModal);
  const openEnhanceCatalogModal = useEditorStore((s) => s.openEnhanceCatalogModal);
  const deleteCatalogItem = useEditorStore((s) => s.deleteCatalogItem);
  const addStructuralColumn = useEditorStore((s) => s.addStructuralColumn);
  const addDroppedCeiling = useEditorStore((s) => s.addDroppedCeiling);
  const mepPlacementKind = useEditorStore((s) => s.mepPlacementKind);
  const setMepPlacementKind = useEditorStore((s) => s.setMepPlacementKind);
  const leftSidebarWidthPx = useEditorStore((s) => s.leftSidebarWidthPx);
  const setLeftSidebarWidthPx = useEditorStore((s) => s.setLeftSidebarWidthPx);

  const doorPresets = useEditorStore((s) => s.doorPresets);
  const windowPresets = useEditorStore((s) => s.windowPresets);
  const placingDoorPresetId = useEditorStore((s) => s.placingDoorPresetId);
  const placingWindowPresetId = useEditorStore((s) => s.placingWindowPresetId);
  const startPlacingDoorPreset = useEditorStore((s) => s.startPlacingDoorPreset);
  const startPlacingWindowPreset = useEditorStore((s) => s.startPlacingWindowPreset);

  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogScope, setCatalogScope] = useState<'mine' | 'general'>('mine');
  const [catalogOwnershipFilter, setCatalogOwnershipFilter] = useState<'all' | ItemOwnership>('all');
  const [catalogCategory, setCatalogCategory] = useState<'all' | CatalogCategory>('all');
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [mepExpanded, setMepExpanded] = useState(false);
  const [displayExpanded, setDisplayExpanded] = useState(false);
  const categoryMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!categoryMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (categoryMenuRef.current && !categoryMenuRef.current.contains(e.target as Node)) {
        setCategoryMenuOpen(false);
        setCategorySearch('');
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [categoryMenuOpen]);

  const myCatalogCount = useMemo(
    () => catalogItems.filter((item) => !item.isBuiltIn).length,
    [catalogItems],
  );
  const generalCatalogCount = catalogItems.length - myCatalogCount;

  // If user has no custom items yet, switch cleanly to Library so catalog isn't empty on first open
  const effectiveCatalogScope: 'mine' | 'general' =
    catalogScope === 'mine' && myCatalogCount === 0 && generalCatalogCount > 0
      ? 'general'
      : catalogScope;

  const scopedCatalog = useMemo(
    () =>
      catalogItems.filter((item) =>
        effectiveCatalogScope === 'mine' ? !item.isBuiltIn : item.isBuiltIn,
      ),
    [catalogItems, effectiveCatalogScope],
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<CatalogCategory, number>();
    for (const item of scopedCatalog) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    return counts;
  }, [scopedCatalog]);

  const filteredCategoryOptions = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    return CatalogCategorySchema.options.filter((cat) => !q || cat.toLowerCase().includes(q));
  }, [categorySearch]);

  const sortedFloors = useMemo(() => {
    if (!project) return [];
    return [...project.floors].sort((a, b) => b.levelIndex - a.levelIndex);
  }, [project]);

  const elevations = useMemo(
    () => (project ? computeFloorElevationsMm(project.floors) : new Map<string, number>()),
    [project],
  );

  const planToBuyCount = useMemo(() => {
    if (!project) return 0;
    return getVariantPlanToBuyEntries(getActiveVariant(ensureProjectVariants(project))).length;
  }, [project]);

  const filteredCatalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    return scopedCatalog.filter((item) => {
      if (
        effectiveCatalogScope === 'mine' &&
        catalogOwnershipFilter !== 'all' &&
        getCatalogItemOwnership(item) !== catalogOwnershipFilter
      ) {
        return false;
      }
      if (catalogCategory !== 'all' && item.category !== catalogCategory) return false;
      if (!q) return true;
      const hay = `${item.name} ${item.brand ?? ''} ${item.store ?? ''} ${item.tags.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [scopedCatalog, effectiveCatalogScope, catalogOwnershipFilter, catalogQuery, catalogCategory]);

  const activeFloorForBadge =
    project?.floors.find((f) => f.id === project.activeFloorId) ?? project?.floors[0] ?? null;

  const clearanceSummary = useMemo(() => {
    if (!project || !activeFloorForBadge) return { count: 0, hasError: false };
    const items = getFloorPlacedItems(project, activeFloorForBadge.id);
    if (items.length === 0) return { count: 0, hasError: false };
    const issues = evaluateFloorClearances(activeFloorForBadge, items);
    return {
      count: issues.length,
      hasError: issues.some((i) => i.severity === 'error'),
    };
  }, [project, activeFloorForBadge]);

  if (!project) return null;

  if (!leftSidebarOpen) {
    return (
      <div className="absolute top-3 left-3 z-20">
        <button
          type="button"
          onClick={toggleLeftSidebar}
          title="Open Sidebar"
          aria-label="Open Left Sidebar"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2DC] bg-[#FFFFFF]/95 text-[#57534E] shadow-xs hover:text-[#18181B]"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const activeFloor =
    project.floors.find((f) => f.id === project.activeFloorId) ?? project.floors[0]!;
  const bp = activeFloor.blueprint;
  const placingItem = placingCatalogItemId
    ? catalogItems.find((c) => c.id === placingCatalogItemId) ?? null
    : null;
  const activeDoorPreset = placingDoorPresetId
    ? doorPresets.find((d) => d.id === placingDoorPresetId) ?? null
    : null;
  const activeWindowPreset = placingWindowPresetId
    ? windowPresets.find((w) => w.id === placingWindowPresetId) ?? null
    : null;

  return (
    <aside
      style={{ width: `${leftSidebarWidthPx}px` }}
      className="relative z-20 flex h-full shrink-0 flex-col border-r border-[#E5E2DC] bg-[#F7F6F3]"
    >
      {/* Draggable right-edge resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        title="Drag to resize sidebar"
        onMouseDown={(e) => {
          e.preventDefault();
          const startX = e.clientX;
          const startW = leftSidebarWidthPx;
          const onMove = (ev: MouseEvent) => {
            setLeftSidebarWidthPx(startW + (ev.clientX - startX));
          };
          const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        }}
        className="absolute top-0 right-0 z-30 h-full w-1.5 cursor-col-resize bg-transparent transition-colors hover:bg-[#2F5FD0]/35"
      />

      {/* 5 One-Click Workspace Tabs + Collapse Button */}
      <div className="flex items-center gap-1 border-b border-[#E5E2DC] bg-[#FFFFFF] px-2 py-1.5">
        <div className="grid flex-1 grid-cols-5 gap-0.5 rounded-lg bg-[#EFECE6] p-0.5">
          {SIDEBAR_TABS.map(({ id, label, icon: Icon }) => {
            const active = leftTab === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`left-tab-${id}`}
                onClick={() => {
                  setLeftTab(id);
                  if (id === 'catalog' || id === 'to_buy') void useEditorStore.getState().loadCatalog();
                  if (id === 'materials') void useEditorStore.getState().loadMaterials();
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-md py-1 text-[9.5px] font-semibold transition-colors ${
                  active
                    ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                    : 'text-[#57534E] hover:text-[#18181B]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                {id === 'to_buy' && planToBuyCount > 0 && (
                  <span className="font-mono-num absolute top-0.5 right-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#2F5FD0] px-1 text-[8.5px] font-bold text-white">
                    {planToBuyCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={toggleLeftSidebar}
          title="Collapse Sidebar"
          aria-label="Collapse Left Sidebar"
          className="rounded-md p-1.5 text-[#57534E] hover:bg-[#EFECE6] hover:text-[#18181B]"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Active Tab Content */}
      <div className={`flex-1 overflow-y-auto ${leftTab === 'materials' ? '' : 'px-3 py-3'}`}>
        {leftTab === 'materials' ? (
          <MaterialsTabContent />
        ) : leftTab === 'to_buy' ? (
          <PlanToBuyPanel />
        ) : leftTab === 'catalog' ? (
          <div className="space-y-2.5">
            {/* Clean 2-Way Toggle: My Items | Library */}
            <div className="grid grid-cols-2 gap-0.5 rounded-lg bg-[#EFECE6] p-0.5 text-[11.5px]">
              <button
                type="button"
                onClick={() => setCatalogScope('mine')}
                className={`rounded-md py-1 font-semibold transition-colors ${
                  effectiveCatalogScope === 'mine'
                    ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                    : 'text-[#57534E] hover:text-[#18181B]'
                }`}
              >
                My Items ({myCatalogCount})
              </button>
              <button
                type="button"
                onClick={() => setCatalogScope('general')}
                className={`rounded-md py-1 font-semibold transition-colors ${
                  effectiveCatalogScope === 'general'
                    ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                    : 'text-[#57534E] hover:text-[#18181B]'
                }`}
              >
                Library ({generalCatalogCount})
              </button>
            </div>

            {effectiveCatalogScope === 'mine' && (
              <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-[#F7F6F3] p-0.5 text-[10.5px]">
                {(['all', 'owned', 'to_buy'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setCatalogOwnershipFilter(opt)}
                    className={`rounded-md py-1 font-medium transition-colors ${
                      catalogOwnershipFilter === opt
                        ? 'bg-white text-[#18181B] shadow-xs'
                        : 'text-[#57534E] hover:text-[#18181B]'
                    }`}
                  >
                    {opt === 'all' ? 'All' : opt === 'owned' ? 'Owned' : 'To Buy'}
                  </button>
                ))}
              </div>
            )}

            {/* Search Items */}
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#8C877E]" />
              <input
                type="text"
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
                placeholder="Search items…"
                aria-label="Search catalog"
                className="w-full rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] py-1.5 pr-2.5 pl-7 text-[12px] text-[#18181B] placeholder:text-[#8C877E] focus:border-[#2F5FD0] focus:outline-none"
              />
            </div>

            {/* Searchable Category Dropdown */}
            <div ref={categoryMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setCategoryMenuOpen((o) => !o)}
                aria-expanded={categoryMenuOpen}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px] font-medium text-[#18181B] hover:border-[#D4D0C7]"
              >
                <span className="truncate capitalize">
                  {catalogCategory === 'all'
                    ? `All Categories (${scopedCatalog.length})`
                    : `${catalogCategory} (${categoryCounts.get(catalogCategory) ?? 0})`}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#57534E]" />
              </button>

              {categoryMenuOpen && (
                <div
                  className="absolute top-9 right-0 left-0 z-40 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] p-1.5"
                  style={{ boxShadow: 'var(--shadow-modal)' }}
                >
                  <div className="relative mb-1">
                    <Search className="pointer-events-none absolute top-2 left-2 h-3 w-3 text-[#8C877E]" />
                    <input
                      type="text"
                      autoFocus
                      value={categorySearch}
                      onChange={(e) => setCategorySearch(e.target.value)}
                      placeholder="Filter categories…"
                      className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] py-1 pr-2 pl-6 text-[11.5px] text-[#18181B] placeholder:text-[#8C877E] focus:border-[#2F5FD0] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                  <div className="max-h-48 overflow-y-auto py-0.5">
                    {!categorySearch.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setCatalogCategory('all');
                          setCategoryMenuOpen(false);
                          setCategorySearch('');
                        }}
                        className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[11.5px] font-medium ${
                          catalogCategory === 'all'
                            ? 'bg-[#EDF2FA] text-[#2F5FD0]'
                            : 'text-[#18181B] hover:bg-[#F7F6F3]'
                        }`}
                      >
                        <span>All Categories</span>
                        <span className="flex items-center gap-1 font-mono text-[10.5px] text-[#8C877E]">
                          {scopedCatalog.length}
                          {catalogCategory === 'all' && <Check className="h-3 w-3 text-[#2F5FD0]" />}
                        </span>
                      </button>
                    )}
                    {filteredCategoryOptions.map((cat) => {
                      const count = categoryCounts.get(cat) ?? 0;
                      const active = catalogCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            setCatalogCategory(cat);
                            setCategoryMenuOpen(false);
                            setCategorySearch('');
                          }}
                          className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[11.5px] font-medium capitalize ${
                            active
                              ? 'bg-[#EDF2FA] text-[#2F5FD0]'
                              : 'text-[#18181B] hover:bg-[#F7F6F3]'
                          }`}
                        >
                          <span>{cat}</span>
                          <span className="flex items-center gap-1 font-mono text-[10.5px] text-[#8C877E]">
                            {count}
                            {active && <Check className="h-3 w-3 text-[#2F5FD0]" />}
                          </span>
                        </button>
                      );
                    })}
                    {filteredCategoryOptions.length === 0 && (
                      <div className="px-2 py-2 text-center text-[11px] text-[#8C877E]">
                        No matching categories
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => openCreateCatalogModal(null)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1C1917] py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[#2F2A27]"
            >
              <Plus className="h-3.5 w-3.5" />
              Create / Scan Item
            </button>

            {placingItem && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#1E7F5C]/30 bg-[#1E7F5C]/10 px-2.5 py-1.5 text-[11px] text-[#1E7F5C]">
                <span className="truncate font-medium">
                  Placing {placingItem.name} · R Rotate
                </span>
                <button
                  type="button"
                  onClick={cancelPlacingCatalogItem}
                  className="shrink-0 font-semibold underline"
                >
                  Cancel
                </button>
              </div>
            )}

            {catalogLoading ? (
              <div className="py-6 text-center text-[12px] text-[#8C877E]">
                Loading catalog…
              </div>
            ) : filteredCatalog.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#D4D0C7] p-4 text-center text-[12px] text-[#57534E]">
                No catalog items match your search.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                {filteredCatalog.map((item) => {
                  const isPlacing = placingCatalogItemId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`group relative flex flex-col rounded-xl border p-2 transition-all ${
                        isPlacing
                          ? 'border-[#1E7F5C] bg-[#FFFFFF] ring-1 ring-[#1E7F5C]'
                          : 'border-[#E5E2DC] bg-[#FFFFFF] hover:border-[#2F5FD0]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => startPlacingCatalogItem(item.id)}
                        className="flex flex-1 flex-col items-start text-left"
                      >
                        <div className="mb-1.5 flex h-[68px] w-full items-center justify-center rounded-lg border border-[#E5E2DC]/70 bg-[#F7F6F3] p-1 text-[#57534E]">
                          <CatalogThumbnail item={item} alt={item.name} />
                        </div>
                        <span className="line-clamp-1 w-full text-[11.5px] font-semibold text-[#18181B]">
                          {item.name}
                        </span>
                        <span className="font-mono-num mt-0.5 text-[10px] text-[#57534E]">
                          {Math.round(item.widthMm / 10)}×{Math.round(item.depthMm / 10)}×
                          {Math.round(item.heightMm / 10)} cm
                        </span>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {!item.isBuiltIn && (
                            <span
                              className={`rounded px-1.5 py-0.2 text-[9.5px] font-semibold ${
                                getCatalogItemOwnership(item) === 'to_buy'
                                  ? 'bg-[#EDF2FA] text-[#2F5FD0]'
                                  : 'bg-[#E7F5EE] text-[#1E7F5C]'
                              }`}
                            >
                              {getCatalogItemOwnership(item) === 'to_buy' ? 'To Buy' : 'Owned'}
                            </span>
                          )}
                          {item.priceCents !== undefined && (
                            <span className="font-mono-num rounded bg-[#F7F6F3] px-1.5 py-0.2 text-[10px] font-semibold text-[#18181B]">
                              {formatPriceCents(item.priceCents, item.currency)}
                            </span>
                          )}
                        </div>
                      </button>

                      <div className="absolute top-1.5 right-1.5 hidden items-center gap-0.5 rounded bg-[#FFFFFF]/95 p-0.5 shadow-xs group-hover:flex">
                        <button
                          type="button"
                          title="Add to project Plan to Buy (unplaced)"
                          onClick={(e) => {
                            e.stopPropagation();
                            addCatalogItemToPlan(item.id);
                          }}
                          className="rounded p-0.5 text-[#57534E] hover:text-[#2F5FD0]"
                        >
                          <ShoppingBag className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          title="Enhance with AI (prompt / photos)"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEnhanceCatalogModal(item.id);
                          }}
                          className="rounded p-0.5 text-[#57534E] hover:text-[#2F5FD0]"
                        >
                          <Sparkles className="h-3 w-3" />
                        </button>
                        {!item.isBuiltIn && (
                          <>
                            <button
                              type="button"
                              title="Edit catalog item"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCreateCatalogModal(item.id);
                              }}
                              className="rounded p-0.5 text-[#57534E] hover:text-[#2F5FD0]"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title="Delete catalog item"
                              onClick={(e) => {
                                e.stopPropagation();
                                void deleteCatalogItem(item.id);
                              }}
                              className="rounded p-0.5 text-[#57534E] hover:text-[#C83232]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : leftTab === 'build' ? (
          <div className="space-y-4">
            {/* Structure Tools */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                Structure
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'wall', label: 'Wall', keyHint: 'W', icon: PenLine },
                    { id: 'room', label: 'Room', keyHint: 'R', icon: Square },
                    { id: 'stair', label: 'Stair', keyHint: 'S', icon: StairIcon },
                    { id: 'cutout', label: 'Cutout', keyHint: 'C', icon: Scissors },
                  ] as const
                ).map(({ id, label, keyHint, icon: Icon }) => {
                  const active = activeTool === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTool(active ? 'select' : id)}
                      className={`flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 text-[12px] font-medium transition-colors ${
                        active
                          ? 'border-[#1C1917] bg-[#1C1917] text-white shadow-xs'
                          : 'border-[#E5E2DC] bg-[#FFFFFF] text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{label}</span>
                      </span>
                      <span
                        className={`font-mono text-[10px] ${
                          active ? 'text-white/70' : 'text-[#8C877E]'
                        }`}
                      >
                        {keyHint}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  data-testid="add-column-btn"
                  onClick={() => addStructuralColumn()}
                  className="flex items-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-2 text-[12px] font-medium text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0]"
                >
                  <Columns2 className="h-3.5 w-3.5 shrink-0" />
                  <span>+ Pillar</span>
                </button>
                <button
                  type="button"
                  data-testid="add-soffit-btn"
                  onClick={() => addDroppedCeiling()}
                  className="flex items-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-2 text-[12px] font-medium text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0]"
                >
                  <SquareStack className="h-3.5 w-3.5 shrink-0" />
                  <span>+ Soffit</span>
                </button>
              </div>
              {((activeFloor.columns?.length ?? 0) > 0 || (activeFloor.droppedCeilings?.length ?? 0) > 0) && (
                <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums text-[#8C877E]">
                  <span>{activeFloor.columns?.length ?? 0} pillars</span>
                  <span>{activeFloor.droppedCeilings?.length ?? 0} soffits</span>
                </div>
              )}
            </div>

            {/* Doors Section + My Doors Collection */}
            <div className="space-y-2 border-t border-[#E5E2DC] pt-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                  Doors
                </span>
                <span className="font-mono text-[10px] text-[#8C877E]">
                  {doorPresets.length} saved
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (activeTool === 'door' && !placingDoorPresetId) {
                    setTool('select');
                  } else {
                    startPlacingDoorPreset(null);
                  }
                }}
                className={`flex w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 text-[12px] font-medium transition-colors ${
                  activeTool === 'door' && !placingDoorPresetId
                    ? 'border-[#1C1917] bg-[#1C1917] text-white shadow-xs'
                    : 'border-[#E5E2DC] bg-[#FFFFFF] text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <DoorOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>Place Door</span>
                </span>
                <span
                  className={`font-mono text-[10px] ${
                    activeTool === 'door' && !placingDoorPresetId ? 'text-white/70' : 'text-[#8C877E]'
                  }`}
                >
                  D
                </span>
              </button>

              {activeTool === 'door' && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#2F5FD0]/30 bg-[#EDF2FA] px-2.5 py-1.5 text-[11px] text-[#2F5FD0]">
                  <span className="truncate font-medium">
                    Click any wall to place {activeDoorPreset ? activeDoorPreset.name : 'door'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTool('select')}
                    className="shrink-0 font-semibold underline"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {doorPresets.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {doorPresets.map((preset) => {
                    const active = activeTool === 'door' && placingDoorPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          active ? setTool('select') : startPlacingDoorPreset(preset.id)
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                            : 'border-[#E5E2DC] bg-[#FFFFFF] text-[#18181B] hover:border-[#2F5FD0]'
                        }`}
                        title={`Click to place "${preset.name}" on any wall`}
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-full border"
                          style={{
                            backgroundColor: preset.leafColorHex,
                            borderColor: preset.frameColorHex,
                          }}
                        />
                        <span className="max-w-[120px] truncate">{preset.name}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[10.5px] text-[#8C877E]">
                  Save customized doors in the Inspector to reuse them here.
                </p>
              )}
            </div>

            {/* Windows Section + My Windows Collection */}
            <div className="space-y-2 border-t border-[#E5E2DC] pt-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                  Windows
                </span>
                <span className="font-mono text-[10px] text-[#8C877E]">
                  {windowPresets.length} saved
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (activeTool === 'window' && !placingWindowPresetId) {
                    setTool('select');
                  } else {
                    startPlacingWindowPreset(null);
                  }
                }}
                className={`flex w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 text-[12px] font-medium transition-colors ${
                  activeTool === 'window' && !placingWindowPresetId
                    ? 'border-[#1C1917] bg-[#1C1917] text-white shadow-xs'
                    : 'border-[#E5E2DC] bg-[#FFFFFF] text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <AppWindow className="h-3.5 w-3.5 shrink-0" />
                  <span>Place Window</span>
                </span>
                <span
                  className={`font-mono text-[10px] ${
                    activeTool === 'window' && !placingWindowPresetId ? 'text-white/70' : 'text-[#8C877E]'
                  }`}
                >
                  N
                </span>
              </button>

              {activeTool === 'window' && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#2F5FD0]/30 bg-[#EDF2FA] px-2.5 py-1.5 text-[11px] text-[#2F5FD0]">
                  <span className="truncate font-medium">
                    Click any wall to place {activeWindowPreset ? activeWindowPreset.name : 'window'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTool('select')}
                    className="shrink-0 font-semibold underline"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {windowPresets.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {windowPresets.map((preset) => {
                    const active = activeTool === 'window' && placingWindowPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          active ? setTool('select') : startPlacingWindowPreset(preset.id)
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                            : 'border-[#E5E2DC] bg-[#FFFFFF] text-[#18181B] hover:border-[#2F5FD0]'
                        }`}
                        title={`Click to place "${preset.name}" on any wall`}
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-sm border-2"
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
                        <span className="max-w-[120px] truncate">{preset.name}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[10.5px] text-[#8C877E]">
                  Save customized windows in the Inspector to reuse them here.
                </p>
              )}
            </div>

            {/* Technical / MEP Nodes (Collapsible, tucked at the bottom) */}
            <div className="border-t border-[#E5E2DC] pt-3">
              <button
                type="button"
                onClick={() => setMepExpanded((v) => !v)}
                className="flex w-full items-center justify-between text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase hover:text-[#18181B]"
              >
                <span className="flex items-center gap-1.5">
                  <Zap className="h-3 w-3 text-[#2F5FD0]" />
                  <span>MEP / Technical ({activeFloor.mepPoints?.length ?? 0})</span>
                </span>
                {mepExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {(mepExpanded || display.showMepLayer || mepPlacementKind) && (
                <div className="mt-2 space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['outlet', 'Outlet', Zap],
                        ['switch', 'Switch', Zap],
                        ['ceiling_light', 'Ceiling Lt', Lightbulb],
                        ['ac_indoor', 'Split AC', Wind],
                        ['water_supply', 'Water', Droplets],
                        ['drain', 'Drain', Droplets],
                      ] as Array<[MepPointKind, string, typeof Zap]>
                    ).map(([kind, label, Icon]) => {
                      const active = mepPlacementKind === kind;
                      return (
                        <button
                          key={kind}
                          type="button"
                          data-testid={`mep-palette-${kind}`}
                          onClick={() => {
                            if (!active && !display.showMepLayer) {
                              setDisplayOption('showMepLayer', true);
                            }
                            setMepPlacementKind(active ? null : kind);
                          }}
                          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                            active
                              ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                              : 'border-[#E5E2DC] bg-[#FFFFFF] text-[#18181B] hover:border-[#D4D0C7]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {mepPlacementKind && (
                    <p className="text-[10.5px] text-[#2F5FD0]">
                      Click any wall or floor to place{' '}
                      <strong>{mepPlacementKind.replace('_', ' ')}</strong> (Esc to cancel).
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Plan Tab: Floors + Blueprint Underlay combined */
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                Floors
              </span>
              <button
                type="button"
                onClick={addFloor}
                className="inline-flex items-center gap-1 rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-2 py-0.5 text-[11.5px] font-medium text-[#18181B] hover:border-[#D4D0C7] hover:bg-[#EFECE6]"
              >
                <Plus className="h-3 w-3" />
                Add Floor
              </button>
            </div>

            <div className="space-y-1.5">
              {sortedFloors.map((floor) => {
                const isActive = floor.id === activeFloor.id;
                const elevMm = elevations.get(floor.id) ?? 0;
                const roomCount = detectRooms(floor.walls, floor.roomOverrides).length;
                return (
                  <div
                    key={floor.id}
                    className={`rounded-lg border transition-all ${
                      isActive
                        ? 'border-[#1C1917] bg-[#FFFFFF] shadow-xs'
                        : 'border-[#E5E2DC] bg-[#FFFFFF]/65 hover:border-[#D4D0C7] hover:bg-[#FFFFFF]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveFloor(floor.id)}
                      className="flex w-full items-center justify-between px-3 py-2 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-mono-num rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${
                            isActive
                              ? 'bg-[#1C1917] text-white'
                              : 'bg-[#EFECE6] text-[#57534E]'
                          }`}
                        >
                          L{floor.levelIndex}
                        </span>
                        <div>
                          <div className="text-[12.5px] font-semibold text-[#18181B]">
                            {floor.name}
                          </div>
                          <div className="font-mono-num text-[11px] text-[#57534E]">
                            {elevMm === 0 ? '0 cm' : `+${formatLength(elevMm, project.unitSystem)}`} ·{' '}
                            {roomCount} {roomCount === 1 ? 'room' : 'rooms'}
                          </div>
                        </div>
                      </div>
                      {isActive && <Layers className="h-3.5 w-3.5 text-[#1C1917]" />}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Active Floor Story Settings */}
            <div className="space-y-2.5 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                  Active Story
                </span>
                {project.floors.length > 1 && (
                  <button
                    type="button"
                    onClick={() => deleteFloor(activeFloor.id)}
                    title="Delete Floor"
                    aria-label="Delete Active Floor"
                    className="rounded p-1 text-[#8C877E] hover:bg-[#EFECE6] hover:text-[#C83232]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <input
                type="text"
                aria-label="Floor Name"
                value={activeFloor.name}
                onChange={(e) => updateActiveFloorMeta({ name: e.target.value })}
                className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-[12.5px] font-medium text-[#18181B] focus:border-[#2F5FD0] focus:bg-[#FFFFFF]"
              />

              <LengthInput
                label="Ceiling"
                valueMm={activeFloor.ceilingHeightMm}
                unitSystem={project.unitSystem}
                minMm={1800}
                maxMm={6000}
                stepMm={50}
                onChangeMm={(mm) => updateActiveFloorMeta({ ceilingHeightMm: mm })}
              />

              <LengthInput
                label="Slab"
                valueMm={activeFloor.slabThicknessMm}
                unitSystem={project.unitSystem}
                minMm={50}
                maxMm={600}
                stepMm={10}
                onChangeMm={(mm) => updateActiveFloorMeta({ slabThicknessMm: mm })}
              />
            </div>

            {/* Blueprint Underlay Section */}
            <div className="space-y-3 border-t border-[#E5E2DC] pt-3.5">
              <div className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                Blueprint Underlay ({activeFloor.name})
              </div>

              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3 py-2 text-[12.5px] font-medium text-[#18181B] transition-colors hover:border-[#D4D0C7] hover:bg-[#EFECE6]">
                <FileUp className="h-3.5 w-3.5" />
                <span>{bp ? 'Replace Blueprint' : 'Upload PNG / JPG / PDF'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadBlueprintToActiveFloor(file);
                    e.target.value = '';
                  }}
                />
              </label>

              <button
                type="button"
                onClick={() => useEditorStore.getState().setPhoneSyncOpen(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#2F5FD0] transition-colors hover:border-[#2F5FD0] hover:bg-[#EDF2FA]/40"
              >
                Send Sketch / Photo from Phone (QR)
              </button>

              {bp ? (
                <div className="space-y-3 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] p-3">
                  <div className="overflow-hidden rounded-md border border-[#E5E2DC] bg-[#FAF9F6]">
                    <img
                      src={bp.url}
                      alt={bp.originalFileName}
                      className="h-24 w-full object-contain"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[12px] font-medium text-[#18181B]">
                      {bp.originalFileName}
                    </span>
                    <span className="font-mono-num shrink-0 text-[10.5px] text-[#8C877E]">
                      {bp.imageWidthPx}×{bp.imageHeightPx}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 rounded-md bg-[#1E7F5C]/10 px-2 py-1 text-[11px] font-medium text-[#1E7F5C]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="font-mono-num">Scale: {bp.mmPerPixel.toFixed(2)} mm/px</span>
                  </div>

                  {calibration.active ? (
                    <button
                      type="button"
                      onClick={cancelCalibration}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#C83232]/40 bg-[#C83232]/10 py-1.5 text-[12px] font-semibold text-[#C83232]"
                    >
                      Cancel Calibration
                    </button>
                  ) : (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={startCalibration}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1E7F5C] py-1.5 text-[12.5px] font-medium text-white transition-colors hover:opacity-90"
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        Calibrate Scale (2-Pt)
                      </button>
                      <button
                        type="button"
                        disabled={autoTracingWalls}
                        onClick={() => void runAutoTraceWalls()}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] py-1.5 text-[12px] font-medium text-[#18181B] transition-colors hover:border-[#2F5FD0] hover:bg-[#FFFFFF] disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#2F5FD0]" />
                        {autoTracingWalls ? 'Tracing Walls…' : 'Auto-Trace Draft Walls (AI)'}
                      </button>
                    </div>
                  )}

                  {autoTracePreview && (
                    <div className="space-y-2 rounded-lg border border-[#1E7F5C]/40 bg-[#1E7F5C]/8 p-2.5 text-[11.5px]">
                      <div className="font-semibold text-[#18181B]">
                        {autoTracePreview.draft.walls.length} walls ·{' '}
                        {autoTracePreview.draft.openings.length} openings ·{' '}
                        {autoTracePreview.draft.roomOverrides.length} rooms detected
                      </div>
                      <p className="text-[11px] leading-snug text-[#57534E]">
                        {autoTracePreview.proposal.summary}
                      </p>
                      <div className="grid grid-cols-3 gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => applyAutoTraceDraft('merge')}
                          className="rounded bg-[#1C1917] py-1 text-[11px] font-medium text-white hover:bg-[#2F2A27]"
                        >
                          Add Walls
                        </button>
                        <button
                          type="button"
                          onClick={() => applyAutoTraceDraft('replace')}
                          className="rounded border border-[#E5E2DC] bg-[#FFFFFF] py-1 text-[11px] font-medium text-[#18181B] hover:border-[#2F5FD0]"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={clearAutoTracePreview}
                          className="rounded border border-[#E5E2DC] bg-[#FFFFFF] py-1 text-[11px] font-medium text-[#57534E] hover:text-[#C83232]"
                        >
                          Discard
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 border-t border-[#E5E2DC] pt-2.5">
                    <div className="flex items-center justify-between text-[12px] text-[#57534E]">
                      <span>Opacity</span>
                      <span className="font-mono-num text-[11.5px] text-[#18181B]">
                        {Math.round(bp.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={bp.opacity}
                      onChange={(e) => updateBlueprint({ opacity: Number(e.target.value) })}
                      className="w-full accent-[#1C1917]"
                    />

                    <LengthInput
                      label="Offset X"
                      valueMm={bp.offsetXMm}
                      unitSystem={project.unitSystem}
                      minMm={-50_000}
                      maxMm={50_000}
                      stepMm={50}
                      disabled={bp.locked}
                      onChangeMm={(mm) => updateBlueprint({ offsetXMm: mm })}
                    />

                    <LengthInput
                      label="Offset Z"
                      valueMm={bp.offsetZMm}
                      unitSystem={project.unitSystem}
                      minMm={-50_000}
                      maxMm={50_000}
                      stepMm={50}
                      disabled={bp.locked}
                      onChangeMm={(mm) => updateBlueprint({ offsetZMm: mm })}
                    />

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[#57534E]">Rotation (°)</span>
                      <input
                        type="number"
                        step="0.5"
                        disabled={bp.locked}
                        value={Number(bp.rotationDeg.toFixed(1))}
                        onChange={(e) => updateBlueprint({ rotationDeg: Number(e.target.value) || 0 })}
                        className="font-mono-num w-[112px] rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-right text-[12.5px] font-medium text-[#18181B]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#E5E2DC] pt-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateBlueprint({ visible: !bp.visible })}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11.5px] font-medium text-[#57534E] hover:bg-[#F7F6F3]"
                      >
                        {bp.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        {bp.visible ? 'Visible' : 'Hidden'}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateBlueprint({ locked: !bp.locked })}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11.5px] font-medium text-[#57534E] hover:bg-[#F7F6F3]"
                      >
                        {bp.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                        {bp.locked ? 'Locked' : 'Lock'}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={removeBlueprint}
                      title="Remove Blueprint"
                      className="rounded p-1 text-[#8C877E] hover:bg-[#EFECE6] hover:text-[#C83232]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-[#D4D0C7] bg-[#FFFFFF]/50 p-3 text-[12px] leading-relaxed text-[#57534E]">
                  Upload a scanned floor plan image or PDF to calibrate to real-world dimensions and trace walls in 2D Plan view.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Display Settings Footer (collapsed by default to reclaim ~240px height) */}
      <div className="border-t border-[#E5E2DC] bg-[#FFFFFF] px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDisplayExpanded((v) => !v)}
            className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase hover:text-[#18181B]"
          >
            <span>Display</span>
            {clearanceSummary.count > 0 && !displayExpanded && (
              <span
                className={`font-mono-num rounded border px-1 py-0 text-[9.5px] font-semibold ${
                  clearanceSummary.hasError
                    ? 'border-[#C83232]/25 bg-[#C83232]/12 text-[#C83232]'
                    : 'border-[#B45309]/25 bg-[#B45309]/12 text-[#B45309]'
                }`}
              >
                {clearanceSummary.count}
              </span>
            )}
            {displayExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
          </button>

          {/* Always-handy quick 3D Walls mode toggle */}
          <div
            className="grid grid-cols-3 gap-0.5 rounded-md bg-[#EFECE6] p-0.5"
            title="3D foreground walls: Solid, Fade, or Cutaway"
          >
            {(
              [
                ['solid', 'Solid'],
                ['fade', 'Fade'],
                ['cut', 'Cut'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                data-testid={`wall-visibility-${mode}`}
                onClick={() => setDisplayOption('wallVisibility', mode)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                  display.wallVisibility === mode
                    ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                    : 'text-[#57534E] hover:text-[#18181B]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Ceilings visibility + horizontal section ("peel") height */}
        <div className="mt-1.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-medium text-[#57534E]" title="Shortcut: E">
              Ceilings
            </span>
            <div className="grid grid-cols-3 gap-0.5 rounded-md bg-[#EFECE6] p-0.5">
              {(
                [
                  ['auto', 'Auto'],
                  ['on', 'On'],
                  ['off', 'Off'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`ceiling-visibility-${mode}`}
                  title={mode === 'auto' ? 'Visible in Walk mode only' : undefined}
                  onClick={() => setDisplayOption('ceilingVisibility', mode)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                    display.ceilingVisibility === mode
                      ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                      : 'text-[#57534E] hover:text-[#18181B]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {(() => {
            const maxSectionMm = maxFloorCeilingHeightMm(activeFloor) + activeFloor.slabThicknessMm;
            const sectionMm = display.sectionHeightMm;
            return (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-medium text-[#57534E]" title="Shortcut: P">
                    Section
                  </span>
                  <div className="grid grid-cols-3 gap-0.5 rounded-md bg-[#EFECE6] p-0.5">
                    {(
                      [
                        [1200, 'Plan'],
                        [2000, 'Furn.'],
                        [null, 'Full'],
                      ] as const
                    ).map(([mm, label]) => (
                      <button
                        key={label}
                        type="button"
                        data-testid={`section-preset-${label}`}
                        title={
                          mm === 1200
                            ? 'Plan cut at 120 cm'
                            : mm === 2000
                              ? 'Cut above furniture at 200 cm'
                              : 'Whole house (no cut)'
                        }
                        onClick={() => setDisplayOption('sectionHeightMm', mm)}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                          sectionMm === mm
                            ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                            : 'text-[#57534E] hover:text-[#18181B]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={maxSectionMm}
                    step={50}
                    aria-label="Section height"
                    value={sectionMm ?? maxSectionMm}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setDisplayOption('sectionHeightMm', v >= maxSectionMm ? null : Math.max(50, v));
                    }}
                    className="h-1.5 flex-1 cursor-pointer accent-[#2F5FD0]"
                  />
                  <span className="font-mono-num w-[46px] text-right text-[10px] text-[#57534E]">
                    {sectionMm === null ? 'Full' : `${Math.round(sectionMm / 10)} cm`}
                  </span>
                </div>
              </div>
            );
          })()}
        </div>

        {displayExpanded && (
          <div className="mt-2 space-y-0.5 border-t border-[#E5E2DC] pt-2">
            <ToggleRow
              label="Clearance Alerts"
              checked={display.showClearances}
              onChange={(v) => setDisplayOption('showClearances', v)}
              badgeText={
                clearanceSummary.count > 0
                  ? `${clearanceSummary.count} ${clearanceSummary.count === 1 ? 'warn' : 'warns'}`
                  : undefined
              }
              badgeTone={clearanceSummary.hasError ? 'danger' : 'warning'}
            />
            <ToggleRow
              label="Ghost Floor Below"
              checked={display.ghostFloorBelow}
              onChange={(v) => setDisplayOption('ghostFloorBelow', v)}
            />
            <ToggleRow
              label="Door Swings"
              checked={display.showDoorSwings}
              onChange={(v) => setDisplayOption('showDoorSwings', v)}
            />
            <ToggleRow
              label="Room Labels"
              checked={display.showRoomAreas}
              onChange={(v) => setDisplayOption('showRoomAreas', v)}
            />
            <ToggleRow
              label="Grid"
              checked={display.showGrid}
              onChange={(v) => setDisplayOption('showGrid', v)}
            />
            <ToggleRow
              label="Grid Snap"
              checked={display.gridSnapEnabled}
              onChange={(v) => setDisplayOption('gridSnapEnabled', v)}
            />
            {display.gridSnapEnabled && (
              <div
                className="mt-1 ml-1 border-l-2 border-[#E5E2DC] pl-2.5"
                title="Rounds drawn walls and placed/moved furniture to this increment when Grid Snap is on (hold Shift for free move)"
              >
                <div className="mb-1 flex items-center justify-between text-[10.5px] font-medium text-[#57534E]">
                  <span>Snap Step</span>
                  <span className="text-[10px] text-[#8C877E]">Shift = Free</span>
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-md bg-[#EFECE6] p-0.5">
                  {[
                    { mm: 50, label: '5 cm' },
                    { mm: 100, label: '10 cm' },
                    { mm: 250, label: '25 cm' },
                  ].map((step) => (
                    <button
                      key={step.mm}
                      type="button"
                      title={`Snap increment: ${step.label} (hold Shift for free move)`}
                      onClick={() => setDisplayOption('gridStepMm', step.mm)}
                      className={`font-mono-num rounded py-0.5 text-[11px] font-medium transition-colors ${
                        display.gridStepMm === step.mm
                          ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                          : 'text-[#57534E] hover:text-[#18181B]'
                      }`}
                    >
                      {step.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
