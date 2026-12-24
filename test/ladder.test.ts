import fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";
import { declutter, type Item, type Variant } from "../src/index.js";
import { fuzz } from "./arbitraries.js";
import { ladder } from "./ladder.js";
import { collide } from "./model.js";

/** Apart far enough to leave whole zooms between them. */
const ZOOMS = [6, 4, 2];
const CLOSEST_DRAWN = 8;

interface Place {
  readonly at: readonly [x: number, y: number];
  readonly priority: number;
  readonly required: boolean;
  /** For each form, how far each of its boxes reaches from the anchor: left, top, right, bottom. */
  readonly forms: readonly (readonly (readonly [number, number, number, number])[])[];
}

const coordinate = fc.integer({ min: -12, max: 12 });

/**
 * A gap and some places whose boxes all come within half of it to their
 * anchor. Two boxes around one anchor are then at most the gap apart, which is
 * what holding a rank between steps needs.
 */
const town = fc.nat({ max: 5 }).chain((gap) => {
  const reach = fc.integer({ min: -Math.floor(gap / 2), max: 12 });
  const box = fc
    .tuple(reach, reach, reach, reach)
    .filter(([left, top, right, bottom]) => left + right >= 0 && top + bottom >= 0);
  const place: fc.Arbitrary<Place> = fc.record({
    at: fc.tuple(coordinate, coordinate),
    priority: fc.integer({ min: 0, max: 2 }),
    required: fc.integer({ min: 0, max: 5 }).map((n) => n === 0),
    forms: fc.array(fc.array(box, { minLength: 1, maxLength: 2 }), { minLength: 1, maxLength: 3 }),
  });
  return fc.record({
    gap: fc.constant(gap),
    places: fc.array(place, { minLength: 2, maxLength: 10, size: "max" }),
  });
});

/** Anchors scale, boxes don't. All integers, so nothing rounds. */
const itemsAt = (places: readonly Place[], zoom: number): Item[] =>
  places.map(({ at: [x, y], priority, required, forms }, index) => ({
    id: `${index}`,
    priority,
    required,
    variants: forms.map((boxes) => ({
      boxes: boxes.map(([left, top, right, bottom]) => ({
        x: x * zoom - left,
        y: y * zoom - top,
        width: left + right,
        height: top + bottom,
      })),
    })),
  }));

/** Every pair of items that collides when drawn at the given ranks. */
function collisions(items: readonly Item[], ranks: ReadonlyMap<string, number>, gap: number) {
  const drawn = items.flatMap((item) => {
    const variant = item.variants[ranks.get(item.id)!];
    return variant ? [{ item, variant }] : [];
  });
  return drawn.flatMap((a, i) =>
    drawn
      .slice(i + 1)
      .filter((b) => collide(a.variant, b.variant, gap))
      .map((b) => [a.item, b.item] as const),
  );
}

describe("the zoom ladder", () => {
  test("zooming in never gives an item a worse form", () => {
    fc.assert(
      fc.property(town, ({ gap, places }) => {
        const steps = ladder(
          ZOOMS.map((zoom) => itemsAt(places, zoom)),
          gap,
        );
        for (const [i, ranks] of steps.entries()) {
          expect(ranks.size).toBe(places.length);
          for (const [id, rank] of ranks) {
            expect(rank).toBeGreaterThanOrEqual(steps[i - 1]?.get(id) ?? 0);
          }
        }
      }),
      fuzz,
    );
  });

  test("every step is a layout: only required items collide, and none of them is hidden", () => {
    fc.assert(
      fc.property(town, ({ gap, places }) => {
        const steps = ZOOMS.map((zoom) => itemsAt(places, zoom));
        for (const [i, ranks] of ladder(steps, gap).entries()) {
          for (const pair of collisions(steps[i]!, ranks, gap)) {
            expect(pair.every(({ required }) => required)).toBe(true);
          }
          for (const { id, required, variants } of steps[i]!) {
            expect(ranks.get(id)).toBeLessThanOrEqual(variants.length - (required ? 1 : 0));
          }
        }
      }),
      fuzz,
    );
  });

  test("the ranks of a step collide nowhere new at any closer zoom", () => {
    fc.assert(
      fc.property(town, ({ gap, places }) => {
        const steps = ZOOMS.map((zoom) => itemsAt(places, zoom));
        for (const [i, ranks] of ladder(steps, gap).entries()) {
          const pairsAt = (zoom: number) =>
            collisions(itemsAt(places, zoom), ranks, gap).map(([a, b]) => `${a.id} ${b.id}`);
          const known = new Set(pairsAt(ZOOMS[i]!));
          for (let zoom = ZOOMS[i]! + 1; zoom <= CLOSEST_DRAWN; zoom++) {
            expect(pairsAt(zoom).filter((pair) => !known.has(pair))).toEqual([]);
          }
        }
      }),
      fuzz,
    );
  });

  test("a box that stops short of its anchor can collide between steps", () => {
    const icon = [8, 8, 8, 8] as const;
    const caption = [40, -12, 40, 28] as const;
    const places: Place[] = [
      { at: [0, 0], priority: 1, required: false, forms: [[icon, caption]] },
      { at: [18, 2], priority: 0, required: false, forms: [[icon]] },
    ];
    const farther = ladder([itemsAt(places, 3), itemsAt(places, 1)], 2)[1]!;
    const collisionsAt = (zoom: number) => collisions(itemsAt(places, zoom), farther, 2).length;
    expect([1, 2, 3].map(collisionsAt)).toEqual([0, 1, 0]);
  });

  const row = (from: number, to: number): Variant => ({
    boxes: [{ x: from, y: 0, width: to - from, height: 10 }],
  });

  test("ranks count from the first variant, and what is hidden close up stays hidden", () => {
    const label = { id: "b", variants: [row(0, 30), row(0, 20), row(0, 10)] };
    const steps = [row(25, 40), row(15, 40), row(5, 40), row(50, 60)].map((wall) => [
      { id: "z", priority: 1, variants: [wall] },
      label,
    ]);
    // Items may come in another order at each step.
    steps[3]!.reverse();
    expect(ladder(steps, 0).map((ranks) => ranks.get("b"))).toEqual([1, 2, 3, 3]);
    expect(declutter(steps[3]!).get("b")?.rank).toBe(0);
  });

  test("a required item can collide where a better variant would have fit", () => {
    // Spreading an item would lose a getter that its class defines.
    class Label implements Item {
      readonly id = "b";
      readonly variants = [row(0, 10), row(20, 30)];
      get required() {
        return true;
      }
    }
    const label = new Label();
    const steps = [row(5, 25), row(25, 45)].map((wall) => [
      { id: "z", required: true, priority: 1, variants: [wall] },
      label,
    ]);
    const ranks = ladder(steps, 0)[1]!;
    expect(ranks.get("b")).toBe(1);
    expect(collisions(steps[1]!, ranks, 0)).toHaveLength(1);
    expect(declutter(steps[1]!).get("b")?.rank).toBe(0);
  });
});
