import { describe, expect, it } from 'vitest';
import {
  applyPlannedChangesPreview,
  applyVisibleToBuyPlannedChanges,
  commitPlannedChanges,
  createDefaultFloor,
  describePlannedMoveDelta,
  evaluateFloorClearances,
  getItemsReferencing,
  getPlannedChangesFor,
  getReplacedByVisibleToBuyIds,
  getSnapItemsForItem,
  removePlannedChangeReferences,
  snapPlacedItem,
  validatePlannedChanges,
  type LayoutVariant,
  type PlacedItem,
} from '../index.js';

function makeItem(overrides: Partial<PlacedItem> & { id: string; name: string }): PlacedItem {
  return {
    floorId: 'floor-0',
    catalogItemId: 'cat-test',
    category: 'storage',
    recipe: 'generic_box',
    position: { x: 1000, z: 1000 },
    elevationMm: 0,
    rotationDeg: 0,
    widthMm: 500,
    depthMm: 400,
    heightMm: 700,
    mountType: 'floor',
    primaryColor: '#E4DDD2',
    accentColor: '#C7A27C',
    currency: 'ILS',
    clearanceZones: {},
    ownership: 'owned',
    visibleOnPlan: true,
    ...overrides,
  };
}

describe('plannedChanges shared helpers', () => {
  it('validatePlannedChanges drops self, unknown, non-owned, cross-variant, and replace+move conflicts', () => {
    const klunka = makeItem({ id: 'item-bag', name: 'KLUNKA bag', ownership: 'owned' });
    const mirror = makeItem({ id: 'item-mirror', name: 'Leaning mirror', ownership: 'owned' });
    const otherToBuy = makeItem({ id: 'item-lamp', name: 'New lamp', ownership: 'to_buy' });
    const ownedWithChanges = makeItem({
      id: 'item-desk',
      name: 'Desk',
      ownership: 'owned',
      plannedChanges: { replaces: [{ itemId: 'item-bag', fate: 'sell' }] },
    });
    const hamper = makeItem({
      id: 'item-hamper',
      name: 'Twin hamper',
      ownership: 'to_buy',
      plannedChanges: {
        replaces: [
          { itemId: 'item-hamper', fate: 'store' }, // self
          { itemId: 'item-unknown', fate: 'discard' }, // unknown / other variant
          { itemId: 'item-lamp', fate: 'give_away' }, // non-owned
          { itemId: 'item-bag', fate: 'store' }, // valid
        ],
        moves: [
          { itemId: 'item-bag', position: { x: 2000, z: 2000 }, rotationDeg: 0 }, // conflict with replaces
          { itemId: 'item-lamp', position: { x: 2100, z: 2100 }, rotationDeg: 0 }, // non-owned
          { itemId: 'item-mirror', position: { x: 1000, z: 600 }, rotationDeg: 90 }, // valid
        ],
      },
    });

    const variant: LayoutVariant = {
      id: 'var-a',
      name: 'Primary',
      items: [klunka, mirror, otherToBuy, ownedWithChanges, hamper],
    };

    const { variant: sanitized, warnings } = validatePlannedChanges(variant);
    expect(warnings.length).toBeGreaterThanOrEqual(5);

    const deskAfter = sanitized.items.find((i) => i.id === 'item-desk')!;
    expect(deskAfter.plannedChanges).toBeUndefined();

    const hamperAfter = sanitized.items.find((i) => i.id === 'item-hamper')!;
    expect(hamperAfter.plannedChanges).toEqual({
      replaces: [{ itemId: 'item-bag', fate: 'store' }],
      moves: [{ itemId: 'item-mirror', position: { x: 1000, z: 600 }, rotationDeg: 90 }],
    });
  });

  it('removePlannedChangeReferences cleans up references when an item is deleted', () => {
    const klunka = makeItem({ id: 'item-bag', name: 'KLUNKA bag', ownership: 'owned' });
    const mirror = makeItem({ id: 'item-mirror', name: 'Leaning mirror', ownership: 'owned' });
    const hamper = makeItem({
      id: 'item-hamper',
      name: 'Twin hamper',
      ownership: 'to_buy',
      plannedChanges: {
        replaces: [{ itemId: 'item-bag', fate: 'store' }],
        moves: [{ itemId: 'item-mirror', position: { x: 1000, z: 600 }, rotationDeg: 0 }],
      },
    });

    const variant: LayoutVariant = { id: 'v1', name: 'A', items: [klunka, mirror, hamper] };
    const afterBag = removePlannedChangeReferences(variant, 'item-bag');
    const hamper1 = afterBag.items.find((i) => i.id === 'item-hamper')!;
    expect(hamper1.plannedChanges?.replaces).toBeUndefined();
    expect(hamper1.plannedChanges?.moves).toHaveLength(1);

    const afterMirror = removePlannedChangeReferences(afterBag, 'item-mirror');
    const hamper2 = afterMirror.items.find((i) => i.id === 'item-hamper')!;
    expect(hamper2.plannedChanges).toBeUndefined();
  });

  it('applyPlannedChangesPreview does not mutate input and previews only the target purchase', () => {
    const bag = makeItem({ id: 'item-bag', name: 'KLUNKA bag', position: { x: 500, z: 500 } });
    const mirror = makeItem({
      id: 'item-mirror',
      name: 'Leaning mirror',
      position: { x: 800, z: 1000 },
      rotationDeg: 0,
    });
    const bed = makeItem({ id: 'item-bed', name: 'Bed', position: { x: 2500, z: 2500 } });
    const hamper = makeItem({
      id: 'item-hamper',
      name: 'Twin hamper',
      ownership: 'to_buy',
      visibleOnPlan: false,
      position: { x: 500, z: 500 },
      plannedChanges: {
        replaces: [{ itemId: 'item-bag', fate: 'store' }],
        moves: [{ itemId: 'item-mirror', position: { x: 800, z: 600 }, rotationDeg: 90 }],
      },
    });

    const originalItems = [bag, mirror, bed, hamper];
    const snapshotBefore = JSON.stringify(originalItems);

    const preview = applyPlannedChangesPreview(originalItems, 'item-hamper');

    // Input was not mutated
    expect(JSON.stringify(originalItems)).toBe(snapshotBefore);

    // Replaced item hidden
    expect(preview.find((i) => i.id === 'item-bag')).toBeUndefined();
    // Moved item at planned spot
    const movedMirror = preview.find((i) => i.id === 'item-mirror')!;
    expect(movedMirror.position).toEqual({ x: 800, z: 600 });
    expect(movedMirror.rotationDeg).toBe(90);
    // To-buy item forced visible
    const previewHamper = preview.find((i) => i.id === 'item-hamper')!;
    expect(previewHamper.visibleOnPlan).toBe(true);
    // Unrelated item untouched
    expect(preview.find((i) => i.id === 'item-bed')).toEqual(bed);
  });

  it('commitPlannedChanges flips ownership, removes replaced, moves moved, clears links, and leaves unrelated untouched', () => {
    const bag = makeItem({ id: 'item-bag', name: 'KLUNKA bag' });
    const mirror = makeItem({
      id: 'item-mirror',
      name: 'Leaning mirror',
      position: { x: 800, z: 1000 },
      rotationDeg: 0,
    });
    const bed = makeItem({ id: 'item-bed', name: 'Bed', position: { x: 2500, z: 2500 } });
    const hamper = makeItem({
      id: 'item-hamper',
      name: 'Twin hamper',
      ownership: 'to_buy',
      planGroup: 'Bedroom',
      visibleOnPlan: false,
      plannedChanges: {
        replaces: [{ itemId: 'item-bag', fate: 'store' }],
        moves: [{ itemId: 'item-mirror', position: { x: 800, z: 600 }, rotationDeg: 45 }],
      },
    });
    const otherPurchase = makeItem({
      id: 'item-other',
      name: 'Alt hamper',
      ownership: 'to_buy',
      plannedChanges: {
        replaces: [{ itemId: 'item-bag', fate: 'discard' }],
      },
    });

    const variant: LayoutVariant = {
      id: 'v1',
      name: 'Primary',
      items: [bag, mirror, bed, hamper, otherPurchase],
    };

    const committed = commitPlannedChanges(variant, 'item-hamper');

    expect(committed.items.find((i) => i.id === 'item-bag')).toBeUndefined();

    const committedMirror = committed.items.find((i) => i.id === 'item-mirror')!;
    expect(committedMirror.position).toEqual({ x: 800, z: 600 });
    expect(committedMirror.rotationDeg).toBe(45);

    const committedHamper = committed.items.find((i) => i.id === 'item-hamper')!;
    expect(committedHamper.ownership).toBe('owned');
    expect(committedHamper.visibleOnPlan).toBe(true);
    expect(committedHamper.planGroup).toBeUndefined();
    expect(committedHamper.plannedChanges).toBeUndefined();

    // Unrelated item untouched
    expect(committed.items.find((i) => i.id === 'item-bed')).toEqual(bed);

    // Other purchase's dangling reference to removed bag is cleaned up
    const otherAfter = committed.items.find((i) => i.id === 'item-other')!;
    expect(otherAfter.plannedChanges).toBeUndefined();
  });

  it('two purchases referencing the same owned item give independent previews and appear in getItemsReferencing', () => {
    const mirror = makeItem({ id: 'item-mirror', name: 'Mirror', position: { x: 1000, z: 1000 } });
    const buyA = makeItem({
      id: 'buy-a',
      name: 'Hamper A',
      ownership: 'to_buy',
      plannedChanges: {
        moves: [{ itemId: 'item-mirror', position: { x: 1000, z: 600 }, rotationDeg: 0 }],
      },
    });
    const buyB = makeItem({
      id: 'buy-b',
      name: 'Dresser B',
      ownership: 'to_buy',
      plannedChanges: {
        replaces: [{ itemId: 'item-mirror', fate: 'sell' }],
      },
    });

    const variant: LayoutVariant = { id: 'v1', name: 'Primary', items: [mirror, buyA, buyB] };

    const refs = getItemsReferencing(variant, 'item-mirror');
    expect(refs.map((r) => `${r.item.id}:${r.kind}`)).toEqual(['buy-a:moves', 'buy-b:replaces']);

    const previewA = applyPlannedChangesPreview(variant.items, 'buy-a');
    expect(previewA.find((i) => i.id === 'item-mirror')?.position).toEqual({ x: 1000, z: 600 });

    const previewB = applyPlannedChangesPreview(variant.items, 'buy-b');
    expect(previewB.find((i) => i.id === 'item-mirror')).toBeUndefined();

    const resolvedA = getPlannedChangesFor(variant, 'buy-a');
    expect(resolvedA.moves).toHaveLength(1);
    expect(resolvedA.moves[0]?.item.name).toBe('Mirror');
  });

  it('describePlannedMoveDelta formats cardinal directions cleanly', () => {
    expect(
      describePlannedMoveDelta({ x: 1000, z: 1000 }, { x: 1000, z: 600 }, 0, 0, 'cm'),
    ).toBe('move 40 cm north');
    expect(
      describePlannedMoveDelta({ x: 1000, z: 1000 }, { x: 1250, z: 1000 }, 0, 0, 'cm'),
    ).toBe('move 25 cm east');
  });

  it('getReplacedByVisibleToBuyIds hides replaced owned items only when the to-buy item is visible', () => {
    const bag = makeItem({ id: 'item-bag', name: 'KLUNKA bag', ownership: 'owned' });
    const hamperVisible = makeItem({
      id: 'item-hamper',
      name: 'Twin hamper',
      ownership: 'to_buy',
      visibleOnPlan: true,
      plannedChanges: { replaces: [{ itemId: 'item-bag', fate: 'store' }] },
    });
    expect(getReplacedByVisibleToBuyIds([bag, hamperVisible]).has('item-bag')).toBe(true);

    const hamperHidden = { ...hamperVisible, visibleOnPlan: false };
    expect(getReplacedByVisibleToBuyIds([bag, hamperHidden]).has('item-bag')).toBe(false);
  });

  it('applyVisibleToBuyPlannedChanges hides replaced items and shifts moved items when to-buy is visible', () => {
    const bag = makeItem({ id: 'item-bag', name: 'KLUNKA bag', ownership: 'owned' });
    const mirror = makeItem({
      id: 'item-mirror',
      name: 'Leaning mirror',
      ownership: 'owned',
      position: { x: 800, z: 1000 },
    });
    const hamperVisible = makeItem({
      id: 'item-hamper',
      name: 'Twin hamper',
      ownership: 'to_buy',
      visibleOnPlan: true,
      plannedChanges: {
        replaces: [{ itemId: 'item-bag', fate: 'store' }],
        moves: [{ itemId: 'item-mirror', position: { x: 800, z: 600 }, rotationDeg: 90 }],
      },
    });

    const shown = applyVisibleToBuyPlannedChanges([bag, mirror, hamperVisible]);
    expect(shown.find((i) => i.id === 'item-bag')).toBeUndefined();
    expect(shown.find((i) => i.id === 'item-mirror')?.position).toEqual({ x: 800, z: 600 });
    expect(shown.find((i) => i.id === 'item-mirror')?.rotationDeg).toBe(90);

    const hidden = applyVisibleToBuyPlannedChanges([
      bag,
      mirror,
      { ...hamperVisible, visibleOnPlan: false },
    ]);
    expect(hidden.find((i) => i.id === 'item-bag')).toBeDefined();
    expect(hidden.find((i) => i.id === 'item-mirror')?.position).toEqual({ x: 800, z: 1000 });
  });

  it('to-buy item replacing a 600 mm tall owned item lands on floor (height 0) with no stack option and no overlap warning', () => {
    const floor = createDefaultFloor('floor-0', 0, 'Ground');
    const ownedBox = makeItem({
      id: 'item-owned-600',
      name: 'Owned 600mm hamper',
      category: 'storage',
      ownership: 'owned',
      position: { x: 2000, z: 2000 },
      widthMm: 600,
      depthMm: 450,
      heightMm: 600,
    });
    const toBuyWithReplace = makeItem({
      id: 'item-new-hamper',
      name: 'New hamper',
      category: 'storage',
      ownership: 'to_buy',
      position: { x: 2000, z: 2000 },
      widthMm: 500,
      depthMm: 400,
      heightMm: 650,
      plannedChanges: {
        replaces: [{ itemId: 'item-owned-600', fate: 'store' }],
      },
    });

    // With plannedChanges: uses after-buying list -> lands at height 0, no stack option, no overlap
    const afterBuyingItems = getSnapItemsForItem([ownedBox, toBuyWithReplace], toBuyWithReplace.id, 'floor-0');
    const snapWith = snapPlacedItem(
      {
        id: toBuyWithReplace.id,
        position: { x: 2000, z: 2000 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: toBuyWithReplace.widthMm,
        depthMm: toBuyWithReplace.depthMm,
        heightMm: toBuyWithReplace.heightMm,
        mountType: 'floor',
      },
      floor.walls,
      afterBuyingItems,
      { gridStepMm: 50 },
    );
    expect(snapWith.elevationMm).toBe(0);
    expect(snapWith.stackOptions).toBeUndefined();
    expect(evaluateFloorClearances(floor, afterBuyingItems)).toHaveLength(0);

    // Same item WITHOUT plannedChanges stacks on the 600mm owned box as today
    const toBuyPlain: PlacedItem = { ...toBuyWithReplace, plannedChanges: undefined };
    const plainItems = getSnapItemsForItem([ownedBox, toBuyPlain], toBuyPlain.id, 'floor-0');
    const snapWithout = snapPlacedItem(
      {
        id: toBuyPlain.id,
        position: { x: 2000, z: 2000 },
        elevationMm: 0,
        rotationDeg: 0,
        widthMm: toBuyPlain.widthMm,
        depthMm: toBuyPlain.depthMm,
        heightMm: toBuyPlain.heightMm,
        mountType: 'floor',
      },
      floor.walls,
      plainItems,
      { gridStepMm: 50 },
    );
    expect(snapWithout.snappedTo).toBe('stack');
    expect(snapWithout.elevationMm).toBe(600);
  });
});
