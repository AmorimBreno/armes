import { toDay } from "./dates.mjs";

// Janela de manutenção: intervalo fechado [start, end] (inclui o último dia).
export function loadMaintenance(list = []) {
  const windows = list.map((w) => ({ room: w.room, start: toDay(w.from), end: toDay(w.to) }));
  return { byRoom: (room) => windows.filter((w) => w.room === room) };
}
