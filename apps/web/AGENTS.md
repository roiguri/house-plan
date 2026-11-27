# apps/web — Engineering Rules

- Strictly follow the **Warm Light Architectural Studio** design tokens in `docs/DESIGN.md` (`#FFFFFF` / `#F7F6F3` / `#EFECE6`, `#E5E2DC` 1px hairlines, matte charcoal `#1C1917` primary controls, `Inter` + `JetBrains Mono` `tabular-nums`).
- Match the slim docked layout and contextual right inspector behavior (`docs/mockups/01..17.png`): the right inspector renders ONLY when an element is selected.
- Convert shared integer `mm` values to Three.js meters (`mm / 1000`) strictly at the scene/UI boundary.
- Construct 3D shell meshes as watertight `BufferGeometry` with finite outward normals, world-meter UVs, `MeshStandardMaterial`/`MeshPhysicalMaterial`, and verify `MeshBVH` compatibility in tests.
- Dispose GPU geometries, materials, and textures on floor/project switches to prevent WebGL VRAM leaks.
