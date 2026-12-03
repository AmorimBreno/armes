# streamkit

Tiny event-based stream helpers. Run tests with `node --test`.

## Public behaviour that must not change

- `runJobs(jobs, { concurrency = 1, batchSize = 0 })` -> Promise. `jobs` are functions returning values or promises. Resolves with the array of results in job order (or an array of arrays of size `batchSize` when `batchSize > 0`, last one possibly shorter). Rejects with the first (in job order) error.
- `stats(stream)` -> Promise of `{ count, sum, min, max }` over numeric items (`min`/`max` are `null` when empty).
- `logTo(stream, write)` -> Promise<number>; calls `write("[<index>] <JSON.stringify(item)>")` for each item, index starts at 0; resolves with the number of lines.
- `collect(stream)` -> Promise of array of all items.

## Emitter

`on`, `once`, `off`, `emit` (returns whether anyone listened; emitting `"error"` with no listener throws the error) and `listenerCount`.
