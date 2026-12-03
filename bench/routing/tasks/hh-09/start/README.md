# intervalmap

Maps half-open intervals `[lo, hi)` of numbers to values.

## Invariants

1. **Canonical form.** `entries()` is sorted, entries never overlap, no entry is empty (`lo < hi`), and two entries that touch (`a.hi === b.lo`) never hold equal values (as decided by `equals`): they are merged into one entry. When entries merge, the value object of the left one is kept. A freshly built map and a map that went through any sequence of operations covering the same points with equal values have identical `entries()`.
2. Values are never `undefined` inside the map; `undefined` is "no value".
3. `lo` and `hi` may be `-Infinity` / `Infinity` (`[-Infinity, Infinity)` is the whole line). `-0` is normalised to `0` everywhere (arguments, entries, pieces passed to `update`, `gaps`).
4. Point lookup: `get(x)` is the value of the entry with `lo <= x < hi`. Because intervals are half-open, `get(Infinity)` is always `undefined`; `get(-Infinity)` is the value of an entry starting at `-Infinity` if any. `get(NaN)` is `undefined` (does not throw).
5. Argument errors: for `assign`, `update`, `gaps`, `slice`: non-number or `NaN` bounds throw `TypeError`; `lo > hi` throws `RangeError`; `lo === hi` is a valid empty range (`assign`/`update` do nothing and `update` calls `fn` zero times; `gaps` is `[]`; `slice` is an empty map). `update` with a non-function throws `TypeError`.
6. `update` is **atomic**: all calls to `fn` happen before the map is modified; if `fn` throws, the error propagates and the map is unchanged. The pieces are computed from the map as it was before the call (the callback must not see its own effects). Pieces are split only at existing entry boundaries and at `lo`/`hi` (so two adjacent entries with different values are different pieces; consecutive gaps never happen because gaps are maximal).
7. `entries()` / `gaps()` return fresh arrays; mutating them never affects the map.
8. `equals` is only ever called with two defined values.
