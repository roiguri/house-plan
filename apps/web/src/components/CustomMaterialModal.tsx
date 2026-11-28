import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Paintbrush, Sparkles, X } from 'lucide-react';
import type { MaterialCategory } from '@house-plan/shared';
import { useEditorStore } from '../store/useEditorStore';

const GROUT_SWATCHES = [
  { label: 'Warm White', hex: '#F2EFE9' },
  { label: 'Warm Gray', hex: '#D1CCC3' },
  { label: 'Stone', hex: '#9E9990' },
  { label: 'Charcoal', hex: '#3A3835' },
];

const TILE_PRESETS = [
  { label: '60×60 cm', wCm: 60, hCm: 60 },
  { label: '60×120 cm', wCm: 60, hCm: 120 },
  { label: '30×60 cm', wCm: 30, hCm: 60 },
  { label: '20×120 Plank', wCm: 20, hCm: 120 },
];

export function CustomMaterialModal() {
  const open = useEditorStore((s) => s.customMaterialModalOpen);
  const setOpen = useEditorStore((s) => s.setCustomMaterialModalOpen);
  const createCustomPhotoMaterial = useEditorStore((s) => s.createCustomPhotoMaterial);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [name, setName] = useState('Custom Porcelain Tile');
  const [category, setCategory] = useState<MaterialCategory>('tile');
  const [tileWidthCm, setTileWidthCm] = useState('60');
  const [tileHeightCm, setTileHeightCm] = useState('120');
  const [groutWidthMm, setGroutWidthMm] = useState(2);
  const [groutColor, setGroutColor] = useState('#D1CCC3');
  const [roughness, setRoughness] = useState(0.55);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  if (!open) return null;

  const widthMm = Math.max(50, Math.round((parseFloat(tileWidthCm) || 60) * 10));
  const heightMm = Math.max(50, Math.round((parseFloat(tileHeightCm) || 60) * 10));

  async function handleSubmit(activatePaint: boolean) {
    if (!file || submitting) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('name', name.trim() || 'Custom Material');
      fd.append('category', category);
      fd.append('tileWidthMm', String(widthMm));
      fd.append('tileHeightMm', String(heightMm));
      fd.append('groutWidthMm', String(groutWidthMm));
      fd.append('groutColorHex', groutColor);
      fd.append('roughness', String(roughness));
      fd.append('metalness', '0');
      await createCustomPhotoMaterial(fd, activatePaint);
      setFile(null);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        className="w-full max-w-[740px] rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] shadow-xl overflow-hidden"
        role="dialog"
        aria-label="Create Custom Material from Photo"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E2DC] px-5 py-3.5">
          <div>
            <h2 className="text-[15px] font-semibold text-[#18181B]">
              Create Custom Material from Photo
            </h2>
            <p className="text-[12px] text-[#57534E]">
              Upload a tile, parquet, stone, or paint swatch photo and set its real-world scale.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 p-5">
          {/* Left: Upload + Real-Scale Inputs */}
          <div className="space-y-3.5">
            <div>
              <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                Material Photo (PNG, JPG, WebP)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                data-testid="custom-material-file-input"
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  if (picked) {
                    setFile(picked);
                    const base = picked.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
                    if (base.length > 2) {
                      setName(base.charAt(0).toUpperCase() + base.slice(1));
                    }
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#D4D0C7] bg-[#F7F6F3] px-3 py-4 text-[12px] font-medium text-[#57534E] hover:border-[#2F5FD0] hover:text-[#2F5FD0] transition"
              >
                <ImagePlus className="h-4 w-4" />
                {file ? file.name : 'Choose Tile / Surface Photo…'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                  Sample Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-md border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-[12px] text-[#18181B]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as MaterialCategory)}
                  className="w-full rounded-md border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-[12px] text-[#18181B]"
                >
                  <option value="tile">Tile</option>
                  <option value="stone">Stone</option>
                  <option value="wood">Wood</option>
                  <option value="plaster">Plaster</option>
                  <option value="paint">Paint</option>
                  <option value="fabric">Fabric</option>
                  <option value="metal">Metal</option>
                  <option value="glass">Glass</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-[#57534E]">
                  Real Tile Dimensions (cm)
                </label>
                <div className="flex gap-1">
                  {TILE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setTileWidthCm(String(p.wCm));
                        setTileHeightCm(String(p.hCm));
                      }}
                      className="rounded border border-[#E5E2DC] bg-[#F7F6F3] px-1.5 py-0.5 text-[10px] font-mono text-[#57534E] hover:border-[#2F5FD0] hover:text-[#2F5FD0]"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="relative">
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={tileWidthCm}
                    onChange={(e) => setTileWidthCm(e.target.value)}
                    className="w-full rounded-md border border-[#E5E2DC] bg-white px-2.5 py-1.5 pr-8 font-mono text-[12px] tabular-nums text-[#18181B]"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] text-[#8C877E]">
                    cm
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={tileHeightCm}
                    onChange={(e) => setTileHeightCm(e.target.value)}
                    className="w-full rounded-md border border-[#E5E2DC] bg-white px-2.5 py-1.5 pr-8 font-mono text-[12px] tabular-nums text-[#18181B]"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] text-[#8C877E]">
                    cm
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-[#57534E]">
                    Grout Width
                  </label>
                  <span className="font-mono text-[11px] tabular-nums text-[#18181B]">
                    {groutWidthMm} mm
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={1}
                  value={groutWidthMm}
                  onChange={(e) => setGroutWidthMm(Number(e.target.value))}
                  className="w-full accent-[#2F5FD0]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                  Grout Tone
                </label>
                <div className="flex items-center gap-1.5">
                  {GROUT_SWATCHES.map((g) => (
                    <button
                      key={g.hex}
                      type="button"
                      title={g.label}
                      onClick={() => setGroutColor(g.hex)}
                      className={`h-6 w-6 rounded-full border-2 transition ${
                        groutColor === g.hex
                          ? 'border-[#2F5FD0] scale-110'
                          : 'border-[#E5E2DC]'
                      }`}
                      style={{ backgroundColor: g.hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-[#57534E]">
                  Surface Roughness
                </label>
                <span className="font-mono text-[11px] tabular-nums text-[#18181B]">
                  {roughness.toFixed(2)} ({roughness < 0.35 ? 'Glossy' : roughness < 0.7 ? 'Satin' : 'Matte'})
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.98}
                step={0.05}
                value={roughness}
                onChange={(e) => setRoughness(Number(e.target.value))}
                className="w-full accent-[#2F5FD0]"
              />
            </div>
          </div>

          {/* Right: Live 2x2 Real-Scale Preview */}
          <div className="flex flex-col rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] p-3.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                2×2 Seamless Tile Preview
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#8C877E]">
                {(widthMm / 10).toFixed(0)} × {(heightMm / 10).toFixed(0)} cm
              </span>
            </div>
            <div
              className="relative flex-1 min-h-[220px] rounded-md border border-[#E5E2DC] overflow-hidden grid grid-cols-2 grid-rows-2"
              style={{
                backgroundColor: groutColor,
                gap: `${Math.max(0, groutWidthMm)}px`,
                padding: `${Math.max(0, groutWidthMm)}px`,
              }}
            >
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="w-full h-full bg-[#E5DFD5] bg-cover bg-center"
                  style={
                    previewUrl
                      ? { backgroundImage: `url(${previewUrl})` }
                      : undefined
                  }
                />
              ))}
              {!previewUrl && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-white/75 text-[12px] text-[#57534E]">
                  <Sparkles className="h-5 w-5 mb-1 text-[#2F5FD0]" />
                  Upload a photo to preview real-scale tiling
                </div>
              )}
            </div>
            <p className="mt-2 text-[11px] text-[#8C877E]">
              Applied directly to walls, floors &amp; matched baseboards using world-meter UVs.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[#E5E2DC] bg-[#F7F6F3] px-5 py-3">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-md border border-[#E5E2DC] bg-white px-3 py-1.5 text-[12px] font-medium text-[#57534E] hover:bg-[#EFECE6]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!file || submitting}
            onClick={() => void handleSubmit(false)}
            className="rounded-md border border-[#E5E2DC] bg-white px-3 py-1.5 text-[12px] font-medium text-[#18181B] hover:bg-[#EFECE6] disabled:opacity-45"
          >
            Save to Sample Library
          </button>
          <button
            type="button"
            disabled={!file || submitting}
            onClick={() => void handleSubmit(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2F5FD0] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#244EB2] disabled:opacity-45"
          >
            <Paintbrush className="h-3.5 w-3.5" />
            {submitting ? 'Saving…' : 'Save & Paint Surface'}
          </button>
        </div>
      </div>
    </div>
  );
}
