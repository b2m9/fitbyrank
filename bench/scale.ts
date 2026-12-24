// Usage: vp run bench
// Times the built package against the linear reference model and prints the
// README's cost table. Both must agree on every layout before they are timed.

import assert from "node:assert/strict";
import { cpus } from "node:os";
import type { Item } from "../src/index.js";
import { model } from "../test/model.ts";

const dist = new URL("../dist/index.mjs", import.meta.url).href;
const { declutter }: typeof import("../src/index.js") = await import(dist);

const RUNS = 25;
const GAP = 4;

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

function medianMs(run: () => unknown): string {
  const times = Array.from({ length: RUNS }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  });
  return `${times.sort((a, b) => a - b)[RUNS >> 1]!.toFixed(1)} ms`;
}

const scenes: [name: string, items: Item[]][] = [
  ...[300, 1_000, 3_000, 10_000].map((n): [string, Item[]] => [
    `${n.toLocaleString("en-US")} dispersed`,
    dispersed(n),
  ]),
  ["3,000 on one anchor", oneAnchor(3_000)],
  ["3,000 dispersed, label in two boxes", dispersed(3_000, true)],
];

const date = new Date().toISOString().slice(0, 10);
console.log(`Node ${process.version}, ${cpus()[0]?.model}, ${date}\n`);
console.log("| Items, three variants each | `declutter` | Reference model |");
console.log("| --- | --- | --- |");
for (const [name, items] of scenes) {
  const library = () => declutter(items, { gap: GAP });
  const linear = () => model(items, { gap: GAP });
  assert.deepEqual([...library()], linear());
  console.log(`| ${name} | ${medianMs(library)} | ${medianMs(linear)} |`);
}
