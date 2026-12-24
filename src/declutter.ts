import { Occupancy } from "./occupancy.js";
import type { DeclutterOptions, Item, Layout, Rejection, Selection } from "./types.js";
import { validate } from "./validate.js";

/**
 * Gives every item the first of its variants that no item before it blocks, and
 * a required item its last when there is none.
 *
 * Items are resolved required first, then by descending priority, then by
 * ascending id; the order of the array is never consulted. Two variants
 * collide when any box `a` of one and any box `b` of the other do, which is
 * when `a.x < b.x + b.width + gap` holds, as well as the same with `a` and `b`
 * swapped, and both for `y` and `height`. While every number and sum in it is
 * a safe integer, that means closer than `gap` on both axes. An item with no
 * variant left is hidden, which is the rank after its last, unless it is
 * required. Nothing is mutated or held between calls.
 *
 * @throws RangeError for a duplicate id, a non-finite priority, coordinate,
 * size, gap or margin, a negative size, gap or margin, a variant with no
 * boxes, and a required item with no variants. The whole input is checked before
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
    // No rank is above 0, so an item without a previous rank never needs the margin. Neither
    // does a required one: holding it back could force it, or one after it, to collide.
    const previousRank = item.required ? 0 : (hysteresis?.previous.get(item.id)?.rank ?? 0);
    const rejected: Rejection[] = [];
    for (const [rank, { boxes }] of item.variants.entries()) {
      const rejection = occupancy.check(boxes, gap, rank < previousRank ? upgradeGap : gap);
      if (rejection.blockers.length === 0 && rejection.withinMargin.length === 0) break;
      rejected.push(rejection);
    }

    // Out of variants, a required item takes its last one, which collides with what blocked it.
    const forced =
      item.required && rejected.length === item.variants.length ? rejected.pop() : undefined;
    const overlaps = forced?.blockers ?? [];

    const rank = rejected.length;
    const variant = item.variants[rank];
    if (variant) occupancy.add(item.id, variant.boxes);
    layout.set(item.id, { variant, rank, rejected, overlaps });
  }
  return layout;
}

function byPrecedence(a: Item, b: Item): number {
  return (
    Number(b.required ?? false) - Number(a.required ?? false) ||
    (b.priority ?? 0) - (a.priority ?? 0) ||
    // Code units, not localeCompare, whose answer depends on the machine.
    Number(a.id > b.id) - Number(a.id < b.id)
  );
}
