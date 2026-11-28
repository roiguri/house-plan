import { useMemo } from 'react';

// Single-block ECC-L tables for QR Versions 1..5 (supports up to 106 UTF-8 bytes comfortably)
const QR_VERSIONS = [
  { version: 1, size: 21, dataCodewords: 19, ecCodewords: 7, align: [] as number[] },
  { version: 2, size: 25, dataCodewords: 34, ecCodewords: 10, align: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, ecCodewords: 15, align: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, ecCodewords: 20, align: [6, 26] },
  { version: 5, size: 37, dataCodewords: 108, ecCodewords: 26, align: [6, 30] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255]!;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[(GF_LOG[a]! + GF_LOG[b]!) % 255]!;
}

function buildRsGenerator(ecLen: number): number[] {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const factor = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j++) {
      next[j] = (next[j] ?? 0) ^ poly[j]!;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(poly[j]!, factor);
    }
    poly = next;
  }
  return poly;
}

function computeRsEcc(data: number[], ecLen: number): number[] {
  const gen = buildRsGenerator(ecLen);
  const work = [...data, ...new Array<number>(ecLen).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const coef = work[i]!;
    if (coef === 0) continue;
    for (let j = 0; j < gen.length; j++) {
      work[i + j] = (work[i + j] ?? 0) ^ gfMul(gen[j]!, coef);
    }
  }
  return work.slice(data.length);
}

function computeFormatBits(maskIdx: number): number {
  // ECC level L = 0b01
  const data = (0b01 << 3) | maskIdx;
  let rem = data << 10;
  const poly = 0x537;
  for (let bit = 14; bit >= 10; bit--) {
    if ((rem >> bit) & 1) {
      rem ^= poly << (bit - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function generateQrMatrix(text: string): boolean[][] {
  const utf8 = new TextEncoder().encode(text.slice(0, 106));
  const spec =
    QR_VERSIONS.find((v) => utf8.length + 2 <= v.dataCodewords) ?? QR_VERSIONS[QR_VERSIONS.length - 1]!;
  const maxBytes = spec.dataCodewords - 2;
  const payload = utf8.slice(0, maxBytes);

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };

  // Byte mode indicator (0100) + 8-bit character count
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const byte of payload) {
    pushBits(byte, 8);
  }

  const totalDataBits = spec.dataCodewords * 8;
  const terminatorLen = Math.min(4, totalDataBits - bits.length);
  for (let i = 0; i < terminatorLen; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) {
      byte = (byte << 1) | (bits[i + b] ?? 0);
    }
    dataCodewords.push(byte);
  }

  let padToggle = true;
  while (dataCodewords.length < spec.dataCodewords) {
    dataCodewords.push(padToggle ? 0xec : 0x11);
    padToggle = !padToggle;
  }

  const ecc = computeRsEcc(dataCodewords, spec.ecCodewords);
  const allBytes = [...dataCodewords, ...ecc];

  const n = spec.size;
  const modules: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const reserved: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));

  const setFixed = (r: number, c: number, val: boolean) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    modules[r]![c] = val;
    reserved[r]![c] = true;
  };

  const placeFinder = (topR: number, leftC: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = topR + dr;
        const c = leftC + dc;
        if (r < 0 || c < 0 || r >= n || c >= n) continue;
        const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inside &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFixed(r, c, dark);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Alignment patterns (single center for single-pair versions 2..5)
  if (spec.align.length >= 2) {
    for (const ar of spec.align) {
      for (const ac of spec.align) {
        if (reserved[ar]?.[ac]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark =
              Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
            setFixed(ar + dr, ac + dc, dark);
          }
        }
      }
    }
  }

  // Timing strips
  for (let i = 8; i < n - 8; i++) {
    const dark = i % 2 === 0;
    if (!reserved[6]![i]) setFixed(6, i, dark);
    if (!reserved[i]![6]) setFixed(i, 6, dark);
  }

  // Dark module
  setFixed(4 * spec.version + 9, 8, true);

  // Reserve format info strips (filled right after masking)
  for (let i = 0; i <= 8; i++) {
    if (!reserved[8]![i]) setFixed(8, i, false);
    if (!reserved[i]![8]) setFixed(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    if (!reserved[8]![n - 1 - i]) setFixed(8, n - 1 - i, false);
  }
  for (let i = 0; i < 7; i++) {
    if (!reserved[n - 1 - i]![8]) setFixed(n - 1 - i, 8, false);
  }

  // Write masked data + ECC stream in zigzag pattern (mask 0: (r + c) % 2 === 0)
  const maskIdx = 0;
  let bitIndex = 0;
  const totalStreamBits = allBytes.length * 8;
  let upward = true;

  for (let colRight = n - 1; colRight > 0; colRight -= 2) {
    if (colRight === 6) colRight -= 1;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = colRight - dc;
        if (reserved[r]![c]) continue;
        let bit = false;
        if (bitIndex < totalStreamBits) {
          const byte = allBytes[bitIndex >> 3]!;
          bit = ((byte >> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex += 1;
        }
        const masked = (r + c) % 2 === 0 ? !bit : bit;
        modules[r]![c] = masked;
      }
    }
    upward = !upward;
  }

  // Place 15-bit format information around finders (ISO-18004 Copy 1 & Copy 2)
  const fmt = computeFormatBits(maskIdx);
  // Copy 1 (around top-left finder)
  for (let i = 0; i < 6; i++) {
    modules[8]![i] = ((fmt >> (14 - i)) & 1) === 1;
  }
  modules[8]![7] = ((fmt >> 8) & 1) === 1;
  modules[8]![8] = ((fmt >> 7) & 1) === 1;
  modules[7]![8] = ((fmt >> 6) & 1) === 1;
  for (let i = 0; i < 6; i++) {
    modules[5 - i]![8] = ((fmt >> (5 - i)) & 1) === 1;
  }
  // Copy 2 (bottom-left vertical bits 14..8, top-right horizontal bits 7..0)
  for (let i = 0; i < 7; i++) {
    modules[n - 1 - i]![8] = ((fmt >> (14 - i)) & 1) === 1;
  }
  for (let i = 0; i < 8; i++) {
    modules[8]![n - 8 + i] = ((fmt >> (7 - i)) & 1) === 1;
  }

  return modules;
}

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
}

export function QrCodeSvg({ value, size = 152, className = '' }: QrCodeSvgProps) {
  const matrix = useMemo(() => generateQrMatrix(value || 'http://127.0.0.1:5173/mobile'), [value]);
  const n = matrix.length;
  const quiet = 4;
  const viewSize = n + quiet * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      role="img"
      aria-label={`QR Code for ${value}`}
      className={`rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] ${className}`}
      shapeRendering="crispEdges"
    >
      <rect width={viewSize} height={viewSize} fill="#FFFFFF" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1}
              height={1}
              fill="#1C1917"
            />
          ) : null,
        ),
      )}
    </svg>
  );
}
