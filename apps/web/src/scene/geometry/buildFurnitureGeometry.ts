import * as THREE from 'three';
import type { PlacedItem } from '@house-plan/shared';

const MM_TO_M = 0.001;

export interface FurniturePart {
  geometry: THREE.BufferGeometry;
  color: string;
  roughness: number;
  metalness: number;
  opacity?: number;
  transparent?: boolean;
}

function makeBox(
  wM: number,
  hM: number,
  dM: number,
  cxM: number,
  cyM: number,
  czM: number,
): THREE.BufferGeometry {
  const safeW = Math.max(0.015, wM);
  const safeH = Math.max(0.015, hM);
  const safeD = Math.max(0.015, dM);
  const geom = new THREE.BoxGeometry(safeW, safeH, safeD);
  geom.translate(cxM, cyM, czM);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function addPart(
  parts: FurniturePart[],
  wM: number,
  hM: number,
  dM: number,
  cxM: number,
  cyM: number,
  czM: number,
  color: string,
  roughness = 0.78,
  metalness = 0.04,
  opacity?: number,
): void {
  parts.push({
    geometry: makeBox(wM, hM, dM, cxM, cyM, czM),
    color,
    roughness,
    metalness,
    opacity,
    transparent: opacity !== undefined && opacity < 1,
  });
}

function addFourLegs(
  parts: FurniturePart[],
  wM: number,
  dM: number,
  legH: number,
  legSize: number,
  inset: number,
  color: string,
): void {
  const ox = Math.max(legSize * 0.6, wM * 0.5 - inset - legSize * 0.5);
  const oz = Math.max(legSize * 0.6, dM * 0.5 - inset - legSize * 0.5);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addPart(parts, legSize, legH, legSize, sx * ox, legH * 0.5, sz * oz, color, 0.72, 0.05);
    }
  }
}

export function buildFurnitureParts(
  item: Pick<PlacedItem, 'recipe' | 'widthMm' | 'depthMm' | 'heightMm' | 'primaryColor' | 'accentColor'>,
): FurniturePart[] {
  const wM = Math.max(0.08, item.widthMm * MM_TO_M);
  const dM = Math.max(0.08, item.depthMm * MM_TO_M);
  const hM = Math.max(0.08, item.heightMm * MM_TO_M);
  const primary = item.primaryColor || '#E4DDD2';
  const accent = item.accentColor || '#C7A27C';
  const parts: FurniturePart[] = [];

  switch (item.recipe) {
    case 'sofa':
    case 'armchair': {
      const legH = Math.min(0.14, hM * 0.17);
      const seatH = Math.min(0.24, hM * 0.3);
      const armW = Math.min(0.16, wM * 0.14);
      const backD = Math.min(0.2, dM * 0.24);
      addFourLegs(parts, wM, dM, legH, 0.05, 0.05, accent);
      // Upholstered base platform
      addPart(parts, wM, 0.12, dM, 0, legH + 0.06, 0, accent, 0.76, 0.02);
      // Seat cushion spanning inner width
      addPart(
        parts,
        Math.max(0.1, wM - armW * 2),
        seatH,
        Math.max(0.1, dM - backD * 0.5),
        0,
        legH + 0.12 + seatH * 0.5,
        backD * 0.25,
        primary,
        0.88,
      );
      // Backrest at -Z
      addPart(
        parts,
        wM,
        Math.max(0.15, hM - legH),
        backD,
        0,
        legH + (hM - legH) * 0.5,
        -dM * 0.5 + backD * 0.5,
        primary,
        0.88,
      );
      // Left & right armrests
      const armH = Math.min(hM * 0.72, legH + seatH + 0.24);
      addPart(parts, armW, armH - legH, dM, -wM * 0.5 + armW * 0.5, legH + (armH - legH) * 0.5, 0, primary, 0.88);
      addPart(parts, armW, armH - legH, dM, wM * 0.5 - armW * 0.5, legH + (armH - legH) * 0.5, 0, primary, 0.88);
      break;
    }

    case 'bed': {
      const legH = 0.12;
      const frameH = 0.2;
      const mattressH = Math.min(0.26, hM * 0.28);
      const headD = Math.min(0.14, dM * 0.08);
      addFourLegs(parts, wM, dM, legH, 0.06, 0.06, accent);
      // Platform frame
      addPart(parts, wM, frameH, dM, 0, legH + frameH * 0.5, 0, accent, 0.72, 0.03);
      // Headboard along -Z
      addPart(parts, wM, hM - legH, headD, 0, legH + (hM - legH) * 0.5, -dM * 0.5 + headD * 0.5, primary, 0.84);
      // Mattress
      const matY = legH + frameH;
      const matD = Math.max(0.4, dM - headD);
      addPart(parts, wM * 0.96, mattressH, matD, 0, matY + mattressH * 0.5, headD * 0.5, '#FAF8F5', 0.9);
      // Twin pillows
      const pillowW = Math.min(0.62, wM * 0.34);
      const pillowD = Math.min(0.38, matD * 0.24);
      const pillowY = matY + mattressH + 0.05;
      addPart(parts, pillowW, 0.1, pillowD, -wM * 0.22, pillowY, -dM * 0.5 + headD + pillowD * 0.65, primary, 0.9);
      addPart(parts, pillowW, 0.1, pillowD, wM * 0.22, pillowY, -dM * 0.5 + headD + pillowD * 0.65, primary, 0.9);
      break;
    }

    case 'dining_table':
    case 'coffee_table':
    case 'desk': {
      const topH = Math.min(0.055, hM * 0.15);
      const legH = Math.max(0.04, hM - topH);
      const legSize = item.recipe === 'coffee_table' ? 0.04 : 0.055;
      addFourLegs(parts, wM, dM, legH, legSize, 0.06, accent);
      addPart(parts, wM, topH, dM, 0, hM - topH * 0.5, 0, primary, 0.68, 0.05);
      if (item.recipe === 'desk') {
        // Subtle under-desk modesty drawer apron
        addPart(parts, wM * 0.86, 0.07, dM * 0.84, 0, hM - topH - 0.035, 0, accent, 0.72);
      }
      break;
    }

    case 'chair': {
      const seatY = hM * 0.52;
      const seatH = 0.045;
      const legSize = 0.036;
      addFourLegs(parts, wM, dM, seatY - seatH * 0.5, legSize, 0.03, primary);
      addPart(parts, wM, seatH, dM, 0, seatY, 0, accent, 0.84);
      addPart(parts, wM, hM - seatY, 0.045, 0, seatY + (hM - seatY) * 0.5, -dM * 0.5 + 0.025, primary, 0.72);
      break;
    }

    case 'wardrobe':
    case 'kitchen_tall_cabinet': {
      const plinthH = 0.08;
      const doorD = 0.024;
      const bodyD = Math.max(0.1, dM - doorD);
      addPart(parts, wM * 0.96, plinthH, bodyD * 0.92, 0, plinthH * 0.5, -doorD * 0.5, '#6B655D', 0.85);
      addPart(parts, wM, hM - plinthH, bodyD, 0, plinthH + (hM - plinthH) * 0.5, -doorD * 0.5, primary, 0.78);
      // Split front doors + vertical handles
      const leaves = wM > 1.3 ? 3 : 2;
      const leafW = wM / leaves;
      for (let i = 0; i < leaves; i++) {
        const lx = -wM * 0.5 + leafW * (i + 0.5);
        addPart(parts, leafW - 0.008, hM - plinthH - 0.02, doorD, lx, plinthH + (hM - plinthH) * 0.5, dM * 0.5 - doorD * 0.5, primary, 0.72);
        addPart(parts, 0.018, 0.22, 0.018, lx + leafW * 0.34, Math.min(hM - 0.2, 1.15), dM * 0.5 - 0.005, accent, 0.45, 0.3);
      }
      break;
    }

    case 'tv_console':
    case 'bookshelf': {
      const plinthH = 0.07;
      const sideT = 0.035;
      addPart(parts, wM * 0.94, plinthH, dM * 0.88, 0, plinthH * 0.5, 0, accent, 0.78);
      addPart(parts, sideT, hM - plinthH, dM, -wM * 0.5 + sideT * 0.5, plinthH + (hM - plinthH) * 0.5, 0, primary, 0.72);
      addPart(parts, sideT, hM - plinthH, dM, wM * 0.5 - sideT * 0.5, plinthH + (hM - plinthH) * 0.5, 0, primary, 0.72);
      addPart(parts, wM, hM - plinthH, 0.024, 0, plinthH + (hM - plinthH) * 0.5, -dM * 0.5 + 0.012, accent, 0.78);
      const shelfCount = item.recipe === 'bookshelf' ? 5 : 2;
      const innerW = Math.max(0.08, wM - sideT * 2);
      for (let s = 0; s < shelfCount; s++) {
        const sy = plinthH + ((hM - plinthH - 0.03) * s) / Math.max(1, shelfCount - 1) + 0.015;
        addPart(parts, innerW, 0.03, dM, 0, sy, 0, primary, 0.72);
      }
      if (item.recipe === 'tv_console') {
        addPart(parts, innerW * 0.6, hM - plinthH - 0.06, dM * 0.86, 0, plinthH + (hM - plinthH) * 0.5, 0, accent, 0.78);
      }
      break;
    }

    case 'kitchen_base_cabinet':
    case 'kitchen_island': {
      const toeH = 0.1;
      const topH = 0.045;
      const carcassD = Math.max(0.1, dM - 0.03);
      addPart(parts, wM * 0.96, toeH, carcassD * 0.86, 0, toeH * 0.5, -0.015, '#57534E', 0.85);
      addPart(parts, wM * 0.98, Math.max(0.05, hM - toeH - topH), carcassD, 0, toeH + (hM - toeH - topH) * 0.5, 0, primary, 0.72);
      addPart(parts, wM, topH, dM, 0, hM - topH * 0.5, 0, accent, 0.45, 0.06);
      break;
    }

    case 'kitchen_wall_cabinet': {
      const doorD = 0.022;
      addPart(parts, wM, hM, Math.max(0.06, dM - doorD), 0, hM * 0.5, -doorD * 0.5, primary, 0.75);
      addPart(parts, wM - 0.01, hM - 0.01, doorD, 0, hM * 0.5, dM * 0.5 - doorD * 0.5, accent, 0.68);
      break;
    }

    case 'fridge': {
      const baseH = 0.04;
      const doorD = 0.045;
      const bodyD = Math.max(0.12, dM - doorD);
      addPart(parts, wM * 0.96, baseH, bodyD * 0.92, 0, baseH * 0.5, -doorD * 0.5, accent, 0.6, 0.4);
      addPart(parts, wM, hM - baseH, bodyD, 0, baseH + (hM - baseH) * 0.5, -doorD * 0.5, primary, 0.36, 0.45);
      addPart(parts, wM * 0.485, hM - baseH - 0.02, doorD, -wM * 0.25, baseH + (hM - baseH) * 0.5, dM * 0.5 - doorD * 0.5, primary, 0.32, 0.5);
      addPart(parts, wM * 0.485, hM - baseH - 0.02, doorD, wM * 0.25, baseH + (hM - baseH) * 0.5, dM * 0.5 - doorD * 0.5, primary, 0.32, 0.5);
      break;
    }

    case 'oven_range': {
      const topH = 0.04;
      addPart(parts, wM, hM - topH, dM, 0, (hM - topH) * 0.5, 0, primary, 0.4, 0.4);
      addPart(parts, wM, topH, dM, 0, hM - topH * 0.5, 0, accent, 0.22, 0.25);
      // Smoked oven glass + handle on front
      addPart(parts, wM * 0.78, hM * 0.46, 0.024, 0, hM * 0.44, dM * 0.5 - 0.008, '#262422', 0.18, 0.3);
      addPart(parts, wM * 0.72, 0.025, 0.032, 0, hM * 0.72, dM * 0.5 - 0.012, accent, 0.35, 0.55);
      break;
    }

    case 'dishwasher':
    case 'washer_dryer': {
      addPart(parts, wM, hM, dM, 0, hM * 0.5, 0, primary, 0.5, 0.2);
      addPart(parts, wM * 0.92, 0.11, 0.02, 0, hM - 0.075, dM * 0.5 - 0.008, accent, 0.4, 0.3);
      if (item.recipe === 'washer_dryer') {
        addPart(parts, wM * 0.55, hM * 0.46, 0.025, 0, hM * 0.45, dM * 0.5 - 0.008, '#4A4640', 0.25, 0.35);
      }
      break;
    }

    case 'toilet': {
      const tankD = Math.min(0.2, dM * 0.34);
      const seatH = Math.min(0.42, hM * 0.54);
      addPart(parts, wM, hM, tankD, 0, hM * 0.5, -dM * 0.5 + tankD * 0.5, primary, 0.28, 0.05);
      addPart(parts, wM * 0.92, seatH, dM - tankD * 0.6, 0, seatH * 0.5, tankD * 0.3, primary, 0.28, 0.05);
      addPart(parts, wM * 0.88, 0.035, Math.max(0.18, dM - tankD), 0, seatH + 0.018, tankD * 0.4, accent, 0.32);
      break;
    }

    case 'vanity_sink': {
      const plinthH = 0.08;
      const topH = 0.055;
      const faucetH = 0.12;
      const cabinetH = Math.max(0.2, hM - plinthH - topH - faucetH);
      addPart(parts, wM * 0.92, plinthH, dM * 0.86, 0, plinthH * 0.5, 0, '#57534E', 0.85);
      addPart(parts, wM, cabinetH, dM, 0, plinthH + cabinetH * 0.5, 0, primary, 0.74);
      addPart(parts, wM, topH, dM, 0, plinthH + cabinetH + topH * 0.5, 0, accent, 0.26, 0.05);
      addPart(parts, 0.04, faucetH, 0.08, 0, hM - faucetH * 0.5, -dM * 0.34, '#8C877E', 0.25, 0.65);
      break;
    }

    case 'bathtub': {
      const wallT = 0.08;
      addPart(parts, wM, hM * 0.24, dM, 0, hM * 0.12, 0, primary, 0.26);
      addPart(parts, wM, hM, wallT, 0, hM * 0.5, -dM * 0.5 + wallT * 0.5, primary, 0.26);
      addPart(parts, wM, hM, wallT, 0, hM * 0.5, dM * 0.5 - wallT * 0.5, primary, 0.26);
      addPart(parts, wallT, hM, dM, -wM * 0.5 + wallT * 0.5, hM * 0.5, 0, primary, 0.26);
      addPart(parts, wallT, hM, dM, wM * 0.5 - wallT * 0.5, hM * 0.5, 0, primary, 0.26);
      break;
    }

    case 'shower_enclosure': {
      const trayH = 0.07;
      addPart(parts, wM, trayH, dM, 0, trayH * 0.5, 0, primary, 0.55);
      // Chrome frame corner & two tempered glass panels
      addPart(parts, 0.035, hM, 0.035, wM * 0.5 - 0.02, hM * 0.5, dM * 0.5 - 0.02, '#8C877E', 0.3, 0.6);
      addPart(parts, wM, hM - trayH, 0.02, 0, trayH + (hM - trayH) * 0.5, dM * 0.5 - 0.01, accent, 0.14, 0.1, 0.28);
      addPart(parts, 0.02, hM - trayH, dM, wM * 0.5 - 0.01, trayH + (hM - trayH) * 0.5, 0, accent, 0.14, 0.1, 0.28);
      break;
    }

    case 'lamp': {
      const baseH = hM * 0.26;
      const shadeH = hM * 0.44;
      addPart(parts, wM * 0.52, baseH, dM * 0.52, 0, baseH * 0.5, 0, accent, 0.72);
      addPart(parts, wM * 0.14, hM * 0.4, dM * 0.14, 0, baseH + hM * 0.18, 0, accent, 0.4, 0.4);
      addPart(parts, wM, shadeH, dM, 0, hM - shadeH * 0.5, 0, primary, 0.88);
      break;
    }

    case 'generic_box':
    default: {
      const plinthH = Math.min(0.05, hM * 0.1);
      addPart(parts, wM * 0.94, plinthH, dM * 0.94, 0, plinthH * 0.5, 0, '#6B655D', 0.85);
      addPart(parts, wM, Math.max(0.03, hM - plinthH), dM, 0, plinthH + (hM - plinthH) * 0.5, 0, primary, 0.76);
      addPart(parts, wM * 0.96, 0.02, dM * 0.96, 0, hM - 0.01, 0, accent, 0.72);
      break;
    }
  }

  return parts;
}
