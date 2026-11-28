import * as THREE from 'three';
import { computeWorldUvRepeat, type MaterialPack } from '@house-plan/shared';

const textureCache = new Map<string, THREE.Texture>();

function shadeHex(hex: string, delta: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return hex;
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + delta));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + delta));
  const b = Math.max(0, Math.min(255, (num & 255) + delta));
  return `rgb(${r}, ${g}, ${b})`;
}

function createProceduralCanvasTexture(pack: MaterialPack): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new THREE.CanvasTexture(canvas);
  }

  const base = pack.colorHex || '#EDEAE4';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle deterministic speckle for architectural realism
  let seed = 0;
  for (let i = 0; i < pack.id.length; i++) {
    seed = (seed * 31 + pack.id.charCodeAt(i)) >>> 0;
  }
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (pack.category === 'wood') {
    const planks = 4;
    const plankH = 512 / planks;
    for (let p = 0; p < planks; p++) {
      const shade = Math.round((rand() - 0.5) * 16);
      ctx.fillStyle = shadeHex(base, shade);
      ctx.fillRect(0, p * plankH, 512, plankH);

      // Fine wood grain lines
      ctx.strokeStyle = shadeHex(base, shade - 14);
      ctx.globalAlpha = 0.22;
      for (let g = 0; g < 18; g++) {
        const y = p * plankH + rand() * plankH;
        ctx.lineWidth = 1 + rand() * 1.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(170, y + (rand() - 0.5) * 8, 340, y + (rand() - 0.5) * 8, 512, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Plank bevel seam
      ctx.fillStyle = shadeHex(base, -28);
      ctx.fillRect(0, p * plankH, 512, 2);
      const staggerX = Math.round(((p * 173 + 90) % 420) + 40);
      ctx.fillRect(staggerX, p * plankH, 2, plankH);
    }
  } else if (pack.category === 'tile' || pack.category === 'stone') {
    // Mineral clouding
    for (let i = 0; i < 180; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 6 + rand() * 32;
      ctx.fillStyle = shadeHex(base, Math.round((rand() - 0.5) * 18));
      ctx.globalAlpha = 0.08;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Subtle stone veins
    if (pack.category === 'stone') {
      ctx.strokeStyle = shadeHex(base, -22);
      ctx.globalAlpha = 0.14;
      for (let v = 0; v < 5; v++) {
        ctx.lineWidth = 1 + rand() * 2;
        ctx.beginPath();
        ctx.moveTo(rand() * 512, 0);
        ctx.bezierCurveTo(rand() * 512, 170, rand() * 512, 340, rand() * 512, 512);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Grout border scaled to real tile dimensions
    if (pack.groutWidthMm > 0) {
      const groutPxX = Math.max(2, Math.round((pack.groutWidthMm / Math.max(100, pack.tileWidthMm)) * 512));
      const groutPxY = Math.max(2, Math.round((pack.groutWidthMm / Math.max(100, pack.tileHeightMm)) * 512));
      ctx.fillStyle = pack.groutColorHex || '#D1CCC3';
      ctx.fillRect(0, 0, 512, groutPxY);
      ctx.fillRect(0, 0, groutPxX, 512);
      // Subtle bevel edge next to grout
      ctx.fillStyle = shadeHex(base, -12);
      ctx.fillRect(groutPxX, groutPxY, 512 - groutPxX, 1);
      ctx.fillRect(groutPxX, groutPxY, 1, 512 - groutPxY);
    }
  } else if (pack.category === 'fabric') {
    ctx.fillStyle = shadeHex(base, -10);
    ctx.globalAlpha = 0.18;
    for (let y = 0; y < 512; y += 6) {
      ctx.fillRect(0, y, 512, 2);
    }
    for (let x = 0; x < 512; x += 6) {
      ctx.fillRect(x, 0, 2, 512);
    }
    ctx.globalAlpha = 1;
  } else if (pack.category === 'metal') {
    for (let y = 0; y < 512; y += 2) {
      ctx.fillStyle = shadeHex(base, Math.round((rand() - 0.5) * 16));
      ctx.globalAlpha = 0.25;
      ctx.fillRect(0, y, 512, 1);
    }
    ctx.globalAlpha = 1;
  } else {
    // Plaster / paint / wallpaper fine matte micro-grain
    for (let i = 0; i < 400; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      ctx.fillStyle = shadeHex(base, Math.round((rand() - 0.5) * 10));
      ctx.globalAlpha = 0.12;
      ctx.fillRect(x, y, 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.repeat.set(
    computeWorldUvRepeat(1000, pack.tileWidthMm),
    computeWorldUvRepeat(1000, pack.tileHeightMm),
  );
  tex.needsUpdate = true;
  return tex;
}

function getOrLoadTextureForPack(pack: MaterialPack): THREE.Texture {
  const key = [
    pack.id,
    pack.diffuseUrl ?? 'proc',
    pack.colorHex,
    pack.tileWidthMm,
    pack.tileHeightMm,
    pack.groutWidthMm,
    pack.groutColorHex,
  ].join('|');

  const cached = textureCache.get(key);
  if (cached) return cached;

  if (pack.diffuseUrl) {
    // Start with procedural placeholder canvas, then swap in loaded photo with optional grout frame
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = pack.colorHex || '#DFD6C5';
      ctx.fillRect(0, 0, 512, 512);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.repeat.set(
      computeWorldUvRepeat(1000, pack.tileWidthMm),
      computeWorldUvRepeat(1000, pack.tileHeightMm),
    );
    tex.needsUpdate = true;
    textureCache.set(key, tex);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!ctx) return;
      ctx.clearRect(0, 0, 512, 512);
      ctx.drawImage(img, 0, 0, 512, 512);
      if (pack.groutWidthMm > 0) {
        const groutPxX = Math.max(2, Math.round((pack.groutWidthMm / Math.max(100, pack.tileWidthMm)) * 512));
        const groutPxY = Math.max(2, Math.round((pack.groutWidthMm / Math.max(100, pack.tileHeightMm)) * 512));
        ctx.fillStyle = pack.groutColorHex || '#D1CCC3';
        ctx.fillRect(0, 0, 512, groutPxY);
        ctx.fillRect(0, 0, groutPxX, 512);
      }
      tex.needsUpdate = true;
    };
    img.src = pack.diffuseUrl;
    return tex;
  }

  const procTex = createProceduralCanvasTexture(pack);
  textureCache.set(key, procTex);
  return procTex;
}

export function createPbrMaterialFromPack(
  pack: MaterialPack | null | undefined,
  options?: {
    fallbackColor?: string;
    fallbackRoughness?: number;
    fallbackMetalness?: number;
    tintHex?: string | null;
    opacity?: number;
    transparent?: boolean;
  },
): THREE.MeshStandardMaterial {
  if (!pack) {
    return new THREE.MeshStandardMaterial({
      color: options?.tintHex ?? options?.fallbackColor ?? '#EDEAE4',
      roughness: options?.fallbackRoughness ?? 0.88,
      metalness: options?.fallbackMetalness ?? 0.0,
      transparent: options?.transparent ?? false,
      opacity: options?.opacity ?? 1,
    });
  }

  const map = getOrLoadTextureForPack(pack);
  return new THREE.MeshStandardMaterial({
    color: options?.tintHex ?? '#FFFFFF',
    map,
    roughness: pack.roughness,
    metalness: pack.metalness,
    transparent: options?.transparent ?? false,
    opacity: options?.opacity ?? 1,
  });
}
