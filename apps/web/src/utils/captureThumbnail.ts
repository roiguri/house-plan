const TARGET_WIDTH = 640;
const TARGET_HEIGHT = 400;

/**
 * Captures the active Studio Three.js WebGL canvas, center-crops it to 16:10
 * (640×400) so it fills the project card without distortion, and returns a
 * compressed WebP (or PNG fallback) Blob.
 */
export async function captureStudioThumbnailBlob(): Promise<Blob> {
  const sourceCanvas = document.querySelector<HTMLCanvasElement>(
    '[data-studio-canvas="true"] canvas',
  );
  if (!sourceCanvas || sourceCanvas.width === 0 || sourceCanvas.height === 0) {
    throw new Error('3D viewport canvas is not ready yet.');
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = TARGET_WIDTH;
  outCanvas.height = TARGET_HEIGHT;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create 2D canvas context for thumbnail capture.');
  }

  // Fill warm studio background first in case canvas has transparent pixels
  ctx.fillStyle = '#ECE9E2';
  ctx.fillRect(0, 0, TARGET_WIDTH, TARGET_HEIGHT);

  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  const srcAspect = srcW / srcH;
  const targetAspect = TARGET_WIDTH / TARGET_HEIGHT;

  let sx = 0;
  let sy = 0;
  let sWidth = srcW;
  let sHeight = srcH;

  if (srcAspect > targetAspect) {
    // Source is wider than 16:10 — crop left/right equally
    sWidth = Math.round(srcH * targetAspect);
    sx = Math.round((srcW - sWidth) / 2);
  } else {
    // Source is taller than 16:10 — crop top/bottom equally
    sHeight = Math.round(srcW / targetAspect);
    sy = Math.round((srcH - sHeight) / 2);
  }

  ctx.drawImage(sourceCanvas, sx, sy, sWidth, sHeight, 0, 0, TARGET_WIDTH, TARGET_HEIGHT);

  const toBlob = (type: string, quality?: number): Promise<Blob | null> =>
    new Promise((resolve) => outCanvas.toBlob(resolve, type, quality));

  const webp = await toBlob('image/webp', 0.86);
  if (webp && webp.size > 0) {
    return webp;
  }

  const png = await toBlob('image/png');
  if (png && png.size > 0) {
    return png;
  }

  throw new Error('Failed to encode cover snapshot image.');
}
