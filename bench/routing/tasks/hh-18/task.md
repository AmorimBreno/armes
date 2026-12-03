Our mobile clients retry POSTs on flaky networks, and we've had customers double-charged and double-ordered. Please add `Idempotency-Key` support to the shop API (the `shop/` package, entry point `App.handle`).

The full behaviour is specified in the "Idempotency" section of README.md. It's long on purpose: the edge cases (what gets stored, what gets released, concurrent duplicates, key reuse with a different request, expiry) are exactly what bit us in the previous attempt, so read it carefully and implement what it says rather than what Stripe does.

Acceptance:
- everything in that README section works through `App.handle`, for `POST /orders` and `POST /orders/{id}/pay`;
- requests without the header behave exactly as today;
- existing tests still pass and you add tests for the new behaviour under `tests/`;
- standard library only.
