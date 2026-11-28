import { X } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

const SHORTCUT_GROUPS = [
  {
    title: 'Drawing & CAD Tools',
    items: [
      ['Select Tool', 'V'],
      ['Draw Wall (Type length + Enter)', 'W'],
      ['Draw Room Rectangle / Rotate Item', 'R'],
      ['Place Door / Window', 'D / N'],
      ['Place Stair / Slab Cutout', 'S / C'],
      ['3D Tape Measure', 'M'],
      ['Free Move / 15° Angle', 'Hold Shift'],
    ],
  },
  {
    title: 'Camera & Studio',
    items: [
      ['3D Orbit View', '1'],
      ['Top-Down 2D Plan View', '2'],
      ['Fit Floorplan to View', 'F'],
      ['Zen Mode (Hide Chrome)', 'Tab'],
      ['Command Palette', '⌘K / Ctrl+K'],
      ['Undo / Redo', '⌘Z / ⌘⇧Z'],
      ['Delete Selected Element', 'Delete'],
      ['Deselect / Close Overlay', 'Esc'],
    ],
  },
];

export function ShortcutsModal() {
  const open = useEditorStore((s) => s.shortcutsOpen);
  const setShortcutsOpen = useEditorStore((s) => s.setShortcutsOpen);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/25 p-4 backdrop-blur-[1.5px]"
      onClick={() => setShortcutsOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard Shortcuts"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-6"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#18181B]">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={() => setShortcutsOpen(false)}
            className="rounded-md p-1 text-[#57534E] hover:bg-[#F7F6F3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2">
              <div className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                {group.title}
              </div>
              <div className="space-y-1.5">
                {group.items.map(([label, key]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between gap-2 text-[12px] text-[#18181B]"
                  >
                    <span>{label}</span>
                    <kbd className="font-mono-num shrink-0 rounded border border-[#E5E2DC] bg-[#F7F6F3] px-1.5 py-0.5 text-[11px] text-[#57534E]">
                      {key}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
