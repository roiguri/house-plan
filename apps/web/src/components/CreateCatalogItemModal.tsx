import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import {
  ArrowLeft,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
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
  getCatalogItemOwnership,
  isFullImageQuad,
  prefersPhotoMappedMode,
  quadFromBBoxNorm,
  type CatalogCategory,
  type CompoundPart,
  type CurrencyCode,
  type DetectedSceneItem,
  type DimensionSource,
  type FaceTextures,
  type ItemLight,
  type ItemOwnership,
  type MeshBounds3D,
  type MeshScaleMode,
  type ModelAssetConfig,
  type MountType,
  type NormalizedBBox2D,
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
import { FacePhotoMapper } from './FacePhotoMapper';
import { LengthInput } from './LengthInput';
import {
  DimensionProvenanceBadge,
  DimensionProvenanceSummary,
  KnownDetailsSection,
  createEmptyKnownDetails,
  knownDetailsToApiPayload,
  type KnownDetailsState,
} from './KnownDetailsSection';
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
  const [dimensionSource, setDimensionSource] = useState<DimensionSource | undefined>(undefined);
  const [specSources, setSpecSources] = useState<string[] | undefined>(undefined);
  const [knownDetails, setKnownDetails] = useState<KnownDetailsState>(() =>
    createEmptyKnownDetails(),
  );
  const [defaultElevationMm, setDefaultElevationMm] = useState(0);
  const [frontClearanceMm, setFrontClearanceMm] = useState(450);
  const [primaryColor, setPrimaryColor] = useState('#E4DDD2');
  const [accentColor, setAccentColor] = useState('#C7A27C');
  const [priceStr, setPriceStr] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('EUR');
  const [ownership, setOwnership] = useState<ItemOwnership>('owned');
  const [brand, setBrand] = useState('');
  const [store, setStore] = useState('');
  const [productUrl, setProductUrl] = useState('');
  const [materialSpec, setMaterialSpec] = useState('');

  // Phase 3 fields
  const [sourcePhotoUrl, setSourcePhotoUrl] = useState<string | undefined>(undefined);
  const [photoTextureUrl, setPhotoTextureUrl] = useState<string | undefined>(undefined);
  const [faceTextures, setFaceTextures] = useState<FaceTextures>({});
  const [showFaceMapper, setShowFaceMapper] = useState(false);
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [compoundParts, setCompoundParts] = useState<CompoundPart[] | undefined>(undefined);
  const [itemLight, setItemLight] = useState<ItemLight | undefined>(undefined);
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

  // Multi-item 2-step Mark & Review extraction state
  const [photoStage, setPhotoStage] = useState<'upload' | 'mark' | 'review'>('upload');
  const [detecting, setDetecting] = useState(false);
  const [detectedSceneItems, setDetectedSceneItems] = useState<DetectedSceneItem[]>([]);
  const [selectedItemIdx, setSelectedItemIdx] = useState(0);
  const selectedItemIdxRef = useRef(0);
  selectedItemIdxRef.current = selectedItemIdx;
  const [isCustomMark, setIsCustomMark] = useState(false);
  const [markedBBox, setMarkedBBox] = useState<NormalizedBBox2D | undefined>(undefined);
  const [markedQuad, setMarkedQuad] = useState<NormalizedQuad2D | undefined>(undefined);
  const [desiredStyle, setDesiredStyle] = useState<'photo_mapped' | 'shape_3d'>('photo_mapped');
  const [activeProposal, setActiveProposal] = useState<VisionItemProposal | null>(null);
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

  const defaultQuadForProposal = useCallback(
    (prop?: VisionItemProposal | null, fallbackBBox?: NormalizedBBox2D): NormalizedQuad2D | null => {
      if (prop?.surfaceQuadNorm) return prop.surfaceQuadNorm;
      if (prop?.bboxNorm) return quadFromBBoxNorm(prop.bboxNorm);
      if (fallbackBBox) return quadFromBBoxNorm(fallbackBBox);
      if (prop?.recommendedMode === 'photo_mapped') {
        return [
          { x: 0.08, y: 0.08 },
          { x: 0.92, y: 0.08 },
          { x: 0.92, y: 0.92 },
          { x: 0.08, y: 0.92 },
        ];
      }
      return null;
    },
    [],
  );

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
      setDimensionSource(prop.dimensionSource);
      setSpecSources(prop.specSources);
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
      setActiveProposal(prop);
      setDesiredStyle(prop.recommendedMode === 'photo_mapped' ? 'photo_mapped' : 'shape_3d');
      setActiveQuad(defaultQuadForProposal(prop, prop.bboxNorm));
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
      setPhotoStage(editingItem.sourcePhotoUrl ? 'review' : 'upload');
      setName(editingItem.name);
      setCategory(editingItem.category);
      setRecipe(editingItem.recipe);
      setRenderMode(editingItem.renderMode ?? 'parametric');
      setMountType(editingItem.mountType);
      setWidthMm(editingItem.widthMm);
      setDepthMm(editingItem.depthMm);
      setHeightMm(editingItem.heightMm);
      setDimensionSource(editingItem.dimensionSource);
      setSpecSources(editingItem.specSources);
      setKnownDetails(
        createEmptyKnownDetails({
          brand: editingItem.brand,
          productUrl: editingItem.productUrl,
        }),
      );
      setDefaultElevationMm(editingItem.defaultElevationMm);
      setFrontClearanceMm(editingItem.clearanceZones.frontMm ?? 0);
      setPrimaryColor(editingItem.primaryColor);
      setAccentColor(editingItem.accentColor);
      setPriceStr(
        editingItem.priceCents !== undefined ? String((editingItem.priceCents / 100).toFixed(0)) : '',
      );
      setCurrency(editingItem.currency);
      setOwnership(getCatalogItemOwnership(editingItem));
      setBrand(editingItem.brand ?? '');
      setStore(editingItem.store ?? '');
      setProductUrl(editingItem.productUrl ?? '');
      setMaterialSpec(editingItem.materialSpec ?? '');
      setSourcePhotoUrl(editingItem.sourcePhotoUrl);
      setPhotoTextureUrl(editingItem.photoTextureUrl);
      setFaceTextures(editingItem.faceTextures ? { ...editingItem.faceTextures } : {});
      setShowFaceMapper(
        Boolean(
          editingItem.faceTextures &&
            Object.values(editingItem.faceTextures).some((v) => Boolean(v)),
        ),
      );
      setCompoundParts(editingItem.compoundParts);
      setItemLight(
        editingItem.light
          ? { ...editingItem.light, offsetMm: { ...editingItem.light.offsetMm } }
          : undefined,
      );
      setModelAsset(editingItem.modelAsset);
      setRawMeshBounds(null);
      setProposalMeta(null);
      setUpgradeTo3dMesh(false);
      setDetectedSceneItems([]);
      setSelectedItemIdx(0);
      setIsCustomMark(false);
      setMarkedBBox(undefined);
      setMarkedQuad(undefined);
      setDesiredStyle(editingItem.renderMode === 'photo_mapped' ? 'photo_mapped' : 'shape_3d');
      setActiveProposal(null);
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
        const bbox =
          prefill.proposal.bboxNorm ??
          (prefill.proposal.surfaceQuadNorm
            ? bboxFromQuadNorm(prefill.proposal.surfaceQuadNorm)
            : { xMin: 0.08, yMin: 0.08, xMax: 0.92, yMax: 0.92 });
        setDetectedSceneItems([
          {
            label: prefill.proposal.name,
            category: prefill.proposal.category,
            recipe: prefill.proposal.recipe,
            recommendedMode: prefill.proposal.recommendedMode,
            mountType: prefill.proposal.mountType,
            bboxNorm: bbox,
            surfaceQuadNorm: prefill.proposal.surfaceQuadNorm,
            isOccluded: prefill.proposal.isOccluded,
            occlusionNote: prefill.proposal.occlusionNote,
          },
        ]);
        setSelectedItemIdx(0);
        setIsCustomMark(false);
        setMarkedBBox(bbox);
        setMarkedQuad(prefill.proposal.surfaceQuadNorm);
        setSavedItemIndices(new Set());
        setSceneSummary(null);
        setAiCleanedByIdx({});
        applyProposalToForm(prefill.proposal, prefill.photoUrl, false);
        setPhotoStage('review');
      } else {
        setName(prefill.label ?? '');
        setDetectedSceneItems([]);
        setSelectedItemIdx(0);
        setIsCustomMark(false);
        setMarkedBBox({ xMin: 0.08, yMin: 0.08, xMax: 0.92, yMax: 0.92 });
        setMarkedQuad(undefined);
        setDesiredStyle('photo_mapped');
        setActiveProposal(null);
        setSavedItemIndices(new Set());
        setSceneSummary(null);
        setActiveQuad(null);
        setRectifiedPreviewUrl(null);
        setExtractionMode('quad');
        setAiCleanError(null);
        setAiCleanedByIdx({});
        rectifiedBlobRef.current = null;
        setPhotoStage('mark');
      }
      setCleaningImage(false);
      setModelAsset(undefined);
      setRawMeshBounds(null);
      setUpgradeTo3dMesh(false);
    } else {
      setTab('photo');
      setPhotoStage('upload');
      setDetecting(false);
      setName('');
      setCategory('seating');
      setRecipe('sofa');
      setRenderMode('parametric');
      setMountType('floor');
      setWidthMm(1600);
      setDepthMm(850);
      setHeightMm(800);
      setDimensionSource(undefined);
      setSpecSources(undefined);
      setKnownDetails(createEmptyKnownDetails());
      setShowMoreDetails(false);
      setDefaultElevationMm(0);
      setFrontClearanceMm(450);
      setPrimaryColor('#E4DDD2');
      setAccentColor('#C7A27C');
      setPriceStr('');
      setCurrency('EUR');
      setOwnership('owned');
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
      setDetectedSceneItems([]);
      setSelectedItemIdx(0);
      setIsCustomMark(false);
      setMarkedBBox(undefined);
      setMarkedQuad(undefined);
      setDesiredStyle('photo_mapped');
      setActiveProposal(null);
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
    if (!open || editingItem || !prefill || prefill.proposal) return;
    let cancelled = false;
    setDetecting(true);
    void apiClient
      .detectVisionScene({
        photoUrl: prefill.photoUrl,
        hintText: prefill.label || undefined,
      })
      .then((scene) => {
        if (cancelled) return;
        const idx = Math.max(0, Math.min(scene.items.length - 1, scene.primaryIndex));
        const chosen = scene.items[idx] ?? scene.items[0]!;
        setDetectedSceneItems(scene.items);
        setSelectedItemIdx(idx);
        setIsCustomMark(false);
        setMarkedBBox(chosen.bboxNorm);
        setMarkedQuad(chosen.surfaceQuadNorm);
        setDesiredStyle(prefersPhotoMappedMode(chosen.recipe) ? 'photo_mapped' : 'shape_3d');
        setName(chosen.label);
        setCategory(chosen.category);
        setRecipe(chosen.recipe);
        setMountType(chosen.mountType);
        setSceneSummary(scene.sceneSummary);
      })
      .catch(() => {
        // Keep manual default box cleanly
      })
      .finally(() => {
        if (!cancelled) setDetecting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, editingItem, prefill]);

  useEffect(() => {
    if (
      !open ||
      photoStage !== 'review' ||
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
        const result = await rectifyQuadToPng(img, activeQuad, targetAspect, 640);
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
  }, [
    open,
    photoStage,
    renderMode,
    extractionMode,
    sourcePhotoUrl,
    activeQuad,
    recipe,
    widthMm,
    depthMm,
    heightMm,
  ]);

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

  const applyDetectedSelection = (chosen: DetectedSceneItem, idx: number) => {
    setSelectedItemIdx(idx);
    setIsCustomMark(false);
    setMarkedBBox(chosen.bboxNorm);
    setMarkedQuad(chosen.surfaceQuadNorm);
    setDesiredStyle(prefersPhotoMappedMode(chosen.recipe) ? 'photo_mapped' : 'shape_3d');
    setName(chosen.label);
    setCategory(chosen.category);
    setRecipe(chosen.recipe);
    setMountType(chosen.mountType);
  };

  const applyDetectionResult = (
    sceneItems: DetectedSceneItem[],
    primaryIdx: number,
    summaryText: string,
  ) => {
    const idx = Math.max(0, Math.min(sceneItems.length - 1, primaryIdx));
    const chosen = sceneItems[idx] ?? sceneItems[0]!;
    setDetectedSceneItems(sceneItems);
    setSavedItemIndices(new Set());
    setSceneSummary(summaryText);
    setAiCleanedByIdx({});
    setActiveProposal(null);
    setProposalMeta(null);
    applyDetectedSelection(chosen, idx);
    setPhotoStage('mark');
    return chosen;
  };

  const handlePhotoUpload = async (file: Blob, filename: string, autoHint?: string) => {
    setDetecting(true);
    try {
      const uploaded = await apiClient.uploadPhoto(file, filename);
      setSourcePhotoUrl(uploaded.url);
      const scene = await apiClient.detectVisionScene({
        photoUrl: uploaded.url,
        hintText: autoHint ?? (hintText || undefined),
        originalFileName: filename,
      });
      const chosen = applyDetectionResult(scene.items, scene.primaryIndex, scene.sceneSummary);
      pushToast(
        'success',
        scene.items.length > 1
          ? `Detected ${scene.items.length} items — mark one and click Extract Selected Item.`
          : `Detected "${chosen.label}" — adjust box or click Extract Selected Item.`,
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Item detection failed.');
    } finally {
      setDetecting(false);
    }
  };

  const handleExtractMarkedItem = async (overrideHint?: string) => {
    if (!sourcePhotoUrl) return;
    setExtracting(true);
    try {
      const targetIdx = isCustomMark ? -1 : selectedItemIdx;
      const sceneItem = !isCustomMark ? detectedSceneItems[selectedItemIdx] : undefined;
      const prop = await apiClient.extractVisionItem({
        photoUrl: sourcePhotoUrl,
        bboxNorm: markedBBox,
        surfaceQuadNorm: markedQuad,
        selectedLabel: isCustomMark
          ? overrideHint || hintText.trim() || name.trim() || undefined
          : sceneItem?.label,
        preferredMode: desiredStyle,
        hintText: overrideHint ?? (hintText.trim() || undefined),
        ...knownDetailsToApiPayload(knownDetails),
      });
      applyProposalToForm(
        {
          ...prop,
          brand: prop.brand ?? (knownDetails.brand.trim() || undefined),
          productUrl: prop.productUrl ?? (knownDetails.productUrl.trim() || undefined),
        },
        sourcePhotoUrl,
        Boolean(aiCleanedByIdx[targetIdx]),
      );
      setPhotoStage('review');
      setShowMoreDetails(false);
      pushToast(
        'success',
        `Extracted "${prop.name}" (${prop.widthMm / 10}×${prop.depthMm / 10}×${prop.heightMm / 10} cm).`,
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Focused item extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const handleRedetectScene = async () => {
    if (!sourcePhotoUrl) return;
    setDetecting(true);
    try {
      const scene = await apiClient.detectVisionScene({
        photoUrl: sourcePhotoUrl,
        hintText: hintText.trim() || name || undefined,
      });
      applyDetectionResult(scene.items, scene.primaryIndex, scene.sceneSummary);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Scene detection failed.');
    } finally {
      setDetecting(false);
    }
  };

  const handleStyleSwitch = (nextStyle: 'photo_mapped' | 'shape_3d') => {
    setDesiredStyle(nextStyle);
    if (photoStage !== 'review') return;
    if (nextStyle === 'photo_mapped') {
      setRenderMode('photo_mapped');
      setPhotoTextureUrl(sourcePhotoUrl);
      setExtractionMode('quad');
      const fallbackQuad =
        activeProposal?.surfaceQuadNorm ??
        markedQuad ??
        (markedBBox ? quadFromBBoxNorm(markedBBox) : null) ??
        quadFromBBoxNorm({ xMin: 0.08, yMin: 0.08, xMax: 0.92, yMax: 0.92 });
      setActiveQuad(fallbackQuad);
    } else {
      setRenderMode(compoundParts && compoundParts.length > 0 ? 'compound' : 'parametric');
      setPhotoTextureUrl(undefined);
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

    const currentSceneItem = !isCustomMark ? detectedSceneItems[selectedItemIdx] : undefined;
    const currentBBox = activeProposal?.bboxNorm ?? markedBBox ?? currentSceneItem?.bboxNorm;
    const aiKeyIdx = isCustomMark ? -1 : selectedItemIdx;
    const currentAiClean = aiCleanedByIdx[aiKeyIdx];
    const hasMappedFaces = Object.values(faceTextures).some((v) => Boolean(v));
    const hasCustomPhotoTex =
      hasMappedFaces ||
      Boolean(photoTextureUrl) ||
      Boolean(rectifiedPreviewUrl) ||
      Boolean(extractionMode === 'ai_clean' && currentAiClean);

    const finalRenderMode: RenderMode =
      modelAsset && renderMode === 'mesh_glb'
        ? 'mesh_glb'
        : hasMappedFaces || (hasCustomPhotoTex && renderMode === 'photo_mapped')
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
        dimensionSource,
        specSources,
        mountType,
        defaultElevationMm: mountType === 'wall' ? Math.max(0, defaultElevationMm || 1250) : 0,
        primaryColor,
        accentColor,
        materialSpec: materialSpec.trim() || undefined,
        priceCents,
        currency,
        ownership,
        brand: brand.trim() || undefined,
        store: store.trim() || undefined,
        productUrl: productUrl.trim() || undefined,
        clearanceZones: frontClearanceMm > 0 ? { frontMm: frontClearanceMm } : {},
        tags: [category, recipe],
        renderMode: finalRenderMode,
        compoundParts: finalRenderMode === 'compound' ? compoundParts : undefined,
        photoTextureUrl: finalRenderMode === 'photo_mapped' ? persistedPhotoTextureUrl : undefined,
        faceTextures: hasMappedFaces ? faceTextures : undefined,
        sourcePhotoUrl,
        modelAsset: finalRenderMode === 'mesh_glb' ? modelAsset : undefined,
      };

      if (editingItem) {
        const updated = await updateCatalogItem(editingItem.id, {
          ...payload,
          priceCents: priceCents ?? null,
          light: category === 'lighting' ? itemLight ?? null : null,
        });
        if (updated) closeCreateCatalogModal();
      } else {
        const created = await createCatalogItem({
          ...payload,
          light: category === 'lighting' ? itemLight : undefined,
        });
        if (created) {
          if (prefill?.inboxId) {
            await apiClient.updateMobileInboxStatus(prefill.inboxId, 'imported').catch(() => {});
          }
          if (upgradeTo3dMesh && sourcePhotoUrl && finalRenderMode !== 'mesh_glb') {
            let meshSourceUrl = sourcePhotoUrl;
            if (currentAiClean) {
              meshSourceUrl = currentAiClean.url;
            } else if (currentBBox) {
              try {
                const img =
                  loadedSourceImgRef.current?.url === sourcePhotoUrl
                    ? loadedSourceImgRef.current.img
                    : await loadHtmlImage(sourcePhotoUrl);
                loadedSourceImgRef.current = { url: sourcePhotoUrl, img };
                const cropped = await cropBBoxToPng(img, currentBBox);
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
          if (!isCustomMark && detectedSceneItems.length > 0) {
            nextSaved.add(selectedItemIdx);
            setSavedItemIndices(nextSaved);
          }

          const nextUnsavedIdx = detectedSceneItems.findIndex(
            (_, idx) => idx !== selectedItemIdx && !nextSaved.has(idx),
          );

          if (submitAction === 'save_next' && nextUnsavedIdx >= 0) {
            const nextItem = detectedSceneItems[nextUnsavedIdx]!;
            applyDetectedSelection(nextItem, nextUnsavedIdx);
            setActiveProposal(null);
            setProposalMeta(null);
            setPhotoStage('mark');
            pushToast(
              'success',
              `Saved "${created.name}" to catalog. Mark & extract item ${nextUnsavedIdx + 1}.`,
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

  const selectedSceneItem = !isCustomMark ? detectedSceneItems[selectedItemIdx] : undefined;
  const aiKeyIdx = isCustomMark ? -1 : selectedItemIdx;
  const activeAiClean = aiCleanedByIdx[aiKeyIdx];
  const effectivePhotoTextureUrl =
    renderMode === 'photo_mapped'
      ? extractionMode === 'ai_clean' && activeAiClean
        ? activeAiClean.url
        : rectifiedPreviewUrl ?? photoTextureUrl
      : photoTextureUrl;

  const nextUnsavedItemIdx = detectedSceneItems.findIndex(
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
    faceTextures: Object.values(faceTextures).some((v) => Boolean(v)) ? faceTextures : undefined,
    modelAsset,
  };

  const isStep1 =
    !editingItem &&
    ((tab === 'photo' && photoStage !== 'review') || (tab === 'mesh3d' && !modelAsset));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/30 p-2 sm:p-3 backdrop-blur-[1.5px]"
      onClick={closeCreateCatalogModal}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingItem ? 'Edit Catalog Item' : 'Add Catalog Item'}
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] ${
          isStep1 ? 'max-w-2xl' : 'max-w-4xl'
        }`}
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#E5E2DC] px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] text-[#18181B]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-[14.5px] font-semibold tracking-[-0.01em] text-[#18181B] sm:text-[15.5px]">
                  {editingItem ? 'Edit Catalog Item' : 'Add Catalog Item'}
                </h2>
                {!editingItem && (
                  <span className="rounded-full bg-[#F7F6F3] px-2 py-0.5 text-[10.5px] font-medium text-[#57534E]">
                    {isStep1 ? 'Step 1 of 2' : 'Step 2 of 2'}
                  </span>
                )}
              </div>
              <p className="hidden text-[11.5px] text-[#57534E] sm:block">
                {editingItem
                  ? 'Review dimensions, finish, and placement details'
                  : isStep1
                    ? tab === 'mesh3d'
                      ? 'Import a .glb or .obj 3D model'
                      : sourcePhotoUrl
                        ? 'Select the item in the photo and build its 3D model'
                        : 'Upload a photo to build a millimeter-accurate 3D item'
                    : 'Review the 3D preview and essential details before saving'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {!editingItem && !isStep1 && (
              <button
                type="button"
                onClick={() => {
                  if (tab === 'photo' && sourcePhotoUrl) {
                    setPhotoStage('mark');
                  } else {
                    setTab('photo');
                    setPhotoStage(sourcePhotoUrl ? 'mark' : 'upload');
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-[11px] font-medium text-[#2F5FD0] hover:border-[#2F5FD0]"
              >
                <ArrowLeft className="h-3 w-3" />
                {tab === 'photo' && sourcePhotoUrl ? 'Back to Photo' : 'Start from Photo'}
              </button>
            )}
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

        {/* Body */}
        <form onSubmit={(e) => void handleSubmit(e, 'place')} className="flex flex-1 flex-col overflow-y-auto">
          {isStep1 ? (
            /* ── STEP 1: Single-Focus Start / Extract View ── */
            <div className="flex flex-1 flex-col gap-4 p-5">
              {tab === 'photo' ? (
                !sourcePhotoUrl ? (
                  <div className="space-y-4">
                    <label
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const f = e.dataTransfer.files?.[0];
                        if (f) void handlePhotoUpload(f, f.name);
                      }}
                      className="flex min-h-[220px] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[#D4D0C7] bg-[#F7F6F3]/75 px-6 py-10 text-center transition-colors hover:border-[#2F5FD0] hover:bg-[#EDF2FA]/30"
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] text-[#18181B] shadow-xs">
                        {detecting || extracting ? (
                          <Loader2 className="h-5 w-5 animate-spin text-[#2F5FD0]" />
                        ) : (
                          <ImagePlus className="h-5 w-5 text-[#2F5FD0]" />
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="text-[14px] font-semibold text-[#18181B]">
                          {detecting ? 'Detecting items in photo…' : 'Drop or upload a photo'}
                        </div>
                        <p className="text-[12px] text-[#57534E]">
                          Store screenshot, room photo, or spec sheet (PNG, JPG, WebP)
                        </p>
                      </div>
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

                    <div className="flex flex-wrap items-center justify-center gap-4 text-[12px] text-[#57534E]">
                      <button
                        type="button"
                        onClick={() => {
                          setTab('dimensions');
                          if (renderMode === 'mesh_glb') setRenderMode('parametric');
                        }}
                        className="inline-flex items-center gap-1.5 font-medium text-[#57534E] underline-offset-4 hover:text-[#18181B] hover:underline"
                      >
                        <Ruler className="h-3.5 w-3.5" />
                        Create from dimensions
                      </button>
                      <span className="text-[#D4D0C7]">·</span>
                      <button
                        type="button"
                        onClick={() => setTab('mesh3d')}
                        className="inline-flex items-center gap-1.5 font-medium text-[#57534E] underline-offset-4 hover:text-[#18181B] hover:underline"
                      >
                        <Box className="h-3.5 w-3.5" />
                        Import .glb / .obj
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[#57534E]">
                        {sceneSummary || 'Select or adjust the box around your item'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={detecting || extracting}
                          onClick={() => void handleRedetectScene()}
                          className="rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#57534E] hover:border-[#2F5FD0] hover:text-[#2F5FD0] disabled:opacity-45"
                        >
                          {detecting ? 'Detecting…' : 'Re-detect'}
                        </button>
                        <label className="cursor-pointer rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#57534E] hover:border-[#2F5FD0] hover:text-[#2F5FD0]">
                          Replace photo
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
                    </div>

                    <PhotoRegionSelector
                      stage="mark"
                      photoUrl={sourcePhotoUrl}
                      items={detectedSceneItems}
                      selectedIndex={selectedItemIdx}
                      isCustomSelected={isCustomMark}
                      savedIndices={savedItemIndices}
                      onSelectItem={(idx) => {
                        const chosen = detectedSceneItems[idx];
                        if (chosen) {
                          applyDetectedSelection(chosen, idx);
                        }
                      }}
                      markedBBox={markedBBox}
                      onChangeMarkedBBox={(bbox, isCustom) => {
                        setMarkedBBox(bbox);
                        setIsCustomMark(isCustom);
                        setMarkedQuad(undefined);
                      }}
                      showQuadHandles={false}
                      activeQuad={activeQuad}
                      activeBBox={markedBBox}
                      onChangeQuad={setActiveQuad}
                      onResetQuad={() => {}}
                      onUseFullImage={() => {}}
                      isOccluded={selectedSceneItem?.isOccluded}
                      occlusionNote={selectedSceneItem?.occlusionNote}
                      extractionMode={extractionMode}
                      cleaningImage={cleaningImage}
                      hasAiCleanResult={Boolean(activeAiClean)}
                      canRunAiClean={false}
                      aiCleanError={aiCleanError}
                      onTriggerAiClean={() => {}}
                      onSelectExtractionMode={setExtractionMode}
                    />

                    <KnownDetailsSection
                      value={knownDetails}
                      onChange={setKnownDetails}
                      compact
                    />

                    <button
                      type="button"
                      disabled={extracting || detecting || !markedBBox}
                      onClick={() => void handleExtractMarkedItem()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C1917] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#2F5FD0] disabled:opacity-50"
                    >
                      {extracting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Sparkles className="h-4 w-4 text-[#FBBF24]" />
                      )}
                      {extracting ? 'Building 3D Item…' : 'Build 3D Item'}
                    </button>
                  </div>
                )
              ) : (
                /* Import .glb / .obj focused start view */
                <div className="space-y-4">
                  <label className="flex min-h-[220px] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[#D4D0C7] bg-[#F7F6F3]/75 px-6 py-10 text-center transition-colors hover:border-[#2F5FD0] hover:bg-[#EDF2FA]/30">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] text-[#18181B] shadow-xs">
                      {uploadingModel ? (
                        <Loader2 className="h-5 w-5 animate-spin text-[#2F5FD0]" />
                      ) : (
                        <Upload className="h-5 w-5 text-[#2F5FD0]" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="text-[14px] font-semibold text-[#18181B]">
                        {uploadingModel ? 'Inspecting 3D mesh…' : 'Upload a .glb or .obj model'}
                      </div>
                      <p className="text-[12px] text-[#57534E]">
                        Automatically grounded to Y = 0 and centered on X/Z
                      </p>
                    </div>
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

                  <div className="flex flex-wrap items-center justify-center gap-4 text-[12px] text-[#57534E]">
                    <button
                      type="button"
                      onClick={() => setTab('photo')}
                      className="inline-flex items-center gap-1.5 font-medium text-[#57534E] underline-offset-4 hover:text-[#18181B] hover:underline"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Start from a photo
                    </button>
                    <span className="text-[#D4D0C7]">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('dimensions');
                        if (renderMode === 'mesh_glb') setRenderMode('parametric');
                      }}
                      className="inline-flex items-center gap-1.5 font-medium text-[#57534E] underline-offset-4 hover:text-[#18181B] hover:underline"
                    >
                      <Ruler className="h-3.5 w-3.5" />
                      Create from dimensions
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* ── STEP 2: Review & Save (2 Columns: 5 Essentials + Live 3D Preview) ── */
            <div className="grid flex-1 grid-cols-1 gap-5 p-5 md:grid-cols-12">
              {/* Left Column: 5 Essentials + Collapsed More Details */}
              <div className="space-y-4 md:col-span-7">
                {/* 1. Name */}
                <div>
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

                {/* 2. W × D × H compact 3-column row with provenance badges */}
                <div className="space-y-1.5 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/60 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                      Dimensions
                    </span>
                    {specSources?.[0] && (
                      <a
                        href={specSources[0]}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10.5px] font-medium text-[#2F5FD0] hover:underline"
                      >
                        Source spec ↗
                      </a>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <LengthInput
                        label="Width"
                        valueMm={widthMm}
                        unitSystem={unitSystem}
                        minMm={100}
                        maxMm={6000}
                        stepMm={10}
                        onChangeMm={(v) => {
                          setWidthMm(v);
                          setDimensionSource((prev) => ({ ...prev, widthMm: 'measured' }));
                        }}
                      />
                      {dimensionSource?.widthMm && (
                        <div className="flex justify-end">
                          <DimensionProvenanceBadge
                            source={dimensionSource.widthMm}
                            specUrl={specSources?.[0]}
                          />
                        </div>
                      )}
                    </div>
                    <div className="space-y-1">
                      <LengthInput
                        label="Depth"
                        valueMm={depthMm}
                        unitSystem={unitSystem}
                        minMm={20}
                        maxMm={4000}
                        stepMm={10}
                        onChangeMm={(v) => {
                          setDepthMm(v);
                          setDimensionSource((prev) => ({ ...prev, depthMm: 'measured' }));
                        }}
                      />
                      {dimensionSource?.depthMm && (
                        <div className="flex justify-end">
                          <DimensionProvenanceBadge
                            source={dimensionSource.depthMm}
                            specUrl={specSources?.[0]}
                          />
                        </div>
                      )}
                    </div>
                    <div className="space-y-1">
                      <LengthInput
                        label="Height"
                        valueMm={heightMm}
                        unitSystem={unitSystem}
                        minMm={15}
                        maxMm={3500}
                        stepMm={10}
                        onChangeMm={(v) => {
                          setHeightMm(v);
                          setDimensionSource((prev) => ({ ...prev, heightMm: 'measured' }));
                        }}
                      />
                      {dimensionSource?.heightMm && (
                        <div className="flex justify-end">
                          <DimensionProvenanceBadge
                            source={dimensionSource.heightMm}
                            specUrl={specSources?.[0]}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 3. Category & 4. Ownership */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11.5px] font-medium text-[#57534E]">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => {
                        const nextCat = e.target.value as CatalogCategory;
                        const hasGlow = Boolean(compoundParts?.some((p) => p.role === 'glow'));
                        if (nextCat !== 'lighting' && (itemLight || hasGlow)) {
                          const ok = window.confirm(
                            'Changing category away from lighting will remove this item’s light source and glow parts. Continue?',
                          );
                          if (!ok) return;
                          setItemLight(undefined);
                          if (hasGlow && compoundParts) {
                            setCompoundParts(
                              compoundParts.map((p) =>
                                p.role === 'glow' ? { ...p, role: undefined } : p,
                              ),
                            );
                          }
                        }
                        setCategory(nextCat);
                      }}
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
                      Ownership
                    </label>
                    <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#EFECE6] p-0.5 text-[12px]">
                      <button
                        type="button"
                        onClick={() => setOwnership('owned')}
                        className={`rounded-md py-1.5 font-semibold transition-colors ${
                          ownership === 'owned'
                            ? 'bg-[#FFFFFF] text-[#1E7F5C] shadow-xs'
                            : 'text-[#57534E] hover:text-[#18181B]'
                        }`}
                      >
                        Owned
                      </button>
                      <button
                        type="button"
                        onClick={() => setOwnership('to_buy')}
                        className={`rounded-md py-1.5 font-semibold transition-colors ${
                          ownership === 'to_buy'
                            ? 'bg-[#FFFFFF] text-[#2F5FD0] shadow-xs'
                            : 'text-[#57534E] hover:text-[#18181B]'
                        }`}
                      >
                        Plan to Buy
                      </button>
                    </div>
                  </div>
                </div>

                {/* Price + Currency ONLY when Plan to Buy is selected */}
                {ownership === 'to_buy' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[#57534E]">
                        Price
                      </label>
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
                  </div>
                )}

                {/* 5. Collapsed "More details" Accordion */}
                <div className="rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/60">
                  <button
                    type="button"
                    onClick={() => setShowMoreDetails((prev) => !prev)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[12px] font-semibold text-[#18181B] hover:bg-[#EFECE6]/60"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {showMoreDetails ? (
                        <ChevronDown className="h-3.5 w-3.5 text-[#57534E]" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-[#57534E]" />
                      )}
                      More details
                    </span>
                    <span className="text-[11px] font-normal text-[#8C877E]">
                      Placement, finish, brand, 3D options{category === 'lighting' ? ', light' : ''}
                    </span>
                  </button>

                  {showMoreDetails && (
                    <div className="space-y-3.5 border-t border-[#E5E2DC] p-3.5">
                      {/* Placement: Mount type, elevation, front clearance */}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                            Mount Type
                          </label>
                          <select
                            value={mountType}
                            onChange={(e) => setMountType(e.target.value as MountType)}
                            className="w-full rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px] font-medium text-[#18181B]"
                          >
                            {MountTypeSchema.options.map((m) => (
                              <option key={m} value={m}>
                                {m === 'floor'
                                  ? 'Floor'
                                  : m === 'surface'
                                    ? 'Tabletop / Surface'
                                    : m === 'ceiling'
                                      ? 'Ceiling-Mounted'
                                      : 'Wall-Mounted'}
                              </option>
                            ))}
                          </select>
                        </div>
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

                      {/* Colors / Material finish & material spec */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3 py-2">
                          <span className="text-[11.5px] font-medium text-[#57534E]">
                            Material Finish
                          </span>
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
                        <input
                          type="text"
                          value={materialSpec}
                          onChange={(e) => setMaterialSpec(e.target.value)}
                          placeholder="Material / finish spec (optional)"
                          className="w-full rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px] text-[#18181B]"
                        />
                      </div>

                      {/* Brand / Store / Product URL */}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-0.5 block text-[11px] font-medium text-[#57534E]">
                            Brand
                          </label>
                          <input
                            type="text"
                            value={brand}
                            onChange={(e) => setBrand(e.target.value)}
                            placeholder="e.g. IKEA"
                            className="w-full rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px] text-[#18181B]"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[11px] font-medium text-[#57534E]">
                            Store
                          </label>
                          <input
                            type="text"
                            value={store}
                            onChange={(e) => setStore(e.target.value)}
                            placeholder="Optional"
                            className="w-full rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px] text-[#18181B]"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="mb-0.5 block text-[11px] font-medium text-[#57534E]">
                            Product URL
                          </label>
                          <input
                            type="url"
                            value={productUrl}
                            onChange={(e) => setProductUrl(e.target.value)}
                            placeholder="https://..."
                            className="w-full rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px] text-[#18181B]"
                          />
                        </div>
                      </div>

                      {/* 3D Style, Photo Crop/Clean, Face Mapper & Recipe Override */}
                      <div className="space-y-2.5 border-t border-[#E5E2DC]/80 pt-3">
                        {sourcePhotoUrl && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-[#57534E]">3D Style</span>
                            <div className="inline-flex rounded-lg bg-[#EFECE6] p-0.5">
                              <button
                                type="button"
                                onClick={() => handleStyleSwitch('photo_mapped')}
                                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                  desiredStyle === 'photo_mapped'
                                    ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                                    : 'text-[#57534E] hover:text-[#18181B]'
                                }`}
                              >
                                Photo-Textured 3D
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStyleSwitch('shape_3d')}
                                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                  desiredStyle === 'shape_3d'
                                    ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                                    : 'text-[#57534E] hover:text-[#18181B]'
                                }`}
                              >
                                3D Shape Only
                              </button>
                            </div>
                          </div>
                        )}

                        {sourcePhotoUrl && renderMode === 'photo_mapped' && (
                          <PhotoRegionSelector
                            stage="review"
                            photoUrl={sourcePhotoUrl}
                            items={detectedSceneItems}
                            selectedIndex={selectedItemIdx}
                            isCustomSelected={isCustomMark}
                            savedIndices={savedItemIndices}
                            onSelectItem={(idx) => {
                              const chosen = detectedSceneItems[idx];
                              if (chosen) {
                                applyDetectedSelection(chosen, idx);
                                setActiveProposal(null);
                                setProposalMeta(null);
                                setPhotoStage('mark');
                              }
                            }}
                            markedBBox={markedBBox}
                            onChangeMarkedBBox={(bbox, isCustom) => {
                              setMarkedBBox(bbox);
                              setIsCustomMark(isCustom);
                              setMarkedQuad(undefined);
                            }}
                            showQuadHandles
                            activeQuad={activeQuad}
                            activeBBox={
                              activeProposal?.bboxNorm ??
                              markedBBox ??
                              (activeQuad ? bboxFromQuadNorm(activeQuad) : undefined)
                            }
                            onChangeQuad={(next) => {
                              setActiveQuad(next);
                              setExtractionMode('quad');
                            }}
                            onResetQuad={() => {
                              setActiveQuad(
                                defaultQuadForProposal(activeProposal, markedBBox) ??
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
                            isOccluded={activeProposal?.isOccluded ?? selectedSceneItem?.isOccluded}
                            occlusionNote={activeProposal?.occlusionNote ?? selectedSceneItem?.occlusionNote}
                            extractionMode={extractionMode}
                            cleaningImage={cleaningImage}
                            hasAiCleanResult={Boolean(activeAiClean)}
                            canRunAiClean={Boolean(sourcePhotoUrl)}
                            aiCleanError={aiCleanError}
                            onTriggerAiClean={() => {
                              const targetBBox = activeProposal?.bboxNorm ?? markedBBox;
                              const targetOcclusion =
                                activeProposal?.occlusionNote ?? selectedSceneItem?.occlusionNote;
                              const fallbackItem: VisionItemProposal = activeProposal ?? {
                                name: name.trim() || 'Extracted Furniture',
                                category,
                                recommendedMode: 'photo_mapped',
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
                                bboxNorm: targetBBox,
                                isOccluded: Boolean(selectedSceneItem?.isOccluded),
                                occlusionNote: targetOcclusion,
                                confidencePct: 85,
                                dimensionAnchorsFound: 0,
                                reasoning: '',
                                provider: 'mock',
                                extractedInMs: 1,
                              };
                              void runAiCleanExtract(aiKeyIdx, fallbackItem, sourcePhotoUrl);
                            }}
                            onSelectExtractionMode={setExtractionMode}
                          />
                        )}

                        {!modelAsset && (
                          <div className="space-y-2">
                            <button
                              type="button"
                              onClick={() => setShowFaceMapper((prev) => !prev)}
                              className="flex w-full items-center justify-between rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3 py-1.5 text-[11.5px] font-medium text-[#18181B] hover:border-[#2F5FD0]"
                            >
                              <span>
                                Map Individual Faces (Front / Sides / Top)
                                {Object.values(faceTextures).filter(Boolean).length > 0 && (
                                  <span className="ml-1.5 rounded-full bg-[#1E7F5C]/12 px-1.5 py-0.5 text-[10px] text-[#1E7F5C]">
                                    {Object.values(faceTextures).filter(Boolean).length} mapped
                                  </span>
                                )}
                              </span>
                              <span className="text-[11px] text-[#2F5FD0]">
                                {showFaceMapper ? 'Hide' : 'Open'}
                              </span>
                            </button>
                            {showFaceMapper && (
                              <FacePhotoMapper
                                sourcePhotoUrl={sourcePhotoUrl}
                                itemName={name}
                                recipe={recipe}
                                widthMm={widthMm}
                                depthMm={depthMm}
                                heightMm={heightMm}
                                faceTextures={faceTextures}
                                onChangeFaceTextures={(next) => {
                                  setFaceTextures(next);
                                  if (Object.values(next).some((v) => Boolean(v))) {
                                    setRenderMode('photo_mapped');
                                  }
                                }}
                              />
                            )}
                          </div>
                        )}

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                            3D Geometry Recipe (override)
                          </label>
                          <select
                            value={recipe}
                            onChange={(e) => {
                              const next = e.target.value as ParametricRecipe;
                              setRecipe(next);
                              if (
                                (next === 'rug' ||
                                  next === 'wall_art' ||
                                  next === 'mirror' ||
                                  desiredStyle === 'photo_mapped') &&
                                sourcePhotoUrl
                              ) {
                                setRenderMode('photo_mapped');
                                setDesiredStyle('photo_mapped');
                                setPhotoTextureUrl(sourcePhotoUrl);
                                setExtractionMode('quad');
                                setActiveQuad(
                                  (prev) =>
                                    prev ??
                                    defaultQuadForProposal(activeProposal, markedBBox) ??
                                    quadFromBBoxNorm({ xMin: 0.08, yMin: 0.08, xMax: 0.92, yMax: 0.92 }),
                                );
                                if (next === 'rug') {
                                  setHeightMm(20);
                                  setMountType('floor');
                                  setFrontClearanceMm(0);
                                } else if (next === 'wall_art' || next === 'mirror') {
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
                            className="w-full rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px] font-medium text-[#18181B]"
                          >
                            {ParametricRecipeSchema.options.map((r) => (
                              <option key={r} value={r}>
                                {r.replace(/_/g, ' ')}
                              </option>
                            ))}
                          </select>
                        </div>

                        {modelAsset && (
                          <div className="space-y-2 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] p-2.5">
                            <div className="flex items-center justify-between text-[11.5px]">
                              <span className="truncate font-semibold text-[#18181B]">
                                {modelAsset.originalFileName}
                              </span>
                              <span className="font-mono-num shrink-0 rounded bg-[#1E7F5C]/12 px-2 py-0.5 text-[10px] font-semibold text-[#1E7F5C]">
                                {(modelAsset.triangleCount ?? 0).toLocaleString()} tris
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              {(['lock_aspect', 'exact_box'] as MeshScaleMode[]).map((mode) => (
                                <button
                                  key={mode}
                                  type="button"
                                  onClick={() => setModelAsset({ ...modelAsset, scaleMode: mode })}
                                  className={`rounded-md py-1 text-[11px] font-medium transition-colors ${
                                    modelAsset.scaleMode === mode
                                      ? 'bg-[#1C1917] text-white'
                                      : 'border border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E]'
                                  }`}
                                >
                                  {mode === 'lock_aspect' ? 'Lock Aspect Ratio' : 'Exact 3-Axis Fit'}
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-2 text-[10.5px] text-[#57534E]">
                              <Check className="h-3 w-3 text-[#1E7F5C]" /> Grounded Y = 0 · Centered X/Z ({modelAsset.frontYawDeg}°)
                            </div>
                            {meshWarnings.map((w, idx) => (
                              <div key={idx} className="text-[10.5px] text-[#B45309]">
                                ⚠ {w}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Lighting Settings (when category === 'lighting') */}
                      {category === 'lighting' && (
                        <div className="space-y-2 border-t border-[#E5E2DC]/80 pt-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                              Light Source
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (itemLight) {
                                  setItemLight(undefined);
                                } else {
                                  setItemLight({
                                    kind: 'point',
                                    offsetMm: { x: 0, y: Math.round(heightMm * 0.65), z: 0 },
                                    lumens: 400,
                                    kelvin: 2700,
                                    beamAngleDeg: 60,
                                    aimPitchDeg: -90,
                                  });
                                }
                              }}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                itemLight
                                  ? 'border border-[#C83232]/25 bg-[#C83232]/8 text-[#C83232]'
                                  : 'bg-[#1C1917] text-white'
                              }`}
                            >
                              {itemLight ? 'Remove Light' : '+ Add Light'}
                            </button>
                          </div>
                          {itemLight && (
                            <div className="grid grid-cols-3 gap-2 text-[11px]">
                              <label className="flex flex-col gap-0.5">
                                <span className="text-[#57534E]">Kind</span>
                                <select
                                  value={itemLight.kind}
                                  onChange={(e) =>
                                    setItemLight({
                                      ...itemLight,
                                      kind: e.target.value as 'point' | 'spot',
                                    })
                                  }
                                  className="rounded border border-[#E5E2DC] bg-white px-1.5 py-1 text-[11.5px] text-[#18181B]"
                                >
                                  <option value="point">Point</option>
                                  <option value="spot">Spot</option>
                                </select>
                              </label>
                              <label className="flex flex-col gap-0.5">
                                <span className="text-[#57534E]">Lumens</span>
                                <input
                                  type="number"
                                  min={50}
                                  max={15000}
                                  step={50}
                                  value={itemLight.lumens}
                                  onChange={(e) =>
                                    setItemLight({
                                      ...itemLight,
                                      lumens: Math.max(50, Math.min(15000, Math.round(Number(e.target.value) || 400))),
                                    })
                                  }
                                  className="rounded border border-[#E5E2DC] bg-white px-1.5 py-1 font-mono text-[11.5px] tabular-nums text-[#18181B]"
                                />
                              </label>
                              <label className="flex flex-col gap-0.5">
                                <span className="text-[#57534E]">Kelvin (K)</span>
                                <input
                                  type="number"
                                  min={1800}
                                  max={6500}
                                  step={100}
                                  value={itemLight.kelvin}
                                  onChange={(e) =>
                                    setItemLight({
                                      ...itemLight,
                                      kelvin: Math.max(1800, Math.min(6500, Math.round(Number(e.target.value) || 2700))),
                                    })
                                  }
                                  className="rounded border border-[#E5E2DC] bg-white px-1.5 py-1 font-mono text-[11.5px] tabular-nums text-[#18181B]"
                                />
                              </label>
                              <label className="flex flex-col gap-0.5">
                                <span className="text-[#57534E]">Offset X (mm)</span>
                                <input
                                  type="number"
                                  min={-Math.floor(widthMm / 2)}
                                  max={Math.floor(widthMm / 2)}
                                  value={itemLight.offsetMm.x}
                                  onChange={(e) =>
                                    setItemLight({
                                      ...itemLight,
                                      offsetMm: {
                                        ...itemLight.offsetMm,
                                        x: Math.round(Number(e.target.value) || 0),
                                      },
                                    })
                                  }
                                  className="rounded border border-[#E5E2DC] bg-white px-1.5 py-1 font-mono text-[11.5px] tabular-nums text-[#18181B]"
                                />
                              </label>
                              <label className="flex flex-col gap-0.5">
                                <span className="text-[#57534E]">Offset Y (mm)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={heightMm}
                                  value={itemLight.offsetMm.y}
                                  onChange={(e) =>
                                    setItemLight({
                                      ...itemLight,
                                      offsetMm: {
                                        ...itemLight.offsetMm,
                                        y: Math.round(Number(e.target.value) || 0),
                                      },
                                    })
                                  }
                                  className="rounded border border-[#E5E2DC] bg-white px-1.5 py-1 font-mono text-[11.5px] tabular-nums text-[#18181B]"
                                />
                              </label>
                              <label className="flex flex-col gap-0.5">
                                <span className="text-[#57534E]">Offset Z (mm)</span>
                                <input
                                  type="number"
                                  min={-Math.floor(depthMm / 2)}
                                  max={Math.floor(depthMm / 2)}
                                  value={itemLight.offsetMm.z}
                                  onChange={(e) =>
                                    setItemLight({
                                      ...itemLight,
                                      offsetMm: {
                                        ...itemLight.offsetMm,
                                        z: Math.round(Number(e.target.value) || 0),
                                      },
                                    })
                                  }
                                  className="rounded border border-[#E5E2DC] bg-white px-1.5 py-1 font-mono text-[11.5px] tabular-nums text-[#18181B]"
                                />
                              </label>
                              {itemLight.kind === 'spot' && (
                                <>
                                  <label className="flex flex-col gap-0.5">
                                    <span className="text-[#57534E]">Beam (°)</span>
                                    <input
                                      type="number"
                                      min={15}
                                      max={180}
                                      value={itemLight.beamAngleDeg}
                                      onChange={(e) =>
                                        setItemLight({
                                          ...itemLight,
                                          beamAngleDeg: Math.max(15, Math.min(180, Number(e.target.value) || 60)),
                                        })
                                      }
                                      className="rounded border border-[#E5E2DC] bg-white px-1.5 py-1 font-mono text-[11.5px] tabular-nums text-[#18181B]"
                                    />
                                  </label>
                                  <label className="flex flex-col gap-0.5">
                                    <span className="text-[#57534E]">Aim Pitch (°)</span>
                                    <input
                                      type="number"
                                      min={-90}
                                      max={90}
                                      value={itemLight.aimPitchDeg}
                                      onChange={(e) =>
                                        setItemLight({
                                          ...itemLight,
                                          aimPitchDeg: Math.max(-90, Math.min(90, Number(e.target.value) || -90)),
                                        })
                                      }
                                      className="rounded border border-[#E5E2DC] bg-white px-1.5 py-1 font-mono text-[11.5px] tabular-nums text-[#18181B]"
                                    />
                                  </label>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Live 3D Preview & Vision Analysis */}
              <div className="flex flex-col gap-3 md:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                    {modelAsset ? 'Orientation Turntable' : 'Live 3D Preview'}
                  </span>
                  <span className="font-mono-num shrink-0 whitespace-nowrap rounded bg-[#F7F6F3] px-2 py-0.5 text-[10.5px] font-medium text-[#2F5FD0]">
                    {formatLength(widthMm, unitSystem)} × {formatLength(depthMm, unitSystem)} ×{' '}
                    {formatLength(heightMm, unitSystem)}
                  </span>
                </div>

                <div className="relative flex h-64 w-full items-center justify-center overflow-hidden rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]">
                  {modelAsset ? (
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
                  {renderMode === 'photo_mapped' &&
                    extractionMode === 'ai_clean' &&
                    activeAiClean && (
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

                {modelAsset && (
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
                      <span className="font-mono-num text-[10px] font-medium text-[#1E7F5C]">
                        {(proposalMeta.extractedInMs / 1000).toFixed(1)} s · {proposalMeta.confidencePct}%
                      </span>
                    </div>
                    <p className="leading-relaxed">{proposalMeta.reasoning}</p>
                    <DimensionProvenanceSummary
                      dimensionSource={dimensionSource}
                      specSources={specSources}
                    />
                    {activeProposal?.warnings && activeProposal.warnings.length > 0 && (
                      <div
                        data-testid="proposal-warnings"
                        className="mt-2 rounded-lg border border-[#D97706]/35 bg-[#FEF3C7]/60 px-2.5 py-2 text-[11px] text-[#92400E]"
                      >
                        <div className="font-semibold">
                          {activeProposal.warnings.length}{' '}
                          {activeProposal.warnings.length === 1 ? 'warning' : 'warnings'}
                        </div>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4">
                          {activeProposal.warnings.slice(0, 5).map((w, idx) => (
                            <li key={idx} className="leading-snug">
                              {w}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Only show HD 3D Mesh upgrade when an Image-to-3D provider is configured */}
                {!editingItem &&
                  aiStatus?.imageTo3DConfigured &&
                  photoStage === 'review' &&
                  sourcePhotoUrl &&
                  renderMode !== 'photo_mapped' &&
                  renderMode !== 'mesh_glb' && (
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
          )}

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-[#E5E2DC] bg-[#F7F6F3]/60 px-5 py-3">
            <button
              type="button"
              onClick={closeCreateCatalogModal}
              className="rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3.5 py-2 text-[12.5px] font-medium text-[#57534E] hover:bg-[#F7F6F3]"
            >
              Cancel
            </button>
            {!isStep1 && (
              <>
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
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
