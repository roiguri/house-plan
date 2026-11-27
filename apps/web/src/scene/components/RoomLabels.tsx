import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import { detectRooms, formatArea, type Floor } from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;

interface RoomLabelsProps {
  floor: Floor;
  elevationMm: number;
}

export function RoomLabels({ floor, elevationMm }: RoomLabelsProps) {
  const showRoomAreas = useEditorStore((s) => s.display.showRoomAreas);
  const unitSystem = useEditorStore((s) => s.project?.unitSystem ?? 'cm');
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);
  const activeTool = useEditorStore((s) => s.activeTool);

  const rooms = useMemo(
    () => detectRooms(floor.walls, floor.roomOverrides),
    [floor.walls, floor.roomOverrides],
  );

  if (!showRoomAreas || rooms.length === 0) return null;

  const yM = elevationMm * MM_TO_M + 0.04;

  return (
    <group>
      {rooms.map((room) => {
        const isSelected = selection?.kind === 'room' && selection.id === room.id;
        return (
          <Html
            key={room.id}
            position={[room.centroid.x * MM_TO_M, yM, room.centroid.z * MM_TO_M]}
            center
            zIndexRange={[10, 0]}
          >
            <button
              type="button"
              onClick={(e) => {
                if (activeTool !== 'select') return;
                e.stopPropagation();
                setSelection({ kind: 'room', id: room.id });
              }}
              className={`group flex flex-col items-center rounded-md px-2 py-1 text-center transition-all ${
                isSelected
                  ? 'border border-[#2F5FD0]/60 bg-[#FFFFFF]/95 shadow-xs'
                  : 'border border-transparent bg-[#FFFFFF]/55 hover:border-[#D4D0C7] hover:bg-[#FFFFFF]/90'
              }`}
              style={{ backdropFilter: 'blur(4px)' }}
            >
              <span className="text-[11px] font-medium tracking-[-0.01em] text-[#18181B] whitespace-nowrap">
                {room.name}
              </span>
              <span className="font-mono-num text-[10px] font-medium text-[#57534E] whitespace-nowrap">
                {formatArea(room.areaMm2, unitSystem)}
              </span>
            </button>
          </Html>
        );
      })}
    </group>
  );
}
