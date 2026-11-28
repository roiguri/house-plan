import type { MeshBounds3D } from '@house-plan/shared';

export interface InspectedMeshInfo {
  triangleCount: number;
  bounds: MeshBounds3D;
}

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  min?: number[];
  max?: number[];
}

interface GltfBufferView {
  buffer?: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

interface GltfPrimitive {
  attributes?: Record<string, number>;
  indices?: number;
  mode?: number;
}

interface GltfJson {
  accessors?: GltfAccessor[];
  bufferViews?: GltfBufferView[];
  meshes?: Array<{ primitives?: GltfPrimitive[] }>;
}

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

export function inspectGlbBuffer(buf: Buffer): InspectedMeshInfo {
  if (buf.length < 20) {
    throw new Error('GLB file is too small or truncated.');
  }
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  if (magic !== GLB_MAGIC || version !== 2) {
    throw new Error('Invalid GLB header (expected glTF 2.0 binary).');
  }

  let offset = 12;
  let jsonChunk: Buffer | null = null;
  let binChunk: Buffer | null = null;

  while (offset + 8 <= buf.length) {
    const chunkLen = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    offset += 8;
    if (offset + chunkLen > buf.length) {
      throw new Error('Malformed GLB chunk length.');
    }
    const slice = buf.subarray(offset, offset + chunkLen);
    if (chunkType === CHUNK_JSON && !jsonChunk) {
      jsonChunk = slice;
    } else if (chunkType === CHUNK_BIN && !binChunk) {
      binChunk = slice;
    }
    offset += chunkLen;
  }

  if (!jsonChunk) {
    throw new Error('GLB file is missing its JSON scene chunk.');
  }

  const gltf = JSON.parse(jsonChunk.toString('utf8')) as GltfJson;
  const meshes = gltf.meshes ?? [];
  const accessors = gltf.accessors ?? [];
  const bufferViews = gltf.bufferViews ?? [];

  if (meshes.length === 0) {
    throw new Error('GLB file contains no meshes.');
  }

  let triangleCount = 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const mesh of meshes) {
    for (const prim of mesh.primitives ?? []) {
      const mode = prim.mode ?? 4;
      if (mode !== 4) continue;

      const posIdx = prim.attributes?.POSITION;
      if (posIdx === undefined) continue;
      const posAcc = accessors[posIdx];
      if (!posAcc) continue;

      if (prim.indices !== undefined) {
        const idxAcc = accessors[prim.indices];
        if (idxAcc) {
          triangleCount += Math.floor(idxAcc.count / 3);
        }
      } else {
        triangleCount += Math.floor(posAcc.count / 3);
      }

      if (
        posAcc.min &&
        posAcc.max &&
        posAcc.min.length >= 3 &&
        posAcc.max.length >= 3
      ) {
        minX = Math.min(minX, posAcc.min[0]!);
        minY = Math.min(minY, posAcc.min[1]!);
        minZ = Math.min(minZ, posAcc.min[2]!);
        maxX = Math.max(maxX, posAcc.max[0]!);
        maxY = Math.max(maxY, posAcc.max[1]!);
        maxZ = Math.max(maxZ, posAcc.max[2]!);
      } else if (binChunk && posAcc.bufferView !== undefined && posAcc.componentType === 5126) {
        const view = bufferViews[posAcc.bufferView];
        if (view) {
          const stride = view.byteStride ?? 12;
          const base = (view.byteOffset ?? 0) + (posAcc.byteOffset ?? 0);
          for (let i = 0; i < posAcc.count; i++) {
            const pOff = base + i * stride;
            if (pOff + 12 > binChunk.length) break;
            const x = binChunk.readFloatLE(pOff);
            const y = binChunk.readFloatLE(pOff + 4);
            const z = binChunk.readFloatLE(pOff + 8);
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            minZ = Math.min(minZ, z);
            maxX = Math.max(maxX, x);
            maxY = Math.max(maxY, y);
            maxZ = Math.max(maxZ, z);
          }
        }
      }
    }
  }

  if (triangleCount <= 0 || !Number.isFinite(minX)) {
    throw new Error('GLB file contains no valid triangulated geometry.');
  }

  return {
    triangleCount,
    bounds: {
      min: { x: minX, y: minY, z: minZ },
      max: { x: maxX, y: maxY, z: maxZ },
    },
  };
}

export function inspectObjText(text: string): InspectedMeshInfo {
  const lines = text.split(/\r?\n/);
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let vertexCount = 0;
  let triangleCount = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('v ')) {
      const parts = line.split(/\s+/);
      if (parts.length >= 4) {
        const x = Number(parts[1]);
        const y = Number(parts[2]);
        const z = Number(parts[3]);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
          vertexCount += 1;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          minZ = Math.min(minZ, z);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
          maxZ = Math.max(maxZ, z);
        }
      }
    } else if (line.startsWith('f ')) {
      const tokens = line.slice(2).trim().split(/\s+/).filter(Boolean);
      if (tokens.length >= 3) {
        triangleCount += tokens.length - 2;
      }
    }
  }

  if (vertexCount === 0 || triangleCount === 0 || !Number.isFinite(minX)) {
    throw new Error('OBJ file contains no valid vertices or faces.');
  }

  return {
    triangleCount,
    bounds: {
      min: { x: minX, y: minY, z: minZ },
      max: { x: maxX, y: maxY, z: maxZ },
    },
  };
}

interface BoxAccumulator {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

function appendBox(
  acc: BoxAccumulator,
  w: number,
  h: number,
  d: number,
  cx: number,
  cy: number,
  cz: number,
): void {
  const hx = w * 0.5;
  const hy = h * 0.5;
  const hz = d * 0.5;

  const faces: Array<{ n: [number, number, number]; corners: Array<[number, number, number]> }> = [
    {
      n: [0, 0, 1],
      corners: [
        [-hx, -hy, hz],
        [hx, -hy, hz],
        [hx, hy, hz],
        [-hx, hy, hz],
      ],
    },
    {
      n: [0, 0, -1],
      corners: [
        [hx, -hy, -hz],
        [-hx, -hy, -hz],
        [-hx, hy, -hz],
        [hx, hy, -hz],
      ],
    },
    {
      n: [0, 1, 0],
      corners: [
        [-hx, hy, hz],
        [hx, hy, hz],
        [hx, hy, -hz],
        [-hx, hy, -hz],
      ],
    },
    {
      n: [0, -1, 0],
      corners: [
        [-hx, -hy, -hz],
        [hx, -hy, -hz],
        [hx, -hy, hz],
        [-hx, -hy, hz],
      ],
    },
    {
      n: [1, 0, 0],
      corners: [
        [hx, -hy, hz],
        [hx, -hy, -hz],
        [hx, hy, -hz],
        [hx, hy, hz],
      ],
    },
    {
      n: [-1, 0, 0],
      corners: [
        [-hx, -hy, -hz],
        [-hx, -hy, hz],
        [-hx, hy, hz],
        [-hx, hy, -hz],
      ],
    },
  ];

  for (const face of faces) {
    const baseIdx = acc.positions.length / 3;
    const faceUvs: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    face.corners.forEach(([x, y, z], i) => {
      acc.positions.push(x + cx, y + cy, z + cz);
      acc.normals.push(face.n[0], face.n[1], face.n[2]);
      acc.uvs.push(faceUvs[i]![0], faceUvs[i]![1]);
    });
    acc.indices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx, baseIdx + 2, baseIdx + 3);
  }
}

function hexToRgbFactor(hex: string): [number, number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
    const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
    const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      // Convert sRGB hex into linear factor for glTF baseColorFactor
      const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
      return [toLin(r), toLin(g), toLin(b), 1];
    }
  }
  return [0.75, 0.72, 0.66, 1];
}

function computePosBounds(positions: number[]): { min: [number, number, number]; max: [number, number, number] } {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

/**
 * Generates a valid binary glTF 2.0 (.glb) multi-part sculpted lounge asset
 * (centered at X/Z, grounded at min.y = 0) with valid normals, UVs, and PBR materials.
 */
export function buildMockSculptedGlb(spec: {
  widthMm: number;
  depthMm: number;
  heightMm: number;
  primaryColor: string;
  accentColor: string;
}): Buffer {
  const wM = Math.max(0.2, spec.widthMm * 0.001);
  const dM = Math.max(0.2, spec.depthMm * 0.001);
  const hM = Math.max(0.2, spec.heightMm * 0.001);

  const primaryAcc: BoxAccumulator = { positions: [], normals: [], uvs: [], indices: [] };
  const accentAcc: BoxAccumulator = { positions: [], normals: [], uvs: [], indices: [] };

  const legH = Math.min(0.16, hM * 0.22);
  const deckH = 0.08;
  const seatH = Math.min(0.22, hM * 0.28);
  const armW = Math.min(0.14, wM * 0.14);
  const backD = Math.min(0.18, dM * 0.22);

  // Accent legs + base plinth
  const legOffX = Math.max(0.05, wM * 0.5 - 0.07);
  const legOffZ = Math.max(0.05, dM * 0.5 - 0.07);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      appendBox(accentAcc, 0.05, legH, 0.05, sx * legOffX, legH * 0.5, sz * legOffZ);
    }
  }
  appendBox(accentAcc, wM * 0.96, deckH, dM * 0.94, 0, legH + deckH * 0.5, 0);

  // Primary upholstery: main cushion, sloped-feeling stepped backrest & arms
  const innerW = Math.max(0.12, wM - armW * 2);
  appendBox(
    primaryAcc,
    innerW,
    seatH,
    dM - backD * 0.45,
    0,
    legH + deckH + seatH * 0.5,
    backD * 0.2,
  );
  const armH = Math.max(0.22, hM * 0.65 - legH);
  appendBox(primaryAcc, armW, armH, dM, -wM * 0.5 + armW * 0.5, legH + armH * 0.5, 0);
  appendBox(primaryAcc, armW, armH, dM, wM * 0.5 - armW * 0.5, legH + armH * 0.5, 0);
  const backH = Math.max(0.24, hM - legH);
  appendBox(
    primaryAcc,
    wM,
    backH,
    backD,
    0,
    legH + backH * 0.5,
    -dM * 0.5 + backD * 0.5,
  );

  // Pack primary & accent float/uint16 buffers into single 4-byte aligned BIN chunk
  const parts = [primaryAcc, accentAcc];
  const binChunks: Buffer[] = [];
  const bufferViews: Array<{ buffer: number; byteOffset: number; byteLength: number; target: number }> = [];
  const accessors: GltfAccessor[] = [];

  let cursor = 0;
  const pushBytes = (raw: Buffer, target: number) => {
    const viewIdx = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset: cursor,
      byteLength: raw.length,
      target,
    });
    binChunks.push(raw);
    cursor += raw.length;
    const pad = (4 - (cursor % 4)) % 4;
    if (pad > 0) {
      binChunks.push(Buffer.alloc(pad));
      cursor += pad;
    }
    return viewIdx;
  };

  const primitives: GltfPrimitive[] = [];
  parts.forEach((acc, matIndex) => {
    const posBuf = Buffer.from(new Float32Array(acc.positions).buffer);
    const normBuf = Buffer.from(new Float32Array(acc.normals).buffer);
    const uvBuf = Buffer.from(new Float32Array(acc.uvs).buffer);
    const idxBuf = Buffer.from(new Uint16Array(acc.indices).buffer);

    const posView = pushBytes(posBuf, 34962);
    const normView = pushBytes(normBuf, 34962);
    const uvView = pushBytes(uvBuf, 34962);
    const idxView = pushBytes(idxBuf, 34963);

    const bounds = computePosBounds(acc.positions);
    const posAccIdx = accessors.length;
    accessors.push({
      bufferView: posView,
      componentType: 5126,
      count: acc.positions.length / 3,
      type: 'VEC3',
      min: bounds.min,
      max: bounds.max,
    });
    const normAccIdx = accessors.length;
    accessors.push({
      bufferView: normView,
      componentType: 5126,
      count: acc.normals.length / 3,
      type: 'VEC3',
    });
    const uvAccIdx = accessors.length;
    accessors.push({
      bufferView: uvView,
      componentType: 5126,
      count: acc.uvs.length / 2,
      type: 'VEC2',
    });
    const idxAccIdx = accessors.length;
    accessors.push({
      bufferView: idxView,
      componentType: 5123,
      count: acc.indices.length,
      type: 'SCALAR',
    });

    primitives.push({
      attributes: {
        POSITION: posAccIdx,
        NORMAL: normAccIdx,
        TEXCOORD_0: uvAccIdx,
      },
      indices: idxAccIdx,
      mode: 4,
      ...(matIndex >= 0 ? { material: matIndex } : {}),
    } as GltfPrimitive);
  });

  const binBuf = Buffer.concat(binChunks);
  const gltfJson = {
    asset: { version: '2.0', generator: 'house-plan-mock-3d' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'SculptedFurniture' }],
    meshes: [{ primitives }],
    materials: [
      {
        name: 'PrimaryUpholstery',
        pbrMetallicRoughness: {
          baseColorFactor: hexToRgbFactor(spec.primaryColor),
          roughnessFactor: 0.78,
          metallicFactor: 0.04,
        },
      },
      {
        name: 'AccentTimber',
        pbrMetallicRoughness: {
          baseColorFactor: hexToRgbFactor(spec.accentColor),
          roughnessFactor: 0.68,
          metallicFactor: 0.08,
        },
      },
    ],
    buffers: [{ byteLength: binBuf.length }],
    bufferViews,
    accessors,
  };

  let jsonBytes = Buffer.from(JSON.stringify(gltfJson), 'utf8');
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
  if (jsonPad > 0) {
    jsonBytes = Buffer.concat([jsonBytes, Buffer.alloc(jsonPad, 0x20)]);
  }

  const totalLen = 12 + 8 + jsonBytes.length + 8 + binBuf.length;
  const out = Buffer.alloc(totalLen);
  out.writeUInt32LE(GLB_MAGIC, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);

  out.writeUInt32LE(jsonBytes.length, 12);
  out.writeUInt32LE(CHUNK_JSON, 16);
  jsonBytes.copy(out, 20);

  const binHeaderOffset = 20 + jsonBytes.length;
  out.writeUInt32LE(binBuf.length, binHeaderOffset);
  out.writeUInt32LE(CHUNK_BIN, binHeaderOffset + 4);
  binBuf.copy(out, binHeaderOffset + 8);

  return out;
}
