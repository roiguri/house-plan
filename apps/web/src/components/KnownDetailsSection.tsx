import { useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, Globe, Ruler } from 'lucide-react';
import type {
  DimensionAxisSource,
  DimensionSource,
  KnownDimensions,
} from '@house-plan/shared';

export interface KnownDetailsState {
  brand: string;
  model: string;
  productUrl: string;
  widthCm: string;
  depthCm: string;
  heightCm: string;
  /** null = auto (on when brand+model or productUrl is filled); boolean = explicit user choice */
  lookupSpecsOverride: boolean | null;
}

export function createEmptyKnownDetails(
  initial?: Partial<Pick<KnownDetailsState, 'brand' | 'model' | 'productUrl'>>,
): KnownDetailsState {
  return {
    brand: initial?.brand ?? '',
    model: initial?.model ?? '',
    productUrl: initial?.productUrl ?? '',
    widthCm: '',
    depthCm: '',
    heightCm: '',
    lookupSpecsOverride: null,
  };
}

function parseCmToIntMm(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  const mm = Math.round(num * 10);
  return mm >= 10 && mm <= 20_000 ? mm : undefined;
}

export function hasProductIdentity(state: KnownDetailsState): boolean {
  return Boolean(
    (state.brand.trim().length > 0 && state.model.trim().length > 0) ||
      state.productUrl.trim().length > 0,
  );
}

export function isLookupSpecsEnabled(state: KnownDetailsState): boolean {
  if (state.lookupSpecsOverride !== null) return state.lookupSpecsOverride;
  return hasProductIdentity(state);
}

export function knownDetailsToApiPayload(state: KnownDetailsState): {
  knownDimensions?: KnownDimensions;
  brand?: string;
  model?: string;
  productUrl?: string;
  lookupSpecs?: boolean;
} {
  const widthMm = parseCmToIntMm(state.widthCm);
  const depthMm = parseCmToIntMm(state.depthCm);
  const heightMm = parseCmToIntMm(state.heightCm);
  const knownDimensions: KnownDimensions = {};
  if (widthMm !== undefined) knownDimensions.widthMm = widthMm;
  if (depthMm !== undefined) knownDimensions.depthMm = depthMm;
  if (heightMm !== undefined) knownDimensions.heightMm = heightMm;

  const hasDims =
    knownDimensions.widthMm !== undefined ||
    knownDimensions.depthMm !== undefined ||
    knownDimensions.heightMm !== undefined;

  const brand = state.brand.trim() || undefined;
  const model = state.model.trim() || undefined;
  const productUrl = state.productUrl.trim() || undefined;
  const hasId = Boolean((brand && model) || productUrl);
  const lookupSpecs = hasId ? isLookupSpecsEnabled(state) : undefined;

  return {
    ...(hasDims ? { knownDimensions } : {}),
    ...(brand ? { brand } : {}),
    ...(model ? { model } : {}),
    ...(productUrl ? { productUrl } : {}),
    ...(lookupSpecs !== undefined ? { lookupSpecs } : {}),
  };
}

export function KnownDetailsSection({
  value,
  onChange,
  compact = false,
}: {
  value: KnownDetailsState;
  onChange: (next: KnownDetailsState) => void;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  const filledCount = [
    value.brand.trim(),
    value.model.trim(),
    value.productUrl.trim(),
    value.widthCm.trim(),
    value.depthCm.trim(),
    value.heightCm.trim(),
  ].filter(Boolean).length;

  const lookupOn = isLookupSpecsEnabled(value);

  return (
    <div className="rounded-lg border border-[#E5E2DC] bg-[#F7F6F3]/80">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-[11.5px] font-semibold text-[#18181B] hover:bg-[#EFECE6]/60"
      >
        <span className="inline-flex items-center gap-1.5">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#57534E]" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-[#57534E]" />
          )}
          <Ruler className="h-3.5 w-3.5 text-[#57534E]" />
          Known details (optional)
        </span>
        {filledCount > 0 && (
          <span className="rounded-full bg-[#EDF2FA] px-2 py-0.5 text-[10px] font-medium text-[#2F5FD0]">
            {filledCount} set
          </span>
        )}
      </button>

      {expanded && (
        <div className={`space-y-2.5 border-t border-[#E5E2DC] px-3 ${compact ? 'py-2' : 'py-2.5'}`}>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-0.5 block text-[10.5px] font-medium text-[#57534E]">
                Brand
              </label>
              <input
                type="text"
                value={value.brand}
                onChange={(e) => onChange({ ...value, brand: e.target.value })}
                placeholder="e.g. IKEA"
                className="w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11.5px] text-[#18181B] placeholder:text-[#A39E93] focus:border-[#2F5FD0] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-0.5 block text-[10.5px] font-medium text-[#57534E]">
                Model
              </label>
              <input
                type="text"
                value={value.model}
                onChange={(e) => onChange({ ...value, model: e.target.value })}
                placeholder="e.g. ÖRFJÄLL swivel chair"
                className="w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11.5px] text-[#18181B] placeholder:text-[#A39E93] focus:border-[#2F5FD0] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-0.5 block text-[10.5px] font-medium text-[#57534E]">
              Product link
            </label>
            <input
              type="url"
              value={value.productUrl}
              onChange={(e) => onChange({ ...value, productUrl: e.target.value })}
              placeholder="https://www.ikea.com/..."
              className="w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11.5px] text-[#18181B] placeholder:text-[#A39E93] focus:border-[#2F5FD0] focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-0.5 text-[10.5px] font-medium text-[#57534E]">
              Measured dimensions (cm — leave blank to use spec or photo)
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                inputMode="decimal"
                min={1}
                step="any"
                value={value.widthCm}
                onChange={(e) => onChange({ ...value, widthCm: e.target.value })}
                placeholder="W (cm)"
                aria-label="Known width in cm"
                className="font-mono-num w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11.5px] text-[#18181B] placeholder:text-[#A39E93] focus:border-[#2F5FD0] focus:outline-none"
              />
              <input
                type="number"
                inputMode="decimal"
                min={1}
                step="any"
                value={value.depthCm}
                onChange={(e) => onChange({ ...value, depthCm: e.target.value })}
                placeholder="D (cm)"
                aria-label="Known depth in cm"
                className="font-mono-num w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11.5px] text-[#18181B] placeholder:text-[#A39E93] focus:border-[#2F5FD0] focus:outline-none"
              />
              <input
                type="number"
                inputMode="decimal"
                min={1}
                step="any"
                value={value.heightCm}
                onChange={(e) => onChange({ ...value, heightCm: e.target.value })}
                placeholder="H (cm)"
                aria-label="Known height in cm"
                className="font-mono-num w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11.5px] text-[#18181B] placeholder:text-[#A39E93] focus:border-[#2F5FD0] focus:outline-none"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#57534E]">
            <input
              type="checkbox"
              checked={lookupOn}
              onChange={(e) =>
                onChange({ ...value, lookupSpecsOverride: e.target.checked })
              }
              className="h-3.5 w-3.5 accent-[#2F5FD0]"
            />
            <Globe className="h-3 w-3 text-[#2F5FD0]" />
            <span>Look up specs online</span>
          </label>
        </div>
      )}
    </div>
  );
}

const BADGE_STYLES: Record<DimensionAxisSource, string> = {
  measured: 'bg-[#1E7F5C]/12 text-[#1E7F5C] border-[#1E7F5C]/25',
  spec: 'bg-[#2F5FD0]/10 text-[#2F5FD0] border-[#2F5FD0]/25',
  estimated: 'bg-[#EFECE6] text-[#57534E] border-[#E5E2DC]',
};

export function DimensionProvenanceBadge({
  source,
  specUrl,
}: {
  source?: DimensionAxisSource;
  specUrl?: string;
}) {
  if (!source) return null;
  const cls = `inline-flex items-center gap-0.5 rounded border px-1.5 py-0.2 text-[9.5px] font-semibold uppercase tracking-wide ${BADGE_STYLES[source]}`;
  if (source === 'spec' && specUrl) {
    return (
      <a
        href={specUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={`${cls} hover:underline`}
        title={specUrl}
      >
        spec
        <ExternalLink className="h-2.5 w-2.5" />
      </a>
    );
  }
  if (source === 'spec' && !specUrl) {
    return (
      <span className={cls} title="published size (unconfirmed)">
        spec
      </span>
    );
  }
  return <span className={cls}>{source}</span>;
}

export function DimensionProvenanceSummary({
  dimensionSource,
  specSources,
}: {
  dimensionSource?: DimensionSource;
  specSources?: string[];
}) {
  if (!dimensionSource) return null;
  const primarySpecUrl = specSources?.[0];
  const hostLabel = (() => {
    if (!primarySpecUrl) return undefined;
    try {
      return new URL(primarySpecUrl).hostname.replace(/^www\./, '');
    } catch {
      return undefined;
    }
  })();

  return (
    <div
      data-testid="dimension-provenance-summary"
      className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#57534E]"
    >
      <span className="inline-flex items-center gap-1">
        <span>W:</span>
        <DimensionProvenanceBadge source={dimensionSource.widthMm} specUrl={primarySpecUrl} />
      </span>
      <span className="inline-flex items-center gap-1">
        <span>D:</span>
        <DimensionProvenanceBadge source={dimensionSource.depthMm} specUrl={primarySpecUrl} />
      </span>
      <span className="inline-flex items-center gap-1">
        <span>H:</span>
        <DimensionProvenanceBadge source={dimensionSource.heightMm} specUrl={primarySpecUrl} />
      </span>
      {primarySpecUrl && hostLabel ? (
        <a
          href={primarySpecUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 text-[10px] text-[#2F5FD0] hover:underline"
        >
          {hostLabel}
          <ExternalLink className="h-2.5 w-2.5" />
        </a>
      ) : (
        (dimensionSource.widthMm === 'spec' ||
          dimensionSource.depthMm === 'spec' ||
          dimensionSource.heightMm === 'spec') && (
          <span className="text-[10px] text-[#8C877E]">published size (unconfirmed)</span>
        )
      )}
    </div>
  );
}
