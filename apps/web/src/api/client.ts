import type {
  AiProvidersStatus,
  AssetJob,
  AutoTraceFloorDraft,
  AutoTraceWallsProposal,
  CatalogItem,
  Cc0CatalogEntry,
  CleanExtractMode,
  CleanExtractResult,
  CompanionInfo,
  CreateCatalogItemInput,
  CreateDoorPresetInput,
  CreateMaterialPackInput,
  CreateProjectInput,
  CreateShareLinkInput,
  CreateWindowPresetInput,
  DoorMatchProposal,
  DoorPreset,
  EnhanceCatalogItemProposal,
  MaterialPack,
  MeshBounds3D,
  MobileInboxItem,
  NormalizedBBox2D,
  NormalizedQuad2D,
  Project,
  ProjectSummary,
  SceneDetectionResult,
  ShareLink,
  SharedProjectPayload,
  UpdateCatalogItemInput,
  VisionItemProposal,
  VisionSceneProposal,
  WindowMatchProposal,
  WindowPreset,
} from '@house-plan/shared';

export interface UploadedBlueprintResponse {
  assetId: string;
  url: string;
  originalFileName: string;
  widthPx: number | null;
  heightPx: number | null;
}

export interface UploadedPhotoResponse {
  assetId: string;
  url: string;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
}

export interface UploadedModelResponse {
  assetId: string;
  url: string;
  format: 'glb' | 'obj';
  originalFileName: string;
  triangleCount: number;
  fileSizeBytes: number;
  bounds: MeshBounds3D;
}

export class ProjectConflictError extends Error {
  readonly status = 409;
  readonly current: Project;

  constructor(current: Project) {
    super('This project was changed somewhere else.');
    this.name = 'ProjectConflictError';
    this.current = current;
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    if (typeof data?.error === 'string' && data.error.length > 0) {
      return data.error;
    }
  } catch {
    // Fall back to status text below.
  }
  return `Request failed (${response.status} ${response.statusText})`;
}

async function requestJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export const apiClient = {
  listProjects(): Promise<ProjectSummary[]> {
    return requestJson<ProjectSummary[]>('/api/projects');
  },

  createProject(input: CreateProjectInput): Promise<Project> {
    return requestJson<Project>('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  },

  createDemoProject(): Promise<Project> {
    return requestJson<Project>('/api/projects/demo', {
      method: 'POST',
    });
  },

  getProject(id: string): Promise<Project> {
    return requestJson<Project>(`/api/projects/${encodeURIComponent(id)}`);
  },

  async updateProject(project: Project, options?: { ifMatch?: string }): Promise<Project> {
    const ifMatch = options?.ifMatch ?? project.updatedAt;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (ifMatch) {
      headers['If-Match'] = ifMatch;
    }
    const response = await fetch(`/api/projects/${encodeURIComponent(project.id)}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(project),
    });
    if (response.status === 409) {
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        current?: Project;
      } | null;
      if (payload?.current) {
        throw new ProjectConflictError(payload.current);
      }
      throw new Error('This project was changed somewhere else.');
    }
    if (!response.ok) {
      throw new Error(await parseErrorMessage(response));
    }
    return (await response.json()) as Project;
  },

  deleteProject(id: string): Promise<void> {
    return requestJson<void>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  uploadProjectThumbnail(projectId: string, file: Blob): Promise<{ thumbnailUrl: string }> {
    const formData = new FormData();
    const ext = file.type === 'image/jpeg' ? '.jpg' : file.type === 'image/webp' ? '.webp' : '.png';
    formData.append('file', file, `cover${ext}`);
    return requestJson<{ thumbnailUrl: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/thumbnail`,
      {
        method: 'PUT',
        body: formData,
      },
    );
  },

  deleteProjectThumbnail(projectId: string): Promise<void> {
    return requestJson<void>(`/api/projects/${encodeURIComponent(projectId)}/thumbnail`, {
      method: 'DELETE',
    });
  },

  uploadHaFloorplanRender(
    projectId: string,
    file: Blob,
    bounds: {
      floorId: string;
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
      widthPx: number;
      heightPx: number;
    },
  ): Promise<{ ok: boolean; imageUrl: string }> {
    const formData = new FormData();
    formData.append('bounds', JSON.stringify(bounds));
    formData.append('file', file, 'ha-floorplan.png');
    return requestJson<{ ok: boolean; imageUrl: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/ha-floorplan-render`,
      {
        method: 'PUT',
        body: formData,
      },
    );
  },

  async uploadBlueprint(
    projectId: string,
    file: Blob,
    widthPx: number,
    heightPx: number,
    originalName: string,
  ): Promise<UploadedBlueprintResponse> {
    const formData = new FormData();
    // Append metadata fields before file so Fastify multipart exposes them on part.fields.
    formData.append('widthPx', String(Math.round(widthPx)));
    formData.append('heightPx', String(Math.round(heightPx)));
    formData.append('originalName', originalName);
    const ext = file.type === 'image/jpeg' ? '.jpg' : file.type === 'image/webp' ? '.webp' : '.png';
    formData.append('file', file, originalName.endsWith(ext) ? originalName : `${originalName}${ext}`);

    return requestJson<UploadedBlueprintResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/blueprints`,
      {
        method: 'POST',
        body: formData,
      },
    );
  },

  listCatalog(params?: { q?: string; category?: string }): Promise<CatalogItem[]> {
    const search = new URLSearchParams();
    if (params?.q) search.set('q', params.q);
    if (params?.category && params.category !== 'all') search.set('category', params.category);
    const qs = search.toString();
    return requestJson<CatalogItem[]>(qs ? `/api/catalog?${qs}` : '/api/catalog');
  },

  createCatalogItem(input: CreateCatalogItemInput): Promise<CatalogItem> {
    return requestJson<CatalogItem>('/api/catalog', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  },

  updateCatalogItem(id: string, patch: UpdateCatalogItemInput): Promise<CatalogItem> {
    return requestJson<CatalogItem>(`/api/catalog/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  },

  deleteCatalogItem(id: string): Promise<void> {
    return requestJson<void>(`/api/catalog/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  listDoorPresets(): Promise<DoorPreset[]> {
    return requestJson<DoorPreset[]>('/api/door-presets');
  },

  createDoorPreset(input: CreateDoorPresetInput): Promise<DoorPreset> {
    return requestJson<DoorPreset>('/api/door-presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  },

  deleteDoorPreset(id: string): Promise<{ deleted: true; id: string }> {
    return requestJson<{ deleted: true; id: string }>(
      `/api/door-presets/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  uploadPhoto(file: Blob, filename = 'photo.png'): Promise<UploadedPhotoResponse> {
    const formData = new FormData();
    formData.append('file', file, filename);
    return requestJson<UploadedPhotoResponse>('/api/assets/photos', {
      method: 'POST',
      body: formData,
    });
  },

  uploadModel(file: Blob, filename: string): Promise<UploadedModelResponse> {
    const formData = new FormData();
    formData.append('file', file, filename);
    return requestJson<UploadedModelResponse>('/api/assets/models', {
      method: 'POST',
      body: formData,
    });
  },

  getAiStatus(): Promise<AiProvidersStatus> {
    return requestJson<AiProvidersStatus>('/api/ai/status');
  },

  detectVisionScene(payload: {
    photoUrl?: string;
    imageBase64?: string;
    mimeType?: string;
    hintText?: string;
    originalFileName?: string;
  }): Promise<SceneDetectionResult> {
    return requestJson<SceneDetectionResult>('/api/ai/detect-scene', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  extractVisionItem(payload: {
    photoUrl?: string;
    imageBase64?: string;
    mimeType?: string;
    hintText?: string;
    originalFileName?: string;
    bboxNorm?: NormalizedBBox2D;
    surfaceQuadNorm?: NormalizedQuad2D;
    selectedLabel?: string;
    preferredMode?: 'photo_mapped' | 'shape_3d';
    knownDimensions?: { widthMm?: number; depthMm?: number; heightMm?: number };
    brand?: string;
    model?: string;
    productUrl?: string;
    lookupSpecs?: boolean;
  }): Promise<VisionItemProposal> {
    return requestJson<VisionItemProposal>('/api/ai/vision-item', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  extractVisionScene(payload: {
    photoUrl?: string;
    imageBase64?: string;
    mimeType?: string;
    hintText?: string;
    originalFileName?: string;
  }): Promise<VisionSceneProposal> {
    return requestJson<VisionSceneProposal>('/api/ai/vision-scene', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  matchDoorFromPhoto(payload: {
    photoUrl?: string;
    imageBase64?: string;
    mimeType?: string;
    hintText?: string;
  }): Promise<DoorMatchProposal> {
    return requestJson<DoorMatchProposal>('/api/ai/match-door', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  matchWindowFromPhoto(payload: {
    photoUrl?: string;
    imageBase64?: string;
    mimeType?: string;
    hintText?: string;
  }): Promise<WindowMatchProposal> {
    return requestJson<WindowMatchProposal>('/api/ai/match-window', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  enhanceCatalogItem(payload: {
    catalogItemId: string;
    prompt: string;
    photoUrls?: string[];
    keepDimensions?: boolean;
    knownDimensions?: { widthMm?: number; depthMm?: number; heightMm?: number };
    brand?: string;
    model?: string;
    productUrl?: string;
    lookupSpecs?: boolean;
  }): Promise<EnhanceCatalogItemProposal> {
    return requestJson<EnhanceCatalogItemProposal>('/api/ai/enhance-catalog-item', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  cleanExtractItemImage(payload: {
    photoUrl?: string;
    imageBase64?: string;
    mimeType?: string;
    itemName: string;
    recipe?: string;
    mode?: CleanExtractMode;
    targetFace?: 'front' | 'right' | 'left' | 'top' | 'back';
    bboxNorm?: NormalizedBBox2D;
    occlusionNote?: string;
    widthMm?: number;
    depthMm?: number;
    heightMm?: number;
  }): Promise<CleanExtractResult> {
    return requestJson<CleanExtractResult>('/api/ai/clean-extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  autoTraceDraftWalls(
    projectId: string,
    floorId: string,
    hintText?: string,
  ): Promise<{ proposal: AutoTraceWallsProposal; draft: AutoTraceFloorDraft }> {
    return requestJson<{ proposal: AutoTraceWallsProposal; draft: AutoTraceFloorDraft }>(
      '/api/ai/auto-trace-walls',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, floorId, hintText }),
      },
    );
  },

  createImageTo3DJob(payload: {
    catalogItemId?: string;
    sourcePhotoUrl: string;
    promptHint?: string;
    widthMm: number;
    depthMm: number;
    heightMm: number;
    primaryColor?: string;
    accentColor?: string;
  }): Promise<AssetJob> {
    return requestJson<AssetJob>('/api/ai/jobs/image-to-3d', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  listAssetJobs(): Promise<AssetJob[]> {
    return requestJson<AssetJob[]>('/api/ai/jobs');
  },

  getAssetJob(id: string): Promise<AssetJob> {
    return requestJson<AssetJob>(`/api/ai/jobs/${encodeURIComponent(id)}`);
  },

  getCompanionInfo(): Promise<CompanionInfo> {
    return requestJson<CompanionInfo>('/api/companion/info');
  },

  listMobileInbox(): Promise<MobileInboxItem[]> {
    return requestJson<MobileInboxItem[]>('/api/companion/inbox');
  },

  uploadMobileInboxItem(formData: FormData): Promise<MobileInboxItem> {
    return requestJson<MobileInboxItem>('/api/companion/inbox', {
      method: 'POST',
      body: formData,
    });
  },

  updateMobileInboxStatus(
    id: string,
    status: 'pending' | 'imported' | 'dismissed',
  ): Promise<MobileInboxItem> {
    return requestJson<MobileInboxItem>(`/api/companion/inbox/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
  },

  deleteMobileInboxItem(id: string): Promise<void> {
    return requestJson<void>(`/api/companion/inbox/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // Phase 4: PBR Material Library, Custom Photo-to-Material & CC0 Cache
  listMaterials(): Promise<MaterialPack[]> {
    return requestJson<MaterialPack[]>('/api/materials');
  },

  createMaterial(input: CreateMaterialPackInput): Promise<MaterialPack> {
    return requestJson<MaterialPack>('/api/materials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  },

  uploadCustomMaterialPhoto(formData: FormData): Promise<MaterialPack> {
    return requestJson<MaterialPack>('/api/materials/custom-photo', {
      method: 'POST',
      body: formData,
    });
  },

  renameMaterial(id: string, name: string): Promise<MaterialPack> {
    return requestJson<MaterialPack>(`/api/materials/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
  },

  deleteMaterial(id: string): Promise<void> {
    return requestJson<void>(`/api/materials/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  searchCc0Materials(query?: string): Promise<Cc0CatalogEntry[]> {
    const qs = query && query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    return requestJson<Cc0CatalogEntry[]>(`/api/materials/cc0/search${qs}`);
  },

  downloadCc0Material(cc0AssetId: string): Promise<MaterialPack> {
    return requestJson<MaterialPack>('/api/materials/cc0/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cc0AssetId }),
    });
  },

  listWindowPresets(): Promise<WindowPreset[]> {
    return requestJson<WindowPreset[]>('/api/window-presets');
  },

  createWindowPreset(input: CreateWindowPresetInput): Promise<WindowPreset> {
    return requestJson<WindowPreset>('/api/window-presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  },

  deleteWindowPreset(id: string): Promise<void> {
    return requestJson<void>(`/api/window-presets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  listShareLinks(projectId: string): Promise<ShareLink[]> {
    return requestJson<ShareLink[]>(`/api/projects/${encodeURIComponent(projectId)}/shares`);
  },

  createShareLink(projectId: string, input: Partial<CreateShareLinkInput>): Promise<ShareLink> {
    return requestJson<ShareLink>(`/api/projects/${encodeURIComponent(projectId)}/shares`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  },

  revokeShareLink(projectId: string, token: string): Promise<void> {
    return requestJson<void>(
      `/api/projects/${encodeURIComponent(projectId)}/shares/${encodeURIComponent(token)}`,
      { method: 'DELETE' },
    );
  },

  getSharedProject(token: string): Promise<SharedProjectPayload> {
    return requestJson<SharedProjectPayload>(`/api/share/${encodeURIComponent(token)}`);
  },
};
