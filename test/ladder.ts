import { declutter, type Item } from "../src/index.js";

/** The rank of every item at each step. `steps` holds the same items at every zoom, closest first. */
export function ladder(steps: readonly (readonly Item[])[], gap: number) {
  let closer: ReadonlyMap<string, number> = new Map();
  return steps.map((items) => {
    const first = (id: string) => closer.get(id) ?? 0;
    const remaining = items.map(({ id, priority = 0, required = false, variants }) => ({
      id,
      priority,
      required,
      variants: variants.slice(first(id)),
    }));
    const layout = declutter(remaining, { gap });
    closer = new Map([...layout].map(([id, { rank }]) => [id, first(id) + rank]));
    return closer;
  });
}
