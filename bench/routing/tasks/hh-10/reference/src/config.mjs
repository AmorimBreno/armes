import { ConfigError } from "./errors.mjs";
import { createCalendar } from "./calendar.mjs";

export const PRIORITIES = ["P1", "P2", "P3", "P4"];

export function loadConfig(raw) {
  if (!raw || !Array.isArray(raw.calendars) || raw.calendars.length === 0) throw new ConfigError("calendars");
  const calendars = new Map();
  for (const c of raw.calendars) {
    const cal = createCalendar(c);
    if (calendars.has(cal.id)) throw new ConfigError(`calendário repetido: ${cal.id}`);
    calendars.set(cal.id, cal);
  }
  if (!raw.policies || typeof raw.policies !== "object") throw new ConfigError("policies");
  const policies = {};
  for (const p of PRIORITIES) {
    const pol = raw.policies[p];
    if (!pol || typeof pol !== "object") throw new ConfigError(`policy ${p} ausente`);
    if (!calendars.has(pol.calendar)) throw new ConfigError(`policy ${p}: calendário inexistente`);
    for (const k of ["firstResponse", "resolution"]) {
      if (!Number.isInteger(pol[k]) || pol[k] <= 0) throw new ConfigError(`policy ${p}.${k}`);
    }
    policies[p] = { calendar: calendars.get(pol.calendar), firstResponse: pol.firstResponse, resolution: pol.resolution };
  }
  return { calendars, policies };
}
