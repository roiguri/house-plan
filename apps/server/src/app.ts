import fs from 'node:fs';
import path from 'node:path';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { ensureAssetDirs, loadConfig } from './config.js';
import { openDatabase } from './db/database.js';
import { registerAiRoutes } from './routes/ai.js';
import { registerAssetRoutes } from './routes/assets.js';
import { registerCatalogRoutes, seedStarterCatalog } from './routes/catalog.js';
import { registerCompanionRoutes } from './routes/companion.js';
import { registerDoorPresetRoutes } from './routes/doorPresets.js';
import { registerWindowPresetRoutes } from './routes/windowPresets.js';
import { registerMaterialRoutes, seedStarterMaterials } from './routes/materials.js';
import { registerProjectRoutes } from './routes/projects.js';
import { registerShareRoutes } from './routes/shares.js';
import { registerHaExportRoutes } from './routes/haExport.js';

export interface BuildServerOptions {
  dbPath?: string;
  assetsDir?: string;
  webDistDir?: string | null;
  logger?: boolean;
}

export interface AppInstance {
  app: FastifyInstance;
  db: Database.Database;
  assetsDir: string;
}

export async function buildServer(options: BuildServerOptions = {}): Promise<AppInstance> {
  const defaults = loadConfig();
  const dbPath = options.dbPath ?? defaults.dbPath;
  const assetsDir = options.assetsDir ?? defaults.assetsDir;

  ensureAssetDirs(assetsDir);
  const db = openDatabase(dbPath);
  seedStarterCatalog(db);
  seedStarterMaterials(db);

  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 10 * 1024 * 1024,
  });

  await app.register(cors, { origin: true });
  await app.register(multipart, {
    limits: {
      fileSize: 25 * 1024 * 1024,
      files: 1,
    },
  });
  await app.register(fastifyStatic, {
    root: assetsDir,
    prefix: '/assets/',
  });

  registerProjectRoutes(app, db, assetsDir);
  registerCatalogRoutes(app, db);
  registerDoorPresetRoutes(app, db);
  registerWindowPresetRoutes(app, db);
  registerMaterialRoutes(app, db, assetsDir);
  registerAssetRoutes(app, assetsDir);
  registerAiRoutes(app, db, assetsDir);
  registerCompanionRoutes(app, db, assetsDir);
  registerShareRoutes(app, db);
  registerHaExportRoutes(app, db, assetsDir);

  const webDistDir =
    options.webDistDir === undefined ? defaults.webDistDir : options.webDistDir;
  if (webDistDir && fs.existsSync(path.join(webDistDir, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      decorateReply: false,
      wildcard: false,
    });

    const indexHtmlPath = path.join(webDistDir, 'index.html');
    app.setNotFoundHandler((req, reply) => {
      if (
        req.method !== 'GET' ||
        req.url.startsWith('/api/') ||
        req.url === '/api' ||
        req.url.startsWith('/assets/')
      ) {
        return reply.code(404).send({ error: 'Not found' });
      }
      const html = fs.readFileSync(indexHtmlPath, 'utf8');
      return reply
        .code(200)
        .header('Content-Type', 'text/html; charset=utf-8')
        .header('Cache-Control', 'no-cache')
        .send(html);
    });
  }

  app.addHook('onClose', async () => {
    db.close();
  });

  return { app, db, assetsDir };
}
