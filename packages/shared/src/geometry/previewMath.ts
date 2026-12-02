import {
  getFloorPlacedItems,
  type Floor,
  type Project,
  type ProjectPreview,
  type ProjectPreviewItem,
  type ProjectPreviewOpening,
  type ProjectPreviewWall,
} from '../schemas.js';
import { detectRooms } from './roomSolver.js';

const MAX_PREVIEW_ITEMS = 64;

function pickPreviewFloor(project: Project): Floor | null {
  if (project.floors.length === 0) return null;
  const sorted = [...project.floors].sort((a, b) => a.levelIndex - b.levelIndex);

  const hasContent = (floor: Floor): boolean =>
    floor.walls.length > 0 || getFloorPlacedItems(project, floor.id).length > 0;

  // Prefer ground floor (levelIndex === 0) if it has content, else first floor with content.
  const ground = sorted.find((f) => f.levelIndex === 0 && hasContent(f));
  if (ground) return ground;

  const firstPopulated = sorted.find((f) => hasContent(f));
  return firstPopulated ?? null;
}

/**
 * Extracts a compact, integer-millimeter 2D floorplan summary suitable for
 * rendering crisp project card previews on the dashboard without loading the
 * full project payload.
 */
export function extractProjectPreview(project: Project): ProjectPreview | null {
  const floor = pickPreviewFloor(project);
  if (!floor) return null;

  const wallById = new Map(floor.walls.map((w) => [w.id, w]));

  const walls: ProjectPreviewWall[] = floor.walls.map((w) => ({
    x1: Math.round(w.start.x),
    z1: Math.round(w.start.z),
    x2: Math.round(w.end.x),
    z2: Math.round(w.end.z),
    thicknessMm: Math.max(1, Math.round(w.thicknessMm)),
  }));

  const openings: ProjectPreviewOpening[] = [];
  for (const op of floor.openings) {
    const wall = wallById.get(op.wallId);
    if (!wall) continue;
    const dx = wall.end.x - wall.start.x;
    const dz = wall.end.z - wall.start.z;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;

    const ux = dx / len;
    const uz = dz / len;
    const startOffset = Math.max(0, Math.min(len, op.offsetAlongWallMm));
    const endOffset = Math.max(startOffset, Math.min(len, op.offsetAlongWallMm + op.widthMm));

    openings.push({
      x1: Math.round(wall.start.x + ux * startOffset),
      z1: Math.round(wall.start.z + uz * startOffset),
      x2: Math.round(wall.start.x + ux * endOffset),
      z2: Math.round(wall.start.z + uz * endOffset),
      kind: op.kind,
    });
  }

  const detectedRooms = detectRooms(floor.walls, floor.roomOverrides);
  const rooms: Array<Array<[number, number]>> = detectedRooms
    .map((room) =>
      room.polygon.map<[number, number]>((pt) => [Math.round(pt.x), Math.round(pt.z)]),
    )
    .filter((poly) => poly.length >= 3);

  const floorItems = getFloorPlacedItems(project, floor.id)
    .filter((item) => item.mountType === 'floor')
    .sort((a, b) => b.widthMm * b.depthMm - a.widthMm * a.depthMm)
    .slice(0, MAX_PREVIEW_ITEMS);

  const items: ProjectPreviewItem[] = floorItems.map((item) => ({
    cx: Math.round(item.position.x),
    cz: Math.round(item.position.z),
    widthMm: Math.max(1, Math.round(item.widthMm)),
    depthMm: Math.max(1, Math.round(item.depthMm)),
    rotationDeg: item.rotationDeg,
  }));

  let minX = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  const include = (x: number, z: number): void => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  };

  for (const w of walls) {
    const pad = Math.ceil(w.thicknessMm / 2);
    include(w.x1 - pad, w.z1 - pad);
    include(w.x1 + pad, w.z1 + pad);
    include(w.x2 - pad, w.z2 - pad);
    include(w.x2 + pad, w.z2 + pad);
  }

  for (const item of items) {
    const halfSpan = Math.ceil(Math.hypot(item.widthMm, item.depthMm) / 2);
    include(item.cx - halfSpan, item.cz - halfSpan);
    include(item.cx + halfSpan, item.cz + halfSpan);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minZ)) {
    return null;
  }

  return {
    minX: Math.round(minX),
    minZ: Math.round(minZ),
    maxX: Math.round(maxX),
    maxZ: Math.round(maxZ),
    floorName: floor.name,
    rooms,
    walls,
    openings,
    items,
  };
}
