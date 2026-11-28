import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { computeNormalizedMeshTransform, type PlacedItem } from '@house-plan/shared';
import { buildFurnitureParts } from './buildFurnitureGeometry';

export type CatalogThumbnailSpec = Pick<
  PlacedItem,
  'recipe' | 'widthMm' | 'depthMm' | 'heightMm' | 'primaryColor' | 'accentColor'
> & {
  renderMode?: PlacedItem['renderMode'];
  compoundParts?: PlacedItem['compoundParts'];
  photoTextureUrl?: PlacedItem['photoTextureUrl'];
  faceTextures?: PlacedItem['faceTextures'];
  modelAsset?: PlacedItem['modelAsset'];
};

const THUMB_WIDTH = 192;
const THUMB_HEIGHT = 140;

const thumbnailCache = new Map<string, string>();
let sharedRenderer: THREE.WebGLRenderer | null = null;
let webglUnavailable = false;

export function getCatalogThumbnailCacheKey(spec: CatalogThumbnailSpec): string {
  const mode = spec.renderMode ?? 'parametric';
  const compoundSig =
    mode === 'compound' && spec.compoundParts
      ? `${spec.compoundParts.length}:${spec.compoundParts[0]?.shape ?? ''}:${spec.compoundParts[0]?.color ?? ''}`
      : '';
  const glbSig =
    mode === 'mesh_glb' && spec.modelAsset
      ? `${spec.modelAsset.url}:${spec.modelAsset.frontYawDeg}:${spec.modelAsset.zUpFix ? 1 : 0}:${spec.modelAsset.scaleMode}`
      : '';
  const photoSig = spec.photoTextureUrl ?? '';
  const ft = spec.faceTextures;
  const faceSig = ft
    ? [ft.front, ft.back, ft.left, ft.right, ft.top, ft.bottom].map((v) => v ?? '').join(',')
    : '';
  return `${spec.recipe}|${mode}|${spec.widthMm}|${spec.depthMm}|${spec.heightMm}|${spec.primaryColor}|${spec.accentColor}|${compoundSig}|${glbSig}|${photoSig}|${faceSig}`;
}

export function getCachedCatalogThumbnail(spec: CatalogThumbnailSpec): string | null {
  return thumbnailCache.get(getCatalogThumbnailCacheKey(spec)) ?? null;
}

function getSharedRenderer(): THREE.WebGLRenderer | null {
  if (webglUnavailable) return null;
  if (sharedRenderer) return sharedRenderer;
  if (typeof document === 'undefined') return null;

  try {
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(THUMB_WIDTH, THUMB_HEIGHT, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setClearColor(0x000000, 0);
    sharedRenderer = renderer;
    return sharedRenderer;
  } catch {
    webglUnavailable = true;
    return null;
  }
}

function renderObject3DToDataUrl(
  renderer: THREE.WebGLRenderer,
  root: THREE.Object3D,
): string {
  const scene = new THREE.Scene();
  const box = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  box.getCenter(center);
  root.position.set(root.position.x - center.x, root.position.y - center.y, root.position.z - center.z);
  box.translate(new THREE.Vector3(-center.x, -center.y, -center.z));
  scene.add(root);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 50);
  const viewDir = new THREE.Vector3(1.1, 0.82, 1.25).normalize();
  camera.position.copy(viewDir.multiplyScalar(10));
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);

  const corner = new THREE.Vector3();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        corner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
        if (corner.x < minX) minX = corner.x;
        if (corner.x > maxX) maxX = corner.x;
        if (corner.y < minY) minY = corner.y;
        if (corner.y > maxY) maxY = corner.y;
      }
    }
  }

  const halfSpanX = Math.max(0.05, (maxX - minX) * 0.5) * 1.18;
  const halfSpanY = Math.max(0.05, (maxY - minY) * 0.5) * 1.18;
  const aspect = THUMB_WIDTH / THUMB_HEIGHT;

  let viewHalfW = halfSpanX;
  let viewHalfH = halfSpanY;
  if (halfSpanX / halfSpanY > aspect) {
    viewHalfH = halfSpanX / aspect;
  } else {
    viewHalfW = halfSpanY * aspect;
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  camera.left = cx - viewHalfW;
  camera.right = cx + viewHalfW;
  camera.top = cy + viewHalfH;
  camera.bottom = cy - viewHalfH;
  camera.updateProjectionMatrix();

  scene.add(new THREE.AmbientLight('#FFFDF9', 0.9));
  scene.add(new THREE.HemisphereLight('#FFFFFF', '#E5DFD3', 0.65));

  const keyLight = new THREE.DirectionalLight('#FFFBF4', 1.35);
  keyLight.position.set(6, 10, 8);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight('#EDF2FA', 0.4);
  fillLight.position.set(-6, 5, -5);
  scene.add(fillLight);

  renderer.render(scene, camera);
  return renderer.domElement.toDataURL('image/png');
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
        }
        m.dispose();
      }
    }
  });
}

export function renderCatalogThumbnail(spec: CatalogThumbnailSpec): string | null {
  const key = getCatalogThumbnailCacheKey(spec);
  const cached = thumbnailCache.get(key);
  if (cached) return cached;

  const renderer = getSharedRenderer();
  if (!renderer) return null;

  const parts = buildFurnitureParts(spec);
  const materials: THREE.MeshStandardMaterial[] = [];

  try {
    const group = new THREE.Group();
    for (const part of parts) {
      const isTransparent = Boolean(part.transparent);
      const mat = new THREE.MeshStandardMaterial({
        color: part.color,
        roughness: part.roughness,
        metalness: part.metalness,
        transparent: isTransparent,
        opacity: part.opacity ?? 1,
        depthWrite: !isTransparent,
      });
      materials.push(mat);
      group.add(new THREE.Mesh(part.geometry, mat));
    }

    const dataUrl = renderObject3DToDataUrl(renderer, group);
    if (!(spec.renderMode === 'photo_mapped' && spec.photoTextureUrl)) {
      thumbnailCache.set(key, dataUrl);
    }
    return dataUrl;
  } catch {
    webglUnavailable = true;
    return null;
  } finally {
    parts.forEach((p) => p.geometry.dispose());
    materials.forEach((m) => m.dispose());
  }
}

export async function renderPhotoMappedThumbnailAsync(
  spec: CatalogThumbnailSpec,
): Promise<string | null> {
  const ft = spec.faceTextures;
  const hasFaces = Boolean(
    ft && (ft.front || ft.back || ft.left || ft.right || ft.top || ft.bottom),
  );
  if (!hasFaces && (spec.renderMode !== 'photo_mapped' || !spec.photoTextureUrl)) {
    return renderCatalogThumbnail(spec);
  }

  const key = getCatalogThumbnailCacheKey(spec);
  const cached = thumbnailCache.get(key);
  if (cached) return cached;

  const renderer = getSharedRenderer();
  if (!renderer) return null;

  if (hasFaces && ft) {
    const faceOrder = ['right', 'left', 'top', 'bottom', 'front', 'back'] as const;
    const loadedTexes: Array<THREE.Texture | null> = [];
    const mats: THREE.MeshStandardMaterial[] = [];
    const geom = new THREE.BoxGeometry(
      spec.widthMm / 1000,
      spec.heightMm / 1000,
      spec.depthMm / 1000,
    );
    try {
      for (const face of faceOrder) {
        const url = face === 'front' ? ft.front ?? spec.photoTextureUrl : ft[face];
        if (!url) {
          loadedTexes.push(null);
          mats.push(
            new THREE.MeshStandardMaterial({
              color: spec.primaryColor,
              roughness: 0.78,
              metalness: 0.04,
            }),
          );
          continue;
        }
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.crossOrigin = 'anonymous';
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('load failed'));
            el.src = url;
          });
          const t = new THREE.Texture(img);
          t.colorSpace = THREE.SRGBColorSpace;
          t.needsUpdate = true;
          loadedTexes.push(t);
          mats.push(
            new THREE.MeshStandardMaterial({
              color: '#FFFFFF',
              map: t,
              roughness: 0.72,
              metalness: 0.04,
            }),
          );
        } catch {
          loadedTexes.push(null);
          mats.push(
            new THREE.MeshStandardMaterial({
              color: spec.primaryColor,
              roughness: 0.78,
              metalness: 0.04,
            }),
          );
        }
      }
      const mesh = new THREE.Mesh(geom, mats);
      const dataUrl = renderObject3DToDataUrl(renderer, mesh);
      thumbnailCache.set(key, dataUrl);
      return dataUrl;
    } catch {
      webglUnavailable = true;
      return null;
    } finally {
      geom.dispose();
      loadedTexes.forEach((t) => t?.dispose());
      mats.forEach((m) => m.dispose());
    }
  }

  let loadedImg: HTMLImageElement;
  try {
    loadedImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to load thumbnail photo texture.'));
      img.src = spec.photoTextureUrl!;
    });
  } catch {
    return renderCatalogThumbnail(spec);
  }

  const tex = new THREE.Texture(loadedImg);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const parts = buildFurnitureParts(spec);
  const materials: THREE.MeshStandardMaterial[] = [];

  try {
    const group = new THREE.Group();
    for (const part of parts) {
      const isTransparent = Boolean(part.transparent);
      const usePhoto = Boolean(part.isPhotoSurface);
      const mat = new THREE.MeshStandardMaterial({
        color: usePhoto ? '#FFFFFF' : part.color,
        map: usePhoto ? tex : null,
        roughness: part.roughness,
        metalness: part.metalness,
        transparent: isTransparent,
        opacity: part.opacity ?? 1,
        depthWrite: !isTransparent,
      });
      materials.push(mat);
      group.add(new THREE.Mesh(part.geometry, mat));
    }

    const dataUrl = renderObject3DToDataUrl(renderer, group);
    thumbnailCache.set(key, dataUrl);
    return dataUrl;
  } catch {
    webglUnavailable = true;
    return null;
  } finally {
    tex.dispose();
    parts.forEach((p) => p.geometry.dispose());
    materials.forEach((m) => m.dispose());
  }
}

export async function renderGlbThumbnailAsync(spec: CatalogThumbnailSpec): Promise<string | null> {
  const key = getCatalogThumbnailCacheKey(spec);
  const cached = thumbnailCache.get(key);
  if (cached) return cached;

  const asset = spec.modelAsset;
  if (!asset) return renderCatalogThumbnail(spec);

  const renderer = getSharedRenderer();
  if (!renderer) return null;

  try {
    const rawRoot = await new Promise<THREE.Object3D>((resolve, reject) => {
      if (asset.format === 'obj') {
        new OBJLoader().load(asset.url, resolve, undefined, reject);
      } else {
        new GLTFLoader().load(asset.url, (gltf) => resolve(gltf.scene), undefined, reject);
      }
    });

    rawRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rawRoot);
    if (box.isEmpty()) {
      disposeObjectTree(rawRoot);
      return renderCatalogThumbnail(spec);
    }

    const tx = computeNormalizedMeshTransform(
      {
        min: { x: box.min.x, y: box.min.y, z: box.min.z },
        max: { x: box.max.x, y: box.max.y, z: box.max.z },
      },
      { widthMm: spec.widthMm, depthMm: spec.depthMm, heightMm: spec.heightMm },
      {
        frontYawDeg: asset.frontYawDeg,
        zUpFix: asset.zUpFix,
        scaleMode: asset.scaleMode,
      },
    );

    const outer = new THREE.Group();
    outer.position.set(tx.offsetM.x, tx.offsetM.y, tx.offsetM.z);
    const scaler = new THREE.Group();
    scaler.scale.set(tx.scale.x, tx.scale.y, tx.scale.z);
    const yawer = new THREE.Group();
    yawer.rotation.set(0, (asset.frontYawDeg * Math.PI) / 180, 0);
    const zFixer = new THREE.Group();
    zFixer.rotation.set(asset.zUpFix ? -Math.PI / 2 : 0, 0, 0);

    zFixer.add(rawRoot);
    yawer.add(zFixer);
    scaler.add(yawer);
    outer.add(scaler);

    const dataUrl = renderObject3DToDataUrl(renderer, outer);
    disposeObjectTree(rawRoot);
    thumbnailCache.set(key, dataUrl);
    return dataUrl;
  } catch {
    return renderCatalogThumbnail(spec);
  }
}
