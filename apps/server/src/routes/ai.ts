import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  AssetJobSchema,
  CatalogItemSchema,
  convertAutoTraceToFloorDraft,
  type AssetJob,
  type CatalogItem,
  type Project,
} from '@house-plan/shared';
import {
  autoTraceDraftWalls,
  extractFurnitureFromPhoto,
  getAiProvidersStatus,
  runImageTo3DProvider,
} from '../ai/providers.js';

const VisionItemRequestSchema = z.object({
  photoUrl: z.string().min(1).optional(),
  imageBase64: z.string().min(1).optional(),
  mimeType: z.string().min(1).optional(),
  hintText: z.string().max(300).optional(),
  originalFileName: z.string().max(200).optional(),
});

const AutoTraceRequestSchema = z.object({
  projectId: z.string().min(1),
  floorId: z.string().min(1),
  hintText: z.string().max(300).optional(),
});

const CreateImageTo3DJobSchema = z.object({
  catalogItemId: z.string().min(1).optional(),
  sourcePhotoUrl: z.string().min(1),
  promptHint: z.string().max(300).optional(),
  widthMm: z.number().int().positive(),
  depthMm: z.number().int().positive(),
  heightMm: z.number().int().positive(),
  primaryColor: z.string().min(4).max(32).default('#E4DDD2'),
  accentColor: z.string().min(4).max(32).default('#C7A27C'),
});

interface JobRow {
  id: string;
  data_json: string;
}

function resolveLocalAssetPath(assetsDir: string, assetUrl: string): string | null {
  if (!assetUrl.startsWith('/assets/')) return null;
  const rel = assetUrl.slice('/assets/'.length);
  const abs = path.resolve(assetsDir, rel);
  const base = path.resolve(assetsDir);
  if (!abs.startsWith(base + path.sep)) return null;
  return abs;
}

function guessMimeFromExt(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'image/png';
}

export function registerAiRoutes(
  app: FastifyInstance,
  db: Database.Database,
  assetsDir: string,
): void {
  let closing = false;
  app.addHook('onClose', async () => {
    closing = true;
  });

  const saveJob = (job: AssetJob) => {
    if (closing) return;
    db.prepare(
      `INSERT INTO asset_jobs (id, kind, status, provider, catalog_item_id, data_json, created_at, updated_at)
       VALUES (@id, @kind, @status, @provider, @catalogItemId, @dataJson, @createdAt, @updatedAt)
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         data_json = excluded.data_json,
         updated_at = excluded.updated_at`,
    ).run({
      id: job.id,
      kind: job.kind,
      status: job.status,
      provider: job.provider,
      catalogItemId: job.catalogItemId ?? null,
      dataJson: JSON.stringify(job),
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    });
  };

  app.get('/api/ai/status', async () => {
    return getAiProvidersStatus();
  });

  app.post('/api/ai/vision-item', async (req, reply) => {
    const parsed = VisionItemRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid vision extraction payload',
        details: parsed.error.flatten(),
      });
    }

    let imageBuffer: Buffer | undefined;
    let mimeType = parsed.data.mimeType;

    if (parsed.data.imageBase64) {
      imageBuffer = Buffer.from(parsed.data.imageBase64, 'base64');
    } else if (parsed.data.photoUrl) {
      const localPath = resolveLocalAssetPath(assetsDir, parsed.data.photoUrl);
      if (localPath) {
        try {
          imageBuffer = await fs.readFile(localPath);
          mimeType = mimeType ?? guessMimeFromExt(localPath);
        } catch {
          // Leave buffer undefined if missing
        }
      }
    }

    try {
      const proposal = await extractFurnitureFromPhoto({
        imageBuffer,
        mimeType,
        photoUrl: parsed.data.photoUrl,
        hintText: parsed.data.hintText,
        originalFileName: parsed.data.originalFileName,
      });
      return proposal;
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : 'Vision item extraction failed.',
      });
    }
  });

  app.post('/api/ai/auto-trace-walls', async (req, reply) => {
    const parsed = AutoTraceRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid auto-trace payload',
        details: parsed.error.flatten(),
      });
    }

    const projectRow = db
      .prepare('SELECT data_json FROM projects WHERE id = ?')
      .get(parsed.data.projectId) as { data_json: string } | undefined;
    if (!projectRow) {
      return reply.code(404).send({ error: 'Project not found' });
    }

    const project = JSON.parse(projectRow.data_json) as Project;
    const floor = project.floors.find((f) => f.id === parsed.data.floorId);
    if (!floor) {
      return reply.code(404).send({ error: 'Floor not found' });
    }
    if (!floor.blueprint) {
      return reply.code(400).send({ error: 'Upload and calibrate a blueprint image first.' });
    }

    let imageBuffer: Buffer | undefined;
    let mimeType: string | undefined;
    const bpPath = resolveLocalAssetPath(assetsDir, floor.blueprint.url);
    if (bpPath) {
      try {
        imageBuffer = await fs.readFile(bpPath);
        mimeType = guessMimeFromExt(bpPath);
      } catch {
        // Offline / external mock fallback
      }
    }

    try {
      const proposal = await autoTraceDraftWalls({
        imageBuffer,
        mimeType,
        hintText: parsed.data.hintText,
      });
      const draft = convertAutoTraceToFloorDraft(proposal, floor.blueprint, {
        idPrefix: `trace-${Date.now().toString(36)}`,
        wallHeightMm: floor.ceilingHeightMm,
        exteriorThicknessMm: project.defaultExteriorWallThicknessMm,
        interiorThicknessMm: project.defaultInteriorWallThicknessMm,
      });
      return { proposal, draft };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : 'Auto-trace walls failed.',
      });
    }
  });

  app.post('/api/ai/jobs/image-to-3d', async (req, reply) => {
    const parsed = CreateImageTo3DJobSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid 3D generation job payload',
        details: parsed.error.flatten(),
      });
    }

    const status = getAiProvidersStatus();
    const nowIso = new Date().toISOString();
    const job: AssetJob = AssetJobSchema.parse({
      id: `job-${crypto.randomUUID()}`,
      kind: 'image_to_3d',
      status: 'queued',
      provider: status.imageTo3DConfigured ? status.imageTo3DProvider : 'mock',
      catalogItemId: parsed.data.catalogItemId,
      sourcePhotoUrl: parsed.data.sourcePhotoUrl,
      promptHint: parsed.data.promptHint,
      widthMm: parsed.data.widthMm,
      depthMm: parsed.data.depthMm,
      heightMm: parsed.data.heightMm,
      primaryColor: parsed.data.primaryColor,
      accentColor: parsed.data.accentColor,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    saveJob(job);

    if (job.catalogItemId) {
      const row = db
        .prepare('SELECT data_json FROM catalog_items WHERE id = ?')
        .get(job.catalogItemId) as { data_json: string } | undefined;
      if (row) {
        const cat = JSON.parse(row.data_json) as CatalogItem;
        const nextCat = CatalogItemSchema.parse({
          ...cat,
          pendingMeshJobId: job.id,
          updatedAt: nowIso,
        });
        db.prepare('UPDATE catalog_items SET data_json = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(nextCat),
          nowIso,
          cat.id,
        );
      }
    }

    // Fire background job asynchronously without blocking HTTP 202 response
    void (async () => {
      let currentJob: AssetJob = { ...job };
      const updateStage = (nextStatus: AssetJob['status']) => {
        if (closing) return;
        currentJob = {
          ...currentJob,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        };
        try {
          saveJob(currentJob);
        } catch {
          // Ignore if DB closed mid-shutdown
        }
      };

      try {
        let sourceBuffer: Buffer | undefined;
        let sourceMime: string | undefined;
        const localPath = resolveLocalAssetPath(assetsDir, job.sourcePhotoUrl);
        if (localPath) {
          sourceBuffer = await fs.readFile(localPath).catch(() => undefined);
          if (sourceBuffer) sourceMime = guessMimeFromExt(localPath);
        }

        const modelAsset = await runImageTo3DProvider({
          assetsDir,
          sourcePhotoBuffer: sourceBuffer,
          sourceMimeType: sourceMime,
          widthMm: job.widthMm,
          depthMm: job.depthMm,
          heightMm: job.heightMm,
          primaryColor: job.primaryColor,
          accentColor: job.accentColor,
          hintText: job.promptHint,
          onProgress: (st) => updateStage(st),
        });

        if (closing) return;
        const doneIso = new Date().toISOString();
        currentJob = AssetJobSchema.parse({
          ...currentJob,
          status: 'ready',
          resultModelAsset: modelAsset,
          updatedAt: doneIso,
        });
        saveJob(currentJob);

        if (currentJob.catalogItemId) {
          const row = db
            .prepare('SELECT data_json FROM catalog_items WHERE id = ?')
            .get(currentJob.catalogItemId) as { data_json: string } | undefined;
          if (row) {
            const cat = JSON.parse(row.data_json) as CatalogItem;
            const nextCat = CatalogItemSchema.parse({
              ...cat,
              renderMode: 'mesh_glb',
              modelAsset,
              pendingMeshJobId: undefined,
              updatedAt: doneIso,
            });
            db.prepare('UPDATE catalog_items SET data_json = ?, updated_at = ? WHERE id = ?').run(
              JSON.stringify(nextCat),
              doneIso,
              cat.id,
            );
          }
        }
      } catch (err) {
        if (closing) return;
        const failIso = new Date().toISOString();
        currentJob = {
          ...currentJob,
          status: 'failed',
          errorMessage: err instanceof Error ? err.message : '3D generation job failed.',
          updatedAt: failIso,
        };
        try {
          saveJob(currentJob);
        } catch {
          // Ignore DB close race
        }
      }
    })();

    return reply.code(202).send(job);
  });

  app.get('/api/ai/jobs', async () => {
    const rows = db
      .prepare('SELECT id, data_json FROM asset_jobs ORDER BY updated_at DESC LIMIT 30')
      .all() as JobRow[];
    return rows.map((r) => JSON.parse(r.data_json) as AssetJob);
  });

  app.get<{ Params: { id: string } }>('/api/ai/jobs/:id', async (req, reply) => {
    const row = db
      .prepare('SELECT id, data_json FROM asset_jobs WHERE id = ?')
      .get(req.params.id) as JobRow | undefined;
    if (!row) {
      return reply.code(404).send({ error: 'Job not found' });
    }
    return JSON.parse(row.data_json) as AssetJob;
  });
}
