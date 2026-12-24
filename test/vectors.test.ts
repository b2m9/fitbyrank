import { readFileSync } from "node:fs";
import { describe, expect, test } from "vite-plus/test";
import { declutter, type DeclutterOptions, type Item, type Selection } from "../src/index.js";
import { model } from "./model.js";

interface Vector {
  readonly name: string;
  readonly items: readonly Item[];
  /** As in the API, with `previous` as an object. */
  readonly options: {
    readonly gap?: number;
    readonly hysteresis?: {
      readonly previous: Readonly<Record<string, { readonly rank: number }>>;
      readonly margin: number;
    };
  };
  /** In resolution order. */
  readonly layout: readonly ({ readonly id: string } & Omit<Selection, "variant">)[];
}

const vectors: Vector[] = JSON.parse(
  readFileSync(new URL("vectors.json", import.meta.url), "utf8"),
);

describe.each([
  [
    "library",
    (items: readonly Item[], options: DeclutterOptions) => [...declutter(items, options)],
  ],
  ["reference model", model],
] as const)("the %s follows the vectors", (_name, solve) => {
  test.each(vectors)("$name", ({ items, options: { hysteresis, ...options }, layout }) => {
    const solved = solve(items, {
      ...options,
      ...(hysteresis && {
        hysteresis: { ...hysteresis, previous: new Map(Object.entries(hysteresis.previous)) },
      }),
    });
    const variants = new Map(items.map((item) => [item.id, item.variants]));
    expect(solved).toEqual(
      layout.map(({ id, ...selection }) => [
        id,
        { variant: variants.get(id)?.[selection.rank], ...selection },
      ]),
    );
  });
});
