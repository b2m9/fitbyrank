import type { Item } from "./types.js";

/** Checks the whole input up front, so whether it throws never depends on the layout. */
export function validate(items: readonly Item[], gap: number, margin: number): void {
  requireLength("gap", gap);
  requireLength("hysteresis margin", margin);

  const ids = new Set<string>();
  for (const { id, variants, priority = 0, pinned } of items) {
    const item = `item "${id}"`;
    if (ids.has(id)) throw new RangeError(`${item} appears more than once`);
    ids.add(id);
    requireFinite(`${item} priority`, priority);
    if (pinned && variants.length === 0) {
      throw new RangeError(`${item} is pinned but has no variants`);
    }

    for (const [rank, { x, y, width, height }] of variants.entries()) {
      const variant = `${item} rank ${rank}`;
      requireFinite(`${variant} x`, x);
      requireFinite(`${variant} y`, y);
      requireLength(`${variant} width`, width);
      requireLength(`${variant} height`, height);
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
