import { useEffect, useRef, useState } from 'react';
import { formatLength, parseLength, type UnitSystem } from '@house-plan/shared';

interface LengthInputProps {
  label?: string;
  valueMm: number;
  unitSystem: UnitSystem;
  onChangeMm: (nextMm: number) => void;
  minMm?: number;
  maxMm?: number;
  stepMm?: number;
  disabled?: boolean;
  ariaLabel?: string;
}

export function LengthInput({
  label,
  valueMm,
  unitSystem,
  onChangeMm,
  minMm = 10,
  maxMm = 100_000,
  stepMm = 10,
  disabled = false,
  ariaLabel,
}: LengthInputProps) {
  const formatted = formatLength(valueMm, unitSystem);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(formatted);
  const dragRef = useRef<{ startX: number; startMm: number } | null>(null);

  useEffect(() => {
    if (!editing) {
      setDraft(formatLength(valueMm, unitSystem));
    }
  }, [valueMm, unitSystem, editing]);

  const clampMm = (mm: number) => Math.max(minMm, Math.min(maxMm, Math.round(mm)));

  const commitDraft = () => {
    setEditing(false);
    const parsed = parseLength(draft, unitSystem);
    if (parsed !== null) {
      onChangeMm(clampMm(parsed));
    } else {
      setDraft(formatLength(valueMm, unitSystem));
    }
  };

  const handleLabelPointerDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startMm: valueMm };
  };

  const handleLabelPointerMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const deltaMm = Math.round(dx / 3) * stepMm;
    onChangeMm(clampMm(dragRef.current.startMm + deltaMm));
  };

  const handleLabelPointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div className="flex items-center justify-between gap-2">
      {label && (
        <span
          onPointerDown={handleLabelPointerDown}
          onPointerMove={handleLabelPointerMove}
          onPointerUp={handleLabelPointerUp}
          title="Drag horizontally to scrub value"
          className="text-[12px] font-medium text-[#57534E] select-none cursor-ew-resize"
        >
          {label}
        </span>
      )}
      <input
        type="text"
        aria-label={ariaLabel ?? label ?? 'Measurement input'}
        disabled={disabled}
        value={editing ? draft : formatLength(valueMm, unitSystem)}
        onFocus={(e) => {
          setEditing(true);
          setDraft(formatLength(valueMm, unitSystem));
          e.currentTarget.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitDraft();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setEditing(false);
            setDraft(formatLength(valueMm, unitSystem));
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            const delta = e.shiftKey ? stepMm * 10 : stepMm;
            onChangeMm(clampMm(valueMm + delta));
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            const delta = e.shiftKey ? stepMm * 10 : stepMm;
            onChangeMm(clampMm(valueMm - delta));
          }
        }}
        className="font-mono-num w-[112px] rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-right text-[12.5px] font-medium text-[#18181B] transition-colors hover:border-[#D4D0C7] focus:border-[#2F5FD0] focus:bg-[#FFFFFF] disabled:opacity-50"
      />
    </div>
  );
}
