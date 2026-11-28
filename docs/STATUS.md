# House Plan — Software Factory Status Board

- **Current Phase:** Phase 5 — On-Demand Browser GPU Path Tracing ("Render Photoreal")
- **Active Branch:** `phase-5-pathtracer`
- **Last Verified Gate:** Phase 4 PBR Materials, Custom Material Builder, Physical Lighting, Walkthrough & MEP (`v0.4-phase-4` merged on `main`, commit `2e268a7`)
- **External API Keys Required Now:** None required; Phase 5 runs 100% locally in the browser GPU via WebGL2 `three-gpu-pathtracer`

## Phase Roadmap Tracker

| Phase | Branch | Status | Tag | Notes |
|---|---|---|---|---|
| **Phase 0** — Design System & Mockups | `main` | Complete | — | `docs/DESIGN.md` + 17/17 mockups in `docs/mockups/` |
| **Phase 1** — Multi-Floor 3D Shell | `phase-1-shell` | Complete | `v0.1-phase-1` | Merged `65a5340`; see [phase-1.md](./phases/phase-1.md) |
| **Phase 2** — CAD Snapping, Clearances, Variants & Catalog | `phase-2-cad-catalog` | Complete | `v0.2-phase-2` | Merged `41d1ae2`; see [phase-2.md](./phases/phase-2.md) |
| **Phase 3** — Quick Item Studio (AI / `.glb`) & Mobile Companion | `phase-3-ai-items-mobile` | Complete | `v0.3-phase-3` | Merged `ec302c8`; see [phase-3.md](./phases/phase-3.md) |
| **Phase 4** — PBR Materials, Lighting, Walkthrough & MEP | `phase-4-pbr-lighting-mep` | Complete | `v0.4-phase-4` | Merged `2e268a7`; see [phase-4.md](./phases/phase-4.md) |
| **Phase 5** — On-Demand Browser GPU Path Tracing | `phase-5-pathtracer` | In Progress | — | See [phase-5.md](./phases/phase-5.md); uses `three-gpu-pathtracer` |
| **Phase 6** — True-Scale 2D PDF/SVG Exports & `.zip` Backups | `phase-6-exports` | Pending | — | Pure vector SVG → PDF + BOM CSV + `.zip` |

## Phase 5 Slice Progress

- [ ] **Slice 1:** `packages/shared` camera bookmark & render studio settings schemas (`CameraBookmarkSchema`, `RenderStudioSettingsSchema`, resolution presets, exposure/bounces/samples) + pure aspect/resolution math & Vitest tests
- [ ] **Slice 2:** `apps/web` `three-gpu-pathtracer` integration (`PathTracerViewport` engine syncing live scene BVH, PBR materials, transmissive glass, physical sun/sky & indoor lights, with safe WebGL2 fallback & clean GPU disposal)
- [ ] **Slice 3:** `apps/web` Render Studio UI (`16-render-studio-pathtracer.png`): saved camera bookmarks (capture/jump/delete), resolution & aspect presets, live progressive sample counter (`spp`), exposure/bounces/environment controls, Start/Pause/Reset, and high-res PNG snapshot download
- [ ] **Phase 5 Gate:** Full 4-layer audit (`npm run check`, `npm run build`, non-destructive headless Chrome audit across `1440×900` & `1280×800`) & `phase_5_review.md` published

## Planned UX & Structural Enhancements (Backlog)

Tracked improvements requested during Phase 2 human testing to schedule in Phase 4:
1. **Arrow-key furniture nudging:** Nudge selected furniture using `ArrowUp` / `ArrowDown` / `ArrowLeft` / `ArrowRight` (with fine/coarse step modifiers and undo batching).
2. **View-angle-dependent cutaway walls:** Dynamically fade/semi-transparently cutaway walls that stand between the camera and interior rooms so the interior remains clearly visible from any orbit angle.
3. **Draggable side-panel resize handles:** Allow horizontal drag-resizing of docked panels (Catalog Sidebar, Right Inspector, and BOM Drawer) for easier catalog search and inspection.
4. **Structural Column / Boxed-In Corner Pillar primitive:** 1-click rectangular pillar/column (`W × D × H`) that snaps cleanly into corners or along walls and counts as a solid obstacle for furniture snapping and clearance alerts.
5. **Floor tiles & matched baseboard tiles (Phase 4):** Real-scale PBR floor tiles (custom tile photo + dimensions/grout) paired with matching wall skirting/baseboard strips along room perimeters.
6. **Partial dropped ceilings / soffits (Phase 4):** Assign custom ceiling heights to sub-zones inside a room (e.g., lowered bulkhead/soffit over a kitchen run or hallway) alongside Phase 4 ceilings & lighting.
7. **Android-friendly sketch & walkthrough-scan house mapping assist (Delivered in Phase 3, extendable):** `/mobile` LAN uploader + Gemini Auto-Trace Draft Walls (`phase-3-ai-items-mobile`, `v0.3-phase-3`).
