import fs from 'node:fs/promises';
import path from 'node:path';
import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import {
  detectRooms,
  ensureProjectVariants,
  getFloorPlacedItems,
  type Floor,
  type Project,
} from '@house-plan/shared';

export interface HaFloorplanBoundsMm {
  floorId: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  widthPx: number;
  heightPx: number;
  capturedAt?: string;
}

export interface HaFloorplanEntityPin {
  entityId: string;
  sourceKind: 'item' | 'light' | 'mep';
  sourceId: string;
  label: string;
  leftPct: number;
  topPct: number;
}

export interface HaFloorplanRoomLabel {
  id: string;
  name: string;
  leftPct: number;
  topPct: number;
}

export interface HaFloorplanExport {
  projectId: string;
  projectName: string;
  floorId: string;
  floorName: string;
  theme: 'dark' | 'light';
  renderKind: 'png' | 'svg';
  imageUrl: string;
  boundsMm: { minX: number; maxX: number; minZ: number; maxZ: number };
  viewBox: { width: number; height: number };
  rooms: HaFloorplanRoomLabel[];
  entities: HaFloorplanEntityPin[];
  svg: string;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function pickTargetFloor(project: Project, floorId?: string): Floor | null {
  if (project.floors.length === 0) return null;
  if (floorId) {
    const exact = project.floors.find((f) => f.id === floorId);
    if (exact) return exact;
  }
  const sorted = [...project.floors].sort((a, b) => a.levelIndex - b.levelIndex);
  const ground = sorted.find(
    (f) => f.levelIndex === 0 && (f.walls.length > 0 || getFloorPlacedItems(project, f.id).length > 0),
  );
  if (ground) return ground;
  return (
    sorted.find((f) => f.walls.length > 0 || getFloorPlacedItems(project, f.id).length > 0) ??
    sorted[0] ??
    null
  );
}

export function buildHaFloorplanExport(
  project: Project,
  options: { floorId?: string; theme?: 'dark' | 'light'; renderedBounds?: HaFloorplanBoundsMm | null } = {},
): HaFloorplanExport | null {
  const floor = pickTargetFloor(project, options.floorId);
  if (!floor) return null;

  const theme = options.theme === 'light' ? 'light' : 'dark';
  const placedItems = getFloorPlacedItems(project, floor.id);
  const lights = floor.lights ?? [];
  const mepPoints = floor.mepPoints ?? [];
  const wallById = new Map(floor.walls.map((w) => [w.id, w]));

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

  for (const w of floor.walls) {
    const pad = Math.ceil(w.thicknessMm / 2);
    include(w.start.x - pad, w.start.z - pad);
    include(w.start.x + pad, w.start.z + pad);
    include(w.end.x - pad, w.end.z - pad);
    include(w.end.x + pad, w.end.z + pad);
  }
  for (const item of placedItems) {
    const halfSpan = Math.ceil(Math.hypot(item.widthMm, item.depthMm) / 2);
    include(item.position.x - halfSpan, item.position.z - halfSpan);
    include(item.position.x + halfSpan, item.position.z + halfSpan);
  }
  for (const light of lights) {
    include(light.position.x, light.position.z);
  }
  for (const mep of mepPoints) {
    include(mep.position.x, mep.position.z);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minZ)) {
    return null;
  }

  const spanX = Math.max(1000, maxX - minX);
  const spanZ = Math.max(1000, maxZ - minZ);
  const padPx = 72;
  const maxDim = 1200;
  const scale = (maxDim - padPx * 2) / Math.max(spanX, spanZ);
  const viewW = Math.round(spanX * scale + padPx * 2);
  const viewH = Math.round(spanZ * scale + padPx * 2);
  const offsetX = padPx - minX * scale;
  const offsetZ = padPx - minZ * scale;

  const tx = (x: number): number => x * scale + offsetX;
  const tz = (z: number): number => z * scale + offsetZ;

  const usePngBounds =
    options.renderedBounds != null &&
    options.renderedBounds.floorId === floor.id &&
    options.renderedBounds.maxX > options.renderedBounds.minX &&
    options.renderedBounds.maxZ > options.renderedBounds.minZ;

  const activeBounds = usePngBounds
    ? {
        minX: options.renderedBounds!.minX,
        maxX: options.renderedBounds!.maxX,
        minZ: options.renderedBounds!.minZ,
        maxZ: options.renderedBounds!.maxZ,
      }
    : {
        minX: minX - padPx / scale,
        maxX: minX + (viewW - padPx) / scale,
        minZ: minZ - padPx / scale,
        maxZ: minZ + (viewH - padPx) / scale,
      };

  const toLeftPct = (x: number): number =>
    Number((((x - activeBounds.minX) / (activeBounds.maxX - activeBounds.minX)) * 100).toFixed(2));
  const toTopPct = (z: number): number =>
    Number((((z - activeBounds.minZ) / (activeBounds.maxZ - activeBounds.minZ)) * 100).toFixed(2));

  const palette =
    theme === 'dark'
      ? {
          bg: '#0F1115',
          grid: '#1A1E26',
          roomFill: '#171B22',
          roomStroke: '#262C36',
          roomText: '#7D8796',
          itemFill: '#202631',
          itemStroke: '#313949',
          wall: '#D6DCE6',
          windowGap: '#0F1115',
          windowPane: '#60A5FA',
          doorGap: '#171B22',
          doorLeaf: '#D4A373',
        }
      : {
          bg: '#FAF9F6',
          grid: '#EBE7DE',
          roomFill: '#FFFFFF',
          roomStroke: '#E5E2DC',
          roomText: '#78716C',
          itemFill: '#EDE9E0',
          itemStroke: '#C7BEB0',
          wall: '#292524',
          windowGap: '#FFFFFF',
          windowPane: '#4B83D8',
          doorGap: '#FAF9F6',
          doorLeaf: '#C7A27C',
        };

  const detectedRooms = detectRooms(floor.walls, floor.roomOverrides);
  const rooms: HaFloorplanRoomLabel[] = [];
  const roomPolygonsSvg: string[] = [];
  const roomLabelsSvg: string[] = [];

  for (const room of detectedRooms) {
    if (room.polygon.length < 3) continue;
    const pts = room.polygon.map((p) => `${tx(p.x).toFixed(1)},${tz(p.z).toFixed(1)}`).join(' ');
    roomPolygonsSvg.push(
      `<polygon points="${pts}" fill="${palette.roomFill}" stroke="${palette.roomStroke}" stroke-width="1.5"/>`,
    );
    const cx = room.centroid.x;
    const cz = room.centroid.z;
    rooms.push({
      id: room.id,
      name: room.name,
      leftPct: toLeftPct(cx),
      topPct: toTopPct(cz),
    });
    roomLabelsSvg.push(
      `<text x="${tx(cx).toFixed(1)}" y="${tz(cz).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="${palette.roomText}" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="18" font-weight="600" letter-spacing="0.04em">${escapeXml(room.name.toUpperCase())}</text>`,
    );
  }

  const itemsSvg: string[] = [];
  for (const item of placedItems) {
    if (item.visibleOnPlan === false || item.mountType !== 'floor') continue;
    const w = Math.max(6, item.widthMm * scale);
    const d = Math.max(6, item.depthMm * scale);
    const cx = tx(item.position.x);
    const cz = tz(item.position.z);
    itemsSvg.push(
      `<rect x="${(cx - w / 2).toFixed(1)}" y="${(cz - d / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${d.toFixed(1)}" rx="3" fill="${palette.itemFill}" stroke="${palette.itemStroke}" stroke-width="1.2" transform="rotate(${(-item.rotationDeg).toFixed(1)} ${cx.toFixed(1)} ${cz.toFixed(1)})"/>`,
    );
  }

  const wallsSvg: string[] = [];
  for (const w of floor.walls) {
    const sw = Math.max(4, Math.min(18, w.thicknessMm * scale));
    wallsSvg.push(
      `<line x1="${tx(w.start.x).toFixed(1)}" y1="${tz(w.start.z).toFixed(1)}" x2="${tx(w.end.x).toFixed(1)}" y2="${tz(w.end.z).toFixed(1)}" stroke="${palette.wall}" stroke-width="${sw.toFixed(1)}" stroke-linecap="square"/>`,
    );
  }

  const openingsSvg: string[] = [];
  for (const op of floor.openings) {
    const wall = wallById.get(op.wallId);
    if (!wall) continue;
    const dx = wall.end.x - wall.start.x;
    const dz = wall.end.z - wall.start.z;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const ux = dx / len;
    const uz = dz / len;
    const sOff = Math.max(0, Math.min(len, op.offsetAlongWallMm));
    const eOff = Math.max(sOff, Math.min(len, op.offsetAlongWallMm + op.widthMm));
    const x1 = tx(wall.start.x + ux * sOff).toFixed(1);
    const z1 = tz(wall.start.z + uz * sOff).toFixed(1);
    const x2 = tx(wall.start.x + ux * eOff).toFixed(1);
    const z2 = tz(wall.start.z + uz * eOff).toFixed(1);
    const gapW = Math.max(6, Math.min(20, wall.thicknessMm * scale + 2)).toFixed(1);

    if (op.kind === 'window') {
      openingsSvg.push(
        `<line x1="${x1}" y1="${z1}" x2="${x2}" y2="${z2}" stroke="${palette.windowGap}" stroke-width="${gapW}"/>` +
          `<line x1="${x1}" y1="${z1}" x2="${x2}" y2="${z2}" stroke="${palette.windowPane}" stroke-width="4" stroke-linecap="round"/>`,
      );
    } else if (op.kind === 'archway') {
      openingsSvg.push(
        `<line x1="${x1}" y1="${z1}" x2="${x2}" y2="${z2}" stroke="${palette.doorGap}" stroke-width="${gapW}" stroke-dasharray="8 6"/>`,
      );
    } else {
      openingsSvg.push(
        `<line x1="${x1}" y1="${z1}" x2="${x2}" y2="${z2}" stroke="${palette.doorGap}" stroke-width="${gapW}"/>` +
          `<line x1="${x1}" y1="${z1}" x2="${x2}" y2="${z2}" stroke="${palette.doorLeaf}" stroke-width="4" stroke-linecap="round"/>`,
      );
    }
  }

  const entities: HaFloorplanEntityPin[] = [];
  for (const item of placedItems) {
    if (item.haEntityId) {
      entities.push({
        entityId: item.haEntityId,
        sourceKind: 'item',
        sourceId: item.id,
        label: item.name,
        leftPct: toLeftPct(item.position.x),
        topPct: toTopPct(item.position.z),
      });
    }
  }
  for (const light of lights) {
    if (light.haEntityId) {
      entities.push({
        entityId: light.haEntityId,
        sourceKind: 'light',
        sourceId: light.id,
        label: light.name,
        leftPct: toLeftPct(light.position.x),
        topPct: toTopPct(light.position.z),
      });
    }
  }
  for (const mep of mepPoints) {
    if (mep.haEntityId) {
      entities.push({
        entityId: mep.haEntityId,
        sourceKind: 'mep',
        sourceId: mep.id,
        label: mep.label,
        leftPct: toLeftPct(mep.position.x),
        topPct: toTopPct(mep.position.z),
      });
    }
  }

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewW} ${viewH}" width="${viewW}" height="${viewH}" role="img" aria-label="${escapeXml(project.name)} - ${escapeXml(floor.name)}">`,
    `<defs><pattern id="ha-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke="${palette.grid}" stroke-width="1"/></pattern></defs>`,
    `<rect width="${viewW}" height="${viewH}" fill="${palette.bg}"/>`,
    `<rect width="${viewW}" height="${viewH}" fill="url(#ha-grid)"/>`,
    ...roomPolygonsSvg,
    ...itemsSvg,
    ...wallsSvg,
    ...openingsSvg,
    ...roomLabelsSvg,
    `</svg>`,
  ].join('');

  return {
    projectId: project.id,
    projectName: project.name,
    floorId: floor.id,
    floorName: floor.name,
    theme,
    renderKind: usePngBounds ? 'png' : 'svg',
    imageUrl: usePngBounds
      ? `/api/projects/${encodeURIComponent(project.id)}/ha-floorplan.png`
      : `/api/projects/${encodeURIComponent(project.id)}/ha-floorplan.svg?theme=${theme}`,
    boundsMm: activeBounds,
    viewBox: usePngBounds
      ? { width: options.renderedBounds!.widthPx, height: options.renderedBounds!.heightPx }
      : { width: viewW, height: viewH },
    rooms,
    entities,
    svg,
  };
}

function safeFileId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function registerHaExportRoutes(
  app: FastifyInstance,
  db: Database.Database,
  assetsDir: string,
): void {
  const loadProject = (id: string): Project | null => {
    const row = db
      .prepare('SELECT data_json FROM projects WHERE id = ?')
      .get(id) as { data_json: string } | undefined;
    if (!row) return null;
    return ensureProjectVariants(JSON.parse(row.data_json) as Project);
  };

  const renderPngPath = (id: string): string =>
    path.join(assetsDir, 'renders', `ha-floorplan-${safeFileId(id)}.png`);
  const renderMetaPath = (id: string): string =>
    path.join(assetsDir, 'renders', `ha-floorplan-${safeFileId(id)}.json`);

  const readRenderedBounds = async (id: string): Promise<HaFloorplanBoundsMm | null> => {
    try {
      const [rawMeta] = await Promise.all([
        fs.readFile(renderMetaPath(id), 'utf8'),
        fs.access(renderPngPath(id)),
      ]);
      const parsed = JSON.parse(rawMeta) as HaFloorplanBoundsMm;
      if (
        typeof parsed.minX === 'number' &&
        typeof parsed.maxX === 'number' &&
        typeof parsed.minZ === 'number' &&
        typeof parsed.maxZ === 'number'
      ) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  };

  app.put('/api/projects/:id/ha-floorplan-render', async (req, reply) => {
    const { id } = req.params as { id: string };
    const project = loadProject(id);
    if (!project) {
      return reply.code(404).send({ error: 'Project not found' });
    }

    const parts = req.parts();
    let pngBuffer: Buffer | null = null;
    let bounds: HaFloorplanBoundsMm | null = null;

    for await (const part of parts) {
      if (part.type === 'file' && part.fieldname === 'file') {
        pngBuffer = await part.toBuffer();
      } else if (part.type === 'field' && part.fieldname === 'bounds' && typeof part.value === 'string') {
        try {
          bounds = JSON.parse(part.value) as HaFloorplanBoundsMm;
        } catch {
          return reply.code(400).send({ error: 'Invalid bounds JSON' });
        }
      }
    }

    if (!pngBuffer || pngBuffer.length === 0) {
      return reply.code(400).send({ error: 'Missing PNG file' });
    }
    if (
      !bounds ||
      !bounds.floorId ||
      !Number.isFinite(bounds.minX) ||
      !Number.isFinite(bounds.maxX) ||
      !Number.isFinite(bounds.minZ) ||
      !Number.isFinite(bounds.maxZ) ||
      bounds.maxX <= bounds.minX ||
      bounds.maxZ <= bounds.minZ
    ) {
      return reply.code(400).send({ error: 'Invalid floorplan bounds' });
    }

    await fs.mkdir(path.join(assetsDir, 'renders'), { recursive: true });
    const metaToSave: HaFloorplanBoundsMm = {
      ...bounds,
      capturedAt: new Date().toISOString(),
    };
    await fs.writeFile(renderPngPath(id), pngBuffer);
    await fs.writeFile(renderMetaPath(id), JSON.stringify(metaToSave, null, 2), 'utf8');

    return {
      ok: true,
      imageUrl: `/api/projects/${encodeURIComponent(id)}/ha-floorplan.png`,
      boundsMm: metaToSave,
    };
  });

  app.get('/api/projects/:id/ha-floorplan.png', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const buf = await fs.readFile(renderPngPath(id));
      return reply
        .header('Content-Type', 'image/png')
        .header('Cache-Control', 'no-cache')
        .send(buf);
    } catch {
      return reply.code(404).send({ error: 'No rendered 2D floorplan PNG yet' });
    }
  });

  app.get('/api/projects/:id/ha-floorplan', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { theme, floorId } = req.query as { theme?: string; floorId?: string };
    const project = loadProject(id);
    if (!project) {
      return reply.code(404).send({ error: 'Project not found' });
    }
    const renderedBounds = await readRenderedBounds(id);
    const exported = buildHaFloorplanExport(project, {
      floorId,
      theme: theme === 'light' ? 'light' : 'dark',
      renderedBounds,
    });
    if (!exported) {
      return reply.code(400).send({ error: 'Floorplan has no geometry to export' });
    }
    return exported;
  });

  app.get('/api/projects/:id/ha-floorplan.svg', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { theme, floorId } = req.query as { theme?: string; floorId?: string };
    const project = loadProject(id);
    if (!project) {
      return reply.code(404).send({ error: 'Project not found' });
    }
    const exported = buildHaFloorplanExport(project, {
      floorId,
      theme: theme === 'light' ? 'light' : 'dark',
    });
    if (!exported) {
      return reply.code(400).send({ error: 'Floorplan has no geometry to export' });
    }
    return reply
      .header('Content-Type', 'image/svg+xml; charset=utf-8')
      .header('Cache-Control', 'no-cache')
      .send(exported.svg);
  });
}
