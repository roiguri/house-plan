import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PlacedItem, Project } from '@house-plan/shared';
import { buildServer, type AppInstance } from '../app.js';

function makePlacedItem(overrides: Partial<PlacedItem> & { id: string; name: string; floorId: string }): PlacedItem {
  return {
    catalogItemId: 'cat-test',
    category: 'storage',
    recipe: 'generic_box',
    position: { x: 1000, z: 1000 },
    elevationMm: 0,
    rotationDeg: 0,
    widthMm: 500,
    depthMm: 400,
    heightMm: 700,
    mountType: 'floor',
    primaryColor: '#E4DDD2',
    accentColor: '#C7A27C',
    currency: 'ILS',
    clearanceZones: {},
    ownership: 'owned',
    visibleOnPlan: true,
    ...overrides,
  };
}

describe('Project plannedChanges persistence & sanitization', () => {
  let tmpDir: string;
  let instance: AppInstance;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'house-plan-planned-'));
    instance = await buildServer({
      dbPath: path.join(tmpDir, 'db', 'test.sqlite'),
      assetsDir: path.join(tmpDir, 'assets'),
    });
  });

  afterEach(async () => {
    await instance.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('persists valid plannedChanges across save and reload', async () => {
    const createRes = await instance.app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: 'Bedroom Plan', starterRoom: { widthMm: 4000, depthMm: 4000 } },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as Project;
    const floorId = created.floors[0]!.id;

    const bag = makePlacedItem({ id: 'item-bag', name: 'KLUNKA bag', floorId, ownership: 'owned' });
    const mirror = makePlacedItem({
      id: 'item-mirror',
      name: 'Leaning mirror',
      floorId,
      ownership: 'owned',
      position: { x: 1200, z: 1000 },
    });
    const hamper = makePlacedItem({
      id: 'item-hamper',
      name: 'Twin laundry hamper',
      floorId,
      ownership: 'to_buy',
      plannedChanges: {
        replaces: [{ itemId: 'item-bag', fate: 'store' }],
        moves: [{ itemId: 'item-mirror', position: { x: 1200, z: 600 }, rotationDeg: 0 }],
      },
    });

    const updatedPayload: Project = {
      ...created,
      variants: [{ id: created.variants![0]!.id, name: created.variants![0]!.name, items: [bag, mirror, hamper] }],
    };

    const putRes = await instance.app.inject({
      method: 'PUT',
      url: `/api/projects/${created.id}`,
      payload: updatedPayload,
    });
    expect(putRes.statusCode).toBe(200);

    const getRes = await instance.app.inject({
      method: 'GET',
      url: `/api/projects/${created.id}`,
    });
    expect(getRes.statusCode).toBe(200);
    const reloaded = getRes.json() as Project;
    const reloadedHamper = reloaded.variants![0]!.items.find((i) => i.id === 'item-hamper')!;
    expect(reloadedHamper.plannedChanges).toEqual({
      replaces: [{ itemId: 'item-bag', fate: 'store' }],
      moves: [{ itemId: 'item-mirror', position: { x: 1200, z: 600 }, rotationDeg: 0 }],
    });
  });

  it('sanitizes invalid plannedChanges references on save without returning 400', async () => {
    const createRes = await instance.app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: 'Sanitize Test', starterRoom: { widthMm: 4000, depthMm: 4000 } },
    });
    const created = createRes.json() as Project;
    const floorId = created.floors[0]!.id;

    const bag = makePlacedItem({ id: 'item-bag', name: 'KLUNKA bag', floorId, ownership: 'owned' });
    const otherToBuy = makePlacedItem({ id: 'item-other', name: 'Other', floorId, ownership: 'to_buy' });
    const hamper = makePlacedItem({
      id: 'item-hamper',
      name: 'Twin hamper',
      floorId,
      ownership: 'to_buy',
      plannedChanges: {
        replaces: [
          { itemId: 'item-bag', fate: 'store' },
          { itemId: 'item-nonexistent', fate: 'discard' },
          { itemId: 'item-hamper', fate: 'sell' },
          { itemId: 'item-other', fate: 'give_away' },
        ],
        moves: [
          { itemId: 'item-bag', position: { x: 1500, z: 1500 }, rotationDeg: 90 },
          { itemId: 'item-ghost', position: { x: 1600, z: 1600 }, rotationDeg: 0 },
        ],
      },
    });

    const putRes = await instance.app.inject({
      method: 'PUT',
      url: `/api/projects/${created.id}`,
      payload: {
        ...created,
        variants: [
          {
            id: created.variants![0]!.id,
            name: created.variants![0]!.name,
            items: [bag, otherToBuy, hamper],
          },
        ],
      },
    });
    expect(putRes.statusCode).toBe(200);
    const saved = putRes.json() as Project;
    const savedHamper = saved.variants![0]!.items.find((i) => i.id === 'item-hamper')!;
    expect(savedHamper.plannedChanges).toEqual({
      replaces: [{ itemId: 'item-bag', fate: 'store' }],
    });
  });
});
