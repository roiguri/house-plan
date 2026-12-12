import { useState } from 'react';
import { SlidersHorizontal, Sun, X } from 'lucide-react';
import type { DetectedRoom, Floor, LayoutVariant, Project } from '@house-plan/shared';
import { MobileBottomSheet, type MobileSheetDetent } from './MobileBottomSheet';
import { MobileDisplaySheet } from './MobileDisplaySheet';
import { MobileLightingSheet } from './MobileLightingSheet';

interface MobileSceneSheetProps {
  open: boolean;
  onClose: () => void;
  detent?: MobileSheetDetent;
  onDetentChange?: (next: MobileSheetDetent) => void;
  project: Project;
  rooms: DetectedRoom[];
  floors: Floor[];
  activeFloor: Floor;
  variants: LayoutVariant[];
  activeVariant: LayoutVariant | null;
  onOpenCoverFrame?: () => void;
}

export function MobileSceneSheet({
  open,
  onClose,
  detent: controlledDetent,
  onDetentChange,
  project,
  rooms,
  floors,
  activeFloor,
  variants,
  activeVariant,
  onOpenCoverFrame,
}: MobileSceneSheetProps) {
  const [tab, setTab] = useState<'display' | 'lights'>('display');
  const [internalDetent, setInternalDetent] = useState<MobileSheetDetent>('peek');
  const detent = controlledDetent ?? internalDetent;
  const setDetent = onDetentChange ?? setInternalDetent;

  return (
    <MobileBottomSheet
      open={open}
      onClose={onClose}
      detent={detent}
      onDetentChange={setDetent}
      peekMaxHeight="32vh"
      expandedMaxHeight="58vh"
      testId="mobile-scene-sheet"
      header={
        <div className="flex w-full items-center justify-between gap-2">
          <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-[#EFECE6] p-0.5 text-[12px]">
            <button
              type="button"
              onClick={() => setTab('display')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1 font-semibold transition-colors ${
                tab === 'display'
                  ? 'bg-white text-[#18181B] shadow-xs'
                  : 'text-[#57534E]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Display</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('lights')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1 font-semibold transition-colors ${
                tab === 'lights'
                  ? 'bg-white text-[#B45309] shadow-xs'
                  : 'text-[#57534E]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              <span>Lights</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scene sheet"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F7F6F3] text-[#57534E]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      }
    >
      {tab === 'display' ? (
        <MobileDisplaySheet
          open
          embedded
          onClose={onClose}
          rooms={rooms}
          floors={floors}
          activeFloor={activeFloor}
          variants={variants}
          activeVariant={activeVariant}
          onOpenCoverFrame={onOpenCoverFrame}
        />
      ) : (
        <MobileLightingSheet
          open
          embedded
          onClose={onClose}
          project={project}
          activeFloor={activeFloor}
        />
      )}
    </MobileBottomSheet>
  );
}
