---
name: close-phase
description: Use this skill only after the user explicitly approves a completed phase review to merge the phase branch into main, tag the milestone, update docs/STATUS.md, and prepare the next phase branch.
---

# Close Phase

## Preconditions
- The user has explicitly confirmed sign-off on the completed phase's `phase_<N>_review.md`.
- `git status` on `phase-<N>-*` is completely clean and all checks passed after the last edit.

## Procedure

1. **Merge & Tag on `main`:**
   - Switch to `main`: `git checkout main`.
   - Merge `--no-ff phase-<N>-<slug>` into `main` so phase history stays structured.
   - Create annotated tag `v0.<N>-phase-<N>` (e.g., `v0.1-phase-1`).

2. **Advance Factory Board:**
   - Update `docs/STATUS.md` marking Phase `<N>` complete with merge commit/tag and initializing Phase `<N+1>`.
   - Commit `docs/STATUS.md` (and `docs/phases/phase-<N+1>.md`) on `main`.

3. **Branch Next Phase:**
   - Create `git checkout -b phase-<N+1>-<slug>` and begin Slice 1 of the next phase (prompting early for any newly required external API keys, such as Gemini & Image-to-3D keys at the start of Phase 3).
