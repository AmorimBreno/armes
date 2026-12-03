import { parseIso, floorMinute, MINUTE } from "./time.mjs";
import { currentState } from "./ticket.mjs";

export function buildReport(tickets, config, now) {
  const nowMs = typeof now === "number" ? now : parseIso(now);
  if (Number.isNaN(nowMs)) throw new RangeError("now inválido");
  return tickets
    .filter((t) => t.createdAt <= nowMs)
    .map((t) => {
      const { priority, status } = currentState(t, nowMs);
      return {
        id: t.id,
        priority,
        status,
        createdAt: new Date(t.createdAt).toISOString(),
        ageMinutes: Math.floor((floorMinute(nowMs) - floorMinute(t.createdAt)) / MINUTE),
      };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1));
}
