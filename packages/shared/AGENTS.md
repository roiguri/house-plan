# packages/shared — Engineering Rules

- All lengths, coordinates, thicknesses, openings, elevations, and clearances are **exact integer millimeters (`mm`)**.
- Never import `three`, `react`, `react-dom`, DOM globals, or `node:*` modules inside `packages/shared`.
- Every mathematical solver (units parsing/formatting, miter joins, opening bounds, room detection, stair ergonomics, snapping, clearances) must have deterministic Vitest unit tests covering normal and degenerate cases (`0` lengths, acute angles, unclosed loops, collinear walls).
- Export all shared Zod schemas, TypeScript types, and math helpers cleanly through `src/index.ts`.
