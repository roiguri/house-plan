import { useMemo, useState } from 'react';
import { ArrowRight, Check, Download, ExternalLink, MapPin, Package, X } from 'lucide-react';
import {
  PLANNED_REPLACE_FATE_LABELS,
  compareVariantsBom,
  computeVariantBom,
  describePlannedMoveDelta,
  ensureProjectVariants,
  evaluateFloorClearances,
  formatBomCsv,
  formatLength,
  formatPriceCents,
  getActiveVariant,
  getPlannedChangesFor,
  type BomScope,
} from '@house-plan/shared';
import { getEffectiveFloorPlacedItems, useEditorStore } from '../store/useEditorStore';
import { CatalogThumbnail } from './CatalogThumbnail';

export function BomDrawer() {
  const project = useEditorStore((s) => s.project);
  const bomDrawerOpen = useEditorStore((s) => s.bomDrawerOpen);
  const setBomDrawerOpen = useEditorStore((s) => s.setBomDrawerOpen);
  const setSelection = useEditorStore((s) => s.setSelection);
  const setActiveFloor = useEditorStore((s) => s.setActiveFloor);
  const switchVariant = useEditorStore((s) => s.switchVariant);
  const pushToast = useEditorStore((s) => s.pushToast);
  const bomDrawerWidthPx = useEditorStore((s) => s.bomDrawerWidthPx);
  const setBomDrawerWidthPx = useEditorStore((s) => s.setBomDrawerWidthPx);
  const startPlacingPlannedItem = useEditorStore((s) => s.startPlacingPlannedItem);
  const markPlannedItemOwned = useEditorStore((s) => s.markPlannedItemOwned);
  const requestMarkItemOwned = useEditorStore((s) => s.requestMarkItemOwned);
  const [scope, setScope] = useState<BomScope>('to_buy');

  const normalized = useMemo(
    () => (project ? ensureProjectVariants(project) : null),
    [project],
  );

  const activeVariant = useMemo(
    () => (normalized ? getActiveVariant(normalized) : null),
    [normalized],
  );

  const allFloorIssues = useMemo(() => {
    if (!normalized) return [];
    return normalized.floors.flatMap((floor) =>
      evaluateFloorClearances(floor, getEffectiveFloorPlacedItems(normalized, floor.id, null)),
    );
  }, [normalized]);

  const bom = useMemo(() => {
    if (!activeVariant) return null;
    return computeVariantBom(activeVariant, allFloorIssues, { scope });
  }, [activeVariant, allFloorIssues, scope]);

  const whenItArrives = useMemo(() => {
    if (!activeVariant || (scope !== 'to_buy' && scope !== 'to_buy_visible')) return [];
    const seen = new Set<string>();
    const list: Array<{
      id: string;
      name: string;
      floorId: string;
      changes: ReturnType<typeof getPlannedChangesFor>;
    }> = [];
    for (const line of bom?.lines ?? []) {
      for (const id of line.itemIds) {
        if (seen.has(id)) continue;
        seen.add(id);
        const item = activeVariant.items.find((i) => i.id === id);
        if (!item) continue;
        const changes = getPlannedChangesFor(activeVariant, id);
        if (changes.replaces.length > 0 || changes.moves.length > 0) {
          list.push({ id: item.id, name: item.name, floorId: item.floorId, changes });
        }
      }
    }
    return list;
  }, [activeVariant, bom, scope]);

  const nextVariantComparison = useMemo(() => {
    if (!normalized || !activeVariant || !bom || normalized.variants.length < 2) return null;
    const idx = normalized.variants.findIndex((v) => v.id === activeVariant.id);
    const other = normalized.variants[(idx + 1) % normalized.variants.length]!;
    const otherBom = computeVariantBom(other);
    return {
      variant: other,
      diff: compareVariantsBom(bom, otherBom),
    };
  }, [normalized, activeVariant, bom]);

  if (!bomDrawerOpen || !normalized || !activeVariant || !bom) {
    return null;
  }

  const handleExportCsv = () => {
    const csv = formatBomCsv(bom);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = `${normalized.name}-${activeVariant.name}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    a.href = url;
    a.download = `${slug || 'house-plan'}-bom.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('success', 'Exported Shopping & Budget BOM CSV.');
  };

  return (
    <aside
      aria-label="Shopping & Budget BOM"
      className="pointer-events-auto absolute top-0 right-0 bottom-0 z-30 flex flex-col border-l border-[#E5E2DC] bg-[#FFFFFF]"
      style={{ width: `${bomDrawerWidthPx}px`, boxShadow: 'var(--shadow-subtle)' }}
    >
      {/* Draggable left-edge resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        title="Drag to resize BOM drawer"
        onMouseDown={(e) => {
          e.preventDefault();
          const startX = e.clientX;
          const startW = bomDrawerWidthPx;
          const onMove = (ev: MouseEvent) => {
            setBomDrawerWidthPx(startW - (ev.clientX - startX));
          };
          const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        }}
        className="absolute top-0 left-0 z-40 h-full w-1.5 cursor-col-resize bg-transparent transition-colors hover:bg-[#2F5FD0]/35"
      />
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#E5E2DC] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h3 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#18181B]">
              Shopping &amp; Budget BOM
            </h3>
          </div>
          <span className="mt-0.5 inline-block max-w-[220px] truncate rounded bg-[#F7F6F3] px-1.5 py-0.5 text-[11px] font-medium text-[#57534E]">
            {activeVariant.name}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setBomDrawerOpen(false)}
          title="Close BOM Drawer (Esc)"
          aria-label="Close BOM Drawer"
          className="rounded-md p-1 text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Budget Summary Banner */}
      <div className="space-y-2 border-b border-[#E5E2DC] bg-[#F7F6F3]/80 px-4 py-3">
        <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-[#EFECE6] p-0.5 text-[11px]">
          {([
            ['to_buy', `To Buy (${bom.toBuyCount})`],
            ['to_buy_visible', 'Shown'],
            ['owned', `Owned (${bom.ownedCount})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setScope(key)}
              className={`rounded-md py-1 font-semibold transition-colors ${
                scope === key
                  ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                  : 'text-[#57534E] hover:text-[#18181B]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] px-3 py-2.5">
          <div className="flex items-center gap-2 text-[12px] font-medium text-[#57534E]">
            <Package className="h-4 w-4 text-[#8C877E]" />
            <span className="font-mono-num">
              {bom.totalItemCount} {bom.totalItemCount === 1 ? 'Item' : 'Items'}
            </span>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-semibold tracking-[0.05em] text-[#8C877E] uppercase">
              {scope === 'owned' ? 'Owned Est.' : scope === 'to_buy_visible' ? 'Shown Budget' : 'To Buy Total'}
            </div>
            <div className="font-mono-num text-[15px] font-semibold text-[#18181B]">
              {formatPriceCents(bom.totalPricedCents, bom.currency)}
            </div>
          </div>
        </div>
      </div>

      {/* Itemized Spec List */}
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        <div className="px-1 text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
          Specification Schedule
        </div>

        {bom.lines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D4D0C7] p-4 text-center text-[12px] text-[#57534E]">
            Place items from the Catalog tab to build a live shopping schedule &amp; budget.
          </div>
        ) : (
          bom.lines.map((line) => {
            const firstId = line.itemIds[0];
            const sampleItem = firstId
              ? activeVariant.items.find((i) => i.id === firstId)
              : undefined;
            const thumbSpec = sampleItem ?? {
              recipe:
                line.category === 'appliances' && line.catalogItemId === 'cat-oven-range'
                  ? ('oven_range' as const)
                  : ('generic_box' as const),
              widthMm: line.widthMm,
              depthMm: line.depthMm,
              heightMm: line.heightMm,
              primaryColor: '#E4DDD2',
              accentColor: '#C7A27C',
            };
            return (
              <div
                key={line.key}
                className={`rounded-xl border p-2.5 transition-colors ${
                  line.hasConflict
                    ? 'border-[#C83232]/35 bg-[#C83232]/5 hover:border-[#C83232]'
                    : 'border-[#E5E2DC] bg-[#FFFFFF] hover:border-[#2F5FD0]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!firstId) return;
                      if (sampleItem && sampleItem.floorId !== normalized.activeFloorId) {
                        setActiveFloor(sampleItem.floorId);
                      }
                      setSelection({ kind: 'item', id: firstId });
                    }}
                    className="flex flex-1 items-start gap-2.5 text-left"
                  >
                    <div className="flex h-9 w-11 shrink-0 items-center justify-center rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] p-0.5 text-[#57534E]">
                      <CatalogThumbnail
                        item={thumbSpec}
                        alt={line.name}
                        iconClassName="h-5 w-5"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[12.5px] font-semibold text-[#18181B]">
                          {line.name}
                        </span>
                        {line.hasConflict && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C83232]" />
                        )}
                      </div>
                      <div className="font-mono-num text-[11px] text-[#57534E]">
                        {formatLength(line.widthMm, normalized.unitSystem)} ×{' '}
                        {formatLength(line.depthMm, normalized.unitSystem)} ×{' '}
                        {formatLength(line.heightMm, normalized.unitSystem)}
                      </div>
                      {line.ownership === 'to_buy' && firstId && (() => {
                        const ch = getPlannedChangesFor(activeVariant, firstId);
                        if (ch.replaces.length === 0 && ch.moves.length === 0) return null;
                        const parts: string[] = [];
                        if (ch.replaces.length > 0) {
                          parts.push(`replaces ${ch.replaces.map((r) => r.item.name).join(', ')}`);
                        }
                        if (ch.moves.length > 0) {
                          parts.push(`moves ${ch.moves.map((m) => m.item.name).join(', ')}`);
                        }
                        return (
                          <div className="mt-0.5 truncate text-[10.5px] font-medium text-[#2F5FD0]">
                            → {parts.join(' · ')}
                          </div>
                        );
                      })()}
                    </div>
                  </button>
                  {line.productUrl && (
                    <a
                      href={line.productUrl}
                      target="_blank"
                      rel="noreferrer"
                      title="Open product link"
                      className="rounded p-1 text-[#8C877E] hover:bg-[#F7F6F3] hover:text-[#2F5FD0]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>

                <div className="mt-2 flex items-center justify-between border-t border-[#E5E2DC]/60 pt-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-num rounded border border-[#E5E2DC] bg-[#F7F6F3] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#18181B]">
                      ×{line.quantity}
                    </span>
                    {!line.isPlaced && (
                      <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
                        Unplaced
                      </span>
                    )}
                    {line.planGroup && (
                      <span className="rounded bg-[#EDF2FA] px-1.5 py-0.5 text-[10px] font-medium text-[#2F5FD0]">
                        {line.planGroup}
                      </span>
                    )}
                    {line.hasConflict && (
                      <span className="rounded bg-[#C83232]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#C83232]">
                        Conflict
                      </span>
                    )}
                    {!line.isPlaced && line.plannedItemIds[0] && (
                      <button
                        type="button"
                        onClick={() => {
                          startPlacingPlannedItem(line.plannedItemIds[0]!);
                          setBomDrawerOpen(false);
                        }}
                        className="inline-flex items-center gap-0.5 rounded bg-[#2F5FD0] px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#254DB0]"
                      >
                        <MapPin className="h-2.5 w-2.5" />
                        Place
                      </button>
                    )}
                    {line.ownership === 'to_buy' && (
                      <button
                        type="button"
                        onClick={() => {
                          for (const id of line.itemIds) requestMarkItemOwned(id);
                          for (const id of line.plannedItemIds) markPlannedItemOwned(id, 'unplaced');
                        }}
                        className="inline-flex items-center gap-0.5 rounded border border-[#1E7F5C]/30 bg-[#1E7F5C]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#1E7F5C] hover:bg-[#1E7F5C]/20"
                      >
                        <Check className="h-2.5 w-2.5" />
                        Owned
                      </button>
                    )}
                  </div>
                  <span className="font-mono-num text-[12.5px] font-semibold text-[#18181B]">
                    {line.totalPriceCents !== null
                      ? formatPriceCents(line.totalPriceCents, line.currency)
                      : '—'}
                  </span>
                </div>
              </div>
            );
          })
        )}

        {whenItArrives.length > 0 && (
          <div className="mt-3 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/80 p-3">
            <div className="text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
              When it arrives
            </div>
            <div className="mt-2 space-y-2">
              {whenItArrives.map((entry) => (
                <div key={`bom-arrives-${entry.id}`}>
                  <button
                    type="button"
                    onClick={() => {
                      if (entry.floorId !== normalized.activeFloorId) {
                        setActiveFloor(entry.floorId);
                      }
                      setSelection({ kind: 'item', id: entry.id });
                    }}
                    className="text-left text-[12px] font-semibold text-[#18181B] hover:text-[#2F5FD0]"
                  >
                    {entry.name}
                  </button>
                  <ul className="mt-0.5 space-y-0.5 pl-3 text-[11px] text-[#57534E]">
                    {entry.changes.replaces.map((rep) => (
                      <li key={`bom-rep-${rep.itemId}`}>
                        {rep.item.name} — {PLANNED_REPLACE_FATE_LABELS[rep.fate ?? 'store'].toLowerCase()}
                      </li>
                    ))}
                    {entry.changes.moves.map((mv) => (
                      <li key={`bom-mv-${mv.itemId}`} className="font-mono-num">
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

      {/* Footer: Export CSV + Compare Variant */}
      <div className="space-y-2 border-t border-[#E5E2DC] bg-[#F7F6F3]/60 p-3">
        <button
          type="button"
          onClick={handleExportCsv}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] py-2 text-[12px] font-semibold text-[#18181B] hover:border-[#D4D0C7] hover:bg-[#F7F6F3]"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV &amp; Spec Sheet
        </button>

        {nextVariantComparison && (
          <button
            type="button"
            onClick={() => switchVariant(nextVariantComparison.variant.id)}
            className="flex w-full items-center justify-center gap-1 text-[11.5px] font-medium text-[#57534E] hover:text-[#18181B]"
          >
            <span className="truncate">
              Compare with {nextVariantComparison.variant.name} (
              {nextVariantComparison.diff.deltaCents <= 0
                ? `Save ${formatPriceCents(Math.abs(nextVariantComparison.diff.deltaCents), bom.currency)}`
                : `+${formatPriceCents(nextVariantComparison.diff.deltaCents, bom.currency)}`}
              )
            </span>
            <ArrowRight className="h-3 w-3 shrink-0" />
          </button>
        )}
      </div>
    </aside>
  );
}
