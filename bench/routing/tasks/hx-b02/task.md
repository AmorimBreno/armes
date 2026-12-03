Our little `streamkit` library is built on our own `Emitter` (`on('data')` / `on('end')` / `on('error')` plus `pause()`/`resume()` for backpressure). It's been a constant source of bugs (lost errors, reordering when `map` runs concurrently). I want it migrated to async iterators instead of event wiring.

Acceptance criteria:

- Every stream (`fromArray`, `map`, `filter`, `batch`, `take`) is an object with `[Symbol.asyncIterator]()` (so `for await` works) and no longer needs `.on('data')`, `.start()`, `pause()` or `resume()`.
- **Order** is preserved. `map(stream, fn, { concurrency })` may run up to `concurrency` calls of `fn` at once, but results come out in input order.
- **Backpressure** is pull based: nothing runs ahead of the consumer by more than `concurrency` items (counting items whose `fn` was started but not yet delivered). For `fromArray`, items that are functions are called lazily, only when the consumer pulls.
- **Errors**: if an item (or its `fn`) fails, the consumer receives all earlier items, then the `for await` throws that same error; no `unhandledRejection`s may leak from calls that were in flight. The upstream chain gets closed.
- **Closing**: `break`, `take`, or an error must close the upstream; `fromArray(items, { onClose })` calls `onClose` exactly once when an iteration that started finishes for any reason (end, break, error).
- `batch(stream, n)` yields arrays of `n` (last one may be smaller); if upstream fails, the incomplete batch is dropped and the error is thrown.
- `Emitter` keeps working as before and gets a new `iterate(name, { highWaterMark = Infinity, endEvent = "end", errorEvent = "error" })` that returns an async iterator. Listeners are registered when `iterate` is *called* (not on first `next()`), values come out in emit order, an emitted `endEvent` ends iteration after the buffered values, an emitted `errorEvent` makes the iterator throw that error after the buffered values, and if more than `highWaterMark` values are buffered it throws a `RangeError` (after delivering what was already buffered). Breaking out / `return()` removes all listeners it added.
- Rewrite `collect`, `stats`, `logTo` and `runJobs` on top of the new streams. Their results and log lines must stay exactly as documented in the README.
- Update the tests in `test/` to the new API. No dependencies.
