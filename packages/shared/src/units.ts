export type UnitSystem = 'cm' | 'm' | 'mm' | 'imperial';

const MM_PER_INCH = 25.4;
const MM2_PER_M2 = 1_000_000;
const MM2_PER_SQ_FT = 304.8 * 304.8;

export function mmToMeters(mm: number): number {
  return mm / 1000;
}

export function metersToMm(meters: number): number {
  return Math.round(meters * 1000);
}

export function formatLength(mm: number, unit: UnitSystem): string {
  if (!Number.isFinite(mm)) return '0';
  const sign = mm < 0 ? '-' : '';
  const absMm = Math.abs(mm);

  switch (unit) {
    case 'mm':
      return `${sign}${Math.round(absMm)} mm`;
    case 'cm': {
      const cm = absMm / 10;
      const rounded1 = Math.round(cm * 10) / 10;
      const text = Number.isInteger(rounded1) ? String(rounded1) : rounded1.toFixed(1);
      return `${sign}${text} cm`;
    }
    case 'm': {
      const meters = absMm / 1000;
      return `${sign}${meters.toFixed(2)} m`;
    }
    case 'imperial': {
      const totalInches = absMm / MM_PER_INCH;
      let feet = Math.floor(totalInches / 12);
      let remInches = Math.round((totalInches - feet * 12) * 10) / 10;
      if (remInches >= 12) {
        feet += 1;
        remInches = 0;
      }
      const inText = Number.isInteger(remInches) ? String(remInches) : remInches.toFixed(1);
      if (feet === 0) {
        return `${sign}${inText}"`;
      }
      return `${sign}${feet}' ${inText}"`;
    }
  }
}

export function formatArea(areaMm2: number, unit: UnitSystem): string {
  if (!Number.isFinite(areaMm2) || areaMm2 < 0) return unit === 'imperial' ? '0.0 sq ft' : '0.0 m²';
  if (unit === 'imperial') {
    const sqFt = areaMm2 / MM2_PER_SQ_FT;
    return `${sqFt.toFixed(1)} sq ft`;
  }
  const m2 = areaMm2 / MM2_PER_M2;
  return `${m2.toFixed(1)} m²`;
}

/**
 * Parses a human measurement string into exact integer millimeters.
 * Supports: "420", "420cm", "4.2m", "4200mm", "13' 9.5\"", "13ft 9in", "36in", "36\"".
 */
export function parseLength(rawInput: string, defaultUnit: UnitSystem): number | null {
  const input = rawInput.trim();
  if (!input) return null;

  const sign = input.startsWith('-') ? -1 : 1;
  const body = input.replace(/^[+-]\s*/, '');
  if (!body) return null;

  // Imperial feet + optional inches: e.g. 13' 9.5", 13'9", 13ft 9in, 13 ft, 13'
  const ftInMatch = body.match(
    /^(\d+(?:\.\d+)?)\s*(?:'|ft|feet)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|''|in|inch|inches)?)?$/i,
  );
  if (ftInMatch) {
    const feet = Number(ftInMatch[1]);
    const inches = ftInMatch[2] ? Number(ftInMatch[2]) : 0;
    if (!Number.isFinite(feet) || !Number.isFinite(inches)) return null;
    return sign * Math.round((feet * 12 + inches) * MM_PER_INCH);
  }

  // Imperial inches only: e.g. 36", 36in, 36.5 in
  const inOnlyMatch = body.match(/^(\d+(?:\.\d+)?)\s*(?:"|''|in|inch|inches)$/i);
  if (inOnlyMatch) {
    const inches = Number(inOnlyMatch[1]);
    if (!Number.isFinite(inches)) return null;
    return sign * Math.round(inches * MM_PER_INCH);
  }

  // Metric explicit units: mm, cm, m
  const metricMatch = body.match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m)?$/i);
  if (!metricMatch) return null;

  const value = Number(metricMatch[1]);
  if (!Number.isFinite(value)) return null;

  const suffix = metricMatch[2]?.toLowerCase();
  if (suffix === 'mm') return sign * Math.round(value);
  if (suffix === 'cm') return sign * Math.round(value * 10);
  if (suffix === 'm') return sign * Math.round(value * 1000);

  // Bare number defaults to active unit system
  switch (defaultUnit) {
    case 'mm':
      return sign * Math.round(value);
    case 'cm':
      return sign * Math.round(value * 10);
    case 'm':
      return sign * Math.round(value * 1000);
    case 'imperial':
      return sign * Math.round(value * MM_PER_INCH);
  }
}
