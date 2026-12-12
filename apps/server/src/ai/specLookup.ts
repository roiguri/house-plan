import type Database from 'better-sqlite3';
import type { DimensionAxisSource, DimensionSource, KnownDimensions } from '@house-plan/shared';

export interface ProductSpecResult {
  dims?: KnownDimensions;
  seatHeightMm?: number;
  sources: string[];
  note?: string;
}

export type ProductSpecLookupOutcome =
  | { status: 'found'; result: ProductSpecResult }
  | { status: 'not_found' }
  | { status: 'failed'; reason: string };

export interface ProductSpecLookupInput {
  brand?: string;
  model?: string;
  productUrl?: string;
  hint?: string;
  db?: Database.Database;
  timeoutMs?: number;
  /** Optional test hook to override the Gemini Google Search grounding call. */
  callSearch?: (prompt: string) => Promise<{ text: string; groundingUrls?: string[] }>;
}

export interface ResolvedDimensionsResult {
  knownDimensions: KnownDimensions;
  dimensionSource: {
    widthMm: DimensionAxisSource;
    depthMm: DimensionAxisSource;
    heightMm: DimensionAxisSource;
  };
  warnings: string[];
}

const DEFAULT_SPEC_MODEL = 'gemini-3.8-flash';
const DEFAULT_TIMEOUT_MS = 60_000;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MISMATCH_THRESHOLD = 0.05; // 5%
const BLOCKED_SOURCE_HOSTS = new Set(['vertexaisearch.cloud.google.com']);

function resolveDefaultTimeoutMs(): number {
  const raw = process.env.HOUSE_PLAN_SPEC_LOOKUP_TIMEOUT_MS?.trim();
  if (!raw) return DEFAULT_TIMEOUT_MS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1_000) return DEFAULT_TIMEOUT_MS;
  return Math.min(300_000, Math.round(parsed));
}

function normalizeToken(value?: string): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function normalizeSpecCacheKey(input: {
  brand?: string;
  model?: string;
  productUrl?: string;
}): string {
  const brand = normalizeToken(input.brand);
  const model = normalizeToken(input.model);
  const url = (input.productUrl ?? '').trim().toLowerCase().replace(/\/+$/, '');
  return `${brand}|${model}|${url}`;
}

function isBlockedSourceHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (BLOCKED_SOURCE_HOSTS.has(lower)) return true;
  for (const blocked of BLOCKED_SOURCE_HOSTS) {
    if (lower.endsWith(`.${blocked}`)) return true;
  }
  return false;
}

/**
 * Filters to valid https:// URLs, drops opaque Google grounding redirect hosts,
 * preserves input priority order, deduplicates, and caps at maxCount.
 */
export function sanitizeHttpsUrls(urls: unknown[], maxCount = 5): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of urls) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed.startsWith('https://') || trimmed.length > 500) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') continue;
      if (isBlockedSourceHost(parsed.hostname)) continue;
      const href = parsed.href;
      if (!seen.has(href)) {
        seen.add(href);
        out.push(href);
        if (out.length >= maxCount) break;
      }
    } catch {
      // Ignore invalid URLs
    }
  }
  return out;
}

function toPositiveIntMm(val: unknown): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  const rounded = Math.round(val);
  if (rounded < 10 || rounded > 20_000) return undefined;
  return rounded;
}

function extractJsonBlock(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1]!.trim() : text.trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
}

function readCachedSpec(db: Database.Database | undefined, cacheKey: string): ProductSpecResult | null {
  if (!db) return null;
  try {
    const row = db
      .prepare('SELECT result_json, created_at FROM spec_cache WHERE cache_key = ?')
      .get(cacheKey) as { result_json: string; created_at: string } | undefined;
    if (!row) return null;
    const ageMs = Date.now() - Date.parse(row.created_at);
    if (!Number.isFinite(ageMs) || ageMs > CACHE_TTL_MS) {
      db.prepare('DELETE FROM spec_cache WHERE cache_key = ?').run(cacheKey);
      return null;
    }
    const parsed = JSON.parse(row.result_json) as ProductSpecResult;
    return {
      ...parsed,
      sources: sanitizeHttpsUrls(parsed.sources ?? [], 5),
    };
  } catch {
    return null;
  }
}

function writeCachedSpec(
  db: Database.Database | undefined,
  cacheKey: string,
  result: ProductSpecResult,
): void {
  if (!db) return;
  try {
    db.prepare(
      `INSERT INTO spec_cache (cache_key, result_json, created_at)
       VALUES (?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET
         result_json = excluded.result_json,
         created_at = excluded.created_at`,
    ).run(cacheKey, JSON.stringify(result), new Date().toISOString());
  } catch {
    // Non-fatal cache write failure
  }
}

function mockSpecLookup(input: ProductSpecLookupInput): ProductSpecResult | null {
  const combined = normalizeToken(
    `${input.brand ?? ''} ${input.model ?? ''} ${input.productUrl ?? ''} ${input.hint ?? ''}`,
  );
  if (
    combined.includes('orfjall') ||
    combined.includes('oerfjaell') ||
    (combined.includes('ikea') && combined.includes('swivel chair'))
  ) {
    return {
      dims: {
        widthMm: 680,
        depthMm: 680,
        heightMm: 880,
      },
      seatHeightMm: 460,
      sources: sanitizeHttpsUrls(
        [
          input.productUrl,
          'https://www.ikea.com/us/en/p/oerfjaell-swivel-chair-white-vissle-black-s79303071/',
        ],
        5,
      ),
      note: 'Published height range 82–93 cm; using midpoint 88 cm.',
    };
  }
  return null;
}

async function callGeminiGoogleSearchText(
  prompt: string,
  timeoutMs: number,
): Promise<{ text: string; groundingUrls: string[] }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model =
    process.env.GEMINI_SPEC_MODEL?.trim() ||
    process.env.GEMINI_MODEL?.trim() ||
    DEFAULT_SPEC_MODEL;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.1,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 160)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        groundingMetadata?: {
          groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
        };
      }>;
    };

    const candidate = data.candidates?.[0];
    const text = (candidate?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('\n')
      .trim();
    const groundingUrls = (candidate?.groundingMetadata?.groundingChunks ?? [])
      .map((chunk) => chunk.web?.uri)
      .filter((u): u is string => typeof u === 'string' && u.length > 0);

    return { text, groundingUrls };
  } finally {
    clearTimeout(timer);
  }
}

async function runWithTimeout<T>(fn: () => Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function classifyFailureReason(err: unknown): string {
  if (err instanceof Error) {
    if (
      err.name === 'AbortError' ||
      /abort|timeout|timed out/i.test(err.message)
    ) {
      return 'timeout';
    }
    const httpMatch = err.message.match(/HTTP\s+(\d{3})/i);
    if (httpMatch) {
      return `HTTP ${httpMatch[1]}`;
    }
    return err.message.slice(0, 80) || 'error';
  }
  return 'error';
}

export async function lookupProductSpecs(
  input: ProductSpecLookupInput,
): Promise<ProductSpecLookupOutcome> {
  const hasQuery = Boolean(
    (input.brand?.trim() && input.model?.trim()) || input.productUrl?.trim(),
  );
  if (!hasQuery) return { status: 'not_found' };

  const cacheKey = normalizeSpecCacheKey(input);
  const cached = readCachedSpec(input.db, cacheKey);
  if (cached) {
    return { status: 'found', result: cached };
  }

  const forceMock = process.env.HOUSE_PLAN_AI_MOCK === '1';
  const geminiConfigured = !forceMock && Boolean(process.env.GEMINI_API_KEY?.trim());

  if (!input.callSearch && !geminiConfigured) {
    const mocked = mockSpecLookup(input);
    if (mocked) {
      writeCachedSpec(input.db, cacheKey, mocked);
      return { status: 'found', result: mocked };
    }
    return { status: 'not_found' };
  }

  const queryLines = [
    input.brand?.trim() ? `Brand: ${input.brand.trim()}` : '',
    input.model?.trim() ? `Model: ${input.model.trim()}` : '',
    input.productUrl?.trim() ? `Product URL: ${input.productUrl.trim()}` : '',
    input.hint?.trim() ? `Context: ${input.hint.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = `Find the official published overall physical dimensions (width, depth, height — and seat height if seating) for this product using Google Search.
${queryLines}

Rules:
- Convert all dimensions to integer millimetres (mm).
- If a dimension is a range (for example an adjustable chair height like 82–93 cm), use the midpoint in mm and mention the published range in "note".
- Only return dimensions you found from reliable product/manufacturer/retailer specifications; set any unknown axis to null.
- In "sources", include direct https:// manufacturer or retailer product page URLs (e.g. https://www.ikea.com/...), never temporary Google redirect links.
- Return a single fenced JSON block:
\`\`\`json
{
  "widthMm": integer | null,
  "depthMm": integer | null,
  "heightMm": integer | null,
  "seatHeightMm": integer | null,
  "sources": ["https://..."],
  "note": string | null
}
\`\`\``;

  try {
    const timeoutMs = input.timeoutMs ?? resolveDefaultTimeoutMs();
    const response = input.callSearch
      ? await runWithTimeout(() => input.callSearch!(prompt), timeoutMs)
      : await callGeminiGoogleSearchText(prompt, timeoutMs);

    const parsed = extractJsonBlock(response.text);
    if (!parsed || typeof parsed !== 'object') {
      return { status: 'failed', reason: 'invalid response' };
    }

    const obj = parsed as Record<string, unknown>;
    const widthMm = toPositiveIntMm(obj.widthMm);
    const depthMm = toPositiveIntMm(obj.depthMm);
    const heightMm = toPositiveIntMm(obj.heightMm);
    const seatHeightMm = toPositiveIntMm(obj.seatHeightMm);

    const dims: KnownDimensions = {};
    if (widthMm !== undefined) dims.widthMm = widthMm;
    if (depthMm !== undefined) dims.depthMm = depthMm;
    if (heightMm !== undefined) dims.heightMm = heightMm;

    if (
      dims.widthMm === undefined &&
      dims.depthMm === undefined &&
      dims.heightMm === undefined
    ) {
      return { status: 'not_found' };
    }

    const jsonSources = Array.isArray(obj.sources) ? obj.sources : [];
    const groundingUrls = response.groundingUrls ?? [];
    // Source priority: (a) user's productUrl, (b) model's JSON sources, (c) non-redirect grounding URIs
    const sources = sanitizeHttpsUrls(
      [input.productUrl, ...jsonSources, ...groundingUrls],
      5,
    );
    const note =
      typeof obj.note === 'string' && obj.note.trim().length > 0
        ? obj.note.trim().slice(0, 240)
        : undefined;

    const result: ProductSpecResult = {
      dims,
      ...(seatHeightMm !== undefined ? { seatHeightMm } : {}),
      sources,
      ...(note ? { note } : {}),
    };
    writeCachedSpec(input.db, cacheKey, result);
    return { status: 'found', result };
  } catch (err) {
    const reason = classifyFailureReason(err);
    console.warn(
      `[ai:spec-lookup] non-fatal failure (${reason}) for "${cacheKey}": ${err instanceof Error ? err.message : String(err)}`,
    );
    return { status: 'failed', reason };
  }
}

function formatCm(mm: number): string {
  const cm = mm / 10;
  return Number.isInteger(cm) ? `${cm} cm` : `${cm.toFixed(1)} cm`;
}

/**
 * Resolves per-axis dimensions with precedence: measured > spec > estimated (none).
 * If both measured and spec exist and differ by > 5%, keeps measured and emits a warning.
 */
export function resolveDimensions(
  measured?: KnownDimensions,
  spec?: KnownDimensions,
): ResolvedDimensionsResult {
  const knownDimensions: KnownDimensions = {};
  const dimensionSource: {
    widthMm: DimensionAxisSource;
    depthMm: DimensionAxisSource;
    heightMm: DimensionAxisSource;
  } = {
    widthMm: 'estimated',
    depthMm: 'estimated',
    heightMm: 'estimated',
  };
  const warnings: string[] = [];

  const axes: Array<{ key: keyof KnownDimensions; label: string }> = [
    { key: 'widthMm', label: 'width' },
    { key: 'depthMm', label: 'depth' },
    { key: 'heightMm', label: 'height' },
  ];

  for (const { key, label } of axes) {
    const m = measured?.[key];
    const s = spec?.[key];
    if (m !== undefined && m > 0) {
      knownDimensions[key] = Math.round(m);
      dimensionSource[key] = 'measured';
      if (s !== undefined && s > 0) {
        const diffRatio = Math.abs(m - s) / s;
        if (diffRatio > MISMATCH_THRESHOLD) {
          warnings.push(
            `Measured ${label} ${formatCm(m)} differs from the published ${formatCm(s)}.`,
          );
        }
      }
    } else if (s !== undefined && s > 0) {
      knownDimensions[key] = Math.round(s);
      dimensionSource[key] = 'spec';
    } else {
      dimensionSource[key] = 'estimated';
    }
  }

  return { knownDimensions, dimensionSource, warnings };
}

export function mergeDimensionSource(
  base: DimensionSource | undefined,
  override: DimensionSource | undefined,
): DimensionSource {
  return {
    widthMm: override?.widthMm ?? base?.widthMm ?? 'estimated',
    depthMm: override?.depthMm ?? base?.depthMm ?? 'estimated',
    heightMm: override?.heightMm ?? base?.heightMm ?? 'estimated',
  };
}
