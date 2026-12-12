import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  CompanionInfoSchema,
  CurrencyCodeSchema,
  ItemOwnershipSchema,
  MobileInboxItemSchema,
  MobileUploadKindSchema,
  type MobileInboxItem,
} from '@house-plan/shared';
import { extractFurnitureFromPhoto } from '../ai/providers.js';
import { loadConfig } from '../config.js';

const ALLOWED_PHOTO_MIMES = new Map<string, string>([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/webp', '.webp'],
]);

const UpdateInboxStatusSchema = z.object({
  status: z.enum(['pending', 'imported', 'dismissed']),
});

interface MobileRow {
  id: string;
  data_json: string;
}

function isHomeWifiIp(ip: string): boolean {
  return ip.startsWith('192.168.');
}

function isPrivateHomeIp(ip: string): boolean {
  return ip.startsWith('192.168.') || (ip.startsWith('10.') && !ip.startsWith('10.255.'));
}

function isVirtualNatIp(ip: string): boolean {
  const parts = ip.split('.');
  const first = Number(parts[0]);
  const second = Number(parts[1]);
  return (first === 172 && second >= 16 && second <= 31) || ip.startsWith('10.255.');
}

function isRunningInWsl(): boolean {
  try {
    const version = fsSync.readFileSync('/proc/version', 'utf8').toLowerCase();
    return version.includes('microsoft') || version.includes('wsl');
  } catch {
    return false;
  }
}

function getLanIpv4Addresses(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const entries of Object.values(nets)) {
    for (const entry of entries ?? []) {
      if (
        entry.family === 'IPv4' &&
        !entry.internal &&
        entry.address &&
        !entry.address.startsWith('10.255.')
      ) {
        ips.push(entry.address);
      }
    }
  }
  const rank = (ip: string) =>
    isHomeWifiIp(ip) ? 0 : isPrivateHomeIp(ip) ? 1 : isVirtualNatIp(ip) ? 3 : 2;
  return Array.from(new Set(ips)).sort((a, b) => rank(a) - rank(b));
}

export function registerCompanionRoutes(
  app: FastifyInstance,
  db: Database.Database,
  assetsDir: string,
): void {
  app.get('/api/companion/info', async (req) => {
    const cfg = loadConfig();
    const requestOriginHost = req.headers.host;
    const webPortRaw = Number(process.env.WEB_PORT ?? 5173);
    const webPort = Number.isFinite(webPortRaw) && webPortRaw > 0 ? webPortRaw : 5173;
    const lanIps = getLanIpv4Addresses();
    const isWsl = isRunningInWsl();
    const homeLanIps = lanIps.filter((ip) => isPrivateHomeIp(ip));
    const virtualNatIp = lanIps.find((ip) => isVirtualNatIp(ip));
    const wslNatOnly = isWsl && homeLanIps.length === 0 && Boolean(virtualNatIp);

    const urls: string[] = [];
    for (const ip of homeLanIps) {
      urls.push(`http://${ip}:${webPort}/mobile`);
    }
    if (!wslNatOnly) {
      for (const ip of lanIps) {
        urls.push(`http://${ip}:${webPort}/mobile`);
      }
    }
    if (requestOriginHost) {
      urls.push(`http://${requestOriginHost}/mobile`);
    }
    if (urls.length === 0) {
      urls.push(`http://127.0.0.1:${webPort}/mobile`);
    }

    const uniqueUrls = Array.from(new Set(urls));
    const recommendedUrl =
      homeLanIps.length > 0
        ? `http://${homeLanIps[0]}:${webPort}/mobile`
        : !wslNatOnly && lanIps.length > 0
          ? `http://${lanIps[0]}:${webPort}/mobile`
          : uniqueUrls[0]!;

    return CompanionInfoSchema.parse({
      port: cfg.port,
      host: cfg.host,
      isLanExposed: wslNatOnly ? false : lanIps.length > 0,
      isWsl,
      wslDetectedNatIp: wslNatOnly ? virtualNatIp : undefined,
      urls: uniqueUrls,
      recommendedUrl,
    });
  });

  app.get('/api/companion/inbox', async () => {
    const rows = db
      .prepare('SELECT id, data_json FROM mobile_uploads ORDER BY created_at DESC LIMIT 50')
      .all() as MobileRow[];
    return rows.map((r) => JSON.parse(r.data_json) as MobileInboxItem);
  });

  app.post('/api/companion/inbox', async (req, reply) => {
    const part = await req.file();
    if (!part) {
      return reply.code(400).send({ error: 'Photo upload file is required' });
    }

    const mime = part.mimetype.toLowerCase();
    const ext = ALLOWED_PHOTO_MIMES.get(mime);
    if (!ext) {
      part.file.resume();
      return reply.code(400).send({
        error: `Unsupported photo mime type "${part.mimetype}". Allowed: PNG, JPEG, WebP.`,
      });
    }

    const buffer = await part.toBuffer();
    const assetId = crypto.randomUUID();
    const fileName = `mob-${assetId}${ext}`;
    const uploadsDir = path.join(assetsDir, 'uploads');
    await fs.mkdir(uploadsDir, { recursive: true });
    await fs.writeFile(path.join(uploadsDir, fileName), buffer);

    const fields = part.fields as Record<string, { value?: string } | undefined>;
    const rawKind = fields.kind?.value ?? 'furniture_photo';
    const kindResult = MobileUploadKindSchema.safeParse(rawKind);
    const kind = kindResult.success ? kindResult.data : 'furniture_photo';

    const originalFileName = path.basename(part.filename || `mobile-photo${ext}`);
    const label =
      (fields.label?.value ?? '').trim() ||
      originalFileName.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ') ||
      'Phone Upload';

    const priceNum = Number(fields.price?.value ?? '');
    const priceCents =
      Number.isFinite(priceNum) && priceNum >= 0 ? Math.round(priceNum * 100) : undefined;
    const curParsed = CurrencyCodeSchema.safeParse(fields.currency?.value ?? 'EUR');
    const currency = curParsed.success ? curParsed.data : 'EUR';
    const ownershipParsed = ItemOwnershipSchema.safeParse(fields.ownership?.value);
    const ownership = ownershipParsed.success ? ownershipParsed.data : undefined;
    const planGroup = (fields.planGroup?.value ?? '').trim().slice(0, 60) || undefined;
    const projectId = (fields.projectId?.value ?? '').trim() || undefined;
    const store = (fields.store?.value ?? '').trim() || undefined;
    const autoExtract = fields.autoExtract?.value === 'true';

    const photoUrl = `/assets/uploads/${fileName}`;
    let proposal;
    if (autoExtract && kind === 'furniture_photo') {
      proposal = await extractFurnitureFromPhoto({
        imageBuffer: buffer,
        mimeType: mime,
        photoUrl,
        hintText: label,
        originalFileName,
      });
      if (priceCents !== undefined) {
        proposal = { ...proposal, priceCents, currency };
      }
      if (store) {
        proposal = { ...proposal, store };
      }
    }

    const nowIso = new Date().toISOString();
    const inboxItem: MobileInboxItem = MobileInboxItemSchema.parse({
      id: `mob-${assetId}`,
      kind,
      label: proposal?.name ?? label,
      photoUrl,
      originalFileName,
      priceCents: proposal?.priceCents ?? priceCents,
      currency,
      ownership,
      planGroup,
      projectId,
      store,
      proposal,
      status: 'pending',
      createdAt: nowIso,
    });

    db.prepare(
      `INSERT INTO mobile_uploads (id, kind, status, data_json, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(inboxItem.id, inboxItem.kind, inboxItem.status, JSON.stringify(inboxItem), nowIso);

    return reply.code(201).send(inboxItem);
  });

  app.patch<{ Params: { id: string } }>('/api/companion/inbox/:id', async (req, reply) => {
    const row = db
      .prepare('SELECT id, data_json FROM mobile_uploads WHERE id = ?')
      .get(req.params.id) as MobileRow | undefined;
    if (!row) {
      return reply.code(404).send({ error: 'Mobile upload not found' });
    }

    const parsed = UpdateInboxStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid status update' });
    }

    const current = JSON.parse(row.data_json) as MobileInboxItem;
    const next: MobileInboxItem = {
      ...current,
      status: parsed.data.status,
    };

    db.prepare('UPDATE mobile_uploads SET status = ?, data_json = ? WHERE id = ?').run(
      next.status,
      JSON.stringify(next),
      next.id,
    );

    return next;
  });

  app.delete<{ Params: { id: string } }>('/api/companion/inbox/:id', async (req, reply) => {
    const row = db
      .prepare('SELECT id, data_json FROM mobile_uploads WHERE id = ?')
      .get(req.params.id) as MobileRow | undefined;
    if (!row) {
      return reply.code(404).send({ error: 'Mobile upload not found' });
    }

    const current = JSON.parse(row.data_json) as MobileInboxItem;
    db.prepare('DELETE FROM mobile_uploads WHERE id = ?').run(req.params.id);

    if (current.photoUrl.startsWith('/assets/uploads/')) {
      const fileName = path.basename(current.photoUrl);
      await fs.unlink(path.join(assetsDir, 'uploads', fileName)).catch(() => {});
    }

    return reply.code(204).send();
  });
}
