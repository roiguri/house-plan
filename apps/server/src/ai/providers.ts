import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type Database from 'better-sqlite3';
import {
  AutoTraceWallsProposalSchema,
  CleanExtractResultSchema,
  DetectedSceneItemSchema,
  DoorMatchProposalSchema,
  EnhanceCatalogItemProposalSchema,
  SceneDetectionResultSchema,
  VisionItemProposalSchema,
  VisionSceneProposalSchema,
  WindowMatchProposalSchema,
  bboxFromGeminiBox2D,
  bboxFromQuadNorm,
  prefersPhotoMappedMode,
  quadFromBBoxNorm,
  quadFromGeminiQuad2D,
  type AiProvidersStatus,
  type AutoTraceWallsProposal,
  type CatalogCategory,
  type CatalogItem,
  type CleanExtractMode,
  type CleanExtractResult,
  type CompoundPart,
  type DetectedSceneItem,
  type DimensionSource,
  type DoorMatchProposal,
  type EnhanceCatalogItemProposal,
  type KnownDimensions,
  type ModelAssetConfig,
  type NormalizedBBox2D,
  type NormalizedQuad2D,
  type SceneDetectionResult,
  type VisionItemProposal,
  type VisionSceneProposal,
  type WindowMatchProposal,
} from '@house-plan/shared';
import { buildMockSculptedGlb, inspectGlbBuffer } from '../assets/glbUtils.js';
import {
  compoundToMmParts,
  formatIssuesForRepair,
  formatIssuesForWarnings,
  mmPartsToCompound,
  shouldTriggerRepair,
  type MmPart,
  type PartIssue,
} from './partsMm.js';
import {
  MM_PART_SCHEMA_DOC,
  PART_RULES_SHEET,
  formatExemplarsForPrompt,
  selectExemplars,
} from './partRules.js';
import {
  lookupProductSpecs,
  resolveDimensions,
  sanitizeHttpsUrls,
  type ProductSpecLookupInput,
} from './specLookup.js';

export type GeminiJsonCaller = (
  prompt: string,
  image?:
    | { buffer: Buffer; mimeType: string }
    | Array<{ buffer: Buffer; mimeType: string }>,
) => Promise<unknown>;

const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
const DEFAULT_GEMINI_IMAGE_MODEL = 'gemini-3.1-flash-image';

function stripNullProperties(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripNullProperties);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== null && v !== undefined) {
        out[k] = stripNullProperties(v);
      }
    }
    return out;
  }
  return value;
}

function withDefaultMockRegion(prop: VisionItemProposal): VisionItemProposal {
  if (prop.bboxNorm && (prop.recommendedMode !== 'photo_mapped' || prop.surfaceQuadNorm)) {
    return prop;
  }
  let surfaceQuadNorm = prop.surfaceQuadNorm;
  if (!surfaceQuadNorm && (prop.recipe === 'rug' || prop.recipe === 'wall_art' || prop.recipe === 'mirror')) {
    surfaceQuadNorm =
      prop.recipe === 'rug'
        ? [
            { x: 0.14, y: 0.24 },
            { x: 0.86, y: 0.24 },
            { x: 0.92, y: 0.86 },
            { x: 0.08, y: 0.86 },
          ]
        : [
            { x: 0.15, y: 0.12 },
            { x: 0.85, y: 0.12 },
            { x: 0.85, y: 0.88 },
            { x: 0.15, y: 0.88 },
          ];
  }
  const bboxNorm =
    prop.bboxNorm ??
    (surfaceQuadNorm
      ? bboxFromQuadNorm(surfaceQuadNorm)
      : { xMin: 0.12, yMin: 0.14, xMax: 0.88, yMax: 0.88 });
  return VisionItemProposalSchema.parse({
    ...prop,
    bboxNorm,
    surfaceQuadNorm,
  });
}

export function getAiProvidersStatus(): AiProvidersStatus {
  const forceMock = process.env.HOUSE_PLAN_AI_MOCK === '1';
  const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  const geminiModel = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const geminiImageModel =
    process.env.GEMINI_IMAGE_MODEL?.trim() || DEFAULT_GEMINI_IMAGE_MODEL;
  const geminiConfigured = !forceMock && geminiKey.length > 0;

  const falKey = process.env.FAL_KEY?.trim() ?? '';
  const tripoKey = process.env.TRIPO_API_KEY?.trim() ?? '';
  const meshyKey = process.env.MESHY_API_KEY?.trim() ?? '';
  const pref = (process.env.IMAGE_TO_3D_PROVIDER?.trim().toLowerCase() ?? '') as string;

  let imageTo3DProvider: 'fal' | 'tripo' | 'meshy' | 'mock' = 'mock';
  let imageTo3DConfigured = false;

  if (!forceMock) {
    if ((pref === 'fal' || !pref) && falKey) {
      imageTo3DProvider = 'fal';
      imageTo3DConfigured = true;
    } else if ((pref === 'tripo' || !pref) && tripoKey) {
      imageTo3DProvider = 'tripo';
      imageTo3DConfigured = true;
    } else if ((pref === 'meshy' || !pref) && meshyKey) {
      imageTo3DProvider = 'meshy';
      imageTo3DConfigured = true;
    }
  }

  return {
    geminiConfigured,
    geminiModel,
    geminiImageModel,
    imageTo3DProvider,
    imageTo3DConfigured,
    mockFallbackActive: !geminiConfigured || !imageTo3DConfigured,
  };
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

async function callGeminiJson(
  prompt: string,
  image?:
    | { buffer: Buffer; mimeType: string }
    | Array<{ buffer: Buffer; mimeType: string }>,
): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  const imageList = Array.isArray(image) ? image : image ? [image] : [];
  for (const img of imageList) {
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.buffer.toString('base64'),
      },
    });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini API returned an empty response payload.');
  }
  return JSON.parse(stripJsonFences(text)) as unknown;
}

const FALLBACK_1X1_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

function extFromMimeType(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('jpeg') || lower.includes('jpg')) return '.jpg';
  if (lower.includes('webp')) return '.webp';
  return '.png';
}

async function callGeminiImageEdit(
  prompt: string,
  image: { buffer: Buffer; mimeType: string },
): Promise<{ buffer: Buffer; mimeType: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_IMAGE_MODEL?.trim() || DEFAULT_GEMINI_IMAGE_MODEL;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: image.mimeType,
                data: image.buffer.toString('base64'),
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['IMAGE'],
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini Image API HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { mimeType?: string; data?: string };
          inline_data?: { mime_type?: string; data?: string };
          text?: string;
        }>;
      };
    }>;
  };

  const parts = data.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    const inline = part.inlineData ?? part.inline_data;
    const b64 = inline?.data;
    const mime =
      part.inlineData?.mimeType ?? part.inline_data?.mime_type ?? 'image/png';
    if (b64 && b64.length > 0) {
      return {
        buffer: Buffer.from(b64, 'base64'),
        mimeType: mime,
      };
    }
  }

  const fallbackText = parts.find((p) => p.text)?.text ?? '';
  throw new Error(
    `Gemini Image API returned no image output${fallbackText ? `: ${fallbackText.slice(0, 160)}` : '.'}`,
  );
}

function buildMockSideboardParts(primary: string, accent: string): CompoundPart[] {
  const mmParts: MmPart[] = [
    { label: 'Plinth Frame', shape: 'box', size: { w: 1690, h: 110, d: 396 }, at: { x: 0, y: 55, z: 0 }, color: accent, roughness: 0.65, metalness: 0.15, role: 'accent' },
    { label: 'Cabinet Carcass', shape: 'rounded_box', size: { w: 1790, h: 635, d: 422 }, at: { x: 0, y: 428, z: -10 }, bevelMm: 10, color: primary, roughness: 0.72, metalness: 0.04, role: 'primary' },
    { label: 'Door', shape: 'rounded_box', size: { w: 560, h: 590, d: 22 }, at: { x: -575, y: 428, z: 212 }, bevelMm: 6, color: primary, roughness: 0.68, metalness: 0.04, role: 'primary', repeat: { count: 3, step: { x: 575 } } },
    { label: 'Top Tray', shape: 'rounded_box', size: { w: 1800, h: 36, d: 450 }, at: { x: 0, y: 762, z: 0 }, bevelMm: 6, color: accent, roughness: 0.58, metalness: 0.06, role: 'accent' },
  ];
  return mmPartsToCompound(mmParts, { category: 'storage' }).compoundParts;
}

function buildMockArmchairParts(primary: string, accent: string): CompoundPart[] {
  const mmParts: MmPart[] = [
    { label: 'Oak Leg', shape: 'tapered_cylinder', size: { w: 50, h: 190, d: 50 }, at: { x: 312, y: 95, z: 318 }, color: accent, roughness: 0.65, metalness: 0.05, role: 'accent', mirror: ['x', 'z'] },
    { label: 'Seat Cushion', shape: 'rounded_box', size: { w: 720, h: 205, d: 705 }, at: { x: 0, y: 292, z: 34 }, bevelMm: 35, color: primary, roughness: 0.9, metalness: 0.02, role: 'primary' },
    { label: 'Curved Backrest', shape: 'rounded_box', size: { w: 770, h: 426, d: 218 }, at: { x: 0, y: 570, z: -285 }, bevelMm: 35, color: primary, roughness: 0.9, metalness: 0.02, role: 'primary' },
    { label: 'Arm', shape: 'rounded_box', size: { w: 122, h: 300, d: 688 }, at: { x: 344, y: 434, z: 0 }, bevelMm: 28, color: accent, roughness: 0.72, metalness: 0.04, role: 'accent', mirror: ['x'] },
  ];
  return mmPartsToCompound(mmParts, { category: 'seating' }).compoundParts;
}

function buildMockSofaParts(primary: string, accent: string): CompoundPart[] {
  const mmParts: MmPart[] = [
    { label: 'Leg', shape: 'tapered_cylinder', size: { w: 64, h: 128, d: 64 }, at: { x: 946, y: 64, z: 376 }, color: accent, roughness: 0.65, metalness: 0.06, role: 'accent', mirror: ['x', 'z'] },
    { label: 'Base Rail', shape: 'rounded_box', size: { w: 2064, h: 96, d: 864 }, at: { x: 0, y: 160, z: 0 }, bevelMm: 12, color: accent, roughness: 0.68, metalness: 0.04, role: 'accent' },
    { label: 'Seat Cushion', shape: 'rounded_box', size: { w: 880, h: 200, d: 734 }, at: { x: 452, y: 312, z: 66 }, bevelMm: 36, color: primary, roughness: 0.9, metalness: 0.02, role: 'primary', mirror: ['x'] },
    { label: 'Back Cushion', shape: 'rounded_box', size: { w: 1850, h: 384, d: 226 }, at: { x: 0, y: 576, z: -330 }, bevelMm: 36, color: primary, roughness: 0.9, metalness: 0.02, role: 'primary' },
    { label: 'Arm', shape: 'rounded_box', size: { w: 258, h: 448, d: 902 }, at: { x: 946, y: 368, z: 0 }, bevelMm: 26, color: primary, roughness: 0.9, metalness: 0.02, role: 'primary', mirror: ['x'] },
  ];
  return mmPartsToCompound(mmParts, { category: 'seating' }).compoundParts;
}

function buildMockLampParts(primary: string, accent: string): CompoundPart[] {
  const mmParts: MmPart[] = [
    { label: 'Brass Base', shape: 'cylinder', size: { w: 172, h: 76, d: 172 }, at: { x: 0, y: 38, z: 0 }, color: accent, roughness: 0.34, metalness: 0.48, role: 'metal' },
    { label: 'Stem', shape: 'cylinder', size: { w: 36, h: 248, d: 36 }, at: { x: 0, y: 190, z: 0 }, color: accent, roughness: 0.34, metalness: 0.48, role: 'metal' },
    { label: 'Shade', shape: 'sphere', size: { w: 360, h: 248, d: 360 }, at: { x: 0, y: 416, z: 0 }, color: primary, roughness: 0.85, metalness: 0.02, role: 'primary' },
  ];
  return mmPartsToCompound(mmParts, { category: 'lighting' }).compoundParts;
}

function buildMockProposal(input: {
  photoUrl?: string;
  hintText?: string;
  originalFileName?: string;
}): VisionItemProposal {
  const text = `${input.hintText ?? ''} ${input.originalFileName ?? ''}`.toLowerCase();

  if (text.includes('rug') || text.includes('carpet')) {
    return VisionItemProposalSchema.parse({
      name: 'Woven Wool Area Rug (240 × 170 cm)',
      category: 'decor',
      recommendedMode: 'photo_mapped',
      recipe: 'rug',
      mountType: 'floor',
      widthMm: 2400,
      depthMm: 1700,
      heightMm: 20,
      defaultElevationMm: 0,
      primaryColor: '#DDD5C7',
      accentColor: '#9C8D79',
      materialSpec: 'Flat-Woven New Zealand Wool · Photo-Mapped Surface',
      priceCents: 38_000,
      currency: 'EUR',
      brand: 'Nordic Loom',
      clearanceZones: {},
      compoundParts: [],
      photoTextureUrl: input.photoUrl,
      sourcePhotoUrl: input.photoUrl,
      confidencePct: 96,
      dimensionAnchorsFound: 2,
      reasoning:
        'Flat rectangular textile item detected — mapped photo directly as a true-scale 2.5D woven rug surface.',
      provider: 'mock',
      extractedInMs: 420,
    });
  }

  if (text.includes('art') || text.includes('painting') || text.includes('poster') || text.includes('frame')) {
    return VisionItemProposalSchema.parse({
      name: 'Framed Gallery Print (90 × 120 cm)',
      category: 'decor',
      recommendedMode: 'photo_mapped',
      recipe: 'wall_art',
      mountType: 'wall',
      widthMm: 900,
      depthMm: 40,
      heightMm: 1200,
      defaultElevationMm: 1250,
      primaryColor: '#EFECE6',
      accentColor: '#8B6843',
      materialSpec: 'Solid Oak Frame · Photo-Mapped Print Surface',
      priceCents: 22_000,
      currency: 'EUR',
      brand: 'Gallery Print',
      clearanceZones: {},
      compoundParts: [],
      photoTextureUrl: input.photoUrl,
      sourcePhotoUrl: input.photoUrl,
      confidencePct: 95,
      dimensionAnchorsFound: 2,
      reasoning:
        'Wall-hung framed artwork detected — mapped photo directly onto framed 2.5D wall panel at 125 cm mount height.',
      provider: 'mock',
      extractedInMs: 390,
    });
  }

  if (text.includes('mirror')) {
    return VisionItemProposalSchema.parse({
      name: 'Arched Wall Mirror (80 × 140 cm)',
      category: 'decor',
      recommendedMode: 'photo_mapped',
      recipe: 'mirror',
      mountType: 'wall',
      widthMm: 800,
      depthMm: 35,
      heightMm: 1400,
      defaultElevationMm: 1050,
      primaryColor: '#DCE5ED',
      accentColor: '#B89763',
      materialSpec: 'Brushed Brass Rim · Tinted Mirror Glass',
      priceCents: 31_000,
      currency: 'EUR',
      clearanceZones: {},
      compoundParts: [],
      photoTextureUrl: input.photoUrl,
      sourcePhotoUrl: input.photoUrl,
      confidencePct: 94,
      dimensionAnchorsFound: 2,
      reasoning: 'Wall-mounted mirror detected — prepared specular glass & rim assembly.',
      provider: 'mock',
      extractedInMs: 360,
    });
  }

  if (
    text.includes('sideboard') ||
    text.includes('credenza') ||
    text.includes('cabinet') ||
    text.includes('console')
  ) {
    return VisionItemProposalSchema.parse({
      name: 'Modular Oak Sideboard (180 cm)',
      category: 'storage',
      recommendedMode: 'compound',
      recipe: 'sideboard',
      mountType: 'floor',
      widthMm: 1800,
      depthMm: 450,
      heightMm: 780,
      defaultElevationMm: 0,
      primaryColor: '#C7A27C',
      accentColor: '#57534E',
      materialSpec: 'Natural White Oak Veneer · Dark Steel Plinth',
      priceCents: 89_000,
      currency: 'EUR',
      brand: 'Nordic Studio',
      clearanceZones: { frontMm: 450 },
      compoundParts: buildMockSideboardParts('#C7A27C', '#57534E'),
      sourcePhotoUrl: input.photoUrl,
      confidencePct: 97,
      dimensionAnchorsFound: 3,
      reasoning:
        'Rectilinear cabinet joinery detected — generated sharp millimeter compound assembly with 45 cm door swing zone.',
      provider: 'mock',
      extractedInMs: 540,
    });
  }

  if (
    text.includes('shelf') ||
    text.includes('tower') ||
    text.includes('bookcase') ||
    text.includes('bookshelf')
  ) {
    return VisionItemProposalSchema.parse({
      name: 'Pine 4-Shelf Kitchen Tower',
      category: 'storage',
      recommendedMode: 'parametric',
      recipe: 'bookshelf',
      mountType: 'floor',
      widthMm: 500,
      depthMm: 350,
      heightMm: 1450,
      defaultElevationMm: 0,
      primaryColor: '#B88A5A',
      accentColor: '#8B6239',
      materialSpec: 'Solid Knotty Pine · Open 4-Shelf Frame',
      priceCents: 18_500,
      currency: 'EUR',
      clearanceZones: { frontMm: 400 },
      compoundParts: [],
      sourcePhotoUrl: input.photoUrl,
      confidencePct: 95,
      dimensionAnchorsFound: 2,
      reasoning: 'Vertical 4-shelf wooden storage tower detected.',
      provider: 'mock',
      extractedInMs: 410,
    });
  }

  if (text.includes('armchair') || text.includes('lounge chair') || text.includes('chair')) {
    return VisionItemProposalSchema.parse({
      name: 'Showroom Sculpted Lounge Chair',
      category: 'seating',
      recommendedMode: 'compound',
      recipe: 'armchair',
      mountType: 'floor',
      widthMm: 820,
      depthMm: 840,
      heightMm: 790,
      defaultElevationMm: 0,
      primaryColor: '#DDD6CA',
      accentColor: '#B58D63',
      materialSpec: 'Textured Boucle Fabric · Turned Solid Oak Arms',
      priceCents: 54_000,
      currency: 'EUR',
      brand: 'Showroom Selection',
      clearanceZones: { frontMm: 450 },
      compoundParts: buildMockArmchairParts('#DDD6CA', '#B58D63'),
      sourcePhotoUrl: input.photoUrl,
      confidencePct: 95,
      dimensionAnchorsFound: 2,
      reasoning:
        'Sculpted lounge seating detected — built beveled cushions & tapered legs immediately; upgradeable to full HD 3D mesh.',
      provider: 'mock',
      extractedInMs: 580,
    });
  }

  if (text.includes('lamp') || text.includes('light')) {
    return VisionItemProposalSchema.parse({
      name: 'Alabaster Dome Table Lamp',
      category: 'lighting',
      recommendedMode: 'compound',
      recipe: 'lamp',
      mountType: 'surface',
      widthMm: 360,
      depthMm: 360,
      heightMm: 540,
      defaultElevationMm: 0,
      primaryColor: '#F5F2EB',
      accentColor: '#B89763',
      materialSpec: 'Opal Glass Dome · Brushed Brass Base',
      priceCents: 21_000,
      currency: 'EUR',
      clearanceZones: {},
      compoundParts: buildMockLampParts('#F5F2EB', '#B89763'),
      sourcePhotoUrl: input.photoUrl,
      confidencePct: 92,
      dimensionAnchorsFound: 2,
      reasoning: 'Surface-mount luminaire detected — snaps onto tables, consoles, and nightstands.',
      provider: 'mock',
      extractedInMs: 410,
    });
  }

  if (text.includes('plant') || text.includes('tree')) {
    return VisionItemProposalSchema.parse({
      name: 'Indoor Olive Tree in Planter',
      category: 'plants',
      recommendedMode: 'parametric',
      recipe: 'plant',
      mountType: 'floor',
      widthMm: 620,
      depthMm: 620,
      heightMm: 1450,
      defaultElevationMm: 0,
      primaryColor: '#6C845D',
      accentColor: '#C4B7A3',
      materialSpec: 'Stoneware Planter · Natural Foliage Canopy',
      priceCents: 16_000,
      currency: 'EUR',
      clearanceZones: {},
      compoundParts: [],
      sourcePhotoUrl: input.photoUrl,
      confidencePct: 93,
      dimensionAnchorsFound: 1,
      reasoning: 'Standing botanical decor detected — generated ceramic planter & foliage canopy.',
      provider: 'mock',
      extractedInMs: 390,
    });
  }

  if (text.includes('bed')) {
    return VisionItemProposalSchema.parse({
      name: 'Upholstered Platform Queen Bed',
      category: 'bedroom',
      recommendedMode: 'parametric',
      recipe: 'bed',
      mountType: 'floor',
      widthMm: 1700,
      depthMm: 2100,
      heightMm: 1020,
      defaultElevationMm: 0,
      primaryColor: '#EAE5DB',
      accentColor: '#9E7F61',
      materialSpec: 'Padded Linen Headboard · Oak Platform Frame',
      priceCents: 118_000,
      currency: 'EUR',
      clearanceZones: { leftMm: 500, rightMm: 500, frontMm: 600 },
      compoundParts: [],
      sourcePhotoUrl: input.photoUrl,
      confidencePct: 94,
      dimensionAnchorsFound: 3,
      reasoning: 'Platform bed detected with side-access & front clearance zones.',
      provider: 'mock',
      extractedInMs: 470,
    });
  }

  if (text.includes('table') || text.includes('desk')) {
    return VisionItemProposalSchema.parse({
      name: 'Sculpted Oak Dining Table',
      category: 'tables',
      recommendedMode: 'parametric',
      recipe: 'dining_table',
      mountType: 'floor',
      widthMm: 1800,
      depthMm: 920,
      heightMm: 750,
      defaultElevationMm: 0,
      primaryColor: '#C7A27C',
      accentColor: '#98724B',
      materialSpec: 'Rounded Solid Oak Top · Tapered Legs',
      priceCents: 79_000,
      currency: 'EUR',
      clearanceZones: {},
      compoundParts: [],
      sourcePhotoUrl: input.photoUrl,
      confidencePct: 95,
      dimensionAnchorsFound: 3,
      reasoning: 'Rectangular dining table detected — rounded oak bevels applied.',
      provider: 'mock',
      extractedInMs: 430,
    });
  }

  if (text.includes('sofa') || text.includes('couch') || text.includes('sectional')) {
    return VisionItemProposalSchema.parse({
      name: 'Curved Boucle 3-Seat Sofa',
      category: 'seating',
      recommendedMode: 'compound',
      recipe: 'sofa',
      mountType: 'floor',
      widthMm: 2150,
      depthMm: 940,
      heightMm: 800,
      defaultElevationMm: 0,
      primaryColor: '#E4DDD2',
      accentColor: '#B8926A',
      materialSpec: 'Soft Oat Boucle · Natural Oak Base Rail',
      priceCents: 134_000,
      currency: 'EUR',
      brand: 'Catalog Import',
      clearanceZones: { frontMm: 600 },
      compoundParts: buildMockSofaParts('#E4DDD2', '#B8926A'),
      sourcePhotoUrl: input.photoUrl,
      confidencePct: 96,
      dimensionAnchorsFound: 3,
      reasoning:
        'Multi-seat sofa detected — built beveled compound seat/back/arm assembly in <1s; upgradeable to async 3D mesh.',
      provider: 'mock',
      extractedInMs: 520,
    });
  }

  // Honest neutral fallback for real user photos when running offline without GEMINI_API_KEY
  const rawName = (input.hintText ?? '')
    .trim()
    .replace(/\.[a-z0-9]+$/i, '')
    .trim();
  const baseFromFile = (input.originalFileName ?? '')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  const derivedName = rawName || baseFromFile || 'Uploaded Furniture Item';

  return VisionItemProposalSchema.parse({
    name: derivedName.slice(0, 120),
    category: 'seating',
    recommendedMode: 'parametric',
    recipe: 'generic_box',
    mountType: 'floor',
    widthMm: 1000,
    depthMm: 600,
    heightMm: 800,
    defaultElevationMm: 0,
    primaryColor: '#E4DDD2',
    accentColor: '#C7A27C',
    currency: 'EUR',
    clearanceZones: {},
    compoundParts: [],
    sourcePhotoUrl: input.photoUrl,
    confidencePct: 50,
    dimensionAnchorsFound: 0,
    reasoning:
      'Offline mode (no GEMINI_API_KEY): select the matching recipe & dimensions below, or add GEMINI_API_KEY to .env for live AI extraction from real photos.',
    provider: 'mock',
    extractedInMs: 80,
  });
}

function logPartConversionAttempt(
  tag: string,
  attempt: number,
  issues: PartIssue[],
  plan?: string,
): void {
  let errors = 0;
  let warns = 0;
  let infos = 0;
  for (const issue of issues) {
    if (issue.severity === 'error') errors++;
    else if (issue.severity === 'warn') warns++;
    else infos++;
  }
  const planPreview = plan ? ` plan="${plan.slice(0, 140)}"` : '';
  console.info(
    `[ai:${tag}] attempt=${attempt} errors=${errors} warns=${warns} infos=${infos}${planPreview}`,
  );
}

function buildRepairPrompt(originalJson: unknown, issueReport: string): string {
  return `Your previous JSON response had geometry or validation problems.
Fix ONLY these problems and return the FULL corrected JSON matching the exact same schema. Keep all valid fields and valid parts intact.

PROBLEMS TO FIX:
${issueReport}

YOUR PREVIOUS JSON:
${JSON.stringify(originalJson)}`;
}

interface NormalizedVisionItemResult {
  proposal: VisionItemProposal | null;
  issues: PartIssue[];
  plan?: string;
}

function normalizeGeminiVisionItem(
  rawItem: unknown,
  photoUrl: string | undefined,
  extractedInMs: number,
  opts?: {
    knownDimensions?: { widthMm?: number; depthMm?: number; heightMm?: number };
    skipPartsConversion?: boolean;
  },
): NormalizedVisionItemResult {
  const cleaned = stripNullProperties(rawItem);
  if (!cleaned || typeof cleaned !== 'object') {
    return {
      proposal: null,
      issues: [{ severity: 'error', message: 'Item entry is not a valid JSON object.' }],
    };
  }
  const obj = cleaned as Record<string, unknown>;
  const roundInt = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : v;

  const plan =
    typeof obj.plan === 'string' && obj.plan.trim().length > 0 ? obj.plan.trim() : undefined;

  const rawClearance =
    obj.clearanceZones && typeof obj.clearanceZones === 'object'
      ? (obj.clearanceZones as Record<string, unknown>)
      : {};
  const clearanceZones: Record<string, unknown> = {};
  for (const key of ['frontMm', 'leftMm', 'rightMm']) {
    if (typeof rawClearance[key] === 'number' && Number.isFinite(rawClearance[key])) {
      clearanceZones[key] = Math.round(rawClearance[key]);
    }
  }

  let surfaceQuadNorm = quadFromGeminiQuad2D(obj.quad_2d);
  let bboxNorm = bboxFromGeminiBox2D(obj.box_2d);
  if (!surfaceQuadNorm && obj.recommendedMode === 'photo_mapped' && bboxNorm) {
    surfaceQuadNorm = quadFromBBoxNorm(bboxNorm);
  }
  if (!bboxNorm && surfaceQuadNorm) {
    bboxNorm = bboxFromQuadNorm(surfaceQuadNorm);
  }

  const rawParts = Array.isArray(obj.parts)
    ? obj.parts
    : Array.isArray(obj.compoundParts)
      ? obj.compoundParts
      : [];

  let compoundParts: CompoundPart[] = [];
  let issues: PartIssue[] = [];
  let widthMm = roundInt(obj.widthMm);
  let depthMm = roundInt(obj.depthMm);
  let heightMm = roundInt(obj.heightMm);

  const isPhotoMapped = obj.recommendedMode === 'photo_mapped' || opts?.skipPartsConversion;
  if (!isPhotoMapped && rawParts.length > 0) {
    const converted = mmPartsToCompound(rawParts, {
      category: typeof obj.category === 'string' ? (obj.category as CatalogCategory) : undefined,
      knownDimensions: opts?.knownDimensions,
    });
    compoundParts = converted.compoundParts;
    issues = converted.issues;
    if (compoundParts.length > 0) {
      widthMm = converted.widthMm;
      depthMm = converted.depthMm;
      heightMm = converted.heightMm;
    }
  }

  const warnings = formatIssuesForWarnings(issues);

  const parsed = VisionItemProposalSchema.safeParse({
    ...obj,
    widthMm,
    depthMm,
    heightMm,
    defaultElevationMm:
      typeof obj.defaultElevationMm === 'number' && Number.isFinite(obj.defaultElevationMm)
        ? Math.max(0, Math.round(obj.defaultElevationMm))
        : 0,
    confidencePct:
      typeof obj.confidencePct === 'number' && Number.isFinite(obj.confidencePct)
        ? Math.min(100, Math.max(1, Math.round(obj.confidencePct)))
        : 85,
    dimensionAnchorsFound:
      typeof obj.dimensionAnchorsFound === 'number' && Number.isFinite(obj.dimensionAnchorsFound)
        ? Math.max(0, Math.round(obj.dimensionAnchorsFound))
        : 0,
    clearanceZones,
    compoundParts,
    warnings,
    priceCents:
      typeof obj.priceCents === 'number' && Number.isFinite(obj.priceCents)
        ? Math.max(0, Math.round(obj.priceCents))
        : undefined,
    photoTextureUrl: obj.recommendedMode === 'photo_mapped' ? photoUrl : undefined,
    sourcePhotoUrl: photoUrl,
    bboxNorm,
    surfaceQuadNorm,
    isOccluded: Boolean(obj.isOccluded),
    occlusionNote:
      typeof obj.occlusionNote === 'string' && obj.occlusionNote.trim().length > 0
        ? obj.occlusionNote.trim().slice(0, 240)
        : undefined,
    provider: 'gemini',
    extractedInMs: Math.max(1, extractedInMs),
  });

  if (!parsed.success) {
    issues = [
      ...issues,
      {
        severity: 'error',
        message: `Proposal schema error: ${parsed.error.issues[0]?.path.join('.') ?? ''} ${parsed.error.issues[0]?.message ?? 'invalid'}.`,
      },
    ];
    return { proposal: null, issues, plan };
  }

  return { proposal: parsed.data, issues, plan };
}

function buildMockRoomScene(input: {
  photoUrl?: string;
  hintText?: string;
}): VisionSceneProposal {
  const text = (input.hintText ?? '').toLowerCase();
  const rugQuad: NormalizedQuad2D = [
    { x: 0.2, y: 0.58 },
    { x: 0.8, y: 0.58 },
    { x: 0.92, y: 0.9 },
    { x: 0.08, y: 0.9 },
  ];

  const rug = VisionItemProposalSchema.parse({
    name: 'Woven Wool Area Rug (240 × 170 cm)',
    category: 'decor',
    recommendedMode: 'photo_mapped',
    recipe: 'rug',
    mountType: 'floor',
    widthMm: 2400,
    depthMm: 1700,
    heightMm: 20,
    defaultElevationMm: 0,
    primaryColor: '#DDD5C7',
    accentColor: '#9C8D79',
    materialSpec: 'Flat-Woven New Zealand Wool · Dewarped Texture',
    priceCents: 38_000,
    currency: 'EUR',
    clearanceZones: {},
    compoundParts: [],
    photoTextureUrl: input.photoUrl,
    sourcePhotoUrl: input.photoUrl,
    bboxNorm: bboxFromQuadNorm(rugQuad),
    surfaceQuadNorm: rugQuad,
    isOccluded: true,
    occlusionNote: 'Coffee table sits on center of rug',
    confidencePct: 95,
    dimensionAnchorsFound: 2,
    reasoning: 'Isolated area rug quad within the room scene for flat perspective texture dewarping.',
    provider: 'mock',
    extractedInMs: 420,
  });

  const sofa = VisionItemProposalSchema.parse({
    name: 'Curved Boucle 3-Seat Sofa',
    category: 'seating',
    recommendedMode: 'compound',
    recipe: 'sofa',
    mountType: 'floor',
    widthMm: 2150,
    depthMm: 940,
    heightMm: 800,
    defaultElevationMm: 0,
    primaryColor: '#E4DDD2',
    accentColor: '#B8926A',
    materialSpec: 'Soft Oat Boucle · Natural Oak Base Rail',
    priceCents: 134_000,
    currency: 'EUR',
    clearanceZones: { frontMm: 600 },
    compoundParts: buildMockSofaParts('#E4DDD2', '#B8926A'),
    sourcePhotoUrl: input.photoUrl,
    bboxNorm: { xMin: 0.16, yMin: 0.22, xMax: 0.84, yMax: 0.62 },
    confidencePct: 94,
    dimensionAnchorsFound: 2,
    reasoning: 'Localized 3-seat sofa region inside multi-item scene and generated compound cushions & oak rail.',
    provider: 'mock',
    extractedInMs: 420,
  });

  const table = VisionItemProposalSchema.parse({
    name: 'Sculpted Oak Coffee Table',
    category: 'tables',
    recommendedMode: 'parametric',
    recipe: 'coffee_table',
    mountType: 'floor',
    widthMm: 1200,
    depthMm: 650,
    heightMm: 420,
    defaultElevationMm: 0,
    primaryColor: '#C7A27C',
    accentColor: '#57534E',
    materialSpec: 'Solid Smoked Oak · Beveled Apron',
    priceCents: 44_000,
    currency: 'EUR',
    clearanceZones: {},
    compoundParts: [],
    sourcePhotoUrl: input.photoUrl,
    bboxNorm: { xMin: 0.32, yMin: 0.54, xMax: 0.68, yMax: 0.76 },
    confidencePct: 92,
    dimensionAnchorsFound: 1,
    reasoning: 'Detected foreground coffee table centered between sofa and area rug.',
    provider: 'mock',
    extractedInMs: 420,
  });

  const primaryIndex = text.includes('sofa') ? 1 : text.includes('table') ? 2 : 0;

  return VisionSceneProposalSchema.parse({
    items: [rug, sofa, table],
    primaryIndex,
    sceneSummary: 'Detected 3 items in room photo: Woven Wool Area Rug, 3-Seat Sofa, and Coffee Table.',
    provider: 'mock',
    extractedInMs: 420,
  });
}

export async function extractSceneItemsFromPhoto(input: {
  imageBuffer?: Buffer;
  mimeType?: string;
  photoUrl?: string;
  hintText?: string;
  originalFileName?: string;
  callJson?: GeminiJsonCaller;
}): Promise<VisionSceneProposal> {
  const status = getAiProvidersStatus();
  const startedAt = Date.now();
  const text = `${input.hintText ?? ''} ${input.originalFileName ?? ''}`.toLowerCase();

  if (!input.callJson && (!status.geminiConfigured || !input.imageBuffer)) {
    if (
      (/\b(scene|multi|interior|room)\b/.test(text) || text.includes('multi-item')) &&
      !text.includes('living room photo') &&
      !text.includes('living-room-photo')
    ) {
      return buildMockRoomScene(input);
    }
    const single = withDefaultMockRegion(buildMockProposal(input));
    return VisionSceneProposalSchema.parse({
      items: [single],
      primaryIndex: 0,
      sceneSummary: `Extracted "${single.name}".`,
      provider: 'mock',
      extractedInMs: single.extractedInMs,
    });
  }

  const exemplarsText = formatExemplarsForPrompt(
    selectExemplars({ hintText: input.hintText, maxCount: 3 }),
  );

  const prompt = `Analyze this interior/home photo or spec sheet. Detect up to 6 distinct furniture, appliance, decor, or architectural fixture items visible (including built-in closet/alcove doors, sliding doors, AC units, radiators, range hoods, curtains, wall panels, floating shelves, utility niches, or freestanding furniture).
Return strictly valid JSON matching this schema:
{
  "sceneSummary": string,
  "primaryIndex": integer (0-based index of the main item or user hint match),
  "items": [
    {
      "name": string,
      "category": "seating" | "tables" | "bedroom" | "storage" | "kitchen" | "bathroom" | "appliances" | "electronics" | "lighting" | "decor" | "plants" | "fixtures",
      "recommendedMode": "parametric" | "compound" | "photo_mapped",
      "recipe": "sofa" | "armchair" | "bed" | "dining_table" | "coffee_table" | "desk" | "chair" | "wardrobe" | "bookshelf" | "tv_console" | "kitchen_base_cabinet" | "kitchen_wall_cabinet" | "kitchen_tall_cabinet" | "kitchen_island" | "fridge" | "oven_range" | "dishwasher" | "washer_dryer" | "toilet" | "vanity_sink" | "bathtub" | "shower_enclosure" | "lamp" | "rug" | "wall_art" | "mirror" | "plant" | "sideboard" | "generic_box",
      "mountType": "floor" | "surface" | "wall",
      "widthMm": integer,
      "depthMm": integer,
      "heightMm": integer,
      "defaultElevationMm": integer,
      "primaryColor": "#RRGGBB",
      "accentColor": "#RRGGBB",
      "materialSpec": string,
      "priceCents": integer | null,
      "currency": "EUR" | "USD" | "GBP" | "ILS",
      "clearanceZones": { "frontMm"?: integer, "leftMm"?: integer, "rightMm"?: integer },
      ${MM_PART_SCHEMA_DOC},
      "box_2d": [ymin, xmin, ymax, xmax] (integers 0..1000 tightly enclosing ONLY this item),
      "quad_2d": [[y_tl, x_tl], [y_tr, x_tr], [y_br, x_br], [y_bl, x_bl]] (for rug, wall_art, mirror: the exact 4 physical corners of that flat surface on the 0..1000 image grid clockwise starting top-left),
      "isOccluded": boolean (true if tables, furniture legs, pillows, people, or other items partially cover or block parts of this item),
      "occlusionNote": string | null (brief description of what covers or blocks this item, or null),
      "confidencePct": 1..100,
      "dimensionAnchorsFound": integer,
      "reasoning": string
    }
  ]
}

Critical localization rules:
1. box_2d MUST tightly isolate ONLY that object — never include surrounding walls, floor, or neighboring furniture.
2. Whenever recipe is "rug", "wall_art", or "mirror", use "recommendedMode": "photo_mapped", set "parts": [], and provide quad_2d tracing the 4 exact visible corners in perspective.
3. For 3D furniture/fixtures/appliances/plants/lighting, prefer "recommendedMode": "compound" with accurate millimetre "parts". Read any printed dimensions faithfully.

${PART_RULES_SHEET}

${exemplarsText}

User hint: ${input.hintText ?? 'none'}.`;

  const caller = input.callJson ?? callGeminiJson;
  const imgArg = input.imageBuffer
    ? { buffer: input.imageBuffer, mimeType: input.mimeType ?? 'image/png' }
    : undefined;

  const parseScenePayload = (rawPayload: unknown, attempt: number) => {
    const elapsed = Math.max(1, Date.now() - startedAt);
    const cleanedRoot = stripNullProperties(rawPayload);
    const rootObj =
      cleanedRoot && typeof cleanedRoot === 'object'
        ? (cleanedRoot as Record<string, unknown>)
        : {};
    const rawList = Array.isArray(rootObj.items) ? rootObj.items : [cleanedRoot];
    const results = rawList
      .slice(0, 8)
      .map((entry) => normalizeGeminiVisionItem(entry, input.photoUrl, elapsed));
    const allIssues: PartIssue[] = [];
    results.forEach((r, idx) => {
      for (const issue of r.issues) {
        allIssues.push({
          ...issue,
          part: issue.part ? `item[${idx}].${issue.part}` : `item[${idx}]`,
        });
      }
    });
    const combinedPlan = results
      .map((r) => r.plan)
      .filter(Boolean)
      .join(' | ');
    logPartConversionAttempt('scene-extract', attempt, allIssues, combinedPlan || undefined);
    return { rootObj, results, allIssues, elapsed };
  };

  const raw1 = await caller(prompt, imgArg);
  let state = parseScenePayload(raw1, 1);

  if (state.results.some((r) => shouldTriggerRepair(r.issues)) || state.results.every((r) => !r.proposal)) {
    const issueReport = formatIssuesForRepair(state.allIssues);
    if (issueReport) {
      const repairPrompt = buildRepairPrompt(raw1, issueReport);
      const raw2 = await caller(repairPrompt, imgArg);
      const repaired = parseScenePayload(raw2, 2);
      if (repaired.results.some((r) => r.proposal !== null)) {
        state = repaired;
      }
    }
  }

  const validItems = state.results
    .map((r) => r.proposal)
    .filter((p): p is VisionItemProposal => p !== null);

  if (validItems.length === 0) {
    throw new Error('Gemini returned no valid furniture items for this photo.');
  }

  const rawPrimary =
    typeof state.rootObj.primaryIndex === 'number' && Number.isFinite(state.rootObj.primaryIndex)
      ? Math.round(state.rootObj.primaryIndex)
      : 0;
  const primaryIndex = Math.max(0, Math.min(validItems.length - 1, rawPrimary));
  const sceneSummary =
    typeof state.rootObj.sceneSummary === 'string' && state.rootObj.sceneSummary.trim().length > 0
      ? state.rootObj.sceneSummary.trim().slice(0, 400)
      : `Detected ${validItems.length} item${validItems.length === 1 ? '' : 's'} in photo.`;

  return VisionSceneProposalSchema.parse({
    items: validItems,
    primaryIndex,
    sceneSummary,
    provider: 'gemini',
    extractedInMs: state.elapsed,
  });
}

export async function cleanExtractItemImage(input: {
  assetsDir: string;
  imageBuffer?: Buffer;
  mimeType?: string;
  itemName: string;
  recipe?: string;
  mode: CleanExtractMode;
  targetFace?: 'front' | 'right' | 'left' | 'top' | 'back';
  bboxNorm?: NormalizedBBox2D;
  occlusionNote?: string;
  widthMm?: number;
  depthMm?: number;
  heightMm?: number;
}): Promise<CleanExtractResult> {
  const status = getAiProvidersStatus();
  const startedAt = Date.now();
  const uploadsDir = path.join(input.assetsDir, 'uploads');
  await fs.mkdir(uploadsDir, { recursive: true });

  if (!status.geminiConfigured || !input.imageBuffer) {
    const outMime = input.mimeType ?? 'image/png';
    const ext = extFromMimeType(outMime);
    const fileName = `ai-clean-${crypto.randomUUID()}${ext}`;
    const outBuf =
      input.imageBuffer && input.imageBuffer.length > 0
        ? input.imageBuffer
        : FALLBACK_1X1_PNG;
    await fs.writeFile(path.join(uploadsDir, fileName), outBuf);
    return CleanExtractResultSchema.parse({
      cleanedImageUrl: `/assets/uploads/${fileName}`,
      mode: input.mode,
      provider: 'mock',
      model: status.geminiImageModel,
      summary:
        input.mode === 'flat_texture'
          ? `Generated mock de-occluded flat texture for "${input.itemName}" (offline mode).`
          : `Generated mock studio cutout for "${input.itemName}" (offline mode).`,
      extractedInMs: Math.max(1, Date.now() - startedAt),
    });
  }

  const bboxDesc = input.bboxNorm
    ? `located inside normalized bounds (xMin=${input.bboxNorm.xMin.toFixed(2)}, yMin=${input.bboxNorm.yMin.toFixed(2)}, xMax=${input.bboxNorm.xMax.toFixed(2)}, yMax=${input.bboxNorm.yMax.toFixed(2)})`
    : 'shown in the photo';
  const aspectHint = (() => {
    if (input.targetFace === 'left' || input.targetFace === 'right') {
      return input.depthMm && input.heightMm
        ? `Target orthographic aspect ratio ${(input.depthMm / Math.max(1, input.heightMm)).toFixed(2)}:1.`
        : '';
    }
    if (input.targetFace === 'top' || input.recipe === 'rug') {
      return input.widthMm && input.depthMm
        ? `Target orthographic aspect ratio ${(input.widthMm / Math.max(1, input.depthMm)).toFixed(2)}:1.`
        : '';
    }
    return input.widthMm && input.heightMm
      ? `Target orthographic aspect ratio ${(input.widthMm / Math.max(1, input.heightMm)).toFixed(2)}:1.`
      : '';
  })();

  const orientationDesc = (() => {
    if (input.targetFace === 'right') {
      return 'crisp, flat 90-degree orthographic RIGHT SIDE elevation of ONLY the right side panel of this item';
    }
    if (input.targetFace === 'left') {
      return 'crisp, flat 90-degree orthographic LEFT SIDE elevation of ONLY the left side panel of this item';
    }
    if (input.targetFace === 'top') {
      return 'crisp, flat 90-degree orthographic TOP-DOWN surface of ONLY the top face of this item';
    }
    if (input.targetFace === 'back') {
      return 'crisp, flat 90-degree orthographic BACK elevation of ONLY the rear panel of this item';
    }
    if (input.targetFace === 'front') {
      return 'crisp, flat 90-degree orthographic FRONT elevation of ONLY the front face (doors/drawers/front panel) of this item';
    }
    if (input.recipe === 'rug') {
      return 'crisp, flat 90-degree orthographic top-down floor rug texture';
    }
    if (input.recipe === 'wall_art' || input.recipe === 'mirror') {
      return 'crisp, flat 90-degree orthographic front-on artwork/mirror face';
    }
    return 'crisp, flat 90-degree orthographic front elevation of the furniture front face';
  })();

  const prompt =
    input.mode === 'flat_texture'
      ? [
          `Isolate ONLY the "${input.itemName}" (${input.recipe ?? 'flat surface'}) ${bboxDesc}.`,
          input.occlusionNote
            ? `Obstruction to remove completely: ${input.occlusionNote}.`
            : '',
          'Remove ALL surrounding room walls, floor wood/tile, and neighboring furniture outside this object.',
          input.recipe === 'rug' || input.recipe === 'wall_art' || input.recipe === 'mirror'
            ? 'Remove ALL overlapping furniture, tables, chairs, legs, shadows, and clutter, and faithfully inpaint any hidden areas matching the surrounding pattern, weave, colors, and borders.'
            : 'Keep shelves, drawers, doors, and handles crisp inside the item while removing any foreground objects blocking the outer frame.',
          `Rectify perspective into a ${orientationDesc} filling the full image frame edge-to-edge with zero margin.`,
          aspectHint,
        ]
          .filter(Boolean)
          .join(' ')
      : [
          `Isolate ONLY the "${input.itemName}" (${input.recipe ?? 'furniture item'}) ${bboxDesc}.`,
          input.occlusionNote
            ? `Remove any foreground objects blocking it: ${input.occlusionNote}.`
            : '',
          'Reconstruct any subtly occluded edges naturally, and remove all surrounding room walls, floor rugs, and neighboring items.',
          'Center the single clean item on a solid neutral warm light-gray (#F7F6F3) studio background without harsh shadows.',
        ]
          .filter(Boolean)
          .join(' ');

  const edited = await callGeminiImageEdit(prompt, {
    buffer: input.imageBuffer,
    mimeType: input.mimeType ?? 'image/png',
  });
  const ext = extFromMimeType(edited.mimeType);
  const fileName = `ai-clean-${crypto.randomUUID()}${ext}`;
  await fs.writeFile(path.join(uploadsDir, fileName), edited.buffer);

  return CleanExtractResultSchema.parse({
    cleanedImageUrl: `/assets/uploads/${fileName}`,
    mode: input.mode,
    provider: 'gemini',
    model: status.geminiImageModel,
    summary:
      input.mode === 'flat_texture'
        ? `Extracted clean de-occluded texture for ${input.itemName} via ${status.geminiImageModel}.`
        : `Isolated clean studio cutout of ${input.itemName} via ${status.geminiImageModel}.`,
    extractedInMs: Math.max(1, Date.now() - startedAt),
  });
}

export async function detectSceneItemsFromPhoto(input: {
  imageBuffer?: Buffer;
  mimeType?: string;
  hintText?: string;
  originalFileName?: string;
}): Promise<SceneDetectionResult> {
  const status = getAiProvidersStatus();
  const startedAt = Date.now();
  const text = `${input.hintText ?? ''} ${input.originalFileName ?? ''}`.toLowerCase();

  if (!status.geminiConfigured || !input.imageBuffer) {
    if (
      (/\b(scene|multi|interior|room)\b/.test(text) || text.includes('multi-item')) &&
      !text.includes('living room photo') &&
      !text.includes('living-room-photo')
    ) {
      const rugQuad: NormalizedQuad2D = [
        { x: 0.2, y: 0.58 },
        { x: 0.8, y: 0.58 },
        { x: 0.92, y: 0.9 },
        { x: 0.08, y: 0.9 },
      ];
      const detected: DetectedSceneItem[] = [
        DetectedSceneItemSchema.parse({
          label: 'Woven Wool Area Rug',
          category: 'decor',
          recipe: 'rug',
          recommendedMode: 'photo_mapped',
          mountType: 'floor',
          bboxNorm: bboxFromQuadNorm(rugQuad),
          surfaceQuadNorm: rugQuad,
          isOccluded: true,
          occlusionNote: 'Coffee table sits on center of rug',
        }),
        DetectedSceneItemSchema.parse({
          label: 'Pine 4-Shelf Kitchen Tower',
          category: 'storage',
          recipe: 'bookshelf',
          recommendedMode: 'photo_mapped',
          mountType: 'floor',
          bboxNorm: { xMin: 0.36, yMin: 0.25, xMax: 0.68, yMax: 0.86 },
          isOccluded: false,
        }),
        DetectedSceneItemSchema.parse({
          label: 'Curved Boucle 3-Seat Sofa',
          category: 'seating',
          recipe: 'sofa',
          recommendedMode: 'compound',
          mountType: 'floor',
          bboxNorm: { xMin: 0.16, yMin: 0.22, xMax: 0.84, yMax: 0.62 },
          isOccluded: false,
        }),
      ];
      const primaryIndex =
        text.includes('shelf') || text.includes('tower')
          ? 1
          : text.includes('sofa')
            ? 2
            : 0;
      return SceneDetectionResultSchema.parse({
        items: detected,
        primaryIndex,
        sceneSummary:
          'Detected 3 items: Woven Wool Area Rug, Pine 4-Shelf Kitchen Tower, and Curved Boucle 3-Seat Sofa.',
        provider: 'mock',
        detectedInMs: 180,
      });
    }

    const single = withDefaultMockRegion(buildMockProposal(input));
    return SceneDetectionResultSchema.parse({
      items: [
        {
          label: single.name,
          category: single.category,
          recipe: single.recipe,
          recommendedMode: prefersPhotoMappedMode(single.recipe)
            ? 'photo_mapped'
            : single.recommendedMode,
          mountType: single.mountType,
          bboxNorm: single.bboxNorm ?? { xMin: 0.1, yMin: 0.1, xMax: 0.9, yMax: 0.9 },
          surfaceQuadNorm: single.surfaceQuadNorm,
          isOccluded: single.isOccluded,
          occlusionNote: single.occlusionNote,
        },
      ],
      primaryIndex: 0,
      sceneSummary: `Detected "${single.name}".`,
      provider: 'mock',
      detectedInMs: Math.max(1, single.extractedInMs),
    });
  }

  const prompt = `Detect up to 10 distinct furniture, storage, appliance, or decor items in this photo so the user can mark which item to import.
Keep it fast and localized — DO NOT generate dimensions, prices, or 3D parts here.
Return strictly valid JSON:
{
  "sceneSummary": string,
  "primaryIndex": integer,
  "items": [
    {
      "label": string (short concise item title),
      "category": "seating" | "tables" | "bedroom" | "storage" | "kitchen" | "bathroom" | "appliances" | "electronics" | "lighting" | "decor" | "plants" | "fixtures",
      "recipe": "sofa" | "armchair" | "bed" | "dining_table" | "coffee_table" | "desk" | "chair" | "wardrobe" | "bookshelf" | "tv_console" | "kitchen_base_cabinet" | "kitchen_wall_cabinet" | "kitchen_tall_cabinet" | "kitchen_island" | "fridge" | "oven_range" | "dishwasher" | "washer_dryer" | "toilet" | "vanity_sink" | "bathtub" | "shower_enclosure" | "lamp" | "rug" | "wall_art" | "mirror" | "plant" | "sideboard" | "generic_box",
      "mountType": "floor" | "surface" | "wall",
      "box_2d": [ymin, xmin, ymax, xmax] (integers 0..1000 tightly bounding ONLY this item),
      "quad_2d": [[y_tl, x_tl], [y_tr, x_tr], [y_br, x_br], [y_bl, x_bl]] | null (4 perspective corners clockwise TL->TR->BR->BL for rug, wall_art, mirror, or rectilinear cabinet/shelf front face),
      "isOccluded": boolean,
      "occlusionNote": string | null
    }
  ]
}
User hint: ${input.hintText ?? 'none'}.`;

  const raw = await callGeminiJson(prompt, {
    buffer: input.imageBuffer,
    mimeType: input.mimeType ?? 'image/png',
  });
  const elapsed = Math.max(1, Date.now() - startedAt);
  const cleanedRoot = stripNullProperties(raw);
  const rootObj =
    cleanedRoot && typeof cleanedRoot === 'object'
      ? (cleanedRoot as Record<string, unknown>)
      : {};
  const rawList = Array.isArray(rootObj.items) ? rootObj.items : [cleanedRoot];

  const items: DetectedSceneItem[] = [];
  for (const entry of rawList.slice(0, 12)) {
    const cleaned = stripNullProperties(entry);
    if (!cleaned || typeof cleaned !== 'object') continue;
    const obj = cleaned as Record<string, unknown>;
    const surfaceQuadNorm = quadFromGeminiQuad2D(obj.quad_2d);
    const bboxNorm =
      bboxFromGeminiBox2D(obj.box_2d) ??
      (surfaceQuadNorm ? bboxFromQuadNorm(surfaceQuadNorm) : undefined);
    if (!bboxNorm) continue;

    const candidateRecipe = typeof obj.recipe === 'string' ? obj.recipe : 'generic_box';
    const recommendedMode = prefersPhotoMappedMode(candidateRecipe)
      ? 'photo_mapped'
      : 'compound';

    const parsed = DetectedSceneItemSchema.safeParse({
      label: typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : 'Detected Item',
      category: obj.category ?? 'decor',
      recipe: candidateRecipe,
      recommendedMode,
      mountType: obj.mountType ?? 'floor',
      bboxNorm,
      surfaceQuadNorm,
      isOccluded: Boolean(obj.isOccluded),
      occlusionNote:
        typeof obj.occlusionNote === 'string' && obj.occlusionNote.trim()
          ? obj.occlusionNote.trim().slice(0, 240)
          : undefined,
    });
    if (parsed.success) {
      items.push(parsed.data);
    }
  }

  if (items.length === 0) {
    throw new Error('Gemini could not localize furniture items in this photo.');
  }

  const rawPrimary =
    typeof rootObj.primaryIndex === 'number' && Number.isFinite(rootObj.primaryIndex)
      ? Math.round(rootObj.primaryIndex)
      : 0;
  const primaryIndex = Math.max(0, Math.min(items.length - 1, rawPrimary));
  const sceneSummary =
    typeof rootObj.sceneSummary === 'string' && rootObj.sceneSummary.trim()
      ? rootObj.sceneSummary.trim().slice(0, 400)
      : `Detected ${items.length} item${items.length === 1 ? '' : 's'} in photo.`;

  return SceneDetectionResultSchema.parse({
    items,
    primaryIndex,
    sceneSummary,
    provider: 'gemini',
    detectedInMs: elapsed,
  });
}

const AXIS_SCALE_MAX_DIFF_RATIO = 0.15;

function reconcileBuiltDimensions(
  built: { widthMm: number; depthMm: number; heightMm: number },
  targets: KnownDimensions,
  sources: DimensionSource,
  partWarnings: string[],
): {
  widthMm: number;
  depthMm: number;
  heightMm: number;
  dimensionSource: DimensionSource;
  filteredPartWarnings: string[];
} {
  const nextDims = { ...built };
  const nextSources: DimensionSource = { ...sources };
  const scaledAxisAdjectives = new Set<string>();

  const axes: Array<{ key: 'widthMm' | 'depthMm' | 'heightMm'; adj: string }> = [
    { key: 'widthMm', adj: 'wide' },
    { key: 'depthMm', adj: 'deep' },
    { key: 'heightMm', adj: 'tall' },
  ];

  for (const { key, adj } of axes) {
    const target = targets[key];
    if (target === undefined || target <= 0) continue;
    const diffRatio = Math.abs(built[key] - target) / target;
    if (diffRatio <= AXIS_SCALE_MAX_DIFF_RATIO) {
      nextDims[key] = target;
      scaledAxisAdjectives.add(adj);
    } else {
      nextDims[key] = built[key];
      nextSources[key] = 'estimated';
    }
  }

  const filteredPartWarnings = partWarnings.filter((w) => {
    for (const adj of scaledAxisAdjectives) {
      if (w.includes(` mm ${adj}, must be `)) {
        return false;
      }
    }
    return true;
  });

  return {
    ...nextDims,
    dimensionSource: nextSources,
    filteredPartWarnings,
  };
}

function formatSpecLookupWarning(
  outcome: { status: 'not_found' } | { status: 'failed'; reason: string },
  productLabel: string,
  fallbackPhrase: string,
): string {
  if (outcome.status === 'failed') {
    return `Spec lookup failed (${outcome.reason}); ${fallbackPhrase}.`;
  }
  return `No published dimensions found for ${productLabel}; ${fallbackPhrase}.`;
}

export async function extractFurnitureFromPhoto(input: {
  imageBuffer?: Buffer;
  mimeType?: string;
  photoUrl?: string;
  hintText?: string;
  originalFileName?: string;
  bboxNorm?: NormalizedBBox2D;
  surfaceQuadNorm?: NormalizedQuad2D;
  selectedLabel?: string;
  preferredMode?: 'photo_mapped' | 'shape_3d';
  knownDimensions?: KnownDimensions;
  brand?: string;
  model?: string;
  productUrl?: string;
  lookupSpecs?: boolean;
  lookupTimeoutMs?: number;
  db?: Database.Database;
  callJson?: GeminiJsonCaller;
  callSearch?: ProductSpecLookupInput['callSearch'];
}): Promise<VisionItemProposal> {
  const brandTrim = input.brand?.trim() || undefined;
  const modelTrim = input.model?.trim() || undefined;
  const productUrlTrim = input.productUrl?.trim() || undefined;
  const hasProductIdentity = Boolean((brandTrim && modelTrim) || productUrlTrim);
  const hasMeasuredDims = Boolean(
    input.knownDimensions &&
      (input.knownDimensions.widthMm ||
        input.knownDimensions.depthMm ||
        input.knownDimensions.heightMm),
  );

  if (
    !input.bboxNorm &&
    !input.selectedLabel &&
    !input.preferredMode &&
    !hasMeasuredDims &&
    !hasProductIdentity &&
    !input.callJson
  ) {
    const scene = await extractSceneItemsFromPhoto(input);
    return scene.items[scene.primaryIndex] ?? scene.items[0]!;
  }

  const status = getAiProvidersStatus();
  const startedAt = Date.now();
  const effectiveHint = [
    input.selectedLabel,
    brandTrim,
    modelTrim,
    input.hintText,
  ]
    .filter(Boolean)
    .join(' · ');

  // 1. Optional spec lookup (default true when brand+model or productUrl is given)
  const shouldLookup = input.lookupSpecs ?? hasProductIdentity;
  let specResult:
    | Extract<Awaited<ReturnType<typeof lookupProductSpecs>>, { status: 'found' }>['result']
    | null = null;
  let lookupFailedWarning: string | undefined;
  if (shouldLookup && hasProductIdentity) {
    const outcome = await lookupProductSpecs({
      brand: brandTrim,
      model: modelTrim,
      productUrl: productUrlTrim,
      hint: effectiveHint || undefined,
      db: input.db,
      timeoutMs: input.lookupTimeoutMs,
      callSearch: input.callSearch,
    });
    if (outcome.status === 'found') {
      specResult = outcome.result;
    } else {
      const productLabel =
        [brandTrim, modelTrim].filter(Boolean).join(' ') || productUrlTrim || 'this product';
      lookupFailedWarning = formatSpecLookupWarning(
        outcome,
        productLabel,
        'using the photo estimate',
      );
    }
  }

  // 2. Resolve per-axis dimensions: measured > spec > estimated
  const resolved = resolveDimensions(input.knownDimensions, specResult?.dims);
  const resolvedKnown =
    resolved.knownDimensions.widthMm ||
    resolved.knownDimensions.depthMm ||
    resolved.knownDimensions.heightMm
      ? resolved.knownDimensions
      : undefined;
  const cleanedSpecSources = specResult?.sources.length
    ? sanitizeHttpsUrls(specResult.sources, 5)
    : [];
  const specSources = cleanedSpecSources.length > 0 ? cleanedSpecSources : undefined;
  const preBuildWarnings = [
    ...resolved.warnings,
    ...(lookupFailedWarning ? [lookupFailedWarning] : []),
  ];

  if (!input.callJson && (!status.geminiConfigured || !input.imageBuffer)) {
    const prop = buildMockProposal({
      photoUrl: input.photoUrl,
      hintText: effectiveHint || undefined,
      originalFileName: input.originalFileName,
    });
    const bboxNorm = input.bboxNorm ?? prop.bboxNorm;
    const baseQuad =
      input.surfaceQuadNorm ??
      prop.surfaceQuadNorm ??
      (bboxNorm ? quadFromBBoxNorm(bboxNorm) : undefined);

    const forcePhoto =
      input.preferredMode === 'photo_mapped' ||
      (!input.preferredMode && prefersPhotoMappedMode(prop.recipe));

    const finalWidthMm = resolved.knownDimensions.widthMm ?? prop.widthMm;
    const finalDepthMm = resolved.knownDimensions.depthMm ?? prop.depthMm;
    const finalHeightMm = resolved.knownDimensions.heightMm ?? prop.heightMm;
    const mergedWarnings = preBuildWarnings.length > 0 ? preBuildWarnings : undefined;

    if (forcePhoto) {
      return VisionItemProposalSchema.parse({
        ...prop,
        name: input.selectedLabel || [brandTrim, modelTrim].filter(Boolean).join(' ') || prop.name,
        widthMm: finalWidthMm,
        depthMm: finalDepthMm,
        heightMm: finalHeightMm,
        dimensionSource: resolved.dimensionSource,
        specSources,
        brand: brandTrim ?? prop.brand,
        productUrl: productUrlTrim ?? prop.productUrl,
        warnings: mergedWarnings,
        recommendedMode: 'photo_mapped',
        compoundParts: [],
        photoTextureUrl: input.photoUrl,
        sourcePhotoUrl: input.photoUrl,
        bboxNorm,
        surfaceQuadNorm: baseQuad,
      });
    }

    return VisionItemProposalSchema.parse({
      ...prop,
      name: input.selectedLabel || [brandTrim, modelTrim].filter(Boolean).join(' ') || prop.name,
      widthMm: finalWidthMm,
      depthMm: finalDepthMm,
      heightMm: finalHeightMm,
      dimensionSource: resolved.dimensionSource,
      specSources,
      brand: brandTrim ?? prop.brand,
      productUrl: productUrlTrim ?? prop.productUrl,
      warnings: mergedWarnings,
      recommendedMode: prop.compoundParts.length > 0 ? 'compound' : 'parametric',
      photoTextureUrl: undefined,
      sourcePhotoUrl: input.photoUrl,
      bboxNorm,
      surfaceQuadNorm: baseQuad,
    });
  }

  const boxCoords = input.bboxNorm
    ? `[${Math.round(input.bboxNorm.yMin * 1000)}, ${Math.round(input.bboxNorm.xMin * 1000)}, ${Math.round(input.bboxNorm.yMax * 1000)}, ${Math.round(input.bboxNorm.xMax * 1000)}]`
    : 'full frame';

  const productContextLine = hasProductIdentity
    ? `Known product identity: ${[
        brandTrim ? `brand="${brandTrim}"` : '',
        modelTrim ? `model="${modelTrim}"` : '',
        productUrlTrim ? `url="${productUrlTrim}"` : '',
      ]
        .filter(Boolean)
        .join(', ')}.`
    : '';

  const knownDimLine = resolvedKnown
    ? `Known target dimensions (match within 3%): ${[
        resolvedKnown.widthMm
          ? `width=${resolvedKnown.widthMm}mm (${resolved.dimensionSource.widthMm})`
          : '',
        resolvedKnown.depthMm
          ? `depth=${resolvedKnown.depthMm}mm (${resolved.dimensionSource.depthMm})`
          : '',
        resolvedKnown.heightMm
          ? `height=${resolvedKnown.heightMm}mm (${resolved.dimensionSource.heightMm})`
          : '',
        specResult?.seatHeightMm ? `seatHeight=${specResult.seatHeightMm}mm (spec)` : '',
      ]
        .filter(Boolean)
        .join(', ')}.${specResult?.note ? ` Note: ${specResult.note}` : ''}`
    : '';

  const exemplarsText =
    input.preferredMode === 'photo_mapped'
      ? ''
      : formatExemplarsForPrompt(selectExemplars({ hintText: effectiveHint, maxCount: 3 }));

  const modeGuidance =
    input.preferredMode === 'photo_mapped'
      ? `The user chose PHOTO-TEXTURED 3D:
- Set "recommendedMode": "photo_mapped" and "parts": [].
- Estimate true real-world integer millimeter widthMm, depthMm, heightMm for this object.
${knownDimLine ? `- ${knownDimLine}\n` : ''}- Set primaryColor to the outer frame / side finish hex color (e.g. pine wood or painted metal carcass).
- Provide quad_2d (4 clockwise [y, x] corners on 0..1000 grid) tightly tracing the outer edges of the object's front elevation face (or flat floor surface if it is a rug).`
      : `The user chose 3D CAD MESH:
- Prefer "recommendedMode": "compound" with detailed, sculpted millimetre "parts" that faithfully recreate the exact item in the photo (silhouette, cushions, legs, handles, curves, shelves, trim, and colors).
- CRITICAL for open shelving/bookcases/cabinets: include ALL visible horizontal shelves, vertical side uprights, doors/handles, and legs/plinth.
- CRITICAL for architectural fixtures (double closet/alcove doors, sliding doors, louvered utility doors, AC units, wall TVs, radiators, range hoods, curtains, slat wall panels): use category "fixtures" and accurate thin depthMm (e.g. 60-100 mm for door fronts).
${productContextLine ? `- ${productContextLine}\n` : ''}${knownDimLine ? `- ${knownDimLine}\n` : ''}
${PART_RULES_SHEET}

${exemplarsText}`;

  const prompt = `Analyze ONLY the single marked item in this photo inside box_2d=${boxCoords}${input.selectedLabel ? ` (labeled "${input.selectedLabel}")` : ''}.
Ignore everything outside box_2d. Return strictly valid JSON matching this schema:
{
  "name": string,
  "category": "seating" | "tables" | "bedroom" | "storage" | "kitchen" | "bathroom" | "appliances" | "electronics" | "lighting" | "decor" | "plants" | "fixtures",
  "recommendedMode": "parametric" | "compound" | "photo_mapped",
  "recipe": "sofa" | "armchair" | "bed" | "dining_table" | "coffee_table" | "desk" | "chair" | "wardrobe" | "bookshelf" | "tv_console" | "kitchen_base_cabinet" | "kitchen_wall_cabinet" | "kitchen_tall_cabinet" | "kitchen_island" | "fridge" | "oven_range" | "dishwasher" | "washer_dryer" | "toilet" | "vanity_sink" | "bathtub" | "shower_enclosure" | "lamp" | "rug" | "wall_art" | "mirror" | "plant" | "sideboard" | "generic_box",
  "mountType": "floor" | "surface" | "wall",
  "widthMm": integer,
  "depthMm": integer,
  "heightMm": integer,
  "defaultElevationMm": integer,
  "primaryColor": "#RRGGBB",
  "accentColor": "#RRGGBB",
  "materialSpec": string,
  "priceCents": integer | null,
  "currency": "EUR" | "USD" | "GBP" | "ILS",
  "clearanceZones": { "frontMm"?: integer, "leftMm"?: integer, "rightMm"?: integer },
  ${MM_PART_SCHEMA_DOC},
  "box_2d": [ymin, xmin, ymax, xmax],
  "quad_2d": [[y_tl, x_tl], [y_tr, x_tr], [y_br, x_br], [y_bl, x_bl]] | null,
  "isOccluded": boolean,
  "occlusionNote": string | null,
  "confidencePct": 1..100,
  "dimensionAnchorsFound": integer,
  "reasoning": string
}
${modeGuidance}
User hint: ${effectiveHint || 'none'}.`;

  const caller = input.callJson ?? callGeminiJson;
  const imgArg = input.imageBuffer
    ? { buffer: input.imageBuffer, mimeType: input.mimeType ?? 'image/png' }
    : undefined;

  const skipPartsConversion = input.preferredMode === 'photo_mapped';
  const raw1 = await caller(prompt, imgArg);
  const elapsed1 = Math.max(1, Date.now() - startedAt);
  let result = normalizeGeminiVisionItem(raw1, input.photoUrl, elapsed1, {
    knownDimensions: resolvedKnown,
    skipPartsConversion,
  });
  logPartConversionAttempt('item-extract', 1, result.issues, result.plan);

  if (!skipPartsConversion && (shouldTriggerRepair(result.issues) || !result.proposal)) {
    const issueReport = formatIssuesForRepair(result.issues);
    if (issueReport) {
      const repairPrompt = buildRepairPrompt(raw1, issueReport);
      const raw2 = await caller(repairPrompt, imgArg);
      const elapsed2 = Math.max(1, Date.now() - startedAt);
      const repaired = normalizeGeminiVisionItem(raw2, input.photoUrl, elapsed2, {
        knownDimensions: resolvedKnown,
        skipPartsConversion,
      });
      logPartConversionAttempt('item-extract', 2, repaired.issues, repaired.plan);
      if (repaired.proposal) {
        result = repaired;
      }
    }
  }

  const normalized = result.proposal;
  if (!normalized) {
    throw new Error('Gemini returned an invalid proposal for the marked region.');
  }

  const finalBBox = input.bboxNorm ?? normalized.bboxNorm;
  const forcePhoto =
    input.preferredMode === 'photo_mapped' ||
    (!input.preferredMode && normalized.recommendedMode === 'photo_mapped');

  if (forcePhoto) {
    const photoWarnings = preBuildWarnings.length > 0 ? preBuildWarnings : undefined;
    return VisionItemProposalSchema.parse({
      ...normalized,
      widthMm: resolved.knownDimensions.widthMm ?? normalized.widthMm,
      depthMm: resolved.knownDimensions.depthMm ?? normalized.depthMm,
      heightMm: resolved.knownDimensions.heightMm ?? normalized.heightMm,
      dimensionSource: resolved.dimensionSource,
      specSources,
      brand: brandTrim ?? normalized.brand,
      productUrl: productUrlTrim ?? normalized.productUrl,
      recommendedMode: 'photo_mapped',
      compoundParts: [],
      warnings: photoWarnings,
      photoTextureUrl: input.photoUrl,
      bboxNorm: finalBBox,
      surfaceQuadNorm:
        normalized.surfaceQuadNorm ??
        input.surfaceQuadNorm ??
        (finalBBox ? quadFromBBoxNorm(finalBBox) : undefined),
    });
  }

  const reconciled = reconcileBuiltDimensions(
    {
      widthMm: normalized.widthMm,
      depthMm: normalized.depthMm,
      heightMm: normalized.heightMm,
    },
    resolved.knownDimensions,
    resolved.dimensionSource,
    normalized.warnings ?? [],
  );
  const combinedWarnings = [...preBuildWarnings, ...reconciled.filteredPartWarnings];

  return VisionItemProposalSchema.parse({
    ...normalized,
    widthMm: reconciled.widthMm,
    depthMm: reconciled.depthMm,
    heightMm: reconciled.heightMm,
    dimensionSource: reconciled.dimensionSource,
    specSources,
    brand: brandTrim ?? normalized.brand,
    productUrl: productUrlTrim ?? normalized.productUrl,
    warnings: combinedWarnings.length > 0 ? combinedWarnings.slice(0, 32) : undefined,
    recommendedMode: normalized.compoundParts.length > 0 ? 'compound' : 'parametric',
    photoTextureUrl: undefined,
    bboxNorm: finalBBox,
    surfaceQuadNorm: input.surfaceQuadNorm ?? normalized.surfaceQuadNorm,
  });
}

export async function autoTraceDraftWalls(input: {
  imageBuffer?: Buffer;
  mimeType?: string;
  hintText?: string;
}): Promise<AutoTraceWallsProposal> {
  const status = getAiProvidersStatus();
  const startedAt = Date.now();

  if (!status.geminiConfigured || !input.imageBuffer) {
    return AutoTraceWallsProposalSchema.parse({
      walls: [
        { startU: 0.14, startV: 0.16, endU: 0.86, endV: 0.16, kind: 'exterior' },
        { startU: 0.86, startV: 0.16, endU: 0.86, endV: 0.84, kind: 'exterior' },
        { startU: 0.86, startV: 0.84, endU: 0.14, endV: 0.84, kind: 'exterior' },
        { startU: 0.14, startV: 0.84, endU: 0.14, endV: 0.16, kind: 'exterior' },
        { startU: 0.56, startV: 0.16, endU: 0.56, endV: 0.84, kind: 'interior' },
      ],
      openings: [
        { wallIndex: 2, kind: 'door', offsetFraction: 0.25, widthMm: 900 },
        { wallIndex: 0, kind: 'window', offsetFraction: 0.32, widthMm: 1600 },
        { wallIndex: 4, kind: 'door', offsetFraction: 0.5, widthMm: 850 },
      ],
      roomHints: [
        { name: 'Living & Dining', centerU: 0.35, centerV: 0.5 },
        { name: 'Kitchen', centerU: 0.71, centerV: 0.5 },
      ],
      confidencePct: 91,
      summary: 'Extracted 5 watertight walls, 2 doors, 1 window, and 2 labeled rooms.',
      provider: 'mock',
      extractedInMs: 460,
    });
  }

  const prompt = `Trace the architectural floor plan / sketch image into normalized [0..1] UV wall segments (top-left = 0,0, bottom-right = 1,1).
Return strictly valid JSON:
{
  "walls": [{ "startU": 0..1, "startV": 0..1, "endU": 0..1, "endV": 0..1, "kind": "exterior" | "interior" | "partition" }],
  "openings": [{ "wallIndex": integer, "kind": "door" | "window" | "archway", "offsetFraction": 0.1..0.9, "widthMm": integer }],
  "roomHints": [{ "name": string, "centerU": 0..1, "centerV": 0..1 }],
  "confidencePct": 1..100,
  "summary": string
}
Ensure room walls share corner endpoints cleanly so polygons close. Hint: ${input.hintText ?? 'none'}.`;

  const raw = await callGeminiJson(prompt, {
    buffer: input.imageBuffer,
    mimeType: input.mimeType ?? 'image/png',
  });
  const cleaned = (stripNullProperties(raw) as Record<string, unknown>) ?? {};
  const openings = (Array.isArray(cleaned.openings) ? cleaned.openings : []).map((op) => {
    if (!op || typeof op !== 'object') return op;
    const obj = op as Record<string, unknown>;
    return {
      ...obj,
      wallIndex:
        typeof obj.wallIndex === 'number' && Number.isFinite(obj.wallIndex)
          ? Math.max(0, Math.round(obj.wallIndex))
          : obj.wallIndex,
      widthMm:
        typeof obj.widthMm === 'number' && Number.isFinite(obj.widthMm)
          ? Math.round(obj.widthMm)
          : obj.widthMm,
    };
  });

  return AutoTraceWallsProposalSchema.parse({
    ...cleaned,
    walls: Array.isArray(cleaned.walls) ? cleaned.walls : [],
    openings,
    roomHints: Array.isArray(cleaned.roomHints) ? cleaned.roomHints : [],
    confidencePct:
      typeof cleaned.confidencePct === 'number' && Number.isFinite(cleaned.confidencePct)
        ? Math.min(100, Math.max(1, Math.round(cleaned.confidencePct)))
        : cleaned.confidencePct,
    provider: 'gemini',
    extractedInMs: Math.max(1, Date.now() - startedAt),
  });
}

async function pollFalImageTo3D(
  photoBuffer: Buffer,
  mimeType: string,
  falKey: string,
  onProgress: (status: 'cleaning' | 'generating_3d' | 'optimizing') => void,
): Promise<Buffer> {
  onProgress('cleaning');
  const dataUri = `data:${mimeType};base64,${photoBuffer.toString('base64')}`;

  onProgress('generating_3d');
  const submitRes = await fetch('https://queue.fal.run/fal-ai/tripo3d/tripo/v2.5/image-to-3d', {
    method: 'POST',
    headers: {
      Authorization: `Key ${falKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ image_url: dataUri }),
  });

  if (!submitRes.ok) {
    throw new Error(`fal.ai queue error HTTP ${submitRes.status}`);
  }
  const queued = (await submitRes.json()) as {
    status_url?: string;
    response_url?: string;
  };
  if (!queued.status_url || !queued.response_url) {
    throw new Error('fal.ai did not return polling URLs.');
  }

  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const stRes = await fetch(queued.status_url, {
      headers: { Authorization: `Key ${falKey}` },
    });
    const st = (await stRes.json()) as { status?: string };
    if (st.status === 'COMPLETED') {
      onProgress('optimizing');
      const resultRes = await fetch(queued.response_url, {
        headers: { Authorization: `Key ${falKey}` },
      });
      const resultJson = (await resultRes.json()) as {
        model_mesh?: { url?: string };
        pbr_model?: { url?: string };
      };
      const meshUrl = resultJson.pbr_model?.url ?? resultJson.model_mesh?.url;
      if (!meshUrl) throw new Error('fal.ai completed without a GLB mesh URL.');
      const glbRes = await fetch(meshUrl);
      if (!glbRes.ok) throw new Error(`Failed downloading GLB (${glbRes.status})`);
      return Buffer.from(await glbRes.arrayBuffer());
    }
    if (st.status === 'FAILED') {
      throw new Error('fal.ai 3D generation job failed.');
    }
  }
  throw new Error('fal.ai 3D generation timed out.');
}

export async function matchDoorFromPhoto(input: {
  imageBuffer?: Buffer;
  mimeType?: string;
  hintText?: string;
}): Promise<DoorMatchProposal> {
  const status = getAiProvidersStatus();
  if (!status.geminiConfigured || !input.imageBuffer) {
    return DoorMatchProposalSchema.parse({
      doorStyle: 'double',
      doorPanelStyle: 'framed',
      leafColorHex: '#F4F2EE',
      frameColorHex: '#DDD8CE',
      handleFinish: 'black',
      reasoning: 'Mock door match (offline mode).',
      provider: 'mock',
    });
  }

  const hintBlock = input.hintText?.trim()
    ? `\nIMPORTANT USER HINT (strictly prioritize this over visual guesswork): "${input.hintText.trim()}"`
    : '';

  const prompt = `Analyze this photo of an interior or closet door. Return strictly valid JSON matching:
{
  "doorStyle": "single" | "double" | "sliding",
  "doorPanelStyle": "flush" | "framed" | "glass" | "louvered",
  "leafColorHex": "#RRGGBB" (dominant paint or wood hex color of the door leaf),
  "frameColorHex": "#RRGGBB" (dominant hex color of the outer jamb/frame),
  "handleFinish": "nickel" | "black" | "brass",
  "widthMm": integer | null (estimated total door opening width in mm if clear, e.g. 800-1800),
  "heightMm": integer | null (estimated door height in mm if clear, e.g. 2000-2400),
  "reasoning": string (brief 1-sentence summary)
}
Rules:
- Use "double" for twin hinged doors (like hallway closets or French doors), "sliding" for track/bypass sliding doors, and "single" for standard 1-leaf doors.
- Use "louvered" for slatted vent doors, "glass" for doors with glass panes, "framed" for shaker/recessed panel doors, and "flush" for smooth flat modern doors.${hintBlock}`;

  const raw = await callGeminiJson(prompt, {
    buffer: input.imageBuffer,
    mimeType: input.mimeType ?? 'image/jpeg',
  });
  const cleaned = stripNullProperties(raw);
  const obj = cleaned && typeof cleaned === 'object' ? (cleaned as Record<string, unknown>) : {};

  const parsed = DoorMatchProposalSchema.safeParse({
    doorStyle: obj.doorStyle ?? 'single',
    doorPanelStyle: obj.doorPanelStyle ?? 'flush',
    leafColorHex: typeof obj.leafColorHex === 'string' ? obj.leafColorHex : '#C7A27C',
    frameColorHex: typeof obj.frameColorHex === 'string' ? obj.frameColorHex : '#9B7A58',
    handleFinish: obj.handleFinish ?? 'nickel',
    widthMm:
      typeof obj.widthMm === 'number' && Number.isFinite(obj.widthMm)
        ? Math.max(500, Math.min(3600, Math.round(obj.widthMm)))
        : undefined,
    heightMm:
      typeof obj.heightMm === 'number' && Number.isFinite(obj.heightMm)
        ? Math.max(1600, Math.min(2800, Math.round(obj.heightMm)))
        : undefined,
    reasoning: typeof obj.reasoning === 'string' ? obj.reasoning.slice(0, 280) : undefined,
    provider: 'gemini',
  });

  if (!parsed.success) {
    throw new Error('Gemini returned an invalid door match response.');
  }
  return parsed.data;
}

export async function matchWindowFromPhoto(input: {
  imageBuffer?: Buffer;
  mimeType?: string;
  hintText?: string;
}): Promise<WindowMatchProposal> {
  const status = getAiProvidersStatus();
  if (!status.geminiConfigured || !input.imageBuffer) {
    return WindowMatchProposalSchema.parse({
      windowStyle: 'sliding',
      windowPanelCount: 2,
      windowMullionStyle: 'none',
      windowGlassType: 'clear',
      frameColorHex: '#3A3835',
      sillColorHex: '#E6E1D8',
      frameThicknessMm: 40,
      windowCoveringType: 'roller_shutter',
      windowCoveringOpenPct: 60,
      windowCoveringColorHex: '#E4DDD2',
      reasoning: 'Mock window match with roller shutter (offline mode).',
      provider: 'mock',
    });
  }

  const hintBlock = input.hintText?.trim()
    ? `\nIMPORTANT USER HINT (strictly prioritize this over visual guesswork — e.g. if the user says "swing" or "casement" or "single swing", use "casement" and windowPanelCount: 1): "${input.hintText.trim()}"`
    : '';

  const prompt = `Analyze this photo of an architectural window (including any built-in exterior/recessed roller shutter). Return strictly valid JSON matching:
{
  "windowStyle": "fixed" | "sliding" | "casement" | "awning",
  "windowPanelCount": integer (1, 2, 3, or 4 — number of sliding wings or casement leaves),
  "windowMullionStyle": "none" | "center" | "grid",
  "windowGlassType": "clear" | "frosted" | "tinted",
  "frameColorHex": "#RRGGBB" (dominant hex color of the aluminum/wood/PVC window frame),
  "sillColorHex": "#RRGGBB" | null (dominant hex color of the bottom window sill if visible),
  "frameThicknessMm": integer | null (estimated outer frame profile width in mm, typically 30-75),
  "windowCoveringType": "none" | "roller_shutter",
  "windowCoveringOpenPct": integer | null (0 = shutter fully closed, 50 = half open, 100 = fully open/retracted),
  "windowCoveringColorHex": "#RRGGBB" | null (dominant hex color of the roller shutter slats/box),
  "reasoning": string (brief 1-sentence summary)
}
Rules:
- Use "sliding" for horizontal track sliding windows (with windowPanelCount 2, 3, or 4), "casement" for side-hinged swing windows (1 or 2), "awning" for top/bottom tilt-open windows, and "fixed" for non-opening picture windows.
- Use "frosted" for translucent/privacy bathroom glass, "tinted" for dark/solar glass, and "clear" for normal transparent glass.
- Use "grid" for French/Georgian divided-lite bars, "center" for a single cross/center bar, and "none" for clean uninterrupted glass panes.
- Use "roller_shutter" if an exterior/recessed horizontal aluminum roll-down shutter (tris) or top shutter box is present; otherwise use "none" (ignore curtains or interior blinds).${hintBlock}`;

  const raw = await callGeminiJson(prompt, {
    buffer: input.imageBuffer,
    mimeType: input.mimeType ?? 'image/jpeg',
  });
  const cleaned = stripNullProperties(raw);
  const obj = cleaned && typeof cleaned === 'object' ? (cleaned as Record<string, unknown>) : {};

  const parsed = WindowMatchProposalSchema.safeParse({
    windowStyle: obj.windowStyle ?? 'sliding',
    windowPanelCount:
      typeof obj.windowPanelCount === 'number' && Number.isFinite(obj.windowPanelCount)
        ? Math.max(1, Math.min(4, Math.round(obj.windowPanelCount)))
        : 2,
    windowMullionStyle: obj.windowMullionStyle ?? 'none',
    windowGlassType: obj.windowGlassType ?? 'clear',
    frameColorHex: typeof obj.frameColorHex === 'string' ? obj.frameColorHex : '#4B4843',
    sillColorHex: typeof obj.sillColorHex === 'string' ? obj.sillColorHex : undefined,
    frameThicknessMm:
      typeof obj.frameThicknessMm === 'number' && Number.isFinite(obj.frameThicknessMm)
        ? Math.max(0, Math.min(120, Math.round(obj.frameThicknessMm)))
        : undefined,
    windowCoveringType: obj.windowCoveringType === 'roller_shutter' ? 'roller_shutter' : 'none',
    windowCoveringOpenPct:
      typeof obj.windowCoveringOpenPct === 'number' && Number.isFinite(obj.windowCoveringOpenPct)
        ? Math.max(0, Math.min(100, Math.round(obj.windowCoveringOpenPct)))
        : undefined,
    windowCoveringColorHex:
      typeof obj.windowCoveringColorHex === 'string' ? obj.windowCoveringColorHex : undefined,
    reasoning: typeof obj.reasoning === 'string' ? obj.reasoning.slice(0, 280) : undefined,
    provider: 'gemini',
  });

  if (!parsed.success) {
    throw new Error('Gemini returned an invalid window match response.');
  }
  return parsed.data;
}

export async function runImageTo3DProvider(input: {
  assetsDir: string;
  sourcePhotoBuffer?: Buffer;
  sourceMimeType?: string;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  primaryColor: string;
  accentColor: string;
  hintText?: string;
  onProgress: (status: 'cleaning' | 'generating_3d' | 'optimizing') => void;
}): Promise<ModelAssetConfig> {
  const status = getAiProvidersStatus();
  const fastTestMode =
    process.env.VITEST === 'true' || process.env.HOUSE_PLAN_AI_MOCK === '1';
  const tickMs = fastTestMode ? 15 : 280;

  let glbBuffer: Buffer;
  let providerUsed: ModelAssetConfig['provider'] = 'mock';

  if (status.imageTo3DConfigured && status.imageTo3DProvider === 'fal' && input.sourcePhotoBuffer) {
    const falKey = process.env.FAL_KEY!.trim();
    glbBuffer = await pollFalImageTo3D(
      input.sourcePhotoBuffer,
      input.sourceMimeType ?? 'image/png',
      falKey,
      input.onProgress,
    );
    providerUsed = 'fal';
  } else {
    input.onProgress('cleaning');
    await new Promise((r) => setTimeout(r, tickMs));
    input.onProgress('generating_3d');
    await new Promise((r) => setTimeout(r, tickMs));
    input.onProgress('optimizing');
    await new Promise((r) => setTimeout(r, tickMs));
    glbBuffer = buildMockSculptedGlb({
      widthMm: input.widthMm,
      depthMm: input.depthMm,
      heightMm: input.heightMm,
      primaryColor: input.primaryColor,
      accentColor: input.accentColor,
    });
    providerUsed = 'mock';
  }

  const inspected = inspectGlbBuffer(glbBuffer);
  const assetId = crypto.randomUUID();
  const safeFileName = `${assetId}.glb`;
  const modelsDir = path.join(input.assetsDir, 'models');
  await fs.mkdir(modelsDir, { recursive: true });
  await fs.writeFile(path.join(modelsDir, safeFileName), glbBuffer);

  return {
    assetId,
    url: `/assets/models/${safeFileName}`,
    format: 'glb',
    originalFileName: `${(input.hintText ?? 'generated-item').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'item'}.glb`,
    frontYawDeg: 0,
    zUpFix: false,
    scaleMode: 'exact_box',
    triangleCount: inspected.triangleCount,
    fileSizeBytes: glbBuffer.length,
    provider: providerUsed,
  };
}

function inferMockPaletteFromPrompt(
  prompt: string,
  fallbackPrimary: string,
  fallbackAccent: string,
): { primary: string; accent: string; materialNote: string } {
  const lower = prompt.toLowerCase();
  let primary = fallbackPrimary;
  let accent = fallbackAccent;
  const notes: string[] = [];

  if (lower.includes('walnut')) {
    primary = '#6B4C35';
    notes.push('Warm Walnut');
  } else if (lower.includes('oak')) {
    primary = '#C4A076';
    notes.push('Natural Oak');
  } else if (lower.includes('white') || lower.includes('ivory') || lower.includes('cream')) {
    primary = '#F2EFE9';
    notes.push('Matte Ivory');
  } else if (lower.includes('black') || lower.includes('charcoal') || lower.includes('dark')) {
    primary = '#2F3134';
    notes.push('Matte Charcoal');
  } else if (lower.includes('sage') || lower.includes('green') || lower.includes('olive')) {
    primary = '#8E9E8B';
    notes.push('Sage Finish');
  } else if (lower.includes('navy') || lower.includes('blue')) {
    primary = '#3E536E';
    notes.push('Deep Navy');
  } else if (lower.includes('terracotta') || lower.includes('rust')) {
    primary = '#B86B4E';
    notes.push('Terracotta');
  } else if (lower.includes('beige') || lower.includes('sand') || lower.includes('linen')) {
    primary = '#D8CFC1';
    notes.push('Warm Linen');
  }

  if (lower.includes('brass') || lower.includes('gold')) {
    accent = '#C59B43';
    notes.push('Brushed Brass');
  } else if (lower.includes('chrome') || lower.includes('nickel') || lower.includes('silver')) {
    accent = '#C8CCD0';
    notes.push('Brushed Nickel');
  } else if (lower.includes('marble') || lower.includes('stone')) {
    accent = '#EAE6DF';
    notes.push('Marble Top');
  } else if (lower.includes('black metal') || lower.includes('black leg') || lower.includes('matte black')) {
    accent = '#232426';
    notes.push('Black Metal');
  }

  return {
    primary,
    accent,
    materialNote: notes.join(' & ') || 'Enhanced Studio Finish',
  };
}

export async function enhanceCatalogItemWithAi(input: {
  item: CatalogItem;
  prompt: string;
  keepDimensions: boolean;
  images: Array<{ buffer: Buffer; mimeType: string }>;
  knownDimensions?: KnownDimensions;
  brand?: string;
  model?: string;
  productUrl?: string;
  lookupSpecs?: boolean;
  lookupTimeoutMs?: number;
  db?: Database.Database;
  callJson?: GeminiJsonCaller;
  callSearch?: ProductSpecLookupInput['callSearch'];
}): Promise<EnhanceCatalogItemProposal> {
  const status = getAiProvidersStatus();
  const promptText = input.prompt.trim();

  const brandTrim = input.brand?.trim() || input.item.brand?.trim() || undefined;
  const modelTrim = input.model?.trim() || undefined;
  const productUrlTrim = input.productUrl?.trim() || input.item.productUrl?.trim() || undefined;
  const hasExplicitProductIdentity = Boolean(
    (input.brand?.trim() && input.model?.trim()) || input.productUrl?.trim(),
  );
  const hasLookupIdentity = Boolean((brandTrim && modelTrim) || productUrlTrim);
  const shouldLookup = input.lookupSpecs ?? hasExplicitProductIdentity;

  let specResult:
    | Extract<Awaited<ReturnType<typeof lookupProductSpecs>>, { status: 'found' }>['result']
    | null = null;
  let lookupFailedWarning: string | undefined;
  if (shouldLookup && hasLookupIdentity) {
    const outcome = await lookupProductSpecs({
      brand: brandTrim,
      model: modelTrim,
      productUrl: productUrlTrim,
      hint: [input.item.name, promptText].filter(Boolean).join(' · '),
      db: input.db,
      timeoutMs: input.lookupTimeoutMs,
      callSearch: input.callSearch,
    });
    if (outcome.status === 'found') {
      specResult = outcome.result;
    } else {
      const productLabel =
        [brandTrim, modelTrim].filter(Boolean).join(' ') || productUrlTrim || input.item.name;
      lookupFailedWarning = formatSpecLookupWarning(
        outcome,
        productLabel,
        'using existing/estimated dimensions',
      );
    }
  }

  const resolved = resolveDimensions(input.knownDimensions, specResult?.dims);
  const cleanedSpecSources = specResult?.sources.length
    ? sanitizeHttpsUrls(specResult.sources, 5)
    : [];
  const specSources =
    cleanedSpecSources.length > 0 ? cleanedSpecSources : input.item.specSources;

  // Per-axis target dimensions: explicit measured/spec overrides keepDimensions
  const targetKnown: KnownDimensions = {};
  const finalDimensionSource: DimensionSource = {};
  for (const axis of ['widthMm', 'depthMm', 'heightMm'] as const) {
    if (resolved.knownDimensions[axis] !== undefined) {
      targetKnown[axis] = resolved.knownDimensions[axis];
      finalDimensionSource[axis] = resolved.dimensionSource[axis];
    } else if (input.keepDimensions) {
      targetKnown[axis] = input.item[axis];
      finalDimensionSource[axis] = input.item.dimensionSource?.[axis] ?? 'estimated';
    } else {
      finalDimensionSource[axis] = 'estimated';
    }
  }

  const hasAnyTargetDim =
    targetKnown.widthMm !== undefined ||
    targetKnown.depthMm !== undefined ||
    targetKnown.heightMm !== undefined;
  const preBuildWarnings = [
    ...resolved.warnings,
    ...(lookupFailedWarning ? [lookupFailedWarning] : []),
  ];

  if (!input.callJson && !status.geminiConfigured) {
    const palette = inferMockPaletteFromPrompt(
      promptText,
      input.item.primaryColor,
      input.item.accentColor,
    );
    const outW = targetKnown.widthMm ?? input.item.widthMm;
    const outD = targetKnown.depthMm ?? input.item.depthMm;
    const outH = targetKnown.heightMm ?? input.item.heightMm;
    const mockParts: CompoundPart[] =
      input.item.compoundParts && input.item.compoundParts.length > 0
        ? input.item.compoundParts.map((p, idx) => ({
            ...p,
            color: idx % 3 === 0 ? palette.primary : idx % 3 === 1 ? palette.accent : p.color,
          }))
        : mmPartsToCompound(
            [
              {
                label: 'Base Leg',
                shape: 'tapered_cylinder',
                size: {
                  w: Math.max(24, Math.round(outW * 0.06)),
                  h: Math.max(40, Math.round(outH * 0.18)),
                  d: Math.max(24, Math.round(outD * 0.06)),
                },
                at: {
                  x: Math.round(outW * 0.42),
                  y: Math.round(outH * 0.09),
                  z: Math.round(outD * 0.4),
                },
                color: palette.accent,
                roughness: 0.35,
                metalness: 0.48,
                mirror: ['x', 'z'],
              },
              {
                label: 'Main Body',
                shape: 'rounded_box',
                size: {
                  w: Math.round(outW * 0.96),
                  h: Math.round(outH * 0.74),
                  d: Math.round(outD * 0.94),
                },
                at: {
                  x: 0,
                  y: Math.round(outH * 0.55),
                  z: 0,
                },
                bevelMm: 22,
                color: palette.primary,
                roughness: 0.65,
                metalness: 0.05,
              },
              {
                label: 'Top Trim',
                shape: 'rounded_box',
                size: {
                  w: outW,
                  h: Math.max(16, Math.round(outH * 0.08)),
                  d: outD,
                },
                at: {
                  x: 0,
                  y: Math.round(outH * 0.96),
                  z: 0,
                },
                bevelMm: 10,
                color: palette.accent,
                roughness: 0.42,
                metalness: 0.15,
              },
            ],
            { category: input.item.category },
          ).compoundParts;

    return EnhanceCatalogItemProposalSchema.parse({
      name: `${input.item.name} (Enhanced)`,
      renderMode: 'compound',
      recipe: input.item.recipe,
      widthMm: outW,
      depthMm: outD,
      heightMm: outH,
      dimensionSource: finalDimensionSource,
      specSources,
      brand: brandTrim,
      productUrl: productUrlTrim,
      primaryColor: palette.primary,
      accentColor: palette.accent,
      materialSpec: palette.materialNote,
      compoundParts: mockParts,
      reasoning: `Mock offline enhancement applied (${palette.materialNote}). Configure GEMINI_API_KEY for full AI sculptural refinement.`,
      warnings: preBuildWarnings.length > 0 ? preBuildWarnings : undefined,
      provider: 'mock',
    });
  }

  const existingPartsMm = compoundToMmParts(input.item);
  const existingSummary = {
    name: input.item.name,
    category: input.item.category,
    recipe: input.item.recipe,
    mountType: input.item.mountType,
    widthMm: input.item.widthMm,
    depthMm: input.item.depthMm,
    heightMm: input.item.heightMm,
    primaryColor: input.item.primaryColor,
    accentColor: input.item.accentColor,
    materialSpec: input.item.materialSpec,
    existingPartsCount: existingPartsMm.length,
    existingPartsMm,
  };

  const targetAxisParts = [
    targetKnown.widthMm ? `widthMm=${targetKnown.widthMm}` : '',
    targetKnown.depthMm ? `depthMm=${targetKnown.depthMm}` : '',
    targetKnown.heightMm ? `heightMm=${targetKnown.heightMm}` : '',
    specResult?.seatHeightMm ? `seatHeightMm=${specResult.seatHeightMm}` : '',
  ].filter(Boolean);

  const dimensionRule = hasAnyTargetDim
    ? `MUST match these target dimensions within 3%: ${targetAxisParts.join(', ')}.${
        specResult?.note ? ` (${specResult.note})` : ''
      }`
    : `You may adjust widthMm, depthMm, heightMm (positive integers in mm) if the user's prompt or reference photos clearly call for different proportions; otherwise keep close to ${input.item.widthMm}x${input.item.depthMm}x${input.item.heightMm} mm.`;

  const exemplarsText = formatExemplarsForPrompt(
    selectExemplars({
      category: input.item.category,
      recipe: input.item.recipe,
      hintText: promptText,
      maxCount: 3,
    }),
  );

  const geminiPrompt = `You are a senior architectural furniture CAD designer.
Enhance the following existing catalog item based on the user's instructions${
    input.images.length > 0 ? ` and the ${input.images.length} attached reference photo(s)` : ''
  }.

EXISTING ITEM (all ${existingPartsMm.length} existing parts in item-local millimetres):
${JSON.stringify(existingSummary, null, 2)}

USER ENHANCEMENT REQUEST:
${promptText || 'Enhance visual realism, proportions, trim, hardware, and surface finishes based on the reference photos.'}

RULES:
- ${dimensionRule}
- Set "renderMode": "compound" and return the complete enhanced millimetre "parts" list.

${PART_RULES_SHEET}

${exemplarsText}

Return strictly valid JSON matching:
{
  "name": string,
  "renderMode": "compound",
  "recipe": "${input.item.recipe}",
  "widthMm": integer,
  "depthMm": integer,
  "heightMm": integer,
  "primaryColor": "#RRGGBB",
  "accentColor": "#RRGGBB",
  "materialSpec": string,
  ${MM_PART_SCHEMA_DOC},
  "reasoning": string (brief summary of what was enhanced, max 350 chars)
}`;

  const caller = input.callJson ?? callGeminiJson;
  const imgArg = input.images.length > 0 ? input.images : undefined;
  const convertOpts = {
    category: input.item.category,
    knownDimensions: hasAnyTargetDim ? targetKnown : undefined,
  };

  const evaluateEnhancePayload = (rawPayload: unknown, attempt: number) => {
    const cleaned = (stripNullProperties(rawPayload) as Record<string, unknown>) ?? {};
    const plan =
      typeof cleaned.plan === 'string' && cleaned.plan.trim().length > 0
        ? cleaned.plan.trim()
        : undefined;
    const rawParts = Array.isArray(cleaned.parts)
      ? cleaned.parts
      : Array.isArray(cleaned.compoundParts)
        ? cleaned.compoundParts
        : [];
    const converted = mmPartsToCompound(rawParts, convertOpts);
    logPartConversionAttempt('enhance', attempt, converted.issues, plan);
    return { cleaned, converted };
  };

  const raw1 = await caller(geminiPrompt, imgArg);
  let state = evaluateEnhancePayload(raw1, 1);

  if (shouldTriggerRepair(state.converted.issues)) {
    const issueReport = formatIssuesForRepair(state.converted.issues);
    if (issueReport) {
      const repairPrompt = buildRepairPrompt(raw1, issueReport);
      const raw2 = await caller(repairPrompt, imgArg);
      const repaired = evaluateEnhancePayload(raw2, 2);
      if (repaired.converted.compoundParts.length > 0 || state.converted.compoundParts.length === 0) {
        state = repaired;
      }
    }
  }

  const { cleaned, converted } = state;
  const validParts = converted.compoundParts;
  const partWarnings = formatIssuesForWarnings(converted.issues) ?? [];

  const builtDims = {
    widthMm:
      validParts.length > 0
        ? converted.widthMm
        : Math.max(50, Math.round(Number(cleaned.widthMm) || input.item.widthMm)),
    depthMm:
      validParts.length > 0
        ? converted.depthMm
        : Math.max(20, Math.round(Number(cleaned.depthMm) || input.item.depthMm)),
    heightMm:
      validParts.length > 0
        ? converted.heightMm
        : Math.max(20, Math.round(Number(cleaned.heightMm) || input.item.heightMm)),
  };
  // Apply the 15% rule ONLY to axes with explicit measured/spec targets;
  // axes held by keepDimensions always keep input.item[axis], existing source, and any warning.
  const reconciled = reconcileBuiltDimensions(
    builtDims,
    resolved.knownDimensions,
    finalDimensionSource,
    partWarnings,
  );
  const outWidthMm =
    resolved.knownDimensions.widthMm !== undefined
      ? reconciled.widthMm
      : input.keepDimensions
        ? input.item.widthMm
        : reconciled.widthMm;
  const outDepthMm =
    resolved.knownDimensions.depthMm !== undefined
      ? reconciled.depthMm
      : input.keepDimensions
        ? input.item.depthMm
        : reconciled.depthMm;
  const outHeightMm =
    resolved.knownDimensions.heightMm !== undefined
      ? reconciled.heightMm
      : input.keepDimensions
        ? input.item.heightMm
        : reconciled.heightMm;
  const outDimensionSource: DimensionSource = {
    widthMm:
      resolved.knownDimensions.widthMm !== undefined
        ? reconciled.dimensionSource.widthMm
        : finalDimensionSource.widthMm,
    depthMm:
      resolved.knownDimensions.depthMm !== undefined
        ? reconciled.dimensionSource.depthMm
        : finalDimensionSource.depthMm,
    heightMm:
      resolved.knownDimensions.heightMm !== undefined
        ? reconciled.dimensionSource.heightMm
        : finalDimensionSource.heightMm,
  };
  const combinedWarnings = [...preBuildWarnings, ...reconciled.filteredPartWarnings];

  return EnhanceCatalogItemProposalSchema.parse({
    name:
      typeof cleaned.name === 'string' && cleaned.name.trim()
        ? cleaned.name.trim().slice(0, 160)
        : `${input.item.name} (Enhanced)`,
    renderMode: validParts.length > 0 ? 'compound' : 'parametric',
    recipe: input.item.recipe,
    widthMm: outWidthMm,
    depthMm: outDepthMm,
    heightMm: outHeightMm,
    dimensionSource: outDimensionSource,
    specSources,
    brand: brandTrim,
    productUrl: productUrlTrim,
    primaryColor:
      typeof cleaned.primaryColor === 'string' && cleaned.primaryColor.trim().length >= 4
        ? cleaned.primaryColor.trim()
        : input.item.primaryColor,
    accentColor:
      typeof cleaned.accentColor === 'string' && cleaned.accentColor.trim().length >= 4
        ? cleaned.accentColor.trim()
        : input.item.accentColor,
    materialSpec:
      typeof cleaned.materialSpec === 'string' && cleaned.materialSpec.trim()
        ? cleaned.materialSpec.trim().slice(0, 160)
        : input.item.materialSpec,
    compoundParts: validParts,
    reasoning:
      typeof cleaned.reasoning === 'string' && cleaned.reasoning.trim()
        ? cleaned.reasoning.trim().slice(0, 400)
        : 'Enhanced geometry, proportions, and surface materials.',
    warnings: combinedWarnings.length > 0 ? combinedWarnings.slice(0, 32) : undefined,
    provider: 'gemini',
  });
}
