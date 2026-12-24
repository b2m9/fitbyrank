import type { Item, Rect } from "../src/index.js";

export interface Point {
  readonly x: number;
  readonly y: number;
}

interface Kind {
  readonly letter: string;
  /** Carries a white letter, so it needs a contrast of 4.5 with white. */
  readonly colour: string;
  readonly priority: number;
  readonly count: number;
  /** Each one names up to `STEMS.length` places, so `count` can't exceed their product. */
  readonly suffixes: readonly string[];
}

export interface Place {
  /** Unique in town, so it serves as the item's id. */
  readonly name: string;
  readonly nameWidth: number;
  readonly kind: Kind;
  /** Where it stands in the world, before zooming. */
  readonly at: Point;
}

/** What each rank of a place looks like, in order. */
export const FORMS = ["name right", "name left", "icon", "dot"] as const;

/** Every form takes a single box. */
export interface Marker {
  readonly form: (typeof FORMS)[number];
  readonly place: Place;
  readonly boxes: readonly [Rect];
}

export const WORLD = { width: 1400, height: 1000 };
export const ICON = 18;
const DOT = 8;
export const NAME_INSET = 4;

const KINDS: readonly Kind[] = [
  { letter: "S", colour: "#1f4e9c", priority: 6, count: 14, suffixes: ["Station"] },
  { letter: "M", colour: "#7a3b8f", priority: 5, count: 22, suffixes: ["Museum"] },
  { letter: "P", colour: "#2c6e3f", priority: 4, count: 50, suffixes: ["Park", "Garden"] },
  { letter: "C", colour: "#9a4a12", priority: 3, count: 70, suffixes: ["Café", "Tea Room"] },
  {
    letter: "B",
    colour: "#a32a45",
    priority: 2,
    count: 90,
    suffixes: ["Books", "Bakery", "Bikes"],
  },
  { letter: "F", colour: "#256a78", priority: 1, count: 54, suffixes: ["Fountain", "Pump"] },
];

const STEMS =
  `Alderwick Ambleby Bramblow Brindle Cawdry Corrin Dapplemere Dunnock Eskerby Fallowell Fennick
  Garrowby Gillam Hazelrigg Hobbin Inglemoor Jessamy Kettleby Larkham Linnet Marrow Mossop Netherby
  Oakhanger Orrin Pellow Quillby Rookhope Rushmere Sallow Skelbeck Tansy Thistledon Tolliver Umberly
  Vennick Wexcombe Whinfell Yarrowby Zennor`.split(/\s+/);

/** The same 300 places on every load. `measure` gives a name's width in pixels. */
export function buildTown(measure: (name: string) => number): Place[] {
  const random = seededRandom(7);
  // The mean of two draws makes the middle of town denser than its edges.
  const coordinate = (size: number) => ((random() + random()) / 2) * size;

  return KINDS.flatMap((kind) => {
    const names = kind.suffixes.flatMap((suffix) => STEMS.map((stem) => `${stem} ${suffix}`));
    return names.slice(0, kind.count).map((name) => ({
      name,
      nameWidth: Math.ceil(measure(name)),
      kind,
      at: { x: coordinate(WORLD.width), y: coordinate(WORLD.height) },
    }));
  });
}

/** Where a place rests at this zoom, in whole pixels and before panning. */
export function anchorOf({ at }: Place, scale: number): Point {
  return { x: Math.round(at.x * scale), y: Math.round(at.y * scale) };
}

/** Lays a place out around its anchor, moved by a whole-pixel `offset`. */
export function itemOf(
  place: Place,
  scale: number,
  offset: Point,
  required: boolean,
): Item<Marker> {
  const anchor = anchorOf(place, scale);
  const x = anchor.x + offset.x;
  const y = anchor.y + offset.y;
  const icon = { x: x - ICON / 2, y: y - ICON / 2, width: ICON, height: ICON };
  const dot = { x: x - DOT / 2, y: y - DOT / 2, width: DOT, height: DOT };
  const width = ICON + NAME_INSET + place.nameWidth + NAME_INSET;
  return {
    id: place.name,
    priority: place.kind.priority,
    required,
    variants: [
      { form: "name right", place, boxes: [{ ...icon, width }] },
      { form: "name left", place, boxes: [{ ...icon, x: icon.x + ICON - width, width }] },
      { form: "icon", place, boxes: [icon] },
      { form: "dot", place, boxes: [dot] },
    ],
  };
}

/** Mulberry32. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), state | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 2 ** 32;
  };
}
