import { useEffect, useState } from 'react';
import {
  getCachedCatalogThumbnail,
  getCatalogThumbnailCacheKey,
  renderCatalogThumbnail,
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
    const rendered = renderCatalogThumbnail(item);
    setSrc(rendered);
    // Re-render only when visual geometry/color signature changes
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
