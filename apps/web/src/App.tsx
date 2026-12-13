import { useEffect } from 'react';
import { Eye } from 'lucide-react';
import { useEditorStore } from './store/useEditorStore';
import { StudioCanvas } from './scene/components/StudioCanvas';
import { ProjectsDashboard } from './components/ProjectsDashboard';
import { TopToolbar } from './components/TopToolbar';
import { LeftSidebar } from './components/LeftSidebar';
import { RightInspector } from './components/RightInspector';
import { LightingStudyPanel, WalkthroughHud } from './components/LightingStudyPanel';
import { BomDrawer } from './components/BomDrawer';
import { CreateCatalogItemModal } from './components/CreateCatalogItemModal';
import { EnhanceCatalogItemModal } from './components/EnhanceCatalogItemModal';
import { CustomMaterialModal } from './components/CustomMaterialModal';
import { CalibrationModal } from './components/CalibrationModal';
import { BottomHintBar } from './components/BottomHintBar';
import { EmptyCanvasOverlay } from './components/EmptyCanvasOverlay';
import { CommandPalette } from './components/CommandPalette';
import { MobileCompanionApp } from './components/MobileCompanionApp';
import { SaveConflictBanner } from './components/SaveConflictBanner';
import { SharedTourViewer } from './components/SharedTourViewer';
import { PhoneSyncModal } from './components/PhoneSyncModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { ToastStack } from './components/ToastStack';
import { ApplyPlannedChangesModal } from './components/ApplyPlannedChangesModal';

function StudioWorkspace() {
  const zenMode = useEditorStore((s) => s.zenMode);
  const toggleZenMode = useEditorStore((s) => s.toggleZenMode);
  const assetJobs = useEditorStore((s) => s.assetJobs);
  const phoneSyncOpen = useEditorStore((s) => s.phoneSyncOpen);
  const pollAssetJobs = useEditorStore((s) => s.pollAssetJobs);
  const loadAiStatus = useEditorStore((s) => s.loadAiStatus);
  const loadMobileInbox = useEditorStore((s) => s.loadMobileInbox);
  const loadCatalog = useEditorStore((s) => s.loadCatalog);
  const loadMaterials = useEditorStore((s) => s.loadMaterials);

  useEffect(() => {
    void loadAiStatus();
    void pollAssetJobs();
    void loadMobileInbox();
  }, [loadAiStatus, pollAssetJobs, loadMobileInbox]);

  // Auto-sync catalog, materials & mobile inbox whenever user returns to desktop tab
  useEffect(() => {
    const onFocus = () => {
      void loadCatalog();
      void loadMaterials();
      void loadMobileInbox();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadCatalog, loadMaterials, loadMobileInbox]);

  const hasActiveJobs = assetJobs.some(
    (j) => j.status === 'queued' || j.status === 'cleaning' || j.status === 'generating_3d' || j.status === 'optimizing',
  );

  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = window.setInterval(() => {
      void pollAssetJobs();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveJobs, pollAssetJobs]);

  useEffect(() => {
    if (!phoneSyncOpen) return;
    const timer = window.setInterval(() => {
      void loadMobileInbox();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [phoneSyncOpen, loadMobileInbox]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      const inInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;

      const store = useEditorStore.getState();

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        store.setCommandPaletteOpen(!store.commandPaletteOpen);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (inInput) return;
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }

      if (inInput) return;

      if (e.key === 'Tab') {
        e.preventDefault();
        store.toggleZenMode();
        return;
      }

      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault();
        store.setShortcutsOpen(!store.shortcutsOpen);
        return;
      }

      if (e.key === 'Escape') {
        if (store.pendingOwnershipCommitItemId) {
          store.cancelOwnershipCommit();
        } else if (store.editingPlannedMove) {
          store.cancelEditingPlannedMove();
        } else if (store.plannedChangePickMode) {
          store.cancelPickingPlannedChange();
        } else if (store.plannedChangePreviewItemId) {
          store.setPlannedChangePreview(null);
        } else if (store.commandPaletteOpen) {
          store.setCommandPaletteOpen(false);
        } else if (store.shortcutsOpen) {
          store.setShortcutsOpen(false);
        } else if (store.customMaterialModalOpen) {
          store.setCustomMaterialModalOpen(false);
        } else if (store.phoneSyncOpen) {
          store.setPhoneSyncOpen(false);
        } else if (store.createCatalogModalOpen) {
          store.closeCreateCatalogModal();
        } else if (store.placingWalkPin) {
          store.setPlacingWalkPin(null);
        } else if (store.cameraMode === 'walk') {
          store.setCameraMode('orbit');
        } else if (store.activePaintMaterialId) {
          store.setActivePaintMaterialId(null);
        } else if (store.mepPlacementKind) {
          store.setMepPlacementKind(null);
        } else if (store.placingCatalogItemId) {
          store.cancelPlacingCatalogItem();
        } else if (store.activeTool === 'measure' && store.measureStart) {
          store.clearMeasure();
        } else if (store.calibration.active || store.calibrationModalOpen) {
          store.cancelCalibration();
        } else if (store.wallChainStart) {
          store.setWallChainStart(null);
        } else if (store.activeTool !== 'select') {
          store.setTool('select');
        } else if (store.selection) {
          store.setSelection(null);
        } else if (store.bomDrawerOpen) {
          store.setBomDrawerOpen(false);
        } else if (store.zenMode) {
          store.setZenMode(false);
        }
        return;
      }

      // Type-while-drawing numeric entry when placing chained walls
      if (store.activeTool === 'wall' && store.wallChainStart) {
        if (e.key === 'Backspace') {
          e.preventDefault();
          store.backspaceTypedLength();
          return;
        }
        if (/^[0-9.'"cmfi\s]$/i.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
          // Only capture unit letters 'c', 'm', 'f', 'i' once at least one digit has been typed
          const isLetter = /^[a-z]$/i.test(e.key);
          if (!isLetter || store.typedLengthBuffer.length > 0) {
            e.preventDefault();
            store.appendTypedDigit(e.key);
            return;
          }
        }
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (store.selection) {
          e.preventDefault();
          store.deleteSelected();
        }
        return;
      }

      // Arrow-key nudging for selected furniture/column/soffit/light/MEP (not in walkthrough mode)
      if (
        store.cameraMode !== 'walk' &&
        (store.editingPlannedMove ||
          (store.selection &&
            ['item', 'column', 'soffit', 'light', 'mep'].includes(store.selection.kind))) &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        const stepMm = e.shiftKey ? 10 : store.display.gridSnapEnabled ? store.display.gridStepMm : 50;
        const dx = e.key === 'ArrowRight' ? stepMm : e.key === 'ArrowLeft' ? -stepMm : 0;
        const dz = e.key === 'ArrowDown' ? stepMm : e.key === 'ArrowUp' ? -stepMm : 0;
        store.nudgeSelectedItem(dx, dz);
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      switch (e.key.toLowerCase()) {
        case 'v':
          store.setTool('select');
          break;
        case 'h':
          store.setTool('view');
          break;
        case 'w':
          store.setTool('wall');
          break;
        case 'r':
          if (store.editingPlannedMove) {
            store.updateEditingPlannedMove({
              rotationDeg: store.editingPlannedMove.rotationDeg + 90,
            });
          } else if (store.placingCatalogItemId) {
            store.rotatePlacingItem(90);
          } else if (store.selection?.kind === 'item') {
            store.rotatePlacedItem(store.selection.id, 90);
          } else {
            store.setTool('room');
          }
          break;
        case 'm':
          store.setTool('measure');
          break;
        case 'd':
          store.setTool('door');
          break;
        case 'n':
          store.setTool('window');
          break;
        case 's':
          store.setTool('stair');
          break;
        case 'c':
          store.setTool('cutout');
          break;
        case '1':
          store.setCameraMode('orbit');
          break;
        case '2':
          store.setCameraMode('top');
          break;
        case '3':
          store.setCameraMode('walk');
          break;
        case 'f':
          store.triggerFitCamera();
          break;
        case 'e': {
          const order = ['auto', 'on', 'off'] as const;
          const cur = order.indexOf(store.display.ceilingVisibility);
          const next = order[(cur + 1) % order.length]!;
          store.setDisplayOption('ceilingVisibility', next);
          store.pushToast('info', `Ceilings: ${next === 'auto' ? 'Auto (Walk mode)' : next === 'on' ? 'On' : 'Off'}`);
          break;
        }
        case 'p': {
          const presets: Array<number | null> = [null, 2000, 1200];
          const cur = presets.indexOf(store.display.sectionHeightMm);
          const next = presets[(cur + 1) % presets.length] ?? null;
          store.setDisplayOption('sectionHeightMm', next);
          store.pushToast('info', next === null ? 'Section: Full' : `Section cut at ${next / 10} cm`);
          break;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F7F6F3] text-[#18181B]">
      {!zenMode && <TopToolbar />}

      <div className="relative flex flex-1 overflow-hidden">
        {!zenMode && <LeftSidebar />}

        <main className="relative min-w-0 flex-1 overflow-hidden">
          <StudioCanvas />
          <EmptyCanvasOverlay />
          <CalibrationModal />
          <WalkthroughHud />
          {!zenMode && <BottomHintBar />}

          {zenMode && (
            <button
              type="button"
              onClick={toggleZenMode}
              className="absolute top-3 right-3 z-30 inline-flex items-center gap-1.5 rounded-full border border-[#E5E2DC] bg-[#FFFFFF]/92 px-3 py-1.5 text-[12px] font-medium text-[#18181B] shadow-xs hover:bg-[#FFFFFF]"
            >
              <Eye className="h-3.5 w-3.5" />
              Exit Zen (Tab)
            </button>
          )}
        </main>

        {!zenMode && <RightInspector />}
        {!zenMode && <LightingStudyPanel />}
        {!zenMode && <BomDrawer />}
      </div>

      <CommandPalette />
      <ShortcutsModal />
      <CreateCatalogItemModal />
      <EnhanceCatalogItemModal />
      <CustomMaterialModal />
      <PhoneSyncModal />
    </div>
  );
}

function DesktopStudioApp() {
  const project = useEditorStore((s) => s.project);

  // Sync ?project=<id> in URL smoothly for refresh persistence!
  const loadProject = useEditorStore((s) => s.loadProject);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const projectId = params.get('project');
    if (projectId && !useEditorStore.getState().project) {
      void loadProject(projectId).catch(() => {
        window.history.replaceState(null, '', window.location.pathname);
      });
    }
  }, [loadProject]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (project) {
      if (url.searchParams.get('project') !== project.id) {
        url.searchParams.set('project', project.id);
        window.history.replaceState(null, '', url.toString());
      }
    } else if (url.searchParams.has('project')) {
      url.searchParams.delete('project');
      window.history.replaceState(null, '', url.toString());
    }
  }, [project]);

  return (
    <>
      {project ? <StudioWorkspace /> : <ProjectsDashboard />}
      <ApplyPlannedChangesModal />
      <SaveConflictBanner />
      <ToastStack />
    </>
  );
}

export function App() {
  const shareMatch =
    typeof window !== 'undefined'
      ? window.location.pathname.match(/^\/share\/([^/]+)\/?$/)
      : null;

  if (shareMatch && shareMatch[1]) {
    return (
      <>
        <SharedTourViewer token={decodeURIComponent(shareMatch[1])} />
        <ToastStack />
      </>
    );
  }

  const forceDesktop =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('desktop') === '1';
  const isStandaloneMobile =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(display-mode: standalone)').matches &&
    window.innerWidth < 900;
  const isPhoneBrowser =
    typeof window !== 'undefined' &&
    window.innerWidth < 768 &&
    (window.matchMedia?.('(pointer: coarse)').matches ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(window.navigator.userAgent));
  const isMobileRoute =
    typeof window !== 'undefined' &&
    !forceDesktop &&
    (window.location.pathname.startsWith('/mobile') || isStandaloneMobile || isPhoneBrowser);

  if (isMobileRoute) {
    return (
      <>
        <MobileCompanionApp />
        <ApplyPlannedChangesModal />
        <SaveConflictBanner />
        <ToastStack />
      </>
    );
  }

  return <DesktopStudioApp />;
}

export default App;
