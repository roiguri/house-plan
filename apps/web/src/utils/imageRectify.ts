import {
  applyUnitSquareToQuadHomography,
  clamp01,
  solveUnitSquareToQuadHomography,
  type NormalizedBBox2D,
  type NormalizedQuad2D,
} from '@house-plan/shared';

export interface RectifiedImageResult {
  dataUrl: string;
  blob: Blob;
}

export function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for region processing.'));
    img.src = url;
  });
}

function canvasToPngResult(canvas: HTMLCanvasElement): Promise<RectifiedImageResult> {
  const dataUrl = canvas.toDataURL('image/png');
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not encode PNG image.'));
        return;
      }
      resolve({ dataUrl, blob });
    }, 'image/png');
  });
}

/**
 * Perspective-dewarps an arbitrary 4-corner normalized quad [TL, TR, BR, BL]
 * into a flat front-facing PNG texture using bilinear interpolation over the
 * exact 3x3 planar homography.
 */
export async function rectifyQuadToPng(
  img: HTMLImageElement,
  quadNorm: NormalizedQuad2D,
  aspectRatio: number,
  maxDim = 512,
): Promise<RectifiedImageResult> {
  const naturalW = Math.max(1, img.naturalWidth || img.width || 1);
  const naturalH = Math.max(1, img.naturalHeight || img.height || 1);

  const srcScale = Math.min(1, 1400 / Math.max(naturalW, naturalH));
  const srcW = Math.max(2, Math.round(naturalW * srcScale));
  const srcH = Math.max(2, Math.round(naturalH * srcScale));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) {
    throw new Error('2D canvas context unavailable.');
  }
  srcCtx.drawImage(img, 0, 0, srcW, srcH);
  const srcImageData = srcCtx.getImageData(0, 0, srcW, srcH);
  const srcData = srcImageData.data;

  const safeAspect = Math.max(0.2, Math.min(5, Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 1));
  const outW = safeAspect >= 1 ? Math.round(maxDim) : Math.max(48, Math.round(maxDim * safeAspect));
  const outH = safeAspect >= 1 ? Math.max(48, Math.round(maxDim / safeAspect)) : Math.round(maxDim);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('Output 2D canvas context unavailable.');
  }
  const outImageData = outCtx.createImageData(outW, outH);
  const outData = outImageData.data;

  const homography = solveUnitSquareToQuadHomography(quadNorm);

  for (let py = 0; py < outH; py++) {
    const v = (py + 0.5) / outH;
    for (let px = 0; px < outW; px++) {
      const u = (px + 0.5) / outW;
      const mapped = applyUnitSquareToQuadHomography(homography, u, v);
      const sx = clamp01(mapped.x) * (srcW - 1);
      const sy = clamp01(mapped.y) * (srcH - 1);

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const y1 = Math.min(srcH - 1, y0 + 1);
      const tx = sx - x0;
      const ty = sy - y0;

      const idx00 = (y0 * srcW + x0) * 4;
      const idx10 = (y0 * srcW + x1) * 4;
      const idx01 = (y1 * srcW + x0) * 4;
      const idx11 = (y1 * srcW + x1) * 4;

      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      const dstIdx = (py * outW + px) * 4;
      outData[dstIdx] = Math.round(
        (srcData[idx00] ?? 0) * w00 +
          (srcData[idx10] ?? 0) * w10 +
          (srcData[idx01] ?? 0) * w01 +
          (srcData[idx11] ?? 0) * w11,
      );
      outData[dstIdx + 1] = Math.round(
        (srcData[idx00 + 1] ?? 0) * w00 +
          (srcData[idx10 + 1] ?? 0) * w10 +
          (srcData[idx01 + 1] ?? 0) * w01 +
          (srcData[idx11 + 1] ?? 0) * w11,
      );
      outData[dstIdx + 2] = Math.round(
        (srcData[idx00 + 2] ?? 0) * w00 +
          (srcData[idx10 + 2] ?? 0) * w10 +
          (srcData[idx01 + 2] ?? 0) * w01 +
          (srcData[idx11 + 2] ?? 0) * w11,
      );
      outData[dstIdx + 3] = 255;
    }
  }

  outCtx.putImageData(outImageData, 0, 0);
  return canvasToPngResult(outCanvas);
}

/**
 * Crops an isolated bounding box region from the source photo so Image-to-3D
 * providers reconstruct ONLY the selected furniture item instead of a room scene.
 */
export async function cropBBoxToPng(
  img: HTMLImageElement,
  bboxNorm: NormalizedBBox2D,
  padFrac = 0.05,
  maxDim = 768,
): Promise<RectifiedImageResult> {
  const naturalW = Math.max(1, img.naturalWidth || img.width || 1);
  const naturalH = Math.max(1, img.naturalHeight || img.height || 1);

  const wNorm = Math.max(0.02, bboxNorm.xMax - bboxNorm.xMin);
  const hNorm = Math.max(0.02, bboxNorm.yMax - bboxNorm.yMin);
  const padX = wNorm * padFrac;
  const padY = hNorm * padFrac;

  const xMin = clamp01(bboxNorm.xMin - padX);
  const yMin = clamp01(bboxNorm.yMin - padY);
  const xMax = clamp01(bboxNorm.xMax + padX);
  const yMax = clamp01(bboxNorm.yMax + padY);

  const sx = Math.floor(xMin * naturalW);
  const sy = Math.floor(yMin * naturalH);
  const sw = Math.max(2, Math.min(naturalW - sx, Math.ceil((xMax - xMin) * naturalW)));
  const sh = Math.max(2, Math.min(naturalH - sy, Math.ceil((yMax - yMin) * naturalH)));

  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const outW = Math.max(16, Math.round(sw * scale));
  const outH = Math.max(16, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable.');
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
  return canvasToPngResult(canvas);
}
