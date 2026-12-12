import type Database from 'better-sqlite3';

interface Migration {
  version: number;
  name: string;
  sql?: string;
  run?: (db: Database.Database) => void;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'init_projects_and_assets',
    sql: `
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        unit_system TEXT NOT NULL DEFAULT 'cm',
        floor_count INTEGER NOT NULL DEFAULT 1,
        total_area_mm2 INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_projects_updated_at ON projects(updated_at DESC);

      CREATE TABLE IF NOT EXISTS assets (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_path TEXT NOT NULL,
        width_px INTEGER,
        height_px INTEGER,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_assets_project_id ON assets(project_id);
    `,
  },
  {
    version: 2,
    name: 'add_catalog_items',
    sql: `
      CREATE TABLE IF NOT EXISTS catalog_items (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        recipe TEXT NOT NULL,
        width_mm INTEGER NOT NULL,
        depth_mm INTEGER NOT NULL,
        height_mm INTEGER NOT NULL,
        price_cents INTEGER,
        currency TEXT NOT NULL DEFAULT 'EUR',
        is_built_in INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_catalog_category ON catalog_items(category);
      CREATE INDEX IF NOT EXISTS idx_catalog_name ON catalog_items(name);
    `,
  },
  {
    version: 3,
    name: 'add_asset_jobs_and_mobile_uploads',
    sql: `
      CREATE TABLE IF NOT EXISTS asset_jobs (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        status TEXT NOT NULL,
        provider TEXT NOT NULL,
        catalog_item_id TEXT,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_asset_jobs_updated_at ON asset_jobs(updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_asset_jobs_catalog_item_id ON asset_jobs(catalog_item_id);

      CREATE TABLE IF NOT EXISTS mobile_uploads (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        status TEXT NOT NULL,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_mobile_uploads_created_at ON mobile_uploads(created_at DESC);
    `,
  },
  {
    version: 4,
    name: 'add_materials_table',
    sql: `
      CREATE TABLE IF NOT EXISTS materials (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        source TEXT NOT NULL,
        is_built_in INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_materials_category ON materials(category);
      CREATE INDEX IF NOT EXISTS idx_materials_source ON materials(source);
    `,
  },
  {
    version: 5,
    name: 'share_links',
    sql: `
      CREATE TABLE IF NOT EXISTS share_links (
        token TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        label TEXT NOT NULL,
        show_prices INTEGER NOT NULL DEFAULT 0,
        allow_variant_switch INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        expires_at TEXT,
        revoked_at TEXT,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_share_links_project_id ON share_links(project_id);
    `,
  },
  {
    version: 6,
    name: 'add_project_previews',
    sql: `
      ALTER TABLE projects ADD COLUMN preview_json TEXT;
      ALTER TABLE projects ADD COLUMN thumbnail_path TEXT;
      ALTER TABLE projects ADD COLUMN thumbnail_url TEXT;
    `,
  },
  {
    version: 7,
    name: 'migrate_custom_items_owned_clear_prices',
    run: (db) => {
      const rows = db
        .prepare('SELECT id, data_json FROM catalog_items WHERE is_built_in = 0')
        .all() as Array<{ id: string; data_json: string }>;
      const updateStmt = db.prepare(
        'UPDATE catalog_items SET price_cents = NULL, data_json = ? WHERE id = ?',
      );
      for (const row of rows) {
        try {
          const parsed = JSON.parse(row.data_json) as Record<string, unknown>;
          parsed.ownership = 'owned';
          delete parsed.priceCents;
          updateStmt.run(JSON.stringify(parsed), row.id);
        } catch {
          // Skip malformed rows safely
        }
      }
    },
  },
  {
    version: 8,
    name: 'add_spec_cache',
    sql: `
      CREATE TABLE IF NOT EXISTS spec_cache (
        cache_key TEXT PRIMARY KEY,
        result_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_spec_cache_created_at ON spec_cache(created_at);
    `,
  },
];

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((r) => r.version));

  const insertMigration = db.prepare(
    'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    const applyTx = db.transaction(() => {
      if (migration.sql) {
        db.exec(migration.sql);
      }
      if (migration.run) {
        migration.run(db);
      }
      insertMigration.run(migration.version, migration.name, new Date().toISOString());
    });
    applyTx();
  }
}
