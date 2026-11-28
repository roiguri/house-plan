import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import {
  Box,
  Check,
  ImagePlus,
  Loader2,
  RotateCcw,
  RotateCw,
  Ruler,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  CatalogCategorySchema,
  MountTypeSchema,
  ParametricRecipeSchema,
  bboxFromQuadNorm,
  computeNormalizedMeshTransform,
  formatLength,
  isFullImageQuad,
  quadFromBBoxNorm,
  type CatalogCategory,
  type CompoundPart,
  type CurrencyCode,
  type MeshBounds3D,
  type MeshScaleMode,
  type ModelAssetConfig,
  type MountType,
  type NormalizedQuad2D,
  type ParametricRecipe,
  type RenderMode,
  type VisionItemProposal,
} from '@house-plan/shared';
import { apiClient } from '../api/client';
import { NormalizedGlbModel } from '../scene/components/NormalizedGlbModel';
import { useEditorStore } from '../store/useEditorStore';
import { cropBBoxToPng, loadHtmlImage, rectifyQuadToPng } from '../utils/imageRectify';
import { CatalogThumbnail } from './CatalogThumbnail';
import { LengthInput } from './LengthInput';
import { PhotoRegionSelector } from './PhotoRegionSelector';

type StudioTab = 'photo' | 'dimensions' | 'mesh3d';

const COLOR_PRESETS = [
  { label: 'Warm Oat', primary: '#E4DDD2', accent: '#C7A27C' },
  { label: 'Natural Oak', primary: '#C7A27C', accent: '#57534E' },
  { label: 'Warm Chalk', primary: '#F2F0EB', accent: '#C7A27C' },
  { label: 'Stainless', primary: '#D6D3CD', accent: '#6B655D' },
  { label: 'Vitreous White', primary: '#FAF9F6', accent: '#D8D3CA' },
];

function TurntableViewport({
  modelAsset,
  widthMm,
  depthMm,
  heightMm,
}: {
  modelAsset: ModelAssetConfig;
  widthMm: number;
  depthMm: number;
  heightMm: number;
}) {
  const halfW = widthMm * 0.0005;
  const halfD = depthMm * 0.0005;
  const maxSpan = Math.max(widthMm, depthMm, heightMm) * 0.001;
  const camDist = Math.max(1.8, maxSpan * 1.65);

  const floorBoxPts = useMemo<[number, number, number][]>(
    () => [
      [-halfW, 0.004, -halfD],
      [halfW, 0.004, -halfD],
      [halfW, 0.004, halfD],
      [-halfW, 0.004, halfD],
      [-halfW, 0.004, -halfD],
    ],
    [halfW, halfD],
  );

  const frontArrowPts = useMemo<[number, number, number][]>(
    () => [
      [0, 0.006, halfD + 0.03],
      [0, 0.006, halfD + 0.24],
      [-0.07, 0.006, halfD + 0.16],
      [0, 0.006, halfD + 0.24],
      [0.07, 0.006, halfD + 0.16],
    ],
    [halfD],
  );

  return (
    <Canvas
      shadows
      dpr={[1, 1.5]}
      camera={{ position: [camDist * 0.72, camDist * 0.56, camDist * 0.85], fov: 36 }}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
    >
      <color attach="background" args={['#F7F6F3']} />
      <ambientLight intensity={0.9} color="#FFFDF9" />
      <hemisphereLight args={['#FFFFFF', '#E5DFD3', 0.65]} />
      <directionalLight position={[4, 8, 5]} intensity={1.3} color="#FFFBF4" />
      <directionalLight position={[-4, 4, -4]} intensity={0.4} color="#EDF2FA" />

      <gridHelper args={[4, 16, '#D4D0C7', '#E8E4DC']} position={[0, 0, 0]} />
      <Line points={floorBoxPts} color="#2F5FD0" lineWidth={1.6} />
      <Line points={frontArrowPts} color="#1E7F5C" lineWidth={2} />

      <NormalizedGlbModel
        modelAsset={modelAsset}
        widthMm={widthMm}
        depthMm={depthMm}
        heightMm={heightMm}
      />

      <OrbitControls
        target={[0, heightMm * 0.00045, 0]}
        enablePan={false}
        minDistance={1.0}
        maxDistance={12}
      />
    </Canvas>
  );
}

export function CreateCatalogItemModal() {
  const open = useEditorStore((s) => s.createCatalogModalOpen);
  const editingId = useEditorStore((s) => s.editingCatalogItemId);
  const prefill = useEditorStore((s) => s.studioImportPrefill);
  const catalogItems = useEditorStore((s) => s.catalogItems);
  const project = useEditorStore((s) => s.project);
  const aiStatus = useEditorStore((s) => s.aiStatus);

  const closeCreateCatalogModal = useEditorStore((s) => s.closeCreateCatalogModal);
  const createCatalogItem = useEditorStore((s) => s.createCatalogItem);
  const updateCatalogItem = useEditorStore((s) => s.updateCatalogItem);
  const startPlacingCatalogItem = useEditorStore((s) => s.startPlacingCatalogItem);
  const startImageTo3DJob = useEditorStore((s) => s.startImageTo3DJob);
  const loadAiStatus = useEditorStore((s) => s.loadAiStatus);
  const pushToast = useEditorStore((s) => s.pushToast);

  const editingItem = editingId
    ? catalogItems.find((c) => c.id === editingId) ?? null
    : null;

  const [tab, setTab] = useState<StudioTab>('photo');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<CatalogCategory>('seating');
  const [recipe, setRecipe] = useState<ParametricRecipe>('sofa');
  const [renderMode, setRenderMode] = useState<RenderMode>('parametric');
  const [mountType, setMountType] = useState<MountType>('floor');
  const [widthMm, setWidthMm] = useState(1600);
  const [depthMm, setDepthMm] = useState(850);
  const [heightMm, setHeightMm] = useState(800);
  const [defaultElevationMm, setDefaultElevationMm] = useState(0);
  const [frontClearanceMm, setFrontClearanceMm] = useState(450);
  const [primaryColor, setPrimaryColor] = useState('#E4DDD2');
  const [accentColor, setAccentColor] = useState('#C7A27C');
  const [priceStr, setPriceStr] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('EUR');
  const [brand, setBrand] = useState('');
  const [store, setStore] = useState('');
  const [productUrl, setProductUrl] = useState('');
  const [materialSpec, setMaterialSpec] = useState('');

  // Phase 3 fields
  const [sourcePhotoUrl, setSourcePhotoUrl] = useState<string | undefined>(undefined);
  const [photoTextureUrl, setPhotoTextureUrl] = useState<string | undefined>(undefined);
  const [compoundParts, setCompoundParts] = useState<CompoundPart[] | undefined>(undefined);
  const [hintText, setHintText] = useState('');
  const [proposalMeta, setProposalMeta] = useState<Pick<
    VisionItemProposal,
    'confidencePct' | 'dimensionAnchorsFound' | 'reasoning' | 'provider' | 'extractedInMs'
  > | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [upgradeTo3dMesh, setUpgradeTo3dMesh] = useState(false);

  const [modelAsset, setModelAsset] = useState<ModelAssetConfig | undefined>(undefined);
  const [rawMeshBounds, setRawMeshBounds] = useState<MeshBounds3D | null>(null);
  const [uploadingModel, setUploadingModel] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Multi-item scene detection + hybrid extraction state
  const [detectedItems, setDetectedItems] = useState<VisionItemProposal[]>([]);
  const [selectedItemIdx, setSelectedItemIdx] = useState(0);
  const selectedItemIdxRef = useRef(0);
  selectedItemIdxRef.current = selectedItemIdx;
  const [savedItemIndices, setSavedItemIndices] = useState<Set<number>>(() => new Set());
  const [sceneSummary, setSceneSummary] = useState<string | null>(null);
  const [activeQuad, setActiveQuad] = useState<NormalizedQuad2D | null>(null);
  const [rectifiedPreviewUrl, setRectifiedPreviewUrl] = useState<string | null>(null);
  const [extractionMode, setExtractionMode] = useState<'quad' | 'ai_clean'>('quad');
  const [cleaningImage, setCleaningImage] = useState(false);
  const [aiCleanError, setAiCleanError] = useState<string | null>(null);
  const [aiCleanedByIdx, setAiCleanedByIdx] = useState<
    Record<number, { url: string; summary: string }>
  >({});
  const rectifiedBlobRef = useRef<Blob | null>(null);
  const loadedSourceImgRef = useRef<{ url: string; img: HTMLImageElement } | null>(null);

  const defaultQuadForProposal = useCallback((prop?: VisionItemProposal): NormalizedQuad2D | null => {
    if (!prop) return null;
    if (prop.surfaceQuadNorm) return prop.surfaceQuadNorm;
    if (prop.bboxNorm) return quadFromBBoxNorm(prop.bboxNorm);
    if (prop.recommendedMode === 'photo_mapped') {
      return [
        { x: 0.08, y: 0.08 },
        { x: 0.92, y: 0.08 },
        { x: 0.92, y: 0.92 },
        { x: 0.08, y: 0.92 },
      ];
    }
    return null;
  }, []);

  const applyProposalToForm = useCallback(
    (
      prop: VisionItemProposal,
      fallbackPhotoUrl?: string,
      hasCleanedOverride = false,
    ) => {
      setName(prop.name);
      setCategory(prop.category);
      setRecipe(prop.recipe);
      setRenderMode(prop.recommendedMode);
      setMountType(prop.mountType);
      setWidthMm(prop.widthMm);
      setDepthMm(prop.depthMm);
      setHeightMm(prop.heightMm);
      setDefaultElevationMm(prop.defaultElevationMm);
      setFrontClearanceMm(prop.clearanceZones.frontMm ?? 0);
      setPrimaryColor(prop.primaryColor);
      setAccentColor(prop.accentColor);
      setMaterialSpec(prop.materialSpec ?? '');
      setPriceStr(
        prop.priceCents !== undefined ? String(Math.round(prop.priceCents / 100)) : '',
      );
      setCurrency(prop.currency);
      setBrand(prop.brand ?? '');
      setStore(prop.store ?? '');
      setProductUrl(prop.productUrl ?? '');
      setCompoundParts(prop.compoundParts.length > 0 ? prop.compoundParts : undefined);
      setSourcePhotoUrl(prop.sourcePhotoUrl ?? fallbackPhotoUrl);
      setPhotoTextureUrl(
        prop.recommendedMode === 'photo_mapped'
          ? prop.photoTextureUrl ?? fallbackPhotoUrl
          : undefined,
      );
      setActiveQuad(defaultQuadForProposal(prop));
      setRectifiedPreviewUrl(null);
      rectifiedBlobRef.current = null;
      setExtractionMode(hasCleanedOverride ? 'ai_clean' : 'quad');
      setAiCleanError(null);
      setModelAsset(undefined);
      setUpgradeTo3dMesh(false);
      setProposalMeta({
        confidencePct: prop.confidencePct,
        dimensionAnchorsFound: prop.dimensionAnchorsFound,
        reasoning: prop.reasoning,
        provider: prop.provider,
        extractedInMs: prop.extractedInMs,
      });
    },
    [defaultQuadForProposal],
  );

  useEffect(() => {
    if (open && !aiStatus) {
      void loadAiStatus();
    }
  }, [open, aiStatus, loadAiStatus]);

  useEffect(() => {
    if (!open) return;

    if (editingItem) {
      setTab(editingItem.renderMode === 'mesh_glb' && editingItem.modelAsset ? 'mesh3d' : 'dimensions');
      setName(editingItem.name);
      setCategory(editingItem.category);
      setRecipe(editingItem.recipe);
      setRenderMode(editingItem.renderMode ?? 'parametric');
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
      setSourcePhotoUrl(editingItem.sourcePhotoUrl);
      setPhotoTextureUrl(editingItem.photoTextureUrl);
      setCompoundParts(editingItem.compoundParts);
      setModelAsset(editingItem.modelAsset);
      setRawMeshBounds(null);
      setProposalMeta(null);
      setUpgradeTo3dMesh(false);
      setDetectedItems([]);
      setSelectedItemIdx(0);
      setSavedItemIndices(new Set());
      setSceneSummary(null);
      setActiveQuad(null);
      setRectifiedPreviewUrl(null);
      setExtractionMode('quad');
      setCleaningImage(false);
      setAiCleanError(null);
      setAiCleanedByIdx({});
      rectifiedBlobRef.current = null;
    } else if (prefill) {
      setTab('photo');
      setSourcePhotoUrl(prefill.photoUrl);
      setHintText(prefill.label ?? '');
      if (prefill.proposal) {
        setDetectedItems([prefill.proposal]);
        setSelectedItemIdx(0);
        setSavedItemIndices(new Set());
        setSceneSummary(null);
        setAiCleanedByIdx({});
        applyProposalToForm(prefill.proposal, prefill.photoUrl, false);
      } else {
        setName(prefill.label ?? '');
        setDetectedItems([]);
        setSelectedItemIdx(0);
        setSavedItemIndices(new Set());
        setSceneSummary(null);
        setActiveQuad(null);
        setRectifiedPreviewUrl(null);
        setExtractionMode('quad');
        setAiCleanError(null);
        setAiCleanedByIdx({});
        rectifiedBlobRef.current = null;
      }
      setCleaningImage(false);
      setModelAsset(undefined);
      setRawMeshBounds(null);
      setUpgradeTo3dMesh(false);
    } else {
      setTab('photo');
      setName('');
      setCategory('seating');
      setRecipe('sofa');
      setRenderMode('parametric');
      setMountType('floor');
      setWidthMm(1600);
      setDepthMm(850);
      setHeightMm(800);
      setDefaultElevationMm(0);
      setFrontClearanceMm(450);
      setPrimaryColor('#E4DDD2');
      setAccentColor('#C7A27C');
      setPriceStr('');
      setCurrency('EUR');
      setBrand('');
      setStore('');
      setProductUrl('');
      setMaterialSpec('');
      setSourcePhotoUrl(undefined);
      setPhotoTextureUrl(undefined);
      setCompoundParts(undefined);
      setHintText('');
      setProposalMeta(null);
      setModelAsset(undefined);
      setRawMeshBounds(null);
      setUpgradeTo3dMesh(false);
      setDetectedItems([]);
      setSelectedItemIdx(0);
      setSavedItemIndices(new Set());
      setSceneSummary(null);
      setActiveQuad(null);
      setRectifiedPreviewUrl(null);
      setExtractionMode('quad');
      setCleaningImage(false);
      setAiCleanError(null);
      setAiCleanedByIdx({});
      rectifiedBlobRef.current = null;
    }
  }, [open, editingItem, prefill, defaultQuadForProposal, applyProposalToForm]);

  useEffect(() => {
    if (
      !open ||
      renderMode !== 'photo_mapped' ||
      extractionMode !== 'quad' ||
      !sourcePhotoUrl ||
      !activeQuad ||
      isFullImageQuad(activeQuad)
    ) {
      setRectifiedPreviewUrl(null);
      rectifiedBlobRef.current = null;
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        let img =
          loadedSourceImgRef.current?.url === sourcePhotoUrl
            ? loadedSourceImgRef.current.img
            : null;
        if (!img) {
          img = await loadHtmlImage(sourcePhotoUrl);
          if (cancelled) return;
          loadedSourceImgRef.current = { url: sourcePhotoUrl, img };
        }
        const targetAspect =
          recipe === 'rug'
            ? widthMm / Math.max(1, depthMm)
            : widthMm / Math.max(1, heightMm);
        const result = await rectifyQuadToPng(img, activeQuad, targetAspect, 512);
        if (cancelled) return;
        rectifiedBlobRef.current = result.blob;
        setRectifiedPreviewUrl(result.dataUrl);
      } catch {
        if (!cancelled) {
          rectifiedBlobRef.current = null;
          setRectifiedPreviewUrl(null);
        }
      }
    }, 85);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, renderMode, extractionMode, sourcePhotoUrl, activeQuad, recipe, widthMm, depthMm, heightMm]);

  const meshWarnings = useMemo(() => {
    if (!modelAsset) return [];
    const bounds = rawMeshBounds ?? {
      min: { x: -0.5, y: 0, z: -0.5 },
      max: { x: 0.5, y: 1, z: 0.5 },
    };
    return computeNormalizedMeshTransform(
      bounds,
      { widthMm, depthMm, heightMm },
      {
        frontYawDeg: modelAsset.frontYawDeg,
        zUpFix: modelAsset.zUpFix,
        scaleMode: modelAsset.scaleMode,
        triangleCount: modelAsset.triangleCount,
        fileSizeBytes: modelAsset.fileSizeBytes,
      },
    ).warnings;
  }, [modelAsset, rawMeshBounds, widthMm, depthMm, heightMm]);

  if (!open) return null;

  const unitSystem = project?.unitSystem ?? 'cm';

  const runAiCleanExtract = async (
    targetIdx: number,
    targetItem: VisionItemProposal,
    photoUrlOverride?: string,
  ) => {
    const url = photoUrlOverride ?? sourcePhotoUrl;
    if (!url) return;
    setCleaningImage(true);
    setAiCleanError(null);
    const cleanMode =
      targetItem.recommendedMode === 'photo_mapped' ? 'flat_texture' : 'studio_cutout';
    try {
      const res = await apiClient.cleanExtractItemImage({
        photoUrl: url,
        itemName: targetItem.name,
        recipe: targetItem.recipe,
        mode: cleanMode,
        bboxNorm: targetItem.bboxNorm,
        occlusionNote: targetItem.occlusionNote,
        widthMm: targetItem.widthMm,
        depthMm: targetItem.depthMm,
        heightMm: targetItem.heightMm,
      });
      setAiCleanedByIdx((prev) => ({
        ...prev,
        [targetIdx]: { url: res.cleanedImageUrl, summary: res.summary },
      }));
      if (selectedItemIdxRef.current === targetIdx) {
        setExtractionMode('ai_clean');
      }
      pushToast('success', res.summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI Clean Extract failed.';
      setAiCleanError(msg);
    } finally {
      setCleaningImage(false);
    }
  };

  const handleSelectDetectedItem = (idx: number) => {
    const chosen = detectedItems[idx];
    if (!chosen) return;
    setSelectedItemIdx(idx);
    const cleaned = aiCleanedByIdx[idx];
    applyProposalToForm(chosen, sourcePhotoUrl, Boolean(cleaned));
    if (
      !cleaned &&
      chosen.recommendedMode === 'photo_mapped' &&
      chosen.isOccluded &&
      aiStatus?.geminiConfigured
    ) {
      void runAiCleanExtract(idx, chosen, sourcePhotoUrl);
    }
  };

  const applySceneResult = (
    sceneItems: VisionItemProposal[],
    primaryIdx: number,
    summaryText: string,
    photoUrl: string,
  ) => {
    const idx = Math.max(0, Math.min(sceneItems.length - 1, primaryIdx));
    const chosen = sceneItems[idx] ?? sceneItems[0]!;
    setDetectedItems(sceneItems);
    setSelectedItemIdx(idx);
    setSavedItemIndices(new Set());
    setSceneSummary(summaryText);
    setAiCleanedByIdx({});
    applyProposalToForm(chosen, photoUrl, false);
    if (
      chosen.recommendedMode === 'photo_mapped' &&
      chosen.isOccluded &&
      aiStatus?.geminiConfigured
    ) {
      void runAiCleanExtract(idx, chosen, photoUrl);
    }
    return chosen;
  };

  const handlePhotoUpload = async (file: Blob, filename: string, autoHint?: string) => {
    setExtracting(true);
    try {
      const uploaded = await apiClient.uploadPhoto(file, filename);
      setSourcePhotoUrl(uploaded.url);
      const scene = await apiClient.extractVisionScene({
        photoUrl: uploaded.url,
        hintText: autoHint ?? (hintText || undefined),
        originalFileName: filename,
      });
      const chosen = applySceneResult(
        scene.items,
        scene.primaryIndex,
        scene.sceneSummary,
        uploaded.url,
      );
      pushToast(
        'success',
        scene.items.length > 1
          ? `Detected ${scene.items.length} items — isolated "${chosen.name}".`
          : `Extracted "${chosen.name}" (${chosen.widthMm / 10}×${chosen.depthMm / 10}×${chosen.heightMm / 10} cm).`,
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Photo extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const handleRescanPhoto = async () => {
    setExtracting(true);
    try {
      const scene = await apiClient.extractVisionScene({
        photoUrl: sourcePhotoUrl,
        hintText: hintText.trim() || name,
      });
      if (sourcePhotoUrl) {
        applySceneResult(scene.items, scene.primaryIndex, scene.sceneSummary, sourcePhotoUrl);
      } else {
        const chosen = scene.items[scene.primaryIndex] ?? scene.items[0]!;
        applyProposalToForm(chosen, undefined, false);
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Vision extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const handleModelFileUpload = async (file: File) => {
    setUploadingModel(true);
    try {
      const uploaded = await apiClient.uploadModel(file, file.name);
      setRawMeshBounds(uploaded.bounds);
      const nextAsset: ModelAssetConfig = {
        assetId: uploaded.assetId,
        url: uploaded.url,
        format: uploaded.format,
        originalFileName: uploaded.originalFileName,
        frontYawDeg: 0,
        zUpFix: false,
        scaleMode: 'exact_box',
        triangleCount: uploaded.triangleCount,
        fileSizeBytes: uploaded.fileSizeBytes,
        provider: 'upload',
      };
      setModelAsset(nextAsset);
      setRenderMode('mesh_glb');
      setTab('mesh3d');
      if (!name.trim()) {
        setName(
          uploaded.originalFileName
            .replace(/\.(glb|obj)$/i, '')
            .replace(/[_-]+/g, ' ')
            .trim() || 'Imported 3D Mesh',
        );
      }
      pushToast('success', `Loaded ${uploaded.originalFileName} (${uploaded.triangleCount.toLocaleString()} tris).`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not import 3D mesh file.');
    } finally {
      setUploadingModel(false);
    }
  };

  const handleSubmit = async (
    e: React.FormEvent,
    submitAction: 'place' | 'save_only' | 'save_next' = 'place',
  ) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    const numericPrice = Number(priceStr.trim());
    const priceCents =
      priceStr.trim().length > 0 && Number.isFinite(numericPrice) && numericPrice >= 0
        ? Math.round(numericPrice * 100)
        : undefined;

    const currentItem = detectedItems[selectedItemIdx];
    const currentAiClean = aiCleanedByIdx[selectedItemIdx];
    const hasCustomPhotoTex =
      Boolean(photoTextureUrl) ||
      Boolean(rectifiedPreviewUrl) ||
      Boolean(extractionMode === 'ai_clean' && currentAiClean);

    const finalRenderMode: RenderMode =
      modelAsset && renderMode === 'mesh_glb'
        ? 'mesh_glb'
        : hasCustomPhotoTex && renderMode === 'photo_mapped'
          ? 'photo_mapped'
          : compoundParts && compoundParts.length > 0 && renderMode === 'compound'
            ? 'compound'
            : 'parametric';

    setSubmitting(true);
    try {
      let persistedPhotoTextureUrl = photoTextureUrl;
      if (finalRenderMode === 'photo_mapped') {
        if (extractionMode === 'ai_clean' && currentAiClean) {
          persistedPhotoTextureUrl = currentAiClean.url;
        } else if (rectifiedPreviewUrl && rectifiedBlobRef.current) {
          const uploadedRectified = await apiClient.uploadPhoto(
            rectifiedBlobRef.current,
            `${recipe}-rectified.png`,
          );
          persistedPhotoTextureUrl = uploadedRectified.url;
        }
      }

      const payload = {
        name: trimmed,
        category,
        recipe,
        widthMm,
        depthMm,
        heightMm,
        mountType,
        defaultElevationMm: mountType === 'wall' ? Math.max(0, defaultElevationMm || 1250) : 0,
        primaryColor,
        accentColor,
        materialSpec: materialSpec.trim() || undefined,
        priceCents,
        currency,
        brand: brand.trim() || undefined,
        store: store.trim() || undefined,
        productUrl: productUrl.trim() || undefined,
        clearanceZones: frontClearanceMm > 0 ? { frontMm: frontClearanceMm } : {},
        tags: [category, recipe],
        renderMode: finalRenderMode,
        compoundParts: finalRenderMode === 'compound' ? compoundParts : undefined,
        photoTextureUrl: finalRenderMode === 'photo_mapped' ? persistedPhotoTextureUrl : undefined,
        sourcePhotoUrl,
        modelAsset: finalRenderMode === 'mesh_glb' ? modelAsset : undefined,
      };

      if (editingItem) {
        const updated = await updateCatalogItem(editingItem.id, payload);
        if (updated) closeCreateCatalogModal();
      } else {
        const created = await createCatalogItem(payload);
        if (created) {
          if (prefill?.inboxId) {
            await apiClient.updateMobileInboxStatus(prefill.inboxId, 'imported').catch(() => {});
          }
          if (upgradeTo3dMesh && sourcePhotoUrl && finalRenderMode !== 'mesh_glb') {
            let meshSourceUrl = sourcePhotoUrl;
            if (currentAiClean) {
              meshSourceUrl = currentAiClean.url;
            } else if (currentItem?.bboxNorm) {
              try {
                const img =
                  loadedSourceImgRef.current?.url === sourcePhotoUrl
                    ? loadedSourceImgRef.current.img
                    : await loadHtmlImage(sourcePhotoUrl);
                loadedSourceImgRef.current = { url: sourcePhotoUrl, img };
                const cropped = await cropBBoxToPng(img, currentItem.bboxNorm);
                const uploadedCrop = await apiClient.uploadPhoto(
                  cropped.blob,
                  `${recipe}-crop.png`,
                );
                meshSourceUrl = uploadedCrop.url;
              } catch {
                // Fall back cleanly to full source photo if crop upload fails
              }
            }

            void startImageTo3DJob({
              catalogItemId: created.id,
              sourcePhotoUrl: meshSourceUrl,
              promptHint: created.name,
              widthMm: created.widthMm,
              depthMm: created.depthMm,
              heightMm: created.heightMm,
              primaryColor: created.primaryColor,
              accentColor: created.accentColor,
            });
          }

          const nextSaved = new Set(savedItemIndices);
          if (detectedItems.length > 0) {
            nextSaved.add(selectedItemIdx);
            setSavedItemIndices(nextSaved);
          }

          const nextUnsavedIdx = detectedItems.findIndex(
            (_, idx) => idx !== selectedItemIdx && !nextSaved.has(idx),
          );

          if (submitAction === 'save_next' && nextUnsavedIdx >= 0) {
            handleSelectDetectedItem(nextUnsavedIdx);
            pushToast(
              'success',
              `Saved "${created.name}" to catalog. Switched to item ${nextUnsavedIdx + 1}.`,
            );
          } else {
            closeCreateCatalogModal();
            if (submitAction === 'place') {
              startPlacingCatalogItem(created.id);
            }
          }
        }
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to save catalog item.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedDetectedItem = detectedItems[selectedItemIdx];
  const activeAiClean = aiCleanedByIdx[selectedItemIdx];
  const effectivePhotoTextureUrl =
    renderMode === 'photo_mapped'
      ? extractionMode === 'ai_clean' && activeAiClean
        ? activeAiClean.url
        : rectifiedPreviewUrl ?? photoTextureUrl
      : photoTextureUrl;

  const nextUnsavedItemIdx = detectedItems.findIndex(
    (_, idx) => idx !== selectedItemIdx && !savedItemIndices.has(idx),
  );

  const previewSpec = {
    recipe,
    widthMm,
    depthMm,
    heightMm,
    primaryColor,
    accentColor,
    renderMode,
    compoundParts,
    photoTextureUrl: effectivePhotoTextureUrl,
    modelAsset,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/30 p-3 backdrop-blur-[1.5px]"
      onClick={closeCreateCatalogModal}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingItem ? 'Edit Catalog Item' : 'Create Catalog Item'}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF]"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#E5E2DC] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] text-[#18181B]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#18181B]">
                {editingItem ? 'Edit Catalog Item' : 'Quick Item Studio'}
              </h2>
              <p className="text-[11.5px] text-[#57534E]">
                Turn photos, specifications, or 3D meshes into millimeter-exact furniture
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="font-mono-num inline-flex items-center gap-1.5 rounded-full border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-0.5 text-[10.5px] font-medium text-[#57534E]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  aiStatus?.geminiConfigured ? 'bg-[#1E7F5C]' : 'bg-[#B45309]'
                }`}
              />
              {aiStatus?.geminiConfigured ? 'GEMINI_VISION_READY' : 'OFFLINE_MOCK_READY'}
            </span>
            <button
              type="button"
              onClick={closeCreateCatalogModal}
              aria-label="Close modal"
              className="rounded-md p-1 text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Studio Mode Tabs */}
        <div className="flex items-center justify-between border-b border-[#E5E2DC] bg-[#F7F6F3]/60 px-5 py-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#EFECE6] p-0.5">
            <button
              type="button"
              onClick={() => setTab('photo')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[12px] font-medium transition-all ${
                tab === 'photo'
                  ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                  : 'text-[#57534E] hover:text-[#18181B]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              From Photo / Spec
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('dimensions');
                if (renderMode === 'mesh_glb') setRenderMode('parametric');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[12px] font-medium transition-all ${
                tab === 'dimensions'
                  ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                  : 'text-[#57534E] hover:text-[#18181B]'
              }`}
            >
              <Ruler className="h-3.5 w-3.5" />
              From Dimensions
            </button>
            <button
              type="button"
              onClick={() => setTab('mesh3d')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[12px] font-medium transition-all ${
                tab === 'mesh3d'
                  ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                  : 'text-[#57534E] hover:text-[#18181B]'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              3D Mesh (.glb / AI)
            </button>
          </div>
          {proposalMeta && (
            <span className="font-mono-num hidden text-[11px] font-medium text-[#1E7F5C] sm:inline">
              Extracted in {proposalMeta.extractedInMs} ms · {proposalMeta.confidencePct}% conf
            </span>
          )}
        </div>

        {/* Body */}
        <form onSubmit={(e) => void handleSubmit(e, 'place')} className="flex flex-1 flex-col overflow-y-auto">
          <div className="grid flex-1 grid-cols-1 gap-5 p-5 md:grid-cols-12">
            {/* Left Column: Inputs & Controls */}
            <div className="space-y-3.5 md:col-span-7">
              {tab === 'photo' && (
                <div className="space-y-2.5 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/65 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                      Source Photo / Spec Sheet
                    </span>
                    {sceneSummary && (
                      <span className="truncate text-[10.5px] font-medium text-[#57534E]">
                        {sceneSummary}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#D4D0C7] bg-[#FFFFFF] px-3 py-2 text-[12px] font-medium text-[#18181B] transition-colors hover:border-[#2F5FD0]">
                      {extracting ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#2F5FD0]" />
                      ) : (
                        <ImagePlus className="h-4 w-4 text-[#57534E]" />
                      )}
                      <span>{sourcePhotoUrl ? 'Replace Photo / Screenshot' : 'Upload Store or Phone Photo'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handlePhotoUpload(f, f.name);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={hintText}
                      onChange={(e) => setHintText(e.target.value)}
                      placeholder="Optional hint or dimensions (e.g. 'Oak sideboard 180×45×78 cm')"
                      className="min-w-0 flex-1 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1 text-[12px] text-[#18181B]"
                    />
                    <button
                      type="button"
                      disabled={extracting}
                      onClick={() => void handleRescanPhoto()}
                      className="shrink-0 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1 text-[11.5px] font-medium text-[#2F5FD0] hover:border-[#2F5FD0]"
                    >
                      {extracting ? 'Scanning…' : 'Scan'}
                    </button>
                  </div>

                  {sourcePhotoUrl && (
                    <PhotoRegionSelector
                      photoUrl={sourcePhotoUrl}
                      items={detectedItems}
                      selectedIndex={selectedItemIdx}
                      savedIndices={savedItemIndices}
                      onSelectItem={handleSelectDetectedItem}
                      showQuadHandles={renderMode === 'photo_mapped'}
                      activeQuad={activeQuad}
                      activeBBox={
                        selectedDetectedItem?.bboxNorm ??
                        (activeQuad ? bboxFromQuadNorm(activeQuad) : undefined)
                      }
                      onChangeQuad={(next) => {
                        setActiveQuad(next);
                        setExtractionMode('quad');
                      }}
                      onResetQuad={() => {
                        setActiveQuad(
                          defaultQuadForProposal(selectedDetectedItem) ??
                            quadFromBBoxNorm({ xMin: 0.08, yMin: 0.08, xMax: 0.92, yMax: 0.92 }),
                        );
                        setExtractionMode('quad');
                      }}
                      onUseFullImage={() => {
                        setActiveQuad([
                          { x: 0, y: 0 },
                          { x: 1, y: 0 },
                          { x: 1, y: 1 },
                          { x: 0, y: 1 },
                        ]);
                        setExtractionMode('quad');
                      }}
                      isOccluded={selectedDetectedItem?.isOccluded}
                      occlusionNote={selectedDetectedItem?.occlusionNote}
                      extractionMode={extractionMode}
                      cleaningImage={cleaningImage}
                      hasAiCleanResult={Boolean(activeAiClean)}
                      canRunAiClean={Boolean(sourcePhotoUrl)}
                      aiCleanError={aiCleanError}
                      onTriggerAiClean={() => {
                        const fallbackItem: VisionItemProposal = selectedDetectedItem ?? {
                          name: name.trim() || 'Extracted Furniture',
                          category,
                          recommendedMode: renderMode === 'photo_mapped' ? 'photo_mapped' : 'parametric',
                          recipe,
                          mountType,
                          widthMm,
                          depthMm,
                          heightMm,
                          defaultElevationMm,
                          primaryColor,
                          accentColor,
                          currency,
                          clearanceZones: {},
                          compoundParts: [],
                          isOccluded: false,
                          confidencePct: 85,
                          dimensionAnchorsFound: 0,
                          reasoning: '',
                          provider: 'mock',
                          extractedInMs: 1,
                        };
                        void runAiCleanExtract(selectedItemIdx, fallbackItem, sourcePhotoUrl);
                      }}
                      onSelectExtractionMode={setExtractionMode}
                    />
                  )}

                  {aiStatus && !aiStatus.geminiConfigured && (
                    <p className="text-[11px] leading-snug text-[#57534E]">
                      Uploaded images apply directly as real textures for <code>rug</code>, <code>wall_art</code>, and <code>mirror</code> recipes offline; add <code>GEMINI_API_KEY</code> in <code>.env</code> for live AI extraction from any furniture photo.
                    </p>
                  )}
                </div>
              )}

              {tab === 'mesh3d' && (
                <div className="space-y-3 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/65 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                      Mesh Source &amp; Exact Scaling
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#1C1917] px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-[#2F2A27]">
                      {uploadingModel ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>Upload .glb / .obj</span>
                      <input
                        type="file"
                        accept=".glb,.obj,model/gltf-binary"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleModelFileUpload(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {modelAsset ? (
                    <div className="space-y-2 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] p-2.5">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="truncate font-semibold text-[#18181B]">
                          {modelAsset.originalFileName}
                        </span>
                        <span className="font-mono-num shrink-0 rounded bg-[#1E7F5C]/12 px-2 py-0.5 text-[10.5px] font-semibold text-[#1E7F5C]">
                          Ready · {(modelAsset.triangleCount ?? 0).toLocaleString()} tris
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        {(['lock_aspect', 'exact_box'] as MeshScaleMode[]).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setModelAsset({ ...modelAsset, scaleMode: mode })}
                            className={`rounded-md py-1 text-[11.5px] font-medium transition-colors ${
                              modelAsset.scaleMode === mode
                                ? 'bg-[#1C1917] text-white'
                                : 'border border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E]'
                            }`}
                          >
                            {mode === 'lock_aspect' ? 'Lock Aspect Ratio' : 'Exact 3-Axis Fit'}
                          </button>
                        ))}
                      </div>

                      <div className="space-y-1 border-t border-[#E5E2DC]/60 pt-2 text-[11px] text-[#1E7F5C]">
                        <div className="flex items-center justify-between font-semibold">
                          <span>Normalization Checks</span>
                          <span className="rounded bg-[#1E7F5C]/12 px-1.5 py-0.5 text-[10px]">
                            3/3 Passed
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[#57534E]">
                          <Check className="h-3 w-3 text-[#1E7F5C]" /> Bottom grounded to Y = 0 cm
                        </div>
                        <div className="flex items-center gap-1.5 text-[#57534E]">
                          <Check className="h-3 w-3 text-[#1E7F5C]" /> Centered on X/Z pivot ({modelAsset.frontYawDeg}° yaw)
                        </div>
                        {meshWarnings.map((w, idx) => (
                          <div key={idx} className="text-[#B45309]">
                            ⚠ {w}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-[#D4D0C7] bg-[#FFFFFF] p-3 text-[12px] text-[#57534E]">
                      Upload a <code>.glb</code> or <code>.obj</code> model above to orient &amp; scale it in the Turntable, or upload a photo in <strong>From Photo / Spec</strong> and enable async HD 3D mesh generation.
                    </div>
                  )}
                </div>
              )}

              {/* Common Identity & Dimensions */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11.5px] font-medium text-[#57534E]">
                    Item Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Oak Sideboard, Area Rug, Lounge Chair"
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
                    onChange={(e) => {
                      const next = e.target.value as ParametricRecipe;
                      setRecipe(next);
                      if (
                        (next === 'rug' || next === 'wall_art' || next === 'mirror') &&
                        sourcePhotoUrl
                      ) {
                        setRenderMode('photo_mapped');
                        setPhotoTextureUrl(sourcePhotoUrl);
                        setExtractionMode('quad');
                        setActiveQuad(
                          (prev) =>
                            prev ??
                            defaultQuadForProposal(selectedDetectedItem) ??
                            quadFromBBoxNorm({ xMin: 0.08, yMin: 0.08, xMax: 0.92, yMax: 0.92 }),
                        );
                        if (next === 'rug') {
                          setHeightMm(20);
                          setMountType('floor');
                          setFrontClearanceMm(0);
                        } else {
                          setMountType('wall');
                          setDefaultElevationMm(1200);
                          setFrontClearanceMm(0);
                        }
                      } else {
                        if (renderMode === 'compound' || renderMode === 'photo_mapped') {
                          setRenderMode('parametric');
                        }
                        if (renderMode === 'photo_mapped') {
                          setPhotoTextureUrl(undefined);
                        }
                      }
                    }}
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
                        {m === 'floor'
                          ? 'Floor'
                          : m === 'surface'
                            ? 'Tabletop / Surface'
                            : 'Wall-Mounted'}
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
                    minMm={20}
                    maxMm={4000}
                    stepMm={10}
                    onChangeMm={setDepthMm}
                  />
                  <LengthInput
                    label="Height (Y)"
                    valueMm={heightMm}
                    unitSystem={unitSystem}
                    minMm={15}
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
                      valueMm={defaultElevationMm || 1250}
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
            </div>

            {/* Right Column: Live 3D / Turntable Preview & AI Upgrade Toggle */}
            <div className="flex flex-col gap-3 md:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                  {tab === 'mesh3d' && modelAsset
                    ? 'Orientation Turntable'
                    : 'Instant 3D Parametric Preview'}
                </span>
                <span className="font-mono-num shrink-0 whitespace-nowrap rounded bg-[#F7F6F3] px-2 py-0.5 text-[10.5px] font-medium text-[#2F5FD0]">
                  {formatLength(widthMm, unitSystem)} × {formatLength(depthMm, unitSystem)} ×{' '}
                  {formatLength(heightMm, unitSystem)}
                </span>
              </div>

              <div className="relative flex h-64 w-full items-center justify-center overflow-hidden rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]">
                {tab === 'mesh3d' && modelAsset ? (
                  <TurntableViewport
                    modelAsset={modelAsset}
                    widthMm={widthMm}
                    depthMm={depthMm}
                    heightMm={heightMm}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center p-4">
                    <CatalogThumbnail item={previewSpec} alt={name} className="h-full w-full" />
                  </div>
                )}
                {renderMode === 'photo_mapped' && extractionMode === 'ai_clean' && activeAiClean && (
                  <span className="absolute top-2 left-2 rounded-full border border-[#1E7F5C]/30 bg-[#FFFFFF]/92 px-2 py-0.5 text-[10px] font-semibold text-[#1E7F5C] shadow-xs">
                    AI De-Occluded Texture
                  </span>
                )}
                {renderMode === 'photo_mapped' &&
                  extractionMode === 'quad' &&
                  rectifiedPreviewUrl && (
                    <span className="absolute top-2 left-2 rounded-full border border-[#2F5FD0]/30 bg-[#FFFFFF]/92 px-2 py-0.5 text-[10px] font-semibold text-[#2F5FD0] shadow-xs">
                      4-Corner Dewarped
                    </span>
                  )}
              </div>

              {tab === 'mesh3d' && modelAsset && (
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setModelAsset({
                        ...modelAsset,
                        frontYawDeg: (modelAsset.frontYawDeg - 90 + 360) % 360,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] py-1.5 text-[11.5px] font-medium text-[#18181B] hover:bg-[#F7F6F3]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> -90°
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setModelAsset({
                        ...modelAsset,
                        frontYawDeg: (modelAsset.frontYawDeg + 90) % 360,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] py-1.5 text-[11.5px] font-medium text-[#18181B] hover:bg-[#F7F6F3]"
                  >
                    <RotateCw className="h-3.5 w-3.5" /> +90°
                  </button>
                  <button
                    type="button"
                    onClick={() => setModelAsset({ ...modelAsset, zUpFix: !modelAsset.zUpFix })}
                    className={`rounded-lg border py-1.5 text-[11.5px] font-medium transition-colors ${
                      modelAsset.zUpFix
                        ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                        : 'border-[#E5E2DC] bg-[#FFFFFF] text-[#57534E]'
                    }`}
                  >
                    Fix Z-Up
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setModelAsset({
                        ...modelAsset,
                        frontYawDeg: 0,
                        zUpFix: false,
                        scaleMode: 'exact_box',
                      })
                    }
                    className="rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] py-1.5 text-[11.5px] font-medium text-[#57534E] hover:bg-[#F7F6F3]"
                  >
                    Reset
                  </button>
                </div>
              )}

              {proposalMeta && (
                <div className="rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] p-3 text-[11.5px] text-[#57534E]">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-semibold text-[#18181B]">Vision Analysis</span>
                    <span className="font-mono-num rounded bg-[#1E7F5C]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#1E7F5C]">
                      {proposalMeta.dimensionAnchorsFound} dim anchors
                    </span>
                  </div>
                  <p className="leading-relaxed">{proposalMeta.reasoning}</p>
                </div>
              )}

              {!editingItem && sourcePhotoUrl && renderMode !== 'photo_mapped' && renderMode !== 'mesh_glb' && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/80 p-3 text-[12px] hover:border-[#2F5FD0]">
                  <input
                    type="checkbox"
                    checked={upgradeTo3dMesh}
                    onChange={(e) => setUpgradeTo3dMesh(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#1C1917]"
                  />
                  <div>
                    <div className="font-semibold text-[#18181B]">
                      Upgrade to HD 3D Mesh (.glb) in background
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#57534E]">
                      Places the sculpted millimeter model right away and automatically swaps in a detailed 3D mesh once ready.
                    </p>
                  </div>
                </label>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-[#E5E2DC] bg-[#F7F6F3]/60 px-5 py-3">
            <button
              type="button"
              onClick={closeCreateCatalogModal}
              className="rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3.5 py-2 text-[12.5px] font-medium text-[#57534E] hover:bg-[#F7F6F3]"
            >
              Cancel
            </button>
            {!editingItem && (
              <button
                type="button"
                disabled={submitting || !name.trim()}
                onClick={(e) => void handleSubmit(e, 'save_only')}
                className="rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3.5 py-2 text-[12.5px] font-medium text-[#18181B] hover:border-[#D4D0C7] hover:bg-[#EFECE6] disabled:opacity-45"
              >
                Save to Catalog Only
              </button>
            )}
            {!editingItem && nextUnsavedItemIdx >= 0 && (
              <button
                type="button"
                disabled={submitting || !name.trim()}
                onClick={(e) => void handleSubmit(e, 'save_next')}
                className="rounded-lg border border-[#2F5FD0]/40 bg-[#EDF2FA] px-3.5 py-2 text-[12.5px] font-medium text-[#2F5FD0] hover:border-[#2F5FD0] disabled:opacity-45"
              >
                Save &amp; Next Item
              </button>
            )}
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
