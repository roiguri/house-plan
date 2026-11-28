# Phase 3 Runbook — Quick Item Studio (AI / `.glb`) & Mobile Companion

- **Branch:** `phase-3-ai-items-mobile`
- **Design References:** [DESIGN.md](../DESIGN.md) & Mockups `10`–`12` in [docs/mockups/README.md](../mockups/README.md)
  - `10-studio-quick-item-vision.png`
  - `11-studio-glb-turntable-import.png`
  - `12-mobile-companion-lan.png`

---

## Technical Safeguards Required in Phase 3
1. **Zod-Bounded Pluggable AI Adapters (Zero Raw Code):** Both `Gemini Vision → Compound Item` and `Gemini Vision → Auto-Trace Draft Walls` must validate every provider response with strict Zod schemas in `packages/shared` before writing geometry or catalog items. Never evaluate raw AI strings as code or Three.js scripts.
2. **Offline-First Dev & Cost-Free CI (`npm run check`):** All provider adapters sit behind clean interfaces (`GeminiVisionAdapter`, `ImageTo3DAdapter`) with deterministic local contract mocks so `npm run check` stays fast and credit-free without keys. Real provider calls execute in explicit `npm run test:ai:live` tests or when configured in `.env`.
3. **Deterministic `.glb` Normalization Pipeline:** Uploaded or AI-generated `.glb` / `.obj` assets pass through a predictable pipeline: local disk storage under `DATA_DIR/assets/models/`, Y-rotation front-axis turntable alignment (`frontYawDeg`), bottom-center grounding (`min.y = 0`, X/Z centered), exact integer-millimeter `W × D × H` bounding-box scaling (`scaleMode`: fit uniform vs. exact `W×D×H`), `MeshBVH` build verification, and automatic offscreen studio thumbnail capture.
4. **LAN Mobile Companion Security & Android Compatibility:** Responsive `/mobile` web route works directly in Chrome on Android and Safari on iOS over local Wi-Fi via QR code (`HOST=0.0.0.0`), with safe file-type/size validation for camera uploads straight into the catalog & blueprint inbox.

---

## Vertical Slice Checklist

### Slice 1 — `packages/shared` Compound Item, `.glb` Normalization & AI Contract Schemas
- [ ] Extend catalog/placed-item schemas (`CustomAssetSource`, optional compound part primitives array for rich AI/user-composed furniture, `modelUrl`, `frontYawDeg`, `scaleMode`, mobile inbox upload record schemas)
- [ ] Strict Zod contracts for Gemini Vision Item Extraction (`VisionItemProposalSchema`) and Auto-Trace Draft Walls (`AutoTraceWallsProposalSchema`: normalized wall segments & door/window guesses mapped cleanly to exact integer `mm`)
- [ ] Pure `.glb` bounding-box normalization & auto-trace coordinate transform math + deterministic Vitest unit tests

### Slice 2 — `apps/server` Asset Storage, Pluggable AI Adapters, Auto-Trace & LAN Companion API
- [ ] SQLite migration v3 (`mobile_uploads` / asset metadata if needed) + disk storage routes (`/api/assets/models`, `/api/assets/uploads` + static/stream serving)
- [ ] Pluggable `GeminiVisionAdapter` (Item extraction from photo/spec + Auto-Trace Draft Walls from calibrated blueprint or annotated paper sketch) + `ImageTo3DAdapter` (`fal` / `tripo` / `meshy` interface) with deterministic offline contract fallbacks
- [ ] LAN network discovery helper (`/api/companion/info` returning accessible Wi-Fi URL for QR generation) + inbox push/poll endpoints
- [ ] `npm run test:ai:live` explicit smoke script + Fastify `inject()` integration tests (`ai.test.ts`, `assets.test.ts`, `companion.test.ts`)

### Slice 3 — `apps/web` Quick Item Studio (`10–11.png`), `.glb` Turntable & Auto-Trace Draft Walls
- [ ] Upgrade `PlacedItemsMesh.tsx` & thumbnail renderer to support multi-part compound assemblies and normalized `.glb`/`.obj` models (`MeshBVH` + clean disposal)
- [ ] Upgrade Quick Item Studio modal (`CreateCatalogItemModal` / Quick Item Studio matching `10-studio-quick-item-vision.png` & `11-studio-glb-turntable-import.png`): Photo/Spec → AI Compound 3D tab, `.glb`/`.obj` & Image-to-3D Turntable tab (`Rotate 90°`, bounding-box `W × D × H` grounding), and Parametric Builder tab
- [ ] Blueprint Underlay **Auto-Trace Draft Walls** button: sends calibrated blueprint image/region to adapter, previews extracted walls/openings on the 2D Plan/3D canvas with one-click Accept / Adjust / Discard

### Slice 4 — `apps/web` LAN Mobile Companion (`12.png`), QR Popover & Phone-to-Catalog Inbox
- [ ] Responsive `/mobile` route (`12-mobile-companion-lan.png`): browse saved house plans on Android/iOS, inspect 3D/BOM summary, and snap/upload furniture photos, store dimension screenshots, or paper house sketches directly into the desktop studio
- [ ] Desktop **Phone Sync** QR popover in studio header/sidebar listing local Wi-Fi URL (`0.0.0.0` notice if bound to `127.0.0.1`), showing live incoming phone uploads for 1-click import into Quick Item Studio or Blueprint Underlay

---

## Phase 3 Verification Gate (Definition of Done)
- [ ] `npm run check` passes (`0` TS errors, `0` lint errors, all Vitest suites passing cleanly offline)
- [ ] `npm run build` succeeds across all 3 workspaces
- [ ] `npm run seed:demo` populates clean demo & starter catalog idempotently
- [ ] Headless Chrome & Visual UX Audit (`1440×900`, `1280×800`, and `/mobile` viewport `390×844`): `0` console/WebGL/network errors across Quick Item Studio, `.glb` turntable import, Auto-Trace Draft Walls preview/accept, and Mobile Companion upload → desktop catalog refresh
- [ ] If external keys are configured in `.env`, run explicit `npm run test:ai:live` smoke tests
- [ ] Publish `phase_3_review.md` on `phase-3-ai-items-mobile` and **stop** for user sign-off
