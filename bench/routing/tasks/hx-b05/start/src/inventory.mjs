import { createStore } from "./booking.mjs";
import { loadMaintenance } from "./maintenance.mjs";
import { conflict } from "./availability.mjs";
import { priceStay } from "./pricing.mjs";
import { toDay } from "./dates.mjs";
import { occupancy as occupancyReport } from "./report.mjs";

export function createInventory({ rooms, maintenance = [] }) {
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const store = createStore();
  const maint = loadMaintenance(maintenance);

  function book({ room, from, to, guest }) {
    const r = roomById.get(room);
    if (!r) return { ok: false, reason: "invalid" };
    const rec = store.add({ room, from, to, guest });
    if (!rec) return { ok: false, reason: "invalid" };
    const why = conflict(room, rec, store, maint, rec.id);
    if (why) {
      store.remove(rec.id);
      return { ok: false, reason: why };
    }
    const q = priceStay(r, rec.start, rec.end);
    return { ok: true, id: rec.id, nights: q.nights, total: q.total };
  }

  function extend(id, newTo) {
    const b = store.get(id);
    if (!b) return { ok: false, reason: "invalid" };
    const end = toDay(newTo);
    if (!(end > b.end)) return { ok: false, reason: "invalid" };
    const why = conflict(b.room, { start: b.end, end }, store, maint, b.id);
    if (why) return { ok: false, reason: why };
    b.end = end;
    const q = priceStay(roomById.get(b.room), b.start, b.end);
    return { ok: true, id: b.id, nights: q.nights, total: q.total };
  }

  const cancel = (id) => store.remove(id);

  function invoice(id) {
    const b = store.get(id);
    if (!b) return null;
    const q = priceStay(roomById.get(b.room), b.start, b.end);
    return { nights: q.nights, total: q.total };
  }

  const occupancy = (room, ym) => occupancyReport(room, ym, store, maint);

  return { book, extend, cancel, invoice, occupancy };
}
