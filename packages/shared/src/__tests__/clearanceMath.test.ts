import { describe, expect, it } from 'vitest';
import {
  CatalogCategorySchema,
  CatalogItemSchema,
  CreateCatalogItemInputSchema,
  PlacedItemSchema,
  createPlacedItemFromCatalog,
  evaluateFloorClearances,
  STARTER_CATALOG_ITEMS,
  type Floor,
  type PlacedItem,
} from '../index.js';

function getCatalog(id: string) {
  const item = STARTER_CATALOG_ITEMS.find((c) => c.id === id);
  if (!item) throw new Error(`Missing starter catalog item: ${id}`);
  return item;
}

describe('clearanceMath — overlaps, door swing conflicts, pull-out zones & narrow walkways', () => {
  const baseFloor: Floor = {
    id: 'f1',
    name: 'Ground Floor',
    levelIndex: 0,
    ceilingHeightMm: 2700,
    slabThicknessMm: 200,
    blueprint: null,
    walls: [
      {
        id: 'w-north',
        start: { x: 0, z: 0 },
        end: { x: 5000, z: 0 },
        thicknessMm: 200,
        heightMm: 2700,
        kind: 'exterior',
      },
      {
        id: 'w-south',
        start: { x: 5000, z: 4000 },
        end: { x: 0, z: 4000 },
        thicknessMm: 200,
        heightMm: 2700,
        kind: 'exterior',
      },
      {
        id: 'w-west',
        start: { x: 0, z: 4000 },
        end: { x: 0, z: 0 },
        thicknessMm: 200,
        heightMm: 2700,
        kind: 'exterior',
      },
    ],
    openings: [
      {
        id: 'door-1',
        wallId: 'w-north',
        kind: 'door',
        offsetAlongWallMm: 800,
        widthMm: 900,
        heightMm: 2100,
        sillHeightMm: 0,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 90,
      },
    ],
    stairs: [],
    slabCutouts: [],
    roomOverrides: [],
  };

  it('flags item-wall overlap, item-item collision, and ignores stacked vertical non-overlap', () => {
    const sofaOverlapWall = createPlacedItemFromCatalog(
      getCatalog('cat-nordic-sofa-3s'),
      'sofa-bad',
      'f1',
      { x: 2500, z: 250 },
    );
    const consoleItem = createPlacedItemFromCatalog(
      getCatalog('cat-tv-console'),
      'console-1',
      'f1',
      { x: 3000, z: 3600 },
    );
    const lampStacked = createPlacedItemFromCatalog(
      getCatalog('cat-table-lamp'),
      'lamp-ok',
      'f1',
      { x: 3000, z: 3600 },
      { elevationMm: 540 },
    );
    const coffeeColliding = createPlacedItemFromCatalog(
      getCatalog('cat-oak-coffee-table'),
      'coffee-bad',
      'f1',
      { x: 3000, z: 3600 },
    );

    const issues = evaluateFloorClearances(baseFloor, [
      sofaOverlapWall,
      consoleItem,
      lampStacked,
      coffeeColliding,
    ]);

    expect(issues.some((i) => i.kind === 'item_wall_overlap' && i.itemIds.includes('sofa-bad'))).toBe(true);
    expect(
      issues.some(
        (i) =>
          i.kind === 'item_item_overlap' &&
          i.itemIds.includes('console-1') &&
          i.itemIds.includes('coffee-bad'),
      ),
    ).toBe(true);
    // Lamp is stacked above console (y = 540..1000 vs 0..540) — no console/lamp collision!
    expect(
      issues.some(
        (i) =>
          i.kind === 'item_item_overlap' &&
          i.itemIds.includes('console-1') &&
          i.itemIds.includes('lamp-ok'),
      ),
    ).toBe(false);
  });

  it('detects door swing conflict and blocked front pull-out clearance zones', () => {
    const chairBlockingDoor = createPlacedItemFromCatalog(
      getCatalog('cat-entry-armchair'),
      'chair-door',
      'f1',
      { x: 1150, z: 620 },
    );
    const wardrobeBlocked = createPlacedItemFromCatalog(
      getCatalog('cat-wardrobe-180'),
      'wardrobe-1',
      'f1',
      { x: 3500, z: 400 }, // frontMm=600 extends to z=1300
    );
    const blockerTable = createPlacedItemFromCatalog(
      getCatalog('cat-oak-dining-table'),
      'table-block',
      'f1',
      { x: 3500, z: 1450 }, // minZ = 1000, encroaches 300mm into wardrobe frontMm=600 clearance
    );

    const issues = evaluateFloorClearances(baseFloor, [
      chairBlockingDoor,
      wardrobeBlocked,
      blockerTable,
    ]);

    const doorIssue = issues.find((i) => i.kind === 'door_swing_conflict');
    expect(doorIssue).toBeDefined();
    expect(doorIssue!.severity).toBe('error');
    expect(doorIssue!.itemIds).toEqual(['chair-door']);
    expect(doorIssue!.overlapOrGapMm).toBeGreaterThan(100);

    expect(
      issues.some(
        (i) =>
          i.kind === 'clearance_zone_blocked' &&
          i.itemIds.includes('wardrobe-1') &&
          i.itemIds.includes('table-block'),
      ),
    ).toBe(true);
  });

  it('flags narrow walkways (< 800 mm) while sparing ergonomic sofa+coffee-table & dining chair pairs', () => {
    const sofa = createPlacedItemFromCatalog(getCatalog('cat-nordic-sofa-3s'), 'sofa', 'f1', {
      x: 2500,
      z: 3425,
    });
    // Ergonomic coffee table 450 mm in front of sofa -> NOT a narrow walkway error
    const coffee = createPlacedItemFromCatalog(getCatalog('cat-oak-coffee-table'), 'coffee', 'f1', {
      x: 2500,
      z: 2175,
    });
    // Desk 580 mm from coffee table -> IS a narrow walkway (< 800 mm)
    const desk = createPlacedItemFromCatalog(getCatalog('cat-study-desk'), 'desk', 'f1', {
      x: 2500,
      z: 930,
    });

    const issues = evaluateFloorClearances(baseFloor, [sofa, coffee, desk]);
    expect(
      issues.some(
        (i) =>
          i.kind === 'narrow_walkway' &&
          i.itemIds.includes('sofa') &&
          i.itemIds.includes('coffee'),
      ),
    ).toBe(false);

    const walkway = issues.find(
      (i) =>
        i.kind === 'narrow_walkway' &&
        i.itemIds.includes('coffee') &&
        i.itemIds.includes('desk'),
    );
    expect(walkway).toBeDefined();
    // coffee minZ = 1850, desk maxZ = 1270 -> gap = 580 mm
    expect(walkway!.overlapOrGapMm).toBe(580);
  });

  it('spares inline kitchen counter runs & side-by-side chairs while flagging narrow kitchen aisles (< 800 mm)', () => {
    const northKitchenFloor: Floor = {
      ...baseFloor,
      openings: [],
    };
    const fridge = createPlacedItemFromCatalog(getCatalog('cat-double-fridge'), 'fridge', 'f1', {
      x: 4450,
      z: 460,
    });
    const baseCab = createPlacedItemFromCatalog(
      getCatalog('cat-kitchen-base-60'),
      'cab-1',
      'f1',
      { x: 3700, z: 400 },
    );
    const oven = createPlacedItemFromCatalog(getCatalog('cat-oven-range'), 'oven', 'f1', {
      x: 3100,
      z: 400,
    });
    const chair1 = createPlacedItemFromCatalog(getCatalog('cat-dining-chair'), 'dc1', 'f1', {
      x: 1500,
      z: 2500,
    });
    const chair2 = createPlacedItemFromCatalog(getCatalog('cat-dining-chair'), 'dc2', 'f1', {
      x: 2400,
      z: 2500,
    });
    // Island facing across the kitchen aisle only 650 mm south of baseCab (maxZ=700, island minZ=1350 -> 650mm)
    const island = createPlacedItemFromCatalog(
      getCatalog('cat-kitchen-island'),
      'island',
      'f1',
      { x: 3400, z: 1800 },
    );

    const issues = evaluateFloorClearances(northKitchenFloor, [
      fridge,
      baseCab,
      oven,
      chair1,
      chair2,
      island,
    ]);

    expect(
      issues.some((i) => i.kind === 'narrow_walkway' && i.itemIds.includes('dc1') && i.itemIds.includes('dc2')),
    ).toBe(false);
    expect(
      issues.some((i) => i.kind === 'narrow_walkway' && i.itemIds.includes('fridge') && i.itemIds.includes('oven')),
    ).toBe(false);

    const aisleWarning = issues.find(
      (i) => i.kind === 'narrow_walkway' && i.itemIds.includes('cab-1') && i.itemIds.includes('island'),
    );
    expect(aisleWarning).toBeDefined();
    expect(aisleWarning!.overlapOrGapMm).toBe(650);
  });

  it('supports the plants category with relaxed adjacency while preserving front-access and door-swing warnings', () => {
    expect(CatalogCategorySchema.options).toContain('plants');
    // Existing starter catalog fixtures remain valid
    for (const starter of STARTER_CATALOG_ITEMS) {
      expect(() => CatalogItemSchema.parse(starter)).not.toThrow();
    }

    const makePlant = (id: string, x: number, z: number): PlacedItem => ({
      id,
      floorId: 'f1',
      catalogItemId: 'cat-olive-tree',
      name: 'Olive Tree',
      category: 'plants',
      recipe: 'plant',
      position: { x, z },
      elevationMm: 0,
      rotationDeg: 0,
      widthMm: 600,
      depthMm: 600,
      heightMm: 1450,
      mountType: 'floor',
      primaryColor: '#6C845D',
      accentColor: '#C4B7A3',
      materialSpec: 'Terracotta pot Ø30 cm',
      currency: 'EUR',
      clearanceZones: {},
      renderMode: 'parametric',
    });

    // 1. Plant standing 50 mm beside a sofa (sofa width=2200 -> x=1100..3300; plant x=3350..3950 -> gap = 50 mm)
    const sofa = createPlacedItemFromCatalog(
      getCatalog('cat-nordic-sofa-3s'),
      'sofa-living',
      'f1',
      { x: 2200, z: 2600 },
    );
    const plantNextToSofa = makePlant('plant-sofa', 3650, 2600);
    const sofaIssues = evaluateFloorClearances(baseFloor, [sofa, plantNextToSofa]);
    expect(sofaIssues).toHaveLength(0);

    // 2. Plant beside a wardrobe's side clearance zone -> no warning; plant in front of wardrobe doors -> warns
    const wardrobe = createPlacedItemFromCatalog(
      getCatalog('cat-wardrobe-180'),
      'wardrobe-plant',
      'f1',
      { x: 3500, z: 450 },
    );
    wardrobe.clearanceZones = { frontMm: 600, leftMm: 500 };
    const plantBesideWardrobe = makePlant('plant-side', 2250, 450); // inside leftMm=500 zone (x=2100..2600)
    const plantInFrontWardrobe = makePlant('plant-front', 3500, 1100); // inside frontMm=600 zone (z=750..1350)

    const wardrobeIssues = evaluateFloorClearances(baseFloor, [
      wardrobe,
      plantBesideWardrobe,
      plantInFrontWardrobe,
    ]);
    expect(
      wardrobeIssues.some(
        (i) => i.kind === 'clearance_zone_blocked' && i.itemIds.includes('plant-side'),
      ),
    ).toBe(false);
    expect(
      wardrobeIssues.some(
        (i) =>
          i.kind === 'clearance_zone_blocked' &&
          i.itemIds.includes('wardrobe-plant') &&
          i.itemIds.includes('plant-front'),
      ),
    ).toBe(true);

    // 3. Plant inside a door-swing wedge still triggers door_swing_conflict
    const plantInDoor = makePlant('plant-door', 1150, 620);
    const doorIssues = evaluateFloorClearances(baseFloor, [plantInDoor]);
    expect(
      doorIssues.some(
        (i) => i.kind === 'door_swing_conflict' && i.itemIds.includes('plant-door'),
      ),
    ).toBe(true);
  });

  it('validates hangBelowMm < heightMm and detects vertical overlap of hanging geometry', () => {
    const baseInput = {
      name: 'Trailing Pothos',
      category: 'plants' as const,
      recipe: 'plant' as const,
      widthMm: 300,
      depthMm: 300,
      heightMm: 260,
      mountType: 'surface' as const,
      defaultElevationMm: 0,
      primaryColor: '#5B7A4A',
      accentColor: '#C48A64',
    };

    expect(
      CreateCatalogItemInputSchema.safeParse({ ...baseInput, hangBelowMm: 180 }).success,
    ).toBe(true);
    expect(
      CreateCatalogItemInputSchema.safeParse({ ...baseInput, hangBelowMm: 260 }).success,
    ).toBe(false);
    expect(
      CreateCatalogItemInputSchema.safeParse({ ...baseInput, hangBelowMm: 300 }).success,
    ).toBe(false);

    // Hanging item (heightMm=260, hangBelowMm=180) resting on a 900 mm counter -> occupies [720..980]
    const hangingItem: PlacedItem = PlacedItemSchema.parse({
      ...createPlacedItemFromCatalog(getCatalog('cat-table-lamp'), 'hanging-1', 'f1', {
        x: 2500,
        z: 1800,
      }),
      name: 'Trailing Pothos',
      widthMm: 400,
      depthMm: 400,
      heightMm: 260,
      hangBelowMm: 180,
      elevationMm: 900,
    });

    // Reject PlacedItem with hangBelowMm >= heightMm
    expect(
      PlacedItemSchema.safeParse({ ...hangingItem, hangBelowMm: 260 }).success,
    ).toBe(false);

    // 750 mm-high item at the same XZ overlaps vertically ([0..750] vs [720..980])
    const sideItem: PlacedItem = {
      ...createPlacedItemFromCatalog(getCatalog('cat-oak-coffee-table'), 'side-750', 'f1', {
        x: 2500,
        z: 1800,
      }),
      widthMm: 400,
      depthMm: 400,
      heightMm: 750,
      elevationMm: 0,
    };
    const overlapIssues = evaluateFloorClearances(baseFloor, [hangingItem, sideItem]);
    expect(
      overlapIssues.some(
        (i) =>
          i.kind === 'item_item_overlap' &&
          i.itemIds.includes('hanging-1') &&
          i.itemIds.includes('side-750'),
      ),
    ).toBe(true);

    // Without hangBelowMm, [900..1160] does NOT overlap [0..750]
    const nonHangingItem: PlacedItem = { ...hangingItem, hangBelowMm: undefined };
    const noOverlapIssues = evaluateFloorClearances(baseFloor, [nonHangingItem, sideItem]);
    expect(
      noOverlapIssues.some(
        (i) =>
          i.kind === 'item_item_overlap' &&
          i.itemIds.includes('hanging-1') &&
          i.itemIds.includes('side-750'),
      ),
    ).toBe(false);
  });
});
