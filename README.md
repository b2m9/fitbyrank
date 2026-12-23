# @b2m9/variant-declutter

Deterministic progressive decluttering: **labels that degrade gracefully instead of vanishing.**

> **Status: in design.** Nothing is published and there is nothing to install yet. The API is still being worked out.

Dense interfaces rarely have only two choices for an item: show it or hide it. A map label, a diagram annotation, or a dashboard marker usually has several acceptable forms, such as icon plus label, icon only, a dot, and hidden. `variant-declutter` will pick one of those forms for every item. Each item brings a priority and a ranked list of already-measured rectangles; items are resolved in a canonical priority order, and each one gets the first variant that doesn't collide with a higher-priority choice. Items keep their identity and degrade in place: they never merge or move.

The point is determinism and explainability. Shuffling the input array changes nothing, ties break by stable ID rather than by render order, and every rejected variant names the items that blocked it. The selection is deliberately greedy: it promises that declared priority wins predictably, not that it finds the densest possible layout.

It is a pure TypeScript core with no rendering, measurement, or framework coupling, meant for maps, floorplans, diagrams, charts, and dense dashboards.

## License

MIT © 2026 Bob Massarczyk
