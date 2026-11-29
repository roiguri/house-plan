import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import {
  DEFAULT_DOOR_FRAME_THICKNESS_MM,
  DEFAULT_WINDOW_FRAME_THICKNESS_MM,
  wallDirection,
  wallLeftNormal,
  wallLengthMm,
  type DoorHandleFinish,
  type DoorPanelStyle,
  type Floor,
  type Opening,
  type Wall,
  type WindowCoveringType,
  type WindowGlassType,
  type WindowMullionStyle,
  type WindowStyle,
} from '@house-plan/shared';
import { activeOrbitTargetM, isWallForegroundOccluder } from '../wallOcclusion';
import { useEditorStore } from '../../store/useEditorStore';
import { publishLiveDrawBadge } from './SceneHtmlOverlay';

const MM_TO_M = 0.001;

const HANDLE_COLORS: Record<DoorHandleFinish, { color: string; metalness: number; roughness: number }> = {
  nickel: { color: '#8A857C', metalness: 0.72, roughness: 0.3 },
  black: { color: '#27272A', metalness: 0.35, roughness: 0.42 },
  brass: { color: '#C29D59', metalness: 0.78, roughness: 0.26 },
};

const WINDOW_GLASS_STYLES: Record<
  WindowGlassType,
  { color: string; opacity: number; transmission: number; roughness: number; ior: number }
> = {
  clear: { color: '#EEF6FB', opacity: 0.36, transmission: 0.82, roughness: 0.06, ior: 1.5 },
  frosted: { color: '#F2F5F8', opacity: 0.78, transmission: 0.28, roughness: 0.65, ior: 1.48 },
  tinted: { color: '#3E4E5C', opacity: 0.56, transmission: 0.5, roughness: 0.08, ior: 1.52 },
};

function WindowSashPanel({
  widthM,
  heightM,
  sashFrameW,
  frameColor,
  mullionStyle,
  glassType,
  selected,
  onClick,
  onDoubleClick,
  onPointerDown,
  onPointerOver,
  onPointerOut,
}: {
  widthM: number;
  heightM: number;
  sashFrameW: number;
  frameColor: string;
  mullionStyle: WindowMullionStyle;
  glassType: WindowGlassType;
  selected: boolean;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
  onDoubleClick: (e: ThreeEvent<MouseEvent>) => void;
  onPointerDown: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOver: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut: (e: ThreeEvent<PointerEvent>) => void;
}) {
  const sashDepth = 0.026;
  const fW = Math.min(sashFrameW, widthM * 0.22, heightM * 0.22);
  const innerW = Math.max(0.06, widthM - fW * 2);
  const innerH = Math.max(0.06, heightM - fW * 2);
  const glass = WINDOW_GLASS_STYLES[glassType];
  const barThickness = 0.016;

  return (
    <group>
      {fW > 0.002 && (
        <>
          {/* Left & right sash stiles */}
          <mesh position={[-widthM * 0.5 + fW * 0.5, 0, 0]} castShadow onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown} onPointerOver={onPointerOver} onPointerOut={onPointerOut}>
            <boxGeometry args={[fW, heightM, sashDepth]} />
            <meshStandardMaterial color={frameColor} roughness={0.55} />
          </mesh>
          <mesh position={[widthM * 0.5 - fW * 0.5, 0, 0]} castShadow onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown} onPointerOver={onPointerOver} onPointerOut={onPointerOut}>
            <boxGeometry args={[fW, heightM, sashDepth]} />
            <meshStandardMaterial color={frameColor} roughness={0.55} />
          </mesh>
          {/* Top & bottom sash rails */}
          <mesh position={[0, heightM * 0.5 - fW * 0.5, 0]} castShadow onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown} onPointerOver={onPointerOver} onPointerOut={onPointerOut}>
            <boxGeometry args={[innerW, fW, sashDepth]} />
            <meshStandardMaterial color={frameColor} roughness={0.55} />
          </mesh>
          <mesh position={[0, -heightM * 0.5 + fW * 0.5, 0]} castShadow onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown} onPointerOver={onPointerOver} onPointerOut={onPointerOut}>
            <boxGeometry args={[innerW, fW, sashDepth]} />
            <meshStandardMaterial color={frameColor} roughness={0.55} />
          </mesh>
        </>
      )}

      {/* Optional muntin / mullion bars */}
      {mullionStyle === 'center' && (
        <>
          <mesh position={[0, 0, 0]} onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown}>
            <boxGeometry args={[barThickness, innerH, 0.018]} />
            <meshStandardMaterial color={frameColor} roughness={0.55} />
          </mesh>
          {innerH >= 0.65 && (
            <mesh position={[0, 0, 0]} onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown}>
              <boxGeometry args={[innerW, barThickness, 0.018]} />
              <meshStandardMaterial color={frameColor} roughness={0.55} />
            </mesh>
          )}
        </>
      )}
      {mullionStyle === 'grid' && (
        <>
          {[-innerW / 6, innerW / 6].map((xPos, idx) => (
            <mesh key={`v-${idx}`} position={[xPos, 0, 0]} onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown}>
              <boxGeometry args={[barThickness * 0.85, innerH, 0.016]} />
              <meshStandardMaterial color={frameColor} roughness={0.55} />
            </mesh>
          ))}
          {[-innerH / 6, innerH / 6].map((yPos, idx) => (
            <mesh key={`h-${idx}`} position={[0, yPos, 0]} onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown}>
              <boxGeometry args={[innerW, barThickness * 0.85, 0.016]} />
              <meshStandardMaterial color={frameColor} roughness={0.55} />
            </mesh>
          ))}
        </>
      )}

      {/* Architectural physical glass pane */}
      <mesh
        position={[0, 0, 0]}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        onPointerDown={onPointerDown}
        onPointerOver={onPointerOver}
        onPointerOut={onPointerOut}
      >
        <boxGeometry args={[innerW, innerH, 0.012]} />
        <meshPhysicalMaterial
          color={selected ? '#D7E8FB' : glass.color}
          transparent
          opacity={glass.opacity}
          transmission={glass.transmission}
          ior={glass.ior}
          thickness={0.02}
          roughness={glass.roughness}
          metalness={0.02}
          reflectivity={0.9}
          depthWrite={false}
          userData={{ baseOpacity: glass.opacity }}
        />
      </mesh>
    </group>
  );
}

function WindowCoveringMesh({
  coveringType,
  openPct,
  colorHex,
  floorLength,
  widthM,
  innerWidthM,
  heightM,
  clearHeightM,
  sillM,
  frameThickness,
  thicknessM,
  onClick,
}: {
  coveringType: WindowCoveringType;
  openPct: number;
  colorHex: string;
  floorLength: boolean;
  widthM: number;
  innerWidthM: number;
  heightM: number;
  clearHeightM: number;
  sillM: number;
  frameThickness: number;
  thicknessM: number;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const targetOpenFrac = Math.max(0, Math.min(1, openPct / 100));
  const curOpenRef = useRef(targetOpenFrac);
  const sheetRef = useRef<THREE.Group>(null);
  const bottomBarRef = useRef<THREE.Mesh>(null);
  const slatsGroupRef = useRef<THREE.Group>(null);
  const leftCurtainRef = useRef<THREE.Group>(null);
  const rightCurtainRef = useRef<THREE.Group>(null);

  const darkerAccent = useMemo(() => {
    const c = new THREE.Color(colorHex);
    c.multiplyScalar(0.84);
    return `#${c.getHexString()}`;
  }, [colorHex]);

  const topAnchorY = sillM + heightM - frameThickness;
  const slatCount = coveringType === 'venetian_blinds' ? 18 : 14;
  const rodW = widthM + 0.28;
  const rodY = sillM + heightM + 0.1;
  const curtainBottomY = floorLength ? 0.02 : Math.max(0.02, sillM - 0.06);
  const curtainDropH = Math.max(0.25, rodY - 0.02 - curtainBottomY);
  const halfCurtainFullW = Math.max(0.15, (rodW - 0.06) * 0.5);

  useFrame(() => {
    const cur = curOpenRef.current;
    const next =
      Math.abs(cur - targetOpenFrac) > 0.002
        ? THREE.MathUtils.lerp(cur, targetOpenFrac, 0.16)
        : targetOpenFrac;
    curOpenRef.current = next;
    const closedFrac = Math.max(0, Math.min(1, 1 - next));

    if (sheetRef.current) {
      const sY = Math.max(0.001, closedFrac);
      sheetRef.current.scale.y = sY;
      sheetRef.current.visible = closedFrac > 0.015;
    }
    if (bottomBarRef.current) {
      bottomBarRef.current.position.y = topAnchorY - closedFrac * clearHeightM;
      bottomBarRef.current.visible = closedFrac > 0.015;
    }
    if (slatsGroupRef.current) {
      const children = slatsGroupRef.current.children;
      const activeBottomY = topAnchorY - closedFrac * clearHeightM;
      for (let i = 0; i < children.length; i++) {
        const slat = children[i];
        if (!slat) continue;
        slat.visible = slat.position.y >= activeBottomY + 0.01;
      }
    }
    if (leftCurtainRef.current && rightCurtainRef.current) {
      // Closed = 1.0 full half-width; Open = 0.24 gathered stack at edges
      const widthScale = 0.24 + closedFrac * 0.76;
      leftCurtainRef.current.scale.x = widthScale;
      rightCurtainRef.current.scale.x = widthScale;
    }
  });

  if (coveringType === 'none') return null;

  if (coveringType === 'roller_shutter') {
    const extZ = -thicknessM * 0.5 - 0.018;
    const slatW = Math.max(0.16, innerWidthM + 0.02);
    return (
      <group>
        {/* Exterior top shutter housing box */}
        <mesh position={[0, sillM + heightM + 0.055, extZ - 0.012]} castShadow onClick={onClick}>
          <boxGeometry args={[widthM + 0.04, 0.13, 0.075]} />
          <meshStandardMaterial color={colorHex} roughness={0.5} metalness={0.18} />
        </mesh>
        {/* Left & right vertical guide tracks */}
        <mesh position={[-widthM * 0.5 + 0.012, sillM + heightM * 0.5, extZ]} onClick={onClick}>
          <boxGeometry args={[0.024, heightM, 0.026]} />
          <meshStandardMaterial color={darkerAccent} roughness={0.5} metalness={0.22} />
        </mesh>
        <mesh position={[widthM * 0.5 - 0.012, sillM + heightM * 0.5, extZ]} onClick={onClick}>
          <boxGeometry args={[0.024, heightM, 0.026]} />
          <meshStandardMaterial color={darkerAccent} roughness={0.5} metalness={0.22} />
        </mesh>
        {/* Rolling aluminum backing curtain */}
        <group ref={sheetRef} position={[0, topAnchorY, extZ]}>
          <mesh position={[0, -clearHeightM * 0.5, 0]} castShadow receiveShadow onClick={onClick}>
            <boxGeometry args={[slatW, clearHeightM, 0.014]} />
            <meshStandardMaterial color={colorHex} roughness={0.48} metalness={0.2} />
          </mesh>
        </group>
        {/* Crisp horizontal slat ribs */}
        <group ref={slatsGroupRef}>
          {Array.from({ length: slatCount }).map((_, idx) => {
            const frac = (idx + 0.5) / slatCount;
            const slatY = topAnchorY - frac * clearHeightM;
            return (
              <mesh key={idx} position={[0, slatY, extZ]} onClick={onClick}>
                <boxGeometry args={[slatW - 0.004, 0.008, 0.018]} />
                <meshStandardMaterial color={darkerAccent} roughness={0.55} metalness={0.2} />
              </mesh>
            );
          })}
        </group>
        {/* Bottom weighted shutter rail */}
        <mesh ref={bottomBarRef} position={[0, topAnchorY, extZ]} castShadow onClick={onClick}>
          <boxGeometry args={[slatW, 0.028, 0.022]} />
          <meshStandardMaterial color={darkerAccent} roughness={0.45} metalness={0.24} />
        </mesh>
      </group>
    );
  }

  if (coveringType === 'venetian_blinds') {
    const intZ = thicknessM * 0.5 + 0.018;
    const blindW = Math.max(0.16, innerWidthM + 0.03);
    return (
      <group>
        {/* Top headrail */}
        <mesh position={[0, topAnchorY + 0.012, intZ]} castShadow onClick={onClick}>
          <boxGeometry args={[blindW + 0.01, 0.034, 0.032]} />
          <meshStandardMaterial color={darkerAccent} roughness={0.5} />
        </mesh>
        {/* Tilted horizontal Venetian slats */}
        <group ref={slatsGroupRef}>
          {Array.from({ length: slatCount }).map((_, idx) => {
            const frac = (idx + 0.5) / slatCount;
            const slatY = topAnchorY - frac * clearHeightM;
            return (
              <mesh
                key={idx}
                position={[0, slatY, intZ]}
                rotation={[0.38, 0, 0]}
                castShadow
                onClick={onClick}
              >
                <boxGeometry args={[blindW, 0.005, 0.026]} />
                <meshStandardMaterial color={colorHex} roughness={0.52} />
              </mesh>
            );
          })}
        </group>
        {/* Bottom rail */}
        <mesh ref={bottomBarRef} position={[0, topAnchorY, intZ]} castShadow onClick={onClick}>
          <boxGeometry args={[blindW, 0.016, 0.024]} />
          <meshStandardMaterial color={darkerAccent} roughness={0.5} />
        </mesh>
      </group>
    );
  }

  if (coveringType === 'roller_shade') {
    const intZ = thicknessM * 0.5 + 0.02;
    const shadeW = Math.max(0.16, innerWidthM + 0.04);
    return (
      <group>
        {/* Top fabric roller tube */}
        <mesh
          position={[0, topAnchorY + 0.018, intZ]}
          rotation={[0, 0, Math.PI * 0.5]}
          castShadow
          onClick={onClick}
        >
          <cylinderGeometry args={[0.022, 0.022, shadeW + 0.02, 16]} />
          <meshStandardMaterial color={darkerAccent} roughness={0.78} />
        </mesh>
        {/* Smooth fabric sheet */}
        <group ref={sheetRef} position={[0, topAnchorY + 0.01, intZ]}>
          <mesh position={[0, -clearHeightM * 0.5, 0]} castShadow receiveShadow onClick={onClick}>
            <boxGeometry args={[shadeW, clearHeightM, 0.008]} />
            <meshStandardMaterial color={colorHex} roughness={0.86} />
          </mesh>
        </group>
        {/* Weighted bottom bar */}
        <mesh ref={bottomBarRef} position={[0, topAnchorY, intZ]} castShadow onClick={onClick}>
          <boxGeometry args={[shadeW, 0.018, 0.014]} />
          <meshStandardMaterial color={darkerAccent} roughness={0.55} />
        </mesh>
      </group>
    );
  }

  // Curtains / Drapes (interior side with rod + twin pleated panels)
  const curZ = thicknessM * 0.5 + 0.052;
  const curtainCenterY = curtainBottomY + curtainDropH * 0.5;
  return (
    <group>
      {/* Curtain rod + finials */}
      <mesh
        position={[0, rodY, curZ]}
        rotation={[0, 0, Math.PI * 0.5]}
        castShadow
        onClick={onClick}
      >
        <cylinderGeometry args={[0.011, 0.011, rodW, 12]} />
        <meshStandardMaterial color="#3A3835" roughness={0.42} metalness={0.62} />
      </mesh>
      <mesh position={[-rodW * 0.5 - 0.016, rodY, curZ]} onClick={onClick}>
        <sphereGeometry args={[0.02, 12, 12]} />
        <meshStandardMaterial color="#3A3835" roughness={0.4} metalness={0.65} />
      </mesh>
      <mesh position={[rodW * 0.5 + 0.016, rodY, curZ]} onClick={onClick}>
        <sphereGeometry args={[0.02, 12, 12]} />
        <meshStandardMaterial color="#3A3835" roughness={0.4} metalness={0.65} />
      </mesh>

      {/* Left curtain panel (anchored at left rod end) */}
      <group ref={leftCurtainRef} position={[-rodW * 0.5 + 0.03, curtainCenterY, curZ]}>
        <mesh position={[halfCurtainFullW * 0.5, 0, 0]} castShadow receiveShadow onClick={onClick}>
          <boxGeometry args={[halfCurtainFullW, curtainDropH, 0.022]} />
          <meshStandardMaterial color={colorHex} roughness={0.9} />
        </mesh>
        {[0.2, 0.5, 0.8].map((frac, idx) => (
          <mesh
            key={idx}
            position={[halfCurtainFullW * frac, 0, 0.013]}
            castShadow
            onClick={onClick}
          >
            <boxGeometry args={[halfCurtainFullW * 0.14, curtainDropH, 0.014]} />
            <meshStandardMaterial color={darkerAccent} roughness={0.92} />
          </mesh>
        ))}
      </group>

      {/* Right curtain panel (anchored at right rod end) */}
      <group ref={rightCurtainRef} position={[rodW * 0.5 - 0.03, curtainCenterY, curZ]}>
        <mesh position={[-halfCurtainFullW * 0.5, 0, 0]} castShadow receiveShadow onClick={onClick}>
          <boxGeometry args={[halfCurtainFullW, curtainDropH, 0.022]} />
          <meshStandardMaterial color={colorHex} roughness={0.9} />
        </mesh>
        {[0.2, 0.5, 0.8].map((frac, idx) => (
          <mesh
            key={idx}
            position={[-halfCurtainFullW * frac, 0, 0.013]}
            castShadow
            onClick={onClick}
          >
            <boxGeometry args={[halfCurtainFullW * 0.14, curtainDropH, 0.014]} />
            <meshStandardMaterial color={darkerAccent} roughness={0.92} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function DoorLeafPanel({
  widthM,
  heightM,
  thicknessM,
  woodColor,
  panelStyle,
  onClick,
  onDoubleClick,
  onPointerDown,
  onPointerOver,
  onPointerOut,
}: {
  widthM: number;
  heightM: number;
  thicknessM: number;
  woodColor: string;
  panelStyle: DoorPanelStyle;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
  onDoubleClick: (e: ThreeEvent<MouseEvent>) => void;
  onPointerDown: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOver: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut: (e: ThreeEvent<PointerEvent>) => void;
}) {
  const leafH = Math.max(0.2, heightM - 0.008);
  const cy = leafH * 0.5 + 0.004;
  const trimInsetColor = useMemo(() => {
    const c = new THREE.Color(woodColor);
    c.multiplyScalar(0.88);
    return `#${c.getHexString()}`;
  }, [woodColor]);

  if (panelStyle === 'glass') {
    const railW = Math.min(0.11, widthM * 0.18);
    const railH = Math.min(0.14, leafH * 0.09);
    const innerW = Math.max(0.08, widthM - railW * 2);
    const innerH = Math.max(0.2, leafH - railH * 2);
    return (
      <group>
        {/* Left & right stiles */}
        <mesh position={[-widthM * 0.5 + railW * 0.5, cy, 0]} castShadow receiveShadow onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown} onPointerOver={onPointerOver} onPointerOut={onPointerOut}>
          <boxGeometry args={[railW, leafH, thicknessM]} />
          <meshStandardMaterial color={woodColor} roughness={0.6} />
        </mesh>
        <mesh position={[widthM * 0.5 - railW * 0.5, cy, 0]} castShadow receiveShadow onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown} onPointerOver={onPointerOver} onPointerOut={onPointerOut}>
          <boxGeometry args={[railW, leafH, thicknessM]} />
          <meshStandardMaterial color={woodColor} roughness={0.6} />
        </mesh>
        {/* Top & bottom rails */}
        <mesh position={[0, cy + leafH * 0.5 - railH * 0.5, 0]} castShadow receiveShadow onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown} onPointerOver={onPointerOver} onPointerOut={onPointerOut}>
          <boxGeometry args={[innerW, railH, thicknessM]} />
          <meshStandardMaterial color={woodColor} roughness={0.6} />
        </mesh>
        <mesh position={[0, cy - leafH * 0.5 + railH * 0.5, 0]} castShadow receiveShadow onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown} onPointerOver={onPointerOver} onPointerOut={onPointerOut}>
          <boxGeometry args={[innerW, railH, thicknessM]} />
          <meshStandardMaterial color={woodColor} roughness={0.6} />
        </mesh>
        {/* Center physical glass pane */}
        <mesh position={[0, cy, 0]} onClick={onClick} onDoubleClick={onDoubleClick} onPointerDown={onPointerDown} onPointerOver={onPointerOver} onPointerOut={onPointerOut}>
          <boxGeometry args={[innerW, innerH, 0.012]} />
          <meshPhysicalMaterial
            color="#EAF3FA"
            transparent
            opacity={0.38}
            transmission={0.78}
            ior={1.5}
            roughness={0.08}
            metalness={0.04}
            depthWrite={false}
          />
        </mesh>
      </group>
    );
  }

  return (
    <group>
      <mesh
        position={[0, cy, 0]}
        castShadow
        receiveShadow
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        onPointerDown={onPointerDown}
        onPointerOver={onPointerOver}
        onPointerOut={onPointerOut}
      >
        <boxGeometry args={[widthM, leafH, thicknessM]} />
        <meshStandardMaterial color={woodColor} roughness={0.62} />
      </mesh>
      {panelStyle === 'framed' && (
        <>
          {[0.68, 0.28].map((frac, idx) => (
            <mesh
              key={idx}
              position={[0, leafH * frac, 0]}
              onClick={onClick}
              onDoubleClick={onDoubleClick}
              onPointerDown={onPointerDown}
            >
              <boxGeometry args={[widthM * 0.72, leafH * 0.32, thicknessM + 0.008]} />
              <meshStandardMaterial color={trimInsetColor} roughness={0.66} />
            </mesh>
          ))}
        </>
      )}
      {panelStyle === 'louvered' && (
        <>
          {[0.18, 0.25, 0.32, 0.39, 0.46, 0.58, 0.65, 0.72, 0.79, 0.86].map((frac, idx) => (
            <mesh
              key={idx}
              position={[0, leafH * frac, 0]}
              rotation={[0.32, 0, 0]}
              onClick={onClick}
              onDoubleClick={onDoubleClick}
              onPointerDown={onPointerDown}
            >
              <boxGeometry args={[widthM * 0.74, 0.024, thicknessM + 0.012]} />
              <meshStandardMaterial color={trimInsetColor} roughness={0.7} />
            </mesh>
          ))}
        </>
      )}
    </group>
  );
}

interface SingleOpeningProps {
  opening: Opening;
  wall: Wall;
  selected: boolean;
  showSwings: boolean;
  onSelect: () => void;
}

function SingleOpeningMesh({
  opening,
  wall,
  selected,
  showSwings,
  onSelect,
}: SingleOpeningProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const readOnlyMode = useEditorStore((s) => s.readOnlyMode);
  const updateOpening = useEditorStore((s) => s.updateOpening);
  const setDraggingHandle = useEditorStore((s) => s.setDraggingHandle);
  const setHoveringSelectedObject = useEditorStore((s) => s.setHoveringSelectedObject);
  const gridSnapEnabled = useEditorStore((s) => s.display.gridSnapEnabled);
  const gridStepMm = useEditorStore((s) => s.display.gridStepMm);
  const { camera, gl } = useThree();
  const dir = useMemo(() => wallDirection(wall), [wall]);
  const wallLenMm = useMemo(() => wallLengthMm(wall), [wall]);
  const ownsHoverLockRef = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      if (ownsHoverLockRef.current) {
        ownsHoverLockRef.current = false;
        setHoveringSelectedObject(false);
      }
      if (document.body.style.cursor === 'grab' || document.body.style.cursor === 'grabbing') {
        document.body.style.cursor = '';
      }
    };
  }, [setHoveringSelectedObject]);

  const centerAlongMm = opening.offsetAlongWallMm + opening.widthMm * 0.5;
  const cxM = (wall.start.x + dir.x * centerAlongMm) * MM_TO_M;
  const czM = (wall.start.z + dir.z * centerAlongMm) * MM_TO_M;
  const sillM = opening.sillHeightMm * MM_TO_M;
  const heightM = opening.heightMm * MM_TO_M;
  const widthM = opening.widthMm * MM_TO_M;
  const thicknessM = wall.thicknessMm * MM_TO_M;

  // Rotation around +Y mapping local +X to wall.dir and local +Z to -leftNormal (interior of CW perimeter)
  const rotY = -Math.atan2(dir.z, dir.x);

  const rawFrameMm =
    opening.kind === 'door'
      ? (opening.frameThicknessMm ?? DEFAULT_DOOR_FRAME_THICKNESS_MM)
      : opening.kind === 'window'
        ? (opening.frameThicknessMm ?? DEFAULT_WINDOW_FRAME_THICKNESS_MM)
        : DEFAULT_DOOR_FRAME_THICKNESS_MM;
  const maxSafeFrameMm = Math.max(0, Math.floor((opening.widthMm - 200) / 2));
  const frameMm = Math.max(0, Math.min(120, maxSafeFrameMm, rawFrameMm));
  const frameThickness = frameMm * MM_TO_M;
  const frameDepth = thicknessM + 0.016;
  const innerWidthM = Math.max(0.2, widthM - frameThickness * 2);
  const clearLeafHeightM = Math.max(0.2, heightM - frameThickness);
  const windowClearHeightM = Math.max(0.2, heightM - frameThickness * 2);
  const windowCenterY = sillM + heightM * 0.5;

  const windowStyle: WindowStyle = opening.windowStyle ?? 'sliding';
  const windowPanelCount =
    windowStyle === 'sliding'
      ? Math.max(2, Math.min(4, opening.windowPanelCount ?? 2))
      : windowStyle === 'casement'
        ? Math.max(1, Math.min(2, opening.windowPanelCount ?? 1))
        : 1;
  const windowMullionStyle: WindowMullionStyle = opening.windowMullionStyle ?? 'none';
  const windowGlassType: WindowGlassType = opening.windowGlassType ?? 'clear';
  const isWindowOpen = opening.isOpen === true;
  const isInteractiveWindow = opening.kind === 'window' && windowStyle !== 'fixed';

  // Sliding window panel geometry (supports 2, 3, or 4 panels)
  const winOverlap = 0.022;
  const winSlidingPanelW = Math.max(
    0.16,
    (innerWidthM + winOverlap * (windowPanelCount - 1)) / windowPanelCount,
  );
  const winSlideLeftEdgeX = -innerWidthM * 0.5 + winSlidingPanelW * 0.5;
  const winSlideRightEdgeX = innerWidthM * 0.5 - winSlidingPanelW * 0.5;
  const targetWinSlide1X =
    windowPanelCount === 4
      ? isWindowOpen
        ? winSlideLeftEdgeX + 0.012
        : -winSlidingPanelW * 0.5 + winOverlap * 0.5
      : windowPanelCount === 3
        ? isWindowOpen
          ? winSlideRightEdgeX - 0.024
          : winSlideLeftEdgeX
        : isWindowOpen
          ? winSlideRightEdgeX - 0.014
          : winSlideLeftEdgeX;
  const targetWinSlide2X =
    windowPanelCount === 4
      ? isWindowOpen
        ? winSlideRightEdgeX - 0.012
        : winSlidingPanelW * 0.5 - winOverlap * 0.5
      : windowPanelCount === 3
        ? isWindowOpen
          ? winSlideRightEdgeX - 0.012
          : 0
        : winSlideRightEdgeX;

  const casementOpenRad = (62 * Math.PI) / 180;
  const targetWinCasementLeftRotY = isWindowOpen ? casementOpenRad : 0;
  const targetWinCasementRightRotY = isWindowOpen ? Math.PI - casementOpenRad : Math.PI;
  const targetWinSingleCasementRotY =
    opening.hingeSide === 'right'
      ? isWindowOpen
        ? Math.PI - casementOpenRad
        : Math.PI
      : isWindowOpen
        ? casementOpenRad
        : 0;
  const targetWinAwningRotX = isWindowOpen ? -(34 * Math.PI) / 180 : 0;

  // inward swings toward +Z local (-leftNormal); outward swings toward -Z local
  const doorStyle = opening.doorStyle ?? 'single';
  const swingSideSign = opening.swingDirection === 'inward' ? 1 : -1;
  const leftHingeX = -widthM * 0.5 + frameThickness;
  const rightHingeX = widthM * 0.5 - frameThickness;
  const hingeX = opening.hingeSide === 'left' ? leftHingeX : rightHingeX;
  const hingeZ = swingSideSign * (thicknessM * 0.5);
  const leafSpan = Math.max(0.2, innerWidthM - 0.004);
  const halfLeafSpan = Math.max(0.16, (innerWidthM - 0.006) * 0.5);
  const swingRad = (Math.min(180, Math.max(5, opening.swingAngleDeg)) * Math.PI) / 180;

  // Three.js rotation.y maps local (+1, 0) -> (+cos a, -sin a):
  // +Z side needs -sin(a) > 0 (negative angle); -Z side needs -sin(a) < 0 (positive angle).
  const closedPivotRotY = opening.hingeSide === 'left' ? 0 : Math.PI;
  const openPivotRotY =
    opening.hingeSide === 'left'
      ? swingSideSign > 0
        ? -swingRad
        : swingRad
      : swingSideSign > 0
        ? Math.PI + swingRad
        : Math.PI - swingRad;
  const isDoorOpen = opening.isOpen !== false;
  const targetDoorPivotRotY = isDoorOpen ? openPivotRotY : closedPivotRotY;

  const targetLeftDoubleRotY = isDoorOpen ? (swingSideSign > 0 ? -swingRad : swingRad) : 0;
  const targetRightDoubleRotY = isDoorOpen
    ? swingSideSign > 0
      ? Math.PI + swingRad
      : Math.PI - swingRad
    : Math.PI;

  const slidingPanelW = Math.max(0.2, innerWidthM * 0.515);
  const slidingFixedX = innerWidthM * 0.5 - slidingPanelW * 0.5;
  const slidingClosedX = -innerWidthM * 0.5 + slidingPanelW * 0.5;
  const targetSlideX = isDoorOpen ? slidingFixedX - 0.02 : slidingClosedX;

  const arcPoints = useMemo<[number, number, number][]>(() => {
    if (opening.kind !== 'door' || !showSwings || doorStyle === 'sliding') return [];
    if (doorStyle === 'double') {
      const pts: [number, number, number][] = [[leftHingeX, 0.012, hingeZ]];
      const endL = swingSideSign > 0 ? -swingRad : swingRad;
      for (let i = 0; i <= 14; i++) {
        const a = (endL * i) / 14;
        pts.push([leftHingeX + Math.cos(a) * halfLeafSpan, 0.012, hingeZ - Math.sin(a) * halfLeafSpan]);
      }
      pts.push([leftHingeX, 0.012, hingeZ]);
      return pts;
    }
    const pts: [number, number, number][] = [[hingeX, 0.012, hingeZ]];
    const startA = closedPivotRotY;
    const endA = openPivotRotY;

    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = startA + (endA - startA) * t;
      pts.push([hingeX + Math.cos(a) * leafSpan, 0.012, hingeZ - Math.sin(a) * leafSpan]);
    }
    pts.push([hingeX, 0.012, hingeZ]);
    return pts;
  }, [
    opening.kind,
    showSwings,
    doorStyle,
    hingeX,
    leftHingeX,
    hingeZ,
    leafSpan,
    halfLeafSpan,
    swingSideSign,
    swingRad,
    closedPivotRotY,
    openPivotRotY,
  ]);

  const rightDoubleArcPoints = useMemo<[number, number, number][]>(() => {
    if (opening.kind !== 'door' || !showSwings || doorStyle !== 'double') return [];
    const pts: [number, number, number][] = [[rightHingeX, 0.012, hingeZ]];
    const startR = Math.PI;
    const endR = swingSideSign > 0 ? Math.PI + swingRad : Math.PI - swingRad;
    for (let i = 0; i <= 14; i++) {
      const a = startR + ((endR - startR) * i) / 14;
      pts.push([rightHingeX + Math.cos(a) * halfLeafSpan, 0.012, hingeZ - Math.sin(a) * halfLeafSpan]);
    }
    pts.push([rightHingeX, 0.012, hingeZ]);
    return pts;
  }, [opening.kind, showSwings, doorStyle, rightHingeX, hingeZ, halfLeafSpan, swingSideSign, swingRad]);

  const wallVisibility = useEditorStore((s) => s.display.wallVisibility);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const openingGroupRef = useRef<THREE.Group>(null);
  const doorPivotRef = useRef<THREE.Group>(null);
  const leftDoublePivotRef = useRef<THREE.Group>(null);
  const rightDoublePivotRef = useRef<THREE.Group>(null);
  const slidingLeafRef = useRef<THREE.Group>(null);
  const winSlide1Ref = useRef<THREE.Group>(null);
  const winSlide2Ref = useRef<THREE.Group>(null);
  const winCasementLeftRef = useRef<THREE.Group>(null);
  const winCasementRightRef = useRef<THREE.Group>(null);
  const winAwningRef = useRef<THREE.Group>(null);
  const currentPivotRotRef = useRef(targetDoorPivotRotY);
  const currentLeftDoubleRef = useRef(targetLeftDoubleRotY);
  const currentRightDoubleRef = useRef(targetRightDoubleRotY);
  const currentSlideXRef = useRef(targetSlideX);
  const currentWinSlide1XRef = useRef(targetWinSlide1X);
  const currentWinSlide2XRef = useRef(targetWinSlide2X);
  const currentWinCasementLeftRef = useRef(
    windowPanelCount === 1 ? targetWinSingleCasementRotY : targetWinCasementLeftRotY,
  );
  const currentWinCasementRightRef = useRef(targetWinCasementRightRotY);
  const currentWinAwningRotXRef = useRef(targetWinAwningRotX);
  const opacityRef = useRef(1);
  const isFadedRef = useRef(false);

  useFrame((state) => {
    // Smoothly animate single / double / sliding door open/close state
    const pivot = doorPivotRef.current;
    if (pivot) {
      const cur = currentPivotRotRef.current;
      const next =
        Math.abs(cur - targetDoorPivotRotY) > 0.004
          ? THREE.MathUtils.lerp(cur, targetDoorPivotRotY, 0.18)
          : targetDoorPivotRotY;
      currentPivotRotRef.current = next;
      pivot.rotation.y = next;
    }
    if (leftDoublePivotRef.current) {
      const cur = currentLeftDoubleRef.current;
      const next =
        Math.abs(cur - targetLeftDoubleRotY) > 0.004
          ? THREE.MathUtils.lerp(cur, targetLeftDoubleRotY, 0.18)
          : targetLeftDoubleRotY;
      currentLeftDoubleRef.current = next;
      leftDoublePivotRef.current.rotation.y = next;
    }
    if (rightDoublePivotRef.current) {
      const cur = currentRightDoubleRef.current;
      const next =
        Math.abs(cur - targetRightDoubleRotY) > 0.004
          ? THREE.MathUtils.lerp(cur, targetRightDoubleRotY, 0.18)
          : targetRightDoubleRotY;
      currentRightDoubleRef.current = next;
      rightDoublePivotRef.current.rotation.y = next;
    }
    if (slidingLeafRef.current) {
      const cur = currentSlideXRef.current;
      const next =
        Math.abs(cur - targetSlideX) > 0.003
          ? THREE.MathUtils.lerp(cur, targetSlideX, 0.18)
          : targetSlideX;
      currentSlideXRef.current = next;
      slidingLeafRef.current.position.x = next;
    }
    if (winSlide1Ref.current) {
      const cur = currentWinSlide1XRef.current;
      const next =
        Math.abs(cur - targetWinSlide1X) > 0.002
          ? THREE.MathUtils.lerp(cur, targetWinSlide1X, 0.18)
          : targetWinSlide1X;
      currentWinSlide1XRef.current = next;
      winSlide1Ref.current.position.x = next;
    }
    if (winSlide2Ref.current) {
      const cur = currentWinSlide2XRef.current;
      const next =
        Math.abs(cur - targetWinSlide2X) > 0.002
          ? THREE.MathUtils.lerp(cur, targetWinSlide2X, 0.18)
          : targetWinSlide2X;
      currentWinSlide2XRef.current = next;
      winSlide2Ref.current.position.x = next;
    }
    if (winCasementLeftRef.current) {
      const target =
        windowPanelCount === 1 ? targetWinSingleCasementRotY : targetWinCasementLeftRotY;
      const cur = currentWinCasementLeftRef.current;
      const next =
        Math.abs(cur - target) > 0.004 ? THREE.MathUtils.lerp(cur, target, 0.18) : target;
      currentWinCasementLeftRef.current = next;
      winCasementLeftRef.current.rotation.y = next;
    }
    if (winCasementRightRef.current) {
      const cur = currentWinCasementRightRef.current;
      const next =
        Math.abs(cur - targetWinCasementRightRotY) > 0.004
          ? THREE.MathUtils.lerp(cur, targetWinCasementRightRotY, 0.18)
          : targetWinCasementRightRotY;
      currentWinCasementRightRef.current = next;
      winCasementRightRef.current.rotation.y = next;
    }
    if (winAwningRef.current) {
      const cur = currentWinAwningRotXRef.current;
      const next =
        Math.abs(cur - targetWinAwningRotX) > 0.004
          ? THREE.MathUtils.lerp(cur, targetWinAwningRotX, 0.18)
          : targetWinAwningRotX;
      currentWinAwningRotXRef.current = next;
      winAwningRef.current.rotation.x = next;
    }

    const grp = openingGroupRef.current;
    if (!grp) return;

    const shouldEvaluate = !selected && cameraMode === 'orbit' && wallVisibility !== 'solid';
    const isOccluder =
      shouldEvaluate &&
      isWallForegroundOccluder(
        wall,
        state.camera.position.x,
        state.camera.position.z,
        activeOrbitTargetM.x,
        activeOrbitTargetM.z,
      );

    const targetScaleY = isOccluder && wallVisibility === 'cut' ? 0.36 : 1;
    if (Math.abs(grp.scale.y - targetScaleY) > 0.002) {
      grp.scale.y = THREE.MathUtils.lerp(grp.scale.y, targetScaleY, 0.18);
    } else {
      grp.scale.y = targetScaleY;
    }

    const targetOpacity = isOccluder && wallVisibility === 'fade' ? 0.16 : 1;
    const nextOpacity =
      Math.abs(opacityRef.current - targetOpacity) > 0.005
        ? THREE.MathUtils.lerp(opacityRef.current, targetOpacity, 0.2)
        : targetOpacity;
    opacityRef.current = nextOpacity;
    isFadedRef.current = nextOpacity < 0.5;

    const isTranslucent = nextOpacity < 0.99;
    grp.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const mat = child.material;
      if (!mat || Array.isArray(mat)) return;
      // Leave invisible click target and transmissive glass untouched unless fading
      if (mat instanceof THREE.MeshBasicMaterial && mat.opacity === 0) return;
      if (mat instanceof THREE.MeshPhysicalMaterial) {
        const baseGlassOpacity =
          typeof mat.userData?.baseOpacity === 'number' ? mat.userData.baseOpacity : 0.42;
        const glassOpacity = isTranslucent ? 0.1 : baseGlassOpacity;
        if (mat.opacity !== glassOpacity) {
          mat.opacity = glassOpacity;
          mat.needsUpdate = true;
        }
        return;
      }
      if (mat instanceof THREE.MeshStandardMaterial) {
        if (mat.opacity !== nextOpacity || mat.transparent !== isTranslucent) {
          mat.opacity = nextOpacity;
          mat.transparent = isTranslucent;
          mat.depthWrite = !isTranslucent;
          mat.needsUpdate = true;
        }
      }
    });
  });

  const isViewOnlyMode = activeTool === 'view' || readOnlyMode;
  const canDragOpening = !isViewOnlyMode && activeTool === 'select' && selected && !opening.locked;

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    if (isFadedRef.current) return;
    if (isViewOnlyMode && (opening.kind === 'door' || isInteractiveWindow)) {
      e.stopPropagation();
      document.body.style.cursor = 'pointer';
      return;
    }
    if (!canDragOpening) return;
    e.stopPropagation();
    ownsHoverLockRef.current = true;
    setHoveringSelectedObject(true);
    if (document.body.style.cursor !== 'grabbing') {
      document.body.style.cursor = 'grab';
    }
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    if (ownsHoverLockRef.current && !(e.buttons & 1)) {
      ownsHoverLockRef.current = false;
      setHoveringSelectedObject(false);
    }
    if (!(e.buttons & 1) && (document.body.style.cursor === 'grab' || document.body.style.cursor === 'pointer')) {
      document.body.style.cursor = '';
    }
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!canDragOpening || e.button !== 0 || isFadedRef.current) return;
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const hitAlongMm =
      (Math.round(e.point.x / MM_TO_M) - wall.start.x) * dir.x +
      (Math.round(e.point.z / MM_TO_M) - wall.start.z) * dir.z;
    const grabOffsetAlongMm = opening.offsetAlongWallMm - hitAlongMm;

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();
    const leftN = wallLeftNormal(wall);
    const wallNormal = new THREE.Vector3(leftN.x, 0, leftN.z);
    const wallOrigin = new THREE.Vector3(wall.start.x * MM_TO_M, e.point.y, wall.start.z * MM_TO_M);
    const wallPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(wallNormal, wallOrigin);
    const horizPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -e.point.y);
    const camDir = new THREE.Vector3();

    let started = false;
    setDraggingHandle(true);

    const onMove = (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 5) return;
        started = true;
        document.body.style.cursor = 'grabbing';
      }
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      ndc.set(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      camera.getWorldDirection(camDir);

      const useHoriz =
        Math.abs(camDir.y) > 0.85 || Math.abs(raycaster.ray.direction.dot(wallNormal)) <= 0.12;
      const targetPlane = useHoriz ? horizPlane : wallPlane;
      if (!raycaster.ray.intersectPlane(targetPlane, hitPoint)) return;

      const curAlongMm =
        (hitPoint.x / MM_TO_M - wall.start.x) * dir.x +
        (hitPoint.z / MM_TO_M - wall.start.z) * dir.z;
      let nextOffset = Math.round(curAlongMm + grabOffsetAlongMm);
      if (!ev.shiftKey && gridSnapEnabled && gridStepMm > 0) {
        nextOffset = Math.round(nextOffset / gridStepMm) * gridStepMm;
      }
      const maxOffset = Math.max(50, Math.round(wallLenMm - opening.widthMm - 50));
      nextOffset = Math.max(50, Math.min(maxOffset, nextOffset));
      updateOpening(opening.id, { offsetAlongWallMm: nextOffset });

      const newCenterAlong = nextOffset + opening.widthMm * 0.5;
      publishLiveDrawBadge({
        worldPos: [
          (wall.start.x + dir.x * newCenterAlong) * MM_TO_M,
          (opening.sillHeightMm + opening.heightMm + 160) * MM_TO_M,
          (wall.start.z + dir.z * newCenterAlong) * MM_TO_M,
        ],
        text: `← ${Math.round(nextOffset / 10)} cm`,
        accentText: `← ${Math.round(nextOffset / 10)} cm`,
      });
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      dragCleanupRef.current = null;
      setDraggingHandle(false);
      publishLiveDrawBadge(null);
      if (document.body.style.cursor === 'grabbing') {
        document.body.style.cursor = ownsHoverLockRef.current ? 'grab' : '';
      }
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
  };

  const selectHandler = (e: { stopPropagation: () => void; delta?: number }) => {
    if (isFadedRef.current) return;
    if (isViewOnlyMode) {
      if (opening.kind === 'door' && (e.delta ?? 0) <= 5) {
        e.stopPropagation();
        updateOpening(opening.id, { isOpen: !isDoorOpen });
      } else if (isInteractiveWindow && (e.delta ?? 0) <= 5) {
        e.stopPropagation();
        updateOpening(opening.id, { isOpen: !isWindowOpen });
      }
      return;
    }
    if (activeTool !== 'select' || (e.delta ?? 0) > 5) return;
    e.stopPropagation();
    onSelect();
  };

  const toggleDoorOpenHandler = (e: { stopPropagation: () => void }) => {
    if (activeTool !== 'select' || isFadedRef.current) {
      return;
    }
    if (opening.kind === 'door') {
      e.stopPropagation();
      updateOpening(opening.id, { isOpen: !isDoorOpen });
    } else if (isInteractiveWindow) {
      e.stopPropagation();
      updateOpening(opening.id, { isOpen: !isWindowOpen });
    }
  };

  const woodColor = opening.leafColorHex ?? (selected ? '#B9926C' : '#C7A27C');
  const defaultFrameHex = opening.kind === 'window' ? '#4B4843' : '#9B7A58';
  const trimColor = selected ? '#2F5FD0' : (opening.frameColorHex ?? defaultFrameHex);
  const sillColor = selected ? '#2F5FD0' : (opening.sillColorHex ?? opening.frameColorHex ?? '#4B4843');
  const panelStyle: DoorPanelStyle = opening.doorPanelStyle ?? 'flush';
  const handleMat = HANDLE_COLORS[opening.handleFinish ?? 'nickel'];

  return (
    <group ref={openingGroupRef} position={[cxM, 0, czM]} rotation={[0, rotY, 0]}>
      {/* Perimeter casing (left jamb, right jamb, header) — omitted when frameless (0 mm) */}
      {frameThickness > 0 && (
        <>
          <mesh
            position={[-widthM * 0.5 + frameThickness * 0.5, sillM + heightM * 0.5, 0]}
            castShadow
            onClick={selectHandler}
          >
            <boxGeometry args={[frameThickness, heightM, frameDepth]} />
            <meshStandardMaterial color={trimColor} roughness={0.65} />
          </mesh>
          <mesh
            position={[widthM * 0.5 - frameThickness * 0.5, sillM + heightM * 0.5, 0]}
            castShadow
            onClick={selectHandler}
          >
            <boxGeometry args={[frameThickness, heightM, frameDepth]} />
            <meshStandardMaterial color={trimColor} roughness={0.65} />
          </mesh>
          <mesh
            position={[0, sillM + heightM - frameThickness * 0.5, 0]}
            castShadow
            onClick={selectHandler}
          >
            <boxGeometry args={[widthM, frameThickness, frameDepth]} />
            <meshStandardMaterial color={trimColor} roughness={0.65} />
          </mesh>
        </>
      )}

      {/* Bottom sill for windows */}
      {opening.kind === 'window' && frameThickness > 0 && (
        <mesh position={[0, sillM + frameThickness * 0.5, 0]} castShadow onClick={selectHandler}>
          <boxGeometry args={[widthM + 0.04, frameThickness * 1.1, frameDepth + 0.03]} />
          <meshStandardMaterial color={sillColor} roughness={0.55} />
        </mesh>
      )}

      {/* Door leaves + hardware (Single, Double, or Sliding — 1-click in View mode or double-click in Select mode) */}
      {opening.kind === 'door' && doorStyle === 'single' && (
        <group ref={doorPivotRef} position={[hingeX, sillM, hingeZ]} rotation={[0, targetDoorPivotRotY, 0]}>
          <group position={[leafSpan * 0.5, 0, 0]}>
            <DoorLeafPanel
              widthM={leafSpan}
              heightM={clearLeafHeightM}
              thicknessM={0.042}
              woodColor={woodColor}
              panelStyle={panelStyle}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
              onPointerDown={handlePointerDown}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
            />
          </group>
          {/* Lever handles on both sides of the door */}
          <mesh
            position={[leafSpan - 0.09, Math.min(1.02, clearLeafHeightM * 0.48), 0.034]}
            onClick={selectHandler}
            onDoubleClick={toggleDoorOpenHandler}
            onPointerDown={handlePointerDown}
          >
            <boxGeometry args={[0.11, 0.022, 0.032]} />
            <meshStandardMaterial color={handleMat.color} metalness={handleMat.metalness} roughness={handleMat.roughness} />
          </mesh>
          <mesh
            position={[leafSpan - 0.09, Math.min(1.02, clearLeafHeightM * 0.48), -0.034]}
            onClick={selectHandler}
            onDoubleClick={toggleDoorOpenHandler}
            onPointerDown={handlePointerDown}
          >
            <boxGeometry args={[0.11, 0.022, 0.032]} />
            <meshStandardMaterial color={handleMat.color} metalness={handleMat.metalness} roughness={handleMat.roughness} />
          </mesh>
        </group>
      )}

      {opening.kind === 'door' && doorStyle === 'double' && (
        <>
          <group
            ref={leftDoublePivotRef}
            position={[leftHingeX, sillM, hingeZ]}
            rotation={[0, targetLeftDoubleRotY, 0]}
          >
            <group position={[halfLeafSpan * 0.5, 0, 0]}>
              <DoorLeafPanel
                widthM={halfLeafSpan}
                heightM={clearLeafHeightM}
                thicknessM={0.04}
                woodColor={woodColor}
                panelStyle={panelStyle}
                onClick={selectHandler}
                onDoubleClick={toggleDoorOpenHandler}
                onPointerDown={handlePointerDown}
                onPointerOver={handlePointerOver}
                onPointerOut={handlePointerOut}
              />
            </group>
            <mesh
              position={[halfLeafSpan - 0.05, Math.min(1.05, clearLeafHeightM * 0.5), 0.032]}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
              onPointerDown={handlePointerDown}
            >
              <boxGeometry args={[0.02, 0.24, 0.028]} />
              <meshStandardMaterial color={handleMat.color} metalness={handleMat.metalness} roughness={handleMat.roughness} />
            </mesh>
            <mesh
              position={[halfLeafSpan - 0.05, Math.min(1.05, clearLeafHeightM * 0.5), -0.032]}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
              onPointerDown={handlePointerDown}
            >
              <boxGeometry args={[0.02, 0.24, 0.028]} />
              <meshStandardMaterial color={handleMat.color} metalness={handleMat.metalness} roughness={handleMat.roughness} />
            </mesh>
          </group>
          <group
            ref={rightDoublePivotRef}
            position={[rightHingeX, sillM, hingeZ]}
            rotation={[0, targetRightDoubleRotY, 0]}
          >
            <group position={[halfLeafSpan * 0.5, 0, 0]}>
              <DoorLeafPanel
                widthM={halfLeafSpan}
                heightM={clearLeafHeightM}
                thicknessM={0.04}
                woodColor={woodColor}
                panelStyle={panelStyle}
                onClick={selectHandler}
                onDoubleClick={toggleDoorOpenHandler}
                onPointerDown={handlePointerDown}
                onPointerOver={handlePointerOver}
                onPointerOut={handlePointerOut}
              />
            </group>
            <mesh
              position={[halfLeafSpan - 0.05, Math.min(1.05, clearLeafHeightM * 0.5), 0.032]}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
              onPointerDown={handlePointerDown}
            >
              <boxGeometry args={[0.02, 0.24, 0.028]} />
              <meshStandardMaterial color={handleMat.color} metalness={handleMat.metalness} roughness={handleMat.roughness} />
            </mesh>
            <mesh
              position={[halfLeafSpan - 0.05, Math.min(1.05, clearLeafHeightM * 0.5), -0.032]}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
              onPointerDown={handlePointerDown}
            >
              <boxGeometry args={[0.02, 0.24, 0.028]} />
              <meshStandardMaterial color={handleMat.color} metalness={handleMat.metalness} roughness={handleMat.roughness} />
            </mesh>
          </group>
        </>
      )}

      {opening.kind === 'door' && doorStyle === 'sliding' && (
        <group position={[0, sillM, 0]}>
          {/* Rear fixed panel */}
          <group position={[slidingFixedX, 0, -0.022]}>
            <DoorLeafPanel
              widthM={slidingPanelW}
              heightM={clearLeafHeightM}
              thicknessM={0.034}
              woodColor={woodColor}
              panelStyle={panelStyle}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
              onPointerDown={handlePointerDown}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
            />
          </group>
          {/* Front animated sliding panel */}
          <group ref={slidingLeafRef} position={[targetSlideX, 0, 0.022]}>
            <DoorLeafPanel
              widthM={slidingPanelW}
              heightM={clearLeafHeightM}
              thicknessM={0.034}
              woodColor={woodColor}
              panelStyle={panelStyle}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
              onPointerDown={handlePointerDown}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
            />
            <mesh
              position={[-slidingPanelW * 0.42, Math.min(1.05, clearLeafHeightM * 0.5), 0.024]}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
              onPointerDown={handlePointerDown}
            >
              <boxGeometry args={[0.022, 0.22, 0.022]} />
              <meshStandardMaterial color={handleMat.color} metalness={handleMat.metalness} roughness={handleMat.roughness} />
            </mesh>
            <mesh
              position={[-slidingPanelW * 0.42, Math.min(1.05, clearLeafHeightM * 0.5), -0.024]}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
              onPointerDown={handlePointerDown}
            >
              <boxGeometry args={[0.022, 0.22, 0.022]} />
              <meshStandardMaterial color={handleMat.color} metalness={handleMat.metalness} roughness={handleMat.roughness} />
            </mesh>
          </group>
        </group>
      )}

      {/* Animated architectural windows (Fixed, Sliding 2/3/4-panel, Casement 1/2-leaf, Awning) */}
      {opening.kind === 'window' && windowStyle === 'fixed' && (
        <group position={[0, windowCenterY, 0]}>
          <WindowSashPanel
            widthM={innerWidthM}
            heightM={windowClearHeightM}
            sashFrameW={0}
            frameColor={trimColor}
            mullionStyle={windowMullionStyle}
            glassType={windowGlassType}
            selected={selected}
            onClick={selectHandler}
            onDoubleClick={toggleDoorOpenHandler}
            onPointerDown={handlePointerDown}
            onPointerOver={handlePointerOver}
            onPointerOut={handlePointerOut}
          />
        </group>
      )}

      {opening.kind === 'window' && windowStyle === 'sliding' && (
        <group position={[0, windowCenterY, 0]}>
          {windowPanelCount === 2 && (
            <>
              {/* Rear fixed panel (right) */}
              <group position={[winSlideRightEdgeX, 0, -0.016]}>
                <WindowSashPanel
                  widthM={winSlidingPanelW}
                  heightM={windowClearHeightM}
                  sashFrameW={0.026}
                  frameColor={trimColor}
                  mullionStyle={windowMullionStyle}
                  glassType={windowGlassType}
                  selected={selected}
                  onClick={selectHandler}
                  onDoubleClick={toggleDoorOpenHandler}
                  onPointerDown={handlePointerDown}
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                />
              </group>
              {/* Front animated sliding panel (left -> right) */}
              <group ref={winSlide1Ref} position={[targetWinSlide1X, 0, 0.016]}>
                <WindowSashPanel
                  widthM={winSlidingPanelW}
                  heightM={windowClearHeightM}
                  sashFrameW={0.026}
                  frameColor={trimColor}
                  mullionStyle={windowMullionStyle}
                  glassType={windowGlassType}
                  selected={selected}
                  onClick={selectHandler}
                  onDoubleClick={toggleDoorOpenHandler}
                  onPointerDown={handlePointerDown}
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                />
              </group>
            </>
          )}

          {windowPanelCount === 3 && (
            <>
              {/* Rear fixed panel (right) */}
              <group position={[winSlideRightEdgeX, 0, -0.024]}>
                <WindowSashPanel
                  widthM={winSlidingPanelW}
                  heightM={windowClearHeightM}
                  sashFrameW={0.024}
                  frameColor={trimColor}
                  mullionStyle={windowMullionStyle}
                  glassType={windowGlassType}
                  selected={selected}
                  onClick={selectHandler}
                  onDoubleClick={toggleDoorOpenHandler}
                  onPointerDown={handlePointerDown}
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                />
              </group>
              {/* Middle track sliding panel */}
              <group ref={winSlide2Ref} position={[targetWinSlide2X, 0, 0]}>
                <WindowSashPanel
                  widthM={winSlidingPanelW}
                  heightM={windowClearHeightM}
                  sashFrameW={0.024}
                  frameColor={trimColor}
                  mullionStyle={windowMullionStyle}
                  glassType={windowGlassType}
                  selected={selected}
                  onClick={selectHandler}
                  onDoubleClick={toggleDoorOpenHandler}
                  onPointerDown={handlePointerDown}
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                />
              </group>
              {/* Front track sliding panel (left) */}
              <group ref={winSlide1Ref} position={[targetWinSlide1X, 0, 0.024]}>
                <WindowSashPanel
                  widthM={winSlidingPanelW}
                  heightM={windowClearHeightM}
                  sashFrameW={0.024}
                  frameColor={trimColor}
                  mullionStyle={windowMullionStyle}
                  glassType={windowGlassType}
                  selected={selected}
                  onClick={selectHandler}
                  onDoubleClick={toggleDoorOpenHandler}
                  onPointerDown={handlePointerDown}
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                />
              </group>
            </>
          )}

          {windowPanelCount === 4 && (
            <>
              {/* Far-left fixed rear panel */}
              <group position={[winSlideLeftEdgeX, 0, -0.016]}>
                <WindowSashPanel
                  widthM={winSlidingPanelW}
                  heightM={windowClearHeightM}
                  sashFrameW={0.024}
                  frameColor={trimColor}
                  mullionStyle={windowMullionStyle}
                  glassType={windowGlassType}
                  selected={selected}
                  onClick={selectHandler}
                  onDoubleClick={toggleDoorOpenHandler}
                  onPointerDown={handlePointerDown}
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                />
              </group>
              {/* Far-right fixed rear panel */}
              <group position={[winSlideRightEdgeX, 0, -0.016]}>
                <WindowSashPanel
                  widthM={winSlidingPanelW}
                  heightM={windowClearHeightM}
                  sashFrameW={0.024}
                  frameColor={trimColor}
                  mullionStyle={windowMullionStyle}
                  glassType={windowGlassType}
                  selected={selected}
                  onClick={selectHandler}
                  onDoubleClick={toggleDoorOpenHandler}
                  onPointerDown={handlePointerDown}
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                />
              </group>
              {/* Center-left front sliding panel (parts left) */}
              <group ref={winSlide1Ref} position={[targetWinSlide1X, 0, 0.016]}>
                <WindowSashPanel
                  widthM={winSlidingPanelW}
                  heightM={windowClearHeightM}
                  sashFrameW={0.024}
                  frameColor={trimColor}
                  mullionStyle={windowMullionStyle}
                  glassType={windowGlassType}
                  selected={selected}
                  onClick={selectHandler}
                  onDoubleClick={toggleDoorOpenHandler}
                  onPointerDown={handlePointerDown}
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                />
              </group>
              {/* Center-right front sliding panel (parts right) */}
              <group ref={winSlide2Ref} position={[targetWinSlide2X, 0, 0.016]}>
                <WindowSashPanel
                  widthM={winSlidingPanelW}
                  heightM={windowClearHeightM}
                  sashFrameW={0.024}
                  frameColor={trimColor}
                  mullionStyle={windowMullionStyle}
                  glassType={windowGlassType}
                  selected={selected}
                  onClick={selectHandler}
                  onDoubleClick={toggleDoorOpenHandler}
                  onPointerDown={handlePointerDown}
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                />
              </group>
            </>
          )}
        </group>
      )}

      {opening.kind === 'window' && windowStyle === 'casement' && (
        <>
          {windowPanelCount === 1 ? (
            <group
              ref={winCasementLeftRef}
              position={[opening.hingeSide === 'right' ? rightHingeX : leftHingeX, windowCenterY, -thicknessM * 0.2]}
              rotation={[0, targetWinSingleCasementRotY, 0]}
            >
              <group position={[innerWidthM * 0.5, 0, 0]}>
                <WindowSashPanel
                  widthM={innerWidthM}
                  heightM={windowClearHeightM}
                  sashFrameW={0.028}
                  frameColor={trimColor}
                  mullionStyle={windowMullionStyle}
                  glassType={windowGlassType}
                  selected={selected}
                  onClick={selectHandler}
                  onDoubleClick={toggleDoorOpenHandler}
                  onPointerDown={handlePointerDown}
                  onPointerOver={handlePointerOver}
                  onPointerOut={handlePointerOut}
                />
              </group>
            </group>
          ) : (
            <>
              <group
                ref={winCasementLeftRef}
                position={[leftHingeX, windowCenterY, -thicknessM * 0.2]}
                rotation={[0, targetWinCasementLeftRotY, 0]}
              >
                <group position={[halfLeafSpan * 0.5, 0, 0]}>
                  <WindowSashPanel
                    widthM={halfLeafSpan}
                    heightM={windowClearHeightM}
                    sashFrameW={0.026}
                    frameColor={trimColor}
                    mullionStyle={windowMullionStyle}
                    glassType={windowGlassType}
                    selected={selected}
                    onClick={selectHandler}
                    onDoubleClick={toggleDoorOpenHandler}
                    onPointerDown={handlePointerDown}
                    onPointerOver={handlePointerOver}
                    onPointerOut={handlePointerOut}
                  />
                </group>
              </group>
              <group
                ref={winCasementRightRef}
                position={[rightHingeX, windowCenterY, -thicknessM * 0.2]}
                rotation={[0, targetWinCasementRightRotY, 0]}
              >
                <group position={[halfLeafSpan * 0.5, 0, 0]}>
                  <WindowSashPanel
                    widthM={halfLeafSpan}
                    heightM={windowClearHeightM}
                    sashFrameW={0.026}
                    frameColor={trimColor}
                    mullionStyle={windowMullionStyle}
                    glassType={windowGlassType}
                    selected={selected}
                    onClick={selectHandler}
                    onDoubleClick={toggleDoorOpenHandler}
                    onPointerDown={handlePointerDown}
                    onPointerOver={handlePointerOver}
                    onPointerOut={handlePointerOut}
                  />
                </group>
              </group>
            </>
          )}
        </>
      )}

      {opening.kind === 'window' && windowStyle === 'awning' && (
        <group
          ref={winAwningRef}
          position={[0, sillM + heightM - frameThickness, -thicknessM * 0.2]}
          rotation={[targetWinAwningRotX, 0, 0]}
        >
          <group position={[0, -windowClearHeightM * 0.5, 0]}>
            <WindowSashPanel
              widthM={innerWidthM}
              heightM={windowClearHeightM}
              sashFrameW={0.028}
              frameColor={trimColor}
              mullionStyle={windowMullionStyle}
              glassType={windowGlassType}
              selected={selected}
              onClick={selectHandler}
              onDoubleClick={toggleDoorOpenHandler}
              onPointerDown={handlePointerDown}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
            />
          </group>
        </group>
      )}

      {/* Window Shutters, Blinds & Curtains */}
      {opening.kind === 'window' &&
        opening.windowCoveringType &&
        opening.windowCoveringType !== 'none' && (
          <WindowCoveringMesh
            coveringType={opening.windowCoveringType}
            openPct={opening.windowCoveringOpenPct ?? 50}
            colorHex={opening.windowCoveringColorHex ?? '#E4DDD2'}
            floorLength={opening.windowCurtainFloorLength !== false}
            widthM={widthM}
            innerWidthM={innerWidthM}
            heightM={heightM}
            clearHeightM={windowClearHeightM}
            sillM={sillM}
            frameThickness={frameThickness}
            thicknessM={thicknessM}
            onClick={selectHandler}
          />
        )}

      {/* Invisible click/drag hit target inside opening gap for smooth selection & wall-sliding */}
      <mesh
        position={[0, sillM + heightM * 0.5, 0]}
        onClick={selectHandler}
        onDoubleClick={toggleDoorOpenHandler}
        onPointerDown={handlePointerDown}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      >
        <boxGeometry args={[widthM, heightM, thicknessM]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Architectural 3D swing clearance arc(s) */}
      {arcPoints.length > 0 && (
        <Line
          points={arcPoints}
          color={selected ? '#2F5FD0' : '#8C877E'}
          lineWidth={selected ? 2 : 1.15}
          dashed={!selected}
          dashSize={0.1}
          gapSize={0.07}
        />
      )}
      {rightDoubleArcPoints.length > 0 && (
        <Line
          points={rightDoubleArcPoints}
          color={selected ? '#2F5FD0' : '#8C877E'}
          lineWidth={selected ? 2 : 1.15}
          dashed={!selected}
          dashSize={0.1}
          gapSize={0.07}
        />
      )}
    </group>
  );
}

interface OpeningsMeshProps {
  floor: Floor;
  elevationMm: number;
}

export function OpeningsMesh({ floor, elevationMm }: OpeningsMeshProps) {
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);
  const showDoorSwings = useEditorStore((s) => s.display.showDoorSwings);

  const wallById = useMemo(() => {
    const map = new Map<string, Wall>();
    for (const w of floor.walls) map.set(w.id, w);
    return map;
  }, [floor.walls]);

  return (
    <group position={[0, elevationMm * MM_TO_M, 0]}>
      {floor.openings.map((op) => {
        const wall = wallById.get(op.wallId);
        if (!wall) return null;
        return (
          <SingleOpeningMesh
            key={op.id}
            opening={op}
            wall={wall}
            selected={selection?.kind === 'opening' && selection.id === op.id}
            showSwings={showDoorSwings}
            onSelect={() => setSelection({ kind: 'opening', id: op.id })}
          />
        );
      })}
    </group>
  );
}
