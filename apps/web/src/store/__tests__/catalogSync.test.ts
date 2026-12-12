import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STARTER_CATALOG_ITEMS,
  createDefaultProject,
  createPlacedItemFromCatalog,
  type CatalogItem,
} from '@house-plan/shared';
import { apiClient } from '../../api/client';
import { useEditorStore } from '../useEditorStore';

describe('useEditorStore catalog -> placed item provenance sync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(apiClient, 'listCatalog').mockResolvedValue([]);
    vi.spyOn(apiClient, 'listMaterials').mockResolvedValue([]);
    vi.spyOn(apiClient, 'updateProject').mockImplementation(async (proj) => proj);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('syncs dimensionSource, specSources, brand, and productUrl to placed copies on updateCatalogItem', async () => {
    const baseItem: CatalogItem = {
      ...STARTER_CATALOG_ITEMS[0]!,
      id: 'cat-sync-test',
      name: 'ÖRFJÄLL Swivel Chair',
      isBuiltIn: false,
      widthMm: 680,
      depthMm: 680,
      heightMm: 880,
      dimensionSource: { widthMm: 'spec', depthMm: 'spec', heightMm: 'spec' },
      specSources: ['https://www.ikea.com/us/en/p/oerfjaell-swivel-chair/'],
      brand: 'IKEA',
      productUrl: 'https://www.ikea.com/us/en/p/oerfjaell-swivel-chair/',
    };

    const proj = createDefaultProject('proj-sync-test', {
      name: 'Sync Test',
      unitSystem: 'cm',
      starterRoom: { widthMm: 4000, depthMm: 4000 },
    });
    const floorId = proj.floors[0]!.id;
    const placed = createPlacedItemFromCatalog(baseItem, 'placed-1', floorId, {
      x: 1000,
      z: 1000,
    });
    proj.variants![0]!.items = [placed];

    useEditorStore.getState().openLoadedProject(proj);
    useEditorStore.setState({ catalogItems: [baseItem] });

    const updatedItem: CatalogItem = {
      ...baseItem,
      widthMm: 640,
      dimensionSource: { widthMm: 'measured', depthMm: 'spec', heightMm: 'spec' },
      specSources: ['https://www.ikea.com/us/en/p/oerfjaell-swivel-chair/'],
      brand: 'IKEA Sweden',
      productUrl: 'https://www.ikea.com/se/sv/p/oerfjaell/',
    };
    vi.spyOn(apiClient, 'updateCatalogItem').mockResolvedValue(updatedItem);

    await useEditorStore.getState().updateCatalogItem(baseItem.id, {
      widthMm: 640,
      dimensionSource: updatedItem.dimensionSource,
      specSources: updatedItem.specSources,
      brand: updatedItem.brand,
      productUrl: updatedItem.productUrl,
    });

    const syncedPlaced = useEditorStore.getState().project?.variants?.[0]?.items[0];
    expect(syncedPlaced?.widthMm).toBe(640);
    expect(syncedPlaced?.dimensionSource).toEqual({
      widthMm: 'measured',
      depthMm: 'spec',
      heightMm: 'spec',
    });
    expect(syncedPlaced?.specSources).toEqual([
      'https://www.ikea.com/us/en/p/oerfjaell-swivel-chair/',
    ]);
    expect(syncedPlaced?.brand).toBe('IKEA Sweden');
    expect(syncedPlaced?.productUrl).toBe('https://www.ikea.com/se/sv/p/oerfjaell/');
  });
});
