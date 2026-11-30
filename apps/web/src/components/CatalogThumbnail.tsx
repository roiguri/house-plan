import { useEffect, useState } from 'react';
import {
  getCachedCatalogThumbnail,
  getCatalogThumbnailCacheKey,
  renderCatalogThumbnail,
  renderGlbThumbnailAsync,
  renderPhotoMappedThumbnailAsync,
  type CatalogThumbnailSpec,
} from '../scene/geometry/renderCatalogThumbnail';
import { CatalogItemIcon } from './CatalogItemIcon';

interface CatalogThumbnailProps {
  item: CatalogThumbnailSpec;
  alt: string;
  className?: string;
  iconClassName?: string;
}

export function CatalogThumbnail({
  item,
  alt,
  className = 'h-full w-full',
  iconClassName = 'h-6 w-6',
}: CatalogThumbnailProps) {
  const cacheKey = getCatalogThumbnailCacheKey(item);
  const [src, setSrc] = useState<string | null>(() => getCachedCatalogThumbnail(item));

  useEffect(() => {
    let cancelled = false;
    const isPlanarSurface =
      item.recipe === 'rug' || item.recipe === 'wall_art' || item.recipe === 'mirror';

    const hasFaces = Boolean(
      item.faceTextures &&
        (item.faceTextures.front ||
          item.faceTextures.back ||
          item.faceTextures.left ||
          item.faceTextures.right ||
          item.faceTextures.top ||
          item.faceTextures.bottom),
    );

    if (item.renderMode === 'photo_mapped' && item.photoTextureUrl && isPlanarSurface && !hasFaces) {
      setSrc(item.photoTextureUrl);
      return;
    }

    const syncThumb = renderCatalogThumbnail(item);
    setSrc(syncThumb);

    if (
      (item.renderMode === 'photo_mapped' && item.photoTextureUrl) ||
      (item.renderMode !== 'compound' && hasFaces)
    ) {
      void renderPhotoMappedThumbnailAsync(item).then((photoThumb) => {
        if (!cancelled && photoThumb) {
          setSrc(photoThumb);
        }
      });
    } else if (item.renderMode === 'mesh_glb' && item.modelAsset) {
      void renderGlbThumbnailAsync(item).then((glbThumb) => {
        if (!cancelled && glbThumb) {
          setSrc(glbThumb);
        }
      });
    }

    return () => {
      cancelled = true;
    };
    // Re-render only when geometry, mode, colors, photo URL, or GLB asset signature changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        draggable={false}
        className={`${className} object-contain`}
      />
    );
  }

  return <CatalogItemIcon recipe={item.recipe} className={iconClassName} />;
}
