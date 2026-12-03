Please convert our callback-based data layer to async/await (Promises), no behaviour changes.

`src/db.mjs`, `src/repo.mjs` and `src/cli.mjs` all use Node-style `(err, result)` callbacks. After the change:

- every function there returns a Promise and takes no callback parameter; errors become rejections with the same messages as before
- nothing in `src/` should keep a `cb`/`callback` parameter or call one
- keep the existing concurrency: independent lookups still run in parallel (the old code did that on purpose, it matters for latency) and a failing first lookup must still prevent the dependent ones from starting
- update the callers and the tests in `test/`
