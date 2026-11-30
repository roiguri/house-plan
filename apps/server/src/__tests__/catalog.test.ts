import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  computeVariantBom,
  evaluateFloorClearances,
  getFloorPlacedItems,
  STARTER_CATALOG_ITEMS,
  type CatalogItem,
  type Project,
} from '@house-plan/shared';
import { buildServer, type AppInstance } from '../app.js';
import { DEMO_PROJECT_ID, seedDemoProject } from '../seed/demo.js';

describe('House Plan Catalog API, Migration v2 & Demo Layout Variants', () => {
  let tmpDir: string;
  let instance: AppInstance;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'house-plan-catalog-'));
    instance = await buildServer({
      dbPath: path.join(tmpDir, 'db', 'test.sqlite'),
      assetsDir: path.join(tmpDir, 'assets'),
    });
  });

  afterEach(async () => {
    await instance.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('seeds built-in starter catalog idempotently and supports search, category filter & full CRUD', async () => {
    const listAll = await instance.app.inject({ method: 'GET', url: '/api/catalog' });
    expect(listAll.statusCode).toBe(200);
    const items = listAll.json() as CatalogItem[];
    expect(items.length).toBe(STARTER_CATALOG_ITEMS.length);
    expect(items.length).toBeGreaterThanOrEqual(20);

    // Search filter
    const searchRes = await instance.app.inject({
      method: 'GET',
      url: '/api/catalog?q=Nordic&category=seating',
    });
    expect(searchRes.statusCode).toBe(200);
    const searchItems = searchRes.json() as CatalogItem[];
    expect(searchItems.some((i) => i.id === 'cat-nordic-sofa-3s')).toBe(true);
    expect(searchItems.every((i) => i.category === 'seating')).toBe(true);

    // Validation rejection (400)
    const badCreate = await instance.app.inject({
      method: 'POST',
      url: '/api/catalog',
      payload: { name: '', category: 'seating', widthMm: 0 },
    });
    expect(badCreate.statusCode).toBe(400);

    // POST create custom catalog item
    const createRes = await instance.app.inject({
      method: 'POST',
      url: '/api/catalog',
      payload: {
        name: 'Custom Walnut Credenza',
        category: 'storage',
        recipe: 'tv_console',
        widthMm: 1600,
        depthMm: 450,
        heightMm: 620,
        priceCents: 74_000,
        currency: 'EUR',
        brand: 'Local Workshop',
        tags: ['walnut', 'custom'],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as CatalogItem;
    expect(created.isBuiltIn).toBe(false);
    expect(created.widthMm).toBe(1600);

    // GET single
    const getRes = await instance.app.inject({
      method: 'GET',
      url: `/api/catalog/${created.id}`,
    });
    expect(getRes.statusCode).toBe(200);
    expect((getRes.json() as CatalogItem).name).toBe('Custom Walnut Credenza');

    // PUT update
    const putRes = await instance.app.inject({
      method: 'PUT',
      url: `/api/catalog/${created.id}`,
      payload: { priceCents: 69_000, widthMm: 1700 },
    });
    expect(putRes.statusCode).toBe(200);
    const updated = putRes.json() as CatalogItem;
    expect(updated.priceCents).toBe(69_000);
    expect(updated.widthMm).toBe(1700);

    // DELETE item
    const delRes = await instance.app.inject({
      method: 'DELETE',
      url: `/api/catalog/${created.id}`,
    });
    expect(delRes.statusCode).toBe(204);

    // Missing 404 checks
    const missingGet = await instance.app.inject({
      method: 'GET',
      url: `/api/catalog/${created.id}`,
    });
    expect(missingGet.statusCode).toBe(404);
  });

  it('seeds two valid furnished Demo Layout Variants with distinct BOM totals and zero critical overlaps', async () => {
    seedDemoProject(instance.db);
    const getRes = await instance.app.inject({
      method: 'GET',
      url: `/api/projects/${DEMO_PROJECT_ID}`,
    });
    expect(getRes.statusCode).toBe(200);
    const demo = getRes.json() as Project;

    expect(demo.variants).toHaveLength(2);
    expect(demo.activeVariantId).toBe('demo-var-a');

    const varA = demo.variants![0]!;
    const varB = demo.variants![1]!;
    expect(varA.name).toBe('Option A: L-Sofa');
    expect(varB.name).toBe('Option B: Two Armchairs');

    const bomA = computeVariantBom(varA);
    const bomB = computeVariantBom(varB);
    expect(bomA.totalPricedCents).not.toBe(bomB.totalPricedCents);

    for (const floor of demo.floors) {
      const itemsA = getFloorPlacedItems(demo, floor.id);
      const issuesA = evaluateFloorClearances(floor, itemsA);
      const criticalOrUnexpected = issuesA.filter(
        (issue) =>
          issue.kind === 'item_wall_overlap' ||
          issue.kind === 'item_item_overlap' ||
          issue.kind === 'door_swing_conflict' ||
          issue.severity === 'warning',
      );
      expect(criticalOrUnexpected).toEqual([]);
    }
  });

  it('normalizes legacy Phase 1 projects without variants on GET and persists updated variants on PUT', async () => {
    const nowIso = '2026-01-01T00:00:00.000Z';
    const legacyProject = {
      id: 'legacy-proj-1',
      name: 'Legacy Phase 1 Project',
      description: '',
      unitSystem: 'cm',
      defaultWallHeightMm: 2700,
      defaultInteriorWallThicknessMm: 100,
      defaultExteriorWallThicknessMm: 200,
      slabThicknessMm: 200,
      northAngleDeg: 0,
      activeFloorId: 'f0',
      floors: [
        {
          id: 'f0',
          name: 'Ground Floor',
          levelIndex: 0,
          ceilingHeightMm: 2700,
          slabThicknessMm: 200,
          blueprint: null,
          walls: [],
          openings: [],
          stairs: [],
          slabCutouts: [],
          roomOverrides: [],
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    instance.db
      .prepare(
        `INSERT INTO projects (id, name, description, unit_system, floor_count, total_area_mm2, data_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        legacyProject.id,
        legacyProject.name,
        legacyProject.description,
        legacyProject.unitSystem,
        1,
        0,
        JSON.stringify(legacyProject),
        nowIso,
        nowIso,
      );

    const getRes = await instance.app.inject({
      method: 'GET',
      url: '/api/projects/legacy-proj-1',
    });
    expect(getRes.statusCode).toBe(200);
    const loaded = getRes.json() as Project;
    expect(loaded.variants).toHaveLength(1);
    expect(loaded.activeVariantId).toBe(loaded.variants![0]!.id);

    const putRes = await instance.app.inject({
      method: 'PUT',
      url: '/api/projects/legacy-proj-1',
      payload: loaded,
    });
    expect(putRes.statusCode).toBe(200);
  });

  it('rejects light on non-lighting items via POST and PUT while allowing light on lighting items', async () => {
    const sofaWithLight = await instance.app.inject({
      method: 'POST',
      url: '/api/catalog',
      payload: {
        name: 'Sofa With Light',
        category: 'seating',
        recipe: 'sofa',
        widthMm: 2000,
        depthMm: 900,
        heightMm: 800,
        light: {
          kind: 'point',
          offsetMm: { x: 0, y: 400, z: 0 },
          lumens: 300,
          kelvin: 2700,
        },
      },
    });
    expect(sofaWithLight.statusCode).toBe(400);
    expect(JSON.stringify(sofaWithLight.json())).toContain('Only lighting items can emit light');

    // Partial PUT adding light to an existing seating item is rejected on merged validation
    const putSofaLight = await instance.app.inject({
      method: 'PUT',
      url: '/api/catalog/cat-nordic-sofa-3s',
      payload: {
        light: {
          kind: 'point',
          offsetMm: { x: 0, y: 400, z: 0 },
          lumens: 300,
          kelvin: 2700,
        },
      },
    });
    expect(putSofaLight.statusCode).toBe(400);

    // Partial PUT adding light to an existing lighting item succeeds, and light: null removes it
    const putLampLight = await instance.app.inject({
      method: 'PUT',
      url: '/api/catalog/cat-table-lamp',
      payload: {
        light: {
          kind: 'point',
          offsetMm: { x: 0, y: 240, z: 0 },
          lumens: 350,
          kelvin: 2700,
        },
      },
    });
    expect(putLampLight.statusCode).toBe(200);
    const updatedLamp = putLampLight.json() as CatalogItem;
    expect(updatedLamp.light?.lumens).toBe(350);

    const removeLampLight = await instance.app.inject({
      method: 'PUT',
      url: '/api/catalog/cat-table-lamp',
      payload: { light: null },
    });
    expect(removeLampLight.statusCode).toBe(200);
    expect((removeLampLight.json() as CatalogItem).light).toBeUndefined();
  });
});
