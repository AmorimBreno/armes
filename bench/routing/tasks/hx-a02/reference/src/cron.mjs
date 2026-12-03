const LIM = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DOW = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

function val(tok, i) {
  let n;
  if (/^\d+$/.test(tok)) n = Number(tok);
  else if (i === 3 && MON.includes(tok.toUpperCase())) n = MON.indexOf(tok.toUpperCase()) + 1;
  else if (i === 4 && DOW.includes(tok.toUpperCase())) n = DOW.indexOf(tok.toUpperCase());
  else throw new Error("valor inválido: " + tok);
  if (n < LIM[i][0] || n > LIM[i][1]) throw new Error("fora do limite: " + tok);
  return n;
}

function field(src, i) {
  const [lo, hi] = LIM[i];
  const set = new Set();
  for (const item of src.split(",")) {
    const m = /^([^/]+)(?:\/(\d+))?$/.exec(item);
    if (!m) throw new Error("item inválido: " + item);
    const step = m[2] === undefined ? 1 : Number(m[2]);
    if (step < 1) throw new Error("passo inválido");
    let a, b;
    if (m[1] === "*") { a = lo; b = i === 4 ? 6 : hi; }
    else if (m[1].includes("-")) {
      const p = m[1].split("-");
      if (p.length !== 2) throw new Error("faixa inválida");
      a = val(p[0], i); b = val(p[1], i);
      if (a > b) throw new Error("faixa invertida");
    } else {
      a = val(m[1], i);
      b = m[2] === undefined ? a : hi;
    }
    for (let v = a; v <= b; v += step) set.add(i === 4 ? v % 7 : v);
  }
  return set;
}

export function parseCron(expr) {
  if (typeof expr !== "string") throw new Error("expr");
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) throw new Error("precisa de 5 campos");
  const sets = parts.map((p, i) => field(p, i));
  return { min: sets[0], hour: sets[1], dom: sets[2], mon: sets[3], dow: sets[4], domStar: parts[2].startsWith("*"), dowStar: parts[4].startsWith("*") };
}

export function dayMatches(c, y, mo, d, wd) {
  if (!c.mon.has(mo)) return false;
  const a = c.dom.has(d), b = c.dow.has(wd);
  return c.domStar || c.dowStar ? a && b : a || b;
}

export function nextRun(expr, from) {
  const c = parseCron(expr);
  const t0 = from.getTime();
  const start = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const limit = Date.UTC(from.getUTCFullYear() + 10, from.getUTCMonth(), from.getUTCDate());
  const hours = [...c.hour].sort((x, y) => x - y), mins = [...c.min].sort((x, y) => x - y);
  for (let day = start.getTime(); day <= limit; day += 86400000) {
    const dt = new Date(day);
    if (!dayMatches(c, dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), dt.getUTCDay())) continue;
    for (const h of hours) for (const m of mins) {
      const t = day + h * 3600000 + m * 60000;
      if (t > t0) return new Date(t);
    }
  }
  return null;
}
