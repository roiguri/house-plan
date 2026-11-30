import { describe, expect, it } from 'vitest';
import {
  CatalogItemSchema,
  CreateCatalogItemInputSchema,
  PlacedItemSchema,
  STARTER_CATALOG_ITEMS,
  UpdateCatalogItemInputSchema,
  createPlacedItemFromCatalog,
} from '../index.js';

describe('itemLight — lighting-category catalog items emitting light', () => {
  const baseLampInput = {
    name: 'Fretwork Lantern Table Lamp',
    category: 'lighting' as const,
    recipe: 'lamp' as const,
    widthMm: 260,
    depthMm: 260,
    heightMm: 420,
    mountType: 'surface' as const,
    defaultElevationMm: 0,
    primaryColor: '#1E1D1B',
    accentColor: '#E8C99B',
    light: {
      kind: 'point' as const,
      offsetMm: { x: 0, y: 210, z: 0 },
      lumens: 300,
      kelvin: 2700,
      beamAngleDeg: 60,
      aimPitchDeg: -90,
    },
    compoundParts: [
      {
        label: 'Woven Shade',
        shape: 'cylinder' as const,
        widthFrac: 0.9,
        heightFrac: 0.7,
        depthFrac: 0.9,
        cxFrac: 0,
        cyFrac: 0.5,
        czFrac: 0,
        color: '#E8C99B',
        roughness: 0.7,
        metalness: 0.05,
        role: 'glow' as const,
      },
    ],
  };

  it('accepts light and glow parts on lighting items and rejects them on non-lighting items', () => {
    expect(CreateCatalogItemInputSchema.safeParse(baseLampInput).success).toBe(true);

    // Non-lighting item with light must be rejected with clear message
    const sofaWithLight = CreateCatalogItemInputSchema.safeParse({
      ...baseLampInput,
      name: 'Glowing Sofa',
      category: 'seating',
      recipe: 'sofa',
      compoundParts: undefined,
    });
    expect(sofaWithLight.success).toBe(false);
    if (!sofaWithLight.success) {
      expect(JSON.stringify(sofaWithLight.error.issues)).toContain(
        'Only lighting items can emit light',
      );
    }

    // Non-lighting item with glow part must be rejected
    const sofaWithGlow = CreateCatalogItemInputSchema.safeParse({
      ...baseLampInput,
      name: 'Glow Part Sofa',
      category: 'seating',
      recipe: 'sofa',
      light: undefined,
    });
    expect(sofaWithGlow.success).toBe(false);
  });

  it('rejects light offsetMm outside the item bounding box', () => {
    // widthMm = 260 -> |x| <= 130
    expect(
      CreateCatalogItemInputSchema.safeParse({
        ...baseLampInput,
        light: { ...baseLampInput.light, offsetMm: { x: 140, y: 200, z: 0 } },
      }).success,
    ).toBe(false);

    // heightMm = 420 -> 0 <= y <= 420
    expect(
      CreateCatalogItemInputSchema.safeParse({
        ...baseLampInput,
        light: { ...baseLampInput.light, offsetMm: { x: 0, y: 450, z: 0 } },
      }).success,
    ).toBe(false);
    expect(
      CreateCatalogItemInputSchema.safeParse({
        ...baseLampInput,
        light: { ...baseLampInput.light, offsetMm: { x: 0, y: -10, z: 0 } },
      }).success,
    ).toBe(false);

    // depthMm = 260 -> |z| <= 130
    expect(
      CreateCatalogItemInputSchema.safeParse({
        ...baseLampInput,
        light: { ...baseLampInput.light, offsetMm: { x: 0, y: 200, z: -135 } },
      }).success,
    ).toBe(false);
  });

  it('allows partial update with only light and catches category mismatch on merged CatalogItemSchema', () => {
    const partial = UpdateCatalogItemInputSchema.safeParse({
      light: baseLampInput.light,
    });
    expect(partial.success).toBe(true);

    const sofa = STARTER_CATALOG_ITEMS.find((c) => c.category === 'seating')!;
    const mergedInvalid = CatalogItemSchema.safeParse({
      ...sofa,
      light: baseLampInput.light,
    });
    expect(mergedInvalid.success).toBe(false);
  });

  it('copies light into placed items with lightOn undefined and preserves per-copy overrides on sync', () => {
    const lampCatalog = CatalogItemSchema.parse({
      ...baseLampInput,
      id: 'cat-lantern-test',
      isBuiltIn: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    const placed = createPlacedItemFromCatalog(lampCatalog, 'placed-lamp-1', 'f1', {
      x: 1200,
      z: 900,
    });
    expect(PlacedItemSchema.safeParse(placed).success).toBe(true);
    expect(placed.light).toEqual(lampCatalog.light);
    expect(placed.lightOn).toBeUndefined();
    expect(placed.lightLumensOverride).toBeUndefined();

    // Simulate per-copy state + catalog light update sync (preserving lightOn & lightLumensOverride)
    const userToggled = PlacedItemSchema.parse({
      ...placed,
      lightOn: false,
      lightLumensOverride: 650,
    });
    const updatedCatalogLight = { ...lampCatalog.light!, kelvin: 3000, lumens: 450 };
    const synced = PlacedItemSchema.parse({
      ...userToggled,
      light: { ...updatedCatalogLight, offsetMm: { ...updatedCatalogLight.offsetMm } },
    });
    expect(synced.light?.kelvin).toBe(3000);
    expect(synced.light?.lumens).toBe(450);
    expect(synced.lightOn).toBe(false);
    expect(synced.lightLumensOverride).toBe(650);
  });
});
