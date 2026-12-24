# @b2m9/fitbyrank

Strict ranked decluttering: **every item gets its best variant that fits, and every rejected variant names what blocked it.**

![A town map with 300 places, shown as names, icons and dots without overlaps. Beside it, a panel sets zoom, gap and margin and explains why one place is hidden.](docs/demo.png)

`pnpm vp run demo` opens this map locally. Shuffle the list, wobble every place, cull before solving or pin a place, and see how many ranks change. For a shuffle, the panel also counts the changes when places are served in list order instead, after any pinned ones. Pick any place to see which of its forms was chosen, and what blocked the ones before it.

A label in a crowded view rarely has to choose between shown and hidden. It can fall back to an icon, then to a dot, and only then disappear. `fitbyrank` takes items with a priority and a ranked list of variants, and picks one rank for each:

```ts
import { declutter, type Item, type Layout, type Variant } from "@b2m9/fitbyrank";

type Marker = Variant & { readonly x: number; readonly y: number } & (
    | { readonly kind: "label"; readonly text: string }
    | { readonly kind: "icon" | "dot" }
  );

const forms = (text: string, x: number, y: number): Marker[] => {
  const icon = { x, y, width: 16, height: 16 };
  const caption = { x: x - 32, y: y + 20, width: 80, height: 16 };
  const dot = { x: x + 5, y: y + 5, width: 6, height: 6 };
  return [
    { kind: "label", text, x, y, boxes: [icon, caption] },
    { kind: "icon", x, y, boxes: [icon] },
    { kind: "dot", x: dot.x, y: dot.y, boxes: [dot] },
  ];
};

const items = [
  { id: "harbour", priority: 3, variants: forms("Harbour", 40, 0) },
  { id: "station", priority: 2, variants: forms("Station", 10, 0) },
  { id: "kiosk", priority: 1, variants: forms("Kiosk", 26, 0) },
  { id: "bench", variants: forms("Bench", 19, 0) },
] satisfies readonly Item<Marker>[];

const layout = declutter(items, { gap: 2 });

for (const { variant } of layout.values()) {
  switch (variant?.kind) {
    case "label":
      drawLabel(variant.text, variant.x, variant.y); // Harbour
      break;
    case "icon":
      drawIcon(variant.x, variant.y); // the station
      break;
    case "dot":
      drawDot(variant.x, variant.y); // the kiosk
      break;
    case undefined: // the bench is hidden
  }
}
```

A variant is one or more rectangles, its `boxes`, plus whatever you need to draw it, and you get your own object back. Ranks may change an item's content, size or position: the same label to the left of its anchor is a rank like any other. `satisfies` catches a misspelled field, which the generic call alone would let through.

It is a pure function with no dependencies. It doesn't measure, draw or generate positions; you bring rectangles in one coordinate space and draw what comes back. The package is not on npm.

## How a decision is made

Items are resolved one at a time, in this order: pinned items first, then higher `priority` (default 0), then ascending `id` by UTF-16 code unit. The order of the array is never consulted.

Each item gets the first of its variants that collides with nothing placed before it. If none is left, the item is hidden.

A variant takes the room of its `boxes`, one rectangle or several, so an icon with a caption below it leaves the space beside the icon free. Boxes of one variant may overlap each other. Two variants collide when any box of one collides with any box of the other, and two boxes collide when

```ts
a.x < b.x + b.width + gap &&
  b.x < a.x + a.width + gap &&
  a.y < b.y + b.height + gap &&
  b.y < a.y + a.height + gap;
```

evaluated in JavaScript numbers exactly as written. The comparisons decide, not the distances they stand for: where a sum rounds, a pair on or near a threshold can go either way.

In **exact arithmetic**, which here means that every coordinate, size, threshold and sum along the way is a [safe integer](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/isSafeInteger), the rule does read as distances. Two boxes then collide when they are closer than `gap` on both axes, so touching ones fit at the default gap of 0. A box with no size collides when it lies strictly inside another.

An item with `pinned: true` always gets its first variant, whatever it overlaps. Pinned items may overlap each other, and they block everything else, so a pinned item also serves as an obstacle: a legend, a toolbar, a selected marker.

Selection is greedy. Priority wins predictably, at a price: one large item can hide several small ones, so a packing algorithm may show more.

Invalid input throws a `RangeError` that names the option or item at fault, and the rank and the box if it is one of the item's boxes: a duplicate id, a priority, coordinate, size, gap or margin that is not finite, a negative size, gap or margin, a variant with no boxes, or a pinned item with no variants. Everything is checked before anything is selected, so whether a call throws never depends on the layout.

## Reading a decision

`declutter` returns a `Map` from id to selection, iterating in resolution order. A selection holds:

- `variant`: your object, or `undefined` when the item is hidden;
- `rank`: its index in `variants`, where `variants.length` means hidden;
- `blockedBy`: for each rejected rank, the ids of all the placed items it collided with, each once, in resolution order.

```ts
layout.get("bench");
// {
//   variant: undefined,
//   rank: 3,
//   blockedBy: [
//     ["harbour", "station", "kiosk"], // the label
//     ["station", "kiosk"], // the icon
//     ["station", "kiosk"], // the dot
//   ],
// }
```

The demo draws the same record. This place is hidden, and the selected form is the dashed rectangle. The shaded halo is as wide as the threshold that applied to it, and the outlined places are its blockers:

![A dashed rectangle with a shaded halo around it on the map. The halo reaches into four outlined places, and the panel lists the same four as blockers.](docs/explain.png)

## Keeping it stable

**Solve once per zoom, over the whole set.** Lay the items out in zoomed but unpanned coordinates, call `declutter` when the zoom or the items change, and translate the drawing while panning. Don't cull to the viewport first: every frame would then select from a different set, and labels would pop as others enter and leave. Cull when you draw.

**Give moving items a margin.** When boxes shift by a pixel between calls, an item that only just fits can change rank each time. Pass the last layout back to make it earn its way up:

```ts
let layout: Layout<Marker> = new Map();

function frame(items: readonly Item<Marker>[]) {
  layout = declutter(items, { gap: 4, hysteresis: { previous: layout, margin: 6 } });
}
```

A variant ranked above the item's previous rank now has to clear `gap + margin`, which means not colliding by the rule above with that sum as the gap. Holding a rank, or dropping to a lower one, still needs only `gap`. An item without a previous rank is unaffected.

The price is history. A layout that builds on an earlier one can differ from a fresh one over the same items, and a blocked item may stay down next to visible free space until it clears `gap + margin`. `previous` is only a hint, so any numbers in it give a valid layout, but start again from an empty map when ranks change meaning, as with a different variant list.

## Guarantees

Each of these is tested as a property over generated scenes, next to a comparison with a [reference model](test/model.ts) that follows the rules above without a spatial index.

- **Permutation.** Any order of the same items gives the same layout, iteration order included.
- **Separation.** No two placed variants collide at `gap`, unless both items are pinned.
- **First fit.** `rank` equals `blockedBy.length`, and every list in `blockedBy` is complete and not empty.
- **Locality.** An item's selection depends only on the items resolved before it. Adding or removing later ones changes nothing for it.
- **Fixed point.** Passing a layout back as `previous` over the same items and options keeps every rank. The lists in `blockedBy` may grow, since the margin applies to them.
- **No return.** Take consecutive calls that each receive the last layout, with the same items, priorities, pins, variant lists, `gap` and `margin`, where only the boxes change. While the items before an item keep their ranks, that item never re-enters a rank it left, provided no pair of one of its variants and a variant placed before it both collides at `gap` in one of the calls and clears `gap + margin` in another.

Two more are about distances, so they are guaranteed only in [exact arithmetic](#how-a-decision-is-made):

- **Translation.** Moving every box by the same offset changes no rank.
- **No return, by distance.** The condition above holds when the separation of each such pair varies by at most `margin` over all the calls. The separation of two boxes is the larger of their two per-axis distances, negative when they overlap; that of two variants is the smallest between a box of one and a box of the other. If every variant keeps the same boxes at the same sizes, and each box stays within `w` of a fixed position on each axis, a margin of `4 * w` is enough.

Not guaranteed: removing a high-priority item can make a lower one worse. The space it frees may go to an item in between, whose better variant then blocks the lower one.

## Cost

| Items, three variants each          | `declutter` | Reference model |
| ----------------------------------- | ----------- | --------------- |
| 300 dispersed                       | 0.5 ms      | 1.0 ms          |
| 1,000 dispersed                     | 1.1 ms      | 13.2 ms         |
| 3,000 dispersed                     | 3.2 ms      | 130.8 ms        |
| 10,000 dispersed                    | 15.9 ms     | 1891.8 ms       |
| 3,000 on one anchor                 | 2.1 ms      | 0.8 ms          |
| 3,000 dispersed, label in two boxes | 4.2 ms      | 184.7 ms        |

Median time per call, Node v24.24.0, Apple M5 Pro, 2026-12-24.

Each scene gives every item a label, an icon and a dot. The dispersed ones keep the density constant, and in the last scene the label is an icon with a caption below it. The reference model is written to be read, not to be fast: it has no index and compares every rank it tries with every variant placed before it. The grid pays off when items are spread out and costs a little when they all share one spot. Run `vp run bench` for your own machine.

## When to use something else

- **You draw with MapLibre GL.** Its symbol layers already do collision, with [`text-variable-anchor`](https://maplibre.org/maplibre-style-spec/layers/#text-variable-anchor) to try other positions and `text-optional` to drop the text and keep the icon.
- **You want positions found for you, leader lines, or an optimised layout.** [`@ateliercartographie/label-placer`](https://www.npmjs.com/package/@ateliercartographie/label-placer) is a placement engine: it generates positions and leader lines, takes obstacles, alternative label sizes, priorities, pinned and required labels and earlier results, carries a layout from one zoom to the next, and says which labels hid another. It may move or hide a label it has already placed to make room for another, and ties fall back to list order. Here you bring the positions, and nothing placed ever moves for a later item.
- **Nearby items should merge into one.** Use a clusterer such as [`supercluster`](https://github.com/mapbox/supercluster). Here an item keeps its identity or is hidden.

Rotated shapes are out of scope too: every box is an axis-aligned rectangle.

## Development

Node 22.18+, 24.11+ or 26+, and pnpm. After `pnpm install`:

```sh
pnpm vp test run   # while iterating
pnpm vp run check  # format, lint, types, tests, build, package and demo checks
```

## License

MIT © 2026 Bob Massarczyk
