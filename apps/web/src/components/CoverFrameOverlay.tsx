import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, X } from 'lucide-react';
import { apiClient } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import { captureStudioThumbnailBlob } from '../utils/captureThumbnail';

const TARGET_ASPECT = 16 / 10;

/**
 * Interactive 16:10 viewfinder overlay rendered over StudioCanvas so users on
 * both desktop and portrait mobile can see the exact crop boundaries of the
 * cover thumbnail while freely orbiting, panning, and zooming underneath.
 */
export function CoverFrameOverlay() {
  const project = useEditorStore((s) => s.project);
  const coverFrameOpen = useEditorStore((s) => s.coverFrameOpen);
  const setCoverFrameOpen = useEditorStore((s) => s.setCoverFrameOpen);
  const pushToast = useEditorStore((s) => s.pushToast);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [frameSize, setFrameSize] = useState<{ width: number; height: number } | null>(null);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    if (!coverFrameOpen) return;
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const srcAspect = rect.width / rect.height;
      if (srcAspect > TARGET_ASPECT) {
        setFrameSize({
          width: Math.round(rect.height * TARGET_ASPECT),
          height: Math.round(rect.height),
        });
      } else {
        setFrameSize({
          width: Math.round(rect.width),
          height: Math.round(rect.width / TARGET_ASPECT),
        });
      }
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [coverFrameOpen]);

  useEffect(() => {
    if (!coverFrameOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCoverFrameOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [coverFrameOpen, setCoverFrameOpen]);

  if (!coverFrameOpen || !project) return null;

  const handleCapture = async () => {
    if (capturing) return;
    setCapturing(true);
    try {
      const blob = await captureStudioThumbnailBlob();
      await apiClient.uploadProjectThumbnail(project.id, blob);
      setCoverFrameOpen(false);
      pushToast('success', 'Saved framed view as project cover.');
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Could not save project cover thumbnail.',
      );
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center overflow-hidden"
    >
      {/* Centered exact 16:10 crop window with dark matte outside */}
      {frameSize && (
        <div
          style={{
            width: `${frameSize.width}px`,
            height: `${frameSize.height}px`,
            boxShadow: '0 0 0 9999px rgba(24, 24, 27, 0.56)',
          }}
          className="relative border border-white/85"
        >
          {/* Subtle rule-of-thirds guides */}
          <div className="absolute inset-x-0 top-1/3 border-t border-white/20" />
          <div className="absolute inset-x-0 top-2/3 border-t border-white/20" />
          <div className="absolute inset-y-0 left-1/3 border-l border-white/20" />
          <div className="absolute inset-y-0 left-2/3 border-l border-white/20" />

          {/* Corner viewfinder brackets */}
          <span className="absolute -top-px -left-px h-4 w-4 border-t-2 border-l-2 border-white" />
          <span className="absolute -top-px -right-px h-4 w-4 border-t-2 border-r-2 border-white" />
          <span className="absolute -bottom-px -left-px h-4 w-4 border-b-2 border-l-2 border-white" />
          <span className="absolute -bottom-px -right-px h-4 w-4 border-b-2 border-r-2 border-white" />

          {/* Top-left frame label */}
          <span className="absolute top-2 left-2 rounded bg-[#18181B]/70 px-2 py-0.5 text-[10.5px] font-medium tracking-[0.02em] text-white backdrop-blur-xs">
            16:10 Cover Frame · Orbit / zoom to frame
          </span>
        </div>
      )}

      {/* Floating Capture / Cancel bar */}
      <div className="pointer-events-auto absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/20 bg-[#18181B]/88 px-2.5 py-1.5 shadow-lg backdrop-blur-md">
        <button
          type="button"
          data-testid="confirm-capture-cover-btn"
          onClick={() => void handleCapture()}
          disabled={capturing}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12px] font-semibold text-[#18181B] transition-colors hover:bg-[#F4F1EC] disabled:opacity-60"
        >
          {capturing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Camera className="h-3.5 w-3.5" />
          )}
          {capturing ? 'Saving…' : 'Capture Cover'}
        </button>
        <button
          type="button"
          onClick={() => setCoverFrameOpen(false)}
          disabled={capturing}
          aria-label="Cancel cover framing"
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[12px] font-medium text-white/85 transition-colors hover:bg-white/15 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
          Cancel
        </button>
      </div>
    </div>
  );
}
