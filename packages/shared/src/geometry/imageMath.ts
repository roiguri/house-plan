import type { NormalizedBBox2D, NormalizedPoint2D, NormalizedQuad2D } from '../schemas.js';

export interface HomographyMatrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
  g: number;
  h: number;
}

export const PHOTO_FACED_RECIPES: ReadonlySet<string> = new Set([
  'rug',
  'wall_art',
  'mirror',
  'bookshelf',
  'sideboard',
  'wardrobe',
  'tv_console',
  'kitchen_base_cabinet',
  'kitchen_wall_cabinet',
  'kitchen_tall_cabinet',
  'kitchen_island',
  'fridge',
  'oven_range',
  'dishwasher',
  'washer_dryer',
  'vanity_sink',
  'generic_box',
]);

export function prefersPhotoMappedMode(recipe: string): boolean {
  return PHOTO_FACED_RECIPES.has(recipe);
}

export function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

export function quadFromBBoxNorm(bbox: NormalizedBBox2D): NormalizedQuad2D {
  return [
    { x: bbox.xMin, y: bbox.yMin },
    { x: bbox.xMax, y: bbox.yMin },
    { x: bbox.xMax, y: bbox.yMax },
    { x: bbox.xMin, y: bbox.yMax },
  ];
}

export function bboxFromQuadNorm(quad: NormalizedQuad2D): NormalizedBBox2D {
  const xs = quad.map((p) => clamp01(p.x));
  const ys = quad.map((p) => clamp01(p.y));
  return {
    xMin: Math.min(...xs),
    yMin: Math.min(...ys),
    xMax: Math.max(...xs),
    yMax: Math.max(...ys),
  };
}

export function bboxFromGeminiBox2D(raw: unknown): NormalizedBBox2D | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return undefined;
  const nums = raw.map((v) => Number(v));
  if (nums.some((n) => !Number.isFinite(n))) return undefined;

  const y0 = clamp01(nums[0]! / 1000);
  const x0 = clamp01(nums[1]! / 1000);
  const y1 = clamp01(nums[2]! / 1000);
  const x1 = clamp01(nums[3]! / 1000);

  let xMin = Math.min(x0, x1);
  let xMax = Math.max(x0, x1);
  let yMin = Math.min(y0, y1);
  let yMax = Math.max(y0, y1);

  if (xMax - xMin < 0.04) {
    const cx = (xMin + xMax) * 0.5;
    xMin = clamp01(cx - 0.02);
    xMax = clamp01(cx + 0.02);
    if (xMax - xMin < 0.04) {
      xMin = Math.max(0, Math.min(0.96, xMin));
      xMax = Math.min(1, xMin + 0.04);
    }
  }
  if (yMax - yMin < 0.04) {
    const cy = (yMin + yMax) * 0.5;
    yMin = clamp01(cy - 0.02);
    yMax = clamp01(cy + 0.02);
    if (yMax - yMin < 0.04) {
      yMin = Math.max(0, Math.min(0.96, yMin));
      yMax = Math.min(1, yMin + 0.04);
    }
  }

  return { xMin, yMin, xMax, yMax };
}

/**
 * Orders 4 screen-space points consistently into [TL, TR, BR, BL] clockwise winding.
 */
export function orderQuadCornersTLTRBRBL(pts: NormalizedPoint2D[]): NormalizedQuad2D {
  if (pts.length !== 4) {
    return [
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
    ];
  }

  const clamped = pts.map((p) => ({ x: clamp01(p.x), y: clamp01(p.y) }));
  const cx = (clamped[0]!.x + clamped[1]!.x + clamped[2]!.x + clamped[3]!.x) * 0.25;
  const cy = (clamped[0]!.y + clamped[1]!.y + clamped[2]!.y + clamped[3]!.y) * 0.25;

  const sorted = [...clamped].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  );

  const minX = Math.min(...sorted.map((p) => p.x));
  const maxX = Math.max(...sorted.map((p) => p.x));
  const minY = Math.min(...sorted.map((p) => p.y));
  const maxY = Math.max(...sorted.map((p) => p.y));
  const spanX = Math.max(1e-4, maxX - minX);
  const spanY = Math.max(1e-4, maxY - minY);

  let tlIdx = 0;
  let bestScore = Infinity;
  for (let i = 0; i < 4; i++) {
    const p = sorted[i]!;
    const score = (p.x - minX) / spanX + (p.y - minY) / spanY;
    if (score < bestScore) {
      bestScore = score;
      tlIdx = i;
    }
  }

  return [
    sorted[tlIdx % 4]!,
    sorted[(tlIdx + 1) % 4]!,
    sorted[(tlIdx + 2) % 4]!,
    sorted[(tlIdx + 3) % 4]!,
  ];
}

export function quadFromGeminiQuad2D(raw: unknown): NormalizedQuad2D | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return undefined;
  const parsed: NormalizedPoint2D[] = [];

  for (const pt of raw) {
    if (Array.isArray(pt) && pt.length >= 2) {
      const y = Number(pt[0]);
      const x = Number(pt[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
      parsed.push({ x: clamp01(x / 1000), y: clamp01(y / 1000) });
    } else if (pt && typeof pt === 'object') {
      const rec = pt as { x?: unknown; y?: unknown };
      const x = Number(rec.x);
      const y = Number(rec.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
      parsed.push({
        x: clamp01(x > 1.01 ? x / 1000 : x),
        y: clamp01(y > 1.01 ? y / 1000 : y),
      });
    } else {
      return undefined;
    }
  }

  return orderQuadCornersTLTRBRBL(parsed);
}

export function isFullImageQuad(quad: NormalizedQuad2D, eps = 0.015): boolean {
  const [tl, tr, br, bl] = quad;
  return (
    tl.x <= eps &&
    tl.y <= eps &&
    tr.x >= 1 - eps &&
    tr.y <= eps &&
    br.x >= 1 - eps &&
    br.y >= 1 - eps &&
    bl.x <= eps &&
    bl.y >= 1 - eps
  );
}

/**
 * Exact Heckbert 3x3 projective homography mapping the unit square
 * (0,0)->TL, (1,0)->TR, (1,1)->BR, (0,1)->BL into normalized image coordinates.
 */
export function solveUnitSquareToQuadHomography(quad: NormalizedQuad2D): HomographyMatrix {
  const [p0, p1, p2, p3] = quad;
  const x0 = p0.x;
  const y0 = p0.y;
  const x1 = p1.x;
  const y1 = p1.y;
  const x2 = p2.x;
  const y2 = p2.y;
  const x3 = p3.x;
  const y3 = p3.y;

  const dx1 = x1 - x2;
  const dy1 = y1 - y2;
  const dx2 = x3 - x2;
  const dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;

  if (Math.abs(sx) < 1e-10 && Math.abs(sy) < 1e-10) {
    return {
      a: x1 - x0,
      b: x2 - x1,
      c: x0,
      d: y1 - y0,
      e: y2 - y1,
      f: y0,
      g: 0,
      h: 0,
    };
  }

  const denom = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(denom) <= 1e-12) {
    return {
      a: x1 - x0,
      b: x3 - x0,
      c: x0,
      d: y1 - y0,
      e: y3 - y0,
      f: y0,
      g: 0,
      h: 0,
    };
  }

  const g = (sx * dy2 - sy * dx2) / denom;
  const h = (dx1 * sy - dy1 * sx) / denom;

  return {
    a: x1 - x0 + g * x1,
    b: x3 - x0 + h * x3,
    c: x0,
    d: y1 - y0 + g * y1,
    e: y3 - y0 + h * y3,
    f: y0,
    g,
    h,
  };
}

export function applyUnitSquareToQuadHomography(
  m: HomographyMatrix,
  u: number,
  v: number,
): NormalizedPoint2D {
  const denom = m.g * u + m.h * v + 1;
  if (Math.abs(denom) < 1e-9) {
    return { x: clamp01(m.c), y: clamp01(m.f) };
  }
  return {
    x: (m.a * u + m.b * v + m.c) / denom,
    y: (m.d * u + m.e * v + m.f) / denom,
  };
}
