// Datas de calendário "AAAA-MM-DD" (sem hora nem fuso) e dias úteis.

const DAY_MS = 86400000;
const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export class DateError extends RangeError {
  constructor(message) { super(message); this.name = 'DateError'; }
}

export function parseDate(s) {
  const m = typeof s === 'string' ? RE.exec(s) : null;
  if (!m) throw new DateError(`data inválida: ${s}`);
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) throw new DateError(`data inválida: ${s}`);
  return { y, m: mo, d };
}

export function isValidDate(s) {
  try { parseDate(s); return true; } catch { return false; }
}

/** Dias desde 1970-01-01. */
export function toDayNumber(s) {
  const { y, m, d } = parseDate(s);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function fromDayNumber(n) {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(s, n) {
  if (!Number.isInteger(n)) throw new DateError('n deve ser inteiro');
  return fromDayNumber(toDayNumber(s) + n);
}

export function diffDays(a, b) {
  return toDayNumber(b) - toDayNumber(a);
}

/** 0 = domingo … 6 = sábado */
export function weekday(s) {
  return (((toDayNumber(s) + 4) % 7) + 7) % 7;
}

function holidaySet(holidays) {
  if (holidays instanceof Set) return holidays;
  return new Set(holidays ?? []);
}

export function isBusinessDay(s, holidays = []) {
  const w = weekday(s);
  return w !== 0 && w !== 6 && !holidaySet(holidays).has(s);
}

export function nextBusinessDay(s, holidays = []) {
  const hs = holidaySet(holidays);
  let d = addDays(s, 1);
  while (!isBusinessDay(d, hs)) d = addDays(d, 1);
  return d;
}

/**
 * O n-ésimo dia útil depois de `s` (sexta + 1 = segunda; sábado + 1 = segunda).
 * n = 0 devolve `s` se for dia útil, senão o próximo dia útil.
 */
export function addBusinessDays(s, n, holidays = []) {
  if (!Number.isInteger(n) || n < 0) throw new DateError('n deve ser inteiro >= 0');
  const hs = holidaySet(holidays);
  if (n === 0) return isBusinessDay(s, hs) ? s : nextBusinessDay(s, hs);
  let d = s;
  let left = n;
  while (left > 0) {
    d = addDays(d, 1);
    if (isBusinessDay(d, hs)) left--;
  }
  return d;
}

/** Quantidade de dias úteis no intervalo (a, b]. */
export function businessDaysBetween(a, b, holidays = []) {
  const hs = holidaySet(holidays);
  const start = toDayNumber(a), end = toDayNumber(b);
  if (end <= start) return 0;
  let count = 0;
  for (let n = start + 1; n <= end; n++) if (isBusinessDay(fromDayNumber(n), hs)) count++;
  return count;
}

/** "2024-03-05" → "05/03/2024" */
export function formatDateBR(s) {
  const { y, m, d } = parseDate(s);
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

/** Converte um instante (ms) para a data local de Brasília (UTC−3, sem horário de verão). */
export function dateOfInstant(ms) {
  return new Date(ms - 3 * 3600000).toISOString().slice(0, 10);
}
