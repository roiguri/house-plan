import { X } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

export function ToastStack() {
  const toasts = useEditorStore((s) => s.toasts);
  const dismissToast = useEditorStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed right-4 bottom-12 z-50 flex flex-col gap-2">
      {toasts.map((t) => {
        const dotColor =
          t.tone === 'success'
            ? 'bg-[#1E7F5C]'
            : t.tone === 'warning'
              ? 'bg-[#B45309]'
              : t.tone === 'error'
                ? 'bg-[#C83232]'
                : 'bg-[#2F5FD0]';

        return (
          <div
            key={t.id}
            className="pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] px-3.5 py-2.5 text-[12.5px] font-medium text-[#18181B]"
            style={{ boxShadow: 'var(--shadow-subtle)' }}
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-[#8C877E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
