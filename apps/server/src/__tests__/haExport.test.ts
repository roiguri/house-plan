import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createDefaultProject, type Project } from '@house-plan/shared';
import { buildServer } from '../app.js';
import { upsertProjectRow } from '../seed/demo.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'house-plan-ha-export-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Home Assistant floorplan export routes', () => {
  it('exports 2D SVG and normalized entity percentages for linked items, lights, and MEP points', async () => {
    const tmp = createTempDir();
    const { app, db } = await buildServer({
      dbPath: path.join(tmp, 'test.sqlite'),
      assetsDir: path.join(tmp, 'assets'),
      webDistDir: null,
    });

    try {
      const project: Project = createDefaultProject('ha-test-proj', {
        name: 'Test Apartment',
        description: '',
        unitSystem: 'cm',
      });
      const floor = project.floors[0]!;
      floor.walls = [
        { id: 'w1', start: { x: 0, z: 0 }, end: { x: 4000, z: 0 }, thicknessMm: 120, heightMm: 2700, kind: 'exterior' },
        { id: 'w2', start: { x: 4000, z: 0 }, end: { x: 4000, z: 3000 }, thicknessMm: 120, heightMm: 2700, kind: 'exterior' },
        { id: 'w3', start: { x: 4000, z: 3000 }, end: { x: 0, z: 3000 }, thicknessMm: 120, heightMm: 2700, kind: 'exterior' },
        { id: 'w4', start: { x: 0, z: 3000 }, end: { x: 0, z: 0 }, thicknessMm: 120, heightMm: 2700, kind: 'exterior' },
      ];
      floor.lights = [
        {
          id: 'l1',
          name: 'Ceiling Lamp',
          kind: 'pendant',
          position: { x: 2000, z: 1500 },
          elevationMm: 2500,
          lumens: 800,
          kelvin: 3000,
          beamAngleDeg: 75,
          enabled: true,
          haEntityId: 'light.living_room',
        },
      ];
      floor.mepPoints = [
        {
          id: 'm1',
          kind: 'switch',
          label: 'Main Boiler',
          position: { x: 500, z: 500 },
          elevationMm: 1200,
          haEntityId: 'switch.main_boiler',
        },
      ];

      upsertProjectRow(db, project);

      const jsonRes = await app.inject({
        method: 'GET',
        url: '/api/projects/ha-test-proj/ha-floorplan?theme=dark',
      });
      expect(jsonRes.statusCode).toBe(200);
      const body = jsonRes.json();
      expect(body.projectId).toBe('ha-test-proj');
      expect(body.theme).toBe('dark');
      expect(body.svg).toContain('<svg');
      expect(body.entities).toHaveLength(2);
      expect(body.entities.map((e: { entityId: string }) => e.entityId).sort()).toEqual([
        'light.living_room',
        'switch.main_boiler',
      ]);
      for (const pin of body.entities) {
        expect(pin.leftPct).toBeGreaterThan(0);
        expect(pin.leftPct).toBeLessThan(100);
        expect(pin.topPct).toBeGreaterThan(0);
        expect(pin.topPct).toBeLessThan(100);
      }

      const svgRes = await app.inject({
        method: 'GET',
        url: '/api/projects/ha-test-proj/ha-floorplan.svg',
      });
      expect(svgRes.statusCode).toBe(200);
      expect(svgRes.headers['content-type']).toContain('image/svg+xml');
      expect(svgRes.body).toContain('<svg');

      // Upload a rendered 2D PNG + exact millimeter bounds and verify pixel-exact projection
      const boundary = '----haTestBoundary';
      const boundsJson = JSON.stringify({
        floorId: floor.id,
        minX: 0,
        maxX: 4000,
        minZ: 0,
        maxZ: 3000,
        widthPx: 1600,
        heightPx: 1200,
      });
      const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const multipartBody = Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="bounds"\r\n\r\n${boundsJson}\r\n` +
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="ha-floorplan.png"\r\nContent-Type: image/png\r\n\r\n`,
        ),
        fakePng,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      const putRes = await app.inject({
        method: 'PUT',
        url: '/api/projects/ha-test-proj/ha-floorplan-render',
        headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
        payload: multipartBody,
      });
      expect(putRes.statusCode).toBe(200);

      const pngRes = await app.inject({
        method: 'GET',
        url: '/api/projects/ha-test-proj/ha-floorplan.png',
      });
      expect(pngRes.statusCode).toBe(200);
      expect(pngRes.headers['content-type']).toContain('image/png');

      const jsonAfterPng = await app.inject({
        method: 'GET',
        url: '/api/projects/ha-test-proj/ha-floorplan',
      });
      expect(jsonAfterPng.statusCode).toBe(200);
      const bodyPng = jsonAfterPng.json();
      expect(bodyPng.renderKind).toBe('png');
      const lightPin = bodyPng.entities.find(
        (e: { entityId: string }) => e.entityId === 'light.living_room',
      );
      expect(lightPin.leftPct).toBe(50);
      expect(lightPin.topPct).toBe(50);
    } finally {
      await app.close();
      db.close();
    }
  });

  it('returns 404 for unknown project', async () => {
    const tmp = createTempDir();
    const { app, db } = await buildServer({
      dbPath: path.join(tmp, 'test.sqlite'),
      assetsDir: path.join(tmp, 'assets'),
      webDistDir: null,
    });
    try {
      const res = await app.inject({ method: 'GET', url: '/api/projects/missing/ha-floorplan' });
      expect(res.statusCode).toBe(404);
    } finally {
      await app.close();
      db.close();
    }
  });
});
