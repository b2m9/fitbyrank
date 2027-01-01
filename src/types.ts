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

/** Something to place, in the first of its variants that fits. */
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
   * Always gets `variants[0]`, wherever that is, and still blocks every item
   * that is not pinned. Pinned items may overlap each other.
   */
  readonly pinned?: boolean;
}

/** What was decided for one item, and why. */
export interface Selection<V extends Variant = Variant> {
  /** The caller's own object, not a copy. `undefined` when the item is hidden. */
  readonly variant: V | undefined;

  /** Index into the item's `variants`. `variants.length` means hidden. */
  readonly rank: number;

  /**
   * One entry per rejected rank: `blockedBy[r]` holds the id of every placed
   * item that blocked rank `r`, in resolution order. Its length is `rank`.
   */
  readonly blockedBy: readonly (readonly string[])[];
}

/** Every item's selection by id, iterating in resolution order. */
export type Layout<V extends Variant = Variant> = ReadonlyMap<string, Selection<V>>;

export interface DeclutterOptions {
  /** The `gap` in the collision rule that `declutter` documents. Defaults to 0. */
  readonly gap?: number;

  /**
   * Makes an item earn its way back up. A variant ranked above the item's
   * previous rank must not collide at `gap + margin`; holding a rank or
   * dropping to a lower one needs only `gap`.
   *
   * `previous` is usually the last layout. It is a hint: ids it lacks are
   * unaffected, and any numbers yield a valid layout. Start from an empty map
   * again when ranks change meaning, as with a different variant list.
   */
  readonly hysteresis?: {
    readonly previous: ReadonlyMap<string, { readonly rank: number }>;
    readonly margin: number;
  };
}
