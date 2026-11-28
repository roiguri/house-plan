import type { Wall } from '@house-plan/shared';

const MM_TO_M = 0.001;

/**
 * Live OrbitControls target in Three.js world meters (x, z), updated per frame
 * by SceneCameraRig so view-angle wall fade/cutaway tracks the exact room the
 * user is looking at rather than only the whole-house center.
 */
export const activeOrbitTargetM = { x: 0, z: 0 };

function segmentsIntersect2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): boolean {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-6) return false;
  const qpx = cx - ax;
  const qpz = cz - az;
  const t = (qpx * sZ - qpz * sX) / denom;
  const u = (qpx * rZ - qpz * rX) / denom;
  return t > 0.02 && t < 0.98 && u >= -0.02 && u <= 1.02;
}

/**
 * Returns true when `wall` sits between the camera and the current focus target
 * (`targetX`, `targetZ`) so it should fade or cut away for a clear interior view.
 */
export function isWallForegroundOccluder(
  wall: Wall,
  camX: number,
  camZ: number,
  targetX: number,
  targetZ: number,
): boolean {
  const ax = wall.start.x * MM_TO_M;
  const az = wall.start.z * MM_TO_M;
  const bx = wall.end.x * MM_TO_M;
  const bz = wall.end.z * MM_TO_M;

  // 1. Direct camera-to-target sightline crosses the wall segment
  if (segmentsIntersect2D(camX, camZ, targetX, targetZ, ax, az, bx, bz)) {
    return true;
  }

  // 2. Foreground perimeter wall sitting on the camera side of the target
  const wx = bx - ax;
  const wz = bz - az;
  const wLen = Math.hypot(wx, wz);
  if (wLen < 0.05) return false;

  const midX = (ax + bx) * 0.5;
  const midZ = (az + bz) * 0.5;

  const toCamX = camX - targetX;
  const toCamZ = camZ - targetZ;
  const camDist = Math.hypot(toCamX, toCamZ);
  if (camDist < 0.5) return false;

  const toWallX = midX - targetX;
  const toWallZ = midZ - targetZ;
  const forwardProj = (toCamX * toWallX + toCamZ * toWallZ) / camDist;

  // Must lie between target and camera (positive projection, closer than camera)
  if (forwardProj <= 0.35 || forwardProj >= camDist - 0.2) {
    return false;
  }

  // Signed perpendicular distance from wall line: camera and target must be on opposite sides
  const nx = -wz / wLen;
  const nz = wx / wLen;
  const camSide = (camX - ax) * nx + (camZ - az) * nz;
  const targetSide = (targetX - ax) * nx + (targetZ - az) * nz;
  if (camSide * targetSide >= 0) {
    return false;
  }

  // Also ensure the wall faces somewhat toward the camera (not edge-on)
  const facingDot = Math.abs((nx * toCamX + nz * toCamZ) / camDist);
  return facingDot > 0.32;
}
