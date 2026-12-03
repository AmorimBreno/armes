# shop

Tiny order API. Everything goes through `App.handle(Request) -> Response`.

Routes:

- `POST /orders` body `{"items": [{"sku": str, "qty": int >= 1}, ...]}` (1 to 20 items) -> `201 {"id", "status": "pending", "total_cents", "items"}`. Reserves stock, emits `order.created`.
- `POST /orders/{id}/pay` body `{"token": str}` -> `200 {"id", "status": "paid", "charge_id", ...}`. Charges the gateway, emits `order.paid`. A gateway decline is `402 payment_declined`; a gateway timeout is `502 gateway_timeout` and leaves no trace (stock, order status and events are rolled back to before the request).
- `GET /orders/{id}` -> `200 order`.

Errors are `{"error": <code>, "message": str}`. Orders belong to `request.account`; other accounts get `404 not_found`. Header names are case-insensitive.

## Idempotency

Applies to `POST` requests on existing routes only. `GET` and unknown routes ignore the `Idempotency-Key` header entirely (an unknown route is `404 not_found` and leaves no idempotency state).

**Key.** 1 to 255 characters, each in the printable ASCII range `!` (0x21) to `~` (0x7E). Anything else (including an empty value) is `400 invalid_idempotency_key`; that response is not stored and nothing is executed.

**Scope and fingerprint.** A record is identified by `(account, key)`. Two requests are "the same request" when method, path and body are equal; JSON object key order inside the body does not matter, list order does.

**Lifecycle for a given `(account, key)`:**

1. *Unseen (or expired)*: the key is reserved as in-flight and the request runs normally.
2. *Completed, same request, not expired*: the stored response (status, body, headers) is returned without running anything again (no stock, gateway or event side effects), with the extra header `Idempotent-Replay: true`. The returned body must be a copy: callers mutating a response must never alter later replays or the stored record.
3. *Same key, different request* (whether the first is in-flight or completed): `422 idempotency_key_reuse`, nothing is executed, the stored record is untouched.
4. *In-flight, same request* (a duplicate arriving while the first is still executing, including re-entrantly from inside the gateway call or from another thread): `409 request_in_progress` with header `Retry-After: 1`. It must not block waiting for the first and must not run anything.

**What is stored.** When the first execution finishes with a status below 500, that response is stored (4xx included: a `409 out_of_stock` is replayed even if stock has been replenished since). When it finishes with 5xx (gateway timeout, unexpected exception turned into `500 internal`) nothing is stored and the key is released, so a retry with the same key runs as a brand-new request.

**Expiry.** A completed record is valid for 86400 seconds after the moment it completed, measured with the app clock (`now - completed_at < 86400` is still valid; at exactly 86400 it is expired). An expired key is treated as unseen and its record is replaced by the new execution.

The first execution's own response carries no `Idempotent-Replay` header.

## Layout

- `shop/http.py` request/response types, routing, error mapping
- `shop/orders.py` order use cases
- `shop/payments.py` gateway interface and payment errors
- `shop/inventory.py` stock reservation
- `shop/events.py` outbox
- `shop/store.py` in-memory state with snapshot transactions
- `shop/clock.py`, `shop/errors.py`, `shop/app.py` (wiring)
