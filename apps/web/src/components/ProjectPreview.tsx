import { useEffect, useId, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { ProjectPreview as ProjectPreviewData } from '@house-plan/shared';

interface ProjectPreviewProps {
  name: string;
  preview?: ProjectPreviewData | null;
  thumbnailUrl?: string | null;
  onOpen?: () => void;
  disabled?: boolean;
  onResetThumbnail?: () => void;
}

const VIEW_W = 320;
const VIEW_H = 200;
const PAD = 24;

function FloorplanPreviewSvg({ preview }: { preview: ProjectPreviewData }) {
  const patternId = useId();
  const spanX = Math.max(1000, preview.maxX - preview.minX);
  const spanZ = Math.max(1000, preview.maxZ - preview.minZ);
  const scale = Math.min((VIEW_W - PAD * 2) / spanX, (VIEW_H - PAD * 2) / spanZ);

  const drawnW = spanX * scale;
  const drawnH = spanZ * scale;
  const offsetX = (VIEW_W - drawnW) / 2 - preview.minX * scale;
  const offsetZ = (VIEW_H - drawnH) / 2 - preview.minZ * scale;

  const tx = (x: number) => x * scale + offsetX;
  const tz = (z: number) => z * scale + offsetZ;

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className="h-full w-full"
      role="img"
      aria-label={`Floorplan preview of ${preview.floorName}`}
    >
      <defs>
        <pattern id={patternId} width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#E7E3DA" strokeWidth="0.7" />
        </pattern>
      </defs>
      <rect width={VIEW_W} height={VIEW_H} fill={`url(#${patternId})`} />

      {/* Room fills */}
      {preview.rooms.map((poly, i) => (
        <polygon
          key={`r-${i}`}
          points={poly.map(([x, z]) => `${tx(x).toFixed(1)},${tz(z).toFixed(1)}`).join(' ')}
          fill="#FFFFFF"
          stroke="#E5E2DC"
          strokeWidth="0.75"
        />
      ))}

      {/* Furniture footprints */}
      {preview.items.map((item, i) => {
        const w = Math.max(2.5, item.widthMm * scale);
        const d = Math.max(2.5, item.depthMm * scale);
        const cx = tx(item.cx);
        const cz = tz(item.cz);
        return (
          <rect
            key={`i-${i}`}
            x={cx - w / 2}
            y={cz - d / 2}
            width={w}
            height={d}
            rx={Math.min(1.5, w / 4, d / 4)}
            fill="#EDE9E0"
            stroke="#C7BEB0"
            strokeWidth="0.7"
            transform={`rotate(${-item.rotationDeg} ${cx.toFixed(1)} ${cz.toFixed(1)})`}
          />
        );
      })}

      {/* Walls */}
      {preview.walls.map((w, i) => {
        const strokeWidth = Math.max(2.2, Math.min(6, w.thicknessMm * scale));
        return (
          <line
            key={`w-${i}`}
            x1={tx(w.x1)}
            y1={tz(w.z1)}
            x2={tx(w.x2)}
            y2={tz(w.z2)}
            stroke="#292524"
            strokeWidth={strokeWidth}
            strokeLinecap="square"
          />
        );
      })}

      {/* Openings (doors, windows, archways) */}
      {preview.openings.map((op, i) => {
        const x1 = tx(op.x1);
        const z1 = tz(op.z1);
        const x2 = tx(op.x2);
        const z2 = tz(op.z2);

        if (op.kind === 'window') {
          return (
            <g key={`o-${i}`}>
              <line x1={x1} y1={z1} x2={x2} y2={z2} stroke="#FFFFFF" strokeWidth="4" />
              <line x1={x1} y1={z1} x2={x2} y2={z2} stroke="#4B83D8" strokeWidth="1.8" />
            </g>
          );
        }

        if (op.kind === 'archway') {
          return (
            <line
              key={`o-${i}`}
              x1={x1}
              y1={z1}
              x2={x2}
              y2={z2}
              stroke="#FAF9F6"
              strokeWidth="4"
              strokeDasharray="2.5 2"
            />
          );
        }

        // Door
        return (
          <g key={`o-${i}`}>
            <line x1={x1} y1={z1} x2={x2} y2={z2} stroke="#FAF9F6" strokeWidth="4" />
            <line
              x1={x1}
              y1={z1}
              x2={x2}
              y2={z2}
              stroke="#C7A27C"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        );
      })}
    </svg>
  );
}

function EmptyPlanPreviewSvg() {
  const patternId = useId();
  return (
    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="h-full w-full" aria-hidden="true">
      <defs>
        <pattern id={patternId} width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#E7E3DA" strokeWidth="0.7" />
        </pattern>
      </defs>
      <rect width={VIEW_W} height={VIEW_H} fill={`url(#${patternId})`} />
      <rect
        x="96"
        y="56"
        width="128"
        height="88"
        rx="4"
        fill="#FFFFFF"
        fillOpacity="0.6"
        stroke="#CFCAC0"
        strokeWidth="1.2"
        strokeDasharray="4 4"
      />
      <text
        x="160"
        y="104"
        textAnchor="middle"
        fill="#8C877E"
        fontSize="11"
        fontFamily="Inter, sans-serif"
      >
        Empty Plan
      </text>
    </svg>
  );
}

export function ProjectPreview({
  name,
  preview,
  thumbnailUrl,
  onOpen,
  disabled,
  onResetThumbnail,
}: ProjectPreviewProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [thumbnailUrl]);

  const showCoverImage = Boolean(thumbnailUrl) && !imgFailed;

  const content = showCoverImage ? (
    <img
      src={thumbnailUrl!}
      alt={`${name} 3D cover preview`}
      loading="lazy"
      onError={() => setImgFailed(true)}
      className="h-full w-full object-cover"
    />
  ) : preview && (preview.walls.length > 0 || preview.items.length > 0) ? (
    <FloorplanPreviewSvg preview={preview} />
  ) : (
    <EmptyPlanPreviewSvg />
  );

  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[#E5E2DC] bg-gradient-to-b from-[#FAF9F6] to-[#F1EFE9]">
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          disabled={disabled}
          aria-label={`Open ${name}`}
          className="block h-full w-full text-left"
        >
          {content}
        </button>
      ) : (
        content
      )}

      {/* Subtle corner badge */}
      {showCoverImage ? (
        <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-[#18181B]/65 px-1.5 py-0.5 text-[10px] font-medium tracking-[0.02em] text-white backdrop-blur-xs">
          3D Cover
        </span>
      ) : preview ? (
        <span className="pointer-events-none absolute bottom-2 left-2 rounded border border-[#E5E2DC]/80 bg-[#FFFFFF]/85 px-1.5 py-0.5 text-[10px] font-medium text-[#57534E] backdrop-blur-xs">
          2D · {preview.floorName}
        </span>
      ) : null}

      {/* Optional reset button when a custom 3D cover is active */}
      {showCoverImage && onResetThumbnail && (
        <button
          type="button"
          onClick={onResetThumbnail}
          title="Clear saved 3D cover and show live 2D floorplan"
          aria-label={`Reset cover for ${name}`}
          className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-md bg-[#18181B]/65 px-2 py-1 text-[10.5px] font-medium text-white backdrop-blur-xs transition-opacity hover:bg-[#18181B]/85 sm:opacity-0 sm:group-hover:opacity-100"
        >
          <RotateCcw className="h-3 w-3" />
          2D Plan
        </button>
      )}
    </div>
  );
}
