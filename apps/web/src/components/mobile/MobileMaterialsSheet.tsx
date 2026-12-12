import { useMemo, useState } from 'react';
import { Paintbrush, Search, X } from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';

interface MobileMaterialsSheetProps {
  open: boolean;
  onClose: () => void;
  embedded?: boolean;
}

export function MobileMaterialsSheet({ open, onClose, embedded = false }: MobileMaterialsSheetProps) {
  const materials = useEditorStore((s) => s.materials);
  const activePaintMaterialId = useEditorStore((s) => s.activePaintMaterialId);
  const setActivePaintMaterialId = useEditorStore((s) => s.setActivePaintMaterialId);

  const [scope, setScope] = useState<'all' | 'mine' | 'starter'>('all');
  const [query, setQuery] = useState('');

  const myCount = useMemo(
    () => materials.filter((m) => !m.isBuiltIn).length,
    [materials],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return materials.filter((m) => {
      if (scope === 'mine' && m.isBuiltIn) return false;
      if (scope === 'starter' && !m.isBuiltIn) return false;
      if (!q) return true;
      return `${m.name} ${m.category}`.toLowerCase().includes(q);
    });
  }, [materials, scope, query]);

  if (!open) return null;

  const searchBar = (
    <div className="flex w-full items-center gap-2">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8C877E]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tiles, wood, paint…"
              className="w-full rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] py-1.5 pr-3 pl-8 text-[12px] text-[#18181B] focus:border-[#2F5FD0] focus:outline-none"
            />
          </div>
          <div className="flex shrink-0 rounded-xl bg-[#EFECE6] p-0.5 text-[11px] font-semibold">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'mine', label: `My (${myCount})` },
                { id: 'starter', label: 'Starter' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={`rounded-lg px-2 py-1 ${
                  scope === tab.id ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#57534E]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
  );

  const gridBody = (
    <div className="flex-1 overflow-y-auto px-4 py-3 pb-6">
        <p className="mb-2.5 text-[11px] text-[#57534E]">
          Tap any material to paint walls, floors, ceilings, or columns directly in 3D.
        </p>
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D4D0C7] p-6 text-center text-[12px] text-[#8C877E]">
            No matching materials found.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {filtered.map((mat) => {
              const isSelected = activePaintMaterialId === mat.id;
              return (
                <button
                  key={mat.id}
                  type="button"
                  onClick={() => {
                    setActivePaintMaterialId(mat.id);
                    onClose();
                  }}
                  className={`flex items-center gap-2.5 rounded-xl border p-2 text-left transition-all active:scale-98 ${
                    isSelected
                      ? 'border-[#2F5FD0] bg-[#EDF2FA] ring-1 ring-[#2F5FD0]/30'
                      : 'border-[#E5E2DC] bg-[#F7F6F3] hover:bg-white'
                  }`}
                >
                  <div
                    className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-black/10"
                    style={{ backgroundColor: mat.colorHex }}
                  >
                    {mat.diffuseUrl && (
                      <img
                        src={mat.diffuseUrl}
                        alt={mat.name}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-semibold text-[#18181B]">
                      {mat.name}
                    </div>
                    <div className="truncate text-[10.5px] capitalize text-[#8C877E]">
                      {mat.category}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
  );

  if (embedded) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 space-y-2 border-b border-[#EFECE6] px-4 py-2.5">
          {activePaintMaterialId && (
            <button
              type="button"
              onClick={() => {
                setActivePaintMaterialId(null);
                onClose();
              }}
              className="w-full rounded-xl border border-[#C83232]/25 bg-[#C83232]/8 py-1.5 text-[11.5px] font-semibold text-[#C83232]"
            >
              Stop Painting
            </button>
          )}
          {searchBar}
        </div>
        {gridBody}
      </div>
    );
  }

  return (
    <div
      data-testid="mobile-materials-sheet"
      className="pointer-events-auto absolute right-0 bottom-0 left-0 z-30 flex max-h-[62vh] flex-col rounded-t-2xl border-t border-[#E5E2DC] bg-[#FFFFFF]/98 shadow-2xl backdrop-blur-md"
    >
      <div className="flex shrink-0 flex-col items-center border-b border-[#EFECE6] px-4 pt-2 pb-2.5">
        <div className="mb-2 h-1 w-10 rounded-full bg-[#D4D0C7]" />
        <div className="flex w-full items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#18181B]">
            <Paintbrush className="h-4 w-4 text-[#2F5FD0]" />
            Materials &amp; Paint
          </span>
          <div className="flex items-center gap-1.5">
            {activePaintMaterialId && (
              <button
                type="button"
                onClick={() => {
                  setActivePaintMaterialId(null);
                  onClose();
                }}
                className="rounded-full bg-[#EFECE6] px-2.5 py-1 text-[11px] font-semibold text-[#57534E]"
              >
                Stop Painting
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close materials sheet"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F7F6F3] text-[#57534E]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="mt-2.5 w-full">{searchBar}</div>
      </div>
      {gridBody}
    </div>
  );
}
