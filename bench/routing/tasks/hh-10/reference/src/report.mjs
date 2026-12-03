import { parseIso, floorMinute, MINUTE } from "./time.mjs";
import { currentState } from "./ticket.mjs";
import { computeSla } from "./sla.mjs";

const CLOCKS = ["firstResponse", "resolution"];

function publicClock({ state, target, elapsed, remaining, dueAt }) {
  return { state, target, elapsed, remaining, dueAt };
}

export function buildReport(tickets, config, now) {
  const nowMs = typeof now === "number" ? now : parseIso(now);
  if (Number.isNaN(nowMs)) throw new RangeError("now inválido");
  const items = tickets
    .filter((t) => t.createdAt <= nowMs)
    .map((t) => {
      const { priority, status } = currentState(t, nowMs);
      const sla = computeSla(t, config, nowMs);
      const clocks = CLOCKS.map((k) => sla[k]);
      const atRisk = clocks.some((c) => c.state === "running" && c.elapsed * 4 >= c.target * 3);
      const group = clocks.some((c) => c.state === "breached") ? 0 : atRisk ? 1 : clocks.some((c) => c.state === "running" || c.state === "paused") ? 2 : 3;
      const live = clocks.filter((c) => !c.stopped).map((c) => c.remaining);
      const key = group === 3 || !live.length ? Infinity : Math.min(...live);
      const row = {
        id: t.id,
        priority,
        status,
        createdAt: new Date(t.createdAt).toISOString(),
        ageMinutes: Math.floor((floorMinute(nowMs) - floorMinute(t.createdAt)) / MINUTE),
        sla: { firstResponse: publicClock(sla.firstResponse), resolution: publicClock(sla.resolution) },
        atRisk,
      };
      return { row, group, key };
    });
  items.sort((a, b) => a.group - b.group || (a.key === b.key ? 0 : a.key < b.key ? -1 : 1) || (a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0));
  return items.map((i) => i.row);
}

export function summarize(rows) {
  const zero = () => ({ running: 0, paused: 0, met: 0, breached: 0 });
  const out = { tickets: rows.length, firstResponse: zero(), resolution: zero(), atRisk: 0 };
  for (const r of rows) {
    for (const k of CLOCKS) out[k][r.sla[k].state]++;
    if (r.atRisk) out.atRisk++;
  }
  return out;
}
