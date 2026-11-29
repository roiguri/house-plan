import { describe, expect, it } from 'vitest';
import { createDefaultFloor, type PlacedItem, type Wall } from '../schemas.js';
import {
  detectRooms,
  filterFloorToRoom,
  findRoomWallAndColumnTargets,
  getEffectiveSlabCutouts,
  getRoomWallIds,
  isPlacedItemInRoom,
} from '../geometry/roomSolver.js';

function makeWall(id: string, x1: number, z1: number, x2: number, z2: number): Wall {
  return {
    id,
    start: { x: x1, z: z1 },
    end: { x: x2, z: z2 },
    thicknessMm: 200,
    heightMm: 2700,
    kind: 'exterior',
  };
}

describe('roomSolver', () => {
  it('detects a single rectangular room with exact area & perimeter', () => {
    const walls = [
      makeWall('w1', 0, 0, 4000, 0),
      makeWall('w2', 4000, 0, 4000, 5000),
      makeWall('w3', 4000, 5000, 0, 5000),
      makeWall('w4', 0, 5000, 0, 0),
    ];
    const rooms = detectRooms(walls);
    expect(rooms).toHaveLength(1);
    expect(rooms[0]!.areaMm2).toBe(20_000_000); // 20.0 m²
    expect(rooms[0]!.perimeterMm).toBe(18_000);
    expect(rooms[0]!.centroid).toEqual({ x: 2000, z: 2500 });
  });

  it('splits a rectangle with an interior partition T-junction into 2 distinct rooms', () => {
    const walls = [
      makeWall('n', 0, 0, 8000, 0),
      makeWall('e', 8000, 0, 8000, 5000),
      makeWall('s', 8000, 5000, 0, 5000),
      makeWall('w', 0, 5000, 0, 0),
      makeWall('mid', 5000, 0, 5000, 5000),
    ];
    const rooms = detectRooms(walls, [
      { id: 'r-living', name: 'Living Room', anchor: { x: 2500, z: 2500 } },
      { id: 'r-kitchen', name: 'Kitchen', anchor: { x: 6500, z: 2500 } },
    ]);
    expect(rooms).toHaveLength(2);
    const living = rooms.find((r) => r.name === 'Living Room');
    const kitchen = rooms.find((r) => r.name === 'Kitchen');
    expect(living?.areaMm2).toBe(25_000_000); // 5m x 5m = 25 m²
    expect(kitchen?.areaMm2).toBe(15_000_000); // 3m x 5m = 15 m²
  });

  it('computes an L-shaped room polygon accurately', () => {
    const walls = [
      makeWall('1', 0, 0, 6000, 0),
      makeWall('2', 6000, 0, 6000, 2000),
      makeWall('3', 6000, 2000, 3000, 2000),
      makeWall('4', 3000, 2000, 3000, 5000),
      makeWall('5', 3000, 5000, 0, 5000),
      makeWall('6', 0, 5000, 0, 0),
    ];
    const rooms = detectRooms(walls);
    expect(rooms).toHaveLength(1);
    // 6x2 + 3x3 = 12 + 9 = 21 m²
    expect(rooms[0]!.areaMm2).toBe(21_000_000);
  });

  it('ignores unclosed dead-end walls and returns 0 rooms', () => {
    const walls = [makeWall('1', 0, 0, 4000, 0), makeWall('2', 4000, 0, 4000, 3000)];
    expect(detectRooms(walls)).toHaveLength(0);
  });

  it('projects auto stairwell slab cutouts onto the floor above', () => {
    const ground = createDefaultFloor('f0', 0, 'Ground Floor');
    ground.stairs.push({
      id: 'st1',
      type: 'straight',
      position: { x: 1000, z: 1000 },
      rotationDeg: 90,
      widthMm: 1000,
      runMm: 3800,
      riseMm: 2900,
      riserCount: 16,
      autoCutSlabAbove: true,
    });
    const second = createDefaultFloor('f1', 1, '2nd Floor');
    const cutouts = getEffectiveSlabCutouts(second, ground);
    expect(cutouts).toHaveLength(1);
    expect(cutouts[0]!.widthMm).toBe(1000);
    expect(cutouts[0]!.depthMm).toBe(3800);
    expect(cutouts[0]!.label).toBe('Stairwell');
  });

  it('isolates walls, openings, and placed items strictly to a focused room', () => {
    const floor = createDefaultFloor('f0', 0, 'Ground Floor');
    // Two adjacent rooms: Left [0..4000, 0..3000], Right [4000..8000, 0..3000]
    floor.walls = [
      makeWall('top', 0, 0, 8000, 0),
      makeWall('right', 8000, 0, 8000, 3000),
      makeWall('bottom', 8000, 3000, 0, 3000),
      makeWall('left', 0, 3000, 0, 0),
      makeWall('divider', 4000, 0, 4000, 3000),
    ];
    const rooms = detectRooms(floor.walls);
    expect(rooms).toHaveLength(2);
    const leftRoom = rooms.find((r) => r.centroid.x < 4000)!;

    const wallIds = getRoomWallIds(leftRoom, floor.walls);
    expect(wallIds.has('left')).toBe(true);
    expect(wallIds.has('divider')).toBe(true);
    expect(wallIds.has('top')).toBe(true);
    expect(wallIds.has('bottom')).toBe(true);
    expect(wallIds.has('right')).toBe(false);

    const filtered = filterFloorToRoom(floor, leftRoom);
    expect(filtered.walls.map((w) => w.id)).not.toContain('right');

    const baseItem: Omit<PlacedItem, 'id' | 'position'> = {
      floorId: 'f0',
      catalogItemId: 'cat-1',
      name: 'Upper Cabinet',
      category: 'kitchen',
      recipe: 'kitchen_wall_cabinet',
      elevationMm: 1450,
      rotationDeg: 0,
      widthMm: 1200,
      depthMm: 360,
      heightMm: 750,
      mountType: 'wall',
      primaryColor: '#FFFFFF',
      accentColor: '#CCCCCC',
      currency: 'ILS',
      clearanceZones: {},
    };
    const inLeft: PlacedItem = { ...baseItem, id: 'in-left', position: { x: 3700, z: 1500 } };
    const inRight: PlacedItem = { ...baseItem, id: 'in-right', position: { x: 4300, z: 1500 } };

    expect(isPlacedItemInRoom(inLeft, leftRoom)).toBe(true);
    expect(isPlacedItemInRoom(inRight, leftRoom)).toBe(false);
  });

  it('finds clipped wall faces and pillars strictly belonging to a room', () => {
    const walls = [
      makeWall('top', 0, 0, 8000, 0),
      makeWall('right', 8000, 0, 8000, 3000),
      makeWall('bottom', 8000, 3000, 0, 3000),
      makeWall('left', 0, 3000, 0, 0),
      makeWall('divider', 4000, 0, 4000, 3000),
    ];
    const columns = [
      { id: 'col-bath', position: { x: 400, z: 400 }, widthMm: 300, depthMm: 300, rotationDeg: 0 },
      { id: 'col-other', position: { x: 6500, z: 1500 }, widthMm: 300, depthMm: 300, rotationDeg: 0 },
    ];
    const rooms = detectRooms(walls);
    const leftRoom = rooms.find((r) => r.centroid.x < 4000)!;

    const targets = findRoomWallAndColumnTargets(leftRoom, walls, columns);
    expect(targets.columnIds).toEqual(['col-bath']);

    // Top wall (0..8000) must be clipped strictly to leftRoom (~0..3900) and face South (right side)
    const topTarget = targets.wallFaces.find((f) => f.wallId === 'top');
    expect(topTarget).toBeDefined();
    expect(topTarget?.side).toBe('right');
    expect(topTarget?.endMm).toBeLessThanOrEqual(4000);

    // Right exterior wall (x=8000) must not be included
    expect(targets.wallFaces.some((f) => f.wallId === 'right')).toBe(false);

    // Divider wall (4000,0 -> 4000,3000) faces West (right side) into leftRoom
    const divTarget = targets.wallFaces.find((f) => f.wallId === 'divider');
    expect(divTarget).toBeDefined();
    expect(divTarget?.side).toBe('right');
  });
});
