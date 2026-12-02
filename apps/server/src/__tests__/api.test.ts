import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectRooms, getEffectiveSlabCutouts, type Project } from '@house-plan/shared';
import { buildServer, type AppInstance } from '../app.js';
import { DEMO_PROJECT_ID, seedDemoProject } from '../seed/demo.js';

function createMultipartPayload(
  fieldName: string,
  filename: string,
  mimeType: string,
  content: Buffer,
  extraFields: Record<string, string> = {},
): { body: Buffer; boundary: string } {
  const boundary = '----HousePlanTestBoundary7f8a9c';
  const parts: Buffer[] = [];

  for (const [k, v] of Object.entries(extraFields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`,
        'utf8',
      ),
    );
  }

  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
      'utf8',
    ),
  );
  parts.push(content);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));

  return { body: Buffer.concat(parts), boundary };
}

describe('House Plan Fastify + SQLite API', () => {
  let tmpDir: string;
  let instance: AppInstance;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'house-plan-api-'));
    instance = await buildServer({
      dbPath: path.join(tmpDir, 'db', 'test.sqlite'),
      assetsDir: path.join(tmpDir, 'assets'),
    });
  });

  afterEach(async () => {
    await instance.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns health status and supports full Project CRUD with validation', async () => {
    const health = await instance.app.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toEqual({ status: 'ok', service: 'house-plan-server' });

    const invalid = await instance.app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: '' },
    });
    expect(invalid.statusCode).toBe(400);

    const createdRes = await instance.app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: {
        name: 'Family Apartment Plan',
        unitSystem: 'cm',
        starterRoom: { widthMm: 6000, depthMm: 4500 },
      },
    });
    expect(createdRes.statusCode).toBe(201);
    const created = createdRes.json() as Project;
    expect(created.name).toBe('Family Apartment Plan');
    expect(created.floors).toHaveLength(1);
    expect(created.floors[0]!.walls).toHaveLength(4);

    const listRes = await instance.app.inject({ method: 'GET', url: '/api/projects' });
    expect(listRes.statusCode).toBe(200);
    const summaries = listRes.json();
    expect(summaries).toHaveLength(1);
    expect(summaries[0].totalAreaMm2).toBe(27_000_000);

    const updatedProject: Project = {
      ...created,
      name: 'Family Apartment Updated',
    };
    const putRes = await instance.app.inject({
      method: 'PUT',
      url: `/api/projects/${created.id}`,
      payload: updatedProject,
    });
    expect(putRes.statusCode).toBe(200);
    expect((putRes.json() as Project).name).toBe('Family Apartment Updated');

    const delRes = await instance.app.inject({
      method: 'DELETE',
      url: `/api/projects/${created.id}`,
    });
    expect(delRes.statusCode).toBe(204);

    const missingRes = await instance.app.inject({
      method: 'GET',
      url: `/api/projects/${created.id}`,
    });
    expect(missingRes.statusCode).toBe(404);
  });

  it('uploads blueprint PNG, serves static asset, and removes file on project delete', async () => {
    const createdRes = await instance.app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: 'Blueprint House' },
    });
    const project = createdRes.json() as Project;

    // Minimal valid 1x1 PNG bytes
    const pngBytes = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex',
    );
    const { body, boundary } = createMultipartPayload('file', 'plan.png', 'image/png', pngBytes, {
      widthPx: '2480',
      heightPx: '1754',
      originalName: 'ground_floor_plan.pdf',
    });

    const uploadRes = await instance.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/blueprints`,
      headers: {
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: body,
    });
    expect(uploadRes.statusCode).toBe(201);
    const uploaded = uploadRes.json();
    expect(uploaded.url).toMatch(/^\/assets\/blueprints\/.+\.png$/);
    expect(uploaded.widthPx).toBe(2480);
    expect(uploaded.heightPx).toBe(1754);
    expect(uploaded.originalFileName).toBe('ground_floor_plan.pdf');

    const staticRes = await instance.app.inject({ method: 'GET', url: uploaded.url });
    expect(staticRes.statusCode).toBe(200);
    expect(staticRes.rawPayload.length).toBe(pngBytes.length);

    const diskFile = path.join(instance.assetsDir, 'blueprints', path.basename(uploaded.url));
    expect(fs.existsSync(diskFile)).toBe(true);

    const delRes = await instance.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}`,
    });
    expect(delRes.statusCode).toBe(204);
    expect(fs.existsSync(diskFile)).toBe(false);
  });

  it('seeds the two-story demo fixture idempotently with valid rooms and auto stairwell cutout', async () => {
    seedDemoProject(instance.db);
    seedDemoProject(instance.db);

    const listRes = await instance.app.inject({ method: 'GET', url: '/api/projects' });
    expect(listRes.statusCode).toBe(200);
    const list = listRes.json();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(DEMO_PROJECT_ID);

    const getRes = await instance.app.inject({
      method: 'GET',
      url: `/api/projects/${DEMO_PROJECT_ID}`,
    });
    const demo = getRes.json() as Project;
    expect(demo.floors).toHaveLength(2);

    const gfRooms = detectRooms(demo.floors[0]!.walls, demo.floors[0]!.roomOverrides);
    const sfRooms = detectRooms(demo.floors[1]!.walls, demo.floors[1]!.roomOverrides);
    expect(gfRooms.length).toBeGreaterThanOrEqual(4);
    expect(sfRooms.length).toBeGreaterThanOrEqual(5);

    const sfCutouts = getEffectiveSlabCutouts(demo.floors[1]!, demo.floors[0]!);
    expect(sfCutouts).toHaveLength(1);
    expect(sfCutouts[0]!.label).toBe('Stairwell');
  });

  it('enforces optimistic concurrency on PUT /api/projects/:id (409 on stale base, 200 on match or omitted base)', async () => {
    const createdRes = await instance.app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: 'Conflict Guard Plan' },
    });
    expect(createdRes.statusCode).toBe(201);
    const v1 = createdRes.json() as Project;

    // Matching If-Match -> 200 and strictly newer updatedAt
    const put1 = await instance.app.inject({
      method: 'PUT',
      url: `/api/projects/${v1.id}`,
      headers: { 'if-match': v1.updatedAt },
      payload: { ...v1, name: 'Version Two' },
    });
    expect(put1.statusCode).toBe(200);
    const v2 = put1.json() as Project;
    expect(v2.name).toBe('Version Two');
    expect(v2.updatedAt > v1.updatedAt).toBe(true);

    // Stale body.updatedAt (no If-Match) -> 409 with current stored project
    const staleBodyPut = await instance.app.inject({
      method: 'PUT',
      url: `/api/projects/${v1.id}`,
      payload: { ...v1, name: 'Stale Overwrite Attempt' },
    });
    expect(staleBodyPut.statusCode).toBe(409);
    const conflictBody = staleBodyPut.json() as { error: string; current: Project };
    expect(conflictBody.error).toBe('conflict');
    expect(conflictBody.current.name).toBe('Version Two');
    expect(conflictBody.current.updatedAt).toBe(v2.updatedAt);

    // Stale If-Match header -> 409 even if body has v2.updatedAt
    const staleHeaderPut = await instance.app.inject({
      method: 'PUT',
      url: `/api/projects/${v1.id}`,
      headers: { 'if-match': v1.updatedAt },
      payload: { ...v2, name: 'Stale Header Attempt' },
    });
    expect(staleHeaderPut.statusCode).toBe(409);

    // Omitting both If-Match and body.updatedAt -> 200 (backward compatible)
    const { updatedAt: _omit, ...withoutUpdatedAt } = v2;
    void _omit;
    const noBasePut = await instance.app.inject({
      method: 'PUT',
      url: `/api/projects/${v1.id}`,
      payload: { ...withoutUpdatedAt, name: 'Legacy Script Save' },
    });
    expect(noBasePut.statusCode).toBe(200);
    const v3 = noBasePut.json() as Project;
    expect(v3.name).toBe('Legacy Script Save');
    expect(v3.updatedAt > v2.updatedAt).toBe(true);
  });

  it('serves built web PWA static files and SPA fallback while keeping /api 404s intact', async () => {
    const webDist = path.join(tmpDir, 'web-dist');
    fs.mkdirSync(webDist, { recursive: true });
    fs.writeFileSync(path.join(webDist, 'index.html'), '<!doctype html><html><body>SPA</body></html>');
    fs.writeFileSync(path.join(webDist, 'manifest.webmanifest'), '{"name":"House Plan"}');

    const prodInstance = await buildServer({
      dbPath: path.join(tmpDir, 'db', 'prod-test.sqlite'),
      assetsDir: path.join(tmpDir, 'prod-assets'),
      webDistDir: webDist,
    });
    try {
      const rootRes = await prodInstance.app.inject({ method: 'GET', url: '/' });
      expect(rootRes.statusCode).toBe(200);
      expect(rootRes.body).toContain('SPA');

      const mobileRes = await prodInstance.app.inject({ method: 'GET', url: '/mobile' });
      expect(mobileRes.statusCode).toBe(200);
      expect(mobileRes.body).toContain('SPA');

      const manifestRes = await prodInstance.app.inject({ method: 'GET', url: '/manifest.webmanifest' });
      expect(manifestRes.statusCode).toBe(200);
      expect(manifestRes.json()).toEqual({ name: 'House Plan' });

      const missingApi = await prodInstance.app.inject({ method: 'GET', url: '/api/nonexistent' });
      expect(missingApi.statusCode).toBe(404);
      expect(missingApi.json()).toEqual({ error: 'Not found' });
    } finally {
      await prodInstance.app.close();
    }
  });

  it('supports named view-only share links with price/variant sanitization and revocation', async () => {
    seedDemoProject(instance.db);

    // Create a restricted link (prices hidden, variant switching off)
    const createRes = await instance.app.inject({
      method: 'POST',
      url: `/api/projects/${DEMO_PROJECT_ID}/shares`,
      payload: {
        label: 'Contractor',
        showPrices: false,
        allowVariantSwitch: false,
        expiresInDays: 7,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const link = createRes.json() as {
      token: string;
      label: string;
      showPrices: boolean;
      allowVariantSwitch: boolean;
      expiresAt: string | null;
    };
    expect(link.label).toBe('Contractor');
    expect(link.showPrices).toBe(false);
    expect(link.allowVariantSwitch).toBe(false);
    expect(link.expiresAt).not.toBeNull();

    // List active links
    const listRes = await instance.app.inject({
      method: 'GET',
      url: `/api/projects/${DEMO_PROJECT_ID}/shares`,
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json()).toHaveLength(1);

    // Public GET /api/share/:token sanitizes prices and locks variants
    const sharedRes = await instance.app.inject({
      method: 'GET',
      url: `/api/share/${link.token}`,
    });
    expect(sharedRes.statusCode).toBe(200);
    const sharedPayload = sharedRes.json() as {
      project: Project;
      materials: unknown[];
    };
    const sharedVariants = sharedPayload.project.variants ?? [];
    expect(sharedVariants).toHaveLength(1);
    expect(sharedPayload.materials.length).toBeGreaterThan(0);
    for (const item of sharedVariants[0]!.items) {
      expect(item.priceCents).toBeUndefined();
      expect(item.productUrl).toBeUndefined();
    }

    // Revoke link -> 204, then GET /api/share/:token -> 410 Gone
    const revokeRes = await instance.app.inject({
      method: 'DELETE',
      url: `/api/projects/${DEMO_PROJECT_ID}/shares/${link.token}`,
    });
    expect(revokeRes.statusCode).toBe(204);

    const revokedGet = await instance.app.inject({
      method: 'GET',
      url: `/api/share/${link.token}`,
    });
    expect(revokedGet.statusCode).toBe(410);
  });

  it('returns 2D floorplan previews (with lazy backfill) and supports 3D cover thumbnail upload/delete', async () => {
    seedDemoProject(instance.db);

    // Simulate a legacy row whose preview_json is NULL
    instance.db.prepare('UPDATE projects SET preview_json = NULL WHERE id = ?').run(DEMO_PROJECT_ID);

    const listRes = await instance.app.inject({ method: 'GET', url: '/api/projects' });
    expect(listRes.statusCode).toBe(200);
    const summaries = listRes.json() as Array<{
      id: string;
      preview: { walls: unknown[]; rooms: unknown[]; floorName: string } | null;
      thumbnailUrl: string | null;
    }>;
    const demoSummary = summaries.find((s) => s.id === DEMO_PROJECT_ID);
    expect(demoSummary).toBeDefined();
    expect(demoSummary!.preview).not.toBeNull();
    expect(demoSummary!.preview!.walls.length).toBeGreaterThan(0);
    expect(demoSummary!.preview!.rooms.length).toBeGreaterThan(0);
    expect(demoSummary!.thumbnailUrl).toBeNull();

    // Verify lazy backfill persisted preview_json
    const rowAfterBackfill = instance.db
      .prepare('SELECT preview_json FROM projects WHERE id = ?')
      .get(DEMO_PROJECT_ID) as { preview_json: string | null };
    expect(rowAfterBackfill.preview_json).not.toBeNull();

    // Upload a WebP cover thumbnail via multipart PUT
    const boundary = '----HousePlanThumbBoundary';
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="file"; filename="cover.png"\r\n` +
          `Content-Type: image/png\r\n\r\n`,
      ),
      fakePng,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const uploadRes = await instance.app.inject({
      method: 'PUT',
      url: `/api/projects/${DEMO_PROJECT_ID}/thumbnail`,
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    expect(uploadRes.statusCode).toBe(200);
    const { thumbnailUrl } = uploadRes.json() as { thumbnailUrl: string };
    expect(thumbnailUrl).toMatch(/^\/assets\/thumbnails\/.+\.png$/);

    // Static asset serves the uploaded thumbnail
    const assetRes = await instance.app.inject({ method: 'GET', url: thumbnailUrl });
    expect(assetRes.statusCode).toBe(200);

    // GET /api/projects now includes thumbnailUrl alongside preview
    const listWithThumb = await instance.app.inject({ method: 'GET', url: '/api/projects' });
    const updatedSummary = (
      listWithThumb.json() as Array<{ id: string; thumbnailUrl: string | null }>
    ).find((s) => s.id === DEMO_PROJECT_ID);
    expect(updatedSummary?.thumbnailUrl).toBe(thumbnailUrl);

    // DELETE thumbnail resets to null and removes file
    const delThumbRes = await instance.app.inject({
      method: 'DELETE',
      url: `/api/projects/${DEMO_PROJECT_ID}/thumbnail`,
    });
    expect(delThumbRes.statusCode).toBe(204);

    const missingAssetRes = await instance.app.inject({ method: 'GET', url: thumbnailUrl });
    expect(missingAssetRes.statusCode).toBe(404);
  });
});
