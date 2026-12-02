# House Plan — Project Status

- **Workflow:** Feature work accumulates on `dev` and merges to `main` in batches. Every push to `main` automatically builds and publishes the production Docker image to GHCR; server updates are pulled manually (see [DEPLOYMENT.md](./DEPLOYMENT.md)).
- **Active Development Branch:** `dev`
- **Production Branch:** `main`
- **External API Keys Required:** Optional (`GEMINI_API_KEY` for AI item generation; the app runs fully offline/locally without it).

## Completed Milestones

| Milestone | Tag | Summary |
|---|---|---|
| **Design System & Mockups** | — | [DESIGN.md](./DESIGN.md) + 17/17 UI mockups in [mockups/](./mockups/README.md) |
| **Multi-Floor 3D Shell** | `v0.1-phase-1` | Integer-mm walls, mitered corners, openings, stairs, SQLite persistence ([phase-1.md](./phases/phase-1.md)) |
| **CAD Snapping, Clearances, Variants & Catalog** | `v0.2-phase-2` | Snapping, ergonomic clearances, layout variants, BOM, starter catalog ([phase-2.md](./phases/phase-2.md)) |
| **Quick Item Studio & Mobile Companion** | `v0.3-phase-3` | AI/GLB item creation, LAN `/mobile` companion, blueprint auto-trace ([phase-3.md](./phases/phase-3.md)) |
| **PBR Materials, Lighting, Walkthrough & MEP** | `v0.4-phase-4` | Custom PBR materials, tiles/baseboards, soffits, columns, sun/indoor lights, first-person walk, MEP layer ([phase-4.md](./phases/phase-4.md)) |

## Shipped Post-v0.4 Enhancements

- **Mobile Viewer & PWA (`main`):** Refactored mobile viewer with bottom dock, Display/Lights/Materials sheets, Measure tool, PWA manifest & service worker, standalone routing, and Blueprint Blue icons.
- **Self-Hosted Deployment & CI (`main`):** Non-root Docker image, single-process Fastify + PWA serving, GitHub Actions GHCR image publishing, optimistic concurrency (`409` conflict handling), and [DEPLOYMENT.md](./DEPLOYMENT.md).
- **View-Only Share Links (`main`):** Named `/share/:token` links with price/variant sanitization, revocation, and dedicated Tour Viewer.
- **Hybrid Project Previews (`dev`, pending merge to `main`):** Live 2D architectural floorplan SVGs on desktop & mobile project cards, optional saved 3D cover snapshots, and an interactive `16:10` cover framing viewfinder.

## Open Roadmap (Tracked in GitHub Issues)

Feature work and hardening items are tracked directly in GitHub Issues:

- **#7** — On-Demand Browser GPU Path Tracing (Render Studio)
- **#6** — True-Scale 2D Architectural Exports (SVG/PDF), BOM CSV & Portable `.zip` Backups
- **#4** — User authentication and multi-tenant storage
- **#3** — Disable silent AI mock fallbacks in production
- **#2** — Fetch real AmbientCG CC0 PBR texture packs
- **#1** — Strip placeholder `example.com` URLs and fake prices
