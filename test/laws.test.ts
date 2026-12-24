import fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";
import { declutter, type Item, type Layout, type Variant } from "../src/index.js";
import { fuzz, integerScene, maxItems, options, scene } from "./arbitraries.js";
import { collide, model } from "./model.js";

const ranks = (layout: Layout) => [...layout].map(([id, { rank }]) => [id, rank]);

const translate = (item: Item, dx: number, dy: number): Item => ({
  ...item,
  variants: item.variants.map(({ boxes }) => ({
    boxes: boxes.map((box) => ({ ...box, x: box.x + dx, y: box.y + dy })),
  })),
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

  test("separation: no two placed variants collide at gap, unless both are pinned", () => {
    fc.assert(
      fc.property(scene, (scene) => {
        const layout = declutter(scene.items, options(scene));
        const placed = scene.items.flatMap(({ id, pinned = false }) => {
          const variant = layout.get(id)?.variant;
          return variant ? [{ variant, pinned }] : [];
        });
        for (const [i, a] of placed.entries()) {
          for (const b of placed.slice(i + 1)) {
            if (a.pinned && b.pinned) continue;
            expect(collide(a.variant, b.variant, scene.gap)).toBe(false);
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
      fc.property(scene, fc.nat({ max: maxItems }), (scene, count) => {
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

  test("no return: an item re-enters a rank only after a pair both collided and cleared the margin", () => {
    const step = fc.integer({ min: -20, max: 20 }).map((n) => n / 10);
    const change = fc.record({ dx: step, dy: step, grow: step.map(Math.abs) });
    fc.assert(
      fc.property(scene, framesOf(change), ({ items, gap, margin }, frames) => {
        const moved = frames.map((frame) =>
          items.map((item, i) => {
            const { dx, dy, grow } = frame[i]!;
            const { variants } = translate(item, dx, dy);
            return {
              ...item,
              variants: variants.map(({ boxes }) => ({
                boxes: boxes.map((b) => ({ ...b, width: b.width + grow })),
              })),
            };
          }),
        );
        for (const { bounded } of returns(moved, gap, margin)) expect(bounded).toBe(false);
      }),
      fuzz,
    );
  });

  test("no return, by distance: on integers, a wobble within the margin never brings back a rank", () => {
    const wobble = fc.integer({ min: 1, max: 3 }).chain((reach) => {
      const step = fc.integer({ min: -reach, max: reach });
      return fc.record({
        // Two boxes that each move by up to `reach` per axis change their
        // separation by up to 4 * reach between their extremes.
        margin: fc.constant(4 * reach),
        frames: framesOf(fc.tuple(step, step)),
      });
    });
    fc.assert(
      fc.property(integerScene, wobble, ({ items, gap }, { margin, frames }) => {
        const moved = frames.map((frame) => items.map((item, i) => translate(item, ...frame[i]!)));
        expect(returns(moved, gap, margin)).toEqual([]);
      }),
      fuzz,
    );
  });
});

/** Some frames, each with one change for every item a scene can hold. */
function framesOf<T>(change: fc.Arbitrary<T>): fc.Arbitrary<T[][]> {
  const frame = fc.array(change, { minLength: maxItems, maxLength: maxItems });
  return fc.array(frame, { minLength: 2, maxLength: 12, size: "max" });
}

/**
 * Every time an item re-entered a rank it had left while the items above it
 * kept theirs. `bounded` says that the condition of the law held until then: no
 * pair of its variants and the variants above both collided and cleared.
 */
function returns(
  frames: readonly (readonly Item[])[],
  gap: number,
  margin: number,
): { id: string; rank: number; bounded: boolean }[] {
  const found: { id: string; rank: number; bounded: boolean }[] = [];
  const history = new Map<
    string,
    { above: string; rank: number; left: Set<number>; collided: Set<string>; cleared: Set<string> }
  >();
  let previous: Layout = new Map();

  for (const items of frames) {
    previous = declutter(items, { gap, hysteresis: { previous, margin } });
    const variants = new Map(items.map((item) => [item.id, item.variants]));
    const placed: [id: string, variant: Variant][] = [];
    let above = "";
    for (const [id, { rank, variant }] of previous) {
      let seen = history.get(id);
      if (seen?.above !== above) {
        seen = { above, rank, left: new Set(), collided: new Set(), cleared: new Set() };
        history.set(id, seen);
      }
      const { left, collided, cleared } = seen;
      for (const [r, form] of variants.get(id)!.entries()) {
        for (const [other, blocker] of placed) {
          if (collide(form, blocker, gap)) collided.add(`${r} ${other}`);
          if (!collide(form, blocker, gap + margin)) cleared.add(`${r} ${other}`);
        }
      }
      if (rank !== seen.rank) {
        left.add(seen.rank);
        seen.rank = rank;
        if (left.has(rank)) {
          found.push({ id, rank, bounded: ![...collided].some((pair) => cleared.has(pair)) });
        }
      }
      if (variant) placed.push([id, variant]);
      above += `${rank},`;
    }
  }
  return found;
}
