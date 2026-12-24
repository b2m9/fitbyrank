import fc from "fast-check";
import type { DeclutterOptions, Item, Rect } from "../src/index.js";

function integerFromEnv(name: string): number | undefined {
  const raw = process.env[name];
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!/^-?\d+$/.test(raw) || !Number.isSafeInteger(value)) {
    throw new Error(`${name} must be an integer, received ${JSON.stringify(raw)}`);
  }
  return value;
}

const runs = integerFromEnv("FUZZ_RUNS");
if (runs !== undefined && runs < 1) throw new Error(`FUZZ_RUNS must be positive, received ${runs}`);
const seed = integerFromEnv("FUZZ_SEED");

/**
 * Parameters for every property. `FUZZ_RUNS` sets the volume of a campaign and
 * `FUZZ_SEED` replays a reported failure at the same volume. Scenes stay small
 * and crowded so items collide often; volume comes from runs, not size.
 */
export const fuzz: { readonly numRuns: number; readonly seed?: number } = {
  numRuns: runs ?? 2000,
  ...(seed === undefined ? {} : { seed }),
};

/** The most items a scene can hold. */
export const maxItems = 14;

export interface Scene {
  readonly items: readonly Item[];
  readonly gap: number;
  readonly margin: number;
  /** Arbitrary earlier ranks, for some of the items. */
  readonly previous: ReadonlyMap<string, { readonly rank: number }>;
}

export function options({ gap, margin, previous }: Scene): DeclutterOptions {
  return { gap, hysteresis: { previous, margin } };
}

/** The numbers a scene is made of. */
interface Numbers {
  readonly coordinate: fc.Arbitrary<number>;
  readonly size: fc.Arbitrary<number>;
  readonly distance: fc.Arbitrary<number>;
}

const integers: Numbers = {
  coordinate: fc.integer({ min: -30, max: 30 }),
  size: fc.integer({ min: 0, max: 25 }),
  distance: fc.integer({ min: 0, max: 6 }),
};

/** Tenths, whose sums round, so that exact thresholds get tested off the integers. */
const fractions: Numbers = {
  coordinate: fc.integer({ min: -300, max: 300 }).map((n) => n / 10),
  size: fc.integer({ min: 0, max: 250 }).map((n) => n / 10),
  distance: fc.integer({ min: 0, max: 60 }).map((n) => n / 10),
};

/** Magnitudes that swallow small addends or overflow when added. */
const extremes: Numbers = {
  coordinate: fc
    .tuple(fc.constantFrom(0, 2 ** 53, -(2 ** 53), 1e300, -1e300, 1.7e308), integers.coordinate)
    .map(([base, offset]) => base + offset),
  size: fc.oneof(integers.size, fc.constantFrom(5e-324, 2 ** 53, 1e300, 1.7e308)),
  distance: fc.oneof(integers.distance, fc.constantFrom(2 ** 53, 1.7e308)),
};

/** Covers every scene but the extreme ones, and spans too many cells for the grid to file. */
const blanket: Rect = { x: -5000, y: -5000, width: 10_000, height: 10_000 };

function sceneOf({ coordinate, size, distance }: Numbers): fc.Arbitrary<Scene> {
  const rect = fc.record({ x: coordinate, y: coordinate, width: size, height: size });
  const box = fc.oneof(
    { weight: 30, arbitrary: rect },
    { weight: 1, arbitrary: fc.constant(blanket) },
  );
  const item = fc
    .record(
      {
        // Mixed case and an accent, so code-unit order differs from any locale's.
        id: fc.string({ unit: fc.constantFrom("a", "b", "B", "é"), minLength: 1, maxLength: 3 }),
        variants: fc.array(fc.record({ boxes: fc.array(box, { minLength: 1, maxLength: 3 }) }), {
          maxLength: 4,
        }),
        priority: fc.integer({ min: -1, max: 1 }),
        required: fc.integer({ min: 0, max: 3 }).map((n) => n === 0),
      },
      { requiredKeys: ["id", "variants"] },
    )
    .filter(({ required, variants }) => !required || variants.length > 0);
  const previousRank = fc.oneof(
    { weight: 9, arbitrary: fc.integer({ min: 0, max: 5 }) },
    { weight: 1, arbitrary: fc.constantFrom(-1, 1.5, Infinity, NaN) },
  );
  const entry = fc.record({ item, previousRank }, { requiredKeys: ["item"] });

  return fc
    .record({
      entries: fc.uniqueArray(entry, {
        selector: ({ item }) => item.id,
        maxLength: maxItems,
        size: "max",
      }),
      gap: distance,
      margin: distance,
    })
    .map(({ entries, gap, margin }) => ({
      items: entries.map(({ item }) => item),
      gap,
      margin,
      previous: new Map(
        entries.flatMap(({ item, previousRank: rank }) =>
          rank === undefined ? [] : [[item.id, { rank }] as const],
        ),
      ),
    }));
}

/** Every coordinate, size and threshold a small integer, so all arithmetic is exact. */
export const integerScene: fc.Arbitrary<Scene> = sceneOf(integers);

export const scene: fc.Arbitrary<Scene> = fc.oneof(
  integerScene,
  sceneOf(fractions),
  sceneOf(extremes),
);
