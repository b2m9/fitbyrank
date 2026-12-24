import type { Rect, Rejection } from "./types.js";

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
  readonly box: Rect;
  /** The index of its item in placement order. */
  readonly owner: number;
}

/** Past this many cells, checking every placed box beats visiting them. */
const MAX_CELLS = 64;

/**
 * The boxes placed so far, in a uniform grid that only narrows down which of
 * them `collides` has to decide.
 *
 * The grid cannot miss a collision. A placed box is filed from its corner to
 * its far corner plus `reach`, a lookup spans its own box plus a threshold of
 * at most `reach`, and dividing and flooring keep the order of coordinates.
 * Two boxes that collide therefore share a cell.
 */
export class Occupancy {
  readonly #reach: number;
  readonly #cellSize: number;
  /** In placement order. */
  readonly #ids: string[] = [];
  readonly #placed: Placed[] = [];
  readonly #cells = new Map<string, Placed[]>();
  /** Placed boxes that span too many cells to file. Every lookup checks them. */
  readonly #oversized: Placed[] = [];

  /** `boxes` are all that may be placed or looked up; `reach` is the largest threshold. */
  constructor(boxes: readonly Rect[], reach: number) {
    const longestSides = boxes.reduce((sum, { width, height }) => sum + Math.max(width, height), 0);
    this.#reach = reach;
    // No boxes, or only points without a gap, leave nothing to size by.
    this.#cellSize = longestSides / boxes.length + reach || 1;
  }

  add(id: string, boxes: readonly Rect[]): void {
    const owner = this.#ids.push(id) - 1;
    for (const box of boxes) {
      const placed = { box, owner };
      this.#placed.push(placed);

      const keys = this.#keys(box, this.#reach);
      if (!keys) {
        this.#oversized.push(placed);
        continue;
      }
      for (const key of keys) {
        const cell = this.#cells.get(key);
        if (cell) cell.push(placed);
        else this.#cells.set(key, [placed]);
      }
    }
  }

  /**
   * What stands in the way of `boxes`, which need `threshold`: every item they
   * collide with at `gap`, and every other one they collide with at `threshold`.
   */
  check(boxes: readonly Rect[], gap: number, threshold: number): Rejection {
    const blockers = new Set<number>();
    const near = new Set<number>();
    for (const box of boxes) {
      const keys = this.#keys(box, threshold);
      const groups = keys
        ? [this.#oversized, ...keys.map((key) => this.#cells.get(key) ?? [])]
        : [this.#placed];
      for (const group of groups) {
        for (const placed of group) {
          if (collides(box, placed.box, gap)) blockers.add(placed.owner);
          else if (collides(box, placed.box, threshold)) near.add(placed.owner);
        }
      }
    }
    // One pair of boxes may collide at the gap where another is only within the margin.
    const withinMargin = [...near].filter((owner) => !blockers.has(owner));
    return { blockers: this.#idsOf([...blockers]), withinMargin: this.#idsOf(withinMargin) };
  }

  /** In placement order. */
  #idsOf(owners: number[]): string[] {
    return owners.sort((a, b) => a - b).map((owner) => this.#ids[owner]!);
  }

  /** The cells from the box's corner to its far corner plus `threshold`, unless too many. */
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
