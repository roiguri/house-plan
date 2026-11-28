# Phase 5 Runbook — On-Demand Browser GPU Path Tracing ("Render Photoreal")

- **Branch:** `phase-5-pathtracer`
- **Design Reference:** [DESIGN.md](../DESIGN.md) & Mockup [16-render-studio-pathtracer.png](../mockups/16-render-studio-pathtracer.png)

---

## Technical Safeguards Required in Phase 5
1. **Browser-Native WebGL2 Path Tracing:** Integrate `three-gpu-pathtracer` directly over the live Three.js architectural scene without any native desktop-only driver dependencies (no OPTIX/OIDN labels).
2. **Clean Scene & BVH Sync:** Exclude CAD drafting helpers (grid, snap lines, MEP stems, bounding outlines) when syncing the scene into the path tracer, so only architectural walls, floors, baseboards, openings, columns, soffits, furniture, and physical lights are traced.
3. **Graceful GPU & Memory Hygiene:** Properly dispose `WebGLPathTracer` and temporary render targets when exiting Render Studio, and preserve full responsiveness when pausing/resuming or changing camera bookmarks.
4. **User Data Safety:** All Phase 5 verification audits remain strictly non-destructive against live user `data/`.

---

## Vertical Slice Checklist

### Slice 1 — `packages/shared` Camera Bookmarks & Render Studio Contracts
- [ ] Add `CameraBookmarkSchema` (camera position, target, FOV, camera mode, name, floorId) and `RenderStudioSettingsSchema` (resolution preset, target samples, max bounces, exposure, tone mapping) to `packages/shared/src/schemas.ts`, persisted on `ProjectSchema` (`cameraBookmarks?: CameraBookmark[]`).
- [ ] Add pure resolution/aspect/exposure helpers + Vitest unit tests.

### Slice 2 — `apps/web` `three-gpu-pathtracer` Engine Integration
- [ ] Build a clean path-tracer controller inside `StudioCanvas` that takes the active architectural scene group, syncs PBR materials, physical sun/sky environment, and indoor lights into `WebGLPathTracer`, accumulates progressive samples (`spp`) on-demand, and pauses/resets cleanly on camera or lighting changes.
- [ ] Support 1-click high-res PNG snapshot export straight from the accumulated path-traced buffer.

### Slice 3 — `apps/web` Render Studio UI (`16-render-studio-pathtracer.png`)
- [ ] Add `Render` button in `TopToolbar` (staying cleanly inside `1280×800` with zero overflow) to open Render Studio mode.
- [ ] Build `RenderStudioPanel` with:
  - Saved **Camera Bookmarks** (save current Orbit or Walk view, jump to bookmark, delete)
  - Resolution presets (`1280×720 HD`, `1920×1080 Full HD`, `1440×1440 Square`, `Match Viewport`)
  - Target Samples (`32 / 64 / 128 / 256 spp`), Max Bounces (`3–8`), Exposure slider
  - Live progressive sample counter HUD (`Sample 24 / 64 · 38%`) with Start / Pause / Reset and **Download PNG** CTA.

---

## Phase 5 Verification Gate (Definition of Done)
- [ ] `npm run check` passes (`0` TS errors, `0` lint warnings/errors, all Vitest suites green)
- [ ] `npm run build` succeeds across all 3 workspaces
- [ ] Non-destructive Headless Chrome Visual Audit (`1440×900` & `1280×800`) confirms Render Studio opens, saves/jumps camera bookmarks, runs progressive path-tracing samples, and exports PNG with `0` console/WebGL/network errors
- [ ] Publish `phase_5_review.md` on `phase-5-pathtracer` and **stop** for user sign-off
