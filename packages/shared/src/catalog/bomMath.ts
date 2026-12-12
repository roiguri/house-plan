import {
  getPlacedItemOwnership,
  type CatalogCategory,
  type CurrencyCode,
  type ItemOwnership,
  type LayoutVariant,
} from '../schemas.js';
import type { ClearanceIssue } from '../geometry/clearanceMath.js';

export type BomScope = 'to_buy' | 'to_buy_visible' | 'owned' | 'all';

export interface BomLineItem {
  key: string;
  catalogItemId: string;
  name: string;
  category: CatalogCategory;
  ownership: ItemOwnership;
  planGroup?: string;
  isPlaced: boolean;
  isVisible: boolean;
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
  plannedItemIds: string[];
  hasConflict: boolean;
}

export interface BomSummary {
  variantId: string;
  variantName: string;
  scope: BomScope;
  totalItemCount: number;
  ownedCount: number;
  toBuyCount: number;
  toBuyPlacedCount: number;
  toBuyUnplacedCount: number;
  totalPricedCents: number;
  toBuyVisiblePricedCents: number;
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
  options?: { scope?: BomScope },
): BomSummary {
  const scope: BomScope = options?.scope ?? 'to_buy';
  const conflictIds = new Set<string>();
  for (const issue of issues) {
    for (const id of issue.itemIds) {
      conflictIds.add(id);
    }
  }

  let ownedCount = 0;
  let toBuyPlacedCount = 0;
  let toBuyVisiblePricedCents = 0;

  interface BomEntry {
    id: string;
    catalogItemId: string;
    name: string;
    category: CatalogCategory;
    ownership: ItemOwnership;
    planGroup?: string;
    isPlaced: boolean;
    isVisible: boolean;
    widthMm: number;
    depthMm: number;
    heightMm: number;
    priceCents?: number;
    currency: CurrencyCode;
    brand?: string;
    store?: string;
    productUrl?: string;
    materialSpec?: string;
  }

  const allEntries: BomEntry[] = [];

  for (const item of variant.items) {
    const ownership = getPlacedItemOwnership(item);
    const isVisible = item.visibleOnPlan !== false;
    if (ownership === 'owned') {
      ownedCount += 1;
    } else {
      toBuyPlacedCount += 1;
      if (isVisible && item.priceCents !== undefined) {
        toBuyVisiblePricedCents += item.priceCents;
      }
    }
    allEntries.push({
      id: item.id,
      catalogItemId: item.catalogItemId,
      name: item.name,
      category: item.category,
      ownership,
      planGroup: item.planGroup,
      isPlaced: true,
      isVisible,
      widthMm: item.widthMm,
      depthMm: item.depthMm,
      heightMm: item.heightMm,
      priceCents: item.priceCents,
      currency: item.currency ?? 'EUR',
      brand: item.brand,
      store: item.store,
      productUrl: item.productUrl,
      materialSpec: item.materialSpec,
    });
  }

  const unplacedList = variant.plannedItems ?? [];
  const toBuyUnplacedCount = unplacedList.length;
  for (const item of unplacedList) {
    allEntries.push({
      id: item.id,
      catalogItemId: item.catalogItemId,
      name: item.name,
      category: item.category,
      ownership: 'to_buy',
      planGroup: item.planGroup,
      isPlaced: false,
      isVisible: false,
      widthMm: item.widthMm,
      depthMm: item.depthMm,
      heightMm: item.heightMm,
      priceCents: item.priceCents,
      currency: item.currency ?? 'EUR',
      brand: item.brand,
      store: item.store,
      productUrl: item.productUrl,
      materialSpec: item.materialSpec,
    });
  }

  const filteredEntries = allEntries.filter((entry) => {
    if (scope === 'to_buy') return entry.ownership === 'to_buy';
    if (scope === 'to_buy_visible') return entry.ownership === 'to_buy' && entry.isPlaced && entry.isVisible;
    if (scope === 'owned') return entry.ownership === 'owned';
    return true;
  });

  const lineMap = new Map<string, BomLineItem>();
  let totalPricedCents = 0;
  let unpricedCount = 0;
  let dominantCurrency: CurrencyCode = 'EUR';

  for (const entry of filteredEntries) {
    if (entry.currency) {
      dominantCurrency = entry.currency;
    }
    const unitPrice = entry.priceCents ?? null;
    if (unitPrice !== null) {
      totalPricedCents += unitPrice;
    } else {
      unpricedCount += 1;
    }

    const key = [
      entry.catalogItemId,
      entry.name,
      entry.ownership,
      entry.planGroup ?? '',
      entry.isPlaced ? 'placed' : 'unplaced',
      entry.widthMm,
      entry.depthMm,
      entry.heightMm,
      unitPrice ?? 'na',
      entry.currency,
    ].join('::');

    const hasIssue = entry.isPlaced && conflictIds.has(entry.id);
    const existing = lineMap.get(key);
    if (existing) {
      existing.quantity += 1;
      if (entry.isPlaced) {
        existing.itemIds.push(entry.id);
        if (entry.isVisible) existing.isVisible = true;
      } else {
        existing.plannedItemIds.push(entry.id);
      }
      if (existing.unitPriceCents !== null && existing.totalPriceCents !== null) {
        existing.totalPriceCents += existing.unitPriceCents;
      }
      if (hasIssue) {
        existing.hasConflict = true;
      }
    } else {
      lineMap.set(key, {
        key,
        catalogItemId: entry.catalogItemId,
        name: entry.name,
        category: entry.category,
        ownership: entry.ownership,
        planGroup: entry.planGroup,
        isPlaced: entry.isPlaced,
        isVisible: entry.isVisible,
        widthMm: entry.widthMm,
        depthMm: entry.depthMm,
        heightMm: entry.heightMm,
        quantity: 1,
        unitPriceCents: unitPrice,
        totalPriceCents: unitPrice,
        currency: entry.currency ?? 'EUR',
        brand: entry.brand,
        store: entry.store,
        productUrl: entry.productUrl,
        materialSpec: entry.materialSpec,
        itemIds: entry.isPlaced ? [entry.id] : [],
        plannedItemIds: entry.isPlaced ? [] : [entry.id],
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
    scope,
    totalItemCount: filteredEntries.length,
    ownedCount,
    toBuyCount: toBuyPlacedCount + toBuyUnplacedCount,
    toBuyPlacedCount,
    toBuyUnplacedCount,
    totalPricedCents,
    toBuyVisiblePricedCents,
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
    'Status',
    'Placement',
    'Group',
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
      escapeCsvCell(line.ownership === 'owned' ? 'Owned' : 'To Buy'),
      escapeCsvCell(line.isPlaced ? 'Placed' : 'Unplaced'),
      escapeCsvCell(line.planGroup),
      escapeCsvCell(line.brand),
      escapeCsvCell(line.store),
      escapeCsvCell(line.productUrl),
      escapeCsvCell(line.materialSpec),
    ].join(',');
  });

  return [header, ...rows].join('\n');
}
