import {
  getPlacedItemOwnership,
  type LayoutVariant,
  type PlacedItem,
  type PlannedChanges,
  type PlannedMove,
  type PlannedReplace,
  type PlannedReplaceFate,
  type Point2DMm,
} from './schemas.js';
import { normalizeAngleDeg } from './geometry/placementMath.js';
import { formatLength, type UnitSystem } from './units.js';

export const MAX_PLANNED_CHANGES_PER_KIND = 8;

export const PLANNED_REPLACE_FATE_LABELS: Record<PlannedReplaceFate, string> = {
  store: 'Store',
  give_away: 'Give away',
  sell: 'Sell',
  discard: 'Discard',
};

export interface ResolvedPlannedReplace extends PlannedReplace {
  item: PlacedItem;
}

export interface ResolvedPlannedMove extends PlannedMove {
  item: PlacedItem;
}

export interface ResolvedPlannedChanges {
  replaces: ResolvedPlannedReplace[];
  moves: ResolvedPlannedMove[];
}

export interface ItemReferenceInfo {
  item: PlacedItem;
  kind: 'replaces' | 'moves';
  fate?: PlannedReplaceFate;
}

export interface ValidatePlannedChangesResult {
  variant: LayoutVariant;
  warnings: string[];
}

export function hasPlannedChanges(item: Pick<PlacedItem, 'plannedChanges'> | null | undefined): boolean {
  const pc = item?.plannedChanges;
  if (!pc) return false;
  return (pc.replaces?.length ?? 0) > 0 || (pc.moves?.length ?? 0) > 0;
}

function normalizePlannedChangesObject(
  replaces: PlannedReplace[],
  moves: PlannedMove[],
): PlannedChanges | undefined {
  if (replaces.length === 0 && moves.length === 0) {
    return undefined;
  }
  return {
    ...(replaces.length > 0 ? { replaces } : {}),
    ...(moves.length > 0 ? { moves } : {}),
  };
}

/**
 * Validates and sanitizes `plannedChanges` across every item in a variant.
 * Invalid links are dropped with warning messages rather than failing with 400.
 */
export function validatePlannedChanges(variant: LayoutVariant): ValidatePlannedChangesResult {
  const warnings: string[] = [];
  const itemsById = new Map<string, PlacedItem>();
  for (const item of variant.items) {
    itemsById.set(item.id, item);
  }

  let changed = false;

  const nextItems = variant.items.map((item) => {
    const raw = item.plannedChanges;
    if (!raw) return item;

    if (getPlacedItemOwnership(item) !== 'to_buy') {
      warnings.push(
        `Dropped plannedChanges on owned item "${item.name}" (${item.id}); only to_buy items may hold plannedChanges.`,
      );
      changed = true;
      const { plannedChanges: _dropped, ...rest } = item;
      void _dropped;
      return rest;
    }

    const validReplaces: PlannedReplace[] = [];
    const seenReplaceIds = new Set<string>();
    for (const rep of raw.replaces ?? []) {
      if (validReplaces.length >= MAX_PLANNED_CHANGES_PER_KIND) {
        warnings.push(`Truncated replaces on "${item.name}" (${item.id}) to ${MAX_PLANNED_CHANGES_PER_KIND}.`);
        changed = true;
        break;
      }
      if (rep.itemId === item.id) {
        warnings.push(`Dropped self-reference in replaces on "${item.name}" (${item.id}).`);
        changed = true;
        continue;
      }
      if (seenReplaceIds.has(rep.itemId)) {
        warnings.push(`Dropped duplicate replace reference "${rep.itemId}" on "${item.name}" (${item.id}).`);
        changed = true;
        continue;
      }
      const target = itemsById.get(rep.itemId);
      if (!target) {
        warnings.push(`Dropped unknown replace target "${rep.itemId}" on "${item.name}" (${item.id}).`);
        changed = true;
        continue;
      }
      if (getPlacedItemOwnership(target) !== 'owned') {
        warnings.push(
          `Dropped non-owned replace target "${target.name}" (${target.id}) on "${item.name}" (${item.id}).`,
        );
        changed = true;
        continue;
      }
      seenReplaceIds.add(rep.itemId);
      validReplaces.push(rep.fate ? { itemId: rep.itemId, fate: rep.fate } : { itemId: rep.itemId });
    }

    const validMoves: PlannedMove[] = [];
    const seenMoveIds = new Set<string>();
    for (const mv of raw.moves ?? []) {
      if (validMoves.length >= MAX_PLANNED_CHANGES_PER_KIND) {
        warnings.push(`Truncated moves on "${item.name}" (${item.id}) to ${MAX_PLANNED_CHANGES_PER_KIND}.`);
        changed = true;
        break;
      }
      if (mv.itemId === item.id) {
        warnings.push(`Dropped self-reference in moves on "${item.name}" (${item.id}).`);
        changed = true;
        continue;
      }
      if (seenReplaceIds.has(mv.itemId)) {
        warnings.push(
          `Dropped move reference "${mv.itemId}" on "${item.name}" (${item.id}) because it is already replaced by this item.`,
        );
        changed = true;
        continue;
      }
      if (seenMoveIds.has(mv.itemId)) {
        warnings.push(`Dropped duplicate move reference "${mv.itemId}" on "${item.name}" (${item.id}).`);
        changed = true;
        continue;
      }
      const target = itemsById.get(mv.itemId);
      if (!target) {
        warnings.push(`Dropped unknown move target "${mv.itemId}" on "${item.name}" (${item.id}).`);
        changed = true;
        continue;
      }
      if (getPlacedItemOwnership(target) !== 'owned') {
        warnings.push(
          `Dropped non-owned move target "${target.name}" (${target.id}) on "${item.name}" (${item.id}).`,
        );
        changed = true;
        continue;
      }
      seenMoveIds.add(mv.itemId);
      validMoves.push({
        itemId: mv.itemId,
        position: { x: Math.round(mv.position.x), z: Math.round(mv.position.z) },
        rotationDeg: normalizeAngleDeg(mv.rotationDeg),
        ...(mv.elevationMm !== undefined
          ? { elevationMm: Math.max(0, Math.round(mv.elevationMm)) }
          : {}),
      });
    }

    const normalized = normalizePlannedChangesObject(validReplaces, validMoves);
    if (!normalized) {
      changed = true;
      const { plannedChanges: _dropped, ...rest } = item;
      void _dropped;
      return rest;
    }

    const prevRepCount = raw.replaces?.length ?? 0;
    const prevMoveCount = raw.moves?.length ?? 0;
    if (prevRepCount !== validReplaces.length || prevMoveCount !== validMoves.length) {
      changed = true;
    }

    return {
      ...item,
      plannedChanges: normalized,
    };
  });

  if (!changed) {
    return { variant, warnings };
  }

  return {
    variant: {
      ...variant,
      items: nextItems,
    },
    warnings,
  };
}

/**
 * Removes all plannedChanges references pointing to any of the given deleted item IDs.
 */
export function removePlannedChangeReferences(
  variant: LayoutVariant,
  deletedItemIds: string | Iterable<string>,
): LayoutVariant {
  const toRemove =
    typeof deletedItemIds === 'string' ? new Set([deletedItemIds]) : new Set(deletedItemIds);
  if (toRemove.size === 0) return variant;

  let changed = false;
  const nextItems = variant.items.map((item) => {
    const pc = item.plannedChanges;
    if (!pc) return item;
    const nextReplaces = (pc.replaces ?? []).filter((r) => !toRemove.has(r.itemId));
    const nextMoves = (pc.moves ?? []).filter((m) => !toRemove.has(m.itemId));
    if (
      nextReplaces.length === (pc.replaces?.length ?? 0) &&
      nextMoves.length === (pc.moves?.length ?? 0)
    ) {
      return item;
    }
    changed = true;
    const normalized = normalizePlannedChangesObject(nextReplaces, nextMoves);
    if (!normalized) {
      const { plannedChanges: _dropped, ...rest } = item;
      void _dropped;
      return rest;
    }
    return {
      ...item,
      plannedChanges: normalized,
    };
  });

  return changed ? { ...variant, items: nextItems } : variant;
}

/**
 * Resolves the replaces and moves for a given to-buy item within a variant.
 */
export function getPlannedChangesFor(
  variant: LayoutVariant,
  toBuyItemId: string,
): ResolvedPlannedChanges {
  const source = variant.items.find((i) => i.id === toBuyItemId);
  if (!source || getPlacedItemOwnership(source) !== 'to_buy' || !source.plannedChanges) {
    return { replaces: [], moves: [] };
  }

  const byId = new Map<string, PlacedItem>();
  for (const it of variant.items) {
    byId.set(it.id, it);
  }

  const replaces: ResolvedPlannedReplace[] = [];
  const replacedIds = new Set<string>();
  for (const rep of source.plannedChanges.replaces ?? []) {
    if (rep.itemId === source.id) continue;
    const target = byId.get(rep.itemId);
    if (!target || getPlacedItemOwnership(target) !== 'owned') continue;
    replacedIds.add(target.id);
    replaces.push({
      itemId: rep.itemId,
      ...(rep.fate ? { fate: rep.fate } : {}),
      item: target,
    });
  }

  const moves: ResolvedPlannedMove[] = [];
  for (const mv of source.plannedChanges.moves ?? []) {
    if (mv.itemId === source.id || replacedIds.has(mv.itemId)) continue;
    const target = byId.get(mv.itemId);
    if (!target || getPlacedItemOwnership(target) !== 'owned') continue;
    moves.push({
      itemId: mv.itemId,
      position: { x: Math.round(mv.position.x), z: Math.round(mv.position.z) },
      rotationDeg: normalizeAngleDeg(mv.rotationDeg),
      ...(mv.elevationMm !== undefined ? { elevationMm: mv.elevationMm } : {}),
      item: target,
    });
  }

  return { replaces, moves };
}

/**
 * Pure preview helper: returns the items array as it would look after buying `toBuyItemId`.
 * - Replaced items are removed.
 * - Moved items are cloned at their planned position/rotation/elevation.
 * - The to-buy item itself is shown with `visibleOnPlan: true`.
 * Never mutates the input array or any item inside it.
 */
export function applyPlannedChangesPreview(
  items: PlacedItem[],
  toBuyItemId: string,
): PlacedItem[] {
  const source = items.find((i) => i.id === toBuyItemId);
  if (!source || getPlacedItemOwnership(source) !== 'to_buy') {
    return items.slice();
  }

  const replacedIds = new Set<string>();
  const movesById = new Map<string, PlannedMove>();

  for (const rep of source.plannedChanges?.replaces ?? []) {
    if (rep.itemId === source.id) continue;
    const target = items.find((i) => i.id === rep.itemId);
    if (target && getPlacedItemOwnership(target) === 'owned') {
      replacedIds.add(rep.itemId);
    }
  }

  for (const mv of source.plannedChanges?.moves ?? []) {
    if (mv.itemId === source.id || replacedIds.has(mv.itemId)) continue;
    const target = items.find((i) => i.id === mv.itemId);
    if (target && getPlacedItemOwnership(target) === 'owned') {
      movesById.set(mv.itemId, mv);
    }
  }

  const result: PlacedItem[] = [];
  for (const item of items) {
    if (replacedIds.has(item.id)) {
      continue;
    }
    if (item.id === source.id) {
      result.push({
        ...item,
        visibleOnPlan: true,
      });
      continue;
    }
    const mv = movesById.get(item.id);
    if (mv) {
      result.push({
        ...item,
        position: { x: Math.round(mv.position.x), z: Math.round(mv.position.z) },
        rotationDeg: normalizeAngleDeg(mv.rotationDeg),
        elevationMm:
          mv.elevationMm !== undefined ? Math.max(0, Math.round(mv.elevationMm)) : item.elevationMm,
        hostItemId: undefined,
        hostSurfaceId: undefined,
      });
      continue;
    }
    result.push(item);
  }
  return result;
}

/**
 * Commits a to-buy item's planned changes:
 * - sets the purchase's ownership to 'owned', visibleOnPlan to true, clears planGroup & plannedChanges
 * - removes all replaced owned items
 * - applies all planned moves to owned items
 * - cleans up references to any removed items on other to-buy items
 */
export function commitPlannedChanges(
  variant: LayoutVariant,
  toBuyItemId: string,
): LayoutVariant {
  const source = variant.items.find((i) => i.id === toBuyItemId);
  if (!source) return variant;

  const resolved = getPlannedChangesFor(variant, toBuyItemId);
  const replacedIds = new Set(resolved.replaces.map((r) => r.itemId));
  const movesById = new Map(resolved.moves.map((m) => [m.itemId, m]));

  const updatedItems: PlacedItem[] = [];
  for (const item of variant.items) {
    if (replacedIds.has(item.id)) {
      continue;
    }
    if (item.id === toBuyItemId) {
      const { plannedChanges: _pc, planGroup: _pg, ...rest } = item;
      void _pc;
      void _pg;
      updatedItems.push({
        ...rest,
        ownership: 'owned',
        visibleOnPlan: true,
      });
      continue;
    }
    const mv = movesById.get(item.id);
    if (mv) {
      updatedItems.push({
        ...item,
        position: { x: Math.round(mv.position.x), z: Math.round(mv.position.z) },
        rotationDeg: normalizeAngleDeg(mv.rotationDeg),
        elevationMm:
          mv.elevationMm !== undefined ? Math.max(0, Math.round(mv.elevationMm)) : item.elevationMm,
        hostItemId: undefined,
        hostSurfaceId: undefined,
      });
      continue;
    }
    updatedItems.push(item);
  }

  const nextVariant: LayoutVariant = {
    ...variant,
    items: updatedItems,
  };

  return replacedIds.size > 0 ? removePlannedChangeReferences(nextVariant, replacedIds) : nextVariant;
}

/**
 * Returns the set of owned item IDs that are replaced by at least one currently
 * visible (`visibleOnPlan !== false`) to-buy item.
 */
export function getReplacedByVisibleToBuyIds(items: PlacedItem[]): Set<string> {
  const ownedIds = new Set<string>();
  for (const item of items) {
    if (getPlacedItemOwnership(item) === 'owned') {
      ownedIds.add(item.id);
    }
  }
  const replaced = new Set<string>();
  for (const item of items) {
    if (getPlacedItemOwnership(item) !== 'to_buy') continue;
    if (item.visibleOnPlan === false) continue;
    for (const rep of item.plannedChanges?.replaces ?? []) {
      if (rep.itemId !== item.id && ownedIds.has(rep.itemId)) {
        replaced.add(rep.itemId);
      }
    }
  }
  return replaced;
}

/**
 * Pure helper: returns the items array with all currently visible (`visibleOnPlan !== false`)
 * to-buy items' planned changes applied:
 * - Replaced owned items are hidden.
 * - Moved owned items appear at their planned position/rotation/elevation (hidden at their original spot).
 * Never mutates the input array or any item inside it.
 */
export function applyVisibleToBuyPlannedChanges(items: PlacedItem[]): PlacedItem[] {
  const ownedIds = new Set<string>();
  for (const item of items) {
    if (getPlacedItemOwnership(item) === 'owned') {
      ownedIds.add(item.id);
    }
  }

  const replacedIds = new Set<string>();
  const movesById = new Map<string, PlannedMove>();

  for (const item of items) {
    if (getPlacedItemOwnership(item) !== 'to_buy') continue;
    if (item.visibleOnPlan === false) continue;
    const pc = item.plannedChanges;
    if (!pc) continue;
    for (const rep of pc.replaces ?? []) {
      if (rep.itemId !== item.id && ownedIds.has(rep.itemId)) {
        replacedIds.add(rep.itemId);
      }
    }
    for (const mv of pc.moves ?? []) {
      if (mv.itemId !== item.id && ownedIds.has(mv.itemId) && !replacedIds.has(mv.itemId)) {
        movesById.set(mv.itemId, mv);
      }
    }
  }

  if (replacedIds.size === 0 && movesById.size === 0) {
    return items;
  }

  const result: PlacedItem[] = [];
  for (const item of items) {
    if (replacedIds.has(item.id)) {
      continue;
    }
    const mv = movesById.get(item.id);
    if (mv) {
      result.push({
        ...item,
        position: { x: Math.round(mv.position.x), z: Math.round(mv.position.z) },
        rotationDeg: normalizeAngleDeg(mv.rotationDeg),
        elevationMm:
          mv.elevationMm !== undefined ? Math.max(0, Math.round(mv.elevationMm)) : item.elevationMm,
        hostItemId: undefined,
        hostSurfaceId: undefined,
      });
      continue;
    }
    result.push(item);
  }
  return result;
}

/**
 * Returns the floor items list to use for snapping, stacking, and overlap checks
 * when moving/dropping `movingItemId`.
 * - For a `to_buy` item with `plannedChanges`, uses its "after buying" layout
 *   (`applyPlannedChangesPreview`) so replaced items are ignored and moved items
 *   count at their planned position.
 * - For owned items or to-buy items without `plannedChanges`, returns the real
 *   visible floor items as-is.
 */
export function getSnapItemsForItem(
  variantItems: PlacedItem[],
  movingItemId: string,
  floorId: string,
): PlacedItem[] {
  const moving = variantItems.find((i) => i.id === movingItemId);
  if (moving && getPlacedItemOwnership(moving) === 'to_buy' && hasPlannedChanges(moving)) {
    return applyPlannedChangesPreview(variantItems, movingItemId).filter(
      (item) => item.floorId === floorId && item.visibleOnPlan !== false,
    );
  }
  return variantItems.filter((item) => item.floorId === floorId && item.visibleOnPlan !== false);
}

/**
 * Lists all to-buy items in `variant` that replace or move `ownedItemId`.
 */
export function getItemsReferencing(
  variant: LayoutVariant,
  ownedItemId: string,
): ItemReferenceInfo[] {
  const refs: ItemReferenceInfo[] = [];
  for (const item of variant.items) {
    if (item.id === ownedItemId) continue;
    if (getPlacedItemOwnership(item) !== 'to_buy') continue;
    const pc = item.plannedChanges;
    if (!pc) continue;
    const rep = (pc.replaces ?? []).find((r) => r.itemId === ownedItemId);
    if (rep) {
      refs.push({
        item,
        kind: 'replaces',
        ...(rep.fate ? { fate: rep.fate } : {}),
      });
      continue;
    }
    const mv = (pc.moves ?? []).find((m) => m.itemId === ownedItemId);
    if (mv) {
      refs.push({
        item,
        kind: 'moves',
      });
    }
  }
  return refs;
}

/**
 * Formats a concise human-readable description of a planned move delta, e.g.
 * "move 40 cm north" or "move 30 cm east, 20 cm south" or "rotate 90°".
 * Coordinate system: +x = east, -x = west, +z = south, -z = north.
 */
export function describePlannedMoveDelta(
  from: Point2DMm,
  to: Point2DMm,
  fromRotDeg: number,
  toRotDeg: number,
  unitSystem: UnitSystem,
): string {
  const dx = Math.round(to.x - from.x);
  const dz = Math.round(to.z - from.z);
  const parts: string[] = [];

  if (Math.abs(dz) >= 10) {
    parts.push(`${formatLength(Math.abs(dz), unitSystem)} ${dz < 0 ? 'north' : 'south'}`);
  }
  if (Math.abs(dx) >= 10) {
    parts.push(`${formatLength(Math.abs(dx), unitSystem)} ${dx > 0 ? 'east' : 'west'}`);
  }

  const dRot = Math.abs(normalizeAngleDeg(toRotDeg) - normalizeAngleDeg(fromRotDeg));
  const minRot = Math.min(dRot, 360 - dRot);

  if (parts.length > 0) {
    return `move ${parts.join(', ')}`;
  }
  if (minRot >= 1) {
    return `rotate ${Math.round(minRot)}°`;
  }
  return 'move (same spot)';
}
