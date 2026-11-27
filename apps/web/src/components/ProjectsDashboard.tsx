import { useEffect, useMemo, useState } from 'react';
import {
  FileUp,
  Grid2x2,
  Layers,
  Plus,
  Ruler,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatArea, type Project, type ProjectSummary } from '@house-plan/shared';
import { apiClient } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import { NewProjectModal, type NewProjectInitialTab } from './NewProjectModal';

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function MaquetteThumbnail({ index }: { index: number }) {
  const variant = index % 3;
  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[#E5E2DC] bg-gradient-to-b from-[#FAF9F6] to-[#F1EFE9]">
      {/* Subtle architectural isometric maquette SVG */}
      <svg viewBox="0 0 320 200" className="h-full w-full">
        <defs>
          <pattern id={`grid-${index}`} width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#E7E3DA" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect width="320" height="200" fill={`url(#grid-${index})`} />
        {variant === 0 ? (
          <g transform="translate(160, 108)">
            {/* Two-story sunlit maquette */}
            <polygon points="-85,12 10,-32 90,6 -5,52" fill="#EAE6DC" stroke="#CFCAC0" strokeWidth="1" />
            <polygon points="-75,-2 10,-42 75,-12 -10,28" fill="#FCFBF9" stroke="#C7A27C" strokeWidth="1.2" />
            <polygon points="-75,-2 -75,-34 10,-74 10,-42" fill="#F4F1EC" stroke="#B6B0A4" strokeWidth="1" />
            <polygon points="10,-42 10,-74 75,-44 75,-12" fill="#FFFFFF" stroke="#B6B0A4" strokeWidth="1" />
            <polygon points="-75,-34 10,-74 75,-44 -10,-4" fill="#FDFCF9" stroke="#D4D0C7" strokeWidth="1.2" />
            {/* Oak stair/door accent */}
            <polygon points="-24,14 -8,6 -8,-12 -24,-4" fill="#C7A27C" opacity="0.85" />
            <polygon points="30,-10 52,-20 52,-32 30,-22" fill="#BFD7EA" opacity="0.75" />
          </g>
        ) : variant === 1 ? (
          <g transform="translate(160, 106)">
            {/* Blueprint / L-plan layout */}
            <polygon points="-78,18 0,-22 72,14 26,38 -12,18 -40,32" fill="#FFFFFF" stroke="#2F5FD0" strokeWidth="1.2" />
            <line x1="-18" y1="-12" x2="12" y2="3" stroke="#C7A27C" strokeWidth="3" />
            <line x1="-42" y1="6" x2="2" y2="28" stroke="#D4D0C7" strokeWidth="1" strokeDasharray="3 3" />
            <rect x="6" y="-8" width="14" height="8" rx="1" fill="#E3ECFC" stroke="#2F5FD0" strokeWidth="0.7" />
          </g>
        ) : (
          <g transform="translate(160, 105)">
            {/* Single-story pavilion */}
            <polygon points="-80,14 8,-28 82,8 -6,50" fill="#EAE6DC" stroke="#CFCAC0" strokeWidth="1" />
            <polygon points="-68,-4 8,-40 68,-10 -8,26" fill="#FFFFFF" stroke="#B6B0A4" strokeWidth="1" />
            <polygon points="-68,-4 -68,-26 8,-62 8,-40" fill="#F4F1EC" stroke="#B6B0A4" strokeWidth="1" />
            <polygon points="8,-40 8,-62 68,-32 68,-10" fill="#FCFBF9" stroke="#B6B0A4" strokeWidth="1" />
            <polygon points="22,-16 48,-29 48,-39 22,-26" fill="#C7A27C" opacity="0.7" />
          </g>
        )}
      </svg>
    </div>
  );
}

export function ProjectsDashboard() {
  const openLoadedProject = useEditorStore((s) => s.openLoadedProject);
  const pushToast = useEditorStore((s) => s.pushToast);

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<NewProjectInitialTab>('dimensions');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void apiClient
      .listProjects()
      .then((list) => {
        if (active) setProjects(list);
      })
      .catch((err) => {
        if (active) {
          pushToast('error', err instanceof Error ? err.message : 'Could not fetch projects.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pushToast]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q),
    );
  }, [projects, search]);

  const handleOpenProject = async (id: string) => {
    setOpeningId(id);
    try {
      const proj = await apiClient.getProject(id);
      openLoadedProject(proj);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to open project.');
    } finally {
      setOpeningId(null);
    }
  };

  const handleLoadDemo = async () => {
    setOpeningId('demo');
    try {
      const demo: Project = await apiClient.createDemoProject();
      openLoadedProject(demo);
      pushToast('success', 'Loaded Demo — Two-Story Residence.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not load demo residence.');
    } finally {
      setOpeningId(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      setConfirmDeleteId(null);
      pushToast('info', 'Project deleted.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to delete project.');
    }
  };

  const openNewWithTab = (tab: NewProjectInitialTab) => {
    setModalTab(tab);
    setModalOpen(true);
  };

  return (
    <div className="min-h-screen w-full bg-[#F7F6F3] text-[#18181B]">
      {/* Docked top nav matching Mockup 01 */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#E5E2DC] bg-[#FFFFFF] px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2DC] bg-[#F7F6F3]">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="2.2" y="2.2" width="11.6" height="11.6" stroke="#18181B" strokeWidth="1.4" />
              <path d="M2.2 8.2H9.2V13.8" stroke="#18181B" strokeWidth="1.4" />
              <path d="M9.2 2.2V5.4" stroke="#C7A27C" strokeWidth="1.6" />
            </svg>
          </div>
          <span className="text-[15px] font-semibold tracking-[-0.02em] text-[#18181B]">
            House Plan
          </span>
          <span className="hidden rounded-full border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-0.5 text-[11px] font-medium text-[#57534E] sm:inline-block">
            3D Architectural Studio
          </span>
        </div>

        <div className="relative mx-4 hidden w-full max-w-md sm:block">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8C877E]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects…"
            className="w-full rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] py-1.5 pr-3 pl-8 text-[13px] text-[#18181B] placeholder:text-[#8C877E] focus:border-[#2F5FD0] focus:bg-[#FFFFFF]"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleLoadDemo}
            disabled={openingId !== null}
            className="hidden items-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3 py-1.5 text-[12.5px] font-medium text-[#57534E] transition-colors hover:bg-[#F7F6F3] hover:text-[#18181B] md:inline-flex"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#C7A27C]" />
            Load Demo
          </button>
          <button
            type="button"
            onClick={() => openNewWithTab('dimensions')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1917] px-3.5 py-1.5 text-[13px] font-medium text-white shadow-xs transition-colors hover:bg-[#2F2A26]"
          >
            <Plus className="h-4 w-4" />
            New Project
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        {/* Quick-Start Strip */}
        <section className="mb-8">
          <h2 className="mb-3 text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
            Quick Start
          </h2>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => openNewWithTab('blueprint')}
              className="group flex items-start gap-3.5 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] p-4 text-left transition-all hover:border-[#D4D0C7] hover:shadow-xs"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EFECE6] text-[#18181B] group-hover:bg-[#E5E2DC]">
                <FileUp className="h-4 w-4" />
              </div>
              <div>
                <div className="text-[13.5px] font-semibold text-[#18181B]">
                  Import Floor Plan (PNG / PDF)
                </div>
                <p className="mt-0.5 text-[12px] leading-relaxed text-[#57534E]">
                  Convert PDF page 1 or drop a scan and calibrate with 2 clicks.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openNewWithTab('dimensions')}
              className="group flex items-start gap-3.5 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] p-4 text-left transition-all hover:border-[#D4D0C7] hover:shadow-xs"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EFECE6] text-[#18181B] group-hover:bg-[#E5E2DC]">
                <Ruler className="h-4 w-4" />
              </div>
              <div>
                <div className="text-[13.5px] font-semibold text-[#18181B]">
                  Start from Room Dimensions
                </div>
                <p className="mt-0.5 text-[12px] leading-relaxed text-[#57534E]">
                  Enter outer footprint width × depth and ceiling height cleanly.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openNewWithTab('blank')}
              className="group flex items-start gap-3.5 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] p-4 text-left transition-all hover:border-[#D4D0C7] hover:shadow-xs"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EFECE6] text-[#18181B] group-hover:bg-[#E5E2DC]">
                <Grid2x2 className="h-4 w-4" />
              </div>
              <div>
                <div className="text-[13.5px] font-semibold text-[#18181B]">Blank 3D Grid</div>
                <p className="mt-0.5 text-[12px] leading-relaxed text-[#57534E]">
                  Open a clean millimeter drafting plane and draw freehand walls.
                </p>
              </div>
            </button>
          </div>
        </section>

        {/* Projects Gallery */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
              Projects ({filtered.length})
            </h2>
            <button
              type="button"
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#57534E] hover:text-[#18181B] md:hidden"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#C7A27C]" />
              Load Demo
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((k) => (
                <div
                  key={k}
                  className="h-64 animate-pulse rounded-xl border border-[#E5E2DC] bg-[#FFFFFF]"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D4D0C7] bg-[#FFFFFF] px-6 py-16 text-center">
              <Layers className="mb-3 h-8 w-8 text-[#8C877E]" />
              <div className="text-[15px] font-semibold text-[#18181B]">
                {projects.length === 0 ? 'No projects saved yet' : 'No matching projects'}
              </div>
              <p className="mt-1 max-w-sm text-[13px] text-[#57534E]">
                {projects.length === 0
                  ? 'Create a new floorplan from dimensions, upload a blueprint, or explore the two-story demo residence.'
                  : 'Try clearing your search filter or create a new project.'}
              </p>
              <div className="mt-5 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleLoadDemo}
                  className="rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3.5 py-2 text-[13px] font-medium text-[#18181B] hover:bg-[#F7F6F3]"
                >
                  Load Two-Story Demo
                </button>
                <button
                  type="button"
                  onClick={() => openNewWithTab('dimensions')}
                  className="rounded-lg bg-[#1C1917] px-3.5 py-2 text-[13px] font-medium text-white hover:bg-[#2F2A26]"
                >
                  + New Project
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((proj, idx) => (
                <div
                  key={proj.id}
                  className="group flex flex-col overflow-hidden rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] transition-all hover:border-[#D4D0C7] hover:shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() => void handleOpenProject(proj.id)}
                    disabled={openingId === proj.id}
                    className="block w-full text-left"
                  >
                    <MaquetteThumbnail index={idx} />
                  </button>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void handleOpenProject(proj.id)}
                          className="text-left text-[14.5px] font-semibold tracking-[-0.01em] text-[#18181B] hover:text-[#2F5FD0]"
                        >
                          {proj.name}
                        </button>
                        <span className="shrink-0 rounded bg-[#F7F6F3] px-1.5 py-0.5 text-[10.5px] font-medium text-[#57534E] uppercase">
                          {proj.unitSystem === 'imperial' ? 'ft·in' : proj.unitSystem}
                        </span>
                      </div>
                      {proj.description && (
                        <p className="mt-1 line-clamp-2 text-[12px] text-[#57534E]">
                          {proj.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-[#E5E2DC] pt-3">
                      <span className="font-mono-num text-[11.5px] text-[#57534E]">
                        {proj.floorCount} {proj.floorCount === 1 ? 'Floor' : 'Floors'} ·{' '}
                        {formatArea(proj.totalAreaMm2, proj.unitSystem)} ·{' '}
                        <span className="text-[#8C877E]">{formatRelativeTime(proj.updatedAt)}</span>
                      </span>

                      <div className="flex items-center gap-1.5">
                        {confirmDeleteId === proj.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDelete(proj.id)}
                              className="rounded px-2 py-0.5 text-[11px] font-medium bg-[#C83232] text-white hover:opacity-90"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded px-1.5 py-0.5 text-[11px] text-[#57534E] hover:bg-[#F7F6F3]"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              aria-label={`Delete ${proj.name}`}
                              onClick={() => setConfirmDeleteId(proj.id)}
                              className="rounded p-1 text-[#8C877E] opacity-70 transition-colors hover:bg-[#EFECE6] hover:text-[#C83232] group-hover:opacity-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOpenProject(proj.id)}
                              className="rounded-md bg-[#EFECE6] px-2.5 py-1 text-[12px] font-medium text-[#18181B] transition-colors hover:bg-[#1C1917] hover:text-white"
                            >
                              {openingId === proj.id ? 'Opening…' : 'Open'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {modalOpen && (
        <NewProjectModal
          initialTab={modalTab}
          onClose={() => setModalOpen(false)}
          onCreated={(proj, opts) => {
            setModalOpen(false);
            openLoadedProject(proj, opts);
          }}
        />
      )}
    </div>
  );
}
