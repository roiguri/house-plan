import { useEffect, useMemo, useRef, useState } from 'react';
import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import {
  MAX_ACTIVE_ITEM_LIGHTS,
  computeBaseboardInsetMm,
  computeMotionTransform,
  createCeilingHeightResolver,
  effectiveOpenAmount,
  getActiveVariant,
  getItemFootprint2D,
  getPlacedItemOwnership,
  getPlannedChangesFor,
  getSnapItemsForItem,
  isPlacedItemInRoom,
  itemHasMotion,
  kelvinToHexColor,
  snapItemOnHostWall,
  snapPlacedItem,
  wallLeftNormal,
  type DetectedRoom,
  type FaceTextures,
  type Floor,
  type ItemLight,
  type PlacedItem,
  type Point2DMm,
  type Wall,
} from '@house-plan/shared';
import { getEffectiveFloorPlacedItems, useEditorStore } from '../../store/useEditorStore';
import { buildFurnitureParts } from '../geometry/buildFurnitureGeometry';
import { NormalizedGlbModel } from './NormalizedGlbModel';
import { publishLiveDrawBadge } from './SceneHtmlOverlay';

const MM_TO_M = 0.001;

interface ItemSpotLightProps {
  light: ItemLight;
  colorHex: string;
  intensity: number;
}

function ItemSpotLight({ light, colorHex, intensity }: ItemSpotLightProps) {
  const spotRef = useRef<THREE.SpotLight>(null);
  const targetRef = useRef<THREE.Object3D>(null);

  const lx = light.offsetMm.x * MM_TO_M;
  const ly = light.offsetMm.y * MM_TO_M;
  const lz = light.offsetMm.z * MM_TO_M;
  const pitchRad = ((light.aimPitchDeg ?? -90) * Math.PI) / 180;
  const tx = lx;
  const ty = ly + Math.sin(pitchRad);
  const tz = lz + Math.cos(pitchRad);
  const halfAngleRad = ((light.beamAngleDeg ?? 60) * Math.PI) / 360;

  useEffect(() => {
    if (spotRef.current && targetRef.current) {
      spotRef.current.target = targetRef.current;
    }
  }, [tx, ty, tz]);

  return (
    <>
      <object3D ref={targetRef} position={[tx, ty, tz]} />
      <spotLight
        ref={spotRef}
        position={[lx, ly, lz]}
        color={colorHex}
        intensity={intensity}
        angle={halfAngleRad}
        penumbra={0.35}
        distance={6}
        decay={2}
        castShadow={false}
      />
    </>
  );
}

interface SinglePlacedItemMeshProps {
  item: PlacedItem;
  selected: boolean;
  ghost: boolean;
  preview?: boolean;
  emitLightNode?: boolean;
  replacedMarker?: boolean;
  pickEligible?: boolean;
  pickKind?: 'replaces' | 'moves' | null;
  draggableGhost?: boolean;
  dashedFootprint?: boolean;
  nonInteractive?: boolean;
  onSelect: () => void;
  onPick?: () => void;
  onPrepareDrag: (
    item: PlacedItem,
    grabOffsetMm: Point2DMm,
    hitWorldYMm: number,
    startClientX: number,
    startClientY: number,
  ) => void;
  onLockedDragAttempt: (item: PlacedItem, startClientX: number, startClientY: number) => void;
  onMeasureHit: (worldPt: THREE.Vector3) => void;
  onMeasureHover: (worldPt: THREE.Vector3) => void;
}

const FACE_ORDER: Array<keyof FaceTextures> = ['right', 'left', 'top', 'bottom', 'front', 'back'];

function hasAnyFaceTexture(ft?: FaceTextures): boolean {
  if (!ft) return false;
  return Boolean(ft.front || ft.back || ft.left || ft.right || ft.top || ft.bottom);
}

function MultiFacePhotoBox({
  widthMm,
  depthMm,
  heightMm,
  primaryColor,
  faceTextures,
  fallbackFrontUrl,
  selected,
  isLockedSelection,
  ghost,
  preview,
  onClick,
  onPointerDown,
  onPointerMove,
  onPointerOver,
  onPointerOut,
}: {
  widthMm: number;
  depthMm: number;
  heightMm: number;
  primaryColor: string;
  faceTextures: FaceTextures;
  fallbackFrontUrl?: string;
  selected: boolean;
  isLockedSelection: boolean;
  ghost: boolean;
  preview: boolean;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerMove?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void;
}) {
  const [loadedMap, setLoadedMap] = useState<Partial<Record<keyof FaceTextures, THREE.Texture>>>({});

  const urlsKey = FACE_ORDER.map((k) => (k === 'front' ? faceTextures.front ?? fallbackFrontUrl ?? '' : faceTextures[k] ?? '')).join('|');

  useEffect(() => {
    if (ghost) {
      setLoadedMap({});
      return;
    }
    let cancelled = false;
    const loader = new THREE.TextureLoader();
    const created: THREE.Texture[] = [];
    const next: Partial<Record<keyof FaceTextures, THREE.Texture>> = {};

    const entries = FACE_ORDER.map((face) => [
      face,
      face === 'front' ? faceTextures.front ?? fallbackFrontUrl : faceTextures[face],
    ] as const).filter((pair): pair is [keyof FaceTextures, string] => Boolean(pair[1]));

    if (entries.length === 0) {
      setLoadedMap({});
      return;
    }

    let remaining = entries.length;
    for (const [face, url] of entries) {
      loader.load(
        url,
        (tex) => {
          if (cancelled) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 4;
          tex.needsUpdate = true;
          created.push(tex);
          next[face] = tex;
          remaining -= 1;
          if (remaining === 0) {
            setLoadedMap({ ...next });
          }
        },
        undefined,
        () => {
          remaining -= 1;
          if (!cancelled && remaining === 0) {
            setLoadedMap({ ...next });
          }
        },
      );
    }

    return () => {
      cancelled = true;
      created.forEach((t) => t.dispose());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlsKey, ghost]);

  const materials = useMemo(() => {
    const selectionTint = new THREE.Color(isLockedSelection ? '#FEF3C7' : '#DCE7FD');
    const selectionEmissive = isLockedSelection ? '#B45309' : '#2F5FD0';
    return FACE_ORDER.map((face) => {
      if (ghost) {
        return new THREE.MeshStandardMaterial({
          color: '#5B8FB9',
          transparent: true,
          opacity: 0.16,
          roughness: 0.9,
          depthWrite: false,
        });
      }
      const tex = loadedMap[face] ?? null;
      const baseColor = new THREE.Color(tex ? '#FFFFFF' : primaryColor);
      if (selected) {
        baseColor.lerp(selectionTint, isLockedSelection ? 0.2 : 0.22);
      }
      return new THREE.MeshStandardMaterial({
        color: baseColor,
        map: tex,
        emissive: selected ? selectionEmissive : '#000000',
        emissiveIntensity: selected ? 0.12 : 0,
        roughness: tex ? 0.72 : 0.78,
        metalness: 0.04,
        transparent: preview,
        opacity: preview ? 0.55 : 1,
        depthWrite: !preview,
      });
    });
  }, [loadedMap, primaryColor, selected, isLockedSelection, ghost, preview]);

  useEffect(() => {
    return () => {
      materials.forEach((m) => m.dispose());
    };
  }, [materials]);

  const wM = widthMm * MM_TO_M;
  const hM = heightMm * MM_TO_M;
  const dM = depthMm * MM_TO_M;

  return (
    <mesh
      position={[0, hM * 0.5, 0]}
      material={materials}
      castShadow={!ghost && !preview}
      receiveShadow={!ghost}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
    >
      <boxGeometry args={[wM, hM, dM]} />
    </mesh>
  );
}

function SinglePlacedItemMesh({
  item,
  selected,
  ghost,
  preview = false,
  emitLightNode = false,
  replacedMarker = false,
  pickEligible = false,
  pickKind = null,
  draggableGhost = false,
  dashedFootprint = false,
  nonInteractive = false,
  onSelect,
  onPick,
  onPrepareDrag,
  onLockedDragAttempt,
  onMeasureHit,
  onMeasureHover,
}: SinglePlacedItemMeshProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const setHoveringSelectedObject = useEditorStore((s) => s.setHoveringSelectedObject);
  const hoveredRef = useRef(false);
  const ownsHoverLockRef = useRef(false);
  const lockedAttemptCleanupRef = useRef<(() => void) | null>(null);
  const [pickHovered, setPickHovered] = useState(false);
  useEffect(() => {
    if (!pickEligible) setPickHovered(false);
  }, [pickEligible]);
  const isLockedSelection = selected && Boolean(item.locked) && !ghost && !preview;
  const isGlbModel = item.renderMode === 'mesh_glb' && Boolean(item.modelAsset);
  const isMultiFaceBox =
    !isGlbModel && item.renderMode !== 'compound' && hasAnyFaceTexture(item.faceTextures);

  const [photoTexture, setPhotoTexture] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!item.photoTextureUrl || ghost) {
      setPhotoTexture(null);
      return;
    }
    let cancelled = false;
    let loadedTex: THREE.Texture | null = null;
    const loader = new THREE.TextureLoader();
    loader.load(
      item.photoTextureUrl,
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        loadedTex = tex;
        setPhotoTexture(tex);
      },
      undefined,
      () => {
        if (!cancelled) setPhotoTexture(null);
      },
    );
    return () => {
      cancelled = true;
      if (loadedTex) {
        loadedTex.dispose();
      }
    };
  }, [item.photoTextureUrl, ghost]);

  const parts = useMemo(
    () =>
      isGlbModel
        ? []
        : buildFurnitureParts({
            recipe: item.recipe,
            widthMm: item.widthMm,
            depthMm: item.depthMm,
            heightMm: item.heightMm,
            primaryColor: item.primaryColor,
            accentColor: item.accentColor,
            renderMode: item.renderMode,
            compoundParts: item.compoundParts,
          }),
    [
      isGlbModel,
      item.recipe,
      item.widthMm,
      item.depthMm,
      item.heightMm,
      item.primaryColor,
      item.accentColor,
      item.renderMode,
      item.compoundParts,
    ],
  );

  useEffect(() => {
    return () => {
      parts.forEach((p) => p.geometry.dispose());
    };
  }, [parts]);

  const isLampOn = Boolean(!ghost && !preview && item.light && item.lightOn !== false);
  const effectiveLumens = item.lightLumensOverride ?? item.light?.lumens ?? 400;
  const lightColorHex = item.light ? kelvinToHexColor(item.light.kelvin) : '#FFE4B5';
  const lightIntensity = isLampOn ? Math.min(8, (effectiveLumens / 350) * 1.4) : 0;
  const glowEmissiveIntensity = isLampOn
    ? Math.max(0.35, Math.min(2.2, effectiveLumens / 400))
    : 0;

  const materials = useMemo(() => {
    const selectionTint = new THREE.Color(isLockedSelection ? '#FEF3C7' : '#DCE7FD');
    const selectionEmissive = isLockedSelection ? '#B45309' : '#2F5FD0';
    return parts.map((p) => {
      if (ghost) {
        return new THREE.MeshStandardMaterial({
          color: '#5B8FB9',
          transparent: true,
          opacity: 0.16,
          roughness: 0.9,
          depthWrite: false,
        });
      }
      if (preview) {
        return new THREE.MeshStandardMaterial({
          color: selected ? '#2F5FD0' : p.color,
          transparent: true,
          opacity: 0.52,
          roughness: p.roughness,
          metalness: p.metalness,
          depthWrite: false,
        });
      }
      const isTransparent = Boolean(p.transparent);
      const usePhoto = Boolean(p.isPhotoSurface && photoTexture);
      const baseColor = new THREE.Color(usePhoto ? '#FFFFFF' : p.color);
      if (selected) {
        baseColor.lerp(selectionTint, isLockedSelection ? 0.24 : 0.26);
      }
      const useGlow = Boolean(p.isGlow && isLampOn);
      return new THREE.MeshStandardMaterial({
        color: baseColor,
        map: usePhoto ? photoTexture : null,
        emissive: selected ? selectionEmissive : useGlow ? lightColorHex : '#000000',
        emissiveIntensity: selected
          ? isLockedSelection
            ? 0.1
            : 0.14
          : useGlow
            ? glowEmissiveIntensity
            : 0,
        roughness: p.roughness,
        metalness: p.metalness,
        transparent: isTransparent,
        opacity: p.opacity ?? 1,
        depthWrite: !isTransparent,
        polygonOffset: usePhoto,
        polygonOffsetFactor: usePhoto ? -1 : 0,
        polygonOffsetUnits: usePhoto ? -1 : 0,
      });
    });
  }, [
    parts,
    ghost,
    preview,
    selected,
    isLockedSelection,
    photoTexture,
    isLampOn,
    lightColorHex,
    glowEmissiveIntensity,
  ]);

  useEffect(() => {
    return () => {
      materials.forEach((m) => m.dispose());
    };
  }, [materials]);

  const bboxEdges = useMemo(() => {
    const box = new THREE.BoxGeometry(
      item.widthMm * MM_TO_M + 0.02,
      item.heightMm * MM_TO_M + 0.02,
      item.depthMm * MM_TO_M + 0.02,
    );
    box.translate(0, item.heightMm * 0.5 * MM_TO_M, 0);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    return edges;
  }, [item.widthMm, item.heightMm, item.depthMm]);

  useEffect(() => {
    return () => {
      bboxEdges.dispose();
    };
  }, [bboxEdges]);

  const halfW = item.widthMm * 0.5 * MM_TO_M;
  const halfD = item.depthMm * 0.5 * MM_TO_M;
  const rotY = -(item.rotationDeg * Math.PI) / 180;

  const footprintPts = useMemo<[number, number, number][]>(
    () => [
      [-halfW, 0.012, -halfD],
      [halfW, 0.012, -halfD],
      [halfW, 0.012, halfD],
      [-halfW, 0.012, halfD],
      [-halfW, 0.012, -halfD],
    ],
    [halfW, halfD],
  );

  const frontChevronPts = useMemo<[number, number, number][]>(
    () => [
      [-Math.min(0.14, halfW * 0.4), 0.014, halfD + 0.02],
      [0, 0.014, halfD + 0.09],
      [Math.min(0.14, halfW * 0.4), 0.014, halfD + 0.02],
    ],
    [halfW, halfD],
  );

  const readOnlyMode = useEditorStore((s) => s.readOnlyMode);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const placingCatalogItemId = useEditorStore((s) => s.placingCatalogItemId);
  const updatePlacedItem = useEditorStore((s) => s.updatePlacedItem);
  const isViewOnlyMode = activeTool === 'view' || readOnlyMode || cameraMode === 'walk';
  const hasLight = Boolean(item.light);
  const hasMotion = itemHasMotion(item);
  const canClickToggleMotion = hasMotion && !hasLight;
  const targetOpenAmount = effectiveOpenAmount(item);

  const pointLightRef = useRef<THREE.PointLight>(null);
  const lampFadeRef = useRef(isLampOn ? 1 : 0);
  const viewTooltipShownRef = useRef(false);
  const motionGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const openAnimRef = useRef({
    current: targetOpenAmount,
    start: targetOpenAmount,
    target: targetOpenAmount,
    progress: 1,
  });

  useEffect(() => {
    if (!hasMotion) return;
    if (ghost || preview) {
      openAnimRef.current = {
        current: targetOpenAmount,
        start: targetOpenAmount,
        target: targetOpenAmount,
        progress: 1,
      };
      for (let i = 0; i < parts.length; i++) {
        const m = parts[i]?.motion;
        const grp = motionGroupRefs.current[i];
        if (m && grp) {
          const tf = computeMotionTransform(m, targetOpenAmount);
          grp.position.set(tf.position[0], tf.position[1], tf.position[2]);
          grp.rotation.set(tf.rotation[0], tf.rotation[1], tf.rotation[2]);
          grp.scale.set(tf.scale[0], tf.scale[1], tf.scale[2]);
        }
      }
      return;
    }
    const anim = openAnimRef.current;
    if (Math.abs(anim.target - targetOpenAmount) > 0.001) {
      anim.start = anim.current;
      anim.target = targetOpenAmount;
      anim.progress = 0;
    }
  }, [hasMotion, targetOpenAmount, ghost, preview, parts]);

  useFrame((_, delta) => {
    if (ghost || preview) return;
    if (hasLight) {
      const target = isLampOn ? 1 : 0;
      const prev = lampFadeRef.current;
      if (Math.abs(target - prev) > 0.002) {
        const step = Math.min(1, delta / 0.15);
        const next = prev + (target - prev) * Math.min(1, step * 2.5);
        lampFadeRef.current = Math.abs(target - next) < 0.005 ? target : next;
        const f = lampFadeRef.current;
        if (pointLightRef.current) {
          pointLightRef.current.intensity = lightIntensity * f;
        }
        if (!selected) {
          for (let i = 0; i < parts.length; i++) {
            if (parts[i]?.isGlow && materials[i]) {
              materials[i]!.emissiveIntensity = glowEmissiveIntensity * f;
            }
          }
        }
      }
    }
    if (hasMotion) {
      const anim = openAnimRef.current;
      if (anim.progress < 1) {
        anim.progress = Math.min(1, anim.progress + delta / 0.25);
        const p = anim.progress;
        const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        anim.current = anim.start + (anim.target - anim.start) * eased;
        for (let i = 0; i < parts.length; i++) {
          const m = parts[i]?.motion;
          const grp = motionGroupRefs.current[i];
          if (m && grp) {
            const tf = computeMotionTransform(m, anim.current);
            grp.position.set(tf.position[0], tf.position[1], tf.position[2]);
            grp.rotation.set(tf.rotation[0], tf.rotation[1], tf.rotation[2]);
            grp.scale.set(tf.scale[0], tf.scale[1], tf.scale[2]);
          }
        }
      }
    }
  });

  const toggleLamp = () => {
    if (!hasLight) return;
    updatePlacedItem(item.id, { lightOn: !(item.lightOn ?? true) });
  };

  const toggleOpen = () => {
    if (!hasMotion) return;
    updatePlacedItem(item.id, { openAmount: targetOpenAmount < 0.5 ? 1 : 0 });
  };
  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (ghost || placingCatalogItemId) return;
    if (draggableGhost) {
      if (e.button !== 0) return;
      e.stopPropagation();
      const hitXMm = Math.round(e.point.x / MM_TO_M);
      const hitYMm = Math.round(e.point.y / MM_TO_M);
      const hitZMm = Math.round(e.point.z / MM_TO_M);
      onPrepareDrag(
        item,
        {
          x: item.position.x - hitXMm,
          z: item.position.z - hitZMm,
        },
        hitYMm,
        e.clientX,
        e.clientY,
      );
      return;
    }
    if (preview) return;
    if (pickKind) {
      if (e.button === 0) e.stopPropagation();
      return;
    }
    if (activeTool === 'measure') {
      if (e.button === 0) {
        e.stopPropagation();
        onMeasureHit(e.point);
      }
      return;
    }
    if (isViewOnlyMode) return;
    if (activeTool !== 'select' || e.button !== 0) return;
    e.stopPropagation();
    if (!selected) {
      onSelect();
      return;
    }
    if (item.locked) {
      lockedAttemptCleanupRef.current?.();
      const startX = e.clientX;
      const startY = e.clientY;
      let shown = false;
      const onMove = (ev: PointerEvent) => {
        if (!shown && Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 5) {
          shown = true;
          onLockedDragAttempt(item, startX, startY);
        }
      };
      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', cleanup);
        if (shown) publishLiveDrawBadge(null);
        if (!hoveredRef.current && ownsHoverLockRef.current) {
          ownsHoverLockRef.current = false;
          setHoveringSelectedObject(false);
        }
        if (!hoveredRef.current && document.body.style.cursor === 'not-allowed') {
          document.body.style.cursor = '';
        }
        if (lockedAttemptCleanupRef.current === cleanup) {
          lockedAttemptCleanupRef.current = null;
        }
      };
      lockedAttemptCleanupRef.current = cleanup;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', cleanup);
      return;
    }
    const hitXMm = Math.round(e.point.x / MM_TO_M);
    const hitYMm = Math.round(e.point.y / MM_TO_M);
    const hitZMm = Math.round(e.point.z / MM_TO_M);
    onPrepareDrag(
      item,
      {
        x: item.position.x - hitXMm,
        z: item.position.z - hitZMm,
      },
      hitYMm,
      e.clientX,
      e.clientY,
    );
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (ghost || preview || placingCatalogItemId) return;
    if (pickKind) {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (pickEligible && (e.delta ?? 0) <= 10) {
        publishLiveDrawBadge(null);
        onPick?.();
      }
      return;
    }
    if (isViewOnlyMode && hasLight) {
      e.stopPropagation();
      if ((e.delta ?? 0) <= 10) {
        toggleLamp();
        if (viewTooltipShownRef.current) {
          const nextOn = !(item.lightOn ?? true);
          publishLiveDrawBadge({
            worldPos: [
              item.position.x * MM_TO_M,
              (item.elevationMm - (item.hangBelowMm ?? 0) + item.heightMm + 160) * MM_TO_M,
              item.position.z * MM_TO_M,
            ],
            text: `${item.name} — click to turn ${nextOn ? 'off' : 'on'}`,
          });
        }
      }
      return;
    }
    if (isViewOnlyMode && canClickToggleMotion) {
      e.stopPropagation();
      if ((e.delta ?? 0) <= 10) {
        toggleOpen();
        if (viewTooltipShownRef.current) {
          const nextOpen = targetOpenAmount < 0.5;
          publishLiveDrawBadge({
            worldPos: [
              item.position.x * MM_TO_M,
              (item.elevationMm - (item.hangBelowMm ?? 0) + item.heightMm + 160) * MM_TO_M,
              item.position.z * MM_TO_M,
            ],
            text: `${item.name} — click to ${nextOpen ? 'close' : 'open'}`,
          });
        }
      }
      return;
    }
    if (activeTool !== 'select' || e.button !== 0) return;
    e.stopPropagation();
    if (e.delta <= 5) {
      onSelect();
    }
  };

  const handleDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    if (ghost || preview || placingCatalogItemId || isViewOnlyMode) return;
    if (activeTool !== 'select' || e.button !== 0) return;
    if (hasLight) {
      e.stopPropagation();
      if (e.delta <= 5) {
        toggleLamp();
      }
      return;
    }
    if (canClickToggleMotion) {
      e.stopPropagation();
      if (e.delta <= 5) {
        toggleOpen();
      }
    }
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (ghost || preview || activeTool !== 'measure') return;
    e.stopPropagation();
    onMeasureHover(e.point);
  };

  useEffect(() => {
    if (!ghost && !preview && activeTool === 'select' && hoveredRef.current && selected) {
      ownsHoverLockRef.current = true;
      setHoveringSelectedObject(true);
      if (document.body.style.cursor !== 'grabbing') {
        document.body.style.cursor = item.locked ? 'not-allowed' : 'grab';
      }
    } else if (ownsHoverLockRef.current) {
      ownsHoverLockRef.current = false;
      setHoveringSelectedObject(false);
    }
  }, [selected, item.locked, activeTool, ghost, preview, setHoveringSelectedObject]);

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    if (ghost) return;
    if (draggableGhost) {
      e.stopPropagation();
      hoveredRef.current = true;
      ownsHoverLockRef.current = true;
      setHoveringSelectedObject(true);
      if (document.body.style.cursor !== 'grabbing') {
        document.body.style.cursor = 'grab';
      }
      return;
    }
    if (preview) return;
    if (pickKind) {
      if (pickEligible) {
        e.stopPropagation();
        hoveredRef.current = true;
        setPickHovered(true);
        document.body.style.cursor = 'pointer';
        publishLiveDrawBadge({
          worldPos: [
            item.position.x * MM_TO_M,
            (item.elevationMm - (item.hangBelowMm ?? 0) + item.heightMm + 160) * MM_TO_M,
            item.position.z * MM_TO_M,
          ],
          text:
            pickKind === 'replaces'
              ? `Replace: ${item.name}`
              : `Move: ${item.name}`,
        });
      }
      return;
    }
    if (isViewOnlyMode && (hasLight || canClickToggleMotion)) {
      e.stopPropagation();
      hoveredRef.current = true;
      document.body.style.cursor = 'pointer';
      viewTooltipShownRef.current = true;
      publishLiveDrawBadge({
        worldPos: [
          item.position.x * MM_TO_M,
          (item.elevationMm - (item.hangBelowMm ?? 0) + item.heightMm + 160) * MM_TO_M,
          item.position.z * MM_TO_M,
        ],
        text: hasLight
          ? `${item.name} — click to turn ${isLampOn ? 'off' : 'on'}`
          : `${item.name} — click to ${targetOpenAmount >= 0.5 ? 'close' : 'open'}`,
      });
      return;
    }
    if (activeTool !== 'select') return;
    e.stopPropagation();
    hoveredRef.current = true;
    if (selected) {
      ownsHoverLockRef.current = true;
      setHoveringSelectedObject(true);
    }
    if (document.body.style.cursor !== 'grabbing') {
      document.body.style.cursor = selected ? (item.locked ? 'not-allowed' : 'grab') : 'pointer';
    }
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    hoveredRef.current = false;
    if (pickHovered) {
      setPickHovered(false);
      publishLiveDrawBadge(null);
    }
    if (viewTooltipShownRef.current) {
      viewTooltipShownRef.current = false;
      publishLiveDrawBadge(null);
    }
    if (ownsHoverLockRef.current && !(e.buttons & 1)) {
      ownsHoverLockRef.current = false;
      setHoveringSelectedObject(false);
    }
    if (
      !(e.buttons & 1) &&
      (document.body.style.cursor === 'pointer' ||
        document.body.style.cursor === 'grab' ||
        document.body.style.cursor === 'not-allowed')
    ) {
      document.body.style.cursor = '';
    }
  };

  useEffect(() => {
    return () => {
      lockedAttemptCleanupRef.current?.();
      lockedAttemptCleanupRef.current = null;
      hoveredRef.current = false;
      if (viewTooltipShownRef.current) {
        viewTooltipShownRef.current = false;
        publishLiveDrawBadge(null);
      }
      if (ownsHoverLockRef.current) {
        ownsHoverLockRef.current = false;
        setHoveringSelectedObject(false);
      }
      if (
        document.body.style.cursor === 'pointer' ||
        document.body.style.cursor === 'grab' ||
        document.body.style.cursor === 'not-allowed'
      ) {
        document.body.style.cursor = '';
      }
    };
  }, [setHoveringSelectedObject]);

  const highlightColor = preview ? '#1E7F5C' : isLockedSelection ? '#B45309' : '#2F5FD0';

  const pointerHandlers = nonInteractive
    ? {}
    : {
        onClick: handleClick,
        onPointerDown: handlePointerDown,
        onPointerMove: handlePointerMove,
        onPointerOver: handlePointerOver,
        onPointerOut: handlePointerOut,
      };

  return (
    <group
      userData={{
        haHideInFloorplan: Boolean(ghost || preview || getPlacedItemOwnership(item) === 'to_buy'),
      }}
      position={[
        item.position.x * MM_TO_M,
        (item.elevationMm - (item.hangBelowMm ?? 0)) * MM_TO_M,
        item.position.z * MM_TO_M,
      ]}
      rotation={[0, rotY, 0]}
      onDoubleClick={nonInteractive ? undefined : handleDoubleClick}
    >
      {isGlbModel && item.modelAsset ? (
        <NormalizedGlbModel
          modelAsset={item.modelAsset}
          widthMm={item.widthMm}
          depthMm={item.depthMm}
          heightMm={item.heightMm}
          selected={selected}
          locked={Boolean(item.locked)}
          ghost={ghost}
          preview={preview}
          {...pointerHandlers}
        />
      ) : isMultiFaceBox && item.faceTextures ? (
        <MultiFacePhotoBox
          widthMm={item.widthMm}
          depthMm={item.depthMm}
          heightMm={item.heightMm}
          primaryColor={item.primaryColor}
          faceTextures={item.faceTextures}
          fallbackFrontUrl={item.photoTextureUrl}
          selected={selected}
          isLockedSelection={isLockedSelection}
          ghost={ghost}
          preview={preview}
          {...pointerHandlers}
        />
      ) : (
        parts.map((part, idx) => {
          const meshNode = (
            <mesh
              key={part.motion ? undefined : idx}
              geometry={part.geometry}
              material={materials[idx]}
              castShadow={!ghost && !preview && !part.transparent}
              receiveShadow={!ghost && !preview}
              {...pointerHandlers}
            />
          );
          if (!part.motion) return meshNode;
          const initTf = computeMotionTransform(
            part.motion,
            ghost || preview ? targetOpenAmount : openAnimRef.current.current,
          );
          return (
            <group
              key={idx}
              ref={(el) => {
                motionGroupRefs.current[idx] = el;
              }}
              position={initTf.position}
              rotation={initTf.rotation}
              scale={initTf.scale}
            >
              {meshNode}
            </group>
          );
        })
      )}

      {isLampOn && emitLightNode && item.light && (
        item.light.kind === 'spot' ? (
          <ItemSpotLight
            light={item.light}
            colorHex={lightColorHex}
            intensity={lightIntensity}
          />
        ) : (
          <pointLight
            ref={pointLightRef}
            position={[
              item.light.offsetMm.x * MM_TO_M,
              item.light.offsetMm.y * MM_TO_M,
              item.light.offsetMm.z * MM_TO_M,
            ]}
            color={lightColorHex}
            intensity={lightIntensity * lampFadeRef.current}
            distance={6}
            decay={2}
            castShadow={false}
          />
        )
      )}

      {(selected || preview) && !ghost && (
        <group userData={{ haHideInFloorplan: true }}>
          {(selected || draggableGhost) && (!preview || draggableGhost) && (
            <lineSegments geometry={bboxEdges} raycast={() => null}>
              <lineBasicMaterial color={draggableGhost ? '#2F5FD0' : highlightColor} />
            </lineSegments>
          )}
          <Line
            points={footprintPts}
            color={draggableGhost ? '#2F5FD0' : dashedFootprint ? '#2F5FD0' : highlightColor}
            lineWidth={2.4}
            dashed={dashedFootprint}
            dashSize={0.12}
            gapSize={0.07}
          />
          <Line
            points={frontChevronPts}
            color={draggableGhost ? '#2F5FD0' : dashedFootprint ? '#2F5FD0' : highlightColor}
            lineWidth={2.2}
          />
        </group>
      )}

      {replacedMarker && !selected && !ghost && !preview && (
        <group userData={{ haHideInFloorplan: true }}>
          <lineSegments geometry={bboxEdges} raycast={() => null}>
            <lineBasicMaterial color="#C83232" />
          </lineSegments>
          <Line points={footprintPts} color="#C83232" lineWidth={2.6} />
        </group>
      )}

      {pickHovered && pickEligible && !ghost && !preview && (
        <group userData={{ haHideInFloorplan: true }}>
          <lineSegments geometry={bboxEdges} raycast={() => null}>
            <lineBasicMaterial color={pickKind === 'replaces' ? '#C83232' : '#2F5FD0'} />
          </lineSegments>
          <Line
            points={footprintPts}
            color={pickKind === 'replaces' ? '#C83232' : '#2F5FD0'}
            lineWidth={2.6}
          />
        </group>
      )}
    </group>
  );
}

function MoveArrow3D({
  from,
  to,
  color = '#2F5FD0',
}: {
  from: Point2DMm;
  to: Point2DMm;
  color?: string;
}) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz);
  if (len < 20) return null;

  const y = 0.036;
  const ux = dx / len;
  const uz = dz / len;
  const headLen = Math.min(180, len * 0.35);
  const angleRad = (28 * Math.PI) / 180;
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);

  // Rotate (-ux, -uz) by +/- angleRad
  const bx = -ux;
  const bz = -uz;
  const leftX = to.x + (bx * cosA - bz * sinA) * headLen;
  const leftZ = to.z + (bx * sinA + bz * cosA) * headLen;
  const rightX = to.x + (bx * cosA + bz * sinA) * headLen;
  const rightZ = to.z + (-bx * sinA + bz * cosA) * headLen;

  return (
    <group>
      <Line
        points={[
          [from.x * MM_TO_M, y, from.z * MM_TO_M],
          [to.x * MM_TO_M, y, to.z * MM_TO_M],
        ]}
        color={color}
        lineWidth={2.4}
        dashed
        dashSize={0.12}
        gapSize={0.07}
      />
      <Line
        points={[
          [leftX * MM_TO_M, y, leftZ * MM_TO_M],
          [to.x * MM_TO_M, y, to.z * MM_TO_M],
          [rightX * MM_TO_M, y, rightZ * MM_TO_M],
        ]}
        color={color}
        lineWidth={2.4}
      />
      <mesh position={[from.x * MM_TO_M, y, from.z * MM_TO_M]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.045, 16]} />
        <meshBasicMaterial color={color} />
      </mesh>
    </group>
  );
}

interface HostWallLock {
  wallId: string;
  wall: Wall;
  sideSign: 1 | -1;
  ax: number;
  az: number;
  dirX: number;
  dirZ: number;
  lenMm: number;
  normalX: number;
  normalZ: number;
  thicknessMm: number;
  planeOrigin: THREE.Vector3;
  planeNormal: THREE.Vector3;
}

function findHostWallForItem(
  pos: Point2DMm,
  depthMm: number,
  walls: Wall[],
  floorElevationMm: number,
  itemElevationMm: number,
): HostWallLock | null {
  let best: HostWallLock | null = null;
  let bestScore = Infinity;

  for (const wall of walls) {
    const dx = wall.end.x - wall.start.x;
    const dz = wall.end.z - wall.start.z;
    const lenMm = Math.hypot(dx, dz);
    if (lenMm < 50) continue;

    const dirX = dx / lenMm;
    const dirZ = dz / lenMm;
    const leftN = wallLeftNormal(wall);

    const vx = pos.x - wall.start.x;
    const vz = pos.z - wall.start.z;
    const along = vx * dirX + vz * dirZ;
    if (along < -300 || along > lenMm + 300) continue;

    const signedDist = vx * leftN.x + vz * leftN.z;
    const absDist = Math.abs(signedDist);
    const expectedOffset = wall.thicknessMm / 2 + depthMm / 2;
    const delta = Math.abs(absDist - expectedOffset);
    if (delta > 320) continue;

    if (delta < bestScore) {
      bestScore = delta;
      const sideSign: 1 | -1 = signedDist >= 0 ? 1 : -1;
      const normalX = leftN.x * sideSign;
      const normalZ = leftN.z * sideSign;
      best = {
        wallId: wall.id,
        wall,
        sideSign,
        ax: wall.start.x,
        az: wall.start.z,
        dirX,
        dirZ,
        lenMm,
        normalX,
        normalZ,
        thicknessMm: wall.thicknessMm,
        planeOrigin: new THREE.Vector3(
          pos.x * MM_TO_M,
          (floorElevationMm + itemElevationMm) * MM_TO_M,
          pos.z * MM_TO_M,
        ),
        planeNormal: new THREE.Vector3(normalX, 0, normalZ),
      };
    }
  }
  return best;
}

interface PlacedItemsMeshProps {
  floor: Floor;
  elevationMm: number;
  ghost?: boolean;
  focusedRoom?: DetectedRoom | null;
}

export function PlacedItemsMesh({
  floor,
  elevationMm,
  ghost = false,
  focusedRoom = null,
}: PlacedItemsMeshProps) {
  const project = useEditorStore((s) => s.project);
  const selection = useEditorStore((s) => s.selection);
  const display = useEditorStore((s) => s.display);
  const catalogItems = useEditorStore((s) => s.catalogItems);
  const placingCatalogItemId = useEditorStore((s) => s.placingCatalogItemId);
  const placingPreview = useEditorStore((s) => s.placingPreview);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const plannedChangePickMode = useEditorStore((s) => s.plannedChangePickMode);
  const editingPlannedMove = useEditorStore((s) => s.editingPlannedMove);
  const plannedChangePreviewItemId = useEditorStore((s) => s.plannedChangePreviewItemId);

  const setSelection = useEditorStore((s) => s.setSelection);
  const movePlacedItem = useEditorStore((s) => s.movePlacedItem);
  const pushUndoSnapshot = useEditorStore((s) => s.pushUndoSnapshot);
  const setDraggingHandle = useEditorStore((s) => s.setDraggingHandle);
  const setActiveSnapGuides = useEditorStore((s) => s.setActiveSnapGuides);
  const pickOwnedItemForPlannedChange = useEditorStore((s) => s.pickOwnedItemForPlannedChange);
  const updateEditingPlannedMove = useEditorStore((s) => s.updateEditingPlannedMove);
  const activeStackSurfaceIndex = useEditorStore((s) => s.activeStackSurfaceIndex);
  const activeStackOptions = useEditorStore((s) => s.activeStackOptions);
  const activeStackHostId = useEditorStore((s) => s.activeStackHostId);
  const activeStackSelectedSurfaceId = useEditorStore((s) => s.activeStackSelectedSurfaceId);
  const setActiveStackState = useEditorStore((s) => s.setActiveStackState);
  const recordMeasurePoint = useEditorStore((s) => s.recordMeasurePoint);
  const setMeasureHover = useEditorStore((s) => s.setMeasureHover);
  const lastDragRawPosRef = useRef<Point2DMm | null>(null);

  const { camera, gl } = useThree();

  const items = useMemo(() => {
    if (!project) return [];
    const all = getEffectiveFloorPlacedItems(
      project,
      floor.id,
      ghost ? null : plannedChangePreviewItemId,
    );
    const filtered = focusedRoom ? all.filter((item) => isPlacedItemInRoom(item, focusedRoom)) : all;
    if (!ghost && editingPlannedMove) {
      return filtered.filter((item) => item.id !== editingPlannedMove.movedItemId);
    }
    return filtered;
  }, [project, floor.id, focusedRoom, ghost, plannedChangePreviewItemId, editingPlannedMove]);

  const activeVariant = useMemo(
    () => (project ? getActiveVariant(project) : null),
    [project],
  );

  const selectedToBuyItem = useMemo(() => {
    if (!activeVariant || selection?.kind !== 'item') return null;
    const found = activeVariant.items.find((i) => i.id === selection.id);
    if (!found || getPlacedItemOwnership(found) !== 'to_buy') return null;
    return found;
  }, [activeVariant, selection]);

  const showMarkers =
    !ghost && !plannedChangePreviewItemId && cameraMode !== 'walk' && selection?.kind === 'item';

  const activePlannedChanges = useMemo(() => {
    if (!showMarkers || !activeVariant || selection?.kind !== 'item') {
      return { replaces: [], moves: [] };
    }
    return getPlannedChangesFor(activeVariant, selection.id);
  }, [showMarkers, activeVariant, selection]);

  const replacedItemIds = useMemo(
    () => new Set(activePlannedChanges.replaces.map((r) => r.itemId)),
    [activePlannedChanges.replaces],
  );

  const editingMoveBaseItem = useMemo(() => {
    if (ghost || !editingPlannedMove || !activeVariant) return null;
    const found = activeVariant.items.find((i) => i.id === editingPlannedMove.movedItemId);
    if (!found || found.floorId !== floor.id) return null;
    return found;
  }, [ghost, editingPlannedMove, activeVariant, floor.id]);

  const editingMoveGhostItem = useMemo<PlacedItem | null>(() => {
    if (!editingMoveBaseItem || !editingPlannedMove) return null;
    return {
      ...editingMoveBaseItem,
      position: editingPlannedMove.position,
      rotationDeg: editingPlannedMove.rotationDeg,
      elevationMm: editingPlannedMove.elevationMm,
      locked: false,
    };
  }, [editingMoveBaseItem, editingPlannedMove]);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragSessionRef = useRef<{
    itemId: string;
    isPlannedMoveGhost?: boolean;
    grabOffsetMm: Point2DMm;
    grabOffsetYMm: number;
    initialRotationDeg: number;
    initialElevationMm: number;
    hostWall: HostWallLock | null;
    startClientX: number;
    startClientY: number;
    active: boolean;
  } | null>(null);

  const ceilingAt = useMemo(() => createCeilingHeightResolver(floor), [floor]);
  const stateRef = useRef({
    project,
    floor,
    items,
    editingMoveGhostItem,
    gridStep: display.gridSnapEnabled ? display.gridStepMm : 0,
    elevationMm,
    ceilingAt,
  });
  stateRef.current = {
    project,
    floor,
    items,
    editingMoveGhostItem,
    gridStep: display.gridSnapEnabled ? display.gridStepMm : 0,
    elevationMm,
    ceilingAt,
  };

  useEffect(() => {
    if (!draggingId) return;

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();

    const onPointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;
      if (!session.active) {
        if (Math.hypot(e.clientX - session.startClientX, e.clientY - session.startClientY) < 5) {
          return;
        }
        session.active = true;
        document.body.style.cursor = 'grabbing';
        if (!session.isPlannedMoveGhost && stateRef.current.project) {
          pushUndoSnapshot(stateRef.current.project);
        }
      }
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      ndc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);

      const {
        project: curProject,
        floor: curFloor,
        items: curItems,
        editingMoveGhostItem: curGhost,
        gridStep,
        elevationMm: curElevMm,
      } = stateRef.current;
      const activeItem = session.isPlannedMoveGhost
        ? curGhost
        : curItems.find((i) => i.id === session.itemId);
      if (!activeItem) return;

      const snapOtherItems =
        !session.isPlannedMoveGhost && curProject
          ? getSnapItemsForItem(getActiveVariant(curProject).items, activeItem.id, curFloor.id)
          : curItems;

      // Wall-mounted items in 3D view: slide along host wall + drag vertically to change height!
      if (activeItem.mountType === 'wall' && session.hostWall) {
        const camDir = new THREE.Vector3();
        camera.getWorldDirection(camDir);
        const isTopDown = Math.abs(camDir.y) > 0.85;
        const hw = session.hostWall;

        if (!isTopDown && Math.abs(raycaster.ray.direction.dot(hw.planeNormal)) > 0.12) {
          const wallPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
            hw.planeNormal,
            hw.planeOrigin,
          );
          if (raycaster.ray.intersectPlane(wallPlane, hitPoint)) {
            const rawX = hitPoint.x / MM_TO_M + session.grabOffsetMm.x;
            const rawZ = hitPoint.z / MM_TO_M + session.grabOffsetMm.z;
            const alongMm = (rawX - hw.ax) * hw.dirX + (rawZ - hw.az) * hw.dirZ;

            // Stay locked to the host wall unless user drags well past its ends
            const overhangMargin = Math.max(250, activeItem.widthMm * 0.45);
            if (alongMm >= -overhangMargin && alongMm <= hw.lenMm + overhangMargin) {
              const rawElevMm = Math.round(hitPoint.y / MM_TO_M) - curElevMm + session.grabOffsetYMm;
              const snappedWall = snapItemOnHostWall(
                {
                  id: activeItem.id,
                  widthMm: activeItem.widthMm,
                  depthMm: activeItem.depthMm,
                  heightMm: activeItem.heightMm,
                  mountType: activeItem.mountType,
                },
                hw.wall,
                hw.sideSign,
                alongMm,
                rawElevMm,
                curFloor.walls,
                snapOtherItems,
                {
                  gridStepMm: gridStep,
                  freeMove: e.shiftKey,
                  ceilingHeightMm: curFloor.ceilingHeightMm,
                  columns: curFloor.columns,
                },
              );

              if (session.isPlannedMoveGhost) {
                updateEditingPlannedMove({
                  position: snappedWall.position,
                  elevationMm: snappedWall.elevationMm,
                  rotationDeg: snappedWall.rotationDeg,
                });
              } else {
                movePlacedItem(
                  activeItem.id,
                  snappedWall.position,
                  snappedWall.elevationMm,
                  snappedWall.rotationDeg,
                  false,
                );
              }
              setActiveSnapGuides(snappedWall.guides);
              publishLiveDrawBadge({
                worldPos: [
                  snappedWall.position.x * MM_TO_M,
                  (curElevMm + snappedWall.elevationMm + activeItem.heightMm + 160) * MM_TO_M,
                  snappedWall.position.z * MM_TO_M,
                ],
                text: snappedWall.snapLabel,
                accentText: snappedWall.snapLabel,
              });
              return;
            }
          }
        }
      }

      const planeY =
        (curElevMm + (activeItem.mountType === 'surface' ? 0 : activeItem.elevationMm)) * MM_TO_M;
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
      if (!raycaster.ray.intersectPlane(plane, hitPoint)) return;

      const rawPos: Point2DMm = {
        x: Math.round(hitPoint.x / MM_TO_M) + session.grabOffsetMm.x,
        z: Math.round(hitPoint.z / MM_TO_M) + session.grabOffsetMm.z,
      };
      lastDragRawPosRef.current = rawPos;

      const stackIdx = useEditorStore.getState().activeStackSurfaceIndex;
      const snapped = snapPlacedItem(
        {
          id: activeItem.id,
          position: rawPos,
          elevationMm: activeItem.elevationMm,
          rotationDeg: session.initialRotationDeg,
          widthMm: activeItem.widthMm,
          depthMm: activeItem.depthMm,
          heightMm: activeItem.heightMm,
          hangBelowMm: activeItem.hangBelowMm,
          mountType: activeItem.mountType,
        },
        curFloor.walls,
        snapOtherItems,
        {
          gridStepMm: gridStep,
          freeMove: e.shiftKey,
          ceilingHeightMm: curFloor.ceilingHeightMm,
          baseboardDepthMm: computeBaseboardInsetMm(curFloor, rawPos, activeItem.elevationMm),
          columns: curFloor.columns,
          stackSurfaceIndex: stackIdx,
          resolveCeilingHeightMm: stateRef.current.ceilingAt,
        },
      );

      if (snapped.snappedTo === 'stack' && snapped.stackOptions && snapped.stackOptions.length > 0) {
        setActiveStackState({
          hostId: snapped.hostItemId ?? null,
          selectedSurfaceId: snapped.hostSurfaceId ?? null,
          options: snapped.stackOptions,
        });
      } else {
        setActiveStackState(null);
      }

      if (activeItem.mountType === 'wall') {
        const nextHost = findHostWallForItem(
          snapped.position,
          activeItem.depthMm,
          curFloor.walls,
          curElevMm,
          snapped.elevationMm,
        );
        if (nextHost && nextHost.wallId !== session.hostWall?.wallId) {
          session.hostWall = nextHost;
          session.initialRotationDeg = snapped.rotationDeg;
        }
      }

      if (session.isPlannedMoveGhost) {
        updateEditingPlannedMove({
          position: snapped.position,
          elevationMm: snapped.elevationMm,
          rotationDeg: snapped.rotationDeg,
        });
      } else {
        movePlacedItem(
          activeItem.id,
          snapped.position,
          snapped.elevationMm,
          snapped.rotationDeg,
          false,
          {
            hostItemId: snapped.hostItemId,
            hostSurfaceId: snapped.hostSurfaceId,
          },
        );
      }
      setActiveSnapGuides(snapped.guides);
      if (snapped.snapLabel) {
        publishLiveDrawBadge({
          worldPos: [
            snapped.position.x * MM_TO_M,
            (curElevMm + snapped.elevationMm - (activeItem.hangBelowMm ?? 0) + activeItem.heightMm + 160) * MM_TO_M,
            snapped.position.z * MM_TO_M,
          ],
          text: snapped.snapLabel,
          accentText: snapped.snapLabel,
        });
      } else {
        publishLiveDrawBadge(null);
      }
    };

    const finishDrag = () => {
      if (document.body.style.cursor === 'grabbing' || document.body.style.cursor === 'grab') {
        document.body.style.cursor = '';
      }
      dragSessionRef.current = null;
      lastDragRawPosRef.current = null;
      setDraggingId(null);
      setDraggingHandle(false);
      setActiveSnapGuides([]);
      setActiveStackState(null);
      publishLiveDrawBadge(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag);
    return () => {
      if (document.body.style.cursor === 'grabbing') {
        document.body.style.cursor = '';
      }
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
    };
  }, [draggingId, camera, gl.domElement, movePlacedItem, updateEditingPlannedMove, pushUndoSnapshot, setDraggingHandle, setActiveSnapGuides, setActiveStackState]);

  // Immediately re-snap when cycling stack surfaces ([ / ] / PgUp / PgDn / Mobile Shelf chip) during drag
  useEffect(() => {
    const session = dragSessionRef.current;
    const rawPos = lastDragRawPosRef.current;
    if (!draggingId || !session?.active || !rawPos) return;
    const {
      project: curProject,
      floor: curFloor,
      items: curItems,
      gridStep,
      elevationMm: curElevMm,
    } = stateRef.current;
    const activeItem = curItems.find((i) => i.id === session.itemId);
    if (!activeItem) return;

    const snapOtherItems =
      !session.isPlannedMoveGhost && curProject
        ? getSnapItemsForItem(getActiveVariant(curProject).items, activeItem.id, curFloor.id)
        : curItems;

    const snapped = snapPlacedItem(
      {
        id: activeItem.id,
        position: rawPos,
        elevationMm: activeItem.elevationMm,
        rotationDeg: session.initialRotationDeg,
        widthMm: activeItem.widthMm,
        depthMm: activeItem.depthMm,
        heightMm: activeItem.heightMm,
        hangBelowMm: activeItem.hangBelowMm,
        mountType: activeItem.mountType,
      },
      curFloor.walls,
      snapOtherItems,
      {
        gridStepMm: gridStep,
        freeMove: false,
        ceilingHeightMm: curFloor.ceilingHeightMm,
        baseboardDepthMm: computeBaseboardInsetMm(curFloor, rawPos, activeItem.elevationMm),
        columns: curFloor.columns,
        stackSurfaceIndex: activeStackSurfaceIndex,
        resolveCeilingHeightMm: stateRef.current.ceilingAt,
      },
    );
    if (snapped.snappedTo === 'stack' && snapped.stackOptions && snapped.stackOptions.length > 0) {
      setActiveStackState({
        hostId: snapped.hostItemId ?? null,
        selectedSurfaceId: snapped.hostSurfaceId ?? null,
        options: snapped.stackOptions,
      });
    }
    movePlacedItem(
      activeItem.id,
      snapped.position,
      snapped.elevationMm,
      snapped.rotationDeg,
      false,
      { hostItemId: snapped.hostItemId, hostSurfaceId: snapped.hostSurfaceId },
    );
    if (snapped.snapLabel) {
      publishLiveDrawBadge({
        worldPos: [
          snapped.position.x * MM_TO_M,
          (curElevMm + snapped.elevationMm - (activeItem.hangBelowMm ?? 0) + activeItem.heightMm + 160) * MM_TO_M,
          snapped.position.z * MM_TO_M,
        ],
        text: snapped.snapLabel,
        accentText: snapped.snapLabel,
      });
    }
  }, [activeStackSurfaceIndex, draggingId, movePlacedItem, setActiveStackState]);

  const placingPreviewItem = useMemo<PlacedItem | null>(() => {
    if (ghost || !placingCatalogItemId || !placingPreview) return null;
    const cat = catalogItems.find((c) => c.id === placingCatalogItemId);
    if (!cat) return null;
    return {
      id: 'placing-preview',
      floorId: floor.id,
      catalogItemId: cat.id,
      name: cat.name,
      category: cat.category,
      recipe: cat.recipe,
      position: placingPreview.position,
      elevationMm: placingPreview.elevationMm,
      rotationDeg: placingPreview.rotationDeg,
      widthMm: cat.widthMm,
      depthMm: cat.depthMm,
      heightMm: cat.heightMm,
      ...(cat.hangBelowMm !== undefined ? { hangBelowMm: cat.hangBelowMm } : {}),
      ...(cat.defaultOpenAmount !== undefined ? { defaultOpenAmount: cat.defaultOpenAmount } : {}),
      ...(cat.noCollision !== undefined ? { noCollision: cat.noCollision } : {}),
      mountType: cat.mountType,
      primaryColor: cat.primaryColor,
      accentColor: cat.accentColor,
      currency: cat.currency,
      clearanceZones: {},
      renderMode: cat.renderMode,
      compoundParts: cat.compoundParts,
      photoTextureUrl: cat.photoTextureUrl,
      sourcePhotoUrl: cat.sourcePhotoUrl,
      modelAsset: cat.modelAsset,
      pendingMeshJobId: cat.pendingMeshJobId,
    };
  }, [ghost, placingCatalogItemId, placingPreview, catalogItems, floor.id]);

  const activeLightItemIds = useMemo(() => {
    const ids = new Set<string>();
    if (ghost) return ids;
    for (const it of items) {
      if (it.light && it.lightOn !== false) {
        if (ids.size >= MAX_ACTIVE_ITEM_LIGHTS) break;
        ids.add(it.id);
      }
    }
    return ids;
  }, [ghost, items]);

  return (
    <group position={[0, elevationMm * MM_TO_M, 0]}>
      {items.map((item) => {
        const isPickMode = !ghost && plannedChangePickMode !== null;
        const isPickEligible =
          isPickMode &&
          getPlacedItemOwnership(item) === 'owned' &&
          item.id !== plannedChangePickMode.toBuyItemId;
        return (
          <SinglePlacedItemMesh
            key={item.id}
            item={item}
            selected={
              !ghost &&
              !editingPlannedMove &&
              selection?.kind === 'item' &&
              selection.id === item.id
            }
            ghost={ghost}
            nonInteractive={!ghost && editingPlannedMove?.movedItemId === item.id}
            emitLightNode={activeLightItemIds.has(item.id)}
            replacedMarker={replacedItemIds.has(item.id)}
            pickKind={isPickMode ? plannedChangePickMode.kind : null}
            pickEligible={isPickEligible}
            onPick={() => pickOwnedItemForPlannedChange(item.id)}
            onSelect={() => setSelection({ kind: 'item', id: item.id })}
            onPrepareDrag={(target, grabOffsetMm, hitWorldYMm, startClientX, startClientY) => {
              if (!project) return;
              if (plannedChangePreviewItemId && target.id !== plannedChangePreviewItemId) return;
              setDraggingHandle(true);
              const hostWall =
                target.mountType === 'wall'
                  ? findHostWallForItem(
                      target.position,
                      target.depthMm,
                      floor.walls,
                      elevationMm,
                      target.elevationMm,
                    )
                  : null;
              dragSessionRef.current = {
                itemId: target.id,
                grabOffsetMm,
                grabOffsetYMm: target.elevationMm - (hitWorldYMm - elevationMm),
                initialRotationDeg: target.rotationDeg,
                initialElevationMm: target.elevationMm,
                hostWall,
                startClientX,
                startClientY,
                active: false,
              };
              setDraggingId(target.id);
            }}
            onLockedDragAttempt={(target) => {
              publishLiveDrawBadge({
                worldPos: [
                  target.position.x * MM_TO_M,
                  (elevationMm + target.elevationMm + target.heightMm + 180) * MM_TO_M,
                  target.position.z * MM_TO_M,
                ],
                text: 'Locked · unlock in Inspector',
                tone: 'warning',
              });
            }}
            onMeasureHit={(worldPt) =>
              recordMeasurePoint({
                x: Math.round(worldPt.x / MM_TO_M),
                y: Math.max(0, Math.round(worldPt.y / MM_TO_M) - elevationMm),
                z: Math.round(worldPt.z / MM_TO_M),
              })
            }
            onMeasureHover={(worldPt) =>
              setMeasureHover({
                x: Math.round(worldPt.x / MM_TO_M),
                y: Math.max(0, Math.round(worldPt.y / MM_TO_M) - elevationMm),
                z: Math.round(worldPt.z / MM_TO_M),
              })
            }
          />
        );
      })}

      {/* Planned move ghosts & floor arrows for selected to-buy item */}
      {showMarkers &&
        activePlannedChanges.moves.map((mv) => {
          if (mv.item.floorId !== floor.id) return null;
          if (editingPlannedMove && editingPlannedMove.movedItemId === mv.itemId) return null;
          const alreadyRenderedAtPlannedSpot =
            selectedToBuyItem !== null && selectedToBuyItem.visibleOnPlan !== false;
          if (alreadyRenderedAtPlannedSpot) {
            return (
              <MoveArrow3D
                key={`planned-move-${mv.itemId}`}
                from={mv.item.position}
                to={mv.position}
                color="#2F5FD0"
              />
            );
          }
          const ghostCopy: PlacedItem = {
            ...mv.item,
            position: mv.position,
            rotationDeg: mv.rotationDeg,
            elevationMm: mv.elevationMm ?? mv.item.elevationMm,
          };
          return (
            <group key={`planned-move-${mv.itemId}`}>
              <SinglePlacedItemMesh
                item={ghostCopy}
                selected={false}
                ghost={false}
                preview
                dashedFootprint
                onSelect={() => {}}
                onPrepareDrag={() => {}}
                onLockedDragAttempt={() => {}}
                onMeasureHit={() => {}}
                onMeasureHover={() => {}}
              />
              <MoveArrow3D from={mv.item.position} to={mv.position} color="#2F5FD0" />
            </group>
          );
        })}

      {/* Live draggable ghost when editing a planned move position */}
      {editingMoveBaseItem && editingMoveGhostItem && (
        <group>
          <SinglePlacedItemMesh
            item={editingMoveGhostItem}
            selected={false}
            ghost={false}
            preview
            draggableGhost
            dashedFootprint
            onSelect={() => {}}
            onPrepareDrag={(target, grabOffsetMm, hitWorldYMm, startClientX, startClientY) => {
              if (!project) return;
              setDraggingHandle(true);
              const hostWall =
                target.mountType === 'wall'
                  ? findHostWallForItem(
                      target.position,
                      target.depthMm,
                      floor.walls,
                      elevationMm,
                      target.elevationMm,
                    )
                  : null;
              dragSessionRef.current = {
                itemId: target.id,
                isPlannedMoveGhost: true,
                grabOffsetMm,
                grabOffsetYMm: target.elevationMm - (hitWorldYMm - elevationMm),
                initialRotationDeg: target.rotationDeg,
                initialElevationMm: target.elevationMm,
                hostWall,
                startClientX,
                startClientY,
                active: false,
              };
              setDraggingId(`planned-move-ghost:${target.id}`);
            }}
            onLockedDragAttempt={() => {}}
            onMeasureHit={() => {}}
            onMeasureHover={() => {}}
          />
          <MoveArrow3D
            from={editingMoveBaseItem.position}
            to={editingMoveGhostItem.position}
            color="#2F5FD0"
          />
        </group>
      )}

      {placingPreviewItem && (
        <SinglePlacedItemMesh
          item={placingPreviewItem}
          selected={false}
          ghost={false}
          preview
          onSelect={() => {}}
          onPrepareDrag={() => {}}
          onLockedDragAttempt={() => {}}
          onMeasureHit={() => {}}
          onMeasureHover={() => {}}
        />
      )}

      {/* Fitting stack surface outlines while dragging or placing over a host */}
      {!ghost &&
        activeStackOptions.map((opt) => {
          const host = items.find((i) => i.id === opt.hostItemId);
          if (!host) return null;
          const fp = getItemFootprint2D(host);
          const hw = opt.rect.widthMm / 2;
          const hd = opt.rect.depthMm / 2;
          const ySurf = (opt.heightMm + 3) * MM_TO_M;
          const toWorldPt = (lx: number, lz: number): [number, number, number] => [
            (fp.center.x + lx * fp.axisX.x + lz * fp.axisZ.x) * MM_TO_M,
            ySurf,
            (fp.center.z + lx * fp.axisX.z + lz * fp.axisZ.z) * MM_TO_M,
          ];
          const p0 = toWorldPt(opt.rect.cxMm - hw, opt.rect.czMm - hd);
          const p1 = toWorldPt(opt.rect.cxMm + hw, opt.rect.czMm - hd);
          const p2 = toWorldPt(opt.rect.cxMm + hw, opt.rect.czMm + hd);
          const p3 = toWorldPt(opt.rect.cxMm - hw, opt.rect.czMm + hd);
          const isChosen =
            opt.hostItemId === activeStackHostId &&
            opt.surfaceId === activeStackSelectedSurfaceId;
          return (
            <Line
              key={`stack-surf-${opt.hostItemId}-${opt.surfaceId}`}
              points={[p0, p1, p2, p3, p0]}
              color={isChosen ? '#1E7F5C' : '#2F5FD0'}
              lineWidth={isChosen ? 2.4 : 1.1}
              transparent={!isChosen}
              opacity={isChosen ? 1 : 0.4}
            />
          );
        })}
    </group>
  );
}
