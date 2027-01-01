import type { Item, Layout, Rect } from "../src/index.js";
import { ICON, type Marker, NAME_INSET, type Point, WORLD } from "./town.js";

/** One call to `declutter`: everything that went into it, and what came out. */
export interface Solution {
  readonly items: ReadonlyMap<string, Item<Marker>>;
  readonly gap: number;
  readonly margin: number;
  /** What this call was given, not what the next one gets. */
  readonly previous: Layout<Marker>;
  readonly layout: Layout<Marker>;
}

/** Why a place did or didn't get one of its ranks, with `text` for the panel. */
export type Verdict = { readonly text: string } & (
  | { readonly kind: "chosen" | "unchecked" }
  | { readonly kind: "blocked"; readonly blockers: readonly string[]; readonly threshold: number }
);

export function verdictOf(solution: Solution, name: string, rank: number): Verdict {
  const { items, gap, margin, previous, layout } = solution;
  const selection = layout.get(name);
  if (!selection) return { kind: "unchecked", text: "not in the input" };
  if (items.get(name)?.pinned) {
    const text = rank === 0 ? "pinned, placed without checks" : "not tried, the first is pinned";
    return { kind: "unchecked", text };
  }
  if (rank === selection.rank) return { kind: "chosen", text: "chosen" };
  const blockers = selection.blockedBy[rank];
  if (!blockers) return { kind: "unchecked", text: "not tried, an earlier one fit" };

  const upgrade = rank < (previous.get(name)?.rank ?? 0);
  const threshold = upgrade ? gap + margin : gap;
  const sum = upgrade ? `gap ${gap} + margin ${margin}` : "gap";
  const text = `blocked by ${blockers.length}, needs ${threshold} px (${sum})`;
  return { kind: "blocked", blockers, threshold, text };
}

export const FONT = "12px system-ui, sans-serif";
const LETTER_FONT = "bold 11px system-ui, sans-serif";

const TOWN = "#f1eee6";
const WATER = "#bcd6e2";
const STREET = "#fffdf8";
const SPECK = "#7d828c";
const INK = "#22262e";
const EXPLAINED = "#c2185b";

const RIVER = new Path2D(
  "M -900 250 C -300 420 120 60 420 260 S 700 640 1000 620 S 1500 860 2300 700",
);
const STREETS = new Path2D(
  `M 0 500 H 1400 M 700 0 V 1000 M 0 180 L 1400 330 M 0 850 L 1400 760
   M 330 0 L 420 1000 M 1040 0 L 980 1000 M 180 1000 L 1220 0`,
);

export interface Scene {
  readonly solution: Solution;
  readonly scale: number;
  /** What the top left of the view shows. Only drawing uses it, never the layout. */
  readonly corner: Point;
  /** The selected form of the explained place, absent when the place is not in the input. */
  readonly explained: { readonly rect: Rect | undefined; readonly verdict: Verdict };
}

export function draw(context: CanvasRenderingContext2D, scene: Scene): void {
  const { canvas } = context;
  const { solution, scale, corner, explained } = scene;
  const ratio = window.devicePixelRatio;
  canvas.width = Math.round(canvas.clientWidth * ratio);
  canvas.height = Math.round(canvas.clientHeight * ratio);

  context.setTransform(ratio * scale, 0, 0, ratio * scale, -ratio * corner.x, -ratio * corner.y);
  drawGround(context);

  context.setTransform(ratio, 0, 0, ratio, -ratio * corner.x, -ratio * corner.y);
  for (const { at } of hiddenPlaces(solution)) drawSpeck(context, at);
  for (const { variant } of solution.layout.values()) {
    if (variant) drawMarker(context, variant);
  }
  if (explained.rect) drawExplained(context, solution.layout, explained.rect, explained.verdict);
}

/** The hidden places and where they are: the centre of the dot, the last form they tried. */
export function* hiddenPlaces({ items, layout }: Solution): Generator<{ name: string; at: Point }> {
  for (const { id, variants } of items.values()) {
    if (layout.get(id)?.variant) continue;
    const [dot] = variants.at(-1)!.boxes;
    yield { name: id, at: { x: dot.x + dot.width / 2, y: dot.y + dot.height / 2 } };
  }
}

function drawGround(context: CanvasRenderingContext2D): void {
  context.fillStyle = TOWN;
  context.beginPath();
  context.roundRect(0, 0, WORLD.width, WORLD.height, 40);
  context.fill();
  context.strokeStyle = STREET;
  context.lineWidth = 9;
  context.stroke(STREETS);
  context.strokeStyle = WATER;
  context.lineWidth = 34;
  context.stroke(RIVER);
}

function drawSpeck(context: CanvasRenderingContext2D, { x, y }: Point): void {
  context.fillStyle = SPECK;
  context.beginPath();
  context.arc(x, y, 2, 0, 2 * Math.PI);
  context.fill();
}

function drawMarker(context: CanvasRenderingContext2D, marker: Marker): void {
  const { form, place, boxes } = marker;
  const [{ x, y, width, height }] = boxes;
  if (form !== "icon" && form !== "dot") {
    context.fillStyle = "#fff";
    context.beginPath();
    context.roundRect(x, y, width, height, 5);
    context.fill();
    context.fillStyle = INK;
    context.font = FONT;
    context.textAlign = "left";
    context.textBaseline = "middle";
    const nameX = form === "name right" ? x + ICON + NAME_INSET : x + NAME_INSET;
    context.fillText(place.name, nameX, y + height / 2 + 0.5);
  }

  const iconX = form === "name left" ? x + width - ICON : x;
  const size = form === "dot" ? width : ICON;
  context.fillStyle = place.kind.colour;
  context.beginPath();
  context.roundRect(iconX, y, size, size, form === "dot" ? size / 2 : 5);
  context.fill();
  if (form !== "dot") {
    context.fillStyle = "#fff";
    context.font = LETTER_FONT;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(place.kind.letter, iconX + ICON / 2, y + ICON / 2 + 0.5);
  }
}

function drawExplained(
  context: CanvasRenderingContext2D,
  layout: Layout<Marker>,
  rect: Rect,
  verdict: Verdict,
): void {
  if (verdict.kind === "blocked") {
    const { threshold } = verdict;
    context.fillStyle = `${EXPLAINED}2e`;
    context.fillRect(
      rect.x - threshold,
      rect.y - threshold,
      rect.width + 2 * threshold,
      rect.height + 2 * threshold,
    );
    for (const blocker of verdict.blockers) {
      const placed = layout.get(blocker)?.variant;
      if (placed) outline(context, placed.boxes[0], INK);
    }
  }
  if (verdict.kind !== "chosen") context.setLineDash([5, 3]);
  outline(context, rect, EXPLAINED);
}

/** Drawn inside the rectangle, so that it takes no more room than the layout gave it. */
function outline(context: CanvasRenderingContext2D, rect: Rect, colour: string): void {
  context.strokeStyle = colour;
  context.lineWidth = 2;
  context.strokeRect(rect.x + 1, rect.y + 1, rect.width - 2, rect.height - 2);
}
