import { monthDays } from "./dates.mjs";
import { clip, lengthOf } from "./ranges.mjs";

export function occupancy(room, ym, store, maintenance) {
  const { first, last } = monthDays(ym);
  const month = { start: first, end: last };
  const days = lengthOf(month);
  let blocked = 0;
  for (const w of maintenance.byRoom(room)) {
    const c = clip(w, month);
    if (c) blocked += lengthOf(c);
  }
  let nights = 0;
  for (const b of store.byRoom(room)) {
    const c = clip(b, month);
    if (c) nights += lengthOf(c);
  }
  const available = days - blocked;
  const rate = available > 0 ? Math.round((nights / available) * 10000) / 10000 : 0;
  return { nights, available, rate };
}
