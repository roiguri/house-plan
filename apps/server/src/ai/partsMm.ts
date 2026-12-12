import { z } from 'zod';
import {
  CompoundPartRoleSchema,
  CompoundPartSchema,
  CompoundPartShapeSchema,
  type CatalogCategory,
  type CompoundPart,
  type CompoundPartMotion,
  type CompoundPartRole,
  type CompoundPartShape,
} from '@house-plan/shared';

export const MmVec3Schema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
});
export type MmVec3 = z.infer<typeof MmVec3Schema>;

export const MmSizeSchema = z.object({
  w: z.number().finite().positive(),
  h: z.number().finite().positive(),
  d: z.number().finite().positive(),
});
export type MmSize = z.infer<typeof MmSizeSchema>;

export const MmRotSchema = z.object({
  x: z.number().finite().min(-360).max(360).optional(),
  y: z.number().finite().min(-360).max(360).optional(),
  z: z.number().finite().min(-360).max(360).optional(),
});
export type MmRot = z.infer<typeof MmRotSchema>;

export const MmPartMotionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hinge'),
    axis: z.enum(['x', 'y', 'z']).default('y'),
    pivot: MmVec3Schema,
    maxDeg: z.number().finite().min(-180).max(180),
    group: z.string().max(40).optional(),
  }),
  z.object({
    type: z.literal('slide'),
    dxMm: z.number().finite().default(0),
    dyMm: z.number().finite().default(0),
    dzMm: z.number().finite().default(0),
    group: z.string().max(40).optional(),
  }),
  z.object({
    type: z.literal('scale'),
    anchor: MmVec3Schema,
    sx: z.number().finite().min(0.05).max(3).default(1),
    sy: z.number().finite().min(0.05).max(3).default(1),
    sz: z.number().finite().min(0.05).max(3).default(1),
    group: z.string().max(40).optional(),
  }),
]);
export type MmPartMotion = z.infer<typeof MmPartMotionSchema>;

export const MmRepeatSchema = z.object({
  count: z.number().int().min(1).max(200),
  step: z.object({
    x: z.number().finite().optional(),
    y: z.number().finite().optional(),
    z: z.number().finite().optional(),
  }),
});
export type MmRepeat = z.infer<typeof MmRepeatSchema>;

/**
 * Circular array around a vertical (y) axis: `count` copies evenly spaced over 360°, each copy
 * placed AND turned around `center` (x/z, default 0/0). Copy 0 is the part as written, turned by
 * `startDeg`. Used for star bases, fan blades, pedestal legs, lamp arms, petals.
 */
export const MmRepeatPolarSchema = z.object({
  count: z.number().int().min(2).max(36),
  center: z
    .object({
      x: z.number().finite().default(0),
      z: z.number().finite().default(0),
    })
    .optional(),
  startDeg: z.number().finite().min(-360).max(360).optional(),
});
export type MmRepeatPolar = z.infer<typeof MmRepeatPolarSchema>;

export const MmPartSchema = z.object({
  label: z.string().max(60).optional(),
  shape: CompoundPartShapeSchema,
  size: MmSizeSchema.optional(),
  at: MmVec3Schema.optional(),
  rot: MmRotSchema.optional(),
  bevelMm: z.number().finite().min(0).max(80).optional(),
  profile: z
    .array(
      z.object({
        r: z.number().finite().min(0),
        y: z.number().finite().min(0),
      }),
    )
    .min(2)
    .max(24)
    .optional(),
  polygon: z
    .array(
      z.object({
        x: z.number().finite(),
        y: z.number().finite(),
      }),
    )
    .min(3)
    .max(32)
    .optional(),
  path: z.array(MmVec3Schema).min(2).max(20).optional(),
  radiusMm: z.number().finite().positive().optional(),
  color: z.string().min(4).max(32),
  roughness: z.number().finite().min(0).max(1).optional(),
  metalness: z.number().finite().min(0).max(1).optional(),
  opacity: z.number().finite().min(0.05).max(1).optional(),
  role: CompoundPartRoleSchema.optional(),
  motion: MmPartMotionSchema.optional(),
  mirror: z.array(z.enum(['x', 'z'])).max(2).optional(),
  repeat: MmRepeatSchema.optional(),
  repeatPolar: MmRepeatPolarSchema.optional(),
});
export type MmPart = z.infer<typeof MmPartSchema>;

export type PartIssueSeverity = 'info' | 'warn' | 'error';

export interface PartIssue {
  severity: PartIssueSeverity;
  part?: string;
  message: string;
}

export interface MmPartsConvertOptions {
  category?: CatalogCategory;
  knownDimensions?: {
    widthMm?: number;
    depthMm?: number;
    heightMm?: number;
  };
  knownDimensionsTolerance?: number;
}

export interface MmPartsConvertResult {
  widthMm: number;
  depthMm: number;
  heightMm: number;
  compoundParts: CompoundPart[];
  issues: PartIssue[];
}

const MAX_COMPOUND_PARTS = 48;
const DEG_TO_RAD = Math.PI / 180;
const FLOATING_FLOOR_THRESHOLD_MM = 15;
const FLOATING_TOUCH_MARGIN_MM = 10;

interface BBox3 {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

interface ExpandedPart {
  baseLabel: string;
  label?: string;
  shape: CompoundPartShape;
  size?: { w: number; h: number; d: number };
  at?: { x: number; y: number; z: number };
  rot: { x: number; y: number; z: number };
  bevelMm?: number;
  profile?: Array<{ r: number; y: number }>;
  polygon?: Array<{ x: number; y: number }>;
  path?: Array<{ x: number; y: number; z: number }>;
  radiusMm?: number;
  color: string;
  roughness: number;
  metalness: number;
  opacity?: number;
  role?: CompoundPartRole;
  motion?: MmPartMotion;
}

function cleanZero(n: number): number {
  return Math.abs(n) < 1e-9 ? 0 : n;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function roundFrac(v: number): number {
  return Math.round(v * 10000) / 10000;
}

function normalizeDeg(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return cleanZero(d);
}

/**
 * Rotates a point by X -> Y -> Z in degrees, matching Three.js BufferGeometry
 * `rotateX`, `rotateY`, `rotateZ` order in `buildFurnitureGeometry.ts`.
 */
function rotatePointXYZ(
  px: number,
  py: number,
  pz: number,
  rotXDeg: number,
  rotYDeg: number,
  rotZDeg: number,
): { x: number; y: number; z: number } {
  let x = px;
  let y = py;
  let z = pz;

  if (rotXDeg !== 0) {
    const a = rotXDeg * DEG_TO_RAD;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const ny = y * c - z * s;
    const nz = y * s + z * c;
    y = ny;
    z = nz;
  }
  if (rotYDeg !== 0) {
    const a = rotYDeg * DEG_TO_RAD;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const nx = x * c + z * s;
    const nz = -x * s + z * c;
    x = nx;
    z = nz;
  }
  if (rotZDeg !== 0) {
    const a = rotZDeg * DEG_TO_RAD;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const nx = x * c - y * s;
    const ny = x * s + y * c;
    x = nx;
    y = ny;
  }
  return { x, y, z };
}

type Mat3 = [number, number, number, number, number, number, number, number, number];

/** Rotation matrix of a part's `rot` as the renderer applies it: x first, then y, then z (M = Rz·Ry·Rx). */
function matFromRotXYZ(rot: { x: number; y: number; z: number }): Mat3 {
  const [ca, sa] = [Math.cos(rot.x * DEG_TO_RAD), Math.sin(rot.x * DEG_TO_RAD)];
  const [cb, sb] = [Math.cos(rot.y * DEG_TO_RAD), Math.sin(rot.y * DEG_TO_RAD)];
  const [cc, sc] = [Math.cos(rot.z * DEG_TO_RAD), Math.sin(rot.z * DEG_TO_RAD)];
  return [
    cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa,
    sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa,
    -sb, cb * sa, cb * ca,
  ];
}

/** Inverse of `matFromRotXYZ` (degrees, same x → y → z order). */
function rotXYZFromMat(m: Mat3): { x: number; y: number; z: number } {
  const sb = clamp(-m[6], -1, 1);
  const b = Math.asin(sb);
  if (Math.abs(Math.cos(b)) > 1e-6) {
    return {
      x: normalizeDeg(Math.atan2(m[7], m[8]) / DEG_TO_RAD),
      y: normalizeDeg(b / DEG_TO_RAD),
      z: normalizeDeg(Math.atan2(m[3], m[0]) / DEG_TO_RAD),
    };
  }
  // Gimbal lock (y = ±90°): fold z into x.
  return { x: normalizeDeg(Math.atan2(-m[5], m[4]) / DEG_TO_RAD), y: normalizeDeg(b / DEG_TO_RAD), z: 0 };
}

function mulMat3(a: Mat3, b: Mat3): Mat3 {
  const r = new Array(9).fill(0) as Mat3;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      r[i * 3 + j] = a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!;
  return r;
}

/** Rotates (x, z) around a vertical axis through (cx, cz) by `deg`, same direction as `rot.y`. */
function rotateAroundY(x: number, z: number, cx: number, cz: number, deg: number): { x: number; z: number } {
  const a = deg * DEG_TO_RAD;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const dx = x - cx;
  const dz = z - cz;
  return { x: cleanZero(cx + dx * c + dz * s), z: cleanZero(cz - dx * s + dz * c) };
}

/** One copy of a circular array: the part placed and turned `deg` around the vertical axis through `center`. */
function turnPartAroundY(part: ExpandedPart, deg: number, center: { x: number; z: number }): ExpandedPart {
  const turn = (p: { x: number; y: number; z: number }) => ({ ...rotateAroundY(p.x, p.z, center.x, center.z, deg), y: p.y });
  const motion = part.motion ? structuredClone(part.motion) : undefined;
  if (motion?.type === 'hinge') motion.pivot = turn(motion.pivot);
  else if (motion?.type === 'scale') motion.anchor = turn(motion.anchor);
  else if (motion?.type === 'slide') {
    const v = rotateAroundY(motion.dxMm ?? 0, motion.dzMm ?? 0, 0, 0, deg);
    motion.dxMm = v.x;
    motion.dzMm = v.z;
  }
  return {
    ...part,
    size: part.size ? { ...part.size } : undefined,
    at: part.at ? turn(part.at) : undefined,
    // Ry(θ)·Ry(b)·Rx(a) = Ry(θ+b)·Rx(a): without a z-rotation the turn simply adds to rot.y
    // (keeps angles readable); with one, compose the matrices and decompose in the renderer's order.
    rot:
      part.rot.z === 0
        ? { x: part.rot.x, y: normalizeDeg(part.rot.y + deg), z: 0 }
        : rotXYZFromMat(mulMat3(matFromRotXYZ({ x: 0, y: deg, z: 0 }), matFromRotXYZ(part.rot))),
    profile: part.profile?.map((p) => ({ ...p })),
    polygon: part.polygon?.map((p) => ({ ...p })),
    path: part.path?.map(turn),
    motion,
  };
}

function isMultipleOf90(deg: number): boolean {
  const rem = Math.abs(deg % 90);
  return rem < 0.01 || Math.abs(rem - 90) < 0.01;
}

function swapSizeFor90Rotation(
  size: { w: number; h: number; d: number },
  rot: { x: number; y: number; z: number },
): { w: number; h: number; d: number } {
  let { w, h, d } = size;
  const rx = Math.round(rot.x / 90);
  const ry = Math.round(rot.y / 90);
  const rz = Math.round(rot.z / 90);
  if (Math.abs(rx) % 2 === 1) {
    [h, d] = [d, h];
  }
  if (Math.abs(ry) % 2 === 1) {
    [w, d] = [d, w];
  }
  if (Math.abs(rz) % 2 === 1) {
    [w, h] = [h, w];
  }
  return { w, h, d };
}

function computePartBounds(part: ExpandedPart): BBox3 {
  if (part.shape === 'tube' && part.path && part.path.length >= 2 && part.radiusMm) {
    const r = part.radiusMm;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const pt of part.path) {
      minX = Math.min(minX, pt.x - r);
      maxX = Math.max(maxX, pt.x + r);
      minY = Math.min(minY, pt.y - r);
      maxY = Math.max(maxY, pt.y + r);
      minZ = Math.min(minZ, pt.z - r);
      maxZ = Math.max(maxZ, pt.z + r);
    }
    return { minX, maxX, minY, maxY, minZ, maxZ };
  }

  const size = part.size!;
  const at = part.at!;
  const hw = size.w / 2;
  const hh = size.h / 2;
  const hd = size.d / 2;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rp = rotatePointXYZ(sx * hw, sy * hh, sz * hd, part.rot.x, part.rot.y, part.rot.z);
        const wx = at.x + rp.x;
        const wy = at.y + rp.y;
        const wz = at.z + rp.z;
        minX = Math.min(minX, wx);
        maxX = Math.max(maxX, wx);
        minY = Math.min(minY, wy);
        maxY = Math.max(maxY, wy);
        minZ = Math.min(minZ, wz);
        maxZ = Math.max(maxZ, wz);
      }
    }
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function shiftMotion(
  motion: MmPartMotion | undefined,
  dx: number,
  dy: number,
  dz: number,
): MmPartMotion | undefined {
  if (!motion) return undefined;
  if (motion.type === 'hinge') {
    return {
      ...motion,
      pivot: {
        x: motion.pivot.x + dx,
        y: motion.pivot.y + dy,
        z: motion.pivot.z + dz,
      },
    };
  }
  if (motion.type === 'scale') {
    return {
      ...motion,
      anchor: {
        x: motion.anchor.x + dx,
        y: motion.anchor.y + dy,
        z: motion.anchor.z + dz,
      },
    };
  }
  return { ...motion };
}

function mirrorPartAxis(part: ExpandedPart, axis: 'x' | 'z'): ExpandedPart {
  const next: ExpandedPart = {
    ...part,
    size: part.size ? { ...part.size } : undefined,
    at: part.at ? { ...part.at } : undefined,
    rot: { ...part.rot },
    profile: part.profile ? part.profile.map((p) => ({ ...p })) : undefined,
    polygon: part.polygon ? part.polygon.map((p) => ({ ...p })) : undefined,
    path: part.path ? part.path.map((p) => ({ ...p })) : undefined,
    motion: part.motion ? structuredClone(part.motion) : undefined,
  };

  if (axis === 'x') {
    if (next.at) {
      next.at.x = cleanZero(-next.at.x);
    }
    next.rot.y = cleanZero(-next.rot.y);
    next.rot.z = cleanZero(-next.rot.z);
    if (next.path) {
      next.path = next.path.map((pt) => ({ x: cleanZero(-pt.x), y: pt.y, z: pt.z }));
    }
    if (next.polygon) {
      next.polygon = next.polygon.map((pt) => ({ x: cleanZero(-pt.x), y: pt.y })).reverse();
    }
    if (next.motion) {
      if (next.motion.type === 'hinge') {
        next.motion.pivot.x = cleanZero(-next.motion.pivot.x);
        if (next.motion.axis === 'y' || next.motion.axis === 'z') {
          next.motion.maxDeg = cleanZero(-next.motion.maxDeg);
        }
      } else if (next.motion.type === 'slide') {
        next.motion.dxMm = cleanZero(-(next.motion.dxMm ?? 0));
      } else if (next.motion.type === 'scale') {
        next.motion.anchor.x = cleanZero(-next.motion.anchor.x);
      }
    }
  } else {
    if (next.at) {
      next.at.z = cleanZero(-next.at.z);
    }
    next.rot.x = cleanZero(-next.rot.x);
    next.rot.y = cleanZero(-next.rot.y);
    if (next.path) {
      next.path = next.path.map((pt) => ({ x: pt.x, y: pt.y, z: cleanZero(-pt.z) }));
    }
    if (next.motion) {
      if (next.motion.type === 'hinge') {
        next.motion.pivot.z = cleanZero(-next.motion.pivot.z);
        if (next.motion.axis === 'x' || next.motion.axis === 'y') {
          next.motion.maxDeg = cleanZero(-next.motion.maxDeg);
        }
      } else if (next.motion.type === 'slide') {
        next.motion.dzMm = cleanZero(-(next.motion.dzMm ?? 0));
      } else if (next.motion.type === 'scale') {
        next.motion.anchor.z = cleanZero(-next.motion.anchor.z);
      }
    }
  }

  return next;
}

function boxesTouch(a: BBox3, b: BBox3, margin: number): boolean {
  return (
    a.minX - margin <= b.maxX &&
    a.maxX + margin >= b.minX &&
    a.minY - margin <= b.maxY &&
    a.maxY + margin >= b.minY &&
    a.minZ - margin <= b.maxZ &&
    a.maxZ + margin >= b.minZ
  );
}

function convertMotionToFrac(
  motion: MmPartMotion | undefined,
  widthMm: number,
  heightMm: number,
  depthMm: number,
): CompoundPartMotion | undefined {
  if (!motion) return undefined;
  if (motion.type === 'hinge') {
    return {
      type: 'hinge',
      axis: motion.axis ?? 'y',
      pivotXFrac: clamp(roundFrac(motion.pivot.x / widthMm), -0.6, 0.6),
      pivotYFrac: clamp(roundFrac(motion.pivot.y / heightMm), 0, 1.1),
      pivotZFrac: clamp(roundFrac(motion.pivot.z / depthMm), -0.6, 0.6),
      maxDeg: clamp(motion.maxDeg, -180, 180),
      group: motion.group,
    };
  }
  if (motion.type === 'slide') {
    return {
      type: 'slide',
      dxMm: Math.round(motion.dxMm ?? 0),
      dyMm: Math.round(motion.dyMm ?? 0),
      dzMm: Math.round(motion.dzMm ?? 0),
      group: motion.group,
    };
  }
  return {
    type: 'scale',
    anchorXFrac: clamp(roundFrac(motion.anchor.x / widthMm), -0.6, 0.6),
    anchorYFrac: clamp(roundFrac(motion.anchor.y / heightMm), 0, 1.1),
    anchorZFrac: clamp(roundFrac(motion.anchor.z / depthMm), -0.6, 0.6),
    sx: motion.sx ?? 1,
    sy: motion.sy ?? 1,
    sz: motion.sz ?? 1,
    group: motion.group,
  };
}

function validateAndExpandRawParts(
  rawParts: unknown[],
  opts: MmPartsConvertOptions,
  issues: PartIssue[],
): ExpandedPart[] {
  const expanded: ExpandedPart[] = [];

  for (let idx = 0; idx < rawParts.length; idx++) {
    const raw = rawParts[idx];
    if (!raw || typeof raw !== 'object') {
      issues.push({
        severity: 'error',
        part: `part[${idx}]`,
        message: 'Part entry is not an object.',
      });
      continue;
    }

    const rawObj = raw as Record<string, unknown>;
    const partLabel =
      typeof rawObj.label === 'string' && rawObj.label.trim().length > 0
        ? rawObj.label.trim().slice(0, 60)
        : `part[${idx}]`;

    // Check shape explicitly first for a clear error message
    const shapeRes = CompoundPartShapeSchema.safeParse(rawObj.shape);
    if (!shapeRes.success) {
      issues.push({
        severity: 'error',
        part: partLabel,
        message: `Unknown or missing shape "${String(rawObj.shape ?? '')}".`,
      });
      continue;
    }

    const parsed = MmPartSchema.safeParse(rawObj);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0];
      const fieldPath = firstErr?.path.join('.') || 'part';
      issues.push({
        severity: 'error',
        part: partLabel,
        message: `Invalid field "${fieldPath}": ${firstErr?.message ?? 'schema validation failed'}.`,
      });
      continue;
    }

    const part = parsed.data;

    // Shape-specific required fields
    if (part.shape === 'tube') {
      if (!part.path || part.path.length < 2) {
        issues.push({
          severity: 'error',
          part: partLabel,
          message: 'Shape "tube" requires "path" with at least 2 {x, y, z} mm points.',
        });
        continue;
      }
      if (part.radiusMm === undefined || part.radiusMm <= 0) {
        issues.push({
          severity: 'error',
          part: partLabel,
          message: 'Shape "tube" requires positive "radiusMm".',
        });
        continue;
      }
    } else {
      if (!part.size) {
        issues.push({
          severity: 'error',
          part: partLabel,
          message: `Shape "${part.shape}" requires "size" {w, h, d} in mm.`,
        });
        continue;
      }
      if (!part.at) {
        issues.push({
          severity: 'error',
          part: partLabel,
          message: `Shape "${part.shape}" requires "at" {x, y, z} center in mm.`,
        });
        continue;
      }
      if (part.shape === 'lathe' && (!part.profile || part.profile.length < 2)) {
        issues.push({
          severity: 'error',
          part: partLabel,
          message: 'Shape "lathe" requires "profile" with at least 2 {r, y} mm points.',
        });
        continue;
      }
      if (part.shape === 'extrude' && (!part.polygon || part.polygon.length < 3)) {
        issues.push({
          severity: 'error',
          part: partLabel,
          message: 'Shape "extrude" requires "polygon" with at least 3 {x, y} mm points.',
        });
        continue;
      }
    }

    let role = part.role;
    if (role === 'glow' && opts.category && opts.category !== 'lighting') {
      issues.push({
        severity: 'error',
        part: partLabel,
        message: `role "glow" is only allowed on lighting items (item category is "${opts.category}").`,
      });
      role = undefined;
    }

    const base: ExpandedPart = {
      baseLabel: partLabel,
      label: part.label?.trim().slice(0, 60),
      shape: part.shape,
      size: part.size ? { ...part.size } : undefined,
      at: part.at ? { ...part.at } : undefined,
      rot: {
        x: normalizeDeg(part.rot?.x ?? 0),
        y: normalizeDeg(part.rot?.y ?? 0),
        z: normalizeDeg(part.rot?.z ?? 0),
      },
      bevelMm: part.bevelMm !== undefined ? Math.round(clamp(part.bevelMm, 0, 80)) : undefined,
      profile: part.profile?.map((p) => ({ ...p })),
      polygon: part.polygon?.map((p) => ({ ...p })),
      path: part.path?.map((p) => ({ ...p })),
      radiusMm: part.radiusMm,
      color: part.color.trim(),
      roughness: part.roughness ?? 0.75,
      metalness: part.metalness ?? 0.05,
      opacity: part.opacity,
      role,
      motion: part.motion,
    };

    // 1. Expand repeat
    const repeated: ExpandedPart[] = [];
    const repeatCount = part.repeat ? Math.max(1, Math.round(part.repeat.count)) : 1;
    const stepX = part.repeat?.step.x ?? 0;
    const stepY = part.repeat?.step.y ?? 0;
    const stepZ = part.repeat?.step.z ?? 0;

    for (let i = 0; i < repeatCount; i++) {
      const dx = stepX * i;
      const dy = stepY * i;
      const dz = stepZ * i;
      const copy: ExpandedPart = {
        ...base,
        label:
          base.label && repeatCount > 1
            ? `${base.label} ${i + 1}`.slice(0, 60)
            : base.label,
        size: base.size ? { ...base.size } : undefined,
        at: base.at
          ? { x: base.at.x + dx, y: base.at.y + dy, z: base.at.z + dz }
          : undefined,
        rot: { ...base.rot },
        profile: base.profile?.map((p) => ({ ...p })),
        polygon: base.polygon?.map((p) => ({ ...p })),
        path: base.path?.map((p) => ({ x: p.x + dx, y: p.y + dy, z: p.z + dz })),
        motion: shiftMotion(base.motion, dx, dy, dz),
      };
      repeated.push(copy);
    }

    // 2. Expand circular repeat around the vertical axis (each copy placed AND turned)
    let polar = repeated;
    if (part.repeatPolar) {
      const count = Math.max(2, Math.round(part.repeatPolar.count));
      const center = { x: part.repeatPolar.center?.x ?? 0, z: part.repeatPolar.center?.z ?? 0 };
      const start = part.repeatPolar.startDeg ?? 0;
      polar = [];
      for (const item of repeated) {
        for (let k = 0; k < count; k++) {
          const copy = turnPartAroundY(item, start + (k * 360) / count, center);
          copy.label = item.label ? `${item.label} ${k + 1}`.slice(0, 60) : item.label;
          polar.push(copy);
        }
      }
    }

    // 3. Expand mirror (x, then z)
    const mirrorAxes = part.mirror ?? [];
    const mirrorX = mirrorAxes.includes('x');
    const mirrorZ = mirrorAxes.includes('z');

    let mirrored = polar;
    if (mirrorX) {
      const next: ExpandedPart[] = [];
      for (const item of mirrored) {
        next.push(item);
        next.push(mirrorPartAxis(item, 'x'));
      }
      mirrored = next;
    }
    if (mirrorZ) {
      const next: ExpandedPart[] = [];
      for (const item of mirrored) {
        next.push(item);
        next.push(mirrorPartAxis(item, 'z'));
      }
      mirrored = next;
    }

    expanded.push(...mirrored);
  }

  return expanded;
}

function convertCylinderToTube(part: ExpandedPart): ExpandedPart {
  const size = part.size!;
  const at = part.at!;
  const halfH = size.h / 2;
  const p0 = rotatePointXYZ(0, -halfH, 0, part.rot.x, part.rot.y, part.rot.z);
  const p1 = rotatePointXYZ(0, halfH, 0, part.rot.x, part.rot.y, part.rot.z);
  const radiusMm = Math.max(2, Math.min(size.w, size.d) / 2);

  return {
    ...part,
    shape: 'tube',
    size: undefined,
    at: undefined,
    rot: { x: 0, y: 0, z: 0 },
    path: [
      { x: at.x + p0.x, y: at.y + p0.y, z: at.z + p0.z },
      { x: at.x + p1.x, y: at.y + p1.y, z: at.z + p1.z },
    ],
    radiusMm,
  };
}

export function mmPartsToCompound(
  rawParts: unknown[],
  opts: MmPartsConvertOptions = {},
): MmPartsConvertResult {
  const issues: PartIssue[] = [];

  if (!Array.isArray(rawParts) || rawParts.length === 0) {
    return {
      widthMm: opts.knownDimensions?.widthMm ?? 100,
      depthMm: opts.knownDimensions?.depthMm ?? 100,
      heightMm: opts.knownDimensions?.heightMm ?? 100,
      compoundParts: [],
      issues,
    };
  }

  let expanded = validateAndExpandRawParts(rawParts, opts, issues);

  if (expanded.length === 0) {
    return {
      widthMm: opts.knownDimensions?.widthMm ?? 100,
      depthMm: opts.knownDimensions?.depthMm ?? 100,
      heightMm: opts.knownDimensions?.heightMm ?? 100,
      compoundParts: [],
      issues,
    };
  }

  // Enforce 48-part limit after expansion
  if (expanded.length > MAX_COMPOUND_PARTS) {
    const counts = new Map<string, number>();
    for (const p of expanded) {
      counts.set(p.baseLabel, (counts.get(p.baseLabel) ?? 0) + 1);
    }
    const breakdown = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, count]) => `${label}×${count}`)
      .join(', ');
    issues.push({
      severity: 'error',
      message: `Too many parts after expansion: ${expanded.length} (max ${MAX_COMPOUND_PARTS}). Counts: ${breakdown}.`,
    });
    expanded = expanded.slice(0, MAX_COMPOUND_PARTS);
  }

  // Compute bounds of every expanded part & overall union
  const rawBounds = expanded.map(computePartBounds);
  let unionMinX = Infinity;
  let unionMaxX = -Infinity;
  let unionMinY = Infinity;
  let unionMaxY = -Infinity;
  let unionMinZ = Infinity;
  let unionMaxZ = -Infinity;

  for (const b of rawBounds) {
    unionMinX = Math.min(unionMinX, b.minX);
    unionMaxX = Math.max(unionMaxX, b.maxX);
    unionMinY = Math.min(unionMinY, b.minY);
    unionMaxY = Math.max(unionMaxY, b.maxY);
    unionMinZ = Math.min(unionMinZ, b.minZ);
    unionMaxZ = Math.max(unionMaxZ, b.maxZ);
  }

  const widthMm = Math.max(10, Math.round(unionMaxX - unionMinX));
  const depthMm = Math.max(10, Math.round(unionMaxZ - unionMinZ));
  const heightMm = Math.max(10, Math.round(unionMaxY - unionMinY));

  // Recentre X/Z on footprint and ground so minY = 0
  const shiftX = -(unionMinX + unionMaxX) / 2;
  const shiftY = -unionMinY;
  const shiftZ = -(unionMinZ + unionMaxZ) / 2;

  const groundedBounds: BBox3[] = rawBounds.map((b) => ({
    minX: b.minX + shiftX,
    maxX: b.maxX + shiftX,
    minY: b.minY + shiftY,
    maxY: b.maxY + shiftY,
    minZ: b.minZ + shiftZ,
    maxZ: b.maxZ + shiftZ,
  }));

  const groundedParts: ExpandedPart[] = expanded.map((p) => ({
    ...p,
    at: p.at ? { x: p.at.x + shiftX, y: p.at.y + shiftY, z: p.at.z + shiftZ } : undefined,
    path: p.path?.map((pt) => ({ x: pt.x + shiftX, y: pt.y + shiftY, z: pt.z + shiftZ })),
    motion: shiftMotion(p.motion, shiftX, shiftY, shiftZ),
  }));

  // Check known dimensions (do not rescale silently)
  const tol = opts.knownDimensionsTolerance ?? 0.03;
  if (opts.knownDimensions) {
    const kd = opts.knownDimensions;
    if (kd.widthMm && kd.widthMm > 0) {
      const ratio = Math.abs(widthMm - kd.widthMm) / kd.widthMm;
      if (ratio > tol) {
        issues.push({
          severity: 'error',
          message: `Item is ${widthMm} mm wide, must be ${kd.widthMm} mm (±${Math.round(tol * 100)}%).`,
        });
      }
    }
    if (kd.depthMm && kd.depthMm > 0) {
      const ratio = Math.abs(depthMm - kd.depthMm) / kd.depthMm;
      if (ratio > tol) {
        issues.push({
          severity: 'error',
          message: `Item is ${depthMm} mm deep, must be ${kd.depthMm} mm (±${Math.round(tol * 100)}%).`,
        });
      }
    }
    if (kd.heightMm && kd.heightMm > 0) {
      const ratio = Math.abs(heightMm - kd.heightMm) / kd.heightMm;
      if (ratio > tol) {
        issues.push({
          severity: 'error',
          message: `Item is ${heightMm} mm tall, must be ${kd.heightMm} mm (±${Math.round(tol * 100)}%).`,
        });
      }
    }
  }

  // Check floating parts (bottom > 15 mm above floor and box touches no other part ± 10 mm).
  // Parts touching the item's back face are supported by the wall it stands or hangs against
  // (soap dish, towel ring, wall-mounted brackets).
  const backFaceZ = Math.min(...groundedBounds.map((b) => b.minZ));
  for (let i = 0; i < groundedParts.length; i++) {
    const box = groundedBounds[i]!;
    if (box.minY <= FLOATING_FLOOR_THRESHOLD_MM) continue;
    if (box.minZ <= backFaceZ + FLOATING_TOUCH_MARGIN_MM) continue;
    let touchesAny = false;
    for (let j = 0; j < groundedParts.length; j++) {
      if (i === j) continue;
      if (boxesTouch(box, groundedBounds[j]!, FLOATING_TOUCH_MARGIN_MM)) {
        touchesAny = true;
        break;
      }
    }
    if (!touchesAny) {
      issues.push({
        severity: 'error',
        part: groundedParts[i]!.label ?? groundedParts[i]!.baseLabel,
        message: `Floating part "${groundedParts[i]!.label ?? groundedParts[i]!.baseLabel}": bottom is ${Math.round(box.minY)} mm above floor and touches no other part within ${FLOATING_TOUCH_MARGIN_MM} mm.`,
      });
    }
  }

  // Convert each grounded part to fraction-based CompoundPart
  const compoundParts: CompoundPart[] = [];

  for (let i = 0; i < groundedParts.length; i++) {
    let part = groundedParts[i]!;
    const label = part.label ?? part.baseLabel;

    // Handle rotated long parts before converting to fractions
    if (part.shape !== 'tube' && part.size && part.at) {
      const exceeds =
        part.size.w / widthMm > 1.2 ||
        part.size.h / heightMm > 1.2 ||
        part.size.d / depthMm > 1.2;

      if (exceeds) {
        const hasRot = part.rot.x !== 0 || part.rot.y !== 0 || part.rot.z !== 0;
        const all90 =
          isMultipleOf90(part.rot.x) &&
          isMultipleOf90(part.rot.y) &&
          isMultipleOf90(part.rot.z);

        if (
          hasRot &&
          all90 &&
          (part.shape === 'box' || part.shape === 'rounded_box' || part.shape === 'sphere')
        ) {
          part = {
            ...part,
            size: swapSizeFor90Rotation(part.size, part.rot),
            rot: { x: 0, y: 0, z: 0 },
          };
          issues.push({
            severity: 'info',
            part: label,
            message: `Swapped 90°-rotated "${label}" size axes and dropped rotation to stay within fraction limits.`,
          });
        } else if (
          hasRot &&
          part.rot.x === 0 &&
          part.rot.z === 0 &&
          isMultipleOf90(part.rot.y) &&
          (part.shape === 'cylinder' ||
            part.shape === 'tapered_cylinder' ||
            part.shape === 'lathe' ||
            part.shape === 'dome')
        ) {
          part = {
            ...part,
            size: swapSizeFor90Rotation(part.size, part.rot),
            rot: { x: 0, y: 0, z: 0 },
          };
          issues.push({
            severity: 'info',
            part: label,
            message: `Swapped 90° Y-rotated "${label}" width/depth and dropped rotation.`,
          });
        } else if (part.shape === 'cylinder') {
          part = convertCylinderToTube(part);
          issues.push({
            severity: 'info',
            part: label,
            message: `Converted long rotated cylinder "${label}" to a straight tube to stay within fraction limits.`,
          });
        }
      }
    }

    if (part.shape === 'tube' && part.path && part.radiusMm) {
      let pMinX = Infinity;
      let pMaxX = -Infinity;
      let pMinY = Infinity;
      let pMaxY = -Infinity;
      let pMinZ = Infinity;
      let pMaxZ = -Infinity;
      for (const pt of part.path) {
        pMinX = Math.min(pMinX, pt.x);
        pMaxX = Math.max(pMaxX, pt.x);
        pMinY = Math.min(pMinY, pt.y);
        pMaxY = Math.max(pMaxY, pt.y);
        pMinZ = Math.min(pMinZ, pt.z);
        pMaxZ = Math.max(pMaxZ, pt.z);
      }

      const minBox = 4 * part.radiusMm;
      let boxW = Math.max(pMaxX - pMinX, minBox);
      let boxH = Math.max(pMaxY - pMinY, minBox);
      let boxD = Math.max(pMaxZ - pMinZ, minBox);

      if (boxW / widthMm < 0.01) {
        boxW = widthMm * 0.01;
        issues.push({
          severity: 'info',
          part: label,
          message: `Tube "${label}" X span was thinner than 1% of item width; thickened to 1%.`,
        });
      }
      if (boxH / heightMm < 0.01) {
        boxH = heightMm * 0.01;
        issues.push({
          severity: 'info',
          part: label,
          message: `Tube "${label}" Y span was thinner than 1% of item height; thickened to 1%.`,
        });
      }
      if (boxD / depthMm < 0.01) {
        boxD = depthMm * 0.01;
        issues.push({
          severity: 'info',
          part: label,
          message: `Tube "${label}" Z span was thinner than 1% of item depth; thickened to 1%.`,
        });
      }

      const widthFrac = roundFrac(boxW / widthMm);
      const heightFrac = roundFrac(boxH / heightMm);
      const depthFrac = roundFrac(boxD / depthMm);

      if (widthFrac > 1.2 || heightFrac > 1.2 || depthFrac > 1.2) {
        issues.push({
          severity: 'error',
          part: label,
          message: `Tube "${label}" bounding box (${Math.round(boxW)}×${Math.round(boxH)}×${Math.round(boxD)} mm) exceeds 120% of item size (${widthMm}×${heightMm}×${depthMm} mm).`,
        });
        continue;
      }

      const cx = (pMinX + pMaxX) / 2;
      let cy = (pMinY + pMaxY) / 2;
      const cz = (pMinZ + pMaxZ) / 2;

      // Avoid renderer cy clamp (cy >= boxH / 2) when shifting cy up still keeps path inside [-0.5, 0.5]
      if (cy < boxH * 0.5) {
        const liftedCy = boxH * 0.5;
        const lowestRel = (pMinY - liftedCy) / boxH;
        const highestRel = (pMaxY - liftedCy) / boxH;
        if (lowestRel >= -0.5001 && highestRel <= 0.5001) {
          cy = liftedCy;
        } else {
          issues.push({
            severity: 'warn',
            part: label,
            message: `Tube "${label}" center y (${Math.round(cy)} mm) is below half its box height (${Math.round(boxH / 2)} mm); renderer cy clamp may lift it.`,
          });
        }
      }

      const normPath = part.path.map((pt) => ({
        x: clamp(roundFrac((pt.x - cx) / boxW), -0.6, 0.6),
        y: clamp(roundFrac((pt.y - cy) / boxH), -0.6, 0.6),
        z: clamp(roundFrac((pt.z - cz) / boxD), -0.6, 0.6),
      }));

      const rawRadiusFrac = part.radiusMm / Math.min(boxW, boxH, boxD);
      let tubeRadiusFrac = roundFrac(rawRadiusFrac);
      if (tubeRadiusFrac < 0.015 || tubeRadiusFrac > 0.35) {
        const clamped = clamp(tubeRadiusFrac, 0.015, 0.35);
        issues.push({
          severity: 'warn',
          part: label,
          message: `Tube "${label}" radius fraction (${tubeRadiusFrac}) clamped to ${clamped} (allowed 0.015–0.35).`,
        });
        tubeRadiusFrac = clamped;
      }

      const candidate: CompoundPart = {
        label: part.label,
        shape: 'tube',
        widthFrac: clamp(widthFrac, 0.01, 1.2),
        heightFrac: clamp(heightFrac, 0.01, 1.2),
        depthFrac: clamp(depthFrac, 0.01, 1.2),
        cxFrac: clamp(roundFrac(cx / widthMm), -0.6, 0.6),
        cyFrac: clamp(roundFrac(cy / heightMm), 0, 1.1),
        czFrac: clamp(roundFrac(cz / depthMm), -0.6, 0.6),
        path: normPath,
        tubeRadiusFrac,
        color: part.color,
        roughness: clamp(part.roughness, 0, 1),
        metalness: clamp(part.metalness, 0, 1),
        opacity: part.opacity,
        role: part.role,
        motion: convertMotionToFrac(part.motion, widthMm, heightMm, depthMm),
      };

      const res = CompoundPartSchema.safeParse(candidate);
      if (res.success) {
        compoundParts.push(res.data);
      } else {
        issues.push({
          severity: 'error',
          part: label,
          message: `Tube "${label}" failed schema validation: ${res.error.issues[0]?.message ?? 'invalid'}.`,
        });
      }
      continue;
    }

    // Non-tube part
    const size = part.size!;
    const at = part.at!;
    let widthFrac = roundFrac(size.w / widthMm);
    let heightFrac = roundFrac(size.h / heightMm);
    let depthFrac = roundFrac(size.d / depthMm);

    if (widthFrac < 0.01) {
      widthFrac = 0.01;
      issues.push({
        severity: 'info',
        part: label,
        message: `Part "${label}" width (${Math.round(size.w)} mm) was thinner than 1% of item width; thickened to 1%.`,
      });
    }
    if (heightFrac < 0.01) {
      heightFrac = 0.01;
      issues.push({
        severity: 'info',
        part: label,
        message: `Part "${label}" height (${Math.round(size.h)} mm) was thinner than 1% of item height; thickened to 1%.`,
      });
    }
    if (depthFrac < 0.01) {
      depthFrac = 0.01;
      issues.push({
        severity: 'info',
        part: label,
        message: `Part "${label}" depth (${Math.round(size.d)} mm) was thinner than 1% of item depth; thickened to 1%.`,
      });
    }

    if (widthFrac > 1.2 || heightFrac > 1.2 || depthFrac > 1.2) {
      issues.push({
        severity: 'error',
        part: label,
        message: `Part "${label}" pre-rotation size (${Math.round(size.w)}×${Math.round(size.h)}×${Math.round(size.d)} mm) exceeds 120% of item axes (${widthMm}×${heightMm}×${depthMm} mm). Use a non-rotated orientation or a tube for long rods.`,
      });
      continue;
    }

    const cxFrac = roundFrac(at.x / widthMm);
    const cyFrac = roundFrac(at.y / heightMm);
    const czFrac = roundFrac(at.z / depthMm);

    if (cxFrac < -0.6 || cxFrac > 0.6 || czFrac < -0.6 || czFrac > 0.6 || cyFrac < -0.001 || cyFrac > 1.1) {
      issues.push({
        severity: 'error',
        part: label,
        message: `Part "${label}" center (${Math.round(at.x)}, ${Math.round(at.y)}, ${Math.round(at.z)} mm) falls outside allowed fraction bounds.`,
      });
      continue;
    }

    // Warn if renderer cy clamp (cy >= ph / 2 using pre-rotation height) would lift this part
    const minCyMm = size.h * 0.5;
    if (at.y < minCyMm - 1.5) {
      issues.push({
        severity: 'warn',
        part: label,
        message: `Part "${label}" center y (${Math.round(at.y)} mm) is below half its pre-rotation height (${Math.round(minCyMm)} mm); renderer cy clamp will lift it by ${Math.round(minCyMm - at.y)} mm.`,
      });
    }

    // Convert lathe profile from mm to fractions
    let profile: Array<{ r: number; y: number }> | undefined;
    if (part.shape === 'lathe' && part.profile) {
      const baseR = Math.min(size.w, size.d);
      let clampedProfile = false;
      profile = part.profile.map((pt) => {
        const rawR = pt.r / baseR;
        const rawY = pt.y / size.h;
        if (rawR > 0.6001 || rawY > 1.0001) clampedProfile = true;
        return {
          r: clamp(roundFrac(rawR), 0, 0.6),
          y: clamp(roundFrac(rawY), 0, 1),
        };
      });
      if (clampedProfile) {
        issues.push({
          severity: 'warn',
          part: label,
          message: `Lathe "${label}" profile exceeded part radius/height and was clamped.`,
        });
      }
    }

    // Convert extrude polygon from mm to fractions
    let polygon: Array<{ x: number; y: number }> | undefined;
    if (part.shape === 'extrude' && part.polygon) {
      let clampedPoly = false;
      polygon = part.polygon.map((pt) => {
        const rawX = pt.x / size.w;
        const rawY = pt.y / size.h;
        if (Math.abs(rawX) > 0.6001 || Math.abs(rawY) > 0.6001) clampedPoly = true;
        return {
          x: clamp(roundFrac(rawX), -0.6, 0.6),
          y: clamp(roundFrac(rawY), -0.6, 0.6),
        };
      });
      if (clampedPoly) {
        issues.push({
          severity: 'warn',
          part: label,
          message: `Extrude "${label}" polygon exceeded part XY bounds and was clamped.`,
        });
      }
    }

    const candidate: Record<string, unknown> = {
      label: part.label,
      shape: part.shape,
      widthFrac,
      heightFrac,
      depthFrac,
      cxFrac: clamp(cxFrac, -0.6, 0.6),
      cyFrac: clamp(cyFrac, 0, 1.1),
      czFrac: clamp(czFrac, -0.6, 0.6),
      color: part.color,
      roughness: clamp(part.roughness, 0, 1),
      metalness: clamp(part.metalness, 0, 1),
    };
    if (part.rot.x !== 0) candidate.rotXDeg = clamp(part.rot.x, -180, 180);
    if (part.rot.y !== 0) candidate.rotYDeg = clamp(part.rot.y, -180, 180);
    if (part.rot.z !== 0) candidate.rotZDeg = clamp(part.rot.z, -180, 180);
    if (part.bevelMm !== undefined) candidate.bevelMm = part.bevelMm;
    if (profile) candidate.profile = profile;
    if (polygon) candidate.polygon = polygon;
    if (part.opacity !== undefined) candidate.opacity = part.opacity;
    if (part.role) candidate.role = part.role;
    const fracMotion = convertMotionToFrac(part.motion, widthMm, heightMm, depthMm);
    if (fracMotion) candidate.motion = fracMotion;

    const res = CompoundPartSchema.safeParse(candidate);
    if (res.success) {
      compoundParts.push(res.data);
    } else {
      issues.push({
        severity: 'error',
        part: label,
        message: `Part "${label}" failed schema validation: ${res.error.issues[0]?.message ?? 'invalid'}.`,
      });
    }
  }

  return {
    widthMm,
    depthMm,
    heightMm,
    compoundParts,
    issues,
  };
}

/**
 * Inverse converter: expresses an existing fraction-based catalog item's parts
 * in the item-local millimetre format so Enhance prompts can inspect all parts.
 */
export function compoundToMmParts(item: {
  widthMm: number;
  depthMm: number;
  heightMm: number;
  compoundParts?: CompoundPart[];
}): MmPart[] {
  const parts = item.compoundParts ?? [];
  const out: MmPart[] = [];

  for (const p of parts) {
    const w = Math.max(1, Math.round(p.widthFrac * item.widthMm));
    const h = Math.max(1, Math.round(p.heightFrac * item.heightMm));
    const d = Math.max(1, Math.round(p.depthFrac * item.depthMm));
    const cx = Math.round(p.cxFrac * item.widthMm);
    const cy = Math.round(p.cyFrac * item.heightMm);
    const cz = Math.round(p.czFrac * item.depthMm);

    let motion: MmPartMotion | undefined;
    if (p.motion) {
      if (p.motion.type === 'hinge') {
        motion = {
          type: 'hinge',
          axis: p.motion.axis,
          pivot: {
            x: Math.round(p.motion.pivotXFrac * item.widthMm),
            y: Math.round(p.motion.pivotYFrac * item.heightMm),
            z: Math.round(p.motion.pivotZFrac * item.depthMm),
          },
          maxDeg: p.motion.maxDeg,
          group: p.motion.group,
        };
      } else if (p.motion.type === 'slide') {
        motion = {
          type: 'slide',
          dxMm: p.motion.dxMm,
          dyMm: p.motion.dyMm,
          dzMm: p.motion.dzMm,
          group: p.motion.group,
        };
      } else {
        motion = {
          type: 'scale',
          anchor: {
            x: Math.round(p.motion.anchorXFrac * item.widthMm),
            y: Math.round(p.motion.anchorYFrac * item.heightMm),
            z: Math.round(p.motion.anchorZFrac * item.depthMm),
          },
          sx: p.motion.sx,
          sy: p.motion.sy,
          sz: p.motion.sz,
          group: p.motion.group,
        };
      }
    }

    if (p.shape === 'tube' && p.path && p.path.length >= 2) {
      const radiusMm = Math.max(
        1,
        Math.round((p.tubeRadiusFrac ?? 0.08) * Math.min(w, h, d)),
      );
      const mmTube: MmPart = {
        ...(p.label ? { label: p.label } : {}),
        shape: 'tube',
        path: p.path.map((pt) => ({
          x: Math.round(cx + pt.x * w),
          y: Math.round(cy + pt.y * h),
          z: Math.round(cz + pt.z * d),
        })),
        radiusMm,
        color: p.color,
        roughness: p.roughness,
        metalness: p.metalness,
        ...(p.opacity !== undefined ? { opacity: p.opacity } : {}),
        ...(p.role ? { role: p.role } : {}),
        ...(motion ? { motion } : {}),
      };
      out.push(mmTube);
      continue;
    }

    const rot: MmRot = {};
    if (p.rotXDeg) rot.x = p.rotXDeg;
    if (p.rotYDeg) rot.y = p.rotYDeg;
    if (p.rotZDeg) rot.z = p.rotZDeg;
    const hasRot = rot.x !== undefined || rot.y !== undefined || rot.z !== undefined;

    const baseR = Math.min(w, d);
    const mmPart: MmPart = {
      ...(p.label ? { label: p.label } : {}),
      shape: p.shape,
      size: { w, h, d },
      at: { x: cx, y: cy, z: cz },
      ...(hasRot ? { rot } : {}),
      ...(p.bevelMm !== undefined ? { bevelMm: p.bevelMm } : {}),
      ...(p.profile
        ? {
            profile: p.profile.map((pt) => ({
              r: Math.round(pt.r * baseR),
              y: Math.round(pt.y * h),
            })),
          }
        : {}),
      ...(p.polygon
        ? {
            polygon: p.polygon.map((pt) => ({
              x: Math.round(pt.x * w),
              y: Math.round(pt.y * h),
            })),
          }
        : {}),
      color: p.color,
      roughness: p.roughness,
      metalness: p.metalness,
      ...(p.opacity !== undefined ? { opacity: p.opacity } : {}),
      ...(p.role ? { role: p.role } : {}),
      ...(motion ? { motion } : {}),
    };
    out.push(mmPart);
  }

  return out;
}

export function shouldTriggerRepair(issues: PartIssue[]): boolean {
  let errorCount = 0;
  let warnCount = 0;
  for (const issue of issues) {
    if (issue.severity === 'error') errorCount++;
    else if (issue.severity === 'warn') warnCount++;
  }
  return errorCount > 0 || warnCount > 3;
}

export function formatIssuesForRepair(issues: PartIssue[]): string {
  return issues
    .filter((i) => i.severity === 'error' || i.severity === 'warn')
    .map((i, idx) => `${idx + 1}. [${i.severity.toUpperCase()}]${i.part ? ` (${i.part})` : ''} ${i.message}`)
    .join('\n');
}

export function formatIssuesForWarnings(issues: PartIssue[]): string[] | undefined {
  const actionable = issues
    .filter((i) => i.severity === 'error' || i.severity === 'warn')
    .map((i) => `${i.part ? `${i.part}: ` : ''}${i.message}`.slice(0, 300));
  return actionable.length > 0 ? actionable.slice(0, 32) : undefined;
}
