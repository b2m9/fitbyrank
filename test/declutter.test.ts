import { describe, expect, test } from "vite-plus/test";
import {
  declutter,
  type DeclutterOptions,
  type Item,
  type Rect,
  type Variant,
} from "../src/index.js";

const box = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
});

const one = (rect: Rect): Variant => ({ boxes: [rect] });

/** A box on one shared row, for scenes that only need one axis. */
const span = (from: number, to: number): Variant => one(box(from, 0, to - from, 10));

const ranks = (items: readonly Item[], options?: DeclutterOptions) =>
  Object.fromEntries([...declutter(items, options)].map(([id, { rank }]) => [id, rank]));

describe("collision", () => {
  const placed = box(0, 0, 10, 10);

  test.each<[string, Rect, number, boolean]>([
    ["touching at gap 0", box(10, 0, 10, 10), 0, true],
    ["overlapping by one", box(9, 0, 10, 10), 0, false],
    ["exactly gap apart", box(14, 0, 10, 10), 4, true],
    ["exactly gap apart on the other side", box(-14, 0, 10, 10), 4, true],
    ["exactly gap apart vertically", box(0, 14, 10, 10), 4, true],
    ["one less than gap apart", box(13, 0, 10, 10), 4, false],
    ["diagonal, closer than gap on both axes", box(13, 13, 10, 10), 4, false],
    ["diagonal, gap apart on one axis", box(13, 14, 10, 10), 4, true],
    ["a point strictly inside", box(5, 5, 0, 0), 0, false],
    ["a point on the edge", box(10, 5, 0, 0), 0, true],
  ])("%s", (_name, rect, gap, fits) => {
    const items = [
      { id: "a", variants: [one(placed)] },
      { id: "b", variants: [one(rect)] },
    ];
    expect(ranks(items, { gap })).toEqual({ a: 0, b: fits ? 0 : 1 });
  });
});

describe("several boxes", () => {
  test("a variant takes only the room of its boxes", () => {
    const icon = box(0, 0, 16, 16);
    const caption = box(-20, 20, 56, 10);
    const beside = one(box(18, 0, 16, 16));
    const label = { id: "a", variants: [{ boxes: [icon, caption] }] };
    expect(ranks([label, { id: "b", variants: [beside] }], { gap: 2 })).toEqual({ a: 0, b: 0 });
  });

  test("a blocker is named once, in resolution order, however many boxes collide", () => {
    const layout = declutter([
      { id: "a", priority: 1, variants: [{ boxes: [box(20, 0, 10, 10), box(24, 0, 16, 10)] }] },
      { id: "b", variants: [span(0, 10)] },
      { id: "c", variants: [{ boxes: [box(5, 0, 7, 10), box(22, 0, 4, 10)] }] },
    ]);
    expect(layout.get("c")?.blockedBy).toEqual([["a", "b"]]);
  });
});

describe("resolution", () => {
  test("pins ignore each other and priority, and block everyone else", () => {
    const layout = declutter([
      { id: "urgent", priority: 100, variants: [span(8, 12)] },
      { id: "p2", pinned: true, variants: [span(5, 15)] },
      { id: "p1", pinned: true, variants: [span(0, 10), span(20, 30)] },
    ]);
    expect([...layout]).toEqual([
      ["p1", { variant: span(0, 10), rank: 0, blockedBy: [] }],
      ["p2", { variant: span(5, 15), rank: 0, blockedBy: [] }],
      ["urgent", { variant: undefined, rank: 1, blockedBy: [["p1", "p2"]] }],
    ]);
  });

  test("ties break by code unit, where a locale would sort a before B and é before z", () => {
    const items = ["é", "a", "z", "B"].map((id) => ({ id, variants: [span(0, 10)] }));
    const layout = declutter(items);
    expect([...layout.keys()]).toEqual(["B", "a", "z", "é"]);
    expect(layout.get("B")?.rank).toBe(0);
  });

  test("returns the caller's own variant", () => {
    const variant = span(0, 10);
    expect(declutter([{ id: "a", variants: [variant] }]).get("a")?.variant).toBe(variant);
  });

  test("removing a high item can make a survivor worse", () => {
    const a = { id: "a", variants: [span(0, 10)] };
    const b = { id: "b", variants: [span(5, 25), span(40, 45)] };
    const c = { id: "c", variants: [span(20, 30), span(60, 65)] };
    expect(ranks([a, b, c])).toEqual({ a: 0, b: 1, c: 0 });
    expect(ranks([b, c])).toEqual({ b: 0, c: 1 });
  });
});

describe("hysteresis", () => {
  const wall = { id: "a", variants: [span(0, 10)] };
  const label = (x: number) => ({ id: "b", variants: [span(x, x + 20), span(x + 40, x + 45)] });

  test("a warm layout keeps an item down until it has gap + margin", () => {
    const hysteresis = { previous: new Map([["b", { rank: 1 }]]), margin: 6 };
    expect(ranks([wall, label(17)], { gap: 2 })).toEqual({ a: 0, b: 0 });
    expect(ranks([wall, label(17)], { gap: 2, hysteresis })).toEqual({ a: 0, b: 1 });
    expect(ranks([wall, label(18)], { gap: 2, hysteresis })).toEqual({ a: 0, b: 0 });
  });

  test("holding a rank needs only the gap", () => {
    const hysteresis = { previous: new Map([["b", { rank: 0 }]]), margin: 6 };
    expect(ranks([wall, label(12)], { gap: 2, hysteresis })).toEqual({ a: 0, b: 0 });
  });

  test("a box that alternates every frame settles", () => {
    const frames = [10, 9, 10, 9, 10, 9].map((x) => [wall, label(x)]);
    expect(frames.map((items) => ranks(items)["b"])).toEqual([0, 1, 0, 1, 0, 1]);

    let previous = declutter<Item>([]);
    const settled = frames.map((items) => {
      previous = declutter(items, { hysteresis: { previous, margin: 1 } });
      return previous.get("b")?.rank;
    });
    expect(settled).toEqual([0, 1, 1, 1, 1, 1]);
  });
});

describe("invalid input", () => {
  const rect = box(0, 0, 10, 10);
  const fine = one(rect);
  const broken = (change: Partial<Rect>) => ({ boxes: [rect, { ...rect, ...change }] });
  const previous = new Map<string, { rank: number }>();

  test.each<[string, readonly Item[], DeclutterOptions, string]>([
    [
      "duplicate id",
      [
        { id: "a", variants: [fine] },
        { id: "a", variants: [] },
      ],
      {},
      'item "a" appears more than once',
    ],
    ["priority", [{ id: "a", variants: [fine], priority: Infinity }], {}, 'item "a" priority'],
    ["x", [{ id: "a", variants: [broken({ x: NaN })] }], {}, 'item "a" rank 0 box 1 x'],
    ["y", [{ id: "a", variants: [broken({ y: -Infinity })] }], {}, 'item "a" rank 0 box 1 y'],
    ["width", [{ id: "a", variants: [broken({ width: -1 })] }], {}, 'item "a" rank 0 box 1 width'],
    [
      "height",
      [{ id: "a", variants: [broken({ height: NaN })] }],
      {},
      'item "a" rank 0 box 1 height',
    ],
    ["empty pin", [{ id: "a", variants: [], pinned: true }], {}, 'item "a" is pinned'],
    [
      "no boxes",
      [{ id: "a", variants: [fine, { boxes: [] }] }],
      {},
      'item "a" rank 1 has no boxes',
    ],
    ["negative gap", [], { gap: -1 }, "gap"],
    ["non-finite gap", [], { gap: Infinity }, "gap"],
    ["negative margin", [], { hysteresis: { previous, margin: -1 } }, "margin"],
    ["non-finite margin", [], { hysteresis: { previous, margin: NaN } }, "margin"],
    ["missing margin", [], { hysteresis: { previous } as never }, "margin"],
    [
      "a variant that would never be reached",
      [{ id: "a", variants: [fine, broken({ width: NaN })] }],
      {},
      'item "a" rank 1 box 1 width',
    ],
  ])("%s", (_name, items, options, message) => {
    const run = () => declutter(items, options);
    expect(run).toThrow(RangeError);
    expect(run).toThrow(message);
  });
});
