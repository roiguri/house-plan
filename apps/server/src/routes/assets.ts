import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { inspectGlbBuffer, inspectObjText } from '../assets/glbUtils.js';

const ALLOWED_PHOTO_MIMES = new Map<string, string>([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/webp', '.webp'],
]);

export function registerAssetRoutes(app: FastifyInstance, assetsDir: string): void {
  app.post('/api/assets/photos', async (req, reply) => {
    const part = await req.file();
    if (!part) {
      return reply.code(400).send({ error: 'Image file is required' });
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
    const fileName = `${assetId}${ext}`;
    const uploadsDir = path.join(assetsDir, 'uploads');
    await fs.mkdir(uploadsDir, { recursive: true });
    await fs.writeFile(path.join(uploadsDir, fileName), buffer);

    return reply.code(201).send({
      assetId,
      url: `/assets/uploads/${fileName}`,
      originalFileName: path.basename(part.filename || `photo${ext}`),
      mimeType: mime,
      fileSizeBytes: buffer.length,
    });
  });

  app.post('/api/assets/models', async (req, reply) => {
    const part = await req.file();
    if (!part) {
      return reply.code(400).send({ error: '3D model file (.glb or .obj) is required' });
    }

    const originalFileName = path.basename(part.filename || 'model.glb');
    const lowerExt = path.extname(originalFileName).toLowerCase();
    const mime = part.mimetype.toLowerCase();

    let format: 'glb' | 'obj' | null = null;
    if (lowerExt === '.glb' || mime === 'model/gltf-binary') {
      format = 'glb';
    } else if (lowerExt === '.obj' || mime === 'model/obj' || mime === 'text/plain') {
      format = 'obj';
    }

    if (!format) {
      part.file.resume();
      return reply.code(400).send({
        error: `Unsupported 3D file "${originalFileName}". Upload .glb or .obj.`,
      });
    }

    const buffer = await part.toBuffer();
    let inspected;
    try {
      inspected =
        format === 'glb' ? inspectGlbBuffer(buffer) : inspectObjText(buffer.toString('utf8'));
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Invalid 3D model file.',
      });
    }

    const assetId = crypto.randomUUID();
    const safeFileName = `${assetId}.${format}`;
    const modelsDir = path.join(assetsDir, 'models');
    await fs.mkdir(modelsDir, { recursive: true });
    await fs.writeFile(path.join(modelsDir, safeFileName), buffer);

    return reply.code(201).send({
      assetId,
      url: `/assets/models/${safeFileName}`,
      format,
      originalFileName,
      triangleCount: inspected.triangleCount,
      fileSizeBytes: buffer.length,
      bounds: inspected.bounds,
    });
  });
}
