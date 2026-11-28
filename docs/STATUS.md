# House Plan — Software Factory Status Board

- **Current Phase:** Phase 4 — PBR Materials, Lighting, Walkthrough & MEP
- **Active Branch:** `phase-4-pbr-lighting-mep`
- **Last Verified Gate:** Phase 3 Quick Item Studio, 2-Step Photo-to-Furniture & Mobile Companion (`v0.3-phase-3` merged on `main`, commit `ec302c8`)
- **External API Keys Required Now:** None required; optional public CC0 PBR asset fetch (AmbientCG / Poly Haven) in Phase 4 plus existing optional `GEMINI_API_KEY` and Image-to-3D keys (`FAL_KEY` / `TRIPO_API_KEY` / `MESHY_API_KEY`)

## Phase Roadmap Tracker

| Phase | Branch | Status | Tag | Notes |
|---|---|---|---|---|
| **Phase 0** — Design System & Mockups | `main` | Complete | — | `docs/DESIGN.md` + 17/17 mockups in `docs/mockups/` |
| **Phase 1** — Multi-Floor 3D Shell | `phase-1-shell` | Complete | `v0.1-phase-1` | Merged `65a5340`; see [phase-1.md](./phases/phase-1.md) |
| **Phase 2** — CAD Snapping, Clearances, Variants & Catalog | `phase-2-cad-catalog` | Complete | `v0.2-phase-2` | Merged `41d1ae2`; see [phase-2.md](./phases/phase-2.md) |
| **Phase 3** — Quick Item Studio (AI / `.glb`) & Mobile Companion | `phase-3-ai-items-mobile` | Complete | `v0.3-phase-3` | Merged `ec302c8`; see [phase-3.md](./phases/phase-3.md) |
| **Phase 4** — PBR Materials, Lighting, Walkthrough & MEP | `phase-4-pbr-lighting-mep` | In Progress | — | See [phase-4.md](./phases/phase-4.md); live CC0 PBR fetch test |
| **Phase 5** — On-Demand Browser GPU Path Tracing | `phase-5-pathtracer` | Pending | — | Uses `three-gpu-pathtracer` |
| **Phase 6** — True-Scale 2D PDF/SVG Exports & `.zip` Backups | `phase-6-exports` | Pending | — | Pure vector SVG → PDF + BOM CSV + `.zip` |

## Phase 4 Slice Progress

- [x] **Slice 1:** `packages/shared` PBR material library & custom tile/baseboard schemas (`60 × 120 cm`, grout), partial dropped-ceiling/soffit & lighting fixture schemas, MEP point schemas (`electrical_outlet`, `light_switch`, `ac_indoor`, `ac_outdoor`, `water_supply`, `drain`), sun-position & world-scale tiling math + Vitest unit tests
- [x] **Slice 2:** `apps/server` SQLite migration v4 (`materials` table + disk cache under `data/assets/materials/`), AmbientCG / Poly Haven CC0 PBR browser/downloader proxy with offline fallback, custom photo-to-material upload route, and integration tests
- [x] **Slice 3:** `apps/web` Hybrid PBR Materials rail (`13.png`), Custom Photo-to-Material modal (matched floor tiles & wall skirting/baseboards), per-wall/per-floor/per-ceiling surface painting, transmissive window glass, and partial dropped ceilings/soffits
- [x] **Slice 4:** `apps/web` Physical Sun/Sky compass & time-of-day lighting, emissive indoor fixtures, Eye-Level 1st-Person Walkthrough (`WASD` + mouse look + height/FOV), toggleable MEP technical layer (`15.png`), plus scheduled UX ergonomics (arrow-key nudging, view-angle cutaway walls, resizable panels, structural columns)
- [ ] **Phase 4 Gate:** Full 4-layer audit (`npm run check`, `npm run build`, `npm run seed:demo`, headless Chrome audit across `1440×900` & `1280×800` + optional live CC0 PBR fetch) & `phase_4_review.md` published

## Planned UX & Structural Enhancements (Backlog)

Tracked improvements requested during Phase 2 human testing to schedule in Phase 4:
1. **Arrow-key furniture nudging:** Nudge selected furniture using `ArrowUp` / `ArrowDown` / `ArrowLeft` / `ArrowRight` (with fine/coarse step modifiers and undo batching).
2. **View-angle-dependent cutaway walls:** Dynamically fade/semi-transparently cutaway walls that stand between the camera and interior rooms so the interior remains clearly visible from any orbit angle.
3. **Draggable side-panel resize handles:** Allow horizontal drag-resizing of docked panels (Catalog Sidebar, Right Inspector, and BOM Drawer) for easier catalog search and inspection.
4. **Structural Column / Boxed-In Corner Pillar primitive:** 1-click rectangular pillar/column (`W × D × H`) that snaps cleanly into corners or along walls and counts as a solid obstacle for furniture snapping and clearance alerts.
5. **Floor tiles & matched baseboard tiles (Phase 4):** Real-scale PBR floor tiles (custom tile photo + dimensions/grout) paired with matching wall skirting/baseboard strips along room perimeters.
6. **Partial dropped ceilings / soffits (Phase 4):** Assign custom ceiling heights to sub-zones inside a room (e.g., lowered bulkhead/soffit over a kitchen run or hallway) alongside Phase 4 ceilings & lighting.
7. **Android-friendly sketch & walkthrough-scan house mapping assist (Delivered in Phase 3, extendable):** `/mobile` LAN uploader + Gemini Auto-Trace Draft Walls (`phase-3-ai-items-mobile`, `v0.3-phase-3`).
