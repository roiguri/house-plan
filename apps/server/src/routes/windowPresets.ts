import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import {
  CreateWindowPresetInputSchema,
  WindowPresetSchema,
  type WindowPreset,
} from '@house-plan/shared';

interface WindowPresetRow {
  id: string;
  name: string;
  data_json: string;
  created_at: string;
}

export function registerWindowPresetRoutes(app: FastifyInstance, db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS window_presets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      data_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  app.get('/api/window-presets', async () => {
    const rows = db
      .prepare('SELECT id, name, data_json, created_at FROM window_presets ORDER BY created_at DESC')
      .all() as WindowPresetRow[];

    const presets: WindowPreset[] = [];
    for (const row of rows) {
      try {
        const parsed = WindowPresetSchema.safeParse(JSON.parse(row.data_json));
        if (parsed.success) presets.push(parsed.data);
      } catch {
        // Ignore malformed legacy rows
      }
    }
    return presets;
  });

  app.post('/api/window-presets', async (req, reply) => {
    const parsed = CreateWindowPresetInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid window preset payload',
        details: parsed.error.flatten(),
      });
    }

    const now = new Date().toISOString();
    const preset: WindowPreset = WindowPresetSchema.parse({
      ...parsed.data,
      id: `win-${crypto.randomUUID()}`,
      createdAt: now,
    });

    db.prepare(
      'INSERT INTO window_presets (id, name, data_json, created_at) VALUES (?, ?, ?, ?)',
    ).run(preset.id, preset.name, JSON.stringify(preset), preset.createdAt);

    return reply.code(201).send(preset);
  });

  app.delete<{ Params: { id: string } }>('/api/window-presets/:id', async (req, reply) => {
    const res = db.prepare('DELETE FROM window_presets WHERE id = ?').run(req.params.id);
    if (res.changes === 0) {
      return reply.code(404).send({ error: 'Window preset not found' });
    }
    return { deleted: true, id: req.params.id };
  });
}
