import type { CatalogCategory, CurrencyCode, LayoutVariant } from '../schemas.js';
import type { ClearanceIssue } from '../geometry/clearanceMath.js';

export interface BomLineItem {
  key: string;
  catalogItemId: string;
  name: string;
  category: CatalogCategory;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  quantity: number;
  unitPriceCents: number | null;
  totalPriceCents: number | null;
  currency: CurrencyCode;
  brand?: string;
  store?: string;
  productUrl?: string;
  materialSpec?: string;
  itemIds: string[];
  hasConflict: boolean;
}

export interface BomSummary {
  variantId: string;
  variantName: string;
  totalItemCount: number;
  totalPricedCents: number;
  currency: CurrencyCode;
  unpricedCount: number;
  lines: BomLineItem[];
}

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  EUR: '€',
  USD: '$',
  GBP: '£',
  ILS: '₪',
};

export function formatPriceCents(cents: number, currency: CurrencyCode = 'EUR'): string {
  const symbol = CURRENCY_SYMBOLS[currency];
  const sign = cents < 0 ? '-' : '';
  const absCents = Math.abs(Math.round(cents));
  const whole = Math.floor(absCents / 100);
  const rem = absCents % 100;
  const formattedWhole = whole.toLocaleString('en-US');
  if (rem === 0) {
    return `${sign}${symbol}${formattedWhole}`;
  }
  return `${sign}${symbol}${formattedWhole}.${String(rem).padStart(2, '0')}`;
}

export function computeVariantBom(
  variant: LayoutVariant,
  issues: ClearanceIssue[] = [],
): BomSummary {
  const conflictIds = new Set<string>();
  for (const issue of issues) {
    for (const id of issue.itemIds) {
      conflictIds.add(id);
    }
  }

  const lineMap = new Map<string, BomLineItem>();
  let totalPricedCents = 0;
  let unpricedCount = 0;
  let dominantCurrency: CurrencyCode = 'EUR';

  for (const item of variant.items) {
    if (item.currency) {
      dominantCurrency = item.currency;
    }
    const unitPrice = item.priceCents ?? null;
    if (unitPrice !== null) {
      totalPricedCents += unitPrice;
    } else {
      unpricedCount += 1;
    }

    const key = [
      item.catalogItemId,
      item.name,
      item.widthMm,
      item.depthMm,
      item.heightMm,
      unitPrice ?? 'na',
      item.currency,
    ].join('::');

    const hasIssue = conflictIds.has(item.id);
    const existing = lineMap.get(key);
    if (existing) {
      existing.quantity += 1;
      existing.itemIds.push(item.id);
      if (existing.unitPriceCents !== null && existing.totalPriceCents !== null) {
        existing.totalPriceCents += existing.unitPriceCents;
      }
      if (hasIssue) {
        existing.hasConflict = true;
      }
    } else {
      lineMap.set(key, {
        key,
        catalogItemId: item.catalogItemId,
        name: item.name,
        category: item.category,
        widthMm: item.widthMm,
        depthMm: item.depthMm,
        heightMm: item.heightMm,
        quantity: 1,
        unitPriceCents: unitPrice,
        totalPriceCents: unitPrice,
        currency: item.currency ?? 'EUR',
        brand: item.brand,
        store: item.store,
        productUrl: item.productUrl,
        materialSpec: item.materialSpec,
        itemIds: [item.id],
        hasConflict: hasIssue,
      });
    }
  }

  const lines = Array.from(lineMap.values()).sort((a, b) => {
    if (a.hasConflict !== b.hasConflict) return a.hasConflict ? -1 : 1;
    const priceDiff = (b.totalPriceCents ?? 0) - (a.totalPriceCents ?? 0);
    if (priceDiff !== 0) return priceDiff;
    return a.name.localeCompare(b.name);
  });

  return {
    variantId: variant.id,
    variantName: variant.name,
    totalItemCount: variant.items.length,
    totalPricedCents,
    currency: dominantCurrency,
    unpricedCount,
    lines,
  };
}

export function compareVariantsBom(
  active: BomSummary,
  other: BomSummary,
): { otherVariantId: string; otherVariantName: string; deltaCents: number } {
  return {
    otherVariantId: other.variantId,
    otherVariantName: other.variantName,
    deltaCents: other.totalPricedCents - active.totalPricedCents,
  };
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const str = String(raw);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatBomCsv(bom: BomSummary): string {
  const header = [
    'Item',
    'Category',
    'Width (mm)',
    'Depth (mm)',
    'Height (mm)',
    'Qty',
    'Unit Price',
    'Subtotal',
    'Currency',
    'Brand',
    'Store',
    'Product URL',
    'Material / Notes',
  ].join(',');

  const rows = bom.lines.map((line) => {
    const unitDecimal =
      line.unitPriceCents !== null ? (line.unitPriceCents / 100).toFixed(2) : '';
    const totalDecimal =
      line.totalPriceCents !== null ? (line.totalPriceCents / 100).toFixed(2) : '';
    return [
      escapeCsvCell(line.name),
      escapeCsvCell(line.category),
      escapeCsvCell(line.widthMm),
      escapeCsvCell(line.depthMm),
      escapeCsvCell(line.heightMm),
      escapeCsvCell(line.quantity),
      escapeCsvCell(unitDecimal),
      escapeCsvCell(totalDecimal),
      escapeCsvCell(line.currency),
      escapeCsvCell(line.brand),
      escapeCsvCell(line.store),
      escapeCsvCell(line.productUrl),
      escapeCsvCell(line.materialSpec),
    ].join(',');
  });

  return [header, ...rows].join('\n');
}
