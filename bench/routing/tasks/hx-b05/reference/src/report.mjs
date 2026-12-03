import { monthDays } from "./dates.mjs";
import { clipHalfOpen, lengthOfHalfOpen, closedToHalfOpen } from "./ranges.mjs";

export function occupancy(room, ym, store, maintenance) {
  const { first, last } = monthDays(ym);
  const month = { start: first, end: last + 1 };
  const days = lengthOfHalfOpen(month);
  const blockedDays = new Set();
  for (const w of maintenance.byRoom(room)) {
    const c = clipHalfOpen(closedToHalfOpen(w), month);
    if (c) for (let d = c.start; d < c.end; d++) blockedDays.add(d);
  }
  const blocked = blockedDays.size;
  let nights = 0;
  for (const b of store.byRoom(room)) {
    const c = clipHalfOpen(b, month);
    if (c) nights += lengthOfHalfOpen(c);
  }
  const available = days - blocked;
  const rate = available > 0 ? Math.round((nights / available) * 10000) / 10000 : 0;
  return { nights, available, rate };
}
