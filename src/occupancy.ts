import type { Rect } from "./types.js";

/**
 * The published collision rule. Keep it in step with the README, down to the
 * order of additions: rounding makes a rearranged form a different rule.
 */
function collides(a: Rect, b: Rect, gap: number): boolean {
  return (
    a.x < b.x + b.width + gap &&
    b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap &&
    b.y < a.y + a.height + gap
  );
}

interface Placed {
  readonly id: string;
  readonly rect: Rect;
  readonly order: number;
}

/** Past this many cells, checking every placed rectangle beats visiting them. */
const MAX_CELLS = 64;

/**
 * The rectangles placed so far, in a uniform grid that only narrows down which
 * of them `collides` has to decide.
 *
 * The grid cannot miss a collision. A placed rectangle is filed from its
 * corner to its far corner plus `reach`, a lookup spans its own rectangle plus
 * a threshold of at most `reach`, and dividing and flooring keep the order of
 * coordinates. Two rectangles that collide therefore share a cell.
 */
export class Occupancy {
  readonly #reach: number;
  readonly #cellSize: number;
  readonly #placed: Placed[] = [];
  readonly #cells = new Map<string, Placed[]>();
  /** Placed rectangles that span too many cells to file. Every lookup checks them. */
  readonly #oversized: Placed[] = [];

  /** `rects` are all that may be placed or looked up; `reach` is the largest threshold. */
  constructor(rects: readonly Rect[], reach: number) {
    const longestSides = rects.reduce((sum, { width, height }) => sum + Math.max(width, height), 0);
    this.#reach = reach;
    // No rectangles, or only points without a gap, leave nothing to size by.
    this.#cellSize = longestSides / rects.length + reach || 1;
  }

  add(id: string, rect: Rect): void {
    const placed = { id, rect, order: this.#placed.length };
    this.#placed.push(placed);

    const keys = this.#keys(rect, this.#reach);
    if (!keys) {
      this.#oversized.push(placed);
      return;
    }
    for (const key of keys) {
      const cell = this.#cells.get(key);
      if (cell) cell.push(placed);
      else this.#cells.set(key, [placed]);
    }
  }

  /** The id of every placed rectangle that collides with `rect` at `threshold`, in placement order. */
  blockers(rect: Rect, threshold: number): string[] {
    const keys = this.#keys(rect, threshold);
    const candidates = keys
      ? new Set([...this.#oversized, ...keys.flatMap((key) => this.#cells.get(key) ?? [])])
      : this.#placed;
    return [...candidates]
      .filter((placed) => collides(rect, placed.rect, threshold))
      .sort((a, b) => a.order - b.order)
      .map((placed) => placed.id);
  }

  /** The cells from the rectangle's corner to its far corner plus `threshold`, unless too many. */
  #keys({ x, y, width, height }: Rect, threshold: number): string[] | undefined {
    const left = Math.floor(x / this.#cellSize);
    const top = Math.floor(y / this.#cellSize);
    const columns = Math.floor((x + width + threshold) / this.#cellSize) - left + 1;
    const rows = Math.floor((y + height + threshold) / this.#cellSize) - top + 1;
    // Negated because an overflow makes the count NaN.
    if (!(columns * rows <= MAX_CELLS)) return undefined;

    const keys: string[] = [];
    // Counted from the corner: past 2 ** 53, incrementing a coordinate stops advancing it.
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < rows; j++) keys.push(`${left + i},${top + j}`);
    }
    return keys;
  }
}
