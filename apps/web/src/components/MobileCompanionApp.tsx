import { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  Compass,
  FolderKanban,
  Loader2,
  Send,
  Sparkles,
  Wifi,
} from 'lucide-react';
import {
  formatArea,
  formatLength,
  formatPriceCents,
  type MobileInboxItem,
  type MobileUploadKind,
  type ProjectSummary,
} from '@house-plan/shared';
import { apiClient } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';

async function createSampleMobileChairPhoto(): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#EFECE5';
    ctx.fillRect(0, 0, 480, 360);
    ctx.fillStyle = '#C7A27C';
    ctx.fillRect(150, 90, 180, 120);
    ctx.fillStyle = '#E4DDD2';
    ctx.fillRect(145, 200, 190, 42);
    ctx.fillStyle = '#8B6843';
    ctx.fillRect(160, 242, 18, 72);
    ctx.fillRect(302, 242, 18, 72);
  }
  return await new Promise<Blob>((resolve) => {
    canvas.toBlob((b) => resolve(b ?? new Blob([], { type: 'image/png' })), 'image/png');
  });
}

export function MobileCompanionApp() {
  const pushToast = useEditorStore((s) => s.pushToast);

  const [bottomTab, setBottomTab] = useState<'snap' | 'projects'>('snap');
  const [kind, setKind] = useState<MobileUploadKind>('furniture_photo');
  const [label, setLabel] = useState('Showroom Oak Chair');
  const [autoExtract, setAutoExtract] = useState(true);
  const [priceStr, setPriceStr] = useState('240');
  const [storeName, setStoreName] = useState('Nordic Showroom');
  const [selectedFile, setSelectedFile] = useState<File | Blob | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('showroom-chair.png');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [inbox, setInbox] = useState<MobileInboxItem[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);

  const refreshData = async () => {
    try {
      const [items, projList] = await Promise.all([
        apiClient.listMobileInbox(),
        apiClient.listProjects(),
      ]);
      setInbox(items);
      setProjects(projList);
    } catch {
      // Transient retry handled on next interaction
    }
  };

  useEffect(() => {
    void refreshData();
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFilePicked = (file: File) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setSelectedFileName(file.name);
    setPreviewUrl(URL.createObjectURL(file));
    if (!label.trim() || label === 'Showroom Oak Chair') {
      setLabel(file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ') || 'Captured Item');
    }
  };

  const handleUseSamplePhoto = async () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const blob = await createSampleMobileChairPhoto();
    setSelectedFile(blob);
    setSelectedFileName('showroom-oak-chair.png');
    setPreviewUrl(URL.createObjectURL(blob));
    setLabel('Showroom Oak Chair');
    setKind('furniture_photo');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      let fileToUpload = selectedFile;
      let fileName = selectedFileName;
      if (!fileToUpload) {
        fileToUpload = await createSampleMobileChairPhoto();
        fileName = 'showroom-oak-chair.png';
      }

      const fd = new FormData();
      fd.append('kind', kind);
      fd.append('label', label.trim() || 'Phone Capture');
      fd.append('autoExtract', autoExtract ? 'true' : 'false');
      if (priceStr.trim()) fd.append('price', priceStr.trim());
      fd.append('currency', 'EUR');
      if (storeName.trim()) fd.append('store', storeName.trim());
      fd.append('file', fileToUpload, fileName);

      const saved = await apiClient.uploadMobileInboxItem(fd);
      setInbox((prev) => [saved, ...prev]);
      pushToast('success', `Sent "${saved.label}" to Desktop Studio!`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-[#F7F6F3] text-[#18181B]">
      {/* Mobile Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[#E5E2DC] bg-[#FFFFFF] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1C1917] text-white">
            <Compass className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[13.5px] font-bold tracking-[0.02em] text-[#18181B]">
                HOUSE PLAN
              </span>
              <span className="rounded bg-[#EFECE6] px-1.5 py-0.2 text-[10px] font-semibold text-[#57534E]">
                LAN
              </span>
            </div>
            <div className="flex items-center gap-1 text-[11px] font-medium text-[#1E7F5C]">
              <Wifi className="h-3 w-3" />
              <span>Home Wi-Fi · Connected</span>
            </div>
          </div>
        </div>
        <a
          href="/"
          className="rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-[11px] font-medium text-[#18181B] hover:border-[#2F5FD0]"
        >
          Desktop View
        </a>
      </header>

      {/* Main Content */}
      <main className="flex-1 space-y-4 overflow-y-auto px-4 pt-3 pb-24">
        {bottomTab === 'snap' ? (
          <>
            {/* Segmented Mode Switcher */}
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#E5E2DC] bg-[#EFECE6] p-1">
              {[
                { id: 'furniture_photo' as const, label: 'Furniture' },
                { id: 'blueprint_sketch' as const, label: 'Plan Sketch' },
                { id: 'material_photo' as const, label: 'Material' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setKind(opt.id)}
                  className={`rounded-lg py-1.5 text-[12px] font-medium transition-all ${
                    kind === opt.id
                      ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                      : 'text-[#57534E]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-3 rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-3.5 shadow-xs"
            >
              {/* Camera Capture / Photo Drop Card */}
              <div className="relative flex h-44 w-full flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#D4D0C7] bg-[#F7F6F3]">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Captured preview"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="px-4 text-center">
                    <Camera className="mx-auto mb-1.5 h-7 w-7 text-[#57534E]" />
                    <p className="text-[12.5px] font-medium text-[#18181B]">
                      Tap below to snap with Android Camera
                    </p>
                    <p className="text-[11px] text-[#8C877E]">
                      Or test with a sample furniture photo
                    </p>
                  </div>
                )}

                <div className="absolute right-2 bottom-2 left-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handleUseSamplePhoto()}
                    className="rounded-lg border border-[#E5E2DC] bg-[#FFFFFF]/95 px-2.5 py-1.5 text-[11px] font-medium text-[#57534E] shadow-xs"
                  >
                    Sample Chair
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF]/95 px-3 py-1.5 text-[12px] font-medium text-[#18181B] shadow-xs">
                    <Camera className="h-3.5 w-3.5" />
                    <span>{previewUrl ? 'Retake / Choose' : 'Take Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleFilePicked(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                  Item / Sketch Name
                </label>
                <input
                  type="text"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-2 text-[13.5px] font-medium text-[#18181B] focus:border-[#2F5FD0] focus:bg-[#FFFFFF]"
                />
              </div>

              {kind === 'furniture_photo' && (
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/80 px-3 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1E7F5C]/12 text-[#1E7F5C]">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-[12.5px] font-semibold text-[#18181B]">
                        Auto-extract W×D×H with AI
                      </div>
                      <div className="text-[11px] text-[#57534E]">
                        Estimates dimensions &amp; material on upload
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoExtract}
                    onChange={(e) => setAutoExtract(e.target.checked)}
                    className="h-4 w-4 accent-[#1E7F5C]"
                  />
                </label>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                    Est. Price (€)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={priceStr}
                    onChange={(e) => setPriceStr(e.target.value)}
                    placeholder="240"
                    className="font-mono-num w-full rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-2 text-[13px] text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                    Store / Source
                  </label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Showroom"
                    className="w-full rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-2 text-[13px] text-[#18181B]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C1917] py-3 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#2F2A27] disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span>{submitting ? 'Sending…' : 'Send to Desktop Catalog'}</span>
              </button>
            </form>

            {/* Recently Synced List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                  Recently Synced · Studio LAN
                </span>
                <span className="font-mono-num text-[11px] text-[#8C877E]">
                  {inbox.length} items
                </span>
              </div>

              {inbox.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D4D0C7] bg-[#FFFFFF]/70 p-4 text-center text-[12px] text-[#57534E]">
                  Photos captured here appear immediately in your desktop Studio’s Phone Sync inbox.
                </div>
              ) : (
                inbox.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] p-2.5"
                  >
                    <img
                      src={item.photoUrl}
                      alt={item.label}
                      className="h-12 w-12 shrink-0 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-[#18181B]">
                        {item.label}
                      </div>
                      <div className="font-mono-num text-[11px] text-[#57534E]">
                        {item.proposal
                          ? `${formatLength(item.proposal.widthMm, 'cm')} × ${formatLength(item.proposal.depthMm, 'cm')} × ${formatLength(item.proposal.heightMm, 'cm')}`
                          : item.kind.replace('_', ' ')}
                        {item.priceCents !== undefined
                          ? ` · ${formatPriceCents(item.priceCents, item.currency)}`
                          : ''}
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1E7F5C]/12 px-2 py-0.5 text-[11px] font-semibold text-[#1E7F5C]">
                      <Check className="h-3 w-3" /> Synced
                    </span>
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <div className="space-y-2.5">
            <div className="px-1 text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
              Saved House Plans ({projects.length})
            </div>
            {projects.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-3.5"
              >
                <div>
                  <div className="text-[14px] font-semibold text-[#18181B]">{p.name}</div>
                  <div className="font-mono-num mt-0.5 text-[11.5px] text-[#57534E]">
                    {p.floorCount} {p.floorCount === 1 ? 'floor' : 'floors'} ·{' '}
                    {formatArea(p.totalAreaMm2, p.unitSystem)}
                  </div>
                </div>
                <a
                  href={`/?project=${encodeURIComponent(p.id)}`}
                  className="rounded-lg bg-[#1C1917] px-3 py-1.5 text-[12px] font-medium text-white"
                >
                  Open
                </a>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Bottom Tab Navigation */}
      <nav className="fixed right-0 bottom-0 left-0 mx-auto flex max-w-md border-t border-[#E5E2DC] bg-[#FFFFFF] px-4 py-2">
        <button
          type="button"
          onClick={() => setBottomTab('snap')}
          className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-[11.5px] font-medium ${
            bottomTab === 'snap' ? 'text-[#18181B]' : 'text-[#8C877E]'
          }`}
        >
          <Camera className="h-4 w-4" />
          <span>Snap to Catalog</span>
        </button>
        <button
          type="button"
          onClick={() => setBottomTab('projects')}
          className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-[11.5px] font-medium ${
            bottomTab === 'projects' ? 'text-[#18181B]' : 'text-[#8C877E]'
          }`}
        >
          <FolderKanban className="h-4 w-4" />
          <span>3D Projects</span>
        </button>
      </nav>
    </div>
  );
}
