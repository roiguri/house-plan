# Phase 4 Runbook — PBR Materials, Physical Lighting, Walkthrough & Technical MEP Layer

- **Branch:** `phase-4-pbr-lighting-mep`
- **Design References:** [DESIGN.md](../DESIGN.md) & Mockups `13`–`15` in [docs/mockups/README.md](../mockups/README.md)
  - `13-studio-pbr-materials-custom-tile.png`
  - `14-studio-lighting-sun-walkthrough.png`
  - `15-studio-mep-technical-layer.png`

---

## Technical Safeguards Required in Phase 4
1. **True-Scale Millimeter UV Tiling & Zero Z-Fighting:** Floor tile packs and uploaded custom tile photos (`tileWidthMm × tileDepthMm`, grout width & roughness) must compute exact world-meter repeats on wall faces, room slabs, and matched perimeter baseboards without overlapping coplanar geometry (`> 5 mm` separation where skirtings meet walls/floors).
2. **Path-Tracer-Compatible Materials & Lights:** All painted finishes, transmissive window glass (`MeshPhysicalMaterial`), sky/sun light directions, and emissive indoor fixtures must stay compatible with Phase 5 `three-gpu-pathtracer` and `three-mesh-bvh`.
3. **Offline-First CC0 Material Manager:** Built-in procedural PBR materials and custom photo-to-material uploads work 100% offline with zero network calls; CC0 downloads from AmbientCG / Poly Haven are fetched via backend proxy, cached locally under `data/assets/materials/`, and exercised safely behind optional live checks.
4. **Ergonomic Editing & Accurate Technical Overlays:** Walkthrough collision boundaries, arrow-key nudging with undo batching, view-angle cutaway walls, structural corner columns, partial dropped ceilings/soffits, and exact wall-offset/height (`mm`) MEP markers all validate cleanly via shared `packages/shared` math and schemas.

---

## Vertical Slice Checklist

### Slice 1 — `packages/shared` PBR Materials, Custom Tiles, Lighting, Soffits & MEP Contracts
- [x] Extend `schemas.ts` with `MaterialPackSchema` (procedural / CC0 / custom tile/wood photo, real repeat `widthMm`/`heightMm`, grout width/color, roughness, metalness), `SurfaceFinishAssignmentSchema` (per-wall interior/exterior, room floor, baseboard, ceiling/soffit zone), `DroppedCeilingZoneSchema`, `LightFixtureSchema` (type, lumens, Kelvin, beam angle, enabled), `SunSettingsSchema` (compass azimuth `northAngleDeg`, solar time, cloud/intensity), `MepPointSchema` (`outlet`, `switch`, `ac_indoor`, `ac_outdoor`, `water_supply`, `drain` with wall offset & elevation `mm`), and structural pillar/column primitive schema
- [x] Pure `packages/shared` helpers: world-space UV repeat math, sun azimuth/elevation directional vector solver from compass & time-of-day, baseboard perimeter strip solver, walkthrough collision/step clamp helpers, and deterministic Vitest tests

### Slice 2 — `apps/server` Material Cache, CC0 Fetch Proxy & Migration v4
- [x] SQLite migration v4 (`materials` table + `data/assets/materials/` disk store) with seeded built-in procedural PBR presets (oak planks, travertine/porcelain tiles, matte limewash plaster, brushed brass/anodized steel)
- [x] Routes: `/api/materials` CRUD, `POST /api/materials/custom-photo` (upload real stone/tile/wood photo with `mm` repeat + grout generation), and `/api/materials/cc0/search` + `/api/materials/cc0/download` caching AmbientCG / Poly Haven packs locally with deterministic offline mock fallback
- [x] Fastify `inject()` integration tests (`phase4.test.ts`) + optional live CC0 fetch smoke test

### Slice 3 — `apps/web` Hybrid PBR Materials Rail (`13.png`), Custom Tiles & Dropped Ceilings
- [x] Add docked **Materials** sidebar tab (`Procedural` / `CC0 Library` / `My Samples` swatches matching `13-studio-pbr-materials-custom-tile.png`) and **Custom Photo-to-Material** modal (`width × height cm`, grout width, roughness)
- [x] Enable 1-click painting of wall interior/exterior faces, room floors, **matched wall baseboards/skirting**, ceilings, and **partial dropped-ceiling soffits** over selected room sub-zones, plus realistic transmissive window glass
- [x] Add Structural Column / Boxed-In Corner Pillar primitive integrating cleanly with corner/wall snapping & clearance alerts

### Slice 4 — `apps/web` Lighting, 1st-Person Walkthrough (`14.png`), MEP Layer (`15.png`) & UX Ergonomics
- [x] Physical Sun/Sky controls (Compass North rotation, time-of-day slider, intensity) + working indoor light fixtures (recessed spots, pendants, sconces, LED strips with lumens & Kelvin) with ACES Filmic tone mapping
- [x] **Eye-Level 1st-Person Walkthrough** camera mode (`WASD` movement, drag/pointer-lock look, configurable eye height `mm` and FOV `°`)
- [x] Toggleable **Technical / MEP Layer** (`15-studio-mep-technical-layer.png`) for outlets, switches, AC units, and water/drain markers with exact `offsetMm` & `elevationMm` readouts and 2D/3D visibility toggle
- [x] Scheduled Phase 2 UX ergonomics: arrow-key furniture nudging (`↑/↓/←/→` with undo batching), view-angle cutaway walls toggle, and horizontal drag-resize handles on docked panels (Catalog, Inspector, BOM Drawer)

---

## Phase 4 Verification Gate (Definition of Done)
- [x] `npm run check` passes (`0` TS errors, `0` lint warnings/errors, all Vitest suites green offline)
- [x] `npm run build` succeeds across `@house-plan/shared`, `@house-plan/server`, and `@house-plan/web`
- [x] `npm run seed:demo` populates clean demo & PBR starter materials idempotently (starter PBR materials auto-seeded on DB init)
- [x] Headless Chrome & Visual UX Audit (`1440×900` and `1280×800`) confirms custom photo-to-material tiling, baseboards, sun/indoor lighting, 1st-person walkthrough, structural columns, and MEP markers render with `0` console/WebGL/network errors
- [x] Publish `phase_4_review.md` on `phase-4-pbr-lighting-mep` and **stop** for user sign-off
