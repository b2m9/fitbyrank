// Usage: vp run bench
// Times the built package against the linear reference model and prints the
// README's cost table. Both must agree on every layout.

import assert from "node:assert/strict";
import { cpus } from "node:os";
import type { DeclutterOptions, Item, Layout, Selection } from "../src/index.js";
import { model } from "../test/model.ts";

const dist = new URL("../dist/index.mjs", import.meta.url).href;
const { declutter }: typeof import("../src/index.js") = await import(dist);

const RUNS = 25;
const GAP = 4;
const MARGIN = 4;

let state = 1;
function random(): number {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 2 ** 32;
}

/** A label, an icon and a dot at one anchor. The label is one box, or an icon with a caption below. */
function item(id: number, x: number, y: number, captioned = false): Item {
  const priority = Math.floor(random() * 10);
  const width = 60 + random() * 80;
  const icon = { x, y, width: 16, height: 16 };
  const caption = { x: x + 8 - width / 2, y: y + 18, width, height: 16 };
  return {
    id: `item-${id}`,
    priority,
    variants: [
      { boxes: captioned ? [icon, caption] : [{ ...icon, width }] },
      { boxes: [icon] },
      { boxes: [{ x: x + 5, y: y + 5, width: 6, height: 6 }] },
    ],
  };
}

/** Constant density: the area grows with the count. */
function dispersed(count: number, captioned = false): Item[] {
  const side = Math.sqrt(count * 4200);
  return Array.from({ length: count }, (_, id) =>
    item(id, random() * side, random() * side, captioned),
  );
}

function oneAnchor(count: number): Item[] {
  return Array.from({ length: count }, (_, id) => item(id, 0, 0));
}

/** The same items in every frame, each a little off its resting place. */
function moving(items: readonly Item[]): Item[][] {
  return Array.from({ length: RUNS }, () =>
    items.map((item) => {
      const dx = random() * 2 - 1;
      const dy = random() * 2 - 1;
      const variants = item.variants.map(({ boxes }) => ({
        boxes: boxes.map((box) => ({ ...box, x: box.x + dx, y: box.y + dy })),
      }));
      return { ...item, variants };
    }),
  );
}

interface Scene {
  readonly name: string;
  readonly frames: readonly (readonly Item[])[];
  /** Feeds each layout into the next frame. */
  readonly margin?: number;
}

const entries = (layout: Layout) => [...layout];

const still = (name: string, items: Item[]): Scene => ({ name, frames: Array(RUNS).fill(items) });

const scenes: Scene[] = [
  ...[300, 1_000, 3_000, 10_000].map((n) =>
    still(`${n.toLocaleString("en-US")} dispersed`, dispersed(n)),
  ),
  still("3,000 on one anchor", oneAnchor(3_000)),
  still("3,000 dispersed, label in two boxes", dispersed(3_000, true)),
  { name: "3,000 moving, with a margin", frames: moving(dispersed(3_000)), margin: MARGIN },
];

type Solve = (
  items: readonly Item[],
  options: DeclutterOptions,
) => Iterable<readonly [string, Selection]>;

/** Solves every frame and returns the layouts next to the median time of a call. */
function play(solve: Solve, { frames, margin }: Scene) {
  const layouts: Layout[] = [];
  const times = frames.map((items) => {
    const previous = layouts.at(-1) ?? new Map();
    const options =
      margin === undefined ? { gap: GAP } : { gap: GAP, hysteresis: { previous, margin } };
    const start = performance.now();
    const solved = solve(items, options);
    const time = performance.now() - start;
    layouts.push(new Map(solved));
    return time;
  });
  const median = times.sort((a, b) => a - b)[RUNS >> 1]!;
  return { layouts, time: `${median.toFixed(1)} ms` };
}

const date = new Date().toISOString().slice(0, 10);
console.log(`Node ${process.version}, ${cpus()[0]?.model}, ${date}\n`);
console.log("| Items, three variants each | `declutter` | Reference model |");
console.log("| --- | --- | --- |");
for (const scene of scenes) {
  const library = play(declutter, scene);
  const reference = play(model, scene);
  // As entries, because equal maps may differ in order.
  assert.deepEqual(library.layouts.map(entries), reference.layouts.map(entries));
  console.log(`| ${scene.name} | ${library.time} | ${reference.time} |`);
}
