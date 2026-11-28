import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import '../config.js';
import {
  autoTraceDraftWalls,
  cleanExtractItemImage,
  detectSceneItemsFromPhoto,
  extractFurnitureFromPhoto,
  extractSceneItemsFromPhoto,
  getAiProvidersStatus,
  runImageTo3DProvider,
} from '../ai/providers.js';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makeRoomSceneTestPng(width = 160, height = 120): Buffer {
  const rowSize = 1 + width * 3;
  const raw = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y++) {
    raw[y * rowSize] = 0;
    for (let x = 0; x < width; x++) {
      // Warm floor backdrop
      let r = 230;
      let g = 223;
      let b = 210;
      // Area rug band
      if (x >= 20 && x <= 140 && y >= 50 && y <= 110) {
        r = 184;
        g = 110;
        b = 78;
        if (x < 26 || x > 134 || y < 56 || y > 104) {
          r = 95;
          g = 56;
          b = 42;
        }
      }
      // Occluding coffee table in center
      if (x >= 56 && x <= 104 && y >= 68 && y <= 92) {
        r = 72;
        g = 52;
        b = 38;
      }
      const idx = y * rowSize + 1 + x * 3;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const INLINE_TEST_PNG = makeRoomSceneTestPng();

async function main() {
  const status = getAiProvidersStatus();
  console.log('AI Provider Status:', JSON.stringify(status, null, 2));

  if (!status.geminiConfigured && !status.imageTo3DConfigured) {
    console.log(
      'No live API keys configured (GEMINI_API_KEY / FAL_KEY / TRIPO_API_KEY / MESHY_API_KEY). Exiting cleanly.',
    );
    return;
  }

  const sampleBuf = INLINE_TEST_PNG;

  if (status.geminiConfigured) {
    console.log('Testing live Gemini Vision furniture extraction...');
    const itemProposal = await extractFurnitureFromPhoto({
      imageBuffer: sampleBuf,
      mimeType: 'image/png',
      hintText: 'Oak Sideboard 180x45x78cm',
    });
    console.log('Gemini Vision Proposal:', itemProposal.name, itemProposal.widthMm, 'x', itemProposal.depthMm, 'x', itemProposal.heightMm);

    console.log('Testing live Gemini Multi-Item Scene Detection...');
    const fastDetect = await detectSceneItemsFromPhoto({
      imageBuffer: sampleBuf,
      mimeType: 'image/png',
      hintText: 'Living room rug and coffee table scene',
    });
    console.log(
      'Gemini Step-1 Detect:',
      fastDetect.items.map((it) => `${it.label} [${it.recipe} -> ${it.recommendedMode}]`),
    );

    const markedFirst = fastDetect.items[fastDetect.primaryIndex] ?? fastDetect.items[0]!;
    const focusedProposal = await extractFurnitureFromPhoto({
      imageBuffer: sampleBuf,
      mimeType: 'image/png',
      bboxNorm: markedFirst.bboxNorm,
      surfaceQuadNorm: markedFirst.surfaceQuadNorm,
      selectedLabel: markedFirst.label,
      preferredMode: 'photo_mapped',
    });
    console.log(
      'Gemini Step-2 Focused Extract:',
      focusedProposal.name,
      focusedProposal.recommendedMode,
      focusedProposal.widthMm,
      'x',
      focusedProposal.depthMm,
      'x',
      focusedProposal.heightMm,
    );

    const sceneProposal = await extractSceneItemsFromPhoto({
      imageBuffer: sampleBuf,
      mimeType: 'image/png',
      hintText: 'Living room rug and coffee table scene',
    });
    console.log(
      'Gemini Scene Items:',
      sceneProposal.items.map((it) => `${it.name} [${it.recipe}, occluded=${it.isOccluded}]`),
    );

    const tmpClean = await fs.mkdtemp(path.join(os.tmpdir(), 'house-plan-clean-live-'));
    try {
      console.log(`Testing live Gemini Image Clean Extract (${status.geminiImageModel})...`);
      const targetItem = sceneProposal.items[sceneProposal.primaryIndex] ?? sceneProposal.items[0]!;
      const cleaned = await cleanExtractItemImage({
        assetsDir: tmpClean,
        imageBuffer: sampleBuf,
        mimeType: 'image/png',
        itemName: targetItem.name,
        recipe: targetItem.recipe,
        mode: targetItem.recommendedMode === 'photo_mapped' ? 'flat_texture' : 'studio_cutout',
        bboxNorm: targetItem.bboxNorm,
        occlusionNote: targetItem.occlusionNote,
        widthMm: targetItem.widthMm,
        depthMm: targetItem.depthMm,
        heightMm: targetItem.heightMm,
      });
      console.log('Gemini Clean Extract:', cleaned.provider, cleaned.model, cleaned.cleanedImageUrl);
    } finally {
      await fs.rm(tmpClean, { recursive: true, force: true });
    }

    console.log('Testing live Gemini Auto-Trace Draft Walls...');
    const traceProposal = await autoTraceDraftWalls({
      imageBuffer: sampleBuf,
      mimeType: 'image/png',
      hintText: 'Sample apartment blueprint',
    });
    console.log('Auto-Trace extracted walls:', traceProposal.walls.length, 'rooms:', traceProposal.roomHints.length);
  }

  if (status.imageTo3DConfigured) {
    console.log(`Testing live ${status.imageTo3DProvider} Image-to-3D generation...`);
    const tmpOut = await fs.mkdtemp(path.join(os.tmpdir(), 'house-plan-ai-live-'));
    try {
      const model = await runImageTo3DProvider({
        assetsDir: tmpOut,
        sourcePhotoBuffer: sampleBuf,
        sourceMimeType: 'image/png',
        widthMm: 820,
        depthMm: 840,
        heightMm: 790,
        primaryColor: '#E4DDD2',
        accentColor: '#C7A27C',
        hintText: 'Boucle armchair',
        onProgress: (st) => console.log('Stage:', st),
      });
      console.log('Generated GLB model:', model.url, model.triangleCount, 'tris');
    } finally {
      await fs.rm(tmpOut, { recursive: true, force: true });
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
