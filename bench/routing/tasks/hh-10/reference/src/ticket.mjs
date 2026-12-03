import { TicketError } from "./errors.mjs";
import { PRIORITIES } from "./config.mjs";
import { parseIso, floorMinute } from "./time.mjs";

const STATUSES = ["open", "pending_customer", "resolved"];

function normalizeEvent(raw, idx) {
  if (!raw || typeof raw !== "object") throw new TicketError("evento inválido");
  const at = parseIso(raw.at);
  if (Number.isNaN(at)) throw new TicketError("at inválido");
  switch (raw.type) {
    case "created":
      if (!PRIORITIES.includes(raw.priority)) throw new TicketError("priority inválida");
      return { at, idx, type: "created", priority: raw.priority };
    case "reply":
      if (raw.by !== "agent" && raw.by !== "customer") throw new TicketError("by inválido");
      return { at, idx, type: "reply", by: raw.by };
    case "status":
      if (!STATUSES.includes(raw.status)) throw new TicketError("status inválido");
      return { at, idx, type: "status", status: raw.status };
    case "priority":
      if (!PRIORITIES.includes(raw.priority)) throw new TicketError("priority inválida");
      return { at, idx, type: "priority", priority: raw.priority };
    default:
      throw new TicketError(`tipo de evento desconhecido: ${raw.type}`);
  }
}

export function loadTickets(raw, config) {
  if (!Array.isArray(raw)) throw new TicketError("tickets deve ser lista");
  const seen = new Set();
  return raw.map((t) => {
    if (!t || typeof t.id !== "string" || !t.id) throw new TicketError("id inválido");
    if (seen.has(t.id)) throw new TicketError(`id repetido: ${t.id}`);
    seen.add(t.id);
    if (!Array.isArray(t.events)) throw new TicketError("events inválido");
    const events = t.events.map(normalizeEvent).sort((a, b) => a.at - b.at || a.idx - b.idx);
    if (!events.length || events[0].type !== "created") throw new TicketError("primeiro evento deve ser created");
    if (events.slice(1).some((e) => e.type === "created")) throw new TicketError("created repetido");
    return { id: t.id, createdAt: events[0].at, events };
  });
}

// estado do ticket no instante `nowMs` (eventos com minuto <= minuto de now)
export function currentState(ticket, nowMs) {
  const limit = floorMinute(nowMs);
  let priority = null, status = "open";
  for (const e of ticket.events) {
    if (floorMinute(e.at) > limit) break;
    if (e.type === "created" || e.type === "priority") priority = e.priority;
    else if (e.type === "status") status = e.status;
  }
  return { priority, status };
}
