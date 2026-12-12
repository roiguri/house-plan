import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CatalogItemSchema,
  EnhanceCatalogItemProposalSchema,
  STARTER_CATALOG_ITEMS,
  VisionItemProposalSchema,
  type CatalogItem,
} from '@house-plan/shared';
import { buildServer, type AppInstance } from '../app.js';
import { openDatabase } from '../db/database.js';
import { enhanceCatalogItemWithAi, extractFurnitureFromPhoto } from '../ai/providers.js';
import {
  callGeminiGoogleSearchText,
  lookupProductSpecs,
  normalizeSpecCacheKey,
  resolveDimensions,
  verifySourceLinks,
  type DnsLookupAllFn,
  type LinkRequestFn,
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

  it('verifies source links safely: blocks private/mixed DNS, blocks 302->private, follows <=3 public redirects, rejects 4 redirects', async () => {
    // Real local listener to prove private/redirected requests record 0 hits
    let localHits = 0;
    const localServer = http.createServer((_req, res) => {
      localHits++;
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('IKEA Orfjall secret local page');
    });
    await new Promise<void>((resolve) => localServer.listen(0, '127.0.0.1', resolve));
    const addr = localServer.address();
    const localPort = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const dnsMap: Record<string, Array<{ address: string; family: number }>> = {
        'www.ikea.com': [{ address: '93.184.216.34', family: 4 }],
        'public.example.com': [{ address: '93.184.216.34', family: 4 }],
        'rebind-loopback.example.com': [{ address: '127.0.0.1', family: 4 }],
        'rebind-10.example.com': [{ address: '10.0.0.5', family: 4 }],
        'rebind-192.example.com': [{ address: '192.168.1.10', family: 4 }],
        'rebind-v6-loopback.example.com': [{ address: '::1', family: 6 }],
        'rebind-v6-ula.example.com': [{ address: 'fd00::1', family: 6 }],
        'mixed-dns.example.com': [
          { address: '93.184.216.34', family: 4 },
          { address: '10.0.0.5', family: 4 },
        ],
      };
      const fakeDns: DnsLookupAllFn = async (host) => dnsMap[host] ?? [];

      const requestedUrls: string[] = [];
      const mockReq: LinkRequestFn = async ({ url }) => {
        const href = url.href;
        requestedUrls.push(href);
        if (href === 'https://public.example.com/to-private') {
          return {
            statusCode: 302,
            location: `http://127.0.0.1:${localPort}/secret`,
            body: '',
          };
        }
        if (href === 'https://public.example.com/to-good') {
          return {
            statusCode: 302,
            location: 'https://www.ikea.com/us/en/p/orfjall-swivel-chair-final/',
            body: '',
          };
        }
        if (href === 'https://www.ikea.com/us/en/p/orfjall-swivel-chair-final/') {
          return {
            statusCode: 200,
            body: '<html><body>IKEA Orfjall Swivel Chair 68x68 cm</body></html>',
          };
        }
        if (href === 'https://public.example.com/hop-1') {
          return { statusCode: 302, location: 'https://public.example.com/hop-2', body: '' };
        }
        if (href === 'https://public.example.com/hop-2') {
          return { statusCode: 302, location: 'https://public.example.com/hop-3', body: '' };
        }
        if (href === 'https://public.example.com/hop-3') {
          return { statusCode: 302, location: 'https://public.example.com/hop-4', body: '' };
        }
        if (href === 'https://public.example.com/hop-4') {
          return { statusCode: 302, location: 'https://public.example.com/hop-5', body: '' };
        }
        if (href === 'https://www.ikea.com/brand-only') {
          return { statusCode: 200, body: '<html><body>IKEA generic catalog</body></html>' };
        }
        if (href === 'https://www.ikea.com/missing-404') {
          return { statusCode: 404, body: 'Not found' };
        }
        if (href === 'https://www.ikea.com/slow-timeout') {
          return new Promise(() => {});
        }
        return { statusCode: 404, body: '' };
      };

      // 1. Private & mixed DNS addresses are rejected before connecting (0 requests)
      const privateBlocked = await verifySourceLinks(
        [
          `https://rebind-loopback.example.com:${localPort}/a`,
          'https://rebind-10.example.com/b',
          'https://rebind-192.example.com/c',
          'https://rebind-v6-loopback.example.com/d',
          'https://rebind-v6-ula.example.com/e',
        ],
        {
          brand: 'IKEA',
          model: 'ÖRFJÄLL swivel chair',
          dnsLookupAll: fakeDns,
          requestImpl: mockReq,
          timeoutMs: 200,
        },
      );
      expect(privateBlocked).toEqual([]);
      expect(requestedUrls).toEqual([]);
      expect(localHits).toBe(0);

      // Mixed DNS (public + private) is also rejected before connecting
      const mixedBlocked = await verifySourceLinks(['https://mixed-dns.example.com/item'], {
        brand: 'IKEA',
        model: 'ÖRFJÄLL swivel chair',
        dnsLookupAll: fakeDns,
        requestImpl: mockReq,
        timeoutMs: 200,
      });
      expect(mixedBlocked).toEqual([]);
      expect(requestedUrls).toEqual([]);

      // 2. 302 -> http://127.0.0.1:<port>/ is rejected before connecting; 302 -> https:// public is followed; 4 redirects rejected
      const kept = await verifySourceLinks(
        [
          'https://public.example.com/to-private',
          'https://public.example.com/to-good',
          'https://public.example.com/hop-1',
          'https://www.ikea.com/brand-only',
          'https://www.ikea.com/slow-timeout',
        ],
        {
          brand: 'IKEA',
          model: 'ÖRFJÄLL swivel chair',
          dnsLookupAll: fakeDns,
          requestImpl: mockReq,
          timeoutMs: 80,
        },
      );
      expect(kept).toEqual(['https://www.ikea.com/us/en/p/orfjall-swivel-chair-final/']);
      expect(localHits).toBe(0);
      expect(requestedUrls.some((u) => u.includes('127.0.0.1'))).toBe(false);

      // 3. When all links fail verification, keep dims, leave sources empty, and add unconfirmed note
      const allDropped = await lookupProductSpecs({
        brand: 'IKEA',
        model: 'ÖRFJÄLL swivel chair',
        callSearch: async () => ({
          text: '```json\n{"widthMm": 680, "depthMm": 680, "heightMm": 875, "sources": ["https://www.ikea.com/missing-404"]}\n```',
        }),
        linkDnsLookup: fakeDns,
        linkRequestImpl: mockReq,
      });
      expect(allDropped.status).toBe('found');
      if (allDropped.status !== 'found') throw new Error('expected found');
      expect(allDropped.result.dims).toEqual({ widthMm: 680, depthMm: 680, heightMm: 875 });
      expect(allDropped.result.sources).toEqual([]);
      expect(allDropped.result.note).toContain(
        'Published size from model knowledge; no source page confirmed.',
      );
    } finally {
      await new Promise<void>((resolve) => localServer.close(() => resolve()));
    }
  });

  it('expires unconfirmed spec_cache entries after 1 day while keeping confirmed entries for 30 days', async () => {
    const db = openDatabase(':memory:');
    try {
      const unconfirmedKey = normalizeSpecCacheKey({ brand: 'IKEA', model: 'Unconfirmed Chair' });
      const confirmedKey = normalizeSpecCacheKey({ brand: 'IKEA', model: 'Confirmed Chair' });
      const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

      db.prepare(
        'INSERT INTO spec_cache (cache_key, result_json, created_at) VALUES (?, ?, ?)',
      ).run(
        unconfirmedKey,
        JSON.stringify({
          dims: { widthMm: 600, depthMm: 600, heightMm: 800 },
          sources: [],
          note: 'Published size from model knowledge; no source page confirmed.',
        }),
        twoDaysAgo,
      );
      db.prepare(
        'INSERT INTO spec_cache (cache_key, result_json, created_at) VALUES (?, ?, ?)',
      ).run(
        confirmedKey,
        JSON.stringify({
          dims: { widthMm: 680, depthMm: 680, heightMm: 880 },
          sources: ['https://www.ikea.com/us/en/p/confirmed-chair/'],
        }),
        twoDaysAgo,
      );

      // Unconfirmed entry older than 1 day -> cache miss (calls callSearch)
      let searchCalls = 0;
      const refreshed = await lookupProductSpecs({
        brand: 'IKEA',
        model: 'Unconfirmed Chair',
        db,
        callSearch: async () => {
          searchCalls++;
          return {
            text: '```json\n{"widthMm": 610, "depthMm": 610, "heightMm": 810, "sources": []}\n```',
          };
        },
      });
      expect(searchCalls).toBe(1);
      expect(refreshed.status).toBe('found');
      if (refreshed.status === 'found') {
        expect(refreshed.result.dims?.widthMm).toBe(610);
      }

      // Confirmed entry 2 days old (< 30 days) -> cache hit (0 search calls)
      const cachedHit = await lookupProductSpecs({
        brand: 'IKEA',
        model: 'Confirmed Chair',
        db,
        callSearch: async () => {
          throw new Error('should not call search on valid 30-day confirmed cache');
        },
      });
      expect(cachedHit.status).toBe('found');
      if (cachedHit.status === 'found') {
        expect(cachedHit.result.dims?.widthMm).toBe(680);
      }
    } finally {
      db.close();
    }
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

  it('never changes item size in enhanceCatalogItemWithAi when keepDimensions is true even if build is >15% off', async () => {
    const existingItem: CatalogItem = {
      ...STARTER_CATALOG_ITEMS[0]!,
      id: 'cat-keep-dims-test',
      name: 'Measured Sideboard',
      category: 'storage',
      recipe: 'sideboard',
      widthMm: 800,
      depthMm: 450,
      heightMm: 750,
      dimensionSource: { widthMm: 'measured', depthMm: 'measured', heightMm: 'spec' },
    };

    const proposal = await enhanceCatalogItemWithAi({
      item: existingItem,
      prompt: 'Add brass handles',
      keepDimensions: true,
      images: [],
      callJson: async () => ({
        name: 'Measured Sideboard (Enhanced)',
        renderMode: 'compound',
        recipe: 'sideboard',
        widthMm: 1000, // 25% off (> 15%)
        depthMm: 450,
        heightMm: 750,
        primaryColor: '#C7A27C',
        accentColor: '#C49E5A',
        materialSpec: 'Oak & Brass',
        parts: [
          {
            label: 'Carcass',
            shape: 'rounded_box',
            size: { w: 1000, h: 750, d: 450 },
            at: { x: 0, y: 375, z: 0 },
            color: '#C7A27C',
          },
        ],
        reasoning: 'Added brass trim.',
      }),
    });

    expect(proposal.widthMm).toBe(800);
    expect(proposal.dimensionSource?.widthMm).toBe('measured');
    expect(proposal.warnings?.some((w) => w.includes('1000 mm wide') && w.includes('800 mm'))).toBe(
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
