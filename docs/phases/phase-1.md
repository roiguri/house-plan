# Phase 1 Runbook — Foundation, Storage & Accurate Multi-Floor 3D Shell

- **Branch:** `phase-1-shell`
- **Design References:** [DESIGN.md](../DESIGN.md) & Mockups `01`–`07` in [docs/mockups/README.md](../mockups/README.md)
  - `01-projects-dashboard.png`
  - `02-studio-3d-wall-selected.png`
  - `03-dashboard-new-project-modal.png`
  - `04-studio-active-wall-drawing.png`
  - `05-studio-topdown-blueprint-calibration.png`
  - `06-studio-door-opening-selected.png`
  - `07-studio-multifloor-ghost-stair.png`

---

## Technical De-Risking Safeguards Required in Phase 1
1. **Three.js + R3F + PathTracer Alignment:** Pin compatible `react@19`, `@react-three/fiber@9`, `@react-three/drei@10`, `three`, `three-mesh-bvh`, and `three-gpu-pathtracer` versions in Slice 1 and verify import resolution.
2. **SQLite & Worker Verification:** Confirm `better-sqlite3` native WAL mode runs on Node 22 and `pdfjs-dist` worker `?url` bundles cleanly in Vite.
3. **Watertight Wall & BVH Discipline:** Build walls via `THREE.Shape` extrusion with exact opening cutouts, world-meter UVs, `MeshStandardMaterial`/`MeshPhysicalMaterial`, and test `new MeshBVH(geometry)` in unit tests.
4. **Pure Shared CAD Math:** ESLint `no-restricted-imports` blocks `three`, `react`, `react-dom`, and `node:*` inside `packages/shared`.

---

## Vertical Slice Checklist

### Slice 1 — Monorepo Scaffold, Tooling & Compatibility Spike
- [x] Root `package.json`, `tsconfig.base.json`, `eslint.config.js` (with `packages/shared` import guard), `vitest.config.ts`, `.env.example`
- [x] Scoped `packages/shared/AGENTS.md`, `apps/server/AGENTS.md`, `apps/web/AGENTS.md`
- [x] Package manifests & `tsconfig.json` for `@house-plan/shared`, `@house-plan/server`, `@house-plan/web`
- [x] `npm install` + Node 22 `better-sqlite3` & `three`/`three-mesh-bvh`/`three-gpu-pathtracer` compatibility verification

### Slice 2 — `packages/shared` CAD Math & Schemas
- [x] `units.ts` (`mmToMeters`, `metersToMm`, `formatLength`, `formatArea`, `parseLength`)
- [x] `schemas.ts` (Zod schemas for `Project`, `Floor`, `Wall`, `Opening`, `Stair`, `SlabCutout`, `RoomOverride`, `BlueprintUnderlay`, helpers)
- [x] `geometry/wallMath.ts` (mitered corner quads, T/X-junctions, acute clamp, opening validation, snapping, `computeBlueprintCalibration` with `autoDeskew`)
- [x] `geometry/roomSolver.ts` (planar graph splitting, half-edge minimal cycles, area/perimeter, `roomOverrides`, `getEffectiveSlabCutouts`)
- [x] `geometry/stairMath.ts` (riser/tread/slope/Blondel ergonomics)
- [x] Deterministic Vitest suite (`units.test.ts`, `wallMath.test.ts`, `roomSolver.test.ts`, `stairMath.test.ts`)

### Slice 3 — `apps/server` Persistence, Assets & Demo Seed
- [x] `config.ts`, `db/database.ts` (WAL + FK), `db/migrations.ts` (v1 `schema_migrations`, `projects`, `assets`)
- [x] `routes/projects.ts` (`/api/health`, CRUD `/api/projects`, `POST /api/projects/demo`, multipart `/api/projects/:id/blueprints`, static `/assets/`)
- [x] `seed/demo.ts` (`Demo — Two-Story Residence`, 2 aligned floors, rooms, windows, doors, stairwell auto-cutout)
- [x] Fastify `inject()` + temp SQLite integration tests (`api.test.ts`)

### Slice 4 — `apps/web` Warm Light Architectural Studio
- [x] `styles/tokens.css` & Tailwind setup matching `docs/DESIGN.md`
- [x] `ProjectsDashboard.tsx` & `NewProjectModal.tsx` (`From Dimensions`, `Import Blueprint`, `Blank Grid`, `Load Demo`)
- [x] `useEditorStore.ts` (100-step command undo/redo, debounced auto-save, contextual selection, tools, camera modes)
- [x] `buildWallGeometry.ts` & `buildSlabGeometry.ts` + Vitest BVH/normal/UV contract test
- [x] `StudioCanvas.tsx`, `SceneCameraRig.tsx` (`3D Orbit` ↔ `Top-Down Plan`), `BlueprintPlane.tsx`, `WallsMesh.tsx` (with ghost floor below), `OpeningsMesh.tsx`, `StairsMesh.tsx`, `RoomLabels.tsx`, `InteractionLayer.tsx` (type-while-drawing wall length, room drag, door/window snap, 2-point calibration)
- [x] `TopToolbar.tsx`, `LeftSidebar.tsx` (`Floors | Blueprint` + `DISPLAY`), `RightInspector.tsx` (contextual slide-in + smart scrubbable `LengthInput`), `CalibrationModal.tsx`, `BottomHintBar.tsx`, `EmptyCanvasOverlay.tsx`, `CommandPalette.tsx` (`⌘K`), `ShortcutsModal.tsx` (`?`), `ToastStack.tsx`

---

## Phase 1 Verification Gate (Definition of Done)
- [x] `npm run check` passes (`0` TS errors, `0` lint errors, all Vitest suites passing)
- [x] `npm run build` succeeds across all 3 workspaces
- [x] `npm run seed:demo` populates SQLite cleanly & idempotently
- [ ] Chrome Browser & Visual UX Audit at `1440×900` & `1280×800`: `0` console/WebGL errors, verified Dashboard, New Project modal, 3D Orbit, Top-Down Plan, 2nd Floor Ghost + Stair Cutout, Wall/Door/Stair editing, Undo/Redo, and reload persistence *(Blocked: Chrome DevToolsActivePort not found at `/home/roiguri/.config/google-chrome/DevToolsActivePort` — ready to run once Chrome remote debugging is enabled, or verified during manual review)*
- [x] `phase_1_review.md` published & stopped on `phase-1-shell` for human sign-off
