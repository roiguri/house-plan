import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  CatalogCategorySchema,
  MountTypeSchema,
  ParametricRecipeSchema,
  type CatalogCategory,
  type CurrencyCode,
  type MountType,
  type ParametricRecipe,
} from '@house-plan/shared';
import { useEditorStore } from '../store/useEditorStore';
import { LengthInput } from './LengthInput';

const COLOR_PRESETS = [
  { label: 'Warm Oat', primary: '#E4DDD2', accent: '#C7A27C' },
  { label: 'Natural Oak', primary: '#C7A27C', accent: '#4A4640' },
  { label: 'Warm Chalk', primary: '#F2F0EB', accent: '#C7A27C' },
  { label: 'Stainless', primary: '#D6D3CD', accent: '#6B655D' },
  { label: 'Vitreous White', primary: '#FAF9F6', accent: '#D8D3CA' },
];

export function CreateCatalogItemModal() {
  const open = useEditorStore((s) => s.createCatalogModalOpen);
  const editingId = useEditorStore((s) => s.editingCatalogItemId);
  const catalogItems = useEditorStore((s) => s.catalogItems);
  const project = useEditorStore((s) => s.project);

  const closeCreateCatalogModal = useEditorStore((s) => s.closeCreateCatalogModal);
  const createCatalogItem = useEditorStore((s) => s.createCatalogItem);
  const updateCatalogItem = useEditorStore((s) => s.updateCatalogItem);
  const startPlacingCatalogItem = useEditorStore((s) => s.startPlacingCatalogItem);

  const editingItem = editingId
    ? catalogItems.find((c) => c.id === editingId) ?? null
    : null;

  const [name, setName] = useState('Custom Furniture Piece');
  const [category, setCategory] = useState<CatalogCategory>('seating');
  const [recipe, setRecipe] = useState<ParametricRecipe>('generic_box');
  const [mountType, setMountType] = useState<MountType>('floor');
  const [widthMm, setWidthMm] = useState(1200);
  const [depthMm, setDepthMm] = useState(700);
  const [heightMm, setHeightMm] = useState(800);
  const [defaultElevationMm, setDefaultElevationMm] = useState(0);
  const [frontClearanceMm, setFrontClearanceMm] = useState(0);
  const [primaryColor, setPrimaryColor] = useState('#E4DDD2');
  const [accentColor, setAccentColor] = useState('#C7A27C');
  const [priceStr, setPriceStr] = useState('450');
  const [currency, setCurrency] = useState<CurrencyCode>('EUR');
  const [brand, setBrand] = useState('');
  const [store, setStore] = useState('');
  const [productUrl, setProductUrl] = useState('');
  const [materialSpec, setMaterialSpec] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setName(editingItem.name);
      setCategory(editingItem.category);
      setRecipe(editingItem.recipe);
      setMountType(editingItem.mountType);
      setWidthMm(editingItem.widthMm);
      setDepthMm(editingItem.depthMm);
      setHeightMm(editingItem.heightMm);
      setDefaultElevationMm(editingItem.defaultElevationMm);
      setFrontClearanceMm(editingItem.clearanceZones.frontMm ?? 0);
      setPrimaryColor(editingItem.primaryColor);
      setAccentColor(editingItem.accentColor);
      setPriceStr(
        editingItem.priceCents !== undefined ? String((editingItem.priceCents / 100).toFixed(0)) : '',
      );
      setCurrency(editingItem.currency);
      setBrand(editingItem.brand ?? '');
      setStore(editingItem.store ?? '');
      setProductUrl(editingItem.productUrl ?? '');
      setMaterialSpec(editingItem.materialSpec ?? '');
    } else {
      setName('Custom Furniture Piece');
      setCategory('seating');
      setRecipe('sofa');
      setMountType('floor');
      setWidthMm(1600);
      setDepthMm(850);
      setHeightMm(800);
      setDefaultElevationMm(0);
      setFrontClearanceMm(500);
      setPrimaryColor('#E4DDD2');
      setAccentColor('#C7A27C');
      setPriceStr('650');
      setCurrency('EUR');
      setBrand('');
      setStore('');
      setProductUrl('');
      setMaterialSpec('');
    }
  }, [open, editingItem]);

  if (!open) return null;

  const unitSystem = project?.unitSystem ?? 'cm';

  const handleSubmit = async (e: React.FormEvent, placeAfterCreate = true) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    const numericPrice = Number(priceStr.trim());
    const priceCents =
      priceStr.trim().length > 0 && Number.isFinite(numericPrice) && numericPrice >= 0
        ? Math.round(numericPrice * 100)
        : undefined;

    const payload = {
      name: trimmed,
      category,
      recipe,
      widthMm,
      depthMm,
      heightMm,
      mountType,
      defaultElevationMm: mountType === 'wall' ? Math.max(0, defaultElevationMm || 1450) : 0,
      primaryColor,
      accentColor,
      priceCents,
      currency,
      brand: brand.trim() || undefined,
      store: store.trim() || undefined,
      productUrl: productUrl.trim() || undefined,
      materialSpec: materialSpec.trim() || undefined,
      clearanceZones: frontClearanceMm > 0 ? { frontMm: frontClearanceMm } : {},
      tags: [category, recipe],
    };

    setSubmitting(true);
    try {
      if (editingItem) {
        const updated = await updateCatalogItem(editingItem.id, payload);
        if (updated) closeCreateCatalogModal();
      } else {
        const created = await createCatalogItem(payload);
        if (created) {
          closeCreateCatalogModal();
          if (placeAfterCreate) {
            startPlacingCatalogItem(created.id);
          }
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/30 p-4 backdrop-blur-[1.5px]"
      onClick={closeCreateCatalogModal}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingItem ? 'Edit Catalog Item' : 'Create Catalog Item'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-6"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#18181B]">
              {editingItem ? 'Edit Catalog Item' : 'Create Parametric Catalog Item'}
            </h2>
            <p className="text-[12px] text-[#57534E]">
              Save exact millimeter dimensions &amp; budget details to your personal catalog.
            </p>
          </div>
          <button
            type="button"
            onClick={closeCreateCatalogModal}
            aria-label="Close modal"
            className="rounded-md p-1 text-[#57534E] hover:bg-[#F7F6F3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e, true)} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11.5px] font-medium text-[#57534E]">
                Item Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-1.5 text-[13px] font-medium text-[#18181B] focus:border-[#2F5FD0] focus:bg-[#FFFFFF]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#57534E]">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CatalogCategory)}
                className="w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px] font-medium capitalize text-[#18181B]"
              >
                {CatalogCategorySchema.options.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#57534E]">
                3D Geometry Recipe
              </label>
              <select
                value={recipe}
                onChange={(e) => setRecipe(e.target.value as ParametricRecipe)}
                className="w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px] font-medium text-[#18181B]"
              >
                {ParametricRecipeSchema.options.map((r) => (
                  <option key={r} value={r}>
                    {r.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/60 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                Dimensions &amp; Placement
              </span>
              <select
                value={mountType}
                onChange={(e) => setMountType(e.target.value as MountType)}
                className="rounded border border-[#E5E2DC] bg-[#FFFFFF] px-2 py-0.5 text-[11.5px] font-medium text-[#18181B]"
              >
                {MountTypeSchema.options.map((m) => (
                  <option key={m} value={m}>
                    {m === 'floor' ? 'Floor' : m === 'surface' ? 'Tabletop / Surface' : 'Wall-Mounted'}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <LengthInput
                label="Width (X)"
                valueMm={widthMm}
                unitSystem={unitSystem}
                minMm={100}
                maxMm={6000}
                stepMm={10}
                onChangeMm={setWidthMm}
              />
              <LengthInput
                label="Depth (Z)"
                valueMm={depthMm}
                unitSystem={unitSystem}
                minMm={100}
                maxMm={4000}
                stepMm={10}
                onChangeMm={setDepthMm}
              />
              <LengthInput
                label="Height (Y)"
                valueMm={heightMm}
                unitSystem={unitSystem}
                minMm={100}
                maxMm={3500}
                stepMm={10}
                onChangeMm={setHeightMm}
              />
              <LengthInput
                label="Front Clear"
                valueMm={frontClearanceMm}
                unitSystem={unitSystem}
                minMm={0}
                maxMm={2000}
                stepMm={50}
                onChangeMm={setFrontClearanceMm}
              />
              {mountType === 'wall' && (
                <LengthInput
                  label="Mount Elev."
                  valueMm={defaultElevationMm || 1450}
                  unitSystem={unitSystem}
                  minMm={0}
                  maxMm={2600}
                  stepMm={50}
                  onChangeMm={setDefaultElevationMm}
                />
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E2DC] px-3 py-2">
            <span className="text-[11.5px] font-medium text-[#57534E]">Material Finish</span>
            <div className="flex items-center gap-1.5">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  title={preset.label}
                  onClick={() => {
                    setPrimaryColor(preset.primary);
                    setAccentColor(preset.accent);
                  }}
                  className="h-5 w-5 rounded-full border border-[#D4D0C7]"
                  style={{ backgroundColor: preset.primary }}
                />
              ))}
              <input
                type="color"
                aria-label="Primary color"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="h-6 w-6 cursor-pointer rounded border border-[#E5E2DC] bg-transparent p-0"
              />
              <input
                type="color"
                aria-label="Accent color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="h-6 w-6 cursor-pointer rounded border border-[#E5E2DC] bg-transparent p-0"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#57534E]">Price</label>
              <input
                type="number"
                min="0"
                step="1"
                value={priceStr}
                onChange={(e) => setPriceStr(e.target.value)}
                placeholder="Optional"
                className="font-mono-num w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px] text-[#18181B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#57534E]">
                Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px] text-[#18181B]"
              >
                <option value="EUR">EUR (€)</option>
                <option value="USD">USD ($)</option>
                <option value="GBP">GBP (£)</option>
                <option value="ILS">ILS (₪)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#57534E]">
                Brand / Store
              </label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Nordic Studio"
                className="w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px] text-[#18181B]"
              />
            </div>
            <div className="col-span-3 grid grid-cols-2 gap-2">
              <input
                type="text"
                value={materialSpec}
                onChange={(e) => setMaterialSpec(e.target.value)}
                placeholder="Material / finish spec (optional)"
                className="rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12px] text-[#18181B]"
              />
              <input
                type="url"
                value={productUrl}
                onChange={(e) => setProductUrl(e.target.value)}
                placeholder="Product link URL (optional)"
                className="rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12px] text-[#18181B]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeCreateCatalogModal}
              className="rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3.5 py-2 text-[12.5px] font-medium text-[#57534E] hover:bg-[#F7F6F3]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="rounded-lg bg-[#1C1917] px-4 py-2 text-[12.5px] font-medium text-white hover:bg-[#2F2A27] disabled:opacity-45"
            >
              {submitting ? 'Saving…' : editingItem ? 'Save Changes' : 'Create & Place'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
