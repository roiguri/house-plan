import { describe, expect, it } from 'vitest';
import {
  applyDistanceCalloutEdit,
  compute3DMeasure,
  computeItemDistanceCallouts,
  createPlacedItemFromCatalog,
  getItemFootprint2D,
  snapAngleDeg,
  snapPlacedItem,
  STARTER_CATALOG_ITEMS,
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
});
