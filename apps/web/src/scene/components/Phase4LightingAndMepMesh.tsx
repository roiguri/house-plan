import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import {
  computeSunDirection,
  createCeilingHeightResolver,
  evaluateMepWetClearance,
  kelvinToHexColor,
  type Floor,
  type LightFixture,
  type MepPoint,
  type MepPointKind,
  type SunSettings,
} from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;

const DEFAULT_SUN: SunSettings = {
  timeOfDayHours: 14.5,
  intensity: 1.35,
  environmentPreset: 'clear_daylight',
  shadowsEnabled: true,
};

function getPresetLightProfile(preset: SunSettings['environmentPreset']) {
  switch (preset) {
    case 'golden_hour':
      return {
        bgColor: '#EDE6DB',
        sunColor: '#FFD9A8',
        ambientSky: '#FFF1DC',
        ambientGround: '#D6C4AE',
        ambientIntensity: 0.48,
        sunMultiplier: 1.1,
      };
    case 'soft_overcast':
      return {
        bgColor: '#EBEAE6',
        sunColor: '#F5F7FA',
        ambientSky: '#FFFFFF',
        ambientGround: '#D8D6D0',
        ambientIntensity: 0.78,
        sunMultiplier: 0.62,
      };
    case 'evening_interior':
      return {
        bgColor: '#D5D4D0',
        sunColor: '#9BB4D8',
        ambientSky: '#BAC7DC',
        ambientGround: '#9D978F',
        ambientIntensity: 0.28,
        sunMultiplier: 0.24,
      };
    case 'clear_daylight':
    default:
      return {
        bgColor: '#F4F3EF',
        sunColor: '#FFFBF4',
        ambientSky: '#FFFFFF',
        ambientGround: '#D6D1C6',
        ambientIntensity: 0.62,
        sunMultiplier: 1.0,
      };
  }
}

interface PhysicalSunRigProps {
  northAngleDeg: number;
  sunSettings?: SunSettings;
}

export function PhysicalSunRig({ northAngleDeg, sunSettings }: PhysicalSunRigProps) {
  const showSunShadows = useEditorStore((s) => s.display.showSunShadows);
  const s = sunSettings ?? DEFAULT_SUN;
  const profile = getPresetLightProfile(s.environmentPreset);

  const sunVec = useMemo(() => {
    const dir = computeSunDirection(s.timeOfDayHours, northAngleDeg);
    const radius = 26;
    return [dir.x * radius, Math.max(4, dir.y * radius), dir.z * radius] as [number, number, number];
  }, [s.timeOfDayHours, northAngleDeg]);

  const effectiveSunIntensity = Math.max(0.12, s.intensity * profile.sunMultiplier);

  return (
    <>
      <color attach="background" args={[profile.bgColor]} />
      <ambientLight
        intensity={s.environmentPreset === 'evening_interior' ? 0.25 : 0.62}
        color="#FFFDF9"
      />
      <hemisphereLight
        args={[profile.ambientSky, profile.ambientGround, profile.ambientIntensity]}
      />
      <directionalLight
        position={sunVec}
        intensity={effectiveSunIntensity}
        color={profile.sunColor}
        castShadow={s.shadowsEnabled && showSunShadows}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0004}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-camera-near={1}
        shadow-camera-far={70}
      />
      <directionalLight position={[-sunVec[0] * 0.5, 12, -sunVec[2] * 0.5]} intensity={0.28} color="#EDF2FA" />
    </>
  );
}

interface IndoorLightNodeProps {
  light: LightFixture;
  ceilingHeightMm: number;
  selected: boolean;
  onSelect: () => void;
}

function IndoorLightNode({ light, ceilingHeightMm, selected, onSelect }: IndoorLightNodeProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const colorHex = kelvinToHexColor(light.kelvin);
  const xM = light.position.x * MM_TO_M;
  const yM = light.elevationMm * MM_TO_M;
  const zM = light.position.z * MM_TO_M;
  const ceilM = ceilingHeightMm * MM_TO_M;
  const cordLen = Math.max(0.05, ceilM - yM);

  // Calibrated Three.js pointLight intensity from lumens
  const pointIntensity = light.enabled ? Math.min(8, (light.lumens / 350) * 1.4) : 0;

  return (
    <group position={[xM, yM, zM]}>
      {/* Fixture geometry */}
      {light.kind === 'pendant' && (
        <>
          <mesh position={[0, cordLen * 0.5, 0]}>
            <cylinderGeometry args={[0.008, 0.008, cordLen, 8]} />
            <meshStandardMaterial color="#3A3835" roughness={0.5} metalness={0.4} />
          </mesh>
          <mesh
            castShadow
            onClick={(e) => {
              if (activeTool !== 'select') return;
              e.stopPropagation();
              onSelect();
            }}
          >
            <coneGeometry args={[0.18, 0.16, 20]} />
            <meshStandardMaterial
              color={selected ? '#2F5FD0' : '#2E2B27'}
              roughness={0.45}
              metalness={0.25}
            />
          </mesh>
        </>
      )}
      {light.kind === 'recessed_spot' && (
        <mesh
          onClick={(e) => {
            if (activeTool !== 'select') return;
            e.stopPropagation();
            onSelect();
          }}
        >
          <cylinderGeometry args={[0.075, 0.075, 0.025, 20]} />
          <meshStandardMaterial color={selected ? '#2F5FD0' : '#E5E2DC'} roughness={0.4} />
        </mesh>
      )}
      {light.kind === 'wall_sconce' && (
        <mesh
          onClick={(e) => {
            if (activeTool !== 'select') return;
            e.stopPropagation();
            onSelect();
          }}
        >
          <boxGeometry args={[0.12, 0.24, 0.1]} />
          <meshStandardMaterial color={selected ? '#2F5FD0' : '#B89A67'} metalness={0.5} roughness={0.35} />
        </mesh>
      )}
      {light.kind === 'led_strip' && (
        <mesh
          onClick={(e) => {
            if (activeTool !== 'select') return;
            e.stopPropagation();
            onSelect();
          }}
        >
          <boxGeometry args={[1.4, 0.025, 0.03]} />
          <meshStandardMaterial
            color={selected ? '#2F5FD0' : colorHex}
            emissive={light.enabled ? colorHex : '#000000'}
            emissiveIntensity={light.enabled ? 1.4 : 0}
          />
        </mesh>
      )}
      {light.kind === 'floor_lamp' && (
        <group
          onClick={(e) => {
            if (activeTool !== 'select') return;
            e.stopPropagation();
            onSelect();
          }}
        >
          <mesh position={[0, -yM * 0.5, 0]}>
            <cylinderGeometry args={[0.014, 0.018, Math.max(0.4, yM), 12]} />
            <meshStandardMaterial color="#3A3835" metalness={0.5} roughness={0.35} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.14, 0.2, 0.28, 20]} />
            <meshStandardMaterial
              color={selected ? '#DCE7FD' : '#FAF6EE'}
              emissive={light.enabled ? colorHex : '#000000'}
              emissiveIntensity={light.enabled ? 0.65 : 0}
              roughness={0.85}
            />
          </mesh>
        </group>
      )}

      {/* Emissive bulb core */}
      <mesh position={[0, -0.04, 0]}>
        <sphereGeometry args={[0.045, 14, 14]} />
        <meshStandardMaterial
          color={light.enabled ? colorHex : '#9A958C'}
          emissive={light.enabled ? colorHex : '#000000'}
          emissiveIntensity={light.enabled ? 2.2 : 0}
        />
      </mesh>

      {light.enabled && (
        <pointLight
          position={[0, -0.1, 0]}
          color={colorHex}
          intensity={pointIntensity}
          distance={9}
          decay={2}
        />
      )}
    </group>
  );
}

const MEP_COLOR_MAP: Record<MepPointKind, string> = {
  outlet: '#D97706',
  switch: '#475569',
  ceiling_light: '#EAB308',
  ac_indoor: '#2563EB',
  ac_outdoor: '#1D4ED8',
  water_supply: '#0891B2',
  drain: '#0E7490',
};

interface Phase4LightingAndMepMeshProps {
  floor: Floor;
  elevationMm: number;
}

export function Phase4LightingAndMepMesh({ floor, elevationMm }: Phase4LightingAndMepMeshProps) {
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);
  const showMepLayer = useEditorStore((s) => s.display.showMepLayer);
  const activeTool = useEditorStore((s) => s.activeTool);

  const lights = floor.lights ?? [];
  const mepPoints = useMemo(() => floor.mepPoints ?? [], [floor.mepPoints]);
  const ceilingAt = useMemo(
    () =>
      (floor.lights ?? []).length > 0
        ? createCeilingHeightResolver(floor)
        : () => floor.ceilingHeightMm,
    [floor],
  );

  const wetConflicts = useMemo(() => {
    if (!showMepLayer || mepPoints.length === 0) return new Set<string>();
    const conflicts = evaluateMepWetClearance(mepPoints);
    const ids = new Set<string>();
    for (const c of conflicts) {
      ids.add(c.outletId);
      ids.add(c.waterId);
    }
    return ids;
  }, [showMepLayer, mepPoints]);

  if (lights.length === 0 && (!showMepLayer || mepPoints.length === 0)) {
    return null;
  }

  return (
    <group position={[0, elevationMm * MM_TO_M, 0]}>
      {lights.map((light) => (
        <IndoorLightNode
          key={light.id}
          light={light}
          ceilingHeightMm={ceilingAt(light.position)}
          selected={selection?.kind === 'light' && selection.id === light.id}
          onSelect={() => setSelection({ kind: 'light', id: light.id })}
        />
      ))}

      {showMepLayer &&
        mepPoints.map((pt: MepPoint) => {
          const isSelected = selection?.kind === 'mep' && selection.id === pt.id;
          const hasConflict = wetConflicts.has(pt.id);
          const color = hasConflict ? '#DC2626' : isSelected ? '#2F5FD0' : MEP_COLOR_MAP[pt.kind];
          const xM = pt.position.x * MM_TO_M;
          const yM = pt.elevationMm * MM_TO_M;
          const zM = pt.position.z * MM_TO_M;

          return (
            <group key={pt.id}>
              {/* Vertical mounting height stem */}
              <Line
                points={[
                  [xM, 0.01, zM],
                  [xM, yM, zM],
                ]}
                color={color}
                lineWidth={isSelected ? 2 : 1.1}
                dashed
                dashSize={0.08}
                gapSize={0.05}
              />
              {/* 3D MEP node marker */}
              <mesh
                position={[xM, yM, zM]}
                onClick={(e) => {
                  if (activeTool !== 'select') return;
                  e.stopPropagation();
                  setSelection({ kind: 'mep', id: pt.id });
                }}
              >
                {pt.kind === 'ac_indoor' || pt.kind === 'ac_outdoor' ? (
                  <boxGeometry args={[0.78, 0.24, 0.18]} />
                ) : pt.kind === 'water_supply' || pt.kind === 'drain' ? (
                  <cylinderGeometry args={[0.065, 0.065, 0.08, 16]} />
                ) : (
                  <boxGeometry args={[0.11, 0.11, 0.06]} />
                )}
                <meshStandardMaterial
                  color={color}
                  emissive={hasConflict ? '#DC2626' : isSelected ? '#2F5FD0' : '#000000'}
                  emissiveIntensity={hasConflict ? 0.45 : isSelected ? 0.3 : 0}
                  roughness={0.35}
                />
              </mesh>
            </group>
          );
        })}
    </group>
  );
}
