import { describe, expect, it } from 'vitest';
import {
  CatalogItemSchema,
  PlacedItemSchema,
  computeNormalizedMeshTransform,
  convertAutoTraceToFloorDraft,
  detectRooms,
  type AutoTraceWallsProposal,
  type BlueprintUnderlay,
} from '../index.js';

describe('Phase 3 assetMath — GLB normalization, Auto-Trace draft walls & backward compat', () => {
  it('grounds min.y at 0, centers X/Z, and handles exact_box vs lock_aspect scaling', () => {
    const rawBounds = {
      min: { x: 1.0, y: 0.5, z: -2.0 },
      max: { x: 3.0, y: 1.5, z: -1.0 },
    };

    const exact = computeNormalizedMeshTransform(
      rawBounds,
      { widthMm: 1200, depthMm: 800, heightMm: 750 },
      { scaleMode: 'exact_box' },
    );

    expect(exact.rotatedBoundsM.min.y).toBe(0);
    expect((exact.rotatedBoundsM.min.x + exact.rotatedBoundsM.max.x) * 0.5).toBeCloseTo(0, 5);
    expect((exact.rotatedBoundsM.min.z + exact.rotatedBoundsM.max.z) * 0.5).toBeCloseTo(0, 5);
    expect(exact.finalSizeMm).toEqual({ widthMm: 1200, depthMm: 800, heightMm: 750 });
    expect(exact.warnings).toEqual([]);

    const locked = computeNormalizedMeshTransform(
      { min: { x: -1, y: 0, z: -0.5 }, max: { x: 1, y: 1, z: 0.5 } },
      { widthMm: 2000, depthMm: 500, heightMm: 1000 },
      { scaleMode: 'lock_aspect', triangleCount: 120_000, fileSizeBytes: 12 * 1024 * 1024 },
    );

    // Depth span is 1.0 -> 0.5 scale factor wins uniformly across all 3 axes
    expect(locked.scale.x).toBeCloseTo(0.5, 5);
    expect(locked.scale.y).toBeCloseTo(0.5, 5);
    expect(locked.scale.z).toBeCloseTo(0.5, 5);
    expect(locked.finalSizeMm).toEqual({ widthMm: 1000, heightMm: 500, depthMm: 500 });
    expect(locked.warnings.length).toBe(2);
  });

  it('swaps X/Z width & depth on 90° yaw and lifts Z-up meshes cleanly to Y-up', () => {
    const yawed = computeNormalizedMeshTransform(
      { min: { x: -1, y: 0, z: -0.25 }, max: { x: 1, y: 0.5, z: 0.25 } },
      { widthMm: 800, depthMm: 2000, heightMm: 500 },
      { frontYawDeg: 90, scaleMode: 'exact_box' },
    );

    // Original span was 2m X by 0.5m Z; after 90 deg yaw it spans 0.5m X by 2m Z
    expect(yawed.scale.x).toBeCloseTo(0.8 / 0.5, 5);
    expect(yawed.scale.z).toBeCloseTo(2.0 / 2.0, 5);
    expect(yawed.finalSizeMm).toEqual({ widthMm: 800, heightMm: 500, depthMm: 2000 });

    const zUp = computeNormalizedMeshTransform(
      { min: { x: -0.5, y: -0.4, z: 0.2 }, max: { x: 0.5, y: 0.4, z: 1.0 } },
      { widthMm: 1000, depthMm: 800, heightMm: 800 },
      { zUpFix: true, scaleMode: 'exact_box' },
    );
    expect(zUp.rotatedBoundsM.min.y).toBe(0);
    expect(zUp.finalSizeMm).toEqual({ widthMm: 1000, depthMm: 800, heightMm: 800 });
  });

  it('converts AutoTraceWallsProposal into watertight closed rooms on calibrated blueprint', () => {
    const blueprint: BlueprintUnderlay = {
      assetId: 'bp-1',
      url: '/assets/blueprints/bp-1.png',
      originalFileName: 'apt.png',
      imageWidthPx: 1000,
      imageHeightPx: 800,
      mmPerPixel: 10, // 10,000 mm x 8,000 mm
      offsetXMm: 0,
      offsetZMm: 0,
      rotationDeg: 0,
      opacity: 0.5,
      visible: true,
      locked: true,
    };

    const proposal: AutoTraceWallsProposal = {
      walls: [
        // Include tiny endpoint drift (0.102 vs 0.100) to verify clustering seals the loop
        { startU: 0.1, startV: 0.1, endU: 0.9, endV: 0.1, kind: 'exterior' },
        { startU: 0.903, startV: 0.102, endU: 0.9, endV: 0.9, kind: 'exterior' },
        { startU: 0.9, startV: 0.9, endU: 0.1, endV: 0.9, kind: 'exterior' },
        { startU: 0.101, startV: 0.898, endU: 0.1, endV: 0.1, kind: 'exterior' },
        { startU: 0.55, startV: 0.1, endU: 0.55, endV: 0.9, kind: 'interior' },
      ],
      openings: [
        { wallIndex: 2, kind: 'door', offsetFraction: 0.25, widthMm: 900 },
        { wallIndex: 0, kind: 'window', offsetFraction: 0.3, widthMm: 1400 },
        { wallIndex: 4, kind: 'door', offsetFraction: 0.5, widthMm: 800 },
      ],
      roomHints: [
        { name: 'Living Room', centerU: 0.32, centerV: 0.5 },
        { name: 'Kitchen', centerU: 0.72, centerV: 0.5 },
      ],
      confidencePct: 92,
      summary: '2 rooms detected',
      provider: 'mock',
      extractedInMs: 420,
    };

    const draft = convertAutoTraceToFloorDraft(proposal, blueprint, {
      idPrefix: 'trace',
      wallHeightMm: 2700,
      exteriorThicknessMm: 200,
      interiorThicknessMm: 100,
    });

    expect(draft.walls.length).toBe(5);
    expect(draft.openings.length).toBe(3);
    expect(draft.roomOverrides.length).toBe(2);

    const rooms = detectRooms(draft.walls, draft.roomOverrides);
    expect(rooms.length).toBe(2);
    expect(rooms.map((r) => r.name).sort()).toEqual(['Kitchen', 'Living Room']);
  });

  it('keeps Phase 2 CatalogItem and PlacedItem payloads strictly backward-compatible', () => {
    const legacyCatalog = CatalogItemSchema.parse({
      id: 'cat-1',
      name: 'Legacy Sofa',
      category: 'seating',
      recipe: 'sofa',
      widthMm: 2000,
      depthMm: 900,
      heightMm: 820,
      mountType: 'floor',
      defaultElevationMm: 0,
      primaryColor: '#E4DDD2',
      accentColor: '#C7A27C',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(legacyCatalog.renderMode).toBeUndefined();

    const legacyPlaced = PlacedItemSchema.parse({
      id: 'p-1',
      floorId: 'f-1',
      catalogItemId: 'cat-1',
      name: 'Legacy Sofa',
      category: 'seating',
      recipe: 'sofa',
      position: { x: 0, z: 0 },
      elevationMm: 0,
      rotationDeg: 0,
      widthMm: 2000,
      depthMm: 900,
      heightMm: 820,
      mountType: 'floor',
      primaryColor: '#E4DDD2',
      accentColor: '#C7A27C',
    });
    expect(legacyPlaced.modelAsset).toBeUndefined();
  });
});
