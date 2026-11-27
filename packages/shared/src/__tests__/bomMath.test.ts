import { describe, expect, it } from 'vitest';
import {
  compareVariantsBom,
  computeVariantBom,
  createPlacedItemFromCatalog,
  formatBomCsv,
  formatPriceCents,
  STARTER_CATALOG_ITEMS,
  type LayoutVariant,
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
    expect(csv).toContain('Architectural Dining Chair,seating,480,520,840,2,155.00,310.00,EUR');
  });
});
