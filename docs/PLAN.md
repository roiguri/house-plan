# House Plan — Architecture Specification & Phased Implementation Plan

> **Goal:** A 3D-first, millimeter-accurate house planning web application with photorealistic PBR + GPU path-traced rendering and rapid 3D item generation from product images and/or dimensions.

---

## 1. Product Vision & Core Experience

- **3D-First Spatial Planner:** Primary editing, navigation, and item placement directly in a real-time 3D viewport rather than maintaining disconnected 2D/3D editors.
- **Three Unified Camera Modes:**
  1. **Free 3D Orbit:** Smooth perspective navigation for modeling, furnishing, and inspecting elevations.
  2. **Top-Down Orthographic ("Plan View"):** One-click overhead orthographic toggle inside the same 3D scene for CAD drafting, wall tracing over blueprints, and exact alignment.
  3. **Eye-Level First-Person Walkthrough:** Walk rooms at realistic scale with configurable eye height and lens field-of-view (FOV).
- **Command-Based Undo / Redo:** Deterministic undo/redo stack covering walls, openings, rooms, materials, placements, lighting, and MEP markers.

---

## 2. Target Platform, Hosting & Storage

- **Desktop-First Web App:** Built with `Vite + React 19 + TypeScript + Tailwind CSS + Zustand + Three.js / React Three Fiber` to utilize desktop GPU compute (WebGL2/WebGPU) and mouse/keyboard CAD ergonomics.
- **Local Full-Stack Backend:** `Node.js 22 + TypeScript + Fastify + SQLite` running locally on the host machine.
- **Structured Local Disk Storage (`data/`, git-ignored):**
  - `data/db/` — SQLite database for projects, floors, walls, catalog items, layout variants, MEP points, and material metadata.
  - `data/assets/blueprints/` — Uploaded floor plan images and PDFs.
  - `data/assets/models/` — Normalized `.glb` / `.obj` 3D meshes and generated item thumbnails.
  - `data/assets/materials/` — Cached CC0 PBR texture packs, HDRIs, and custom surface photos.
  - `data/assets/renders/` — Exported GPU path-traced PNG snapshots and 2D PDF/SVG deliverables.
- **AI Proxy & LAN Mobile Companion:**
  - The backend proxies all external AI API requests so API keys never reach the browser and CORS issues are avoided.
  - Binding on the local network with QR code pairing allows a smartphone on home Wi-Fi to serve as a **Mobile Companion** — viewing 3D walkthroughs/plans and snapping or uploading furniture or material photos directly into the local catalog.

---

## 3. Units, Coordinate System & Building Architecture

- **Internal Integer-Millimeter (`mm`) Engine:** All coordinates, lengths, thicknesses, elevations, bounding boxes, and clearances are stored as exact integer millimeters (`mm`) across schema, math, and persistence to eliminate floating-point drift.
- **Display Units & Architectural Defaults:**
  - Default: **Metric** (`cm` default, `m` for long spans, `mm` precision toggle).
  - Switchable anytime to **Imperial** (`ft` / `in`).
  - Metric architectural defaults: `270 cm` ceiling height, `10 cm` interior wall thickness, `20 cm` exterior wall thickness, `80 cm` door width, `80 cm` minimum walkway clearance.
- **Base Floor Plan Input:**
  - **Blank 3D Grid:** Draw walls wall-by-wall with exact numeric length/angle entry or start from room presets.
  - **Blueprint / Floor Plan Underlay:** Place a floor plan image or PDF onto the ground plane, perform **2-point scale calibration** (with optional **Auto-Deskew** to straighten crooked scans to `0°/90°`) from a single known dimension, and trace 3D walls directly over it in Top-Down Orthographic mode (enhanced in Phase 3 with optional 1-click Gemini **Auto-Trace Draft Walls**).
- **Multi-Floor Stacked Building Model:**
  - 1+ stacked floors (basement, ground, upper levels) with flat ceilings, quick active-floor switching, ghosted floor-below alignment reference, stairs, and floor slab cutouts.
  - Arbitrary wall angles, per-wall thickness and height, mitered corner joins.
  - Doors with exact frame dimensions and 3D swing clearance arcs; windows with exact sill height and opening height.
  - Automatic closed-room polygon detection computing floor area (`m²`) and perimeter.

---

## 4. CAD Precision, Snapping & Validation

- **Snapping Engine:**
  - Configurable grid snap.
  - Wall-face flush snap (aligning back/sides cleanly to wall faces).
  - Corner and endpoint snap.
  - Neighbor object edge & center alignment guides.
  - Angle snap (`15° / 45° / 90°`).
  - Vertical surface stacking (placing items on tables, counters, shelves) and wall/ceiling mounting snap.
- **Live Editable Distance Callouts:** Selecting an item displays live dimensions to the nearest walls and neighboring objects; clicking any distance callout lets you type an exact numeric offset to move the item cleanly into position.
- **3D Tape-Measure Tool:** Interactive point-to-point distance measurement across 3D surfaces, corners, and heights.
- **Real-Time Collision & Clearance Warnings:**
  - Geometry/bounding-box overlap detection between items and walls.
  - Ergonomic & functional clearance validation: door swing arc interference, drawer/appliance/door pull-out clearance envelopes, and narrow walkway warnings (`< 80 cm`).

---

## 5. Hybrid Quick Item Generation (Image / Dimensions → 3D) & Catalog

- **Global Cross-Project Personal Item Catalog:**
  - Searchable, filterable, categorized, and tagged library shared across all projects and layouts.
  - Stores optional shopping metadata: `price`, `store`, `productUrl`, `brand`, `notes`, reference photo, and clearance envelopes.
- **Fast Path (Seconds — Manual or Gemini Vision → Parametric 3D):**
  - Enter exact `W × D × H` dimensions manually using built-in parametric furniture & fixture recipes (sofas, beds, dining/coffee tables, chairs, wardrobes, kitchen base/wall/tall cabinets & counters, appliances, bathroom fixtures), **or**
  - Upload a product photo or dimension spec sheet → **Gemini Vision** backend adapter extracts item name, category, exact `W × D × H`, PBR color/material palette, functional clearance zones, and an editable compound parametric 3D assembly in seconds.
- **Realistic Mesh Path (`.glb` / `.obj` Import or Image-to-3D API):**
  - Direct `.glb` / `.obj` upload, **or** pluggable **Image-to-3D `.glb`** adapters (`Tripo3D` / `Meshy` / `fal.ai`).
  - **Deterministic `.glb` Normalization Pipeline:** interactive orientation turntable to confirm the front axis, automatic bottom-center grounding (`min.y = 0`, X/Z centered), strict scaling to exact `W × D × H` millimeters (with uniform vs. 3-axis fit toggle), PBR material sanity checks, and automatic catalog thumbnail generation.
- **100% Offline / Zero-Key Baseline:** Manual dimensions, built-in parametric recipes, `.glb`/`.obj` imports, and the entire spatial planner work fully without external API keys.

---

## 6. Visual Realism, Hybrid PBR Materials, Lighting & MEP Layer

- **Hybrid PBR Material System:**
  - **Built-in Procedural PBR Defaults:** Immediate offline materials (woods, tiles, plaster, stone, metals, fabrics) ready out of the box.
  - **Local CC0 Material Manager:** Browse, download, and cache free photoreal PBR texture packs and sky HDRIs (e.g., AmbientCG / Poly Haven) to local disk.
  - **Custom Photo-to-Material Uploader:** Upload a real tile, wood plank, or fabric photo and enter its exact physical repeat size (e.g., `60 × 120 cm`), grout width, and roughness so real-scale tiling matches reality.
- **Architectural Finishes:** Per-wall, per-floor, and per-ceiling PBR material painting, baseboards/trim profiles, and realistic transmissive window glass.
- **Physical Lighting:**
  - Project Compass North arrow + time-of-day physical sun and sky casting accurate sunlight/shadows through windows.
  - Real light-emitting indoor fixtures (recessed spots, pendants, wall sconces, LED strips) with configurable brightness (lumens) and color temperature (Kelvin).
  - SSAO, contact shadows, and ACES Filmic tone mapping in the real-time viewport.
- **On-Demand Browser GPU Path Tracing ("Render Photoreal"):**
  - Powered by `three-gpu-pathtracer` running directly over the live Three.js scene graph for physically accurate bounced global illumination, reflections, glass refraction, and soft shadows with 100% geometric accuracy.
  - **Render Studio Panel:** Saved camera bookmarks, resolution & aspect-ratio presets, progressive sample counter with live preview, exposure/tone controls, and high-res PNG export.
- **Toggleable Technical / MEP Layer:**
  - Place and inspect electrical outlets, light switches, AC indoor/outdoor units, and water supply/drain points with exact horizontal wall offset and mounting height (`mm`).

---

## 7. Layout Variants, Shopping BOM & Complete Export Suite

- **Switchable Layout Variants:** Maintain multiple furniture/lighting scenarios (e.g., *Option A* vs *Option B*) over the same structural house shell.
- **Live Shopping / Budget BOM:** Real-time itemized bill of materials per active layout variant showing quantities, exact dimensions, prices, store links, notes, and category/total budgets.
- **Export Deliverables:**
  1. **High-Res PNG Renders:** Output directly from GPU path-tracing or real-time viewport snapshots.
  2. **Scaled 2D Architectural Plans (`SVG` & `PDF`):** True `1:50` or `1:100` scale vector sheets with walls, openings, door swings, item footprints, room areas/names, dimension chains, title block, and optional MEP overlay.
  3. **Shopping / BOM CSV:** Clean spreadsheet export for purchasing and budgeting.
  4. **Portable `.zip` Project Backup & Restore:** Self-contained archive bundling the project's SQLite data along with all referenced blueprints, `.glb` meshes, and custom PBR textures.

---

## 8. Monorepo Architecture & Technical Safeguards

### Repository Layout (`Node 22 + npm workspaces`)

```text
house-plan/
├── packages/
│   └── shared/          # Integer-mm geometry math, Zod schemas, snapping/collision/clearance
│                        # engine, room polygon solver, deterministic parametric 3D recipes
├── apps/
│   ├── server/          # Fastify + SQLite + local disk asset store + LAN QR mobile companion
│   │                    # + pluggable AI adapters (Gemini Vision, Tripo/Meshy/fal.ai)
│   │                    # + CC0 PBR material fetcher + PDF/SVG/ZIP export helpers
│   └── web/             # Vite + React 19 + TypeScript + Tailwind + Zustand (undo/redo)
│                        # + Three.js / React Three Fiber + three-gpu-pathtracer
└── data/                # Local git-ignored runtime store (SQLite DB, blueprints, .glb, PBR, renders)
```

### Key Architectural Safeguards

1. **Watertight, UV-Perfect Wall Geometry:** Instead of brittle generic CSG booleans, each wall generates clean extruded `THREE.Shape` elevation geometry with exact rectangular door/window hole cutouts, mitered corner joins, separate interior/exterior material zones, and world-space UV mapping so real-scale textures (e.g., `60 × 120 cm` tiles) align crisply at corners and remain 100% compatible with GPU path tracing.
2. **Deterministic `.glb` Normalization Pipeline:** Every uploaded or AI-generated `.glb`/`.obj` runs through a standard ingestion pipeline: quick front-axis turntable confirmation, bounding-box grounding (`min.y = 0`, X/Z centered), exact `W × D × H` millimeter scaling (uniform or 3-axis fit), PBR material validation, and automatic thumbnail capture.
3. **Path-Tracer-Ready Scene Discipline:** From Phase 1 onward, all walls, openings, parametric assemblies, and lights use standard `MeshStandardMaterial` / `MeshPhysicalMaterial`, clean normals/UVs, and physical light units so toggling `three-gpu-pathtracer` works seamlessly without maintaining a second scene graph.
4. **Offline-First Pluggable AI Adapters:** AI providers sit behind clean server-side interfaces; without API keys configured, the entire planner, parametric item studio, `.glb` importer, custom PBR material uploader, and GPU path tracer operate 100% locally.

---

## 9. Phased Implementation Roadmap

> **Workflow Rule:** Stop at the end of every major phase for hands-on testing and user confirmation before beginning the next phase.

### Phase 1 — Foundation, Storage & Accurate Multi-Floor 3D Shell
- Monorepo setup (`packages/shared`, `apps/server`, `apps/web`), SQLite schema & migrations, local `data/` asset store, and Project CRUD dashboard.
- Integer-`mm` coordinate engine, Metric (`cm`/`m`/`mm`) & Imperial (`ft`/`in`) formatter/parser, and command-based Undo/Redo.
- 3D-first viewport (Free 3D Orbit + Top-Down Orthographic camera toggle) with blueprint image/PDF underlay and 2-point scale calibration (plus optional **Auto-Deskew** to straighten crooked scans to `0°/90°`).
- Exact numeric wall/room drawing (arbitrary angles, variable thickness/height, mitered corner joins), watertight UV-mapped walls, doors with 3D swing clearance arcs, windows with exact sill & opening heights, room area/perimeter auto-calculation, and multi-floor stacking with ghosted floor-below alignment + stairs/slab cutouts.
- **Phase 1 Verification Gate:** Create a multi-floor project, calibrate a blueprint image, trace accurate walls, add doors/windows/stairs, and verify measurements & floor switching.

### Phase 2 — CAD Precision Placement, Snapping, Clearances, Variants & Catalog
- Global searchable **Personal Item Catalog** (DB + UI) with categories, tags, and shopping metadata (price, store URL, brand, notes).
- Starter built-in **parametric 3D furniture & fixture library** (sofas, beds, dining/coffee tables, chairs, wardrobes, kitchen cabinets/counters, appliances, bathroom fixtures) dynamically built to exact `W × D × H`.
- Full CAD placement engine: wall-face flush snap, corner/edge/center alignment guides, angle snap, vertical surface stacking & wall-mounting snap, **live clickable/editable distance callouts** to nearest walls & neighbors, 3D tape-measure tool, and real-time collision + clearance warnings (door swings, pull-out zones, narrow walkways `< 80 cm`).
- **Layout Variants** (switchable layouts sharing the same base walls) + live **Shopping / Budget BOM** drawer.
- **Phase 2 Verification Gate:** Place and snap items, type exact gaps into live distance labels, test collision/door-swing/walkway alerts, switch between two layout variants, and inspect the BOM.

### Phase 3 — Hybrid Quick Item Generation (Image / Dimensions → 3D) & Mobile Companion
- Quick Item Studio: create from exact `W × D × H` + presets/materials/clearance zones.
- Pluggable **Gemini Vision** backend adapter: upload product photo or dimension spec sheet → extracts name, category, exact `W × D × H`, PBR palette, clearance zones, and an editable compound parametric 3D assembly in seconds.
- **Gemini "Auto-Trace Draft Walls":** 1-click AI extraction of editable draft walls and openings from a calibrated blueprint underlay, placed directly over the scaled image for quick millimeter refinement.
- Direct `.glb`/`.obj` import + pluggable **Image-to-3D `.glb`** adapter (`Tripo3D` / `Meshy` / `fal.ai`) with orientation turntable, bottom-center grounding, exact `W × D × H` normalization, and auto-thumbnails.
- LAN **Mobile Companion** (QR code in desktop UI): browse projects on phone and snap/upload furniture or surface material photos directly into the local catalog.
- **Phase 3 Verification Gate:** Generate items from product photos (both instant parametric via Gemini and `.glb` upload/3D-gen), confirm exact dimensions in-scene, test Gemini Auto-Trace Draft Walls on a calibrated blueprint, and upload a photo from a phone over Wi-Fi.

### Phase 4 — Photorealistic PBR Materials, Lighting, Walkthrough & MEP Layer
- **Hybrid PBR Material System:** offline procedural defaults, CC0 material browser/downloader (caching AmbientCG / Poly Haven PBR packs & HDRIs to disk), and **custom photo-to-material** uploader with true tile/plank dimensions (e.g., `60 × 120 cm`, grout & roughness).
- Per-wall / per-floor / per-ceiling PBR material painting, baseboards/trim, realistic transmissive window glass.
- Physical lighting: compass North arrow + time-of-day sun/sky through windows, working indoor light fixtures (spots, pendants, LED strips with brightness & Kelvin), SSAO/contact shadows, ACES Filmic tone mapping.
- **Eye-level 1st-person walkthrough** camera (configurable eye height & lens FOV).
- Toggleable **MEP technical layer** (outlets, switches, AC units, water/drain points with exact wall & height coordinates).
- **Phase 4 Verification Gate:** Apply real-scale PBR materials (including a custom tile photo), adjust sun angle and indoor fixtures, walk through at eye level, and place/toggle MEP points.

### Phase 5 — On-Demand Browser GPU Path Tracing ("Render Photoreal")
- Integrate `three-gpu-pathtracer` over the live scene (syncing PBR materials, emissive/area indoor lights, HDRI/physical sky, and window glass transmission).
- Render Studio panel: saved camera bookmarks, resolution/aspect presets, progressive sample counter with live preview, exposure/tone controls, and high-res PNG snapshot export.
- **Phase 5 Verification Gate:** Render an interior camera angle with GPU path tracing, verify geometrically exact shadows/reflections/bounced light, and download a high-res PNG.

### Phase 6 — Architectural 2D Exports & Portable Project Archives
- Scaled **2D architectural plan exporter** generating exact vector **SVG** and printable **PDF** at true `1:50` or `1:100` scale (walls, openings, door swings, item footprints, room areas, dimension chains, title block, and optional MEP overlay).
- **Shopping / BOM CSV** export.
- Full portable **`.zip` project backup & restore** bundling SQLite project records plus all referenced blueprints, `.glb` meshes, and custom PBR textures.
- **Phase 6 Verification Gate:** Export a `1:50` PDF floor plan and check measured scale, export BOM CSV, and round-trip a `.zip` project backup.

---

## 10. Implementation Pipeline, Software Factory & Quality Gates

- **Phase 0 — Design System & Visual Mockup Gate:** Establish [DESIGN.md](./DESIGN.md) (semantic CSS tokens, spatial CAD UX standards, typography, component hierarchy) and approve high-fidelity visual mockups ([docs/mockups/](./mockups/README.md)) before implementing React UI.
- **Persistent Software Factory (Zero Reliance on Chat Memory):**
  - **Repository Constitution (`AGENTS.md` + scoped `AGENTS.md`):** Auto-injected invariants for integer-`mm` coordinates, pure `packages/shared`, Warm Light Studio UI fidelity, watertight BVH 3D geometry, Zod-bounded AI outputs, and mandatory human phase gates.
  - **Factory Runbooks & Status Board:** Live tracker at [STATUS.md](./STATUS.md) and per-phase checklists under `docs/phases/phase-<N>.md`, executed via project skills under `.agents/skills/` (`execute-phase-slice`, `phase-gate-audit`, `close-phase`).
  - **Key Technical Safeguards:** Early Phase 1 Slice 1 compatibility pin for `react@19` + `@react-three/fiber@9` + `three` + `three-mesh-bvh` + `three-gpu-pathtracer`, `better-sqlite3` WAL check, `pdfjs-dist` worker bundling, ESLint import boundaries on `packages/shared`, Zod-strict AI schemas, and mathematical vector SVG → PDF `1:50` scale exports.
- **Git Workflow:** Feature branch per phase (`phase-1-shell`, `phase-2-cad-catalog`, etc.), atomic commits per vertical slice (`shared` → `server` → `web`); merge to `main` and tag (`v0.1-phase-1`, etc.) only after user hands-on testing & sign-off.
- **Agent vs. Human Verification Protocol:**
  1. **Static Safety (Agent):** Strict TypeScript (`tsc --noEmit`) across `packages/shared`, `apps/server`, and `apps/web`, shared Zod schemas, and ESLint architecture boundaries.
  2. **Pure CAD Math & Geometry Unit Tests (Agent, `vitest`):** Integer-`mm` units, wall miter joins, opening bounds, room polygon areas, stair ergonomics math, snapping/collision/clearance math, and `MeshBVH` / normal / UV contract tests.
  3. **Server API & Persistence Integration Tests (Agent, `vitest` + Fastify `inject()` + temp SQLite):** Project CRUD, blueprint/asset uploads, `.zip` archives, and offline contract mocks for AI adapters.
  4. **Visual & UX Polish Gate (Agent, Live Browser Audit):** Start `npm run dev`, drive core flows in Chrome at `1440×900` and `1280×800`, verify zero console/WebGL/network errors, and audit rendered screenshots against `docs/DESIGN.md` and `docs/mockups/*.png`.
  5. **Human Acceptance Gate (Stop After Every Phase):** Agent publishes `phase_<N>_review.md` with exact verification results, one-command launch, and a 5–7 item hands-on checklist, stopping on the phase branch until user sign-off.
- **Live External API Verification Policy:** Commit `.env.example` in Phase 1; keep Phases 1–2 zero-key. Prompt for real API keys right when Phase 3 begins (`GEMINI_API_KEY` + chosen Image-to-3D key, e.g., `FAL_KEY`) and run dedicated live tests (`npm run test:ai:live` + live UI upload), plus live CC0 PBR fetch tests in Phase 4, while routine `npm run check` remains fast and credit-free via contract mocks.
- **Dev Ergonomics & Seed Fixture:** Single root `npm run dev` (shared TypeScript watch + Fastify + Vite proxy) and idempotent `npm run seed:demo` seeding `Demo — Two-Story Residence`.
- **Tracked Backlog ([STATUS.md](./STATUS.md)):** Arrow-key nudging for selected furniture (`↑/↓/←/→`), view-angle-dependent semi-transparent cutaway walls when exterior/interior walls obstruct the camera, draggable resize handles on docked side panels (Catalog, Inspector, BOM Drawer), structural column / boxed-in corner pillar tool, matched floor + baseboard tiles (Phase 4), partial dropped-ceiling / soffit zones inside rooms (Phase 4), and Android-friendly sketch / scan house mapping assist (Phase 3+).

