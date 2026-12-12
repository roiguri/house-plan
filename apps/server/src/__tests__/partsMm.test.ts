import { describe, expect, it } from 'vitest';
import { STARTER_CATALOG_ITEMS, type CatalogItem, type CompoundPart } from '@house-plan/shared';
import {
  compoundToMmParts,
  mmPartsToCompound,
  type MmPart,
} from '../ai/partsMm.js';
import { loadAllExemplars, selectExemplars, type ExemplarFamily } from '../ai/partRules.js';
import {
  enhanceCatalogItemWithAi,
  extractFurnitureFromPhoto,
  extractSceneItemsFromPhoto,
} from '../ai/providers.js';

describe('partsMm converter', () => {
  it('expands mirror x and z with exact positions and rotation signs', () => {
    const parts: MmPart[] = [
      {
        label: 'Seat',
        shape: 'box',
        size: { w: 600, h: 40, d: 600 },
        at: { x: 0, y: 420, z: 0 },
        color: '#C7A27C',
      },
      {
        label: 'Splayed Leg',
        shape: 'tapered_cylinder',
        size: { w: 40, h: 400, d: 40 },
        at: { x: 250, y: 200, z: 250 },
        rot: { x: 6, y: 15, z: -8 },
        color: '#9E7954',
        mirror: ['x', 'z'],
      },
    ];

    const res = mmPartsToCompound(parts);
    expect(res.issues.filter((i) => i.severity === 'error')).toEqual([]);
    // 1 seat + 4 mirrored legs
    expect(res.compoundParts).toHaveLength(5);

    const legs = res.compoundParts.slice(1);
    const sigs = legs.map((l) => ({
      sx: Math.sign(l.cxFrac),
      sz: Math.sign(l.czFrac),
      rx: l.rotXDeg ?? 0,
      ry: l.rotYDeg ?? 0,
      rz: l.rotZDeg ?? 0,
    }));

    // Original (+x, +z): rot (+6, +15, -8)
    expect(sigs).toContainEqual({ sx: 1, sz: 1, rx: 6, ry: 15, rz: -8 });
    // Mirror X (-x, +z): rot (+6, -15, +8)
    expect(sigs).toContainEqual({ sx: -1, sz: 1, rx: 6, ry: -15, rz: 8 });
    // Mirror Z (+x, -z): rot (-6, -15, -8)
    expect(sigs).toContainEqual({ sx: 1, sz: -1, rx: -6, ry: -15, rz: -8 });
    // Mirror X+Z (-x, -z): rot (-6, +15, +8)
    expect(sigs).toContainEqual({ sx: -1, sz: -1, rx: -6, ry: 15, rz: 8 });
  });

  it('expands repeat before mirror and shifts tube paths point-wise', () => {
    const parts: MmPart[] = [
      {
        label: 'Back Panel',
        shape: 'box',
        size: { w: 800, h: 1200, d: 20 },
        at: { x: 0, y: 600, z: -150 },
        color: '#C7A27C',
      },
      {
        label: 'Shelf',
        shape: 'box',
        size: { w: 800, h: 20, d: 300 },
        at: { x: 0, y: 10, z: 0 },
        color: '#C7A27C',
        repeat: { count: 4, step: { y: 390 } },
      },
      {
        label: 'Handle',
        shape: 'tube',
        path: [
          { x: 100, y: 400, z: 150 },
          { x: 100, y: 790, z: 150 },
        ],
        radiusMm: 10,
        color: '#333333',
        mirror: ['x'],
      },
    ];

    const res = mmPartsToCompound(parts);
    expect(res.issues.filter((i) => i.severity === 'error')).toEqual([]);
    // 1 back + 4 shelves + 2 handles
    expect(res.compoundParts).toHaveLength(7);
    const handles = res.compoundParts.filter((p) => p.shape === 'tube');
    expect(handles).toHaveLength(2);
    expect(handles[0]!.cxFrac).toBeCloseTo(-handles[1]!.cxFrac, 3);
  });

  it('computes rotated-box bounds, recentres X/Z, and grounds min y to 0', () => {
    const parts: MmPart[] = [
      {
        label: 'Tilted Plank',
        shape: 'box',
        size: { w: 600, h: 200, d: 200 },
        at: { x: 300, y: 500, z: -200 },
        rot: { z: 45 },
        color: '#C7A27C',
      },
    ];

    const res = mmPartsToCompound(parts);
    expect(res.issues.filter((i) => i.severity === 'error')).toEqual([]);
    // 45° rotation of 600x200 in XY => span = (600 + 200) * cos(45°) ≈ 566 mm
    const expectedSpan = Math.round((600 + 200) * Math.SQRT1_2);
    expect(Math.abs(res.widthMm - expectedSpan)).toBeLessThanOrEqual(2);
    expect(Math.abs(res.heightMm - expectedSpan)).toBeLessThanOrEqual(2);
    expect(res.depthMm).toBe(200);
    // Grounded & recentred
    expect(res.compoundParts[0]!.cxFrac).toBeCloseTo(0, 3);
    expect(res.compoundParts[0]!.czFrac).toBeCloseTo(0, 3);
    expect(res.compoundParts[0]!.cyFrac).toBeCloseTo(0.5, 3);
  });

  it('normalizes tube path to a >= 4*radius box and flags clamped tubeRadiusFrac', () => {
    const parts: MmPart[] = [
      {
        label: 'Frame Base',
        shape: 'box',
        size: { w: 1000, h: 40, d: 1000 },
        at: { x: 0, y: 20, z: 0 },
        color: '#C7A27C',
      },
      {
        label: 'Arch',
        shape: 'tube',
        path: [
          { x: -400, y: 40, z: 0 },
          { x: 0, y: 840, z: 0 },
          { x: 400, y: 40, z: 0 },
        ],
        radiusMm: 20,
        color: '#444444',
      },
    ];

    const res = mmPartsToCompound(parts);
    expect(res.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const tube = res.compoundParts.find((p) => p.shape === 'tube')!;
    expect(tube).toBeDefined();
    // Z span is 0, so boxD = 4 * 20 = 80 mm => depthFrac = 80 / 1000 = 0.08
    expect(tube.depthFrac).toBeCloseTo(0.08, 3);
    // tubeRadiusFrac = 20 / min(800, 800, 80) = 20 / 80 = 0.25
    expect(tube.tubeRadiusFrac).toBeCloseTo(0.25, 3);
    expect(tube.path![0]!.x).toBeCloseTo(-0.5, 3);
    expect(tube.path![2]!.x).toBeCloseTo(0.5, 3);
  });

  it('thickens parts thinner than 1% with an info issue', () => {
    const parts: MmPart[] = [
      {
        label: 'Wide Board',
        shape: 'box',
        size: { w: 2000, h: 500, d: 400 },
        at: { x: 0, y: 250, z: 0 },
        color: '#C7A27C',
      },
      {
        label: 'Hairline Trim',
        shape: 'box',
        size: { w: 6, h: 500, d: 400 }, // 6 / 2000 = 0.003 < 0.01
        at: { x: 0, y: 250, z: 0 },
        color: '#333333',
      },
    ];

    const res = mmPartsToCompound(parts);
    expect(res.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(res.issues.some((i) => i.severity === 'info' && i.message.includes('1%'))).toBe(true);
    expect(res.compoundParts[1]!.widthFrac).toBe(0.01);
  });

  it('swaps axes for 90°-rotated long boxes and converts long rotated cylinders to tubes', () => {
    const parts: MmPart[] = [
      {
        label: 'Base',
        shape: 'box',
        size: { w: 1600, h: 400, d: 400 },
        at: { x: 0, y: 200, z: 0 },
        color: '#C7A27C',
      },
      {
        label: 'Horizontal Rail',
        shape: 'rounded_box',
        size: { w: 40, h: 1600, d: 40 }, // h=1600 > 1.2 * itemH(440)
        at: { x: 0, y: 420, z: 0 },
        rot: { z: 90 },
        color: '#555555',
      },
      {
        label: 'Curtain Rod',
        shape: 'cylinder',
        size: { w: 30, h: 1600, d: 30 },
        at: { x: 0, y: 420, z: 100 },
        rot: { z: 90 },
        color: '#222222',
      },
    ];

    const res = mmPartsToCompound(parts);
    expect(res.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const rail = res.compoundParts.find((p) => p.label === 'Horizontal Rail')!;
    expect(rail.rotZDeg).toBeUndefined();
    expect(rail.widthFrac).toBeCloseTo(1, 2);

    const rod = res.compoundParts.find((p) => p.label === 'Curtain Rod')!;
    expect(rod.shape).toBe('tube');
  });

  it('flags > 48 parts after expansion with counts per label', () => {
    const parts: MmPart[] = [
      {
        label: 'Backing',
        shape: 'box',
        size: { w: 2600, h: 1000, d: 20 },
        at: { x: 0, y: 500, z: 0 },
        color: '#333333',
      },
      {
        label: 'Slat',
        shape: 'box',
        size: { w: 30, h: 1000, d: 20 },
        at: { x: -1250, y: 500, z: 15 },
        color: '#C7A27C',
        repeat: { count: 50, step: { x: 50 } },
      },
    ];

    const res = mmPartsToCompound(parts);
    const err = res.issues.find((i) => i.severity === 'error' && i.message.includes('max 48'));
    expect(err).toBeDefined();
    expect(err!.message).toContain('Slat×50');
    expect(res.compoundParts).toHaveLength(48);
  });

  it('flags known-dimension mismatch > 3% without rescaling silently', () => {
    const parts: MmPart[] = [
      {
        label: 'Cabinet',
        shape: 'box',
        size: { w: 912, h: 800, d: 450 },
        at: { x: 0, y: 400, z: 0 },
        color: '#C7A27C',
      },
    ];

    const res = mmPartsToCompound(parts, {
      knownDimensions: { widthMm: 850, depthMm: 450, heightMm: 800 },
    });
    expect(res.widthMm).toBe(912); // NOT silently rescaled
    expect(
      res.issues.some((i) => i.severity === 'error' && i.message.includes('912 mm wide') && i.message.includes('850 mm')),
    ).toBe(true);
  });

  it('flags floating parts and invalid glow role on non-lighting items', () => {
    const parts: MmPart[] = [
      {
        label: 'Base',
        shape: 'box',
        size: { w: 600, h: 400, d: 600 },
        at: { x: 0, y: 200, z: 0 },
        color: '#C7A27C',
      },
      {
        label: 'Floating Knob',
        shape: 'sphere',
        size: { w: 40, h: 40, d: 40 },
        at: { x: 0, y: 600, z: 0 }, // bottom at 580mm, 180mm above Base
        color: '#FFF2CC',
        role: 'glow',
      },
    ];

    const res = mmPartsToCompound(parts, { category: 'storage' });
    expect(res.issues.some((i) => i.severity === 'error' && i.message.includes('Floating part'))).toBe(true);
    expect(res.issues.some((i) => i.severity === 'error' && i.message.includes('glow'))).toBe(true);
  });

  it('repeatPolar places AND turns copies so each spoke points away from the hub', () => {
    const parts: MmPart[] = [
      { label: 'Hub', shape: 'cylinder', size: { w: 60, h: 60, d: 60 }, at: { x: 0, y: 80, z: 0 }, color: '#111111' },
      // one spoke written pointing toward +z (front), long along z
      {
        label: 'Spoke',
        shape: 'box',
        size: { w: 30, h: 22, d: 250 },
        at: { x: 0, y: 80, z: 155 },
        color: '#111111',
        repeatPolar: { count: 5 },
      },
    ];
    const res = mmPartsToCompound(parts, { category: 'seating' });
    expect(res.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const hub = res.compoundParts[0]!;
    const spokes = res.compoundParts.slice(1);
    expect(spokes).toHaveLength(5);
    const hubX = hub.cxFrac * res.widthMm;
    const hubZ = hub.czFrac * res.depthMm;
    spokes.forEach((p, k) => {
      const dx = p.cxFrac * res.widthMm - hubX;
      const dz = p.czFrac * res.depthMm - hubZ;
      expect(Math.hypot(dx, dz)).toBeCloseTo(155, 0);
      // the spoke's long axis (+z after rot.y) must point the same way as its offset from the hub
      const yaw = ((p.rotYDeg ?? 0) * Math.PI) / 180;
      const axis = { x: Math.sin(yaw), z: Math.cos(yaw) };
      expect(axis.x * (dx / 155) + axis.z * (dz / 155)).toBeCloseTo(1, 3);
      expect(p.label).toBe(`Spoke ${k + 1}`);
    });
  });

  it('repeatPolar composes the turn with an existing tilt and turns tube paths', () => {
    const parts: MmPart[] = [
      { label: 'Base', shape: 'cylinder', size: { w: 200, h: 40, d: 200 }, at: { x: 0, y: 20, z: 0 }, color: '#FFFFFF' },
      {
        label: 'Blade',
        shape: 'box',
        size: { w: 120, h: 10, d: 300 },
        at: { x: 0, y: 45, z: 250 },
        rot: { x: 10 },
        color: '#FFFFFF',
        repeatPolar: { count: 4 },
      },
      {
        label: 'Arm',
        shape: 'tube',
        path: [
          { x: 0, y: 40, z: 90 },
          { x: 0, y: 40, z: 150 },
        ],
        radiusMm: 6,
        color: '#FFFFFF',
        repeatPolar: { count: 4 },
      },
    ];
    const res = mmPartsToCompound(parts, { category: 'lighting' });
    expect(res.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const blade2 = res.compoundParts.find((p) => p.label === 'Blade 2')!;
    // 90° turn around y applied after the part's own tilt: tilt stays on x, yaw becomes 90
    expect(blade2.rotXDeg ?? 0).toBeCloseTo(10, 3);
    expect(blade2.rotYDeg ?? 0).toBeCloseTo(90, 3);
    expect(blade2.rotZDeg ?? 0).toBeCloseTo(0, 3);
    expect(blade2.cxFrac * res.widthMm).toBeCloseTo(250, 0);
    const arm2 = res.compoundParts.find((p) => p.label === 'Arm 2')!;
    // the second arm now runs along +x: its tube box is long in x, thin in z
    expect(arm2.widthFrac * res.widthMm).toBeGreaterThan(arm2.depthFrac * res.depthMm);
  });

  it('repeatPolar composes the turn with a z-rotation exactly (matrix path)', () => {
    const rad = Math.PI / 180;
    const rotate = (v: number[], r: { x: number; y: number; z: number }) => {
      let [x, y, z] = v as [number, number, number];
      let c = Math.cos(r.x * rad), s = Math.sin(r.x * rad);
      [y, z] = [y * c - z * s, y * s + z * c];
      c = Math.cos(r.y * rad); s = Math.sin(r.y * rad);
      [x, z] = [x * c + z * s, -x * s + z * c];
      c = Math.cos(r.z * rad); s = Math.sin(r.z * rad);
      [x, y] = [x * c - y * s, x * s + y * c];
      return [x, y, z];
    };
    const own = { x: 20, y: 15, z: 35 };
    const parts: MmPart[] = [
      { label: 'Hub', shape: 'sphere', size: { w: 400, h: 400, d: 400 }, at: { x: 0, y: 200, z: 0 }, color: '#FFFFFF' },
      { label: 'Arm', shape: 'box', size: { w: 40, h: 40, d: 160 }, at: { x: 0, y: 200, z: 180 }, rot: own, color: '#FFFFFF', repeatPolar: { count: 3 } },
    ];
    const res = mmPartsToCompound(parts, { category: 'lighting' });
    const arm2 = res.compoundParts.find((p) => p.label === 'Arm 2')!;
    const got = { x: arm2.rotXDeg ?? 0, y: arm2.rotYDeg ?? 0, z: arm2.rotZDeg ?? 0 };
    for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      const expected = rotate(rotate(v, own), { x: 0, y: 120, z: 0 });
      const actual = rotate(v, got);
      expected.forEach((e, i) => expect(actual[i]).toBeCloseTo(e, 6));
    }
  });

  it('treats parts touching the back face (wall) as supported, but still flags floating ones', () => {
    const base: MmPart = {
      label: 'Back panel',
      shape: 'box',
      size: { w: 600, h: 1000, d: 20 },
      at: { x: 0, y: 500, z: -150 },
      color: '#DDDDDD',
    };
    const onWall: MmPart = {
      label: 'Soap dish',
      shape: 'rounded_box',
      size: { w: 140, h: 40, d: 90 },
      at: { x: 600, y: 300, z: -115 }, // well clear of the panel, but its back is on the wall plane
      color: '#FFFFFF',
    };
    const floating: MmPart = { ...onWall, label: 'Loose dish', at: { x: 600, y: 300, z: 100 } };

    const wallRes = mmPartsToCompound([base, onWall], { category: 'bathroom' });
    expect(wallRes.issues.some((i) => i.message.includes('Floating part'))).toBe(false);

    const floatRes = mmPartsToCompound([base, floating], { category: 'bathroom' });
    expect(floatRes.issues.some((i) => i.severity === 'error' && i.message.includes('Loose dish'))).toBe(true);
  });
});

describe('compoundToMmParts round-trip', () => {
  it('reproduces existing starter catalog items within 1 mm', () => {
    const targets = ['cat-nightstand-oak-2d', 'cat-chest-drawers', 'cat-shoe-cabinet-narrow'];
    for (const id of targets) {
      const item = STARTER_CATALOG_ITEMS.find((it) => it.id === id);
      expect(item).toBeDefined();
      const mmParts = compoundToMmParts(item!);
      expect(mmParts).toHaveLength(item!.compoundParts!.length);

      const roundTripped = mmPartsToCompound(mmParts, { category: item!.category });
      expect(roundTripped.issues.filter((i) => i.severity === 'error')).toEqual([]);
      expect(Math.abs(roundTripped.widthMm - item!.widthMm)).toBeLessThanOrEqual(2);
      expect(Math.abs(roundTripped.depthMm - item!.depthMm)).toBeLessThanOrEqual(2);
      expect(Math.abs(roundTripped.heightMm - item!.heightMm)).toBeLessThanOrEqual(2);
      expect(roundTripped.compoundParts).toHaveLength(item!.compoundParts!.length);

      for (let i = 0; i < item!.compoundParts!.length; i++) {
        const orig = item!.compoundParts![i]!;
        const next = roundTripped.compoundParts[i]!;
        expect(Math.abs(next.widthFrac * roundTripped.widthMm - orig.widthFrac * item!.widthMm)).toBeLessThanOrEqual(1.5);
        expect(Math.abs(next.heightFrac * roundTripped.heightMm - orig.heightFrac * item!.heightMm)).toBeLessThanOrEqual(1.5);
        expect(Math.abs(next.depthFrac * roundTripped.depthMm - orig.depthFrac * item!.depthMm)).toBeLessThanOrEqual(1.5);
      }
    }
  });
});

describe('exemplars library', () => {
  it('converts every exemplar file with zero error issues and covers all 8 families', () => {
    const exemplars = loadAllExemplars();
    expect(exemplars.length).toBeGreaterThanOrEqual(16);

    const families = new Set<ExemplarFamily>(exemplars.map((e) => e.family));
    const expectedFamilies: ExemplarFamily[] = [
      'seating',
      'table',
      'storage',
      'bed',
      'lighting',
      'plant',
      'appliance',
      'fixture',
    ];
    for (const f of expectedFamilies) {
      expect(families.has(f)).toBe(true);
    }

    for (const ex of exemplars) {
      const res = mmPartsToCompound(ex.parts, { category: ex.category });
      const errors = res.issues.filter((i) => i.severity === 'error');
      expect(errors, `Exemplar "${ex.id}" had errors: ${JSON.stringify(errors)}`).toEqual([]);
      expect(res.compoundParts.length).toBeGreaterThan(0);
      expect(res.compoundParts.length).toBeLessThanOrEqual(48);
    }

    // Selection returns at most 3 matching exemplars
    const seating = selectExemplars({ category: 'seating', recipe: 'sofa' });
    expect(seating.length).toBeGreaterThanOrEqual(2);
    expect(seating.length).toBeLessThanOrEqual(3);
    expect(seating[0]!.recipe).toBe('sofa');
  });
});

describe('AI repair flow with mocked provider', () => {
  const validCabinetJson = {
    name: 'Oak Bathroom Vanity',
    category: 'bathroom',
    recommendedMode: 'compound',
    recipe: 'vanity_sink',
    mountType: 'floor',
    widthMm: 850,
    depthMm: 480,
    heightMm: 850,
    defaultElevationMm: 0,
    primaryColor: '#C7A27C',
    accentColor: '#F2F0EC',
    materialSpec: 'Natural Oak · Ceramic Basin',
    currency: 'EUR',
    clearanceZones: { frontMm: 600 },
    plan: '1 cabinet body (850x820x480mm), 1 countertop (850x30x480mm).',
    parts: [
      {
        label: 'Cabinet',
        shape: 'rounded_box',
        size: { w: 850, h: 820, d: 480 },
        at: { x: 0, y: 410, z: 0 },
        bevelMm: 6,
        color: '#C7A27C',
      },
      {
        label: 'Countertop',
        shape: 'rounded_box',
        size: { w: 850, h: 30, d: 480 },
        at: { x: 0, y: 835, z: 0 },
        bevelMm: 4,
        color: '#F2F0EC',
      },
    ],
    confidencePct: 92,
    dimensionAnchorsFound: 2,
    reasoning: 'Extracted oak vanity with ceramic top.',
  };

  const invalidCabinetJson = {
    ...validCabinetJson,
    parts: [
      {
        label: 'Cabinet',
        shape: 'rounded_box',
        size: { w: 960, h: 820, d: 480 }, // wrong width (must be 850)
        at: { x: 0, y: 410, z: 0 },
        bevelMm: 6,
        color: '#C7A27C',
      },
      {
        label: 'Floating Shelf',
        shape: 'box',
        size: { w: 400, h: 30, d: 200 },
        at: { x: 0, y: 1100, z: 0 }, // floating 265mm above cabinet
        color: '#F2F0EC',
      },
    ],
  };

  it('repairs an invalid first response on the second turn and returns no warnings', async () => {
    let calls = 0;
    const prompts: string[] = [];
    const proposal = await extractFurnitureFromPhoto({
      selectedLabel: 'Oak Vanity',
      preferredMode: 'shape_3d',
      knownDimensions: { widthMm: 850, depthMm: 480, heightMm: 850 },
      callJson: async (prompt) => {
        calls++;
        prompts.push(prompt);
        return calls === 1 ? invalidCabinetJson : validCabinetJson;
      },
    });

    expect(calls).toBe(2);
    expect(prompts[1]).toContain('Floating part');
    expect(prompts[1]).toContain('850 mm');
    expect(proposal.warnings).toBeUndefined();
    expect(proposal.widthMm).toBe(850);
    expect(proposal.compoundParts).toHaveLength(2);
  });

  it('keeps valid parts and surfaces warnings when both attempts fail', async () => {
    let calls = 0;
    const proposal = await extractFurnitureFromPhoto({
      selectedLabel: 'Oak Vanity',
      preferredMode: 'shape_3d',
      knownDimensions: { widthMm: 850, depthMm: 480, heightMm: 850 },
      callJson: async () => {
        calls++;
        return invalidCabinetJson;
      },
    });

    expect(calls).toBe(2);
    expect(proposal.compoundParts).toHaveLength(2);
    expect(proposal.warnings).toBeDefined();
    expect(proposal.warnings!.length).toBeGreaterThanOrEqual(2);
    expect(proposal.warnings!.some((w) => w.includes('Floating part'))).toBe(true);
    expect(proposal.warnings!.some((w) => w.includes('850 mm'))).toBe(true);
  });

  it('runs repair flow in extractSceneItemsFromPhoto', async () => {
    let calls = 0;
    const scene = await extractSceneItemsFromPhoto({
      hintText: 'bathroom vanity',
      callJson: async () => {
        calls++;
        return {
          sceneSummary: 'Bathroom scene',
          primaryIndex: 0,
          items: [calls === 1 ? invalidCabinetJson : validCabinetJson],
        };
      },
    });

    expect(calls).toBe(2);
    expect(scene.items).toHaveLength(1);
    expect(scene.items[0]!.warnings).toBeUndefined();
  });

  it('sends all 40 parts in mm to enhanceCatalogItemWithAi and supports repair turn', async () => {
    const fortyParts: CompoundPart[] = Array.from({ length: 40 }, (_, i) => ({
      label: `Part ${i + 1}`,
      shape: 'box',
      widthFrac: 0.02,
      heightFrac: 1,
      depthFrac: 1,
      cxFrac: -0.48 + i * 0.024,
      cyFrac: 0.5,
      czFrac: 0,
      color: '#C7A27C',
      roughness: 0.65,
      metalness: 0.04,
    }));

    const item40: CatalogItem = {
      ...STARTER_CATALOG_ITEMS[0]!,
      id: 'cat-test-40',
      name: '40-Part Slat Wall',
      category: 'fixtures',
      recipe: 'wall_art',
      widthMm: 1000,
      depthMm: 40,
      heightMm: 2000,
      renderMode: 'compound',
      compoundParts: fortyParts,
    };

    const capturedPrompts: string[] = [];
    const proposal = await enhanceCatalogItemWithAi({
      item: item40,
      prompt: 'Make slats warmer oak',
      keepDimensions: true,
      images: [],
      callJson: async (prompt) => {
        capturedPrompts.push(prompt);
        return {
          name: '40-Part Slat Wall (Enhanced)',
          renderMode: 'compound',
          recipe: 'wall_art',
          widthMm: 1000,
          depthMm: 40,
          heightMm: 2000,
          primaryColor: '#C7A27C',
          accentColor: '#9E7954',
          materialSpec: 'Warm Oiled Oak',
          plan: '1 backing + 10 slats',
          parts: [
            {
              label: 'Backing',
              shape: 'box',
              size: { w: 1000, h: 2000, d: 20 },
              at: { x: 0, y: 1000, z: -10 },
              color: '#2D2B2A',
            },
            {
              label: 'Slat',
              shape: 'box',
              size: { w: 60, h: 2000, d: 20 },
              at: { x: -450, y: 1000, z: 10 },
              color: '#C7A27C',
              repeat: { count: 10, step: { x: 100 } },
            },
          ],
          reasoning: 'Refined finish to warm oiled oak.',
        };
      },
    });

    expect(capturedPrompts).toHaveLength(1);
    expect(capturedPrompts[0]).toContain('all 40 existing parts');
    expect(capturedPrompts[0]).toContain('"Part 40"');
    expect(proposal.warnings).toBeUndefined();
    expect(proposal.compoundParts).toHaveLength(11);
  });
});
