import fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";
import { declutter, type Item, type Layout, type Rect } from "../src/index.js";
import { fuzz, integerScene, options, scene } from "./arbitraries.js";
import { collide, model } from "./model.js";

const ranks = (layout: Layout) => [...layout].map(([id, { rank }]) => [id, rank]);

const translate = (item: Item, dx: number, dy: number): Item => ({
  ...item,
  variants: item.variants.map((rect) => ({ ...rect, x: rect.x + dx, y: rect.y + dy })),
});

describe("the reference model", () => {
  test("agrees with every layout, blockers and iteration order included", () => {
    fc.assert(
      fc.property(scene, (scene) => {
        expect([...declutter(scene.items, options(scene))]).toEqual(
          model(scene.items, options(scene)),
        );
      }),
      fuzz,
    );
  });
});

describe("laws", () => {
  test("permutation: the order of the input never matters", () => {
    const shuffled = scene.chain((scene) =>
      fc.tuple(
        fc.constant(scene),
        fc.shuffledSubarray([...scene.items], { minLength: scene.items.length }),
      ),
    );
    fc.assert(
      fc.property(shuffled, ([scene, items]) => {
        expect([...declutter(items, options(scene))]).toEqual([
          ...declutter(scene.items, options(scene)),
        ]);
      }),
      fuzz,
    );
  });

  test("separation: no two placed rectangles are closer than gap, unless both are pinned", () => {
    fc.assert(
      fc.property(scene, (scene) => {
        const layout = declutter(scene.items, options(scene));
        const placed = scene.items.flatMap(({ id, pinned = false }) => {
          const rect = layout.get(id)?.variant;
          return rect ? [{ rect, pinned }] : [];
        });
        for (const [i, a] of placed.entries()) {
          for (const b of placed.slice(i + 1)) {
            if (a.pinned && b.pinned) continue;
            expect(collide(a.rect, b.rect, scene.gap)).toBe(false);
          }
        }
      }),
      fuzz,
    );
  });

  test("first fit: every rank above the chosen one names what blocked it", () => {
    fc.assert(
      fc.property(scene, (scene) => {
        for (const { rank, blockedBy } of declutter(scene.items, options(scene)).values()) {
          expect(blockedBy).toHaveLength(rank);
          for (const blockers of blockedBy) expect(blockers).not.toHaveLength(0);
        }
      }),
      fuzz,
    );
  });

  test("locality: a selection depends only on the items above it", () => {
    fc.assert(
      fc.property(scene, fc.nat({ max: 14 }), (scene, count) => {
        const layout = [...declutter(scene.items, options(scene))];
        const above = new Set(layout.slice(0, count).map(([id]) => id));
        const items = scene.items.filter(({ id }) => above.has(id));
        expect([...declutter(items, options(scene))]).toEqual(layout.slice(0, count));
      }),
      fuzz,
    );
  });

  test("fixed point: a layout fed back over the same scene keeps every rank", () => {
    fc.assert(
      fc.property(scene, (scene) => {
        const layout = declutter(scene.items, options(scene));
        const again = declutter(scene.items, options({ ...scene, previous: layout }));
        expect(ranks(again)).toEqual(ranks(layout));
      }),
      fuzz,
    );
  });

  test("translation: on integers, moving everything by one offset changes no rank", () => {
    const offset = fc.integer({ min: -1000, max: 1000 });
    fc.assert(
      fc.property(integerScene, offset, offset, (scene, dx, dy) => {
        const moved = scene.items.map((item) => translate(item, dx, dy));
        expect(ranks(declutter(moved, options(scene)))).toEqual(
          ranks(declutter(scene.items, options(scene))),
        );
      }),
      fuzz,
    );
  });

  test("no return: on integers, a wobble within the margin never brings back a rank that was left", () => {
    const wobble = fc.integer({ min: 1, max: 3 }).chain((reach) => {
      const step = fc.integer({ min: -reach, max: reach });
      const frame = fc.array(fc.tuple(step, step), { minLength: 14, maxLength: 14 });
      return fc.record({
        // Two rectangles that each move by up to `reach` per axis change their
        // separation by up to 4 * reach between their extremes.
        margin: fc.constant(4 * reach),
        frames: fc.array(frame, { minLength: 2, maxLength: 12, size: "max" }),
      });
    });
    fc.assert(
      fc.property(integerScene, wobble, ({ items, gap }, { margin, frames }) => {
        let previous: Layout<Rect> = new Map();
        const history = new Map<string, { above: string; rank: number; left: Set<number> }>();
        for (const frame of frames) {
          const moved = items.map((item, i) => translate(item, ...frame[i]!));
          previous = declutter(moved, { gap, hysteresis: { previous, margin } });

          let above = "";
          for (const [id, { rank }] of previous) {
            const seen = history.get(id);
            if (seen?.above !== above) {
              history.set(id, { above, rank, left: new Set() });
            } else if (rank !== seen.rank) {
              seen.left.add(seen.rank);
              seen.rank = rank;
              expect(seen.left).not.toContain(rank);
            }
            above += `${rank},`;
          }
        }
      }),
      fuzz,
    );
  });
});
