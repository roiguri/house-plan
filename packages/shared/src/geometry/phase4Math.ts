import type { MepPoint, Opening, Point2DMm, StructuralColumn, Wall } from '../schemas.js';

export function computeWorldUvRepeat(spanMm: number, tileSizeMm: number): number {
  const safeSpan = Math.max(1, Math.abs(spanMm));
  const safeTile = Math.max(10, Math.abs(tileSizeMm));
  return Number((safeSpan / safeTile).toFixed(4));
}

export interface SunVectorResult {
  x: number;
  y: number;
  z: number;
  altitudeDeg: number;
  azimuthDeg: number;
  colorHex: string;
}

/**
 * Computes physical sun directional vector in right-handed (x=East, y=Up, z=South)
 * space from project compass North angle and solar time of day (5.0 .. 21.0 hours).
 */
export function computeSunDirection(
  northAngleDeg: number,
  timeOfDayHours: number,
): SunVectorResult {
  const clampedHour = Math.max(5, Math.min(21, Number.isFinite(timeOfDayHours) ? timeOfDayHours : 14.5));
  // Daylight arc from 06:00 (East) -> 12:30 (South peak) -> 19:30 (West)
  const dayFraction = Math.max(0, Math.min(1, (clampedHour - 6) / 13.5));
  const altitudeDeg = Math.max(6, Math.sin(dayFraction * Math.PI) * 66);
  const rawAzimuthDeg = 90 + dayFraction * 180; // 90° East -> 180° South -> 270° West
  const azimuthDeg = (((rawAzimuthDeg + northAngleDeg) % 360) + 360) % 360;

  const altRad = (altitudeDeg * Math.PI) / 180;
  const azRad = (azimuthDeg * Math.PI) / 180;
  const cosAlt = Math.cos(altRad);

  // 0° = North (-Z), 90° = East (+X), 180° = South (+Z), 270° = West (-X)
  const x = Number((Math.sin(azRad) * cosAlt).toFixed(5));
  const y = Number(Math.sin(altRad).toFixed(5));
  const z = Number((-Math.cos(azRad) * cosAlt).toFixed(5));

  const colorHex =
    altitudeDeg < 18
      ? '#FFD2A1' // Golden hour / dawn
      : altitudeDeg < 34
        ? '#FFE8CC' // Warm morning/afternoon
        : '#FFF9F0'; // Crisp daylight

  return {
    x,
    y,
    z,
    altitudeDeg: Number(altitudeDeg.toFixed(1)),
    azimuthDeg: Number(azimuthDeg.toFixed(1)),
    colorHex,
  };
}

/**
 * Converts a lighting color temperature in Kelvin (1800K..6500K) to an sRGB hex color.
 */
export function kelvinToHexColor(kelvin: number): string {
  const temp = Math.max(1800, Math.min(6500, kelvin)) / 100;
  let r: number;
  let g: number;
  let b: number;

  if (temp <= 66) {
    r = 255;
    g = Math.max(0, Math.min(255, 99.4708025861 * Math.log(temp) - 161.1195681661));
    b =
      temp <= 19
        ? 0
        : Math.max(0, Math.min(255, 138.5177312231 * Math.log(temp - 10) - 305.0447927307));
  } else {
    r = Math.max(0, Math.min(255, 329.698727446 * Math.pow(temp - 60, -0.1332047592)));
    g = Math.max(0, Math.min(255, 288.1221695283 * Math.pow(temp - 60, -0.0755148492)));
    b = 255;
  }

  const toHex = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export interface MepWetConflict {
  outletId: string;
  waterId: string;
  distanceMm: number;
}

/**
 * Checks IEC wet-zone electrical clearance: outlets/switches must stay at least
 * `minSeparationMm` (default 600 mm) away from water supply / drain points.
 */
export function evaluateMepWetClearance(
  mepPoints: MepPoint[],
  minSeparationMm = 600,
): MepWetConflict[] {
  const electrical = mepPoints.filter((p) => p.kind === 'outlet' || p.kind === 'switch');
  const wet = mepPoints.filter((p) => p.kind === 'water_supply' || p.kind === 'drain');
  const conflicts: MepWetConflict[] = [];

  for (const elec of electrical) {
    for (const water of wet) {
      const dx = elec.position.x - water.position.x;
      const dz = elec.position.z - water.position.z;
      const dy = elec.elevationMm - water.elevationMm;
      const dist = Math.round(Math.hypot(dx, dz, dy));
      if (dist < minSeparationMm) {
        conflicts.push({
          outletId: elec.id,
          waterId: water.id,
          distanceMm: dist,
        });
      }
    }
  }
  return conflicts;
}

function closestPointOnSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { x: number; z: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return { x: ax, z: az };
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return { x: ax + t * abx, z: az + t * abz };
}

interface SolidWallSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  thicknessMm: number;
}

function buildSolidWallCollisionSegments(
  walls: Wall[],
  openings: Opening[],
): SolidWallSegment[] {
  const result: SolidWallSegment[] = [];
  for (const wall of walls) {
    const wx = wall.end.x - wall.start.x;
    const wz = wall.end.z - wall.start.z;
    const len = Math.hypot(wx, wz);
    if (len < 1) continue;
    const ux = wx / len;
    const uz = wz / len;

    const passable = openings
      .filter(
        (op) =>
          op.wallId === wall.id &&
          op.sillHeightMm <= 300 &&
          (op.kind === 'archway' || (op.kind === 'door' && op.isOpen !== false)),
      )
      .map((op): [number, number] => [
        Math.max(0, op.offsetAlongWallMm),
        Math.min(len, op.offsetAlongWallMm + op.widthMm),
      ])
      .filter(([s, e]) => e > s)
      .sort((a, b) => a[0] - b[0]);

    if (passable.length === 0) {
      result.push({
        ax: wall.start.x,
        az: wall.start.z,
        bx: wall.end.x,
        bz: wall.end.z,
        thicknessMm: wall.thicknessMm,
      });
      continue;
    }

    let cursor = 0;
    for (const [gapStart, gapEnd] of passable) {
      if (gapStart > cursor + 10) {
        result.push({
          ax: wall.start.x + ux * cursor,
          az: wall.start.z + uz * cursor,
          bx: wall.start.x + ux * gapStart,
          bz: wall.start.z + uz * gapStart,
          thicknessMm: wall.thicknessMm,
        });
      }
      cursor = Math.max(cursor, gapEnd);
    }
    if (len > cursor + 10) {
      result.push({
        ax: wall.start.x + ux * cursor,
        az: wall.start.z + uz * cursor,
        bx: wall.end.x,
        bz: wall.end.z,
        thicknessMm: wall.thicknessMm,
      });
    }
  }
  return result;
}

/**
 * Clamps a 1st-person walkthrough step smoothly against solid wall segments
 * while allowing movement through floor-level doors and archways.
 */
export function computeWalkthroughStep(
  pos: Point2DMm,
  delta: Point2DMm,
  walls: Wall[],
  radiusMm = 220,
  openings: Opening[] = [],
): Point2DMm {
  const solidSegments = buildSolidWallCollisionSegments(walls, openings);
  const distTotal = Math.hypot(delta.x, delta.z);
  const subSteps = Math.max(1, Math.ceil(distTotal / 80));
  const stepX = delta.x / subSteps;
  const stepZ = delta.z / subSteps;

  let nx = pos.x;
  let nz = pos.z;

  for (let s = 0; s < subSteps; s++) {
    nx += stepX;
    nz += stepZ;

    for (let pass = 0; pass < 2; pass++) {
      for (const seg of solidSegments) {
        const minClear = radiusMm + seg.thicknessMm * 0.5;
        const closest = closestPointOnSegment2D(nx, nz, seg.ax, seg.az, seg.bx, seg.bz);
        const dx = nx - closest.x;
        const dz = nz - closest.z;
        const dist = Math.hypot(dx, dz);
        if (dist < minClear) {
          if (dist > 1e-3) {
            const push = minClear - dist;
            nx += (dx / dist) * push;
            nz += (dz / dist) * push;
          } else {
            const wx = seg.bx - seg.ax;
            const wz = seg.bz - seg.az;
            const wLen = Math.hypot(wx, wz) || 1;
            nx += (-wz / wLen) * minClear;
            nz += (wx / wLen) * minClear;
          }
        }
      }
    }
  }

  return {
    x: Math.round(nx),
    z: Math.round(nz),
  };
}

export interface StructuralColumnObstacle {
  id: string;
  centerXMm: number;
  centerZMm: number;
  widthMm: number;
  depthMm: number;
  heightMm: number;
}

export function computeStructuralColumnObstacles(
  columns: StructuralColumn[],
): StructuralColumnObstacle[] {
  return columns.map((col) => ({
    id: col.id,
    centerXMm: col.position.x,
    centerZMm: col.position.z,
    widthMm: col.widthMm,
    depthMm: col.depthMm,
    heightMm: col.heightMm,
  }));
}
