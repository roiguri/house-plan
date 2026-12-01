import { Compass, Footprints, Plus, Sun, Trash2, X } from 'lucide-react';
import {
  MAX_ACTIVE_ITEM_LIGHTS,
  getFloorPlacedItems,
  kelvinToHexColor,
  type LightFixtureKind,
  type SunSettings,
} from '@house-plan/shared';
import { useEditorStore, useActiveFloor } from '../store/useEditorStore';

function formatHours(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m === 60 ? 0 : m).padStart(2, '0')}`;
}

const PRESETS: Array<{ id: SunSettings['environmentPreset']; label: string }> = [
  { id: 'clear_daylight', label: 'Daylight' },
  { id: 'golden_hour', label: 'Golden Hr' },
  { id: 'soft_overcast', label: 'Overcast' },
  { id: 'evening_interior', label: 'Evening' },
];

export function LightingStudyPanel() {
  const project = useEditorStore((s) => s.project);
  const activeFloor = useActiveFloor();
  const lightingPanelOpen = useEditorStore((s) => s.lightingPanelOpen);
  const setLightingPanelOpen = useEditorStore((s) => s.setLightingPanelOpen);
  const updateSunSettings = useEditorStore((s) => s.updateSunSettings);
  const setNorthAngleDeg = useEditorStore((s) => s.setNorthAngleDeg);
  const addLightFixture = useEditorStore((s) => s.addLightFixture);
  const updateLightFixture = useEditorStore((s) => s.updateLightFixture);
  const deleteLightFixture = useEditorStore((s) => s.deleteLightFixture);
  const updatePlacedItem = useEditorStore((s) => s.updatePlacedItem);
  const setSelection = useEditorStore((s) => s.setSelection);
  const selection = useEditorStore((s) => s.selection);

  if (!lightingPanelOpen || !project || !activeFloor) return null;

  const sun: SunSettings = project.sunSettings ?? {
    timeOfDayHours: 14.5,
    intensity: 1.35,
    environmentPreset: 'clear_daylight',
    shadowsEnabled: true,
  };
  const lights = activeFloor.lights ?? [];
  const lampItems = getFloorPlacedItems(project, activeFloor.id).filter(
    (item) => item.light !== undefined,
  );
  const activeLampCount = lampItems.filter((item) => item.lightOn !== false).length;
  const cappedLampCount = Math.max(0, activeLampCount - MAX_ACTIVE_ITEM_LIGHTS);

  return (
    <aside
      data-testid="lighting-study-panel"
      className="z-20 flex h-full w-[280px] shrink-0 flex-col border-l border-[#E5E2DC] bg-[#F7F6F3]"
    >
      <div className="flex items-center justify-between border-b border-[#E5E2DC] px-3.5 py-2.5">
        <div className="flex items-center gap-1.5">
          <Sun className="h-4 w-4 text-[#D97706]" />
          <h2 className="text-[12.5px] font-semibold text-[#18181B]">Lighting & Sun Study</h2>
        </div>
        <button
          type="button"
          onClick={() => setLightingPanelOpen(false)}
          className="rounded p-1 text-[#57534E] hover:bg-[#EFECE6] hover:text-[#18181B]"
          aria-label="Close Lighting Panel"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Sun Time & North Compass */}
        <div className="space-y-3 rounded-lg border border-[#E5E2DC] bg-white p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
              Sun Position
            </span>
            <span className="font-mono text-[12px] font-semibold tabular-nums text-[#18181B]">
              {formatHours(sun.timeOfDayHours)}
            </span>
          </div>

          <div>
            <input
              type="range"
              min={6}
              max={20.5}
              step={0.25}
              value={sun.timeOfDayHours}
              onChange={(e) => updateSunSettings({ timeOfDayHours: Number(e.target.value) })}
              className="w-full accent-[#2F5FD0]"
              aria-label="Time of Day"
            />
            <div className="flex justify-between font-mono text-[10px] text-[#8C877E]">
              <span>06:00</span>
              <span>12:00</span>
              <span>18:00</span>
              <span>20:30</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#57534E]">
                <Compass className="h-3.5 w-3.5" />
                North Orientation
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#18181B]">
                {project.northAngleDeg}°
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={355}
              step={5}
              value={project.northAngleDeg}
              onChange={(e) => setNorthAngleDeg(Number(e.target.value))}
              className="w-full accent-[#2F5FD0]"
              aria-label="North Angle"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-medium text-[#57534E]">Sun Intensity</span>
              <span className="font-mono text-[11px] tabular-nums text-[#18181B]">
                {sun.intensity.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={2.4}
              step={0.05}
              value={sun.intensity}
              onChange={(e) => updateSunSettings({ intensity: Number(e.target.value) })}
              className="w-full accent-[#2F5FD0]"
            />
          </div>

          {/* Environment Presets */}
          <div>
            <div className="text-[11px] font-medium text-[#57534E] mb-1.5">Sky / Mood Preset</div>
            <div className="grid grid-cols-2 gap-1">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => updateSunSettings({ environmentPreset: p.id })}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                    sun.environmentPreset === p.id
                      ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                      : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E] hover:text-[#18181B]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between pt-1 text-[11.5px] text-[#18181B] cursor-pointer">
            <span>Cast Sun Shadows</span>
            <input
              type="checkbox"
              checked={sun.shadowsEnabled}
              onChange={(e) => updateSunSettings({ shadowsEnabled: e.target.checked })}
              className="accent-[#2F5FD0]"
            />
          </label>
        </div>

        {/* Indoor Light Fixtures */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
              Indoor Fixtures ({lights.length})
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ['pendant', 'Pendant'],
                ['recessed_spot', 'Recessed'],
                ['wall_sconce', 'Sconce'],
                ['floor_lamp', 'Floor Lamp'],
              ] as Array<[LightFixtureKind, string]>
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                data-testid={`add-light-${kind}`}
                onClick={() => addLightFixture(kind)}
                className="flex items-center justify-center gap-1 rounded-lg border border-[#E5E2DC] bg-white px-2 py-1.5 text-[11px] font-medium text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0]"
              >
                <Plus className="h-3 w-3" />
                {label}
              </button>
            ))}
          </div>

          {lights.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#D4D0C7] p-3 text-center text-[11px] text-[#8C877E]">
              Add pendants, recessed spots, or floor lamps to preview evening interior lighting.
            </div>
          ) : (
            <div className="space-y-1.5">
              {lights.map((light) => {
                const isSelected = selection?.kind === 'light' && selection.id === light.id;
                const swatch = kelvinToHexColor(light.kelvin);
                return (
                  <div
                    key={light.id}
                    onClick={() => setSelection({ kind: 'light', id: light.id })}
                    className={`rounded-lg border p-2 cursor-pointer transition ${
                      isSelected
                        ? 'border-[#2F5FD0] bg-[#EDF2FA]/50'
                        : 'border-[#E5E2DC] bg-white hover:border-[#D4D0C7]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                          style={{ backgroundColor: light.enabled ? swatch : '#D4D0C7' }}
                        />
                        <span className="truncate text-[11.5px] font-medium text-[#18181B]">
                          {light.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateLightFixture(light.id, { enabled: !light.enabled });
                          }}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            light.enabled
                              ? 'bg-[#FEF3C7] text-[#B45309]'
                              : 'bg-[#EFECE6] text-[#8C877E]'
                          }`}
                        >
                          {light.enabled ? 'On' : 'Off'}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteLightFixture(light.id);
                          }}
                          className="rounded p-0.5 text-[#8C877E] hover:text-[#C83232]"
                          aria-label="Delete fixture"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[10px] tabular-nums text-[#57534E]">
                      <span>{light.kelvin}K</span>
                      <span>{light.lumens} lm</span>
                      <span>+{(light.elevationMm / 10).toFixed(0)} cm</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Placed Lighting-Category Lamps */}
        <div className="space-y-2 border-t border-[#E5E2DC] pt-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
              Lamps ({lampItems.length})
            </span>
          </div>

          {cappedLampCount > 0 && (
            <div className="rounded-md border border-[#B45309]/30 bg-[#FEF3C7]/70 px-2 py-1.5 text-[10.5px] text-[#92400E]">
              {cappedLampCount} {cappedLampCount === 1 ? 'lamp' : 'lamps'} glowing without light — cap{' '}
              {MAX_ACTIVE_ITEM_LIGHTS}
            </div>
          )}

          {lampItems.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#D4D0C7] p-3 text-center text-[11px] text-[#8C877E]">
              Placed lamps with a light source will appear here for per-lamp switching and dimming.
            </div>
          ) : (
            <div className="space-y-1.5">
              {lampItems.map((lamp) => {
                const light = lamp.light!;
                const isSelected = selection?.kind === 'item' && selection.id === lamp.id;
                const isOn = lamp.lightOn !== false;
                const effectiveLumens = lamp.lightLumensOverride ?? light.lumens;
                const swatch = kelvinToHexColor(light.kelvin);
                return (
                  <div
                    key={lamp.id}
                    onClick={() => setSelection({ kind: 'item', id: lamp.id })}
                    className={`rounded-lg border p-2 cursor-pointer transition space-y-1.5 ${
                      isSelected
                        ? 'border-[#2F5FD0] bg-[#EDF2FA]/50'
                        : 'border-[#E5E2DC] bg-white hover:border-[#D4D0C7]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                          style={{ backgroundColor: isOn ? swatch : '#D4D0C7' }}
                        />
                        <span className="truncate text-[11.5px] font-medium text-[#18181B]">
                          {lamp.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updatePlacedItem(lamp.id, { lightOn: !isOn });
                        }}
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          isOn
                            ? 'bg-[#FEF3C7] text-[#B45309]'
                            : 'bg-[#EFECE6] text-[#8C877E]'
                        }`}
                      >
                        {isOn ? 'On' : 'Off'}
                      </button>
                    </div>
                    <div
                      className="space-y-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-[#57534E]">
                        <span>{light.kelvin}K</span>
                        <span>{effectiveLumens} lm</span>
                        {lamp.lightLumensOverride !== undefined && (
                          <button
                            type="button"
                            onClick={() =>
                              updatePlacedItem(lamp.id, { lightLumensOverride: undefined })
                            }
                            className="font-sans text-[10px] font-medium text-[#2F5FD0] hover:underline"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={2500}
                        step={25}
                        aria-label={`${lamp.name} lumens`}
                        value={Math.min(2500, effectiveLumens)}
                        onChange={(e) =>
                          updatePlacedItem(lamp.id, {
                            lightLumensOverride: Number(e.target.value),
                          })
                        }
                        className="h-1.5 w-full cursor-pointer accent-[#2F5FD0]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

export function WalkthroughHud() {
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const setCameraMode = useEditorStore((s) => s.setCameraMode);
  const eyeHeightMm = useEditorStore((s) => s.walkthroughEyeHeightMm);
  const setEyeHeightMm = useEditorStore((s) => s.setWalkthroughEyeHeightMm);

  if (cameraMode !== 'walk') return null;

  return (
    <div
      data-testid="walkthrough-hud"
      className="pointer-events-auto absolute bottom-12 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[#E5E2DC] bg-[#FFFFFF]/95 px-4 py-1.5 text-[11.5px] text-[#18181B] shadow-md backdrop-blur-xs"
    >
      <span className="inline-flex items-center gap-1.5 font-semibold text-[#2F5FD0]">
        <Footprints className="h-3.5 w-3.5" />
        Walk Mode
      </span>
      <span className="h-3.5 w-px bg-[#E5E2DC]" />
      <label className="inline-flex items-center gap-1.5 text-[#57534E]">
        <span>Eye</span>
        <input
          type="range"
          min={1200}
          max={2000}
          step={50}
          value={eyeHeightMm}
          onChange={(e) => setEyeHeightMm(Number(e.target.value))}
          className="w-16 accent-[#2F5FD0]"
        />
        <span className="font-mono text-[11px] tabular-nums text-[#18181B]">
          {Math.round(eyeHeightMm / 10)} cm
        </span>
      </label>
      <span className="h-3.5 w-px bg-[#E5E2DC]" />
      <span className="text-[#57534E]">WASD Move · Drag Look · Click Doors/Lamps</span>
      <button
        type="button"
        onClick={() => setCameraMode('orbit')}
        className="rounded-full bg-[#1C1917] px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#333]"
      >
        Exit (Esc)
      </button>
    </div>
  );
}
