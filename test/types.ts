import { declutter, type Item, type Layout, type Rect } from "../src/index.js";

interface Label extends Rect {
  readonly kind: "label";
  readonly text: string;
}
interface Dot extends Rect {
  readonly kind: "dot";
  readonly radius: number;
}
type Marker = Label | Dot;

const rect: Rect = { x: 0, y: 0, width: 10, height: 10 };
const items = [
  {
    id: "a",
    variants: [
      { ...rect, kind: "label", text: "A" },
      { ...rect, kind: "dot", radius: 5 },
    ],
  },
  { id: "b", pinned: true, variants: [{ ...rect, kind: "dot", radius: 5 }] },
] satisfies readonly Item<Marker>[];

export function draw(): (string | number)[] {
  return [...declutter(items).values()].map(({ variant }) => {
    switch (variant?.kind) {
      case "label":
        return variant.text;
      case "dot":
        return variant.radius;
      case undefined:
        return "hidden";
    }
  });
}

// Shapes that no annotation names stay a union too.
export const inline: Layout<
  (Rect & { readonly text: string }) | (Rect & { readonly radius: number })
> = declutter([
  {
    id: "a",
    variants: [
      { ...rect, text: "A" },
      { ...rect, radius: 5 },
    ],
  },
]);

// A layout feeds the next call.
let layout: Layout<Marker> = new Map();
layout = declutter(items, { hysteresis: { previous: layout, margin: 4 } });

export const misspelled = [
  // @ts-expect-error `pined` is not a field of Item
  { id: "a", pined: true, variants: [{ ...rect, kind: "dot", radius: 5 }] },
] satisfies readonly Item<Marker>[];
