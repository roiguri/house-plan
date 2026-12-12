import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ImagePlus,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { EnhanceCatalogItemProposal } from '@house-plan/shared';
import { apiClient } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import { CatalogThumbnail } from './CatalogThumbnail';
import {
  DimensionProvenanceSummary,
  KnownDetailsSection,
  createEmptyKnownDetails,
  knownDetailsToApiPayload,
  type KnownDetailsState,
} from './KnownDetailsSection';

interface UploadedRefPhoto {
  assetId: string;
  url: string;
  name: string;
}

export function EnhanceCatalogItemModal() {
  const enhancingCatalogItemId = useEditorStore((s) => s.enhancingCatalogItemId);
  const closeEnhanceCatalogModal = useEditorStore((s) => s.closeEnhanceCatalogModal);
  const catalogItems = useEditorStore((s) => s.catalogItems);
  const createCatalogItem = useEditorStore((s) => s.createCatalogItem);
  const updateCatalogItem = useEditorStore((s) => s.updateCatalogItem);
  const startPlacingCatalogItem = useEditorStore((s) => s.startPlacingCatalogItem);
  const pushToast = useEditorStore((s) => s.pushToast);

  const item = useMemo(
    () => catalogItems.find((c) => c.id === enhancingCatalogItemId) ?? null,
    [catalogItems, enhancingCatalogItemId],
  );

  const [prompt, setPrompt] = useState('');
  const [keepDimensions, setKeepDimensions] = useState(true);
  const [knownDetails, setKnownDetails] = useState<KnownDetailsState>(() =>
    createEmptyKnownDetails(),
  );
  const [photos, setPhotos] = useState<UploadedRefPhoto[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [proposal, setProposal] = useState<EnhanceCatalogItemProposal | null>(null);
  const [saveName, setSaveName] = useState('');

  useEffect(() => {
    setPrompt('');
    setKeepDimensions(true);
    setPhotos([]);
    setProposal(null);
    const current = useEditorStore
      .getState()
      .catalogItems.find((c) => c.id === enhancingCatalogItemId);
    setKnownDetails(
      createEmptyKnownDetails({
        brand: current?.brand,
        productUrl: current?.productUrl,
      }),
    );
    setSaveName(current ? `${current.name} (Enhanced)` : '');
  }, [enhancingCatalogItemId]);

  if (!enhancingCatalogItemId || !item) return null;

  async function handleAddPhotos(files: FileList | null) {
    if (!files || files.length === 0) return;
    const remaining = Math.max(0, 3 - photos.length);
    const toUpload = Array.from(files).slice(0, remaining);
    if (toUpload.length === 0) return;
    setUploadingPhoto(true);
    try {
      const uploaded: UploadedRefPhoto[] = [];
      for (const file of toUpload) {
        const res = await apiClient.uploadPhoto(file, file.name || 'ref.jpg');
        uploaded.push({
          assetId: res.assetId,
          url: res.url,
          name: file.name || 'Reference image',
        });
      }
      setPhotos((prev) => [...prev, ...uploaded]);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to upload reference image.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  const knownPayload = knownDetailsToApiPayload(knownDetails);
  const hasKnownInput = Boolean(
    knownPayload.knownDimensions ||
      (knownPayload.brand && knownPayload.model) ||
      knownPayload.productUrl,
  );

  async function handleGeneratePreview() {
    if (!item || generating) return;
    if (!prompt.trim() && photos.length === 0 && !hasKnownInput) {
      pushToast('info', 'Enter a prompt, known details, or add a reference image first.');
      return;
    }
    setGenerating(true);
    try {
      const res = await apiClient.enhanceCatalogItem({
        catalogItemId: item.id,
        prompt: prompt.trim(),
        photoUrls: photos.map((p) => p.url),
        keepDimensions,
        ...knownPayload,
      });
      setProposal(res);
      setSaveName(res.name || `${item.name} (Enhanced)`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Enhancement preview failed.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveAsNew() {
    if (!item || !proposal || saving) return;
    setSaving(true);
    try {
      const created = await createCatalogItem({
        name: saveName.trim() || proposal.name,
        category: item.category,
        recipe: proposal.recipe,
        renderMode: proposal.renderMode,
        mountType: item.mountType,
        widthMm: proposal.widthMm,
        depthMm: proposal.depthMm,
        heightMm: proposal.heightMm,
        dimensionSource: proposal.dimensionSource,
        specSources: proposal.specSources,
        brand: proposal.brand ?? item.brand,
        productUrl: proposal.productUrl ?? item.productUrl,
        defaultElevationMm: item.defaultElevationMm,
        primaryColor: proposal.primaryColor,
        accentColor: proposal.accentColor,
        materialSpec: proposal.materialSpec ?? item.materialSpec,
        priceCents: item.priceCents,
        currency: item.currency,
        clearanceZones: item.clearanceZones,
        tags: item.tags ?? [],
        compoundParts: proposal.compoundParts,
        sourcePhotoUrl: photos[0]?.url ?? item.sourcePhotoUrl,
      });
      if (created) {
        pushToast('success', `Saved "${created.name}" to My Items.`);
        startPlacingCatalogItem(created.id);
        closeEnhanceCatalogModal();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleReplaceOriginal() {
    if (!item || !proposal || item.isBuiltIn || saving) return;
    setSaving(true);
    try {
      const updated = await updateCatalogItem(item.id, {
        name: saveName.trim() || item.name,
        renderMode: proposal.renderMode,
        recipe: proposal.recipe,
        widthMm: proposal.widthMm,
        depthMm: proposal.depthMm,
        heightMm: proposal.heightMm,
        dimensionSource: proposal.dimensionSource,
        specSources: proposal.specSources,
        brand: proposal.brand ?? item.brand,
        productUrl: proposal.productUrl ?? item.productUrl,
        primaryColor: proposal.primaryColor,
        accentColor: proposal.accentColor,
        materialSpec: proposal.materialSpec ?? item.materialSpec,
        compoundParts: proposal.compoundParts,
        sourcePhotoUrl: photos[0]?.url ?? item.sourcePhotoUrl,
      });
      if (updated) {
        pushToast('success', `Updated "${updated.name}".`);
        closeEnhanceCatalogModal();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      onClick={closeEnhanceCatalogModal}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E2DC] bg-[#F7F6F3] px-5 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#2F5FD0]/10 text-[#2F5FD0]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-[14px] font-semibold text-[#18181B]">
                Enhance Catalog Item — {item.name}
              </h2>
              <p className="text-[11px] text-[#57534E]">
                Preview AI refinements before deciding to keep, save as new, or discard.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeEnhanceCatalogModal}
            className="rounded-lg p-1.5 text-[#57534E] hover:bg-[#EFECE6] hover:text-[#18181B]"
            aria-label="Close enhance dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Before vs After 3D Preview */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#57534E]">
                  Original
                </span>
                <span className="font-mono text-[10.5px] tabular-nums text-[#8C877E]">
                  {Math.round(item.widthMm / 10)}×{Math.round(item.depthMm / 10)}×
                  {Math.round(item.heightMm / 10)} cm
                </span>
              </div>
              <div className="flex h-36 items-center justify-center rounded-lg border border-[#E5E2DC] bg-white p-2">
                <CatalogThumbnail item={item} alt={item.name} className="h-full w-full" />
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] text-[#57534E]">
                <span
                  className="h-3.5 w-3.5 rounded-full border border-black/15"
                  style={{ backgroundColor: item.primaryColor }}
                />
                <span
                  className="h-3.5 w-3.5 rounded-full border border-black/15"
                  style={{ backgroundColor: item.accentColor }}
                />
                <span className="truncate">{item.materialSpec || item.category}</span>
              </div>
            </div>

            <div
              className={`rounded-xl border p-3 transition ${
                proposal
                  ? 'border-[#2F5FD0]/45 bg-[#EDF2FA]/45'
                  : 'border-dashed border-[#D4D0C7] bg-[#F7F6F3]/60'
              }`}
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#2F5FD0]">
                  Proposed Preview
                </span>
                {proposal && (
                  <span className="font-mono text-[10.5px] tabular-nums text-[#57534E]">
                    {Math.round(proposal.widthMm / 10)}×{Math.round(proposal.depthMm / 10)}×
                    {Math.round(proposal.heightMm / 10)} cm
                  </span>
                )}
              </div>
              <div className="flex h-36 items-center justify-center rounded-lg border border-[#E5E2DC] bg-white p-2">
                {generating ? (
                  <div className="flex flex-col items-center gap-2 text-[#57534E]">
                    <Loader2 className="h-5 w-5 animate-spin text-[#2F5FD0]" />
                    <span className="text-[11.5px]">Generating 3D preview…</span>
                  </div>
                ) : proposal ? (
                  <CatalogThumbnail
                    item={{
                      recipe: proposal.recipe,
                      renderMode: proposal.renderMode,
                      widthMm: proposal.widthMm,
                      depthMm: proposal.depthMm,
                      heightMm: proposal.heightMm,
                      primaryColor: proposal.primaryColor,
                      accentColor: proposal.accentColor,
                      compoundParts: proposal.compoundParts,
                    }}
                    alt={proposal.name}
                    className="h-full w-full"
                  />
                ) : (
                  <div className="px-4 text-center text-[11.5px] text-[#8C877E]">
                    Describe what to enhance or attach reference photos, then click{' '}
                    <strong className="text-[#18181B]">Generate Preview</strong>.
                  </div>
                )}
              </div>
              {proposal ? (
                <div className="mt-2 space-y-1">
                  <div className="flex items-center gap-2 text-[11px] text-[#57534E]">
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/15"
                      style={{ backgroundColor: proposal.primaryColor }}
                    />
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/15"
                      style={{ backgroundColor: proposal.accentColor }}
                    />
                    <span className="truncate font-medium text-[#18181B]">
                      {proposal.compoundParts.length} 3D parts
                    </span>
                  </div>
                  {proposal.reasoning && (
                    <p className="line-clamp-2 text-[10.5px] leading-snug text-[#57534E]">
                      {proposal.reasoning}
                    </p>
                  )}
                  <DimensionProvenanceSummary
                    dimensionSource={proposal.dimensionSource}
                    specSources={proposal.specSources}
                  />
                  {proposal.warnings && proposal.warnings.length > 0 && (
                    <div
                      data-testid="enhance-proposal-warnings"
                      className="mt-1.5 rounded-lg border border-[#D97706]/35 bg-[#FEF3C7]/60 px-2 py-1.5 text-[10.5px] text-[#92400E]"
                    >
                      <div className="font-semibold">
                        {proposal.warnings.length} geometry{' '}
                        {proposal.warnings.length === 1 ? 'warning' : 'warnings'}
                      </div>
                      <ul className="mt-0.5 list-disc space-y-0.5 pl-3.5">
                        {proposal.warnings.slice(0, 4).map((w, idx) => (
                          <li key={idx} className="leading-snug">
                            {w}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-2 text-[10.5px] text-[#8C877E]">
                  No changes are applied until you confirm below.
                </div>
              )}
            </div>
          </div>

          {/* Prompt */}
          <div>
            <label className="mb-1 block text-[11.5px] font-semibold text-[#18181B]">
              Enhancement Prompt
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder='e.g. "Warm fluted walnut front with brushed brass handles, slim black metal legs, and white marble top"'
              className="w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-2 text-[12.5px] text-[#18181B] placeholder:text-[#8C877E] focus:border-[#2F5FD0] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Reference Images */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11.5px] font-semibold text-[#18181B]">
                Reference Photos (optional, up to 3)
              </label>
              <label
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#E5E2DC] bg-white px-2.5 py-1 text-[11px] font-medium text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0] ${
                  photos.length >= 3 || uploadingPhoto ? 'pointer-events-none opacity-45' : ''
                }`}
              >
                {uploadingPhoto ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="h-3.5 w-3.5" />
                )}
                <span>{uploadingPhoto ? 'Uploading…' : 'Add Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleAddPhotos(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            {photos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {photos.map((p) => (
                  <div
                    key={p.assetId}
                    className="group relative h-16 w-16 overflow-hidden rounded-lg border border-[#E5E2DC] bg-[#F7F6F3]"
                  >
                    <img src={p.url} alt={p.name} className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() =>
                        setPhotos((prev) => prev.filter((x) => x.assetId !== p.assetId))
                      }
                      className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white hover:bg-red-600"
                      title="Remove photo"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Known details (optional) */}
          <KnownDetailsSection value={knownDetails} onChange={setKnownDetails} compact />

          {/* Options + Generate Button */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] px-3.5 py-2.5">
            <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#18181B]">
              <input
                type="checkbox"
                checked={keepDimensions}
                onChange={(e) => setKeepDimensions(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#2F5FD0]"
              />
              <span>
                Keep exact size ({Math.round(item.widthMm / 10)}×{Math.round(item.depthMm / 10)}×
                {Math.round(item.heightMm / 10)} cm)
              </span>
            </label>
            <button
              type="button"
              disabled={generating || (!prompt.trim() && photos.length === 0 && !hasKnownInput)}
              onClick={() => void handleGeneratePreview()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F5FD0] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[#244EB2] disabled:opacity-45"
            >
              {generating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : proposal ? (
                <RefreshCw className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {generating
                ? 'Generating…'
                : proposal
                  ? 'Regenerate Preview'
                  : 'Generate Preview'}
            </button>
          </div>
        </div>

        {/* Footer — Explicit Choice */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E2DC] bg-[#F7F6F3] px-5 py-3">
          {proposal ? (
            <>
              <input
                type="text"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder="Name for saved item"
                className="min-w-[180px] flex-1 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#18181B]"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeEnhanceCatalogModal}
                  className="rounded-lg border border-[#E5E2DC] bg-white px-3 py-1.5 text-[12px] font-medium text-[#57534E] hover:text-[#18181B]"
                >
                  Discard
                </button>
                {!item.isBuiltIn && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleReplaceOriginal()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#1C1917] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#18181B] hover:bg-[#EFECE6] disabled:opacity-45"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Replace Original
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAsNew()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1917] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[#292524] disabled:opacity-45"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save as New Item
                </button>
              </div>
            </>
          ) : (
            <div className="flex w-full items-center justify-end">
              <button
                type="button"
                onClick={closeEnhanceCatalogModal}
                className="rounded-lg border border-[#E5E2DC] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#57534E] hover:text-[#18181B]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
