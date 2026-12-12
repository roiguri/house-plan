import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FolderKanban,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  createPlannedItemFromCatalog,
  ensureProjectVariants,
  formatArea,
  formatLength,
  formatPriceCents,
  getActiveVariant,
  type DetectedSceneItem,
  type FaceTextures,
  type ItemOwnership,
  type MobileInboxItem,
  type MobileUploadKind,
  type ProjectSummary,
  type VisionItemProposal,
} from '@house-plan/shared';
import { apiClient } from '../api/client';
import {
  DimensionProvenanceSummary,
  KnownDetailsSection,
  createEmptyKnownDetails,
  knownDetailsToApiPayload,
  type KnownDetailsState,
} from './KnownDetailsSection';
import { useEditorStore } from '../store/useEditorStore';
import { CatalogThumbnail } from './CatalogThumbnail';
import { FacePhotoMapper, SingleSurfacePhotoMapper } from './FacePhotoMapper';
import { Mobile3DViewer } from './Mobile3DViewer';
import { ProjectPreview } from './ProjectPreview';

type FurnitureStep = 'pick' | 'select_box' | 'strategy' | 'preview';

const MOBILE_LAST_PROJECT_KEY = 'house-plan:mobileLastProjectId';

function readInitialMobileTab(): 'snap' | 'projects' {
  if (typeof window === 'undefined') return 'projects';
  const tab = new URLSearchParams(window.location.search).get('tab');
  return tab === 'snap' ? 'snap' : 'projects';
}

function readInitialMobileProjectId(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('project');
  if (fromUrl) return fromUrl;
  // If user explicitly navigated to Projects or Snap tab, stay there on refresh!
  if (params.get('tab') === 'projects' || params.get('tab') === 'snap') {
    return null;
  }
  try {
    return window.localStorage.getItem(MOBILE_LAST_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function MobileCompanionApp() {
  const pushToast = useEditorStore((s) => s.pushToast);

  const [bottomTab, setBottomTab] = useState<'snap' | 'projects'>(() => readInitialMobileTab());
  const [kind, setKind] = useState<MobileUploadKind>('furniture_photo');
  const [label, setLabel] = useState('');
  const [priceStr, setPriceStr] = useState('');
  const [storeName, setStoreName] = useState('');
  const [snapOwnership, setSnapOwnership] = useState<ItemOwnership>('owned');
  const [snapPlanGroup, setSnapPlanGroup] = useState('');
  const [addToProjectPlan, setAddToProjectPlan] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);

  // Furniture Preview-Before-Send state
  const [furnitureStep, setFurnitureStep] = useState<FurnitureStep>('pick');
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);
  const [detectedItems, setDetectedItems] = useState<DetectedSceneItem[]>([]);
  const [selectedBoxIndex, setSelectedBoxIndex] = useState(0);
  const [proposal, setProposal] = useState<VisionItemProposal | null>(null);
  const [knownDetails, setKnownDetails] = useState<KnownDetailsState>(() =>
    createEmptyKnownDetails(),
  );
  const [mountTypeOverride, setMountTypeOverride] = useState<'floor' | 'wall' | 'surface' | 'ceiling'>('floor');
  const [previewMapperTab, setPreviewMapperTab] = useState<'none' | 'surface' | 'faces'>('none');
  const [customPhotoTextureUrl, setCustomPhotoTextureUrl] = useState<string | undefined>(undefined);
  const [faceTextures, setFaceTextures] = useState<FaceTextures>({});
  const [widthCmStr, setWidthCmStr] = useState('');
  const [depthCmStr, setDepthCmStr] = useState('');
  const [heightCmStr, setHeightCmStr] = useState('');

  // Material Preview-Before-Send state
  const [tileWidthCm, setTileWidthCm] = useState('60');
  const [tileHeightCm, setTileHeightCm] = useState('120');
  const [groutWidthMm, setGroutWidthMm] = useState(2);

  const [inbox, setInbox] = useState<MobileInboxItem[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [lastProjectId, setLastProjectId] = useState<string | null>(() => readInitialMobileProjectId());
  const [viewingProjectId, setViewingProjectId] = useState<string | null>(() => readInitialMobileProjectId());
  const autoOpenedOnceRef = useRef(false);

  const openProjectIn3D = useCallback((id: string) => {
    setLastProjectId(id);
    setViewingProjectId(id);
    try {
      window.localStorage.setItem(MOBILE_LAST_PROJECT_KEY, id);
    } catch {
      // Ignore storage quota / private mode
    }
    const url = new URL(window.location.href);
    url.searchParams.delete('tab');
    url.searchParams.set('project', id);
    window.history.replaceState(null, '', url.toString());
  }, []);

  const openMobileTab = useCallback((tab: 'snap' | 'projects') => {
    setBottomTab(tab);
    setViewingProjectId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('project');
    url.searchParams.set('tab', tab);
    window.history.replaceState(null, '', url.toString());
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const [items, projList] = await Promise.all([
        apiClient.listMobileInbox(),
        apiClient.listProjects(),
      ]);
      setInbox(items);
      setProjects(projList);
      if (!autoOpenedOnceRef.current) {
        autoOpenedOnceRef.current = true;
        const params = new URLSearchParams(window.location.search);
        const explicitTab = params.get('tab');
        if (explicitTab === 'projects' || explicitTab === 'snap') {
          setViewingProjectId(null);
          return;
        }
        const preferred = readInitialMobileProjectId();
        const validPreferred = preferred && projList.some((p) => p.id === preferred) ? preferred : null;
        const firstId = validPreferred ?? projList[0]?.id ?? null;
        if (firstId) {
          openProjectIn3D(firstId);
        } else {
          setViewingProjectId(null);
        }
      }
    } catch {
      // Transient retry handled on next interaction
    }
  }, [openProjectIn3D]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const resetDraft = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setLabel('');
    setPriceStr('');
    setFurnitureStep('pick');
    setUploadedPhotoUrl(null);
    setDetectedItems([]);
    setSelectedBoxIndex(0);
    setProposal(null);
    setPreviewMapperTab('none');
    setCustomPhotoTextureUrl(undefined);
    setFaceTextures({});
    setWidthCmStr('');
    setDepthCmStr('');
    setHeightCmStr('');
  };

  const handleFilePicked = (file: File) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setFurnitureStep('pick');
    setUploadedPhotoUrl(null);
    setDetectedItems([]);
    setProposal(null);
    if (!label.trim()) {
      const base = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
      setLabel(base.length > 2 ? base.charAt(0).toUpperCase() + base.slice(1) : '');
    }
  };

  // Step 1 -> 2: Upload photo & detect items in frame
  const handleDetectItems = async () => {
    if (!selectedFile || busyMessage) return;
    setBusyMessage('Detecting items in photo…');
    try {
      const uploaded = await apiClient.uploadPhoto(selectedFile, selectedFile.name || 'mobile.jpg');
      setUploadedPhotoUrl(uploaded.url);
      const detected = await apiClient.detectVisionScene({
        photoUrl: uploaded.url,
        hintText: label.trim() || undefined,
      });
      setDetectedItems(detected.items);
      const primaryIdx = Math.min(detected.primaryIndex, Math.max(0, detected.items.length - 1));
      setSelectedBoxIndex(primaryIdx);
      setFurnitureStep('select_box');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Item detection failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  // Step 2 -> 3: Extract focused 3D item preview
  const handleExtractPreview = async () => {
    if (!uploadedPhotoUrl || busyMessage) return;
    const chosen = detectedItems[selectedBoxIndex];
    setBusyMessage(`Extracting "${chosen?.label ?? 'item'}"…`);
    try {
      const extracted = await apiClient.extractVisionItem({
        photoUrl: uploadedPhotoUrl,
        hintText: label.trim() || chosen?.label || undefined,
        bboxNorm: chosen?.bboxNorm,
        selectedLabel: chosen?.label,
        surfaceQuadNorm: chosen?.surfaceQuadNorm,
        ...knownDetailsToApiPayload(knownDetails),
      });
      setProposal(extracted);
      setLabel(extracted.name);
      setMountTypeOverride(extracted.mountType);
      setWidthCmStr(String(Math.round(extracted.widthMm / 10)));
      setDepthCmStr(String(Math.round(extracted.depthMm / 10)));
      setHeightCmStr(String(Math.round(extracted.heightMm / 10)));
      setPreviewMapperTab(
        extracted.recommendedMode === 'photo_mapped' ? 'surface' : 'none',
      );
      setFurnitureStep('strategy');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Preview extraction failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  // Step 3: Approve & Save directly to My Items in Catalog
  const handleSaveFurnitureToCatalog = async () => {
    if (!proposal || busyMessage) return;
    setBusyMessage('Saving to My Items…');
    try {
      const widthMm = Math.max(50, Math.round((parseFloat(widthCmStr) || proposal.widthMm / 10) * 10));
      const depthMm = Math.max(50, Math.round((parseFloat(depthCmStr) || proposal.depthMm / 10) * 10));
      const heightMm = Math.max(10, Math.round((parseFloat(heightCmStr) || proposal.heightMm / 10) * 10));
      const parsedPrice = parseFloat(priceStr);
      const priceCents =
        snapOwnership === 'to_buy' && Number.isFinite(parsedPrice) && parsedPrice >= 0
          ? Math.round(parsedPrice * 100)
          : snapOwnership === 'to_buy'
            ? proposal.priceCents
            : undefined;

      const hasMappedFaces = Object.values(faceTextures).some(Boolean);
      const effectivePhotoUrl = customPhotoTextureUrl ?? proposal.photoTextureUrl;
      const effectiveRenderMode =
        hasMappedFaces || customPhotoTextureUrl ? 'photo_mapped' : proposal.recommendedMode;

      const finalDimensionSource = {
        widthMm:
          Math.abs(widthMm - proposal.widthMm) > 5
            ? ('measured' as const)
            : proposal.dimensionSource?.widthMm,
        depthMm:
          Math.abs(depthMm - proposal.depthMm) > 5
            ? ('measured' as const)
            : proposal.dimensionSource?.depthMm,
        heightMm:
          Math.abs(heightMm - proposal.heightMm) > 5
            ? ('measured' as const)
            : proposal.dimensionSource?.heightMm,
      };
      const hasAnySource =
        finalDimensionSource.widthMm ||
        finalDimensionSource.depthMm ||
        finalDimensionSource.heightMm;

      const created = await apiClient.createCatalogItem({
        name: label.trim() || proposal.name,
        category: proposal.category,
        recipe: proposal.recipe,
        widthMm,
        depthMm,
        heightMm,
        dimensionSource: hasAnySource ? finalDimensionSource : undefined,
        specSources: proposal.specSources,
        mountType: mountTypeOverride,
        defaultElevationMm:
          mountTypeOverride === 'wall'
            ? proposal.defaultElevationMm || 1450
            : proposal.defaultElevationMm,
        primaryColor: proposal.primaryColor,
        accentColor: proposal.accentColor,
        materialSpec: proposal.materialSpec,
        priceCents,
        currency: 'EUR',
        ownership: snapOwnership,
        brand: proposal.brand,
        store: storeName.trim() || proposal.store,
        productUrl: proposal.productUrl,
        clearanceZones: proposal.clearanceZones,
        renderMode: effectiveRenderMode,
        compoundParts: proposal.compoundParts,
        photoTextureUrl: effectivePhotoUrl,
        faceTextures: hasMappedFaces ? faceTextures : undefined,
        sourcePhotoUrl: uploadedPhotoUrl ?? proposal.sourcePhotoUrl,
        tags: ['mobile-capture'],
      });

      if (snapOwnership === 'to_buy' && addToProjectPlan && lastProjectId) {
        try {
          const proj = await apiClient.getProject(lastProjectId);
          const norm = ensureProjectVariants(proj);
          const activeVar = getActiveVariant(norm);
          const planned = createPlannedItemFromCatalog(
            created,
            `plan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            { planGroup: snapPlanGroup.trim() || undefined },
          );
          const updatedProj = {
            ...norm,
            variants: norm.variants.map((v) =>
              v.id === activeVar.id
                ? { ...v, plannedItems: [...(v.plannedItems ?? []), planned] }
                : v,
            ),
          };
          await apiClient.updateProject(updatedProj);
          pushToast('success', `Saved "${created.name}" & added to Plan to Buy!`);
        } catch {
          pushToast('success', `Saved "${created.name}" to My Items!`);
        }
      } else {
        pushToast('success', `Saved "${created.name}" to My Items!`);
      }
      resetDraft();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not save to catalog.');
    } finally {
      setBusyMessage(null);
    }
  };

  // Material: Save directly to PBR Materials
  const handleSaveMaterial = async () => {
    if (!selectedFile || busyMessage) return;
    setBusyMessage('Saving material sample…');
    try {
      const wMm = Math.max(50, Math.round((parseFloat(tileWidthCm) || 60) * 10));
      const hMm = Math.max(50, Math.round((parseFloat(tileHeightCm) || 120) * 10));
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('name', label.trim() || 'Mobile Tile Sample');
      fd.append('category', 'tile');
      fd.append('tileWidthMm', String(wMm));
      fd.append('tileHeightMm', String(hMm));
      fd.append('groutWidthMm', String(groutWidthMm));
      fd.append('groutColorHex', '#D1CCC3');
      fd.append('roughness', '0.52');
      fd.append('metalness', '0');

      const created = await apiClient.uploadCustomMaterialPhoto(fd);
      pushToast('success', `Saved "${created.name}" to PBR Materials!`);
      resetDraft();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Material upload failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  // Quick Raw Send to Desktop Inbox (Plan Sketch or quick store furniture snap)
  const handleQuickSendInbox = async () => {
    if (!selectedFile || busyMessage) return;
    setBusyMessage('Sending to Desktop Inbox…');
    try {
      const fd = new FormData();
      fd.append('kind', kind);
      fd.append('label', label.trim() || 'Phone Capture');
      fd.append('autoExtract', 'false');
      if (priceStr.trim()) fd.append('price', priceStr.trim());
      fd.append('currency', 'EUR');
      fd.append('ownership', snapOwnership);
      if (snapOwnership === 'to_buy' && snapPlanGroup.trim()) {
        fd.append('planGroup', snapPlanGroup.trim());
      }
      if (snapOwnership === 'to_buy' && lastProjectId) {
        fd.append('projectId', lastProjectId);
      }
      if (storeName.trim()) fd.append('store', storeName.trim());
      fd.append('file', selectedFile, selectedFile.name || 'mobile-capture.jpg');

      const saved = await apiClient.uploadMobileInboxItem(fd);
      setInbox((prev) => [saved, ...prev]);
      pushToast('success', `Sent "${saved.label}" to Desktop Studio!`);
      resetDraft();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const hasMappedFaces = Object.values(faceTextures).some(Boolean);
  const previewSpec = proposal
    ? {
        id: 'mobile-preview',
        recipe: proposal.recipe,
        widthMm: Math.max(50, Math.round((parseFloat(widthCmStr) || proposal.widthMm / 10) * 10)),
        depthMm: Math.max(50, Math.round((parseFloat(depthCmStr) || proposal.depthMm / 10) * 10)),
        heightMm: Math.max(10, Math.round((parseFloat(heightCmStr) || proposal.heightMm / 10) * 10)),
        primaryColor: proposal.primaryColor,
        accentColor: proposal.accentColor,
        renderMode:
          hasMappedFaces || customPhotoTextureUrl ? ('photo_mapped' as const) : proposal.recommendedMode,
        compoundParts: proposal.compoundParts,
        photoTextureUrl: customPhotoTextureUrl ?? proposal.photoTextureUrl,
        faceTextures: hasMappedFaces ? faceTextures : undefined,
      }
    : null;

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-[#F7F6F3] text-[#18181B]">
      {/* Mobile Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[#E5E2DC] bg-[#FFFFFF] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <img
            src="/icons/icon-192.png"
            alt="House Plan logo"
            className="h-8 w-8 rounded-lg border border-black/10 object-cover shadow-xs"
          />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[13.5px] font-bold tracking-[0.02em] text-[#18181B]">
                HOUSE PLAN
              </span>
              <span className="rounded bg-[#EFECE6] px-1.5 py-0.2 text-[10px] font-semibold text-[#57534E]">
                MOBILE
              </span>
            </div>
            <div className="flex items-center gap-1 text-[11px] font-medium text-[#1E7F5C]">
              <Wifi className="h-3 w-3" />
              <span>Studio Connected</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {lastProjectId && (
            <button
              type="button"
              onClick={() => openProjectIn3D(lastProjectId)}
              className="rounded-lg bg-[#2F5FD0] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs"
            >
              Back to 3D
            </button>
          )}
          <a
            href={
              lastProjectId
                ? `/?desktop=1&project=${encodeURIComponent(lastProjectId)}`
                : '/?desktop=1'
            }
            className="rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-[11px] font-medium text-[#18181B] hover:border-[#2F5FD0]"
          >
            Desktop
          </a>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 space-y-4 overflow-y-auto px-4 pt-3 pb-24">
        {bottomTab === 'snap' ? (
          <>
            {/* Segmented Mode Switcher */}
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#E5E2DC] bg-[#EFECE6] p-1">
              {[
                { id: 'furniture_photo' as const, label: 'Furniture' },
                { id: 'material_photo' as const, label: 'Material' },
                { id: 'blueprint_sketch' as const, label: 'Plan Sketch' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setKind(opt.id);
                    setFurnitureStep('pick');
                    setProposal(null);
                    setDetectedItems([]);
                  }}
                  className={`rounded-lg py-1.5 text-[12px] font-medium transition-all ${
                    kind === opt.id
                      ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                      : 'text-[#57534E]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="space-y-3 rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-3.5 shadow-xs">
              {/* FURNITURE STEP 2: Tap Detected Item Box */}
              {kind === 'furniture_photo' && furnitureStep === 'select_box' && previewUrl ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#18181B]">
                      Tap the item to extract ({detectedItems.length} found)
                    </span>
                    <button
                      type="button"
                      onClick={resetDraft}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C83232]"
                    >
                      <Trash2 className="h-3 w-3" /> Discard
                    </button>
                  </div>

                  <div className="relative mx-auto overflow-hidden rounded-xl border border-[#E5E2DC] bg-[#18181B]/5">
                    <img
                      src={previewUrl}
                      alt="Detected items"
                      className="block max-h-72 w-full object-contain"
                    />
                    {detectedItems.map((det, idx) => {
                      const isPicked = idx === selectedBoxIndex;
                      const b = det.bboxNorm;
                      return (
                        <button
                          key={`${det.label}-${idx}`}
                          type="button"
                          onClick={() => setSelectedBoxIndex(idx)}
                          style={{
                            left: `${b.xMin * 100}%`,
                            top: `${b.yMin * 100}%`,
                            width: `${(b.xMax - b.xMin) * 100}%`,
                            height: `${(b.yMax - b.yMin) * 100}%`,
                          }}
                          className={`absolute rounded border-2 transition-all ${
                            isPicked
                              ? 'border-[#1E7F5C] bg-[#1E7F5C]/15 shadow-sm'
                              : 'border-dashed border-white/90 bg-black/15'
                          }`}
                        >
                          <span
                            className={`absolute top-1 left-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              isPicked ? 'bg-[#1E7F5C] text-white' : 'bg-black/75 text-white'
                            }`}
                          >
                            {idx + 1}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Tappable Item Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {detectedItems.map((det, idx) => (
                      <button
                        key={`${det.label}-chip-${idx}`}
                        type="button"
                        onClick={() => setSelectedBoxIndex(idx)}
                        className={`rounded-full border px-2.5 py-1 text-[11.5px] font-medium ${
                          idx === selectedBoxIndex
                            ? 'border-[#1E7F5C] bg-[#1E7F5C]/12 text-[#1E7F5C]'
                            : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E]'
                        }`}
                      >
                        {idx + 1}. {det.label}
                      </button>
                    ))}
                  </div>

                  {detectedItems[selectedBoxIndex]?.isOccluded && (
                    <div className="rounded-lg border border-[#B45309]/30 bg-[#FEF3C7]/70 px-2.5 py-1.5 text-[11px] font-medium text-[#92400E]">
                      Obstruction detected: {detectedItems[selectedBoxIndex]?.occlusionNote ?? 'Partially blocked — you can AI-clean it in Step 2.'}
                    </div>
                  )}

                  <KnownDetailsSection
                    value={knownDetails}
                    onChange={setKnownDetails}
                    compact
                  />

                  <button
                    type="button"
                    disabled={Boolean(busyMessage)}
                    onClick={() => void handleExtractPreview()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2F5FD0] py-3 text-[13.5px] font-semibold text-white disabled:opacity-50"
                  >
                    {busyMessage ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    <span>{busyMessage ?? 'Step 2: Choose 3D / Clean Textures →'}</span>
                  </button>
                </div>
              ) : kind === 'furniture_photo' && furnitureStep === 'strategy' && proposal && previewSpec ? (
                /* PHASE 2: Choose Build Mode & AI De-Occlude / Map Textures */
                <div className="space-y-3">
                  {/* 3-Step Pipeline Indicator */}
                  <div className="grid grid-cols-3 gap-1 text-center text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setFurnitureStep('select_box')}
                      className="rounded-md bg-[#EFECE6] py-1 text-[#57534E]"
                    >
                      1. Detect
                    </button>
                    <div className="rounded-md bg-[#2F5FD0] py-1 text-white">
                      2. Textures &amp; 3D
                    </div>
                    <button
                      type="button"
                      onClick={() => setFurnitureStep('preview')}
                      className="rounded-md bg-[#EFECE6] py-1 text-[#57534E]"
                    >
                      3. Specs &amp; Save
                    </button>
                  </div>

                  {/* Live 3D Preview Strip */}
                  <div className="flex items-center gap-3 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] p-2.5">
                    <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg bg-white p-1">
                      <CatalogThumbnail
                        item={previewSpec}
                        alt={label || proposal.name}
                        className="h-22 w-22"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="truncate text-[13px] font-semibold text-[#18181B]">
                        {label || proposal.name}
                      </div>
                      <div className="text-[10.5px] text-[#57534E]">
                        AI suggests:{' '}
                        <strong className="text-[#1E7F5C]">
                          {proposal.recommendedMode === 'photo_mapped'
                            ? 'Clean Photo Surface'
                            : 'Sculpted 3D Mesh'}
                        </strong>
                      </div>
                      {proposal.isOccluded && (
                        <div className="text-[10px] font-medium text-[#B45309]">
                          Obstruction: {proposal.occlusionNote ?? 'Use AI Clean below'}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Pipeline Strategy Switcher */}
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#E5E2DC] bg-[#EFECE6] p-1">
                    {[
                      { id: 'none' as const, label: '3D Mesh' },
                      { id: 'surface' as const, label: 'Flat Surface' },
                      { id: 'faces' as const, label: 'Box Faces' },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPreviewMapperTab(tab.id)}
                        className={`rounded-lg py-1.5 text-[11px] font-semibold transition-all ${
                          previewMapperTab === tab.id
                            ? 'bg-white text-[#18181B] shadow-xs'
                            : 'text-[#57534E]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {previewMapperTab === 'none' && (
                    <div className="space-y-2 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] p-3 text-[11.5px] text-[#57534E]">
                      <div>
                        Using Gemini&apos;s sculpted 3D CAD mesh ({proposal.compoundParts?.length ?? 0} parts).
                        Switch to <strong>Flat Surface</strong> for rugs/artwork or <strong>Box Faces</strong> to AI-extract cabinet/fridge faces.
                      </div>
                      <DimensionProvenanceSummary
                        dimensionSource={proposal.dimensionSource}
                        specSources={proposal.specSources}
                      />
                      {proposal.warnings && proposal.warnings.length > 0 && (
                        <div className="rounded-lg border border-[#D97706]/35 bg-[#FEF3C7]/60 px-2.5 py-2 text-[11px] text-[#92400E]">
                          <div className="font-semibold">
                            {proposal.warnings.length} geometry{' '}
                            {proposal.warnings.length === 1 ? 'warning' : 'warnings'}
                          </div>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4">
                            {proposal.warnings.slice(0, 4).map((w, idx) => (
                              <li key={idx} className="leading-snug">
                                {w}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={Boolean(busyMessage)}
                        onClick={() => void handleExtractPreview()}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E5E2DC] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#18181B]"
                      >
                        <RotateCcw className="h-3 w-3" /> Regenerate 3D Mesh
                      </button>
                    </div>
                  )}

                  {previewMapperTab === 'surface' && (
                    <SingleSurfacePhotoMapper
                      sourcePhotoUrl={uploadedPhotoUrl ?? proposal.sourcePhotoUrl ?? previewUrl ?? undefined}
                      itemName={label || proposal.name}
                      recipe={proposal.recipe}
                      bboxNorm={proposal.bboxNorm ?? detectedItems[selectedBoxIndex]?.bboxNorm}
                      occlusionNote={proposal.occlusionNote ?? detectedItems[selectedBoxIndex]?.occlusionNote}
                      widthMm={previewSpec.widthMm}
                      depthMm={previewSpec.depthMm}
                      heightMm={previewSpec.heightMm}
                      initialQuad={proposal.surfaceQuadNorm ?? detectedItems[selectedBoxIndex]?.surfaceQuadNorm}
                      aspectRatio={
                        proposal.recipe === 'rug'
                          ? previewSpec.widthMm / Math.max(50, previewSpec.depthMm)
                          : previewSpec.widthMm / Math.max(50, previewSpec.heightMm)
                      }
                      appliedUrl={customPhotoTextureUrl}
                      onApplySurfaceUrl={(url) => {
                        setCustomPhotoTextureUrl(url);
                        setFaceTextures({});
                        pushToast('success', 'Applied clean photo surface!');
                      }}
                      onClearSurface={() => setCustomPhotoTextureUrl(undefined)}
                    />
                  )}

                  {previewMapperTab === 'faces' && (
                    <FacePhotoMapper
                      sourcePhotoUrl={uploadedPhotoUrl ?? proposal.sourcePhotoUrl ?? previewUrl ?? undefined}
                      itemName={label || proposal.name}
                      recipe={proposal.recipe}
                      bboxNorm={proposal.bboxNorm ?? detectedItems[selectedBoxIndex]?.bboxNorm}
                      occlusionNote={proposal.occlusionNote ?? detectedItems[selectedBoxIndex]?.occlusionNote}
                      widthMm={previewSpec.widthMm}
                      depthMm={previewSpec.depthMm}
                      heightMm={previewSpec.heightMm}
                      faceTextures={faceTextures}
                      onChangeFaceTextures={(next) => setFaceTextures(next)}
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => setFurnitureStep('preview')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1C1917] py-2.5 text-[13px] font-semibold text-white"
                  >
                    <span>Step 3: Review Specs &amp; Save →</span>
                  </button>
                </div>
              ) : kind === 'furniture_photo' && furnitureStep === 'preview' && proposal && previewSpec ? (
                /* PHASE 3: Final 3D Preview, Name, Mount Type, Dims & Save/Discard */
                <div className="space-y-3">
                  {/* 3-Step Pipeline Indicator */}
                  <div className="grid grid-cols-3 gap-1 text-center text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setFurnitureStep('select_box')}
                      className="rounded-md bg-[#EFECE6] py-1 text-[#57534E]"
                    >
                      1. Detect
                    </button>
                    <button
                      type="button"
                      onClick={() => setFurnitureStep('strategy')}
                      className="rounded-md bg-[#EFECE6] py-1 text-[#57534E]"
                    >
                      2. Textures &amp; 3D
                    </button>
                    <div className="rounded-md bg-[#1E7F5C] py-1 text-white">
                      3. Specs &amp; Save
                    </div>
                  </div>

                  {/* Live 3D Extracted Preview */}
                  <div className="flex h-44 w-full items-center justify-center rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] p-2">
                    <CatalogThumbnail
                      item={previewSpec}
                      alt={label || proposal.name}
                      className="h-40 w-40"
                    />
                  </div>

                  {/* Mount Type Switcher */}
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#E5E2DC] bg-[#EFECE6] p-1">
                    {(
                      [
                        ['floor', 'Floor'],
                        ['wall', 'Wall Mount'],
                        ['surface', 'Tabletop'],
                      ] as const
                    ).map(([mId, mLabel]) => (
                      <button
                        key={mId}
                        type="button"
                        onClick={() => setMountTypeOverride(mId)}
                        className={`rounded-lg py-1 text-[11px] font-semibold ${
                          mountTypeOverride === mId
                            ? 'bg-white text-[#18181B] shadow-xs'
                            : 'text-[#57534E]'
                        }`}
                      >
                        {mLabel}
                      </button>
                    ))}
                  </div>

                  {/* Editable Item Name */}
                  <div>
                    <label className="mb-1 block text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                      Furniture Name
                    </label>
                    <input
                      type="text"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      placeholder="Name this item…"
                      className="w-full rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-2 text-[13.5px] font-semibold text-[#18181B] focus:border-[#2F5FD0] focus:bg-[#FFFFFF]"
                    />
                  </div>

                  {/* Editable W x D x H (cm) */}
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      ['Width (cm)', widthCmStr, setWidthCmStr],
                      ['Depth (cm)', depthCmStr, setDepthCmStr],
                      ['Height (cm)', heightCmStr, setHeightCmStr],
                    ].map(([lbl, val, setter]) => (
                      <div key={lbl as string}>
                        <label className="mb-0.5 block text-[10px] font-semibold text-[#57534E] uppercase">
                          {lbl as string}
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={val as string}
                          onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                          className="font-mono-num w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[13px] font-medium text-[#18181B]"
                        />
                      </div>
                    ))}
                  </div>

                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-[#57534E] uppercase">
                      Ownership
                    </label>
                    <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#EFECE6] p-0.5 text-[12px]">
                      <button
                        type="button"
                        onClick={() => setSnapOwnership('owned')}
                        className={`rounded-md py-1.5 font-semibold transition-colors ${
                          snapOwnership === 'owned'
                            ? 'bg-white text-[#1E7F5C] shadow-xs'
                            : 'text-[#57534E]'
                        }`}
                      >
                        My Item (Owned)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSnapOwnership('to_buy')}
                        className={`rounded-md py-1.5 font-semibold transition-colors ${
                          snapOwnership === 'to_buy'
                            ? 'bg-white text-[#2F5FD0] shadow-xs'
                            : 'text-[#57534E]'
                        }`}
                      >
                        Plan to Buy
                      </button>
                    </div>
                  </div>

                  {snapOwnership === 'to_buy' && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-[#57534E] uppercase">
                            Price (€)
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={priceStr}
                            onChange={(e) => setPriceStr(e.target.value)}
                            placeholder="Optional"
                            className="font-mono-num w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px]"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-[#57534E] uppercase">
                            Store
                          </label>
                          <input
                            type="text"
                            value={storeName}
                            onChange={(e) => setStoreName(e.target.value)}
                            placeholder="Optional"
                            className="w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] font-semibold text-[#57534E] uppercase">
                          Group (Optional)
                        </label>
                        <input
                          type="text"
                          value={snapPlanGroup}
                          onChange={(e) => setSnapPlanGroup(e.target.value)}
                          placeholder="e.g. Living Room, Option A"
                          className="w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px]"
                        />
                      </div>
                      {lastProjectId && (
                        <label className="flex items-center gap-2 text-[12px] text-[#57534E]">
                          <input
                            type="checkbox"
                            checked={addToProjectPlan}
                            onChange={(e) => setAddToProjectPlan(e.target.checked)}
                            className="h-4 w-4 rounded border-[#D4D0C7] accent-[#2F5FD0]"
                          />
                          <span>Add to active project&apos;s Plan to Buy list</span>
                        </label>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={resetDraft}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-[#C83232]/30 bg-[#C83232]/8 py-2.5 text-[12.5px] font-semibold text-[#C83232]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Discard
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={() => void handleSaveFurnitureToCatalog()}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1E7F5C] py-2.5 text-[12.5px] font-semibold text-white disabled:opacity-50"
                    >
                      {busyMessage ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                      <span>{busyMessage ? 'Saving…' : 'Save to My Items'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* STEP 1: Pick Photo (and live 2x2 tile preview for Material) */
                <>
                  <div className="relative flex h-44 w-full flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#D4D0C7] bg-[#F7F6F3]">
                    {previewUrl && kind === 'material_photo' ? (
                      <div
                        className="grid h-full w-full grid-cols-2 grid-rows-2"
                        style={{
                          backgroundColor: '#D1CCC3',
                          gap: `${Math.max(0, groutWidthMm)}px`,
                          padding: `${Math.max(0, groutWidthMm)}px`,
                        }}
                      >
                        {[0, 1, 2, 3].map((idx) => (
                          <div
                            key={idx}
                            className="h-full w-full bg-cover bg-center"
                            style={{ backgroundImage: `url(${previewUrl})` }}
                          />
                        ))}
                      </div>
                    ) : previewUrl ? (
                      <img
                        src={previewUrl}
                        alt="Captured preview"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="px-4 text-center">
                        <Camera className="mx-auto mb-1.5 h-7 w-7 text-[#57534E]" />
                        <p className="text-[12.5px] font-medium text-[#18181B]">
                          Tap below to snap with Camera
                        </p>
                        <p className="text-[11px] text-[#8C877E]">
                          Preview &amp; confirm before saving to your studio
                        </p>
                      </div>
                    )}

                    <div className="absolute right-2 bottom-2 left-2 flex items-center justify-between gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF]/95 px-2.5 py-1.5 text-[11.5px] font-medium text-[#57534E] shadow-xs hover:text-[#18181B]">
                        <span>Gallery / File</span>
                        <input
                          type="file"
                          accept="image/*"
                          data-testid="mobile-gallery-input"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleFilePicked(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF]/95 px-3 py-1.5 text-[12px] font-medium text-[#18181B] shadow-xs">
                        <Camera className="h-3.5 w-3.5" />
                        <span>{previewUrl ? 'Retake' : 'Take Photo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleFilePicked(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                      {kind === 'material_photo'
                        ? 'Material Name'
                        : kind === 'blueprint_sketch'
                          ? 'Sketch Name'
                          : 'Furniture Name (Optional — editable in preview)'}
                    </label>
                    <input
                      type="text"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      placeholder={
                        kind === 'material_photo'
                          ? 'e.g. Bathroom Travertine Tile'
                          : kind === 'blueprint_sketch'
                            ? 'e.g. Ground Floor Sketch'
                            : 'e.g. Living Room Shelf'
                      }
                      className="w-full rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-2 text-[13.5px] font-medium text-[#18181B] focus:border-[#2F5FD0] focus:bg-[#FFFFFF]"
                    />
                  </div>

                  {/* Material Tile Size & Grout Preview Controls */}
                  {kind === 'material_photo' && (
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="mb-0.5 block text-[10px] font-semibold text-[#57534E] uppercase">
                          Width (cm)
                        </label>
                        <input
                          type="number"
                          min="5"
                          value={tileWidthCm}
                          onChange={(e) => setTileWidthCm(e.target.value)}
                          className="font-mono-num w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px]"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] font-semibold text-[#57534E] uppercase">
                          Length (cm)
                        </label>
                        <input
                          type="number"
                          min="5"
                          value={tileHeightCm}
                          onChange={(e) => setTileHeightCm(e.target.value)}
                          className="font-mono-num w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px]"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] font-semibold text-[#57534E] uppercase">
                          Grout (mm)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="8"
                          value={groutWidthMm}
                          onChange={(e) => setGroutWidthMm(Number(e.target.value))}
                          className="font-mono-num w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px]"
                        />
                      </div>
                    </div>
                  )}

                  {kind === 'furniture_photo' ? (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={Boolean(busyMessage) || !selectedFile}
                        onClick={() => void handleDetectItems()}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2F5FD0] py-3 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#244EB2] disabled:opacity-50"
                      >
                        {busyMessage ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                        <span>{busyMessage ?? 'Detect & Preview Before Saving'}</span>
                      </button>
                      {selectedFile && !busyMessage && (
                        <div className="flex items-center justify-between px-1">
                          <button
                            type="button"
                            onClick={resetDraft}
                            className="text-[11.5px] font-medium text-[#C83232]"
                          >
                            Discard Photo
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleQuickSendInbox()}
                            className="text-[11.5px] font-medium text-[#57534E] underline"
                          >
                            Quick Send Raw to Inbox
                          </button>
                        </div>
                      )}
                    </div>
                  ) : kind === 'material_photo' ? (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!selectedFile || Boolean(busyMessage)}
                        onClick={resetDraft}
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-[#C83232]/30 bg-[#C83232]/8 py-2.5 text-[12.5px] font-semibold text-[#C83232] disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Discard
                      </button>
                      <button
                        type="button"
                        disabled={!selectedFile || Boolean(busyMessage)}
                        onClick={() => void handleSaveMaterial()}
                        className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1E7F5C] py-2.5 text-[12.5px] font-semibold text-white disabled:opacity-50"
                      >
                        {busyMessage ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Check className="h-4 w-4" />
                        )}
                        <span>{busyMessage ? 'Saving…' : 'Save Material'}</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(busyMessage) || !selectedFile}
                      onClick={() => void handleQuickSendInbox()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C1917] py-3 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#2F2A27] disabled:opacity-50"
                    >
                      {busyMessage ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      <span>{busyMessage ?? 'Send Sketch to Desktop Studio'}</span>
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Recently Synced Inbox List */}
            {inbox.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                    Desktop Inbox Queue
                  </span>
                  <span className="font-mono-num text-[11px] text-[#8C877E]">
                    {inbox.length} items
                  </span>
                </div>
                {inbox.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] p-2.5"
                  >
                    <img
                      src={item.photoUrl}
                      alt={item.label}
                      className="h-12 w-12 shrink-0 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-[#18181B]">
                        {item.label}
                      </div>
                      <div className="font-mono-num text-[11px] text-[#57534E]">
                        {item.proposal
                          ? `${formatLength(item.proposal.widthMm, 'cm')} × ${formatLength(item.proposal.depthMm, 'cm')} × ${formatLength(item.proposal.heightMm, 'cm')}`
                          : item.kind.replace('_', ' ')}
                        {item.priceCents !== undefined
                          ? ` · ${formatPriceCents(item.priceCents, item.currency)}`
                          : ''}
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1E7F5C]/12 px-2 py-0.5 text-[11px] font-semibold text-[#1E7F5C]">
                      <Check className="h-3 w-3" /> Synced
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-2.5">
            <div className="px-1 text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
              Saved House Plans ({projects.length})
            </div>
            {projects.map((p) => (
              <div
                key={p.id}
                className="group overflow-hidden rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF]"
              >
                <ProjectPreview
                  name={p.name}
                  preview={p.preview}
                  thumbnailUrl={p.thumbnailUrl}
                  onOpen={() => openProjectIn3D(p.id)}
                  onResetThumbnail={() => {
                    void apiClient
                      .deleteProjectThumbnail(p.id)
                      .then(() => {
                        setProjects((prev) =>
                          prev.map((item) =>
                            item.id === p.id ? { ...item, thumbnailUrl: null } : item,
                          ),
                        );
                      })
                      .catch(() => undefined);
                  }}
                />
                <div className="flex items-center justify-between p-3.5">
                  <div>
                    <div className="text-[14px] font-semibold text-[#18181B]">{p.name}</div>
                    <div className="font-mono-num mt-0.5 text-[11.5px] text-[#57534E]">
                      {p.floorCount} {p.floorCount === 1 ? 'floor' : 'floors'} ·{' '}
                      {formatArea(p.totalAreaMm2, p.unitSystem)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openProjectIn3D(p.id)}
                    className="rounded-lg bg-[#1C1917] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#333]"
                  >
                    Open 3D
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Bottom Tab Navigation */}
      <nav className="fixed right-0 bottom-0 left-0 mx-auto flex max-w-md border-t border-[#E5E2DC] bg-[#FFFFFF] px-4 py-2">
        <button
          type="button"
          onClick={() => openMobileTab('snap')}
          className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-[11.5px] font-medium ${
            bottomTab === 'snap' ? 'text-[#18181B]' : 'text-[#8C877E]'
          }`}
        >
          <Camera className="h-4 w-4" />
          <span>Snap &amp; Preview</span>
        </button>
        <button
          type="button"
          onClick={() => openMobileTab('projects')}
          className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-[11.5px] font-medium ${
            bottomTab === 'projects' ? 'text-[#18181B]' : 'text-[#8C877E]'
          }`}
        >
          <FolderKanban className="h-4 w-4" />
          <span>3D Projects</span>
        </button>
      </nav>

      {viewingProjectId && (
        <Mobile3DViewer
          projectId={viewingProjectId}
          onBack={() => {
            openMobileTab('projects');
            void apiClient
              .listProjects()
              .then((list) => setProjects(list))
              .catch(() => undefined);
          }}
          onOpenSnap={() => {
            openMobileTab('snap');
          }}
        />
      )}
    </div>
  );
}
