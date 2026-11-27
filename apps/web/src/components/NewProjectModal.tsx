import { useState } from 'react';
import { FileUp, Grid2x2, Ruler, Sparkles, X } from 'lucide-react';
import { formatArea, formatLength, type Project, type UnitSystem } from '@house-plan/shared';
import { apiClient } from '../api/client';
import { prepareBlueprintFile } from '../utils/pdfToPng';
import { useEditorStore } from '../store/useEditorStore';
import { LengthInput } from './LengthInput';

export type NewProjectInitialTab = 'dimensions' | 'blueprint' | 'blank';

interface NewProjectModalProps {
  initialTab: NewProjectInitialTab;
  onClose: () => void;
  onCreated: (
    project: Project,
    options?: { startInTopPlan?: boolean; leftTab?: 'floors' | 'blueprint' },
  ) => void;
}

export function NewProjectModal({ initialTab, onClose, onCreated }: NewProjectModalProps) {
  const pushToast = useEditorStore((s) => s.pushToast);

  const [tab, setTab] = useState<NewProjectInitialTab>(initialTab);
  const [name, setName] = useState('Untitled Residence');
  const [unitSystem, setUnitSystem] = useState<UnitSystem>('cm');
  const [floorCount, setFloorCount] = useState(1);
  const [ceilingHeightMm, setCeilingHeightMm] = useState(2700);
  const [widthMm, setWidthMm] = useState(9000);
  const [depthMm, setDepthMm] = useState(7000);
  const [blueprintFile, setBlueprintFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (tab === 'blueprint' && !blueprintFile) {
      pushToast('warning', 'Choose a PNG, JPEG, WebP, or PDF floor plan first.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiClient.createProject({
        name: name.trim(),
        unitSystem,
        floorCount: tab === 'dimensions' ? floorCount : 1,
        defaultWallHeightMm: ceilingHeightMm,
        starterRoom: tab === 'dimensions' ? { widthMm, depthMm } : undefined,
      });

      if (tab === 'blueprint' && blueprintFile) {
        const prepared = await prepareBlueprintFile(blueprintFile);
        const uploaded = await apiClient.uploadBlueprint(
          created.id,
          prepared.blob,
          prepared.widthPx,
          prepared.heightPx,
          prepared.originalName,
        );
        const wPx = uploaded.widthPx ?? prepared.widthPx;
        const hPx = uploaded.heightPx ?? prepared.heightPx;
        const mmPerPixel = Math.max(1, 14_000 / Math.max(wPx, 1));
        const activeFloorId = created.activeFloorId;
        const updated = await apiClient.updateProject({
          ...created,
          floors: created.floors.map((f) =>
            f.id === activeFloorId
              ? {
                  ...f,
                  blueprint: {
                    assetId: uploaded.assetId,
                    url: uploaded.url,
                    originalFileName: uploaded.originalFileName,
                    imageWidthPx: wPx,
                    imageHeightPx: hPx,
                    mmPerPixel,
                    offsetXMm: 0,
                    offsetZMm: 0,
                    rotationDeg: 0,
                    opacity: 0.65,
                    visible: true,
                    locked: false,
                  },
                }
              : f,
          ),
        });
        onCreated(updated, { startInTopPlan: true, leftTab: 'blueprint' });
        pushToast('success', 'Blueprint ready — click Calibrate Scale to set real scale.');
        return;
      }

      onCreated(created, { startInTopPlan: false, leftTab: 'floors' });
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to create project.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoadDemo = async () => {
    setSubmitting(true);
    try {
      const demo = await apiClient.createDemoProject();
      onCreated(demo);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to load demo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/30 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-project-title"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF]"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E2DC] px-6 py-4">
          <h2 id="new-project-title" className="text-[16px] font-semibold tracking-[-0.02em] text-[#18181B]">
            New Architectural Project
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6">
          {/* Segmented start mode selector matching Mockup 03 */}
          <div className="mb-5 grid grid-cols-3 gap-1 rounded-lg bg-[#EFECE6] p-1">
            {[
              { id: 'dimensions' as const, label: 'From Dimensions', icon: Ruler },
              { id: 'blueprint' as const, label: 'Import Blueprint', icon: FileUp },
              { id: 'blank' as const, label: 'Blank Grid', icon: Grid2x2 },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-all ${
                    active
                      ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                      : 'text-[#57534E] hover:text-[#18181B]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[12px] font-medium text-[#57534E]">
                  Project Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-1.5 text-[13.5px] font-medium text-[#18181B] focus:border-[#2F5FD0] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#57534E]">
                  Display Units
                </label>
                <select
                  value={unitSystem}
                  onChange={(e) => setUnitSystem(e.target.value as UnitSystem)}
                  className="w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[13px] font-medium text-[#18181B] focus:border-[#2F5FD0] focus:bg-[#FFFFFF]"
                >
                  <option value="cm">Centimeters (cm)</option>
                  <option value="m">Meters (m)</option>
                  <option value="mm">Millimeters (mm)</option>
                  <option value="imperial">Feet & Inches (ft·in)</option>
                </select>
              </div>
            </div>

            {tab === 'dimensions' && (
              <div className="grid grid-cols-1 gap-5 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/70 p-4 sm:grid-cols-2">
                <div className="space-y-3">
                  <LengthInput
                    label="Outer Width"
                    valueMm={widthMm}
                    unitSystem={unitSystem}
                    minMm={2000}
                    maxMm={40_000}
                    stepMm={100}
                    onChangeMm={setWidthMm}
                  />
                  <LengthInput
                    label="Outer Depth"
                    valueMm={depthMm}
                    unitSystem={unitSystem}
                    minMm={2000}
                    maxMm={40_000}
                    stepMm={100}
                    onChangeMm={setDepthMm}
                  />
                  <LengthInput
                    label="Ceiling Height"
                    valueMm={ceilingHeightMm}
                    unitSystem={unitSystem}
                    minMm={2000}
                    maxMm={5000}
                    stepMm={50}
                    onChangeMm={setCeilingHeightMm}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[#57534E]">Floors</span>
                    <div className="flex rounded-md bg-[#EFECE6] p-0.5">
                      {[1, 2].map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setFloorCount(count)}
                          className={`rounded px-3 py-1 text-[12px] font-medium ${
                            floorCount === count
                              ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {count} {count === 1 ? 'Floor' : 'Floors'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Live schematic footprint preview */}
                <div className="flex flex-col items-center justify-center rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] p-3">
                  <svg viewBox="0 0 180 120" className="h-24 w-full">
                    {(() => {
                      const ratio = Math.max(0.4, Math.min(2.2, widthMm / Math.max(depthMm, 1)));
                      const boxW = ratio >= 1 ? 110 : 80 * ratio;
                      const boxH = ratio >= 1 ? 80 / ratio : 80;
                      const x = (180 - boxW) / 2;
                      const y = (120 - boxH) / 2;
                      return (
                        <g>
                          <rect
                            x={x}
                            y={y}
                            width={boxW}
                            height={boxH}
                            fill="#F7F6F3"
                            stroke="#1C1917"
                            strokeWidth="2.4"
                          />
                          <text
                            x="90"
                            y={y - 6}
                            textAnchor="middle"
                            fontSize="9.5"
                            fill="#2F5FD0"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {formatLength(widthMm, unitSystem)}
                          </text>
                          <text
                            x={x + boxW + 6}
                            y="63"
                            textAnchor="start"
                            fontSize="9.5"
                            fill="#2F5FD0"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {formatLength(depthMm, unitSystem)}
                          </text>
                        </g>
                      );
                    })()}
                  </svg>
                  <div className="font-mono-num text-[11px] font-medium text-[#57534E]">
                    Footprint: {formatArea(widthMm * depthMm, unitSystem)}
                  </div>
                </div>
              </div>
            )}

            {tab === 'blueprint' && (
              <div className="space-y-3">
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#D4D0C7] bg-[#F7F6F3]/80 px-6 py-7 text-center transition-colors hover:border-[#2F5FD0] hover:bg-[#FFFFFF]">
                  <FileUp className="mb-2 h-7 w-7 text-[#57534E]" />
                  <div className="text-[13.5px] font-semibold text-[#18181B]">
                    {blueprintFile ? blueprintFile.name : 'Choose a PNG, JPEG, WebP, or PDF file'}
                  </div>
                  <p className="mt-1 text-[12px] text-[#57534E]">
                    PDF page 1 is converted automatically in-browser and opened in Top-Down Plan for 2-point calibration.
                  </p>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const picked = e.target.files?.[0] ?? null;
                      setBlueprintFile(picked);
                      if (picked && name === 'Untitled Residence') {
                        const base = picked.name.replace(/\.[^.]+$/, '');
                        if (base) setName(base);
                      }
                    }}
                  />
                </label>

                <div className="flex items-center justify-between rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-3.5 py-2">
                  <span className="text-[12px] text-[#57534E]">
                    No floor plan handy? Try our scaled architectural sample:
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/samples/sample-blueprint.png');
                      const blob = await res.blob();
                      const sample = new File([blob], 'sample-apartment-blueprint.png', {
                        type: 'image/png',
                      });
                      setBlueprintFile(sample);
                      setName('Sample Blueprint Plan');
                    }}
                    className="shrink-0 rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1 text-[12px] font-medium text-[#18181B] hover:border-[#D4D0C7] hover:bg-[#EFECE6]"
                  >
                    Use Sample Plan
                  </button>
                </div>
              </div>
            )}

            {tab === 'blank' && (
              <div className="rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/70 p-4">
                <LengthInput
                  label="Default Ceiling Height"
                  valueMm={ceilingHeightMm}
                  unitSystem={unitSystem}
                  minMm={2000}
                  maxMm={5000}
                  stepMm={50}
                  onChangeMm={setCeilingHeightMm}
                />
                <p className="mt-2.5 text-[12px] text-[#57534E]">
                  Starts with an open 10 cm / 1 m millimeter drafting grid ready for wall drawing (`W`) or room rectangles (`R`).
                </p>
              </div>
            )}
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-[#E5E2DC] pt-4">
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#57534E] hover:text-[#18181B]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#C7A27C]" />
              Or load Demo Residence
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3.5 py-2 text-[13px] font-medium text-[#57534E] hover:bg-[#F7F6F3]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#1C1917] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#2F2A26] disabled:opacity-50"
              >
                {submitting ? 'Creating…' : tab === 'blueprint' ? 'Import & Calibrate' : 'Create Project'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
