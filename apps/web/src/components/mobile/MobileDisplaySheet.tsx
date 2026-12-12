import { Focus, Layers, Tag, X, Zap } from 'lucide-react';
import type { DetectedRoom, Floor, LayoutVariant } from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';

interface MobileDisplaySheetProps {
  open: boolean;
  onClose: () => void;
  rooms: DetectedRoom[];
  floors: Floor[];
  activeFloor: Floor;
  variants: LayoutVariant[];
  activeVariant: LayoutVariant | null;
  embedded?: boolean;
  onOpenCoverFrame?: () => void;
}

export function MobileDisplaySheet({
  open,
  onClose,
  rooms,
  floors,
  activeFloor,
  variants,
  activeVariant,
  embedded = false,
  onOpenCoverFrame,
}: MobileDisplaySheetProps) {
  const display = useEditorStore((s) => s.display);
  const setDisplayOption = useEditorStore((s) => s.setDisplayOption);
  const focusedRoomId = useEditorStore((s) => s.focusedRoomId);
  const setFocusedRoomId = useEditorStore((s) => s.setFocusedRoomId);
  const setActiveFloor = useEditorStore((s) => s.setActiveFloor);
  const switchVariant = useEditorStore((s) => s.switchVariant);
  const walkthroughEyeHeightMm = useEditorStore((s) => s.walkthroughEyeHeightMm);
  const setWalkthroughEyeHeightMm = useEditorStore((s) => s.setWalkthroughEyeHeightMm);

  if (!open) return null;

  const maxSectionMm = Math.max(
    activeFloor.ceilingHeightMm + activeFloor.slabThicknessMm,
    ...activeFloor.roomOverrides.map((o) => (o.ceilingHeightMm ?? activeFloor.ceilingHeightMm) + activeFloor.slabThicknessMm),
  );

  const body = (
    <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5 pb-6">
      {onOpenCoverFrame && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenCoverFrame();
          }}
          className="flex w-full items-center justify-between rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-2 text-[12px] font-semibold text-[#18181B] active:bg-[#EFECE6]"
        >
          <span>Set Project Cover Snapshot</span>
          <span className="text-[11px] font-medium text-[#2F5FD0]">Frame 16:10 →</span>
        </button>
      )}
        {/* Room Focus Pills */}
        {rooms.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
              <Focus className="h-3.5 w-3.5" />
              Focus Room
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setFocusedRoomId(null)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                  !focusedRoomId
                    ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                    : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E]'
                }`}
              >
                All Rooms
              </button>
              {rooms.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setFocusedRoomId(r.id)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                    focusedRoomId === r.id
                      ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                      : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E]'
                  }`}
                >
                  {r.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Floors & Layout Variants */}
        {(floors.length > 1 || variants.length > 1) && (
          <div className="grid grid-cols-2 gap-2.5">
            {floors.length > 1 && (
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                  <Layers className="h-3 w-3" />
                  Floor
                </div>
                <select
                  aria-label="Select floor"
                  value={activeFloor.id}
                  onChange={(e) => setActiveFloor(e.target.value)}
                  className="w-full rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-2 text-[12.5px] font-semibold text-[#18181B]"
                >
                  {floors.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {variants.length > 1 && activeVariant && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                  Layout Variant
                </div>
                <select
                  aria-label="Select layout variant"
                  value={activeVariant.id}
                  onChange={(e) => switchVariant(e.target.value)}
                  className="w-full rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-2 text-[12.5px] font-semibold text-[#18181B]"
                >
                  {variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* Walls & Ceilings segmented controls */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
              Walls
            </div>
            <div className="grid grid-cols-3 rounded-xl bg-[#EFECE6] p-1">
              {(['solid', 'fade', 'cut'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDisplayOption('wallVisibility', mode)}
                  className={`rounded-lg py-1.5 text-[11.5px] font-semibold capitalize transition-all ${
                    display.wallVisibility === mode
                      ? 'bg-white text-[#18181B] shadow-xs'
                      : 'text-[#57534E]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
              Ceilings
            </div>
            <div className="grid grid-cols-3 rounded-xl bg-[#EFECE6] p-1">
              {(['auto', 'on', 'off'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`mobile-ceiling-${mode}`}
                  onClick={() => setDisplayOption('ceilingVisibility', mode)}
                  className={`rounded-lg py-1.5 text-[11.5px] font-semibold capitalize transition-all ${
                    display.ceilingVisibility === mode
                      ? 'bg-white text-[#18181B] shadow-xs'
                      : 'text-[#57534E]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Section Cut (Peel) Presets + Continuous Slider */}
        <div className="space-y-2 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
              Section Cut (Peel)
            </span>
            <span className="font-mono text-[12px] font-semibold tabular-nums text-[#18181B]">
              {display.sectionHeightMm === null
                ? 'Full Height'
                : `${Math.round(display.sectionHeightMm / 10)} cm`}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { label: 'Plan 120', value: 1200 },
              { label: 'Furn. 200', value: 2000 },
              { label: 'Full', value: null },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setDisplayOption('sectionHeightMm', preset.value)}
                className={`rounded-lg border py-1.5 text-[11.5px] font-semibold transition-colors ${
                  display.sectionHeightMm === preset.value
                    ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                    : 'border-[#E5E2DC] bg-white text-[#57534E]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={100}
            max={maxSectionMm}
            step={50}
            aria-label="Section cut height"
            value={display.sectionHeightMm ?? maxSectionMm}
            onChange={(e) => {
              const v = Number(e.target.value);
              setDisplayOption('sectionHeightMm', v >= maxSectionMm - 25 ? null : v);
            }}
            className="h-2 w-full cursor-pointer accent-[#2F5FD0]"
          />
        </div>

        {/* Room Labels + MEP Layer Toggles */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="mobile-room-labels-toggle"
            onClick={() => setDisplayOption('showRoomAreas', !display.showRoomAreas)}
            className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-[12px] font-semibold transition-colors ${
              display.showRoomAreas
                ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <Tag className="h-4 w-4" />
              Room Labels
            </span>
            <span className="text-[10.5px] uppercase">{display.showRoomAreas ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => setDisplayOption('showMepLayer', !display.showMepLayer)}
            className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-[12px] font-semibold transition-colors ${
              display.showMepLayer
                ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-4 w-4" />
              MEP Layer
            </span>
            <span className="text-[10.5px] uppercase">{display.showMepLayer ? 'On' : 'Off'}</span>
          </button>
        </div>

        {/* Walk Eye Height */}
        <div className="flex flex-col justify-center rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-2">
          <div className="flex items-center justify-between text-[11.5px] font-semibold text-[#57534E]">
            <span>Walk Eye Height</span>
            <span className="font-mono tabular-nums text-[#18181B]">
              {Math.round(walkthroughEyeHeightMm / 10)} cm
            </span>
          </div>
          <input
            type="range"
            min={1200}
            max={2000}
            step={50}
            aria-label="Walk eye height"
            value={walkthroughEyeHeightMm}
            onChange={(e) => setWalkthroughEyeHeightMm(Number(e.target.value))}
            className="mt-1.5 h-1.5 w-full accent-[#2F5FD0]"
          />
        </div>
      </div>
  );

  if (embedded) return body;

  return (
    <div
      data-testid="mobile-display-sheet"
      className="pointer-events-auto absolute right-0 bottom-0 left-0 z-30 flex max-h-[58vh] flex-col rounded-t-2xl border-t border-[#E5E2DC] bg-[#FFFFFF]/98 shadow-2xl backdrop-blur-md"
    >
      <div className="flex shrink-0 flex-col items-center border-b border-[#EFECE6] px-4 pt-2 pb-2.5">
        <div className="mb-2 h-1 w-10 rounded-full bg-[#D4D0C7]" />
        <div className="flex w-full items-center justify-between">
          <span className="text-[13.5px] font-semibold text-[#18181B]">Display &amp; Layers</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close display sheet"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F7F6F3] text-[#57534E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      {body}
    </div>
  );
}
