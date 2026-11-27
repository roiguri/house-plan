import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

export interface PreparedBlueprintImage {
  blob: Blob;
  widthPx: number;
  heightPx: number;
  originalName: string;
}

const MAX_PDF_RENDER_DIM_PX = 2800;

async function readImageDimensions(blob: Blob): Promise<{ widthPx: number; heightPx: number }> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image dimensions.'));
      el.src = objectUrl;
    });
    return {
      widthPx: Math.max(1, img.naturalWidth),
      heightPx: Math.max(1, img.naturalHeight),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function convertPdfPage1ToPng(file: File): Promise<PreparedBlueprintImage> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;

  try {
    const page = await pdf.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const longestSide = Math.max(baseViewport.width, baseViewport.height, 1);
    const desiredScale = Math.min(2.5, MAX_PDF_RENDER_DIM_PX / longestSide);
    const viewport = page.getViewport({ scale: Math.max(1, desiredScale) });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not create 2D canvas context for PDF conversion.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
    }).promise;

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error('Failed to encode rendered PDF page as PNG.'));
      }, 'image/png');
    });

    return {
      blob,
      widthPx: canvas.width,
      heightPx: canvas.height,
      originalName: file.name,
    };
  } finally {
    await pdf.destroy();
  }
}

export async function prepareBlueprintFile(file: File): Promise<PreparedBlueprintImage> {
  const lowerName = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
  if (isPdf) {
    return convertPdfPage1ToPng(file);
  }

  const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
  const looksLikeImage =
    allowedTypes.has(file.type.toLowerCase()) ||
    lowerName.endsWith('.png') ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.webp');

  if (!looksLikeImage) {
    throw new Error('Unsupported blueprint format. Upload PNG, JPEG, WebP, or PDF.');
  }

  const { widthPx, heightPx } = await readImageDimensions(file);
  return {
    blob: file,
    widthPx,
    heightPx,
    originalName: file.name,
  };
}
