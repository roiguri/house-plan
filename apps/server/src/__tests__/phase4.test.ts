import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MaterialPackSchema, ProjectSchema, type Project } from '@house-plan/shared';
import { buildServer, type AppInstance } from '../app.js';

const PNG_1X1 = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

function createMultipart(
  filename: string,
  mimeType: string,
  content: Buffer,
  fields: Record<string, string>,
): { body: Buffer; boundary: string } {
  const boundary = '----HousePlanPhase4MatBoundary8a2c';
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`,
        'utf8',
      ),
    );
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
      'utf8',
    ),
  );
  parts.push(content);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));
  return { body: Buffer.concat(parts), boundary };
}

describe('House Plan Phase 4 Server APIs — PBR Materials, Custom Tile Photos, CC0 Cache & Project Persistence', () => {
  let tmpDir: string;
  let instance: AppInstance;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'house-plan-p4-test-'));
    instance = await buildServer({
      dbPath: path.join(tmpDir, 'db', 'test.sqlite'),
      assetsDir: path.join(tmpDir, 'assets'),
    });
  });

  afterEach(async () => {
    await instance.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('seeds starter PBR materials, uploads custom tile photos, and caches CC0 textures', async () => {
    const listRes = await instance.app.inject({ method: 'GET', url: '/api/materials' });
    expect(listRes.statusCode).toBe(200);
    const list = listRes.json() as unknown[];
    expect(list.length).toBeGreaterThanOrEqual(10);

    // Upload custom photo-to-material (60x120 cm travertine tile with 2mm grout)
    const mp = createMultipart('travertine.png', 'image/png', PNG_1X1, {
      name: 'Showroom Travertine 60×120',
      category: 'tile',
      tileWidthMm: '600',
      tileHeightMm: '1200',
      groutWidthMm: '2',
      groutColorHex: '#C4B9A5',
      roughness: '0.38',
      colorHex: '#DDD4C3',
    });
    const uploadRes = await instance.app.inject({
      method: 'POST',
      url: '/api/materials/custom-photo',
      headers: { 'content-type': `multipart/form-data; boundary=${mp.boundary}` },
      payload: mp.body,
    });
    expect(uploadRes.statusCode).toBe(201);
    const customMat = MaterialPackSchema.parse(uploadRes.json());
    expect(customMat.tileWidthMm).toBe(600);
    expect(customMat.tileHeightMm).toBe(1200);
    expect(customMat.diffuseUrl).toMatch(/^\/assets\/materials\/mat-.+\.png$/);

    const serveRes = await instance.app.inject({ method: 'GET', url: customMat.diffuseUrl! });
    expect(serveRes.statusCode).toBe(200);

    // CC0 search & download cache
    const searchRes = await instance.app.inject({
      method: 'GET',
      url: '/api/materials/cc0/search?category=wood',
    });
    expect(searchRes.statusCode).toBe(200);
    const cc0Hits = searchRes.json() as Array<{ cc0AssetId: string; downloaded: boolean }>;
    expect(cc0Hits.length).toBeGreaterThanOrEqual(1);
    expect(cc0Hits[0]!.downloaded).toBe(false);

    const dlRes = await instance.app.inject({
      method: 'POST',
      url: '/api/materials/cc0/download',
      payload: { cc0AssetId: cc0Hits[0]!.cc0AssetId },
    });
    expect(dlRes.statusCode).toBe(201);
    const cc0Mat = MaterialPackSchema.parse(dlRes.json());
    expect(cc0Mat.source).toBe('cc0');
    const cc0Serve = await instance.app.inject({ method: 'GET', url: cc0Mat.diffuseUrl! });
    expect(cc0Serve.statusCode).toBe(200);

    // Built-in delete is blocked; custom delete succeeds and cleans file
    const builtInDel = await instance.app.inject({
      method: 'DELETE',
      url: '/api/materials/mat-plaster-warm',
    });
    expect(builtInDel.statusCode).toBe(403);

    const customDel = await instance.app.inject({
      method: 'DELETE',
      url: `/api/materials/${customMat.id}`,
    });
    expect(customDel.statusCode).toBe(204);
  });

  it('persists Phase 4 sunSettings, surface finishes, droppedCeilings, columns, lights, and mepPoints on projects', async () => {
    const createRes = await instance.app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: 'Phase 4 Residence', starterRoom: { widthMm: 6000, depthMm: 4500 } },
    });
    expect(createRes.statusCode).toBe(201);
    const proj = createRes.json() as Project;
    const floor = proj.floors[0]!;

    const updated: Project = {
      ...proj,
      northAngleDeg: 35,
      sunSettings: {
        timeOfDayHours: 16.5,
        intensity: 1.5,
        environmentPreset: 'golden_hour',
        shadowsEnabled: true,
      },
      floors: [
        {
          ...floor,
          roomOverrides: floor.roomOverrides.map((r) => ({
            ...r,
            floorMaterialId: 'mat-tile-travertine',
            baseboardMaterialId: 'mat-tile-travertine',
            baseboardHeightMm: 100,
          })),
          droppedCeilings: [
            {
              id: 'soffit-1',
              name: 'Kitchen Bulkhead',
              position: { x: 0, z: -1500 },
              widthMm: 3600,
              depthMm: 900,
              ceilingHeightMm: 2350,
            },
          ],
          columns: [
            {
              id: 'col-1',
              position: { x: -2800, z: -2050 },
              widthMm: 350,
              depthMm: 350,
              heightMm: 2700,
              rotationDeg: 0,
              label: 'Corner Pillar',
            },
          ],
          lights: [
            {
              id: 'light-1',
              name: 'Kitchen Island Pendant',
              kind: 'pendant',
              position: { x: 0, z: 0 },
              elevationMm: 2150,
              lumens: 1100,
              kelvin: 3000,
              beamAngleDeg: 85,
              enabled: true,
            },
          ],
          mepPoints: [
            {
              id: 'mep-1',
              kind: 'outlet',
              label: 'Double Outlet',
              position: { x: -2900, z: 400 },
              elevationMm: 300,
              circuit: 'Circuit E-04',
              spec: '230V · 16A',
            },
          ],
        },
      ],
    };

    const putRes = await instance.app.inject({
      method: 'PUT',
      url: `/api/projects/${proj.id}`,
      payload: updated,
    });
    expect(putRes.statusCode).toBe(200);
    const saved = ProjectSchema.parse(putRes.json());
    expect(saved.sunSettings?.environmentPreset).toBe('golden_hour');
    expect(saved.floors[0]!.droppedCeilings?.[0]?.ceilingHeightMm).toBe(2350);
    expect(saved.floors[0]!.columns?.[0]?.widthMm).toBe(350);
    expect(saved.floors[0]!.lights?.[0]?.kelvin).toBe(3000);
    expect(saved.floors[0]!.mepPoints?.[0]?.elevationMm).toBe(300);
  });
});
