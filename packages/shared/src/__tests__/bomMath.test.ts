import { describe, expect, it } from 'vitest';
import {
  compareVariantsBom,
  computeVariantBom,
  convertPlacedToPlannedItem,
  convertPlannedToPlacedItem,
  createPlacedItemFromCatalog,
  createPlannedItemFromCatalog,
  formatBomCsv,
  formatPriceCents,
  getFloorPlacedItems,
  getVariantPlanToBuyEntries,
  STARTER_CATALOG_ITEMS,
  type LayoutVariant,
  type Project,
} from '../index.js';

function getCatalog(id: string) {
  const item = STARTER_CATALOG_ITEMS.find((c) => c.id === id);
  if (!item) throw new Error(`Missing starter catalog item: ${id}`);
  return item;
}

describe('bomMath — aggregation, pricing, variant diff & CSV export', () => {
  it('aggregates quantities, computes total budget, flags conflict lines, and exports RFC4180 CSV', () => {
    const sofa = createPlacedItemFromCatalog(getCatalog('cat-nordic-sofa-3s'), 'sofa-1', 'f1', {
      x: 1000,
      z: 1000,
    });
    const chair1 = createPlacedItemFromCatalog(getCatalog('cat-dining-chair'), 'c1', 'f1', {
      x: 2000,
      z: 1000,
    });
    const chair2 = createPlacedItemFromCatalog(getCatalog('cat-dining-chair'), 'c2', 'f1', {
      x: 2600,
      z: 1000,
    });
    const variantA: LayoutVariant = {
      id: 'var-a',
      name: 'Option A: L-Sofa',
      items: [sofa, chair1, chair2],
    };

    const bomA = computeVariantBom(variantA, [
      {
        id: 'issue-1',
        kind: 'door_swing_conflict',
        severity: 'error',
        itemIds: ['c2'],
        title: 'Door Swing Conflict',
        detail: 'Blocked',
        overlapOrGapMm: 140,
        anchor: { x: 2600, z: 1000 },
        zonePolygon: [],
      },
    ]);

    expect(bomA.totalItemCount).toBe(3);
    expect(bomA.totalPricedCents).toBe(129_000 + 15_500 * 2);
    expect(bomA.lines).toHaveLength(2);
    expect(bomA.lines[0]!.hasConflict).toBe(true);
    expect(bomA.lines[0]!.quantity).toBe(2);

    const chairLine = bomA.lines[0]!;
    expect(chairLine.totalPriceCents).toBe(31_000);
    expect(formatPriceCents(bomA.totalPricedCents, 'EUR')).toBe('€1,600');
    expect(formatPriceCents(12550, 'USD')).toBe('$125.50');

    const variantB: LayoutVariant = {
      id: 'var-b',
      name: 'Option B: Armchairs',
      items: [
        createPlacedItemFromCatalog(getCatalog('cat-entry-armchair'), 'a1', 'f1', { x: 1000, z: 1000 }),
        createPlacedItemFromCatalog(getCatalog('cat-entry-armchair'), 'a2', 'f1', { x: 2000, z: 1000 }),
      ],
    };
    const bomB = computeVariantBom(variantB);
    const diff = compareVariantsBom(bomA, bomB);
    expect(diff.deltaCents).toBe(96_000 - 160_000);

    const csv = formatBomCsv(bomA);
    const csvLines = csv.split('\n');
    expect(csvLines[0]).toContain('Item,Category,Width (mm)');
    expect(csv).toContain('Architectural Dining Chair,seating,480,520,840,2,155.00,310.00,EUR,To Buy,Placed');
  });

  it('separates owned vs to_buy, includes unplaced plannedItems, and filters hidden items from floor', () => {
    const ownedSofa = createPlacedItemFromCatalog(
      getCatalog('cat-nordic-sofa-3s'),
      'owned-sofa',
      'f1',
      { x: 1000, z: 1000 },
      { ownership: 'owned' },
    );
    const plannedPlacedChair = createPlacedItemFromCatalog(
      getCatalog('cat-dining-chair'),
      'buy-chair-1',
      'f1',
      { x: 2000, z: 1000 },
      { ownership: 'to_buy', planGroup: 'Dining', visibleOnPlan: false },
    );
    const plannedUnplacedTable = createPlannedItemFromCatalog(
      getCatalog('cat-oak-coffee-table'),
      'buy-table-1',
      { planGroup: 'Living' },
    );

    const variant: LayoutVariant = {
      id: 'var-plan',
      name: 'Plan',
      items: [ownedSofa, plannedPlacedChair],
      plannedItems: [plannedUnplacedTable],
    };

    const bomToBuy = computeVariantBom(variant);
    expect(bomToBuy.ownedCount).toBe(1);
    expect(bomToBuy.toBuyCount).toBe(2);
    expect(bomToBuy.toBuyPlacedCount).toBe(1);
    expect(bomToBuy.toBuyUnplacedCount).toBe(1);
    expect(bomToBuy.totalPricedCents).toBe(15_500 + 38_000);
    expect(bomToBuy.toBuyVisiblePricedCents).toBe(0);

    const bomOwned = computeVariantBom(variant, [], { scope: 'owned' });
    expect(bomOwned.totalItemCount).toBe(1);
    expect(bomOwned.lines[0]!.ownership).toBe('owned');

    const entries = getVariantPlanToBuyEntries(variant);
    expect(entries).toHaveLength(2);
    expect(entries.map((e) => e.kind)).toEqual(['placed', 'unplaced']);

    // Roundtrip unplaced <-> placed
    const placedFromUnplaced = convertPlannedToPlacedItem(plannedUnplacedTable, 'f1', {
      x: 3000,
      z: 2000,
    });
    expect(placedFromUnplaced.ownership).toBe('to_buy');
    expect(placedFromUnplaced.planGroup).toBe('Living');
    expect(placedFromUnplaced.visibleOnPlan).toBe(true);

    const backToUnplaced = convertPlacedToPlannedItem(placedFromUnplaced);
    expect(backToUnplaced.id).toBe('buy-table-1');
    expect(backToUnplaced.planGroup).toBe('Living');

    const fakeProject = {
      id: 'p1',
      name: 'Test',
      description: '',
      unitSystem: 'cm',
      defaultWallHeightMm: 2700,
      defaultInteriorWallThicknessMm: 120,
      defaultExteriorWallThicknessMm: 240,
      slabThicknessMm: 220,
      northAngleDeg: 0,
      activeFloorId: 'f1',
      floors: [
        {
          id: 'f1',
          name: 'Ground',
          levelIndex: 0,
          ceilingHeightMm: 2700,
          slabThicknessMm: 220,
          blueprint: null,
          walls: [],
          openings: [],
          stairs: [],
          slabCutouts: [],
          roomOverrides: [],
          mepPoints: [],
        },
      ],
      activeVariantId: 'var-plan',
      variants: [variant],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as Project;

    // Hidden item is excluded by default, included when includeHidden: true
    expect(getFloorPlacedItems(fakeProject, 'f1').map((i) => i.id)).toEqual(['owned-sofa']);
    expect(getFloorPlacedItems(fakeProject, 'f1', { includeHidden: true }).map((i) => i.id)).toEqual([
      'owned-sofa',
      'buy-chair-1',
    ]);
  });
});
