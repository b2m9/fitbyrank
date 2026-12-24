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

describe("resolution", () => {
  test("returns the caller's own variant", () => {
    const variant = span(0, 10);
    expect(declutter([{ id: "a", variants: [variant] }]).get("a")?.variant).toBe(variant);
  });

  test("leaves the caller's array alone", () => {
    const items = Object.freeze([
      { id: "b", variants: [span(0, 10)] },
      { id: "a", variants: [span(0, 10)] },
    ]);
    expect(ranks(items)).toEqual({ a: 0, b: 1 });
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
      "negative height",
      [{ id: "a", variants: [broken({ height: -1 })] }],
      {},
      'item "a" rank 0 box 1 height',
    ],
    [
      "non-finite height",
      [{ id: "a", variants: [broken({ height: NaN })] }],
      {},
      'item "a" rank 0 box 1 height',
    ],
    [
      "required without variants",
      [{ id: "a", variants: [], required: true }],
      {},
      'item "a" is required',
    ],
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
