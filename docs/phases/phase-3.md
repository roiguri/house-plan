# Phase 3 Runbook — Quick Item Studio (AI / `.glb`), Photo-to-Furniture & Mobile Companion

- **Branch:** `phase-3-ai-items-mobile`
- **Design References:** [DESIGN.md](../DESIGN.md) & Mockups `10`–`12` in [docs/mockups/README.md](../mockups/README.md)
  - `10-studio-quick-item-vision.png`
  - `11-studio-glb-turntable-import.png`
  - `12-mobile-companion-lan.png`

---

## Technical Safeguards Required in Phase 3
1. **Tiered Photo-to-Furniture Pipeline (Best Quality + Lowest Cost):**
   - **Fast Default (< 2 sec, < \$0.002):** Gemini Vision extracts exact `W × D × H` dimensions, category, material swatches, clearances, and a multi-part sculpted **Compound Assembly** (`rounded_box`, `cylinder`, `tapered_cylinder`, `sphere`) — OR switches automatically to **Photo-Mapped 2.5D** for flat/framed items (`rug`, `wall_art`, `mirror`) so rooms are immediately editable.
   - **Async Background 3D Mesh Upgrade Queue (`asset_jobs`):** Users can trigger a 1-click **"HD 3D Mesh"** upgrade (`queued → cleaning → generating_3d → optimizing → ready`) with server-side photo cleanup, pluggable Image-to-3D (`fal` / `tripo` / `meshy` or deterministic mock), automatic `.glb` grounding/poly-check, and hot-swap onto the catalog entry + already-placed furniture without blocking the UI.
   - **Power-User `.glb`/`.obj` Turntable:** Direct mesh upload (`max 25 MB`) with front-axis turntable (`Rotate 90°`), `Z-Up Fix`, `Exact Box` vs `Lock Aspect` millimeter scaling, triangle/size guardrails, and `MeshBVH` verification.
2. **Zod-Bounded Pluggable AI Adapters (Zero Raw Code):** Both `Gemini Vision → Compound Item` and `Gemini Vision → Auto-Trace Draft Walls` validate every response strictly against shared Zod contracts in `packages/shared`.
3. **Offline-First Dev & Cost-Free CI (`npm run check`):** All provider adapters sit behind clean interfaces (`GEMINI_API_KEY`, `FAL_KEY` / `TRIPO_API_KEY` / `MESHY_API_KEY`) with deterministic offline mocks (`HOUSE_PLAN_AI_MOCK=1` or missing key) so `npm run check` runs free offline. Live provider smoke checks run via explicit `npm run test:ai:live`.
4. **Android/iOS LAN Mobile Companion (`/mobile`):** Responsive QR-linked mobile web client over home Wi-Fi (`HOST=0.0.0.0`) with camera upload straight into the desktop Photo-to-Furniture studio & blueprint sketch inbox.

---

## Vertical Slice Checklist

### Slice 1 — `packages/shared` Compound Item, `.glb` Normalization & AI Contract Schemas
- [x] Extend `schemas.ts` (`rug`, `wall_art`, `mirror`, `plant`, `sideboard` recipes; `CompoundPartSchema`, `RenderModeSchema`, `ModelAssetConfigSchema`, `AssetJobSchema`, `VisionItemProposalSchema`, `AutoTraceWallsProposalSchema`, `MobileInboxItemSchema`, `AiProvidersStatusSchema`, `CompanionInfoSchema`)
- [x] Update `createPlacedItemFromCatalog` in `starterCatalog.ts` to carry `renderMode`, `compoundParts`, `photoTextureUrl`, `sourcePhotoUrl`, `modelAsset`, and `pendingMeshJobId`
- [x] Pure `assetMath.ts` (`computeNormalizedMeshTransform` with `zUpFix` / `frontYawDeg` / grounding & performance warnings, `convertAutoTraceToFloorDraft` transforming `[0..1]` UV wall traces onto rotated/calibrated blueprints with endpoint clustering & `validateAndClampOpening`)
- [x] Deterministic Vitest tests (`assetMath.test.ts`)

### Slice 2 — `apps/server` Asset Storage, Pluggable AI Adapters, Async 3D Queue & LAN Companion API
- [x] SQLite migration v3 (`asset_jobs` + `mobile_uploads` tables) + `uploads` disk directory (`DATA_DIR/assets/uploads`)
- [x] `glbUtils.ts`: `.glb` binary / `.obj` validation, triangle & AABB inspector, plus valid procedural sculpted `.glb` generator (`buildMockSculptedGlb`) for offline/mock async jobs
- [x] `routes/assets.ts` (`/api/assets/photos`, `/api/assets/models`), `ai/providers.ts` + `routes/ai.ts` (`/api/ai/status`, `/api/ai/vision-item`, `/api/ai/auto-trace-walls`, async `POST /api/ai/jobs/image-to-3d` with hot-swap catalog update, `GET /api/ai/jobs`), `routes/companion.ts` (`/api/companion/info`, `/api/companion/inbox`), `npm run test:ai:live` + `phase3.test.ts` Fastify integration tests

### Slice 3 — `apps/web` Quick Item Studio (`10–11.png`), Sculpted 3D / `.glb` Renderer & Auto-Trace Draft Walls
- [x] Upgrade `buildFurnitureGeometry.ts` (beveled `RoundedBoxGeometry` cushions/sculpted presets + `buildCompoundFurnitureParts`), `PlacedItemsMesh.tsx` (compound parts, photo-mapped textures, normalized `.glb`/`.obj` loading via `GLTFLoader`/`OBJLoader`, `MeshBVH` safety, async job badge), and offscreen `renderCatalogThumbnail.ts`
- [x] Upgrade `CreateCatalogItemModal.tsx` into full **Quick Item Studio** (`10-studio-quick-item-vision.png` & `11-studio-glb-turntable-import.png`) supporting **From Photo / Spec** (instant parametric/photo-mapped + 1-click async HD 3D mesh upgrade), **From Dimensions**, and **3D Mesh (`.glb`/`.obj`) Turntable**
- [x] Blueprint Underlay **Auto-Trace Draft Walls** action: extracts walls/openings/rooms from calibrated blueprint/sketch, renders preview overlay in 2D Plan/3D, accepts into active floor cleanly

### Slice 4 — `apps/web` LAN Mobile Companion (`12.png`), Desktop Phone Sync QR & Live Polling
- [x] Responsive `/mobile` route (`12-mobile-companion-lan.png`) tailored for Android Chrome & iOS Safari: capture/upload furniture photo, blueprint/sketch photo, or surface material photo with optional Gemini auto-extract + recently synced list + read-only 3D project viewer
- [x] Desktop **Phone Sync** QR modal/popover in studio top bar + live background polling for active `asset_jobs` and incoming `mobile_uploads` (with 1-click import into Quick Item Studio or Blueprint)

---

## Phase 3 Verification Gate (Definition of Done)
- [x] `npm run check` passes (`0` TS errors, `0` lint warnings/errors, `14` Vitest test files / `51` tests passing cleanly offline in `3.85s`)
- [x] `npm run build` succeeds across all 3 workspaces (`@house-plan/shared`, `@house-plan/server`, `@house-plan/web`, `2219` Vite modules)
- [x] `npm run seed:demo -w @house-plan/server` populates clean demo & starter catalog idempotently (`Demo — Two-Story Residence`, 2 floors, `160.0 m²`)
- [x] Headless Chrome & Visual UX Audit (`1440×900`, `1280×800`, and `/mobile` `390×844` viewport): `"status": "PASS"`, `0` console/WebGL/network errors across all 15 checkpoints including 2-step Mark & Extract, Photo-Textured 3D rectilinear blocks & thumbnails, 4-corner planar dewarp, `AI Clean / Straighten` (`gemini-3.1-flash-image`), async HD 3D mesh hot-swap, `.glb` turntable import, Auto-Trace Draft Walls, and Mobile Companion upload → desktop catalog sync
- [x] Live provider smoke test (`npm run test:ai:live`) passed against `gemini-3.8-flash` (Step-1 detect, Step-2 focused extract, multi-item scene, 8-wall auto-trace) and `gemini-3.1-flash-image` (`cleanExtractItemImage`)
- [x] Published `phase_3_review.md` on `phase-3-ai-items-mobile` and received user sign-off
