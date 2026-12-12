import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CatalogCategory, ParametricRecipe } from '@house-plan/shared';
import type { MmPart } from './partsMm.js';

export type ExemplarFamily =
  | 'seating'
  | 'table'
  | 'storage'
  | 'bed'
  | 'lighting'
  | 'plant'
  | 'appliance'
  | 'fixture';

export interface PartExemplar {
  id: string;
  family: ExemplarFamily;
  name: string;
  category: CatalogCategory;
  recipe: ParametricRecipe;
  plan: string;
  parts: MmPart[];
}

/**
 * Shared JSON schema specification for the millimetre part list,
 * injected into all three part-producing prompts (scene extraction,
 * single-item extraction, and item enhancement).
 */
export const MM_PART_SCHEMA_DOC = `"plan": string (list the main components with counts and approximate mm sizes BEFORE writing parts),
"parts": [{
  "label"?: string,
  "shape": "box" | "rounded_box" | "cylinder" | "tapered_cylinder" | "sphere" | "dome" | "lathe" | "extrude" | "tube",
  "size"?: { "w": intMm, "h": intMm, "d": intMm },              // required for all shapes EXCEPT "tube"
  "at"?: { "x": intMm, "y": intMm, "z": intMm },                // part CENTRE in item-local mm; required EXCEPT "tube"
  "rot"?: { "x"?: deg, "y"?: deg, "z"?: deg },                  // degrees, applied x -> y -> z (see ROTATION below)
  "bevelMm"?: 0..80,
  "profile"?: [{ "r": intMm, "y": intMm }],                     // "lathe" only: radius & height from part's bottom (0..h)
  "polygon"?: [{ "x": intMm, "y": intMm }],                     // "extrude" only: XY silhouette centered on part, extruded along z
  "path"?: [{ "x": intMm, "y": intMm, "z": intMm }],            // "tube" only: ABSOLUTE item-local mm control points
  "radiusMm"?: intMm,                                           // "tube" only
  "color": "#RRGGBB",
  "roughness"?: 0..1,
  "metalness"?: 0..1,
  "opacity"?: 0.05..1,
  "role"?: "primary" | "accent" | "metal" | "glass" | "photo_surface" | "glow",
  "mirror"?: ("x" | "z")[],                                     // emit mirrored copies across x=0 and/or z=0
  "repeat"?: { "count": int, "step": { "x"?: intMm, "y"?: intMm, "z"?: intMm } },   // straight row: copies are moved, NOT turned
  "repeatPolar"?: { "count": int, "center"?: { "x": intMm, "z": intMm }, "startDeg"?: deg }  // circle around a vertical axis: copies are moved AND turned
}]`;

/**
 * Compact renderer rules sheet shared across all three part-producing prompts.
 */
export const PART_RULES_SHEET = `3D PART BUILDER RULES (strict):
- Frame & units: item-local integer millimetres (mm). Origin (0, 0, 0) is at the footprint centre on the floor: x = width (right +), y = up (floor = 0), z = depth (front = +z). "at" is the part CENTRE.
- Budget: <= 48 parts AFTER expanding mirror and repeat. Every part must rest on the floor (bottom <= 15 mm), touch another part (within 10 mm), or touch the item's back face (the wall) — NO floating parts.
- Shortcuts: use "mirror": ["x"] for left/right pairs (arms, handles, doors), "mirror": ["x", "z"] for 4 symmetrical legs/feet, "repeat": { "count", "step" } for straight rows (shelves, slats, drawers), and "repeatPolar": { "count", "center" } for anything arranged in a circle (office-chair star base spokes and casters, fan blades, pedestal-table legs, lamp arms, petals). With repeatPolar, write ONE copy pointing toward +z (front) from the centre and let the server place and turn the others.
- ROTATION (right-handed, item frame): "rot.y": +90 turns the part's front (+z) to face +x (right), and its +x side to face -z (back); "rot.y": -90 turns +z toward -x. "rot.x": +90 tips the part's top (+y) toward +z (front). "rot.z": +90 turns the part's +x side to point up (+y). Long horizontal members are easiest as "tube" (give both end points) or as a box already sized along x or z, which avoids rotation entirely.
- Primitives:
  * "tube" (with absolute mm "path" and "radiusMm"; omit "size"/"at") for rods, tubular frames, cords, handles, faucets, and vines.
  * "lathe" (with mm "profile": [{r, y}], y from part's bottom) for anything turned or round: lampshades, pots, bowls, vases, sinks, pedestals.
  * "extrude" (with mm "polygon": [{x, y}]) ONLY for silhouettes in a vertical XY plane (it extrudes along depth z). For flat horizontal shapes, use "cylinder", "rounded_box", or "lathe".
  * "rounded_box" (bevelMm 15-50) for cushions, pillows, padded arms, tabletops, and soft-edged cabinetry.
- Materials: metals render dark without reflections — keep metalness <= 0.5 and roughness 0.3-0.5. Fabric/upholstery roughness ~0.85-0.95. Use role "glow" ONLY on "lighting" items (bulbs/diffusers).
- Proportions & sizing: preserve true proportions from the photo, and match any known/measured dimensions first.
- Planning: first list the components with counts and sizes in "plan" (string), then write "parts".`;

const EXEMPLARS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'exemplars');

let cachedExemplars: PartExemplar[] | null = null;

export function loadAllExemplars(): PartExemplar[] {
  if (cachedExemplars) return cachedExemplars;
  if (!fs.existsSync(EXEMPLARS_DIR)) {
    cachedExemplars = [];
    return cachedExemplars;
  }
  const files = fs
    .readdirSync(EXEMPLARS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();

  const loaded: PartExemplar[] = [];
  for (const file of files) {
    const raw = fs.readFileSync(path.join(EXEMPLARS_DIR, file), 'utf8');
    const parsed = JSON.parse(raw) as PartExemplar;
    loaded.push(parsed);
  }
  cachedExemplars = loaded;
  return cachedExemplars;
}

export function familyForCategoryAndRecipe(
  category?: string,
  recipe?: string,
  hintText?: string,
): ExemplarFamily | null {
  const r = (recipe ?? '').toLowerCase();
  const c = (category ?? '').toLowerCase();
  const h = (hintText ?? '').toLowerCase();

  if (r === 'sofa' || r === 'armchair' || r === 'chair' || c === 'seating') return 'seating';
  if (r === 'dining_table' || r === 'coffee_table' || r === 'desk' || c === 'tables') return 'table';
  if (r === 'bed' || c === 'bedroom') {
    if (r === 'sideboard' || h.includes('dresser') || h.includes('wardrobe')) return 'storage';
    return 'bed';
  }
  if (r === 'lamp' || c === 'lighting') return 'lighting';
  if (r === 'plant' || c === 'plants') return 'plant';
  if (
    r === 'washer_dryer' ||
    r === 'fridge' ||
    r === 'oven_range' ||
    r === 'dishwasher' ||
    c === 'appliances' ||
    c === 'electronics'
  ) {
    return 'appliance';
  }
  if (
    r === 'wardrobe' ||
    r === 'bookshelf' ||
    r === 'tv_console' ||
    r === 'sideboard' ||
    r === 'vanity_sink' ||
    r.startsWith('kitchen_') ||
    c === 'storage' ||
    c === 'bathroom' ||
    c === 'kitchen'
  ) {
    return 'storage';
  }
  if (c === 'fixtures' || c === 'decor') return 'fixture';

  // Fallback keyword inference from hint/label
  if (/\b(sofa|couch|chair|stool|bench|armchair|ottoman)\b/.test(h)) return 'seating';
  if (/\b(table|desk|counter)\b/.test(h)) return 'table';
  if (/\b(wardrobe|cabinet|vanity|sink|shelf|bookshelf|bookcase|sideboard|dresser|credenza|console)\b/.test(h)) {
    return 'storage';
  }
  if (/\b(bed|mattress|nightstand|crib)\b/.test(h)) return 'bed';
  if (/\b(lamp|lantern|pendant|chandelier|sconce|light)\b/.test(h)) return 'lighting';
  if (/\b(plant|pothos|monstera|ficus|fern|planter|tree|cactus)\b/.test(h)) return 'plant';
  if (/\b(washer|dryer|fridge|oven|stove|dishwasher|fan|ac|microwave)\b/.test(h)) return 'appliance';
  if (/\b(curtain|drape|blind|slat|panel|radiator|mirror|door)\b/.test(h)) return 'fixture';

  return null;
}

export function selectExemplars(opts: {
  category?: string;
  recipe?: string;
  hintText?: string;
  maxCount?: number;
}): PartExemplar[] {
  const all = loadAllExemplars();
  if (all.length === 0) return [];
  const maxCount = Math.min(3, Math.max(1, opts.maxCount ?? 3));

  const family = familyForCategoryAndRecipe(opts.category, opts.recipe, opts.hintText);
  if (family) {
    const matching = all.filter((ex) => ex.family === family);
    if (matching.length > 0) {
      // Prioritize exact recipe match first
      const r = (opts.recipe ?? '').toLowerCase();
      const sorted = [...matching].sort((a, b) => {
        const aExact = a.recipe === r ? 1 : 0;
        const bExact = b.recipe === r ? 1 : 0;
        return bExact - aExact;
      });
      return sorted.slice(0, maxCount);
    }
  }

  // General fallback for multi-item scene extraction when family is unknown:
  // pick 3 diverse exemplars (seating, storage/vanity, lighting)
  const fallbackIds = ['seating-armchair', 'storage-vanity', 'lighting-lantern'];
  const picked: PartExemplar[] = [];
  for (const id of fallbackIds) {
    const found = all.find((ex) => ex.id === id);
    if (found) picked.push(found);
  }
  return picked.slice(0, maxCount);
}

export function formatExemplarsForPrompt(exemplars: PartExemplar[]): string {
  if (exemplars.length === 0) return '';
  const blocks = exemplars.map((ex) => {
    const compact = JSON.stringify({
      name: ex.name,
      category: ex.category,
      recipe: ex.recipe,
      plan: ex.plan,
      parts: ex.parts,
    });
    return `Example (${ex.family} — ${ex.name}):\n${compact}`;
  });
  return `WORKED EXAMPLES (millimetre format):\n${blocks.join('\n\n')}`;
}
