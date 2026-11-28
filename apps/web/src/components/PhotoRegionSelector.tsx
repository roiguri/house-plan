import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Crop,
  Loader2,
  Maximize2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  clamp01,
  type NormalizedBBox2D,
  type NormalizedQuad2D,
  type VisionItemProposal,
} from '@house-plan/shared';

interface PhotoRegionSelectorProps {
  photoUrl: string;
  items: VisionItemProposal[];
  selectedIndex: number;
  savedIndices: ReadonlySet<number>;
  onSelectItem: (index: number) => void;
  showQuadHandles: boolean;
  activeQuad: NormalizedQuad2D | null;
  activeBBox?: NormalizedBBox2D;
  onChangeQuad: (quad: NormalizedQuad2D) => void;
  onResetQuad: () => void;
  onUseFullImage: () => void;
  isOccluded?: boolean;
  occlusionNote?: string;
  extractionMode: 'quad' | 'ai_clean';
  cleaningImage?: boolean;
  hasAiCleanResult?: boolean;
  canRunAiClean?: boolean;
  aiCleanError?: string | null;
  onTriggerAiClean: () => void;
  onSelectExtractionMode: (mode: 'quad' | 'ai_clean') => void;
}

const CORNER_LABELS = ['TL', 'TR', 'BR', 'BL'] as const;

export function PhotoRegionSelector({
  photoUrl,
  items,
  selectedIndex,
  savedIndices,
  onSelectItem,
  showQuadHandles,
  activeQuad,
  activeBBox,
  onChangeQuad,
  onResetQuad,
  onUseFullImage,
  isOccluded,
  occlusionNote,
  extractionMode,
  cleaningImage,
  hasAiCleanResult,
  canRunAiClean,
  aiCleanError,
  onTriggerAiClean,
  onSelectExtractionMode,
}: PhotoRegionSelectorProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [draggingCorner, setDraggingCorner] = useState<number | null>(null);

  const updateCornerFromPointer = (cornerIdx: number, clientX: number, clientY: number) => {
    const el = frameRef.current;
    if (!el || !activeQuad) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) return;
    const nx = clamp01((clientX - rect.left) / rect.width);
    const ny = clamp01((clientY - rect.top) / rect.height);
    const next: NormalizedQuad2D = [
      cornerIdx === 0 ? { x: nx, y: ny } : activeQuad[0],
      cornerIdx === 1 ? { x: nx, y: ny } : activeQuad[1],
      cornerIdx === 2 ? { x: nx, y: ny } : activeQuad[2],
      cornerIdx === 3 ? { x: nx, y: ny } : activeQuad[3],
    ];
    onChangeQuad(next);
  };

  const interactiveQuadActive = showQuadHandles && extractionMode === 'quad';

  const quadSvgPoints = activeQuad
    ? activeQuad.map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ')
    : null;

  const quadMaskPath = activeQuad
    ? `M0,0 H100 V100 H0 Z M${activeQuad
        .map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`)
        .join(' L')} Z`
    : null;

  const bboxMaskPath = activeBBox
    ? `M0,0 H100 V100 H0 Z M${(activeBBox.xMin * 100).toFixed(2)},${(activeBBox.yMin * 100).toFixed(2)} H${(activeBBox.xMax * 100).toFixed(2)} V${(activeBBox.yMax * 100).toFixed(2)} H${(activeBBox.xMin * 100).toFixed(2)} Z`
    : null;

  return (
    <div className="space-y-2">
      {items.length > 1 && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10.5px] font-semibold tracking-[0.05em] text-[#57534E] uppercase">
            <span>Detected {items.length} items — click to isolate</span>
            {savedIndices.size > 0 && (
              <span className="text-[#1E7F5C]">{savedIndices.size} saved</span>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {items.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              const isSaved = savedIndices.has(idx);
              return (
                <button
                  key={`${item.name}-${idx}`}
                  type="button"
                  onClick={() => onSelectItem(idx)}
                  className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                    isSelected
                      ? 'border-[#1C1917] bg-[#1C1917] text-white'
                      : isSaved
                        ? 'border-[#1E7F5C]/40 bg-[#1E7F5C]/10 text-[#1E7F5C]'
                        : 'border-[#E5E2DC] bg-[#FFFFFF] text-[#18181B] hover:border-[#2F5FD0]'
                  }`}
                >
                  {isSaved && <Check className="h-3 w-3 shrink-0" />}
                  <span className="truncate">
                    {idx + 1}. {item.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Interactive Image + SVG Region Overlay */}
      <div className="flex justify-center rounded-lg border border-[#E5E2DC] bg-[#EFECE6]/55 p-1.5">
        <div
          ref={frameRef}
          className="relative inline-block overflow-hidden rounded border border-[#D4D0C7] bg-[#FFFFFF]"
        >
          <img
            src={photoUrl}
            alt="Uploaded photo region selector"
            draggable={false}
            className="block max-h-52 w-auto select-none object-contain"
          />

          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            {interactiveQuadActive && quadMaskPath ? (
              <path d={quadMaskPath} fill="rgba(24,24,27,0.46)" fillRule="evenodd" />
            ) : (
              bboxMaskPath && (
                <path d={bboxMaskPath} fill="rgba(24,24,27,0.34)" fillRule="evenodd" />
              )
            )}

            {/* Other detected items (clickable dashed outlines) */}
            {items.map((item, idx) => {
              if (idx === selectedIndex || !item.bboxNorm) return null;
              const b = item.bboxNorm;
              return (
                <rect
                  key={`other-${idx}`}
                  x={b.xMin * 100}
                  y={b.yMin * 100}
                  width={Math.max(2, (b.xMax - b.xMin) * 100)}
                  height={Math.max(2, (b.yMax - b.yMin) * 100)}
                  fill="rgba(255,255,255,0.06)"
                  stroke="#FFFFFF"
                  strokeOpacity={0.8}
                  strokeWidth={1.2}
                  strokeDasharray="3 2"
                  vectorEffect="non-scaling-stroke"
                  className="pointer-events-auto cursor-pointer hover:stroke-[#2F5FD0]"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectItem(idx);
                  }}
                />
              );
            })}

            {/* Active 4-corner quad polygon OR isolated bounding box */}
            {interactiveQuadActive && quadSvgPoints ? (
              <polygon
                points={quadSvgPoints}
                fill="rgba(47,95,208,0.10)"
                stroke="#2F5FD0"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            ) : (
              activeBBox && (
                <rect
                  x={activeBBox.xMin * 100}
                  y={activeBBox.yMin * 100}
                  width={Math.max(2, (activeBBox.xMax - activeBBox.xMin) * 100)}
                  height={Math.max(2, (activeBBox.yMax - activeBBox.yMin) * 100)}
                  fill="none"
                  stroke="#1E7F5C"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                />
              )
            )}
          </svg>

          {/* Clickable badge pills for unselected items */}
          {items.map((item, idx) => {
            if (idx === selectedIndex || !item.bboxNorm) return null;
            return (
              <button
                key={`pill-${idx}`}
                type="button"
                onClick={() => onSelectItem(idx)}
                style={{
                  left: `${item.bboxNorm.xMin * 100}%`,
                  top: `${item.bboxNorm.yMin * 100}%`,
                }}
                title={`Select ${item.name}`}
                className="absolute z-10 rounded bg-[#18181B]/80 px-1.5 py-0.2 text-[9.5px] font-semibold text-white shadow-xs hover:bg-[#2F5FD0]"
              >
                {idx + 1}
              </button>
            );
          })}

          {/* 4 draggable handles when extracting a flat photo-mapped surface */}
          {interactiveQuadActive &&
            activeQuad?.map((pt, i) => (
              <button
                key={CORNER_LABELS[i]}
                type="button"
                data-testid={`quad-handle-${i}`}
                aria-label={`Drag corner ${CORNER_LABELS[i]}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  setDraggingCorner(i);
                }}
                onPointerMove={(e) => {
                  if (draggingCorner !== i) return;
                  e.preventDefault();
                  updateCornerFromPointer(i, e.clientX, e.clientY);
                }}
                onPointerUp={(e) => {
                  if (draggingCorner === i) {
                    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
                    setDraggingCorner(null);
                  }
                }}
                style={{
                  left: `${pt.x * 100}%`,
                  top: `${pt.y * 100}%`,
                }}
                className={`absolute z-20 flex h-4.5 w-4.5 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full border-2 border-[#FFFFFF] shadow-sm transition-transform active:scale-110 active:cursor-grabbing ${
                  draggingCorner === i ? 'scale-115 bg-[#1E7F5C]' : 'bg-[#2F5FD0]'
                }`}
              />
            ))}
        </div>
      </div>

      {/* Smart Hybrid Occlusion Banner + AI Clean / 4-Corner Toggle */}
      {(isOccluded || showQuadHandles || hasAiCleanResult || canRunAiClean) && (
        <div className="space-y-1.5 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-2">
          {isOccluded && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#F59E0B]/40 bg-[#FEF3C7]/60 px-2 py-1 text-[11px] text-[#92400E]">
              <span className="inline-flex min-w-0 items-center gap-1 font-medium">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
                <span className="truncate">
                  Obstruction detected{occlusionNote ? `: ${occlusionNote}` : ''}
                </span>
              </span>
              <button
                type="button"
                disabled={cleaningImage}
                onClick={onTriggerAiClean}
                className="inline-flex shrink-0 items-center gap-1 rounded bg-[#1C1917] px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-[#2F5FD0] disabled:opacity-60"
              >
                {cleaningImage ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3 text-[#FBBF24]" />
                )}
                {cleaningImage
                  ? 'Cleaning...'
                  : hasAiCleanResult
                    ? 'Re-run AI Clean'
                    : 'AI Clean Extract'}
              </button>
            </div>
          )}

          {aiCleanError && (
            <div className="rounded bg-[#C94A4A]/10 px-2 py-1 text-[10.5px] text-[#C94A4A]">
              {aiCleanError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
            <div className="inline-flex items-center gap-1">
              {showQuadHandles && (
                <button
                  type="button"
                  onClick={() => onSelectExtractionMode('quad')}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                    extractionMode === 'quad'
                      ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                      : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E] hover:text-[#18181B]'
                  }`}
                >
                  <Crop className="h-3 w-3" /> Exact 4-Corner Crop
                </button>
              )}

              {hasAiCleanResult ? (
                <button
                  type="button"
                  onClick={() => onSelectExtractionMode('ai_clean')}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                    extractionMode === 'ai_clean'
                      ? 'border-[#1E7F5C] bg-[#1E7F5C]/12 text-[#1E7F5C]'
                      : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E] hover:text-[#18181B]'
                  }`}
                >
                  <Sparkles className="h-3 w-3" /> AI Clean Extract ✓
                </button>
              ) : (
                !isOccluded &&
                canRunAiClean && (
                  <button
                    type="button"
                    disabled={cleaningImage}
                    onClick={onTriggerAiClean}
                    className="inline-flex items-center gap-1 rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-0.5 text-[10.5px] font-medium text-[#18181B] hover:border-[#2F5FD0] disabled:opacity-60"
                  >
                    {cleaningImage ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3 text-[#2F5FD0]" />
                    )}
                    {cleaningImage
                      ? 'Cleaning...'
                      : showQuadHandles
                        ? 'AI Clean Extract'
                        : 'AI Studio Cutout'}
                  </button>
                )
              )}
            </div>

            {interactiveQuadActive && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onResetQuad}
                  className="inline-flex items-center gap-1 rounded border border-[#E5E2DC] bg-[#FFFFFF] px-1.5 py-0.5 text-[10.5px] font-medium text-[#18181B] hover:border-[#2F5FD0]"
                >
                  <RotateCcw className="h-2.5 w-2.5" /> Reset Crop
                </button>
                <button
                  type="button"
                  onClick={onUseFullImage}
                  className="inline-flex items-center gap-1 rounded border border-[#E5E2DC] bg-[#FFFFFF] px-1.5 py-0.5 text-[10.5px] font-medium text-[#57534E] hover:text-[#18181B]"
                >
                  <Maximize2 className="h-2.5 w-2.5" /> Full Image
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
