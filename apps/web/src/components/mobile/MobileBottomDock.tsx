import { Camera, Paintbrush, Plus, Ruler, SlidersHorizontal, Sun } from 'lucide-react';

export type MobileSheetId = 'display' | 'lights' | 'materials' | null;

interface MobileBottomDockProps {
  editMode: boolean;
  activeSheet: MobileSheetId;
  measureActive: boolean;
  paintActive: boolean;
  displayCustomized: boolean;
  onAddCatalog: () => void;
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
  onAddCatalog,
  onToggleSheet,
  onToggleMeasure,
  onOpenSnap,
}: MobileBottomDockProps) {
  return (
    <nav
      aria-label="Mobile viewer tools"
      data-testid="mobile-bottom-dock"
      className="pointer-events-auto absolute right-2.5 bottom-3 left-2.5 z-20 mx-auto flex max-w-md items-center justify-around gap-1 rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF]/96 px-1.5 py-1.5 shadow-lg backdrop-blur-md"
    >
      {editMode && (
        <button
          type="button"
          onClick={onAddCatalog}
          className="flex min-w-[54px] flex-col items-center justify-center gap-0.5 rounded-xl bg-[#1C1917] px-2.5 py-1.5 text-white shadow-xs active:scale-95"
        >
          <Plus className="h-4 w-4" />
          <span className="text-[10px] font-semibold leading-none">Add</span>
        </button>
      )}

      <button
        type="button"
        data-testid="mobile-dock-display"
        onClick={() => onToggleSheet('display')}
        className={`relative flex min-w-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition-colors active:scale-95 ${
          activeSheet === 'display'
            ? 'bg-[#EDF2FA] text-[#2F5FD0]'
            : 'text-[#57534E] hover:text-[#18181B]'
        }`}
      >
        <SlidersHorizontal className="h-4 w-4" />
        <span className="text-[10px] font-semibold leading-none">Display</span>
        {displayCustomized && activeSheet !== 'display' && (
          <span className="absolute top-1 right-2.5 h-1.5 w-1.5 rounded-full bg-[#2F5FD0]" />
        )}
      </button>

      <button
        type="button"
        data-testid="mobile-dock-lights"
        onClick={() => onToggleSheet('lights')}
        className={`flex min-w-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition-colors active:scale-95 ${
          activeSheet === 'lights'
            ? 'bg-[#FEF3C7] text-[#B45309]'
            : 'text-[#57534E] hover:text-[#18181B]'
        }`}
      >
        <Sun className="h-4 w-4" />
        <span className="text-[10px] font-semibold leading-none">Lights</span>
      </button>

      {editMode && (
        <button
          type="button"
          data-testid="mobile-dock-materials"
          onClick={() => onToggleSheet('materials')}
          className={`relative flex min-w-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition-colors active:scale-95 ${
            activeSheet === 'materials' || paintActive
              ? 'bg-[#EDF2FA] text-[#2F5FD0]'
              : 'text-[#57534E] hover:text-[#18181B]'
          }`}
        >
          <Paintbrush className="h-4 w-4" />
          <span className="text-[10px] font-semibold leading-none">Paint</span>
          {paintActive && (
            <span className="absolute top-1 right-2.5 h-1.5 w-1.5 rounded-full bg-[#1E7F5C]" />
          )}
        </button>
      )}

      <button
        type="button"
        data-testid="mobile-dock-measure"
        onClick={onToggleMeasure}
        className={`flex min-w-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition-colors active:scale-95 ${
          measureActive
            ? 'bg-[#EDF2FA] text-[#2F5FD0]'
            : 'text-[#57534E] hover:text-[#18181B]'
        }`}
      >
        <Ruler className="h-4 w-4" />
        <span className="text-[10px] font-semibold leading-none">Measure</span>
      </button>

      {onOpenSnap && (
        <button
          type="button"
          data-testid="mobile-dock-snap"
          onClick={onOpenSnap}
          className="flex min-w-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[#57534E] transition-colors hover:text-[#18181B] active:scale-95"
        >
          <Camera className="h-4 w-4" />
          <span className="text-[10px] font-semibold leading-none">Snap</span>
        </button>
      )}
    </nav>
  );
}
