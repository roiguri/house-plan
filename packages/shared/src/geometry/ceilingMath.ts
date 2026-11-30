import type { Floor, PlacedItem, Point2DMm, Project } from '../schemas.js';
import { detectRooms, pointInPolygon, type DetectedRoom } from './roomSolver.js';

/**
 * Ceiling height (mm, relative to the floor's finished level) of a detected room:
 * the room override's `ceilingHeightMm` if set, else the floor's default ceiling height.
 */
export function roomCeilingHeightMm(floor: Pick<Floor, 'ceilingHeightMm' | 'roomOverrides'>, room: DetectedRoom): number {
  const ov = floor.roomOverrides.find((o) => o.id === room.id);
  return ov?.ceilingHeightMm ?? floor.ceilingHeightMm;
}

/**
 * Ceiling height (mm) at a plan point: the containing room's override height (else the floor
 * default), lowered by any dropped-ceiling / soffit zone covering the point (lowest wins).
 */
export function roomCeilingHeightAt(
  floor: Pick<Floor, 'ceilingHeightMm' | 'roomOverrides' | 'walls' | 'droppedCeilings'>,
  point: Point2DMm,
  rooms?: DetectedRoom[],
): number {
  const rs = rooms ?? detectRooms(floor.walls, floor.roomOverrides);
  let heightMm = floor.ceilingHeightMm;
  for (const room of rs) {
    if (pointInPolygon(point, room.polygon)) {
      heightMm = roomCeilingHeightMm(floor, room);
      break;
    }
  }
  for (const dc of floor.droppedCeilings ?? []) {
    if (
      Math.abs(point.x - dc.position.x) <= dc.widthMm / 2 &&
      Math.abs(point.z - dc.position.z) <= dc.depthMm / 2
    ) {
      heightMm = Math.min(heightMm, dc.ceilingHeightMm);
    }
  }
  return heightMm;
}

/** Returns a cached resolver (rooms detected once) for repeated ceiling-height lookups on a floor. */
export function createCeilingHeightResolver(
  floor: Pick<Floor, 'ceilingHeightMm' | 'roomOverrides' | 'walls' | 'droppedCeilings'>,
): (point: Point2DMm) => number {
  const rooms = detectRooms(floor.walls, floor.roomOverrides);
  return (point) => roomCeilingHeightAt(floor, point, rooms);
}

/** Ceiling-mounted items hang from the ceiling: elevation = ceiling height at position − item height. */
export function deriveCeilingItemElevationMm(
  ceilingHeightMm: number,
  item: Pick<PlacedItem, 'heightMm'>,
): number {
  return Math.max(0, Math.round(ceilingHeightMm - item.heightMm));
}

/**
 * Re-derives `elevationMm` of every ceiling-mounted placed item from the ceiling of the room it
 * hangs in. Returns the same project instance when nothing changes.
 */
export function syncCeilingItemElevations(project: Project): Project {
  const variants = project.variants ?? [];
  const hasCeilingItems = variants.some((v) => v.items.some((it) => it.mountType === 'ceiling'));
  if (!hasCeilingItems) return project;

  const resolvers = new Map<string, (pt: Point2DMm) => number>();
  const resolverFor = (floorId: string) => {
    let r = resolvers.get(floorId);
    if (!r) {
      const floor = project.floors.find((f) => f.id === floorId);
      if (!floor) return null;
      r = createCeilingHeightResolver(floor);
      resolvers.set(floorId, r);
    }
    return r;
  };

  let changed = false;
  const nextVariants = variants.map((v) => {
    let variantChanged = false;
    const items = v.items.map((it) => {
      if (it.mountType !== 'ceiling') return it;
      const resolve = resolverFor(it.floorId);
      if (!resolve) return it;
      const elev = deriveCeilingItemElevationMm(resolve(it.position), it);
      if (elev === it.elevationMm) return it;
      variantChanged = true;
      return { ...it, elevationMm: elev };
    });
    if (!variantChanged) return v;
    changed = true;
    return { ...v, items };
  });

  return changed ? { ...project, variants: nextVariants } : project;
}

/** Highest ceiling (mm) on a floor across the default and all room overrides. */
export function maxFloorCeilingHeightMm(floor: Pick<Floor, 'ceilingHeightMm' | 'roomOverrides'>): number {
  let max = floor.ceilingHeightMm;
  for (const ov of floor.roomOverrides) {
    if (ov.ceilingHeightMm && ov.ceilingHeightMm > max) max = ov.ceilingHeightMm;
  }
  return max;
}
