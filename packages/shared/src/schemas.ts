import { z } from 'zod';

export const IntMmSchema = z.number().int().finite();
export const PositiveIntMmSchema = z.number().int().positive().finite();

export const UnitSystemSchema = z.enum(['cm', 'm', 'mm', 'imperial']);

export const Point2DMmSchema = z.object({
  x: IntMmSchema,
  z: IntMmSchema,
});
export type Point2DMm = z.infer<typeof Point2DMmSchema>;

export const BlueprintUnderlaySchema = z.object({
  assetId: z.string().min(1),
  url: z.string().min(1),
  originalFileName: z.string().min(1),
  imageWidthPx: z.number().int().positive(),
  imageHeightPx: z.number().int().positive(),
  mmPerPixel: z.number().positive().finite(),
  offsetXMm: IntMmSchema,
  offsetZMm: IntMmSchema,
  rotationDeg: z.number().finite(),
  opacity: z.number().min(0).max(1),
  visible: z.boolean(),
  locked: z.boolean(),
});
export type BlueprintUnderlay = z.infer<typeof BlueprintUnderlaySchema>;

export const WallKindSchema = z.enum(['exterior', 'interior', 'partition']);
export type WallKind = z.infer<typeof WallKindSchema>;

export const WallSchema = z.object({
  id: z.string().min(1),
  start: Point2DMmSchema,
  end: Point2DMmSchema,
  thicknessMm: PositiveIntMmSchema,
  heightMm: PositiveIntMmSchema,
  kind: WallKindSchema,
  locked: z.boolean().optional(),
  materialLeftId: z.string().optional(),
  materialRightId: z.string().optional(),
});
export type Wall = z.infer<typeof WallSchema>;

export const OpeningKindSchema = z.enum(['door', 'window', 'archway']);
export type OpeningKind = z.infer<typeof OpeningKindSchema>;

export const OpeningSchema = z.object({
  id: z.string().min(1),
  wallId: z.string().min(1),
  kind: OpeningKindSchema,
  offsetAlongWallMm: z.number().int().nonnegative(),
  widthMm: PositiveIntMmSchema,
  heightMm: PositiveIntMmSchema,
  sillHeightMm: z.number().int().nonnegative(),
  hingeSide: z.enum(['left', 'right']),
  swingDirection: z.enum(['inward', 'outward']),
  swingAngleDeg: z.number().min(0).max(180),
  locked: z.boolean().optional(),
});
export type Opening = z.infer<typeof OpeningSchema>;

export const StairSchema = z.object({
  id: z.string().min(1),
  type: z.literal('straight'),
  position: Point2DMmSchema,
  rotationDeg: z.number().finite(),
  widthMm: PositiveIntMmSchema,
  runMm: PositiveIntMmSchema,
  riseMm: PositiveIntMmSchema,
  riserCount: z.number().int().min(2).max(60),
  autoCutSlabAbove: z.boolean(),
  locked: z.boolean().optional(),
});
export type Stair = z.infer<typeof StairSchema>;

export const SlabCutoutSchema = z.object({
  id: z.string().min(1),
  position: Point2DMmSchema,
  widthMm: PositiveIntMmSchema,
  depthMm: PositiveIntMmSchema,
  rotationDeg: z.number().finite(),
  label: z.string().optional(),
  locked: z.boolean().optional(),
});
export type SlabCutout = z.infer<typeof SlabCutoutSchema>;

export const RoomOverrideSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  anchor: Point2DMmSchema,
});
export type RoomOverride = z.infer<typeof RoomOverrideSchema>;

export const FloorSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  levelIndex: z.number().int(),
  ceilingHeightMm: PositiveIntMmSchema,
  slabThicknessMm: PositiveIntMmSchema,
  blueprint: BlueprintUnderlaySchema.nullable(),
  walls: z.array(WallSchema),
  openings: z.array(OpeningSchema),
  stairs: z.array(StairSchema),
  slabCutouts: z.array(SlabCutoutSchema),
  roomOverrides: z.array(RoomOverrideSchema),
});
export type Floor = z.infer<typeof FloorSchema>;

export const ProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  unitSystem: UnitSystemSchema,
  defaultWallHeightMm: PositiveIntMmSchema,
  defaultInteriorWallThicknessMm: PositiveIntMmSchema,
  defaultExteriorWallThicknessMm: PositiveIntMmSchema,
  slabThicknessMm: PositiveIntMmSchema,
  northAngleDeg: z.number().finite(),
  activeFloorId: z.string().min(1),
  floors: z.array(FloorSchema).min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const ProjectSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  unitSystem: UnitSystemSchema,
  floorCount: z.number().int().positive(),
  totalAreaMm2: z.number().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>;

export const CreateProjectInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional(),
  unitSystem: UnitSystemSchema.optional(),
  defaultWallHeightMm: PositiveIntMmSchema.optional(),
  defaultInteriorWallThicknessMm: PositiveIntMmSchema.optional(),
  defaultExteriorWallThicknessMm: PositiveIntMmSchema.optional(),
  slabThicknessMm: PositiveIntMmSchema.optional(),
  floorCount: z.number().int().min(1).max(6).optional(),
  starterRoom: z
    .object({
      widthMm: PositiveIntMmSchema.min(1000).max(100_000),
      depthMm: PositiveIntMmSchema.min(1000).max(100_000),
    })
    .optional(),
});
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;

export interface FloorDefaults {
  ceilingHeightMm: number;
  slabThicknessMm: number;
}

export function createDefaultFloor(
  id: string,
  levelIndex: number,
  name: string,
  defaults: FloorDefaults = { ceilingHeightMm: 2700, slabThicknessMm: 200 },
): Floor {
  return {
    id,
    name,
    levelIndex,
    ceilingHeightMm: defaults.ceilingHeightMm,
    slabThicknessMm: defaults.slabThicknessMm,
    blueprint: null,
    walls: [],
    openings: [],
    stairs: [],
    slabCutouts: [],
    roomOverrides: [],
  };
}

export function createRectangleWalls(
  prefix: string,
  widthMm: number,
  depthMm: number,
  thicknessMm: number,
  heightMm: number,
  kind: WallKind = 'exterior',
): Wall[] {
  const halfW = Math.round(widthMm / 2);
  const halfD = Math.round(depthMm / 2);
  const tl: Point2DMm = { x: -halfW, z: -halfD };
  const tr: Point2DMm = { x: halfW, z: -halfD };
  const br: Point2DMm = { x: halfW, z: halfD };
  const bl: Point2DMm = { x: -halfW, z: halfD };

  return [
    { id: `${prefix}-n`, start: tl, end: tr, thicknessMm, heightMm, kind },
    { id: `${prefix}-e`, start: tr, end: br, thicknessMm, heightMm, kind },
    { id: `${prefix}-s`, start: br, end: bl, thicknessMm, heightMm, kind },
    { id: `${prefix}-w`, start: bl, end: tl, thicknessMm, heightMm, kind },
  ];
}

export function formatFloorName(levelIndex: number): string {
  if (levelIndex === 0) return 'Ground Floor';
  if (levelIndex === 1) return '2nd Floor';
  if (levelIndex === 2) return '3rd Floor';
  if (levelIndex > 2) return `${levelIndex + 1}th Floor`;
  if (levelIndex === -1) return 'Basement';
  return `Basement ${Math.abs(levelIndex)}`;
}

export function createDefaultProject(
  id: string,
  input: CreateProjectInput,
  nowIso: string = new Date().toISOString(),
): Project {
  const unitSystem = input.unitSystem ?? 'cm';
  const defaultWallHeightMm = input.defaultWallHeightMm ?? 2700;
  const defaultInteriorWallThicknessMm = input.defaultInteriorWallThicknessMm ?? 100;
  const defaultExteriorWallThicknessMm = input.defaultExteriorWallThicknessMm ?? 200;
  const slabThicknessMm = input.slabThicknessMm ?? 200;
  const floorCount = input.floorCount ?? 1;

  const floors: Floor[] = [];
  for (let i = 0; i < floorCount; i++) {
    const floorId = `${id}-floor-${i}`;
    const floor = createDefaultFloor(floorId, i, formatFloorName(i), {
      ceilingHeightMm: defaultWallHeightMm,
      slabThicknessMm,
    });
    if (input.starterRoom) {
      floor.walls = createRectangleWalls(
        `${floorId}-wall`,
        input.starterRoom.widthMm,
        input.starterRoom.depthMm,
        defaultExteriorWallThicknessMm,
        defaultWallHeightMm,
        'exterior',
      );
      if (i === 0) {
        floor.roomOverrides.push({
          id: `${floorId}-room-1`,
          name: 'Main Room',
          anchor: { x: 0, z: 0 },
        });
      }
    }
    floors.push(floor);
  }

  return {
    id,
    name: input.name,
    description: input.description ?? '',
    unitSystem,
    defaultWallHeightMm,
    defaultInteriorWallThicknessMm,
    defaultExteriorWallThicknessMm,
    slabThicknessMm,
    northAngleDeg: 0,
    activeFloorId: floors[0]!.id,
    floors,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Computes each floor's base Y elevation in exact integer millimeters.
 * Floor levelIndex=0 sits at 0 mm; positive floors stack on prevCeiling + prevSlab;
 * negative basement levels stack downward from 0 mm.
 */
export function computeFloorElevationsMm(floors: Floor[]): Map<string, number> {
  const sorted = [...floors].sort((a, b) => a.levelIndex - b.levelIndex);
  const result = new Map<string, number>();
  if (sorted.length === 0) return result;

  // Find anchor index (levelIndex === 0, or first >= 0, or last)
  let anchorIdx = sorted.findIndex((f) => f.levelIndex === 0);
  if (anchorIdx === -1) {
    anchorIdx = sorted.findIndex((f) => f.levelIndex > 0);
  }
  if (anchorIdx === -1) {
    anchorIdx = sorted.length - 1;
  }

  const anchorFloor = sorted[anchorIdx]!;
  result.set(anchorFloor.id, 0);

  for (let i = anchorIdx + 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const curr = sorted[i]!;
    const prevElev = result.get(prev.id) ?? 0;
    result.set(curr.id, prevElev + prev.ceilingHeightMm + prev.slabThicknessMm);
  }

  for (let i = anchorIdx - 1; i >= 0; i--) {
    const above = sorted[i + 1]!;
    const curr = sorted[i]!;
    const aboveElev = result.get(above.id) ?? 0;
    result.set(curr.id, aboveElev - curr.ceilingHeightMm - curr.slabThicknessMm);
  }

  return result;
}
