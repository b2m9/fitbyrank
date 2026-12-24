import { declutter, type Item, type Layout, type Variant } from "../src/index.js";

interface Label extends Variant {
  readonly kind: "label";
  readonly text: string;
}
interface Dot extends Variant {
  readonly kind: "dot";
  readonly radius: number;
}
type Marker = Label | Dot;

const room: Variant = { boxes: [{ x: 0, y: 0, width: 10, height: 10 }] };
const items = [
  {
    id: "a",
    variants: [
      { ...room, kind: "label", text: "A" },
      { ...room, kind: "dot", radius: 5 },
    ],
  },
  { id: "b", required: true, variants: [{ ...room, kind: "dot", radius: 5 }] },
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
  (Variant & { readonly text: string }) | (Variant & { readonly radius: number })
> = declutter([
  {
    id: "a",
    variants: [
      { ...room, text: "A" },
      { ...room, radius: 5 },
    ],
  },
]);

export const misspelled = [
  // @ts-expect-error `requird` is not a field of Item
  { id: "a", requird: true, variants: [{ ...room, kind: "dot", radius: 5 }] },
] satisfies readonly Item<Marker>[];
