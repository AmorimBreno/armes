const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

const FIELDS = [
  { min: 0, max: 59 },
  { min: 0, max: 23 },
  { min: 1, max: 31 },
  { min: 1, max: 12, names: MONTH_NAMES, nameBase: 1 },
  { min: 0, max: 7, names: DAY_NAMES, nameBase: 0 },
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

const toTime = (date) => {
  const t = date instanceof Date ? date.getTime() : date;
  if (typeof t !== 'number' || Number.isNaN(new Date(t).getTime())) throw new RangeError('data inválida');
  return t;
};

function value(tok, f) {
  if (tok === '') throw new SyntaxError('item vazio');
  let v;
  if (/^\d+$/.test(tok)) {
    v = Number(tok);
  } else {
    const idx = f.names ? f.names.indexOf(tok.toUpperCase()) : -1;
    if (idx === -1) throw new SyntaxError(`valor desconhecido: ${tok}`);
    v = idx + f.nameBase;
  }
  if (v < f.min || v > f.max) throw new SyntaxError(`valor fora da faixa: ${tok}`);
  return v;
}

function parseField(text, f) {
  const set = new Set();
  for (const item of text.split(',')) {
    if (item === '') throw new SyntaxError('item vazio');
    const slashParts = item.split('/');
    if (slashParts.length > 2) throw new SyntaxError('mais de um "/" no item');
    const [rangePart, stepPart] = slashParts;
    let step = 1;
    if (stepPart !== undefined) {
      if (!/^\d+$/.test(stepPart) || Number(stepPart) === 0) throw new SyntaxError(`passo inválido: ${stepPart}`);
      step = Number(stepPart);
    }
    let lo;
    let hi;
    if (rangePart === '*') {
      lo = f.min;
      hi = f.max;
    } else {
      const dashParts = rangePart.split('-');
      if (dashParts.length > 2) throw new SyntaxError('mais de um "-" no item');
      if (dashParts.length === 2) {
        lo = value(dashParts[0], f);
        hi = value(dashParts[1], f);
        if (lo > hi) throw new SyntaxError(`intervalo invertido: ${rangePart}`);
      } else {
        lo = value(rangePart, f);
        hi = stepPart !== undefined ? f.max : lo;
      }
    }
    for (let v = lo; v <= hi; v += step) set.add(v);
  }
  return [...set].sort((a, b) => a - b);
}

export function parseCron(expr) {
  if (typeof expr !== 'string') throw new SyntaxError('expressão cron deve ser string');
  let text = expr.trim();
  if (text.startsWith('@')) {
    const macro = MACROS[text.toLowerCase()];
    if (!macro) throw new SyntaxError(`macro desconhecida: ${text}`);
    text = macro;
  }
  const parts = text.split(/\s+/);
  if (parts.length !== 5) throw new SyntaxError(`esperados 5 campos, obtidos ${parts.length}`);
  const [minF, hourF, domF, monF, dowF] = parts;
  const weekdays = parseField(dowF, FIELDS[4]).map((v) => (v === 7 ? 0 : v));
  return {
    minutes: parseField(minF, FIELDS[0]),
    hours: parseField(hourF, FIELDS[1]),
    days: parseField(domF, FIELDS[2]),
    months: parseField(monF, FIELDS[3]),
    weekdays: [...new Set(weekdays)].sort((a, b) => a - b),
    daysRestricted: !domF.startsWith('*'),
    weekdaysRestricted: !dowF.startsWith('*'),
  };
}

const toParsed = (expr) => (typeof expr === 'string' ? parseCron(expr) : expr);

function dayOk(p, dom, dow) {
  const a = p.days.includes(dom);
  const b = p.weekdays.includes(dow);
  return p.daysRestricted && p.weekdaysRestricted ? a || b : a && b;
}

export function matches(expr, date) {
  const p = toParsed(expr);
  const d = new Date(toTime(date));
  return (
    p.minutes.includes(d.getUTCMinutes()) &&
    p.hours.includes(d.getUTCHours()) &&
    p.months.includes(d.getUTCMonth() + 1) &&
    dayOk(p, d.getUTCDate(), d.getUTCDay())
  );
}

function nextFrom(p, fromMs) {
  const start = Math.floor(fromMs / 60000) * 60000 + 60000;
  const s0 = new Date(start);
  const limit = Date.UTC(
    s0.getUTCFullYear() + 8,
    s0.getUTCMonth(),
    s0.getUTCDate(),
    s0.getUTCHours(),
    s0.getUTCMinutes(),
  );
  let cur = start;
  while (cur <= limit) {
    const d = new Date(cur);
    const Y = d.getUTCFullYear();
    const Mo = d.getUTCMonth();
    const D = d.getUTCDate();
    const H = d.getUTCHours();
    if (!p.months.includes(Mo + 1)) {
      cur = Date.UTC(Y, Mo + 1, 1);
      continue;
    }
    if (!dayOk(p, D, d.getUTCDay())) {
      cur = Date.UTC(Y, Mo, D + 1);
      continue;
    }
    if (!p.hours.includes(H)) {
      cur = Date.UTC(Y, Mo, D, H + 1);
      continue;
    }
    const nm = p.minutes.find((x) => x >= d.getUTCMinutes());
    if (nm === undefined) {
      cur = Date.UTC(Y, Mo, D, H + 1);
      continue;
    }
    return Date.UTC(Y, Mo, D, H, nm);
  }
  return null;
}

export function nextRun(expr, from = Date.now()) {
  const r = nextFrom(toParsed(expr), toTime(from));
  return r === null ? null : new Date(r);
}

export function nextRuns(expr, from, count) {
  if (!Number.isInteger(count) || count < 0) throw new RangeError('count deve ser inteiro ≥ 0');
  const p = toParsed(expr);
  const out = [];
  let cur = toTime(from ?? Date.now());
  while (out.length < count) {
    const r = nextFrom(p, cur);
    if (r === null) break;
    out.push(new Date(r));
    cur = r;
  }
  return out;
}
