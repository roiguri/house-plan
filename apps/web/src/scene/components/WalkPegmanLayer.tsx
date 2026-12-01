import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { detectRooms, pointInPolygon, type Floor } from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';
import { publishLiveDrawBadge } from './SceneHtmlOverlay';

const MM_TO_M = 0.001;

interface WalkPegmanLayerProps {
  floor: Floor;
  elevationMm: number;
}

/**
 * 3D drop target + standing little Pegman preview on the active floor while the user drags
 * the Pegman from the toolbar or is in click-to-drop Walk mode.
 */
export function WalkPegmanLayer({ floor, elevationMm }: WalkPegmanLayerProps) {
  const placingWalkPin = useEditorStore((s) => s.placingWalkPin);
  const setPlacingWalkPin = useEditorStore((s) => s.setPlacingWalkPin);
  const enterWalkAtPoint = useEditorStore((s) => s.enterWalkAtPoint);
  const { camera, gl } = useThree();

  const [hoverPos, setHoverPos] = useState<[number, number, number] | null>(null);
  const hoverPosRef = useRef<[number, number, number] | null>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const pegmanRef = useRef<THREE.Group>(null);

  const floorYM = elevationMm * MM_TO_M;

  const rooms = useMemo(
    () => (placingWalkPin ? detectRooms(floor.walls, floor.roomOverrides) : []),
    [placingWalkPin, floor.walls, floor.roomOverrides],
  );

  useEffect(() => {
    if (!placingWalkPin) {
      hoverPosRef.current = null;
      setHoverPos(null);
      publishLiveDrawBadge(null);
      return;
    }

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorYM);

    const raycastClientPoint = (clientX: number, clientY: number): THREE.Vector3 | null => {
      const rect = gl.domElement.getBoundingClientRect();
      if (
        rect.width <= 0 ||
        rect.height <= 0 ||
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return null;
      }
      ndc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      if (!raycaster.ray.intersectPlane(floorPlane, hit)) return null;
      return hit;
    };

    const updateHover = (clientX: number, clientY: number) => {
      const pt = raycastClientPoint(clientX, clientY);
      if (!pt) {
        hoverPosRef.current = null;
        setHoverPos(null);
        publishLiveDrawBadge(null);
        return;
      }
      const next: [number, number, number] = [pt.x, floorYM, pt.z];
      hoverPosRef.current = next;
      setHoverPos(next);

      const ptMm = { x: Math.round(pt.x / MM_TO_M), z: Math.round(pt.z / MM_TO_M) };
      const room = rooms.find((r) => pointInPolygon(ptMm, r.polygon));
      const verb = placingWalkPin === 'drag' ? 'Drop' : 'Click';
      publishLiveDrawBadge({
        worldPos: [pt.x, floorYM + 1.15, pt.z],
        text: room ? `${verb} to walk in ${room.name}` : `${verb} to walk here`,
      });
    };

    const onPointerMove = (ev: PointerEvent) => {
      updateHover(ev.clientX, ev.clientY);
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (placingWalkPin !== 'drag') return;
      const pt = raycastClientPoint(ev.clientX, ev.clientY);
      publishLiveDrawBadge(null);
      if (pt) {
        enterWalkAtPoint({
          x: Math.round(pt.x / MM_TO_M),
          z: Math.round(pt.z / MM_TO_M),
        });
      } else {
        setPlacingWalkPin(null);
      }
    };

    let clickDownPos: { x: number; y: number } | null = null;
    const onCanvasPointerDown = (ev: PointerEvent) => {
      if (placingWalkPin !== 'click' || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      clickDownPos = { x: ev.clientX, y: ev.clientY };
    };
    const onCanvasPointerUp = (ev: PointerEvent) => {
      if (placingWalkPin !== 'click' || (ev.pointerType === 'mouse' && ev.button !== 0) || !clickDownPos) return;
      const delta = Math.hypot(ev.clientX - clickDownPos.x, ev.clientY - clickDownPos.y);
      clickDownPos = null;
      if (delta > 10) return;
      const pt = raycastClientPoint(ev.clientX, ev.clientY);
      if (pt) {
        publishLiveDrawBadge(null);
        enterWalkAtPoint({
          x: Math.round(pt.x / MM_TO_M),
          z: Math.round(pt.z / MM_TO_M),
        });
      }
    };

    const dom = gl.domElement;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointerdown', onCanvasPointerDown);
    dom.addEventListener('pointerup', onCanvasPointerUp);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointerdown', onCanvasPointerDown);
      dom.removeEventListener('pointerup', onCanvasPointerUp);
      publishLiveDrawBadge(null);
    };
  }, [placingWalkPin, floorYM, camera, gl, rooms, enterWalkAtPoint, setPlacingWalkPin]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (ringRef.current) {
      const s = 1 + Math.sin(t * 5) * 0.08;
      ringRef.current.scale.set(s, s, 1);
    }
    if (pegmanRef.current) {
      pegmanRef.current.position.y = Math.abs(Math.sin(t * 4.5)) * 0.06;
    }
  });

  if (!placingWalkPin || !hoverPos) return null;

  return (
    <group position={hoverPos}>
      {/* Ground target disc + pulsing ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <circleGeometry args={[0.24, 32]} />
        <meshBasicMaterial color="#F59E0B" transparent opacity={0.28} depthWrite={false} />
      </mesh>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.016, 0]}>
        <ringGeometry args={[0.24, 0.31, 32]} />
        <meshBasicMaterial color="#D97706" transparent opacity={0.9} depthWrite={false} />
      </mesh>

      {/* Little 3D Pegman standing on the drop spot */}
      <group ref={pegmanRef}>
        {/* Legs */}
        <mesh position={[-0.055, 0.16, 0]}>
          <capsuleGeometry args={[0.038, 0.22, 6, 12]} />
          <meshStandardMaterial color="#D97706" roughness={0.45} />
        </mesh>
        <mesh position={[0.055, 0.16, 0]}>
          <capsuleGeometry args={[0.038, 0.22, 6, 12]} />
          <meshStandardMaterial color="#D97706" roughness={0.45} />
        </mesh>
        {/* Torso */}
        <mesh position={[0, 0.44, 0]}>
          <capsuleGeometry args={[0.1, 0.2, 8, 16]} />
          <meshStandardMaterial color="#F59E0B" roughness={0.4} />
        </mesh>
        {/* Head */}
        <mesh position={[0, 0.72, 0]}>
          <sphereGeometry args={[0.105, 16, 16]} />
          <meshStandardMaterial color="#FBBF24" roughness={0.35} />
        </mesh>
      </group>
    </group>
  );
}
