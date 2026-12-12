import dns from 'node:dns/promises';
import https from 'node:https';
import net from 'node:net';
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

export type SpecThinkingLevel = 'low' | 'medium' | 'high';

export type DnsLookupAllFn = (
  hostname: string,
) => Promise<Array<{ address: string; family: number }>>;

export interface LinkHopResponse {
  statusCode: number;
  location?: string;
  body: string;
}

export type LinkRequestFn = (opts: {
  url: URL;
  address: string;
  family: number;
  timeoutMs: number;
  headers: Record<string, string>;
}) => Promise<LinkHopResponse>;

export interface ProductSpecLookupInput {
  brand?: string;
  model?: string;
  productUrl?: string;
  hint?: string;
  db?: Database.Database;
  timeoutMs?: number;
  /** Optional test hook to override the Gemini Google Search grounding call. */
  callSearch?: (prompt: string) => Promise<{ text: string; groundingUrls?: string[] }>;
  /** Optional test hook to override fetch for the Gemini API call. */
  fetchImpl?: typeof fetch;
  /** Optional test hook to override DNS lookup during source link verification. */
  linkDnsLookup?: DnsLookupAllFn;
  /** Optional test hook to override the single-hop HTTPS request during link verification. */
  linkRequestImpl?: LinkRequestFn;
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
const LINK_CHECK_TIMEOUT_MS = 5_000;
const LINK_CHECK_MAX_BYTES = 500 * 1024;
const LINK_CHECK_MAX_REDIRECTS = 3;
const CONFIRMED_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const UNCONFIRMED_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 1 day
const MISMATCH_THRESHOLD = 0.05; // 5%
const BLOCKED_SOURCE_HOSTS = new Set(['vertexaisearch.cloud.google.com']);
const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const UNCONFIRMED_SOURCE_NOTE =
  'Published size from model knowledge; no source page confirmed.';

const GENERIC_MODEL_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'chair',
  'swivel',
  'office',
  'dining',
  'lounge',
  'armchair',
  'sofa',
  'couch',
  'table',
  'coffee',
  'side',
  'desk',
  'bed',
  'frame',
  'cabinet',
  'vanity',
  'sink',
  'wardrobe',
  'shelf',
  'shelving',
  'unit',
  'bookcase',
  'bookshelf',
  'lamp',
  'light',
  'ceiling',
  'floor',
  'wall',
  'fan',
  'plant',
  'pot',
  'curtain',
  'drape',
  'rug',
  'mirror',
  'stool',
  'bench',
  'dresser',
  'nightstand',
  'black',
  'white',
  'grey',
  'gray',
  'beige',
  'oak',
  'walnut',
  'wood',
  'wooden',
  'metal',
]);

export function resolveSpecThinkingLevel(): SpecThinkingLevel {
  const raw = process.env.GEMINI_SPEC_THINKING_LEVEL?.trim().toLowerCase();
  if (raw === 'low' || raw === 'medium' || raw === 'high') {
    return raw;
  }
  return 'low';
}

function resolveDefaultTimeoutMs(): number {
  const raw = process.env.HOUSE_PLAN_SPEC_LOOKUP_TIMEOUT_MS?.trim();
  if (!raw) return DEFAULT_TIMEOUT_MS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1_000) return DEFAULT_TIMEOUT_MS;
  return Math.min(300_000, Math.round(parsed));
}

export function normalizeText(value?: string): string {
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
  const brand = normalizeText(input.brand);
  const model = normalizeText(input.model);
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

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
  if (clean.startsWith('::ffff:')) {
    const mapped = clean.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIp(mapped);
    }
    return true;
  }

  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map((p) => Number(p));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts as [number, number, number, number];
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT / Tailscale)
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1') return true;
    // fc00::/7 (ULA), fe80::/10 (link-local), ff00::/8 (multicast)
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (
      clean.startsWith('fe8') ||
      clean.startsWith('fe9') ||
      clean.startsWith('fea') ||
      clean.startsWith('feb')
    ) {
      return true;
    }
    if (clean.startsWith('ff')) return true;
    return false;
  }

  return true;
}

export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('https://') || trimmed.length > 500) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (isBlockedSourceHost(host)) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.ts.net')
  ) {
    return false;
  }
  if (net.isIP(host)) {
    return !isPrivateOrReservedIp(host);
  }
  return host.includes('.');
}

/**
 * Resolves a hostname and rejects if ANY returned address is private or reserved,
 * returning the single checked address to connect to (closing DNS rebinding).
 */
async function resolveCheckedPublicAddress(
  hostname: string,
  dnsLookupAll: DnsLookupAllFn,
): Promise<{ address: string; family: number } | null> {
  const clean = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const ipVersion = net.isIP(clean);
  if (ipVersion) {
    if (isPrivateOrReservedIp(clean)) return null;
    return { address: clean, family: ipVersion };
  }

  try {
    const records = await dnsLookupAll(clean);
    if (!Array.isArray(records) || records.length === 0) return null;
    for (const rec of records) {
      if (!rec.address || isPrivateOrReservedIp(rec.address)) {
        return null;
      }
    }
    const first = records[0]!;
    return {
      address: first.address,
      family: first.family || (net.isIPv6(first.address) ? 6 : 4),
    };
  } catch {
    return null;
  }
}

/**
 * Filters to valid public https:// URLs, drops opaque Google grounding redirect hosts
 * and private/loopback addresses, preserves input priority order, deduplicates, and caps at maxCount.
 */
export function sanitizeHttpsUrls(urls: unknown[], maxCount = 5): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of urls) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!isSafePublicHttpsUrl(trimmed)) continue;
    try {
      const href = new URL(trimmed).href;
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

function extractModelMatchTokens(model?: string, brand?: string): string[] {
  const normModel = normalizeText(model);
  if (!normModel) return [];
  const brandWords = new Set(
    normalizeText(brand)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 2),
  );
  const allWords = normModel
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !brandWords.has(w));
  const distinctive = allWords.filter(
    (w) => w.length >= 3 && !GENERIC_MODEL_STOPWORDS.has(w),
  );
  if (distinctive.length > 0) {
    return distinctive;
  }
  return [normModel];
}

function pageMatchesModel(pageText: string, model?: string, brand?: string): boolean {
  const normPage = normalizeText(pageText);
  if (!normPage) return false;
  const tokens = extractModelMatchTokens(model, brand);
  if (tokens.length === 0) {
    return normPage.length >= 20;
  }
  return tokens.every((tok) => normPage.includes(tok));
}

function defaultHttpsSingleHopRequest(opts: {
  url: URL;
  address: string;
  family: number;
  timeoutMs: number;
  headers: Record<string, string>;
}): Promise<LinkHopResponse> {
  return new Promise((resolve, reject) => {
    const cleanHost = opts.url.hostname.replace(/^\[|\]$/g, '');
    let settled = false;
    const finish = (err: Error | null, res?: LinkHopResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(res!);
    };

    const pinnedLookup: net.LookupFunction = (_hostname, lookupOpts, cb) => {
      if (typeof lookupOpts === 'object' && lookupOpts !== null && lookupOpts.all) {
        cb(null, [{ address: opts.address, family: opts.family }]);
      } else {
        cb(null, opts.address, opts.family);
      }
    };

    const req = https.request(
      {
        protocol: 'https:',
        hostname: cleanHost,
        port: opts.url.port ? Number(opts.url.port) : 443,
        path: `${opts.url.pathname}${opts.url.search}`,
        method: 'GET',
        agent: false,
        servername: net.isIP(cleanHost) ? undefined : cleanHost,
        lookup: pinnedLookup,
        headers: opts.headers,
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;
        const rawLoc = res.headers.location;
        const location = Array.isArray(rawLoc) ? rawLoc[0] : rawLoc;

        if (REDIRECT_STATUS_CODES.has(statusCode)) {
          res.resume();
          finish(null, { statusCode, location, body: '' });
          return;
        }

        if (statusCode !== 200) {
          res.resume();
          finish(null, { statusCode, body: '' });
          return;
        }

        const chunks: Buffer[] = [];
        let received = 0;
        res.on('data', (chunk: Buffer | string) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          const remaining = LINK_CHECK_MAX_BYTES - received;
          if (remaining <= 0) {
            res.destroy();
            return;
          }
          if (buf.byteLength <= remaining) {
            chunks.push(buf);
            received += buf.byteLength;
          } else {
            chunks.push(buf.subarray(0, remaining));
            received += remaining;
            res.destroy();
          }
        });
        res.on('end', () => {
          finish(null, {
            statusCode,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
        res.on('close', () => {
          finish(null, {
            statusCode,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
        res.on('error', (err) => finish(err));
      },
    );

    const timer = setTimeout(() => {
      req.destroy(new Error('timeout'));
      finish(new Error('timeout'));
    }, Math.max(1, opts.timeoutMs));

    req.on('error', (err) => finish(err));
    req.end();
  });
}

async function verifySingleSourceLink(
  initialUrl: string,
  opts: {
    model?: string;
    brand?: string;
    dnsLookupAll: DnsLookupAllFn;
    requestImpl: LinkRequestFn;
    timeoutMs: number;
  },
): Promise<string | null> {
  const deadline = Date.now() + opts.timeoutMs;
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= LINK_CHECK_MAX_REDIRECTS; hop++) {
    if (!isSafePublicHttpsUrl(currentUrl)) return null;
    const parsed = new URL(currentUrl);
    const remaining = deadline - Date.now();
    if (remaining <= 0) return null;

    const checkedAddr = await resolveCheckedPublicAddress(parsed.hostname, opts.dnsLookupAll);
    if (!checkedAddr) return null;

    const hopRemaining = deadline - Date.now();
    if (hopRemaining <= 0) return null;

    let res: LinkHopResponse;
    try {
      res = await runWithTimeout(
        () =>
          opts.requestImpl({
            url: parsed,
            address: checkedAddr.address,
            family: checkedAddr.family,
            timeoutMs: hopRemaining,
            headers: {
              'User-Agent': BROWSER_USER_AGENT,
              Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
              'Accept-Encoding': 'identity',
            },
          }),
        hopRemaining,
      );
    } catch {
      return null;
    }

    if (REDIRECT_STATUS_CODES.has(res.statusCode)) {
      if (hop >= LINK_CHECK_MAX_REDIRECTS) return null;
      if (!res.location) return null;
      let nextUrl: string;
      try {
        nextUrl = new URL(res.location, parsed).href;
      } catch {
        return null;
      }
      if (!isSafePublicHttpsUrl(nextUrl)) return null;
      currentUrl = nextUrl;
      continue;
    }

    if (res.statusCode !== 200) return null;
    if (!pageMatchesModel(res.body.slice(0, LINK_CHECK_MAX_BYTES), opts.model, opts.brand)) {
      return null;
    }
    return parsed.href;
  }

  return null;
}

export async function verifySourceLinks(
  candidateUrls: string[],
  opts: {
    model?: string;
    brand?: string;
    dnsLookupAll?: DnsLookupAllFn;
    requestImpl?: LinkRequestFn;
    timeoutMs?: number;
  },
): Promise<string[]> {
  const safeCandidates = sanitizeHttpsUrls(candidateUrls, 5);
  if (safeCandidates.length === 0) return [];

  const dnsLookupAll: DnsLookupAllFn =
    opts.dnsLookupAll ?? ((host) => dns.lookup(host, { all: true }));
  const requestImpl = opts.requestImpl ?? defaultHttpsSingleHopRequest;
  const timeoutMs = opts.timeoutMs ?? LINK_CHECK_TIMEOUT_MS;

  const checked = await Promise.all(
    safeCandidates.map((url) =>
      verifySingleSourceLink(url, {
        model: opts.model,
        brand: opts.brand,
        dnsLookupAll,
        requestImpl,
        timeoutMs,
      }),
    ),
  );

  return sanitizeHttpsUrls(checked, 5);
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

interface StoredSpecCachePayload extends ProductSpecResult {
  ttlMs?: number;
}

function readCachedSpec(db: Database.Database | undefined, cacheKey: string): ProductSpecResult | null {
  if (!db) return null;
  try {
    const row = db
      .prepare('SELECT result_json, created_at FROM spec_cache WHERE cache_key = ?')
      .get(cacheKey) as { result_json: string; created_at: string } | undefined;
    if (!row) return null;
    const parsed = JSON.parse(row.result_json) as StoredSpecCachePayload;
    const sources = sanitizeHttpsUrls(parsed.sources ?? [], 5);
    const ttlMs =
      typeof parsed.ttlMs === 'number' && Number.isFinite(parsed.ttlMs) && parsed.ttlMs > 0
        ? parsed.ttlMs
        : sources.length > 0
          ? CONFIRMED_CACHE_TTL_MS
          : UNCONFIRMED_CACHE_TTL_MS;

    const ageMs = Date.now() - Date.parse(row.created_at);
    if (!Number.isFinite(ageMs) || ageMs > ttlMs) {
      db.prepare('DELETE FROM spec_cache WHERE cache_key = ?').run(cacheKey);
      return null;
    }
    return {
      ...(parsed.dims ? { dims: parsed.dims } : {}),
      ...(parsed.seatHeightMm !== undefined ? { seatHeightMm: parsed.seatHeightMm } : {}),
      sources,
      ...(parsed.note ? { note: parsed.note } : {}),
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
    const payload: StoredSpecCachePayload = {
      ...result,
      ttlMs: result.sources.length > 0 ? CONFIRMED_CACHE_TTL_MS : UNCONFIRMED_CACHE_TTL_MS,
    };
    db.prepare(
      `INSERT INTO spec_cache (cache_key, result_json, created_at)
       VALUES (?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET
         result_json = excluded.result_json,
         created_at = excluded.created_at`,
    ).run(cacheKey, JSON.stringify(payload), new Date().toISOString());
  } catch {
    // Non-fatal cache write failure
  }
}

function mockSpecLookup(input: ProductSpecLookupInput): ProductSpecResult | null {
  const combined = normalizeText(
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

export async function callGeminiGoogleSearchText(
  prompt: string,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<{ text: string; groundingUrls: string[] }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model =
    process.env.GEMINI_SPEC_MODEL?.trim() ||
    process.env.GEMINI_MODEL?.trim() ||
    DEFAULT_SPEC_MODEL;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const thinkingLevel = resolveSpecThinkingLevel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const sendRequest = async (includeThinking: boolean): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.1,
      };
      if (includeThinking) {
        generationConfig.thinkingConfig = { thinkingLevel };
      }
      return await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          tools: [{ google_search: {} }],
          generationConfig,
        }),
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await sendRequest(true);
  if (!res.ok && res.status === 400) {
    const errText = await res.text().catch(() => '');
    if (/thinking/i.test(errText)) {
      res = await sendRequest(false);
    } else {
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 160)}`);
    }
  }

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
    console.info(`[ai:spec-lookup] cache=hit key="${cacheKey}" sources=${cached.sources.length}`);
    return { status: 'found', result: cached };
  }

  const forceMock = process.env.HOUSE_PLAN_AI_MOCK === '1';
  const geminiConfigured = !forceMock && Boolean(process.env.GEMINI_API_KEY?.trim());

  if (!input.callSearch && !input.fetchImpl && !geminiConfigured) {
    const mocked = mockSpecLookup(input);
    if (mocked) {
      writeCachedSpec(input.db, cacheKey, mocked);
      return { status: 'found', result: mocked };
    }
    return { status: 'not_found' };
  }

  const startedAt = Date.now();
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
      : await callGeminiGoogleSearchText(prompt, timeoutMs, input.fetchImpl);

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
      console.info(
        `[ai:spec-lookup] status=not_found ms=${Date.now() - startedAt} key="${cacheKey}"`,
      );
      return { status: 'not_found' };
    }

    const jsonSources = Array.isArray(obj.sources) ? obj.sources : [];
    const groundingUrls = response.groundingUrls ?? [];
    // Source priority: (a) user's productUrl, (b) model's JSON sources, (c) non-redirect grounding URIs
    const candidateSources = sanitizeHttpsUrls(
      [input.productUrl, ...jsonSources, ...groundingUrls],
      5,
    );

    // Verify each candidate link before storing (node:https + safe DNS lookup + manual redirects)
    const shouldVerifyLinks = Boolean(
      input.linkRequestImpl || input.linkDnsLookup || (!input.callSearch && geminiConfigured),
    );
    const verifiedSources = shouldVerifyLinks
      ? await verifySourceLinks(candidateSources, {
          model: input.model,
          brand: input.brand,
          dnsLookupAll: input.linkDnsLookup,
          requestImpl: input.linkRequestImpl,
        })
      : candidateSources;

    let note =
      typeof obj.note === 'string' && obj.note.trim().length > 0
        ? obj.note.trim().slice(0, 240)
        : undefined;

    if (verifiedSources.length === 0) {
      note = note ? `${note} ${UNCONFIRMED_SOURCE_NOTE}`.slice(0, 240) : UNCONFIRMED_SOURCE_NOTE;
    }

    const result: ProductSpecResult = {
      dims,
      ...(seatHeightMm !== undefined ? { seatHeightMm } : {}),
      sources: verifiedSources,
      ...(note ? { note } : {}),
    };
    writeCachedSpec(input.db, cacheKey, result);
    console.info(
      `[ai:spec-lookup] status=found ms=${Date.now() - startedAt} sources=${verifiedSources.length}/${candidateSources.length} key="${cacheKey}"`,
    );
    return { status: 'found', result };
  } catch (err) {
    const reason = classifyFailureReason(err);
    console.warn(
      `[ai:spec-lookup] non-fatal failure (${reason}) ms=${Date.now() - startedAt} for "${cacheKey}": ${err instanceof Error ? err.message : String(err)}`,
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
