# @b2m9/fitbyrank

Strict ranked decluttering: **every item gets its best variant that fits, required ones are never hidden, and every rejected variant names what stood in its way.**

![A town map with 300 places, shown as names, icons and dots without overlaps. Beside it, a panel sets zoom, gap and margin and explains why one place is hidden.](docs/demo.png)

`pnpm vp run demo` opens this map locally. Shuffle the list, wobble every place, zoom in, cull before solving or require a place, and see how many ranks change. For a shuffle, the panel also counts the changes when places are served in list order instead, after any required ones. Pick any place to see which of its forms was chosen, and what blocked the ones before it.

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

Items are resolved one at a time, in this order: required items first, then higher `priority` (default 0), then ascending `id` by UTF-16 code unit. The order of the array is never consulted.

Each item gets the first of its variants that collides with nothing placed before it. If none is left, the item is hidden, unless it is required.

A variant takes the room of its `boxes`, one rectangle or several, so an icon with a caption below it leaves the space beside the icon free. Boxes of one variant may overlap each other. Two variants collide when any box of one collides with any box of the other, and two boxes collide when

```ts
a.x < b.x + b.width + gap &&
  b.x < a.x + a.width + gap &&
  a.y < b.y + b.height + gap &&
  b.y < a.y + a.height + gap;
```

evaluated in JavaScript numbers exactly as written. The comparisons decide, not the distances they stand for: where a sum rounds, a pair on or near a threshold can go either way.

In **exact arithmetic**, which here means that every coordinate, size, threshold and sum along the way is a [safe integer](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/isSafeInteger), the rule does read as distances. Two boxes then collide when they are closer than `gap` on both axes, so touching ones fit at the default gap of 0. A box with no size collides when it lies strictly inside another.

An item with `required: true` is never hidden. Like any other it takes its first variant that fits, but when none does, it takes its last one, whatever that collides with. Required items are resolved before all others, so they collide only with each other. With a single variant, a required item is an obstacle that everything not required avoids: a legend or a toolbar. With several, it is a selected marker that shrinks before it overlaps and never disappears.

Selection is greedy. Priority wins predictably, at a price: one large item can hide several small ones, so a packing algorithm may show more.

Invalid input throws a `RangeError` that names the option or item at fault, and the rank and the box if it is one of the item's boxes: a duplicate id, a priority, coordinate, size, gap or margin that is not finite, a negative size, gap or margin, a variant with no boxes, or a required item with no variants. Everything is checked before anything is selected, so whether a call throws never depends on the layout.

## Reading a decision

`declutter` returns a `Map` from id to selection, iterating in resolution order. A selection holds:

- `variant`: your object, or `undefined` when the item is hidden;
- `rank`: its index in `variants`, where `variants.length` means hidden;
- `rejected`: one entry for each rank before the chosen one, in order. `blockers` are the ids of all items placed before it that it collided with at `gap`. `withinMargin` are those it cleared at `gap` but not at `gap + margin`, and is always empty for a rank that did not need the [margin](#keeping-it-stable). Empty `blockers` mean that only the margin held that rank back;
- `overlaps`: the ids of all items placed before it that the chosen variant collides with at `gap`. Only a required item that fits nowhere has any, so two items that collide are named once, by the later one.

Every list names an id once, in resolution order.

```ts
layout.get("bench");
// {
//   variant: undefined,
//   rank: 3,
//   rejected: [
//     { blockers: ["harbour", "station", "kiosk"], withinMargin: [] }, // the label
//     { blockers: ["station", "kiosk"], withinMargin: [] }, // the icon
//     { blockers: ["station", "kiosk"], withinMargin: [] }, // the dot
//   ],
//   overlaps: [],
// }
```

The demo draws the same record. This place is hidden, and the selected form is the dashed rectangle. The outlined places are the ones that rejected it, and the shaded halo is as wide as the gap, or the gap and the margin where the margin was what some of them were within:

![A dashed rectangle with a shaded halo around it on the map. The halo reaches into four outlined places. The panel names three of them as closer than the gap and the fourth as only within the margin.](docs/explain.png)

## Keeping it stable

**Solve once per zoom, over the whole set.** Lay the items out in zoomed but unpanned coordinates, call `declutter` when the zoom or the items change, and translate the drawing while panning. Don't cull to the viewport first: every frame would then select from a different set, and labels would pop as others enter and leave. Cull when you draw.

**Give moving items a margin.** When boxes shift by a pixel between calls, an item that only just fits can change rank each time. Pass the last layout back to make it earn its way up:

```ts
let layout: Layout<Marker> = new Map();

function frame(items: readonly Item<Marker>[]) {
  layout = declutter(items, { gap: 4, hysteresis: { previous: layout, margin: 6 } });
}
```

A variant ranked above the item's previous rank (`rank < previous.get(id).rank`) now has to clear `gap + margin`, which means not colliding by the rule above with that sum as the gap. Holding a rank, or dropping to a lower one, still needs only `gap`. Only an item that is not required and has a previous rank ever needs the margin.

Required items ignore the margin, because holding one back could force it, or one after it, into a collision that a better variant avoids. The price is that one with several variants can change rank whenever things move, and the items after it with it. Give it a single variant if it has to keep still.

The price is history. A layout that builds on an earlier one can differ from a fresh one over the same items, and a blocked item may stay down next to visible free space until it clears `gap + margin`. `previous` is only a hint, so any numbers in it give a valid layout, but start again from an empty map when ranks change meaning, as with a different variant list.

### Zooming in without losing a form

Every zoom is a layout of its own, so even a small step in can demote an item, for instance because a neighbour's larger form fits now and takes the room. The demo counts every demotion while you zoom in. If that must not happen, solve a list of zooms from the closest to the farthest, and offer each item only the variants from the rank it had one step closer:

```ts
import { declutter, type Item } from "@b2m9/fitbyrank";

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
```

While the items, their variant lists, priorities and required flags are the same at every step, zooming in from step to step never gives an item a worse form, wherever its boxes are. The price is paid farther out: no item gets a better form there than it has closer in, even one that would fit. So more items can be hidden than if that zoom were solved alone, and a required one can collide where a better variant would have fit. The ranks count from an item's first variant. Solve the whole ladder again when an item changes, and don't add `hysteresis` to it: inside a step, ranks count from the first variant offered.

Between two steps, lay the items out at the current zoom and draw each in the rank it has at the farther step. The farthest step is then the farthest zoom you can draw. With an anchor being the point on the map that a box follows, nothing new collides in [exact arithmetic](#how-a-decision-is-made) as long as

- the offset between any two anchors, in x and in y, is the one at the farther step times a factor of at least 1, the same for all of them, and `gap` stays the same;
- every box keeps its size and its place relative to its anchor;
- any two boxes of different items, laid around the same anchor, are at most `gap` apart on each axis, as boxes that contain their anchor always are.

A box that stops short of its anchor, like the caption in the first example, can break the last one. Extend it to the anchor, or make every zoom you draw a step. Elsewhere, rounding errors can still tip a pair that sits on a threshold, and anchors rounded to whole pixels can bring two boxes a pixel closer. So solve with unrounded anchors and round only when you draw, which can cost the drawing a pixel of the gap.

Both promises are [tested as properties](test/ladder.test.ts) too.

## Guarantees

Each of these is tested as a property over generated scenes, next to a comparison with a [reference model](test/model.ts) that follows the rules above without a spatial index.

- **Permutation.** Any order of the same items gives the same layout, iteration order included.
- **Separation.** Two placed variants collide at `gap` only when both items are required, and then the later one names the earlier in `overlaps`.
- **First fit.** `rank` equals `rejected.length`, every rejection names at least one item, and its lists are complete.
- **Presence.** A required item is never hidden, and `previous` never changes its selection.
- **Locality.** An item's selection depends only on the items resolved before it. Adding or removing later ones changes nothing for it.
- **Fixed point.** Passing a layout back as `previous` over the same items and options changes nothing, except that an empty `withinMargin` list may fill.
- **No return.** Take consecutive calls that each receive the last layout, with the same items, priorities, required flags, variant lists, `gap` and `margin`, where only the boxes change. While the items before an item keep their ranks, that item, if it is not required, never re-enters a rank it left, provided no pair of one of its variants and a variant placed before it both collides at `gap` in one of the calls and clears `gap + margin` in another.

Two more are about distances, so they are guaranteed only in [exact arithmetic](#how-a-decision-is-made):

- **Translation.** Moving every box by the same offset changes no rank.
- **No return, by distance.** The condition above holds when the separation of each such pair varies by at most `margin` over all the calls. The separation of two boxes is the larger of their two per-axis distances, negative when they overlap; that of two variants is the smallest between a box of one and a box of the other. If every variant keeps the same boxes at the same sizes, and each box stays within `w` of a fixed position on each axis, a margin of `4 * w` is enough.

Not guaranteed: removing a high-priority item can make a lower one worse. The space it frees may go to an item in between, whose better variant then blocks the lower one.

## Cost

| Items, three variants each          | `declutter` | Reference model |
| ----------------------------------- | ----------- | --------------- |
| 300 dispersed                       | 0.5 ms      | 0.9 ms          |
| 1,000 dispersed                     | 1.1 ms      | 6.5 ms          |
| 3,000 dispersed                     | 3.4 ms      | 65.5 ms         |
| 10,000 dispersed                    | 16.2 ms     | 948.0 ms        |
| 3,000 on one anchor                 | 2.4 ms      | 1.0 ms          |
| 3,000 dispersed, label in two boxes | 4.4 ms      | 185.4 ms        |
| 3,000 moving, with a margin         | 4.5 ms      | 155.6 ms        |

Median time per call, Node v24.24.0, Apple M5 Pro, 2026-12-24.

Each scene gives every item a label, an icon and a dot. The dispersed ones keep the density constant, and in the last but one the label is an icon with a caption below it. In the last scene every item stays within one pixel of its resting position on each axis, and each call gets the layout of the one before, with a margin of 4. The reference model is written to be read, not to be fast: it has no index and compares every rank it tries with every variant placed before it. The grid pays off when items are spread out and costs a little when they all share one spot. Run `vp run bench` for your own machine.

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
pnpm vp run mutate # change src in one place at a time, and see that a test fails
```

`pnpm vp run mutate` needs macOS or Linux, because it uses `sh`, `ulimit` and `cp`. The changes that fail no test are listed in [`test/mutation.ts`](test/mutation.ts), each with its reason.

## License

MIT © 2026 Bob Massarczyk
