import { useMemo, useState } from 'react';
import {
  Check,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  FolderPlus,
  MapPin,
  MapPinOff,
  Plus,
  ShoppingBag,
  Trash2,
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
import { useEditorStore } from '../store/useEditorStore';
import { CatalogThumbnail } from './CatalogThumbnail';

interface PlanToBuyPanelProps {
  compact?: boolean;
  onStartPlace?: () => void;
  onSelectEntry?: () => void;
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

export function PlanToBuyPanel({
  compact = false,
  onStartPlace,
  onSelectEntry,
}: PlanToBuyPanelProps) {
  const project = useEditorStore((s) => s.project);
  const catalogItems = useEditorStore((s) => s.catalogItems);
  const readOnlyMode = useEditorStore((s) => s.readOnlyMode);
  const setActiveFloor = useEditorStore((s) => s.setActiveFloor);
  const setSelection = useEditorStore((s) => s.setSelection);
  const openCreateCatalogModal = useEditorStore((s) => s.openCreateCatalogModal);
  const addCatalogItemToPlan = useEditorStore((s) => s.addCatalogItemToPlan);
  const startPlacingPlannedItem = useEditorStore((s) => s.startPlacingPlannedItem);
  const unplacePlannedItem = useEditorStore((s) => s.unplacePlannedItem);
  const deletePlannedItem = useEditorStore((s) => s.deletePlannedItem);
  const updatePlannedItem = useEditorStore((s) => s.updatePlannedItem);
  const updatePlacedItem = useEditorStore((s) => s.updatePlacedItem);
  const markPlannedItemOwned = useEditorStore((s) => s.markPlannedItemOwned);
  const requestMarkItemOwned = useEditorStore((s) => s.requestMarkItemOwned);
  const togglePlanItemVisibility = useEditorStore((s) => s.togglePlanItemVisibility);
  const soloPlanItem = useEditorStore((s) => s.soloPlanItem);
  const setAllPlanItemsVisibility = useEditorStore((s) => s.setAllPlanItemsVisibility);
  const setPlanGroupVisibility = useEditorStore((s) => s.setPlanGroupVisibility);

  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupDraft, setGroupDraft] = useState('');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddQuery, setQuickAddQuery] = useState('');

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

  const floorNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of normalized?.floors ?? []) {
      map.set(f.id, f.name);
    }
    return map;
  }, [normalized]);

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
    let shownCents = 0;
    let placedCount = 0;
    let visibleCount = 0;
    let currency: CurrencyCode = 'EUR';
    for (const e of entries) {
      currency = e.currency;
      if (e.priceCents !== undefined) {
        totalCents += e.priceCents;
        if (e.kind === 'placed' && e.visibleOnPlan) {
          shownCents += e.priceCents;
        }
      }
      if (e.kind === 'placed') {
        placedCount += 1;
        if (e.visibleOnPlan) visibleCount += 1;
      }
    }
    return { totalCents, shownCents, placedCount, visibleCount, currency };
  }, [entries]);

  const quickAddResults = useMemo(() => {
    const q = quickAddQuery.trim().toLowerCase();
    return catalogItems
      .filter((item) => {
        if (!q) return getCatalogItemOwnership(item) === 'to_buy' || !item.isBuiltIn;
        return (
          item.name.toLowerCase().includes(q) ||
          (item.store ?? '').toLowerCase().includes(q) ||
          (item.brand ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [catalogItems, quickAddQuery]);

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

  if (!normalized || !activeVariant) {
    return null;
  }

  const commitGroupEdit = (entry: VariantPlanEntry) => {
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
    <div className="flex flex-col gap-2.5">
      <datalist id="plan-to-buy-groups">
        {existingGroups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>

      {/* Budget & Show/Hide All Header */}
      <div className="rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] p-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold tracking-wider text-[#8C8881] uppercase">
              Plan to Buy ({entries.length})
            </div>
            <div className="font-mono-num text-[17px] font-bold text-[#18181B]">
              {formatPriceCents(totals.totalCents, totals.currency)}
            </div>
          </div>
          {totals.placedCount > 0 && totals.visibleCount !== entries.length && (
            <div className="text-right">
              <div className="text-[10px] text-[#8C8881]">Shown ({totals.visibleCount})</div>
              <div className="font-mono-num text-[12px] font-semibold text-[#2F5FD0]">
                {formatPriceCents(totals.shownCents, totals.currency)}
              </div>
            </div>
          )}
        </div>

        {/* Show All / Hide All / Add */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {totals.placedCount > 0 && (
            <>
              <button
                type="button"
                onClick={() => setAllPlanItemsVisibility(true)}
                disabled={totals.visibleCount === totals.placedCount}
                className="flex items-center gap-1 rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11px] font-medium text-[#18181B] transition-colors hover:bg-[#EFECE6] disabled:opacity-40"
              >
                <Eye className="h-3 w-3" />
                <span>Show All</span>
              </button>
              <button
                type="button"
                onClick={() => setAllPlanItemsVisibility(false)}
                disabled={totals.visibleCount === 0}
                className="flex items-center gap-1 rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11px] font-medium text-[#57534E] transition-colors hover:bg-[#EFECE6] disabled:opacity-40"
              >
                <EyeOff className="h-3 w-3" />
                <span>Hide All</span>
              </button>
            </>
          )}
          {!readOnlyMode && (
            <button
              type="button"
              onClick={() => setQuickAddOpen((v) => !v)}
              className="ml-auto flex items-center gap-1 rounded-md bg-[#1C1917] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#292524]"
            >
              <Plus className="h-3 w-3" />
              <span>Add</span>
            </button>
          )}
        </div>

        {/* Quick Add from Catalog */}
        {quickAddOpen && !readOnlyMode && (
          <div className="mt-2 rounded-md border border-[#E5E2DC] bg-white p-2">
            <input
              type="text"
              value={quickAddQuery}
              onChange={(e) => setQuickAddQuery(e.target.value)}
              placeholder="Search catalog to add to Plan to Buy…"
              className="w-full rounded border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 text-[11.5px] text-[#18181B] outline-none focus:border-[#2F5FD0]"
            />
            <div className="mt-1.5 max-h-40 space-y-1 overflow-y-auto">
              {quickAddResults.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-2 rounded px-1.5 py-1 text-[11px] hover:bg-[#F7F6F3]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-[#18181B]">{cat.name}</div>
                    <div className="font-mono-num text-[10px] text-[#8C8881]">
                      {formatLength(cat.widthMm, normalized.unitSystem)} ×{' '}
                      {formatLength(cat.depthMm, normalized.unitSystem)}
                      {cat.priceCents !== undefined
                        ? ` · ${formatPriceCents(cat.priceCents, cat.currency)}`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      addCatalogItemToPlan(cat.id);
                      setQuickAddOpen(false);
                      setQuickAddQuery('');
                    }}
                    className="shrink-0 rounded bg-[#EDF2FA] px-2 py-0.5 text-[10.5px] font-semibold text-[#2F5FD0] hover:bg-[#DCE6F7]"
                  >
                    + Add
                  </button>
                </div>
              ))}
              {quickAddResults.length === 0 && (
                <div className="py-2 text-center text-[11px] text-[#8C8881]">
                  No matching catalog items.
                </div>
              )}
            </div>
            {!compact && (
              <button
                type="button"
                onClick={() => {
                  setQuickAddOpen(false);
                  openCreateCatalogModal(null);
                }}
                className="mt-1.5 w-full rounded border border-dashed border-[#D4D0C7] py-1 text-[11px] font-medium text-[#57534E] hover:border-[#2F5FD0] hover:text-[#2F5FD0]"
              >
                + Create New Catalog Item
              </button>
            )}
          </div>
        )}
      </div>

      {/* Empty State */}
      {entries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#E5E2DC] px-3 py-6 text-center">
          <ShoppingBag className="mx-auto mb-2 h-6 w-6 text-[#A8A29E]" />
          <div className="text-[12px] font-medium text-[#57534E]">No planned items yet</div>
          <p className="mt-1 text-[11px] text-[#8C8881]">
            Add items you plan to buy here. Keep them unplaced as a wishlist, or place and toggle
            them individually or by group on the floor plan.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {groups.map((group) => {
            const anyVisible = group.visibleCount > 0;
            return (
              <div
                key={group.key}
                className="overflow-hidden rounded-lg border border-[#E5E2DC] bg-white"
              >
                {/* Group Header */}
                <div className="flex items-center justify-between gap-2 border-b border-[#EFECE6] bg-[#FAF9F6] px-2.5 py-1.5">
                  <div className="min-w-0 flex-1">
                    <span className="truncate text-[11px] font-semibold text-[#18181B]">
                      {group.label}
                    </span>
                    <span className="ml-1.5 font-mono-num text-[10px] text-[#8C8881]">
                      {group.entries.length}
                      {group.subtotalCents > 0
                        ? ` · ${formatPriceCents(group.subtotalCents, group.currency)}`
                        : ''}
                    </span>
                  </div>
                  {group.placedCount > 0 && (
                    <button
                      type="button"
                      title={anyVisible ? 'Hide group on floor plan' : 'Show group on floor plan'}
                      onClick={() => setPlanGroupVisibility(group.groupName, !anyVisible)}
                      className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium transition-colors ${
                        anyVisible
                          ? 'bg-[#EDF2FA] text-[#2F5FD0]'
                          : 'bg-[#EFECE6] text-[#8C8881] hover:text-[#18181B]'
                      }`}
                    >
                      {anyVisible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      <span>{anyVisible ? 'Shown' : 'Hidden'}</span>
                    </button>
                  )}
                </div>

                {/* Group Items */}
                <div className="divide-y divide-[#F2EFE9]">
                  {group.entries.map((entry) => {
                    const isPlaced = entry.kind === 'placed';
                    const isVisible = entry.visibleOnPlan;
                    const floorLabel = entry.floorId ? floorNameById.get(entry.floorId) : undefined;
                    const isOtherFloor =
                      isPlaced && entry.floorId && entry.floorId !== normalized.activeFloorId;
                    const catalogMatch = catalogItems.find((c) => c.id === entry.catalogItemId);

                    return (
                      <div
                        key={entry.id}
                        className={`p-2 transition-colors ${
                          isPlaced && !isVisible ? 'bg-[#FAF9F7] opacity-75' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded border border-[#E5E2DC] bg-[#F7F6F3]">
                            {catalogMatch ? (
                              <CatalogThumbnail
                                item={catalogMatch}
                                alt={entry.name}
                                className="h-9 w-9"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-[#A8A29E]">
                                <ShoppingBag className="h-4 w-4" />
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  if (isPlaced && entry.floorId) {
                                    if (!isVisible) {
                                      togglePlanItemVisibility(entry.id);
                                    }
                                    setActiveFloor(entry.floorId);
                                    setSelection({ kind: 'item', id: entry.id });
                                    onSelectEntry?.();
                                  }
                                }}
                                className={`truncate text-left text-[12px] font-medium ${
                                  isPlaced
                                    ? 'text-[#18181B] hover:text-[#2F5FD0]'
                                    : 'cursor-default text-[#18181B]'
                                }`}
                              >
                                {entry.name}
                              </button>
                              {entry.priceCents !== undefined && (
                                <span className="font-mono-num shrink-0 text-[11.5px] font-semibold text-[#18181B]">
                                  {formatPriceCents(entry.priceCents, entry.currency)}
                                </span>
                              )}
                            </div>

                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[#8C8881]">
                              <span className="font-mono-num">
                                {formatLength(entry.widthMm, normalized.unitSystem)} ×{' '}
                                {formatLength(entry.depthMm, normalized.unitSystem)}
                              </span>
                              {!isPlaced ? (
                                <span className="rounded bg-[#FEF3C7] px-1 py-0.2 font-medium text-[#92400E]">
                                  Unplaced
                                </span>
                              ) : isOtherFloor && floorLabel ? (
                                <span className="rounded bg-[#EFECE6] px-1 py-0.2 text-[#57534E]">
                                  {floorLabel}
                                </span>
                              ) : null}
                              {entry.store && (
                                <span className="truncate text-[#57534E]">{entry.store}</span>
                              )}
                              {entry.productUrl && (
                                <a
                                  href={entry.productUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 text-[#2F5FD0] hover:underline"
                                >
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              )}
                            </div>

                            {/* Planned changes suffix */}
                            {(() => {
                              const ch = isPlaced ? plannedChangesById.get(entry.id) : undefined;
                              if (!ch) return null;
                              const parts: string[] = [];
                              if (ch.replaces.length > 0) {
                                parts.push(`replaces ${ch.replaces.map((r) => r.item.name).join(', ')}`);
                              }
                              if (ch.moves.length > 0) {
                                parts.push(`moves ${ch.moves.map((m) => m.item.name).join(', ')}`);
                              }
                              return (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isPlaced && entry.floorId) {
                                      if (!isVisible) {
                                        togglePlanItemVisibility(entry.id);
                                      }
                                      setActiveFloor(entry.floorId);
                                      setSelection({ kind: 'item', id: entry.id });
                                      onSelectEntry?.();
                                    }
                                  }}
                                  className="mt-0.5 block max-w-full truncate text-left text-[10.5px] font-medium text-[#2F5FD0] hover:underline"
                                >
                                  → {parts.join(' · ')}
                                </button>
                              );
                            })()}

                            {/* Action Buttons */}
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              {isPlaced ? (
                                <>
                                  <button
                                    type="button"
                                    title={isVisible ? 'Hide on floor plan' : 'Show on floor plan'}
                                    onClick={() => togglePlanItemVisibility(entry.id)}
                                    className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium transition-colors ${
                                      isVisible
                                        ? 'bg-[#EDF2FA] text-[#2F5FD0]'
                                        : 'border border-[#E5E2DC] bg-white text-[#57534E] hover:bg-[#F7F6F3]'
                                    }`}
                                  >
                                    {isVisible ? (
                                      <Eye className="h-3 w-3" />
                                    ) : (
                                      <EyeOff className="h-3 w-3" />
                                    )}
                                    <span>{isVisible ? 'Shown' : 'Hidden'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    title="Solo: show only this planned item on the floor plan"
                                    onClick={() => soloPlanItem(entry.id)}
                                    className="flex items-center gap-0.5 rounded border border-[#E5E2DC] bg-white px-1.5 py-0.5 text-[10.5px] text-[#57534E] hover:border-[#2F5FD0] hover:text-[#2F5FD0]"
                                  >
                                    <Crosshair className="h-3 w-3" />
                                    <span>Solo</span>
                                  </button>

                                  {!readOnlyMode && (
                                    <button
                                      type="button"
                                      title="Remove position (keep in Plan to Buy as unplaced)"
                                      onClick={() => unplacePlannedItem(entry.id)}
                                      className="rounded border border-[#E5E2DC] bg-white p-1 text-[#57534E] hover:text-[#B45309]"
                                    >
                                      <MapPinOff className="h-3 w-3" />
                                    </button>
                                  )}
                                </>
                              ) : (
                                !readOnlyMode && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        startPlacingPlannedItem(entry.id);
                                        onStartPlace?.();
                                      }}
                                      className="flex items-center gap-1 rounded bg-[#2F5FD0] px-2 py-0.5 text-[10.5px] font-medium text-white hover:bg-[#254DB0]"
                                    >
                                      <MapPin className="h-3 w-3" />
                                      <span>Place on floor</span>
                                    </button>
                                    <button
                                      type="button"
                                      title="Remove from Plan to Buy"
                                      onClick={() => deletePlannedItem(entry.id)}
                                      className="rounded border border-[#E5E2DC] bg-white p-1 text-[#57534E] hover:text-[#C83232]"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </>
                                )
                              )}

                              {!readOnlyMode && (
                                <>
                                  <button
                                    type="button"
                                    title="Assign or change group"
                                    onClick={() => {
                                      setEditingGroupId(entry.id);
                                      setGroupDraft(entry.planGroup ?? '');
                                    }}
                                    className="rounded border border-[#E5E2DC] bg-white p-1 text-[#57534E] hover:text-[#18181B]"
                                  >
                                    <FolderPlus className="h-3 w-3" />
                                  </button>

                                  <button
                                    type="button"
                                    title="Mark as Owned"
                                    onClick={() => {
                                      if (entry.kind === 'placed') {
                                        requestMarkItemOwned(entry.id);
                                      } else {
                                        markPlannedItemOwned(entry.id, 'unplaced');
                                      }
                                    }}
                                    className="ml-auto flex items-center gap-0.5 rounded border border-[#1E7F5C]/30 bg-[#1E7F5C]/8 px-1.5 py-0.5 text-[10.5px] font-medium text-[#1E7F5C] hover:bg-[#1E7F5C]/15"
                                  >
                                    <Check className="h-3 w-3" />
                                    <span>Owned</span>
                                  </button>
                                </>
                              )}
                            </div>

                            {/* Inline Group Input */}
                            {editingGroupId === entry.id && (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  commitGroupEdit(entry);
                                }}
                                className="mt-1.5 flex items-center gap-1"
                              >
                                <input
                                  type="text"
                                  list="plan-to-buy-groups"
                                  value={groupDraft}
                                  onChange={(e) => setGroupDraft(e.target.value)}
                                  placeholder="Group name (blank to ungroup)"
                                  autoFocus
                                  className="min-w-0 flex-1 rounded border border-[#2F5FD0] bg-white px-1.5 py-0.5 text-[11px] text-[#18181B] outline-none"
                                />
                                <button
                                  type="submit"
                                  className="rounded bg-[#1C1917] px-2 py-0.5 text-[10.5px] font-medium text-white"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingGroupId(null)}
                                  className="rounded border border-[#E5E2DC] px-1.5 py-0.5 text-[10.5px] text-[#57534E]"
                                >
                                  Cancel
                                </button>
                              </form>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* When it arrives summary */}
          {whenItArrives.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-[#E5E2DC] bg-white">
              <div className="border-b border-[#EFECE6] bg-[#FAF9F6] px-2.5 py-1.5 text-[10.5px] font-semibold tracking-wider text-[#57534E] uppercase">
                When it arrives
              </div>
              <div className="divide-y divide-[#F2EFE9] p-2 space-y-2">
                {whenItArrives.map(({ entry, changes }) => (
                  <div key={`arrives-${entry.id}`} className="pt-1.5 first:pt-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (entry.floorId) {
                          if (!entry.visibleOnPlan) {
                            togglePlanItemVisibility(entry.id);
                          }
                          setActiveFloor(entry.floorId);
                          setSelection({ kind: 'item', id: entry.id });
                          onSelectEntry?.();
                        }
                      }}
                      className="text-left text-[11.5px] font-semibold text-[#18181B] hover:text-[#2F5FD0]"
                    >
                      {entry.name}
                    </button>
                    <ul className="mt-0.5 space-y-0.5 pl-2.5 text-[11px] text-[#57534E]">
                      {changes.replaces.map((rep) => (
                        <li key={`arr-rep-${rep.itemId}`}>
                          {rep.item.name} — {PLANNED_REPLACE_FATE_LABELS[rep.fate ?? 'store'].toLowerCase()}
                        </li>
                      ))}
                      {changes.moves.map((mv) => (
                        <li key={`arr-mv-${mv.itemId}`} className="font-mono-num">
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
      )}
    </div>
  );
}
