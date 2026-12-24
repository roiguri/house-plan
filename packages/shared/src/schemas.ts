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

export const WallFinishZoneSchema = z.object({
  id: z.string().min(1),
  side: z.enum(['left', 'right']),
  materialId: z.string().min(1),
  fromHeightMm: z.number().int().min(0).max(8000),
  toHeightMm: z.number().int().min(10).max(8000),
  startMm: z.number().int().min(0).optional(),
  endMm: z.number().int().min(10).optional(),
  roomId: z.string().min(1).optional(),
});
export type WallFinishZone = z.infer<typeof WallFinishZoneSchema>;

export const WallSchema = z.object({
  id: z.string().min(1),
  start: Point2DMmSchema,
  end: Point2DMmSchema,
  thicknessMm: PositiveIntMmSchema,
  heightMm: PositiveIntMmSchema,
  kind: WallKindSchema,
  locked: z.boolean().optional(),
  baseboardEnabled: z.boolean().optional(),
  materialLeftId: z.string().optional(),
  materialRightId: z.string().optional(),
  finishZones: z.array(WallFinishZoneSchema).optional(),
});
export type Wall = z.infer<typeof WallSchema>;

export const OpeningKindSchema = z.enum(['door', 'window', 'archway']);
export type OpeningKind = z.infer<typeof OpeningKindSchema>;

export const DoorStyleSchema = z.enum(['single', 'double', 'sliding']);
export type DoorStyle = z.infer<typeof DoorStyleSchema>;

export const DoorPanelStyleSchema = z.enum(['flush', 'framed', 'glass', 'louvered']);
export type DoorPanelStyle = z.infer<typeof DoorPanelStyleSchema>;

export const DoorHandleFinishSchema = z.enum(['nickel', 'black', 'brass']);
export type DoorHandleFinish = z.infer<typeof DoorHandleFinishSchema>;

export const DEFAULT_DOOR_FRAME_THICKNESS_MM = 45;
export const DEFAULT_WINDOW_FRAME_THICKNESS_MM = 45;
export const DoorFrameThicknessMmSchema = z.number().int().min(0).max(120);

export const WindowStyleSchema = z.enum(['fixed', 'sliding', 'casement', 'awning']);
export type WindowStyle = z.infer<typeof WindowStyleSchema>;

export const WindowMullionStyleSchema = z.enum(['none', 'center', 'grid']);
export type WindowMullionStyle = z.infer<typeof WindowMullionStyleSchema>;

export const WindowGlassTypeSchema = z.enum(['clear', 'frosted', 'tinted']);
export type WindowGlassType = z.infer<typeof WindowGlassTypeSchema>;

export const WindowCoveringTypeSchema = z.enum(['none', 'roller_shutter']);
export type WindowCoveringType = z.infer<typeof WindowCoveringTypeSchema>;

export const WindowMatchProposalSchema = z.object({
  windowStyle: WindowStyleSchema,
  windowPanelCount: z.number().int().min(1).max(4).default(2),
  windowMullionStyle: WindowMullionStyleSchema,
  windowGlassType: WindowGlassTypeSchema,
  frameColorHex: z.string().min(4).max(32),
  sillColorHex: z.string().min(4).max(32).optional(),
  frameThicknessMm: DoorFrameThicknessMmSchema.optional(),
  windowCoveringType: WindowCoveringTypeSchema.optional(),
  windowCoveringOpenPct: z.number().int().min(0).max(100).optional(),
  windowCoveringColorHex: z.string().min(4).max(32).optional(),
  reasoning: z.string().max(300).optional(),
  provider: z.enum(['gemini', 'mock']).default('gemini'),
});
export type WindowMatchProposal = z.infer<typeof WindowMatchProposalSchema>;

export const WindowPresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  windowStyle: WindowStyleSchema.default('sliding'),
  windowPanelCount: z.number().int().min(1).max(4).default(2),
  windowMullionStyle: WindowMullionStyleSchema.default('none'),
  windowGlassType: WindowGlassTypeSchema.default('clear'),
  frameColorHex: z.string().min(4).max(32).default('#4B4843'),
  sillColorHex: z.string().min(4).max(32).optional(),
  frameThicknessMm: DoorFrameThicknessMmSchema.optional(),
  windowCoveringType: WindowCoveringTypeSchema.optional(),
  windowCoveringOpenPct: z.number().int().min(0).max(100).optional(),
  windowCoveringColorHex: z.string().min(4).max(32).optional(),
  widthMm: PositiveIntMmSchema.optional(),
  heightMm: PositiveIntMmSchema.optional(),
  sillHeightMm: z.number().int().nonnegative().optional(),
  createdAt: z.string(),
});
export type WindowPreset = z.infer<typeof WindowPresetSchema>;

export const CreateWindowPresetInputSchema = WindowPresetSchema.omit({
  id: true,
  createdAt: true,
});
export type CreateWindowPresetInput = z.infer<typeof CreateWindowPresetInputSchema>;

export const DoorMatchProposalSchema = z.object({
  doorStyle: DoorStyleSchema,
  doorPanelStyle: DoorPanelStyleSchema,
  leafColorHex: z.string().min(4).max(32),
  frameColorHex: z.string().min(4).max(32),
  handleFinish: DoorHandleFinishSchema,
  widthMm: PositiveIntMmSchema.optional(),
  heightMm: PositiveIntMmSchema.optional(),
  reasoning: z.string().max(300).optional(),
  provider: z.enum(['gemini', 'mock']).default('gemini'),
});
export type DoorMatchProposal = z.infer<typeof DoorMatchProposalSchema>;

export const DoorPresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  doorStyle: DoorStyleSchema.default('single'),
  doorPanelStyle: DoorPanelStyleSchema.default('flush'),
  leafColorHex: z.string().min(4).max(32).default('#C7A27C'),
  frameColorHex: z.string().min(4).max(32).default('#9B7A58'),
  handleFinish: DoorHandleFinishSchema.default('nickel'),
  frameThicknessMm: DoorFrameThicknessMmSchema.optional(),
  widthMm: PositiveIntMmSchema.optional(),
  heightMm: PositiveIntMmSchema.optional(),
  createdAt: z.string(),
});
export type DoorPreset = z.infer<typeof DoorPresetSchema>;

export const CreateDoorPresetInputSchema = DoorPresetSchema.omit({
  id: true,
  createdAt: true,
});
export type CreateDoorPresetInput = z.infer<typeof CreateDoorPresetInputSchema>;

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
  doorStyle: DoorStyleSchema.optional(),
  doorPanelStyle: DoorPanelStyleSchema.optional(),
  handleFinish: DoorHandleFinishSchema.optional(),
  leafColorHex: z.string().min(4).max(32).optional(),
  frameColorHex: z.string().min(4).max(32).optional(),
  frameThicknessMm: DoorFrameThicknessMmSchema.optional(),
  windowStyle: WindowStyleSchema.optional(),
  windowPanelCount: z.number().int().min(1).max(4).optional(),
  windowMullionStyle: WindowMullionStyleSchema.optional(),
  windowGlassType: WindowGlassTypeSchema.optional(),
  sillColorHex: z.string().min(4).max(32).optional(),
  windowCoveringType: WindowCoveringTypeSchema.optional(),
  windowCoveringOpenPct: z.number().int().min(0).max(100).optional(),
  windowCoveringColorHex: z.string().min(4).max(32).optional(),
  isOpen: z.boolean().optional(),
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
  floorMaterialId: z.string().min(1).optional(),
  ceilingMaterialId: z.string().min(1).optional(),
  ceilingHeightMm: PositiveIntMmSchema.optional(),
  baseboardMaterialId: z.string().min(1).optional(),
  baseboardHeightMm: z.number().int().min(0).max(300).optional(),
});
export type RoomOverride = z.infer<typeof RoomOverrideSchema>;

export const MaterialCategorySchema = z.enum([
  'wood',
  'tile',
  'stone',
  'plaster',
  'paint',
  'fabric',
  'metal',
  'glass',
]);
export type MaterialCategory = z.infer<typeof MaterialCategorySchema>;

export const MaterialSourceSchema = z.enum(['procedural', 'cc0', 'custom_photo']);
export type MaterialSource = z.infer<typeof MaterialSourceSchema>;

export const MaterialPackSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  category: MaterialCategorySchema,
  source: MaterialSourceSchema,
  colorHex: z.string().min(4).max(32),
  accentHex: z.string().min(4).max(32).optional(),
  roughness: z.number().min(0).max(1).default(0.65),
  metalness: z.number().min(0).max(1).default(0.04),
  tileWidthMm: PositiveIntMmSchema.default(600),
  tileHeightMm: PositiveIntMmSchema.default(600),
  groutWidthMm: z.number().int().min(0).max(30).default(0),
  groutColorHex: z.string().min(4).max(32).default('#D8D3C9'),
  diffuseUrl: z.string().max(500).optional(),
  normalUrl: z.string().max(500).optional(),
  roughnessUrl: z.string().max(500).optional(),
  cc0AssetId: z.string().max(120).optional(),
  isBuiltIn: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MaterialPack = z.infer<typeof MaterialPackSchema>;

export const CreateMaterialPackInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: MaterialCategorySchema,
  source: MaterialSourceSchema.default('procedural'),
  colorHex: z.string().min(4).max(32).default('#E4DDD2'),
  accentHex: z.string().min(4).max(32).optional(),
  roughness: z.number().min(0).max(1).default(0.65),
  metalness: z.number().min(0).max(1).default(0.04),
  tileWidthMm: PositiveIntMmSchema.default(600),
  tileHeightMm: PositiveIntMmSchema.default(600),
  groutWidthMm: z.number().int().min(0).max(30).default(0),
  groutColorHex: z.string().min(4).max(32).default('#D8D3C9'),
  diffuseUrl: z.string().max(500).optional(),
  normalUrl: z.string().max(500).optional(),
  roughnessUrl: z.string().max(500).optional(),
  cc0AssetId: z.string().max(120).optional(),
});
export type CreateMaterialPackInput = z.infer<typeof CreateMaterialPackInputSchema>;

export const DroppedCeilingZoneSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  position: Point2DMmSchema,
  widthMm: PositiveIntMmSchema,
  depthMm: PositiveIntMmSchema,
  ceilingHeightMm: PositiveIntMmSchema,
  materialId: z.string().min(1).optional(),
  locked: z.boolean().optional(),
});
export type DroppedCeilingZone = z.infer<typeof DroppedCeilingZoneSchema>;

export const ColumnFinishZoneSchema = z.object({
  id: z.string().min(1),
  materialId: z.string().min(1),
  fromHeightMm: z.number().int().min(0).max(8000),
  toHeightMm: z.number().int().min(10).max(8000),
  roomId: z.string().min(1).optional(),
});
export type ColumnFinishZone = z.infer<typeof ColumnFinishZoneSchema>;

export const StructuralColumnSchema = z.object({
  id: z.string().min(1),
  position: Point2DMmSchema,
  widthMm: PositiveIntMmSchema,
  depthMm: PositiveIntMmSchema,
  heightMm: PositiveIntMmSchema,
  rotationDeg: z.number().finite().default(0),
  materialId: z.string().min(1).optional(),
  finishZones: z.array(ColumnFinishZoneSchema).optional(),
  label: z.string().max(60).optional(),
  baseboardEnabled: z.boolean().optional(),
  locked: z.boolean().optional(),
});
export type StructuralColumn = z.infer<typeof StructuralColumnSchema>;

export const LightFixtureKindSchema = z.enum([
  'recessed_spot',
  'pendant',
  'wall_sconce',
  'led_strip',
  'floor_lamp',
]);
export type LightFixtureKind = z.infer<typeof LightFixtureKindSchema>;

export const LightFixtureSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  kind: LightFixtureKindSchema,
  position: Point2DMmSchema,
  elevationMm: z.number().int().nonnegative(),
  lumens: z.number().int().min(50).max(15000).default(800),
  kelvin: z.number().int().min(1800).max(6500).default(3000),
  beamAngleDeg: z.number().min(15).max(180).default(75),
  enabled: z.boolean().default(true),
  haEntityId: z.string().trim().min(1).max(120).optional(),
  locked: z.boolean().optional(),
});
export type LightFixture = z.infer<typeof LightFixtureSchema>;

export const SunSettingsSchema = z.object({
  timeOfDayHours: z.number().min(5).max(21).default(14.5),
  intensity: z.number().min(0.1).max(3).default(1.35),
  environmentPreset: z
    .enum(['clear_daylight', 'golden_hour', 'soft_overcast', 'evening_interior'])
    .default('clear_daylight'),
  shadowsEnabled: z.boolean().default(true),
});
export type SunSettings = z.infer<typeof SunSettingsSchema>;

export const MepPointKindSchema = z.enum([
  'outlet',
  'switch',
  'ceiling_light',
  'ac_indoor',
  'ac_outdoor',
  'water_supply',
  'drain',
]);
export type MepPointKind = z.infer<typeof MepPointKindSchema>;

export const MepPointSchema = z.object({
  id: z.string().min(1),
  kind: MepPointKindSchema,
  label: z.string().trim().min(1).max(80),
  hostWallId: z.string().min(1).optional(),
  wallSide: z.enum(['left', 'right']).optional(),
  offsetAlongWallMm: z.number().int().nonnegative().optional(),
  position: Point2DMmSchema,
  elevationMm: z.number().int().nonnegative(),
  circuit: z.string().max(60).optional(),
  spec: z.string().max(120).optional(),
  haEntityId: z.string().trim().min(1).max(120).optional(),
  locked: z.boolean().optional(),
});
export type MepPoint = z.infer<typeof MepPointSchema>;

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
  droppedCeilings: z.array(DroppedCeilingZoneSchema).optional(),
  columns: z.array(StructuralColumnSchema).optional(),
  lights: z.array(LightFixtureSchema).optional(),
  mepPoints: z.array(MepPointSchema).optional(),
});
export type Floor = z.infer<typeof FloorSchema>;

export const CatalogCategorySchema = z.enum([
  'seating',
  'tables',
  'bedroom',
  'storage',
  'kitchen',
  'bathroom',
  'appliances',
  'electronics',
  'lighting',
  'decor',
  'plants',
  'fixtures',
]);
export type CatalogCategory = z.infer<typeof CatalogCategorySchema>;

export const ParametricRecipeSchema = z.enum([
  'sofa',
  'armchair',
  'bed',
  'dining_table',
  'coffee_table',
  'desk',
  'chair',
  'wardrobe',
  'bookshelf',
  'tv_console',
  'kitchen_base_cabinet',
  'kitchen_wall_cabinet',
  'kitchen_tall_cabinet',
  'kitchen_island',
  'fridge',
  'oven_range',
  'dishwasher',
  'washer_dryer',
  'toilet',
  'vanity_sink',
  'bathtub',
  'shower_enclosure',
  'lamp',
  'rug',
  'wall_art',
  'mirror',
  'plant',
  'sideboard',
  'generic_box',
]);
export type ParametricRecipe = z.infer<typeof ParametricRecipeSchema>;

export const CompoundPartShapeSchema = z.enum([
  'box',
  'rounded_box',
  'cylinder',
  'tapered_cylinder',
  'sphere',
  'dome',
  'lathe',
  'extrude',
  'tube',
]);
export type CompoundPartShape = z.infer<typeof CompoundPartShapeSchema>;

export const CompoundPartRoleSchema = z.enum([
  'primary',
  'accent',
  'metal',
  'glass',
  'photo_surface',
  'glow',
]);
export type CompoundPartRole = z.infer<typeof CompoundPartRoleSchema>;

export const CompoundLathePointSchema = z.object({
  r: z.number().min(0).max(0.6),
  y: z.number().min(0).max(1),
});

export const CompoundExtrudePointSchema = z.object({
  x: z.number().min(-0.6).max(0.6),
  y: z.number().min(-0.6).max(0.6),
});

export const CompoundTubePointSchema = z.object({
  x: z.number().min(-0.6).max(0.6),
  y: z.number().min(-0.6).max(0.6),
  z: z.number().min(-0.6).max(0.6),
});

export const CompoundPartHingeMotionSchema = z.object({
  type: z.literal('hinge'),
  axis: z.enum(['x', 'y', 'z']).default('y'),
  pivotXFrac: z.number().min(-0.6).max(0.6),
  pivotYFrac: z.number().min(0).max(1.1),
  pivotZFrac: z.number().min(-0.6).max(0.6),
  maxDeg: z.number().min(-180).max(180),
  group: z.string().max(40).optional(),
});

export const CompoundPartSlideMotionSchema = z.object({
  type: z.literal('slide'),
  dxMm: IntMmSchema.default(0),
  dyMm: IntMmSchema.default(0),
  dzMm: IntMmSchema.default(0),
  group: z.string().max(40).optional(),
});

export const CompoundPartScaleMotionSchema = z.object({
  type: z.literal('scale'),
  anchorXFrac: z.number().min(-0.6).max(0.6),
  anchorYFrac: z.number().min(0).max(1.1),
  anchorZFrac: z.number().min(-0.6).max(0.6),
  sx: z.number().min(0.05).max(3).default(1),
  sy: z.number().min(0.05).max(3).default(1),
  sz: z.number().min(0.05).max(3).default(1),
  group: z.string().max(40).optional(),
});

export const CompoundPartMotionSchema = z.discriminatedUnion('type', [
  CompoundPartHingeMotionSchema,
  CompoundPartSlideMotionSchema,
  CompoundPartScaleMotionSchema,
]);
export type CompoundPartMotion = z.infer<typeof CompoundPartMotionSchema>;

export const CompoundPartSchema = z.object({
  label: z.string().max(60).optional(),
  shape: CompoundPartShapeSchema,
  widthFrac: z.number().min(0.01).max(1.2),
  heightFrac: z.number().min(0.01).max(1.2),
  depthFrac: z.number().min(0.01).max(1.2),
  cxFrac: z.number().min(-0.6).max(0.6),
  cyFrac: z.number().min(0).max(1.1),
  czFrac: z.number().min(-0.6).max(0.6),
  rotXDeg: z.number().min(-180).max(180).optional(),
  rotYDeg: z.number().min(-180).max(180).optional(),
  rotZDeg: z.number().min(-180).max(180).optional(),
  bevelMm: z.number().int().min(0).max(80).optional(),
  /** For 'lathe': revolved 2D profile points (r: 0..0.6 of min(w,d), y: 0..1 of h) */
  profile: z.array(CompoundLathePointSchema).min(2).max(24).optional(),
  /** For 'extrude': 2D silhouette polygon in XY (-0.5..0.5), extruded along depthFrac */
  polygon: z.array(CompoundExtrudePointSchema).min(3).max(32).optional(),
  /** For 'tube': 3D spline control points (-0.5..0.5) swept with tubeRadiusFrac */
  path: z.array(CompoundTubePointSchema).min(2).max(20).optional(),
  tubeRadiusFrac: z.number().min(0.015).max(0.35).optional(),
  color: z.string().min(4).max(32),
  roughness: z.number().min(0).max(1).default(0.75),
  metalness: z.number().min(0).max(1).default(0.05),
  opacity: z.number().min(0.05).max(1).optional(),
  role: CompoundPartRoleSchema.optional(),
  motion: CompoundPartMotionSchema.optional(),
});
export type CompoundPart = z.infer<typeof CompoundPartSchema>;

export const RenderModeSchema = z.enum(['parametric', 'compound', 'photo_mapped', 'mesh_glb']);
export type RenderMode = z.infer<typeof RenderModeSchema>;

export const MeshScaleModeSchema = z.enum(['exact_box', 'lock_aspect']);
export type MeshScaleMode = z.infer<typeof MeshScaleModeSchema>;

export const ModelAssetConfigSchema = z.object({
  assetId: z.string().min(1),
  url: z.string().min(1),
  format: z.enum(['glb', 'obj']),
  originalFileName: z.string().min(1).max(200),
  frontYawDeg: z.number().finite().default(0),
  zUpFix: z.boolean().default(false),
  scaleMode: MeshScaleModeSchema.default('exact_box'),
  triangleCount: z.number().int().nonnegative().optional(),
  fileSizeBytes: z.number().int().nonnegative().optional(),
  provider: z.enum(['upload', 'fal', 'tripo', 'meshy', 'mock']).optional(),
});
export type ModelAssetConfig = z.infer<typeof ModelAssetConfigSchema>;

export const MountTypeSchema = z.enum(['floor', 'surface', 'wall', 'ceiling']);
export type MountType = z.infer<typeof MountTypeSchema>;

export const ItemOwnershipSchema = z.enum(['owned', 'to_buy']);
export type ItemOwnership = z.infer<typeof ItemOwnershipSchema>;

export const PlannedReplaceFateSchema = z.enum(['store', 'give_away', 'sell', 'discard']);
export type PlannedReplaceFate = z.infer<typeof PlannedReplaceFateSchema>;

export const PlannedReplaceSchema = z.object({
  itemId: z.string().min(1),
  fate: PlannedReplaceFateSchema.optional(),
});
export type PlannedReplace = z.infer<typeof PlannedReplaceSchema>;

export const PlannedMoveSchema = z.object({
  itemId: z.string().min(1),
  position: Point2DMmSchema,
  rotationDeg: z.number().finite(),
  elevationMm: z.number().int().nonnegative().optional(),
});
export type PlannedMove = z.infer<typeof PlannedMoveSchema>;

export const PlannedChangesSchema = z.object({
  replaces: z.array(PlannedReplaceSchema).max(8).optional(),
  moves: z.array(PlannedMoveSchema).max(8).optional(),
});
export type PlannedChanges = z.infer<typeof PlannedChangesSchema>;

export const CurrencyCodeSchema = z.enum(['EUR', 'USD', 'GBP', 'ILS']);
export type CurrencyCode = z.infer<typeof CurrencyCodeSchema>;

export const ClearanceZonesSchema = z.object({
  frontMm: z.number().int().nonnegative().optional(),
  backMm: z.number().int().nonnegative().optional(),
  leftMm: z.number().int().nonnegative().optional(),
  rightMm: z.number().int().nonnegative().optional(),
});
export type ClearanceZones = z.infer<typeof ClearanceZonesSchema>;

export const FaceTexturesSchema = z.object({
  front: z.string().max(500).optional(),
  back: z.string().max(500).optional(),
  left: z.string().max(500).optional(),
  right: z.string().max(500).optional(),
  top: z.string().max(500).optional(),
  bottom: z.string().max(500).optional(),
});
export type FaceTextures = z.infer<typeof FaceTexturesSchema>;

export const StackSurfaceRectSchema = z.object({
  cxMm: IntMmSchema,
  czMm: IntMmSchema,
  widthMm: PositiveIntMmSchema,
  depthMm: PositiveIntMmSchema,
});
export type StackSurfaceRect = z.infer<typeof StackSurfaceRectSchema>;

export const StackSurfaceSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().max(60).optional(),
  heightMm: z.number().int().nonnegative(),
  rect: StackSurfaceRectSchema,
});
export type StackSurface = z.infer<typeof StackSurfaceSchema>;

export const MAX_ACTIVE_ITEM_LIGHTS = 8;

export const ItemLightSchema = z.object({
  kind: z.enum(['point', 'spot']).default('point'),
  offsetMm: z.object({
    x: IntMmSchema,
    y: IntMmSchema,
    z: IntMmSchema,
  }),
  lumens: z.number().int().min(50).max(15000).default(400),
  kelvin: z.number().int().min(1800).max(6500).default(2700),
  beamAngleDeg: z.number().min(15).max(180).default(60),
  aimPitchDeg: z.number().min(-90).max(90).default(-90),
});
export type ItemLight = z.infer<typeof ItemLightSchema>;

function validateItemVerticalRules(
  d: {
    category?: CatalogCategory;
    widthMm?: number;
    depthMm?: number;
    heightMm?: number;
    hangBelowMm?: number;
    stackSurfaces?: StackSurface[];
    light?: ItemLight;
    compoundParts?: CompoundPart[];
    defaultOpenAmount?: number;
    mountType?: MountType;
  },
  ctx: z.RefinementCtx,
  options?: { enforceDefaultOpenMotion?: boolean },
): void {
  if (d.mountType === 'ceiling' && d.stackSurfaces && d.stackSurfaces.length > 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Ceiling-mounted items cannot declare stack surfaces',
      path: ['stackSurfaces'],
    });
  }
  if (
    d.hangBelowMm !== undefined &&
    d.heightMm !== undefined &&
    d.hangBelowMm >= d.heightMm
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'hangBelowMm must be less than heightMm',
      path: ['hangBelowMm'],
    });
  }
  if (d.stackSurfaces) {
    const seen = new Set<string>();
    d.stackSurfaces.forEach((s, idx) => {
      if (seen.has(s.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate stack surface id "${s.id}"`,
          path: ['stackSurfaces', idx, 'id'],
        });
      }
      seen.add(s.id);
      if (d.heightMm !== undefined && s.heightMm > d.heightMm) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Stack surface heightMm must be <= item heightMm',
          path: ['stackSurfaces', idx, 'heightMm'],
        });
      }
    });
  }
  if (d.light !== undefined) {
    if (d.category !== undefined && d.category !== 'lighting') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Only lighting items can emit light',
        path: ['light'],
      });
    }
    const { x, y, z: zOff } = d.light.offsetMm;
    const outX = d.widthMm !== undefined && Math.abs(x) > d.widthMm / 2;
    const outY = y < 0 || (d.heightMm !== undefined && y > d.heightMm);
    const outZ = d.depthMm !== undefined && Math.abs(zOff) > d.depthMm / 2;
    if (outX || outY || outZ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Light offsetMm must be within the item bounding box',
        path: ['light', 'offsetMm'],
      });
    }
  }
  if (d.compoundParts && d.category !== undefined && d.category !== 'lighting') {
    d.compoundParts.forEach((part, idx) => {
      if (part.role === 'glow') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Only lighting items can use glow parts',
          path: ['compoundParts', idx, 'role'],
        });
      }
    });
  }
  if (
    options?.enforceDefaultOpenMotion &&
    d.defaultOpenAmount !== undefined &&
    !(d.compoundParts?.some((p) => p.motion !== undefined))
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'defaultOpenAmount requires at least one compound part with motion',
      path: ['defaultOpenAmount'],
    });
  }
}

export const DimensionAxisSourceSchema = z.enum(['measured', 'spec', 'estimated']);
export type DimensionAxisSource = z.infer<typeof DimensionAxisSourceSchema>;

export const DimensionSourceSchema = z.object({
  widthMm: DimensionAxisSourceSchema.optional(),
  depthMm: DimensionAxisSourceSchema.optional(),
  heightMm: DimensionAxisSourceSchema.optional(),
});
export type DimensionSource = z.infer<typeof DimensionSourceSchema>;

export const SpecSourceUrlSchema = z
  .string()
  .trim()
  .url()
  .max(500)
  .refine((u) => u.startsWith('https://'), { message: 'Spec source URL must use https://' });

export const SpecSourcesSchema = z.array(SpecSourceUrlSchema).max(5);

export const KnownDimensionsSchema = z.object({
  widthMm: PositiveIntMmSchema.optional(),
  depthMm: PositiveIntMmSchema.optional(),
  heightMm: PositiveIntMmSchema.optional(),
});
export type KnownDimensions = z.infer<typeof KnownDimensionsSchema>;

export const CatalogItemSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().trim().min(1).max(120),
    category: CatalogCategorySchema,
    recipe: ParametricRecipeSchema,
    widthMm: PositiveIntMmSchema,
    depthMm: PositiveIntMmSchema,
    heightMm: PositiveIntMmSchema,
    dimensionSource: DimensionSourceSchema.optional(),
    specSources: SpecSourcesSchema.optional(),
    hangBelowMm: z.number().int().nonnegative().optional(),
    stackSurfaces: z.array(StackSurfaceSchema).max(24).optional(),
    light: ItemLightSchema.optional(),
    defaultOpenAmount: z.number().min(0).max(1).optional(),
    noCollision: z.boolean().optional(),
    mountType: MountTypeSchema,
    defaultElevationMm: z.number().int().nonnegative(),
    primaryColor: z.string().min(4).max(32),
    accentColor: z.string().min(4).max(32),
    materialSpec: z.string().max(240).optional(),
    priceCents: z.number().int().nonnegative().optional(),
    currency: CurrencyCodeSchema.default('EUR'),
    ownership: ItemOwnershipSchema.optional(),
    brand: z.string().max(120).optional(),
    store: z.string().max(120).optional(),
    productUrl: z.string().max(500).optional(),
    notes: z.string().max(1000).optional(),
    tags: z.array(z.string().min(1).max(40)).default([]),
    clearanceZones: ClearanceZonesSchema.default({}),
    renderMode: RenderModeSchema.optional(),
    compoundParts: z.array(CompoundPartSchema).max(48).optional(),
    photoTextureUrl: z.string().max(500).optional(),
    faceTextures: FaceTexturesSchema.optional(),
    sourcePhotoUrl: z.string().max(500).optional(),
    modelAsset: ModelAssetConfigSchema.optional(),
    pendingMeshJobId: z.string().min(1).optional(),
    isBuiltIn: z.boolean().default(false),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .superRefine((d, ctx) => validateItemVerticalRules(d, ctx, { enforceDefaultOpenMotion: true }));
export type CatalogItem = z.infer<typeof CatalogItemSchema>;

const CreateCatalogItemInputBaseSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: CatalogCategorySchema,
  recipe: ParametricRecipeSchema.default('generic_box'),
  widthMm: PositiveIntMmSchema,
  depthMm: PositiveIntMmSchema,
  heightMm: PositiveIntMmSchema,
  dimensionSource: DimensionSourceSchema.optional(),
  specSources: SpecSourcesSchema.optional(),
  hangBelowMm: z.number().int().nonnegative().optional(),
  stackSurfaces: z.array(StackSurfaceSchema).max(24).optional(),
  light: ItemLightSchema.optional(),
  defaultOpenAmount: z.number().min(0).max(1).optional(),
  noCollision: z.boolean().optional(),
  mountType: MountTypeSchema.default('floor'),
  defaultElevationMm: z.number().int().nonnegative().default(0),
  primaryColor: z.string().min(4).max(32).default('#E4DDD2'),
  accentColor: z.string().min(4).max(32).default('#C7A27C'),
  materialSpec: z.string().max(240).optional(),
  priceCents: z.number().int().nonnegative().optional(),
  currency: CurrencyCodeSchema.default('EUR'),
  ownership: ItemOwnershipSchema.optional(),
  brand: z.string().max(120).optional(),
  store: z.string().max(120).optional(),
  productUrl: z.string().max(500).optional(),
  notes: z.string().max(1000).optional(),
  tags: z.array(z.string().min(1).max(40)).default([]),
  clearanceZones: ClearanceZonesSchema.default({}),
  renderMode: RenderModeSchema.optional(),
  compoundParts: z.array(CompoundPartSchema).max(48).optional(),
  photoTextureUrl: z.string().max(500).optional(),
  faceTextures: FaceTexturesSchema.optional(),
  sourcePhotoUrl: z.string().max(500).optional(),
  modelAsset: ModelAssetConfigSchema.optional(),
  pendingMeshJobId: z.string().min(1).optional(),
});

export const CreateCatalogItemInputSchema = CreateCatalogItemInputBaseSchema.superRefine(
  (d, ctx) => validateItemVerticalRules(d, ctx, { enforceDefaultOpenMotion: true }),
);
export type CreateCatalogItemInput = z.infer<typeof CreateCatalogItemInputSchema>;

export const UpdateCatalogItemInputSchema = CreateCatalogItemInputBaseSchema.partial()
  .extend({
    light: ItemLightSchema.nullable().optional(),
    priceCents: z.number().int().nonnegative().nullable().optional(),
  })
  .superRefine((d, ctx) =>
    validateItemVerticalRules(
      { ...d, light: d.light ?? undefined },
      ctx,
    ),
  );
export type UpdateCatalogItemInput = z.infer<typeof UpdateCatalogItemInputSchema>;

export const PlacedItemSchema = z
  .object({
    id: z.string().min(1),
    floorId: z.string().min(1),
    catalogItemId: z.string().min(1),
    name: z.string().min(1),
    category: CatalogCategorySchema,
    recipe: ParametricRecipeSchema,
    position: Point2DMmSchema,
    elevationMm: z.number().int().nonnegative(),
    rotationDeg: z.number().finite(),
    widthMm: PositiveIntMmSchema,
    depthMm: PositiveIntMmSchema,
    heightMm: PositiveIntMmSchema,
    dimensionSource: DimensionSourceSchema.optional(),
    specSources: SpecSourcesSchema.optional(),
    hangBelowMm: z.number().int().nonnegative().optional(),
    stackSurfaces: z.array(StackSurfaceSchema).max(24).optional(),
    light: ItemLightSchema.optional(),
    lightOn: z.boolean().optional(),
    lightLumensOverride: z.number().int().min(50).max(15000).optional(),
    defaultOpenAmount: z.number().min(0).max(1).optional(),
    openAmount: z.number().min(0).max(1).optional(),
    noCollision: z.boolean().optional(),
    hostItemId: z.string().min(1).optional(),
    hostSurfaceId: z.string().min(1).max(40).optional(),
    mountType: MountTypeSchema,
    primaryColor: z.string(),
    accentColor: z.string(),
    materialSpec: z.string().optional(),
    priceCents: z.number().int().nonnegative().optional(),
    currency: CurrencyCodeSchema.default('EUR'),
    ownership: ItemOwnershipSchema.optional(),
    planGroup: z.string().trim().min(1).max(60).optional(),
    visibleOnPlan: z.boolean().optional(),
    plannedChanges: PlannedChangesSchema.optional(),
    brand: z.string().optional(),
    store: z.string().optional(),
    productUrl: z.string().optional(),
    notes: z.string().optional(),
    clearanceZones: ClearanceZonesSchema.default({}),
    renderMode: RenderModeSchema.optional(),
    compoundParts: z.array(CompoundPartSchema).max(48).optional(),
    photoTextureUrl: z.string().max(500).optional(),
    faceTextures: FaceTexturesSchema.optional(),
    sourcePhotoUrl: z.string().max(500).optional(),
    modelAsset: ModelAssetConfigSchema.optional(),
    pendingMeshJobId: z.string().min(1).optional(),
    haEntityId: z.string().trim().min(1).max(120).optional(),
    locked: z.boolean().optional(),
  })
  .superRefine(validateItemVerticalRules);
export type PlacedItem = z.infer<typeof PlacedItemSchema>;

export const PlannedItemSchema = z
  .object({
    id: z.string().min(1),
    catalogItemId: z.string().min(1),
    name: z.string().min(1),
    category: CatalogCategorySchema,
    recipe: ParametricRecipeSchema,
    widthMm: PositiveIntMmSchema,
    depthMm: PositiveIntMmSchema,
    heightMm: PositiveIntMmSchema,
    hangBelowMm: z.number().int().nonnegative().optional(),
    stackSurfaces: z.array(StackSurfaceSchema).max(24).optional(),
    light: ItemLightSchema.optional(),
    defaultOpenAmount: z.number().min(0).max(1).optional(),
    noCollision: z.boolean().optional(),
    mountType: MountTypeSchema,
    defaultElevationMm: z.number().int().nonnegative().default(0),
    primaryColor: z.string(),
    accentColor: z.string(),
    materialSpec: z.string().optional(),
    priceCents: z.number().int().nonnegative().optional(),
    currency: CurrencyCodeSchema.default('EUR'),
    planGroup: z.string().trim().min(1).max(60).optional(),
    brand: z.string().optional(),
    store: z.string().optional(),
    productUrl: z.string().optional(),
    notes: z.string().optional(),
    clearanceZones: ClearanceZonesSchema.default({}),
    renderMode: RenderModeSchema.optional(),
    compoundParts: z.array(CompoundPartSchema).max(48).optional(),
    photoTextureUrl: z.string().max(500).optional(),
    faceTextures: FaceTexturesSchema.optional(),
    sourcePhotoUrl: z.string().max(500).optional(),
    modelAsset: ModelAssetConfigSchema.optional(),
    pendingMeshJobId: z.string().min(1).optional(),
  })
  .superRefine(validateItemVerticalRules);
export type PlannedItem = z.infer<typeof PlannedItemSchema>;

export const LayoutVariantSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(300).optional(),
  items: z.array(PlacedItemSchema),
  plannedItems: z.array(PlannedItemSchema).optional(),
});
export type LayoutVariant = z.infer<typeof LayoutVariantSchema>;

export const DEFAULT_VARIANT_ID = 'variant-default';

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
  sunSettings: SunSettingsSchema.optional(),
  activeFloorId: z.string().min(1),
  floors: z.array(FloorSchema).min(1),
  activeVariantId: z.string().min(1).optional(),
  variants: z.array(LayoutVariantSchema).min(1).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Project = z.infer<typeof ProjectSchema>;

export function ensureProjectVariants(
  project: Project,
): Project & { activeVariantId: string; variants: LayoutVariant[] } {
  const variants =
    project.variants && project.variants.length > 0
      ? project.variants
      : [{ id: DEFAULT_VARIANT_ID, name: 'Option A: Primary', items: [] }];
  const hasActive =
    project.activeVariantId !== undefined &&
    variants.some((v) => v.id === project.activeVariantId);
  const activeVariantId = hasActive ? project.activeVariantId! : variants[0]!.id;
  return {
    ...project,
    variants,
    activeVariantId,
  };
}

export function getActiveVariant(project: Project): LayoutVariant {
  const normalized = ensureProjectVariants(project);
  return (
    normalized.variants.find((v) => v.id === normalized.activeVariantId) ??
    normalized.variants[0]!
  );
}

export function getCatalogItemOwnership(
  item: Pick<CatalogItem, 'ownership' | 'isBuiltIn'>,
): ItemOwnership {
  return item.ownership ?? (item.isBuiltIn ? 'to_buy' : 'owned');
}

export function getPlacedItemOwnership(item: Pick<PlacedItem, 'ownership'>): ItemOwnership {
  return item.ownership ?? 'owned';
}

export function getFloorPlacedItems(
  project: Project,
  floorId: string,
  options?: { includeHidden?: boolean },
): PlacedItem[] {
  const items = getActiveVariant(project).items.filter((item) => item.floorId === floorId);
  if (options?.includeHidden) {
    return items;
  }
  return items.filter((item) => item.visibleOnPlan !== false);
}

export interface VariantPlanEntry {
  kind: 'placed' | 'unplaced';
  id: string;
  catalogItemId: string;
  name: string;
  category: CatalogCategory;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  priceCents?: number;
  currency: CurrencyCode;
  planGroup?: string;
  brand?: string;
  store?: string;
  productUrl?: string;
  notes?: string;
  floorId?: string;
  visibleOnPlan: boolean;
  placedItem?: PlacedItem;
  plannedItem?: PlannedItem;
}

export function getVariantPlanToBuyEntries(variant: LayoutVariant): VariantPlanEntry[] {
  const placed: VariantPlanEntry[] = variant.items
    .filter((item) => getPlacedItemOwnership(item) === 'to_buy')
    .map((item) => ({
      kind: 'placed' as const,
      id: item.id,
      catalogItemId: item.catalogItemId,
      name: item.name,
      category: item.category,
      widthMm: item.widthMm,
      depthMm: item.depthMm,
      heightMm: item.heightMm,
      priceCents: item.priceCents,
      currency: item.currency ?? 'EUR',
      planGroup: item.planGroup,
      brand: item.brand,
      store: item.store,
      productUrl: item.productUrl,
      notes: item.notes,
      floorId: item.floorId,
      visibleOnPlan: item.visibleOnPlan !== false,
      placedItem: item,
    }));

  const unplaced: VariantPlanEntry[] = (variant.plannedItems ?? []).map((item) => ({
    kind: 'unplaced' as const,
    id: item.id,
    catalogItemId: item.catalogItemId,
    name: item.name,
    category: item.category,
    widthMm: item.widthMm,
    depthMm: item.depthMm,
    heightMm: item.heightMm,
    priceCents: item.priceCents,
    currency: item.currency ?? 'EUR',
    planGroup: item.planGroup,
    brand: item.brand,
    store: item.store,
    productUrl: item.productUrl,
    notes: item.notes,
    visibleOnPlan: false,
    plannedItem: item,
  }));

  return [...placed, ...unplaced];
}

export const ProjectPreviewWallSchema = z.object({
  x1: z.number().int(),
  z1: z.number().int(),
  x2: z.number().int(),
  z2: z.number().int(),
  thicknessMm: PositiveIntMmSchema,
});
export type ProjectPreviewWall = z.infer<typeof ProjectPreviewWallSchema>;

export const ProjectPreviewOpeningSchema = z.object({
  x1: z.number().int(),
  z1: z.number().int(),
  x2: z.number().int(),
  z2: z.number().int(),
  kind: OpeningKindSchema,
});
export type ProjectPreviewOpening = z.infer<typeof ProjectPreviewOpeningSchema>;

export const ProjectPreviewItemSchema = z.object({
  cx: z.number().int(),
  cz: z.number().int(),
  widthMm: PositiveIntMmSchema,
  depthMm: PositiveIntMmSchema,
  rotationDeg: z.number().finite(),
});
export type ProjectPreviewItem = z.infer<typeof ProjectPreviewItemSchema>;

export const ProjectPreviewSchema = z.object({
  minX: z.number().int(),
  minZ: z.number().int(),
  maxX: z.number().int(),
  maxZ: z.number().int(),
  floorName: z.string(),
  rooms: z.array(z.array(z.tuple([z.number().int(), z.number().int()]))),
  walls: z.array(ProjectPreviewWallSchema),
  openings: z.array(ProjectPreviewOpeningSchema),
  items: z.array(ProjectPreviewItemSchema),
});
export type ProjectPreview = z.infer<typeof ProjectPreviewSchema>;

export const ProjectSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  unitSystem: UnitSystemSchema,
  floorCount: z.number().int().positive(),
  totalAreaMm2: z.number().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
  preview: ProjectPreviewSchema.nullable().optional(),
  thumbnailUrl: z.string().nullable().optional(),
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
    activeVariantId: DEFAULT_VARIANT_ID,
    variants: [{ id: DEFAULT_VARIANT_ID, name: 'Option A: Primary', items: [] }],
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

// -----------------------------------------------------------------------------
// Phase 3: Photo-to-Furniture AI, Async Mesh Jobs, Auto-Trace & LAN Companion
// -----------------------------------------------------------------------------

export const AssetJobStatusSchema = z.enum([
  'queued',
  'cleaning',
  'generating_3d',
  'optimizing',
  'ready',
  'failed',
]);
export type AssetJobStatus = z.infer<typeof AssetJobStatusSchema>;

export const AssetJobSchema = z.object({
  id: z.string().min(1),
  kind: z.literal('image_to_3d'),
  status: AssetJobStatusSchema,
  provider: z.enum(['fal', 'tripo', 'meshy', 'mock']),
  catalogItemId: z.string().min(1).optional(),
  sourcePhotoUrl: z.string().min(1),
  promptHint: z.string().max(300).optional(),
  widthMm: PositiveIntMmSchema,
  depthMm: PositiveIntMmSchema,
  heightMm: PositiveIntMmSchema,
  primaryColor: z.string().min(4).max(32).default('#E4DDD2'),
  accentColor: z.string().min(4).max(32).default('#C7A27C'),
  resultModelAsset: ModelAssetConfigSchema.optional(),
  errorMessage: z.string().max(500).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AssetJob = z.infer<typeof AssetJobSchema>;

export const NormalizedPoint2DSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});
export type NormalizedPoint2D = z.infer<typeof NormalizedPoint2DSchema>;

export const NormalizedBBox2DSchema = z.object({
  xMin: z.number().min(0).max(1),
  yMin: z.number().min(0).max(1),
  xMax: z.number().min(0).max(1),
  yMax: z.number().min(0).max(1),
});
export type NormalizedBBox2D = z.infer<typeof NormalizedBBox2DSchema>;

export const NormalizedQuad2DSchema = z.tuple([
  NormalizedPoint2DSchema,
  NormalizedPoint2DSchema,
  NormalizedPoint2DSchema,
  NormalizedPoint2DSchema,
]);
export type NormalizedQuad2D = z.infer<typeof NormalizedQuad2DSchema>;

export const VisionItemProposalSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: CatalogCategorySchema,
  recommendedMode: RenderModeSchema,
  recipe: ParametricRecipeSchema,
  mountType: MountTypeSchema,
  widthMm: PositiveIntMmSchema,
  depthMm: PositiveIntMmSchema,
  heightMm: PositiveIntMmSchema,
  dimensionSource: DimensionSourceSchema.optional(),
  specSources: SpecSourcesSchema.optional(),
  defaultElevationMm: z.number().int().nonnegative().default(0),
  primaryColor: z.string().min(4).max(32),
  accentColor: z.string().min(4).max(32),
  materialSpec: z.string().max(240).optional(),
  priceCents: z.number().int().nonnegative().optional(),
  currency: CurrencyCodeSchema.default('EUR'),
  ownership: ItemOwnershipSchema.optional(),
  brand: z.string().max(120).optional(),
  store: z.string().max(120).optional(),
  productUrl: z.string().max(500).optional(),
  clearanceZones: ClearanceZonesSchema.default({}),
  compoundParts: z.array(CompoundPartSchema).max(48).default([]),
  photoTextureUrl: z.string().max(500).optional(),
  sourcePhotoUrl: z.string().max(500).optional(),
  bboxNorm: NormalizedBBox2DSchema.optional(),
  surfaceQuadNorm: NormalizedQuad2DSchema.optional(),
  isOccluded: z.boolean().default(false),
  occlusionNote: z.string().max(240).optional(),
  confidencePct: z.number().int().min(1).max(100),
  dimensionAnchorsFound: z.number().int().min(0).max(20).default(0),
  reasoning: z.string().max(400),
  warnings: z.array(z.string().max(300)).max(32).optional(),
  provider: z.enum(['gemini', 'mock']),
  extractedInMs: z.number().int().nonnegative(),
});
export type VisionItemProposal = z.infer<typeof VisionItemProposalSchema>;

export const EnhanceCatalogItemProposalSchema = z.object({
  name: z.string().trim().min(1).max(160),
  renderMode: z.enum(['parametric', 'compound']).default('compound'),
  recipe: ParametricRecipeSchema,
  widthMm: PositiveIntMmSchema,
  depthMm: PositiveIntMmSchema,
  heightMm: PositiveIntMmSchema,
  dimensionSource: DimensionSourceSchema.optional(),
  specSources: SpecSourcesSchema.optional(),
  brand: z.string().max(120).optional(),
  productUrl: z.string().max(500).optional(),
  primaryColor: z.string().min(4).max(32),
  accentColor: z.string().min(4).max(32),
  materialSpec: z.string().max(160).optional(),
  compoundParts: z.array(CompoundPartSchema).max(48).default([]),
  reasoning: z.string().max(400).optional(),
  warnings: z.array(z.string().max(300)).max(32).optional(),
  provider: z.enum(['gemini', 'mock']).default('gemini'),
});
export type EnhanceCatalogItemProposal = z.infer<typeof EnhanceCatalogItemProposalSchema>;

export const VisionSceneProposalSchema = z.object({
  items: z.array(VisionItemProposalSchema).min(1).max(8),
  primaryIndex: z.number().int().nonnegative().default(0),
  sceneSummary: z.string().max(400),
  provider: z.enum(['gemini', 'mock']),
  extractedInMs: z.number().int().nonnegative(),
});
export type VisionSceneProposal = z.infer<typeof VisionSceneProposalSchema>;

export const DetectedSceneItemSchema = z.object({
  label: z.string().trim().min(1).max(120),
  category: CatalogCategorySchema,
  recipe: ParametricRecipeSchema,
  recommendedMode: RenderModeSchema,
  mountType: MountTypeSchema,
  bboxNorm: NormalizedBBox2DSchema,
  surfaceQuadNorm: NormalizedQuad2DSchema.optional(),
  isOccluded: z.boolean().default(false),
  occlusionNote: z.string().max(240).optional(),
});
export type DetectedSceneItem = z.infer<typeof DetectedSceneItemSchema>;

export const SceneDetectionResultSchema = z.object({
  items: z.array(DetectedSceneItemSchema).min(1).max(12),
  primaryIndex: z.number().int().nonnegative().default(0),
  sceneSummary: z.string().max(400),
  provider: z.enum(['gemini', 'mock']),
  detectedInMs: z.number().int().nonnegative(),
});
export type SceneDetectionResult = z.infer<typeof SceneDetectionResultSchema>;

export const CleanExtractModeSchema = z.enum(['flat_texture', 'studio_cutout']);
export type CleanExtractMode = z.infer<typeof CleanExtractModeSchema>;

export const CleanExtractResultSchema = z.object({
  cleanedImageUrl: z.string().min(1),
  mode: CleanExtractModeSchema,
  provider: z.enum(['gemini', 'mock']),
  model: z.string().optional(),
  summary: z.string().max(300),
  extractedInMs: z.number().int().nonnegative(),
});
export type CleanExtractResult = z.infer<typeof CleanExtractResultSchema>;

export const AutoTraceWallSegmentSchema = z.object({
  startU: z.number().min(0).max(1),
  startV: z.number().min(0).max(1),
  endU: z.number().min(0).max(1),
  endV: z.number().min(0).max(1),
  kind: WallKindSchema.default('exterior'),
  thicknessMm: PositiveIntMmSchema.optional(),
  heightMm: PositiveIntMmSchema.optional(),
});
export type AutoTraceWallSegment = z.infer<typeof AutoTraceWallSegmentSchema>;

export const AutoTraceOpeningSchema = z.object({
  wallIndex: z.number().int().nonnegative(),
  kind: OpeningKindSchema,
  offsetFraction: z.number().min(0.05).max(0.95),
  widthMm: PositiveIntMmSchema.optional(),
});
export type AutoTraceOpening = z.infer<typeof AutoTraceOpeningSchema>;

export const AutoTraceRoomHintSchema = z.object({
  name: z.string().trim().min(1).max(60),
  centerU: z.number().min(0).max(1),
  centerV: z.number().min(0).max(1),
});
export type AutoTraceRoomHint = z.infer<typeof AutoTraceRoomHintSchema>;

export const AutoTraceWallsProposalSchema = z.object({
  walls: z.array(AutoTraceWallSegmentSchema).min(1).max(120),
  openings: z.array(AutoTraceOpeningSchema).max(120).default([]),
  roomHints: z.array(AutoTraceRoomHintSchema).max(40).default([]),
  confidencePct: z.number().int().min(1).max(100),
  summary: z.string().max(400),
  provider: z.enum(['gemini', 'mock']),
  extractedInMs: z.number().int().nonnegative(),
});
export type AutoTraceWallsProposal = z.infer<typeof AutoTraceWallsProposalSchema>;

export const MobileUploadKindSchema = z.enum([
  'furniture_photo',
  'blueprint_sketch',
  'material_photo',
]);
export type MobileUploadKind = z.infer<typeof MobileUploadKindSchema>;

export const MobileInboxItemSchema = z.object({
  id: z.string().min(1),
  kind: MobileUploadKindSchema,
  label: z.string().trim().min(1).max(120),
  photoUrl: z.string().min(1),
  originalFileName: z.string().min(1).max(200),
  priceCents: z.number().int().nonnegative().optional(),
  currency: CurrencyCodeSchema.default('EUR'),
  ownership: ItemOwnershipSchema.optional(),
  planGroup: z.string().trim().min(1).max(60).optional(),
  projectId: z.string().min(1).optional(),
  store: z.string().max(120).optional(),
  proposal: VisionItemProposalSchema.optional(),
  status: z.enum(['pending', 'imported', 'dismissed']).default('pending'),
  createdAt: z.string(),
});
export type MobileInboxItem = z.infer<typeof MobileInboxItemSchema>;

export const AiProvidersStatusSchema = z.object({
  geminiConfigured: z.boolean(),
  geminiModel: z.string(),
  geminiImageModel: z.string().optional(),
  imageTo3DProvider: z.enum(['fal', 'tripo', 'meshy', 'mock']),
  imageTo3DConfigured: z.boolean(),
  mockFallbackActive: z.boolean(),
});
export type AiProvidersStatus = z.infer<typeof AiProvidersStatusSchema>;

export const CompanionInfoSchema = z.object({
  port: z.number().int().positive(),
  host: z.string(),
  isLanExposed: z.boolean(),
  isWsl: z.boolean().optional(),
  wslDetectedNatIp: z.string().optional(),
  urls: z.array(z.string()),
  recommendedUrl: z.string(),
});
export type CompanionInfo = z.infer<typeof CompanionInfoSchema>;

export const CreateShareLinkInputSchema = z.object({
  label: z.string().trim().min(1).max(80).default('View-only link'),
  showPrices: z.boolean().default(false),
  allowVariantSwitch: z.boolean().default(true),
  expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
});
export type CreateShareLinkInput = z.infer<typeof CreateShareLinkInputSchema>;

export const ShareLinkSchema = z.object({
  token: z.string().min(1),
  projectId: z.string().min(1),
  label: z.string(),
  showPrices: z.boolean(),
  allowVariantSwitch: z.boolean(),
  createdAt: z.string(),
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
});
export type ShareLink = z.infer<typeof ShareLinkSchema>;

export const SharedProjectPayloadSchema = z.object({
  share: ShareLinkSchema,
  project: ProjectSchema,
  materials: z.array(MaterialPackSchema),
});
export type SharedProjectPayload = z.infer<typeof SharedProjectPayloadSchema>;
