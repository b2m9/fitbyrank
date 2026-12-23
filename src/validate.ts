import type { Item } from "./types.js";

/** Checks the whole input up front, so whether it throws never depends on the layout. */
export function validate(items: readonly Item[], gap: number, margin: number): void {
  if (!isLength(gap)) throw invalid("gap", LENGTH, gap);
  if (!isLength(margin)) throw invalid("hysteresis margin", LENGTH, margin);

  const ids = new Set<string>();
  for (const { id, variants, priority = 0, pinned = false } of items) {
    if (ids.has(id)) throw new RangeError(`item "${id}" appears more than once`);
    ids.add(id);
    if (!Number.isFinite(priority)) throw invalid(`item "${id}" priority`, FINITE, priority);
    if (pinned && variants.length === 0) {
      throw new RangeError(`item "${id}" is pinned but has no variants`);
    }

    for (const [rank, rect] of variants.entries()) {
      for (const field of ["x", "y"] as const) {
        const value = rect[field];
        if (!Number.isFinite(value))
          throw invalid(`item "${id}" rank ${rank} ${field}`, FINITE, value);
      }
      for (const field of ["width", "height"] as const) {
        const value = rect[field];
        if (!isLength(value)) throw invalid(`item "${id}" rank ${rank} ${field}`, LENGTH, value);
      }
    }
  }
}

const FINITE = "finite";
const LENGTH = "finite and not negative";

function isLength(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function invalid(name: string, requirement: string, value: number): RangeError {
  return new RangeError(`${name} must be ${requirement}, received ${value}`);
}
