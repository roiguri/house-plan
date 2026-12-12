import { useRef, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

export type MobileSheetDetent = 'peek' | 'expanded';

interface MobileBottomSheetProps {
  open: boolean;
  onClose: () => void;
  detent: MobileSheetDetent;
  onDetentChange: (next: MobileSheetDetent) => void;
  peekMaxHeight?: string;
  expandedMaxHeight?: string;
  zIndexClass?: string;
  testId?: string;
  header: ReactNode;
  children: ReactNode;
}

export function MobileBottomSheet({
  open,
  onClose,
  detent,
  onDetentChange,
  peekMaxHeight = '32vh',
  expandedMaxHeight = '58vh',
  zIndexClass = 'z-30',
  testId,
  header,
  children,
}: MobileBottomSheetProps) {
  const dragStartYRef = useRef<number | null>(null);
  const didDragRef = useRef(false);

  if (!open) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
    didDragRef.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const dy = e.clientY - dragStartYRef.current;
    if (Math.abs(dy) >= 24) {
      didDragRef.current = true;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const dy = e.clientY - dragStartYRef.current;
    dragStartYRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer already released
    }

    if (dy <= -28) {
      onDetentChange('expanded');
    } else if (dy >= 36) {
      if (detent === 'expanded') {
        onDetentChange('peek');
      } else {
        onClose();
      }
    }
  };

  return (
    <div
      data-testid={testId}
      data-detent={detent}
      style={{ maxHeight: detent === 'expanded' ? expandedMaxHeight : peekMaxHeight }}
      className={`pointer-events-auto absolute right-0 bottom-0 left-0 ${zIndexClass} flex flex-col rounded-t-2xl border-t border-[#E5E2DC]/90 bg-[#FFFFFF]/86 shadow-2xl backdrop-blur-md transition-[max-height] duration-200 ease-out`}
    >
      {/* Draggable handle + header */}
      <div className="flex shrink-0 flex-col border-b border-[#EFECE6]/90 px-4 pt-1.5 pb-2">
        <div
          role="button"
          tabIndex={0}
          aria-label={detent === 'expanded' ? 'Collapse sheet to peek' : 'Expand sheet'}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onClick={() => {
            if (didDragRef.current) return;
            onDetentChange(detent === 'expanded' ? 'peek' : 'expanded');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onDetentChange(detent === 'expanded' ? 'peek' : 'expanded');
            }
          }}
          className="touch-none flex w-full cursor-grab items-center justify-center gap-1 py-1 active:cursor-grabbing"
        >
          <div className="h-1 w-10 rounded-full bg-[#C7C2B8]" />
          {detent === 'expanded' ? (
            <ChevronDown className="h-3 w-3 text-[#8C8881]" />
          ) : (
            <ChevronUp className="h-3 w-3 text-[#8C8881]" />
          )}
        </div>
        {header}
      </div>

      {children}
    </div>
  );
}
