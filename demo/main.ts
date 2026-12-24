import { declutter, type Layout, type Rect } from "../src/index.js";
import { draw, FONT, hiddenPlaces, type Solution, verdictOf } from "./draw.js";
import { anchorOf, buildTown, FORMS, itemOf, type Marker, type Point, WORLD } from "./town.js";

const WOBBLE_INTERVAL = 100;
const ARROW_STEP = 40;
const DRAG_THRESHOLD = 4;
const SPECK_REACH = 6;
/** A hidden place near the middle of town. */
const FIRST_EXPLAINED = "Fennick Bakery";
const REST: Point = { x: 0, y: 0 };

function element<E extends HTMLElement>(selector: string, type: new () => E): E {
  const found = document.querySelector(selector);
  if (!(found instanceof type)) throw new Error(`The page has no ${selector}`);
  return found;
}

const map = element("#map", HTMLCanvasElement);
const zoom = element("#zoom", HTMLInputElement);
const gap = element("#gap", HTMLInputElement);
const margin = element("#margin", HTMLInputElement);
const shuffle = element("#shuffle", HTMLButtonElement);
const wobble = element("#wobble", HTMLInputElement);
const cull = element("#cull", HTMLInputElement);
const chooser = element("#place", HTMLSelectElement);
const requirement = element("#required", HTMLInputElement);
const rankInputs = FORMS.map((_, rank) => element(`#rank-${rank}`, HTMLInputElement));

function show(selector: string, text: string): void {
  element(selector, HTMLElement).textContent = text;
}

const context = map.getContext("2d")!;
context.font = FONT;
const town = buildTown((name) => context.measureText(name).width);

let scale = zoom.valueAsNumber;
/** The point of the zoomed town at the top left of the view, in whole pixels. */
let corner: Point = { x: 0, y: 0 };
let offsets: ReadonlyMap<string, Point> = new Map();
const required = new Set<string>();

let solution: Solution = {
  items: new Map(),
  gap: 0,
  margin: 0,
  previous: new Map(),
  layout: new Map(),
};
/** The same items without hysteresis, for comparison. */
let plain: Layout<Marker> = new Map();
let counts = { withMargin: 0, withoutMargin: 0, zoomingIn: 0, panning: 0 };

/** Every id in both layouts whose rank differs. */
function countChanges(before: Layout, after: Layout): number {
  let changes = 0;
  for (const [id, { rank }] of after) {
    const previous = before.get(id);
    if (previous && previous.rank !== rank) changes++;
  }
  return changes;
}

/** Those of them that dropped to a lower rank. */
function countDemotions(before: Layout, after: Layout): number {
  return [...after].filter(([id, { rank }]) => rank > (before.get(id)?.rank ?? rank)).length;
}

/**
 * Replaces both layouts and returns how many places changed rank in each. The
 * caller says what that means: only it knows what caused the call.
 */
function solve() {
  // Culling goes by the resting anchor, so a wobble never changes the input.
  const view = { ...corner, width: map.clientWidth, height: map.clientHeight };
  const input = cull.checked
    ? town.filter((place) => contains(view, anchorOf(place, scale)))
    : town;
  const items = input.map((place) =>
    itemOf(place, scale, offsets.get(place.name) ?? REST, required.has(place.name)),
  );
  const call = { gap: gap.valueAsNumber, margin: margin.valueAsNumber, previous: solution.layout };
  const layout = declutter(items, { gap: call.gap, hysteresis: call });
  const withMargin = countChanges(solution.layout, layout);
  solution = { items: new Map(items.map((item) => [item.id, item])), ...call, layout };

  const plainLayout = declutter(items, { gap: call.gap });
  const withoutMargin = countChanges(plain, plainLayout);
  plain = plainLayout;
  return { withMargin, withoutMargin };
}

/** For a change of the places or the rules, after which the counts so far mean nothing. */
function edit(): void {
  solve();
  counts = { withMargin: 0, withoutMargin: 0, zoomingIn: 0, panning: 0 };
  forgetShuffle();
  render();
}

/** What the last shuffle showed is about the scene it repeated. */
function forgetShuffle(): void {
  show("#by-package", "");
  show("#by-list", "");
}

function wobbleStep(): void {
  offsets = new Map(town.map(({ name }) => [name, { x: randomStep(), y: randomStep() }]));
  const changes = solve();
  counts.withMargin += changes.withMargin;
  counts.withoutMargin += changes.withoutMargin;
  render();
}

function randomStep(): number {
  return Math.floor(Math.random() * 3) - 1;
}

/** Repeats the call on screen with nothing but the array order changed. */
function repeatShuffled(): void {
  const items = [...solution.items.values()];
  const shuffled = [...items];
  for (let last = shuffled.length - 1; last > 0; last--) {
    const other = Math.floor(Math.random() * (last + 1));
    [shuffled[last], shuffled[other]] = [shuffled[other]!, shuffled[last]!];
  }
  const options = { gap: solution.gap, hysteresis: solution };
  // First come, first served is the same call with the priority taken from the array order.
  const firstCome = (list: typeof items) =>
    declutter(
      list.map((item, index) => ({ ...item, priority: -index })),
      options,
    );
  const byPackage = countChanges(solution.layout, declutter(shuffled, options));
  const byList = countChanges(firstCome(items), firstCome(shuffled));
  show("#by-package", `${byPackage} of ${items.length} changed`);
  show("#by-list", `${byList} of ${items.length} changed`);
}

function contains(rect: Rect, { x, y }: Point): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
}

function middle(): Point {
  return { x: map.clientWidth / 2, y: map.clientHeight / 2 };
}

/** Keeps the view on whole pixels and its middle in town. */
function moveCorner({ x, y }: Point): void {
  const { x: halfWidth, y: halfHeight } = middle();
  corner = {
    x: Math.round(Math.min(Math.max(x, -halfWidth), WORLD.width * scale - halfWidth)),
    y: Math.round(Math.min(Math.max(y, -halfHeight), WORLD.height * scale - halfHeight)),
  };
}

function centreOn({ x, y }: Point): void {
  moveCorner({ x: x - middle().x, y: y - middle().y });
}

function panTo(point: Point): void {
  moveCorner(point);
  if (cull.checked) counts.panning += solve().withMargin;
  render();
}

/** For a move of the view that is no pan. Its changes aren't counted. */
function reframe(): void {
  if (cull.checked) solve();
  render();
}

/** Zooms around a point of the view, which stays where it is. */
function zoomTo(next: number, around: Point): void {
  const clamped = Math.min(Math.max(next, Number(zoom.min)), Number(zoom.max));
  if (clamped === scale) return;
  const growth = clamped / scale;
  scale = clamped;
  zoom.value = String(scale);
  moveCorner({
    x: (corner.x + around.x) * growth - around.x,
    y: (corner.y + around.y) * growth - around.y,
  });
  const before = solution.layout;
  solve();
  // Zooming out makes less room, so only a demotion on the way in is a surprise.
  if (growth > 1) counts.zoomingIn += countDemotions(before, solution.layout);
  forgetShuffle();
  render();
}

/** The place drawn under a point of the view, or the hidden one whose speck is near it. */
function placeAt(view: Point): string | undefined {
  const point = { x: view.x + corner.x, y: view.y + corner.y };
  let hit: string | undefined;
  for (const [name, { variant }] of solution.layout) {
    // Only required places overlap, and the last one is drawn on top.
    if (variant && contains(variant.boxes[0], point)) hit = name;
  }
  if (hit) return hit;

  let reach = SPECK_REACH;
  for (const { name, at } of hiddenPlaces(solution)) {
    const distance = Math.hypot(at.x - point.x, at.y - point.y);
    if (distance > reach) continue;
    reach = distance;
    hit = name;
  }
  return hit;
}

function explain(name: string): void {
  chooser.value = name;
  rankInputs[0]!.checked = true;
}

function toggleRequired(name: string): void {
  if (!required.delete(name)) required.add(name);
  edit();
}

function render(): void {
  const explained = chooser.value;
  const rank = rankInputs.findIndex((input) => input.checked);
  const verdicts = FORMS.map((_, row) => verdictOf(solution, explained, row));
  const verdict = verdicts[rank]!;
  const rect = solution.items.get(explained)?.variants[rank]?.boxes[0];
  draw(context, { solution, scale, corner, explained: { rect, verdict } });

  zoom.ariaValueText = `${Math.round(scale * 100)}%`;
  show("#zoom-value", zoom.ariaValueText);
  show("#gap-value", `${solution.gap} px`);
  show("#margin-value", `${solution.margin} px`);
  show("#with-margin", counts.withMargin.toLocaleString("en"));
  show("#without-margin", counts.withoutMargin.toLocaleString("en"));
  show("#zooming-in", counts.zoomingIn.toLocaleString("en"));
  show("#panning", counts.panning.toLocaleString("en"));

  requirement.checked = required.has(explained);
  const shown = solution.layout.get(explained);
  show("#state", shown ? (shown.variant?.form ?? "hidden") : "out of view");
  for (const [row, each] of verdicts.entries()) show(`#verdict-${row}`, each.text);
  show("#blockers", verdict.blockers.join(", ") || "none");
  show("#within-margin", verdict.withinMargin.join(", ") || "none");
}

zoom.addEventListener("input", () => zoomTo(zoom.valueAsNumber, middle()));
gap.addEventListener("input", edit);
margin.addEventListener("input", edit);
cull.addEventListener("change", edit);
shuffle.addEventListener("click", repeatShuffled);

let wobbling: number | undefined;
function toggleWobble(): void {
  clearInterval(wobbling);
  offsets = new Map();
  if (wobble.checked) wobbling = setInterval(wobbleStep, WOBBLE_INTERVAL);
  edit();
}
wobble.addEventListener("change", toggleWobble);

chooser.addEventListener("change", () => {
  const place = town.find(({ name }) => name === chooser.value)!;
  explain(place.name);
  centreOn(anchorOf(place, scale));
  reframe();
});
requirement.addEventListener("change", () => toggleRequired(chooser.value));
for (const input of rankInputs) input.addEventListener("change", render);

const pointOf = (event: MouseEvent): Point => ({ x: event.offsetX, y: event.offsetY });

let press: { readonly at: Point; readonly corner: Point; dragging: boolean } | undefined;
map.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  map.setPointerCapture(event.pointerId);
  press = { at: pointOf(event), corner, dragging: false };
});
map.addEventListener("pointermove", (event) => {
  const at = pointOf(event);
  if (press) {
    const dx = at.x - press.at.x;
    const dy = at.y - press.at.y;
    press.dragging ||= Math.hypot(dx, dy) >= DRAG_THRESHOLD;
    if (press.dragging) panTo({ x: press.corner.x - dx, y: press.corner.y - dy });
    return;
  }
  const name = placeAt(at);
  if (!name || name === chooser.value) return;
  explain(name);
  render();
});
map.addEventListener("pointerup", (event) => {
  const name = press && !press.dragging ? placeAt(pointOf(event)) : undefined;
  press = undefined;
  if (!name) return;
  explain(name);
  toggleRequired(name);
});
map.addEventListener("pointercancel", () => (press = undefined));

map.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    zoomTo(scale * Math.exp(-event.deltaY * 0.002), pointOf(event));
  },
  { passive: false },
);

const ARROWS: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -ARROW_STEP, y: 0 },
  ArrowRight: { x: ARROW_STEP, y: 0 },
  ArrowUp: { x: 0, y: -ARROW_STEP },
  ArrowDown: { x: 0, y: ARROW_STEP },
};
map.addEventListener("keydown", (event) => {
  const step = ARROWS[event.key];
  if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  panTo({ x: corner.x + step.x, y: corner.y + step.y });
});

for (const name of town.map((place) => place.name).sort()) chooser.add(new Option(name));
chooser.value = FIRST_EXPLAINED;
centreOn({ x: (WORLD.width * scale) / 2, y: (WORLD.height * scale) / 2 });
toggleWobble();

new ResizeObserver(() => {
  moveCorner(corner);
  reframe();
}).observe(map);
