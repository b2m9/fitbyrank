import { readFileSync } from "node:fs";
import { describe, expect, test } from "vite-plus/test";
import { declutter, type Item, type Layout, type Variant } from "../src/index.js";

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

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("README examples", () => {
  test("the ladder is the one that is tested", () => {
    const source = read("ladder.ts").replace("../src/index.js", "@b2m9/fitbyrank");
    expect(read("../README.md")).toContain(source);
  });

  test("falls back from label to icon to dot to hidden", () => {
    const drawn: string[] = [];
    for (const { variant } of declutter(items, { gap: 2 }).values()) {
      switch (variant?.kind) {
        case "label":
          drawn.push(`${variant.text} at ${variant.x}`);
          break;
        case "icon":
        case "dot":
          drawn.push(`${variant.kind} at ${variant.x}`);
          break;
        case undefined:
          drawn.push("hidden");
      }
    }
    expect(drawn).toEqual(["Harbour at 40", "icon at 10", "dot at 31", "hidden"]);
  });

  test("names the blockers of every rejected rank", () => {
    expect(declutter(items, { gap: 2 }).get("bench")).toEqual({
      variant: undefined,
      rank: 3,
      rejected: [
        { blockers: ["harbour", "station", "kiosk"], withinMargin: [] },
        { blockers: ["station", "kiosk"], withinMargin: [] },
        { blockers: ["station", "kiosk"], withinMargin: [] },
      ],
      overlaps: [],
    });
  });

  test("feeds each layout into the next frame", () => {
    let layout: Layout<Marker> = new Map();

    function frame(items: readonly Item<Marker>[]) {
      layout = declutter(items, { gap: 4, hysteresis: { previous: layout, margin: 6 } });
    }

    const harbour = { id: "harbour", priority: 1, variants: forms("Harbour", 40, 0) };
    const station = (x: number) => ({ id: "station", variants: forms("Station", x, 0) });

    frame([harbour, station(10)]);
    expect(layout.get("station")?.rank).toBe(1);

    // The caption ends 5 px from the harbour's: enough for the gap, not for the margin.
    frame([harbour, station(-45)]);
    expect(layout.get("station")?.rank).toBe(1);
    expect(declutter([harbour, station(-45)], { gap: 4 }).get("station")?.rank).toBe(0);
  });
});
