# House Plan — Design System & Spatial UX Specification

> **Aesthetic Direction:** **Precision Dark HUD + Bright Architectural 3D Stage** — sleek dark-graphite frosted glass panels inspired by Figma, Shapr3D, and Linear framing an airy daylight architectural maquette 3D viewport.

---

## 1. Visual Direction & Core Principles

1. **85%+ Viewport-First Canvas:** The 3D house is the product. Compact floating translucent panels keep at least 85% of the screen dedicated to spatial drafting and visualization, with collapsible side rails.
2. **Zen Mode (`Tab`):** One-keystroke collapse of all floating HUD chrome for distraction-free inspection and walkthroughs.
3. **Architectural Clay / Maquette 3D Stage (Phase 1+):**
   - Bright natural studio sky (`#DDE6F0` zenith → `#F4F2ED` horizon) so material colors, finishes, and PBR lighting remain true-to-life.
   - Warm alabaster drafting ground plane (`#ECE9E2`) with a distance-faded metric drafting grid (`10 cm` minor `#DBD7CE` / `100 cm` major `#C2BDB2`).
   - Matte warm-stone architectural walls (`#F7F5F0` exterior / `#EFECE6` interior), warm oak accents (`#C49A6C`), subtle ground contact shadows, and smooth animated camera transitions (`350ms` cubic-out) between **3D Orbit** and **Top-Down Plan**.
4. **Effortless Spatial CAD UX:**
   - Live on-canvas cursor pills (`420 cm · 90°`) with direct **type-while-drawing** numeric input (`420` + `Enter`).
   - Floating **Contextual Action Pill** beside selected elements (`Flip Hinge`, `Flip Swing`, `Rotate 90°`, `Delete`).
   - Smart scrubbable `LengthInput` controls supporting mixed-unit parsing (`4.2m`, `420`, `13'9"`), `↑/↓` (`±1 cm`) and `Shift+↑/↓` (`±10 cm`) arrow nudging, and drag-scrubbing.
   - Adaptive bottom-center **Live Hint Bar** + `Cmd/Ctrl + K` command palette + `?` keyboard shortcut reference.

---

## 2. Color Tokens (Semantic CSS Variables)

| Token | Value | Role |
|---|---|---|
| `--bg-canvas` | `#0E1015` | Projects dashboard & deep studio canvas |
| `--surface-hud` | `rgba(17, 19, 24, 0.84)` | Floating toolbar, left rail, right inspector (`backdrop-filter: blur(16px)`, border `1px solid rgba(255, 255, 255, 0.08)`, shadow `0 12px 32px rgba(0, 0, 0, 0.36)`) |
| `--surface-elevated` | `rgba(24, 27, 34, 0.96)` | Modals, command palette, popovers, tooltips |
| `--surface-input` | `rgba(10, 12, 16, 0.78)` | Numeric/text fields (`1px solid rgba(255, 255, 255, 0.10)`) |
| `--surface-hover` | `rgba(255, 255, 255, 0.06)` | Interactive hover rows & icon buttons |
| `--surface-active` | `rgba(59, 130, 246, 0.18)` | Active tool/row selection tint |
| `--text-primary` | `#F3F5F8` | Primary labels, active values, headings |
| `--text-secondary` | `#9CA3B2` | Field labels, helper descriptions |
| `--text-muted` | `#646D7E` | Shortcuts, subtle dividers, secondary hints |
| `--accent-cobalt` | `#3B82F6` | Precision Cobalt — active tool, selection highlight, primary CTA, focus ring |
| `--accent-emerald` | `#10B981` | Snap Emerald — snap lock, calibrated scale, saved indicator, valid clearances |
| `--accent-amber` | `#F59E0B` | Clearance Amber — narrow walkways, steep stairs, advisory warnings |
| `--accent-crimson` | `#EF4444` | Conflict Crimson — collisions, door swing conflicts, destructive actions |
| `--accent-ghost` | `#38BDF8` | Ghost Cyan — floor-below alignment reference walls |

---

## 3. Typography & Tabular Numerals

- **UI Sans:** `Inter` (`400`, `500`, `600`) for clean labels, buttons, navigation, and modals.
- **Dimension & Technical Monospace:** `JetBrains Mono` (`400`, `500`, `600`) with mandatory `font-variant-numeric: tabular-nums` on every measurement, coordinate, area, angle, elevation, and live cursor badge so numbers never horizontally jitter during interaction.
- **Pro-CAD Density Scale:**
  - Section Headers: `11px` uppercase, `0.06em` tracking, `--text-secondary`
  - Controls & Labels: `12px–13px`
  - Numeric Dimension Inputs & Readouts: `13px` `JetBrains Mono` `tabular-nums`
  - Dashboard Headings: `18px–22px` semibold

---

## 4. Screen & Component Anatomy

### Screen 1 — 3D Architectural Studio Workspace
- **Floating Top Bar (`48px` height, `12px` screen inset, `12px` radius):**
  - Left: Back to Projects chevron, inline editable Project Title, subtle emerald `Saved` / amber `Saving…` indicator.
  - Center: Segmented CAD Tool Dock (`Select V`, `Wall W`, `Room R`, `Door D`, `Window N`, `Stair S`, `Cutout C`, `Calibrate B`) with active cobalt state, plus Undo / Redo buttons.
  - Right: Segmented Camera Switch (`3D Orbit 1` | `Plan 2` | `Fit F`), Unit Picker (`cm` / `m` / `mm` / `ft·in`), Shortcuts (`?`), Zen Mode toggle (`Tab`).
- **Floating Left Rail (`268px` width, collapsible):**
  - **Floors Stack:** Floor list (`2nd Floor +290 cm`, `Ground Floor 0 cm`) with level badge, ceiling height, and `+ Add Floor`.
  - **Display Controls:** Compact toggles for `Ghost Floor Below`, `Door Swings`, `Room Labels`, `Grid`, and `Grid Snap (5 cm)`.
  - **Blueprint Underlay Card:** Upload Image/PDF action, mini underlay preview, emerald `Calibrate Scale` button, opacity slider, offset/rotation controls, lock & visibility toggles.
- **Floating Right Inspector (`284px` width, collapsible):**
  - Context-sensitive inspector displaying smart scrubbable `LengthInput` fields for the selected **Wall** (length, thickness, height, angle, kind, openings summary), **Opening** (width, height, sill, offset, hinge/swing), **Stair** (width, run, rise, risers + live Blondel ergonomics badge + auto-cut slab toggle), **Slab Cutout**, **Room** (name, area, perimeter), or **Project Defaults** when nothing is selected.
- **On-Canvas Spatial HUD:**
  - Floating **Contextual Action Pill** directly next to the selected object (`Flip Hinge`, `Flip Swing`, `Rotate 90°`, `Delete`).
  - Live cursor pill (`420 cm · 90°`) with active snap indicator dot (`Snap Emerald`).
  - Crisp floating dark room pills (`Living & Dining · 38.4 m²`).
  - Compact bottom-center **Adaptive Live Hint Bar** updating dynamically per active tool.
  - **Guided Empty Canvas State** on blank projects offering 3 centered cards: *Import Blueprint*, *Start from Room Preset*, or *Draw First Wall*.

### Screen 2 — Projects Dashboard
- Deep `#0E1015` studio workspace hub.
- Top bar with architectural grid emblem + `House Plan` wordmark, centered `Search projects… ⌘K` input, default unit pill (`Metric · cm`), and cobalt `+ New Project` primary CTA.
- Compact **Quick-Start Strip** (*Import Blueprint PNG/PDF*, *Create Room from Dimensions*, *Open Blank 3D Grid*).
- Responsive **Projects Grid** of sleek dark cards featuring bright architectural 3D maquette preview thumbnails, project title, metadata pills (`2 Floors`, `158.4 m²`, `cm`), relative timestamp, and quick actions (Open / Delete).

### Global Overlays
- `Cmd/Ctrl + K` Command Palette (tools, camera modes, unit switches, floor actions).
- `?` Keyboard Shortcuts Cheatsheet modal.
- Blueprint 2-Point Calibration modal (displaying pixel span + live `mm/px` scale calculation).
- Subtle bottom-right non-blocking toast stack.

---

## 5. Motion, Accessibility & Visual Polish Standards

- **Timing:** `150–180ms` `cubic-bezier(0.16, 1, 0.3, 1)` on HUD panels, buttons, and pills; `350ms` smooth camera transition between `3D Orbit` and `Top-Down Plan`.
- **Contrast & Focus:** Minimum WCAG AA contrast across all text, badges, and interactive states; clear cobalt (`#3B82F6`) focus-visible rings for keyboard accessibility.
- **Helpful Validation:** Every constraint (e.g., door wider than wall, overlapping opening, unclosed room polygon) surfaces a clear inline explanation and non-destructive recovery path rather than failing silently.
