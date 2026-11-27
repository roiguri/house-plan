# House Plan — Design System & Spatial UX Specification

> **Aesthetic Direction:** **Warm Light Architectural Studio** — crisp gallery-white and warm-paper docked surfaces inspired by Rayon.design, Apple Studio apps, and architectural maquettes, keeping the realistic daylight 3D home unmistakable as the hero.

---

## 1. Aesthetic Philosophy & Frame Architecture

1. **Calm, Uncluttered Docked Frame (No Floating Dark SaaS Boxes):**
   - **Slim Docked Top Bar (`48px` height, `#FFFFFF`, `1px` bottom hairline):** Unified navigation, segmented tool dock, Undo/Redo, camera mode switch, units, and Zen toggle — responsive so all controls fit cleanly at `1280px+` without clipping.
   - **Unified Collapsible Left Sidebar (`260px` width, `#F7F6F3`, `1px` right hairline):** Single tabbed workspace drawer (`Floors` | `Blueprint`, expanding cleanly to include `Catalog` in Phase 2 and `Materials` in Phase 4) with compact display/snap toggles anchored at the bottom.
   - **Contextual Right Inspector (`276px` width, `#FFFFFF`, `1px` left hairline):** **Hidden by default** when nothing is selected so the entire right side stays open canvas; slides in smoothly only when you select a Wall, Opening, Stair, Slab Cutout, or Room.
   - **Zen Mode (`Tab`):** Collapses all chrome in one keystroke for unobstructed full-bleed 3D inspection and walkthroughs.
2. **Bright Daylight Architectural Maquette 3D Stage:**
   - Airy daylight studio backdrop (`#F3F1EC` → `#FAFAF8`) so paint colors, wood finishes, tile textures, and sunlight read true-to-life.
   - Warm alabaster drafting plane (`#ECE9E2`) with subtle metric grid (`10 cm` minor `#E6E3DC` / `100 cm` major `#D3CFC6`).
   - Matte warm-plaster walls (`#FCFBFA` exterior / `#F4F1EC` interior), natural warm oak accents (`#C7A27C`), soft ambient occlusion contact shadows, and smooth animated transitions (`350ms` cubic-out) between **3D Orbit** and **Top-Down Plan**.
3. **Quiet, Direct Spatial CAD UX:**
   - Clean floor-plane architectural typography for room names & areas (`Living & Dining · 38.4 m²` — zero heavy black pill clutter).
   - Live cursor readout (`420 cm · 90°`) visible only while actively drawing or measuring, supporting **type-while-drawing** numeric entry (`420` + `Enter`).
   - Smart scrubbable `LengthInput` controls supporting mixed-unit parsing (`4.2m`, `420`, `13'9"`), `↑/↓` (`±1 cm`) and `Shift+↑/↓` (`±10 cm`) arrow nudging, and drag-scrubbing.
   - Whisper-quiet frosted-white bottom **Live Hint Bar**, `Cmd/Ctrl + K` command palette, and `?` keyboard shortcut reference.

---

## 2. Color Tokens (Semantic CSS Variables)

| Token | Value | Role |
|---|---|---|
| `--surface-primary` | `#FFFFFF` | Top bar, contextual right inspector, dashboard cards, modals |
| `--surface-secondary` | `#F7F6F3` | Left sidebar, dashboard workspace canvas |
| `--surface-subtle` | `#EFECE6` | Segmented tracks, subtle pills, recessed inputs |
| `--surface-hover` | `#E9E6DF` | Interactive hover rows & buttons |
| `--border-hairline` | `#E5E2DC` | Crisp 1px structural dividers & card borders |
| `--border-strong` | `#D4D0C7` | Focused/active borders & input outlines |
| `--text-primary` | `#18181B` | Rich architectural charcoal — headings, active labels, values |
| `--text-secondary` | `#57534E` | Warm stone gray — field labels, helper descriptions |
| `--text-muted` | `#8C877E` | Shortcuts, subtle hints, timestamps |
| `--accent-ink` | `#1C1917` | Matte charcoal — active tool pill & primary CTA (`#FFFFFF` text) |
| `--accent-cad` | `#2F5FD0` | Muted drafting blue — 3D selection outlines, dimension lines, focus rings |
| `--accent-snap` | `#1E7F5C` | Architectural sage-emerald — snap lock, calibrated scale, saved indicator |
| `--accent-warning` | `#B45309` | Warm ochre — narrow walkways, steep stair ergonomics warnings |
| `--accent-danger` | `#C83232` | Muted crimson — collisions, door swing overlaps, destructive actions |
| `--accent-ghost` | `#5B8FB9` | Blueprint slate-blue — floor-below alignment ghost reference |

---

## 3. Typography & Tabular Numerals

- **UI Sans:** `Inter` (`400`, `500`, `600`) for calm labels, tabs, navigation, and actions.
- **Dimension & Technical Monospace:** `JetBrains Mono` (`400`, `500`, `600`) with mandatory `font-variant-numeric: tabular-nums` on every measurement, area, angle, elevation, and live cursor readout so numbers never jitter during interaction.
- **Density Scale:**
  - Section Headers: `11px` uppercase, `0.06em` tracking, `--text-secondary`
  - Controls & Labels: `12px–13px`
  - Numeric Dimension Inputs & Readouts: `13px` `JetBrains Mono` `tabular-nums`
  - Dashboard Headings: `18px–22px` semibold

---

## 4. Screen & Component Anatomy

### Screen 1 — 3D Architectural Studio Workspace
- **Slim Docked Top Bar (`48px` height, `#FFFFFF`, `1px` bottom border):**
  - Left: Back chevron, inline editable Project Name, subtle sage `Saved` / ochre `Saving…` indicator.
  - Center: Compact `#EFECE6` segmented tool dock (`Select V`, `Wall W`, `Room R`, `Door D`, `Window N`, `Stair S`, `Cutout C`) with matte charcoal (`#1C1917`) active pill, plus Undo / Redo icon buttons.
  - Right: Compact `3D | Plan` view switcher, `Fit` icon (`F`), Unit picker (`cm` / `m` / `mm` / `ft·in`), Shortcuts (`?`), and `Zen` toggle (`Tab`).
- **Unified Collapsible Left Sidebar (`260px` width, `#F7F6F3`, `1px` right border):**
  - Top segmented tab bar (`Floors | Blueprint`, expanding in later phases to `Catalog` / `Materials`).
  - `Floors` tab: Clean floor stack (`2nd Floor · +290 cm`, active `Ground Floor · 0 cm`) with level badge, ceiling height, and `+ Add Floor`.
  - `Blueprint` tab: Upload PNG/JPEG/PDF, miniature preview, 2-point `Calibrate Scale` (`#1E7F5C` sage accent), opacity slider, offset/rotation controls, lock & visibility toggles.
  - Anchored bottom `Display` section: Compact switches for `Ghost Floor Below`, `Door Swings`, `Room Areas`, `Grid`, and `Grid Snap (5 cm)`.
- **Contextual Right Inspector (`276px` width, `#FFFFFF`, `1px` left border — shown only on selection):**
  - Header showing element type + close `×` button (`Esc` to deselect & dismiss).
  - Crisp hairline-separated numeric inputs (`Length`, `Thickness`, `Height`, `Angle`), Wall Kind selector (`Exterior | Interior | Partition`), Openings schedule, Stair Blondel ergonomics readout + auto-cut slab toggle, or Room details.
  - Understated contextual actions (`Flip Hinge`, `Flip Swing`, `Rotate 90°`, `Delete`).
- **Uncluttered 3D Viewport:**
  - Subtle architectural floor-plane room labels (`Living & Dining` / `38.4 m²`).
  - Live cursor dimension badge only while drawing/measuring.
  - Whisper-quiet frosted-white bottom hint strip (`W Wall · D Door · N Window · 2 Plan · Tab Zen`).
  - Guided Empty Canvas State on blank projects (*Import Blueprint*, *Start from Room Dimensions*, *Draw First Wall*).

### Screen 2 — Projects Dashboard
- Bright warm-paper `#F7F6F3` studio gallery.
- White docked top nav (`56px`, `#FFFFFF`, `1px` bottom hairline): minimalist architectural plan mark + `House Plan` wordmark, centered subtle `#F7F6F3` search (`Search projects… ⌘K`), `Metric · cm` pill, and matte charcoal `#1C1917` `+ New Project` CTA.
- Subtle **Quick-Start Strip** (*Import Floor Plan PNG/PDF*, *Start from Room Dimensions*, *Blank 3D Grid*).
- Generous 3-column **Projects Gallery** of crisp white `#FFFFFF` cards (`1px solid #E5E2DC` borders) featuring `16:10` bright sunlit 3D architectural maquette thumbnails, clean project title, tabular metadata (`2 Floors · 158.4 m² · cm`), relative timestamp, and quick actions.

### Global Overlays
- `Cmd/Ctrl + K` Command Palette.
- `?` Keyboard Shortcuts Cheatsheet modal.
- Blueprint 2-Point Scale Calibration modal.
- Subtle bottom-right toast stack.

---

## 5. Motion, Accessibility & Visual Polish Standards

- **Timing:** `150–180ms` `cubic-bezier(0.16, 1, 0.3, 1)` on panel slides, tabs, and buttons; `350ms` smooth camera interpolation between `3D Orbit` and `Top-Down Plan`.
- **Contrast & Focus:** WCAG AA light-mode contrast across all typography and hairlines; clear drafting-blue (`#2F5FD0`) focus-visible rings for keyboard accessibility.
- **Helpful Validation:** Every CAD constraint (e.g., door wider than wall, overlapping opening, unclosed room polygon) surfaces a clear inline explanation and non-destructive recovery action rather than failing silently.
