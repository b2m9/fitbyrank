import type { DeclutterOptions, Item, Rect, Selection, Variant } from "../src/index.js";

/**
 * The README's rules as plainly as they can be written: a linear reference
 * model that shares no code with the library. Correct by reading, and slow.
 */
export function model<V extends Variant>(
  items: readonly Item<V>[],
  { gap = 0, hysteresis }: DeclutterOptions = {},
): [id: string, selection: Selection<V>][] {
  const layout: [string, Selection<V>][] = [];
  const placed: { id: string; variant: Variant }[] = [];
  const collidingWith = (variant: Variant, threshold: number) =>
    placed.filter((other) => collide(variant, other.variant, threshold)).map(({ id }) => id);

  for (const { id, variants, required } of inResolutionOrder(items)) {
    const previousRank = hysteresis?.previous.get(id)?.rank ?? 0;
    const rejected: { blockers: string[]; withinMargin: string[] }[] = [];
    let overlaps: string[] = [];
    let rank = 0;
    for (; rank < variants.length; rank++) {
      const blockers = collidingWith(variants[rank]!, gap);
      const climbs = !required && rank < previousRank;
      const near = climbs ? collidingWith(variants[rank]!, gap + (hysteresis?.margin ?? 0)) : [];
      const withinMargin = near.filter((other) => !blockers.includes(other));
      if (blockers.length === 0 && withinMargin.length === 0) break;
      if (required && rank === variants.length - 1) {
        overlaps = blockers;
        break;
      }
      rejected.push({ blockers, withinMargin });
    }
    const variant = variants[rank];
    if (variant !== undefined) placed.push({ id, variant });
    layout.push([id, { variant, rank, rejected, overlaps }]);
  }
  return layout;
}

/** Two variants collide when any box of one collides with any box of the other. */
export function collide(a: Variant, b: Variant, gap: number): boolean {
  return a.boxes.some((boxA) => b.boxes.some((boxB) => boxesCollide(boxA, boxB, gap)));
}

/** The README's collision rule, verbatim. */
function boxesCollide(a: Rect, b: Rect, gap: number): boolean {
  return (
    a.x < b.x + b.width + gap &&
    b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap &&
    b.y < a.y + a.height + gap
  );
}

/** One stable sort per rule, the least significant first. */
function inResolutionOrder<I extends Item>(items: readonly I[]): I[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  // Without a comparator, sort() orders strings by UTF-16 code unit.
  const ordered = [...byId.keys()].sort().map((id) => byId.get(id)!);
  ordered.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  return [...ordered.filter((item) => item.required), ...ordered.filter((item) => !item.required)];
}
