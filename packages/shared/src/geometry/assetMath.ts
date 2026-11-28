import type {
  AutoTraceWallsProposal,
  BlueprintUnderlay,
  MeshScaleMode,
  Opening,
  Point2DMm,
  RoomOverride,
  Wall,
} from '../schemas.js';
import { validateAndClampOpening, wallLengthMm } from './wallMath.js';

export interface Vec3Float {
  x: number;
  y: number;
  z: number;
}

export interface MeshBounds3D {
  min: Vec3Float;
  max: Vec3Float;
}

export interface NormalizedMeshTransform {
  scale: Vec3Float;
  offsetM: Vec3Float;
  rotatedBoundsM: MeshBounds3D;
  finalSizeMm: { widthMm: number; depthMm: number; heightMm: number };
  warnings: string[];
}

export function computeNormalizedMeshTransform(
  bounds: MeshBounds3D,
  targetMm: { widthMm: number; depthMm: number; heightMm: number },
  options: {
    frontYawDeg?: number;
    zUpFix?: boolean;
    scaleMode?: MeshScaleMode;
    triangleCount?: number;
    fileSizeBytes?: number;
  } = {},
): NormalizedMeshTransform {
  const zUpFix = Boolean(options.zUpFix);
  const frontYawDeg = options.frontYawDeg ?? 0;
  const scaleMode = options.scaleMode ?? 'exact_box';
  const yawRad = (frontYawDeg * Math.PI) / 180;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);

  const xs = [bounds.min.x, bounds.max.x];
  const ys = [bounds.min.y, bounds.max.y];
  const zs = [bounds.min.z, bounds.max.z];

  let rMinX = Infinity;
  let rMinY = Infinity;
  let rMinZ = Infinity;
  let rMaxX = -Infinity;
  let rMaxY = -Infinity;
  let rMaxZ = -Infinity;

  for (const rawX of xs) {
    for (const rawY of ys) {
      for (const rawZ of zs) {
        // Step 1: optional -90 deg around X to turn Z-up source models into Y-up
        const x1 = rawX;
        const y1 = zUpFix ? rawZ : rawY;
        const z1 = zUpFix ? -rawY : rawZ;

        // Step 2: Y rotation (Three.js Matrix4.makeRotationY(yawRad))
        const x2 = x1 * cosY + z1 * sinY;
        const y2 = y1;
        const z2 = -x1 * sinY + z1 * cosY;

        if (x2 < rMinX) rMinX = x2;
        if (x2 > rMaxX) rMaxX = x2;
        if (y2 < rMinY) rMinY = y2;
        if (y2 > rMaxY) rMaxY = y2;
        if (z2 < rMinZ) rMinZ = z2;
        if (z2 > rMaxZ) rMaxZ = z2;
      }
    }
  }

  const rawSpanX = Math.max(1e-5, rMaxX - rMinX);
  const rawSpanY = Math.max(1e-5, rMaxY - rMinY);
  const rawSpanZ = Math.max(1e-5, rMaxZ - rMinZ);

  const targetXM = Math.max(0.05, targetMm.widthMm * 0.001);
  const targetYM = Math.max(0.05, targetMm.heightMm * 0.001);
  const targetZM = Math.max(0.05, targetMm.depthMm * 0.001);

  let sx = targetXM / rawSpanX;
  let sy = targetYM / rawSpanY;
  let sz = targetZM / rawSpanZ;

  if (scaleMode === 'lock_aspect') {
    const uniform = Math.min(sx, sy, sz);
    sx = uniform;
    sy = uniform;
    sz = uniform;
  }

  const rotCenterX = (rMinX + rMaxX) * 0.5;
  const rotCenterZ = (rMinZ + rMaxZ) * 0.5;

  const offsetM: Vec3Float = {
    x: -rotCenterX * sx,
    y: -rMinY * sy,
    z: -rotCenterZ * sz,
  };

  const finalSizeMm = {
    widthMm: Math.max(1, Math.round(rawSpanX * sx * 1000)),
    heightMm: Math.max(1, Math.round(rawSpanY * sy * 1000)),
    depthMm: Math.max(1, Math.round(rawSpanZ * sz * 1000)),
  };

  const warnings: string[] = [];
  if (options.triangleCount !== undefined && options.triangleCount > 80_000) {
    warnings.push(
      `High polygon mesh (${Math.round(options.triangleCount / 1000)}K tris) may slow viewport & path tracing.`,
    );
  }
  if (options.fileSizeBytes !== undefined && options.fileSizeBytes > 10 * 1024 * 1024) {
    warnings.push(
      `Large asset file (${(options.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB); consider texture optimization.`,
    );
  }

  return {
    scale: { x: sx, y: sy, z: sz },
    offsetM,
    rotatedBoundsM: {
      min: { x: rMinX * sx + offsetM.x, y: 0, z: rMinZ * sz + offsetM.z },
      max: {
        x: rMaxX * sx + offsetM.x,
        y: rawSpanY * sy,
        z: rMaxZ * sz + offsetM.z,
      },
    },
    finalSizeMm,
    warnings,
  };
}

export interface AutoTraceFloorDraft {
  walls: Wall[];
  openings: Opening[];
  roomOverrides: RoomOverride[];
}

function blueprintUvToWorldMm(u: number, v: number, bp: BlueprintUnderlay): Point2DMm {
  const localXMm = (u - 0.5) * bp.imageWidthPx * bp.mmPerPixel;
  const localZMm = (v - 0.5) * bp.imageHeightPx * bp.mmPerPixel;
  const rad = (bp.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: Math.round(bp.offsetXMm + localXMm * cos - localZMm * sin),
    z: Math.round(bp.offsetZMm + localXMm * sin + localZMm * cos),
  };
}

function snapNearCardinalSegment(start: Point2DMm, end: Point2DMm, maxSlopeTan = 0.055): [Point2DMm, Point2DMm] {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const len = Math.hypot(dx, dz);
  if (len < 200) return [start, end];

  // Snap nearly horizontal or nearly vertical walls cleanly to orthogonal grid alignment
  if (Math.abs(dz) <= Math.abs(dx) * maxSlopeTan && Math.abs(dz) <= 120) {
    const midZ = Math.round((start.z + end.z) * 0.5);
    return [
      { x: start.x, z: midZ },
      { x: end.x, z: midZ },
    ];
  }
  if (Math.abs(dx) <= Math.abs(dz) * maxSlopeTan && Math.abs(dx) <= 120) {
    const midX = Math.round((start.x + end.x) * 0.5);
    return [
      { x: midX, z: start.z },
      { x: midX, z: end.z },
    ];
  }
  return [start, end];
}

export function convertAutoTraceToFloorDraft(
  proposal: AutoTraceWallsProposal,
  blueprint: BlueprintUnderlay,
  defaults: {
    idPrefix: string;
    wallHeightMm: number;
    exteriorThicknessMm: number;
    interiorThicknessMm: number;
  },
): AutoTraceFloorDraft {
  const rawSegments = proposal.walls.map((seg, originalIndex) => {
    const rawStart = blueprintUvToWorldMm(seg.startU, seg.startV, blueprint);
    const rawEnd = blueprintUvToWorldMm(seg.endU, seg.endV, blueprint);
    const [start, end] = snapNearCardinalSegment(rawStart, rawEnd);
    return { originalIndex, seg, start, end };
  });

  // Cluster endpoints within 120 mm so traced room loops seal watertight
  const anchors: Point2DMm[] = [];
  const resolveAnchor = (pt: Point2DMm): Point2DMm => {
    for (const existing of anchors) {
      if (Math.hypot(existing.x - pt.x, existing.z - pt.z) <= 120) {
        return { x: existing.x, z: existing.z };
      }
    }
    const copy = { x: pt.x, z: pt.z };
    anchors.push(copy);
    return copy;
  };

  const walls: Wall[] = [];
  const wallIndexMap = new Map<number, Wall>();

  rawSegments.forEach((entry, idx) => {
    const start = resolveAnchor(entry.start);
    const end = resolveAnchor(entry.end);
    if (wallLengthMm({ start, end }) < 200) return;

    const kind = entry.seg.kind;
    const defaultThick =
      kind === 'exterior'
        ? defaults.exteriorThicknessMm
        : kind === 'interior'
          ? defaults.interiorThicknessMm
          : Math.min(100, defaults.interiorThicknessMm);

    const wall: Wall = {
      id: `${defaults.idPrefix}-w-${idx + 1}`,
      start,
      end,
      thicknessMm: entry.seg.thicknessMm ?? defaultThick,
      heightMm: entry.seg.heightMm ?? defaults.wallHeightMm,
      kind,
    };
    walls.push(wall);
    wallIndexMap.set(entry.originalIndex, wall);
  });

  const openings: Opening[] = [];
  proposal.openings.forEach((op, idx) => {
    const targetWall = wallIndexMap.get(op.wallIndex);
    if (!targetWall) return;
    const wLen = wallLengthMm(targetWall);
    const widthMm =
      op.widthMm ??
      (op.kind === 'door' ? 900 : op.kind === 'window' ? 1400 : 1200);
    const heightMm =
      op.kind === 'door'
        ? Math.min(2100, Math.max(800, targetWall.heightMm - 100))
        : op.kind === 'window'
          ? Math.min(1300, Math.max(600, targetWall.heightMm - 1000))
          : Math.min(2200, Math.max(800, targetWall.heightMm - 100));
    const sillHeightMm = op.kind === 'window' ? 900 : 0;

    const rawCenterMm = wLen * op.offsetFraction;
    const candidate: Opening = {
      id: `${defaults.idPrefix}-o-${idx + 1}`,
      wallId: targetWall.id,
      kind: op.kind,
      offsetAlongWallMm: Math.max(0, Math.round(rawCenterMm - widthMm * 0.5)),
      widthMm,
      heightMm,
      sillHeightMm,
      hingeSide: 'left',
      swingDirection: 'inward',
      swingAngleDeg: op.kind === 'door' ? 90 : 0,
    };

    const siblingOpenings = openings.filter((o) => o.wallId === targetWall.id);
    const validated = validateAndClampOpening(candidate, targetWall, siblingOpenings);
    if (validated.valid) {
      openings.push(validated.opening);
    }
  });

  const roomOverrides: RoomOverride[] = proposal.roomHints.map((hint, idx) => ({
    id: `${defaults.idPrefix}-r-${idx + 1}`,
    name: hint.name,
    anchor: blueprintUvToWorldMm(hint.centerU, hint.centerV, blueprint),
  }));

  return { walls, openings, roomOverrides };
}
