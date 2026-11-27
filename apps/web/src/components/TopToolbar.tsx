import { useState, type ComponentType } from 'react';
import {
  AppWindow,
  ChevronLeft,
  DoorOpen,
  EyeOff,
  HelpCircle,
  Maximize2,
  MousePointer2,
  PenLine,
  Redo2,
  Scissors,
  Square,
  Undo2,
} from 'lucide-react';
import type { UnitSystem } from '@house-plan/shared';
import { useEditorStore, type ToolId } from '../store/useEditorStore';

function StairIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 20h4v-4h4v-4h4V8h4" />
    </svg>
  );
}

const TOOLS: Array<{ id: ToolId; label: string; keyHint: string; icon: ComponentType<{ className?: string }> }> = [
  { id: 'select', label: 'Select', keyHint: 'V', icon: MousePointer2 },
  { id: 'wall', label: 'Wall', keyHint: 'W', icon: PenLine },
  { id: 'room', label: 'Room', keyHint: 'R', icon: Square },
  { id: 'door', label: 'Door', keyHint: 'D', icon: DoorOpen },
  { id: 'window', label: 'Window', keyHint: 'N', icon: AppWindow },
  { id: 'stair', label: 'Stair', keyHint: 'S', icon: StairIcon },
  { id: 'cutout', label: 'Cutout', keyHint: 'C', icon: Scissors },
];

export function TopToolbar() {
  const project = useEditorStore((s) => s.project);
  const saveState = useEditorStore((s) => s.saveState);
  const pastCount = useEditorStore((s) => s.past.length);
  const futureCount = useEditorStore((s) => s.future.length);
  const activeTool = useEditorStore((s) => s.activeTool);
  const cameraMode = useEditorStore((s) => s.cameraMode);

  const closeProject = useEditorStore((s) => s.closeProject);
  const setProjectName = useEditorStore((s) => s.setProjectName);
  const setUnitSystem = useEditorStore((s) => s.setUnitSystem);
  const setTool = useEditorStore((s) => s.setTool);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setCameraMode = useEditorStore((s) => s.setCameraMode);
  const triggerFitCamera = useEditorStore((s) => s.triggerFitCamera);
  const setShortcutsOpen = useEditorStore((s) => s.setShortcutsOpen);
  const toggleZenMode = useEditorStore((s) => s.toggleZenMode);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  if (!project) return null;

  return (
    <header className="z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#E5E2DC] bg-[#FFFFFF] px-3">
      {/* Left: Back + Editable Project Name + Save Indicator */}
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => void closeProject()}
          title="Back to Projects"
          aria-label="Back to Projects"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#57534E] transition-colors hover:bg-[#F7F6F3] hover:text-[#18181B]"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        {editingName ? (
          <input
            type="text"
            autoFocus
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => {
              setProjectName(nameDraft);
              setEditingName(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setProjectName(nameDraft);
                setEditingName(false);
              } else if (e.key === 'Escape') {
                setEditingName(false);
              }
            }}
            className="w-40 rounded border border-[#2F5FD0] bg-[#FFFFFF] px-2 py-0.5 text-[13px] font-semibold text-[#18181B]"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setNameDraft(project.name);
              setEditingName(true);
            }}
            title="Click to rename project"
            className="max-w-[165px] truncate rounded px-1.5 py-1 text-[13px] font-semibold tracking-[-0.01em] text-[#18181B] hover:bg-[#F7F6F3] xl:max-w-[220px]"
          >
            {project.name}
          </button>
        )}

        <span
          className={`hidden items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium xl:inline-flex ${
            saveState === 'saving'
              ? 'bg-[#B45309]/10 text-[#B45309]'
              : saveState === 'error'
                ? 'bg-[#C83232]/10 text-[#C83232]'
                : 'bg-[#1E7F5C]/10 text-[#1E7F5C]'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              saveState === 'saving'
                ? 'bg-[#B45309]'
                : saveState === 'error'
                  ? 'bg-[#C83232]'
                  : 'bg-[#1E7F5C]'
            }`}
          />
          {saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Error' : 'Saved'}
        </span>
      </div>

      {/* Center: Compact Tool Dock + Undo/Redo */}
      <div className="flex items-center gap-1.5">
        <div
          role="toolbar"
          aria-label="CAD Drawing Tools"
          className="flex items-center rounded-lg bg-[#EFECE6] p-0.5"
        >
          {TOOLS.map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTool(t.id)}
                title={`${t.label} (${t.keyHint})`}
                aria-pressed={active}
                className={`flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium transition-all ${
                  active
                    ? 'bg-[#1C1917] text-white shadow-xs'
                    : 'text-[#57534E] hover:text-[#18181B]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden lg:inline">{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] p-0.5">
          <button
            type="button"
            onClick={undo}
            disabled={pastCount === 0}
            title="Undo (⌘Z)"
            aria-label="Undo"
            className="rounded p-1.5 text-[#57534E] transition-colors hover:bg-[#F7F6F3] hover:text-[#18181B] disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={futureCount === 0}
            title="Redo (⌘⇧Z)"
            aria-label="Redo"
            className="rounded p-1.5 text-[#57534E] transition-colors hover:bg-[#F7F6F3] hover:text-[#18181B] disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Right: Camera Switch, Fit, Units, Shortcuts, Zen */}
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="flex items-center rounded-lg bg-[#EFECE6] p-0.5">
          <button
            type="button"
            onClick={() => setCameraMode('orbit')}
            aria-pressed={cameraMode === 'orbit'}
            className={`rounded-md px-2.5 py-1 text-[12px] font-medium transition-all ${
              cameraMode === 'orbit'
                ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                : 'text-[#57534E] hover:text-[#18181B]'
            }`}
          >
            3D
          </button>
          <button
            type="button"
            onClick={() => setCameraMode('top')}
            aria-pressed={cameraMode === 'top'}
            className={`rounded-md px-2.5 py-1 text-[12px] font-medium transition-all ${
              cameraMode === 'top'
                ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                : 'text-[#57534E] hover:text-[#18181B]'
            }`}
          >
            Plan
          </button>
        </div>

        <button
          type="button"
          onClick={triggerFitCamera}
          title="Fit to Plan (F)"
          aria-label="Fit camera to floorplan"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E2DC] bg-[#FFFFFF] text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>

        <select
          aria-label="Measurement Unit"
          value={project.unitSystem}
          onChange={(e) => setUnitSystem(e.target.value as UnitSystem)}
          className="font-mono-num h-8 rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-2 text-[12px] font-medium text-[#18181B] hover:border-[#D4D0C7]"
        >
          <option value="cm">cm</option>
          <option value="m">m</option>
          <option value="mm">mm</option>
          <option value="imperial">ft·in</option>
        </select>

        <button
          type="button"
          onClick={() => setShortcutsOpen(true)}
          title="Keyboard Shortcuts (?)"
          aria-label="Keyboard Shortcuts"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E2DC] bg-[#FFFFFF] text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleZenMode}
          title="Zen Mode (Tab)"
          className="flex h-8 items-center gap-1 rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 text-[12px] font-medium text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
        >
          <EyeOff className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Zen</span>
        </button>
      </div>
    </header>
  );
}
