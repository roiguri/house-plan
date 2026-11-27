import { describe, expect, it } from 'vitest';
import { computeStairMetrics } from '../geometry/stairMath.js';
import { computeFloorElevationsMm, createDefaultProject } from '../schemas.js';

describe('stairMath and floor elevation stacking', () => {
  it('computes comfortable Blondel ergonomics for residential stairs', () => {
    const metrics = computeStairMetrics({ riseMm: 2900, runMm: 3800, riserCount: 16 });
    expect(metrics.riserHeightMm).toBe(181.3);
    expect(metrics.treadDepthMm).toBe(253.3);
    expect(metrics.blondelValueMm).toBe(615.8);
    expect(metrics.ergonomics).toBe('comfortable');
  });

  it('flags overly steep and shallow stairs accurately', () => {
    const steep = computeStairMetrics({ riseMm: 3000, runMm: 1800, riserCount: 12 });
    expect(steep.ergonomics).toBe('steep');

    const shallow = computeStairMetrics({ riseMm: 2000, runMm: 6000, riserCount: 16 });
    expect(shallow.ergonomics).toBe('shallow');
  });

  it('computes exact multi-floor elevations from ceiling height + slab thickness', () => {
    const proj = createDefaultProject('p1', {
      name: 'Two Story',
      floorCount: 2,
      defaultWallHeightMm: 2700,
      slabThicknessMm: 200,
    });
    const elevations = computeFloorElevationsMm(proj.floors);
    expect(elevations.get('p1-floor-0')).toBe(0);
    expect(elevations.get('p1-floor-1')).toBe(2900);
  });
});
