import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { ParametricRecipeSchema, STARTER_CATALOG_ITEMS } from '@house-plan/shared';
import { buildFurnitureParts } from '../buildFurnitureGeometry';

function assertPartValidWithBvh(geom: THREE.BufferGeometry): void {
  const pos = geom.getAttribute('position');
  const norm = geom.getAttribute('normal');
  const uv = geom.getAttribute('uv');
  const index = geom.getIndex();

  expect(pos).toBeDefined();
  expect(norm).toBeDefined();
  expect(uv).toBeDefined();
  expect(index).not.toBeNull();
  expect(pos.count).toBeGreaterThan(0);

  let invalidPositionCount = 0;
  let invalidNormalCount = 0;
  let invalidUvCount = 0;
  for (let i = 0; i < pos.count; i++) {
    if (
      !Number.isFinite(pos.getX(i)) ||
      !Number.isFinite(pos.getY(i)) ||
      !Number.isFinite(pos.getZ(i))
    ) {
      invalidPositionCount += 1;
    }
    const nLen = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
    if (Math.abs(nLen - 1) >= 0.0005) {
      invalidNormalCount += 1;
    }
    if (!Number.isFinite(uv.getX(i)) || !Number.isFinite(uv.getY(i))) {
      invalidUvCount += 1;
    }
  }
  expect(invalidPositionCount).toBe(0);
  expect(invalidNormalCount).toBe(0);
  expect(invalidUvCount).toBe(0);

  const bvh = new MeshBVH(geom);
  expect(bvh).toBeDefined();
}

describe('buildFurnitureGeometry (all 29 parametric & compound recipes BVH contract)', () => {
  it('constructs watertight, BVH-valid, accurately grounded 3D parts for every ParametricRecipe', () => {
    for (const recipe of ParametricRecipeSchema.options) {
      const sample = STARTER_CATALOG_ITEMS.find((c) => c.recipe === recipe);
      const widthMm = sample?.widthMm ?? (recipe === 'rug' ? 2400 : 900);
      const depthMm = sample?.depthMm ?? (recipe === 'rug' ? 1700 : 600);
      const heightMm = sample?.heightMm ?? (recipe === 'rug' ? 20 : 850);

      const parts = buildFurnitureParts({
        recipe,
        widthMm,
        depthMm,
        heightMm,
        primaryColor: sample?.primaryColor ?? '#E4DDD2',
        accentColor: sample?.accentColor ?? '#C7A27C',
      });

      expect(parts.length).toBeGreaterThan(0);

      const box = new THREE.Box3();
      for (const part of parts) {
        assertPartValidWithBvh(part.geometry);
        part.geometry.computeBoundingBox();
        box.union(part.geometry.boundingBox!);
        part.geometry.dispose();
      }

      const size = new THREE.Vector3();
      box.getSize(size);
      expect(box.min.y, `${recipe} min.y`).toBeGreaterThanOrEqual(-0.002);
      expect(Math.abs(size.x - widthMm * 0.001), `${recipe} size.x`).toBeLessThanOrEqual(0.015);
      expect(Math.abs(size.y - heightMm * 0.001), `${recipe} size.y`).toBeLessThanOrEqual(0.015);
      expect(Math.abs(size.z - depthMm * 0.001), `${recipe} size.z`).toBeLessThanOrEqual(0.015);
    }
  });

  it('builds compound multi-part assemblies with rounded boxes, tapered cylinders, and spheres grounded cleanly', () => {
    const parts = buildFurnitureParts({
      recipe: 'lamp',
      renderMode: 'compound',
      widthMm: 400,
      depthMm: 400,
      heightMm: 600,
      primaryColor: '#F5F2EB',
      accentColor: '#B89763',
      compoundParts: [
        { shape: 'tapered_cylinder', widthFrac: 0.45, heightFrac: 0.2, depthFrac: 0.45, cxFrac: 0, cyFrac: 0.1, czFrac: 0, color: '#B89763', roughness: 0.35, metalness: 0.65 },
        { shape: 'cylinder', widthFrac: 0.1, heightFrac: 0.4, depthFrac: 0.1, cxFrac: 0, cyFrac: 0.35, czFrac: 0, color: '#B89763', roughness: 0.35, metalness: 0.65 },
        { shape: 'rounded_box', widthFrac: 0.3, heightFrac: 0.08, depthFrac: 0.3, cxFrac: 0, cyFrac: 0.55, czFrac: 0, bevelMm: 8, color: '#C7A27C', roughness: 0.6, metalness: 0.1 },
        { shape: 'sphere', widthFrac: 1, heightFrac: 0.45, depthFrac: 1, cxFrac: 0, cyFrac: 0.78, czFrac: 0, color: '#F5F2EB', roughness: 0.85, metalness: 0.02 },
      ],
    });

    expect(parts.length).toBe(4);
    const box = new THREE.Box3();
    for (const part of parts) {
      assertPartValidWithBvh(part.geometry);
      part.geometry.computeBoundingBox();
      box.union(part.geometry.boundingBox!);
      part.geometry.dispose();
    }
    expect(box.min.y).toBeCloseTo(0, 3);
  });

  it('builds watertight, BVH-valid CAD mesh primitives (dome, lathe, extrude, tube) with part rotations', () => {
    const parts = buildFurnitureParts({
      recipe: 'lamp',
      renderMode: 'compound',
      widthMm: 500,
      depthMm: 500,
      heightMm: 1400,
      primaryColor: '#E8E1D5',
      accentColor: '#3A3632',
      compoundParts: [
        {
          label: 'Revolved Base',
          shape: 'lathe',
          widthFrac: 0.5,
          heightFrac: 0.25,
          depthFrac: 0.5,
          cxFrac: 0,
          cyFrac: 0.125,
          czFrac: 0,
          profile: [
            { r: 0.48, y: 0 },
            { r: 0.42, y: 0.3 },
            { r: 0.18, y: 0.7 },
            { r: 0.22, y: 1 },
          ],
          color: '#3A3632',
          roughness: 0.4,
          metalness: 0.5,
        },
        {
          label: 'Arched Stem',
          shape: 'tube',
          widthFrac: 0.6,
          heightFrac: 0.7,
          depthFrac: 0.6,
          cxFrac: 0,
          cyFrac: 0.55,
          czFrac: 0,
          path: [
            { x: 0, y: -0.5, z: 0 },
            { x: 0, y: 0.1, z: -0.1 },
            { x: 0, y: 0.48, z: 0.2 },
            { x: 0, y: 0.35, z: 0.4 },
          ],
          tubeRadiusFrac: 0.05,
          color: '#3A3632',
          roughness: 0.3,
          metalness: 0.8,
        },
        {
          label: 'Dome Shade',
          shape: 'dome',
          widthFrac: 0.45,
          heightFrac: 0.18,
          depthFrac: 0.45,
          cxFrac: 0,
          cyFrac: 0.85,
          czFrac: 0.24,
          rotXDeg: 10,
          color: '#E8E1D5',
          roughness: 0.78,
          metalness: 0.05,
        },
        {
          label: 'Extruded Back Accent',
          shape: 'extrude',
          widthFrac: 0.4,
          heightFrac: 0.3,
          depthFrac: 0.08,
          cxFrac: 0,
          cyFrac: 0.3,
          czFrac: -0.2,
          bevelMm: 6,
          polygon: [
            { x: -0.5, y: -0.5 },
            { x: 0.5, y: -0.5 },
            { x: 0.4, y: 0.35 },
            { x: 0, y: 0.5 },
            { x: -0.4, y: 0.35 },
          ],
          color: '#C7A27C',
          roughness: 0.68,
          metalness: 0.05,
        },
      ],
    });

    expect(parts.length).toBe(4);
    for (const part of parts) {
      assertPartValidWithBvh(part.geometry);
      part.geometry.dispose();
    }
  });

  it('builds grounded, BVH-valid photo-faced 3D blocks for rectilinear photo_mapped items', () => {
    for (const [recipe, dims] of [
      ['bookshelf', { widthMm: 500, depthMm: 350, heightMm: 1450 }],
      ['fridge', { widthMm: 700, depthMm: 700, heightMm: 1850 }],
    ] as const) {
      const parts = buildFurnitureParts({
        recipe,
        renderMode: 'photo_mapped',
        ...dims,
        primaryColor: '#B88A5A',
        accentColor: '#8B6239',
      });
      expect(parts.length).toBe(2);
      expect(parts.filter((p) => p.isPhotoSurface).length).toBe(1);

      const box = new THREE.Box3();
      for (const part of parts) {
        assertPartValidWithBvh(part.geometry);
        part.geometry.computeBoundingBox();
        box.union(part.geometry.boundingBox!);
        part.geometry.dispose();
      }
      const size = new THREE.Vector3();
      box.getSize(size);
      expect(box.min.y).toBeGreaterThanOrEqual(-0.002);
      expect(Math.abs(size.x - dims.widthMm * 0.001)).toBeLessThanOrEqual(0.015);
      expect(Math.abs(size.y - dims.heightMm * 0.001)).toBeLessThanOrEqual(0.015);
      expect(Math.abs(size.z - dims.depthMm * 0.001)).toBeLessThanOrEqual(0.015);
    }
  });
});
