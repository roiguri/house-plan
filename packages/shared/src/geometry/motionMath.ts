import type { CompoundPart, CompoundPartMotion } from '../schemas.js';

export type ResolvedPartMotion =
  | {
      type: 'hinge';
      axis: 'x' | 'y' | 'z';
      pivotM: [number, number, number];
      maxRad: number;
    }
  | {
      type: 'slide';
      deltaM: [number, number, number];
    }
  | {
      type: 'scale';
      anchorM: [number, number, number];
      scaleEnd: [number, number, number];
    };

export interface PartMotionTransform {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export function itemHasMotion(item: { compoundParts?: CompoundPart[] }): boolean {
  return Boolean(item.compoundParts?.some((p) => p.motion !== undefined));
}

export function effectiveOpenAmount(item: {
  compoundParts?: CompoundPart[];
  defaultOpenAmount?: number;
  openAmount?: number;
}): number {
  if (!itemHasMotion(item)) return 0;
  const raw = item.openAmount ?? item.defaultOpenAmount ?? 0;
  return Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0));
}

export function resolvePartMotionToMeters(
  motion: CompoundPartMotion,
  wM: number,
  hM: number,
  dM: number,
  groundShiftY = 0,
): ResolvedPartMotion {
  switch (motion.type) {
    case 'hinge':
      return {
        type: 'hinge',
        axis: motion.axis ?? 'y',
        pivotM: [motion.pivotXFrac * wM, motion.pivotYFrac * hM - groundShiftY, motion.pivotZFrac * dM],
        maxRad: (motion.maxDeg * Math.PI) / 180,
      };
    case 'slide':
      return {
        type: 'slide',
        deltaM: [motion.dxMm * 0.001, motion.dyMm * 0.001, motion.dzMm * 0.001],
      };
    case 'scale':
      return {
        type: 'scale',
        anchorM: [motion.anchorXFrac * wM, motion.anchorYFrac * hM - groundShiftY, motion.anchorZFrac * dM],
        scaleEnd: [motion.sx ?? 1, motion.sy ?? 1, motion.sz ?? 1],
      };
  }
}

function rotateVecAroundAxis(
  v: [number, number, number],
  axis: 'x' | 'y' | 'z',
  angleRad: number,
): [number, number, number] {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const [x, y, z] = v;
  if (axis === 'x') {
    return [x, y * c - z * s, y * s + z * c];
  }
  if (axis === 'y') {
    return [x * c + z * s, y, -x * s + z * c];
  }
  return [x * c - y * s, x * s + y * c, z];
}

/**
 * Computes exact Three.js local group transform (position, rotation, scale)
 * for a moving part at normalized open amount `t` in [0, 1].
 */
export function computeMotionTransform(
  motion: ResolvedPartMotion,
  rawT: number,
): PartMotionTransform {
  const t = Math.max(0, Math.min(1, rawT));
  if (motion.type === 'slide') {
    return {
      position: [motion.deltaM[0] * t, motion.deltaM[1] * t, motion.deltaM[2] * t],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    };
  }
  if (motion.type === 'scale') {
    const sx = 1 + (motion.scaleEnd[0] - 1) * t;
    const sy = 1 + (motion.scaleEnd[1] - 1) * t;
    const sz = 1 + (motion.scaleEnd[2] - 1) * t;
    const [ax, ay, az] = motion.anchorM;
    return {
      position: [ax * (1 - sx), ay * (1 - sy), az * (1 - sz)],
      rotation: [0, 0, 0],
      scale: [sx, sy, sz],
    };
  }
  // Hinge: p' = pivot + R * (p - pivot) = R * p + (pivot - R * pivot)
  const angle = motion.maxRad * t;
  const rPivot = rotateVecAroundAxis(motion.pivotM, motion.axis, angle);
  return {
    position: [
      motion.pivotM[0] - rPivot[0],
      motion.pivotM[1] - rPivot[1],
      motion.pivotM[2] - rPivot[2],
    ],
    rotation: [
      motion.axis === 'x' ? angle : 0,
      motion.axis === 'y' ? angle : 0,
      motion.axis === 'z' ? angle : 0,
    ],
    scale: [1, 1, 1],
  };
}

/**
 * Pure helper applying `computeMotionTransform(motion, t)` to a 3D point.
 */
export function applyMotionToPoint(
  motion: ResolvedPartMotion,
  t: number,
  pt: [number, number, number],
): [number, number, number] {
  const tf = computeMotionTransform(motion, t);
  let [x, y, z] = [pt[0] * tf.scale[0], pt[1] * tf.scale[1], pt[2] * tf.scale[2]];
  if (tf.rotation[0] !== 0) [x, y, z] = rotateVecAroundAxis([x, y, z], 'x', tf.rotation[0]);
  if (tf.rotation[1] !== 0) [x, y, z] = rotateVecAroundAxis([x, y, z], 'y', tf.rotation[1]);
  if (tf.rotation[2] !== 0) [x, y, z] = rotateVecAroundAxis([x, y, z], 'z', tf.rotation[2]);
  return [x + tf.position[0], y + tf.position[1], z + tf.position[2]];
}
