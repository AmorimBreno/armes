import { weekday } from "./dates.mjs";

// Soma as noites start .. end-1.
export function priceStay(room, start, end) {
  let total = 0;
  let nights = 0;
  for (let d = start; d < end; d++) {
    const wd = weekday(d);
    total += wd === 5 || wd === 6 ? room.weekendRate : room.rate;
    nights++;
  }
  return { nights, total };
}
