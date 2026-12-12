import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import {
  CatalogItemSchema,
  CreateCatalogItemInputSchema,
  getCatalogItemOwnership,
  STARTER_CATALOG_ITEMS,
  UpdateCatalogItemInputSchema,
  type CatalogItem,
} from '@house-plan/shared';

interface CatalogRow {
  id: string;
  data_json: string;
}

export function seedStarterCatalog(db: Database.Database): number {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO catalog_items (
      id, name, category, recipe, width_mm, depth_mm, height_mm,
      price_cents, currency, is_built_in, data_json, created_at, updated_at
    ) VALUES (
      @id, @name, @category, @recipe, @widthMm, @depthMm, @heightMm,
      @priceCents, @currency, 1, @dataJson, @createdAt, @updatedAt
    )
  `);

  let inserted = 0;
  const tx = db.transaction(() => {
    for (const item of STARTER_CATALOG_ITEMS) {
      const info = insert.run({
        id: item.id,
        name: item.name,
        category: item.category,
        recipe: item.recipe,
        widthMm: item.widthMm,
        depthMm: item.depthMm,
        heightMm: item.heightMm,
        priceCents: item.priceCents ?? null,
        currency: item.currency,
        dataJson: JSON.stringify(item),
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      });
      inserted += info.changes;
    }
  });
  tx();
  return inserted;
}

function upsertCatalogRow(db: Database.Database, item: CatalogItem): void {
  db.prepare(`
    INSERT INTO catalog_items (
      id, name, category, recipe, width_mm, depth_mm, height_mm,
      price_cents, currency, is_built_in, data_json, created_at, updated_at
    ) VALUES (
      @id, @name, @category, @recipe, @widthMm, @depthMm, @heightMm,
      @priceCents, @currency, @isBuiltIn, @dataJson, @createdAt, @updatedAt
    )
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      category = excluded.category,
      recipe = excluded.recipe,
      width_mm = excluded.width_mm,
      depth_mm = excluded.depth_mm,
      height_mm = excluded.height_mm,
      price_cents = excluded.price_cents,
      currency = excluded.currency,
      data_json = excluded.data_json,
      updated_at = excluded.updated_at
  `).run({
    id: item.id,
    name: item.name,
    category: item.category,
    recipe: item.recipe,
    widthMm: item.widthMm,
    depthMm: item.depthMm,
    heightMm: item.heightMm,
    priceCents: item.priceCents ?? null,
    currency: item.currency,
    isBuiltIn: item.isBuiltIn ? 1 : 0,
    dataJson: JSON.stringify(item),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  });
}

export function registerCatalogRoutes(app: FastifyInstance, db: Database.Database): void {
  app.get<{ Querystring: { q?: string; category?: string; ownership?: string } }>('/api/catalog', async (req) => {
    const queryText = (req.query.q ?? '').trim().toLowerCase();
    const categoryFilter = (req.query.category ?? '').trim();
    const ownershipFilter = (req.query.ownership ?? '').trim();

    const rows =
      categoryFilter && categoryFilter !== 'all'
        ? (db
            .prepare(
              `SELECT id, data_json FROM catalog_items
               WHERE category = ?
               ORDER BY is_built_in ASC, updated_at DESC, name ASC`,
            )
            .all(categoryFilter) as CatalogRow[])
        : (db
            .prepare(
              `SELECT id, data_json FROM catalog_items
               ORDER BY is_built_in ASC, updated_at DESC, name ASC`,
            )
            .all() as CatalogRow[]);

    let items = rows.map((row) => JSON.parse(row.data_json) as CatalogItem);
    if (ownershipFilter === 'owned' || ownershipFilter === 'to_buy') {
      items = items.filter((item) => getCatalogItemOwnership(item) === ownershipFilter);
    }
    if (!queryText) {
      return items;
    }

    return items.filter((item) => {
      const haystack = [
        item.name,
        item.brand ?? '',
        item.store ?? '',
        item.materialSpec ?? '',
        ...item.tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(queryText);
    });
  });

  app.get<{ Params: { id: string } }>('/api/catalog/:id', async (req, reply) => {
    const row = db
      .prepare('SELECT id, data_json FROM catalog_items WHERE id = ?')
      .get(req.params.id) as CatalogRow | undefined;

    if (!row) {
      return reply.code(404).send({ error: 'Catalog item not found' });
    }
    return JSON.parse(row.data_json) as CatalogItem;
  });

  app.post('/api/catalog', async (req, reply) => {
    const parsed = CreateCatalogItemInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid catalog item payload',
        details: parsed.error.flatten(),
      });
    }

    const nowIso = new Date().toISOString();
    const item: CatalogItem = CatalogItemSchema.parse({
      ...parsed.data,
      id: `cat-${crypto.randomUUID()}`,
      isBuiltIn: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    upsertCatalogRow(db, item);
    return reply.code(201).send(item);
  });

  app.put<{ Params: { id: string } }>('/api/catalog/:id', async (req, reply) => {
    const existingRow = db
      .prepare('SELECT id, data_json FROM catalog_items WHERE id = ?')
      .get(req.params.id) as CatalogRow | undefined;

    if (!existingRow) {
      return reply.code(404).send({ error: 'Catalog item not found' });
    }

    const parsedPatch = UpdateCatalogItemInputSchema.safeParse(req.body);
    if (!parsedPatch.success) {
      return reply.code(400).send({
        error: 'Invalid catalog item update payload',
        details: parsedPatch.error.flatten(),
      });
    }

    const existingItem = JSON.parse(existingRow.data_json) as CatalogItem;
    const candidate = {
      ...existingItem,
      ...parsedPatch.data,
      light:
        parsedPatch.data.light === null
          ? undefined
          : parsedPatch.data.light !== undefined
            ? parsedPatch.data.light
            : existingItem.light,
      priceCents:
        parsedPatch.data.priceCents === null
          ? undefined
          : parsedPatch.data.priceCents !== undefined
            ? parsedPatch.data.priceCents
            : existingItem.priceCents,
      id: existingItem.id,
      isBuiltIn: existingItem.isBuiltIn,
      createdAt: existingItem.createdAt,
      updatedAt: new Date().toISOString(),
    };

    const validated = CatalogItemSchema.safeParse(candidate);
    if (!validated.success) {
      return reply.code(400).send({
        error: 'Invalid merged catalog item',
        details: validated.error.flatten(),
      });
    }

    upsertCatalogRow(db, validated.data);
    return reply.code(200).send(validated.data);
  });

  app.delete<{ Params: { id: string } }>('/api/catalog/:id', async (req, reply) => {
    const info = db
      .prepare('DELETE FROM catalog_items WHERE id = ?')
      .run(req.params.id);

    if (info.changes === 0) {
      return reply.code(404).send({ error: 'Catalog item not found' });
    }
    return reply.code(204).send();
  });
}
