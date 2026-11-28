import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  ImagePlus,
  Paintbrush,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Cc0CatalogEntry, MaterialPack } from '@house-plan/shared';
import { apiClient } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';

type MaterialSubTab = 'library' | 'cc0' | 'custom';

export function MaterialsTabContent() {
  const materials = useEditorStore((s) => s.materials);
  const activePaintMaterialId = useEditorStore((s) => s.activePaintMaterialId);
  const setActivePaintMaterialId = useEditorStore((s) => s.setActivePaintMaterialId);
  const setCustomMaterialModalOpen = useEditorStore((s) => s.setCustomMaterialModalOpen);
  const downloadCc0Material = useEditorStore((s) => s.downloadCc0Material);
  const deleteMaterial = useEditorStore((s) => s.deleteMaterial);
  const loadMaterials = useEditorStore((s) => s.loadMaterials);

  const [subTab, setSubTab] = useState<MaterialSubTab>('library');
  const [search, setSearch] = useState('');
  const [cc0List, setCc0List] = useState<Cc0CatalogEntry[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    if (materials.length === 0) {
      void loadMaterials();
    }
  }, [materials.length, loadMaterials]);

  useEffect(() => {
    if (subTab !== 'cc0') return;
    let active = true;
    void apiClient
      .searchCc0Materials(search)
      .then((res) => {
        if (active) setCc0List(res);
      })
      .catch(() => {
        if (active) setCc0List([]);
      });
    return () => {
      active = false;
    };
  }, [subTab, search]);

  const activePack = materials.find((m) => m.id === activePaintMaterialId) ?? null;

  const filteredMaterials = materials.filter((m) => {
    if (subTab === 'custom' && m.source !== 'custom_photo') return false;
    if (subTab === 'library' && m.source === 'custom_photo') return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      m.category.toLowerCase().includes(q)
    );
  });

  function renderSwatchCard(pack: MaterialPack) {
    const isActive = activePaintMaterialId === pack.id;
    return (
      <div
        key={pack.id}
        className={`group relative flex flex-col rounded-lg border p-1.5 text-left transition cursor-pointer ${
          isActive
            ? 'border-[#2F5FD0] bg-[#EDF2FA] ring-1 ring-[#2F5FD0]'
            : 'border-[#E5E2DC] bg-white hover:border-[#D4D0C7]'
        }`}
        onClick={() => setActivePaintMaterialId(isActive ? null : pack.id)}
      >
        <div
          className="relative h-14 w-full rounded-md border border-black/10 overflow-hidden bg-cover bg-center"
          style={{
            backgroundColor: pack.colorHex,
            backgroundImage: pack.diffuseUrl ? `url(${pack.diffuseUrl})` : undefined,
          }}
        >
          {isActive && (
            <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#2F5FD0] text-white">
              <Check className="h-2.5 w-2.5" />
            </span>
          )}
          {pack.source !== 'procedural' && (
            <button
              type="button"
              title="Delete sample"
              onClick={(e) => {
                e.stopPropagation();
                void deleteMaterial(pack.id);
              }}
              className="absolute left-1 top-1 hidden group-hover:flex h-5 w-5 items-center justify-center rounded bg-black/55 text-white hover:bg-red-600"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
        <div className="mt-1.5 truncate text-[11px] font-medium text-[#18181B]">
          {pack.name}
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#8C877E]">
          <span>
            {(pack.tileWidthMm / 10).toFixed(0)}×{(pack.tileHeightMm / 10).toFixed(0)} cm
          </span>
          <span className="capitalize">{pack.category}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Custom Photo CTA */}
      <div className="p-2.5 border-b border-[#E5E2DC] space-y-2">
        <button
          type="button"
          data-testid="open-custom-material-btn"
          onClick={() => setCustomMaterialModalOpen(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#2F5FD0] px-2.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#244EB2] transition"
        >
          <ImagePlus className="h-3.5 w-3.5" />
          + Custom Tile / Photo
        </button>

        {/* Sub-tabs */}
        <div className="grid grid-cols-3 rounded-md bg-[#EFECE6] p-0.5 text-[11px]">
          {(
            [
              ['library', 'Studio'],
              ['cc0', 'CC0 PBR'],
              ['custom', 'My Samples'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`rounded py-1 font-medium transition ${
                subTab === key
                  ? 'bg-white text-[#18181B] shadow-xs'
                  : 'text-[#57534E] hover:text-[#18181B]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C877E]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter materials..."
            className="w-full rounded-md border border-[#E5E2DC] bg-white py-1 pl-7 pr-2 text-[11px] text-[#18181B]"
          />
        </div>
      </div>

      {/* Active Paint Banner */}
      {activePack && (
        <div className="mx-2.5 mt-2 flex items-center justify-between rounded-md border border-[#2F5FD0]/30 bg-[#EDF2FA] px-2.5 py-1.5 text-[11px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <Paintbrush className="h-3.5 w-3.5 shrink-0 text-[#2F5FD0]" />
            <span className="truncate font-medium text-[#2F5FD0]">
              Paint: {activePack.name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActivePaintMaterialId(null)}
            className="ml-1 rounded p-0.5 text-[#2F5FD0] hover:bg-white/60"
            title="Exit paint mode (Esc)"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* List */}
      <div className="flex-1 overflow-y-auto p-2.5">
        {subTab === 'cc0' ? (
          <div className="space-y-2">
            {cc0List.map((entry) => {
              const cachedPack = materials.find((m) => m.cc0AssetId === entry.cc0AssetId);
              const isBusy = downloadingId === entry.cc0AssetId;
              return (
                <div
                  key={entry.cc0AssetId}
                  className="flex items-center gap-2.5 rounded-lg border border-[#E5E2DC] bg-white p-2"
                >
                  <div
                    className="h-10 w-10 shrink-0 rounded-md border border-black/10"
                    style={{ backgroundColor: entry.colorHex }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-medium text-[#18181B]">
                      {entry.name}
                    </div>
                    <div className="font-mono text-[10px] tabular-nums text-[#8C877E]">
                      {(entry.tileWidthMm / 10).toFixed(0)}×{(entry.tileHeightMm / 10).toFixed(0)} cm · CC0
                    </div>
                  </div>
                  {cachedPack ? (
                    <button
                      type="button"
                      onClick={() => setActivePaintMaterialId(cachedPack.id)}
                      className="rounded border border-[#2F5FD0]/40 bg-[#EDF2FA] px-2 py-1 text-[10px] font-medium text-[#2F5FD0]"
                    >
                      Paint
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setDownloadingId(entry.cc0AssetId);
                        try {
                          await downloadCc0Material(entry.cc0AssetId);
                        } finally {
                          setDownloadingId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 text-[10px] font-medium text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0] disabled:opacity-50"
                    >
                      <Download className="h-3 w-3" />
                      {isBusy ? '…' : 'Cache'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ) : filteredMaterials.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#D4D0C7] p-4 text-center text-[11px] text-[#57534E]">
            {subTab === 'custom'
              ? 'No custom photo samples yet. Click "+ Custom Tile / Photo" above.'
              : 'No materials match your filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {filteredMaterials.map(renderSwatchCard)}
          </div>
        )}
      </div>
    </div>
  );
}
