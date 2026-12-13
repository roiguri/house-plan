import { useMemo } from 'react';
import { Check, X } from 'lucide-react';
import {
  PLANNED_REPLACE_FATE_LABELS,
  describePlannedMoveDelta,
  getActiveVariant,
  getPlannedChangesFor,
} from '@house-plan/shared';
import { useEditorStore } from '../store/useEditorStore';

export function ApplyPlannedChangesModal() {
  const project = useEditorStore((s) => s.project);
  const pendingItemId = useEditorStore((s) => s.pendingOwnershipCommitItemId);
  const confirmApplyPlannedChanges = useEditorStore((s) => s.confirmApplyPlannedChanges);
  const confirmKeepLayoutAsIs = useEditorStore((s) => s.confirmKeepLayoutAsIs);
  const cancelOwnershipCommit = useEditorStore((s) => s.cancelOwnershipCommit);

  const details = useMemo(() => {
    if (!project || !pendingItemId) return null;
    const variant = getActiveVariant(project);
    const item = variant.items.find((i) => i.id === pendingItemId);
    if (!item) return null;
    const resolved = getPlannedChangesFor(variant, pendingItemId);
    return { item, resolved };
  }, [project, pendingItemId]);

  if (!project || !pendingItemId || !details) return null;

  const { item, resolved } = details;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-planned-changes-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/40 p-4 backdrop-blur-[2px]"
      onClick={() => cancelOwnershipCommit()}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#E5E2DC] bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3
              id="apply-planned-changes-title"
              className="text-[15px] font-semibold text-[#18181B]"
            >
              Apply its changes?
            </h3>
            <p className="mt-1 text-[12.5px] text-[#57534E]">
              Marking <strong className="font-semibold text-[#18181B]">{item.name}</strong> as
              Owned.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cancel"
            onClick={() => cancelOwnershipCommit()}
            className="rounded-lg p-1 text-[#8C877E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="mt-3.5 space-y-1.5 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] p-3 text-[12.5px] text-[#18181B]">
          {resolved.replaces.map((rep) => {
            const fateLabel = PLANNED_REPLACE_FATE_LABELS[rep.fate ?? 'store'].toLowerCase();
            return (
              <li key={`rep-${rep.itemId}`} className="flex items-baseline gap-2">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C83232]" />
                <span>
                  Remove <strong className="font-semibold">{rep.item.name}</strong>{' '}
                  <span className="text-[#57534E]">({fateLabel})</span>
                </span>
              </li>
            );
          })}
          {resolved.moves.map((mv) => {
            const deltaText = describePlannedMoveDelta(
              mv.item.position,
              mv.position,
              mv.item.rotationDeg,
              mv.rotationDeg,
              project.unitSystem,
            );
            return (
              <li key={`mv-${mv.itemId}`} className="flex items-baseline gap-2">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#2F5FD0]" />
                <span>
                  Move <strong className="font-semibold">{mv.item.name}</strong>{' '}
                  <span className="font-mono-num text-[11.5px] text-[#57534E]">({deltaText})</span>
                </span>
              </li>
            );
          })}
        </ul>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => cancelOwnershipCommit()}
            className="rounded-lg border border-[#E5E2DC] bg-white px-3 py-1.5 text-[12px] font-medium text-[#57534E] hover:bg-[#F7F6F3]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => confirmKeepLayoutAsIs(item.id)}
            className="rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-1.5 text-[12px] font-semibold text-[#18181B] hover:bg-[#EFECE6]"
          >
            Keep layout as is
          </button>
          <button
            type="button"
            onClick={() => confirmApplyPlannedChanges(item.id)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E7F5C] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[#17684B]"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Apply</span>
          </button>
        </div>
      </div>
    </div>
  );
}
