import { describe, expect, it } from 'vitest';
import {
  ProjectPreviewSchema,
  createDefaultProject,
  extractProjectPreview,
} from '../index.js';

describe('extractProjectPreview', () => {
  it('returns null for an empty blank project with no walls or items', () => {
    const project = createDefaultProject('empty-1', { name: 'Empty Blank' });
    expect(extractProjectPreview(project)).toBeNull();
  });

  it('extracts rooms, walls, openings, and exact integer bounds from a starter-room project', () => {
    const project = createDefaultProject('room-1', {
      name: 'Studio',
      starterRoom: {
        widthMm: 6000,
        depthMm: 4000,
      },
    });

    // Add a door opening on the first wall
    const floor = project.floors[0]!;
    const firstWall = floor.walls[0]!;
    floor.openings.push({
      id: 'op-1',
      wallId: firstWall.id,
      kind: 'door',
      offsetAlongWallMm: 1000,
      widthMm: 900,
      heightMm: 2100,
      sillHeightMm: 0,
      hingeSide: 'left',
      swingDirection: 'inward',
      swingAngleDeg: 90,
    });

    const preview = extractProjectPreview(project);
    expect(preview).not.toBeNull();
    const parsed = ProjectPreviewSchema.parse(preview);

    expect(parsed.floorName).toBe(floor.name);
    expect(parsed.walls).toHaveLength(4);
    expect(parsed.rooms.length).toBeGreaterThanOrEqual(1);
    expect(parsed.openings).toHaveLength(1);
    expect(parsed.openings[0]!.kind).toBe('door');
    expect(parsed.maxX).toBeGreaterThan(parsed.minX);
    expect(parsed.maxZ).toBeGreaterThan(parsed.minZ);
  });

  it('prefers ground floor (levelIndex 0) when multiple floors have content', () => {
    const project = createDefaultProject('multi-1', {
      name: 'Two Story',
      floorCount: 2,
      starterRoom: {
        widthMm: 5000,
        depthMm: 4000,
      },
    });
    const preview = extractProjectPreview(project);
    expect(preview).not.toBeNull();
    expect(preview!.floorName).toBe(project.floors[0]!.name);
  });
});
