import { toDay } from "./dates.mjs";

// Uma reserva guarda `start` = dia do check-in e `end` = dia do check-out.
// As noites ocupadas são start .. end-1 (a noite do dia `end` é livre).
export function createStore() {
  const byId = new Map();
  let seq = 0;
  return {
    add({ room, from, to, guest }) {
      const start = toDay(from);
      const end = toDay(to);
      if (!(end > start)) return null;
      const rec = { id: `b${++seq}`, room, guest, start, end };
      byId.set(rec.id, rec);
      return rec;
    },
    get: (id) => byId.get(id),
    remove: (id) => byId.delete(id),
    byRoom: (room) => [...byId.values()].filter((b) => b.room === room),
  };
}
