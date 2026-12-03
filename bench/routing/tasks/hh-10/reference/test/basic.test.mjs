import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.mjs";
import { loadTickets } from "../src/ticket.mjs";
import { buildReport } from "../src/report.mjs";
import { createCalendar } from "../src/calendar.mjs";
import { TicketError } from "../src/errors.mjs";

const pol = { calendar: "c", firstResponse: 60, resolution: 480 };
const cfg = loadConfig({ calendars: [{ id: "c", utcOffsetMin: -180, hours: { mon: [["09:00", "18:00"]] }, holidays: ["2024-05-13"] }], policies: { P1: pol, P2: pol, P3: pol, P4: pol } });

test("calendar opens in local time", () => {
  const cal = cfg.calendars.get("c");
  assert.equal(cal.isOpen(Date.parse("2024-05-06T12:00:00Z")), true);  // 09:00 local
  assert.equal(cal.isOpen(Date.parse("2024-05-06T11:59:00Z")), false);
  assert.equal(cal.isOpen(Date.parse("2024-05-13T15:00:00Z")), false); // feriado
  assert.equal(cal.isOpen(Date.parse("2024-05-07T15:00:00Z")), false); // terça fechada
});

test("loadTickets validates", () => {
  assert.throws(() => loadTickets([{ id: "a", events: [{ at: "2024-05-06T12:00:00Z", type: "reply", by: "agent" }] }], cfg), TicketError);
  const t = loadTickets([{ id: "a", events: [{ at: "2024-05-06T12:00:00Z", type: "created", priority: "P3" }] }], cfg);
  assert.equal(t[0].createdAt, Date.parse("2024-05-06T12:00:00Z"));
});

test("report rows", () => {
  const t = loadTickets([{ id: "a", events: [{ at: "2024-05-06T12:00:00Z", type: "created", priority: "P3" }, { at: "2024-05-06T13:00:00Z", type: "status", status: "pending_customer" }] }], cfg);
  const rows = buildReport(t, cfg, "2024-05-06T14:30:20Z");
  assert.equal(rows[0].status, "pending_customer");
  assert.equal(rows[0].ageMinutes, 150);
});

test("createCalendar rejects bad window", () => {
  assert.throws(() => createCalendar({ id: "x", hours: { mon: [["10:00", "09:00"]] } }));
});
