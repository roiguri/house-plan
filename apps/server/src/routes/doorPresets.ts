import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import {
  CreateDoorPresetInputSchema,
  DoorPresetSchema,
  type DoorPreset,
} from '@house-plan/shared';

interface DoorPresetRow {
  id: string;
  name: string;
  data_json: string;
  created_at: string;
}

export function registerDoorPresetRoutes(app: FastifyInstance, db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS door_presets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      data_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  app.get('/api/door-presets', async () => {
    const rows = db
      .prepare('SELECT id, name, data_json, created_at FROM door_presets ORDER BY created_at DESC')
      .all() as DoorPresetRow[];

    const presets: DoorPreset[] = [];
    for (const row of rows) {
      try {
        const parsed = DoorPresetSchema.safeParse(JSON.parse(row.data_json));
        if (parsed.success) presets.push(parsed.data);
      } catch {
        // Ignore malformed legacy rows
      }
    }
    return presets;
  });

  app.post('/api/door-presets', async (req, reply) => {
    const parsed = CreateDoorPresetInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid door preset payload',
        details: parsed.error.flatten(),
      });
    }

    const now = new Date().toISOString();
    const preset: DoorPreset = DoorPresetSchema.parse({
      ...parsed.data,
      id: `door-${crypto.randomUUID()}`,
      createdAt: now,
    });

    db.prepare(
      'INSERT INTO door_presets (id, name, data_json, created_at) VALUES (?, ?, ?, ?)',
    ).run(preset.id, preset.name, JSON.stringify(preset), preset.createdAt);

    return reply.code(201).send(preset);
  });

  app.delete<{ Params: { id: string } }>('/api/door-presets/:id', async (req, reply) => {
    const res = db.prepare('DELETE FROM door_presets WHERE id = ?').run(req.params.id);
    if (res.changes === 0) {
      return reply.code(404).send({ error: 'Door preset not found' });
    }
    return { deleted: true, id: req.params.id };
  });
}
