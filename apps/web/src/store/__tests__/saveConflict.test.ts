import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultProject, type Project } from '@house-plan/shared';
import { apiClient, ProjectConflictError } from '../../api/client';
import { useEditorStore } from '../useEditorStore';

function makeTestProject(updatedAt = '2026-12-01T10:00:00.000Z'): Project {
  const proj = createDefaultProject('proj-conflict-test', {
    name: 'Test Apartment',
    unitSystem: 'cm',
    starterRoom: { widthMm: 5000, depthMm: 4000 },
  });
  return {
    ...proj,
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt,
  };
}

describe('useEditorStore save-conflict protection & external refresh', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(apiClient, 'listCatalog').mockResolvedValue([]);
    vi.spyOn(apiClient, 'listMaterials').mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('updates project.updatedAt from the server response so consecutive edits save without 409', async () => {
    const p1 = makeTestProject('2026-12-01T10:00:00.000Z');
    useEditorStore.getState().openLoadedProject(p1);

    const seenIfMatch: string[] = [];
    let serverUpdatedAt = p1.updatedAt;
    vi.spyOn(apiClient, 'updateProject').mockImplementation(async (proj, opts) => {
      const base = opts?.ifMatch ?? proj.updatedAt;
      seenIfMatch.push(base);
      if (base !== serverUpdatedAt) {
        throw new ProjectConflictError({ ...proj, updatedAt: serverUpdatedAt });
      }
      serverUpdatedAt = new Date(Date.parse(serverUpdatedAt) + 1000).toISOString();
      return { ...proj, updatedAt: serverUpdatedAt };
    });

    // Edit 1
    useEditorStore.getState().mutateProject((p) => ({ ...p, name: 'Edit One' }));
    await vi.advanceTimersByTimeAsync(500);
    expect(useEditorStore.getState().project?.updatedAt).toBe('2026-12-01T10:00:01.000Z');
    expect(useEditorStore.getState().saveState).toBe('saved');
    expect(useEditorStore.getState().saveConflict).toBeNull();

    // Edit 2
    useEditorStore.getState().mutateProject((p) => ({ ...p, name: 'Edit Two' }));
    await vi.advanceTimersByTimeAsync(500);
    expect(useEditorStore.getState().project?.updatedAt).toBe('2026-12-01T10:00:02.000Z');
    expect(useEditorStore.getState().saveState).toBe('saved');
    expect(useEditorStore.getState().saveConflict).toBeNull();
    expect(seenIfMatch).toEqual([
      '2026-12-01T10:00:00.000Z',
      '2026-12-01T10:00:01.000Z',
    ]);
  });

  it('pauses autosave on 409, keeps local edits, and supports Reload latest & Overwrite with mine', async () => {
    const p1 = makeTestProject('2026-12-01T10:00:00.000Z');
    const remote = { ...p1, name: 'Edited by Claude', updatedAt: '2026-12-01T10:05:00.000Z' };
    useEditorStore.getState().openLoadedProject(p1);

    const updateSpy = vi
      .spyOn(apiClient, 'updateProject')
      .mockRejectedValueOnce(new ProjectConflictError(remote));

    useEditorStore.getState().mutateProject((p) => ({ ...p, name: 'Local Tab Edit' }));
    await vi.advanceTimersByTimeAsync(500);

    expect(useEditorStore.getState().saveConflict?.name).toBe('Edited by Claude');
    expect(useEditorStore.getState().project?.name).toBe('Local Tab Edit');
    expect(useEditorStore.getState().past.length).toBeGreaterThan(0);

    // Further edits while conflict is active must NOT fire another PUT
    useEditorStore.getState().mutateProject((p) => ({ ...p, name: 'Local Tab Edit 2' }));
    await vi.advanceTimersByTimeAsync(500);
    expect(updateSpy).toHaveBeenCalledTimes(1);

    // Overwrite with mine re-PUTs with If-Match = remote.updatedAt
    updateSpy.mockResolvedValueOnce({
      ...useEditorStore.getState().project!,
      updatedAt: '2026-12-01T10:06:00.000Z',
    });
    await useEditorStore.getState().resolveConflictOverwrite();
    expect(updateSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'Local Tab Edit 2' }),
      { ifMatch: '2026-12-01T10:05:00.000Z' },
    );
    expect(useEditorStore.getState().saveConflict).toBeNull();
    expect(useEditorStore.getState().project?.updatedAt).toBe('2026-12-01T10:06:00.000Z');

    // Trigger another 409 and choose Reload latest -> clears undo history and loads remote
    const remote2 = { ...p1, name: 'Phone Update', updatedAt: '2026-12-01T10:09:00.000Z' };
    updateSpy.mockRejectedValueOnce(new ProjectConflictError(remote2));
    useEditorStore.getState().mutateProject((p) => ({ ...p, name: 'Local Edit 3' }));
    await vi.advanceTimersByTimeAsync(500);
    expect(useEditorStore.getState().saveConflict?.name).toBe('Phone Update');

    useEditorStore.getState().resolveConflictReload();
    expect(useEditorStore.getState().saveConflict).toBeNull();
    expect(useEditorStore.getState().project?.name).toBe('Phone Update');
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().future).toHaveLength(0);
  });

  it('refreshProjectFromServer silently updates when idle and shows conflict banner when local save is pending', async () => {
    const p1 = makeTestProject('2026-12-01T10:00:00.000Z');
    useEditorStore.getState().openLoadedProject(p1);
    const firstWallId = p1.floors[0]!.walls[0]!.id;
    useEditorStore.getState().setSelection({ kind: 'wall', id: firstWallId });
    useEditorStore.getState().setCameraMode('walk');

    const remoteNewer = { ...p1, name: 'Updated Elsewhere', updatedAt: '2026-12-01T10:05:00.000Z' };
    const getSpy = vi.spyOn(apiClient, 'getProject').mockResolvedValueOnce(remoteNewer);

    await useEditorStore.getState().refreshProjectFromServer();
    expect(useEditorStore.getState().project?.name).toBe('Updated Elsewhere');
    expect(useEditorStore.getState().saveConflict).toBeNull();
    expect(useEditorStore.getState().selection).toEqual({ kind: 'wall', id: firstWallId });
    expect(useEditorStore.getState().cameraMode).toBe('walk');

    // Now make a pending local edit and simulate an even newer server version before autosave fires
    const remoteEvenNewer = {
      ...remoteNewer,
      name: 'Another External Edit',
      updatedAt: '2026-12-01T10:08:00.000Z',
    };
    getSpy.mockResolvedValueOnce(remoteEvenNewer);
    useEditorStore.getState().mutateProject((p) => ({ ...p, name: 'Unsaved Local Edit' }));

    await useEditorStore.getState().refreshProjectFromServer();
    expect(useEditorStore.getState().project?.name).toBe('Unsaved Local Edit');
    expect(useEditorStore.getState().saveConflict?.name).toBe('Another External Edit');
  });
});
