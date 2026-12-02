# House Plan — Repository Engineering Constitution

## Single Source of Truth
Before designing, editing, or reviewing code, read the relevant canonical documents:
- Architecture & Roadmap: `docs/PLAN.md`
- Visual Design System & Spatial UX: `docs/DESIGN.md`
- Approved Visual Mockups (17 Screens/States): `docs/mockups/README.md` (`docs/mockups/*.png`)
- Project Status & Open Roadmap: `docs/STATUS.md`
- Deployment & Release Process (branching, CI image build, server setup, data, rollback): `docs/DEPLOYMENT.md`

## Non-Negotiable Engineering Invariants

1. **Integer-Millimeter Spatial Precision:**
   - Store all coordinates, wall endpoints, lengths, thicknesses, ceiling heights, slab thicknesses, item dimensions, and clearances as **exact integer millimeters (`mm`)**.
   - 2D plan coordinates use right-handed `(x, z)` with `y` up (`x` = East, `z` = South, `y` = Height).
   - Convert to Three.js scene meters strictly at the rendering boundary (`mm / 1000`).

2. **Pure Portable CAD Math (`packages/shared`):**
   - `packages/shared` owns Zod schemas, unit formatters/parsers, miter/opening/stair/room-polygon solvers, and (Phase 2+) snapping/clearance math.
   - Zero `three`, `react`, `react-dom`, DOM, or `node:*` imports are allowed in `packages/shared` (mechanically enforced via ESLint).

3. **Warm Light Architectural Studio UI Fidelity:**
   - Follow `docs/DESIGN.md` semantic CSS tokens and `docs/mockups/01..17.png` layouts strictly.
   - Keep the studio frame slim and docked (`48px` top bar, unified collapsible `260px` left sidebar, and contextual `276px` right inspector **hidden by default when nothing is selected**).
   - Use `Inter` for UI chrome and `JetBrains Mono` with `font-variant-numeric: tabular-nums` on every measurement, area, angle, elevation, and cursor readout.

4. **Watertight, Path-Tracer-Ready 3D Discipline:**
   - Build walls from watertight `THREE.Shape` geometry with exact opening hole cutouts, mitered corner faces, valid outward normals, and world-meter UVs (avoiding boolean CSG).
   - Use `MeshStandardMaterial` or `MeshPhysicalMaterial` with clean disposal on project/floor changes, and ensure procedural geometries pass `three-mesh-bvh` `MeshBVH` build checks so Phase 5 GPU path tracing (`three-gpu-pathtracer`) works seamlessly.

5. **Safe Pluggable AI & Offline-First Baseline:**
   - AI adapters never emit raw Three.js code; they return strict **Zod-validated JSON schemas** consumed by deterministic builders.
   - Routine `npm run check` stays offline and zero-cost via contract mocks; real provider smoke tests (`npm run test:ai:live`) execute explicitly when API keys are configured in Phase 3+.

6. **Git, PR & Release Workflow:**
   - Track feature requests and backlog in **GitHub Issues** without phase numbers.
   - Always branch off `dev` (e.g. `feat/<slug>`, `fix/<slug>`, `ci/<slug>`, `docs/<slug>`), run `npm run check`, and open a **PR against `dev`** for user approval. Never commit directly to `dev` or `main`.
   - Test locally against throwaway data (`DATA_DIR=./data-dev npm run dev`) so real user data is never touched.
   - Accumulate approved PRs on `dev` and merge `dev` → `main` in batches via PR (keeping `dev` intact) only when the user explicitly asks to release. Pushes to `main` automatically build and publish the Docker image to GHCR (skipping docs/tests-only commits via `paths-ignore`); server updates are pulled manually per `docs/DEPLOYMENT.md`.
