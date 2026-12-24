import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getFloorPlacedItems, getPlacedItemOwnership, type Floor } from '@house-plan/shared';
import { apiClient } from '../../api/client';
import { useEditorStore } from '../../store/useEditorStore';

const MM_TO_M = 0.001;
const PAD_MM = 500;
const MAX_RENDER_DIM = 1600;
const DEBOUNCE_MS = 1800;

function linearToSrgbByte(byteVal: number): number {
  const c = byteVal / 255;
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(s * 255)));
}

interface HaFloorplanCaptureProps {
  activeFloor: Floor;
  activeElevationMm: number;
}

/**
 * Silently captures a crisp top-down orthographic PNG of the real 2D Three.js scene
 * with "to buy" items hidden and interior virtual lights turned OFF, paired with exact
 * millimeter world bounds so Home Assistant can project linked entities pixel-exact.
 *
 * Triggers automatically when exiting Edit mode (after changes) or after saves in Edit mode.
 */
export function HaFloorplanCapture({ activeFloor, activeElevationMm }: HaFloorplanCaptureProps) {
  const { gl, scene } = useThree();
  const project = useEditorStore((s) => s.project);
  const readOnlyMode = useEditorStore((s) => s.readOnlyMode);
  const focusedRoomId = useEditorStore((s) => s.focusedRoomId);
  const prevReadOnlyRef = useRef<boolean>(readOnlyMode);
  const lastCapturedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    const exitedEditMode = prevReadOnlyRef.current === false && readOnlyMode === true;
    prevReadOnlyRef.current = readOnlyMode;

    if (!project || focusedRoomId) return;
    if (activeFloor.walls.length === 0) return;

    // Only capture while editing (after saves) or immediately upon leaving Edit mode.
    if (readOnlyMode && !exitedEditMode) return;

    const versionKey = `${project.id}:${activeFloor.id}:${project.updatedAt}`;
    if (!exitedEditMode && lastCapturedKeyRef.current === versionKey) return;

    const delayMs = exitedEditMode ? 350 : DEBOUNCE_MS;
    const timer = window.setTimeout(() => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;

      try {
        const items = getFloorPlacedItems(project, activeFloor.id).filter(
          (item) => getPlacedItemOwnership(item) !== 'to_buy',
        );
        let minX = Number.POSITIVE_INFINITY;
        let maxX = Number.NEGATIVE_INFINITY;
        let minZ = Number.POSITIVE_INFINITY;
        let maxZ = Number.NEGATIVE_INFINITY;

        const include = (x: number, z: number): void => {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        };

        for (const w of activeFloor.walls) {
          const pad = Math.ceil(w.thicknessMm / 2);
          include(w.start.x - pad, w.start.z - pad);
          include(w.start.x + pad, w.start.z + pad);
          include(w.end.x - pad, w.end.z - pad);
          include(w.end.x + pad, w.end.z + pad);
        }
        for (const item of items) {
          const halfSpan = Math.ceil(Math.hypot(item.widthMm, item.depthMm) / 2);
          include(item.position.x - halfSpan, item.position.z - halfSpan);
          include(item.position.x + halfSpan, item.position.z + halfSpan);
        }

        if (!Number.isFinite(minX) || !Number.isFinite(minZ)) return;

        minX -= PAD_MM;
        maxX += PAD_MM;
        minZ -= PAD_MM;
        maxZ += PAD_MM;

        const spanX = Math.max(1000, maxX - minX);
        const spanZ = Math.max(1000, maxZ - minZ);
        const scale = MAX_RENDER_DIM / Math.max(spanX, spanZ);
        const widthPx = Math.max(256, Math.round(spanX * scale));
        const heightPx = Math.max(256, Math.round(spanZ * scale));

        const centerX = ((minX + maxX) / 2) * MM_TO_M;
        const centerZ = ((minZ + maxZ) / 2) * MM_TO_M;
        const halfW = (spanX / 2) * MM_TO_M;
        const halfH = (spanZ / 2) * MM_TO_M;
        const floorY = activeElevationMm * MM_TO_M;

        const orthoCam = new THREE.OrthographicCamera(
          -halfW,
          halfW,
          halfH,
          -halfH,
          0.1,
          50,
        );
        orthoCam.up.set(0, 0, -1);
        orthoCam.position.set(centerX, floorY + 15, centerZ);
        orthoCam.lookAt(centerX, floorY, centerZ);
        orthoCam.updateProjectionMatrix();

        const rt = new THREE.WebGLRenderTarget(widthPx, heightPx, {
          samples: 4,
          type: THREE.UnsignedByteType,
        });

        // Temporarily hide "to buy" / ghost / preview items and turn OFF interior virtual lights
        // for this single offscreen frame, then restore immediately with zero viewport flicker.
        const hiddenNodes: Array<{ obj: THREE.Object3D; prevVisible: boolean }> = [];
        scene.traverse((obj) => {
          if (!obj.visible) return;
          const isToBuy = obj.userData?.haHideInFloorplan === true;
          const isInteriorLight =
            obj instanceof THREE.PointLight || obj instanceof THREE.SpotLight;
          if (isToBuy || isInteriorLight) {
            hiddenNodes.push({ obj, prevVisible: obj.visible });
            obj.visible = false;
          }
        });

        const pixels = new Uint8Array(widthPx * heightPx * 4);
        const prevTarget = gl.getRenderTarget();
        try {
          gl.setRenderTarget(rt);
          gl.clear();
          gl.render(scene, orthoCam);
          gl.readRenderTargetPixels(rt, 0, 0, widthPx, heightPx, pixels);
        } finally {
          for (const entry of hiddenNodes) {
            entry.obj.visible = entry.prevVisible;
          }
          gl.setRenderTarget(prevTarget);
          rt.dispose();
        }

        const canvas = document.createElement('canvas');
        canvas.width = widthPx;
        canvas.height = heightPx;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const imgData = ctx.createImageData(widthPx, heightPx);
        const dst = imgData.data;
        for (let row = 0; row < heightPx; row++) {
          const srcRowOffset = (heightPx - 1 - row) * widthPx * 4;
          const dstRowOffset = row * widthPx * 4;
          for (let col = 0; col < widthPx * 4; col += 4) {
            dst[dstRowOffset + col] = linearToSrgbByte(pixels[srcRowOffset + col]!);
            dst[dstRowOffset + col + 1] = linearToSrgbByte(pixels[srcRowOffset + col + 1]!);
            dst[dstRowOffset + col + 2] = linearToSrgbByte(pixels[srcRowOffset + col + 2]!);
            dst[dstRowOffset + col + 3] = 255;
          }
        }
        ctx.putImageData(imgData, 0, 0);

        const boundsPayload = {
          floorId: activeFloor.id,
          minX: Math.round(minX),
          maxX: Math.round(maxX),
          minZ: Math.round(minZ),
          maxZ: Math.round(maxZ),
          widthPx,
          heightPx,
        };

        canvas.toBlob((blob) => {
          if (!blob) {
            inFlightRef.current = false;
            return;
          }
          apiClient
            .uploadHaFloorplanRender(project.id, blob, boundsPayload)
            .then(() => {
              lastCapturedKeyRef.current = versionKey;
            })
            .catch(() => undefined)
            .finally(() => {
              inFlightRef.current = false;
            });
        }, 'image/png');
        return;
      } catch {
        inFlightRef.current = false;
      }
      inFlightRef.current = false;
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [activeElevationMm, activeFloor, focusedRoomId, gl, project, readOnlyMode, scene]);

  return null;
}
