import { Lightbulb, Moon, Sun, Sunrise, Sunset, X } from 'lucide-react';
import {
  getFloorPlacedItems,
  kelvinToHexColor,
  type Floor,
  type Project,
  type SunSettings,
} from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';

interface MobileLightingSheetProps {
  open: boolean;
  onClose: () => void;
  project: Project;
  activeFloor: Floor;
  embedded?: boolean;
}

function formatHours(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m === 60 ? 0 : m).padStart(2, '0')}`;
}

const TIME_PRESETS: Array<{
  id: string;
  label: string;
  hours: number;
  preset: SunSettings['environmentPreset'];
  intensity: number;
  icon: typeof Sun;
}> = [
  { id: 'morning', label: 'Morning', hours: 8.5, preset: 'clear_daylight', intensity: 1.25, icon: Sunrise },
  { id: 'noon', label: 'Noon', hours: 13.0, preset: 'clear_daylight', intensity: 1.45, icon: Sun },
  { id: 'sunset', label: 'Sunset', hours: 17.75, preset: 'golden_hour', intensity: 1.15, icon: Sunset },
  { id: 'evening', label: 'Evening', hours: 20.5, preset: 'evening_interior', intensity: 0.45, icon: Moon },
];

export function MobileLightingSheet({
  open,
  onClose,
  project,
  activeFloor,
  embedded = false,
}: MobileLightingSheetProps) {
  const updateSunSettings = useEditorStore((s) => s.updateSunSettings);
  const setNorthAngleDeg = useEditorStore((s) => s.setNorthAngleDeg);
  const updateLightFixture = useEditorStore((s) => s.updateLightFixture);
  const updatePlacedItem = useEditorStore((s) => s.updatePlacedItem);

  if (!open) return null;

  const sun: SunSettings = project.sunSettings ?? {
    timeOfDayHours: 14.5,
    intensity: 1.35,
    environmentPreset: 'clear_daylight',
    shadowsEnabled: true,
  };
  const fixtures = activeFloor.lights ?? [];
  const lampItems = getFloorPlacedItems(project, activeFloor.id).filter(
    (item) => item.light !== undefined,
  );

  const body = (
    <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5 pb-6">
        {/* 4 Time-of-Day Preset Cards */}
        <div className="grid grid-cols-4 gap-1.5">
          {TIME_PRESETS.map((p) => {
            const Icon = p.icon;
            const active =
              sun.environmentPreset === p.preset && Math.abs(sun.timeOfDayHours - p.hours) < 1.25;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  updateSunSettings({
                    timeOfDayHours: p.hours,
                    environmentPreset: p.preset,
                    intensity: p.intensity,
                  })
                }
                className={`flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-[#D97706] bg-[#FEF3C7] text-[#92400E]'
                    : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{p.label}</span>
              </button>
            );
          })}
        </div>

        {/* Sun Time & North Direction Sliders */}
        <div className="space-y-3 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] p-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11.5px] font-semibold text-[#57534E]">
              <span>Sun Time</span>
              <span className="font-mono tabular-nums text-[#18181B]">
                {formatHours(sun.timeOfDayHours)}
              </span>
            </div>
            <input
              type="range"
              min={6}
              max={20.5}
              step={0.25}
              aria-label="Sun time of day"
              value={sun.timeOfDayHours}
              onChange={(e) => updateSunSettings({ timeOfDayHours: Number(e.target.value) })}
              className="h-2 w-full accent-[#D97706]"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11.5px] font-semibold text-[#57534E]">
              <span>Sun Angle (North)</span>
              <span className="font-mono tabular-nums text-[#18181B]">
                {Math.round(project.northAngleDeg ?? 0)}°
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={355}
              step={5}
              aria-label="North angle degrees"
              value={project.northAngleDeg ?? 0}
              onChange={(e) => setNorthAngleDeg(Number(e.target.value))}
              className="h-2 w-full accent-[#2F5FD0]"
            />
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <span className="text-[12px] font-medium text-[#57534E]">Cast Sun Shadows</span>
            <button
              type="button"
              onClick={() => updateSunSettings({ shadowsEnabled: !sun.shadowsEnabled })}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                sun.shadowsEnabled
                  ? 'bg-[#2F5FD0] text-white'
                  : 'bg-[#E5E2DC] text-[#57534E]'
              }`}
            >
              {sun.shadowsEnabled ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        {/* Placed Lamps */}
        {lampItems.length > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
              Lamps ({lampItems.length})
            </div>
            <div className="space-y-2">
              {lampItems.map((lamp) => {
                const isOn = lamp.lightOn !== false;
                const effectiveLumens = lamp.lightLumensOverride ?? lamp.light!.lumens;
                const swatch = kelvinToHexColor(lamp.light!.kelvin);
                return (
                  <div
                    key={lamp.id}
                    className="space-y-2 rounded-xl border border-[#E5E2DC] bg-white p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                          style={{ backgroundColor: isOn ? swatch : '#D4D0C7' }}
                        />
                        <span className="truncate text-[12.5px] font-semibold text-[#18181B]">
                          {lamp.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => updatePlacedItem(lamp.id, { lightOn: !isOn })}
                        className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold ${
                          isOn
                            ? 'bg-[#FEF3C7] text-[#B45309]'
                            : 'bg-[#EFECE6] text-[#8C877E]'
                        }`}
                      >
                        {isOn ? 'On' : 'Off'}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={50}
                        max={2500}
                        step={25}
                        aria-label={`${lamp.name} brightness`}
                        value={Math.min(2500, effectiveLumens)}
                        onChange={(e) =>
                          updatePlacedItem(lamp.id, {
                            lightLumensOverride: Number(e.target.value),
                          })
                        }
                        className="h-1.5 flex-1 accent-[#D97706]"
                      />
                      <span className="w-14 text-right font-mono text-[10.5px] tabular-nums text-[#57534E]">
                        {effectiveLumens} lm
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Ceiling Fixtures */}
        {fixtures.length > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
              Ceiling Fixtures ({fixtures.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {fixtures.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => updateLightFixture(f.id, { enabled: !f.enabled })}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold ${
                    f.enabled
                      ? 'border-[#D97706]/50 bg-[#FEF3C7] text-[#92400E]'
                      : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#8C877E]'
                  }`}
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>{f.name || f.kind}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
  );

  if (embedded) return body;

  return (
    <div
      data-testid="mobile-lighting-sheet"
      className="pointer-events-auto absolute right-0 bottom-0 left-0 z-30 flex max-h-[58vh] flex-col rounded-t-2xl border-t border-[#E5E2DC] bg-[#FFFFFF]/98 shadow-2xl backdrop-blur-md"
    >
      <div className="flex shrink-0 flex-col items-center border-b border-[#EFECE6] px-4 pt-2 pb-2.5">
        <div className="mb-2 h-1 w-10 rounded-full bg-[#D4D0C7]" />
        <div className="flex w-full items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#18181B]">
            <Sun className="h-4 w-4 text-[#D97706]" />
            Lighting &amp; Sun
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lighting sheet"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F7F6F3] text-[#57534E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      {body}
    </div>
  );
}
