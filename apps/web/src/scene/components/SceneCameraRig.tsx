import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  computeFloorElevationsMm,
  computeWalkthroughStep,
  detectRooms,
  pointInPolygon,
  type DetectedRoom,
  type Floor,
} from '@house-plan/shared';
import { useEditorStore } from '../../store/useEditorStore';
import { activeOrbitTargetM } from '../wallOcclusion';

const MM_TO_M = 0.001;

/**
 * Analog Walk-mode input from the mobile touch joystick (each axis −1..1).
 * Mutated directly at pointer rate and read every frame — avoids store re-renders.
 */
export const walkJoystickInput = { forward: 0, strafe: 0 };

function computeFloorBounds(
  floor: Floor | null,
  elevationMm: number,
  focusedRoom: DetectedRoom | null = null,
) {
  let minX = -5;
  let maxX = 5;
  let minZ = -4;
  let maxZ = 4;
  let hasBounds = false;

  const expand = (xMm: number, zMm: number) => {
    const xM = xMm * MM_TO_M;
    const zM = zMm * MM_TO_M;
    if (!hasBounds) {
      minX = maxX = xM;
      minZ = maxZ = zM;
      hasBounds = true;
    } else {
      minX = Math.min(minX, xM);
      maxX = Math.max(maxX, xM);
      minZ = Math.min(minZ, zM);
      maxZ = Math.max(maxZ, zM);
    }
  };

  if (focusedRoom && focusedRoom.polygon.length >= 3) {
    for (const pt of focusedRoom.polygon) {
      expand(pt.x, pt.z);
    }
  } else if (floor) {
    for (const w of floor.walls) {
      expand(w.start.x, w.start.z);
      expand(w.end.x, w.end.z);
    }
    if (!hasBounds && floor.blueprint) {
      const halfW = (floor.blueprint.imageWidthPx * floor.blueprint.mmPerPixel) / 2;
      const halfD = (floor.blueprint.imageHeightPx * floor.blueprint.mmPerPixel) / 2;
      expand(floor.blueprint.offsetXMm - halfW, floor.blueprint.offsetZMm - halfD);
      expand(floor.blueprint.offsetXMm + halfW, floor.blueprint.offsetZMm + halfD);
    }
  }

  const centerX = (minX + maxX) * 0.5;
  const centerZ = (minZ + maxZ) * 0.5;
  const spanX = Math.max(focusedRoom ? 2.2 : 4, maxX - minX);
  const spanZ = Math.max(focusedRoom ? 2.2 : 4, maxZ - minZ);
  const radius = Math.max(focusedRoom ? 1.8 : 4, Math.hypot(spanX, spanZ) * 0.5);
  const centerY = elevationMm * MM_TO_M + 1.0;

  return { centerX, centerY, centerZ, spanX, spanZ, radius };
}

export function SceneCameraRig() {
  const project = useEditorStore((s) => s.project);
  const cameraMode = useEditorStore((s) => s.cameraMode);
  const activeTool = useEditorStore((s) => s.activeTool);
  const cameraFitTick = useEditorStore((s) => s.cameraFitTick);
  const focusedRoomId = useEditorStore((s) => s.focusedRoomId);
  const calibrationActive = useEditorStore((s) => s.calibration.active);
  const placingCatalogItemId = useEditorStore((s) => s.placingCatalogItemId);
  const isDraggingHandle = useEditorStore((s) => s.isDraggingHandle);
  const hoveringSelectedObject = useEditorStore((s) => s.hoveringSelectedObject);
  const walkthroughEyeHeightMm = useEditorStore((s) => s.walkthroughEyeHeightMm);
  const walkthroughFovDeg = useEditorStore((s) => s.walkthroughFovDeg);
  const walkSpawnPoint = useEditorStore((s) => s.walkSpawnPoint);

  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const perspRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoRef = useRef<THREE.OrthographicCamera | null>(null);
  const { size, camera, gl } = useThree();

  const walkKeysRef = useRef<Set<string>>(new Set());
  const walkAnglesRef = useRef({ yaw: 0, pitch: -0.05 });
  const walkDraggingRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });

  // Keyboard & pointer-drag look listeners for 1st-person Walkthrough mode
  useEffect(() => {
    if (cameraMode !== 'walk') {
      walkKeysRef.current.clear();
      walkDraggingRef.current.active = false;
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      walkKeysRef.current.add(e.key.toLowerCase());
    };
    const onKeyUp = (e: KeyboardEvent) => {
      walkKeysRef.current.delete(e.key.toLowerCase());
    };

    const dom = gl.domElement;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      walkDraggingRef.current = { active: true, x: e.clientX, y: e.clientY };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!walkDraggingRef.current.active) return;
      const dx = e.clientX - walkDraggingRef.current.x;
      const dy = e.clientY - walkDraggingRef.current.y;
      walkDraggingRef.current.x = e.clientX;
      walkDraggingRef.current.y = e.clientY;
      walkAnglesRef.current.yaw -= dx * 0.0045;
      walkAnglesRef.current.pitch = Math.max(
        -0.85,
        Math.min(0.85, walkAnglesRef.current.pitch - dy * 0.0038),
      );
    };
    const onPointerUp = () => {
      walkDraggingRef.current.active = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [cameraMode, gl]);

  const transitionRef = useRef<{
    active: boolean;
    elapsed: number;
    duration: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    fromZoom: number;
    toZoom: number;
  }>({
    active: false,
    elapsed: 0,
    duration: 0.35,
    fromPos: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
    fromZoom: 55,
    toZoom: 55,
  });

  const activeFloor =
    project?.floors.find((f) => f.id === project.activeFloorId) ?? project?.floors[0] ?? null;
  const activeFloorId = activeFloor?.id ?? null;
  const projectId = project?.id ?? null;

  const latestRef = useRef({ project, activeFloor, size, walkthroughEyeHeightMm, walkSpawnPoint });
  latestRef.current = { project, activeFloor, size, walkthroughEyeHeightMm, walkSpawnPoint };

  useEffect(() => {
    const {
      project: curProject,
      activeFloor: curFloor,
      size: curSize,
      walkthroughEyeHeightMm: curEyeHeightMm,
      walkSpawnPoint: curWalkSpawn,
    } = latestRef.current;
    const activeCam = cameraMode === 'top' ? orthoRef.current : perspRef.current;
    if (!curProject || !curFloor || !activeCam) return;
    const elevations = computeFloorElevationsMm(curProject.floors);
    const elevMm = elevations.get(curFloor.id) ?? 0;
    const focusedRoom = focusedRoomId
      ? detectRooms(curFloor.walls, curFloor.roomOverrides).find((r) => r.id === focusedRoomId) ?? null
      : null;
    const bounds = computeFloorBounds(curFloor, elevMm, focusedRoom);

    const floorYM = elevMm * MM_TO_M;
    const toTarget = new THREE.Vector3(
      bounds.centerX,
      cameraMode === 'top' ? floorYM : floorYM + (focusedRoom ? 1.15 : 1.1),
      bounds.centerZ,
    );

    let toPos: THREE.Vector3;
    let toZoom = 55;
    let fromPos = activeCam.position.clone();
    let fromTarget = controlsRef.current?.target.clone() ?? toTarget.clone();
    let fromZoom = activeCam instanceof THREE.OrthographicCamera ? activeCam.zoom : 55;

    if (cameraMode === 'walk') {
      const eyeYM = (elevMm + curEyeHeightMm) * MM_TO_M;
      const spawnX = curWalkSpawn ? curWalkSpawn.x * MM_TO_M : bounds.centerX;
      const spawnZ = curWalkSpawn ? curWalkSpawn.z * MM_TO_M : bounds.centerZ;
      toPos = new THREE.Vector3(spawnX, eyeYM, spawnZ);

      // If dropped inside a room, face gently toward the room center so you don't stare into a wall
      let initialYaw = 0;
      if (curWalkSpawn) {
        const roomAtSpawn = detectRooms(curFloor.walls, curFloor.roomOverrides).find((r) =>
          pointInPolygon(curWalkSpawn, r.polygon),
        );
        if (roomAtSpawn) {
          const dx = roomAtSpawn.centroid.x - curWalkSpawn.x;
          const dz = roomAtSpawn.centroid.z - curWalkSpawn.z;
          if (Math.hypot(dx, dz) > 250) {
            // Camera forward vector is (-sin(yaw), -cos(yaw))
            initialYaw = Math.atan2(-dx, -dz);
          }
        }
      }
      walkAnglesRef.current = { yaw: initialYaw, pitch: -0.04 };
      const lookTarget = new THREE.Vector3(
        spawnX - Math.sin(initialYaw) * 2.5,
        eyeYM - 0.1,
        spawnZ - Math.cos(initialYaw) * 2.5,
      );
      activeCam.position.copy(toPos);
      activeCam.lookAt(lookTarget);
      transitionRef.current.active = false;
      return;
    }

    if (cameraMode === 'top') {
      toPos = new THREE.Vector3(bounds.centerX, floorYM + 30, bounds.centerZ + 0.15);
      const pad = focusedRoom ? 1.2 : 2.4;
      const padSpanX = bounds.spanX + pad;
      const padSpanZ = bounds.spanZ + pad;
      const zoomX = curSize.width / padSpanX;
      const zoomY = curSize.height / padSpanZ;
      toZoom = Math.max(24, Math.min(240, Math.min(zoomX, zoomY)));
      fromPos = toPos.clone();
      fromTarget = toTarget.clone();
      fromZoom = toZoom * 0.88;
      activeCam.position.copy(toPos);
      if (activeCam instanceof THREE.OrthographicCamera) {
        activeCam.zoom = fromZoom;
        activeCam.updateProjectionMatrix();
      }
      if (controlsRef.current) {
        controlsRef.current.target.copy(toTarget);
        controlsRef.current.update();
      }
    } else if (focusedRoom) {
      const dist = Math.max(4.4, bounds.radius * 1.9);
      toPos = new THREE.Vector3(
        bounds.centerX + dist * 0.58,
        floorYM + Math.max(3.4, dist * 0.72),
        bounds.centerZ + dist * 0.62,
      );
    } else {
      const dist = Math.max(9.5, bounds.radius * 1.85);
      toPos = new THREE.Vector3(
        bounds.centerX + dist * 0.55,
        floorYM + Math.max(8.5, dist * 0.94),
        bounds.centerZ + dist * 0.65,
      );
      if (fromPos.y > floorYM + 22) {
        fromPos = new THREE.Vector3(
          bounds.centerX + dist * 0.2,
          floorYM + dist * 1.35,
          bounds.centerZ + dist * 0.25,
        );
      }
    }

    transitionRef.current = {
      active: true,
      elapsed: 0,
      duration: 0.35,
      fromPos,
      toPos,
      fromTarget,
      toTarget,
      fromZoom,
      toZoom,
    };
  }, [cameraMode, cameraFitTick, activeFloorId, projectId, focusedRoomId]);

  useFrame((_, delta) => {
    if (cameraMode === 'walk' && perspRef.current) {
      const cam = perspRef.current;
      const { project: curProject, activeFloor: curFloor } = latestRef.current;
      const elevations = curProject ? computeFloorElevationsMm(curProject.floors) : null;
      const elevMm = curFloor && elevations ? elevations.get(curFloor.id) ?? 0 : 0;
      const eyeYM = (elevMm + walkthroughEyeHeightMm) * MM_TO_M;

      const keys = walkKeysRef.current;
      const joy = walkJoystickInput;
      const forwardInput = Math.max(
        -1,
        Math.min(
          1,
          (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
            (keys.has('s') || keys.has('arrowdown') ? 1 : 0) +
            joy.forward,
        ),
      );
      const strafeInput = Math.max(
        -1,
        Math.min(
          1,
          (keys.has('d') || keys.has('arrowright') ? 1 : 0) -
            (keys.has('a') || keys.has('arrowleft') ? 1 : 0) +
            joy.strafe,
        ),
      );

      const { yaw, pitch } = walkAnglesRef.current;
      if ((forwardInput !== 0 || strafeInput !== 0) && curFloor) {
        const dt = Math.min(delta, 0.05);
        const speedMmPerSec = keys.has('shift') ? 3600 : 2100;
        const fwdX = -Math.sin(yaw);
        const fwdZ = -Math.cos(yaw);
        const rightX = Math.cos(yaw);
        const rightZ = -Math.sin(yaw);
        const rawDx = fwdX * forwardInput + rightX * strafeInput;
        const rawDz = fwdZ * forwardInput + rightZ * strafeInput;
        const mag = Math.hypot(rawDx, rawDz) || 1;
        // Analog speed: keys give full speed, a half-pushed joystick walks at half speed
        const inputMag = Math.min(1, Math.hypot(forwardInput, strafeInput));
        const stepMm = speedMmPerSec * dt * inputMag;
        const nextPt = computeWalkthroughStep(
          { x: Math.round(cam.position.x / MM_TO_M), z: Math.round(cam.position.z / MM_TO_M) },
          { x: Math.round((rawDx / mag) * stepMm), z: Math.round((rawDz / mag) * stepMm) },
          curFloor.walls,
          200,
          curFloor.openings,
        );
        cam.position.x = nextPt.x * MM_TO_M;
        cam.position.z = nextPt.z * MM_TO_M;
      }
      cam.position.y = eyeYM;
      const lookX = cam.position.x - Math.sin(yaw) * Math.cos(pitch);
      const lookY = cam.position.y + Math.sin(pitch);
      const lookZ = cam.position.z - Math.cos(yaw) * Math.cos(pitch);
      cam.lookAt(lookX, lookY, lookZ);
      return;
    }

    if (controlsRef.current) {
      activeOrbitTargetM.x = controlsRef.current.target.x;
      activeOrbitTargetM.z = controlsRef.current.target.z;
    }

    const tr = transitionRef.current;
    if (!tr.active) return;

    tr.elapsed += Math.min(delta, 0.05);
    const raw = Math.min(1, tr.elapsed / tr.duration);
    const eased = 1 - Math.pow(1 - raw, 3);

    camera.position.lerpVectors(tr.fromPos, tr.toPos, eased);
    if (controlsRef.current) {
      controlsRef.current.target.lerpVectors(tr.fromTarget, tr.toTarget, eased);
    }

    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = tr.fromZoom + (tr.toZoom - tr.fromZoom) * eased;
      camera.updateProjectionMatrix();
    }

    controlsRef.current?.update();
    if (raw >= 1) {
      tr.active = false;
    }
  });

  // Left-click acts as CAD drawing tool whenever a drawing tool, placement, or calibration is active.
  const isDrawingMode =
    (activeTool !== 'select' && activeTool !== 'view') ||
    calibrationActive ||
    Boolean(placingCatalogItemId);
  const disableLeftOrbit = isDrawingMode || hoveringSelectedObject;

  return (
    <>
      <PerspectiveCamera
        ref={perspRef}
        makeDefault={cameraMode === 'orbit' || cameraMode === 'walk'}
        fov={cameraMode === 'walk' ? walkthroughFovDeg : 42}
        near={0.1}
        far={250}
        position={[9.5, 11.5, 11.0]}
      />
      <OrthographicCamera
        ref={orthoRef}
        makeDefault={cameraMode === 'top'}
        near={-50}
        far={200}
        position={[0, 30, 0.15]}
        zoom={68}
      />
      {cameraMode !== 'walk' && (
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enabled={!isDraggingHandle}
          enableDamping
          dampingFactor={0.12}
          enableRotate={cameraMode === 'orbit'}
          enableZoom
          zoomSpeed={0.85}
          enablePan
          screenSpacePanning
          minPolarAngle={cameraMode === 'top' ? 0 : 0.08}
          maxPolarAngle={cameraMode === 'top' ? 0.02 : Math.PI / 2 - 0.04}
          minZoom={10}
          maxZoom={300}
          minDistance={2.5}
          maxDistance={75}
          mouseButtons={
            cameraMode === 'top'
              ? {
                  LEFT: disableLeftOrbit ? undefined : THREE.MOUSE.PAN,
                  MIDDLE: THREE.MOUSE.PAN,
                  RIGHT: THREE.MOUSE.PAN,
                }
              : {
                  LEFT: disableLeftOrbit ? undefined : THREE.MOUSE.ROTATE,
                  MIDDLE: THREE.MOUSE.PAN,
                  RIGHT: THREE.MOUSE.PAN,
                }
          }
          touches={
            disableLeftOrbit
              ? {
                  ONE: undefined,
                  TWO: THREE.TOUCH.DOLLY_PAN,
                }
              : cameraMode === 'top'
                ? {
                    ONE: THREE.TOUCH.PAN,
                    TWO: THREE.TOUCH.DOLLY_PAN,
                  }
                : {
                    ONE: THREE.TOUCH.ROTATE,
                    TWO: THREE.TOUCH.DOLLY_PAN,
                  }
          }
          onStart={() => {
            transitionRef.current.active = false;
          }}
        />
      )}
    </>
  );
}
