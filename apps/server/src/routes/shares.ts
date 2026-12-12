import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import {
  CreateShareLinkInputSchema,
  ensureProjectVariants,
  getActiveVariant,
  type MaterialPack,
  type PlacedItem,
  type PlannedItem,
  type Project,
  type ShareLink,
  type SharedProjectPayload,
} from '@house-plan/shared';

interface ShareLinkRow {
  token: string;
  project_id: string;
  label: string;
  show_prices: number;
  allow_variant_switch: number;
  created_at: string;
  expires_at: string | null;
  revoked_at: string | null;
}

function rowToShareLink(row: ShareLinkRow): ShareLink {
  return {
    token: row.token,
    projectId: row.project_id,
    label: row.label,
    showPrices: row.show_prices === 1,
    allowVariantSwitch: row.allow_variant_switch === 1,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
  };
}

function stripPriceFields<T extends Pick<PlacedItem, 'priceCents' | 'productUrl'>>(item: T): T {
  const { priceCents: _p, productUrl: _u, ...rest } = item;
  void _p;
  void _u;
  return rest as T;
}

function sanitizeProjectForShare(project: Project, share: ShareLink): Project {
  const normalized = ensureProjectVariants(project);
  const active = getActiveVariant(normalized);

  const variants = (share.allowVariantSwitch ? normalized.variants : [active]).map((v) => ({
    ...v,
    items: share.showPrices ? v.items : v.items.map(stripPriceFields),
    plannedItems: v.plannedItems
      ? share.showPrices
        ? v.plannedItems
        : v.plannedItems.map((p: PlannedItem) => stripPriceFields(p))
      : undefined,
  }));

  return {
    ...normalized,
    activeVariantId: active.id,
    variants,
  };
}

export function registerShareRoutes(app: FastifyInstance, db: Database.Database): void {
  // List active (non-revoked) share links for a project
  app.get<{ Params: { id: string } }>('/api/projects/:id/shares', async (req, reply) => {
    const exists = db
      .prepare('SELECT id FROM projects WHERE id = ?')
      .get(req.params.id) as { id: string } | undefined;
    if (!exists) {
      return reply.code(404).send({ error: 'Project not found' });
    }

    const rows = db
      .prepare(
        `SELECT token, project_id, label, show_prices, allow_variant_switch, created_at, expires_at, revoked_at
         FROM share_links
         WHERE project_id = ? AND revoked_at IS NULL
         ORDER BY created_at DESC`,
      )
      .all(req.params.id) as ShareLinkRow[];

    return rows.map(rowToShareLink);
  });

  // Create a new named view-only share link
  app.post<{ Params: { id: string } }>('/api/projects/:id/shares', async (req, reply) => {
    const exists = db
      .prepare('SELECT id FROM projects WHERE id = ?')
      .get(req.params.id) as { id: string } | undefined;
    if (!exists) {
      return reply.code(404).send({ error: 'Project not found' });
    }

    const parsed = CreateShareLinkInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid share link options',
        details: parsed.error.flatten(),
      });
    }

    const token = crypto.randomBytes(18).toString('base64url');
    const now = new Date();
    const createdAt = now.toISOString();
    const expiresAt =
      parsed.data.expiresInDays != null
        ? new Date(now.getTime() + parsed.data.expiresInDays * 86_400_000).toISOString()
        : null;

    db.prepare(
      `INSERT INTO share_links (token, project_id, label, show_prices, allow_variant_switch, created_at, expires_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
    ).run(
      token,
      req.params.id,
      parsed.data.label,
      parsed.data.showPrices ? 1 : 0,
      parsed.data.allowVariantSwitch ? 1 : 0,
      createdAt,
      expiresAt,
    );

    const link: ShareLink = {
      token,
      projectId: req.params.id,
      label: parsed.data.label,
      showPrices: parsed.data.showPrices,
      allowVariantSwitch: parsed.data.allowVariantSwitch,
      createdAt,
      expiresAt,
      revokedAt: null,
    };

    return reply.code(201).send(link);
  });

  // Revoke a share link
  app.delete<{ Params: { id: string; token: string } }>(
    '/api/projects/:id/shares/:token',
    async (req, reply) => {
      const result = db
        .prepare(
          `UPDATE share_links
           SET revoked_at = ?
           WHERE token = ? AND project_id = ? AND revoked_at IS NULL`,
        )
        .run(new Date().toISOString(), req.params.token, req.params.id);

      if (result.changes === 0) {
        return reply.code(404).send({ error: 'Share link not found' });
      }
      return reply.code(204).send();
    },
  );

  // Public read-only shared project endpoint (no mutations ever accepted for share tokens)
  app.get<{ Params: { token: string } }>('/api/share/:token', async (req, reply) => {
    const row = db
      .prepare(
        `SELECT token, project_id, label, show_prices, allow_variant_switch, created_at, expires_at, revoked_at
         FROM share_links
         WHERE token = ?`,
      )
      .get(req.params.token) as ShareLinkRow | undefined;

    if (!row) {
      return reply.code(404).send({ error: 'Share link not found.' });
    }
    if (row.revoked_at !== null) {
      return reply.code(410).send({ error: 'This share link has been revoked.' });
    }
    if (row.expires_at !== null && Date.parse(row.expires_at) <= Date.now()) {
      return reply.code(410).send({ error: 'This share link has expired.' });
    }

    const projectRow = db
      .prepare('SELECT data_json FROM projects WHERE id = ?')
      .get(row.project_id) as { data_json: string } | undefined;

    if (!projectRow) {
      return reply.code(404).send({ error: 'Shared project no longer exists.' });
    }

    const share = rowToShareLink(row);
    const project = sanitizeProjectForShare(JSON.parse(projectRow.data_json) as Project, share);

    const materialRows = db
      .prepare('SELECT data_json FROM materials ORDER BY is_built_in ASC, name ASC')
      .all() as Array<{ data_json: string }>;
    const materials = materialRows.map((m) => JSON.parse(m.data_json) as MaterialPack);

    const payload: SharedProjectPayload = {
      share,
      project,
      materials,
    };
    return payload;
  });
}
