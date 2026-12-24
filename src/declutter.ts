import { Occupancy } from "./occupancy.js";
import type { DeclutterOptions, Item, Layout, Selection } from "./types.js";
import { validate } from "./validate.js";

/**
 * Gives every item the first of its variants that no item before it blocks.
 *
 * Items are resolved pinned first, then by descending priority, then by
 * ascending id; the order of the array is never consulted. Two variants
 * collide when any box `a` of one and any box `b` of the other do, which is
 * when `a.x < b.x + b.width + gap` holds, as well as the same with `a` and `b`
 * swapped, and both for `y` and `height`. While every number and sum in it is
 * a safe integer, that means closer than `gap` on both axes. An item with no
 * variant left is hidden, which is the rank after its last. Nothing is mutated
 * or held between calls.
 *
 * @throws RangeError for a duplicate id, a non-finite priority, coordinate,
 * size, gap or margin, a negative size, gap or margin, a variant with no
 * boxes, and a pinned item with no variants. The whole input is checked before
 * anything is selected.
 */
export function declutter<const I extends Item>(
  items: readonly I[],
  options: DeclutterOptions = {},
): Layout<I["variants"][number]> {
  const { gap = 0, hysteresis } = options;
  const margin = hysteresis ? hysteresis.margin : 0;
  validate(items, gap, margin);

  const upgradeGap = gap + margin;
  const occupancy = new Occupancy(
    items.flatMap((item) => item.variants.flatMap((variant) => variant.boxes)),
    upgradeGap,
  );
  const layout = new Map<string, Selection<I["variants"][number]>>();

  for (const item of [...items].sort(byPrecedence)) {
    // No rank is above 0, so an item without a previous rank never needs the margin.
    const previousRank = hysteresis?.previous.get(item.id)?.rank ?? 0;
    const blockedBy: string[][] = [];
    if (!item.pinned) {
      for (const [rank, variant] of item.variants.entries()) {
        const blockers = occupancy.blockers(variant.boxes, rank < previousRank ? upgradeGap : gap);
        if (blockers.length === 0) break;
        blockedBy.push(blockers);
      }
    }

    const rank = blockedBy.length;
    const variant = item.variants[rank];
    if (variant) occupancy.add(item.id, variant.boxes);
    layout.set(item.id, { variant, rank, blockedBy });
  }
  return layout;
}

function byPrecedence(a: Item, b: Item): number {
  return (
    Number(b.pinned ?? false) - Number(a.pinned ?? false) ||
    (b.priority ?? 0) - (a.priority ?? 0) ||
    // Code units, not localeCompare, whose answer depends on the machine.
    Number(a.id > b.id) - Number(a.id < b.id)
  );
}
