import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Link2, Loader2, Share2, Trash2, X } from 'lucide-react';
import type { ShareLink } from '@house-plan/shared';
import { apiClient } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';

interface ShareProjectModalProps {
  projectId: string;
  projectName: string;
  onClose: () => void;
}

export function ShareProjectModal({ projectId, projectName, onClose }: ShareProjectModalProps) {
  const pushToast = useEditorStore((s) => s.pushToast);

  const [links, setLinks] = useState<ShareLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [label, setLabel] = useState('Family & Friends');
  const [showPrices, setShowPrices] = useState(false);
  const [allowVariantSwitch, setAllowVariantSwitch] = useState(true);
  const [expiresInDays, setExpiresInDays] = useState<number | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const loadLinks = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiClient.listShareLinks(projectId);
      setLinks(list);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to load share links.');
    } finally {
      setLoading(false);
    }
  }, [projectId, pushToast]);

  useEffect(() => {
    void loadLinks();
  }, [loadLinks]);

  const buildShareUrl = (token: string) => `${window.location.origin}/share/${token}`;

  const copyLink = async (token: string) => {
    const url = buildShareUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      pushToast('success', 'Share link copied to clipboard.');
      window.setTimeout(() => setCopiedToken((cur) => (cur === token ? null : cur)), 2000);
    } catch {
      pushToast('info', url);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    setCreating(true);
    try {
      const created = await apiClient.createShareLink(projectId, {
        label: label.trim(),
        showPrices,
        allowVariantSwitch,
        expiresInDays,
      });
      setLinks((prev) => [created, ...prev]);
      await copyLink(created.token);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not create share link.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (token: string) => {
    try {
      await apiClient.revokeShareLink(projectId, token);
      setLinks((prev) => prev.filter((l) => l.token !== token));
      pushToast('info', 'Share link revoked.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not revoke share link.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E2DC] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EDF2FA] text-[#2F5FD0]">
              <Share2 className="h-4 w-4" />
            </div>
            <div>
              <h2 id="share-modal-title" className="text-[14px] font-semibold text-[#18181B]">
                Share View-Only Tour
              </h2>
              <p className="text-[11.5px] text-[#57534E]">{projectName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="rounded-lg p-1.5 text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
          {/* Create New Named Link */}
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="space-y-3 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3] p-3.5"
          >
            <div className="space-y-1">
              <label
                htmlFor="share-link-label"
                className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]"
              >
                Link Name
              </label>
              <input
                id="share-link-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Family, Contractor, Architect…"
                maxLength={80}
                className="w-full rounded-lg border border-[#D4D0C7] bg-white px-3 py-1.5 text-[12.5px] text-[#18181B] focus:border-[#2F5FD0] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-2 text-[12px] text-[#18181B]">
                <input
                  type="checkbox"
                  checked={showPrices}
                  onChange={(e) => setShowPrices(e.target.checked)}
                  className="accent-[#2F5FD0]"
                />
                <span>Show prices &amp; links</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-2 text-[12px] text-[#18181B]">
                <input
                  type="checkbox"
                  checked={allowVariantSwitch}
                  onChange={(e) => setAllowVariantSwitch(e.target.checked)}
                  className="accent-[#2F5FD0]"
                />
                <span>Switch variants</span>
              </label>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11.5px] text-[#57534E]">
                <span>Expires:</span>
                {(
                  [
                    { label: 'Never', value: null },
                    { label: '7 days', value: 7 },
                    { label: '30 days', value: 30 },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setExpiresInDays(opt.value)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                      expiresInDays === opt.value
                        ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                        : 'border-[#E5E2DC] bg-white text-[#57534E]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={creating || !label.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F5FD0] px-3 py-1.5 text-[12px] font-semibold text-white shadow-xs hover:bg-[#264FB3] disabled:opacity-50"
              >
                {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                Create &amp; Copy
              </button>
            </div>
          </form>

          {/* Active Share Links */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
              Active Share Links ({links.length})
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-6 text-[12px] text-[#8C877E]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading links…
              </div>
            ) : links.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D4D0C7] p-5 text-center text-[12px] text-[#8C877E]">
                No active share links yet. Create one above to let others tour this plan in read-only 3D.
              </div>
            ) : (
              <div className="space-y-2">
                {links.map((link) => {
                  const isExpired =
                    link.expiresAt !== null && Date.parse(link.expiresAt) <= Date.now();
                  return (
                    <div
                      key={link.token}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E2DC] bg-white p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[12.5px] font-semibold text-[#18181B]">
                            {link.label}
                          </span>
                          {isExpired && (
                            <span className="rounded bg-[#FEE2E2] px-1.5 py-0.5 text-[10px] font-semibold text-[#B91C1C]">
                              Expired
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-[#8C877E]">
                          <span>{link.showPrices ? 'Prices visible' : 'Prices hidden'}</span>
                          <span>·</span>
                          <span>{link.allowVariantSwitch ? 'All variants' : 'Single variant'}</span>
                          <span>·</span>
                          <span>
                            {link.expiresAt
                              ? `Expires ${new Date(link.expiresAt).toLocaleDateString()}`
                              : 'Never expires'}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void copyLink(link.token)}
                          title="Copy link"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[11px] font-semibold text-[#18181B] hover:border-[#2F5FD0]"
                        >
                          {copiedToken === link.token ? (
                            <>
                              <Check className="h-3 w-3 text-[#1E7F5C]" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" /> Copy
                            </>
                          )}
                        </button>
                        <a
                          href={buildShareUrl(link.token)}
                          target="_blank"
                          rel="noreferrer"
                          title="Open shared tour in new tab"
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5E2DC] bg-white text-[#57534E] hover:text-[#2F5FD0]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleRevoke(link.token)}
                          title="Revoke link"
                          aria-label={`Revoke ${link.label}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5E2DC] bg-white text-[#57534E] hover:border-[#B91C1C]/40 hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
