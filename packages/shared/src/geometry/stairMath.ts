import type { Stair } from '../schemas.js';

export type StairErgonomicsStatus = 'comfortable' | 'steep' | 'shallow';

export interface StairMetrics {
  riserHeightMm: number;
  treadDepthMm: number;
  slopeAngleDeg: number;
  blondelValueMm: number;
  ergonomics: StairErgonomicsStatus;
}

/**
 * Computes residential stair ergonomics using the Blondel rule (2R + T ideally 600–650 mm).
 */
export function computeStairMetrics(
  stair: Pick<Stair, 'riseMm' | 'runMm' | 'riserCount'>,
): StairMetrics {
  const count = Math.max(2, Math.round(stair.riserCount));
  const treadCount = Math.max(1, count - 1);
  const riserHeightMm = stair.riseMm / count;
  const treadDepthMm = stair.runMm / treadCount;
  const slopeAngleDeg = (Math.atan2(stair.riseMm, stair.runMm) * 180) / Math.PI;
  const blondelValueMm = 2 * riserHeightMm + treadDepthMm;

  let ergonomics: StairErgonomicsStatus = 'comfortable';
  if (riserHeightMm > 200 || treadDepthMm < 220 || blondelValueMm > 660 || slopeAngleDeg > 41) {
    ergonomics = 'steep';
  } else if (riserHeightMm < 140 || blondelValueMm < 580 || slopeAngleDeg < 22) {
    ergonomics = 'shallow';
  }

  return {
    riserHeightMm: Number(riserHeightMm.toFixed(1)),
    treadDepthMm: Number(treadDepthMm.toFixed(1)),
    slopeAngleDeg: Number(slopeAngleDeg.toFixed(1)),
    blondelValueMm: Number(blondelValueMm.toFixed(1)),
    ergonomics,
  };
}
