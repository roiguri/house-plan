import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  FolderPlus,
  Layers,
  MapPin,
  MapPinOff,
  MoreHorizontal,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  PLANNED_REPLACE_FATE_LABELS,
  describePlannedMoveDelta,
  ensureProjectVariants,
  formatLength,
  formatPriceCents,
  getActiveVariant,
  getCatalogItemOwnership,
  getPlannedChangesFor,
  getVariantPlanToBuyEntries,
  type CurrencyCode,
  type VariantPlanEntry,
} from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';
import { CatalogThumbnail } from '../CatalogThumbnail';
import { MobileBottomSheet, type MobileSheetDetent } from './MobileBottomSheet';

interface MobileToBuySheetProps {
  open: boolean;
  onClose: () => void;
  detent: MobileSheetDetent;
  onDetentChange: (next: MobileSheetDetent) => void;
  onStartPlace: () => void;
}

interface EntryGroup {
  key: string;
  label: string;
  groupName: string | null;
  entries: VariantPlanEntry[];
  placedCount: number;
  visibleCount: number;
  subtotalCents: number;
  currency: CurrencyCode;
}

export function MobileToBuySheet({
  open,
  onClose,
  detent,
  onDetentChange,
  onStartPlace,
}: MobileToBuySheetProps) {
  const project = useEditorStore((s) => s.project);
  const catalogItems = useEditorStore((s) => s.catalogItems);
  const readOnlyMode = useEditorStore((s) => s.readOnlyMode);
  const addCatalogItemToPlan = useEditorStore((s) => s.addCatalogItemToPlan);
  const startPlacingPlannedItem = useEditorStore((s) => s.startPlacingPlannedItem);
  const unplacePlannedItem = useEditorStore((s) => s.unplacePlannedItem);
  const deletePlannedItem = useEditorStore((s) => s.deletePlannedItem);
  const updatePlannedItem = useEditorStore((s) => s.updatePlannedItem);
  const updatePlacedItem = useEditorStore((s) => s.updatePlacedItem);
  const markPlannedItemOwned = useEditorStore((s) => s.markPlannedItemOwned);
  const requestMarkItemOwned = useEditorStore((s) => s.requestMarkItemOwned);
  const setSelection = useEditorStore((s) => s.setSelection);
  const setActiveFloor = useEditorStore((s) => s.setActiveFloor);
  const togglePlanItemVisibility = useEditorStore((s) => s.togglePlanItemVisibility);
  const soloPlanItem = useEditorStore((s) => s.soloPlanItem);
  const setAllPlanItemsVisibility = useEditorStore((s) => s.setAllPlanItemsVisibility);
  const setPlanGroupVisibility = useEditorStore((s) => s.setPlanGroupVisibility);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupDraft, setGroupDraft] = useState('');
  const [addingOpen, setAddingOpen] = useState(false);
  const [addQuery, setAddQuery] = useState('');

  useEffect(() => {
    if (!open) {
      setExpandedId(null);
      setEditingGroupId(null);
      setAddingOpen(false);
    }
  }, [open]);

  const normalized = useMemo(
    () => (project ? ensureProjectVariants(project) : null),
    [project],
  );
  const activeVariant = useMemo(
    () => (normalized ? getActiveVariant(normalized) : null),
    [normalized],
  );
  const entries = useMemo(
    () => (activeVariant ? getVariantPlanToBuyEntries(activeVariant) : []),
    [activeVariant],
  );

  const plannedChangesById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getPlannedChangesFor>>();
    if (!activeVariant) return map;
    for (const entry of entries) {
      if (entry.kind !== 'placed') continue;
      const resolved = getPlannedChangesFor(activeVariant, entry.id);
      if (resolved.replaces.length > 0 || resolved.moves.length > 0) {
        map.set(entry.id, resolved);
      }
    }
    return map;
  }, [activeVariant, entries]);

  const whenItArrives = useMemo(() => {
    const list: Array<{
      entry: VariantPlanEntry;
      changes: ReturnType<typeof getPlannedChangesFor>;
    }> = [];
    for (const entry of entries) {
      if (entry.kind !== 'placed') continue;
      const changes = plannedChangesById.get(entry.id);
      if (changes && (changes.replaces.length > 0 || changes.moves.length > 0)) {
        list.push({ entry, changes });
      }
    }
    return list;
  }, [entries, plannedChangesById]);

  const selectPlacedEntry = (entry: VariantPlanEntry) => {
    if (entry.kind !== 'placed' || !entry.floorId) return;
    if (!entry.visibleOnPlan) {
      togglePlanItemVisibility(entry.id);
    }
    if (normalized && entry.floorId !== normalized.activeFloorId) {
      setActiveFloor(entry.floorId);
    }
    setSelection({ kind: 'item', id: entry.id });
    onClose();
  };

  const existingGroups = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (e.planGroup?.trim()) set.add(e.planGroup.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const groups = useMemo<EntryGroup[]>(() => {
    const byKey = new Map<string, EntryGroup>();
    for (const entry of entries) {
      const groupName = entry.planGroup?.trim() || null;
      const key = groupName ?? '__ungrouped__';
      let bucket = byKey.get(key);
      if (!bucket) {
        bucket = {
          key,
          label: groupName ?? 'Ungrouped',
          groupName,
          entries: [],
          placedCount: 0,
          visibleCount: 0,
          subtotalCents: 0,
          currency: entry.currency,
        };
        byKey.set(key, bucket);
      }
      bucket.entries.push(entry);
      if (entry.kind === 'placed') {
        bucket.placedCount += 1;
        if (entry.visibleOnPlan) bucket.visibleCount += 1;
      }
      if (entry.priceCents !== undefined) {
        bucket.subtotalCents += entry.priceCents;
      }
    }
    return Array.from(byKey.values()).sort((a, b) => {
      if (a.groupName === null) return 1;
      if (b.groupName === null) return -1;
      return a.label.localeCompare(b.label);
    });
  }, [entries]);

  const totals = useMemo(() => {
    let totalCents = 0;
    let placedCount = 0;
    let visibleCount = 0;
    let currency: CurrencyCode = 'EUR';
    for (const e of entries) {
      currency = e.currency;
      if (e.priceCents !== undefined) totalCents += e.priceCents;
      if (e.kind === 'placed') {
        placedCount += 1;
        if (e.visibleOnPlan) visibleCount += 1;
      }
    }
    return { totalCents, placedCount, visibleCount, currency };
  }, [entries]);

  const addResults = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    return catalogItems
      .filter((item) => {
        if (!q) return getCatalogItemOwnership(item) === 'to_buy' || !item.isBuiltIn;
        return (
          item.name.toLowerCase().includes(q) ||
          (item.store ?? '').toLowerCase().includes(q) ||
          (item.brand ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, 14);
  }, [catalogItems, addQuery]);

  if (!open || !normalized || !activeVariant) return null;

  const allShown = totals.placedCount > 0 && totals.visibleCount === totals.placedCount;
  const namedGroups = groups.filter((g) => g.groupName !== null && g.placedCount > 0);

  const commitGroup = (entry: VariantPlanEntry) => {
    const nextGroup = groupDraft.trim() || null;
    if (entry.kind === 'placed') {
      updatePlacedItem(entry.id, { planGroup: nextGroup });
    } else {
      updatePlannedItem(entry.id, { planGroup: nextGroup });
    }
    setEditingGroupId(null);
    setGroupDraft('');
  };

  return (
    <MobileBottomSheet
      open={open}
      onClose={onClose}
      detent={detent}
      onDetentChange={onDetentChange}
      peekMaxHeight="196px"
      expandedMaxHeight="58vh"
      testId="mobile-to-buy-sheet"
      header={
        <div className="flex w-full items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="text-[13.5px] font-semibold text-[#18181B]">Plan to Buy</span>
              {totals.totalCents > 0 && (
                <span className="font-mono-num text-[12.5px] font-semibold text-[#2F5FD0]">
                  {formatPriceCents(totals.totalCents, totals.currency)}
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {totals.placedCount > 0 && (
              <button
                type="button"
                onClick={() => setAllPlanItemsVisibility(!allShown)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  allShown
                    ? 'bg-[#EDF2FA] text-[#2F5FD0]'
                    : 'bg-[#F7F6F3] text-[#57534E]'
                }`}
              >
                {allShown ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                <span>{allShown ? 'Hide All' : 'Show All'}</span>
              </button>
            )}
            {!readOnlyMode && (
              <button
                type="button"
                aria-label="Add item to Plan to Buy"
                onClick={() => {
                  const next = !addingOpen;
                  setAddingOpen(next);
                  if (next && detent === 'peek') onDetentChange('expanded');
                }}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                  addingOpen ? 'bg-[#2F5FD0] text-white' : 'bg-[#1C1917] text-white'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close plan to buy sheet"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F7F6F3] text-[#57534E]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      }
    >
      <datalist id="mobile-plan-groups">
        {existingGroups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>

      {/* PEEK MODE: Compact visual thumbnail card strip (~78% of room stays visible!) */}
      {detent === 'peek' ? (
        <div
          data-testid="mobile-to-buy-peek-strip"
          className="space-y-1.5 px-3 py-2 pb-3"
        >
          {entries.length === 0 ? (
            <div className="flex w-full items-center justify-between py-1 text-[12px] text-[#8C8881]">
              <span>No planned items yet.</span>
              <button
                type="button"
                onClick={() => onDetentChange('expanded')}
                className="font-semibold text-[#2F5FD0]"
              >
                Expand
              </button>
            </div>
          ) : (
            <>
              {namedGroups.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {namedGroups.map((group) => {
                    const anyVis = group.visibleCount > 0;
                    return (
                      <button
                        key={`grp-${group.key}`}
                        type="button"
                        onClick={() => setPlanGroupVisibility(group.groupName, !anyVis)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold transition-colors active:scale-95 ${
                          anyVis
                            ? 'border-[#2F5FD0]/40 bg-[#EDF2FA] text-[#2F5FD0]'
                            : 'border-[#E5E2DC] bg-white/90 text-[#8C8881]'
                        }`}
                      >
                        <Layers className="h-2.5 w-2.5" />
                        <span>{group.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex items-stretch gap-2 overflow-x-auto pb-0.5">
                {entries.map((entry) => {
                  const isPlaced = entry.kind === 'placed';
                  const isVisible = entry.visibleOnPlan;
                  const catalogMatch = catalogItems.find((c) => c.id === entry.catalogItemId);

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        if (isPlaced) {
                          togglePlanItemVisibility(entry.id);
                        } else {
                          startPlacingPlannedItem(entry.id);
                          onClose();
                          onStartPlace();
                        }
                      }}
                      className={`relative flex w-[92px] shrink-0 flex-col rounded-xl border p-1.5 text-left transition-all active:scale-95 ${
                        !isPlaced
                          ? 'border-[#F59E0B]/45 bg-[#FFFBEB]/95'
                          : isVisible
                            ? 'border-[#2F5FD0] bg-white shadow-xs ring-1 ring-[#2F5FD0]/25'
                            : 'border-[#E5E2DC] bg-[#F7F6F3]/85 opacity-75'
                      }`}
                    >
                      {/* Thumbnail with status corner badge */}
                      <div className="relative flex h-11 w-full items-center justify-center overflow-hidden rounded-lg bg-[#F7F6F3]">
                        {catalogMatch ? (
                          <CatalogThumbnail
                            item={catalogMatch}
                            alt={entry.name}
                            className={`h-11 w-14 ${isPlaced && !isVisible ? 'opacity-50 grayscale' : ''}`}
                          />
                        ) : (
                          <ShoppingBag className="h-4 w-4 text-[#A8A29E]" />
                        )}
                        <span
                          className={`absolute top-0.5 right-0.5 flex h-4.5 w-4.5 items-center justify-center rounded-full shadow-xs ${
                            !isPlaced
                              ? 'bg-[#D97706] text-white'
                              : isVisible
                                ? 'bg-[#2F5FD0] text-white'
                                : 'bg-white/95 text-[#8C8881]'
                          }`}
                        >
                          {!isPlaced ? (
                            <MapPin className="h-2.5 w-2.5" />
                          ) : isVisible ? (
                            <Eye className="h-2.5 w-2.5" />
                          ) : (
                            <EyeOff className="h-2.5 w-2.5" />
                          )}
                        </span>
                      </div>

                      <div className="mt-1 truncate text-[10.5px] font-semibold text-[#18181B]">
                        {entry.name}
                      </div>
                      <div className="font-mono-num truncate text-[9.5px] text-[#57534E]">
                        {!isPlaced
                          ? 'Tap to place'
                          : entry.priceCents !== undefined
                            ? formatPriceCents(entry.priceCents, entry.currency)
                            : isVisible
                              ? 'Shown'
                              : 'Hidden'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          {/* Inline Add Picker */}
          {addingOpen && !readOnlyMode && (
            <div className="shrink-0 border-b border-[#EFECE6] bg-[#FAF9F6]/90 px-4 py-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#8C877E]" />
                <input
                  type="text"
                  value={addQuery}
                  onChange={(e) => setAddQuery(e.target.value)}
                  placeholder="Search catalog to add…"
                  className="w-full rounded-xl border border-[#E5E2DC] bg-white py-2 pr-3 pl-8 text-[12.5px] text-[#18181B] outline-none focus:border-[#2F5FD0]"
                />
              </div>
              <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
                {addResults.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      addCatalogItemToPlan(cat.id);
                      setAddingOpen(false);
                      setAddQuery('');
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-left active:bg-[#EDF2FA]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium text-[#18181B]">
                        {cat.name}
                      </div>
                      <div className="font-mono-num text-[10.5px] text-[#8C8881]">
                        {formatLength(cat.widthMm, normalized.unitSystem)} ×{' '}
                        {formatLength(cat.depthMm, normalized.unitSystem)}
                        {cat.priceCents !== undefined
                          ? ` · ${formatPriceCents(cat.priceCents, cat.currency)}`
                          : ''}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#EDF2FA] px-2.5 py-1 text-[11px] font-semibold text-[#2F5FD0]">
                      Add
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* EXPANDED MODE: Clean Vertical Grouped List */}
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 pb-6">
            {entries.length === 0 ? (
              <div className="flex flex-col items-center py-6 text-center">
                <ShoppingBag className="mb-2 h-7 w-7 text-[#A8A29E]" />
                <div className="text-[13px] font-semibold text-[#57534E]">No planned items yet</div>
                <p className="mt-1 max-w-[240px] text-[11.5px] text-[#8C8881]">
                  Tap + to add items you plan to buy, then place or toggle them on your floor plan.
                </p>
              </div>
            ) : (
              groups.map((group) => {
                const anyVisible = group.visibleCount > 0;
                const showGroupHeader = groups.length > 1 || group.groupName !== null;

                return (
                  <div key={group.key} className="space-y-1.5">
                    {showGroupHeader && (
                      <div className="flex items-center justify-between px-1">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-[11.5px] font-semibold tracking-wide text-[#57534E] uppercase">
                            {group.label}
                          </span>
                          {group.subtotalCents > 0 && (
                            <span className="font-mono-num text-[11px] text-[#8C8881]">
                              {formatPriceCents(group.subtotalCents, group.currency)}
                            </span>
                          )}
                        </div>
                        {group.placedCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setPlanGroupVisibility(group.groupName, !anyVisible)}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              anyVisible
                                ? 'bg-[#EDF2FA] text-[#2F5FD0]'
                                : 'bg-[#F7F6F3] text-[#8C8881]'
                            }`}
                          >
                            {anyVisible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                            <span>{anyVisible ? 'On' : 'Off'}</span>
                          </button>
                        )}
                      </div>
                    )}

                    <div className="divide-y divide-[#F2EFE9] overflow-hidden rounded-2xl border border-[#E5E2DC] bg-white/95">
                      {group.entries.map((entry) => {
                        const isPlaced = entry.kind === 'placed';
                        const isVisible = entry.visibleOnPlan;
                        const isExpanded = expandedId === entry.id;
                        const catalogMatch = catalogItems.find((c) => c.id === entry.catalogItemId);

                        return (
                          <div
                            key={entry.id}
                            className={`transition-colors ${
                              isPlaced && !isVisible ? 'bg-[#FAF9F7]/90' : 'bg-white/95'
                            }`}
                          >
                            <div className="flex items-center gap-3 px-3 py-2.5">
                              <div
                                className={`h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] ${
                                  isPlaced && !isVisible ? 'opacity-50' : ''
                                }`}
                              >
                                {catalogMatch ? (
                                  <CatalogThumbnail
                                    item={catalogMatch}
                                    alt={entry.name}
                                    className="h-10 w-10"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-[#A8A29E]">
                                    <ShoppingBag className="h-4 w-4" />
                                  </div>
                                )}
                              </div>

                              <div
                                className={`min-w-0 flex-1 ${isPlaced && !isVisible ? 'opacity-60' : ''}`}
                              >
                                <button
                                  type="button"
                                  onClick={() => selectPlacedEntry(entry)}
                                  className={`block max-w-full truncate text-left text-[13px] font-semibold text-[#18181B] ${
                                    isPlaced ? 'active:text-[#2F5FD0]' : 'cursor-default'
                                  }`}
                                >
                                  {entry.name}
                                </button>
                                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#8C8881]">
                                  {entry.priceCents !== undefined && (
                                    <span className="font-mono-num font-semibold text-[#18181B]">
                                      {formatPriceCents(entry.priceCents, entry.currency)}
                                    </span>
                                  )}
                                  <span className="font-mono-num">
                                    {formatLength(entry.widthMm, normalized.unitSystem)} ×{' '}
                                    {formatLength(entry.depthMm, normalized.unitSystem)}
                                  </span>
                                  {!isPlaced && (
                                    <span className="rounded-full bg-[#FEF3C7] px-1.5 py-0.2 text-[10px] font-semibold text-[#92400E]">
                                      Unplaced
                                    </span>
                                  )}
                                </div>
                                {(() => {
                                  const ch = isPlaced ? plannedChangesById.get(entry.id) : undefined;
                                  if (!ch) return null;
                                  const parts: string[] = [];
                                  if (ch.replaces.length > 0) {
                                    parts.push(
                                      `replaces ${ch.replaces.map((r) => r.item.name).join(', ')}`,
                                    );
                                  }
                                  if (ch.moves.length > 0) {
                                    parts.push(
                                      `moves ${ch.moves.map((m) => m.item.name).join(', ')}`,
                                    );
                                  }
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => selectPlacedEntry(entry)}
                                      className="mt-0.5 block max-w-full truncate text-left text-[11px] font-medium text-[#2F5FD0]"
                                    >
                                      → {parts.join(' · ')}
                                    </button>
                                  );
                                })()}
                              </div>

                              {isPlaced ? (
                                <button
                                  type="button"
                                  aria-label={isVisible ? `Hide ${entry.name}` : `Show ${entry.name}`}
                                  onClick={() => togglePlanItemVisibility(entry.id)}
                                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors active:scale-95 ${
                                    isVisible
                                      ? 'bg-[#EDF2FA] text-[#2F5FD0]'
                                      : 'bg-[#F7F6F3] text-[#8C8881]'
                                  }`}
                                >
                                  {isVisible ? (
                                    <Eye className="h-4 w-4" />
                                  ) : (
                                    <EyeOff className="h-4 w-4" />
                                  )}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    startPlacingPlannedItem(entry.id);
                                    onClose();
                                    onStartPlace();
                                  }}
                                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[#2F5FD0] px-3 text-[12px] font-semibold text-white active:scale-95"
                                >
                                  <MapPin className="h-3.5 w-3.5" />
                                  Place
                                </button>
                              )}

                              <button
                                type="button"
                                aria-label={`More actions for ${entry.name}`}
                                onClick={() => {
                                  setExpandedId(isExpanded ? null : entry.id);
                                  setEditingGroupId(null);
                                }}
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                  isExpanded
                                    ? 'bg-[#1C1917] text-white'
                                    : 'text-[#8C8881] hover:bg-[#F7F6F3]'
                                }`}
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </button>
                            </div>

                            {isExpanded && (
                              <div className="border-t border-[#F2EFE9] bg-[#FAF9F6] px-3 py-2">
                                {editingGroupId === entry.id ? (
                                  <form
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      commitGroup(entry);
                                    }}
                                    className="flex items-center gap-1.5"
                                  >
                                    <input
                                      type="text"
                                      list="mobile-plan-groups"
                                      value={groupDraft}
                                      onChange={(e) => setGroupDraft(e.target.value)}
                                      placeholder="Group name (blank to ungroup)"
                                      autoFocus
                                      className="min-w-0 flex-1 rounded-lg border border-[#2F5FD0] bg-white px-2.5 py-1.5 text-[12px] text-[#18181B] outline-none"
                                    />
                                    <button
                                      type="submit"
                                      className="rounded-lg bg-[#1C1917] px-3 py-1.5 text-[12px] font-semibold text-white"
                                    >
                                      Save
                                    </button>
                                  </form>
                                ) : (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {isPlaced && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          soloPlanItem(entry.id);
                                          setExpandedId(null);
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-[11.5px] font-medium text-[#18181B]"
                                      >
                                        <Crosshair className="h-3.5 w-3.5 text-[#2F5FD0]" />
                                        Solo
                                      </button>
                                    )}

                                    {!readOnlyMode && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingGroupId(entry.id);
                                            setGroupDraft(entry.planGroup ?? '');
                                          }}
                                          className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-[11.5px] font-medium text-[#18181B]"
                                        >
                                          <FolderPlus className="h-3.5 w-3.5 text-[#57534E]" />
                                          Group
                                        </button>

                                        {isPlaced ? (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              unplacePlannedItem(entry.id);
                                              setExpandedId(null);
                                            }}
                                            className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-[11.5px] font-medium text-[#B45309]"
                                          >
                                            <MapPinOff className="h-3.5 w-3.5" />
                                            Unplace
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              deletePlannedItem(entry.id);
                                              setExpandedId(null);
                                            }}
                                            className="inline-flex items-center gap-1 rounded-lg border border-[#C83232]/25 bg-white px-2.5 py-1.5 text-[11.5px] font-medium text-[#C83232]"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                            Remove
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (entry.kind === 'placed') {
                                              requestMarkItemOwned(entry.id);
                                              if (plannedChangesById.has(entry.id)) {
                                                onClose();
                                              }
                                            } else {
                                              markPlannedItemOwned(entry.id, 'unplaced');
                                            }
                                            setExpandedId(null);
                                          }}
                                          className="inline-flex items-center gap-1 rounded-lg border border-[#1E7F5C]/30 bg-[#E7F5EE] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#1E7F5C]"
                                        >
                                          <Check className="h-3.5 w-3.5" />
                                          Mark Owned
                                        </button>
                                      </>
                                    )}

                                    {entry.productUrl && (
                                      <a
                                        href={entry.productUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-[11.5px] font-medium text-[#2F5FD0]"
                                      >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                        Store
                                      </a>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}

            {whenItArrives.length > 0 && (
              <div className="overflow-hidden rounded-2xl border border-[#E5E2DC] bg-white/95">
                <div className="border-b border-[#EFECE6] bg-[#FAF9F6] px-3 py-2 text-[11px] font-semibold tracking-wider text-[#57534E] uppercase">
                  When it arrives
                </div>
                <div className="divide-y divide-[#F2EFE9] px-3 py-2">
                  {whenItArrives.map(({ entry, changes }) => (
                    <div key={`mob-arrives-${entry.id}`} className="py-1.5 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => selectPlacedEntry(entry)}
                        className="text-left text-[12.5px] font-semibold text-[#18181B] active:text-[#2F5FD0]"
                      >
                        {entry.name}
                      </button>
                      <ul className="mt-0.5 space-y-0.5 pl-3 text-[11.5px] text-[#57534E]">
                        {changes.replaces.map((rep) => (
                          <li key={`mob-rep-${rep.itemId}`}>
                            {rep.item.name} —{' '}
                            {PLANNED_REPLACE_FATE_LABELS[rep.fate ?? 'store'].toLowerCase()}
                          </li>
                        ))}
                        {changes.moves.map((mv) => (
                          <li key={`mob-mv-${mv.itemId}`} className="font-mono-num">
                            {mv.item.name} —{' '}
                            {describePlannedMoveDelta(
                              mv.item.position,
                              mv.position,
                              mv.item.rotationDeg,
                              mv.rotationDeg,
                              normalized.unitSystem,
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </MobileBottomSheet>
  );
}
