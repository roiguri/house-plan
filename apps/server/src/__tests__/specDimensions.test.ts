import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CatalogItemSchema,
  EnhanceCatalogItemProposalSchema,
  VisionItemProposalSchema,
} from '@house-plan/shared';
import { buildServer, type AppInstance } from '../app.js';
import { openDatabase } from '../db/database.js';
import { extractFurnitureFromPhoto } from '../ai/providers.js';
import { lookupProductSpecs, resolveDimensions } from '../ai/specLookup.js';

describe('resolveDimensions', () => {
  it('applies per-axis precedence: measured > spec > estimated', () => {
    const res = resolveDimensions(
      { widthMm: 640 },
      { widthMm: 680, depthMm: 680, heightMm: 880 },
    );

    expect(res.knownDimensions).toEqual({
      widthMm: 640,
      depthMm: 680,
      heightMm: 880,
    });
    expect(res.dimensionSource).toEqual({
      widthMm: 'measured',
      depthMm: 'spec',
      heightMm: 'spec',
    });
    // 640 vs 680 is 5.88% > 5% => mismatch warning
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toContain('64 cm');
    expect(res.warnings[0]).toContain('68 cm');
  });

  it('does not warn when measured and spec are within 5%', () => {
    const res = resolveDimensions(
      { widthMm: 670 },
      { widthMm: 680, depthMm: 680 },
    );
    expect(res.knownDimensions).toEqual({ widthMm: 670, depthMm: 680 });
    expect(res.dimensionSource).toEqual({
      widthMm: 'measured',
      depthMm: 'spec',
      heightMm: 'estimated',
    });
    expect(res.warnings).toEqual([]);
  });

  it('marks all axes estimated for empty inputs', () => {
    const res = resolveDimensions(undefined, undefined);
    expect(res.knownDimensions).toEqual({});
    expect(res.dimensionSource).toEqual({
      widthMm: 'estimated',
      depthMm: 'estimated',
      heightMm: 'estimated',
    });
    expect(res.warnings).toEqual([]);
  });
});

describe('lookupProductSpecs', () => {
  let prevMockEnv: string | undefined;

  beforeEach(() => {
    prevMockEnv = process.env.HOUSE_PLAN_AI_MOCK;
    process.env.HOUSE_PLAN_AI_MOCK = '1';
  });

  afterEach(() => {
    if (prevMockEnv === undefined) {
      delete process.env.HOUSE_PLAN_AI_MOCK;
    } else {
      process.env.HOUSE_PLAN_AI_MOCK = prevMockEnv;
    }
  });

  it('returns mock dims + https sources for IKEA ÖRFJÄLL and caches in SQLite spec_cache', async () => {
    const db = openDatabase(':memory:');
    try {
      const first = await lookupProductSpecs({
        brand: 'IKEA',
        model: 'ÖRFJÄLL swivel chair',
        db,
      });
      expect(first).not.toBeNull();
      expect(first!.dims).toEqual({ widthMm: 680, depthMm: 680, heightMm: 880 });
      expect(first!.sources[0]).toContain('https://www.ikea.com/');

      // Verify cached in SQLite
      const cachedRow = db
        .prepare('SELECT cache_key, result_json FROM spec_cache')
        .get() as { cache_key: string; result_json: string } | undefined;
      expect(cachedRow).toBeDefined();
      expect(cachedRow!.cache_key).toContain('ikea|orfjall swivel chair|');

      // Second call hits cache even with a throwing callSearch
      const second = await lookupProductSpecs({
        brand: '  IKEA ',
        model: 'Orfjall  Swivel Chair',
        db,
        callSearch: async () => {
          throw new Error('should not be called when cached');
        },
      });
      expect(second).toEqual(first);
    } finally {
      db.close();
    }
  });

  it('parses fenced JSON + grounding URLs, filters non-https, and returns null on failure/timeout', async () => {
    const found = await lookupProductSpecs({
      brand: 'Hay',
      model: 'About A Chair AAC 22',
      callSearch: async () => ({
        text: 'Here are the official specs:\n```json\n{"widthMm": 590, "depthMm": 520, "heightMm": 790, "sources": ["http://insecure.example.com", "https://hay.dk/aac22"]}\n```',
        groundingUrls: ['https://hay.dk/products/aac22'],
      }),
    });
    expect(found).not.toBeNull();
    expect(found!.dims).toEqual({ widthMm: 590, depthMm: 520, heightMm: 790 });
    expect(found!.sources).toEqual([
      'https://hay.dk/products/aac22',
      'https://hay.dk/aac22',
    ]);

    const failed = await lookupProductSpecs({
      brand: 'Unknown',
      model: 'Widget',
      callSearch: async () => {
        throw new Error('network down');
      },
    });
    expect(failed).toBeNull();

    const timedOut = await lookupProductSpecs({
      brand: 'Slow',
      model: 'Chair',
      timeoutMs: 25,
      callSearch: async () =>
        new Promise((resolve) => setTimeout(() => resolve({ text: '{}' }), 200)),
    });
    expect(timedOut).toBeNull();
  });
});

describe('known width + estimated height repair flow', () => {
  it('enforces known width via repair turn while leaving estimated height free', async () => {
    let calls = 0;
    const baseItem = {
      name: 'Oak Side Table',
      category: 'tables',
      recommendedMode: 'compound',
      recipe: 'coffee_table',
      mountType: 'floor',
      widthMm: 700,
      depthMm: 500,
      heightMm: 540,
      defaultElevationMm: 0,
      primaryColor: '#C7A27C',
      accentColor: '#9E7954',
      currency: 'EUR',
      clearanceZones: {},
      confidencePct: 90,
      dimensionAnchorsFound: 1,
      reasoning: 'Extracted side table.',
    };

    const proposal = await extractFurnitureFromPhoto({
      selectedLabel: 'Oak Side Table',
      preferredMode: 'shape_3d',
      knownDimensions: { widthMm: 600 },
      callJson: async () => {
        calls++;
        const w = calls === 1 ? 700 : 600; // Attempt 1 off by >3%, attempt 2 matches 600
        return {
          ...baseItem,
          widthMm: w,
          heightMm: 540, // Free (estimated)
          parts: [
            {
              label: 'Top',
              shape: 'rounded_box',
              size: { w, h: 30, d: 500 },
              at: { x: 0, y: 525, z: 0 },
              color: '#C7A27C',
            },
            {
              label: 'Leg',
              shape: 'tapered_cylinder',
              size: { w: 40, h: 510, d: 40 },
              at: { x: w / 2 - 40, y: 255, z: 210 },
              color: '#9E7954',
              mirror: ['x', 'z'],
            },
          ],
        };
      },
    });

    expect(calls).toBe(2);
    expect(proposal.widthMm).toBe(600);
    expect(proposal.heightMm).toBe(540);
    expect(proposal.dimensionSource).toEqual({
      widthMm: 'measured',
      depthMm: 'estimated',
      heightMm: 'estimated',
    });
    expect(proposal.warnings).toBeUndefined();
  });

  it('continues on photo estimate with a note when spec lookup fails', async () => {
    const proposal = await extractFurnitureFromPhoto({
      selectedLabel: 'Mystery Chair',
      preferredMode: 'shape_3d',
      brand: 'UnknownBrand',
      model: 'NoSuchModel 999',
      lookupSpecs: true,
      callSearch: async () => {
        throw new Error('offline');
      },
      callJson: async () => ({
        name: 'Mystery Chair',
        category: 'seating',
        recommendedMode: 'compound',
        recipe: 'chair',
        mountType: 'floor',
        widthMm: 500,
        depthMm: 500,
        heightMm: 800,
        defaultElevationMm: 0,
        primaryColor: '#D8D3CA',
        accentColor: '#9E7954',
        currency: 'EUR',
        clearanceZones: {},
        parts: [
          {
            label: 'Seat',
            shape: 'rounded_box',
            size: { w: 500, h: 40, d: 500 },
            at: { x: 0, y: 450, z: 0 },
            color: '#D8D3CA',
          },
          {
            label: 'Leg',
            shape: 'cylinder',
            size: { w: 36, h: 430, d: 36 },
            at: { x: 210, y: 215, z: 210 },
            color: '#9E7954',
            mirror: ['x', 'z'],
          },
        ],
        confidencePct: 85,
        dimensionAnchorsFound: 0,
        reasoning: 'Estimated from photo.',
      }),
    });

    expect(proposal.dimensionSource).toEqual({
      widthMm: 'estimated',
      depthMm: 'estimated',
      heightMm: 'estimated',
    });
    expect(proposal.warnings?.some((w) => w.includes('Spec lookup'))).toBe(true);
    expect(proposal.compoundParts.length).toBeGreaterThan(0);
  });
});

describe('API routes & catalog provenance persistence', () => {
  let tmpDir: string;
  let instance: AppInstance;
  let prevMockEnv: string | undefined;

  beforeEach(async () => {
    prevMockEnv = process.env.HOUSE_PLAN_AI_MOCK;
    process.env.HOUSE_PLAN_AI_MOCK = '1';
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'house-plan-spec-'));
    instance = await buildServer({
      dbPath: path.join(tmpDir, 'db', 'test.sqlite'),
      assetsDir: path.join(tmpDir, 'assets'),
    });
  });

  afterEach(async () => {
    await instance.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevMockEnv === undefined) {
      delete process.env.HOUSE_PLAN_AI_MOCK;
    } else {
      process.env.HOUSE_PLAN_AI_MOCK = prevMockEnv;
    }
  });

  it('validates and passes real dimensions & spec lookup through /api/ai/vision-item', async () => {
    // Reject non-integer mm
    const badRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/vision-item',
      payload: {
        selectedLabel: 'Chair',
        knownDimensions: { widthMm: 64.5 },
      },
    });
    expect(badRes.statusCode).toBe(400);

    // 1. IKEA ÖRFJÄLL spec lookup -> all axes spec with ikea.com link
    const specRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/vision-item',
      payload: {
        selectedLabel: 'Swivel chair',
        brand: 'IKEA',
        model: 'ÖRFJÄLL swivel chair',
      },
    });
    expect(specRes.statusCode).toBe(200);
    const specProp = VisionItemProposalSchema.parse(specRes.json());
    expect(specProp.widthMm).toBe(680);
    expect(specProp.depthMm).toBe(680);
    expect(specProp.heightMm).toBe(880);
    expect(specProp.dimensionSource).toEqual({
      widthMm: 'spec',
      depthMm: 'spec',
      heightMm: 'spec',
    });
    expect(specProp.specSources?.[0]).toContain('ikea.com');
    expect(specProp.brand).toBe('IKEA');

    // 2. Measured width 64 cm overrides spec 68 cm with mismatch warning
    const mixedRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/vision-item',
      payload: {
        selectedLabel: 'Swivel chair',
        brand: 'IKEA',
        model: 'ÖRFJÄLL swivel chair',
        knownDimensions: { widthMm: 640 },
      },
    });
    expect(mixedRes.statusCode).toBe(200);
    const mixedProp = VisionItemProposalSchema.parse(mixedRes.json());
    expect(mixedProp.widthMm).toBe(640);
    expect(mixedProp.depthMm).toBe(680);
    expect(mixedProp.heightMm).toBe(880);
    expect(mixedProp.dimensionSource).toEqual({
      widthMm: 'measured',
      depthMm: 'spec',
      heightMm: 'spec',
    });
    expect(mixedProp.warnings?.some((w) => w.includes('64 cm') && w.includes('68 cm'))).toBe(true);

    // 3. No brand, no measurements -> all axes estimated
    const estRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/vision-item',
      payload: {
        selectedLabel: 'Lounge Chair',
        preferredMode: 'shape_3d',
      },
    });
    expect(estRes.statusCode).toBe(200);
    const estProp = VisionItemProposalSchema.parse(estRes.json());
    expect(estProp.dimensionSource).toEqual({
      widthMm: 'estimated',
      depthMm: 'estimated',
      heightMm: 'estimated',
    });
  });

  it('overrides keepDimensions per axis in /api/ai/enhance-catalog-item and persists provenance on /api/catalog', async () => {
    const createRes = await instance.app.inject({
      method: 'POST',
      url: '/api/catalog',
      payload: {
        name: 'IKEA ÖRFJÄLL Chair',
        category: 'seating',
        recipe: 'chair',
        widthMm: 680,
        depthMm: 680,
        heightMm: 880,
        dimensionSource: { widthMm: 'spec', depthMm: 'spec', heightMm: 'spec' },
        specSources: ['https://www.ikea.com/us/en/p/oerfjaell-swivel-chair-white-vissle-black-s79303071/'],
        brand: 'IKEA',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = CatalogItemSchema.parse(createRes.json());
    expect(created.dimensionSource).toEqual({
      widthMm: 'spec',
      depthMm: 'spec',
      heightMm: 'spec',
    });
    expect(created.specSources).toHaveLength(1);

    // Enhance with measured width override while keepDimensions = true
    const enhRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/enhance-catalog-item',
      payload: {
        catalogItemId: created.id,
        prompt: 'Darker fabric',
        keepDimensions: true,
        knownDimensions: { widthMm: 640 },
      },
    });
    expect(enhRes.statusCode).toBe(200);
    const enhProp = EnhanceCatalogItemProposalSchema.parse(enhRes.json());
    expect(enhProp.widthMm).toBe(640);
    expect(enhProp.depthMm).toBe(680);
    expect(enhProp.heightMm).toBe(880);
    expect(enhProp.dimensionSource).toEqual({
      widthMm: 'measured',
      depthMm: 'spec',
      heightMm: 'spec',
    });

    // Updating width by hand persists 'measured' provenance
    const putRes = await instance.app.inject({
      method: 'PUT',
      url: `/api/catalog/${created.id}`,
      payload: {
        widthMm: 640,
        dimensionSource: { widthMm: 'measured', depthMm: 'spec', heightMm: 'spec' },
      },
    });
    expect(putRes.statusCode).toBe(200);
    const updated = CatalogItemSchema.parse(putRes.json());
    expect(updated.widthMm).toBe(640);
    expect(updated.dimensionSource).toEqual({
      widthMm: 'measured',
      depthMm: 'spec',
      heightMm: 'spec',
    });
  });
});
