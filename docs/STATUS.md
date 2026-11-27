# House Plan — Software Factory Status Board

- **Current Phase:** Phase 1 — Foundation, Storage & Accurate Multi-Floor 3D Shell
- **Active Branch:** `phase-1-shell`
- **Last Verified Gate:** Phase 0 Design & Mockup Gate (`17/17` Warm Light Studio mockups approved & committed on `main`)
- **External API Keys Required Now:** None (Phases 1–2 run 100% offline; Phase 3 prompts for `GEMINI_API_KEY` + Image-to-3D key)

## Phase Roadmap Tracker

| Phase | Branch | Status | Tag | Notes |
|---|---|---|---|---|
| **Phase 0** — Design System & Mockups | `main` | Complete | — | `docs/DESIGN.md` + 17/17 mockups in `docs/mockups/` |
| **Phase 1** — Multi-Floor 3D Shell | `phase-1-shell` | Awaiting Chrome Audit / Human Sign-Off | — | See [phase-1.md](./phases/phase-1.md) |
| **Phase 2** — CAD Snapping, Clearances, Variants & Catalog | `phase-2-cad-catalog` | Pending | — | — |
| **Phase 3** — Quick Item Studio (AI / `.glb`) & Mobile Companion | `phase-3-ai-items-mobile` | Pending | — | Requires `GEMINI_API_KEY` + Image-to-3D key |
| **Phase 4** — PBR Materials, Lighting, Walkthrough & MEP | `phase-4-pbr-lighting-mep` | Pending | — | Live CC0 PBR fetch test |
| **Phase 5** — On-Demand Browser GPU Path Tracing | `phase-5-pathtracer` | Pending | — | Uses `three-gpu-pathtracer` |
| **Phase 6** — True-Scale 2D PDF/SVG Exports & `.zip` Backups | `phase-6-exports` | Pending | — | Pure vector SVG → PDF + BOM CSV + `.zip` |

## Phase 1 Slice Progress

- [x] **Slice 1:** Monorepo scaffold, ESLint architecture rules, scoped `AGENTS.md`, `npm install`, compatibility spike
- [x] **Slice 2:** `packages/shared` integer-`mm` units, Zod schemas, wall miter/opening/blueprint/stair/room solvers + unit tests
- [x] **Slice 3:** `apps/server` Fastify + SQLite WAL + migrations + asset store + `seed:demo` + integration tests
- [x] **Slice 4:** `apps/web` Warm Light Studio UI (`01..07.png`) + watertight BVH 3D shell + browser smoke tests
- [ ] **Phase 1 Gate:** Layers 1–3 passed (`npm run check`, `npm run build`, `npm run seed:demo`) + `phase_1_review.md` published; Layer 4 Chrome visual audit blocked on `DevToolsActivePort` ENOENT
