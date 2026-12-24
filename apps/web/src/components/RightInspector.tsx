import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FlipHorizontal,
  FlipVertical,
  Focus,
  Loader2,
  Lock,
  MapPinOff,
  RotateCw,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  DEFAULT_DOOR_FRAME_THICKNESS_MM,
  DEFAULT_WINDOW_FRAME_THICKNESS_MM,
  computeOpeningWallSegment,
  computeStairMetrics,
  computeVariantBom,
  detectRooms,
  effectiveOpenAmount,
  evaluateMepWetClearance,
  formatArea,
  formatLength,
  formatPriceCents,
  getActiveVariant,
  getFloorPlacedItems,
  getPlacedItemOwnership,
  itemHasMotion,
  wallAngleDeg,
  wallLengthMm,
  type WallKind,
} from '@house-plan/shared';
import { useEditorStore } from '../store/useEditorStore';
import { apiClient } from '../api/client';
import { LengthInput } from './LengthInput';
import { PlannedChangesSection } from './PlannedChangesSection';

export function RightInspector() {
  const project = useEditorStore((s) => s.project);
  const selection = useEditorStore((s) => s.selection);
  const focusedRoomId = useEditorStore((s) => s.focusedRoomId);
  const setFocusedRoomId = useEditorStore((s) => s.setFocusedRoomId);

  const setSelection = useEditorStore((s) => s.setSelection);
  const updateWall = useEditorStore((s) => s.updateWall);
  const addWallFinishZone = useEditorStore((s) => s.addWallFinishZone);
  const updateWallFinishZone = useEditorStore((s) => s.updateWallFinishZone);
  const deleteWallFinishZone = useEditorStore((s) => s.deleteWallFinishZone);
  const deleteWall = useEditorStore((s) => s.deleteWall);
  const updateOpening = useEditorStore((s) => s.updateOpening);
  const deleteOpening = useEditorStore((s) => s.deleteOpening);
  const updateStair = useEditorStore((s) => s.updateStair);
  const deleteStair = useEditorStore((s) => s.deleteStair);
  const updateSlabCutout = useEditorStore((s) => s.updateSlabCutout);
  const deleteSlabCutout = useEditorStore((s) => s.deleteSlabCutout);
  const updatePlacedItem = useEditorStore((s) => s.updatePlacedItem);
  const rotatePlacedItem = useEditorStore((s) => s.rotatePlacedItem);
  const duplicatePlacedItem = useEditorStore((s) => s.duplicatePlacedItem);
  const deletePlacedItem = useEditorStore((s) => s.deletePlacedItem);
  const openCreateCatalogModal = useEditorStore((s) => s.openCreateCatalogModal);
  const catalogItems = useEditorStore((s) => s.catalogItems);
  const setRoomName = useEditorStore((s) => s.setRoomName);
  const setRoomFinish = useEditorStore((s) => s.setRoomFinish);
  const materials = useEditorStore((s) => s.materials);
  const updateStructuralColumn = useEditorStore((s) => s.updateStructuralColumn);
  const deleteStructuralColumn = useEditorStore((s) => s.deleteStructuralColumn);
  const updateDroppedCeiling = useEditorStore((s) => s.updateDroppedCeiling);
  const deleteDroppedCeiling = useEditorStore((s) => s.deleteDroppedCeiling);
  const updateLightFixture = useEditorStore((s) => s.updateLightFixture);
  const deleteLightFixture = useEditorStore((s) => s.deleteLightFixture);
  const updateMepPoint = useEditorStore((s) => s.updateMepPoint);
  const deleteMepPoint = useEditorStore((s) => s.deleteMepPoint);
  const rightInspectorWidthPx = useEditorStore((s) => s.rightInspectorWidthPx);
  const setRightInspectorWidthPx = useEditorStore((s) => s.setRightInspectorWidthPx);

  const activeFloor =
    project?.floors.find((f) => f.id === project.activeFloorId) ?? project?.floors[0] ?? null;

  const rooms = useMemo(
    () => (activeFloor ? detectRooms(activeFloor.walls, activeFloor.roomOverrides) : []),
    [activeFloor],
  );

  const [roomNameDraft, setRoomNameDraft] = useState('');
  const [roomZoneMaterialId, setRoomZoneMaterialId] = useState('');
  const [roomZoneFromMm, setRoomZoneFromMm] = useState(0);
  const [roomZoneToMm, setRoomZoneToMm] = useState(2100);
  const applyRoomWallFinishZone = useEditorStore((s) => s.applyRoomWallFinishZone);
  const clearRoomWallFinishZones = useEditorStore((s) => s.clearRoomWallFinishZones);
  const [matchingDoorPhoto, setMatchingDoorPhoto] = useState(false);
  const [doorAiHint, setDoorAiHint] = useState('');
  const [savingDoorPreset, setSavingDoorPreset] = useState(false);
  const [doorPresetName, setDoorPresetName] = useState('');
  const [matchingWindowPhoto, setMatchingWindowPhoto] = useState(false);
  const [windowAiHint, setWindowAiHint] = useState('');
  const [lastWindowMatchSummary, setLastWindowMatchSummary] = useState<{
    openingId: string;
    label: string;
    frameColorHex: string;
    reasoning?: string;
  } | null>(null);
  const [savingWindowPreset, setSavingWindowPreset] = useState(false);
  const [windowPresetName, setWindowPresetName] = useState('');
  const doorPresets = useEditorStore((s) => s.doorPresets);
  const saveDoorPreset = useEditorStore((s) => s.saveDoorPreset);
  const deleteDoorPreset = useEditorStore((s) => s.deleteDoorPreset);
  const applyDoorStyleToAllFloorDoors = useEditorStore((s) => s.applyDoorStyleToAllFloorDoors);
  const windowPresets = useEditorStore((s) => s.windowPresets);
  const saveWindowPreset = useEditorStore((s) => s.saveWindowPreset);
  const deleteWindowPreset = useEditorStore((s) => s.deleteWindowPreset);
  const applyWindowStyleToAllFloorWindows = useEditorStore(
    (s) => s.applyWindowStyleToAllFloorWindows,
  );
  const pushToast = useEditorStore((s) => s.pushToast);
  const selectedRoomForDraft =
    selection?.kind === 'room' ? rooms.find((r) => r.id === selection.id) ?? null : null;

  const selectedRoomId = selectedRoomForDraft?.id ?? null;
  const selectedRoomName = selectedRoomForDraft?.name ?? '';

  useEffect(() => {
    setRoomNameDraft(selectedRoomName);
    if (!selectedRoomId || !activeFloor) return;
    const existingWallZone = activeFloor.walls
      .flatMap((w) => w.finishZones ?? [])
      .find((z) => z.roomId === selectedRoomId);
    if (existingWallZone) {
      setRoomZoneMaterialId(existingWallZone.materialId);
      setRoomZoneFromMm(existingWallZone.fromHeightMm);
      setRoomZoneToMm(existingWallZone.toHeightMm);
    } else {
      const defaultMat =
        materials.find((m) => m.category === 'tile' || m.category === 'stone') ?? materials[0];
      setRoomZoneMaterialId(defaultMat?.id ?? '');
      setRoomZoneFromMm(0);
      setRoomZoneToMm(Math.min(2100, activeFloor.ceilingHeightMm));
    }
  }, [selectedRoomId, selectedRoomName, activeFloor, materials]);

  // CRITICAL UX INVARIANT: Contextual Right Inspector is hidden completely when nothing is selected!
  if (!project || !activeFloor || !selection) {
    return null;
  }

  const unit = project.unitSystem;

  const selectedWall =
    selection.kind === 'wall'
      ? activeFloor.walls.find((w) => w.id === selection.id) ?? null
      : null;
  const selectedOpening =
    selection.kind === 'opening'
      ? activeFloor.openings.find((o) => o.id === selection.id) ?? null
      : null;
  const selectedStair =
    selection.kind === 'stair'
      ? activeFloor.stairs.find((st) => st.id === selection.id) ?? null
      : null;
  const selectedCutout =
    selection.kind === 'cutout'
      ? activeFloor.slabCutouts.find((c) => c.id === selection.id) ?? null
      : null;
  const selectedRoom =
    selection.kind === 'room' ? rooms.find((r) => r.id === selection.id) ?? null : null;
  const selectedItem =
    selection.kind === 'item'
      ? getFloorPlacedItems(project, activeFloor.id).find((i) => i.id === selection.id) ?? null
      : null;
  const selectedColumn =
    selection.kind === 'column'
      ? (activeFloor.columns ?? []).find((c) => c.id === selection.id) ?? null
      : null;
  const selectedSoffit =
    selection.kind === 'soffit'
      ? (activeFloor.droppedCeilings ?? []).find((z) => z.id === selection.id) ?? null
      : null;
  const selectedLight =
    selection.kind === 'light'
      ? (activeFloor.lights ?? []).find((l) => l.id === selection.id) ?? null
      : null;
  const selectedMep =
    selection.kind === 'mep'
      ? (activeFloor.mepPoints ?? []).find((m) => m.id === selection.id) ?? null
      : null;

  if (
    !selectedWall &&
    !selectedOpening &&
    !selectedStair &&
    !selectedCutout &&
    !selectedRoom &&
    !selectedItem &&
    !selectedColumn &&
    !selectedSoffit &&
    !selectedLight &&
    !selectedMep
  ) {
    return null;
  }

  const title = selectedWall
    ? 'Wall Properties'
    : selectedOpening
      ? selectedOpening.kind === 'door'
        ? 'Door Properties'
        : selectedOpening.kind === 'window'
          ? 'Window Properties'
          : 'Archway Properties'
      : selectedStair
        ? 'Staircase'
        : selectedCutout
          ? 'Slab Cutout'
          : selectedItem
            ? selectedItem.name
            : selectedColumn
              ? selectedColumn.label || 'Structural Pillar'
              : selectedSoffit
                ? selectedSoffit.name
                : selectedLight
                  ? selectedLight.name
                  : selectedMep
                    ? selectedMep.label
                    : 'Room Details';

  const lockableItem =
    selectedWall ??
    selectedOpening ??
    selectedStair ??
    selectedCutout ??
    selectedItem ??
    selectedColumn ??
    selectedSoffit ??
    selectedLight ??
    selectedMep;
  const isLocked = lockableItem?.locked === true;

  const handleToggleLock = () => {
    if (selectedWall) updateWall(selectedWall.id, { locked: !isLocked });
    else if (selectedOpening) updateOpening(selectedOpening.id, { locked: !isLocked });
    else if (selectedStair) updateStair(selectedStair.id, { locked: !isLocked });
    else if (selectedCutout) updateSlabCutout(selectedCutout.id, { locked: !isLocked });
    else if (selectedItem) updatePlacedItem(selectedItem.id, { locked: !isLocked });
    else if (selectedColumn) updateStructuralColumn(selectedColumn.id, { locked: !isLocked });
    else if (selectedSoffit) updateDroppedCeiling(selectedSoffit.id, { locked: !isLocked });
    else if (selectedLight) updateLightFixture(selectedLight.id, { locked: !isLocked });
    else if (selectedMep) updateMepPoint(selectedMep.id, { locked: !isLocked });
  };

  return (
    <aside
      aria-label={title}
      className="pointer-events-auto absolute top-0 right-0 bottom-0 z-30 flex flex-col border-l border-[#E5E2DC] bg-[#FFFFFF]"
      style={{ width: `${rightInspectorWidthPx}px`, boxShadow: 'var(--shadow-subtle)' }}
    >
      {/* Draggable left-edge resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        title="Drag to resize inspector"
        onMouseDown={(e) => {
          e.preventDefault();
          const startX = e.clientX;
          const startW = rightInspectorWidthPx;
          const onMove = (ev: MouseEvent) => {
            setRightInspectorWidthPx(startW - (ev.clientX - startX));
          };
          const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        }}
        className="absolute top-0 left-0 z-40 h-full w-1.5 cursor-col-resize bg-transparent transition-colors hover:bg-[#2F5FD0]/35"
      />
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#E5E2DC] px-4 py-3">
        <div>
          <span className="text-[10.5px] font-semibold tracking-[0.06em] text-[#8C877E] uppercase">
            Inspector
          </span>
          <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#18181B]">
            {title}
          </h3>
        </div>
        <div className="flex items-center gap-1">
          {lockableItem && (
            <button
              type="button"
              onClick={handleToggleLock}
              title={
                isLocked
                  ? 'Unlock item to allow edits and deletion'
                  : 'Lock item to prevent accidental edits and deletion'
              }
              aria-label={isLocked ? 'Unlock item' : 'Lock item'}
              className={`rounded-md p-1 transition-colors ${
                isLocked
                  ? 'bg-[#B45309]/12 text-[#B45309] hover:bg-[#B45309]/20'
                  : 'text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]'
              }`}
            >
              {isLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelection(null)}
            title="Close Inspector (Esc)"
            aria-label="Close Inspector"
            className="rounded-md p-1 text-[#57534E] hover:bg-[#F7F6F3] hover:text-[#18181B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Contextual Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {isLocked && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[#B45309]/25 bg-[#B45309]/8 px-2.5 py-2 text-[11.5px] text-[#B45309]">
            <span className="flex items-center gap-1.5 font-medium">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              Locked — edits &amp; deletion disabled
            </span>
            <button
              type="button"
              onClick={handleToggleLock}
              className="shrink-0 font-semibold underline hover:text-[#92400E]"
            >
              Unlock
            </button>
          </div>
        )}

        {selectedWall && (
          <>
            <div className="space-y-2.5">
              <div className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                Geometry
              </div>
              <LengthInput
                label="Length"
                valueMm={Math.round(wallLengthMm(selectedWall))}
                unitSystem={unit}
                minMm={200}
                maxMm={80_000}
                stepMm={10}
                disabled={isLocked}
                onChangeMm={(mm) => updateWall(selectedWall.id, { lengthMm: mm })}
              />
              <LengthInput
                label="Thickness"
                valueMm={selectedWall.thicknessMm}
                unitSystem={unit}
                minMm={50}
                maxMm={1000}
                stepMm={10}
                disabled={isLocked}
                onChangeMm={(mm) => updateWall(selectedWall.id, { thicknessMm: mm })}
              />
              <LengthInput
                label="Height"
                valueMm={selectedWall.heightMm}
                unitSystem={unit}
                minMm={500}
                maxMm={8000}
                stepMm={50}
                disabled={isLocked}
                onChangeMm={(mm) => updateWall(selectedWall.id, { heightMm: mm })}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[#57534E]">Angle (°)</span>
                <input
                  type="number"
                  step="1"
                  disabled={isLocked}
                  value={Math.round(wallAngleDeg(selectedWall))}
                  onChange={(e) =>
                    updateWall(selectedWall.id, { angleDeg: Number(e.target.value) || 0 })
                  }
                  className="font-mono-num w-[112px] rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-right text-[12.5px] font-medium text-[#18181B] disabled:cursor-not-allowed disabled:opacity-55"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-[#E5E2DC] pt-3.5">
              <div className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                Wall Type
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#EFECE6] p-0.5">
                {(['exterior', 'interior', 'partition'] as WallKind[]).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    disabled={isLocked}
                    onClick={() =>
                      updateWall(selectedWall.id, {
                        kind,
                        thicknessMm:
                          kind === 'exterior' ? 200 : kind === 'interior' ? 120 : 100,
                      })
                    }
                    className={`rounded-md py-1 text-[11.5px] font-medium capitalize transition-all disabled:cursor-not-allowed disabled:opacity-55 ${
                      selectedWall.kind === kind
                        ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                        : 'text-[#57534E]'
                    }`}
                  >
                    {kind}
                  </button>
                ))}
              </div>
            </div>

            {activeFloor.openings.some((o) => o.wallId === selectedWall.id) && (
              <div className="space-y-2 border-t border-[#E5E2DC] pt-3.5">
                <div className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                  Openings On Wall
                </div>
                <div className="space-y-1">
                  {activeFloor.openings
                    .filter((o) => o.wallId === selectedWall.id)
                    .map((op) => (
                      <button
                        key={op.id}
                        type="button"
                        onClick={() => setSelection({ kind: 'opening', id: op.id })}
                        className="flex w-full items-center justify-between rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12px] hover:border-[#2F5FD0]"
                      >
                        <span className="font-medium capitalize text-[#18181B]">{op.kind}</span>
                        <span className="font-mono-num text-[11px] text-[#57534E]">
                          {formatLength(op.widthMm, unit)}
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            )}

            {/* Partial-Height / Partial-Width Wall Finish Zones (Bathroom Tiling, Backsplash, Accent Bands) */}
            <div className="space-y-2 border-t border-[#E5E2DC] pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                  Tile / Finish Zones ({selectedWall.finishZones?.length ?? 0})
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isLocked || materials.length === 0}
                  onClick={() => {
                    const defaultMat =
                      materials.find((m) => m.category === 'tile' || m.category === 'stone') ??
                      materials[0];
                    if (!defaultMat) return;
                    addWallFinishZone(selectedWall.id, {
                      side: 'left',
                      materialId: defaultMat.id,
                      fromHeightMm: 0,
                      toHeightMm: Math.min(2100, selectedWall.heightMm),
                    });
                  }}
                  className="rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 text-[10.5px] font-semibold text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0] disabled:opacity-45"
                >
                  + Bath Tile (0–210)
                </button>
                <button
                  type="button"
                  disabled={isLocked || materials.length === 0}
                  onClick={() => {
                    const defaultMat =
                      materials.find((m) => m.category === 'tile' || m.category === 'stone') ??
                      materials[0];
                    if (!defaultMat) return;
                    addWallFinishZone(selectedWall.id, {
                      side: 'left',
                      materialId: defaultMat.id,
                      fromHeightMm: 900,
                      toHeightMm: Math.min(1500, selectedWall.heightMm),
                    });
                  }}
                  className="rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 text-[10.5px] font-semibold text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0] disabled:opacity-45"
                >
                  + Backsplash (90–150)
                </button>
              </div>

              {(selectedWall.finishZones ?? []).map((zone) => {
                const wallLenMm = Math.round(wallLengthMm(selectedWall));
                const isPartialSpan = zone.startMm !== undefined || zone.endMm !== undefined;
                return (
                  <div
                    key={zone.id}
                    className="space-y-2 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] p-2"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex rounded-md border border-[#E5E2DC] bg-[#FFFFFF] p-0.5 text-[10.5px]">
                        {(
                          [
                            ['left', 'Side A'],
                            ['right', 'Side B'],
                          ] as const
                        ).map(([sVal, lbl]) => (
                          <button
                            key={sVal}
                            type="button"
                            disabled={isLocked}
                            onClick={() =>
                              updateWallFinishZone(selectedWall.id, zone.id, { side: sVal })
                            }
                            className={`rounded px-2 py-0.5 font-semibold disabled:opacity-55 ${
                              zone.side === sVal
                                ? 'bg-[#1C1917] text-white'
                                : 'text-[#57534E]'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={isLocked}
                        title="Remove finish zone"
                        onClick={() => deleteWallFinishZone(selectedWall.id, zone.id)}
                        className="rounded p-1 text-[#8C877E] hover:bg-[#EFECE6] hover:text-[#C83232] disabled:opacity-45"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>

                    <select
                      aria-label="Zone material"
                      disabled={isLocked}
                      value={zone.materialId}
                      onChange={(e) =>
                        updateWallFinishZone(selectedWall.id, zone.id, {
                          materialId: e.target.value,
                        })
                      }
                      className="w-full rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-2 py-1 text-[11.5px] font-medium text-[#18181B]"
                    >
                      {materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({Math.round(m.tileWidthMm / 10)}×{Math.round(m.tileHeightMm / 10)} cm)
                        </option>
                      ))}
                    </select>

                    <LengthInput
                      label="From Height"
                      valueMm={zone.fromHeightMm}
                      unitSystem={unit}
                      minMm={0}
                      maxMm={Math.max(0, selectedWall.heightMm - 20)}
                      stepMm={10}
                      disabled={isLocked}
                      onChangeMm={(mm) =>
                        updateWallFinishZone(selectedWall.id, zone.id, { fromHeightMm: mm })
                      }
                    />
                    <LengthInput
                      label="To Height"
                      valueMm={zone.toHeightMm}
                      unitSystem={unit}
                      minMm={Math.min(selectedWall.heightMm, zone.fromHeightMm + 20)}
                      maxMm={selectedWall.heightMm}
                      stepMm={10}
                      disabled={isLocked}
                      onChangeMm={(mm) =>
                        updateWallFinishZone(selectedWall.id, zone.id, { toHeightMm: mm })
                      }
                    />

                    <div className="flex items-center justify-between pt-0.5 text-[11px]">
                      <span className="font-medium text-[#57534E]">Horizontal Span</span>
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() =>
                          updateWallFinishZone(
                            selectedWall.id,
                            zone.id,
                            isPartialSpan
                              ? { startMm: undefined, endMm: undefined }
                              : { startMm: 0, endMm: Math.round(wallLenMm * 0.5) },
                          )
                        }
                        className="font-semibold text-[#2F5FD0] hover:underline disabled:opacity-45"
                      >
                        {isPartialSpan ? 'Reset to Full Wall' : 'Limit Width…'}
                      </button>
                    </div>

                    {isPartialSpan && (
                      <>
                        <LengthInput
                          label="Start"
                          valueMm={zone.startMm ?? 0}
                          unitSystem={unit}
                          minMm={0}
                          maxMm={Math.max(0, wallLenMm - 50)}
                          stepMm={10}
                          disabled={isLocked}
                          onChangeMm={(mm) =>
                            updateWallFinishZone(selectedWall.id, zone.id, { startMm: mm })
                          }
                        />
                        <LengthInput
                          label="End"
                          valueMm={zone.endMm ?? wallLenMm}
                          unitSystem={unit}
                          minMm={Math.min(wallLenMm, (zone.startMm ?? 0) + 50)}
                          maxMm={wallLenMm}
                          stepMm={10}
                          disabled={isLocked}
                          onChangeMm={(mm) =>
                            updateWallFinishZone(selectedWall.id, zone.id, { endMm: mm })
                          }
                        />
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[#E5E2DC] pt-3">
              <span className="text-[12px] font-medium text-[#57534E]">Baseboard</span>
              <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                {(
                  [
                    [true, 'Auto (Room)'],
                    [false, 'Off'],
                  ] as const
                ).map(([enVal, lbl]) => (
                  <button
                    key={lbl}
                    type="button"
                    disabled={isLocked}
                    onClick={() => updateWall(selectedWall.id, { baseboardEnabled: enVal })}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium disabled:opacity-55 ${
                      (selectedWall.baseboardEnabled !== false) === enVal
                        ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                        : 'text-[#57534E]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-[#E5E2DC] pt-3.5">
              <button
                type="button"
                disabled={isLocked}
                onClick={() => deleteWall(selectedWall.id)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#C83232]/25 bg-[#C83232]/8 py-2 text-[12.5px] font-medium text-[#C83232] hover:bg-[#C83232]/15 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Wall
              </button>
            </div>
          </>
        )}

        {selectedOpening && (
          <>
            <div className="space-y-2">
              <div className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                Opening Type
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#EFECE6] p-0.5">
                {(['door', 'window', 'archway'] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    disabled={isLocked}
                    onClick={() =>
                      updateOpening(selectedOpening.id, {
                        kind,
                        sillHeightMm: kind === 'window' ? Math.max(400, selectedOpening.sillHeightMm || 900) : 0,
                        swingAngleDeg: kind === 'door' ? selectedOpening.swingAngleDeg || 90 : 0,
                      })
                    }
                    className={`rounded-md py-1 text-[11.5px] font-medium capitalize disabled:cursor-not-allowed disabled:opacity-55 ${
                      selectedOpening.kind === kind
                        ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                        : 'text-[#57534E]'
                    }`}
                  >
                    {kind}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 border-t border-[#E5E2DC] pt-3.5">
              <div className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                Dimensions & Position
              </div>
              {selectedOpening.kind === 'door' || selectedOpening.kind === 'window' ? (
                (() => {
                  const isWin = selectedOpening.kind === 'window';
                  const defaultFrame = isWin
                    ? DEFAULT_WINDOW_FRAME_THICKNESS_MM
                    : DEFAULT_DOOR_FRAME_THICKNESS_MM;
                  const frameMm = selectedOpening.frameThicknessMm ?? defaultFrame;
                  const innerWidthMm = Math.max(200, selectedOpening.widthMm - frameMm * 2);
                  return (
                    <>
                      <LengthInput
                        label="Total Width (w/ frame)"
                        valueMm={selectedOpening.widthMm}
                        unitSystem={unit}
                        minMm={Math.max(400, frameMm * 2 + 200)}
                        maxMm={6000}
                        stepMm={10}
                        disabled={isLocked}
                        onChangeMm={(mm) => updateOpening(selectedOpening.id, { widthMm: mm })}
                      />
                      <LengthInput
                        label={isWin ? 'Inner Width (no frame)' : 'Door Leaf (no frame)'}
                        valueMm={innerWidthMm}
                        unitSystem={unit}
                        minMm={200}
                        maxMm={Math.max(200, 6000 - frameMm * 2)}
                        stepMm={10}
                        disabled={isLocked}
                        onChangeMm={(mm) =>
                          updateOpening(selectedOpening.id, { widthMm: mm + frameMm * 2 })
                        }
                      />
                      <div className="space-y-1">
                        <LengthInput
                          label="Frame Thickness"
                          valueMm={frameMm}
                          unitSystem={unit}
                          minMm={0}
                          maxMm={100}
                          stepMm={5}
                          disabled={isLocked}
                          onChangeMm={(mm) =>
                            updateOpening(selectedOpening.id, { frameThicknessMm: mm })
                          }
                        />
                        <div className="flex items-center justify-end gap-1">
                          {(
                            (isWin
                              ? [
                                  [0, 'Frameless'],
                                  [30, '3 cm'],
                                  [45, '4.5 cm'],
                                  [70, '7 cm'],
                                ]
                              : [
                                  [0, 'Frameless'],
                                  [35, '3.5 cm'],
                                  [45, '4.5 cm'],
                                  [70, '7 cm'],
                                ]) as ReadonlyArray<readonly [number, string]>
                          ).map(([mmVal, lbl]) => (
                            <button
                              key={mmVal}
                              type="button"
                              disabled={isLocked}
                              onClick={() =>
                                updateOpening(selectedOpening.id, { frameThicknessMm: mmVal })
                              }
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium disabled:opacity-45 ${
                                frameMm === mmVal
                                  ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                                  : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E] hover:bg-[#EFECE6]'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  );
                })()
              ) : (
                <LengthInput
                  label="Width"
                  valueMm={selectedOpening.widthMm}
                  unitSystem={unit}
                  minMm={400}
                  maxMm={6000}
                  stepMm={50}
                  disabled={isLocked}
                  onChangeMm={(mm) => updateOpening(selectedOpening.id, { widthMm: mm })}
                />
              )}
              <LengthInput
                label="Height"
                valueMm={selectedOpening.heightMm}
                unitSystem={unit}
                minMm={400}
                maxMm={3500}
                stepMm={50}
                disabled={isLocked}
                onChangeMm={(mm) => updateOpening(selectedOpening.id, { heightMm: mm })}
              />
              {selectedOpening.kind === 'window' && (() => {
                const hostWall = activeFloor?.walls.find((w) => w.id === selectedOpening.wallId) ?? null;
                const wallH = hostWall?.heightMm ?? activeFloor?.ceilingHeightMm ?? 2700;
                const fromCeilingMm = Math.max(
                  0,
                  wallH - selectedOpening.sillHeightMm - selectedOpening.heightMm,
                );
                return (
                  <>
                    <LengthInput
                      label="From Floor (↑)"
                      valueMm={selectedOpening.sillHeightMm}
                      unitSystem={unit}
                      minMm={0}
                      maxMm={Math.max(0, wallH - selectedOpening.heightMm - 20)}
                      stepMm={10}
                      disabled={isLocked}
                      onChangeMm={(mm) => updateOpening(selectedOpening.id, { sillHeightMm: mm })}
                    />
                    <LengthInput
                      label="From Ceiling (↓)"
                      valueMm={fromCeilingMm}
                      unitSystem={unit}
                      minMm={20}
                      maxMm={Math.max(20, wallH - selectedOpening.heightMm)}
                      stepMm={10}
                      disabled={isLocked}
                      onChangeMm={(mm) =>
                        updateOpening(selectedOpening.id, {
                          sillHeightMm: Math.max(0, wallH - selectedOpening.heightMm - mm),
                        })
                      }
                    />
                  </>
                );
              })()}
              {(() => {
                const hostWall = activeFloor?.walls.find((w) => w.id === selectedOpening.wallId) ?? null;
                const seg = hostWall
                  ? computeOpeningWallSegment(selectedOpening, hostWall, activeFloor.walls)
                  : null;
                const maxRoomOffsetMm = seg
                  ? Math.max(0, seg.segmentLengthMm - selectedOpening.widthMm)
                  : 80_000;
                return (
                  <div className="space-y-2 border-t border-[#E5E2DC]/70 pt-2">
                    <LengthInput
                      label="From Start (←)"
                      valueMm={seg ? seg.distFromStartMm : selectedOpening.offsetAlongWallMm}
                      unitSystem={unit}
                      minMm={0}
                      maxMm={maxRoomOffsetMm}
                      stepMm={10}
                      disabled={isLocked}
                      onChangeMm={(mm) =>
                        updateOpening(selectedOpening.id, {
                          offsetAlongWallMm: (seg?.segmentStartMm ?? 0) + mm,
                        })
                      }
                    />
                    {seg && (
                      <>
                        <LengthInput
                          label="From End (→)"
                          valueMm={seg.distFromEndMm}
                          unitSystem={unit}
                          minMm={0}
                          maxMm={maxRoomOffsetMm}
                          stepMm={10}
                          disabled={isLocked}
                          onChangeMm={(mm) =>
                            updateOpening(selectedOpening.id, {
                              offsetAlongWallMm: Math.max(
                                seg.segmentStartMm,
                                seg.segmentEndMm - selectedOpening.widthMm - mm,
                              ),
                            })
                          }
                        />
                        <div className="grid grid-cols-3 gap-1">
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() =>
                              updateOpening(selectedOpening.id, {
                                offsetAlongWallMm: Math.max(
                                  seg.segmentStartMm,
                                  selectedOpening.offsetAlongWallMm - 10,
                                ),
                              })
                            }
                            className="rounded-md border border-[#E5E2DC] bg-[#F7F6F3] py-1 text-[10.5px] font-medium text-[#18181B] hover:bg-[#EFECE6] disabled:opacity-45"
                          >
                            ← 1 cm
                          </button>
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() =>
                              updateOpening(selectedOpening.id, {
                                offsetAlongWallMm: Math.round(
                                  seg.segmentStartMm +
                                    (seg.segmentLengthMm - selectedOpening.widthMm) * 0.5,
                                ),
                              })
                            }
                            className="rounded-md border border-[#E5E2DC] bg-[#F7F6F3] py-1 text-[10.5px] font-semibold text-[#2F5FD0] hover:bg-[#EDF2FA] disabled:opacity-45"
                          >
                            Center
                          </button>
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() =>
                              updateOpening(selectedOpening.id, {
                                offsetAlongWallMm: Math.min(
                                  Math.max(seg.segmentStartMm, seg.segmentEndMm - selectedOpening.widthMm),
                                  selectedOpening.offsetAlongWallMm + 10,
                                ),
                              })
                            }
                            className="rounded-md border border-[#E5E2DC] bg-[#F7F6F3] py-1 text-[10.5px] font-medium text-[#18181B] hover:bg-[#EFECE6] disabled:opacity-45"
                          >
                            1 cm →
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })()}
            </div>

            {selectedOpening.kind === 'door' && (
              <div className="space-y-2.5 border-t border-[#E5E2DC] pt-3.5">
                <div className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                  Door Leaf & Swing
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() =>
                      updateOpening(selectedOpening.id, {
                        hingeSide: selectedOpening.hingeSide === 'left' ? 'right' : 'left',
                      })
                    }
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12px] font-medium text-[#18181B] hover:border-[#D4D0C7] hover:bg-[#EFECE6] disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <FlipHorizontal className="h-3.5 w-3.5" />
                    Flip Hinge
                  </button>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() =>
                      updateOpening(selectedOpening.id, {
                        swingDirection:
                          selectedOpening.swingDirection === 'inward' ? 'outward' : 'inward',
                      })
                    }
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12px] font-medium text-[#18181B] hover:border-[#D4D0C7] hover:bg-[#EFECE6] disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <FlipVertical className="h-3.5 w-3.5" />
                    Flip Swing
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Swing Angle</span>
                  <div className="flex rounded-md bg-[#EFECE6] p-0.5">
                    {[45, 90, 135].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        disabled={isLocked}
                        onClick={() => updateOpening(selectedOpening.id, { swingAngleDeg: deg })}
                        className={`font-mono-num rounded px-2 py-0.5 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-55 ${
                          Math.round(selectedOpening.swingAngleDeg) === deg
                            ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                            : 'text-[#57534E]'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Door Style</span>
                  <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                    {(
                      [
                        ['single', 'Single'],
                        ['double', 'Double'],
                        ['sliding', 'Sliding'],
                      ] as const
                    ).map(([styleVal, lbl]) => {
                      const active = (selectedOpening.doorStyle ?? 'single') === styleVal;
                      return (
                        <button
                          key={styleVal}
                          type="button"
                          disabled={isLocked}
                          onClick={() => updateOpening(selectedOpening.id, { doorStyle: styleVal })}
                          className={`rounded px-2 py-0.5 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-55 ${
                            active
                              ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Door Color</span>
                  <div className="flex items-center gap-1">
                    {['#F4F2EE', '#E4DDD2', '#C7A27C', '#7D5C3E', '#3A3632'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        disabled={isLocked}
                        title={hex}
                        onClick={() => updateOpening(selectedOpening.id, { leafColorHex: hex })}
                        className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 disabled:opacity-45 ${
                          (selectedOpening.leafColorHex ?? '#C7A27C').toLowerCase() === hex.toLowerCase()
                            ? 'ring-2 ring-[#2F5FD0] ring-offset-1'
                            : 'border-[#D4D0C7]'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      disabled={isLocked}
                      aria-label="Custom door color"
                      value={selectedOpening.leafColorHex ?? '#C7A27C'}
                      onChange={(e) => updateOpening(selectedOpening.id, { leafColorHex: e.target.value })}
                      className="h-5 w-5 cursor-pointer rounded border border-[#E5E2DC] bg-transparent p-0 disabled:opacity-45"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Frame Color</span>
                  <div className="flex items-center gap-1">
                    {['#F4F2EE', '#DDD8CE', '#9B7A58', '#5C4430', '#2B2927'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        disabled={isLocked}
                        title={hex}
                        onClick={() => updateOpening(selectedOpening.id, { frameColorHex: hex })}
                        className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 disabled:opacity-45 ${
                          (selectedOpening.frameColorHex ?? '#9B7A58').toLowerCase() === hex.toLowerCase()
                            ? 'ring-2 ring-[#2F5FD0] ring-offset-1'
                            : 'border-[#D4D0C7]'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      disabled={isLocked}
                      aria-label="Custom frame color"
                      value={selectedOpening.frameColorHex ?? '#9B7A58'}
                      onChange={(e) => updateOpening(selectedOpening.id, { frameColorHex: e.target.value })}
                      className="h-5 w-5 cursor-pointer rounded border border-[#E5E2DC] bg-transparent p-0 disabled:opacity-45"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Panel Type</span>
                  <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                    {(
                      [
                        ['flush', 'Flush'],
                        ['framed', 'Framed'],
                        ['glass', 'Glass'],
                        ['louvered', 'Louver'],
                      ] as const
                    ).map(([panelVal, lbl]) => {
                      const active = (selectedOpening.doorPanelStyle ?? 'flush') === panelVal;
                      return (
                        <button
                          key={panelVal}
                          type="button"
                          disabled={isLocked}
                          onClick={() => updateOpening(selectedOpening.id, { doorPanelStyle: panelVal })}
                          className={`rounded px-1.5 py-0.5 text-[10.5px] font-medium disabled:cursor-not-allowed disabled:opacity-55 ${
                            active
                              ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Handle</span>
                  <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                    {(
                      [
                        ['nickel', 'Nickel'],
                        ['black', 'Black'],
                        ['brass', 'Brass'],
                      ] as const
                    ).map(([hVal, lbl]) => {
                      const active = (selectedOpening.handleFinish ?? 'nickel') === hVal;
                      return (
                        <button
                          key={hVal}
                          type="button"
                          disabled={isLocked}
                          onClick={() => updateOpening(selectedOpening.id, { handleFinish: hVal })}
                          className={`rounded px-2 py-0.5 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-55 ${
                            active
                              ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Door State</span>
                  <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                    {(
                      [
                        [true, 'Open'],
                        [false, 'Closed'],
                      ] as const
                    ).map(([openVal, lbl]) => {
                      const active = (selectedOpening.isOpen !== false) === openVal;
                      return (
                        <button
                          key={lbl}
                          type="button"
                          onClick={() => updateOpening(selectedOpening.id, { isOpen: openVal })}
                          className={`rounded px-2.5 py-0.5 text-[11px] font-medium ${
                            active
                              ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <input
                    type="text"
                    disabled={isLocked || matchingDoorPhoto}
                    value={doorAiHint}
                    onChange={(e) => setDoorAiHint(e.target.value)}
                    placeholder="Optional AI hint (e.g. single framed, matte black handle)"
                    className="w-full rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-2 py-1 text-[11px] text-[#18181B] placeholder:text-[#8C877E] focus:border-[#2F5FD0] focus:outline-none disabled:opacity-55"
                  />
                  <label
                    className={`flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#2F5FD0]/35 bg-[#EDF2FA] py-1.5 text-[12px] font-semibold text-[#2F5FD0] transition-colors hover:bg-[#DCE7FD] ${
                      isLocked || matchingDoorPhoto ? 'pointer-events-none opacity-55' : ''
                    }`}
                  >
                    {matchingDoorPhoto ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                    <span>{matchingDoorPhoto ? 'Matching door from photo…' : 'AI Match Door from Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isLocked || matchingDoorPhoto}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setMatchingDoorPhoto(true);
                        try {
                          const uploaded = await apiClient.uploadPhoto(file, file.name || 'door.jpg');
                          const match = await apiClient.matchDoorFromPhoto({
                            photoUrl: uploaded.url,
                            hintText: doorAiHint.trim() || undefined,
                          });
                          updateOpening(selectedOpening.id, {
                            doorStyle: match.doorStyle,
                            doorPanelStyle: match.doorPanelStyle,
                            leafColorHex: match.leafColorHex,
                            frameColorHex: match.frameColorHex,
                            handleFinish: match.handleFinish,
                          });
                          pushToast('success', match.reasoning ?? 'Matched door style and colors from photo!');
                        } catch (err) {
                          pushToast('error', err instanceof Error ? err.message : 'Door photo match failed.');
                        } finally {
                          setMatchingDoorPhoto(false);
                        }
                      }}
                    />
                  </label>
                </div>

                {/* My Doors (Reusable Saved Presets) */}
                <div className="space-y-2 border-t border-[#E5E2DC] pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                      My Doors ({doorPresets.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDoorPresetName(
                          `${selectedOpening.doorStyle === 'double' ? 'Double' : selectedOpening.doorStyle === 'sliding' ? 'Sliding' : 'Interior'} Door`,
                        );
                        setSavingDoorPreset((v) => !v);
                      }}
                      className="text-[11px] font-semibold text-[#2F5FD0] hover:underline"
                    >
                      {savingDoorPreset ? 'Cancel' : '+ Save Current'}
                    </button>
                  </div>

                  {savingDoorPreset && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const name = doorPresetName.trim();
                        if (!name) return;
                        await saveDoorPreset({
                          name,
                          doorStyle: selectedOpening.doorStyle ?? 'single',
                          doorPanelStyle: selectedOpening.doorPanelStyle ?? 'flush',
                          leafColorHex: selectedOpening.leafColorHex ?? '#C7A27C',
                          frameColorHex: selectedOpening.frameColorHex ?? '#9B7A58',
                          handleFinish: selectedOpening.handleFinish ?? 'nickel',
                          frameThicknessMm:
                            selectedOpening.frameThicknessMm ?? DEFAULT_DOOR_FRAME_THICKNESS_MM,
                          widthMm: selectedOpening.widthMm,
                          heightMm: selectedOpening.heightMm,
                        });
                        setSavingDoorPreset(false);
                        setDoorPresetName('');
                      }}
                      className="flex gap-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={doorPresetName}
                        onChange={(e) => setDoorPresetName(e.target.value)}
                        placeholder="e.g. Bedroom Oak Door"
                        className="min-w-0 flex-1 rounded-md border border-[#2F5FD0] bg-white px-2 py-1 text-[11.5px] text-[#18181B]"
                      />
                      <button
                        type="submit"
                        className="rounded-md bg-[#1C1917] px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        Save
                      </button>
                    </form>
                  )}

                  {doorPresets.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {doorPresets.map((preset) => (
                        <div
                          key={preset.id}
                          className="inline-flex items-center gap-1 rounded-full border border-[#E5E2DC] bg-[#F7F6F3] py-0.5 pr-1 pl-1.5 text-[11px]"
                        >
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() =>
                              updateOpening(selectedOpening.id, {
                                doorStyle: preset.doorStyle,
                                doorPanelStyle: preset.doorPanelStyle,
                                leafColorHex: preset.leafColorHex,
                                frameColorHex: preset.frameColorHex,
                                handleFinish: preset.handleFinish,
                                frameThicknessMm:
                                  preset.frameThicknessMm ?? DEFAULT_DOOR_FRAME_THICKNESS_MM,
                              })
                            }
                            className="inline-flex items-center gap-1.5 font-medium text-[#18181B] hover:text-[#2F5FD0] disabled:opacity-45"
                            title={`Apply ${preset.name} (${preset.doorStyle} · ${preset.doorPanelStyle})`}
                          >
                            <span
                              className="h-3 w-3 rounded-full border"
                              style={{
                                backgroundColor: preset.leafColorHex,
                                borderColor: preset.frameColorHex,
                              }}
                            />
                            <span className="max-w-[110px] truncate">{preset.name}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${preset.name}`}
                            onClick={() => void deleteDoorPreset(preset.id)}
                            className="rounded-full p-0.5 text-[#8C877E] hover:bg-[#EFECE6] hover:text-[#C83232]"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#8C877E]">
                      Save a matched or customized door to reuse across rooms.
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      applyDoorStyleToAllFloorDoors({
                        doorStyle: selectedOpening.doorStyle ?? 'single',
                        doorPanelStyle: selectedOpening.doorPanelStyle ?? 'flush',
                        leafColorHex: selectedOpening.leafColorHex ?? '#C7A27C',
                        frameColorHex: selectedOpening.frameColorHex ?? '#9B7A58',
                        handleFinish: selectedOpening.handleFinish ?? 'nickel',
                        frameThicknessMm:
                          selectedOpening.frameThicknessMm ?? DEFAULT_DOOR_FRAME_THICKNESS_MM,
                      })
                    }
                    className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] py-1.5 text-[11px] font-medium text-[#57534E] hover:bg-[#EFECE6] hover:text-[#18181B]"
                  >
                    Apply Style to All Unlocked Doors on Floor
                  </button>
                </div>
              </div>
            )}

            {selectedOpening.kind === 'window' && (
              <div className="space-y-2.5 border-t border-[#E5E2DC] pt-3.5">
                <div className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                  Window Style & Glazing
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Style</span>
                  <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                    {(
                      [
                        ['fixed', 'Fixed'],
                        ['sliding', 'Slide'],
                        ['casement', 'Swing'],
                        ['awning', 'Tilt'],
                      ] as const
                    ).map(([stVal, lbl]) => {
                      const active = (selectedOpening.windowStyle ?? 'sliding') === stVal;
                      return (
                        <button
                          key={stVal}
                          type="button"
                          disabled={isLocked}
                          onClick={() =>
                            updateOpening(selectedOpening.id, {
                              windowStyle: stVal,
                              windowPanelCount:
                                stVal === 'sliding'
                                  ? Math.max(2, Math.min(4, selectedOpening.windowPanelCount ?? 2))
                                  : stVal === 'casement'
                                    ? Math.max(1, Math.min(2, selectedOpening.windowPanelCount ?? 1))
                                    : 1,
                              isOpen: stVal === 'fixed' ? false : selectedOpening.isOpen,
                            })
                          }
                          className={`rounded px-1.5 py-0.5 text-[10.5px] font-medium disabled:cursor-not-allowed disabled:opacity-55 ${
                            active
                              ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {(selectedOpening.windowStyle ?? 'sliding') === 'sliding' && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[#57534E]">Panels</span>
                    <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                      {([2, 3, 4] as const).map((cnt) => {
                        const active = (selectedOpening.windowPanelCount ?? 2) === cnt;
                        return (
                          <button
                            key={cnt}
                            type="button"
                            disabled={isLocked}
                            onClick={() =>
                              updateOpening(selectedOpening.id, { windowPanelCount: cnt })
                            }
                            className={`font-mono-num rounded px-2.5 py-0.5 text-[11px] font-medium disabled:opacity-55 ${
                              active
                                ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                                : 'text-[#57534E]'
                            }`}
                          >
                            {cnt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedOpening.windowStyle === 'casement' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[#57534E]">Leaves</span>
                      <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                        {([1, 2] as const).map((cnt) => {
                          const active = (selectedOpening.windowPanelCount ?? 1) === cnt;
                          return (
                            <button
                              key={cnt}
                              type="button"
                              disabled={isLocked}
                              onClick={() =>
                                updateOpening(selectedOpening.id, { windowPanelCount: cnt })
                              }
                              className={`rounded px-2.5 py-0.5 text-[11px] font-medium disabled:opacity-55 ${
                                active
                                  ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                                  : 'text-[#57534E]'
                              }`}
                            >
                              {cnt === 1 ? 'Single' : 'Double'}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(selectedOpening.windowPanelCount ?? 1) === 1 && (
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() =>
                            updateOpening(selectedOpening.id, {
                              hingeSide: selectedOpening.hingeSide === 'left' ? 'right' : 'left',
                            })
                          }
                          className="flex items-center justify-center gap-1 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 text-[11.5px] font-medium text-[#18181B] hover:bg-[#EFECE6] disabled:opacity-55"
                        >
                          <FlipHorizontal className="h-3.5 w-3.5" />
                          Flip Hinge
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() =>
                          updateOpening(selectedOpening.id, {
                            swingDirection:
                              selectedOpening.swingDirection === 'inward' ? 'outward' : 'inward',
                          })
                        }
                        className={`flex items-center justify-center gap-1 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 text-[11.5px] font-medium text-[#18181B] hover:bg-[#EFECE6] disabled:opacity-55 ${
                          (selectedOpening.windowPanelCount ?? 1) === 2 ? 'col-span-2' : ''
                        }`}
                      >
                        <FlipVertical className="h-3.5 w-3.5" />
                        Swing: {selectedOpening.swingDirection === 'inward' ? 'Inward' : 'Outward'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Mullions</span>
                  <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                    {(
                      [
                        ['none', 'None'],
                        ['center', 'Center'],
                        ['grid', 'Grid'],
                      ] as const
                    ).map(([mVal, lbl]) => {
                      const active = (selectedOpening.windowMullionStyle ?? 'none') === mVal;
                      return (
                        <button
                          key={mVal}
                          type="button"
                          disabled={isLocked}
                          onClick={() =>
                            updateOpening(selectedOpening.id, { windowMullionStyle: mVal })
                          }
                          className={`rounded px-2 py-0.5 text-[11px] font-medium disabled:opacity-55 ${
                            active
                              ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Glass</span>
                  <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                    {(
                      [
                        ['clear', 'Clear'],
                        ['frosted', 'Frosted'],
                        ['tinted', 'Tinted'],
                      ] as const
                    ).map(([gVal, lbl]) => {
                      const active = (selectedOpening.windowGlassType ?? 'clear') === gVal;
                      return (
                        <button
                          key={gVal}
                          type="button"
                          disabled={isLocked}
                          onClick={() =>
                            updateOpening(selectedOpening.id, { windowGlassType: gVal })
                          }
                          className={`rounded px-2 py-0.5 text-[11px] font-medium disabled:opacity-55 ${
                            active
                              ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Frame Color</span>
                  <div className="flex items-center gap-1">
                    {['#F4F2EE', '#B5B2AC', '#4B4843', '#27272A', '#9B7A58'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        disabled={isLocked}
                        title={hex}
                        onClick={() => updateOpening(selectedOpening.id, { frameColorHex: hex })}
                        className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 disabled:opacity-45 ${
                          (selectedOpening.frameColorHex ?? '#4B4843').toLowerCase() ===
                          hex.toLowerCase()
                            ? 'ring-2 ring-[#2F5FD0] ring-offset-1'
                            : 'border-[#D4D0C7]'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      disabled={isLocked}
                      aria-label="Custom window frame color"
                      value={selectedOpening.frameColorHex ?? '#4B4843'}
                      onChange={(e) =>
                        updateOpening(selectedOpening.id, { frameColorHex: e.target.value })
                      }
                      className="h-5 w-5 cursor-pointer rounded border border-[#E5E2DC] bg-transparent p-0 disabled:opacity-45"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Sill Color</span>
                  <div className="flex items-center gap-1">
                    {['#E6E1D8', '#F4F2EE', '#4B4843', '#27272A', '#9B7A58'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        disabled={isLocked}
                        title={hex}
                        onClick={() => updateOpening(selectedOpening.id, { sillColorHex: hex })}
                        className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 disabled:opacity-45 ${
                          (
                            selectedOpening.sillColorHex ??
                            selectedOpening.frameColorHex ??
                            '#4B4843'
                          ).toLowerCase() === hex.toLowerCase()
                            ? 'ring-2 ring-[#2F5FD0] ring-offset-1'
                            : 'border-[#D4D0C7]'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      disabled={isLocked}
                      aria-label="Custom window sill color"
                      value={
                        selectedOpening.sillColorHex ?? selectedOpening.frameColorHex ?? '#4B4843'
                      }
                      onChange={(e) =>
                        updateOpening(selectedOpening.id, { sillColorHex: e.target.value })
                      }
                      className="h-5 w-5 cursor-pointer rounded border border-[#E5E2DC] bg-transparent p-0 disabled:opacity-45"
                    />
                  </div>
                </div>

                {(selectedOpening.windowStyle ?? 'sliding') !== 'fixed' && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[#57534E]">Window State</span>
                    <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                      {(
                        [
                          [false, 'Closed'],
                          [true, 'Open'],
                        ] as const
                      ).map(([openVal, lbl]) => {
                        const active = (selectedOpening.isOpen === true) === openVal;
                        return (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() => updateOpening(selectedOpening.id, { isOpen: openVal })}
                            className={`rounded px-2.5 py-0.5 text-[11px] font-medium ${
                              active
                                ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                                : 'text-[#57534E]'
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Built-in Exterior Roller Shutter */}
                <div className="space-y-2 border-t border-[#E5E2DC] pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                      Roller Shutter
                    </span>
                    <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                      {(
                        [
                          ['none', 'Off'],
                          ['roller_shutter', 'On'],
                        ] as const
                      ).map(([covVal, lbl]) => {
                        const active = (selectedOpening.windowCoveringType ?? 'none') === covVal;
                        return (
                          <button
                            key={covVal}
                            type="button"
                            disabled={isLocked}
                            onClick={() =>
                              updateOpening(selectedOpening.id, {
                                windowCoveringType: covVal,
                                windowCoveringOpenPct:
                                  covVal === 'none'
                                    ? undefined
                                    : (selectedOpening.windowCoveringOpenPct ?? 50),
                              })
                            }
                            className={`rounded px-2.5 py-0.5 text-[11px] font-medium disabled:opacity-55 ${
                              active
                                ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                                : 'text-[#57534E]'
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {selectedOpening.windowCoveringType === 'roller_shutter' && (
                    <>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11.5px]">
                          <span className="font-medium text-[#57534E]">Open Position</span>
                          <span className="font-mono-num font-semibold text-[#18181B]">
                            {selectedOpening.windowCoveringOpenPct ?? 50}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={selectedOpening.windowCoveringOpenPct ?? 50}
                          onChange={(e) =>
                            updateOpening(selectedOpening.id, {
                              windowCoveringOpenPct: Number(e.target.value),
                            })
                          }
                          className="h-1.5 w-full cursor-pointer accent-[#2F5FD0]"
                        />
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              [0, 'Closed'],
                              [50, 'Half'],
                              [100, 'Open'],
                            ] as const
                          ).map(([pct, lbl]) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() =>
                                updateOpening(selectedOpening.id, {
                                  windowCoveringOpenPct: pct,
                                })
                              }
                              className={`rounded border py-0.5 text-[10px] font-medium ${
                                (selectedOpening.windowCoveringOpenPct ?? 50) === pct
                                  ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                                  : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E] hover:bg-[#EFECE6]'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-medium text-[#57534E]">Shutter Color</span>
                        <div className="flex items-center gap-1">
                          {['#F4F2EE', '#E4DDD2', '#C8C6C2', '#3A3835', '#A67C52'].map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              disabled={isLocked}
                              title={hex}
                              onClick={() =>
                                updateOpening(selectedOpening.id, {
                                  windowCoveringColorHex: hex,
                                })
                              }
                              className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 disabled:opacity-45 ${
                                (selectedOpening.windowCoveringColorHex ?? '#E4DDD2').toLowerCase() ===
                                hex.toLowerCase()
                                  ? 'ring-2 ring-[#2F5FD0] ring-offset-1'
                                  : 'border-[#D4D0C7]'
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                          <input
                            type="color"
                            disabled={isLocked}
                            aria-label="Custom shutter color"
                            value={selectedOpening.windowCoveringColorHex ?? '#E4DDD2'}
                            onChange={(e) =>
                              updateOpening(selectedOpening.id, {
                                windowCoveringColorHex: e.target.value,
                              })
                            }
                            className="h-5 w-5 cursor-pointer rounded border border-[#E5E2DC] bg-transparent p-0 disabled:opacity-45"
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <div className="space-y-1.5">
                  <input
                    type="text"
                    disabled={isLocked || matchingWindowPhoto}
                    value={windowAiHint}
                    onChange={(e) => setWindowAiHint(e.target.value)}
                    placeholder="Optional AI hint (e.g. single swing, 3-panel slider, frosted)"
                    className="w-full rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-2 py-1 text-[11px] text-[#18181B] placeholder:text-[#8C877E] focus:border-[#2F5FD0] focus:outline-none disabled:opacity-55"
                  />
                  <label
                    className={`flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#2F5FD0]/35 bg-[#EDF2FA] py-1.5 text-[12px] font-semibold text-[#2F5FD0] transition-colors hover:bg-[#DCE7FD] ${
                      isLocked || matchingWindowPhoto ? 'pointer-events-none opacity-55' : ''
                    }`}
                  >
                    {matchingWindowPhoto ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {matchingWindowPhoto ? 'Matching window from photo…' : 'AI Match Window from Photo'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isLocked || matchingWindowPhoto}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setMatchingWindowPhoto(true);
                        try {
                          const uploaded = await apiClient.uploadPhoto(file, file.name || 'window.jpg');
                          const match = await apiClient.matchWindowFromPhoto({
                            photoUrl: uploaded.url,
                            hintText: windowAiHint.trim() || undefined,
                          });
                          updateOpening(selectedOpening.id, {
                            windowStyle: match.windowStyle,
                            windowPanelCount: match.windowPanelCount,
                            windowMullionStyle: match.windowMullionStyle,
                            windowGlassType: match.windowGlassType,
                            frameColorHex: match.frameColorHex,
                            sillColorHex: match.sillColorHex ?? selectedOpening.sillColorHex,
                            frameThicknessMm:
                              match.frameThicknessMm ?? selectedOpening.frameThicknessMm,
                            windowCoveringType:
                              match.windowCoveringType ?? selectedOpening.windowCoveringType,
                            windowCoveringOpenPct:
                              match.windowCoveringOpenPct ?? selectedOpening.windowCoveringOpenPct,
                            windowCoveringColorHex:
                              match.windowCoveringColorHex ?? selectedOpening.windowCoveringColorHex,
                          });
                          const styleLbl =
                            match.windowStyle === 'casement'
                              ? `Swing (${match.windowPanelCount})`
                              : match.windowStyle === 'sliding'
                                ? `Slide (${match.windowPanelCount})`
                                : match.windowStyle === 'awning'
                                  ? 'Tilt'
                                  : 'Fixed';
                          const summaryLabel = `${styleLbl} · ${match.windowGlassType} · Frame ${
                            match.frameThicknessMm
                              ? `${(match.frameThicknessMm / 10).toFixed(1)} cm`
                              : match.frameColorHex
                          }${match.windowCoveringType === 'roller_shutter' ? ' · Shutter' : ''}`;
                          setLastWindowMatchSummary({
                            openingId: selectedOpening.id,
                            label: summaryLabel,
                            frameColorHex: match.frameColorHex,
                            reasoning: match.reasoning,
                          });
                          pushToast('success', `AI Applied: ${summaryLabel}`);
                        } catch (err) {
                          pushToast(
                            'error',
                            err instanceof Error ? err.message : 'Window photo match failed.',
                          );
                        } finally {
                          setMatchingWindowPhoto(false);
                        }
                      }}
                    />
                  </label>
                  {lastWindowMatchSummary &&
                    lastWindowMatchSummary.openingId === selectedOpening.id && (
                      <div className="space-y-1.5 rounded-lg border border-[#1E7F5C]/30 bg-[#1E7F5C]/8 p-2 text-[11px]">
                        <div className="flex items-center gap-1.5 font-semibold text-[#1E7F5C]">
                          <span
                            className="h-3 w-3 shrink-0 rounded-sm border border-[#18181B]/20"
                            style={{ backgroundColor: lastWindowMatchSummary.frameColorHex }}
                          />
                          <span>Applied: {lastWindowMatchSummary.label}</span>
                        </div>
                        {lastWindowMatchSummary.reasoning && (
                          <p className="text-[10.5px] leading-snug text-[#57534E]">
                            {lastWindowMatchSummary.reasoning}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setWindowPresetName(lastWindowMatchSummary.label.split(' · ')[0] ?? 'Matched Window');
                            setSavingWindowPreset(true);
                          }}
                          className="text-[10.5px] font-semibold text-[#2F5FD0] hover:underline"
                        >
                          + Save this match to My Windows
                        </button>
                      </div>
                    )}
                </div>

                {/* My Windows (Reusable Saved Presets) */}
                <div className="space-y-2 border-t border-[#E5E2DC] pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                      My Windows ({windowPresets.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const st = selectedOpening.windowStyle ?? 'sliding';
                        const cnt = selectedOpening.windowPanelCount ?? 2;
                        setWindowPresetName(
                          st === 'sliding'
                            ? `${cnt}-Panel Slider`
                            : st === 'casement'
                              ? 'Casement Window'
                              : st === 'awning'
                                ? 'Tilt Window'
                                : 'Picture Window',
                        );
                        setSavingWindowPreset((v) => !v);
                      }}
                      className="text-[11px] font-semibold text-[#2F5FD0] hover:underline"
                    >
                      {savingWindowPreset ? 'Cancel' : '+ Save Current'}
                    </button>
                  </div>

                  {savingWindowPreset && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const name = windowPresetName.trim();
                        if (!name) return;
                        await saveWindowPreset({
                          name,
                          windowStyle: selectedOpening.windowStyle ?? 'sliding',
                          windowPanelCount: selectedOpening.windowPanelCount ?? 2,
                          windowMullionStyle: selectedOpening.windowMullionStyle ?? 'none',
                          windowGlassType: selectedOpening.windowGlassType ?? 'clear',
                          frameColorHex: selectedOpening.frameColorHex ?? '#4B4843',
                          sillColorHex: selectedOpening.sillColorHex,
                          frameThicknessMm:
                            selectedOpening.frameThicknessMm ?? DEFAULT_WINDOW_FRAME_THICKNESS_MM,
                          windowCoveringType: selectedOpening.windowCoveringType ?? 'none',
                          windowCoveringOpenPct: selectedOpening.windowCoveringOpenPct,
                          windowCoveringColorHex: selectedOpening.windowCoveringColorHex,
                          widthMm: selectedOpening.widthMm,
                          heightMm: selectedOpening.heightMm,
                          sillHeightMm: selectedOpening.sillHeightMm,
                        });
                        setSavingWindowPreset(false);
                        setWindowPresetName('');
                      }}
                      className="flex gap-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={windowPresetName}
                        onChange={(e) => setWindowPresetName(e.target.value)}
                        placeholder="e.g. Living Room 3-Panel"
                        className="min-w-0 flex-1 rounded-md border border-[#2F5FD0] bg-white px-2 py-1 text-[11.5px] text-[#18181B]"
                      />
                      <button
                        type="submit"
                        className="rounded-md bg-[#1C1917] px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        Save
                      </button>
                    </form>
                  )}

                  {windowPresets.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {windowPresets.map((preset) => (
                        <div
                          key={preset.id}
                          className="inline-flex items-center gap-1 rounded-full border border-[#E5E2DC] bg-[#F7F6F3] py-0.5 pr-1 pl-1.5 text-[11px]"
                        >
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() =>
                              updateOpening(selectedOpening.id, {
                                windowStyle: preset.windowStyle,
                                windowPanelCount: preset.windowPanelCount,
                                windowMullionStyle: preset.windowMullionStyle,
                                windowGlassType: preset.windowGlassType,
                                frameColorHex: preset.frameColorHex,
                                sillColorHex: preset.sillColorHex,
                                frameThicknessMm:
                                  preset.frameThicknessMm ?? DEFAULT_WINDOW_FRAME_THICKNESS_MM,
                                windowCoveringType: preset.windowCoveringType ?? 'none',
                                windowCoveringOpenPct: preset.windowCoveringOpenPct,
                                windowCoveringColorHex: preset.windowCoveringColorHex,
                              })
                            }
                            className="inline-flex items-center gap-1.5 font-medium text-[#18181B] hover:text-[#2F5FD0] disabled:opacity-45"
                            title={`Apply ${preset.name} (${preset.windowStyle} · ${preset.windowPanelCount}p)`}
                          >
                            <span
                              className="h-3 w-3 rounded-sm border-2"
                              style={{
                                backgroundColor:
                                  preset.windowGlassType === 'tinted'
                                    ? '#556573'
                                    : preset.windowGlassType === 'frosted'
                                      ? '#E5ECF0'
                                      : '#DCEEFB',
                                borderColor: preset.frameColorHex,
                              }}
                            />
                            <span className="max-w-[110px] truncate">{preset.name}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${preset.name}`}
                            onClick={() => void deleteWindowPreset(preset.id)}
                            className="rounded-full p-0.5 text-[#8C877E] hover:bg-[#EFECE6] hover:text-[#C83232]"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#8C877E]">
                      Save a matched or customized window to reuse across rooms.
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      applyWindowStyleToAllFloorWindows({
                        windowStyle: selectedOpening.windowStyle ?? 'sliding',
                        windowPanelCount: selectedOpening.windowPanelCount ?? 2,
                        windowMullionStyle: selectedOpening.windowMullionStyle ?? 'none',
                        windowGlassType: selectedOpening.windowGlassType ?? 'clear',
                        frameColorHex: selectedOpening.frameColorHex ?? '#4B4843',
                        sillColorHex: selectedOpening.sillColorHex,
                        frameThicknessMm:
                          selectedOpening.frameThicknessMm ?? DEFAULT_WINDOW_FRAME_THICKNESS_MM,
                        windowCoveringType: selectedOpening.windowCoveringType ?? 'none',
                        windowCoveringOpenPct: selectedOpening.windowCoveringOpenPct,
                        windowCoveringColorHex: selectedOpening.windowCoveringColorHex,
                      })
                    }
                    className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] py-1.5 text-[11px] font-medium text-[#57534E] hover:bg-[#EFECE6] hover:text-[#18181B]"
                  >
                    Apply Style to All Unlocked Windows on Floor
                  </button>
                </div>
              </div>
            )}

            <div className="border-t border-[#E5E2DC] pt-3.5">
              <button
                type="button"
                disabled={isLocked}
                onClick={() => deleteOpening(selectedOpening.id)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#C83232]/25 bg-[#C83232]/8 py-2 text-[12.5px] font-medium text-[#C83232] hover:bg-[#C83232]/15 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete {selectedOpening.kind}
              </button>
            </div>
          </>
        )}

        {selectedStair && (() => {
          const metrics = computeStairMetrics(selectedStair);
          const toneClass =
            metrics.ergonomics === 'comfortable'
              ? 'bg-[#1E7F5C]/10 text-[#1E7F5C] border-[#1E7F5C]/25'
              : metrics.ergonomics === 'steep'
                ? 'bg-[#B45309]/10 text-[#B45309] border-[#B45309]/25'
                : 'bg-[#2F5FD0]/10 text-[#2F5FD0] border-[#2F5FD0]/25';

          return (
            <>
              <div className="space-y-2.5">
                <LengthInput
                  label="Width"
                  valueMm={selectedStair.widthMm}
                  unitSystem={unit}
                  minMm={600}
                  maxMm={3000}
                  stepMm={50}
                  disabled={isLocked}
                  onChangeMm={(mm) => updateStair(selectedStair.id, { widthMm: mm })}
                />
                <LengthInput
                  label="Total Run"
                  valueMm={selectedStair.runMm}
                  unitSystem={unit}
                  minMm={1200}
                  maxMm={12_000}
                  stepMm={100}
                  disabled={isLocked}
                  onChangeMm={(mm) => updateStair(selectedStair.id, { runMm: mm })}
                />
                <LengthInput
                  label="Total Rise"
                  valueMm={selectedStair.riseMm}
                  unitSystem={unit}
                  minMm={1000}
                  maxMm={6000}
                  stepMm={50}
                  disabled={isLocked}
                  onChangeMm={(mm) => updateStair(selectedStair.id, { riseMm: mm })}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#57534E]">Risers</span>
                  <input
                    type="number"
                    min={2}
                    max={40}
                    disabled={isLocked}
                    value={selectedStair.riserCount}
                    onChange={(e) =>
                      updateStair(selectedStair.id, {
                        riserCount: Math.max(2, Number(e.target.value) || 14),
                      })
                    }
                    className="font-mono-num w-[112px] rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-right text-[12.5px] font-medium text-[#18181B] disabled:cursor-not-allowed disabled:opacity-55"
                  />
                </div>
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() =>
                    updateStair(selectedStair.id, {
                      rotationDeg: (selectedStair.rotationDeg + 90) % 360,
                    })
                  }
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] py-1.5 text-[12px] font-medium text-[#18181B] hover:bg-[#EFECE6] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Rotate 90° ({Math.round(selectedStair.rotationDeg)}°)
                </button>
              </div>

              <label
                className={`flex items-center justify-between border-t border-[#E5E2DC] pt-3 text-[12px] text-[#18181B] ${
                  isLocked ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
                }`}
              >
                <span>Auto-Cut Slab Above</span>
                <input
                  type="checkbox"
                  disabled={isLocked}
                  checked={selectedStair.autoCutSlabAbove}
                  onChange={(e) =>
                    updateStair(selectedStair.id, { autoCutSlabAbove: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#1C1917]"
                />
              </label>

              {/* Blondel Ergonomics Live Card */}
              <div className={`space-y-1.5 rounded-lg border p-3 ${toneClass}`}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.05em]">
                    Blondel Ergonomics
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold capitalize">
                    {metrics.ergonomics === 'comfortable' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    )}
                    {metrics.ergonomics}
                  </span>
                </div>
                <div className="font-mono-num grid grid-cols-2 gap-1 text-[11px]">
                  <span>Riser: {formatLength(Math.round(metrics.riserHeightMm), unit)}</span>
                  <span>Tread: {formatLength(Math.round(metrics.treadDepthMm), unit)}</span>
                  <span>Slope: {metrics.slopeAngleDeg}°</span>
                  <span>2R+T: {Math.round(metrics.blondelValueMm)} mm</span>
                </div>
              </div>

              <div className="border-t border-[#E5E2DC] pt-3.5">
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => deleteStair(selectedStair.id)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#C83232]/25 bg-[#C83232]/8 py-2 text-[12.5px] font-medium text-[#C83232] hover:bg-[#C83232]/15 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Stair
                </button>
              </div>
            </>
          );
        })()}

        {selectedCutout && (
          <>
            <div className="space-y-2.5">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#57534E]">Label</label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={selectedCutout.label ?? 'Slab Opening'}
                  onChange={(e) => updateSlabCutout(selectedCutout.id, { label: e.target.value })}
                  className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1 text-[12.5px] font-medium text-[#18181B] disabled:cursor-not-allowed disabled:opacity-55"
                />
              </div>
              <LengthInput
                label="Width"
                valueMm={selectedCutout.widthMm}
                unitSystem={unit}
                minMm={300}
                maxMm={15_000}
                stepMm={50}
                disabled={isLocked}
                onChangeMm={(mm) => updateSlabCutout(selectedCutout.id, { widthMm: mm })}
              />
              <LengthInput
                label="Depth"
                valueMm={selectedCutout.depthMm}
                unitSystem={unit}
                minMm={300}
                maxMm={15_000}
                stepMm={50}
                disabled={isLocked}
                onChangeMm={(mm) => updateSlabCutout(selectedCutout.id, { depthMm: mm })}
              />
              <button
                type="button"
                disabled={isLocked}
                onClick={() =>
                  updateSlabCutout(selectedCutout.id, {
                    rotationDeg: (selectedCutout.rotationDeg + 90) % 360,
                  })
                }
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] py-1.5 text-[12px] font-medium text-[#18181B] hover:bg-[#EFECE6] disabled:cursor-not-allowed disabled:opacity-55"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate 90° ({Math.round(selectedCutout.rotationDeg)}°)
              </button>
            </div>

            <div className="border-t border-[#E5E2DC] pt-3.5">
              <button
                type="button"
                disabled={isLocked}
                onClick={() => deleteSlabCutout(selectedCutout.id)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#C83232]/25 bg-[#C83232]/8 py-2 text-[12.5px] font-medium text-[#C83232] hover:bg-[#C83232]/15 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Cutout
              </button>
            </div>
          </>
        )}

        {selectedRoom && (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#57534E]">
                Room Name
              </label>
              <input
                type="text"
                value={roomNameDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setRoomNameDraft(val);
                  if (val.trim()) {
                    setRoomName(selectedRoom.id, val, selectedRoom.centroid);
                  }
                }}
                onBlur={() => {
                  const trimmed = roomNameDraft.trim();
                  if (trimmed) {
                    setRoomNameDraft(trimmed);
                    setRoomName(selectedRoom.id, trimmed, selectedRoom.centroid);
                  } else {
                    setRoomNameDraft(selectedRoom.name);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[13px] font-medium text-[#18181B] focus:border-[#2F5FD0] focus:bg-[#FFFFFF]"
              />
            </div>

            <div className="space-y-2 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3]/80 p-3">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-[#57534E]">Floor Area</span>
                <span className="font-mono-num font-semibold text-[#18181B]">
                  {formatArea(selectedRoom.areaMm2, unit)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-[#57534E]">Perimeter</span>
                <span className="font-mono-num font-semibold text-[#18181B]">
                  {formatLength(Math.round(selectedRoom.perimeterMm), unit)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                setFocusedRoomId(focusedRoomId === selectedRoom.id ? null : selectedRoom.id)
              }
              className={`flex w-full items-center justify-center gap-1.5 rounded-lg border py-2 text-[12.5px] font-semibold transition-colors ${
                focusedRoomId === selectedRoom.id
                  ? 'border-[#2F5FD0]/40 bg-[#EDF2FA] text-[#2F5FD0] hover:bg-[#DCE7FD]'
                  : 'border-[#1C1917] bg-[#1C1917] text-white hover:bg-[#292524]'
              }`}
            >
              <Focus className="h-3.5 w-3.5" />
              {focusedRoomId === selectedRoom.id ? 'Show Whole Floor' : 'Isolate & Edit Room'}
            </button>

            {/* Phase 4: Room Floor & Matched Baseboard Finishes */}
            {(() => {
              const ov = activeFloor.roomOverrides.find(
                (r) =>
                  r.id === selectedRoom.id ||
                  Math.hypot(r.anchor.x - selectedRoom.centroid.x, r.anchor.z - selectedRoom.centroid.z) < 400,
              );
              return (
                <div className="space-y-2.5 border-t border-[#E5E2DC] pt-3">
                  <div className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                    Floor &amp; Baseboard Finishes
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px] font-medium text-[#57534E]">
                      Floor Surface
                    </label>
                    <select
                      value={ov?.floorMaterialId ?? ''}
                      onChange={(e) =>
                        setRoomFinish(selectedRoom.id, selectedRoom.centroid, {
                          floorMaterialId: e.target.value || undefined,
                        })
                      }
                      className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1.5 text-[12px] text-[#18181B]"
                    >
                      <option value="">Default Warm Concrete</option>
                      {materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.tileWidthMm / 10}×{m.tileHeightMm / 10} cm)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px] font-medium text-[#57534E]">
                      Baseboard / Skirting
                    </label>
                    <select
                      value={ov?.baseboardMaterialId ?? ''}
                      onChange={(e) =>
                        setRoomFinish(selectedRoom.id, selectedRoom.centroid, {
                          baseboardMaterialId: e.target.value || undefined,
                          baseboardHeightMm: ov?.baseboardHeightMm ?? 80,
                        })
                      }
                      className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1.5 text-[12px] text-[#18181B]"
                    >
                      <option value="">Match Floor Tile</option>
                      {materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11.5px] text-[#57534E]">
                      <span>Baseboard Height</span>
                      <span className="font-mono text-[11px] tabular-nums text-[#18181B]">
                        {(ov?.baseboardHeightMm ?? 0) === 0
                          ? 'None'
                          : `${(ov?.baseboardHeightMm ?? 80) / 10} cm`}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {[0, 60, 80, 100, 120].map((mm) => (
                        <button
                          key={mm}
                          type="button"
                          onClick={() =>
                            setRoomFinish(selectedRoom.id, selectedRoom.centroid, {
                              baseboardHeightMm: mm,
                            })
                          }
                          className={`rounded border py-1 font-mono text-[10.5px] tabular-nums ${
                            (ov?.baseboardHeightMm ?? 0) === mm
                              ? 'border-[#2F5FD0] bg-[#EDF2FA] font-semibold text-[#2F5FD0]'
                              : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E]'
                          }`}
                        >
                          {mm === 0 ? 'Off' : `${mm / 10}`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Room Ceiling height + material */}
                  <div className="space-y-2 border-t border-[#E5E2DC] pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                        Ceiling
                      </span>
                      {ov?.ceilingHeightMm !== undefined && (
                        <button
                          type="button"
                          onClick={() =>
                            setRoomFinish(selectedRoom.id, selectedRoom.centroid, {
                              ceilingHeightMm: undefined,
                            })
                          }
                          className="text-[10.5px] font-medium text-[#2F5FD0] hover:underline"
                        >
                          Use floor default ({formatLength(activeFloor.ceilingHeightMm, unit)})
                        </button>
                      )}
                    </div>
                    <LengthInput
                      label={ov?.ceilingHeightMm !== undefined ? 'Ceiling Height' : 'Ceiling Height (floor default)'}
                      valueMm={ov?.ceilingHeightMm ?? activeFloor.ceilingHeightMm}
                      unitSystem={unit}
                      minMm={1800}
                      maxMm={6000}
                      stepMm={10}
                      onChangeMm={(mm) =>
                        setRoomFinish(selectedRoom.id, selectedRoom.centroid, {
                          ceilingHeightMm: mm === activeFloor.ceilingHeightMm ? undefined : Math.round(mm),
                        })
                      }
                    />
                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[#57534E]">
                        Ceiling Material
                      </label>
                      <select
                        value={ov?.ceilingMaterialId ?? ''}
                        onChange={(e) =>
                          setRoomFinish(selectedRoom.id, selectedRoom.centroid, {
                            ceilingMaterialId: e.target.value || undefined,
                          })
                        }
                        className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1.5 text-[12px] text-[#18181B]"
                      >
                        <option value="">Default White Plaster</option>
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <p className="text-[10.5px] leading-snug text-[#8C877E]">
                      Ceilings show in Walk mode (Display → Ceilings). Paint them directly with the Materials brush.
                    </p>
                  </div>

                  {/* Per-Room Wall & Pillar Tile / Finish Zone */}
                  {(() => {
                    const roomWallZones = activeFloor.walls.flatMap((w) =>
                      (w.finishZones ?? []).filter((z) => z.roomId === selectedRoom.id),
                    );
                    const roomColZones = (activeFloor.columns ?? []).flatMap((c) =>
                      (c.finishZones ?? []).filter((z) => z.roomId === selectedRoom.id),
                    );
                    const appliedCount = roomWallZones.length + roomColZones.length;
                    const effectiveMatId =
                      roomZoneMaterialId ||
                      materials.find((m) => m.category === 'tile' || m.category === 'stone')?.id ||
                      materials[0]?.id ||
                      '';
                    return (
                      <div className="space-y-2 border-t border-[#E5E2DC] pt-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                            Room Wall &amp; Pillar Tile
                          </span>
                          {appliedCount > 0 && (
                            <span className="font-mono text-[10px] tabular-nums text-[#2F5FD0]">
                              {roomWallZones.length}w{roomColZones.length > 0 ? ` · ${roomColZones.length}p` : ''}
                            </span>
                          )}
                        </div>
                        <select
                          aria-label="Room wall tile material"
                          value={effectiveMatId}
                          onChange={(e) => setRoomZoneMaterialId(e.target.value)}
                          className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1.5 text-[12px] text-[#18181B]"
                        >
                          {materials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({m.tileWidthMm / 10}×{m.tileHeightMm / 10} cm)
                            </option>
                          ))}
                        </select>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['Bath 0–210', 0, Math.min(2100, activeFloor.ceilingHeightMm)],
                              ['Half 0–120', 0, Math.min(1200, activeFloor.ceilingHeightMm)],
                              ['Full Height', 0, activeFloor.ceilingHeightMm],
                            ] as const
                          ).map(([lbl, fMm, tMm]) => (
                            <button
                              key={lbl}
                              type="button"
                              onClick={() => {
                                setRoomZoneFromMm(fMm);
                                setRoomZoneToMm(tMm);
                              }}
                              className={`rounded border py-1 text-[10px] font-medium ${
                                roomZoneFromMm === fMm && roomZoneToMm === tMm
                                  ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                                  : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E]'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <LengthInput
                            label="From"
                            valueMm={roomZoneFromMm}
                            unitSystem={unit}
                            minMm={0}
                            maxMm={Math.max(0, roomZoneToMm - 10)}
                            stepMm={50}
                            onChangeMm={(mm) => setRoomZoneFromMm(mm)}
                          />
                          <LengthInput
                            label="To"
                            valueMm={roomZoneToMm}
                            unitSystem={unit}
                            minMm={roomZoneFromMm + 10}
                            maxMm={activeFloor.ceilingHeightMm}
                            stepMm={50}
                            onChangeMm={(mm) => setRoomZoneToMm(mm)}
                          />
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={!effectiveMatId}
                            onClick={() =>
                              applyRoomWallFinishZone(selectedRoom, {
                                materialId: effectiveMatId,
                                fromHeightMm: roomZoneFromMm,
                                toHeightMm: roomZoneToMm,
                              })
                            }
                            className="flex-1 rounded-md bg-[#1C1917] px-2.5 py-1.5 text-[11.5px] font-semibold text-white hover:bg-[#292524] disabled:opacity-45"
                          >
                            {appliedCount > 0 ? 'Update Room Walls & Pillars' : 'Apply to Room Walls & Pillars'}
                          </button>
                          {appliedCount > 0 && (
                            <button
                              type="button"
                              onClick={() => clearRoomWallFinishZones(selectedRoom.id)}
                              className="rounded-md border border-[#C83232]/25 bg-[#C83232]/8 px-2.5 py-1.5 text-[11px] font-semibold text-[#C83232] hover:bg-[#C83232]/15"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <p className="text-[10.5px] leading-snug text-[#8C877E]">
                          Applies to every wall face &amp; pillar facing this room (clipped at room corners). You can still edit any individual wall or pillar afterward.
                        </p>
                      </div>
                    );
                  })()}
                </div>
              );
            })()}
          </div>
        )}

        {/* Phase 4: Structural Column Inspector */}
        {selectedColumn && (
          <div className="space-y-3.5">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#57534E]">Label</label>
              <input
                type="text"
                disabled={isLocked}
                value={selectedColumn.label ?? ''}
                onChange={(e) => updateStructuralColumn(selectedColumn.id, { label: e.target.value })}
                className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px] text-[#18181B]"
              />
            </div>
            <LengthInput
              label="Width"
              valueMm={selectedColumn.widthMm}
              unitSystem={unit}
              minMm={100}
              maxMm={3000}
              stepMm={50}
              disabled={isLocked}
              onChangeMm={(mm) => updateStructuralColumn(selectedColumn.id, { widthMm: mm })}
            />
            <LengthInput
              label="Depth"
              valueMm={selectedColumn.depthMm}
              unitSystem={unit}
              minMm={100}
              maxMm={3000}
              stepMm={50}
              disabled={isLocked}
              onChangeMm={(mm) => updateStructuralColumn(selectedColumn.id, { depthMm: mm })}
            />
            <LengthInput
              label="Height"
              valueMm={selectedColumn.heightMm}
              unitSystem={unit}
              minMm={500}
              maxMm={6000}
              stepMm={50}
              disabled={isLocked}
              onChangeMm={(mm) => updateStructuralColumn(selectedColumn.id, { heightMm: mm })}
            />
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#57534E]">Material Finish</label>
              <select
                disabled={isLocked}
                value={selectedColumn.materialId ?? ''}
                onChange={(e) =>
                  updateStructuralColumn(selectedColumn.id, {
                    materialId: e.target.value || undefined,
                  })
                }
                className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1.5 text-[12px] text-[#18181B]"
              >
                <option value="">Default Concrete</option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Partial-height Tile / Finish Zones on Pillar */}
            <div className="space-y-2 border-t border-[#E5E2DC] pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                  Tile / Finish Zones ({selectedColumn.finishZones?.length ?? 0})
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isLocked || materials.length === 0}
                  onClick={() => {
                    const defaultMat =
                      materials.find((m) => m.category === 'tile' || m.category === 'stone') ??
                      materials[0];
                    if (!defaultMat) return;
                    const nextZones = [
                      ...(selectedColumn.finishZones ?? []),
                      {
                        id: `cz-${crypto.randomUUID().slice(0, 8)}`,
                        materialId: defaultMat.id,
                        fromHeightMm: 0,
                        toHeightMm: Math.min(2100, selectedColumn.heightMm),
                      },
                    ];
                    updateStructuralColumn(selectedColumn.id, { finishZones: nextZones });
                  }}
                  className="rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 text-[10.5px] font-semibold text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0] disabled:opacity-45"
                >
                  + Bath Tile (0–210)
                </button>
                <button
                  type="button"
                  disabled={isLocked || materials.length === 0}
                  onClick={() => {
                    const defaultMat =
                      materials.find((m) => m.category === 'tile' || m.category === 'stone') ??
                      materials[0];
                    if (!defaultMat) return;
                    const nextZones = [
                      ...(selectedColumn.finishZones ?? []),
                      {
                        id: `cz-${crypto.randomUUID().slice(0, 8)}`,
                        materialId: defaultMat.id,
                        fromHeightMm: 0,
                        toHeightMm: Math.min(1200, selectedColumn.heightMm),
                      },
                    ];
                    updateStructuralColumn(selectedColumn.id, { finishZones: nextZones });
                  }}
                  className="rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 text-[10.5px] font-semibold text-[#18181B] hover:border-[#2F5FD0] hover:text-[#2F5FD0] disabled:opacity-45"
                >
                  + Wainscot (0–120)
                </button>
              </div>

              {(selectedColumn.finishZones ?? []).map((zone) => (
                <div
                  key={zone.id}
                  className="space-y-2 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] p-2"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10.5px] font-semibold text-[#57534E]">
                      All 4 Faces
                    </span>
                    <button
                      type="button"
                      disabled={isLocked}
                      title="Remove finish zone"
                      onClick={() =>
                        updateStructuralColumn(selectedColumn.id, {
                          finishZones: (selectedColumn.finishZones ?? []).filter(
                            (z) => z.id !== zone.id,
                          ),
                        })
                      }
                      className="rounded p-1 text-[#8C877E] hover:bg-[#EFECE6] hover:text-[#C83232] disabled:opacity-45"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>

                  <select
                    aria-label="Pillar zone material"
                    disabled={isLocked}
                    value={zone.materialId}
                    onChange={(e) =>
                      updateStructuralColumn(selectedColumn.id, {
                        finishZones: (selectedColumn.finishZones ?? []).map((z) =>
                          z.id === zone.id ? { ...z, materialId: e.target.value } : z,
                        ),
                      })
                    }
                    className="w-full rounded-md border border-[#E5E2DC] bg-[#FFFFFF] px-2 py-1 text-[11.5px] font-medium text-[#18181B]"
                  >
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-cols-2 gap-1.5">
                    <LengthInput
                      label="From"
                      valueMm={zone.fromHeightMm}
                      unitSystem={unit}
                      minMm={0}
                      maxMm={Math.max(0, zone.toHeightMm - 10)}
                      stepMm={50}
                      disabled={isLocked}
                      onChangeMm={(mm) =>
                        updateStructuralColumn(selectedColumn.id, {
                          finishZones: (selectedColumn.finishZones ?? []).map((z) =>
                            z.id === zone.id ? { ...z, fromHeightMm: mm } : z,
                          ),
                        })
                      }
                    />
                    <LengthInput
                      label="To"
                      valueMm={zone.toHeightMm}
                      unitSystem={unit}
                      minMm={zone.fromHeightMm + 10}
                      maxMm={selectedColumn.heightMm}
                      stepMm={50}
                      disabled={isLocked}
                      onChangeMm={(mm) =>
                        updateStructuralColumn(selectedColumn.id, {
                          finishZones: (selectedColumn.finishZones ?? []).map((z) =>
                            z.id === zone.id ? { ...z, toHeightMm: mm } : z,
                          ),
                        })
                      }
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[#57534E]">Baseboard</span>
              <div className="flex rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-0.5">
                {(
                  [
                    [true, 'Auto (Room)'],
                    [false, 'Off'],
                  ] as const
                ).map(([enVal, lbl]) => (
                  <button
                    key={lbl}
                    type="button"
                    disabled={isLocked}
                    onClick={() =>
                      updateStructuralColumn(selectedColumn.id, { baseboardEnabled: enVal })
                    }
                    className={`rounded px-2 py-0.5 text-[11px] font-medium disabled:opacity-55 ${
                      (selectedColumn.baseboardEnabled !== false) === enVal
                        ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                        : 'text-[#57534E]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-[#8C877E]">Tip: Use Arrow keys to nudge pillar position.</p>
            <div className="border-t border-[#E5E2DC] pt-3">
              <button
                type="button"
                disabled={isLocked}
                onClick={() => deleteStructuralColumn(selectedColumn.id)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#C83232]/25 bg-[#C83232]/8 py-2 text-[12.5px] font-medium text-[#C83232] hover:bg-[#C83232]/15 disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Pillar
              </button>
            </div>
          </div>
        )}

        {/* Phase 4: Dropped Ceiling / Soffit Inspector */}
        {selectedSoffit && (
          <div className="space-y-3.5">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#57534E]">Zone Name</label>
              <input
                type="text"
                disabled={isLocked}
                value={selectedSoffit.name}
                onChange={(e) => updateDroppedCeiling(selectedSoffit.id, { name: e.target.value })}
                className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px] text-[#18181B]"
              />
            </div>
            <LengthInput
              label="Clear Height (Under Soffit)"
              valueMm={selectedSoffit.ceilingHeightMm}
              unitSystem={unit}
              minMm={1800}
              maxMm={Math.max(1900, activeFloor.ceilingHeightMm - 50)}
              stepMm={50}
              disabled={isLocked}
              onChangeMm={(mm) => updateDroppedCeiling(selectedSoffit.id, { ceilingHeightMm: mm })}
            />
            <LengthInput
              label="Width"
              valueMm={selectedSoffit.widthMm}
              unitSystem={unit}
              minMm={200}
              maxMm={15000}
              stepMm={100}
              disabled={isLocked}
              onChangeMm={(mm) => updateDroppedCeiling(selectedSoffit.id, { widthMm: mm })}
            />
            <LengthInput
              label="Depth"
              valueMm={selectedSoffit.depthMm}
              unitSystem={unit}
              minMm={200}
              maxMm={15000}
              stepMm={100}
              disabled={isLocked}
              onChangeMm={(mm) => updateDroppedCeiling(selectedSoffit.id, { depthMm: mm })}
            />
            <p className="text-[11px] text-[#8C877E]">Tip: Use Arrow keys to reposition soffit zone.</p>
            <div className="border-t border-[#E5E2DC] pt-3">
              <button
                type="button"
                disabled={isLocked}
                onClick={() => deleteDroppedCeiling(selectedSoffit.id)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#C83232]/25 bg-[#C83232]/8 py-2 text-[12.5px] font-medium text-[#C83232] hover:bg-[#C83232]/15 disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Soffit
              </button>
            </div>
          </div>
        )}

        {/* Phase 4: Indoor Light Fixture Inspector */}
        {selectedLight && (
          <div className="space-y-3.5">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#57534E]">Fixture Name</label>
              <input
                type="text"
                disabled={isLocked}
                value={selectedLight.name}
                onChange={(e) => updateLightFixture(selectedLight.id, { name: e.target.value })}
                className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px] text-[#18181B]"
              />
            </div>
            <label className="flex items-center justify-between text-[12px] font-medium text-[#18181B]">
              <span>Fixture Enabled</span>
              <input
                type="checkbox"
                checked={selectedLight.enabled}
                onChange={(e) => updateLightFixture(selectedLight.id, { enabled: e.target.checked })}
                className="accent-[#2F5FD0]"
              />
            </label>
            <div>
              <div className="mb-1 flex items-center justify-between text-[12px] text-[#57534E]">
                <span>Color Temperature</span>
                <span className="font-mono text-[11.5px] tabular-nums text-[#18181B]">
                  {selectedLight.kelvin}K
                </span>
              </div>
              <input
                type="range"
                min={2200}
                max={6000}
                step={100}
                disabled={isLocked}
                value={selectedLight.kelvin}
                onChange={(e) => updateLightFixture(selectedLight.id, { kelvin: Number(e.target.value) })}
                className="w-full accent-[#2F5FD0]"
              />
              <div className="mt-1 grid grid-cols-3 gap-1">
                {[
                  { k: 2700, label: 'Warm 2700K' },
                  { k: 3000, label: 'Soft 3000K' },
                  { k: 4000, label: 'Neutral 4K' },
                ].map((p) => (
                  <button
                    key={p.k}
                    type="button"
                    onClick={() => updateLightFixture(selectedLight.id, { kelvin: p.k })}
                    className="rounded border border-[#E5E2DC] bg-[#F7F6F3] py-0.5 text-[10px] font-medium text-[#57534E] hover:border-[#2F5FD0]"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-[12px] text-[#57534E]">
                <span>Brightness</span>
                <span className="font-mono text-[11.5px] tabular-nums text-[#18181B]">
                  {selectedLight.lumens} lm
                </span>
              </div>
              <input
                type="range"
                min={100}
                max={4000}
                step={50}
                disabled={isLocked}
                value={selectedLight.lumens}
                onChange={(e) => updateLightFixture(selectedLight.id, { lumens: Number(e.target.value) })}
                className="w-full accent-[#2F5FD0]"
              />
            </div>
            <LengthInput
              label="Mounting Elevation"
              valueMm={selectedLight.elevationMm}
              unitSystem={unit}
              minMm={200}
              maxMm={activeFloor.ceilingHeightMm}
              stepMm={50}
              disabled={isLocked}
              onChangeMm={(mm) => updateLightFixture(selectedLight.id, { elevationMm: mm })}
            />
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                Home Assistant Entity ID
              </label>
              <input
                type="text"
                disabled={isLocked}
                value={selectedLight.haEntityId ?? ''}
                onChange={(e) =>
                  updateLightFixture(selectedLight.id, {
                    haEntityId: e.target.value.trim() || undefined,
                  })
                }
                placeholder="light.living_room"
                className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 font-mono text-[11.5px] text-[#18181B]"
              />
            </div>
            <div className="border-t border-[#E5E2DC] pt-3">
              <button
                type="button"
                disabled={isLocked}
                onClick={() => deleteLightFixture(selectedLight.id)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#C83232]/25 bg-[#C83232]/8 py-2 text-[12.5px] font-medium text-[#C83232] hover:bg-[#C83232]/15 disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Fixture
              </button>
            </div>
          </div>
        )}

        {/* Phase 4: Technical MEP Point Inspector */}
        {selectedMep && (() => {
          const wetConflicts = evaluateMepWetClearance(activeFloor.mepPoints ?? []).filter(
            (c) => c.outletId === selectedMep.id || c.waterId === selectedMep.id,
          );
          return (
            <div className="space-y-3.5" data-testid="mep-inspector">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#57534E]">Point Label</label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={selectedMep.label}
                  onChange={(e) => updateMepPoint(selectedMep.id, { label: e.target.value })}
                  className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 text-[12.5px] text-[#18181B]"
                />
              </div>

              <LengthInput
                label="Mounting Height (from Floor)"
                valueMm={selectedMep.elevationMm}
                unitSystem={unit}
                minMm={0}
                maxMm={activeFloor.ceilingHeightMm}
                stepMm={50}
                disabled={isLocked}
                onChangeMm={(mm) => updateMepPoint(selectedMep.id, { elevationMm: mm })}
              />

              <div className="grid grid-cols-3 gap-1">
                {[
                  { mm: 300, label: '+30 cm' },
                  { mm: 1050, label: '+105 cm' },
                  { mm: 2200, label: '+220 cm' },
                ].map((p) => (
                  <button
                    key={p.mm}
                    type="button"
                    disabled={isLocked}
                    onClick={() => updateMepPoint(selectedMep.id, { elevationMm: p.mm })}
                    className={`rounded border py-1 font-mono text-[10.5px] tabular-nums ${
                      selectedMep.elevationMm === p.mm
                        ? 'border-[#2F5FD0] bg-[#EDF2FA] font-semibold text-[#2F5FD0]'
                        : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#57534E]">Circuit</label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={selectedMep.circuit ?? ''}
                    onChange={(e) => updateMepPoint(selectedMep.id, { circuit: e.target.value })}
                    placeholder="C-04"
                    className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 font-mono text-[11.5px] text-[#18181B]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#57534E]">Spec</label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={selectedMep.spec ?? ''}
                    onChange={(e) => updateMepPoint(selectedMep.id, { spec: e.target.value })}
                    placeholder="16A GFCI"
                    className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 text-[11.5px] text-[#18181B]"
                  />
                </div>
              </div>

              {/* IEC 60 cm Wet-Zone Clearance Check */}
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                  Home Assistant Entity ID
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={selectedMep.haEntityId ?? ''}
                  onChange={(e) =>
                    updateMepPoint(selectedMep.id, {
                      haEntityId: e.target.value.trim() || undefined,
                    })
                  }
                  placeholder="switch.main_boiler"
                  className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 font-mono text-[11.5px] text-[#18181B]"
                />
              </div>
              {wetConflicts.length > 0 ? (
                <div className="flex items-start gap-2 rounded-lg border border-[#C83232]/30 bg-[#C83232]/8 p-2.5 text-[11.5px] text-[#C83232]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <div className="font-semibold">Wet-Zone Clearance Alert</div>
                    <div>
                      Only <span className="font-mono font-semibold">{Math.round(wetConflicts[0]!.distanceMm / 10)} cm</span> from wet point (IEC requires &gt; 60 cm).
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 rounded-lg border border-[#1E7F5C]/25 bg-[#1E7F5C]/8 px-2.5 py-2 text-[11.5px] font-medium text-[#1E7F5C]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  Wet-Zone Clearance OK (&gt; 60 cm)
                </div>
              )}

              <div className="border-t border-[#E5E2DC] pt-3">
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => deleteMepPoint(selectedMep.id)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#C83232]/25 bg-[#C83232]/8 py-2 text-[12.5px] font-medium text-[#C83232] hover:bg-[#C83232]/15 disabled:opacity-45"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete MEP Point
                </button>
              </div>
            </div>
          );
        })()}

        {selectedItem && (() => {
          const activeVariant = getActiveVariant(project);
          const bom = computeVariantBom(activeVariant);
          const matchingLine = bom.lines.find((line) => line.itemIds.includes(selectedItem.id));
          const hasCatalogEntry = catalogItems.some((c) => c.id === selectedItem.catalogItemId);

          return (
            <>
              <div className="flex items-center gap-1.5">
                <span className="rounded border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-0.5 text-[10.5px] font-semibold capitalize text-[#57534E]">
                  {selectedItem.category}
                </span>
                <span className="rounded border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-0.5 text-[10.5px] font-medium capitalize text-[#8C877E]">
                  {selectedItem.mountType}
                </span>
              </div>

              <div className="space-y-2.5 border-t border-[#E5E2DC] pt-3.5">
                <div className="text-[11px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                  Dimensions &amp; Pose
                </div>
                <LengthInput
                  label="Width (X)"
                  valueMm={selectedItem.widthMm}
                  unitSystem={unit}
                  minMm={100}
                  maxMm={6000}
                  stepMm={10}
                  disabled={isLocked}
                  onChangeMm={(mm) => updatePlacedItem(selectedItem.id, { widthMm: mm })}
                />
                <LengthInput
                  label="Depth (Z)"
                  valueMm={selectedItem.depthMm}
                  unitSystem={unit}
                  minMm={100}
                  maxMm={4000}
                  stepMm={10}
                  disabled={isLocked}
                  onChangeMm={(mm) => updatePlacedItem(selectedItem.id, { depthMm: mm })}
                />
                <LengthInput
                  label="Height (Y)"
                  valueMm={selectedItem.heightMm}
                  unitSystem={unit}
                  minMm={100}
                  maxMm={3500}
                  stepMm={10}
                  disabled={isLocked}
                  onChangeMm={(mm) => updatePlacedItem(selectedItem.id, { heightMm: mm })}
                />
                <LengthInput
                  label={
                    selectedItem.mountType === 'wall'
                      ? 'Height from Floor'
                      : selectedItem.mountType === 'ceiling'
                        ? 'Bottom Height (hangs from ceiling)'
                        : 'Elevation'
                  }
                  valueMm={selectedItem.elevationMm}
                  unitSystem={unit}
                  minMm={0}
                  maxMm={Math.max(2700, activeFloor.ceilingHeightMm - selectedItem.heightMm)}
                  stepMm={10}
                  disabled={isLocked || selectedItem.mountType === 'ceiling'}
                  onChangeMm={(mm) => updatePlacedItem(selectedItem.id, { elevationMm: mm })}
                />
                {selectedItem.mountType === 'wall' && !isLocked && (
                  <div className="flex items-center justify-end gap-1">
                    {[
                      { label: '145 cm', mm: 1450 },
                      { label: '160 cm', mm: 1600 },
                      {
                        label: 'Flush Top',
                        mm: Math.max(0, activeFloor.ceilingHeightMm - selectedItem.heightMm),
                      },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          updatePlacedItem(selectedItem.id, {
                            elevationMm: Math.min(
                              Math.max(0, activeFloor.ceilingHeightMm - selectedItem.heightMm),
                              preset.mm,
                            ),
                          })
                        }
                        className={`rounded border px-1.5 py-0.5 text-[10.5px] font-medium transition-colors ${
                          selectedItem.elevationMm === preset.mm
                            ? 'border-[#2F5FD0] bg-[#EDF2FA] text-[#2F5FD0]'
                            : 'border-[#E5E2DC] bg-[#F7F6F3] text-[#57534E] hover:bg-[#EFECE6]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[#57534E]">Rotation (°)</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        step="1"
                        disabled={isLocked}
                        value={Math.round(((selectedItem.rotationDeg % 360) + 360) % 360)}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) {
                            updatePlacedItem(selectedItem.id, {
                              rotationDeg: ((v % 360) + 360) % 360,
                            });
                          }
                        }}
                        className="font-mono-num w-[70px] rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2 py-1 text-right text-[12.5px] font-medium text-[#18181B] disabled:cursor-not-allowed disabled:opacity-55"
                      />
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => rotatePlacedItem(selectedItem.id, 90)}
                        title="Rotate 90° (R)"
                        aria-label="Rotate 90 degrees"
                        className="rounded-md border border-[#E5E2DC] bg-[#F7F6F3] p-1.5 text-[#18181B] hover:bg-[#EFECE6] disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={359}
                    step={1}
                    disabled={isLocked}
                    aria-label="Rotation angle slider"
                    value={Math.round(((selectedItem.rotationDeg % 360) + 360) % 360)}
                    onChange={(e) =>
                      updatePlacedItem(selectedItem.id, {
                        rotationDeg: Number(e.target.value),
                      })
                    }
                    className="h-1.5 w-full cursor-pointer accent-[#2F5FD0] disabled:opacity-45"
                  />
                  <div className="grid grid-cols-6 gap-1">
                    {[-45, -15, -5, 5, 15, 45].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        disabled={isLocked}
                        onClick={() => rotatePlacedItem(selectedItem.id, delta)}
                        className="rounded border border-[#E5E2DC] bg-[#F7F6F3] py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[#57534E] hover:border-[#2F5FD0] hover:text-[#2F5FD0] disabled:opacity-45"
                      >
                        {delta > 0 ? `+${delta}°` : `${delta}°`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {selectedItem.light && (
                <div className="space-y-2 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/75 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                      Lamp Light
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updatePlacedItem(selectedItem.id, {
                          lightOn: selectedItem.lightOn === false,
                        })
                      }
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        selectedItem.lightOn !== false
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : 'bg-[#EFECE6] text-[#8C877E]'
                      }`}
                    >
                      {selectedItem.lightOn !== false ? 'On' : 'Off'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[#57534E]">
                    <span>{selectedItem.light.kelvin}K · {selectedItem.light.kind}</span>
                    <span className="font-semibold text-[#18181B]">
                      {selectedItem.lightLumensOverride ?? selectedItem.light.lumens} lm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={2500}
                    step={25}
                    aria-label="Lamp brightness lumens"
                    value={Math.min(
                      2500,
                      selectedItem.lightLumensOverride ?? selectedItem.light.lumens,
                    )}
                    onChange={(e) =>
                      updatePlacedItem(selectedItem.id, {
                        lightLumensOverride: Number(e.target.value),
                      })
                    }
                    className="h-1.5 w-full cursor-pointer accent-[#2F5FD0]"
                  />
                  {selectedItem.lightLumensOverride !== undefined && (
                    <button
                      type="button"
                      onClick={() =>
                        updatePlacedItem(selectedItem.id, { lightLumensOverride: undefined })
                      }
                      className="text-[11px] font-medium text-[#2F5FD0] hover:underline"
                    >
                      Reset to catalog ({selectedItem.light.lumens} lm)
                    </button>
                  )}
                </div>
              )}

              {itemHasMotion(selectedItem) && (() => {
                const openVal = effectiveOpenAmount(selectedItem);
                const openPct = Math.round(openVal * 100);
                return (
                  <div className="space-y-2 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/75 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                        Open / Close
                      </span>
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-[#18181B]">
                        {openPct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      aria-label="Open amount percent"
                      value={openPct}
                      onChange={(e) =>
                        updatePlacedItem(selectedItem.id, {
                          openAmount: Number(e.target.value) / 100,
                        })
                      }
                      className="h-1.5 w-full cursor-pointer accent-[#2F5FD0]"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => updatePlacedItem(selectedItem.id, { openAmount: 0 })}
                        className={`rounded-md border py-1 text-[11px] font-semibold ${
                          openVal < 0.5
                            ? 'border-[#1C1917] bg-[#1C1917] text-white'
                            : 'border-[#E5E2DC] bg-white text-[#57534E] hover:text-[#18181B]'
                        }`}
                      >
                        Close
                      </button>
                      <button
                        type="button"
                        onClick={() => updatePlacedItem(selectedItem.id, { openAmount: 1 })}
                        className={`rounded-md border py-1 text-[11px] font-semibold ${
                          openVal >= 0.5
                            ? 'border-[#1C1917] bg-[#1C1917] text-white'
                            : 'border-[#E5E2DC] bg-white text-[#57534E] hover:text-[#18181B]'
                        }`}
                      >
                        Open
                      </button>
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-2 rounded-xl border border-[#E5E2DC] bg-[#F7F6F3]/75 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-semibold tracking-[0.06em] text-[#57534E] uppercase">
                    Ownership &amp; Shopping
                  </span>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      getPlacedItemOwnership(selectedItem) === 'to_buy'
                        ? 'bg-[#2F5FD0]'
                        : 'bg-[#1E7F5C]'
                    }`}
                  />
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#EFECE6] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      if (getPlacedItemOwnership(selectedItem) === 'to_buy') {
                        useEditorStore.getState().requestMarkItemOwned(selectedItem.id);
                      } else {
                        updatePlacedItem(selectedItem.id, {
                          ownership: 'owned',
                          visibleOnPlan: true,
                          planGroup: null,
                        });
                      }
                    }}
                    className={`rounded-md py-1 font-semibold transition-colors ${
                      getPlacedItemOwnership(selectedItem) === 'owned'
                        ? 'bg-[#FFFFFF] text-[#1E7F5C] shadow-xs'
                        : 'text-[#57534E] hover:text-[#18181B]'
                    }`}
                  >
                    Owned
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updatePlacedItem(selectedItem.id, {
                        ownership: 'to_buy',
                        visibleOnPlan: true,
                      })
                    }
                    className={`rounded-md py-1 font-semibold transition-colors ${
                      getPlacedItemOwnership(selectedItem) === 'to_buy'
                        ? 'bg-[#FFFFFF] text-[#2F5FD0] shadow-xs'
                        : 'text-[#57534E] hover:text-[#18181B]'
                    }`}
                  >
                    Plan to Buy
                  </button>
                </div>

                {getPlacedItemOwnership(selectedItem) === 'to_buy' && (
                  <div className="space-y-1.5 border-t border-[#E5E2DC]/70 pt-2">
                    <div>
                      <label className="mb-0.5 block text-[10px] font-medium text-[#8C877E]">
                        Plan Group
                      </label>
                      <input
                        type="text"
                        value={selectedItem.planGroup ?? ''}
                        onChange={(e) =>
                          updatePlacedItem(selectedItem.id, {
                            planGroup: e.target.value || null,
                          })
                        }
                        placeholder="e.g. Living Room, Option A"
                        className="w-full rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11.5px] text-[#18181B] outline-none focus:border-[#2F5FD0]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => useEditorStore.getState().togglePlanItemVisibility(selectedItem.id)}
                        className="flex items-center justify-center gap-1 rounded-md border border-[#E5E2DC] bg-white py-1 text-[11px] font-medium text-[#57534E] hover:border-[#2F5FD0] hover:text-[#2F5FD0]"
                      >
                        {selectedItem.visibleOnPlan === false ? (
                          <Eye className="h-3 w-3" />
                        ) : (
                          <EyeOff className="h-3 w-3" />
                        )}
                        <span>{selectedItem.visibleOnPlan === false ? 'Show' : 'Hide'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => useEditorStore.getState().unplacePlannedItem(selectedItem.id)}
                        className="flex items-center justify-center gap-1 rounded-md border border-[#E5E2DC] bg-white py-1 text-[11px] font-medium text-[#57534E] hover:border-[#B45309] hover:text-[#B45309]"
                      >
                        <MapPinOff className="h-3 w-3" />
                        <span>Unplace</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-baseline justify-between pt-1">
                  <span className="font-mono-num text-[15px] font-semibold text-[#18181B]">
                    {selectedItem.priceCents !== undefined
                      ? formatPriceCents(selectedItem.priceCents, selectedItem.currency)
                      : '—'}
                  </span>
                  <span className="font-mono-num text-[11px] font-medium text-[#57534E]">
                    Qty: {matchingLine?.quantity ?? 1}
                  </span>
                </div>
                {(selectedItem.store || selectedItem.brand) && (
                  <div className="text-[11.5px] text-[#57534E]">
                    <div className="text-[10px] text-[#8C877E]">Supplier</div>
                    <div className="font-medium text-[#18181B]">
                      {selectedItem.store ?? selectedItem.brand}
                    </div>
                  </div>
                )}
                {selectedItem.productUrl && (
                  <a
                    href={selectedItem.productUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#2F5FD0] hover:underline"
                  >
                    Product Link
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {selectedItem.materialSpec && (
                  <div className="border-t border-[#E5E2DC]/70 pt-1.5 text-[11px] text-[#57534E]">
                    {selectedItem.materialSpec}
                  </div>
                )}
                {hasCatalogEntry && (
                  <button
                    type="button"
                    onClick={() => openCreateCatalogModal(selectedItem.catalogItemId)}
                    className="mt-1 text-[11px] font-medium text-[#2F5FD0] hover:underline"
                  >
                    Edit Catalog Spec →
                  </button>
                )}
              </div>

              <PlannedChangesSection item={selectedItem} />

              <div className="border-t border-[#E5E2DC] pt-3">
                <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                  Home Assistant Entity ID
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={selectedItem.haEntityId ?? ''}
                  onChange={(e) =>
                    updatePlacedItem(selectedItem.id, {
                      haEntityId: e.target.value.trim() || undefined,
                    })
                  }
                  placeholder="climate.living_room_ac"
                  className="w-full rounded-md border border-[#E5E2DC] bg-[#F7F6F3] px-2.5 py-1.5 font-mono text-[11.5px] text-[#18181B]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-[#E5E2DC] pt-3.5">
                <button
                  type="button"
                  onClick={() => duplicatePlacedItem(selectedItem.id)}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] py-2 text-[12px] font-medium text-[#18181B] hover:bg-[#EFECE6]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Duplicate
                </button>
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => deletePlacedItem(selectedItem.id)}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#C83232]/25 bg-[#C83232]/8 py-2 text-[12px] font-medium text-[#C83232] hover:bg-[#C83232]/15 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </>
          );
        })()}
      </div>
    </aside>
  );
}
