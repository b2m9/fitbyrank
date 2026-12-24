# @b2m9/fitbyrank — agent guide

`@b2m9/fitbyrank` gives every item the first of its ranked variants that
nothing resolved before it blocks, never hides a required item, and names what
stood in the way of every rejected rank.
The public contract is in `README.md`; the types are in `src/types.ts`; the
executable laws are in `test/laws.test.ts`, next to the reference model in
`test/model.ts`, which is compared with the library on every generated scene.
Read those first. This file records the constraints the compiler cannot
enforce and how changes are made here.

## Toolchain

ESM-only, Node >=22. The project uses Vite+ (`vp`) with pnpm. Run
`vp test run` while iterating and `vp run check` before handing off; the full
check verifies formatting, lints, type-checks, tests, builds, and validates the
package and its types.
The properties run `FUZZ_RUNS` cases each (2000 by default); a campaign is
`FUZZ_RUNS=100000 vp test run --testTimeout=0`, and a reported failure replays
with the same `FUZZ_RUNS` plus `FUZZ_SEED=<seed>`.
`vp run mutate` runs the tests on many small changes to `src`. It is not part
of CI, so run it after a change to `src` or the tests. When a change fails no
test, add a test that notices it, or list it in `EXPLAINED` with the reason why
none can.
`vp run bench` prints the README's cost table. Rerun it for changes that may
affect performance.
`vp run demo` serves `demo/`, a local page that draws the library's decisions.
Lint and types for it come from `vp check`, and `vp run check` also builds it.
`"private": true` in `package.json` is deliberate: the package is not published.

## Constraints to preserve

- **Zero runtime dependencies, and no DOM types in `src`.**
- **Array order is never read.** Precedence is required, then priority, then id
  by code unit, never `localeCompare`. Any new tie needs a rule that comes from
  the items themselves.
- **The predicate is the published rule.** `collides` matches the README's
  expression down to the order of additions, because rounding makes a
  rearranged form a different rule. The grid only narrows the candidates; it
  never decides, and it must never drop a box that collides.
- **Validate before selecting.** Whether a call throws must not depend on the
  layout, so an invalid variant that would never be reached still throws.
- **Upgrades need the margin, holding never does.** A variant ranked above the
  previous rank must clear `gap + margin`; the previous rank and those below it
  need only `gap`. Required items ignore the margin: holding one back could
  force a collision. `previous` is a hint, so no number in it may throw or
  yield an invalid layout.
- **Blockers are complete and in resolution order.** `rejected` has one entry
  per rejected rank. It names every placed item that collides at `gap` and, for
  a rank that needed the margin, every one within it, never only the first.
  `overlaps` names every one that a forced variant collides with at `gap`.
- **Distances need exact arithmetic.** The comparisons are the rule, and they
  read as distances only while every coordinate, size, threshold and sum is a
  safe integer; whole pixels alone are not enough. The README defines this once,
  under the rule. Anything said in distances, there or in a comment, such as
  translation and the distance form of no return, carries that condition. Never
  promise that a layout is free of flicker.
- **The model stays in step with the rules.** A semantic change updates the
  README, `test/model.ts` and the generators with the code. The model is
  written from the README and shares no code with `src`. The layouts in
  `test/vectors.json` are worked out by hand from the README too, never copied
  from output.
- **The ladder is a recipe, not an export.** The README shows `test/ladder.ts`
  word for word, and a test compares the two. Its two promises have conditions,
  so a change to either updates the properties in `test/ladder.test.ts`.
- **The demo explains the call it made.** `demo/` is private, has no
  dependencies, stays out of the package and imports `src` directly. The
  images in `docs/` show it, so retake them when it looks different.

## Design principles

This library selects among variants it is given. It does not measure text,
generate positions, merge items, draw, clip to a viewport, handle rotated
shapes, search for an optimal packing, or recompute incrementally. There is no
per-item gap, since the caller can add one to the boxes.

- Prefer removing code to adding it. A new option or public export must earn
  its maintenance cost.
- The grid is internal. It has no option, and its cell size is not part of the
  contract.
- Preserve focused fixtures at semantic boundaries, and extend the laws when a
  change affects a guarantee that holds across the library.

## Comments

Match the comments already in `src/`:

- Explain why: the invariant being held or the failure being guarded, not a
  paraphrase of the code.
- Comment only at decision points such as a guard, non-obvious ordering, or
  deliberate no-op.
- Use terse, full sentences in the present tense. Imitate the nearest existing
  comment when in doubt.
