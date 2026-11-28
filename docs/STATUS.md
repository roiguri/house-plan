# House Plan — Software Factory Status Board

- **Current Phase:** Phase 2 — CAD Precision Placement, Snapping, Clearances, Variants & Catalog
- **Active Branch:** `phase-2-cad-catalog`
- **Last Verified Gate:** Phase 1 Multi-Floor 3D Shell (`v0.1-phase-1` merged on `main`)
- **External API Keys Required Now:** None (Phases 1–2 run 100% offline; Phase 3 prompts for `GEMINI_API_KEY` + Image-to-3D key)

## Phase Roadmap Tracker

| Phase | Branch | Status | Tag | Notes |
|---|---|---|---|---|
| **Phase 0** — Design System & Mockups | `main` | Complete | — | `docs/DESIGN.md` + 17/17 mockups in `docs/mockups/` |
| **Phase 1** — Multi-Floor 3D Shell | `phase-1-shell` | Complete | `v0.1-phase-1` | Merged `65a5340`; see [phase-1.md](./phases/phase-1.md) |
| **Phase 2** — CAD Snapping, Clearances, Variants & Catalog | `phase-2-cad-catalog` | Awaiting Human Sign-Off | — | See [phase-2.md](./phases/phase-2.md) |
| **Phase 3** — Quick Item Studio (AI / `.glb`) & Mobile Companion | `phase-3-ai-items-mobile` | Pending | — | Requires `GEMINI_API_KEY` + Image-to-3D key |
| **Phase 4** — PBR Materials, Lighting, Walkthrough & MEP | `phase-4-pbr-lighting-mep` | Pending | — | Live CC0 PBR fetch test |
| **Phase 5** — On-Demand Browser GPU Path Tracing | `phase-5-pathtracer` | Pending | — | Uses `three-gpu-pathtracer` |
| **Phase 6** — True-Scale 2D PDF/SVG Exports & `.zip` Backups | `phase-6-exports` | Pending | — | Pure vector SVG → PDF + BOM CSV + `.zip` |

## Phase 2 Slice Progress

- [x] **Slice 1:** `packages/shared` catalog/item/variant schemas, starter parametric catalog, CAD placement/snapping/gap-callout/3D-measure math, collision & clearance engine, BOM calculator + deterministic Vitest suite
- [x] **Slice 2:** `apps/server` SQLite migration v2 (`catalog_items`), idempotent starter catalog seed, `/api/catalog` CRUD routes, demo residence 2-variant seed + Fastify `inject()` integration tests
- [x] **Slice 3:** `apps/web` BVH-verified parametric 3D furniture builders + interactive floor/surface/wall-mount placement, live clickable/editable distance callouts, real-time clearance warning overlays, and 3D tape-measure tool
- [x] **Slice 4:** `apps/web` Left Sidebar `Catalog` tab, Quick Create Item modal, Top Bar Layout Variants switcher + `BOM` pill + `Measure` tool, Placed Item Inspector, Shopping/Budget BOM drawer (with CSV export & variant cost compare), and keyboard shortcuts/hints
- [x] **Phase 2 Gate:** Full 4-layer audit (`npm run check`, `npm run build`, `npm run seed:demo`, headless Chrome audit across `1440×900` & `1280×800`) passed + `phase_2_review.md` published

## Planned UX Enhancements (Post-Phase 2 Backlog)

Tracked improvements requested during Phase 2 human testing to schedule in upcoming phases:
1. **Arrow-key furniture nudging:** Nudge selected furniture using `ArrowUp` / `ArrowDown` / `ArrowLeft` / `ArrowRight` (with fine/coarse step modifiers and undo batching).
2. **View-angle-dependent cutaway walls:** Dynamically fade/semi-transparently cutaway walls that stand between the camera and interior rooms so the interior remains clearly visible from any orbit angle.
3. **Draggable side-panel resize handles:** Allow horizontal drag-resizing of docked panels (Catalog Sidebar, Right Inspector, and BOM Drawer) for easier catalog search and inspection.
