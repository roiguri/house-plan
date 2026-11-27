import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { getBlueprintDimensionsMm, type BlueprintUnderlay } from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;

interface BlueprintPlaneProps {
  blueprint: BlueprintUnderlay;
  elevationMm: number;
}

export function blueprintPixelToWorld(
  px: { x: number; y: number },
  bp: BlueprintUnderlay,
  elevationMm: number,
): THREE.Vector3 {
  const localXMm = (px.x - bp.imageWidthPx * 0.5) * bp.mmPerPixel;
  const localZMm = (px.y - bp.imageHeightPx * 0.5) * bp.mmPerPixel;
  const rad = (bp.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const worldXMm = bp.offsetXMm + localXMm * cos - localZMm * sin;
  const worldZMm = bp.offsetZMm + localXMm * sin + localZMm * cos;
  return new THREE.Vector3(worldXMm * MM_TO_M, elevationMm * MM_TO_M + 0.012, worldZMm * MM_TO_M);
}

export function worldToBlueprintPixel(
  worldPt: { x: number; z: number },
  bp: BlueprintUnderlay,
): { x: number; y: number } | null {
  const dxMm = worldPt.x / MM_TO_M - bp.offsetXMm;
  const dzMm = worldPt.z / MM_TO_M - bp.offsetZMm;
  const rad = (-bp.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const localXMm = dxMm * cos - dzMm * sin;
  const localZMm = dxMm * sin + dzMm * cos;
  const pxX = localXMm / bp.mmPerPixel + bp.imageWidthPx * 0.5;
  const pxY = localZMm / bp.mmPerPixel + bp.imageHeightPx * 0.5;

  if (pxX < 0 || pxX > bp.imageWidthPx || pxY < 0 || pxY > bp.imageHeightPx) {
    return null;
  }
  return { x: pxX, y: pxY };
}

export function BlueprintPlane({ blueprint, elevationMm }: BlueprintPlaneProps) {
  const calibration = useEditorStore((s) => s.calibration);
  const [texture, setTexture] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    let disposed = false;
    const loader = new THREE.TextureLoader();
    let loadedTex: THREE.Texture | null = null;

    loader.load(
      blueprint.url,
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        loadedTex = tex;
        setTexture(tex);
      },
      undefined,
      () => {
        if (!disposed) setTexture(null);
      },
    );

    return () => {
      disposed = true;
      if (loadedTex) {
        loadedTex.dispose();
      }
    };
  }, [blueprint.url]);

  if (!blueprint.visible || !texture) {
    return null;
  }

  const { widthMm, depthMm } = getBlueprintDimensionsMm(blueprint);
  const yM = elevationMm * MM_TO_M + 0.002;
  const p1World = calibration.p1Px ? blueprintPixelToWorld(calibration.p1Px, blueprint, elevationMm) : null;
  const p2World = calibration.p2Px ? blueprintPixelToWorld(calibration.p2Px, blueprint, elevationMm) : null;

  return (
    <group>
      <mesh
        position={[blueprint.offsetXMm * MM_TO_M, yM, blueprint.offsetZMm * MM_TO_M]}
        rotation={[-Math.PI / 2, 0, -(blueprint.rotationDeg * Math.PI) / 180]}
        renderOrder={1}
      >
        <planeGeometry args={[widthMm * MM_TO_M, depthMm * MM_TO_M]} />
        <meshBasicMaterial
          map={texture}
          transparent
          opacity={blueprint.opacity}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {p1World && (
        <mesh position={p1World}>
          <sphereGeometry args={[0.1, 16, 16]} />
          <meshBasicMaterial color="#1E7F5C" />
        </mesh>
      )}
      {p2World && (
        <mesh position={p2World}>
          <sphereGeometry args={[0.1, 16, 16]} />
          <meshBasicMaterial color="#1E7F5C" />
        </mesh>
      )}
      {p1World && p2World && (
        <Line
          points={[p1World, p2World]}
          color="#1E7F5C"
          lineWidth={2}
          dashed
          dashSize={0.18}
          gapSize={0.1}
        />
      )}
    </group>
  );
}
