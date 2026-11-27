# Phase 2 Runbook — CAD Precision Placement, Snapping, Clearances, Variants & Catalog

- **Branch:** `phase-2-cad-catalog`
- **Design References:** [DESIGN.md](../DESIGN.md) & Mockups `08`–`09` in [docs/mockups/README.md](../mockups/README.md)
  - `08-studio-catalog-snapping-gaps.png`
  - `09-studio-clearances-variants-bom.png`

---

## Technical Safeguards Required in Phase 2
1. **Pure Integer-Millimeter CAD Math (`packages/shared`):** Implement all OBB/SAT collision checks, door-swing clearance wedges matching `OpeningsMesh.tsx`, snapping rules, editable distance callouts, 3D tape-measure math, and BOM calculations in integer millimeters (`mm`) with zero `three`, `react`, `react-dom`, or `node:*` imports.
2. **Backward-Compatible Schema Evolution:** `ProjectSchema` extends `activeVariantId` and `variants` cleanly via `.optional()` paired with `ensureProjectVariants()` so existing Phase 1 SQLite projects load and save seamlessly.
3. **Path-Tracer-Ready Procedural 3D Furniture:** Build all parametric item assemblies with standard `MeshStandardMaterial` / `MeshPhysicalMaterial`, clean outward normals/UVs, and `new MeshBVH(geometry)` contract test verification.
4. **Docked Studio Overlay Discipline:** Right-side `Catalog` BOM drawer and contextual `RightInspector` overlay along the right viewport edge (`z-30`) without resizing the R3F canvas; live clearance badges and clickable gap callouts auto-offset cleanly so labels never overlap.

---

## Vertical Slice Checklist

### Slice 1 — `packages/shared` Catalog/Variant Schemas, CAD Snapping, Clearances & BOM Math
- [x] Extend `schemas.ts` (`CatalogItemSchema`, `PlacedItemSchema`, `LayoutVariantSchema`, optional `variants` / `activeVariantId` on `ProjectSchema`, `ensureProjectVariants`, `getActiveVariant`, `getFloorPlacedItems`)
- [x] `catalog/starterCatalog.ts` (`22` realistic built-in parametric catalog items + `createPlacedItemFromCatalog`)
- [x] `geometry/placementMath.ts` (`getItemFootprint2D`, `snapPlacedItem` for wall-face flush, wall-mount, vertical stacking, neighbor alignment & grid; `computeItemDistanceCallouts`, `applyDistanceCalloutEdit`, `compute3DMeasure`)
- [x] `geometry/clearanceMath.ts` (`getDoorSwingPolygonMm`, `getDoorSwingWedgesMm`, `satPolygonOverlapMm`, `polygonMinDistanceMm`, `evaluateFloorClearances`)
- [x] `catalog/bomMath.ts` (`computeVariantBom`, `compareVariantsBom`, `formatPriceCents`, `formatBomCsv`)
- [x] Deterministic Vitest suites (`placementMath.test.ts`, `clearanceMath.test.ts`, `bomMath.test.ts`)

### Slice 2 — `apps/server` Global Catalog DB, API Routes & Demo Variants
- [x] SQLite migration v2 (`catalog_items` table + category/name indexes) in `db/migrations.ts`
- [x] `seedStarterCatalog` + `/api/catalog` CRUD routes (`GET`, `GET /:id`, `POST`, `PUT`, `DELETE`) in `routes/catalog.ts`
- [x] `seed/demo.ts` upgraded with `Option A: L-Sofa` and `Option B: Two Armchairs` layout variants (`GET /api/projects/:id` normalized via `ensureProjectVariants`)
- [x] Fastify `inject()` integration tests (`catalog.test.ts`) covering seeding, filtering, CRUD, backward compatibility, and demo variant clearances

### Slice 3 — `apps/web` Parametric 3D Furniture, Snapping, Live Gap Callouts, Clearances & 3D Measure
- [x] `MeshBVH`-verified parametric 3D furniture builders & interactive floor/surface/wall-mount placement
- [x] Real-time snap guides, clickable/editable live distance callout pills, and `Measure` 3D point-to-point tape-measure tool
- [x] Real-time 3D clearance warning overlays (door swing arcs, collision highlights, pull-out zones, narrow walkway alerts `< 80 cm`)

### Slice 4 — `apps/web` Studio UI (`08–09.png`): Catalog Rail, Variants, Inspector, BOM Drawer
- [x] Left Sidebar `Catalog` tab (`Search`, category pills, `+ Quick Create Item` modal)
- [x] Top Bar Layout Variants switcher (`Option A` / `Option B` / `+ New Variant`), `BOM` pill, and `Measure` tool
- [x] Contextual Placed Item Inspector (dimensions, elevation, rotation, duplicate/delete, lock toggle, shopping metadata) + Shopping & Budget BOM drawer (CSV export + variant cost comparison)

---

## Phase 2 Verification Gate (Definition of Done)
- [x] `npm run check` passes (`0` TS errors, `0` lint errors, all Vitest suites passing)
- [x] `npm run build` succeeds across all 3 workspaces
- [x] `npm run seed:demo` populates starter catalog & 2-variant demo cleanly & idempotently
- [x] Headless Chrome & Visual UX Audit (`1440×900` & `1280×800`): `0` console/WebGL/network errors across all Phase 1 + Phase 2 flows (Catalog placement, wall/stack snaps, editable distance callouts, clearance alerts, variant switching, BOM drawer) *(11/11 audit checkpoints passing)*
- [x] `phase_2_review.md` published & stopped on `phase-2-cad-catalog` for human sign-off
