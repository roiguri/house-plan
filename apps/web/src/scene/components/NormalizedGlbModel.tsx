import { useEffect, useMemo, useState } from 'react';
import { type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import {
  computeNormalizedMeshTransform,
  type MeshBounds3D,
  type ModelAssetConfig,
} from '@house-plan/shared';

interface NormalizedGlbModelProps {
  modelAsset: ModelAssetConfig;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  selected?: boolean;
  locked?: boolean;
  ghost?: boolean;
  preview?: boolean;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerMove?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void;
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhysicalMaterial) {
          m.map?.dispose();
          m.normalMap?.dispose();
          m.roughnessMap?.dispose();
          m.metalnessMap?.dispose();
        }
        m.dispose();
      }
    }
  });
}

function cloneMaterialsOnTree(root: THREE.Object3D, castShadows: boolean): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadows;
      obj.receiveShadow = castShadows;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => m.clone());
      } else if (obj.material) {
        obj.material = obj.material.clone();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
          mat.userData.__origColor = mat.color.clone();
          mat.userData.__origEmissive = mat.emissive.clone();
          mat.userData.__origEmissiveInt = mat.emissiveIntensity;
          mat.userData.__origOpacity = mat.opacity;
          mat.userData.__origTransparent = mat.transparent;
        }
      }
    }
  });
}

export function NormalizedGlbModel({
  modelAsset,
  widthMm,
  depthMm,
  heightMm,
  selected = false,
  locked = false,
  ghost = false,
  preview = false,
  onClick,
  onPointerDown,
  onPointerMove,
  onPointerOver,
  onPointerOut,
}: NormalizedGlbModelProps) {
  const [loaded, setLoaded] = useState<{
    scene: THREE.Object3D;
    bounds: MeshBounds3D;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loadedRoot: THREE.Object3D | null = null;

    const handleScene = (root: THREE.Object3D) => {
      if (cancelled) {
        disposeObjectTree(root);
        return;
      }
      cloneMaterialsOnTree(root, !ghost && !preview);
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      if (box.isEmpty()) {
        disposeObjectTree(root);
        return;
      }
      loadedRoot = root;
      setLoaded({
        scene: root,
        bounds: {
          min: { x: box.min.x, y: box.min.y, z: box.min.z },
          max: { x: box.max.x, y: box.max.y, z: box.max.z },
        },
      });
    };

    if (modelAsset.format === 'obj') {
      const loader = new OBJLoader();
      loader.load(
        modelAsset.url,
        (group) => handleScene(group),
        undefined,
        () => {
          if (!cancelled) setLoaded(null);
        },
      );
    } else {
      const loader = new GLTFLoader();
      loader.load(
        modelAsset.url,
        (gltf) => handleScene(gltf.scene),
        undefined,
        () => {
          if (!cancelled) setLoaded(null);
        },
      );
    }

    return () => {
      cancelled = true;
      if (loadedRoot) {
        disposeObjectTree(loadedRoot);
        loadedRoot = null;
      }
    };
  }, [modelAsset.url, modelAsset.format, ghost, preview]);

  // Apply selection, lock, ghost, and placement-preview tint cleanly
  useEffect(() => {
    if (!loaded) return;
    const isLockedSel = selected && locked && !ghost && !preview;
    const tint = new THREE.Color(isLockedSel ? '#FEF3C7' : '#DCE7FD');

    loaded.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!(mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial)) {
          continue;
        }
        const origColor = (mat.userData.__origColor as THREE.Color | undefined) ?? mat.color;
        const origEmissive =
          (mat.userData.__origEmissive as THREE.Color | undefined) ?? new THREE.Color('#000000');
        const origEmissiveInt = (mat.userData.__origEmissiveInt as number | undefined) ?? 0;
        const origOpacity = (mat.userData.__origOpacity as number | undefined) ?? 1;
        const origTransparent = Boolean(mat.userData.__origTransparent);

        if (ghost) {
          mat.color.set('#5B8FB9');
          mat.emissive.set('#000000');
          mat.emissiveIntensity = 0;
          mat.transparent = true;
          mat.opacity = 0.18;
          mat.depthWrite = false;
        } else if (preview) {
          mat.color.copy(origColor);
          mat.emissive.set('#1E7F5C');
          mat.emissiveIntensity = 0.1;
          mat.transparent = true;
          mat.opacity = 0.56;
          mat.depthWrite = false;
        } else if (selected) {
          mat.color.copy(origColor).lerp(tint, isLockedSel ? 0.24 : 0.26);
          mat.emissive.set(isLockedSel ? '#B45309' : '#2F5FD0');
          mat.emissiveIntensity = isLockedSel ? 0.1 : 0.14;
          mat.transparent = origTransparent;
          mat.opacity = origOpacity;
          mat.depthWrite = !origTransparent;
        } else {
          mat.color.copy(origColor);
          mat.emissive.copy(origEmissive);
          mat.emissiveIntensity = origEmissiveInt;
          mat.transparent = origTransparent;
          mat.opacity = origOpacity;
          mat.depthWrite = !origTransparent;
        }
        mat.needsUpdate = true;
      }
    });
  }, [loaded, selected, locked, ghost, preview]);

  const transform = useMemo(() => {
    if (!loaded) return null;
    return computeNormalizedMeshTransform(
      loaded.bounds,
      { widthMm, depthMm, heightMm },
      {
        frontYawDeg: modelAsset.frontYawDeg,
        zUpFix: modelAsset.zUpFix,
        scaleMode: modelAsset.scaleMode,
        triangleCount: modelAsset.triangleCount,
        fileSizeBytes: modelAsset.fileSizeBytes,
      },
    );
  }, [
    loaded,
    widthMm,
    depthMm,
    heightMm,
    modelAsset.frontYawDeg,
    modelAsset.zUpFix,
    modelAsset.scaleMode,
    modelAsset.triangleCount,
    modelAsset.fileSizeBytes,
  ]);

  if (!loaded || !transform) {
    const wM = widthMm * 0.001;
    const hM = heightMm * 0.001;
    const dM = depthMm * 0.001;
    return (
      <mesh
        position={[0, hM * 0.5, 0]}
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerOver={onPointerOver}
        onPointerOut={onPointerOut}
      >
        <boxGeometry args={[wM, hM, dM]} />
        <meshStandardMaterial
          color="#D6D1C7"
          transparent
          opacity={0.45}
          roughness={0.85}
          depthWrite={false}
        />
      </mesh>
    );
  }

  const yawRad = (modelAsset.frontYawDeg * Math.PI) / 180;
  const xFixRad = modelAsset.zUpFix ? -Math.PI / 2 : 0;

  return (
    <group position={[transform.offsetM.x, transform.offsetM.y, transform.offsetM.z]}>
      <group scale={[transform.scale.x, transform.scale.y, transform.scale.z]}>
        <group rotation={[0, yawRad, 0]}>
          <group rotation={[xFixRad, 0, 0]}>
            <primitive
              object={loaded.scene}
              onClick={onClick}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerOver={onPointerOver}
              onPointerOut={onPointerOut}
            />
          </group>
        </group>
      </group>
    </group>
  );
}
