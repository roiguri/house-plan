# House Plan — Software Factory Status Board

- **Current Phase:** Phase 3 — Quick Item Studio (AI / `.glb`) & Mobile Companion
- **Active Branch:** `phase-3-ai-items-mobile`
- **Last Verified Gate:** Phase 2 CAD Snapping, Clearances, Variants & Catalog (`v0.2-phase-2` merged on `main`)
- **External API Keys Required Now:** Optional `GEMINI_API_KEY` + Image-to-3D key (`FAL_KEY` / `TRIPO_API_KEY` / `MESHY_API_KEY`) for live AI smoke tests; offline mode + `.glb` import + LAN Mobile Companion work without keys

## Phase Roadmap Tracker

| Phase | Branch | Status | Tag | Notes |
|---|---|---|---|---|
| **Phase 0** — Design System & Mockups | `main` | Complete | — | `docs/DESIGN.md` + 17/17 mockups in `docs/mockups/` |
| **Phase 1** — Multi-Floor 3D Shell | `phase-1-shell` | Complete | `v0.1-phase-1` | Merged `65a5340`; see [phase-1.md](./phases/phase-1.md) |
| **Phase 2** — CAD Snapping, Clearances, Variants & Catalog | `phase-2-cad-catalog` | Complete | `v0.2-phase-2` | Merged `41d1ae2`; see [phase-2.md](./phases/phase-2.md) |
| **Phase 3** — Quick Item Studio (AI / `.glb`) & Mobile Companion | `phase-3-ai-items-mobile` | Awaiting Human Sign-Off | — | See [phase-3.md](./phases/phase-3.md) & `phase_3_review.md`; optional `GEMINI_API_KEY` + Image-to-3D key |
| **Phase 4** — PBR Materials, Lighting, Walkthrough & MEP | `phase-4-pbr-lighting-mep` | Pending | — | Live CC0 PBR fetch test |
| **Phase 5** — On-Demand Browser GPU Path Tracing | `phase-5-pathtracer` | Pending | — | Uses `three-gpu-pathtracer` |
| **Phase 6** — True-Scale 2D PDF/SVG Exports & `.zip` Backups | `phase-6-exports` | Pending | — | Pure vector SVG → PDF + BOM CSV + `.zip` |

## Phase 3 Slice Progress

- [x] **Slice 1:** `packages/shared` compound parametric assembly & `.glb`/`.obj` catalog asset schemas, Gemini Vision & Auto-Trace Draft Walls Zod contracts, normalization math helpers + Vitest unit tests
- [x] **Slice 2:** `apps/server` asset storage routes (`/api/assets/models`, `/api/assets/uploads`), pluggable Gemini Vision / Image-to-3D / Auto-Trace adapters with offline mocks, LAN Mobile Companion IP/QR endpoint, `npm run test:ai:live` + Fastify `inject()` integration tests
- [x] **Slice 3:** `apps/web` normalized `.glb` & compound assembly 3D renderer (`MeshBVH`-verified), Quick Item Studio modal (Gemini Photo/Spec → 3D & `.glb` turntable), and 1-click Auto-Trace Draft Walls flow on calibrated blueprints
- [x] **Slice 4:** `apps/web` LAN Mobile Companion (`/mobile` mobile-friendly uploader & 3D project viewer + desktop QR popover) & Android/sketch mapping assist polish
- [x] **Phase 3 Gate:** Full 4-layer audit (`npm run check`, `npm run build`, `npm run seed:demo`, headless Chrome audit across `1440×900`, `1280×800`, and `/mobile` viewport + optional `npm run test:ai:live`) + `phase_3_review.md` published

## Planned UX & Structural Enhancements (Backlog)

Tracked improvements requested during Phase 2 human testing to schedule in upcoming phases:
1. **Arrow-key furniture nudging:** Nudge selected furniture using `ArrowUp` / `ArrowDown` / `ArrowLeft` / `ArrowRight` (with fine/coarse step modifiers and undo batching).
2. **View-angle-dependent cutaway walls:** Dynamically fade/semi-transparently cutaway walls that stand between the camera and interior rooms so the interior remains clearly visible from any orbit angle.
3. **Draggable side-panel resize handles:** Allow horizontal drag-resizing of docked panels (Catalog Sidebar, Right Inspector, and BOM Drawer) for easier catalog search and inspection.
4. **Structural Column / Boxed-In Corner Pillar primitive:** 1-click rectangular pillar/column (`W × D × H`) that snaps cleanly into corners or along walls and counts as a solid obstacle for furniture snapping and clearance alerts.
5. **Floor tiles & matched baseboard tiles (Phase 4):** Real-scale PBR floor tiles (custom tile photo + dimensions/grout) paired with matching wall skirting/baseboard strips along room perimeters.
6. **Partial dropped ceilings / soffits (Phase 4):** Assign custom ceiling heights to sub-zones inside a room (e.g., lowered bulkhead/soffit over a kitchen run or hallway) alongside Phase 4 ceilings & lighting.
7. **Android-friendly sketch & walkthrough-scan house mapping assist (Phase 3+):** Smooth workflow importing phone walkthrough floor plans or paper sketches with key room dimensions into Gemini Auto-Trace Draft Walls.
