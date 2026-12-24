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

  for (const { id, variants, pinned } of inResolutionOrder(items)) {
    const previousRank = hysteresis?.previous.get(id)?.rank;
    const blockedBy: string[][] = [];
    let rank = 0;
    while (!pinned && rank < variants.length) {
      const climbs = previousRank !== undefined && rank < previousRank;
      const threshold = climbs ? gap + (hysteresis?.margin ?? 0) : gap;
      const tried = variants[rank]!;
      const blockers = placed.filter((other) => collide(tried, other.variant, threshold));
      if (blockers.length === 0) break;
      blockedBy.push(blockers.map((other) => other.id));
      rank++;
    }
    const variant = variants[rank];
    if (variant !== undefined) placed.push({ id, variant });
    layout.push([id, { variant, rank, blockedBy }]);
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
  return [...ordered.filter((item) => item.pinned), ...ordered.filter((item) => !item.pinned)];
}
