import { describe, expect, it } from 'vitest';
import {
  CatalogItemSchema,
  CompoundPartMotionSchema,
  CreateCatalogItemInputSchema,
  PlacedItemSchema,
  STARTER_CATALOG_ITEMS,
  applyMotionToPoint,
  createPlacedItemFromCatalog,
  effectiveOpenAmount,
  evaluateFloorClearances,
  itemHasMotion,
  resolvePartMotionToMeters,
  resolveStackSurfaces,
  type Floor,
  type PlacedItem,
} from '../index.js';

describe('motionMath — opt-in compound part motion, effectiveOpenAmount & noCollision', () => {
  const curtainCatalog = CatalogItemSchema.parse({
    id: 'cat-bedroom-curtains',
    name: 'Bedroom Linen Curtains',
    category: 'fixtures',
    recipe: 'wall_art',
    widthMm: 2000,
    depthMm: 140,
    heightMm: 2450,
    defaultOpenAmount: 1,
    noCollision: true,
    mountType: 'wall',
    defaultElevationMm: 50,
    primaryColor: '#EFECE6',
    accentColor: '#2B2927',
    tags: ['curtains'],
    clearanceZones: {},
    renderMode: 'compound',
    compoundParts: [
      {
        label: 'Left Panel',
        shape: 'rounded_box',
        widthFrac: 0.48,
        heightFrac: 0.96,
        depthFrac: 0.4,
        cxFrac: -0.25,
        cyFrac: 0.49,
        czFrac: 0.1,
        color: '#EFECE6',
        roughness: 0.88,
        metalness: 0.02,
        motion: {
          type: 'scale',
          anchorXFrac: -0.5,
          anchorYFrac: 0.5,
          anchorZFrac: 0.1,
          sx: 0.2,
          sy: 1,
          sz: 1.8,
          group: 'drapes',
        },
      },
      {
        label: 'Right Panel',
        shape: 'rounded_box',
        widthFrac: 0.48,
        heightFrac: 0.96,
        depthFrac: 0.4,
        cxFrac: 0.25,
        cyFrac: 0.49,
        czFrac: 0.1,
        color: '#EFECE6',
        roughness: 0.88,
        metalness: 0.02,
        motion: {
          type: 'scale',
          anchorXFrac: 0.5,
          anchorYFrac: 0.5,
          anchorZFrac: 0.1,
          sx: 0.2,
          sy: 1,
          sz: 1.8,
          group: 'drapes',
        },
      },
    ],
    isBuiltIn: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  });

  it('parses hinge, slide, and scale motions, rejects invalid ranges, and preserves old items', () => {
    expect(
      CompoundPartMotionSchema.safeParse({
        type: 'hinge',
        axis: 'y',
        pivotXFrac: -0.5,
        pivotYFrac: 0.5,
        pivotZFrac: 0.5,
        maxDeg: -100,
      }).success,
    ).toBe(true);
    expect(
      CompoundPartMotionSchema.safeParse({
        type: 'slide',
        dxMm: 0,
        dyMm: 0,
        dzMm: 350,
      }).success,
    ).toBe(true);
    expect(
      CompoundPartMotionSchema.safeParse({
        type: 'scale',
        anchorXFrac: -0.5,
        anchorYFrac: 0.5,
        anchorZFrac: 0,
        sx: 0.2,
        sy: 1,
        sz: 1.8,
      }).success,
    ).toBe(true);

    // Invalid ranges rejected
    expect(
      CompoundPartMotionSchema.safeParse({
        type: 'hinge',
        pivotXFrac: 0,
        pivotYFrac: 0.5,
        pivotZFrac: 0,
        maxDeg: 220, // > 180
      }).success,
    ).toBe(false);
    expect(
      CompoundPartMotionSchema.safeParse({
        type: 'scale',
        anchorXFrac: 0,
        anchorYFrac: 0.5,
        anchorZFrac: 0,
        sx: 0.01, // < 0.05
      }).success,
    ).toBe(false);

    // Catalog item with defaultOpenAmount but no moving parts is rejected
    expect(
      CreateCatalogItemInputSchema.safeParse({
        name: 'Static Box',
        category: 'storage',
        widthMm: 600,
        depthMm: 400,
        heightMm: 800,
        defaultOpenAmount: 0.5,
      }).success,
    ).toBe(false);

    // Existing starter catalog items without motion still parse cleanly
    for (const starter of STARTER_CATALOG_ITEMS) {
      expect(() => CatalogItemSchema.parse(starter)).not.toThrow();
      expect(itemHasMotion(starter)).toBe(false);
    }
  });

  it('resolves effectiveOpenAmount with precedence placed > catalog default > 0 and preserves openAmount across sync', () => {
    const placed = createPlacedItemFromCatalog(curtainCatalog, 'curt-1', 'f1', { x: 1000, z: 200 });
    expect(PlacedItemSchema.safeParse(placed).success).toBe(true);
    expect(placed.defaultOpenAmount).toBe(1);
    expect(placed.noCollision).toBe(true);
    expect(placed.openAmount).toBeUndefined();
    expect(effectiveOpenAmount(placed)).toBe(1);

    // Per-copy override takes precedence over catalog default
    const closedCopy: PlacedItem = { ...placed, openAmount: 0 };
    expect(effectiveOpenAmount(closedCopy)).toBe(0);

    // Catalog update syncs defaultOpenAmount & motion, while per-copy openAmount survives
    const synced: PlacedItem = {
      ...closedCopy,
      defaultOpenAmount: 0.5,
    };
    expect(effectiveOpenAmount(synced)).toBe(0);

    // Stale openAmount on a static item (no motion) is softly ignored (returns 0, still parses)
    const staticItem = createPlacedItemFromCatalog(
      STARTER_CATALOG_ITEMS[0]!,
      'static-1',
      'f1',
      { x: 1000, z: 1000 },
    );
    const staleStatic = PlacedItemSchema.parse({ ...staticItem, openAmount: 0.8 });
    expect(effectiveOpenAmount(staleStatic)).toBe(0);
  });

  it('computes exact hinge, slide, and scale motion transforms', () => {
    // 1. Hinge: 90 deg around Y through pivot (0, 0, 0) moves (1, 0, 0) -> (0, 0, -1)
    const hinge = resolvePartMotionToMeters(
      { type: 'hinge', axis: 'y', pivotXFrac: -0.5, pivotYFrac: 0.5, pivotZFrac: 0, maxDeg: 90 },
      2,
      2,
      1,
    );
    // pivotM = (-1, 1, 0). Point at (0, 1, 0) is +1 in X from pivot -> after +90deg around Y: (-1, 1, -1)
    const hingedPt = applyMotionToPoint(hinge, 1, [0, 1, 0]);
    expect(hingedPt[0]).toBeCloseTo(-1, 5);
    expect(hingedPt[1]).toBeCloseTo(1, 5);
    expect(hingedPt[2]).toBeCloseTo(-1, 5);
    // Pivot itself stays fixed
    const pivotAfter = applyMotionToPoint(hinge, 1, [-1, 1, 0]);
    expect(pivotAfter[0]).toBeCloseTo(-1, 5);
    expect(pivotAfter[1]).toBeCloseTo(1, 5);
    expect(pivotAfter[2]).toBeCloseTo(0, 5);

    // 2. Slide: dzMm = 400 -> at t = 0.5 moves by +0.2 m in Z
    const slide = resolvePartMotionToMeters(
      { type: 'slide', dxMm: 0, dyMm: 0, dzMm: 400 },
      1,
      1,
      1,
    );
    const slidPt = applyMotionToPoint(slide, 0.5, [0.1, 0.2, 0.3]);
    expect(slidPt[0]).toBeCloseTo(0.1, 5);
    expect(slidPt[1]).toBeCloseTo(0.2, 5);
    expect(slidPt[2]).toBeCloseTo(0.5, 5);

    // 3. Scale: anchor stays fixed while opposite edge scales to sx=0.2, sz=1.8
    const scale = resolvePartMotionToMeters(
      {
        type: 'scale',
        anchorXFrac: -0.5,
        anchorYFrac: 0.5,
        anchorZFrac: 0,
        sx: 0.2,
        sy: 1,
        sz: 1.8,
      },
      2,
      2,
      1,
    );
    // anchorM = (-1, 1, 0) stays fixed
    const anchorAfter = applyMotionToPoint(scale, 1, [-1, 1, 0]);
    expect(anchorAfter[0]).toBeCloseTo(-1, 5);
    expect(anchorAfter[1]).toBeCloseTo(1, 5);
    expect(anchorAfter[2]).toBeCloseTo(0, 5);
    // Opposite edge at x=0 (distance 1 from anchor) moves to x = -1 + 0.2 = -0.8
    const edgeAfter = applyMotionToPoint(scale, 1, [0, 1, 0.1]);
    expect(edgeAfter[0]).toBeCloseTo(-0.8, 5);
    expect(edgeAfter[1]).toBeCloseTo(1, 5);
    expect(edgeAfter[2]).toBeCloseTo(0.18, 5);
  });

  it('skips noCollision items in overlap, clearance-zone, door-swing, and stack-host checks', () => {
    const floor: Floor = {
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
      ],
      openings: [
        {
          id: 'door-1',
          wallId: 'w-north',
          kind: 'door',
          offsetAlongWallMm: 1000,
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

    const curtain = createPlacedItemFromCatalog(curtainCatalog, 'curt-overlap', 'f1', {
      x: 1500,
      z: 300,
    });
    const nightstand = createPlacedItemFromCatalog(
      STARTER_CATALOG_ITEMS.find((c) => c.id === 'cat-nightstand')!,
      'ns-1',
      'f1',
      { x: 1500, z: 360 },
    );
    const issues = evaluateFloorClearances(floor, [curtain, nightstand]);
    // Curtain must produce zero item-item, door-swing, or clearance-zone issues
    expect(issues.some((i) => i.itemIds.includes('curt-overlap'))).toBe(false);

    // noCollision item never acts as a stack host
    expect(resolveStackSurfaces(curtain)).toEqual([]);
  });
});
