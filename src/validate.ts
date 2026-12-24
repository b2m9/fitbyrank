import type { Item } from "./types.js";

/** Checks the whole input up front, so whether it throws never depends on the layout. */
export function validate(items: readonly Item[], gap: number, margin: number): void {
  requireLength("gap", gap);
  requireLength("hysteresis margin", margin);

  const ids = new Set<string>();
  for (const { id, variants, priority = 0, required } of items) {
    const item = `item "${id}"`;
    if (ids.has(id)) throw new RangeError(`${item} appears more than once`);
    ids.add(id);
    requireFinite(`${item} priority`, priority);
    if (required && variants.length === 0) {
      throw new RangeError(`${item} is required but has no variants`);
    }

    for (const [rank, { boxes }] of variants.entries()) {
      const variant = `${item} rank ${rank}`;
      if (boxes.length === 0) throw new RangeError(`${variant} has no boxes`);
      for (const [index, { x, y, width, height }] of boxes.entries()) {
        const box = `${variant} box ${index}`;
        requireFinite(`${box} x`, x);
        requireFinite(`${box} y`, y);
        requireLength(`${box} width`, width);
        requireLength(`${box} height`, height);
      }
    }
  }
}

function requireFinite(name: string, value: number): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite, received ${value}`);
  }
}

function requireLength(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be finite and not negative, received ${value}`);
  }
}
