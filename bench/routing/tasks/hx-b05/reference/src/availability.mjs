import { overlapsHalfOpen, closedToHalfOpen } from "./ranges.mjs";

// `range` é meio-aberto [start, end) (noites start .. end-1). Devolve "overlap", "maintenance" ou null.
export function conflict(room, range, store, maintenance, ignoreId = null) {
  for (const b of store.byRoom(room)) {
    if (b.id !== ignoreId && overlapsHalfOpen(range, b)) return "overlap";
  }
  for (const w of maintenance.byRoom(room)) {
    if (overlapsHalfOpen(range, closedToHalfOpen(w))) return "maintenance";
  }
  return null;
}
