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
import {
  callGeminiGoogleSearchText,
  lookupProductSpecs,
  resolveDimensions,
  verifySourceLinks,
} from '../ai/specLookup.js';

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
      expect(first.status).toBe('found');
      if (first.status !== 'found') throw new Error('expected found');
      expect(first.result.dims).toEqual({ widthMm: 680, depthMm: 680, heightMm: 880 });
      expect(first.result.sources[0]).toContain('https://www.ikea.com/');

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

  it('orders sources (productUrl -> JSON -> non-redirect grounding), drops Google redirects, caps at 5', async () => {
    const found = await lookupProductSpecs({
      brand: 'Hay',
      model: 'About A Chair AAC 22',
      productUrl: 'https://hay.dk/aac22-user',
      callSearch: async () => ({
        text: 'Specs:\n```json\n{"widthMm": 590, "depthMm": 520, "heightMm": 790, "sources": ["http://insecure.example.com", "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", "https://hay.dk/json-1", "https://hay.dk/json-2", "https://hay.dk/json-3"]}\n```',
        groundingUrls: [
          'https://vertexaisearch.cloud.google.com/grounding-api-redirect/xyz',
          'https://retailer.example.com/aac22',
          'https://extra.example.com/overflow',
        ],
      }),
    });
    expect(found.status).toBe('found');
    if (found.status !== 'found') throw new Error('expected found');
    expect(found.result.dims).toEqual({ widthMm: 590, depthMm: 520, heightMm: 790 });
    expect(found.result.sources).toEqual([
      'https://hay.dk/aac22-user',
      'https://hay.dk/json-1',
      'https://hay.dk/json-2',
      'https://hay.dk/json-3',
      'https://retailer.example.com/aac22',
    ]);

    // When only redirect URLs exist, keep dims and return empty sources
    const redirectOnly = await lookupProductSpecs({
      brand: 'IKEA',
      model: 'Redirect Test',
      callSearch: async () => ({
        text: '```json\n{"widthMm": 680, "depthMm": 680, "heightMm": 875, "sources": []}\n```',
        groundingUrls: [
          'https://vertexaisearch.cloud.google.com/grounding-api-redirect/only-redirect',
        ],
      }),
    });
    expect(redirectOnly.status).toBe('found');
    if (redirectOnly.status !== 'found') throw new Error('expected found');
    expect(redirectOnly.result.dims).toEqual({ widthMm: 680, depthMm: 680, heightMm: 875 });
    expect(redirectOnly.result.sources).toEqual([]);
  });

  it('distinguishes not_found (all nulls) vs failed (error or timeout)', async () => {
    const notFound = await lookupProductSpecs({
      brand: 'Acme',
      model: 'Ghost Chair',
      callSearch: async () => ({
        text: '```json\n{"widthMm": null, "depthMm": null, "heightMm": null, "sources": [], "note": null}\n```',
      }),
    });
    expect(notFound).toEqual({ status: 'not_found' });

    const failed = await lookupProductSpecs({
      brand: 'Unknown',
      model: 'Widget',
      callSearch: async () => {
        throw new Error('HTTP 503: service unavailable');
      },
    });
    expect(failed).toEqual({ status: 'failed', reason: 'HTTP 503' });

    const timedOut = await lookupProductSpecs({
      brand: 'Slow',
      model: 'Chair',
      timeoutMs: 50,
      callSearch: async () => new Promise(() => {}),
    });
    expect(timedOut).toEqual({ status: 'failed', reason: 'timeout' });
  });

  it('sends thinkingConfig.thinkingLevel=low by default, respects env override, and retries once on thinking 400', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    const prevThinking = process.env.GEMINI_SPEC_THINKING_LEVEL;
    process.env.GEMINI_API_KEY = 'test-key';
    delete process.env.GEMINI_SPEC_THINKING_LEVEL;

    try {
      const seenBodies: Array<Record<string, unknown>> = [];
      const mockFetch = (async (_url: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        seenBodies.push(body);
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"widthMm":680}' }] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof fetch;

      await callGeminiGoogleSearchText('test prompt', 5000, mockFetch);
      expect(
        (seenBodies[0]?.generationConfig as { thinkingConfig?: { thinkingLevel?: string } })
          ?.thinkingConfig?.thinkingLevel,
      ).toBe('low');

      // Env override -> medium
      process.env.GEMINI_SPEC_THINKING_LEVEL = 'medium';
      await callGeminiGoogleSearchText('test prompt', 5000, mockFetch);
      expect(
        (seenBodies[1]?.generationConfig as { thinkingConfig?: { thinkingLevel?: string } })
          ?.thinkingConfig?.thinkingLevel,
      ).toBe('medium');

      // HTTP 400 mentioning thinking -> retry once without thinkingConfig
      const retryBodies: Array<Record<string, unknown>> = [];
      let attempt = 0;
      const retryFetch = (async (_url: unknown, init?: RequestInit) => {
        attempt++;
        retryBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
        if (attempt === 1) {
          return new Response('Invalid argument: thinkingConfig is not supported on this model', {
            status: 400,
          });
        }
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"widthMm":680}' }] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof fetch;

      const out = await callGeminiGoogleSearchText('test prompt', 5000, retryFetch);
      expect(attempt).toBe(2);
      expect(out.text).toBe('{"widthMm":680}');
      expect(
        (retryBodies[0]?.generationConfig as Record<string, unknown>)?.thinkingConfig,
      ).toBeDefined();
      expect(
        (retryBodies[1]?.generationConfig as Record<string, unknown>)?.thinkingConfig,
      ).toBeUndefined();
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
      if (prevThinking === undefined) delete process.env.GEMINI_SPEC_THINKING_LEVEL;
      else process.env.GEMINI_SPEC_THINKING_LEVEL = prevThinking;
    }
  });

  it('verifies source links (200 + model name kept with final URL; 404/no-model/timeout dropped; private/http never fetched)', async () => {
    const fetchedUrls: string[] = [];
    const mockLinkFetch = (async (url: unknown) => {
      const u = String(url);
      fetchedUrls.push(u);
      if (u.includes('good-redirect')) {
        const res = new Response('<html><body>IKEA Orfjall Swivel Chair 68x68 cm</body></html>', {
          status: 200,
        });
        Object.defineProperty(res, 'url', {
          value: 'https://www.ikea.com/us/en/p/orfjall-swivel-chair-final/',
        });
        return res;
      }
      if (u.includes('brand-only')) {
        return new Response('<html><body>IKEA generic furniture catalog page</body></html>', {
          status: 200,
        });
      }
      if (u.includes('missing-404')) {
        return new Response('Not found', { status: 404 });
      }
      if (u.includes('slow-timeout')) {
        return new Promise<Response>(() => {});
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const kept = await verifySourceLinks(
      [
        'https://www.ikea.com/good-redirect',
        'https://www.ikea.com/brand-only',
        'https://www.ikea.com/missing-404',
        'https://www.ikea.com/slow-timeout',
        'http://www.ikea.com/insecure-http',
        'https://192.168.7.100/admin',
        'https://127.0.0.1:3001/api/health',
        'https://100.82.100.71/secret',
        'https://apps-host.tail86864a.ts.net/api',
      ],
      {
        brand: 'IKEA',
        model: 'ÖRFJÄLL swivel chair',
        fetchImpl: mockLinkFetch,
        skipDnsCheck: true,
        timeoutMs: 50,
      },
    );

    expect(kept).toEqual(['https://www.ikea.com/us/en/p/orfjall-swivel-chair-final/']);
    // Private IPs, Tailscale hosts, and http:// must NEVER be fetched
    expect(fetchedUrls.some((u) => u.includes('192.168.'))).toBe(false);
    expect(fetchedUrls.some((u) => u.includes('127.0.0.1'))).toBe(false);
    expect(fetchedUrls.some((u) => u.includes('100.82.'))).toBe(false);
    expect(fetchedUrls.some((u) => u.includes('.ts.net'))).toBe(false);
    expect(fetchedUrls.some((u) => u.startsWith('http://'))).toBe(false);

    // When all links fail verification, keep dims, leave sources empty, and add unconfirmed note
    const allDropped = await lookupProductSpecs({
      brand: 'IKEA',
      model: 'ÖRFJÄLL swivel chair',
      callSearch: async () => ({
        text: '```json\n{"widthMm": 680, "depthMm": 680, "heightMm": 875, "sources": ["https://www.ikea.com/missing-404"]}\n```',
      }),
      linkFetchImpl: mockLinkFetch,
      skipDnsCheck: true,
    });
    expect(allDropped.status).toBe('found');
    if (allDropped.status !== 'found') throw new Error('expected found');
    expect(allDropped.result.dims).toEqual({ widthMm: 680, depthMm: 680, heightMm: 875 });
    expect(allDropped.result.sources).toEqual([]);
    expect(allDropped.result.note).toContain(
      'Published size from model knowledge; no source page confirmed.',
    );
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

  it('snaps within-3% built dimensions to the resolved measured/spec target (Option A)', async () => {
    const proposal = await extractFurnitureFromPhoto({
      selectedLabel: 'Swivel Chair',
      preferredMode: 'shape_3d',
      knownDimensions: { widthMm: 640 },
      callJson: async () => ({
        name: 'Swivel Chair',
        category: 'seating',
        recommendedMode: 'compound',
        recipe: 'chair',
        mountType: 'floor',
        widthMm: 624,
        depthMm: 600,
        heightMm: 880,
        defaultElevationMm: 0,
        primaryColor: '#3E4147',
        accentColor: '#8A8D93',
        currency: 'EUR',
        clearanceZones: {},
        parts: [
          {
            label: 'Base',
            shape: 'box',
            size: { w: 624, h: 880, d: 600 }, // 624 vs 640 = 2.5% <= 3%
            at: { x: 0, y: 440, z: 0 },
            color: '#3E4147',
          },
        ],
        confidencePct: 90,
        dimensionAnchorsFound: 1,
        reasoning: 'Extracted chair.',
      }),
    });

    expect(proposal.widthMm).toBe(640);
    expect(proposal.dimensionSource?.widthMm).toBe('measured');
    expect(proposal.warnings).toBeUndefined();
  });

  it('scales >3%..15% axis drift to target (dropping warning) and downgrades >15% drift to estimated (keeping warning)', async () => {
    const proposal = await extractFurnitureFromPhoto({
      selectedLabel: 'Swivel Chair',
      preferredMode: 'shape_3d',
      // width 640 (built 640 => 0%), depth 680 (built 601 => 11.6% <= 15% => scale to 680),
      // height 875 (built 700 => 20% > 15% => keep 700, downgrade to estimated + keep warning)
      knownDimensions: { widthMm: 640, depthMm: 680, heightMm: 875 },
      callJson: async () => ({
        name: 'Swivel Chair',
        category: 'seating',
        recommendedMode: 'compound',
        recipe: 'chair',
        mountType: 'floor',
        widthMm: 640,
        depthMm: 601,
        heightMm: 700,
        defaultElevationMm: 0,
        primaryColor: '#3E4147',
        accentColor: '#8A8D93',
        currency: 'EUR',
        clearanceZones: {},
        parts: [
          {
            label: 'Body',
            shape: 'box',
            size: { w: 640, h: 700, d: 601 },
            at: { x: 0, y: 350, z: 0 },
            color: '#3E4147',
          },
        ],
        confidencePct: 90,
        dimensionAnchorsFound: 2,
        reasoning: 'Extracted chair.',
      }),
    });

    expect(proposal.widthMm).toBe(640);
    expect(proposal.depthMm).toBe(680); // scaled (11.6% <= 15%)
    expect(proposal.heightMm).toBe(700); // kept built (20% > 15%)
    expect(proposal.dimensionSource).toEqual({
      widthMm: 'measured',
      depthMm: 'measured',
      heightMm: 'estimated',
    });
    // Depth warning dropped, height warning kept
    expect(proposal.warnings?.some((w) => w.includes('deep'))).toBe(false);
    expect(proposal.warnings?.some((w) => w.includes('700 mm tall') && w.includes('875 mm'))).toBe(
      true,
    );
  });

  it('continues on photo estimate with distinct failed vs not_found warnings', async () => {
    const chairJson = {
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
    };

    const timedOutProp = await extractFurnitureFromPhoto({
      selectedLabel: 'Mystery Chair',
      preferredMode: 'shape_3d',
      brand: 'UnknownBrand',
      model: 'NoSuchModel 999',
      lookupSpecs: true,
      lookupTimeoutMs: 50,
      callSearch: async () => new Promise(() => {}),
      callJson: async () => chairJson,
    });

    expect(timedOutProp.dimensionSource).toEqual({
      widthMm: 'estimated',
      depthMm: 'estimated',
      heightMm: 'estimated',
    });
    expect(timedOutProp.warnings).toContain(
      'Spec lookup failed (timeout); using the photo estimate.',
    );

    const notFoundProp = await extractFurnitureFromPhoto({
      selectedLabel: 'Mystery Chair',
      preferredMode: 'shape_3d',
      brand: 'IKEA',
      model: 'Nonexistent Model',
      lookupSpecs: true,
      callSearch: async () => ({
        text: '```json\n{"widthMm": null, "depthMm": null, "heightMm": null, "sources": []}\n```',
      }),
      callJson: async () => chairJson,
    });

    expect(notFoundProp.warnings).toContain(
      'No published dimensions found for IKEA Nonexistent Model; using the photo estimate.',
    );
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
