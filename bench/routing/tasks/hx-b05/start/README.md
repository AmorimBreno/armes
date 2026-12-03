# hotel-inventory

In-memory room booking. `node --test` runs the tests.

## Domain rules

- A booking has `from` (check-in) and `to` (check-out) as `YYYY-MM-DD`. The guest occupies (and pays for) the **nights** `from` .. `to - 1`. The night of the `to` day is not occupied, so another guest can check in that day. `to` must be after `from`.
- Maintenance windows in `data/maintenance.json` (`{room, from, to}`) **include the last day**: a window `2024-04-10`..`2024-04-12` blocks the nights of the 10th, 11th and 12th.
- A stay is refused with reason `overlap` if any of its nights is already booked in the same room, or `maintenance` if any of its nights falls in a maintenance window (`overlap` is checked first).
- Price: each night costs `rate`, except Friday and Saturday nights which cost `weekendRate` (weekday of the night's date).
- `occupancy(room, "YYYY-MM")` = booked nights that fall in that month / (days of the month - days of that month blocked by maintenance; a day covered by two overlapping windows counts once), rounded to 4 decimals (`Math.round(x * 10000) / 10000`); `0` if nothing is available. Returns `{nights, available, rate}`.
- `extend(id, newTo)` makes the stay longer (`newTo` must be after the current `to`); only the new nights are checked, against the other bookings and maintenance. Same result shape as `book`.
- `cancel(id)` frees the nights.

## API

`createInventory({rooms: [{id, rate, weekendRate}], maintenance: [...]})` returns `{book, extend, cancel, invoice, occupancy}`.

- `book({room, from, to, guest})` -> `{ok: true, id, nights, total}` or `{ok: false, reason}` where reason is `invalid` (bad dates, unknown room), `overlap` or `maintenance`.
- `invoice(id)` -> `{nights, total}` or `null` for unknown id.
