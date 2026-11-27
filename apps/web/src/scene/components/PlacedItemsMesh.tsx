import { useEffect, useMemo, useRef, useState } from 'react';
import { type ThreeEvent, useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import {
  getFloorPlacedItems,
  snapPlacedItem,
  type Floor,
  type PlacedItem,
  type Point2DMm,
} from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';
import { buildFurnitureParts } from '../geometry/buildFurnitureGeometry';
import { publishLiveDrawBadge } from './SceneHtmlOverlay';

const MM_TO_M = 0.001;

interface SinglePlacedItemMeshProps {
  item: PlacedItem;
  selected: boolean;
  ghost: boolean;
  preview?: boolean;
  onSelect: () => void;
  onStartDrag: (item: PlacedItem, grabOffsetMm: Point2DMm) => void;
  onMeasureHit: (worldPt: THREE.Vector3) => void;
  onMeasureHover: (worldPt: THREE.Vector3) => void;
}

function SinglePlacedItemMesh({
  item,
  selected,
  ghost,
  preview = false,
  onSelect,
  onStartDrag,
  onMeasureHit,
  onMeasureHover,
}: SinglePlacedItemMeshProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const parts = useMemo(
    () =>
      buildFurnitureParts({
        recipe: item.recipe,
        widthMm: item.widthMm,
        depthMm: item.depthMm,
        heightMm: item.heightMm,
        primaryColor: item.primaryColor,
        accentColor: item.accentColor,
      }),
    [item.recipe, item.widthMm, item.depthMm, item.heightMm, item.primaryColor, item.accentColor],
  );

  useEffect(() => {
    return () => {
      parts.forEach((p) => p.geometry.dispose());
    };
  }, [parts]);

  const materials = useMemo(() => {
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
      return new THREE.MeshStandardMaterial({
        color: p.color,
        roughness: p.roughness,
        metalness: p.metalness,
        transparent: isTransparent,
        opacity: p.opacity ?? 1,
        depthWrite: !isTransparent,
      });
    });
  }, [parts, ghost, preview, selected]);

  useEffect(() => {
    return () => {
      materials.forEach((m) => m.dispose());
    };
  }, [materials]);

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

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (ghost || preview) return;
    if (activeTool === 'measure') {
      if (e.button === 0) {
        e.stopPropagation();
        onMeasureHit(e.point);
      }
      return;
    }
    if (activeTool !== 'select' || e.button !== 0) return;
    e.stopPropagation();
    onSelect();
    if (!item.locked) {
      const hitXMm = Math.round(e.point.x / MM_TO_M);
      const hitZMm = Math.round(e.point.z / MM_TO_M);
      onStartDrag(item, {
        x: item.position.x - hitXMm,
        z: item.position.z - hitZMm,
      });
    }
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (ghost || preview || activeTool !== 'measure') return;
    e.stopPropagation();
    onMeasureHover(e.point);
  };

  return (
    <group
      position={[item.position.x * MM_TO_M, item.elevationMm * MM_TO_M, item.position.z * MM_TO_M]}
      rotation={[0, rotY, 0]}
    >
      {parts.map((part, idx) => (
        <mesh
          key={idx}
          geometry={part.geometry}
          material={materials[idx]}
          castShadow={!ghost && !preview && !part.transparent}
          receiveShadow={!ghost && !preview}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
        />
      ))}

      {(selected || preview) && !ghost && (
        <group>
          <Line
            points={footprintPts}
            color={preview ? '#1E7F5C' : '#2F5FD0'}
            lineWidth={2.2}
          />
          <Line
            points={frontChevronPts}
            color={preview ? '#1E7F5C' : '#2F5FD0'}
            lineWidth={2}
          />
        </group>
      )}
    </group>
  );
}

interface PlacedItemsMeshProps {
  floor: Floor;
  elevationMm: number;
  ghost?: boolean;
}

export function PlacedItemsMesh({ floor, elevationMm, ghost = false }: PlacedItemsMeshProps) {
  const project = useEditorStore((s) => s.project);
  const selection = useEditorStore((s) => s.selection);
  const display = useEditorStore((s) => s.display);
  const catalogItems = useEditorStore((s) => s.catalogItems);
  const placingCatalogItemId = useEditorStore((s) => s.placingCatalogItemId);
  const placingPreview = useEditorStore((s) => s.placingPreview);

  const setSelection = useEditorStore((s) => s.setSelection);
  const movePlacedItem = useEditorStore((s) => s.movePlacedItem);
  const pushUndoSnapshot = useEditorStore((s) => s.pushUndoSnapshot);
  const setDraggingHandle = useEditorStore((s) => s.setDraggingHandle);
  const setActiveSnapGuides = useEditorStore((s) => s.setActiveSnapGuides);
  const recordMeasurePoint = useEditorStore((s) => s.recordMeasurePoint);
  const setMeasureHover = useEditorStore((s) => s.setMeasureHover);

  const { camera, gl } = useThree();

  const items = useMemo(
    () => (project ? getFloorPlacedItems(project, floor.id) : []),
    [project, floor.id],
  );

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragSessionRef = useRef<{
    itemId: string;
    grabOffsetMm: Point2DMm;
    initialRotationDeg: number;
    initialElevationMm: number;
  } | null>(null);

  const stateRef = useRef({
    floor,
    items,
    gridStep: display.gridSnapEnabled ? display.gridStepMm : 0,
    elevationMm,
  });
  stateRef.current = {
    floor,
    items,
    gridStep: display.gridSnapEnabled ? display.gridStepMm : 0,
    elevationMm,
  };

  useEffect(() => {
    if (!draggingId) return;

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();

    const onPointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      ndc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);

      const { floor: curFloor, items: curItems, gridStep, elevationMm: curElevMm } = stateRef.current;
      const activeItem = curItems.find((i) => i.id === session.itemId);
      if (!activeItem) return;

      const planeY =
        (curElevMm + (activeItem.mountType === 'surface' ? 0 : session.initialElevationMm)) * MM_TO_M;
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
      if (!raycaster.ray.intersectPlane(plane, hitPoint)) return;

      const rawPos: Point2DMm = {
        x: Math.round(hitPoint.x / MM_TO_M) + session.grabOffsetMm.x,
        z: Math.round(hitPoint.z / MM_TO_M) + session.grabOffsetMm.z,
      };

      const snapped = snapPlacedItem(
        {
          id: activeItem.id,
          position: rawPos,
          elevationMm: activeItem.mountType === 'wall' ? session.initialElevationMm : activeItem.elevationMm,
          rotationDeg: session.initialRotationDeg,
          widthMm: activeItem.widthMm,
          depthMm: activeItem.depthMm,
          heightMm: activeItem.heightMm,
          mountType: activeItem.mountType,
        },
        curFloor.walls,
        curItems,
        {
          gridStepMm: gridStep,
          freeMove: e.shiftKey,
          ceilingHeightMm: curFloor.ceilingHeightMm,
        },
      );

      movePlacedItem(
        activeItem.id,
        snapped.position,
        snapped.elevationMm,
        snapped.rotationDeg,
        false,
      );
      setActiveSnapGuides(snapped.guides);
      if (snapped.snapLabel) {
        publishLiveDrawBadge({
          worldPos: [
            snapped.position.x * MM_TO_M,
            (curElevMm + snapped.elevationMm + activeItem.heightMm + 160) * MM_TO_M,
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
      dragSessionRef.current = null;
      setDraggingId(null);
      setDraggingHandle(false);
      setActiveSnapGuides([]);
      publishLiveDrawBadge(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
    };
  }, [draggingId, camera, gl.domElement, movePlacedItem, setDraggingHandle, setActiveSnapGuides]);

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
      mountType: cat.mountType,
      primaryColor: cat.primaryColor,
      accentColor: cat.accentColor,
      currency: cat.currency,
      clearanceZones: {},
    };
  }, [ghost, placingCatalogItemId, placingPreview, catalogItems, floor.id]);

  return (
    <group position={[0, elevationMm * MM_TO_M, 0]}>
      {items.map((item) => (
        <SinglePlacedItemMesh
          key={item.id}
          item={item}
          selected={!ghost && selection?.kind === 'item' && selection.id === item.id}
          ghost={ghost}
          onSelect={() => setSelection({ kind: 'item', id: item.id })}
          onStartDrag={(target, grabOffsetMm) => {
            if (!project) return;
            pushUndoSnapshot(project);
            setDraggingHandle(true);
            dragSessionRef.current = {
              itemId: target.id,
              grabOffsetMm,
              initialRotationDeg: target.rotationDeg,
              initialElevationMm: target.elevationMm,
            };
            setDraggingId(target.id);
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
      ))}

      {placingPreviewItem && (
        <SinglePlacedItemMesh
          item={placingPreviewItem}
          selected={false}
          ghost={false}
          preview
          onSelect={() => {}}
          onStartDrag={() => {}}
          onMeasureHit={() => {}}
          onMeasureHover={() => {}}
        />
      )}
    </group>
  );
}
