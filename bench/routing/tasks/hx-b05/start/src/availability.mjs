import { overlaps } from "./ranges.mjs";

// Devolve "overlap", "maintenance" ou null.
export function conflict(room, range, store, maintenance, ignoreId = null) {
  for (const b of store.byRoom(room)) {
    if (b.id !== ignoreId && overlaps(range, b)) return "overlap";
  }
  for (const w of maintenance.byRoom(room)) {
    if (overlaps(range, w)) return "maintenance";
  }
  return null;
}
