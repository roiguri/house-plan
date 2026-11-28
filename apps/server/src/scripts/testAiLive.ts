import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import '../config.js';
import {
  autoTraceDraftWalls,
  extractFurnitureFromPhoto,
  getAiProvidersStatus,
  runImageTo3DProvider,
} from '../ai/providers.js';

const INLINE_TEST_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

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
