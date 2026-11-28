import type { ParametricRecipe } from '@house-plan/shared';

interface CatalogItemIconProps {
  recipe: ParametricRecipe;
  className?: string;
}

export function CatalogItemIcon({ recipe, className = 'h-6 w-6' }: CatalogItemIconProps) {
  const renderShape = () => {
    switch (recipe) {
      case 'sofa':
        return (
          <>
            <rect x="3" y="7" width="22" height="14" rx="2" />
            <path d="M3 11.5h22M7 11.5V21M21 11.5V21M14 11.5V21" />
          </>
        );
      case 'armchair':
        return (
          <>
            <rect x="6" y="7" width="16" height="14" rx="2" />
            <path d="M6 12h16M9 12v9M19 12v9" />
          </>
        );
      case 'bed':
        return (
          <>
            <rect x="5" y="4" width="18" height="20" rx="1.5" />
            <path d="M5 7.5h18M7 9.5h5v3.5H7zM16 9.5h5v3.5h-5z" />
          </>
        );
      case 'dining_table':
      case 'coffee_table':
      case 'desk':
        return (
          <>
            <rect x="4" y="7" width="20" height="14" rx="1" />
            <path d="M6.5 9.5v.5M21.5 9.5v.5M6.5 18v.5M21.5 18v.5" strokeWidth="2.2" />
          </>
        );
      case 'chair':
        return (
          <>
            <rect x="8" y="8" width="12" height="12" rx="2" />
            <path d="M8 10.5h12" strokeWidth="2.2" />
          </>
        );
      case 'wardrobe':
      case 'kitchen_tall_cabinet':
        return (
          <>
            <rect x="4" y="6" width="20" height="16" rx="1" />
            <path d="M14 6v16M11 12v4M17 12v4" />
          </>
        );
      case 'tv_console':
      case 'bookshelf':
        return (
          <>
            <rect x="3.5" y="8" width="21" height="12" rx="1" />
            <path d="M10.5 8v12M17.5 8v12" />
          </>
        );
      case 'kitchen_base_cabinet':
      case 'kitchen_wall_cabinet':
        return (
          <>
            <rect x="5" y="6" width="18" height="16" rx="1" />
            <path d="M5 10h18M11 19h6" />
          </>
        );
      case 'kitchen_island':
        return (
          <>
            <rect x="3" y="7" width="22" height="14" rx="1" />
            <rect x="7" y="10" width="14" height="8" rx="0.5" />
          </>
        );
      case 'fridge':
        return (
          <>
            <rect x="6" y="5" width="16" height="18" rx="1.5" />
            <path d="M14 5v18M11.5 10v6M16.5 10v6" />
          </>
        );
      case 'oven_range':
        return (
          <>
            <rect x="5" y="5" width="18" height="18" rx="1" />
            <circle cx="10" cy="10" r="2.2" />
            <circle cx="18" cy="10" r="2.2" />
            <circle cx="10" cy="18" r="2.2" />
            <circle cx="18" cy="18" r="2.2" />
          </>
        );
      case 'dishwasher':
      case 'washer_dryer':
        return (
          <>
            <rect x="5" y="5" width="18" height="18" rx="1" />
            <circle cx="14" cy="15" r="4" />
            <path d="M8 8.5h12" />
          </>
        );
      case 'toilet':
        return (
          <>
            <rect x="7" y="4" width="14" height="5.5" rx="1" />
            <ellipse cx="14" cy="16" rx="5.5" ry="7" />
          </>
        );
      case 'vanity_sink':
        return (
          <>
            <rect x="4" y="6" width="20" height="16" rx="1" />
            <rect x="8" y="9" width="12" height="9" rx="2" />
            <circle cx="14" cy="8" r="1" />
          </>
        );
      case 'bathtub':
        return (
          <>
            <rect x="3" y="6" width="22" height="16" rx="2" />
            <rect x="6" y="8.5" width="16" height="11" rx="4" />
            <circle cx="8.5" cy="14" r="1" />
          </>
        );
      case 'shower_enclosure':
        return (
          <>
            <rect x="5" y="5" width="18" height="18" rx="1" />
            <path d="M5 5l18 18M9 9a2 2 0 1 0 0 .01" />
          </>
        );
      case 'lamp':
        return (
          <>
            <circle cx="14" cy="14" r="7.5" />
            <circle cx="14" cy="14" r="2" />
          </>
        );
      case 'rug':
        return (
          <>
            <rect x="4" y="6" width="20" height="16" rx="1" />
            <rect x="7" y="9" width="14" height="10" rx="0.5" />
          </>
        );
      case 'wall_art':
      case 'mirror':
        return (
          <>
            <rect x="5" y="5" width="18" height="18" rx="2" />
            <path d="M8 17l4-4 3 3 3-4 2 2" />
          </>
        );
      case 'plant':
        return (
          <>
            <circle cx="14" cy="12" r="6" />
            <path d="M10 18h8l-1 5h-6z" />
          </>
        );
      case 'sideboard':
        return (
          <>
            <rect x="3" y="8" width="22" height="12" rx="1" />
            <path d="M10.3 8v12M17.6 8v12M7 13.5v2M14 13.5v2M21 13.5v2" />
          </>
        );
      case 'generic_box':
      default:
        return <rect x="5" y="5" width="18" height="18" rx="1.5" />;
    }
  };

  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {renderShape()}
    </svg>
  );
}
