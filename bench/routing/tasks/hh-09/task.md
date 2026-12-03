We keep re-implementing "ranges of keys -> value" logic by hand (feature-flag rollouts by user-id range, price bands, maintenance windows) and getting the boundaries wrong. I want one solid primitive: an `IntervalMap` in `src/intervalmap.mjs` (default export is not needed, just `export class IntervalMap`).

It maps half-open numeric intervals `[lo, hi)` to values. API:

- `new IntervalMap({ equals = Object.is } = {})`
- `assign(lo, hi, value)`: set every point in `[lo, hi)` to `value`, overwriting whatever was there. `value === undefined` means "no value" (clears the range).
- `update(lo, hi, fn)`: for every maximal piece of `[lo, hi)` that is either (a part of) one existing entry or a gap, call `fn(oldValue, pieceLo, pieceHi)` (`oldValue` is `undefined` for gaps), in ascending order, and store what it returns (`undefined` clears).
- `get(x)`: the value at point `x`, or `undefined`.
- `entries()`: array of `[lo, hi, value]`, ascending.
- `gaps(lo, hi)`: array of `[lo, hi]` pieces of `[lo, hi)` that have no value.
- `slice(lo, hi)`: a new `IntervalMap` (same `equals`) holding only what lies inside `[lo, hi)`, clipped.
- `size`: number of entries.

Please read `README.md` first: it pins down the invariants (canonical form, infinities, errors, atomicity of `update`) and those are exactly where hand-rolled versions go wrong. `test/` has a few happy-path tests; the real use will hit many more edge cases (random sequences of operations mixed together, touching and overlapping ranges, unbounded ranges, custom `equals`).

No dependencies, Node 22, ESM.
