import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ImagePlus,
  Paintbrush,
  Pencil,
  Search,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import type { Cc0CatalogEntry, MaterialCategory, MaterialPack, MaterialSource } from '@house-plan/shared';
import { apiClient } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';

type MaterialSubTab = 'mine' | 'library' | 'builder' | 'cc0';

interface TypeSpecConfig {
  category: MaterialCategory;
  label: string;
  hasDimensions: boolean;
  hasGrout: boolean;
  dimLabel: string;
  sizePresets: Array<{ label: string; wCm: number; hCm: number }>;
  defaultWCm: number;
  defaultHCm: number;
  defaultGroutMm: number;
  defaultRoughness: number;
  swatches: Array<{ name: string; hex: string }>;
}

const MATERIAL_TYPE_SPECS: TypeSpecConfig[] = [
  {
    category: 'tile',
    label: 'Porcelain / Ceramic Tile',
    hasDimensions: true,
    hasGrout: true,
    dimLabel: 'Tile Size (cm)',
    sizePresets: [
      { label: '30×30', wCm: 30, hCm: 30 },
      { label: '60×60', wCm: 60, hCm: 60 },
      { label: '60×120', wCm: 60, hCm: 120 },
      { label: '80×80', wCm: 80, hCm: 80 },
      { label: '100×100', wCm: 100, hCm: 100 },
    ],
    defaultWCm: 60,
    defaultHCm: 120,
    defaultGroutMm: 2,
    defaultRoughness: 0.45,
    swatches: [
      { name: 'Warm Ivory', hex: '#EDE8DF' },
      { name: 'Travertine Sand', hex: '#DDD3C2' },
      { name: 'Warm Greige', hex: '#CFC8BC' },
      { name: 'Dove Gray', hex: '#C2C0BC' },
      { name: 'Slate Stone', hex: '#7A7C7E' },
      { name: 'Terracotta Clay', hex: '#C47E62' },
      { name: 'Sage Ceramic', hex: '#B7C4B4' },
      { name: 'Charcoal', hex: '#3F4042' },
    ],
  },
  {
    category: 'wood',
    label: 'Wood / Parquet Plank',
    hasDimensions: true,
    hasGrout: false,
    dimLabel: 'Plank Size (cm)',
    sizePresets: [
      { label: '14×120', wCm: 14, hCm: 120 },
      { label: '19×180', wCm: 19, hCm: 180 },
      { label: '22×220', wCm: 22, hCm: 220 },
      { label: '9×60 Strip', wCm: 9, hCm: 60 },
    ],
    defaultWCm: 19,
    defaultHCm: 180,
    defaultGroutMm: 0,
    defaultRoughness: 0.56,
    swatches: [
      { name: 'Nordic Ash', hex: '#DFD2BE' },
      { name: 'White Oak', hex: '#CBB18D' },
      { name: 'Natural Oak', hex: '#B9956B' },
      { name: 'Honey Oak', hex: '#A87C4F' },
      { name: 'Warm Teak', hex: '#8F6240' },
      { name: 'Smoked Walnut', hex: '#634A3B' },
      { name: 'Espresso Oak', hex: '#46362E' },
    ],
  },
  {
    category: 'stone',
    label: 'Natural Stone / Terrazzo',
    hasDimensions: true,
    hasGrout: true,
    dimLabel: 'Slab / Tile Size (cm)',
    sizePresets: [
      { label: '60×60', wCm: 60, hCm: 60 },
      { label: '60×120', wCm: 60, hCm: 120 },
      { label: '100×100', wCm: 100, hCm: 100 },
      { label: '120×240', wCm: 120, hCm: 240 },
    ],
    defaultWCm: 80,
    defaultHCm: 80,
    defaultGroutMm: 1,
    defaultRoughness: 0.42,
    swatches: [
      { name: 'Carrara White', hex: '#EFEFEB' },
      { name: 'Limestone Cream', hex: '#E0D9CA' },
      { name: 'Warm Terrazzo', hex: '#D6D0C4' },
      { name: 'Pietra Gray', hex: '#8A8985' },
      { name: 'Basalt Dark', hex: '#4B4C4D' },
    ],
  },
  {
    category: 'plaster',
    label: 'Microcement / Plaster',
    hasDimensions: false,
    hasGrout: false,
    dimLabel: 'Seamless',
    sizePresets: [],
    defaultWCm: 120,
    defaultHCm: 120,
    defaultGroutMm: 0,
    defaultRoughness: 0.84,
    swatches: [
      { name: 'Warm Alabaster', hex: '#F3F0EA' },
      { name: 'Limewash Sand', hex: '#E4DCCE' },
      { name: 'Raw Microcement', hex: '#C8C3B9' },
      { name: 'Concrete Mist', hex: '#B3B1AC' },
      { name: 'Warm Taupe', hex: '#A49B8E' },
    ],
  },
  {
    category: 'paint',
    label: 'Matte / Satin Paint',
    hasDimensions: false,
    hasGrout: false,
    dimLabel: 'Seamless',
    sizePresets: [],
    defaultWCm: 100,
    defaultHCm: 100,
    defaultGroutMm: 0,
    defaultRoughness: 0.86,
    swatches: [
      { name: 'Pure Warm White', hex: '#FAF9F6' },
      { name: 'Alabaster', hex: '#F2EFE9' },
      { name: 'Architectural Sage', hex: '#C7CFC2' },
      { name: 'Soft Sand', hex: '#DFD6C7' },
      { name: 'Dusty Blue', hex: '#BAC7D4' },
      { name: 'Muted Clay', hex: '#CFA897' },
      { name: 'Deep Charcoal', hex: '#3B3D40' },
    ],
  },
  {
    category: 'fabric',
    label: 'Carpet / Woven Textile',
    hasDimensions: false,
    hasGrout: false,
    dimLabel: 'Seamless',
    sizePresets: [],
    defaultWCm: 100,
    defaultHCm: 100,
    defaultGroutMm: 0,
    defaultRoughness: 0.94,
    swatches: [
      { name: 'Oatmeal Bouclé', hex: '#E3DDD2' },
      { name: 'Warm Wool', hex: '#CEC6B8' },
      { name: 'Heather Gray', hex: '#AFAEA9' },
      { name: 'Slate Weave', hex: '#6F7174' },
    ],
  },
];

const GROUT_COLORS = [
  { label: 'Ivory', hex: '#EFECE6' },
  { label: 'Warm Gray', hex: '#D1CCC3' },
  { label: 'Cement', hex: '#9E9990' },
  { label: 'Charcoal', hex: '#3F4042' },
];

export function MaterialsTabContent() {
  const materials = useEditorStore((s) => s.materials);
  const activePaintMaterialId = useEditorStore((s) => s.activePaintMaterialId);
  const setActivePaintMaterialId = useEditorStore((s) => s.setActivePaintMaterialId);
  const setCustomMaterialModalOpen = useEditorStore((s) => s.setCustomMaterialModalOpen);
  const createProceduralMaterial = useEditorStore((s) => s.createProceduralMaterial);
  const downloadCc0Material = useEditorStore((s) => s.downloadCc0Material);
  const renameMaterial = useEditorStore((s) => s.renameMaterial);
  const deleteMaterial = useEditorStore((s) => s.deleteMaterial);
  const loadMaterials = useEditorStore((s) => s.loadMaterials);

  const [subTab, setSubTab] = useState<MaterialSubTab>('mine');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MaterialCategory>('all');
  const [search, setSearch] = useState('');
  const [cc0List, setCc0List] = useState<Cc0CatalogEntry[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Parametric Material Builder state (separates Type, Color, and Type-Specific Specs)
  const [builderType, setBuilderType] = useState<MaterialCategory>('tile');
  const [builderName, setBuilderName] = useState('');
  const [builderBasedOn, setBuilderBasedOn] = useState<string | null>(null);
  const [builderSource, setBuilderSource] = useState<MaterialSource>('procedural');
  const [builderDiffuseUrl, setBuilderDiffuseUrl] = useState<string | undefined>(undefined);
  const [builderNormalUrl, setBuilderNormalUrl] = useState<string | undefined>(undefined);
  const [builderRoughnessUrl, setBuilderRoughnessUrl] = useState<string | undefined>(undefined);
  const [builderAccentHex, setBuilderAccentHex] = useState<string | undefined>(undefined);
  const [builderColorHex, setBuilderColorHex] = useState('#DDD3C2');
  const [builderColorName, setBuilderColorName] = useState('Travertine Sand');
  const [builderWCm, setBuilderWCm] = useState('60');
  const [builderHCm, setBuilderHCm] = useState('120');
  const [builderGroutMm, setBuilderGroutMm] = useState(2);
  const [builderGroutHex, setBuilderGroutHex] = useState('#D1CCC3');
  const [builderRoughness, setBuilderRoughness] = useState(0.45);
  const [creatingCustom, setCreatingCustom] = useState(false);

  const activeSpec =
    MATERIAL_TYPE_SPECS.find((t) => t.category === builderType) ?? MATERIAL_TYPE_SPECS[0]!;

  function clearBuilderClone() {
    setBuilderBasedOn(null);
    setBuilderSource('procedural');
    setBuilderDiffuseUrl(undefined);
    setBuilderNormalUrl(undefined);
    setBuilderRoughnessUrl(undefined);
    setBuilderAccentHex(undefined);
  }

  function startBuilderFromMaterial(pack: MaterialPack) {
    const matchedSpec =
      MATERIAL_TYPE_SPECS.find((t) => t.category === pack.category) ?? MATERIAL_TYPE_SPECS[0]!;
    setBuilderType(matchedSpec.category);
    setBuilderName(`${pack.name} Copy`);
    setBuilderBasedOn(pack.name);
    setBuilderSource(pack.diffuseUrl ? pack.source : 'procedural');
    setBuilderDiffuseUrl(pack.diffuseUrl);
    setBuilderNormalUrl(pack.normalUrl);
    setBuilderRoughnessUrl(pack.roughnessUrl);
    setBuilderAccentHex(pack.accentHex);
    setBuilderColorHex(pack.colorHex);
    setBuilderColorName(pack.name);
    setBuilderWCm(String(Math.round(pack.tileWidthMm / 10)));
    setBuilderHCm(String(Math.round(pack.tileHeightMm / 10)));
    setBuilderGroutMm(pack.groutWidthMm);
    setBuilderGroutHex(pack.groutColorHex);
    setBuilderRoughness(pack.roughness);
    setSubTab('builder');
  }

  function handleSelectBuilderType(cat: MaterialCategory) {
    const spec = MATERIAL_TYPE_SPECS.find((t) => t.category === cat);
    if (!spec) return;
    setBuilderType(cat);
    setBuilderWCm(String(spec.defaultWCm));
    setBuilderHCm(String(spec.defaultHCm));
    setBuilderGroutMm(spec.defaultGroutMm);
    setBuilderRoughness(spec.defaultRoughness);
    if (spec.swatches[0] && !builderBasedOn) {
      setBuilderColorHex(spec.swatches[0].hex);
      setBuilderColorName(spec.swatches[0].name);
    }
  }

  useEffect(() => {
    if (materials.length === 0) {
      void loadMaterials();
    }
  }, [materials.length, loadMaterials]);

  useEffect(() => {
    if (subTab !== 'cc0') return;
    let active = true;
    void apiClient
      .searchCc0Materials(search)
      .then((res) => {
        if (active) setCc0List(res);
      })
      .catch(() => {
        if (active) setCc0List([]);
      });
    return () => {
      active = false;
    };
  }, [subTab, search]);

  const activePack = materials.find((m) => m.id === activePaintMaterialId) ?? null;
  const myMaterialsCount = materials.filter((m) => !m.isBuiltIn).length;

  const filteredMaterials = materials.filter((m) => {
    if (subTab === 'mine' && m.isBuiltIn) return false;
    if (subTab === 'library' && !m.isBuiltIn) return false;
    if ((subTab === 'library' || subTab === 'mine') && categoryFilter !== 'all' && m.category !== categoryFilter) {
      return false;
    }
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q);
  });

  async function handleCreateFromBuilder() {
    if (creatingCustom) return;
    setCreatingCustom(true);
    try {
      const wMm = Math.max(50, Math.round((parseFloat(builderWCm) || activeSpec.defaultWCm) * 10));
      const hMm = Math.max(50, Math.round((parseFloat(builderHCm) || activeSpec.defaultHCm) * 10));
      const sizeSuffix = activeSpec.hasDimensions ? ` ${Math.round(wMm / 10)}×${Math.round(hMm / 10)}` : '';
      const shortType =
        activeSpec.category === 'tile'
          ? 'Tile'
          : activeSpec.category === 'wood'
            ? 'Wood'
            : activeSpec.category === 'stone'
              ? 'Stone'
              : activeSpec.category === 'plaster'
                ? 'Microcement'
                : activeSpec.category === 'fabric'
                  ? 'Carpet'
                  : 'Paint';
      const finalName = builderName.trim() || `${builderColorName} ${shortType}${sizeSuffix}`.trim();
      await createProceduralMaterial(
        {
          name: finalName,
          category: activeSpec.category,
          source: builderDiffuseUrl ? builderSource : 'procedural',
          colorHex: builderColorHex,
          accentHex: builderAccentHex,
          roughness: builderRoughness,
          metalness: 0.02,
          tileWidthMm: wMm,
          tileHeightMm: hMm,
          groutWidthMm: activeSpec.hasGrout ? builderGroutMm : 0,
          groutColorHex: builderGroutHex,
          diffuseUrl: builderDiffuseUrl,
          normalUrl: builderNormalUrl,
          roughnessUrl: builderRoughnessUrl,
        },
        true,
      );
      setBuilderName('');
      clearBuilderClone();
      setSubTab('mine');
    } finally {
      setCreatingCustom(false);
    }
  }

  function renderSwatchCard(pack: MaterialPack) {
    const isActive = activePaintMaterialId === pack.id;
    const isRenaming = renamingId === pack.id;
    return (
      <div
        key={pack.id}
        className={`group relative flex flex-col rounded-lg border p-1.5 text-left transition cursor-pointer ${
          isActive
            ? 'border-[#2F5FD0] bg-[#EDF2FA] ring-1 ring-[#2F5FD0]'
            : 'border-[#E5E2DC] bg-white hover:border-[#D4D0C7]'
        }`}
        onClick={() => {
          if (!isRenaming) setActivePaintMaterialId(isActive ? null : pack.id);
        }}
      >
        <div
          className="relative h-14 w-full rounded-md border border-black/10 overflow-hidden bg-cover bg-center"
          style={{
            backgroundColor: pack.colorHex,
            backgroundImage: pack.diffuseUrl ? `url(${pack.diffuseUrl})` : undefined,
          }}
        >
          {isActive && (
            <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#2F5FD0] text-white">
              <Check className="h-2.5 w-2.5" />
            </span>
          )}
          <div className="absolute left-1 top-1 hidden group-hover:flex items-center gap-0.5">
            <button
              type="button"
              title="Copy to Builder (edit size, grout, or color)"
              onClick={(e) => {
                e.stopPropagation();
                startBuilderFromMaterial(pack);
              }}
              className="flex h-5 w-5 items-center justify-center rounded bg-black/60 text-white hover:bg-[#2F5FD0]"
            >
              <Copy className="h-2.5 w-2.5" />
            </button>
            {!pack.isBuiltIn && (
              <>
                <button
                  type="button"
                  title="Rename material"
                  onClick={(e) => {
                    e.stopPropagation();
                    setRenamingId(pack.id);
                    setRenameDraft(pack.name);
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded bg-black/60 text-white hover:bg-[#2F5FD0]"
                >
                  <Pencil className="h-2.5 w-2.5" />
                </button>
                <button
                  type="button"
                  title="Delete material"
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteMaterial(pack.id);
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded bg-black/60 text-white hover:bg-red-600"
                >
                  <Trash2 className="h-2.5 w-2.5" />
                </button>
              </>
            )}
          </div>
        </div>
        {isRenaming ? (
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              await renameMaterial(pack.id, renameDraft);
              setRenamingId(null);
            }}
            className="mt-1.5 flex gap-1"
          >
            <input
              type="text"
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setRenamingId(null);
              }}
              className="min-w-0 flex-1 rounded border border-[#2F5FD0] bg-white px-1 py-0.5 text-[10.5px] text-[#18181B]"
            />
            <button
              type="submit"
              className="rounded bg-[#1C1917] px-1.5 py-0.5 text-[9.5px] font-semibold text-white"
            >
              OK
            </button>
          </form>
        ) : (
          <div className="mt-1.5 truncate text-[11px] font-medium text-[#18181B]">
            {pack.name}
          </div>
        )}
        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#8C877E]">
          <span>
            {(pack.tileWidthMm / 10).toFixed(0)}×{(pack.tileHeightMm / 10).toFixed(0)} cm
          </span>
          <span className="capitalize">{pack.category}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Custom Photo CTA + Sub-tabs */}
      <div className="p-2.5 border-b border-[#E5E2DC] space-y-2">
        <button
          type="button"
          data-testid="open-custom-material-btn"
          onClick={() => setCustomMaterialModalOpen(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#2F5FD0] px-2.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#244EB2] transition"
        >
          <ImagePlus className="h-3.5 w-3.5" />
          + Custom Tile / Photo
        </button>

        {/* Sub-tabs */}
        <div className="grid grid-cols-4 rounded-md bg-[#EFECE6] p-0.5 text-[10px]">
          {(
            [
              ['mine', `My (${myMaterialsCount})`],
              ['library', 'Starter'],
              ['builder', 'Builder'],
              ['cc0', 'Free CC0'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              data-testid={`materials-subtab-${key}`}
              onClick={() => setSubTab(key)}
              className={`rounded py-1 font-medium transition ${
                subTab === key
                  ? 'bg-white text-[#18181B] shadow-xs'
                  : 'text-[#57534E] hover:text-[#18181B]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search + Category filter for My Library / Starter / CC0 */}
        {subTab !== 'builder' && (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C877E]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter materials..."
                className="w-full rounded-md border border-[#E5E2DC] bg-white py-1 pl-7 pr-2 text-[11px] text-[#18181B]"
              />
            </div>

            {(subTab === 'library' || subTab === 'mine') && (
              <div className="flex gap-1 overflow-x-auto pb-0.5">
                {(
                  [
                    ['all', 'All'],
                    ['tile', 'Tile'],
                    ['wood', 'Wood'],
                    ['stone', 'Stone'],
                    ['plaster', 'Plaster'],
                    ['paint', 'Paint'],
                    ['fabric', 'Carpet'],
                  ] as const
                ).map(([cat, label]) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium transition ${
                      categoryFilter === cat
                        ? 'bg-[#1C1917] text-white'
                        : 'border border-[#E5E2DC] bg-white text-[#57534E] hover:text-[#18181B]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Active Paint Banner */}
      {activePack && (
        <div className="mx-2.5 mt-2 flex items-center justify-between rounded-md border border-[#2F5FD0]/30 bg-[#EDF2FA] px-2.5 py-1.5 text-[11px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <Paintbrush className="h-3.5 w-3.5 shrink-0 text-[#2F5FD0]" />
            <span className="truncate font-medium text-[#2F5FD0]">
              Paint: {activePack.name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActivePaintMaterialId(null)}
            className="ml-1 rounded p-0.5 text-[#2F5FD0] hover:bg-white/60"
            title="Exit paint mode (Esc)"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-2.5">
        {subTab === 'builder' ? (
          <div className="space-y-3">
            {builderBasedOn && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-[#2F5FD0]/30 bg-[#EDF2FA] px-2 py-1.5 text-[10.5px]">
                <span className="truncate text-[#2F5FD0]">
                  Based on: <strong className="font-semibold">{builderBasedOn}</strong>
                  {builderDiffuseUrl ? ' (photo texture kept)' : ''}
                </span>
                <button
                  type="button"
                  onClick={clearBuilderClone}
                  className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium text-[#2F5FD0] hover:bg-white/70"
                  title="Detach from source texture"
                >
                  Reset
                </button>
              </div>
            )}

            {/* Material Name */}
            <div>
              <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-[#57534E]">
                Material Name
              </label>
              <input
                type="text"
                value={builderName}
                onChange={(e) => setBuilderName(e.target.value)}
                placeholder={`e.g. Bathroom ${builderColorName} Tile`}
                className="w-full rounded-md border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-[12px] text-[#18181B] placeholder:text-[#8C877E] focus:border-[#2F5FD0] focus:outline-none"
              />
            </div>

            {/* Step 1: Material Type */}
            <div>
              <label className="mb-1 flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wide text-[#57534E]">
                <Sliders className="h-3 w-3" />
                1. Material Type
              </label>
              <select
                value={builderType}
                onChange={(e) => handleSelectBuilderType(e.target.value as MaterialCategory)}
                className="w-full rounded-md border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#18181B]"
              >
                {MATERIAL_TYPE_SPECS.map((t) => (
                  <option key={t.category} value={t.category}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Step 2: Color / Tone (independent of type) */}
            <div>
              <div className="mb-1 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wide text-[#57534E]">
                <span>2. Color / Tone</span>
                <span className="font-normal normal-case text-[#18181B]">{builderColorName}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeSpec.swatches.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.name}
                    onClick={() => {
                      setBuilderColorHex(sw.hex);
                      setBuilderColorName(sw.name);
                    }}
                    className={`h-6 w-6 rounded-full border-2 transition ${
                      builderColorHex.toLowerCase() === sw.hex.toLowerCase()
                        ? 'border-[#2F5FD0] scale-110'
                        : 'border-[#D4D0C7]'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                ))}
                <label
                  title="Pick any custom hex color"
                  className="flex h-6 items-center gap-1 rounded-full border border-[#E5E2DC] bg-white px-2 text-[10px] font-medium text-[#57534E] cursor-pointer hover:border-[#2F5FD0]"
                >
                  <input
                    type="color"
                    value={builderColorHex}
                    onChange={(e) => {
                      setBuilderColorHex(e.target.value.toUpperCase());
                      setBuilderColorName('Custom');
                    }}
                    className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                  />
                  Hex
                </label>
              </div>
            </div>

            {/* Step 3: Type-Specific Specs */}
            <div className="space-y-2.5 rounded-lg border border-[#E5E2DC] bg-white p-2.5">
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[#57534E]">
                3. {activeSpec.category === 'tile' ? 'Tile' : activeSpec.category === 'wood' ? 'Plank' : 'Surface'} Specs
              </div>

              {activeSpec.hasDimensions && (
                <div>
                  <div className="mb-1 text-[11px] font-medium text-[#57534E]">
                    {activeSpec.dimLabel}
                  </div>
                  <div className="mb-1.5 flex flex-wrap gap-1">
                    {activeSpec.sizePresets.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setBuilderWCm(String(p.wCm));
                          setBuilderHCm(String(p.hCm));
                        }}
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                          builderWCm === String(p.wCm) && builderHCm === String(p.hCm)
                            ? 'border-[#2F5FD0] bg-[#EDF2FA] font-semibold text-[#2F5FD0]'
                            : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="relative">
                      <input
                        type="number"
                        min={5}
                        max={400}
                        value={builderWCm}
                        onChange={(e) => setBuilderWCm(e.target.value)}
                        className="w-full rounded border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 pr-7 font-mono text-[11.5px] tabular-nums text-[#18181B]"
                      />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[10px] text-[#8C877E]">
                        cm
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        min={5}
                        max={400}
                        value={builderHCm}
                        onChange={(e) => setBuilderHCm(e.target.value)}
                        className="w-full rounded border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 pr-7 font-mono text-[11.5px] tabular-nums text-[#18181B]"
                      />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[10px] text-[#8C877E]">
                        cm
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {activeSpec.hasGrout && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[#57534E]">
                    <span>Grout Width</span>
                    <span className="font-mono text-[11px] tabular-nums text-[#18181B]">
                      {builderGroutMm} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={8}
                    step={1}
                    value={builderGroutMm}
                    onChange={(e) => setBuilderGroutMm(Number(e.target.value))}
                    className="w-full accent-[#2F5FD0]"
                  />
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10.5px] text-[#57534E]">Grout:</span>
                    {GROUT_COLORS.map((g) => (
                      <button
                        key={g.hex}
                        type="button"
                        title={g.label}
                        onClick={() => setBuilderGroutHex(g.hex)}
                        className={`h-4 w-4 rounded-full border ${
                          builderGroutHex === g.hex ? 'border-[#2F5FD0] ring-1 ring-[#2F5FD0]' : 'border-[#D4D0C7]'
                        }`}
                        style={{ backgroundColor: g.hex }}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between text-[11px] text-[#57534E]">
                  <span>Finish / Sheen</span>
                  <span className="font-mono text-[10.5px] tabular-nums text-[#18181B]">
                    {builderRoughness < 0.3 ? 'Polished' : builderRoughness < 0.65 ? 'Satin' : 'Matte'}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.12}
                  max={0.96}
                  step={0.04}
                  value={builderRoughness}
                  onChange={(e) => setBuilderRoughness(Number(e.target.value))}
                  className="w-full accent-[#2F5FD0]"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={creatingCustom}
              onClick={() => void handleCreateFromBuilder()}
              className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#1C1917] px-3 py-2 text-[12px] font-medium text-white hover:bg-[#333] disabled:opacity-50"
            >
              <Paintbrush className="h-3.5 w-3.5" />
              {creatingCustom ? 'Creating…' : 'Create & Paint Surface'}
            </button>
          </div>
        ) : subTab === 'cc0' ? (
          <div className="space-y-2">
            {cc0List.map((entry) => {
              const cachedPack = materials.find((m) => m.cc0AssetId === entry.cc0AssetId);
              const isBusy = downloadingId === entry.cc0AssetId;
              return (
                <div
                  key={entry.cc0AssetId}
                  className="flex items-center gap-2.5 rounded-lg border border-[#E5E2DC] bg-white p-2"
                >
                  <div
                    className="h-10 w-10 shrink-0 rounded-md border border-black/10"
                    style={{ backgroundColor: entry.colorHex }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-medium text-[#18181B]">
                      {entry.name}
                    </div>
                    <div className="font-mono text-[10px] tabular-nums text-[#8C877E]">
                      {(entry.tileWidthMm / 10).toFixed(0)}×{(entry.tileHeightMm / 10).toFixed(0)} cm · CC0
                    </div>
                  </div>
                  {cachedPack ? (
                    <button
                      type="button"
                      onClick={() => setActivePaintMaterialId(cachedPack.id)}
                      className="rounded border border-[#2F5FD0]/40 bg-[#EDF2FA] px-2 py-1 text-[10px] font-medium text-[#2F5FD0]"
                    >
                      Paint
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setDownloadingId(entry.cc0AssetId);
                        try {
                          await downloadCc0Material(entry.cc0AssetId);
                        } finally {
                          setDownloadingId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 text-[10px] font-medium text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0] disabled:opacity-50"
                    >
                      <Download className="h-3 w-3" />
                      {isBusy ? '…' : 'Cache'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ) : filteredMaterials.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#D4D0C7] p-4 text-center text-[11px] text-[#57534E]">
            {subTab === 'mine'
              ? 'Your library is empty. Upload a photo tile, build one in Builder, or cache a Free CC0 texture.'
              : 'No materials match your filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {filteredMaterials.map(renderSwatchCard)}
          </div>
        )}
      </div>
    </div>
  );
}
