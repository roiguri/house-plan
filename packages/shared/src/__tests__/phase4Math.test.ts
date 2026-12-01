import { describe, expect, it } from 'vitest';
import {
  CC0_CURATED_CATALOG,
  STARTER_MATERIALS,
  computeStructuralColumnObstacles,
  computeSunDirection,
  computeWalkthroughStep,
  computeWorldUvRepeat,
  evaluateMepWetClearance,
  kelvinToHexColor,
  type MepPoint,
  type Wall,
} from '../index.js';

describe('phase4Math — PBR tiling, sun study, walkthrough & MEP clearance', () => {
  it('computes exact millimeter world-space UV repeats', () => {
    expect(computeWorldUvRepeat(3600, 600)).toBe(6);
    expect(computeWorldUvRepeat(2400, 1200)).toBe(2);
    expect(computeWorldUvRepeat(1500, 600)).toBe(2.5);
  });

  it('computes physical sun vectors across dawn, noon, and golden hour', () => {
    const morning = computeSunDirection(0, 8.0);
    const noon = computeSunDirection(0, 12.75);
    const golden = computeSunDirection(35, 18.0);

    expect(noon.altitudeDeg).toBeGreaterThan(morning.altitudeDeg);
    expect(noon.altitudeDeg).toBeGreaterThan(golden.altitudeDeg);
    expect(Math.hypot(noon.x, noon.y, noon.z)).toBeCloseTo(1, 3);
    expect(golden.colorHex).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('converts Kelvin color temperatures cleanly to warm/cool hex colors', () => {
    const warm = kelvinToHexColor(2700);
    const daylight = kelvinToHexColor(5500);
    expect(warm).toMatch(/^#FF[0-9A-F]{4}$/);
    expect(daylight).toMatch(/^#[0-9A-F]{6}$/);
    expect(warm).not.toBe(daylight);
  });

  it('flags electrical outlets within 600 mm of water/drain points', () => {
    const points: MepPoint[] = [
      {
        id: 'm1',
        kind: 'outlet',
        label: 'Kitchen Counter Outlet',
        position: { x: 1000, z: 0 },
        elevationMm: 1050,
      },
      {
        id: 'm2',
        kind: 'water_supply',
        label: 'Sink Cold/Hot',
        position: { x: 1350, z: 0 },
        elevationMm: 850,
      },
      {
        id: 'm3',
        kind: 'outlet',
        label: 'Living Media Outlet',
        position: { x: 4000, z: 0 },
        elevationMm: 300,
      },
    ];

    const conflicts = evaluateMepWetClearance(points, 600);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.outletId).toBe('m1');
    expect(conflicts[0]!.waterId).toBe('m2');
    expect(conflicts[0]!.distanceMm).toBeLessThan(600);
  });

  it('prevents 1st-person walkthrough camera from clipping through solid walls', () => {
    const wall: Wall = {
      id: 'w1',
      start: { x: 0, z: 0 },
      end: { x: 4000, z: 0 },
      thicknessMm: 200,
      heightMm: 2700,
      kind: 'exterior',
    };
    const next = computeWalkthroughStep({ x: 2000, z: 500 }, { x: 300, z: -600 }, [wall], 220);
    expect(next.z).toBeGreaterThanOrEqual(320); // 220 radius + 100 half-wall thickness
    expect(next.x).toBe(2300); // slides smoothly along wall X

    // Passing through a 900 mm open door centered at x = 2000 succeeds cleanly into the adjacent room
    const throughDoor = computeWalkthroughStep(
      { x: 2000, z: 500 },
      { x: 0, z: -1000 },
      [wall],
      220,
      [
        {
          id: 'd1',
          wallId: 'w1',
          kind: 'door',
          offsetAlongWallMm: 1550,
          widthMm: 900,
          heightMm: 2100,
          sillHeightMm: 0,
          hingeSide: 'left',
          swingDirection: 'inward',
          swingAngleDeg: 90,
          isOpen: true,
        },
      ],
    );
    expect(throughDoor.z).toBe(-500);

    // A closed door (isOpen: false) blocks walkthrough movement just like a solid wall
    const blockedByClosedDoor = computeWalkthroughStep(
      { x: 2000, z: 500 },
      { x: 0, z: -1000 },
      [wall],
      220,
      [
        {
          id: 'd2',
          wallId: 'w1',
          kind: 'door',
          offsetAlongWallMm: 1550,
          widthMm: 900,
          heightMm: 2100,
          sillHeightMm: 0,
          hingeSide: 'left',
          swingDirection: 'inward',
          swingAngleDeg: 90,
          isOpen: false,
        },
      ],
    );
    expect(blockedByClosedDoor.z).toBeGreaterThanOrEqual(320);
  });

  it('ships starter PBR materials, CC0 catalog entries, and column obstacles', () => {
    expect(STARTER_MATERIALS.length).toBeGreaterThanOrEqual(10);
    expect(CC0_CURATED_CATALOG.length).toBeGreaterThanOrEqual(6);
    const obstacles = computeStructuralColumnObstacles([
      {
        id: 'col-1',
        position: { x: 200, z: 200 },
        widthMm: 350,
        depthMm: 350,
        heightMm: 2700,
        rotationDeg: 0,
      },
    ]);
    expect(obstacles[0]).toEqual({
      id: 'col-1',
      centerXMm: 200,
      centerZMm: 200,
      widthMm: 350,
      depthMm: 350,
      heightMm: 2700,
    });
  });
});
