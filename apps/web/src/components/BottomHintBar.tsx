import { useEditorStore } from '../store/useEditorStore';

export function BottomHintBar() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const selection = useEditorStore((s) => s.selection);
  const wallChainStart = useEditorStore((s) => s.wallChainStart);
  const calibrationActive = useEditorStore((s) => s.calibration.active);
  const placingCatalogItemId = useEditorStore((s) => s.placingCatalogItemId);
  const measureStart = useEditorStore((s) => s.measureStart);
  const setCommandPaletteOpen = useEditorStore((s) => s.setCommandPaletteOpen);

  let text =
    'W Wall · R Room · D Door · N Window · M Measure · 1 / 2 View · Tab Zen';
  if (calibrationActive) {
    text = 'Calibration active — click 2 known endpoints · Esc to cancel';
  } else if (activeTool === 'view') {
    text = 'Pure View Mode — selection locked · Orbit, pan & zoom freely · Press V to edit';
  } else if (placingCatalogItemId) {
    text = 'Click floor, table, or wall to place · R Rotate 90° · Shift Free move · Esc Cancel';
  } else if (activeTool === 'measure') {
    text = measureStart
      ? 'Click second 3D point on floor, wall, or furniture · Esc Clear'
      : 'Click first 3D point to measure distance · Esc Return to Select';
  } else if (selection?.kind === 'item') {
    text = 'Drag to reposition with wall/surface snap · Click any gap pill to edit · R Rotate 90° · Shift Free move';
  } else if (activeTool === 'wall' && wallChainStart) {
    text =
      'Click next corner · Type length + Enter (e.g. 420) · Hold Shift for 15° · Double-click or Esc to end';
  } else if (activeTool === 'wall') {
    text = 'Click start corner to draw walls · Esc to return to Select';
  } else if (activeTool === 'room') {
    text = 'Drag diagonally to create a 4-wall room enclosure · Esc to cancel';
  } else if (activeTool === 'door' || activeTool === 'window') {
    text = `Hover over any wall and click to snap a ${activeTool} cleanly`;
  } else if (activeTool === 'stair') {
    text = 'Click anywhere on the floor to place a straight staircase (auto-cuts slab above)';
  } else if (activeTool === 'cutout') {
    text = 'Click to add a rectangular floor slab opening';
  }

  return (
    <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#E5E2DC] bg-[#FFFFFF]/88 px-3.5 py-1 text-[11px] font-medium text-[#57534E] shadow-xs backdrop-blur-xs">
      <span className="whitespace-nowrap">{text}</span>
      <button
        type="button"
        onClick={() => setCommandPaletteOpen(true)}
        className="pointer-events-auto rounded bg-[#EFECE6] px-1.5 py-0.5 font-mono-num text-[10.5px] font-semibold text-[#18181B] hover:bg-[#E5E2DC]"
      >
        ⌘K
      </button>
    </div>
  );
}
