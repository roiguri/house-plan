import { FileUp, PenLine, Square } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

export function EmptyCanvasOverlay() {
  const project = useEditorStore((s) => s.project);
  const calibrationActive = useEditorStore((s) => s.calibration.active);
  const activeTool = useEditorStore((s) => s.activeTool);
  const setTool = useEditorStore((s) => s.setTool);
  const setLeftTab = useEditorStore((s) => s.setLeftTab);

  if (!project || calibrationActive || activeTool !== 'select') return null;

  const activeFloor =
    project.floors.find((f) => f.id === project.activeFloorId) ?? project.floors[0];
  if (!activeFloor || activeFloor.walls.length > 0 || activeFloor.blueprint) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
      <div className="pointer-events-auto max-w-md rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF]/92 p-6 text-center shadow-sm backdrop-blur-sm">
        <div className="text-[15px] font-semibold tracking-[-0.01em] text-[#18181B]">
          Start Designing {activeFloor.name}
        </div>
        <p className="mt-1 text-[12.5px] text-[#57534E]">
          Trace an architectural plan, draw exact millimeter walls, or drag out a starter room footprint.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setTool('wall')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1917] px-3 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#2F2A26]"
          >
            <PenLine className="h-3.5 w-3.5" />
            Draw First Wall
          </button>
          <button
            type="button"
            onClick={() => setTool('room')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3 py-1.5 text-[12.5px] font-medium text-[#18181B] hover:bg-[#F7F6F3]"
          >
            <Square className="h-3.5 w-3.5" />
            Drag Room
          </button>
          <button
            type="button"
            onClick={() => setLeftTab('blueprint')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3 py-1.5 text-[12.5px] font-medium text-[#18181B] hover:bg-[#F7F6F3]"
          >
            <FileUp className="h-3.5 w-3.5" />
            Import Blueprint
          </button>
        </div>
      </div>
    </div>
  );
}
