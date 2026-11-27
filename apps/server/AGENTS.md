# apps/server — Engineering Rules

- Export a pure `buildServer(options?)` factory in `src/app.ts` so integration tests run fast against isolated temp SQLite databases and temp asset folders via Fastify `inject()`.
- Validate every incoming request payload and persisted JSON blob using schemas imported from `@house-plan/shared`.
- Enable SQLite `WAL` mode and `foreign_keys = ON`; manage schema updates exclusively via versioned migrations in `src/db/migrations.ts`.
- Always clean up orphaned files in `data/assets/` when projects or assets are deleted or replaced.
- Keep `src/seed/demo.ts` deterministic and idempotent so `npm run seed:demo` can be re-run safely before any browser audit.
