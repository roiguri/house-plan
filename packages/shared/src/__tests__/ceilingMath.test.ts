import { describe, expect, it } from 'vitest';
import {
  CatalogItemSchema,
  CreateCatalogItemInputSchema,
  STARTER_CATALOG_ITEMS,
  createDefaultFloor,
  createPlacedItemFromCatalog,
  evaluateFloorClearances,
  resolveStackSurfaces,
  roomCeilingHeightAt,
  snapPlacedItem,
  syncCeilingItemElevations,
  createCeilingHeightResolver,
  type CatalogItem,
  type Floor,
  type PlacedItem,
  type Project,
  type Wall,
} from '../index.js';

function makeWall(id: string, x1: number, z1: number, x2: number, z2: number): Wall {
  return {
    id,
    start: { x: x1, z: z1 },
    end: { x: x2, z: z2 },
    thicknessMm: 200,
    heightMm: 2700,
    kind: 'exterior',
  };
}

// Two rooms: living [0..5000] and bathroom [5000..8000], both 0..4000 deep
function makeFloor(): Floor {
  const floor = createDefaultFloor('f1', 0, 'Ground Floor');
  floor.ceilingHeightMm = 2700;
  floor.walls = [
    makeWall('n', 0, 0, 8000, 0),
    makeWall('e', 8000, 0, 8000, 4000),
    makeWall('s', 8000, 4000, 0, 4000),
    makeWall('w', 0, 4000, 0, 0),
    makeWall('mid', 5000, 0, 5000, 4000),
  ];
  floor.roomOverrides = [
    { id: 'r-living', name: 'Living', anchor: { x: 2500, z: 2000 } },
    { id: 'r-bath', name: 'Bathroom', anchor: { x: 6500, z: 2000 }, ceilingHeightMm: 2400 },
  ];
  return floor;
}

const pendantCatalog: CatalogItem = CatalogItemSchema.parse({
  id: 'cat-pendant-test',
  name: 'Bare Bulb Socket',
  category: 'lighting',
  recipe: 'lamp',
  widthMm: 200,
  depthMm: 200,
  heightMm: 500,
  mountType: 'ceiling',
  defaultElevationMm: 0,
  primaryColor: '#222222',
  accentColor: '#F5E6C8',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

describe('ceilingMath — room ceiling heights & ceiling-mounted items', () => {
  it('resolves floor default, room override, and lower dropped-ceiling zone', () => {
    const floor = makeFloor();
    expect(roomCeilingHeightAt(floor, { x: 2500, z: 2000 })).toBe(2700);
    expect(roomCeilingHeightAt(floor, { x: 6500, z: 2000 })).toBe(2400);

    floor.droppedCeilings = [
      {
        id: 'soffit-1',
        name: 'Kitchen Soffit',
        position: { x: 2000, z: 1000 },
        widthMm: 1000,
        depthMm: 800,
        ceilingHeightMm: 2300,
      },
    ];
    expect(roomCeilingHeightAt(floor, { x: 2000, z: 1000 })).toBe(2300);
    // A soffit higher than the room ceiling never raises it
    floor.droppedCeilings[0]!.position = { x: 6500, z: 2000 };
    floor.droppedCeilings[0]!.ceilingHeightMm = 2500;
    expect(roomCeilingHeightAt(floor, { x: 6500, z: 2000 })).toBe(2400);
  });

  it('parses mountType ceiling, keeps old items valid, and rejects stack surfaces on ceiling items', () => {
    expect(pendantCatalog.mountType).toBe('ceiling');
    for (const starter of STARTER_CATALOG_ITEMS) {
      expect(() => CatalogItemSchema.parse(starter)).not.toThrow();
    }
    expect(
      CreateCatalogItemInputSchema.safeParse({
        name: 'Ceiling Shelf',
        category: 'storage',
        widthMm: 600,
        depthMm: 300,
        heightMm: 300,
        mountType: 'ceiling',
        stackSurfaces: [
          { id: 'top', heightMm: 300, rect: { cxMm: 0, czMm: 0, widthMm: 600, depthMm: 300 } },
        ],
      }).success,
    ).toBe(false);

    const placed = createPlacedItemFromCatalog(pendantCatalog, 'pend-1', 'f1', { x: 2500, z: 2000 });
    expect(resolveStackSurfaces(placed)).toEqual([]);
  });

  it('derives ceiling item elevation = ceiling − height and re-derives when moved between rooms', () => {
    const floor = makeFloor();
    const ceilingAt = createCeilingHeightResolver(floor);
    const base = {
      elevationMm: 0,
      rotationDeg: 0,
      widthMm: 200,
      depthMm: 200,
      heightMm: 500,
      mountType: 'ceiling' as const,
    };

    const inLiving = snapPlacedItem(
      { ...base, position: { x: 2500, z: 2000 } },
      floor.walls,
      [],
      { gridStepMm: 50, ceilingHeightMm: floor.ceilingHeightMm, resolveCeilingHeightMm: ceilingAt },
    );
    expect(inLiving.elevationMm).toBe(2200);
    expect(inLiving.snappedTo).not.toBe('wall');

    const inBath = snapPlacedItem(
      { ...base, position: { x: 6500, z: 2000 } },
      floor.walls,
      [],
      { gridStepMm: 50, ceilingHeightMm: floor.ceilingHeightMm, resolveCeilingHeightMm: ceilingAt },
    );
    expect(inBath.elevationMm).toBe(1900);

    // Project-level sync re-derives a stale stored elevation after a move / height change
    const placed: PlacedItem = {
      ...createPlacedItemFromCatalog(pendantCatalog, 'pend-2', 'f1', { x: 6500, z: 2000 }),
      elevationMm: 2200,
    };
    const project = {
      id: 'p1',
      name: 'Test',
      floors: [floor],
      variants: [{ id: 'v1', name: 'Main', items: [placed] }],
    } as unknown as Project;
    const synced = syncCeilingItemElevations(project);
    expect(synced.variants![0]!.items[0]!.elevationMm).toBe(1900);
    // Unchanged project returns the same instance
    expect(syncCeilingItemElevations(synced)).toBe(synced);
  });

  it('ceiling items over a walkway produce no walkway issue', () => {
    const floor = makeFloor();
    const pendant: PlacedItem = {
      ...createPlacedItemFromCatalog(pendantCatalog, 'pend-walk', 'f1', { x: 2500, z: 2000 }),
      elevationMm: 2200,
    };
    const issues = evaluateFloorClearances(floor, [pendant]);
    expect(issues.some((i) => i.itemIds.includes('pend-walk'))).toBe(false);
  });
});
