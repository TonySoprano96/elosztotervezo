# Wire-path tracing experiment (isolated prototype)

This experimental module is intentionally not connected to the existing UI or data model.
It only adds new files on the feature branch.

## Input
- `home.pipes`: array of manually drawn pipe segments, each `{ id, a, b }` where a/b are graph node IDs.
- `circuits`: array of `{ id, boardNode, wireCount, targets }`; each target is `{ id, node }`.

## Output
- Per circuit, shortest pipe-segment route to each target.
- Unreachable target IDs listed separately.
- Per-pipe wire-count totals grouped by circuit.

## Limits / safety
- Breadth-first search minimizes number of segments, not physical length.
- No automatic route creation; no edits to the home's pipe data.
- No conductor sizing, voltage-drop, protection, standards-compliance, or installation validation.
- Prototype only; review and integrate separately before production use.
