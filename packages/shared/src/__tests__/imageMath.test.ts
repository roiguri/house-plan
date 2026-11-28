import { describe, expect, it } from 'vitest';
import {
  PHOTO_FACED_RECIPES,
  applyUnitSquareToQuadHomography,
  bboxFromGeminiBox2D,
  bboxFromQuadNorm,
  isFullImageQuad,
  orderQuadCornersTLTRBRBL,
  prefersPhotoMappedMode,
  quadFromBBoxNorm,
  quadFromGeminiQuad2D,
  solveUnitSquareToQuadHomography,
  type NormalizedQuad2D,
} from '../index.js';

describe('imageMath — multi-item localization & perspective homography', () => {
  it('maps unit-square corners onto arbitrary perspective trapezoids within < 1e-6', () => {
    const trapezoid: NormalizedQuad2D = [
      { x: 0.22, y: 0.56 },
      { x: 0.78, y: 0.54 },
      { x: 0.93, y: 0.91 },
      { x: 0.07, y: 0.89 },
    ];
    const h = solveUnitSquareToQuadHomography(trapezoid);

    const tl = applyUnitSquareToQuadHomography(h, 0, 0);
    const tr = applyUnitSquareToQuadHomography(h, 1, 0);
    const br = applyUnitSquareToQuadHomography(h, 1, 1);
    const bl = applyUnitSquareToQuadHomography(h, 0, 1);

    expect(tl.x).toBeCloseTo(trapezoid[0].x, 6);
    expect(tl.y).toBeCloseTo(trapezoid[0].y, 6);
    expect(tr.x).toBeCloseTo(trapezoid[1].x, 6);
    expect(tr.y).toBeCloseTo(trapezoid[1].y, 6);
    expect(br.x).toBeCloseTo(trapezoid[2].x, 6);
    expect(br.y).toBeCloseTo(trapezoid[2].y, 6);
    expect(bl.x).toBeCloseTo(trapezoid[3].x, 6);
    expect(bl.y).toBeCloseTo(trapezoid[3].y, 6);

    // Axis-aligned rectangle uses affine fast path with equal precision
    const rectQuad = quadFromBBoxNorm({ xMin: 0.15, yMin: 0.2, xMax: 0.85, yMax: 0.75 });
    const hRect = solveUnitSquareToQuadHomography(rectQuad);
    const mid = applyUnitSquareToQuadHomography(hRect, 0.5, 0.5);
    expect(mid.x).toBeCloseTo(0.5, 6);
    expect(mid.y).toBeCloseTo(0.475, 6);
  });

  it('converts Gemini 0..1000 box_2d and quad_2d coordinates and canonicalizes corner order', () => {
    const bbox = bboxFromGeminiBox2D([220, 160, 620, 840]);
    expect(bbox).toEqual({ xMin: 0.16, yMin: 0.22, xMax: 0.84, yMax: 0.62 });

    // Unordered [y, x] points on 0..1000 grid -> ordered [TL, TR, BR, BL]
    const quad = quadFromGeminiQuad2D([
      [900, 920],
      [580, 200],
      [900, 80],
      [580, 800],
    ]);
    expect(quad).toBeDefined();
    expect(quad![0]).toEqual({ x: 0.2, y: 0.58 });
    expect(quad![1]).toEqual({ x: 0.8, y: 0.58 });
    expect(quad![2]).toEqual({ x: 0.92, y: 0.9 });
    expect(quad![3]).toEqual({ x: 0.08, y: 0.9 });

    const ordered = orderQuadCornersTLTRBRBL([
      { x: 0.85, y: 0.88 },
      { x: 0.15, y: 0.88 },
      { x: 0.85, y: 0.12 },
      { x: 0.15, y: 0.12 },
    ]);
    expect(ordered[0]).toEqual({ x: 0.15, y: 0.12 });
    expect(ordered[2]).toEqual({ x: 0.85, y: 0.88 });
  });

  it('computes tight bounding boxes and detects full-frame quads', () => {
    const quad: NormalizedQuad2D = [
      { x: 0.2, y: 0.58 },
      { x: 0.8, y: 0.58 },
      { x: 0.92, y: 0.9 },
      { x: 0.08, y: 0.9 },
    ];
    expect(bboxFromQuadNorm(quad)).toEqual({
      xMin: 0.08,
      yMin: 0.58,
      xMax: 0.92,
      yMax: 0.9,
    });
    expect(isFullImageQuad(quad)).toBe(false);
    expect(
      isFullImageQuad([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ]),
    ).toBe(true);
  });

  it('recommends photo_mapped mode for flat surfaces and rectilinear front-facing cabinets/appliances', () => {
    expect(PHOTO_FACED_RECIPES.size).toBeGreaterThanOrEqual(17);
    expect(prefersPhotoMappedMode('bookshelf')).toBe(true);
    expect(prefersPhotoMappedMode('fridge')).toBe(true);
    expect(prefersPhotoMappedMode('rug')).toBe(true);
    expect(prefersPhotoMappedMode('chair')).toBe(false);
    expect(prefersPhotoMappedMode('plant')).toBe(false);
  });
});
