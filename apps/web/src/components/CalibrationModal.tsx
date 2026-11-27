import { useState } from 'react';
import { CheckCircle2, Crosshair, X } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';
import { LengthInput } from './LengthInput';

export function CalibrationModal() {
  const project = useEditorStore((s) => s.project);
  const calibration = useEditorStore((s) => s.calibration);
  const calibrationModalOpen = useEditorStore((s) => s.calibrationModalOpen);
  const cancelCalibration = useEditorStore((s) => s.cancelCalibration);
  const setCalibrationAutoDeskew = useEditorStore((s) => s.setCalibrationAutoDeskew);
  const applyCalibration = useEditorStore((s) => s.applyCalibration);

  const [knownDistanceMm, setKnownDistanceMm] = useState(4000);

  if (!project) return null;

  // Step 1 / Step 2 guidance banner while picking points on blueprint
  if (calibration.active && !calibrationModalOpen) {
    const stepText = !calibration.p1Px
      ? 'Step 1 of 2 — Click Point A at one end of a known wall or dimension line'
      : 'Step 2 of 2 — Click Point B at the opposite end of that dimension';
    return (
      <div className="pointer-events-auto absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[#1E7F5C]/35 bg-[#FFFFFF]/95 px-4 py-1.5 shadow-sm backdrop-blur-xs">
        <Crosshair className="h-4 w-4 text-[#1E7F5C]" />
        <span className="text-[12.5px] font-medium text-[#18181B]">{stepText}</span>
        <button
          type="button"
          onClick={cancelCalibration}
          className="rounded-full bg-[#EFECE6] px-2.5 py-0.5 text-[11.5px] font-medium text-[#57534E] hover:text-[#18181B]"
        >
          Cancel
        </button>
      </div>
    );
  }

  if (!calibrationModalOpen || !calibration.p1Px || !calibration.p2Px) {
    return null;
  }

  const pixelSpan = Math.hypot(
    calibration.p2Px.x - calibration.p1Px.x,
    calibration.p2Px.y - calibration.p1Px.y,
  );
  const previewMmPerPx = knownDistanceMm / Math.max(pixelSpan, 1);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/25 p-4 backdrop-blur-[1.5px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cal-title"
        className="w-full max-w-md rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-6"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1E7F5C]/10 text-[#1E7F5C]">
              <Crosshair className="h-4 w-4" />
            </span>
            <h2 id="cal-title" className="text-[15.5px] font-semibold text-[#18181B]">
              2-Point Scale Calibration
            </h2>
          </div>
          <button
            type="button"
            onClick={cancelCalibration}
            aria-label="Cancel Calibration"
            className="rounded-md p-1 text-[#57534E] hover:bg-[#F7F6F3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-[#E5E2DC] bg-[#F7F6F3] px-3 py-2 text-[12px]">
            <span className="text-[#57534E]">Measured Span</span>
            <span className="font-mono-num font-semibold text-[#18181B]">
              {Math.round(pixelSpan)} px
            </span>
          </div>

          <LengthInput
            label="Real-World Distance"
            valueMm={knownDistanceMm}
            unitSystem={project.unitSystem}
            minMm={100}
            maxMm={200_000}
            stepMm={50}
            onChangeMm={setKnownDistanceMm}
          />

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#E5E2DC] bg-[#F7F6F3]/60 p-3 text-[12px]">
            <input
              type="checkbox"
              checked={calibration.autoDeskew}
              onChange={(e) => setCalibrationAutoDeskew(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#1E7F5C]"
            />
            <div>
              <div className="font-medium text-[#18181B]">Auto-Deskew Blueprint</div>
              <div className="text-[#57534E]">
                Align this line to exact 0° horizontal or 90° vertical if the scan was tilted.
              </div>
            </div>
          </label>

          <div className="flex items-center gap-2 rounded-lg bg-[#1E7F5C]/10 px-3 py-2 text-[12px] text-[#1E7F5C]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span className="font-mono-num font-medium">
              Resulting scale: {previewMmPerPx.toFixed(2)} mm/px
            </span>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={cancelCalibration}
            className="rounded-lg border border-[#E5E2DC] bg-[#FFFFFF] px-3.5 py-2 text-[13px] font-medium text-[#57534E] hover:bg-[#F7F6F3]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => applyCalibration(knownDistanceMm)}
            className="rounded-lg bg-[#1E7F5C] px-4 py-2 text-[13px] font-medium text-white hover:opacity-90"
          >
            Apply Scale
          </button>
        </div>
      </div>
    </div>
  );
}
