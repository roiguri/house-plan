import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AssetJobSchema,
  CatalogItemSchema,
  CleanExtractResultSchema,
  CompanionInfoSchema,
  MobileInboxItemSchema,
  SceneDetectionResultSchema,
  VisionItemProposalSchema,
  VisionSceneProposalSchema,
  detectRooms,
  type AutoTraceWallsProposal,
  type BlueprintUnderlay,
  type CatalogItem,
  type Project,
} from '@house-plan/shared';
import type { AutoTraceFloorDraft } from '@house-plan/shared';
import { buildServer, type AppInstance } from '../app.js';
import { buildMockSculptedGlb, inspectGlbBuffer } from '../assets/glbUtils.js';

function createMultipartPayload(
  fieldName: string,
  filename: string,
  mimeType: string,
  content: Buffer,
  extraFields: Record<string, string> = {},
): { body: Buffer; boundary: string } {
  const boundary = '----HousePlanPhase3Boundary9d3a1f';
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

const PNG_1X1 = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

describe('House Plan Phase 3 Server APIs — Assets, Vision AI, Async 3D Jobs, Auto-Trace & Mobile Companion', () => {
  let tmpDir: string;
  let instance: AppInstance;
  let prevMockEnv: string | undefined;

  beforeEach(async () => {
    prevMockEnv = process.env.HOUSE_PLAN_AI_MOCK;
    process.env.HOUSE_PLAN_AI_MOCK = '1';
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'house-plan-phase3-'));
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

  it('uploads photos and validates valid/invalid .glb and .obj models', async () => {
    const photoMp = createMultipartPayload('file', 'sideboard.png', 'image/png', PNG_1X1);
    const photoRes = await instance.app.inject({
      method: 'POST',
      url: '/api/assets/photos',
      headers: { 'content-type': `multipart/form-data; boundary=${photoMp.boundary}` },
      payload: photoMp.body,
    });
    expect(photoRes.statusCode).toBe(201);
    const uploadedPhoto = photoRes.json() as { url: string; fileSizeBytes: number };
    expect(uploadedPhoto.url).toMatch(/^\/assets\/uploads\/.+\.png$/);

    // Reject malformed GLB
    const badGlb = createMultipartPayload('file', 'broken.glb', 'model/gltf-binary', Buffer.from('NOTAGLB'));
    const badGlbRes = await instance.app.inject({
      method: 'POST',
      url: '/api/assets/models',
      headers: { 'content-type': `multipart/form-data; boundary=${badGlb.boundary}` },
      payload: badGlb.body,
    });
    expect(badGlbRes.statusCode).toBe(400);

    // Accept valid binary GLB
    const glbBytes = buildMockSculptedGlb({
      widthMm: 900,
      depthMm: 850,
      heightMm: 780,
      primaryColor: '#E4DDD2',
      accentColor: '#C7A27C',
    });
    const goodGlb = createMultipartPayload('file', 'chair.glb', 'model/gltf-binary', glbBytes);
    const goodGlbRes = await instance.app.inject({
      method: 'POST',
      url: '/api/assets/models',
      headers: { 'content-type': `multipart/form-data; boundary=${goodGlb.boundary}` },
      payload: goodGlb.body,
    });
    expect(goodGlbRes.statusCode).toBe(201);
    const modelJson = goodGlbRes.json() as { url: string; triangleCount: number; format: string };
    expect(modelJson.format).toBe('glb');
    expect(modelJson.triangleCount).toBeGreaterThan(20);
    expect(modelJson.url).toMatch(/^\/assets\/models\/.+\.glb$/);

    // Accept valid OBJ
    const objBytes = Buffer.from(
      'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1 2 3 4\n',
      'utf8',
    );
    const goodObj = createMultipartPayload('file', 'panel.obj', 'text/plain', objBytes);
    const goodObjRes = await instance.app.inject({
      method: 'POST',
      url: '/api/assets/models',
      headers: { 'content-type': `multipart/form-data; boundary=${goodObj.boundary}` },
      payload: goodObj.body,
    });
    expect(goodObjRes.statusCode).toBe(201);
    expect((goodObjRes.json() as { triangleCount: number }).triangleCount).toBe(2);
  });

  it('extracts compound, photo-mapped & async 3D mesh jobs with automatic catalog hot-swap', async () => {
    const statusRes = await instance.app.inject({ method: 'GET', url: '/api/ai/status' });
    expect(statusRes.statusCode).toBe(200);
    expect((statusRes.json() as { mockFallbackActive: boolean }).mockFallbackActive).toBe(true);

    const photoMp = createMultipartPayload('file', 'armchair.png', 'image/png', PNG_1X1);
    const photoRes = await instance.app.inject({
      method: 'POST',
      url: '/api/assets/photos',
      headers: { 'content-type': `multipart/form-data; boundary=${photoMp.boundary}` },
      payload: photoMp.body,
    });
    const photoUrl = (photoRes.json() as { url: string }).url;

    const sideboardRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/vision-item',
      payload: { photoUrl, hintText: 'Oak Sideboard 180cm' },
    });
    expect(sideboardRes.statusCode).toBe(200);
    const sideboardProp = VisionItemProposalSchema.parse(sideboardRes.json());
    expect(sideboardProp.recommendedMode).toBe('compound');
    expect(sideboardProp.compoundParts.length).toBeGreaterThanOrEqual(4);

    const rugRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/vision-item',
      payload: { photoUrl, hintText: 'Nordic Wool Rug' },
    });
    expect(rugRes.statusCode).toBe(200);
    const rugProp = VisionItemProposalSchema.parse(rugRes.json());
    expect(rugProp.recommendedMode).toBe('photo_mapped');
    expect(rugProp.photoTextureUrl).toBe(photoUrl);

    const detectRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/detect-scene',
      payload: { photoUrl, hintText: 'Living room interior scene' },
    });
    expect(detectRes.statusCode).toBe(200);
    const detectedScene = SceneDetectionResultSchema.parse(detectRes.json());
    const detectedShelf = detectedScene.items.find((it) => it.recipe === 'bookshelf');
    expect(detectedShelf).toBeDefined();
    expect(detectedShelf?.recommendedMode).toBe('photo_mapped');

    const focusedRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/vision-item',
      payload: {
        photoUrl,
        bboxNorm: detectedShelf!.bboxNorm,
        selectedLabel: detectedShelf!.label,
        preferredMode: 'photo_mapped',
      },
    });
    expect(focusedRes.statusCode).toBe(200);
    const focusedShelf = VisionItemProposalSchema.parse(focusedRes.json());
    expect(focusedShelf.recommendedMode).toBe('photo_mapped');
    expect(focusedShelf.photoTextureUrl).toBe(photoUrl);
    expect(focusedShelf.recipe).toBe('bookshelf');

    const sceneRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/vision-scene',
      payload: { photoUrl, hintText: 'Living room interior scene' },
    });
    expect(sceneRes.statusCode).toBe(200);
    const sceneProp = VisionSceneProposalSchema.parse(sceneRes.json());
    expect(sceneProp.items.length).toBeGreaterThanOrEqual(3);
    expect(sceneProp.items.every((it) => Boolean(it.bboxNorm))).toBe(true);
    const detectedRug = sceneProp.items.find((it) => it.recipe === 'rug');
    expect(detectedRug?.surfaceQuadNorm?.length).toBe(4);
    expect(detectedRug?.isOccluded).toBe(true);

    const cleanRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/clean-extract',
      payload: {
        photoUrl,
        itemName: detectedRug!.name,
        recipe: 'rug',
        mode: 'flat_texture',
        bboxNorm: detectedRug!.bboxNorm,
        occlusionNote: detectedRug!.occlusionNote,
        widthMm: detectedRug!.widthMm,
        depthMm: detectedRug!.depthMm,
      },
    });
    expect(cleanRes.statusCode).toBe(200);
    const cleanResult = CleanExtractResultSchema.parse(cleanRes.json());
    expect(cleanResult.cleanedImageUrl).toMatch(/^\/assets\/uploads\/ai-clean-.+\.png$/);
    const cleanServe = await instance.app.inject({
      method: 'GET',
      url: cleanResult.cleanedImageUrl,
    });
    expect(cleanServe.statusCode).toBe(200);

    // Create catalog item first, then kick off async Image-to-3D upgrade linked to it
    const catRes = await instance.app.inject({
      method: 'POST',
      url: '/api/catalog',
      payload: {
        name: 'Showroom Boucle Armchair',
        category: 'seating',
        recipe: 'armchair',
        widthMm: 820,
        depthMm: 840,
        heightMm: 790,
        renderMode: 'compound',
        sourcePhotoUrl: photoUrl,
      },
    });
    expect(catRes.statusCode).toBe(201);
    const createdItem = catRes.json() as CatalogItem;

    const jobRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/jobs/image-to-3d',
      payload: {
        catalogItemId: createdItem.id,
        sourcePhotoUrl: photoUrl,
        promptHint: 'Showroom Boucle Armchair',
        widthMm: 820,
        depthMm: 840,
        heightMm: 790,
      },
    });
    expect(jobRes.statusCode).toBe(202);
    let job = AssetJobSchema.parse(jobRes.json());

    for (let i = 0; i < 30 && job.status !== 'ready' && job.status !== 'failed'; i++) {
      await new Promise((r) => setTimeout(r, 25));
      const poll = await instance.app.inject({ method: 'GET', url: `/api/ai/jobs/${job.id}` });
      job = AssetJobSchema.parse(poll.json());
    }

    expect(job.status).toBe('ready');
    expect(job.resultModelAsset?.url).toMatch(/^\/assets\/models\/.+\.glb$/);

    // Verify generated GLB serves over /assets and passes binary glTF inspection
    const glbServe = await instance.app.inject({ method: 'GET', url: job.resultModelAsset!.url });
    expect(glbServe.statusCode).toBe(200);
    const inspected = inspectGlbBuffer(glbServe.rawPayload);
    expect(inspected.triangleCount).toBeGreaterThan(20);

    // Verify linked catalog item was hot-swapped automatically to mesh_glb
    const refreshedCatRes = await instance.app.inject({
      method: 'GET',
      url: `/api/catalog/${createdItem.id}`,
    });
    const refreshed = CatalogItemSchema.parse(refreshedCatRes.json());
    expect(refreshed.renderMode).toBe('mesh_glb');
    expect(refreshed.modelAsset?.url).toBe(job.resultModelAsset?.url);
    expect(refreshed.pendingMeshJobId).toBeUndefined();
  });

  it('auto-traces draft walls from a calibrated blueprint and closes rooms cleanly', async () => {
    const projRes = await instance.app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: 'Trace Test Home' },
    });
    const project = projRes.json() as Project;
    const floor = project.floors[0]!;

    const bpMp = createMultipartPayload('file', 'sketch.png', 'image/png', PNG_1X1, {
      widthPx: '1200',
      heightPx: '900',
    });
    const bpUpload = await instance.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/blueprints`,
      headers: { 'content-type': `multipart/form-data; boundary=${bpMp.boundary}` },
      payload: bpMp.body,
    });
    const uploadedBp = bpUpload.json() as { assetId: string; url: string };

    const blueprint: BlueprintUnderlay = {
      assetId: uploadedBp.assetId,
      url: uploadedBp.url,
      originalFileName: 'sketch.png',
      imageWidthPx: 1200,
      imageHeightPx: 900,
      mmPerPixel: 10,
      offsetXMm: 0,
      offsetZMm: 0,
      rotationDeg: 0,
      opacity: 0.5,
      visible: true,
      locked: true,
    };

    await instance.app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}`,
      payload: {
        ...project,
        floors: [{ ...floor, blueprint }],
      },
    });

    const traceRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/auto-trace-walls',
      payload: { projectId: project.id, floorId: floor.id },
    });
    expect(traceRes.statusCode).toBe(200);
    const body = traceRes.json() as {
      proposal: AutoTraceWallsProposal;
      draft: AutoTraceFloorDraft;
    };
    expect(body.draft.walls.length).toBeGreaterThanOrEqual(5);
    expect(body.draft.openings.length).toBeGreaterThanOrEqual(2);
    const detected = detectRooms(body.draft.walls, body.draft.roomOverrides);
    expect(detected.length).toBe(2);
  });

  it('supports LAN Mobile Companion info and phone photo upload inbox flow', async () => {
    const infoRes = await instance.app.inject({ method: 'GET', url: '/api/companion/info' });
    expect(infoRes.statusCode).toBe(200);
    const info = CompanionInfoSchema.parse(infoRes.json());
    expect(info.recommendedUrl).toContain('/mobile');

    const uploadMp = createMultipartPayload(
      'file',
      'showroom-chair.jpg',
      'image/jpeg',
      PNG_1X1,
      {
        kind: 'furniture_photo',
        label: 'Showroom Oak Chair',
        price: '240',
        currency: 'EUR',
        store: 'Nordic Showroom',
        autoExtract: 'true',
      },
    );
    const uploadRes = await instance.app.inject({
      method: 'POST',
      url: '/api/companion/inbox',
      headers: { 'content-type': `multipart/form-data; boundary=${uploadMp.boundary}` },
      payload: uploadMp.body,
    });
    expect(uploadRes.statusCode).toBe(201);
    const inboxItem = MobileInboxItemSchema.parse(uploadRes.json());
    expect(inboxItem.status).toBe('pending');
    expect(inboxItem.proposal?.recipe).toBe('armchair');
    expect(inboxItem.proposal?.priceCents).toBe(24_000);

    const listRes = await instance.app.inject({ method: 'GET', url: '/api/companion/inbox' });
    expect(listRes.statusCode).toBe(200);
    expect((listRes.json() as unknown[]).length).toBe(1);

    const patchRes = await instance.app.inject({
      method: 'PATCH',
      url: `/api/companion/inbox/${inboxItem.id}`,
      payload: { status: 'imported' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect((patchRes.json() as { status: string }).status).toBe('imported');
  });

  it('generates a non-destructive AI enhancement preview for a catalog item without mutating the original', async () => {
    const listRes = await instance.app.inject({ method: 'GET', url: '/api/catalog' });
    expect(listRes.statusCode).toBe(200);
    const firstItem = (listRes.json() as CatalogItem[])[0]!;

    const enhanceRes = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/enhance-catalog-item',
      payload: {
        catalogItemId: firstItem.id,
        prompt: 'Warm walnut finish with brushed brass handles',
        keepDimensions: true,
      },
    });
    expect(enhanceRes.statusCode).toBe(200);
    const proposal = enhanceRes.json() as {
      name: string;
      widthMm: number;
      depthMm: number;
      heightMm: number;
      compoundParts: unknown[];
      provider: string;
    };
    expect(proposal.widthMm).toBe(firstItem.widthMm);
    expect(proposal.depthMm).toBe(firstItem.depthMm);
    expect(proposal.heightMm).toBe(firstItem.heightMm);
    expect(proposal.compoundParts.length).toBeGreaterThan(0);

    // Original catalog item in SQLite must remain untouched
    const checkRes = await instance.app.inject({
      method: 'GET',
      url: `/api/catalog/${firstItem.id}`,
    });
    expect(checkRes.statusCode).toBe(200);
    const after = checkRes.json() as CatalogItem;
    expect(after.name).toBe(firstItem.name);
    expect(after.primaryColor).toBe(firstItem.primaryColor);
  });

  it('round-trips the plants category through AI vision item extraction mock', async () => {
    const res = await instance.app.inject({
      method: 'POST',
      url: '/api/ai/vision-item',
      payload: {
        hintText: 'Indoor Olive Tree plant in terracotta pot',
        selectedLabel: 'Olive Tree',
        preferredMode: 'shape_3d',
      },
    });
    expect(res.statusCode).toBe(200);
    const proposal = res.json() as { category: string; recipe: string };
    expect(proposal.category).toBe('plants');
    expect(proposal.recipe).toBe('plant');
  });
});
