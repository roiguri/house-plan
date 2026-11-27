import type {
  CatalogItem,
  CreateCatalogItemInput,
  CreateProjectInput,
  Project,
  ProjectSummary,
  UpdateCatalogItemInput,
} from '@house-plan/shared';

export interface UploadedBlueprintResponse {
  assetId: string;
  url: string;
  originalFileName: string;
  widthPx: number | null;
  heightPx: number | null;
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

  updateProject(project: Project): Promise<Project> {
    return requestJson<Project>(`/api/projects/${encodeURIComponent(project.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(project),
    });
  },

  deleteProject(id: string): Promise<void> {
    return requestJson<void>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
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
};
