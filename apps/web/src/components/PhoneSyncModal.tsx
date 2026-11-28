import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  Layers,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatLength,
  formatPriceCents,
  type CompanionInfo,
} from '@house-plan/shared';
import { apiClient } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import { QrCodeSvg } from './QrCodeSvg';

export function PhoneSyncModal() {
  const open = useEditorStore((s) => s.phoneSyncOpen);
  const mobileInbox = useEditorStore((s) => s.mobileInbox);
  const setPhoneSyncOpen = useEditorStore((s) => s.setPhoneSyncOpen);
  const openQuickItemStudioFromInbox = useEditorStore((s) => s.openQuickItemStudioFromInbox);
  const loadMobileBlueprintToActiveFloor = useEditorStore((s) => s.loadMobileBlueprintToActiveFloor);
  const dismissMobileInboxItem = useEditorStore((s) => s.dismissMobileInboxItem);

  const [info, setInfo] = useState<CompanionInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [customHost, setCustomHost] = useState(() =>
    typeof window !== 'undefined' ? (window.localStorage.getItem('house-plan.mobile-host') ?? '') : '',
  );

  useEffect(() => {
    if (!open) return;
    void apiClient.getCompanionInfo().then(setInfo).catch(() => {});
  }, [open]);

  if (!open) return null;

  const livePort =
    typeof window !== 'undefined' && window.location.port ? window.location.port : '5175';
  const cleanedHost = customHost
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '');

  let targetUrl =
    info?.recommendedUrl ??
    (typeof window !== 'undefined' ? `${window.location.origin}/mobile` : 'http://127.0.0.1:5175/mobile');
  if (cleanedHost) {
    targetUrl = `http://${cleanedHost}:${livePort}/mobile`;
  } else if (info?.recommendedUrl && typeof window !== 'undefined' && window.location.port) {
    try {
      const parsed = new URL(info.recommendedUrl);
      parsed.port = window.location.port;
      targetUrl = parsed.toString();
    } catch {
      // Keep original recommendedUrl if parsing fails
    }
  }

  const handleCustomHostChange = (val: string) => {
    setCustomHost(val);
    if (typeof window !== 'undefined') {
      if (val.trim()) {
        window.localStorage.setItem('house-plan.mobile-host', val.trim());
      } else {
        window.localStorage.removeItem('house-plan.mobile-host');
      }
    }
  };

  const activeItems = mobileInbox.filter((m) => m.status !== 'dismissed');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/30 p-4 backdrop-blur-[1.5px]"
      onClick={() => setPhoneSyncOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Phone Sync"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF]"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        <div className="flex items-center justify-between border-b border-[#E5E2DC] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] text-[#18181B]">
              <Smartphone className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#18181B]">
                Android &amp; Mobile Companion
              </h2>
              <p className="text-[11.5px] text-[#57534E]">
                Scan QR on the same Wi-Fi to snap furniture photos or floor-plan sketches directly into House Plan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPhoneSyncOpen(false)}
            aria-label="Close Phone Sync"
            className="rounded-md p-1 text-[#57534E] hover:bg-[#F7F6F3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-12">
          {/* Left: Scannable QR & URL */}
          <div className="flex flex-col items-center rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/65 p-4 text-center md:col-span-5">
            <QrCodeSvg value={targetUrl} size={156} />
            <div className="mt-3 w-full">
              <div className="text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                Local Wi-Fi URL
              </div>
              <div className="mt-1 flex items-center gap-1 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2 py-1">
                <span className="font-mono-num min-w-0 flex-1 truncate text-[11px] text-[#18181B]">
                  {targetUrl}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(targetUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  title="Copy URL"
                  className="rounded p-1 text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[#1E7F5C]" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <div className="mt-2.5 w-full text-left">
              <label className="block text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                Phone Wi-Fi IP (Optional Override)
              </label>
              <input
                type="text"
                value={customHost}
                onChange={(e) => handleCustomHostChange(e.target.value)}
                placeholder="e.g. 192.168.1.42 (Windows ipconfig)"
                className="font-mono-num mt-1 w-full rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1 text-[11px] text-[#18181B] placeholder:text-[#8C877E]"
              />
            </div>

            <a
              href="/mobile"
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1C1917] py-2 text-[12px] font-medium text-white hover:bg-[#2F2A27]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Mobile View on This PC
            </a>

            {info?.isWsl && !info.isLanExposed && !cleanedHost && (
              <div className="mt-2.5 space-y-1 rounded-lg border border-[#B45309]/30 bg-[#FFFBEB] p-2.5 text-left text-[10.5px] leading-snug text-[#B45309]">
                <div className="font-semibold">WSL2 Wi-Fi Note</div>
                <p>
                  WSL2 uses an internal NAT IP (<code>{info.wslDetectedNatIp ?? '172.x'}</code>) that Android on Wi-Fi cannot reach directly. Either enable WSL mirrored networking or run in PowerShell (Admin):
                </p>
                <code className="block overflow-x-auto rounded bg-[#FFFFFF]/80 px-1.5 py-1 text-[10px] text-[#18181B]">
                  netsh interface portproxy add v4tov4 listenport={livePort} listenaddress=0.0.0.0 connectport={livePort} connectaddress={info.wslDetectedNatIp ?? '172.x.x.x'}
                </code>
                <p>
                  Allow TCP port <code>{livePort}</code> in Windows Firewall, then enter your Windows Wi-Fi IPv4 address above to update the QR code.
                </p>
              </div>
            )}

            {info && !info.isWsl && !info.isLanExposed && !cleanedHost && (
              <p className="mt-2.5 rounded-lg border border-[#B45309]/30 bg-[#FFFBEB] p-2 text-left text-[10.5px] leading-snug text-[#B45309]">
                No LAN Wi-Fi IP detected. Enter your PC&apos;s Wi-Fi IPv4 address above to generate a scannable QR code for Android.
              </p>
            )}
          </div>

          {/* Right: Live Phone Inbox */}
          <div className="flex flex-col space-y-2.5 md:col-span-7">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                Incoming Phone Uploads
              </span>
              <span className="font-mono-num text-[11px] text-[#8C877E]">
                {activeItems.length} total
              </span>
            </div>

            {activeItems.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#D4D0C7] bg-[#F7F6F3]/40 p-6 text-center">
                <ImagePlus className="mb-2 h-6 w-6 text-[#8C877E]" />
                <div className="text-[12.5px] font-semibold text-[#18181B]">
                  No phone uploads yet
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[#57534E]">
                  Snap a showroom sofa or floor plan sketch in the mobile view—it syncs here automatically.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {activeItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start gap-2.5 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] p-2.5"
                  >
                    <img
                      src={item.photoUrl}
                      alt={item.label}
                      className="h-14 w-14 shrink-0 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[12.5px] font-semibold text-[#18181B]">
                          {item.label}
                        </span>
                        <span className="rounded bg-[#EFECE6] px-1.5 py-0.2 text-[10px] font-medium text-[#57534E]">
                          {item.kind === 'blueprint_sketch'
                            ? 'Sketch'
                            : item.kind === 'material_photo'
                              ? 'Material'
                              : 'Furniture'}
                        </span>
                      </div>
                      <div className="font-mono-num mt-0.5 text-[11px] text-[#57534E]">
                        {item.proposal
                          ? `${formatLength(item.proposal.widthMm, 'cm')} × ${formatLength(item.proposal.depthMm, 'cm')} × ${formatLength(item.proposal.heightMm, 'cm')}`
                          : item.originalFileName}
                        {item.priceCents !== undefined
                          ? ` · ${formatPriceCents(item.priceCents, item.currency)}`
                          : ''}
                      </div>
                      <div className="mt-2 flex items-center gap-1.5">
                        {item.kind === 'blueprint_sketch' ? (
                          <button
                            type="button"
                            onClick={() => void loadMobileBlueprintToActiveFloor(item)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#1E7F5C] px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90"
                          >
                            <Layers className="h-3 w-3" /> Load as Blueprint
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openQuickItemStudioFromInbox(item)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#1C1917] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#2F2A27]"
                          >
                            <Sparkles className="h-3 w-3" /> Import into Studio
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void dismissMobileInboxItem(item.id)}
                          title="Dismiss"
                          className="rounded p-1 text-[#8C877E] hover:bg-[#F7F6F3] hover:text-[#C83232]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
