---
name: phase-gate-audit
description: Use this skill at the end of every implementation phase to run the full 4-layer automated verification gate, live Chrome visual audit, and publish the human review report before stopping for user sign-off.
---

# Phase Gate Audit

## Procedure

1. **Layers 1–3 Automated Gate:**
   - Run `npm run check` (strict TypeScript across all workspaces, ESLint boundary rules, pure CAD unit tests, Fastify/SQLite integration tests, Three.js BVH geometry tests).
   - Run `npm run build` across `@house-plan/shared`, `@house-plan/server`, and `@house-plan/web`.
   - Run `npm run seed:demo` to ensure the deterministic multi-floor sample fixture loads cleanly.
   - *(Phase 3+ when live keys are configured: run `npm run test:ai:live`; Phase 4: run live CC0 PBR fetch check.)*

2. **Layer 4 Live Browser & Visual UX Audit:**
   - Start `npm run dev` as a background daemon (`IsDaemon: true`) and wait for server (`:3001`) and web (`:5173`) readiness.
   - Delegate to the `browser` subagent to test all phase user flows at `1440×900` and `1280×800`, verify **0 console errors, 0 WebGL/shader errors, 0 failed network requests**, and audit rendered views against `docs/DESIGN.md` and `docs/mockups/`.
   - Fix any discovered issues, re-run `npm run check` and `npm run build`, and re-verify before shutting down the `npm run dev` daemon cleanly.

3. **Record Status & Stop for Human Review:**
   - Update `docs/phases/phase-<N>.md` and `docs/STATUS.md` with exact gate results and commit cleanly on the phase branch.
   - Publish a user-facing `phase_<N>_review.md` artifact containing verification results, one-command local launch instructions, and a concise 5-minute human acceptance checklist.
   - **STOP** — do not merge to `main`, tag, or start the next phase until the user signs off.
