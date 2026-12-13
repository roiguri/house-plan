import { describe, expect, it } from 'vitest';
import {
  CatalogItemSchema,
  CreateCatalogItemInputSchema,
  FLOOR_STACK_HOST_ID,
  applyDistanceCalloutEdit,
  compute3DMeasure,
  computeItemDistanceCallouts,
  createPlacedItemFromCatalog,
  getItemFootprint2D,
  resolveStackSurfaces,
  snapAngleDeg,
  snapItemOnHostWall,
  snapPlacedItem,
  STARTER_CATALOG_ITEMS,
  type PlacedItem,
  type Wall,
} from '../index.js';

function getCatalog(id: string) {
  const item = STARTER_CATALOG_ITEMS.find((c) => c.id === id);
  if (!item) throw new Error(`Missing starter catalog item: ${id}`);
  return item;
}

describe('placementMath — rotation, wall snap, stacking, distance callouts & 3D measure', () => {
  const northWall: Wall = {
    id: 'w-north',
    start: { x: 0, z: 0 },
    end: { x: 6000, z: 0 },
    thicknessMm: 200,
    heightMm: 2700,
    kind: 'exterior',
  };
  const westWall: Wall = {
    id: 'w-west',
    start: { x: 0, z: 4000 },
    end: { x: 0, z: 0 },
    thicknessMm: 200,
    heightMm: 2700,
    kind: 'exterior',
  };

  it('computes oriented footprint matching Three.js -Y rotation at 0/90/180/270 deg', () => {
    const sofa = createPlacedItemFromCatalog(getCatalog('cat-nordic-sofa-3s'), 'i1', 'f1', {
      x: 1000,
      z: 2000,
    });

    const fp0 = getItemFootprint2D({ ...sofa, rotationDeg: 0 });
    expect(fp0.axisX.x).toBeCloseTo(1, 5);
    expect(fp0.axisX.z).toBeCloseTo(0, 5);
    expect(fp0.axisZ.x).toBeCloseTo(0, 5);
    expect(fp0.axisZ.z).toBeCloseTo(1, 5);
    expect(fp0.maxX - fp0.minX).toBeCloseTo(2200, 3);
    expect(fp0.maxZ - fp0.minZ).toBeCloseTo(950, 3);

    const fp90 = getItemFootprint2D({ ...sofa, rotationDeg: 90 });
    expect(fp90.axisZ.x).toBeCloseTo(-1, 5);
    expect(fp90.axisZ.z).toBeCloseTo(0, 5);
    expect(fp90.maxX - fp90.minX).toBeCloseTo(950, 3);
    expect(fp90.maxZ - fp90.minZ).toBeCloseTo(2200, 3);

    const fp180 = getItemFootprint2D({ ...sofa, rotationDeg: 180 });
    expect(fp180.axisZ.z).toBeCloseTo(-1, 5);

    const fp270 = getItemFootprint2D({ ...sofa, rotationDeg: 270 });
    expect(fp270.axisZ.x).toBeCloseTo(1, 5);

    expect(snapAngleDeg(-14)).toBe(345);
    expect(snapAngleDeg(88)).toBe(90);
  });

  it('snaps items flush to interior wall face, mounts wall cabinets, and stacks surface lamps', () => {
    const sofaCat = getCatalog('cat-nordic-sofa-3s');
    const resSofa = snapPlacedItem(
      {
        position: { x: 3000, z: 540 },
        elevationMm: 0,
        rotationDeg: 45,
        widthMm: sofaCat.widthMm,
        depthMm: sofaCat.depthMm,
        heightMm: sofaCat.heightMm,
        mountType: 'floor',
      },
      [northWall],
      [],
      { gridStepMm: 50 },
    );

    expect(resSofa.snappedTo).toBe('wall');
    expect(resSofa.snapLabel).toBe('WALL SNAP');
    expect(resSofa.snappedWallId).toBe('w-north');
    // Interior side of northWall (z=0, thick=200 -> inner face z=100) + halfD (475) = 575
    expect(resSofa.position).toEqual({ x: 3000, z: 575 });
    expect(resSofa.rotationDeg).toBe(0);

    // Wall-mounted cabinet near westWall (inner face x=100)
    const wallCabCat = getCatalog('cat-kitchen-wall-60');
    const resCab = snapPlacedItem(
      {
        position: { x: 290, z: 1800 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: wallCabCat.widthMm,
        depthMm: wallCabCat.depthMm,
        heightMm: wallCabCat.heightMm,
        mountType: 'wall',
      },
      [westWall],
      [],
      { gridStepMm: 50 },
    );
    expect(resCab.snappedTo).toBe('wall');
    expect(resCab.elevationMm).toBe(1450);
    // inner face x=100 + depth/2 (175) = 275, front facing +X (270 deg)
    expect(resCab.position).toEqual({ x: 275, z: 1800 });
    expect(resCab.rotationDeg).toBe(270);

    // Vertical surface stacking: Table Lamp placed over TV Console (top = 540 mm)
    const consoleItem = createPlacedItemFromCatalog(
      getCatalog('cat-tv-console'),
      'console-1',
      'f1',
      { x: 2000, z: 3000 },
    );
    const lampCat = getCatalog('cat-table-lamp');
    const resLamp = snapPlacedItem(
      {
        position: { x: 2300, z: 3000 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: lampCat.widthMm,
        depthMm: lampCat.depthMm,
        heightMm: lampCat.heightMm,
        mountType: 'surface',
      },
      [northWall],
      [consoleItem],
      { gridStepMm: 50 },
    );
    expect(resLamp.snappedTo).toBe('stack');
    expect(resLamp.elevationMm).toBe(540);
    expect(resLamp.hostItemId).toBe('console-1');
  });

  it('aligns item edges/centers to neighbors and applies exact distance callout edits', () => {
    const tableA = createPlacedItemFromCatalog(getCatalog('cat-oak-coffee-table'), 't1', 'f1', {
      x: 2000,
      z: 2000,
    });

    // Edge/center alignment with Shift/grid
    const resAlign = snapPlacedItem(
      {
        position: { x: 2060, z: 3200 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 1100,
        depthMm: 650,
        heightMm: 420,
        mountType: 'floor',
      },
      [northWall, westWall],
      [tableA],
      { gridStepMm: 50 },
    );
    expect(resAlign.snappedTo).toBe('align');
    expect(resAlign.position.x).toBe(2000);
    expect(resAlign.guides.some((g) => g.kind === 'align')).toBe(true);

    // Distance callout from tableA (-Z to northWall face at z=100; tableA minZ = 2000 - 325 = 1675 -> 1575 mm)
    const armchair = createPlacedItemFromCatalog(getCatalog('cat-entry-armchair'), 'chair-1', 'f1', {
      x: 2000,
      z: 3400,
    });
    const callouts = computeItemDistanceCallouts(tableA, [northWall, westWall], [armchair]);
    const negZ = callouts.find((c) => c.id === 'z-neg');
    expect(negZ).toBeDefined();
    expect(negZ!.distanceMm).toBe(1575);

    const posZ = callouts.find((c) => c.id === 'z-pos');
    expect(posZ).toBeDefined();
    // armchair minZ = 3400 - 410 = 2990; tableA maxZ = 2325 -> 665 mm
    expect(posZ!.distanceMm).toBe(665);

    const movedPos = applyDistanceCalloutEdit(tableA, posZ!, 450);
    const updatedTable = { ...tableA, position: movedPos };
    const updatedCallouts = computeItemDistanceCallouts(
      updatedTable,
      [northWall, westWall],
      [armchair],
    );
    expect(updatedCallouts.find((c) => c.id === 'z-pos')!.distanceMm).toBe(450);
  });

  it('computes integer-mm 3D tape measurements', () => {
    const m = compute3DMeasure({ x: 1000, y: 0, z: 2000 }, { x: 4000, y: 4000, z: 2000 });
    expect(m.distanceMm).toBe(5000);
    expect(m.horizontalMm).toBe(3000);
    expect(m.verticalMm).toBe(4000);
  });

  it('snaps upper cabinets 0mm flush to corners, side-by-side neighbors, and straight top line', () => {
    const cabA = createPlacedItemFromCatalog(getCatalog('cat-kitchen-wall-60'), 'cab-a', 'f1', {
      x: 900,
      z: 275,
    });
    cabA.widthMm = 1600;
    cabA.depthMm = 350;
    cabA.heightMm = 750;
    cabA.elevationMm = 1450; // top = 2200 mm

    // 1. Corner flush against westWall (inner face x = 100): 1600-wide cabinet center should snap to x = 100 + 800 = 900
    const cornerSnap = snapItemOnHostWall(
      { id: cabA.id, widthMm: 1600, depthMm: 350, heightMm: 750, mountType: 'wall' },
      northWall,
      -1, // northWall left normal is (0, -1) -> interior +Z is sideSign = -1
      980, // 80 mm away from corner
      1450,
      [northWall, westWall],
      [],
      { gridStepMm: 50, ceilingHeightMm: 2700 },
    );
    expect(cornerSnap.position.x).toBe(900);
    expect(cornerSnap.position.z).toBe(275);
    expect(cornerSnap.snapLabel).toContain('Corner flush');

    // 2. Adjacent 600x350x450 cabinet dragged near cabA's right edge (x = 900 + 800 = 1700 -> center = 2000)
    //    and slightly misaligned vertically (rawElev = 1710 vs top-aligned 2200 - 450 = 1750)
    const neighborSnap = snapItemOnHostWall(
      { id: 'cab-b', widthMm: 600, depthMm: 350, heightMm: 450, mountType: 'wall' },
      northWall,
      -1,
      1930, // overlapping cabA by 70 mm — must push flush to 2000 with 0 mm collision!
      1710, // 40 mm below cabA's top line — must align top line to 1750!
      [northWall, westWall],
      [cabA],
      { gridStepMm: 50, ceilingHeightMm: 2700 },
    );
    expect(neighborSnap.position.x).toBe(2000); // exact 0 mm gap to cabA right edge (1700 + 300)
    expect(neighborSnap.elevationMm).toBe(1750); // exact straight top line: 1750 + 450 = 2200!
    expect(neighborSnap.snapLabel).toContain('Top aligned');

    // 3. Structural pillar protruding from northWall at x=3000 (width=400 -> [2800..3200], depth=400 -> z=[0..400])
    const wallPillar = {
      id: 'col-1',
      position: { x: 3000, z: 200 },
      widthMm: 400,
      depthMm: 400,
      heightMm: 2700,
      rotationDeg: 0,
      label: 'Kitchen Pillar',
    };
    const pillarEdgeSnap = snapItemOnHostWall(
      { id: 'cab-c', widthMm: 600, depthMm: 350, heightMm: 750, mountType: 'wall' },
      northWall,
      -1,
      3440, // overlapping right edge of pillar (3200 + 300 = 3500) by 60 mm
      1450,
      [northWall, westWall],
      [],
      { gridStepMm: 50, ceilingHeightMm: 2700, columns: [wallPillar] },
    );
    expect(pillarEdgeSnap.position.x).toBe(3500); // pushed 0 mm flush to pillar right face (3200 + 300)
    expect(pillarEdgeSnap.snapLabel).toContain('Flush to Kitchen Pillar');

    // 4. Freestanding pillar in room at (3000, 2500), 400x400: floor cabinet near its +Z face (z=2700)
    const freePillar = {
      id: 'col-2',
      position: { x: 3000, z: 2500 },
      widthMm: 400,
      depthMm: 400,
      heightMm: 2700,
      rotationDeg: 0,
    };
    const freeSnap = snapPlacedItem(
      {
        position: { x: 3000, z: 3080 }, // 80 mm away from +Z face (2700 + 300 = 3000)
        elevationMm: 0,
        rotationDeg: 90,
        widthMm: 800,
        depthMm: 600,
        heightMm: 850,
        mountType: 'floor',
      },
      [],
      [],
      { gridStepMm: 50, ceilingHeightMm: 2700, columns: [freePillar] },
    );
    expect(freeSnap.position.z).toBe(3000); // exact 0 mm flush against pillar +Z face (2700 + 300)
    expect(freeSnap.rotationDeg).toBe(0);
    expect(freeSnap.snapLabel).toBe('PILLAR SNAP');
  });

  it('computes stacking top accurately for hangBelowMm items and allows stacking on wall shelves but not wall TVs', () => {
    // 1. Counter at 900 mm + hanging item (heightMm=260, hangBelowMm=180) -> elevation 900, visual 720..980, host top = 980
    const counter = createPlacedItemFromCatalog(getCatalog('cat-kitchen-base-60'), 'counter-1', 'f1', {
      x: 2000,
      z: 500,
    });
    counter.heightMm = 900;
    counter.elevationMm = 0;

    const pothosSnap = snapPlacedItem(
      {
        position: { x: 2000, z: 500 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 300,
        depthMm: 300,
        heightMm: 260,
        mountType: 'surface',
      },
      [northWall, westWall],
      [counter],
      { gridStepMm: 50, ceilingHeightMm: 2700 },
    );
    expect(pothosSnap.snappedTo).toBe('stack');
    expect(pothosSnap.elevationMm).toBe(900);

    const placedPothos = {
      ...createPlacedItemFromCatalog(getCatalog('cat-table-lamp'), 'pothos-1', 'f1', {
        x: 2000,
        z: 500,
      }),
      name: 'Hanging Box',
      category: 'storage' as const,
      heightMm: 260,
      hangBelowMm: 180,
      elevationMm: pothosSnap.elevationMm,
    };
    // Further stacking on top of placedPothos must use top = 900 - 180 + 260 = 980 mm
    const topSnap = snapPlacedItem(
      {
        position: { x: 2000, z: 500 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 120,
        depthMm: 120,
        heightMm: 100,
        mountType: 'surface',
      },
      [northWall, westWall],
      [counter, placedPothos],
      { gridStepMm: 50, ceilingHeightMm: 2700 },
    );
    expect(topSnap.snappedTo).toBe('stack');
    expect(topSnap.elevationMm).toBe(980);

    // 2. Plant (surface) dropped over Floating Oak Wall Shelf (wall, recipe='bookshelf') -> stacks on shelf
    const wallShelf = {
      ...createPlacedItemFromCatalog(getCatalog('cat-kitchen-wall-60'), 'shelf-1', 'f1', {
        x: 3200,
        z: 250,
      }),
      name: 'Floating Oak Wall Shelf',
      recipe: 'bookshelf' as const,
      mountType: 'wall' as const,
      widthMm: 1200,
      depthMm: 240,
      heightMm: 40,
      elevationMm: 1500,
    };
    const shelfSnap = snapPlacedItem(
      {
        position: { x: 3200, z: 250 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 240,
        depthMm: 240,
        heightMm: 300,
        mountType: 'surface',
      },
      [northWall, westWall],
      [wallShelf],
      { gridStepMm: 50, ceilingHeightMm: 2700 },
    );
    expect(shelfSnap.snappedTo).toBe('stack');
    expect(shelfSnap.elevationMm).toBe(1540);
    expect(shelfSnap.snapLabel).toBe('STACK ON FLOATING OAK WALL SHELF');

    // 3. Same plant over a wall TV (wall, recipe='generic_box') -> does NOT stack
    const wallTv = {
      ...wallShelf,
      id: 'tv-1',
      name: 'Wall Mounted TV',
      recipe: 'generic_box' as const,
      elevationMm: 1100,
      heightMm: 700,
    };
    const tvSnap = snapPlacedItem(
      {
        position: { x: 3200, z: 250 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 240,
        depthMm: 240,
        heightMm: 300,
        mountType: 'surface',
      },
      [northWall, westWall],
      [wallTv],
      { gridStepMm: 50, ceilingHeightMm: 2700 },
    );
    expect(tvSnap.snappedTo).not.toBe('stack');
    expect(tvSnap.elevationMm).toBe(0);

    // 4. Highest host wins when a wall shelf sits above a floor cabinet
    const floorCab = createPlacedItemFromCatalog(getCatalog('cat-tv-console'), 'floor-cab', 'f1', {
      x: 3200,
      z: 300,
    });
    floorCab.elevationMm = 0;
    floorCab.heightMm = 540;
    const highestSnap = snapPlacedItem(
      {
        position: { x: 3200, z: 250 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 240,
        depthMm: 240,
        heightMm: 300,
        mountType: 'surface',
      },
      [northWall, westWall],
      [floorCab, wallShelf],
      { gridStepMm: 50, ceilingHeightMm: 2700 },
    );
    expect(highestSnap.snappedTo).toBe('stack');
    expect(highestSnap.elevationMm).toBe(1540);
    expect(highestSnap.hostItemId).toBe('shelf-1');
  });

  it('resolves multi-level stackSurfaces with headroom filtering, index cycling, 90deg rotation, empty [], and hangBelowMm', () => {
    // 1. Schema validation: rejects duplicate surface ids and heightMm > item.heightMm
    const validCartInput = {
      name: 'Kitchen Cart',
      category: 'kitchen' as const,
      recipe: 'sideboard' as const,
      widthMm: 800,
      depthMm: 450,
      heightMm: 900,
      mountType: 'floor' as const,
      defaultElevationMm: 0,
      primaryColor: '#D8CFC1',
      accentColor: '#4A4640',
      stackSurfaces: [
        { id: 'top', label: 'Top', heightMm: 900, rect: { cxMm: 0, czMm: 0, widthMm: 800, depthMm: 450 } },
        { id: 'middle', label: 'Middle shelf', heightMm: 600, rect: { cxMm: 0, czMm: 0, widthMm: 760, depthMm: 420 } },
        { id: 'bottom', label: 'Bottom shelf', heightMm: 300, rect: { cxMm: 0, czMm: 0, widthMm: 760, depthMm: 420 } },
      ],
    };
    expect(CreateCatalogItemInputSchema.safeParse(validCartInput).success).toBe(true);
    expect(
      CreateCatalogItemInputSchema.safeParse({
        ...validCartInput,
        stackSurfaces: [
          validCartInput.stackSurfaces[0]!,
          { ...validCartInput.stackSurfaces[1]!, id: 'top' }, // duplicate id
        ],
      }).success,
    ).toBe(false);
    expect(
      CreateCatalogItemInputSchema.safeParse({
        ...validCartInput,
        stackSurfaces: [
          { ...validCartInput.stackSurfaces[0]!, heightMm: 950 }, // > item.heightMm (900)
        ],
      }).success,
    ).toBe(false);

    // Starter catalog fixtures all parse cleanly with new stackSurfaces defaults/overrides
    for (const starter of STARTER_CATALOG_ITEMS) {
      expect(() => CatalogItemSchema.parse(starter)).not.toThrow();
    }

    // 2. Cart with surfaces top 900 / middle 600 / bottom 300 (30 cm apart):
    //    - 35 cm item can only go on top (headroom on middle/bottom = 300 mm < 350 mm)
    //    - 20 cm item lists top -> middle -> bottom, and index 1 picks middle with label "STACK ON KITCHEN CART · MIDDLE SHELF"
    const cart: PlacedItem = {
      ...createPlacedItemFromCatalog(getCatalog('cat-tv-console'), 'cart-1', 'f1', {
        x: 2000,
        z: 1500,
      }),
      name: 'Kitchen Cart',
      widthMm: 800,
      depthMm: 450,
      heightMm: 900,
      elevationMm: 0,
      stackSurfaces: validCartInput.stackSurfaces,
    };

    const tallSnap = snapPlacedItem(
      {
        position: { x: 2000, z: 1500 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 220,
        depthMm: 220,
        heightMm: 350,
        mountType: 'surface',
      },
      [northWall, westWall],
      [cart],
      { gridStepMm: 50, ceilingHeightMm: 2700 },
    );
    expect(tallSnap.snappedTo).toBe('stack');
    expect(tallSnap.elevationMm).toBe(900);
    expect(tallSnap.hostSurfaceId).toBe('top');
    expect(tallSnap.stackOptions?.map((o) => o.surfaceId)).toEqual(['top']);

    const shortSnap0 = snapPlacedItem(
      {
        position: { x: 2000, z: 1500 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 200,
        depthMm: 200,
        heightMm: 200,
        mountType: 'surface',
      },
      [northWall, westWall],
      [cart],
      { gridStepMm: 50, ceilingHeightMm: 2700, stackSurfaceIndex: 0 },
    );
    expect(shortSnap0.stackOptions?.map((o) => o.surfaceId)).toEqual(['top', 'middle', 'bottom']);
    expect(shortSnap0.elevationMm).toBe(900);

    const shortSnap1 = snapPlacedItem(
      {
        position: { x: 2000, z: 1500 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 200,
        depthMm: 200,
        heightMm: 200,
        mountType: 'surface',
      },
      [northWall, westWall],
      [cart],
      { gridStepMm: 50, ceilingHeightMm: 2700, stackSurfaceIndex: 1 },
    );
    expect(shortSnap1.elevationMm).toBe(600);
    expect(shortSnap1.hostItemId).toBe('cart-1');
    expect(shortSnap1.hostSurfaceId).toBe('middle');
    expect(shortSnap1.snapLabel).toBe('STACK ON KITCHEN CART · MIDDLE SHELF');

    // 3. Rotated host (90 deg): an offset surface rect (cxMm = +250, czMm = 0) rotates to world (x=2000, z=1500+250)
    const rotatedHost: PlacedItem = {
      ...cart,
      id: 'rot-host',
      rotationDeg: 90,
      stackSurfaces: [
        {
          id: 'side-ledge',
          label: 'Side Ledge',
          heightMm: 750,
          rect: { cxMm: 250, czMm: 0, widthMm: 200, depthMm: 300 },
        },
      ],
    };
    const rotHit = snapPlacedItem(
      {
        position: { x: 2000, z: 1750 }, // +250 along rotated local +X = +Z in world
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 150,
        depthMm: 150,
        heightMm: 150,
        mountType: 'surface',
      },
      [northWall, westWall],
      [rotatedHost],
      { gridStepMm: 50, ceilingHeightMm: 2700 },
    );
    expect(rotHit.snappedTo).toBe('stack');
    expect(rotHit.elevationMm).toBe(750);
    expect(rotHit.hostSurfaceId).toBe('side-ledge');

    const rotMiss = snapPlacedItem(
      {
        position: { x: 2250, z: 1500 }, // unrotated +X is outside the 90deg rotated ledge
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 150,
        depthMm: 150,
        heightMm: 150,
        mountType: 'surface',
      },
      [northWall, westWall],
      [rotatedHost],
      { gridStepMm: 50, ceilingHeightMm: 2700 },
    );
    expect(rotMiss.snappedTo).not.toBe('stack');

    // 4. Empty [] host blocks stacking; wall item without stackSurfaces and non-shelf recipe also blocks stacking
    const emptyHost: PlacedItem = { ...cart, id: 'empty-host', stackSurfaces: [] };
    const wallNonShelf: PlacedItem = {
      ...createPlacedItemFromCatalog(getCatalog('cat-towel-radiator'), 'rad-1', 'f1', {
        x: 3500,
        z: 200,
      }),
      stackSurfaces: undefined,
    };
    const emptyRes = snapPlacedItem(
      {
        position: { x: 2000, z: 1500 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 200,
        depthMm: 200,
        heightMm: 200,
        mountType: 'surface',
      },
      [northWall, westWall],
      [emptyHost],
      { gridStepMm: 50, ceilingHeightMm: 2700 },
    );
    expect(emptyRes.snappedTo).not.toBe('stack');

    const wallRes = snapPlacedItem(
      {
        position: { x: 3500, z: 200 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 200,
        depthMm: 200,
        heightMm: 200,
        mountType: 'surface',
      },
      [northWall, westWall],
      [wallNonShelf],
      { gridStepMm: 50, ceilingHeightMm: 2700 },
    );
    expect(wallRes.snappedTo).not.toBe('stack');

    // 5. hangBelowMm on both host and candidate:
    //    Host at elevation 1000 with hangBelowMm 100, middle surface heightMm 400 -> worldH = 1300; top surface heightMm 650 -> worldH = 1550 (headroom = 250 mm).
    //    Candidate with heightMm 350 and hangBelowMm 150 needs only 350 - 150 = 200 mm above contact -> FITS on middle shelf!
    const hangingHost: PlacedItem = {
      ...cart,
      id: 'hang-host',
      elevationMm: 1000,
      heightMm: 650,
      hangBelowMm: 100,
      stackSurfaces: [
        { id: 'top', label: 'Top', heightMm: 650, rect: { cxMm: 0, czMm: 0, widthMm: 800, depthMm: 450 } },
        { id: 'mid', label: 'Mid', heightMm: 400, rect: { cxMm: 0, czMm: 0, widthMm: 800, depthMm: 450 } },
      ],
    };
    const hangCandSnap = snapPlacedItem(
      {
        position: { x: 2000, z: 1500 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 200,
        depthMm: 200,
        heightMm: 350,
        hangBelowMm: 150,
        mountType: 'surface',
      },
      [northWall, westWall],
      [hangingHost],
      { gridStepMm: 50, ceilingHeightMm: 2700, stackSurfaceIndex: 1 },
    );
    expect(hangCandSnap.snappedTo).toBe('stack');
    expect(hangCandSnap.hostSurfaceId).toBe('mid');
    expect(hangCandSnap.elevationMm).toBe(1300);
  });

  it('offers Floor plus host top in stackOptions for floor items and respects category defaults in resolveStackSurfaces', () => {
    const tableHost = createPlacedItemFromCatalog(getCatalog('cat-oak-coffee-table'), 'tbl-1', 'f1', {
      x: 2000,
      z: 2000,
    });
    // Single host + floor item -> switcher offers [host top, Floor]
    const snapTop = snapPlacedItem(
      {
        position: { x: 2000, z: 2000 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 450,
        depthMm: 400,
        heightMm: 500,
        mountType: 'floor',
      },
      [northWall, westWall],
      [tableHost],
      { gridStepMm: 50, stackSurfaceIndex: 0 },
    );
    expect(snapTop.snappedTo).toBe('stack');
    expect(snapTop.elevationMm).toBe(tableHost.heightMm);
    expect(snapTop.stackOptions).toHaveLength(2);
    expect(snapTop.stackOptions?.[1]).toMatchObject({
      hostItemId: FLOOR_STACK_HOST_ID,
      label: 'Floor',
      heightMm: 0,
    });

    // Cycling to index 1 picks Floor (elevation 0, no hostItemId)
    const snapFloor = snapPlacedItem(
      {
        position: { x: 2000, z: 2000 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: 450,
        depthMm: 400,
        heightMm: 500,
        mountType: 'floor',
      },
      [northWall, westWall],
      [tableHost],
      { gridStepMm: 50, stackSurfaceIndex: 1 },
    );
    expect(snapFloor.snappedTo).toBe('stack');
    expect(snapFloor.elevationMm).toBe(0);
    expect(snapFloor.hostItemId).toBeUndefined();
    expect(snapFloor.stackOptions).toHaveLength(2);

    // resolveStackSurfaces category defaults
    expect(
      resolveStackSurfaces({
        category: 'decor',
        widthMm: 500,
        depthMm: 400,
        heightMm: 1600,
        mountType: 'floor',
        recipe: 'mirror',
      }),
    ).toEqual([]);
    expect(
      resolveStackSurfaces({
        category: 'plants',
        widthMm: 400,
        depthMm: 400,
        heightMm: 900,
        mountType: 'floor',
        recipe: 'plant',
      }),
    ).toEqual([]);
    expect(
      resolveStackSurfaces({
        category: 'tables',
        widthMm: 1200,
        depthMm: 600,
        heightMm: 750,
        mountType: 'floor',
        recipe: 'dining_table',
      }),
    ).toHaveLength(1);
    // Explicit stackSurfaces always wins
    expect(
      resolveStackSurfaces({
        category: 'decor',
        widthMm: 500,
        depthMm: 400,
        heightMm: 800,
        mountType: 'floor',
        recipe: 'generic_box',
        stackSurfaces: [{ id: 's1', heightMm: 800, rect: { cxMm: 0, czMm: 0, widthMm: 500, depthMm: 400 } }],
      }),
    ).toHaveLength(1);
  });
});
