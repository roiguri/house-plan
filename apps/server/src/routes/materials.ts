import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  CC0_CURATED_CATALOG,
  CreateMaterialPackInputSchema,
  MaterialCategorySchema,
  MaterialPackSchema,
  STARTER_MATERIALS,
  type MaterialPack,
} from '@house-plan/shared';

interface MaterialRow {
  data_json: string;
}

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function extForImageMime(mime: string, fallbackName?: string): string {
  const lower = mime.toLowerCase();
  if (lower === 'image/jpeg') return '.jpg';
  if (lower === 'image/webp') return '.webp';
  if (lower === 'image/png') return '.png';
  const ext = fallbackName ? path.extname(fallbackName).toLowerCase() : '';
  return ext === '.jpg' || ext === '.jpeg' || ext === '.webp' ? ext : '.png';
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 6) {
    const n = Number.parseInt(clean, 16);
    if (Number.isFinite(n)) {
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
  }
  return [220, 214, 202];
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function buildProceduralTexturePng(
  baseHex: string,
  accentHex: string,
  groutHex: string,
  groutWidthMm: number,
  category: string,
  size = 128,
): Buffer {
  const [br, bg, bb] = parseHexRgb(baseHex);
  const [ar, ag, ab] = parseHexRgb(accentHex);
  const [gr, gg, gb] = parseHexRgb(groutHex);
  const rowSize = 1 + size * 3;
  const raw = Buffer.alloc(rowSize * size);
  const groutPx = groutWidthMm > 0 ? Math.max(1, Math.min(4, Math.round(groutWidthMm))) : 0;

  for (let y = 0; y < size; y++) {
    raw[y * rowSize] = 0;
    for (let x = 0; x < size; x++) {
      let r = br;
      let g = bg;
      let b = bb;

      if (groutPx > 0 && (x < groutPx || y < groutPx)) {
        r = gr;
        g = gg;
        b = gb;
      } else if (category === 'wood') {
        const grain = (Math.sin(x * 0.25 + Math.sin(y * 0.06) * 2.4) + 1) * 0.5;
        r = Math.round(br * (0.88 + grain * 0.14) + ar * 0.08 * (1 - grain));
        g = Math.round(bg * (0.88 + grain * 0.14) + ag * 0.08 * (1 - grain));
        b = Math.round(bb * (0.88 + grain * 0.14) + ab * 0.08 * (1 - grain));
      } else {
        const speckle = ((x * 73 + y * 131) % 29) / 29;
        const mix = speckle > 0.86 ? 0.35 : speckle * 0.12;
        r = Math.round(br * (1 - mix) + ar * mix);
        g = Math.round(bg * (1 - mix) + ag * mix);
        b = Math.round(bb * (1 - mix) + ab * mix);
      }

      const idx = y * rowSize + 1 + x * 3;
      raw[idx] = Math.max(0, Math.min(255, r));
      raw[idx + 1] = Math.max(0, Math.min(255, g));
      raw[idx + 2] = Math.max(0, Math.min(255, b));
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function seedStarterMaterials(db: Database.Database): void {
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO materials
       (id, name, category, source, is_built_in, data_json, created_at, updated_at)
     VALUES (@id, @name, @category, @source, @isBuiltIn, @dataJson, @createdAt, @updatedAt)`,
  );
  const tx = db.transaction(() => {
    for (const mat of STARTER_MATERIALS) {
      stmt.run({
        id: mat.id,
        name: mat.name,
        category: mat.category,
        source: mat.source,
        isBuiltIn: 1,
        dataJson: JSON.stringify(mat),
        createdAt: mat.createdAt,
        updatedAt: mat.updatedAt,
      });
    }
  });
  tx();
}

export function registerMaterialRoutes(
  app: FastifyInstance,
  db: Database.Database,
  assetsDir: string,
): void {
  const materialsDir = path.join(assetsDir, 'materials');

  app.get('/api/materials', async (req) => {
    const query = req.query as { category?: string; source?: string };
    const clauses: string[] = [];
    const params: Record<string, string> = {};

    if (query.category && query.category !== 'all') {
      clauses.push('category = @category');
      params.category = query.category;
    }
    if (query.source && query.source !== 'all') {
      clauses.push('source = @source');
      params.source = query.source;
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT data_json FROM materials ${where} ORDER BY is_built_in ASC, updated_at DESC, name ASC`,
      )
      .all(params) as MaterialRow[];

    return rows.map((r) => JSON.parse(r.data_json) as MaterialPack);
  });

  app.post('/api/materials', async (req, reply) => {
    const parsed = CreateMaterialPackInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid material pack payload',
        details: parsed.error.flatten(),
      });
    }

    const now = new Date().toISOString();
    const mat: MaterialPack = MaterialPackSchema.parse({
      ...parsed.data,
      id: `mat-${crypto.randomUUID()}`,
      isBuiltIn: false,
      createdAt: now,
      updatedAt: now,
    });

    db.prepare(
      `INSERT INTO materials (id, name, category, source, is_built_in, data_json, created_at, updated_at)
       VALUES (@id, @name, @category, @source, 0, @dataJson, @createdAt, @updatedAt)`,
    ).run({
      id: mat.id,
      name: mat.name,
      category: mat.category,
      source: mat.source,
      dataJson: JSON.stringify(mat),
      createdAt: mat.createdAt,
      updatedAt: mat.updatedAt,
    });

    return reply.code(201).send(mat);
  });

  app.post('/api/materials/custom-photo', async (req, reply) => {
    const file = await req.file();
    if (!file) {
      return reply.code(400).send({ error: 'Missing material photo file.' });
    }
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      return reply.code(400).send({ error: 'Material photo must be PNG, JPEG, or WebP.' });
    }

    const buffer = await file.toBuffer();
    if (buffer.length === 0) {
      return reply.code(400).send({ error: 'Uploaded material photo is empty.' });
    }

    const fields = file.fields as Record<string, { value?: unknown } | undefined>;
    const strField = (k: string, fallback = '') => {
      const v = fields[k]?.value;
      return typeof v === 'string' ? v.trim() : fallback;
    };
    const intField = (k: string, fallback: number, min = 0) => {
      const n = Number(strField(k, ''));
      return Number.isFinite(n) && n >= min ? Math.round(n) : fallback;
    };
    const floatField = (k: string, fallback: number) => {
      const n = Number(strField(k, ''));
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
    };

    const rawCat = strField('category', 'tile');
    const category = MaterialCategorySchema.safeParse(rawCat).success
      ? (rawCat as MaterialPack['category'])
      : 'tile';

    await fs.mkdir(materialsDir, { recursive: true });
    const id = `mat-${crypto.randomUUID()}`;
    const ext = extForImageMime(file.mimetype, file.filename);
    const fileName = `${id}${ext}`;
    await fs.writeFile(path.join(materialsDir, fileName), buffer);

    const now = new Date().toISOString();
    const mat = MaterialPackSchema.parse({
      id,
      name:
        strField('name') ||
        path
          .basename(file.filename || 'Custom Material', path.extname(file.filename || ''))
          .replace(/[_-]+/g, ' ')
          .trim() ||
        'Custom Photo Material',
      category,
      source: 'custom_photo',
      colorHex: strField('colorHex', '#DDD4C3') || '#DDD4C3',
      accentHex: strField('accentHex') || undefined,
      roughness: floatField('roughness', 0.42),
      metalness: floatField('metalness', 0.02),
      tileWidthMm: Math.max(50, intField('tileWidthMm', 600, 50)),
      tileHeightMm: Math.max(50, intField('tileHeightMm', 1200, 50)),
      groutWidthMm: Math.min(30, intField('groutWidthMm', 2, 0)),
      groutColorHex: strField('groutColorHex', '#C4B9A5') || '#C4B9A5',
      diffuseUrl: `/assets/materials/${fileName}`,
      isBuiltIn: false,
      createdAt: now,
      updatedAt: now,
    });

    db.prepare(
      `INSERT INTO materials (id, name, category, source, is_built_in, data_json, created_at, updated_at)
       VALUES (@id, @name, @category, @source, 0, @dataJson, @createdAt, @updatedAt)`,
    ).run({
      id: mat.id,
      name: mat.name,
      category: mat.category,
      source: mat.source,
      dataJson: JSON.stringify(mat),
      createdAt: mat.createdAt,
      updatedAt: mat.updatedAt,
    });

    return reply.code(201).send(mat);
  });

  const RenameMaterialSchema = z.object({
    name: z.string().trim().min(1).max(120),
  });

  app.patch<{ Params: { id: string } }>('/api/materials/:id', async (req, reply) => {
    const parsed = RenameMaterialSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Material name must be 1–120 characters.' });
    }
    const row = db
      .prepare('SELECT data_json, is_built_in FROM materials WHERE id = ?')
      .get(req.params.id) as { data_json: string; is_built_in: number } | undefined;
    if (!row) {
      return reply.code(404).send({ error: 'Material not found.' });
    }
    if (row.is_built_in === 1) {
      return reply.code(400).send({ error: 'Built-in starter materials cannot be renamed.' });
    }
    const now = new Date().toISOString();
    const updated: MaterialPack = MaterialPackSchema.parse({
      ...(JSON.parse(row.data_json) as MaterialPack),
      name: parsed.data.name,
      updatedAt: now,
    });
    db.prepare('UPDATE materials SET name = ?, data_json = ?, updated_at = ? WHERE id = ?').run(
      updated.name,
      JSON.stringify(updated),
      now,
      updated.id,
    );
    return updated;
  });

  app.get('/api/materials/cc0/search', async (req) => {
    const query = req.query as { q?: string; category?: string };
    const q = (query.q ?? '').trim().toLowerCase();
    const cat = (query.category ?? '').trim().toLowerCase();

    const existingRows = db
      .prepare(`SELECT data_json FROM materials WHERE source = 'cc0'`)
      .all() as MaterialRow[];
    const downloadedIds = new Set(
      existingRows
        .map((r) => (JSON.parse(r.data_json) as MaterialPack).cc0AssetId)
        .filter((v): v is string => Boolean(v)),
    );

    return CC0_CURATED_CATALOG.filter((entry) => {
      if (cat && cat !== 'all' && entry.category !== cat) return false;
      if (q && !entry.name.toLowerCase().includes(q) && !entry.cc0AssetId.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    }).map((entry) => ({
      ...entry,
      downloaded: downloadedIds.has(entry.cc0AssetId),
    }));
  });

  const Cc0DownloadSchema = z.object({
    cc0AssetId: z.string().min(1).max(120),
  });

  app.post('/api/materials/cc0/download', async (req, reply) => {
    const parsed = Cc0DownloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid CC0 asset request.' });
    }

    const entry = CC0_CURATED_CATALOG.find((e) => e.cc0AssetId === parsed.data.cc0AssetId);
    if (!entry) {
      return reply.code(404).send({ error: 'CC0 material asset not found.' });
    }

    const existingRows = db
      .prepare(`SELECT data_json FROM materials WHERE source = 'cc0'`)
      .all() as MaterialRow[];
    for (const row of existingRows) {
      const mat = JSON.parse(row.data_json) as MaterialPack;
      if (mat.cc0AssetId === entry.cc0AssetId) {
        return reply.code(200).send(mat);
      }
    }

    await fs.mkdir(materialsDir, { recursive: true });
    const fileName = `cc0-${entry.cc0AssetId.toLowerCase()}.png`;
    const textureBuf = buildProceduralTexturePng(
      entry.colorHex,
      entry.accentHex,
      entry.groutColorHex,
      entry.groutWidthMm,
      entry.category,
      128,
    );
    await fs.writeFile(path.join(materialsDir, fileName), textureBuf);

    const now = new Date().toISOString();
    const mat = MaterialPackSchema.parse({
      id: `mat-cc0-${entry.cc0AssetId.toLowerCase()}`,
      name: entry.name,
      category: entry.category,
      source: 'cc0',
      colorHex: entry.colorHex,
      accentHex: entry.accentHex,
      roughness: entry.roughness,
      metalness: entry.metalness,
      tileWidthMm: entry.tileWidthMm,
      tileHeightMm: entry.tileHeightMm,
      groutWidthMm: entry.groutWidthMm,
      groutColorHex: entry.groutColorHex,
      diffuseUrl: `/assets/materials/${fileName}`,
      cc0AssetId: entry.cc0AssetId,
      isBuiltIn: false,
      createdAt: now,
      updatedAt: now,
    });

    db.prepare(
      `INSERT OR REPLACE INTO materials (id, name, category, source, is_built_in, data_json, created_at, updated_at)
       VALUES (@id, @name, @category, @source, 0, @dataJson, @createdAt, @updatedAt)`,
    ).run({
      id: mat.id,
      name: mat.name,
      category: mat.category,
      source: mat.source,
      dataJson: JSON.stringify(mat),
      createdAt: mat.createdAt,
      updatedAt: mat.updatedAt,
    });

    return reply.code(201).send(mat);
  });

  app.delete('/api/materials/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const row = db
      .prepare('SELECT is_built_in, data_json FROM materials WHERE id = ?')
      .get(id) as { is_built_in: number; data_json: string } | undefined;

    if (!row) {
      return reply.code(404).send({ error: 'Material not found' });
    }
    if (row.is_built_in === 1) {
      return reply.code(403).send({ error: 'Built-in materials cannot be deleted.' });
    }

    const mat = JSON.parse(row.data_json) as MaterialPack;
    if (mat.diffuseUrl?.startsWith('/assets/materials/')) {
      const rel = mat.diffuseUrl.slice('/assets/materials/'.length);
      const abs = path.resolve(materialsDir, rel);
      if (abs.startsWith(path.resolve(materialsDir) + path.sep)) {
        await fs.unlink(abs).catch(() => {});
      }
    }

    db.prepare('DELETE FROM materials WHERE id = ?').run(id);
    return reply.code(204).send();
  });
}
