import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  AutoTraceWallsProposalSchema,
  VisionItemProposalSchema,
  type AiProvidersStatus,
  type AutoTraceWallsProposal,
  type CompoundPart,
  type ModelAssetConfig,
  type VisionItemProposal,
} from '@house-plan/shared';
import { buildMockSculptedGlb, inspectGlbBuffer } from '../assets/glbUtils.js';

const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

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

export function getAiProvidersStatus(): AiProvidersStatus {
  const forceMock = process.env.HOUSE_PLAN_AI_MOCK === '1';
  const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  const geminiModel = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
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
  image?: { buffer: Buffer; mimeType: string },
): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  if (image) {
    parts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: image.buffer.toString('base64'),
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

function buildMockSideboardParts(primary: string, accent: string): CompoundPart[] {
  return [
    { label: 'Plinth Frame', shape: 'box', widthFrac: 0.94, heightFrac: 0.14, depthFrac: 0.88, cxFrac: 0, cyFrac: 0.07, czFrac: 0, color: accent, roughness: 0.65, metalness: 0.15, role: 'accent' },
    { label: 'Cabinet Carcass', shape: 'rounded_box', widthFrac: 1, heightFrac: 0.84, depthFrac: 0.94, cxFrac: 0, cyFrac: 0.56, czFrac: -0.02, bevelMm: 10, color: primary, roughness: 0.72, metalness: 0.04, role: 'primary' },
    { label: 'Left Door', shape: 'rounded_box', widthFrac: 0.31, heightFrac: 0.76, depthFrac: 0.05, cxFrac: -0.32, cyFrac: 0.56, czFrac: 0.47, bevelMm: 6, color: primary, roughness: 0.68, metalness: 0.04, role: 'primary' },
    { label: 'Center Door', shape: 'rounded_box', widthFrac: 0.31, heightFrac: 0.76, depthFrac: 0.05, cxFrac: 0, cyFrac: 0.56, czFrac: 0.47, bevelMm: 6, color: primary, roughness: 0.68, metalness: 0.04, role: 'primary' },
    { label: 'Right Door', shape: 'rounded_box', widthFrac: 0.31, heightFrac: 0.76, depthFrac: 0.05, cxFrac: 0.32, cyFrac: 0.56, czFrac: 0.47, bevelMm: 6, color: primary, roughness: 0.68, metalness: 0.04, role: 'primary' },
    { label: 'Top Tray', shape: 'rounded_box', widthFrac: 1.01, heightFrac: 0.05, depthFrac: 1, cxFrac: 0, cyFrac: 0.975, czFrac: 0, bevelMm: 6, color: accent, roughness: 0.58, metalness: 0.06, role: 'accent' },
  ];
}

function buildMockArmchairParts(primary: string, accent: string): CompoundPart[] {
  return [
    { label: 'FL Leg', shape: 'tapered_cylinder', widthFrac: 0.06, heightFrac: 0.24, depthFrac: 0.06, cxFrac: -0.38, cyFrac: 0.12, czFrac: 0.38, color: accent, roughness: 0.65, metalness: 0.05, role: 'accent' },
    { label: 'FR Leg', shape: 'tapered_cylinder', widthFrac: 0.06, heightFrac: 0.24, depthFrac: 0.06, cxFrac: 0.38, cyFrac: 0.12, czFrac: 0.38, color: accent, roughness: 0.65, metalness: 0.05, role: 'accent' },
    { label: 'BL Leg', shape: 'tapered_cylinder', widthFrac: 0.06, heightFrac: 0.24, depthFrac: 0.06, cxFrac: -0.38, cyFrac: 0.12, czFrac: -0.38, color: accent, roughness: 0.65, metalness: 0.05, role: 'accent' },
    { label: 'BR Leg', shape: 'tapered_cylinder', widthFrac: 0.06, heightFrac: 0.24, depthFrac: 0.06, cxFrac: 0.38, cyFrac: 0.12, czFrac: -0.38, color: accent, roughness: 0.65, metalness: 0.05, role: 'accent' },
    { label: 'Seat Cushion', shape: 'rounded_box', widthFrac: 0.88, heightFrac: 0.26, depthFrac: 0.84, cxFrac: 0, cyFrac: 0.37, czFrac: 0.04, bevelMm: 35, color: primary, roughness: 0.84, metalness: 0.02, role: 'primary' },
    { label: 'Curved Backrest', shape: 'rounded_box', widthFrac: 0.94, heightFrac: 0.54, depthFrac: 0.26, cxFrac: 0, cyFrac: 0.72, czFrac: -0.34, bevelMm: 35, color: primary, roughness: 0.84, metalness: 0.02, role: 'primary' },
    { label: 'Left Arm', shape: 'rounded_box', widthFrac: 0.15, heightFrac: 0.38, depthFrac: 0.82, cxFrac: -0.42, cyFrac: 0.55, czFrac: 0, bevelMm: 28, color: accent, roughness: 0.72, metalness: 0.04, role: 'accent' },
    { label: 'Right Arm', shape: 'rounded_box', widthFrac: 0.15, heightFrac: 0.38, depthFrac: 0.82, cxFrac: 0.42, cyFrac: 0.55, czFrac: 0, bevelMm: 28, color: accent, roughness: 0.72, metalness: 0.04, role: 'accent' },
  ];
}

function buildMockSofaParts(primary: string, accent: string): CompoundPart[] {
  return [
    { label: 'Base Rail', shape: 'rounded_box', widthFrac: 0.96, heightFrac: 0.12, depthFrac: 0.92, cxFrac: 0, cyFrac: 0.2, czFrac: 0, bevelMm: 12, color: accent, roughness: 0.68, metalness: 0.04, role: 'accent' },
    { label: 'Left Cushion', shape: 'rounded_box', widthFrac: 0.41, heightFrac: 0.25, depthFrac: 0.78, cxFrac: -0.21, cyFrac: 0.39, czFrac: 0.07, bevelMm: 36, color: primary, roughness: 0.86, metalness: 0.02, role: 'primary' },
    { label: 'Right Cushion', shape: 'rounded_box', widthFrac: 0.41, heightFrac: 0.25, depthFrac: 0.78, cxFrac: 0.21, cyFrac: 0.39, czFrac: 0.07, bevelMm: 36, color: primary, roughness: 0.86, metalness: 0.02, role: 'primary' },
    { label: 'Back Cushion', shape: 'rounded_box', widthFrac: 0.86, heightFrac: 0.48, depthFrac: 0.24, cxFrac: 0, cyFrac: 0.72, czFrac: -0.35, bevelMm: 36, color: primary, roughness: 0.86, metalness: 0.02, role: 'primary' },
    { label: 'Left Arm', shape: 'rounded_box', widthFrac: 0.12, heightFrac: 0.56, depthFrac: 0.96, cxFrac: -0.44, cyFrac: 0.46, czFrac: 0, bevelMm: 26, color: primary, roughness: 0.84, metalness: 0.02, role: 'primary' },
    { label: 'Right Arm', shape: 'rounded_box', widthFrac: 0.12, heightFrac: 0.56, depthFrac: 0.96, cxFrac: 0.44, cyFrac: 0.46, czFrac: 0, bevelMm: 26, color: primary, roughness: 0.84, metalness: 0.02, role: 'primary' },
    { label: 'FL Leg', shape: 'tapered_cylinder', widthFrac: 0.03, heightFrac: 0.16, depthFrac: 0.03, cxFrac: -0.44, cyFrac: 0.08, czFrac: 0.4, color: accent, roughness: 0.65, metalness: 0.06, role: 'accent' },
    { label: 'FR Leg', shape: 'tapered_cylinder', widthFrac: 0.03, heightFrac: 0.16, depthFrac: 0.03, cxFrac: 0.44, cyFrac: 0.08, czFrac: 0.4, color: accent, roughness: 0.65, metalness: 0.06, role: 'accent' },
    { label: 'BL Leg', shape: 'tapered_cylinder', widthFrac: 0.03, heightFrac: 0.16, depthFrac: 0.03, cxFrac: -0.44, cyFrac: 0.08, czFrac: -0.4, color: accent, roughness: 0.65, metalness: 0.06, role: 'accent' },
    { label: 'BR Leg', shape: 'tapered_cylinder', widthFrac: 0.03, heightFrac: 0.16, depthFrac: 0.03, cxFrac: 0.44, cyFrac: 0.08, czFrac: -0.4, color: accent, roughness: 0.65, metalness: 0.06, role: 'accent' },
  ];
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
      compoundParts: [
        { label: 'Brass Base', shape: 'cylinder', widthFrac: 0.48, heightFrac: 0.14, depthFrac: 0.48, cxFrac: 0, cyFrac: 0.07, czFrac: 0, color: '#B89763', roughness: 0.3, metalness: 0.72, role: 'metal' },
        { label: 'Stem', shape: 'cylinder', widthFrac: 0.1, heightFrac: 0.46, depthFrac: 0.1, cxFrac: 0, cyFrac: 0.35, czFrac: 0, color: '#B89763', roughness: 0.3, metalness: 0.72, role: 'metal' },
        { label: 'Shade', shape: 'sphere', widthFrac: 1, heightFrac: 0.46, depthFrac: 1, cxFrac: 0, cyFrac: 0.77, czFrac: 0, color: '#F5F2EB', roughness: 0.85, metalness: 0.02, role: 'primary' },
      ],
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
      category: 'decor',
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

export async function extractFurnitureFromPhoto(input: {
  imageBuffer?: Buffer;
  mimeType?: string;
  photoUrl?: string;
  hintText?: string;
  originalFileName?: string;
}): Promise<VisionItemProposal> {
  const status = getAiProvidersStatus();
  const startedAt = Date.now();

  if (!status.geminiConfigured || !input.imageBuffer) {
    return buildMockProposal(input);
  }

  const prompt = `Analyze this furniture/home product photo or spec sheet and return strictly valid JSON matching this schema:
{
  "name": string,
  "category": "seating" | "tables" | "bedroom" | "storage" | "kitchen" | "bathroom" | "appliances" | "lighting" | "decor",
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
  "compoundParts": [{ "label"?: string, "shape": "box"|"rounded_box"|"cylinder"|"tapered_cylinder"|"sphere", "widthFrac": 0.01..1.2, "heightFrac": 0.01..1.2, "depthFrac": 0.01..1.2, "cxFrac": -0.6..0.6, "cyFrac": 0..1.1, "czFrac": -0.6..0.6, "bevelMm"?: 0..80, "color": "#RRGGBB", "roughness": 0..1, "metalness": 0..1 }],
  "confidencePct": 1..100,
  "dimensionAnchorsFound": integer,
  "reasoning": string
}
Notes: Use "photo_mapped" for rugs, wall art, or mirrors. cyFrac is the normalized part CENTER Y fraction from bottom=0 to top=1 so parts stack onto min.y=0. Read any printed dimensions in the image faithfully into widthMm/depthMm/heightMm. User hint: ${input.hintText ?? 'none'}.`;

  const raw = await callGeminiJson(prompt, {
    buffer: input.imageBuffer,
    mimeType: input.mimeType ?? 'image/png',
  });
  const cleaned = (stripNullProperties(raw) as Record<string, unknown>) ?? {};
  const roundInt = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : v;
  const rawClearance =
    cleaned.clearanceZones && typeof cleaned.clearanceZones === 'object'
      ? (cleaned.clearanceZones as Record<string, unknown>)
      : {};
  const clearanceZones: Record<string, unknown> = {};
  for (const key of ['frontMm', 'leftMm', 'rightMm']) {
    if (typeof rawClearance[key] === 'number' && Number.isFinite(rawClearance[key])) {
      clearanceZones[key] = Math.round(rawClearance[key]);
    }
  }

  return VisionItemProposalSchema.parse({
    ...cleaned,
    widthMm: roundInt(cleaned.widthMm),
    depthMm: roundInt(cleaned.depthMm),
    heightMm: roundInt(cleaned.heightMm),
    defaultElevationMm:
      typeof cleaned.defaultElevationMm === 'number' && Number.isFinite(cleaned.defaultElevationMm)
        ? Math.max(0, Math.round(cleaned.defaultElevationMm))
        : 0,
    confidencePct:
      typeof cleaned.confidencePct === 'number' && Number.isFinite(cleaned.confidencePct)
        ? Math.min(100, Math.max(1, Math.round(cleaned.confidencePct)))
        : cleaned.confidencePct,
    dimensionAnchorsFound:
      typeof cleaned.dimensionAnchorsFound === 'number' && Number.isFinite(cleaned.dimensionAnchorsFound)
        ? Math.max(0, Math.round(cleaned.dimensionAnchorsFound))
        : cleaned.dimensionAnchorsFound,
    clearanceZones,
    compoundParts: Array.isArray(cleaned.compoundParts) ? cleaned.compoundParts : [],
    priceCents:
      typeof cleaned.priceCents === 'number' && Number.isFinite(cleaned.priceCents)
        ? Math.max(0, Math.round(cleaned.priceCents))
        : undefined,
    photoTextureUrl:
      cleaned.recommendedMode === 'photo_mapped' ? input.photoUrl : undefined,
    sourcePhotoUrl: input.photoUrl,
    provider: 'gemini',
    extractedInMs: Math.max(1, Date.now() - startedAt),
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
