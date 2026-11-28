import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const thisDir = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(thisDir, '../../..');

dotenv.config({ path: path.join(REPO_ROOT, '.env'), quiet: true });

export interface ServerConfig {
  port: number;
  host: string;
  dataDir: string;
  dbPath: string;
  assetsDir: string;
}

export function loadConfig(): ServerConfig {
  const port = Number(process.env.PORT ?? 3001);
  const host = process.env.HOST ?? '127.0.0.1';
  const rawDataDir = process.env.DATA_DIR ?? './data';
  const dataDir = path.isAbsolute(rawDataDir) ? rawDataDir : path.resolve(REPO_ROOT, rawDataDir);

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3001,
    host,
    dataDir,
    dbPath: path.join(dataDir, 'db', 'house-plan.sqlite'),
    assetsDir: path.join(dataDir, 'assets'),
  };
}

export function ensureAssetDirs(assetsDir: string): void {
  for (const sub of ['blueprints', 'models', 'materials', 'renders', 'uploads']) {
    fs.mkdirSync(path.join(assetsDir, sub), { recursive: true });
  }
}
