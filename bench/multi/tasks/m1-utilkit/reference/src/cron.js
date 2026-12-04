// Expressões cron de 5 campos (minuto hora dia mês dia-da-semana), avaliadas em UTC.

const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DOW_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

const FIELDS = [
  { key: 'minutes', min: 0, max: 59 },
  { key: 'hours', min: 0, max: 23 },
  { key: 'days', min: 1, max: 31 },
  { key: 'months', min: 1, max: 12, names: MONTH_NAMES, base: 1 },
  { key: 'weekdays', min: 0, max: 7, names: DOW_NAMES, base: 0 },
];

const MACROS = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
};

function parseValue(tok, f, expr) {
  if (/^\d+$/.test(tok)) {
    const v = Number(tok);
    if (v < f.min || v > f.max) throw new SyntaxError(`valor fora do intervalo em "${expr}": ${tok}`);
    return v;
  }
  if (f.names) {
    const idx = f.names.indexOf(tok.toUpperCase());
    if (idx >= 0) return idx + f.base;
  }
  throw new SyntaxError(`valor inválido em "${expr}": ${tok}`);
}

function parseField(text, f, expr) {
  const values = new Set();
  for (const item of text.split(',')) {
    if (!item) throw new SyntaxError(`item vazio em "${expr}"`);
    const [rangePart, stepPart, extra] = item.split('/');
    if (extra !== undefined) throw new SyntaxError(`passo inválido em "${expr}"`);
    let step = 1;
    if (stepPart !== undefined) {
      if (!/^\d+$/.test(stepPart) || Number(stepPart) === 0) throw new SyntaxError(`passo inválido em "${expr}"`);
      step = Number(stepPart);
    }
    let lo, hi;
    if (rangePart === '*') { lo = f.min; hi = f.max; }
    else if (rangePart.includes('-')) {
      const parts = rangePart.split('-');
      if (parts.length !== 2) throw new SyntaxError(`intervalo inválido em "${expr}"`);
      lo = parseValue(parts[0], f, expr); hi = parseValue(parts[1], f, expr);
      if (lo > hi) throw new SyntaxError(`intervalo invertido em "${expr}"`);
    } else {
      lo = parseValue(rangePart, f, expr);
      hi = stepPart !== undefined ? f.max : lo;
    }
    for (let v = lo; v <= hi; v += step) values.add(v);
  }
  if (f.key === 'weekdays' && values.has(7)) { values.delete(7); values.add(0); }
  return [...values].sort((a, b) => a - b);
}

export function parseCron(expr) {
  if (typeof expr !== 'string') throw new TypeError('expressão deve ser string');
  let src = expr.trim();
  if (src.startsWith('@')) {
    const m = MACROS[src.toLowerCase()];
    if (!m) throw new SyntaxError(`macro desconhecida: ${src}`);
    src = m;
  }
  const parts = src.split(/\s+/);
  if (parts.length !== 5) throw new SyntaxError(`esperados 5 campos em "${expr}"`);
  const out = {};
  FIELDS.forEach((f, i) => { out[f.key] = parseField(parts[i], f, expr); });
  out.daysRestricted = !parts[2].startsWith('*');
  out.weekdaysRestricted = !parts[4].startsWith('*');
  return out;
}

const compiled = new Map();
function compile(expr) {
  if (typeof expr === 'object' && expr !== null) return expr;
  let c = compiled.get(expr);
  if (!c) {
    const p = parseCron(expr);
    c = { ...p, m: new Set(p.minutes), h: new Set(p.hours), dom: new Set(p.days), mon: new Set(p.months), dow: new Set(p.weekdays) };
    compiled.set(expr, c);
  }
  return c;
}

function dayMatches(c, y, mo, d) {
  const dow = new Date(Date.UTC(y, mo, d)).getUTCDay();
  const domOk = c.dom.has(d), dowOk = c.dow.has(dow);
  if (c.daysRestricted && c.weekdaysRestricted) return domOk || dowOk;
  return domOk && dowOk;
}

function toMs(d) {
  const t = d instanceof Date ? d.getTime() : d;
  if (typeof t !== 'number' || Number.isNaN(t)) throw new RangeError('data inválida');
  return t;
}

export function matches(expr, date) {
  const c = compile(expr);
  const d = new Date(toMs(date));
  return c.m.has(d.getUTCMinutes()) && c.h.has(d.getUTCHours()) && c.mon.has(d.getUTCMonth() + 1) &&
    dayMatches(c, d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export function nextRun(expr, from = Date.now()) {
  const c = compile(expr);
  const start = toMs(from);
  let t = Math.floor(start / 60000) * 60000 + 60000;
  const limit = start + 8 * 366 * 86400000;
  let d = new Date(t);
  while (t <= limit) {
    d = new Date(t);
    const y = d.getUTCFullYear(), mo = d.getUTCMonth();
    if (!c.mon.has(mo + 1)) { t = Date.UTC(y, mo + 1, 1); continue; }
    if (!dayMatches(c, y, mo, d.getUTCDate())) { t = Date.UTC(y, mo, d.getUTCDate() + 1); continue; }
    if (!c.h.has(d.getUTCHours())) { t = Date.UTC(y, mo, d.getUTCDate(), d.getUTCHours() + 1); continue; }
    if (!c.m.has(d.getUTCMinutes())) { t += 60000; continue; }
    return d;
  }
  return null;
}

export function nextRuns(expr, from, count) {
  if (!Number.isInteger(count) || count < 0) throw new RangeError('count inválido');
  const out = [];
  let cur = from;
  while (out.length < count) {
    const n = nextRun(expr, cur);
    if (!n) break;
    out.push(n);
    cur = n;
  }
  return out;
}
