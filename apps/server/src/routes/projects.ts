import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import {
  CreateProjectInputSchema,
  ProjectSchema,
  createDefaultProject,
  ensureProjectVariants,
  type Project,
  type ProjectSummary,
} from '@house-plan/shared';
import { seedDemoProject, upsertProjectRow } from '../seed/demo.js';

const ALLOWED_BLUEPRINT_MIMES = new Map<string, string>([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/webp', '.webp'],
]);

interface ProjectRow {
  id: string;
  name: string;
  description: string;
  unit_system: ProjectSummary['unitSystem'];
  floor_count: number;
  total_area_mm2: number;
  data_json: string;
  created_at: string;
  updated_at: string;
}

export function registerProjectRoutes(
  app: FastifyInstance,
  db: Database.Database,
  assetsDir: string,
): void {
  app.get('/api/health', async () => {
    return { status: 'ok', service: 'house-plan-server' };
  });

  app.get('/api/projects', async () => {
    const rows = db
      .prepare(
        `SELECT id, name, description, unit_system, floor_count, total_area_mm2, created_at, updated_at
         FROM projects ORDER BY updated_at DESC`,
      )
      .all() as Omit<ProjectRow, 'data_json'>[];

    return rows.map<ProjectSummary>((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      unitSystem: r.unit_system,
      floorCount: r.floor_count,
      totalAreaMm2: r.total_area_mm2,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  });

  app.post('/api/projects', async (req, reply) => {
    const parsed = CreateProjectInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid project creation payload',
        details: parsed.error.flatten(),
      });
    }

    const id = crypto.randomUUID();
    const project = createDefaultProject(id, parsed.data);
    upsertProjectRow(db, project);
    return reply.code(201).send(project);
  });

  app.post('/api/projects/demo', async (_req, reply) => {
    const summary = seedDemoProject(db);
    const row = db
      .prepare('SELECT data_json FROM projects WHERE id = ?')
      .get(summary.id) as { data_json: string } | undefined;
    if (!row) {
      return reply.code(500).send({ error: 'Failed to seed demo project' });
    }
    return reply.code(200).send(JSON.parse(row.data_json) as Project);
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const row = db
      .prepare('SELECT data_json FROM projects WHERE id = ?')
      .get(req.params.id) as { data_json: string } | undefined;

    if (!row) {
      return reply.code(404).send({ error: 'Project not found' });
    }
    return ensureProjectVariants(JSON.parse(row.data_json) as Project);
  });

  app.put<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const rawBody =
      typeof req.body === 'object' && req.body !== null
        ? ({ ...req.body } as Record<string, unknown>)
        : {};

    const rawIfMatch = req.headers['if-match'];
    const ifMatchHeader = (Array.isArray(rawIfMatch) ? rawIfMatch[0] : rawIfMatch)
      ?.trim()
      .replace(/^"(.*)"$/, '$1');
    const bodyUpdatedAt =
      typeof rawBody.updatedAt === 'string' && rawBody.updatedAt.trim().length > 0
        ? rawBody.updatedAt.trim()
        : undefined;
    const baseVersion =
      ifMatchHeader && ifMatchHeader.length > 0 ? ifMatchHeader : bodyUpdatedAt ?? null;

    if (baseVersion === null) {
      req.log.warn(
        { projectId: req.params.id },
        'PUT /api/projects/:id received without If-Match header or body.updatedAt; allowing unconditional overwrite',
      );
    }

    type PutTxResult =
      | { kind: 'not_found' }
      | { kind: 'conflict'; current: Project }
      | { kind: 'invalid'; details: unknown }
      | { kind: 'ok'; project: Project };

    const executePut = db.transaction((): PutTxResult => {
      const existing = db
        .prepare('SELECT id, created_at, updated_at, data_json FROM projects WHERE id = ?')
        .get(req.params.id) as
        | { id: string; created_at: string; updated_at: string; data_json: string }
        | undefined;

      if (!existing) {
        return { kind: 'not_found' };
      }

      if (baseVersion !== null && baseVersion !== existing.updated_at) {
        return {
          kind: 'conflict',
          current: ensureProjectVariants(JSON.parse(existing.data_json) as Project),
        };
      }

      let nextUpdatedAt = new Date().toISOString();
      if (nextUpdatedAt <= existing.updated_at) {
        const existingMs = Date.parse(existing.updated_at);
        nextUpdatedAt = new Date((Number.isFinite(existingMs) ? existingMs : Date.now()) + 1).toISOString();
      }

      const candidate = {
        ...rawBody,
        id: req.params.id,
        createdAt: existing.created_at,
        updatedAt: nextUpdatedAt,
      };

      const parsed = ProjectSchema.safeParse(candidate);
      if (!parsed.success) {
        return { kind: 'invalid', details: parsed.error.flatten() };
      }

      upsertProjectRow(db, parsed.data);
      return { kind: 'ok', project: parsed.data };
    });

    const result = executePut();
    if (result.kind === 'not_found') {
      return reply.code(404).send({ error: 'Project not found' });
    }
    if (result.kind === 'conflict') {
      return reply.code(409).send({ error: 'conflict', current: result.current });
    }
    if (result.kind === 'invalid') {
      return reply.code(400).send({
        error: 'Invalid project payload',
        details: result.details,
      });
    }
    return result.project;
  });

  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const existing = db
      .prepare('SELECT id FROM projects WHERE id = ?')
      .get(req.params.id) as { id: string } | undefined;

    if (!existing) {
      return reply.code(404).send({ error: 'Project not found' });
    }

    const assetRows = db
      .prepare('SELECT file_path FROM assets WHERE project_id = ?')
      .all(req.params.id) as Array<{ file_path: string }>;

    db.prepare('DELETE FROM projects WHERE id = ?').run(req.params.id);

    for (const asset of assetRows) {
      await fs.rm(asset.file_path, { force: true }).catch(() => undefined);
    }

    return reply.code(204).send();
  });

  app.post<{ Params: { id: string } }>('/api/projects/:id/blueprints', async (req, reply) => {
    const existing = db
      .prepare('SELECT id FROM projects WHERE id = ?')
      .get(req.params.id) as { id: string } | undefined;

    if (!existing) {
      return reply.code(404).send({ error: 'Project not found' });
    }

    const part = await req.file();
    if (!part) {
      return reply.code(400).send({ error: 'Blueprint image file is required' });
    }

    const ext = ALLOWED_BLUEPRINT_MIMES.get(part.mimetype.toLowerCase());
    if (!ext) {
      // Drain stream so Fastify finishes cleanly
      part.file.resume();
      return reply.code(400).send({
        error: `Unsupported blueprint mime type "${part.mimetype}". Allowed: PNG, JPEG, WebP.`,
      });
    }

    const fileBuffer = await part.toBuffer();
    const assetId = crypto.randomUUID();
    const safeFileName = `${assetId}${ext}`;
    const blueprintDir = path.join(assetsDir, 'blueprints');
    await fs.mkdir(blueprintDir, { recursive: true });
    const destPath = path.join(blueprintDir, safeFileName);
    await fs.writeFile(destPath, fileBuffer);

    const fields = part.fields as Record<string, { value?: string } | undefined>;
    const rawWidth = Number(fields.widthPx?.value ?? 0);
    const rawHeight = Number(fields.heightPx?.value ?? 0);
    const widthPx = Number.isInteger(rawWidth) && rawWidth > 0 ? rawWidth : null;
    const heightPx = Number.isInteger(rawHeight) && rawHeight > 0 ? rawHeight : null;
    const originalFileName =
      typeof fields.originalName?.value === 'string' && fields.originalName.value.trim().length > 0
        ? fields.originalName.value.trim()
        : path.basename(part.filename || `blueprint${ext}`);

    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO assets (id, project_id, kind, original_name, mime_type, file_path, width_px, height_px, created_at)
       VALUES (?, ?, 'blueprint', ?, ?, ?, ?, ?, ?)`,
    ).run(
      assetId,
      req.params.id,
      originalFileName,
      part.mimetype.toLowerCase(),
      destPath,
      widthPx,
      heightPx,
      nowIso,
    );

    return reply.code(201).send({
      assetId,
      url: `/assets/blueprints/${safeFileName}`,
      originalFileName,
      widthPx,
      heightPx,
    });
  });
}
