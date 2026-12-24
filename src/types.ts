/** An axis-aligned rectangle. `x` and `y` are its lowest corner; the unit is the caller's. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** One form an item can take, extended by whatever the caller needs to draw it. */
export interface Variant {
  /** The room it takes: at least one rectangle, and they may overlap each other. */
  readonly boxes: readonly Rect[];
}

/** Something to place in one of its variants. */
export interface Item<V extends Variant = Variant> {
  /** Unique among the items. Breaks priority ties, ascending by UTF-16 code unit. */
  readonly id: string;

  /**
   * The acceptable forms, most preferred first. They may differ in content,
   * size, position and number of boxes.
   */
  readonly variants: readonly V[];

  /** Higher is resolved first. Defaults to 0. */
  readonly priority?: number;

  /**
   * Never hidden: resolved before every item that is not required, and placed
   * in its last variant when none fits. Needs at least one variant.
   */
  readonly required?: boolean;
}

/** Why a rank was rejected. The two lists share no id, and at least one is not empty. */
export interface Rejection {
  /** The id of every item placed before it that it collided with at `gap`, in resolution order. */
  readonly blockers: readonly string[];

  /**
   * The id of every item placed before it that it cleared at `gap` but not at
   * `gap + margin`, in resolution order. Always empty for a rank that did not need the margin.
   */
  readonly withinMargin: readonly string[];
}

/** What was decided for one item, and why. */
export interface Selection<V extends Variant = Variant> {
  /** The caller's own object, not a copy. `undefined` when the item is hidden. */
  readonly variant: V | undefined;

  /** Index into the item's `variants`. `variants.length` means hidden. */
  readonly rank: number;

  /** One entry for each rank before the chosen one, so its length is `rank`. */
  readonly rejected: readonly Rejection[];

  /**
   * The id of every item placed before it that `variant` collides with at
   * `gap`, in resolution order. Only a required item that fits nowhere has any.
   */
  readonly overlaps: readonly string[];
}

/** Every item's selection by id, iterating in resolution order. */
export type Layout<V extends Variant = Variant> = ReadonlyMap<string, Selection<V>>;

export interface DeclutterOptions {
  /** The `gap` in the collision rule that `declutter` documents. Defaults to 0. */
  readonly gap?: number;

  /**
   * Makes an item earn its way back up. A variant ranked above the item's
   * previous rank must not collide at `gap + margin`; holding a rank or
   * dropping to a lower one needs only `gap`. Required items ignore the margin,
   * since holding one back could force it, or one after it, to collide.
   *
   * `previous` is usually the last layout. It is a hint: an id it lacks needs
   * no margin, and any numbers yield a valid layout. Start from an empty map
   * again when ranks change meaning, as with a different variant list.
   */
  readonly hysteresis?: {
    readonly previous: ReadonlyMap<string, { readonly rank: number }>;
    readonly margin: number;
  };
}
