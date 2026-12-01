import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw, Upload } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

const SYNC_POLL_INTERVAL_MS = 30_000;

/**
 * Watches for external project updates (another tab, phone, or API script) on window focus,
 * tab visibility return, and every 30s while visible, and renders a blocking resolution banner
 * whenever a save conflict (HTTP 409) or concurrent external change occurs.
 */
export function SaveConflictBanner() {
  const projectId = useEditorStore((s) => s.project?.id ?? null);
  const saveConflict = useEditorStore((s) => s.saveConflict);
  const refreshProjectFromServer = useEditorStore((s) => s.refreshProjectFromServer);
  const resolveConflictReload = useEditorStore((s) => s.resolveConflictReload);
  const resolveConflictOverwrite = useEditorStore((s) => s.resolveConflictOverwrite);

  const [overwriting, setOverwriting] = useState(false);
  const reloadBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!projectId) return;

    const triggerRefresh = () => {
      if (document.visibilityState === 'hidden') return;
      void refreshProjectFromServer();
    };

    const onFocus = () => triggerRefresh();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerRefresh();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const intervalId = window.setInterval(triggerRefresh, SYNC_POLL_INTERVAL_MS);

    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [projectId, refreshProjectFromServer]);

  useEffect(() => {
    if (saveConflict) {
      setOverwriting(false);
      // Defer focus slightly so the button is mounted and ready
      const raf = window.requestAnimationFrame(() => {
        reloadBtnRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(raf);
    }
    return undefined;
  }, [saveConflict]);

  if (!saveConflict) return null;

  const handleOverwrite = async () => {
    setOverwriting(true);
    try {
      await resolveConflictOverwrite();
    } finally {
      setOverwriting(false);
    }
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="save-conflict-title"
      aria-describedby="save-conflict-desc"
      data-testid="save-conflict-banner"
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#18181B]/35 px-4 pt-14 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#D4D0C7] bg-[#FFFFFF] p-5 shadow-xl">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FEF3C7] text-[#B45309]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <h2 id="save-conflict-title" className="text-[14px] font-semibold text-[#18181B]">
              Save paused — newer version on server
            </h2>
            <p id="save-conflict-desc" className="text-[12.5px] leading-relaxed text-[#57534E]">
              This project was changed somewhere else (another tab, your phone, or Claude).
            </p>
            <p className="font-mono text-[11px] tabular-nums text-[#8C877E]">
              Latest saved: {new Date(saveConflict.updatedAt).toLocaleString()}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[#E5E2DC] pt-3.5">
          <button
            type="button"
            disabled={overwriting}
            onClick={() => void handleOverwrite()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4D0C7] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#57534E] hover:border-[#B91C1C]/40 hover:bg-[#FEF2F2] hover:text-[#991B1B] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            {overwriting ? 'Overwriting…' : 'Overwrite with mine'}
          </button>
          <button
            ref={reloadBtnRef}
            type="button"
            disabled={overwriting}
            onClick={resolveConflictReload}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F5FD0] px-3.5 py-1.5 text-[12px] font-medium text-white shadow-xs hover:bg-[#264FB3] focus:outline-none focus:ring-2 focus:ring-[#2F5FD0]/40 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload latest
          </button>
        </div>
      </div>
    </div>
  );
}
