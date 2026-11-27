import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

interface CommandAction {
  id: string;
  label: string;
  shortcut?: string;
  category: string;
  run: () => void;
}

export function CommandPalette() {
  const open = useEditorStore((s) => s.commandPaletteOpen);
  const project = useEditorStore((s) => s.project);
  const display = useEditorStore((s) => s.display);
  const bomDrawerOpen = useEditorStore((s) => s.bomDrawerOpen);

  const setCommandPaletteOpen = useEditorStore((s) => s.setCommandPaletteOpen);
  const setTool = useEditorStore((s) => s.setTool);
  const setLeftTab = useEditorStore((s) => s.setLeftTab);
  const setBomDrawerOpen = useEditorStore((s) => s.setBomDrawerOpen);
  const setCameraMode = useEditorStore((s) => s.setCameraMode);
  const triggerFitCamera = useEditorStore((s) => s.triggerFitCamera);
  const setUnitSystem = useEditorStore((s) => s.setUnitSystem);
  const setDisplayOption = useEditorStore((s) => s.setDisplayOption);
  const addFloor = useEditorStore((s) => s.addFloor);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const toggleZenMode = useEditorStore((s) => s.toggleZenMode);

  const [query, setQuery] = useState('');

  const actions = useMemo<CommandAction[]>(() => {
    if (!project) return [];
    return [
      { id: 't-select', label: 'Tool: Select', shortcut: 'V', category: 'Tools', run: () => setTool('select') },
      { id: 't-wall', label: 'Tool: Draw Wall', shortcut: 'W', category: 'Tools', run: () => setTool('wall') },
      { id: 't-room', label: 'Tool: Draw Room Rectangle', shortcut: 'R', category: 'Tools', run: () => setTool('room') },
      { id: 't-door', label: 'Tool: Place Door', shortcut: 'D', category: 'Tools', run: () => setTool('door') },
      { id: 't-window', label: 'Tool: Place Window', shortcut: 'N', category: 'Tools', run: () => setTool('window') },
      { id: 't-stair', label: 'Tool: Place Straight Stair', shortcut: 'S', category: 'Tools', run: () => setTool('stair') },
      { id: 't-cutout', label: 'Tool: Add Slab Cutout', shortcut: 'C', category: 'Tools', run: () => setTool('cutout') },
      { id: 't-measure', label: 'Tool: 3D Tape Measure', shortcut: 'M', category: 'Tools', run: () => setTool('measure') },
      { id: 'p-catalog', label: 'Panel: Open Item Catalog', category: 'Workspace', run: () => setLeftTab('catalog') },
      { id: 'p-bom', label: `Panel: ${bomDrawerOpen ? 'Close' : 'Open'} Shopping & Budget BOM`, category: 'Workspace', run: () => setBomDrawerOpen(!bomDrawerOpen) },
      { id: 'v-orbit', label: 'Camera: 3D Orbit View', shortcut: '1', category: 'View', run: () => setCameraMode('orbit') },
      { id: 'v-top', label: 'Camera: Top-Down 2D Plan', shortcut: '2', category: 'View', run: () => setCameraMode('top') },
      { id: 'v-fit', label: 'Camera: Fit Plan in Viewport', shortcut: 'F', category: 'View', run: () => triggerFitCamera() },
      { id: 'v-zen', label: 'Toggle Zen Mode', shortcut: 'Tab', category: 'View', run: () => toggleZenMode() },
      {
        id: 'd-clearances',
        label: `Display: ${display.showClearances ? 'Hide' : 'Show'} Clearance Alerts`,
        category: 'Display',
        run: () => setDisplayOption('showClearances', !display.showClearances),
      },
      {
        id: 'd-ghost',
        label: `Display: ${display.ghostFloorBelow ? 'Hide' : 'Show'} Ghost Floor Below`,
        category: 'Display',
        run: () => setDisplayOption('ghostFloorBelow', !display.ghostFloorBelow),
      },
      {
        id: 'd-snap',
        label: `Snap: ${display.gridSnapEnabled ? 'Disable' : 'Enable'} Grid Snap (5 cm)`,
        category: 'Display',
        run: () => setDisplayOption('gridSnapEnabled', !display.gridSnapEnabled),
      },
      { id: 'f-add', label: 'Floors: Add New Story Above', category: 'Floors', run: () => addFloor() },
      { id: 'u-cm', label: 'Units: Centimeters (cm)', category: 'Units', run: () => setUnitSystem('cm') },
      { id: 'u-m', label: 'Units: Meters (m)', category: 'Units', run: () => setUnitSystem('m') },
      { id: 'u-imp', label: 'Units: Feet & Inches (ft·in)', category: 'Units', run: () => setUnitSystem('imperial') },
      { id: 'h-undo', label: 'Undo Last Action', shortcut: '⌘Z', category: 'Edit', run: () => undo() },
      { id: 'h-redo', label: 'Redo Action', shortcut: '⌘⇧Z', category: 'Edit', run: () => redo() },
    ];
  }, [
    project,
    display,
    bomDrawerOpen,
    setTool,
    setLeftTab,
    setBomDrawerOpen,
    setCameraMode,
    triggerFitCamera,
    toggleZenMode,
    setDisplayOption,
    addFloor,
    setUnitSystem,
    undo,
    redo,
  ]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const visible = q ? actions.filter((a) => a.label.toLowerCase().includes(q)) : actions;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#18181B]/25 pt-24 p-4 backdrop-blur-[1px]"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF]"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        <div className="flex items-center gap-2 border-b border-[#E5E2DC] px-4 py-3">
          <Search className="h-4 w-4 text-[#8C877E]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or tool…"
            className="w-full bg-transparent text-[13.5px] text-[#18181B] outline-none placeholder:text-[#8C877E]"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setCommandPaletteOpen(false);
              } else if (e.key === 'Enter' && visible.length > 0) {
                visible[0]!.run();
                setCommandPaletteOpen(false);
                setQuery('');
              }
            }}
          />
        </div>

        <div className="max-h-72 overflow-y-auto p-1.5">
          {visible.length === 0 ? (
            <div className="px-3 py-6 text-center text-[12.5px] text-[#8C877E]">
              No matching commands
            </div>
          ) : (
            visible.map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => {
                  act.run();
                  setCommandPaletteOpen(false);
                  setQuery('');
                }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] text-[#18181B] hover:bg-[#F7F6F3]"
              >
                <div className="flex items-center gap-2">
                  <span className="text-[10.5px] font-semibold text-[#8C877E] uppercase">
                    {act.category}
                  </span>
                  <span>{act.label}</span>
                </div>
                {act.shortcut && (
                  <kbd className="font-mono-num rounded border border-[#E5E2DC] bg-[#F7F6F3] px-1.5 py-0.5 text-[11px] text-[#57534E]">
                    {act.shortcut}
                  </kbd>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
