import { pathToFileURL } from 'node:url';
import type Database from 'better-sqlite3';
import {
  createPlacedItemFromCatalog,
  detectRooms,
  extractProjectPreview,
  STARTER_CATALOG_ITEMS,
  type CatalogItem,
  type Floor,
  type LayoutVariant,
  type PlacedItem,
  type Project,
  type ProjectSummary,
} from '@house-plan/shared';
import { loadConfig } from '../config.js';
import { openDatabase } from '../db/database.js';
import { seedStarterCatalog } from '../routes/catalog.js';

function getStarterCatalogItem(id: string): CatalogItem {
  const found = STARTER_CATALOG_ITEMS.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Starter catalog item not found: ${id}`);
  }
  return found;
}

export const DEMO_PROJECT_ID = 'demo-two-story-residence';

export function buildDemoProject(nowIso: string = new Date().toISOString()): Project {
  const groundFloor: Floor = {
    id: 'demo-floor-0',
    name: 'Ground Floor',
    levelIndex: 0,
    ceilingHeightMm: 2700,
    slabThicknessMm: 200,
    blueprint: null,
    walls: [
      { id: 'gf-n', start: { x: -5000, z: -4000 }, end: { x: 5000, z: -4000 }, thicknessMm: 200, heightMm: 2700, kind: 'exterior' },
      { id: 'gf-e', start: { x: 5000, z: -4000 }, end: { x: 5000, z: 4000 }, thicknessMm: 200, heightMm: 2700, kind: 'exterior' },
      { id: 'gf-s', start: { x: 5000, z: 4000 }, end: { x: -5000, z: 4000 }, thicknessMm: 200, heightMm: 2700, kind: 'exterior' },
      { id: 'gf-w', start: { x: -5000, z: 4000 }, end: { x: -5000, z: -4000 }, thicknessMm: 200, heightMm: 2700, kind: 'exterior' },
      { id: 'gf-split-x', start: { x: 800, z: -4000 }, end: { x: 800, z: 4000 }, thicknessMm: 100, heightMm: 2700, kind: 'interior' },
      { id: 'gf-split-e1', start: { x: 800, z: 200 }, end: { x: 5000, z: 200 }, thicknessMm: 100, heightMm: 2700, kind: 'interior' },
      { id: 'gf-split-e2', start: { x: 2800, z: 200 }, end: { x: 2800, z: 4000 }, thicknessMm: 100, heightMm: 2700, kind: 'interior' },
    ],
    openings: [
      {
        id: 'gf-main-door',
        wallId: 'gf-s',
        kind: 'door',
        offsetAlongWallMm: 2750,
        widthMm: 900,
        heightMm: 2100,
        sillHeightMm: 0,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 90,
      },
      {
        id: 'gf-kitchen-arch',
        wallId: 'gf-split-x',
        kind: 'archway',
        offsetAlongWallMm: 1400,
        widthMm: 1400,
        heightMm: 2200,
        sillHeightMm: 0,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 0,
      },
      {
        id: 'gf-hall-door',
        wallId: 'gf-split-x',
        kind: 'door',
        offsetAlongWallMm: 5400,
        widthMm: 900,
        heightMm: 2100,
        sillHeightMm: 0,
        hingeSide: 'right',
        swingDirection: 'inward',
        swingAngleDeg: 90,
      },
      {
        id: 'gf-bath-door',
        wallId: 'gf-split-e2',
        kind: 'door',
        offsetAlongWallMm: 700,
        widthMm: 750,
        heightMm: 2100,
        sillHeightMm: 0,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 90,
      },
      {
        id: 'gf-living-win-w',
        wallId: 'gf-w',
        kind: 'window',
        offsetAlongWallMm: 2600,
        widthMm: 2400,
        heightMm: 1500,
        sillHeightMm: 850,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 0,
      },
      {
        id: 'gf-living-win-s',
        wallId: 'gf-s',
        kind: 'window',
        offsetAlongWallMm: 6500,
        widthMm: 1800,
        heightMm: 1500,
        sillHeightMm: 850,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 0,
      },
      {
        id: 'gf-kitchen-win-n',
        wallId: 'gf-n',
        kind: 'window',
        offsetAlongWallMm: 6800,
        widthMm: 1600,
        heightMm: 1200,
        sillHeightMm: 1050,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 0,
      },
    ],
    stairs: [
      {
        id: 'gf-stair-1',
        type: 'straight',
        position: { x: -100, z: -1800 },
        rotationDeg: 0,
        widthMm: 1000,
        runMm: 3800,
        riseMm: 2900,
        riserCount: 16,
        autoCutSlabAbove: true,
      },
    ],
    slabCutouts: [],
    roomOverrides: [
      { id: 'gf-room-living', name: 'Living & Dining', anchor: { x: -2400, z: 0 } },
      { id: 'gf-room-kitchen', name: 'Kitchen', anchor: { x: 2900, z: -1900 } },
      { id: 'gf-room-hall', name: 'Entry Hallway', anchor: { x: 1800, z: 2100 } },
      { id: 'gf-room-bath', name: 'Guest Bath', anchor: { x: 3900, z: 2100 } },
    ],
  };

  const secondFloor: Floor = {
    id: 'demo-floor-1',
    name: '2nd Floor',
    levelIndex: 1,
    ceilingHeightMm: 2700,
    slabThicknessMm: 200,
    blueprint: null,
    walls: [
      { id: 'sf-n', start: { x: -5000, z: -4000 }, end: { x: 5000, z: -4000 }, thicknessMm: 200, heightMm: 2700, kind: 'exterior' },
      { id: 'sf-e', start: { x: 5000, z: -4000 }, end: { x: 5000, z: 4000 }, thicknessMm: 200, heightMm: 2700, kind: 'exterior' },
      { id: 'sf-s', start: { x: 5000, z: 4000 }, end: { x: -5000, z: 4000 }, thicknessMm: 200, heightMm: 2700, kind: 'exterior' },
      { id: 'sf-w', start: { x: -5000, z: 4000 }, end: { x: -5000, z: -4000 }, thicknessMm: 200, heightMm: 2700, kind: 'exterior' },
      { id: 'sf-hall-w', start: { x: -1000, z: -4000 }, end: { x: -1000, z: 4000 }, thicknessMm: 100, heightMm: 2700, kind: 'interior' },
      { id: 'sf-hall-e', start: { x: 800, z: -4000 }, end: { x: 800, z: 4000 }, thicknessMm: 100, heightMm: 2700, kind: 'interior' },
      { id: 'sf-w-split', start: { x: -5000, z: 200 }, end: { x: -1000, z: 200 }, thicknessMm: 100, heightMm: 2700, kind: 'interior' },
      { id: 'sf-e-split', start: { x: 800, z: 0 }, end: { x: 5000, z: 0 }, thicknessMm: 100, heightMm: 2700, kind: 'interior' },
    ],
    openings: [
      {
        id: 'sf-master-door',
        wallId: 'sf-hall-w',
        kind: 'door',
        offsetAlongWallMm: 2600,
        widthMm: 800,
        heightMm: 2100,
        sillHeightMm: 0,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 90,
      },
      {
        id: 'sf-bed2-door',
        wallId: 'sf-hall-w',
        kind: 'door',
        offsetAlongWallMm: 4700,
        widthMm: 800,
        heightMm: 2100,
        sillHeightMm: 0,
        hingeSide: 'right',
        swingDirection: 'inward',
        swingAngleDeg: 90,
      },
      {
        id: 'sf-study-door',
        wallId: 'sf-hall-e',
        kind: 'door',
        offsetAlongWallMm: 2400,
        widthMm: 800,
        heightMm: 2100,
        sillHeightMm: 0,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 90,
      },
      {
        id: 'sf-bath-door',
        wallId: 'sf-hall-e',
        kind: 'door',
        offsetAlongWallMm: 4600,
        widthMm: 750,
        heightMm: 2100,
        sillHeightMm: 0,
        hingeSide: 'right',
        swingDirection: 'inward',
        swingAngleDeg: 90,
      },
      {
        id: 'sf-master-win',
        wallId: 'sf-w',
        kind: 'window',
        offsetAlongWallMm: 5200,
        widthMm: 1800,
        heightMm: 1400,
        sillHeightMm: 900,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 0,
      },
      {
        id: 'sf-bed2-win',
        wallId: 'sf-s',
        kind: 'window',
        offsetAlongWallMm: 7100,
        widthMm: 1500,
        heightMm: 1400,
        sillHeightMm: 900,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 0,
      },
      {
        id: 'sf-study-win',
        wallId: 'sf-e',
        kind: 'window',
        offsetAlongWallMm: 1200,
        widthMm: 1500,
        heightMm: 1400,
        sillHeightMm: 900,
        hingeSide: 'left',
        swingDirection: 'inward',
        swingAngleDeg: 0,
      },
    ],
    stairs: [],
    slabCutouts: [],
    roomOverrides: [
      { id: 'sf-room-master', name: 'Master Bedroom', anchor: { x: -3000, z: -1900 } },
      { id: 'sf-room-bed2', name: 'Bedroom 2', anchor: { x: -3000, z: 2100 } },
      { id: 'sf-room-hall', name: 'Upper Hallway', anchor: { x: -100, z: 2200 } },
      { id: 'sf-room-study', name: 'Study', anchor: { x: 2900, z: -2000 } },
      { id: 'sf-room-bath', name: 'Main Bath', anchor: { x: 2900, z: 2000 } },
    ],
  };

  const sharedBaseItems: PlacedItem[] = [
    // Ground Floor — Dining Area (NW)
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-oak-dining-table'), 'demo-gf-dining-table', groundFloor.id, { x: -2900, z: -2000 }, { rotationDeg: 0 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-dining-chair'), 'demo-gf-chair-1', groundFloor.id, { x: -3350, z: -2740 }, { rotationDeg: 0 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-dining-chair'), 'demo-gf-chair-2', groundFloor.id, { x: -2450, z: -2740 }, { rotationDeg: 0 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-dining-chair'), 'demo-gf-chair-3', groundFloor.id, { x: -3350, z: -1260 }, { rotationDeg: 180 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-dining-chair'), 'demo-gf-chair-4', groundFloor.id, { x: -2450, z: -1260 }, { rotationDeg: 180 }),
    // Ground Floor — Living Lounge (Media Console + Coffee Table + Stacked Table Lamp)
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-tv-console'), 'demo-gf-media-console', groundFloor.id, { x: -4675, z: 2200 }, { rotationDeg: 270 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-table-lamp'), 'demo-gf-lamp', groundFloor.id, { x: -4675, z: 1550 }, { elevationMm: 540, rotationDeg: 270 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-oak-coffee-table'), 'demo-gf-coffee-table', groundFloor.id, { x: -1900, z: 2000 }, { rotationDeg: 180 }),
    // Ground Floor — Kitchen (NE)
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-double-fridge'), 'demo-gf-fridge', groundFloor.id, { x: 4450, z: -3540 }, { rotationDeg: 0 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-kitchen-base-60'), 'demo-gf-base-1', groundFloor.id, { x: 3700, z: -3600 }, { rotationDeg: 0 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-oven-range'), 'demo-gf-oven', groundFloor.id, { x: 3100, z: -3600 }, { rotationDeg: 0 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-kitchen-base-60'), 'demo-gf-base-2', groundFloor.id, { x: 2500, z: -3600 }, { rotationDeg: 0 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-kitchen-wall-60'), 'demo-gf-wall-cab', groundFloor.id, { x: 3700, z: -3725 }, { elevationMm: 1450, rotationDeg: 0 }),
    // Ground Floor — Guest Bath (SE)
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-vanity-sink'), 'demo-gf-vanity', groundFloor.id, { x: 4500, z: 3660 }, { rotationDeg: 180 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-toilet'), 'demo-gf-toilet', groundFloor.id, { x: 4620, z: 2200 }, { rotationDeg: 90 }),
    // 2nd Floor — Master Bedroom, Bedroom 2, Study
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-king-bed'), 'demo-sf-bed', secondFloor.id, { x: -3850, z: -2050 }, { rotationDeg: 270 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-nightstand'), 'demo-sf-nightstand', secondFloor.id, { x: -4690, z: -3650 }, { rotationDeg: 270 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-wardrobe-180'), 'demo-sf-wardrobe', secondFloor.id, { x: -4000, z: 3600 }, { rotationDeg: 180 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-study-desk'), 'demo-sf-desk', secondFloor.id, { x: 4560, z: -2000 }, { rotationDeg: 90 }),
    createPlacedItemFromCatalog(getStarterCatalogItem('cat-dining-chair'), 'demo-sf-desk-chair', secondFloor.id, { x: 3820, z: -2000 }, { rotationDeg: 270 }),
  ];

  const variants: LayoutVariant[] = [
    {
      id: 'demo-var-a',
      name: 'Option A: L-Sofa',
      description: '3-seat Nordic sofa lounge with full dining set, kitchen run, and upper bedrooms.',
      items: [
        ...sharedBaseItems,
        createPlacedItemFromCatalog(getStarterCatalogItem('cat-nordic-sofa-3s'), 'demo-gf-sofa', groundFloor.id, { x: -1900, z: 3425 }, { rotationDeg: 180 }),
      ],
    },
    {
      id: 'demo-var-b',
      name: 'Option B: Two Armchairs',
      description: 'Open twin-armchair seating layout reducing lounge footprint and total budget.',
      items: [
        ...sharedBaseItems,
        createPlacedItemFromCatalog(getStarterCatalogItem('cat-entry-armchair'), 'demo-gf-armchair-1', groundFloor.id, { x: -2450, z: 3490 }, { rotationDeg: 180 }),
        createPlacedItemFromCatalog(getStarterCatalogItem('cat-entry-armchair'), 'demo-gf-armchair-2', groundFloor.id, { x: -1450, z: 3490 }, { rotationDeg: 180 }),
      ],
    },
  ];

  return {
    id: DEMO_PROJECT_ID,
    name: 'Demo — Two-Story Residence',
    description: 'Two-story aligned residential shell with open living/dining, kitchen, stairwell cutout, and upper bedrooms.',
    unitSystem: 'cm',
    defaultWallHeightMm: 2700,
    defaultInteriorWallThicknessMm: 100,
    defaultExteriorWallThicknessMm: 200,
    slabThicknessMm: 200,
    northAngleDeg: 0,
    activeFloorId: groundFloor.id,
    floors: [groundFloor, secondFloor],
    activeVariantId: 'demo-var-a',
    variants,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function computeProjectAreaMm2(project: Project): number {
  let total = 0;
  for (const floor of project.floors) {
    for (const room of detectRooms(floor.walls, floor.roomOverrides)) {
      total += room.areaMm2;
    }
  }
  return total;
}

export function upsertProjectRow(db: Database.Database, project: Project): ProjectSummary {
  const totalAreaMm2 = computeProjectAreaMm2(project);
  const floorCount = project.floors.length;
  const preview = extractProjectPreview(project);
  const previewJson = JSON.stringify(preview);

  db.prepare(`
    INSERT INTO projects (id, name, description, unit_system, floor_count, total_area_mm2, preview_json, data_json, created_at, updated_at)
    VALUES (@id, @name, @description, @unitSystem, @floorCount, @totalAreaMm2, @previewJson, @dataJson, @createdAt, @updatedAt)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      unit_system = excluded.unit_system,
      floor_count = excluded.floor_count,
      total_area_mm2 = excluded.total_area_mm2,
      preview_json = excluded.preview_json,
      data_json = excluded.data_json,
      updated_at = excluded.updated_at
  `).run({
    id: project.id,
    name: project.name,
    description: project.description,
    unitSystem: project.unitSystem,
    floorCount,
    totalAreaMm2,
    previewJson,
    dataJson: JSON.stringify(project),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  });

  const thumbRow = db
    .prepare('SELECT thumbnail_url FROM projects WHERE id = ?')
    .get(project.id) as { thumbnail_url: string | null } | undefined;

  return {
    id: project.id,
    name: project.name,
    description: project.description,
    unitSystem: project.unitSystem,
    floorCount,
    totalAreaMm2,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    preview,
    thumbnailUrl: thumbRow?.thumbnail_url ?? null,
  };
}

export function seedDemoProject(db: Database.Database): ProjectSummary {
  seedStarterCatalog(db);
  const demo = buildDemoProject();
  return upsertProjectRow(db, demo);
}

const isCliEntry =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCliEntry) {
  const config = loadConfig();
  const db = openDatabase(config.dbPath);
  const summary = seedDemoProject(db);
  db.close();
  console.log(
    `Seeded "${summary.name}" (${summary.floorCount} floors, ${(summary.totalAreaMm2 / 1_000_000).toFixed(1)} m²) into ${config.dbPath}`,
  );
}
