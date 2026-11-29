import { describe, expect, it } from 'vitest';
import type { Opening, Wall } from '../schemas.js';
import {
  computeBlueprintCalibration,
  computeOpeningWallSegment,
  computeWallFootprints,
  constrainWallAngle,
  snapPoint2D,
  validateAndClampOpening,
  wallAngleDeg,
  wallLeftNormal,
  wallLengthMm,
} from '../geometry/wallMath.js';

function makeWall(
  id: string,
  start: { x: number; z: number },
  end: { x: number; z: number },
  thicknessMm = 200,
  heightMm = 2700,
): Wall {
  return { id, start, end, thicknessMm, heightMm, kind: 'exterior' };
}

describe('wallMath', () => {
  it('computes length, angle, and left normal consistently', () => {
    const wall = makeWall('w1', { x: 0, z: 0 }, { x: 4000, z: 0 });
    expect(wallLengthMm(wall)).toBe(4000);
    expect(wallAngleDeg(wall)).toBe(0);
    // Facing East (+x), left normal is North (-z)
    expect(wallLeftNormal(wall)).toEqual({ x: 0, z: -1 });
  });

  it('computes exact mitered corner joins for a 90° L-corner', () => {
    const w1 = makeWall('w1', { x: 0, z: 0 }, { x: 1000, z: 0 }, 200);
    const w2 = makeWall('w2', { x: 1000, z: 0 }, { x: 1000, z: 1000 }, 200);
    const fps = computeWallFootprints([w1, w2]);

    const f1 = fps.get('w1')!;
    const f2 = fps.get('w2')!;
    expect(f1.endLeft.x).toBeCloseTo(1100, 3);
    expect(f1.endLeft.z).toBeCloseTo(-100, 3);
    expect(f1.endRight.x).toBeCloseTo(900, 3);
    expect(f1.endRight.z).toBeCloseTo(100, 3);
    expect(f1.endLeftU).toBeCloseTo(100, 3);
    expect(f1.endRightU).toBeCloseTo(-100, 3);

    expect(f2.startLeft.x).toBeCloseTo(1100, 3);
    expect(f2.startLeft.z).toBeCloseTo(-100, 3);
    expect(f2.startRight.x).toBeCloseTo(900, 3);
    expect(f2.startRight.z).toBeCloseTo(100, 3);
    expect(f2.startLeftU).toBeCloseTo(-100, 3);
    expect(f2.startRightU).toBeCloseTo(100, 3);
  });

  it('handles 45° angled joins, collinear 180° joins, and clamps acute spikes', () => {
    // Collinear 180°
    const c1 = makeWall('c1', { x: 0, z: 0 }, { x: 2000, z: 0 }, 200);
    const c2 = makeWall('c2', { x: 2000, z: 0 }, { x: 4000, z: 0 }, 200);
    const colFps = computeWallFootprints([c1, c2]);
    expect(colFps.get('c1')!.endLeftU).toBeCloseTo(0, 3);
    expect(colFps.get('c2')!.startLeftU).toBeCloseTo(0, 3);

    // Very sharp 10° acute fold should clamp cleanly without NaN/Infinity
    const a1 = makeWall('a1', { x: 0, z: 0 }, { x: 3000, z: 0 }, 200);
    const a2 = makeWall('a2', { x: 3000, z: 0 }, { x: 500, z: 400 }, 200);
    const acFps = computeWallFootprints([a1, a2]);
    const fa1 = acFps.get('a1')!;
    expect(Number.isFinite(fa1.endLeft.x)).toBe(true);
    expect(Number.isFinite(fa1.endRight.z)).toBe(true);
    expect(Math.abs(fa1.endLeftU)).toBeLessThanOrEqual(600.1);
  });

  it('handles T-junctions cleanly without NaN', () => {
    const outer = makeWall('outer', { x: 0, z: 0 }, { x: 6000, z: 0 }, 200);
    const inner = makeWall('inner', { x: 3000, z: 0 }, { x: 3000, z: 4000 }, 100);
    const fps = computeWallFootprints([outer, inner]);
    const fInner = fps.get('inner')!;
    // Inner partition starts flush against outer's South face (z = +100)
    expect(fInner.startLeft.z).toBeCloseTo(100, 3);
    expect(fInner.startRight.z).toBeCloseTo(100, 3);
  });

  it('validates & clamps openings and detects sibling overlaps', () => {
    const wall = makeWall('w1', { x: 0, z: 0 }, { x: 3000, z: 0 }, 200, 2700);
    const door: Opening = {
      id: 'o1',
      wallId: 'w1',
      kind: 'door',
      offsetAlongWallMm: 10, // should clamp to 50
      widthMm: 900,
      heightMm: 2100,
      sillHeightMm: 100, // doors clamp sill to 0
      hingeSide: 'left',
      swingDirection: 'inward',
      swingAngleDeg: 90,
    };

    const res1 = validateAndClampOpening(door, wall, []);
    expect(res1.valid).toBe(true);
    expect(res1.clamped).toBe(true);
    expect(res1.opening.offsetAlongWallMm).toBe(50);
    expect(res1.opening.sillHeightMm).toBe(0);

    const overlappingWin: Opening = {
      id: 'o2',
      wallId: 'w1',
      kind: 'window',
      offsetAlongWallMm: 500,
      widthMm: 1200,
      heightMm: 1400,
      sillHeightMm: 900,
      hingeSide: 'left',
      swingDirection: 'inward',
      swingAngleDeg: 0,
    };
    const res2 = validateAndClampOpening(overlappingWin, wall, [res1.opening]);
    expect(res2.valid).toBe(false);
    expect(res2.reason).toContain('overlaps');
  });

  it('snaps points to endpoints, walls, grids, excludes dragged wall, and constrains angles', () => {
    const w = makeWall('w1', { x: 1000, z: 1000 }, { x: 5000, z: 1000 });
    expect(snapPoint2D({ x: 1040, z: 970 }, [w], 50, 180)).toEqual({
      point: { x: 1000, z: 1000 },
      snappedTo: 'endpoint',
    });
    expect(snapPoint2D({ x: 2512, z: 1060 }, [w], 50, 180)).toEqual({
      point: { x: 2512, z: 1000 },
      snappedTo: 'wall',
      snappedWallId: 'w1',
    });
    expect(snapPoint2D({ x: 2512, z: 2537 }, [w], 50, 180)).toEqual({
      point: { x: 2500, z: 2550 },
      snappedTo: 'grid',
    });

    const w2 = makeWall('w2', { x: 5000, z: 1000 }, { x: 5000, z: 4000 });
    expect(snapPoint2D({ x: 2512, z: 1060 }, [w, w2], 50, 300, 'w1')).toEqual({
      point: { x: 2500, z: 1050 },
      snappedTo: 'grid',
    });
    expect(snapPoint2D({ x: 4860, z: 2500 }, [w, w2], 50, 300, 'w1')).toEqual({
      point: { x: 5000, z: 2500 },
      snappedTo: 'wall',
      snappedWallId: 'w2',
    });

    const angled = constrainWallAngle({ x: 0, z: 0 }, { x: 1000, z: 40 }, 15);
    expect(angled).toEqual({ x: 1001, z: 0 });
  });

  it('calculates blueprint calibration mmPerPixel and optional autoDeskew', () => {
    const cal = computeBlueprintCalibration({ x: 100, y: 200 }, { x: 742, y: 200 }, 5200, false);
    expect(cal.pixelSpan).toBe(642);
    expect(cal.mmPerPixel).toBeCloseTo(8.0997, 3);
    expect(cal.deskewRotationDeg).toBe(0);

    // Slightly tilted ~2 deg line
    const tilted = computeBlueprintCalibration(
      { x: 0, y: 0 },
      { x: 1000, y: Math.tan((2 * Math.PI) / 180) * 1000 },
      5000,
      true,
    );
    expect(tilted.deskewRotationDeg).toBeCloseTo(-2, 1);
  });

  it('computes room-local clear wall segments for openings across T-junctions and L-corners', () => {
    // 10m continuous top wall (200mm thick) with left/right exterior corners (200mm)
    // and an interior partition wall (120mm thick) T-junctioning at x = 4000
    const topWall = makeWall('w-top', { x: 0, z: 0 }, { x: 10000, z: 0 }, 200);
    const leftWall = makeWall('w-left', { x: 0, z: 0 }, { x: 0, z: 4000 }, 200);
    const rightWall = makeWall('w-right', { x: 10000, z: 0 }, { x: 10000, z: 4000 }, 200);
    const partition = makeWall('w-part', { x: 4000, z: 100 }, { x: 4000, z: 4000 }, 120);
    const allWalls = [topWall, leftWall, rightWall, partition];

    // Window in Room 1 (between x=100 inner corner and x=3940 partition face)
    const seg1 = computeOpeningWallSegment({ offsetAlongWallMm: 1500, widthMm: 1200 }, topWall, allWalls);
    expect(seg1.segmentStartMm).toBe(100);
    expect(seg1.segmentEndMm).toBe(3940);
    expect(seg1.segmentLengthMm).toBe(3840);
    expect(seg1.distFromStartMm).toBe(1400);
    expect(seg1.distFromEndMm).toBe(1240);
    expect(seg1.isSubdivided).toBe(true);

    // Window in Room 2 (between x=4060 partition face and x=9900 inner corner)
    const seg2 = computeOpeningWallSegment({ offsetAlongWallMm: 6000, widthMm: 1500 }, topWall, allWalls);
    expect(seg2.segmentStartMm).toBe(4060);
    expect(seg2.segmentEndMm).toBe(9900);
    expect(seg2.segmentLengthMm).toBe(5840);
    expect(seg2.distFromStartMm).toBe(1940);
    expect(seg2.distFromEndMm).toBe(2400);
    expect(seg2.isSubdivided).toBe(true);

    // Standalone wall with no intersections uses full wall span [0, 10000]
    const segSolo = computeOpeningWallSegment({ offsetAlongWallMm: 1500, widthMm: 1200 }, topWall, [topWall]);
    expect(segSolo.segmentStartMm).toBe(0);
    expect(segSolo.segmentEndMm).toBe(10000);
    expect(segSolo.distFromStartMm).toBe(1500);
    expect(segSolo.distFromEndMm).toBe(7300);
    expect(segSolo.isSubdivided).toBe(false);
  });
});
