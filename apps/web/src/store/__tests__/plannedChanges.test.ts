import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultProject,
  getActiveVariant,
  type PlacedItem,
  type Project,
} from '@house-plan/shared';
import { apiClient } from '../../api/client';
import { getEffectiveFloorPlacedItems, useEditorStore } from '../useEditorStore';

function makeItem(overrides: Partial<PlacedItem> & { id: string; name: string; floorId: string }): PlacedItem {
  return {
    catalogItemId: 'cat-test',
    category: 'storage',
    recipe: 'generic_box',
    position: { x: 1000, z: 1000 },
    elevationMm: 0,
    rotationDeg: 0,
    widthMm: 500,
    depthMm: 400,
    heightMm: 700,
    mountType: 'floor',
    primaryColor: '#E4DDD2',
    accentColor: '#C7A27C',
    currency: 'ILS',
    clearanceZones: {},
    ownership: 'owned',
    visibleOnPlan: true,
    ...overrides,
  };
}

function makeBedroomProject(): Project {
  const proj = createDefaultProject('proj-planned-test', {
    name: 'Bedroom Corner',
    unitSystem: 'cm',
    starterRoom: { widthMm: 4000, depthMm: 4000 },
  });
  const floorId = proj.floors[0]!.id;
  const bag = makeItem({
    id: 'item-c25cf068',
    name: 'KLUNKA bag',
    floorId,
    ownership: 'owned',
    position: { x: -1200, z: 1200 },
  });
  const mirror = makeItem({
    id: 'item-8cf16d32',
    name: 'Leaning mirror',
    floorId,
    ownership: 'owned',
    position: { x: -1400, z: 900 },
  });
  const hamper = makeItem({
    id: 'item-c8f71e51',
    name: 'Twin laundry hamper',
    floorId,
    ownership: 'to_buy',
    visibleOnPlan: true,
    position: { x: -1200, z: 1200 },
  });
  return {
    ...proj,
    variants: [
      {
        id: proj.variants![0]!.id,
        name: proj.variants![0]!.name,
        items: [bag, mirror, hamper],
      },
    ],
  };
}

describe('useEditorStore planned changes', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(apiClient, 'listCatalog').mockResolvedValue([]);
    vi.spyOn(apiClient, 'listMaterials').mockResolvedValue([]);
    vi.spyOn(apiClient, 'updateProject').mockImplementation(async (proj) => ({
      ...proj,
      updatedAt: new Date(Date.now() + 1000).toISOString(),
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('picking an item adds a replace or move reference and does not move the real item', () => {
    const project = makeBedroomProject();
    useEditorStore.getState().openLoadedProject(project);
    useEditorStore.getState().setSelection({ kind: 'item', id: 'item-c8f71e51' });

    // Pick KLUNKA bag for replaces
    useEditorStore.getState().startPickingPlannedChange('item-c8f71e51', 'replaces');
    expect(useEditorStore.getState().plannedChangePickMode).toEqual({
      toBuyItemId: 'item-c8f71e51',
      kind: 'replaces',
    });
    useEditorStore.getState().pickOwnedItemForPlannedChange('item-c25cf068');
    expect(useEditorStore.getState().plannedChangePickMode).toBeNull();

    // Pick mirror for moves, drag ghost 400mm north, commit
    useEditorStore.getState().startPickingPlannedChange('item-c8f71e51', 'moves');
    useEditorStore.getState().pickOwnedItemForPlannedChange('item-8cf16d32');
    expect(useEditorStore.getState().editingPlannedMove?.movedItemId).toBe('item-8cf16d32');

    useEditorStore.getState().updateEditingPlannedMove({ position: { x: -1400, z: 500 } });
    // Real mirror has not moved
    const mirrorBeforeCommit = getActiveVariant(useEditorStore.getState().project!).items.find(
      (i) => i.id === 'item-8cf16d32',
    )!;
    expect(mirrorBeforeCommit.position).toEqual({ x: -1400, z: 900 });

    useEditorStore.getState().commitEditingPlannedMove();
    expect(useEditorStore.getState().editingPlannedMove).toBeNull();

    const hamper = getActiveVariant(useEditorStore.getState().project!).items.find(
      (i) => i.id === 'item-c8f71e51',
    )!;
    expect(hamper.plannedChanges).toEqual({
      replaces: [{ itemId: 'item-c25cf068', fate: 'store' }],
      moves: [
        { itemId: 'item-8cf16d32', position: { x: -1400, z: 500 }, rotationDeg: 0, elevationMm: 0 },
      ],
    });
    // Real mirror still untouched
    const mirrorAfterCommit = getActiveVariant(useEditorStore.getState().project!).items.find(
      (i) => i.id === 'item-8cf16d32',
    )!;
    expect(mirrorAfterCommit.position).toEqual({ x: -1400, z: 900 });
  });

  it('preview shows post-purchase layout without saving and resets on deselect', () => {
    const project = makeBedroomProject();
    useEditorStore.getState().openLoadedProject(project);
    useEditorStore.getState().setSelection({ kind: 'item', id: 'item-c8f71e51' });
    useEditorStore.getState().startPickingPlannedChange('item-c8f71e51', 'replaces');
    useEditorStore.getState().pickOwnedItemForPlannedChange('item-c25cf068');
    useEditorStore.getState().startPickingPlannedChange('item-c8f71e51', 'moves');
    useEditorStore.getState().pickOwnedItemForPlannedChange('item-8cf16d32');
    useEditorStore.getState().updateEditingPlannedMove({ position: { x: -1400, z: 500 } });
    useEditorStore.getState().commitEditingPlannedMove();

    const updateSpy = vi.mocked(apiClient.updateProject);
    const callsBefore = updateSpy.mock.calls.length;

    useEditorStore.getState().setPlannedChangePreview('item-c8f71e51');
    expect(useEditorStore.getState().plannedChangePreviewItemId).toBe('item-c8f71e51');

    const proj = useEditorStore.getState().project!;
    const floorId = proj.floors[0]!.id;
    const previewed = getEffectiveFloorPlacedItems(
      proj,
      floorId,
      useEditorStore.getState().plannedChangePreviewItemId,
    );
    expect(previewed.find((i) => i.id === 'item-c25cf068')).toBeUndefined();
    expect(previewed.find((i) => i.id === 'item-8cf16d32')?.position).toEqual({
      x: -1400,
      z: 500,
    });
    expect(updateSpy.mock.calls.length).toBe(callsBefore);

    // Deselecting resets preview
    useEditorStore.getState().setSelection(null);
    expect(useEditorStore.getState().plannedChangePreviewItemId).toBeNull();
  });

  it('committing planned changes is a single undo step that restores all three items', () => {
    const project = makeBedroomProject();
    useEditorStore.getState().openLoadedProject(project);
    useEditorStore.getState().setSelection({ kind: 'item', id: 'item-c8f71e51' });

    useEditorStore.getState().startPickingPlannedChange('item-c8f71e51', 'replaces');
    useEditorStore.getState().pickOwnedItemForPlannedChange('item-c25cf068');
    useEditorStore.getState().startPickingPlannedChange('item-c8f71e51', 'moves');
    useEditorStore.getState().pickOwnedItemForPlannedChange('item-8cf16d32');
    useEditorStore.getState().updateEditingPlannedMove({ position: { x: -1400, z: 500 } });
    useEditorStore.getState().commitEditingPlannedMove();

    const pastLenBefore = useEditorStore.getState().past.length;

    useEditorStore.getState().requestMarkItemOwned('item-c8f71e51');
    expect(useEditorStore.getState().pendingOwnershipCommitItemId).toBe('item-c8f71e51');

    useEditorStore.getState().confirmApplyPlannedChanges('item-c8f71e51');
    expect(useEditorStore.getState().pendingOwnershipCommitItemId).toBeNull();
    expect(useEditorStore.getState().past.length).toBe(pastLenBefore + 1);

    const afterCommit = getActiveVariant(useEditorStore.getState().project!).items;
    expect(afterCommit.find((i) => i.id === 'item-c25cf068')).toBeUndefined();
    expect(afterCommit.find((i) => i.id === 'item-8cf16d32')?.position).toEqual({
      x: -1400,
      z: 500,
    });
    const hamperAfter = afterCommit.find((i) => i.id === 'item-c8f71e51')!;
    expect(hamperAfter.ownership).toBe('owned');
    expect(hamperAfter.plannedChanges).toBeUndefined();

    // One undo restores all three
    useEditorStore.getState().undo();
    const afterUndo = getActiveVariant(useEditorStore.getState().project!).items;
    expect(afterUndo.find((i) => i.id === 'item-c25cf068')).toBeDefined();
    expect(afterUndo.find((i) => i.id === 'item-8cf16d32')?.position).toEqual({
      x: -1400,
      z: 900,
    });
    const hamperRestored = afterUndo.find((i) => i.id === 'item-c8f71e51')!;
    expect(hamperRestored.ownership).toBe('to_buy');
    expect(hamperRestored.plannedChanges?.replaces).toHaveLength(1);
    expect(hamperRestored.plannedChanges?.moves).toHaveLength(1);
  });

  it('duplicating a to-buy item does not copy plannedChanges and deleting an owned item cleans up references', () => {
    const project = makeBedroomProject();
    useEditorStore.getState().openLoadedProject(project);
    useEditorStore.getState().setSelection({ kind: 'item', id: 'item-c8f71e51' });

    useEditorStore.getState().startPickingPlannedChange('item-c8f71e51', 'replaces');
    useEditorStore.getState().pickOwnedItemForPlannedChange('item-c25cf068');

    useEditorStore.getState().duplicatePlacedItem('item-c8f71e51');
    const clonedId = useEditorStore.getState().selection?.id;
    expect(clonedId).toBeDefined();
    expect(clonedId).not.toBe('item-c8f71e51');
    const cloned = getActiveVariant(useEditorStore.getState().project!).items.find(
      (i) => i.id === clonedId,
    )!;
    expect(cloned.plannedChanges).toBeUndefined();

    // Deleting the owned bag removes reference from original hamper
    useEditorStore.getState().deletePlacedItem('item-c25cf068');
    const origHamper = getActiveVariant(useEditorStore.getState().project!).items.find(
      (i) => i.id === 'item-c8f71e51',
    )!;
    expect(origHamper.plannedChanges).toBeUndefined();
  });

  it('hides replaced item and shifts moved item away from its original spot whenever to-buy is presented, restoring both when hidden', () => {
    const project = makeBedroomProject();
    useEditorStore.getState().openLoadedProject(project);
    useEditorStore.getState().setSelection({ kind: 'item', id: 'item-c8f71e51' });

    useEditorStore.getState().startPickingPlannedChange('item-c8f71e51', 'replaces');
    useEditorStore.getState().pickOwnedItemForPlannedChange('item-c25cf068');
    useEditorStore.getState().startPickingPlannedChange('item-c8f71e51', 'moves');
    useEditorStore.getState().pickOwnedItemForPlannedChange('item-8cf16d32');
    useEditorStore.getState().updateEditingPlannedMove({ position: { x: -1400, z: 500 } });
    useEditorStore.getState().commitEditingPlannedMove();

    const proj1 = useEditorStore.getState().project!;
    const floorId = proj1.floors[0]!.id;

    // Hamper is visibleOnPlan === true -> KLUNKA bag hidden, mirror at planned spot (not original)
    const visibleItems = getEffectiveFloorPlacedItems(proj1, floorId, null);
    expect(visibleItems.find((i) => i.id === 'item-c8f71e51')).toBeDefined();
    expect(visibleItems.find((i) => i.id === 'item-c25cf068')).toBeUndefined();
    expect(visibleItems.find((i) => i.id === 'item-8cf16d32')?.position).toEqual({
      x: -1400,
      z: 500,
    });

    // Hide the hamper -> KLUNKA bag reappears and mirror returns to original spot
    useEditorStore.getState().togglePlanItemVisibility('item-c8f71e51');
    const proj2 = useEditorStore.getState().project!;
    const itemsWhenHidden = getEffectiveFloorPlacedItems(proj2, floorId, null);
    expect(itemsWhenHidden.find((i) => i.id === 'item-c8f71e51')).toBeUndefined();
    expect(itemsWhenHidden.find((i) => i.id === 'item-c25cf068')).toBeDefined();
    expect(itemsWhenHidden.find((i) => i.id === 'item-8cf16d32')?.position).toEqual({
      x: -1400,
      z: 900,
    });
  });

  it('allows moving a locked owned item only during to-buy move edit and on apply', () => {
    const project = makeBedroomProject();
    project.variants![0]!.items = project.variants![0]!.items.map((it) =>
      it.id === 'item-8cf16d32' ? { ...it, locked: true } : it,
    );
    useEditorStore.getState().openLoadedProject(project);

    // Normal nudge on locked mirror is blocked
    useEditorStore.getState().setSelection({ kind: 'item', id: 'item-8cf16d32' });
    useEditorStore.getState().nudgeSelectedItem(0, -100);
    const mirrorAfterNormalNudge = getActiveVariant(useEditorStore.getState().project!).items.find(
      (i) => i.id === 'item-8cf16d32',
    )!;
    expect(mirrorAfterNormalNudge.position).toEqual({ x: -1400, z: 900 });

    // During to-buy planned-move edit, ghost can be nudged & committed without moving the real mirror yet
    useEditorStore.getState().setSelection({ kind: 'item', id: 'item-c8f71e51' });
    useEditorStore.getState().startPickingPlannedChange('item-c8f71e51', 'moves');
    useEditorStore.getState().pickOwnedItemForPlannedChange('item-8cf16d32');
    useEditorStore.getState().nudgeSelectedItem(0, -400);
    expect(useEditorStore.getState().editingPlannedMove?.position).toEqual({ x: -1400, z: 500 });
    useEditorStore.getState().commitEditingPlannedMove();

    const mirrorStillAtOrigin = getActiveVariant(useEditorStore.getState().project!).items.find(
      (i) => i.id === 'item-8cf16d32',
    )!;
    expect(mirrorStillAtOrigin.position).toEqual({ x: -1400, z: 900 });

    // Applying the purchase moves the locked mirror to its planned spot
    useEditorStore.getState().confirmApplyPlannedChanges('item-c8f71e51');
    const mirrorAfterApply = getActiveVariant(useEditorStore.getState().project!).items.find(
      (i) => i.id === 'item-8cf16d32',
    )!;
    expect(mirrorAfterApply.position).toEqual({ x: -1400, z: 500 });
    expect(mirrorAfterApply.locked).toBe(true);
  });

  it('Put on floor resets elevationMm to 0 and clears hostItemId/hostSurfaceId on a stacked floor item', () => {
    const project = makeBedroomProject();
    project.variants![0]!.items = project.variants![0]!.items.map((it) =>
      it.id === 'item-c8f71e51'
        ? { ...it, elevationMm: 656, hostItemId: 'item-c25cf068', hostSurfaceId: 'top' }
        : it,
    );
    useEditorStore.getState().openLoadedProject(project);

    useEditorStore.getState().updatePlacedItem('item-c8f71e51', {
      elevationMm: 0,
      hostItemId: null,
      hostSurfaceId: null,
    });
    const hamper = getActiveVariant(useEditorStore.getState().project!).items.find(
      (i) => i.id === 'item-c8f71e51',
    )!;
    expect(hamper.elevationMm).toBe(0);
    expect(hamper.hostItemId).toBeUndefined();
    expect(hamper.hostSurfaceId).toBeUndefined();
  });
});
