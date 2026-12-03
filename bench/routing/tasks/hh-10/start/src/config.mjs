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
  return { calendars };
}
