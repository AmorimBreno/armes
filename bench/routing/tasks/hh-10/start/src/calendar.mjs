import { ConfigError } from "./errors.mjs";
import { MINUTE } from "./time.mjs";

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function parseHM(s) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(s));
  if (!m) throw new ConfigError(`horário inválido: ${s}`);
  const h = +m[1], mi = +m[2];
  if (h === 24 && mi === 0) return 1440;
  if (h > 23 || mi > 59) throw new ConfigError(`horário inválido: ${s}`);
  return h * 60 + mi;
}

export function createCalendar(raw) {
  if (!raw || typeof raw.id !== "string" || !raw.id) throw new ConfigError("calendar.id");
  const off = raw.utcOffsetMin ?? 0;
  if (!Number.isInteger(off) || off < -720 || off > 840) throw new ConfigError("utcOffsetMin");
  const windows = DAYS.map(() => []);
  for (const [day, list] of Object.entries(raw.hours || {})) {
    const idx = DAYS.indexOf(day);
    if (idx < 0 || !Array.isArray(list)) throw new ConfigError(`dia inválido: ${day}`);
    for (const w of list) {
      if (!Array.isArray(w) || w.length !== 2) throw new ConfigError("janela inválida");
      const [a, b] = [parseHM(w[0]), parseHM(w[1])];
      if (a >= b) throw new ConfigError("janela vazia ou invertida");
      windows[idx].push([a, b]);
    }
  }
  const holidays = new Set();
  for (const h of raw.holidays || []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(h) || Number.isNaN(Date.parse(h))) throw new ConfigError(`feriado inválido: ${h}`);
    holidays.add(h);
  }
  return {
    id: raw.id,
    utcOffsetMin: off,
    isOpen(ms) {
      const local = new Date(ms + off * MINUTE);
      if (holidays.has(local.toISOString().slice(0, 10))) return false;
      const t = local.getUTCHours() * 60 + local.getUTCMinutes();
      return windows[local.getUTCDay()].some(([a, b]) => a <= t && t < b);
    },
  };
}
