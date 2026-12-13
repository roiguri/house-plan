import { useMemo } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Crosshair,
  Eye,
  Move,
  Plus,
  RotateCw,
  X,
} from 'lucide-react';
import {
  PLANNED_REPLACE_FATE_LABELS,
  describePlannedMoveDelta,
  getActiveVariant,
  getItemsReferencing,
  getPlacedItemOwnership,
  getPlannedChangesFor,
  type PlacedItem,
  type PlannedReplaceFate,
} from '@house-plan/shared';
import { useEditorStore } from '../store/useEditorStore';

const FATE_OPTIONS: PlannedReplaceFate[] = ['store', 'give_away', 'sell', 'discard'];

interface PlannedChangesSectionProps {
  item: PlacedItem;
  readOnly?: boolean;
  onStartPickOrEdit?: () => void;
}

export function PlannedChangesSection({
  item,
  readOnly = false,
  onStartPickOrEdit,
}: PlannedChangesSectionProps) {
  const project = useEditorStore((s) => s.project);
  const plannedChangePickMode = useEditorStore((s) => s.plannedChangePickMode);
  const editingPlannedMove = useEditorStore((s) => s.editingPlannedMove);
  const plannedChangePreviewItemId = useEditorStore((s) => s.plannedChangePreviewItemId);

  const startPickingPlannedChange = useEditorStore((s) => s.startPickingPlannedChange);
  const cancelPickingPlannedChange = useEditorStore((s) => s.cancelPickingPlannedChange);
  const removePlannedReplace = useEditorStore((s) => s.removePlannedReplace);
  const setPlannedReplaceFate = useEditorStore((s) => s.setPlannedReplaceFate);
  const startEditingPlannedMove = useEditorStore((s) => s.startEditingPlannedMove);
  const updateEditingPlannedMove = useEditorStore((s) => s.updateEditingPlannedMove);
  const commitEditingPlannedMove = useEditorStore((s) => s.commitEditingPlannedMove);
  const cancelEditingPlannedMove = useEditorStore((s) => s.cancelEditingPlannedMove);
  const removePlannedMove = useEditorStore((s) => s.removePlannedMove);
  const setPlannedChangePreview = useEditorStore((s) => s.setPlannedChangePreview);
  const setSelection = useEditorStore((s) => s.setSelection);
  const setActiveFloor = useEditorStore((s) => s.setActiveFloor);
  const togglePlanItemVisibility = useEditorStore((s) => s.togglePlanItemVisibility);

  const activeVariant = useMemo(
    () => (project ? getActiveVariant(project) : null),
    [project],
  );

  const ownership = getPlacedItemOwnership(item);

  const resolved = useMemo(
    () => (activeVariant && ownership === 'to_buy' ? getPlannedChangesFor(activeVariant, item.id) : { replaces: [], moves: [] }),
    [activeVariant, ownership, item.id],
  );

  const referencingPurchases = useMemo(
    () => (activeVariant && ownership === 'owned' ? getItemsReferencing(activeVariant, item.id) : []),
    [activeVariant, ownership, item.id],
  );

  if (!project || !activeVariant) return null;

  // Owned item referenced by one or more to-buy items
  if (ownership === 'owned') {
    if (referencingPurchases.length === 0) return null;
    return (
      <div className="space-y-1.5 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/75 p-3">
        <div className="text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
          Planned Changes
        </div>
        <div className="space-y-1">
          {referencingPurchases.map((ref) => (
            <div
              key={`${ref.item.id}-${ref.kind}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-[11.5px]"
            >
              <span className="min-w-0 flex-1 text-[#57534E]">
                {ref.kind === 'replaces' ? 'Replaced by: ' : 'Moves when you buy: '}
                <button
                  type="button"
                  onClick={() => {
                    if (ref.item.visibleOnPlan === false) {
                      togglePlanItemVisibility(ref.item.id);
                    }
                    if (ref.item.floorId !== project.activeFloorId) {
                      setActiveFloor(ref.item.floorId);
                    }
                    setSelection({ kind: 'item', id: ref.item.id });
                  }}
                  className="font-semibold text-[#2F5FD0] hover:underline"
                >
                  {ref.item.name}
                </button>{' '}
                <span className="text-[10.5px] text-[#8C877E]">(to buy)</span>
              </span>
              <ArrowRight className="h-3 w-3 shrink-0 text-[#8C877E]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // To-buy item
  const hasAny = resolved.replaces.length > 0 || resolved.moves.length > 0;
  const isPreviewOn = plannedChangePreviewItemId === item.id;
  const isPickingReplaces =
    plannedChangePickMode?.toBuyItemId === item.id && plannedChangePickMode.kind === 'replaces';
  const isPickingMoves =
    plannedChangePickMode?.toBuyItemId === item.id && plannedChangePickMode.kind === 'moves';
  const isEditingThisMove = editingPlannedMove?.toBuyItemId === item.id;
  const editingMoveTarget = isEditingThisMove
    ? activeVariant.items.find((i) => i.id === editingPlannedMove.movedItemId) ?? null
    : null;

  const getOtherRefsLabel = (ownedId: string): string | null => {
    const others = getItemsReferencing(activeVariant, ownedId).filter((r) => r.item.id !== item.id);
    if (others.length === 0) return null;
    return `also referenced by ${others.map((o) => o.item.name).join(', ')}`;
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/75 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
          Planned Changes
        </span>
        {hasAny && (
          <button
            type="button"
            role="switch"
            aria-checked={isPreviewOn}
            onClick={() => setPlannedChangePreview(isPreviewOn ? null : item.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
              isPreviewOn
                ? 'border-[#1E7F5C] bg-[#1E7F5C] text-white'
                : 'border-[#E5E2DC] bg-white text-[#57534E] hover:border-[#2F5FD0] hover:text-[#2F5FD0]'
            }`}
          >
            <Eye className="h-3 w-3" />
            <span>Preview</span>
          </button>
        )}
      </div>

      {/* Replaces */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-[#18181B]">Replaces</span>
          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                if (isPickingReplaces) {
                  cancelPickingPlannedChange();
                } else {
                  startPickingPlannedChange(item.id, 'replaces');
                  onStartPickOrEdit?.();
                }
              }}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                isPickingReplaces
                  ? 'border-[#C83232] bg-[#C83232]/10 text-[#C83232]'
                  : 'border-[#E5E2DC] bg-white text-[#2F5FD0] hover:border-[#2F5FD0]'
              }`}
            >
              {isPickingReplaces ? (
                <>
                  <Crosshair className="h-3 w-3" />
                  <span>Picking…</span>
                </>
              ) : (
                <>
                  <Plus className="h-3 w-3" />
                  <span>Pick item</span>
                </>
              )}
            </button>
          )}
        </div>

        {resolved.replaces.length === 0 ? (
          <div className="text-[11px] text-[#8C877E]">None linked</div>
        ) : (
          <div className="space-y-1.5">
            {resolved.replaces.map((rep) => {
              const otherNote = getOtherRefsLabel(rep.itemId);
              return (
                <div
                  key={rep.itemId}
                  className="rounded-lg border border-[#E5E2DC] bg-white px-2 py-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-[#18181B]">
                      {rep.item.name}
                    </span>
                    <select
                      aria-label={`Fate for ${rep.item.name}`}
                      disabled={readOnly}
                      value={rep.fate ?? 'store'}
                      onChange={(e) =>
                        setPlannedReplaceFate(
                          item.id,
                          rep.itemId,
                          e.target.value as PlannedReplaceFate,
                        )
                      }
                      className="rounded border border-[#E5E2DC] bg-[#F7F6F3] px-1.5 py-0.5 text-[10.5px] font-medium text-[#18181B] outline-none focus:border-[#2F5FD0] disabled:opacity-60"
                    >
                      {FATE_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          {PLANNED_REPLACE_FATE_LABELS[f]}
                        </option>
                      ))}
                    </select>
                    {!readOnly && (
                      <button
                        type="button"
                        title={`Remove ${rep.item.name}`}
                        aria-label={`Remove ${rep.item.name}`}
                        onClick={() => removePlannedReplace(item.id, rep.itemId)}
                        className="rounded p-0.5 text-[#8C877E] hover:bg-[#F7F6F3] hover:text-[#C83232]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {otherNote && (
                    <div className="mt-0.5 text-[10px] text-[#B45309]">{otherNote}</div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Also moves */}
      <div className="space-y-1.5 border-t border-[#E5E2DC]/70 pt-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-[#18181B]">Also moves</span>
          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                if (isPickingMoves) {
                  cancelPickingPlannedChange();
                } else {
                  startPickingPlannedChange(item.id, 'moves');
                  onStartPickOrEdit?.();
                }
              }}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                isPickingMoves
                  ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                  : 'border-[#E5E2DC] bg-white text-[#2F5FD0] hover:border-[#2F5FD0]'
              }`}
            >
              {isPickingMoves ? (
                <>
                  <Crosshair className="h-3 w-3" />
                  <span>Picking…</span>
                </>
              ) : (
                <>
                  <Plus className="h-3 w-3" />
                  <span>Pick item</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Inline ghost editing controls */}
        {isEditingThisMove && editingPlannedMove && editingMoveTarget && (
          <div className="space-y-1.5 rounded-lg border border-[#2F5FD0]/40 bg-[#EDF2FA]/70 p-2">
            <div className="text-[11px] font-semibold text-[#2F5FD0]">
              Positioning ghost: {editingMoveTarget.name}
            </div>
            <div className="text-[10.5px] text-[#57534E]">
              Drag the ghost copy on the plan or nudge (5 cm):
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  ['North', 0, -50, ArrowUp],
                  ['South', 0, 50, ArrowDown],
                  ['West', -50, 0, ArrowLeft],
                  ['East', 50, 0, ArrowRight],
                ] as const
              ).map(([dir, dx, dz, Icon]) => (
                <button
                  key={dir}
                  type="button"
                  aria-label={`Nudge ghost 5 cm ${dir.toLowerCase()}`}
                  onClick={() =>
                    updateEditingPlannedMove({
                      position: {
                        x: editingPlannedMove.position.x + dx,
                        z: editingPlannedMove.position.z + dz,
                      },
                    })
                  }
                  className="inline-flex items-center justify-center rounded border border-[#E5E2DC] bg-white py-1 text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0]"
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() =>
                  updateEditingPlannedMove({
                    rotationDeg: editingPlannedMove.rotationDeg + 90,
                  })
                }
                className="inline-flex items-center gap-1 rounded border border-[#E5E2DC] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#18181B] hover:bg-[#F7F6F3]"
              >
                <RotateCw className="h-3 w-3" />
                90°
              </button>
              <button
                type="button"
                onClick={() => commitEditingPlannedMove()}
                className="ml-auto inline-flex items-center gap-1 rounded bg-[#2F5FD0] px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-[#254DB0]"
              >
                <Check className="h-3 w-3" />
                Done
              </button>
              <button
                type="button"
                onClick={() => cancelEditingPlannedMove()}
                className="rounded border border-[#E5E2DC] bg-white px-2 py-1 text-[10.5px] font-medium text-[#57534E] hover:bg-[#F7F6F3]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {resolved.moves.length === 0 ? (
          !isEditingThisMove && <div className="text-[11px] text-[#8C877E]">None linked</div>
        ) : (
          <div className="space-y-1.5">
            {resolved.moves.map((mv) => {
              const deltaText = describePlannedMoveDelta(
                mv.item.position,
                mv.position,
                mv.item.rotationDeg,
                mv.rotationDeg,
                project.unitSystem,
              );
              const otherNote = getOtherRefsLabel(mv.itemId);
              return (
                <div
                  key={mv.itemId}
                  className="rounded-lg border border-[#E5E2DC] bg-white px-2 py-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11.5px] font-medium text-[#18181B]">
                        {mv.item.name}
                      </div>
                      <div className="font-mono-num text-[10px] text-[#8C877E]">{deltaText}</div>
                    </div>
                    {!readOnly && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            startEditingPlannedMove(item.id, mv.itemId);
                            onStartPickOrEdit?.();
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#E5E2DC] bg-[#F7F6F3] px-1.5 py-0.5 text-[10.5px] font-medium text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0]"
                        >
                          <Move className="h-3 w-3" />
                          <span>Edit position</span>
                        </button>
                        <button
                          type="button"
                          title={`Remove ${mv.item.name}`}
                          aria-label={`Remove ${mv.item.name}`}
                          onClick={() => removePlannedMove(item.id, mv.itemId)}
                          className="rounded p-0.5 text-[#8C877E] hover:bg-[#F7F6F3] hover:text-[#C83232]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                  {otherNote && (
                    <div className="mt-0.5 text-[10px] text-[#B45309]">{otherNote}</div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
