---
name: execute-phase-slice
description: Use this skill when implementing any vertical slice inside an active implementation phase for House Plan so shared math, server persistence, UI/3D fidelity, and atomic Git commits stay consistent without relying on memory.
---

# Execute Phase Slice

## Procedure

1. **Load Canonical Context:**
   - Read `docs/STATUS.md` and the active phase runbook `docs/phases/phase-<N>.md`.
   - Identify the target slice, exact file boundaries, and referenced screenshots in `docs/mockups/README.md`.
   - Inspect any target `docs/mockups/*.png` images with `read_file` when implementing UI components.

2. **Implement Bottom-Up Vertical Slice:**
   - **Shared (`packages/shared`):** Add Zod schemas and pure integer-`mm` math first, paired with deterministic Vitest unit tests.
   - **Server (`apps/server`):** Add SQLite migrations, Fastify routes validated via shared Zod schemas, disk asset cleanup, and Fastify `inject()` integration tests against temp SQLite DBs.
   - **Web (`apps/web`):** Build Three.js geometry (with `MeshBVH` / normal / UV contract tests where applicable) and Warm Light Studio UI matching `docs/DESIGN.md` and target mockups.

3. **Verify Slice Quality:**
   - Run `npm run check` (`typecheck`, `lint`, and `vitest` suite) and ensure exit code `0`.

4. **Update Board & Commit Atomically:**
   - Check off completed slice items in `docs/phases/phase-<N>.md` and update `docs/STATUS.md`.
   - Commit the slice cleanly on the active phase branch (`phase-<N>-*`).
