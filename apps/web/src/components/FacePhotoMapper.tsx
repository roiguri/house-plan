import { useEffect, useRef, useState } from 'react';
import { Check, FlipHorizontal2, ImagePlus, Loader2, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import type { FaceTextures, NormalizedBBox2D, NormalizedQuad2D } from '@house-plan/shared';
import { apiClient } from '../api/client';
import { loadHtmlImage, rectifyQuadToPng } from '../utils/imageRectify';

type EditableFace = 'front' | 'right' | 'left' | 'top' | 'back';

const FACE_TABS: Array<{ id: EditableFace; label: string }> = [
  { id: 'front', label: 'Front' },
  { id: 'right', label: 'Right' },
  { id: 'left', label: 'Left' },
  { id: 'top', label: 'Top' },
  { id: 'back', label: 'Back' },
];

const DEFAULT_QUAD: NormalizedQuad2D = [
  { x: 0.2, y: 0.18 },
  { x: 0.8, y: 0.18 },
  { x: 0.8, y: 0.82 },
  { x: 0.2, y: 0.82 },
];

interface FacePhotoMapperProps {
  sourcePhotoUrl?: string;
  itemName?: string;
  recipe?: string;
  bboxNorm?: NormalizedBBox2D;
  occlusionNote?: string;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  faceTextures: FaceTextures;
  onChangeFaceTextures: (next: FaceTextures) => void;
}

export function FacePhotoMapper({
  sourcePhotoUrl,
  itemName,
  recipe,
  bboxNorm,
  occlusionNote,
  widthMm,
  depthMm,
  heightMm,
  faceTextures,
  onChangeFaceTextures,
}: FacePhotoMapperProps) {
  const [activeFace, setActiveFace] = useState<EditableFace>('front');
  const [workingPhotoUrl, setWorkingPhotoUrl] = useState<string | null>(sourcePhotoUrl ?? null);
  const [quad, setQuad] = useState<NormalizedQuad2D>(DEFAULT_QUAD);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [applying, setApplying] = useState(false);
  const [aiCleaning, setAiCleaning] = useState(false);
  const [aiCandidateUrl, setAiCandidateUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const imgBoxRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (sourcePhotoUrl && !workingPhotoUrl) {
      setWorkingPhotoUrl(sourcePhotoUrl);
    }
  }, [sourcePhotoUrl, workingPhotoUrl]);

  useEffect(() => {
    if (draggingIdx === null) return;
    const onMove = (e: PointerEvent) => {
      const el = imgBoxRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
      setQuad((prev) => {
        const next: NormalizedQuad2D = [{ ...prev[0] }, { ...prev[1] }, { ...prev[2] }, { ...prev[3] }];
        next[draggingIdx] = { x: nx, y: ny };
        return next;
      });
    };
    const onUp = () => setDraggingIdx(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingIdx]);

  function getFaceAspect(face: EditableFace): number {
    if (face === 'front' || face === 'back') return Math.max(0.2, widthMm / Math.max(50, heightMm));
    if (face === 'left' || face === 'right') return Math.max(0.2, depthMm / Math.max(50, heightMm));
    return Math.max(0.2, widthMm / Math.max(50, depthMm));
  }

  async function handleUploadExtraPhoto(file: File) {
    setErrorMsg(null);
    try {
      const uploaded = await apiClient.uploadPhoto(file, file.name || 'face-source.jpg');
      setWorkingPhotoUrl(uploaded.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Photo upload failed.');
    }
  }

  async function handleApplyQuad() {
    if (!workingPhotoUrl || applying) return;
    setApplying(true);
    setErrorMsg(null);
    try {
      const img = await loadHtmlImage(workingPhotoUrl);
      const rectified = await rectifyQuadToPng(img, quad, getFaceAspect(activeFace), 512);
      const uploaded = await apiClient.uploadPhoto(rectified.blob, `face-${activeFace}.png`);
      onChangeFaceTextures({
        ...faceTextures,
        [activeFace]: uploaded.url,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not dewarp face texture.');
    } finally {
      setApplying(false);
    }
  }

  async function handleAiCleanFace() {
    if (!workingPhotoUrl || aiCleaning) return;
    setAiCleaning(true);
    setErrorMsg(null);
    setAiCandidateUrl(null);
    try {
      const res = await apiClient.cleanExtractItemImage({
        photoUrl: workingPhotoUrl,
        itemName: itemName?.trim() || 'Furniture Item',
        recipe,
        mode: 'flat_texture',
        targetFace: activeFace,
        bboxNorm,
        occlusionNote,
        widthMm,
        depthMm,
        heightMm,
      });
      setAiCandidateUrl(res.cleanedImageUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI face extraction failed.');
    } finally {
      setAiCleaning(false);
    }
  }

  const handleMirrorSides = () => {
    if (faceTextures.left && !faceTextures.right) {
      onChangeFaceTextures({ ...faceTextures, right: faceTextures.left });
    } else if (faceTextures.right && !faceTextures.left) {
      onChangeFaceTextures({ ...faceTextures, left: faceTextures.right });
    } else if (activeFace === 'left' && faceTextures.left) {
      onChangeFaceTextures({ ...faceTextures, right: faceTextures.left });
    } else if (activeFace === 'right' && faceTextures.right) {
      onChangeFaceTextures({ ...faceTextures, left: faceTextures.right });
    }
  };

  const mappedCount = FACE_TABS.filter((t) => Boolean(faceTextures[t.id])).length;

  return (
    <div className="space-y-2.5 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[11.5px] font-semibold text-[#18181B]">
            Per-Face (פאה) Photo Mapping ({mappedCount}/5)
          </div>
          <div className="text-[10.5px] text-[#57534E]">
            Pick a face, drag the 4 corner pins onto that surface in the photo, and click Apply.
          </div>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleUploadExtraPhoto(f);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[10.5px] font-medium text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0]"
        >
          <ImagePlus className="h-3 w-3" />
          Other Photo
        </button>
      </div>

      {/* Face Selector Tabs */}
      <div className="grid grid-cols-5 gap-1">
        {FACE_TABS.map((t) => {
          const isMapped = Boolean(faceTextures[t.id]);
          const isActive = activeFace === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveFace(t.id)}
              className={`flex items-center justify-center gap-1 rounded-md border py-1 text-[11px] font-medium transition ${
                isActive
                  ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                  : 'border-[#E5E2DC] bg-white text-[#57534E] hover:text-[#18181B]'
              }`}
            >
              <span>{t.label}</span>
              {isMapped && <Check className="h-3 w-3 text-[#1E7F5C]" />}
            </button>
          );
        })}
      </div>

      {/* Interactive 4-Corner Quad Pin Editor */}
      {workingPhotoUrl ? (
        <div className="flex flex-col items-center gap-2">
          <div
            ref={imgBoxRef}
            className="relative inline-block max-h-56 overflow-hidden rounded-lg border border-[#D4D0C7] bg-black/5 select-none touch-none"
          >
            <img
              src={workingPhotoUrl}
              alt="Source for face mapping"
              draggable={false}
              className="block max-h-56 w-auto object-contain"
            />
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <polygon
                points={quad.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                fill="rgba(30, 127, 92, 0.2)"
                stroke="#1E7F5C"
                strokeWidth="0.9"
              />
            </svg>
            {quad.map((pt, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Corner ${idx + 1}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDraggingIdx(idx);
                }}
                style={{
                  left: `${pt.x * 100}%`,
                  top: `${pt.y * 100}%`,
                }}
                className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center rounded-full border-2 border-white bg-[#1E7F5C] text-[10px] font-bold text-white shadow-md active:cursor-grabbing sm:h-5 sm:w-5 sm:text-[9px]"
              >
                {idx + 1}
              </button>
            ))}
          </div>

          <div className="flex w-full flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={aiCleaning || applying}
                onClick={() => void handleAiCleanFace()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#2F5FD0] px-2.5 py-1.5 text-[11.5px] font-semibold text-white hover:bg-[#244EB0] disabled:opacity-50"
              >
                {aiCleaning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {aiCleaning ? 'Extracting…' : `AI Clean ${FACE_TABS.find((t) => t.id === activeFace)?.label}`}
              </button>
              <button
                type="button"
                disabled={applying || aiCleaning}
                onClick={() => void handleApplyQuad()}
                className="inline-flex items-center gap-1 rounded-md border border-[#1E7F5C]/40 bg-[#1E7F5C]/10 px-2.5 py-1.5 text-[11.5px] font-semibold text-[#1E7F5C] hover:bg-[#1E7F5C]/20 disabled:opacity-50"
              >
                {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Manual Pins
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {(faceTextures.left || faceTextures.right) && (
                <button
                  type="button"
                  onClick={handleMirrorSides}
                  className="inline-flex items-center gap-1 rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[10.5px] font-medium text-[#57534E] hover:text-[#18181B]"
                  title="Copy Left texture to Right (or Right to Left)"
                >
                  <FlipHorizontal2 className="h-3 w-3" />
                  Mirror L↔R
                </button>
              )}
              {faceTextures[activeFace] && (
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...faceTextures };
                    delete next[activeFace];
                    onChangeFaceTextures(next);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[#C83232]/25 bg-white px-2 py-1 text-[10.5px] font-medium text-[#C83232]"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>
          </div>
          {aiCandidateUrl && (
            <div className="w-full space-y-2 rounded-lg border border-[#2F5FD0]/35 bg-white p-2.5 shadow-xs">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#2F5FD0]">
                <span>AI Extracted {FACE_TABS.find((t) => t.id === activeFace)?.label} Face · Review</span>
                <button
                  type="button"
                  onClick={() => setAiCandidateUrl(null)}
                  className="text-[10.5px] text-[#8C877E] hover:text-[#18181B]"
                >
                  Dismiss
                </button>
              </div>
              <div className="flex justify-center rounded-md bg-[#F7F6F3] p-1.5">
                <img
                  src={aiCandidateUrl}
                  alt="AI extracted face preview"
                  className="max-h-36 w-auto rounded object-contain"
                />
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  disabled={aiCleaning}
                  onClick={() => void handleAiCleanFace()}
                  className="inline-flex items-center gap-1 rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-[11px] font-medium text-[#57534E]"
                >
                  <RotateCcw className="h-3 w-3" /> Retry
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeFaceTextures({
                      ...faceTextures,
                      [activeFace]: aiCandidateUrl,
                    });
                    setAiCandidateUrl(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-[#1E7F5C] px-3 py-1 text-[11px] font-semibold text-white"
                >
                  <Check className="h-3 w-3" /> Use This Face
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-[#D4D0C7] bg-white p-3 text-center text-[11px] text-[#57534E]">
          Upload a photo above (or click &ldquo;Other Photo&rdquo;) to start pinning corners to each face.
        </div>
      )}

      {/* Mini Preview Strip of Mapped Faces */}
      {mappedCount > 0 && (
        <div className="grid grid-cols-5 gap-1.5 pt-1">
          {FACE_TABS.map((t) => {
            const url = faceTextures[t.id];
            return (
              <div
                key={t.id}
                onClick={() => setActiveFace(t.id)}
                className={`cursor-pointer rounded border p-1 text-center ${
                  activeFace === t.id ? 'border-[#2F5FD0] bg-white' : 'border-[#E5E2DC] bg-white/70'
                }`}
              >
                <div
                  className="h-9 w-full rounded bg-[#EFECE6] bg-cover bg-center"
                  style={url ? { backgroundImage: `url(${url})` } : undefined}
                />
                <div className="mt-0.5 text-[9.5px] font-medium text-[#57534E]">{t.label}</div>
              </div>
            );
          })}
        </div>
      )}

      {errorMsg && <div className="text-[11px] font-medium text-[#C83232]">{errorMsg}</div>}
    </div>
  );
}

interface SingleSurfacePhotoMapperProps {
  sourcePhotoUrl?: string;
  itemName?: string;
  recipe?: string;
  bboxNorm?: NormalizedBBox2D;
  occlusionNote?: string;
  widthMm?: number;
  depthMm?: number;
  heightMm?: number;
  initialQuad?: NormalizedQuad2D | null;
  aspectRatio: number;
  appliedUrl?: string;
  onApplySurfaceUrl: (url: string) => void;
  onClearSurface?: () => void;
}

export function SingleSurfacePhotoMapper({
  sourcePhotoUrl,
  itemName,
  recipe,
  bboxNorm,
  occlusionNote,
  widthMm,
  depthMm,
  heightMm,
  initialQuad,
  aspectRatio,
  appliedUrl,
  onApplySurfaceUrl,
  onClearSurface,
}: SingleSurfacePhotoMapperProps) {
  const [quad, setQuad] = useState<NormalizedQuad2D>(initialQuad ?? DEFAULT_QUAD);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [applying, setApplying] = useState(false);
  const [aiCleaning, setAiCleaning] = useState(false);
  const [aiCandidateUrl, setAiCandidateUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const imgBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialQuad) {
      setQuad(initialQuad);
    }
  }, [initialQuad]);

  useEffect(() => {
    if (draggingIdx === null) return;
    const onMove = (e: PointerEvent) => {
      const el = imgBoxRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
      setQuad((prev) => {
        const next: NormalizedQuad2D = [{ ...prev[0] }, { ...prev[1] }, { ...prev[2] }, { ...prev[3] }];
        next[draggingIdx] = { x: nx, y: ny };
        return next;
      });
    };
    const onUp = () => setDraggingIdx(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingIdx]);

  async function handleApplyQuad() {
    if (!sourcePhotoUrl) return;
    setApplying(true);
    setErrorMsg(null);
    try {
      const img = await loadHtmlImage(sourcePhotoUrl);
      const rectified = await rectifyQuadToPng(img, quad, Math.max(0.2, Math.min(5, aspectRatio)), 768);
      const uploaded = await apiClient.uploadPhoto(rectified.blob, 'surface-rectified.png');
      onApplySurfaceUrl(uploaded.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to straighten surface');
    } finally {
      setApplying(false);
    }
  }

  async function handleAiDeOcclude() {
    if (!sourcePhotoUrl || aiCleaning) return;
    setAiCleaning(true);
    setErrorMsg(null);
    setAiCandidateUrl(null);
    try {
      const res = await apiClient.cleanExtractItemImage({
        photoUrl: sourcePhotoUrl,
        itemName: itemName?.trim() || 'Flat Surface',
        recipe,
        mode: 'flat_texture',
        bboxNorm,
        occlusionNote,
        widthMm,
        depthMm,
        heightMm,
      });
      setAiCandidateUrl(res.cleanedImageUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI obstruction removal failed.');
    } finally {
      setAiCleaning(false);
    }
  }

  if (!sourcePhotoUrl) {
    return (
      <div className="rounded-lg border border-dashed border-[#D4D0C7] bg-white p-3 text-center text-[11px] text-[#57534E]">
        Take or upload a photo first to match its flat surface (rug, artwork, front panel).
      </div>
    );
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] p-3">
      <div>
        <div className="text-[11px] font-semibold text-[#18181B]">
          Match Flat Surface (Rug / Art / Front)
        </div>
        <div className="text-[10.5px] text-[#57534E]">
          Drag the 4 corners onto the rug, painting, or front face to straighten &amp; apply.
        </div>
      </div>

      <div className="flex flex-col items-center gap-2">
        <div
          ref={imgBoxRef}
          className="relative inline-block max-h-56 overflow-hidden rounded-lg border border-[#D4D0C7] bg-black/5 select-none touch-none"
        >
          <img
            src={sourcePhotoUrl}
            alt="Source for surface matching"
            draggable={false}
            className="block max-h-56 w-auto object-contain"
          />
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <polygon
              points={quad.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
              fill="rgba(47, 95, 208, 0.2)"
              stroke="#2F5FD0"
              strokeWidth="0.9"
            />
          </svg>
          {quad.map((pt, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={`Surface corner ${idx + 1}`}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDraggingIdx(idx);
              }}
              style={{
                left: `${pt.x * 100}%`,
                top: `${pt.y * 100}%`,
              }}
              className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center rounded-full border-2 border-white bg-[#2F5FD0] text-[10px] font-bold text-white shadow-md active:cursor-grabbing sm:h-5 sm:w-5 sm:text-[9px]"
            >
              {idx + 1}
            </button>
          ))}
        </div>

        <div className="flex w-full flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={aiCleaning || applying}
              onClick={() => void handleAiDeOcclude()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#2F5FD0] px-2.5 py-1.5 text-[11.5px] font-semibold text-white hover:bg-[#244EB0] disabled:opacity-50"
            >
              {aiCleaning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {aiCleaning ? 'Removing Obstructions…' : 'AI Remove Obstructions'}
            </button>
            <button
              type="button"
              disabled={applying || aiCleaning}
              onClick={() => void handleApplyQuad()}
              className="inline-flex items-center gap-1 rounded-md border border-[#1E7F5C]/40 bg-[#1E7F5C]/10 px-2.5 py-1.5 text-[11.5px] font-semibold text-[#1E7F5C] hover:bg-[#1E7F5C]/20 disabled:opacity-50"
            >
              {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              Manual Pins
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setQuad([
                  { x: 0.02, y: 0.02 },
                  { x: 0.98, y: 0.02 },
                  { x: 0.98, y: 0.98 },
                  { x: 0.02, y: 0.98 },
                ])
              }
              className="rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[10.5px] font-medium text-[#57534E]"
            >
              Full Photo
            </button>
            {appliedUrl && onClearSurface && (
              <button
                type="button"
                onClick={onClearSurface}
                className="inline-flex items-center gap-1 rounded-md border border-[#C83232]/25 bg-white px-2 py-1 text-[10.5px] font-medium text-[#C83232]"
              >
                <Trash2 className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {aiCandidateUrl && (
        <div className="w-full space-y-2 rounded-lg border border-[#2F5FD0]/35 bg-white p-2.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#2F5FD0]">
            <span>AI De-Occluded Surface · Review before applying</span>
            <button
              type="button"
              onClick={() => setAiCandidateUrl(null)}
              className="text-[10.5px] text-[#8C877E] hover:text-[#18181B]"
            >
              Dismiss
            </button>
          </div>
          <div className="flex justify-center rounded-md bg-[#F7F6F3] p-1.5">
            <img
              src={aiCandidateUrl}
              alt="AI de-occluded surface preview"
              className="max-h-40 w-auto rounded object-contain"
            />
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={aiCleaning}
              onClick={() => void handleAiDeOcclude()}
              className="inline-flex items-center gap-1 rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-[11px] font-medium text-[#57534E]"
            >
              <RotateCcw className="h-3 w-3" /> Retry
            </button>
            <button
              type="button"
              onClick={() => {
                onApplySurfaceUrl(aiCandidateUrl);
                setAiCandidateUrl(null);
              }}
              className="inline-flex items-center gap-1 rounded-md bg-[#1E7F5C] px-3 py-1 text-[11px] font-semibold text-white"
            >
              <Check className="h-3 w-3" /> Use This Surface
            </button>
          </div>
        </div>
      )}

      {errorMsg && <div className="text-[11px] font-medium text-[#C83232]">{errorMsg}</div>}
    </div>
  );
}
