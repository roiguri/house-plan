import { Camera, Plus, Ruler, ShoppingBag, SlidersHorizontal } from 'lucide-react';

export type MobileSheetId = 'scene' | 'to_buy' | null;

interface MobileBottomDockProps {
  editMode: boolean;
  activeSheet: MobileSheetId;
  measureActive: boolean;
  paintActive: boolean;
  displayCustomized: boolean;
  showToBuy?: boolean;
  toBuyCount?: number;
  onOpenAdd: () => void;
  onToggleSheet: (sheet: Exclude<MobileSheetId, null>) => void;
  onToggleMeasure: () => void;
  onOpenSnap?: () => void;
}

export function MobileBottomDock({
  editMode,
  activeSheet,
  measureActive,
  paintActive,
  displayCustomized,
  showToBuy = true,
  toBuyCount = 0,
  onOpenAdd,
  onToggleSheet,
  onToggleMeasure,
  onOpenSnap,
}: MobileBottomDockProps) {
  return (
    <nav
      aria-label="Mobile viewer tools"
      data-testid="mobile-bottom-dock"
      className="pointer-events-auto absolute right-3 bottom-3 left-3 z-20 mx-auto flex max-w-sm items-center justify-around gap-1.5 rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF]/96 px-2 py-1.5 shadow-lg backdrop-blur-md"
    >
      {editMode && (
        <button
          type="button"
          data-testid="mobile-dock-add"
          onClick={onOpenAdd}
          className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-2 shadow-xs transition-colors active:scale-95 ${
            paintActive ? 'bg-[#1E7F5C] text-white' : 'bg-[#1C1917] text-white'
          }`}
        >
          <Plus className="h-4 w-4" />
          <span className="text-[10.5px] font-semibold leading-none">
            {paintActive ? 'Paint' : 'Add'}
          </span>
        </button>
      )}

      {showToBuy && (
        <button
          type="button"
          data-testid="mobile-dock-to-buy"
          onClick={() => onToggleSheet('to_buy')}
          className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-2 transition-colors active:scale-95 ${
            activeSheet === 'to_buy'
              ? 'bg-[#EDF2FA] text-[#2F5FD0]'
              : 'text-[#57534E] hover:text-[#18181B]'
          }`}
        >
          <ShoppingBag className="h-4 w-4" />
          <span className="text-[10.5px] font-semibold leading-none">To Buy</span>
          {toBuyCount > 0 && (
            <span className="font-mono-num absolute top-1 right-3 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#2F5FD0] px-1 text-[8.5px] font-bold text-white">
              {toBuyCount}
            </span>
          )}
        </button>
      )}

      <button
        type="button"
        data-testid="mobile-dock-scene"
        onClick={() => onToggleSheet('scene')}
        className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-2 transition-colors active:scale-95 ${
          activeSheet === 'scene'
            ? 'bg-[#EDF2FA] text-[#2F5FD0]'
            : 'text-[#57534E] hover:text-[#18181B]'
        }`}
      >
        <SlidersHorizontal className="h-4 w-4" />
        <span className="text-[10.5px] font-semibold leading-none">Scene</span>
        {displayCustomized && activeSheet !== 'scene' && (
          <span className="absolute top-1.5 right-4 h-1.5 w-1.5 rounded-full bg-[#2F5FD0]" />
        )}
      </button>

      <button
        type="button"
        data-testid="mobile-dock-measure"
        onClick={onToggleMeasure}
        className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-2 transition-colors active:scale-95 ${
          measureActive
            ? 'bg-[#EDF2FA] text-[#2F5FD0]'
            : 'text-[#57534E] hover:text-[#18181B]'
        }`}
      >
        <Ruler className="h-4 w-4" />
        <span className="text-[10.5px] font-semibold leading-none">Measure</span>
      </button>

      {!editMode && onOpenSnap && (
        <button
          type="button"
          data-testid="mobile-dock-snap"
          onClick={onOpenSnap}
          className="flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[#57534E] transition-colors hover:text-[#18181B] active:scale-95"
        >
          <Camera className="h-4 w-4" />
          <span className="text-[10.5px] font-semibold leading-none">Snap</span>
        </button>
      )}
    </nav>
  );
}
