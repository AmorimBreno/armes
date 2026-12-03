Two bugs reported by the front desk in the booking module (`src/inventory.mjs` is the entry point):

1. Back-to-back stays get rejected: a guest checks out on the 10th and the next guest wants to check in on the 10th, same room, and `book()` says `overlap`.
2. The April occupancy report for room 101 showed 103%. It should never be over 100%.

I looked at every file in `src/` and each one looks right on its own, so I'm not sure where to fix it. Please find the root cause and fix it properly (don't just patch the symptoms, there are other places affected that I haven't noticed yet). Existing tests must still pass; the behaviour documented in the README must hold.
