const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DAY = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MACROS = { "@hourly": "0 * * * *", "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@weekly": "0 0 * * 0", "@monthly": "0 0 1 * *", "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *" };
const bad = (m) => { throw new SyntaxError(m); };
function value(tok, names, offset, lo, hi) {
  let v;
  if (/^\d+$/.test(tok)) v = +tok;
  else if (names && names.includes(tok.toUpperCase())) v = names.indexOf(tok.toUpperCase()) + offset;
  else bad(`valor inválido: ${tok}`);
  if (v < lo || v > hi) bad(`fora da faixa: ${tok}`);
  return v;
}
function field(text, { names, offset = 0, lo, hi }) {
  const out = new Set();
  if (text === "") bad("campo vazio");
  for (const item of text.split(",")) {
    if (!item) bad("item vazio");
    const [range, stepStr, extra] = item.split("/");
    if (extra !== undefined) bad("passo duplicado");
    let step = 1;
    if (stepStr !== undefined) { if (!/^\d+$/.test(stepStr) || +stepStr < 1) bad("passo inválido"); step = +stepStr; }
    let a, b;
    if (range === "*") { a = lo; b = hi; }
    else if (range.includes("-")) {
      const parts = range.split("-"); if (parts.length !== 2) bad("intervalo inválido");
      a = value(parts[0], names, offset, lo, hi); b = value(parts[1], names, offset, lo, hi); if (a > b) bad("intervalo invertido");
    } else { a = value(range, names, offset, lo, hi); b = stepStr !== undefined ? hi : a; }
    for (let x = a; x <= b; x += step) out.add(x);
  }
  return [...out].sort((x, y) => x - y);
}
export function parseCron(expr) {
  if (typeof expr !== "string") bad("expressão deve ser string");
  let e = expr.trim();
  if (e.startsWith("@")) { e = MACROS[e.toLowerCase()] ?? bad("atalho desconhecido"); }
  const f = e.split(/\s+/);
  if (f.length !== 5) bad("esperados 5 campos");
  const dow = field(f[4], { names: DAY, offset: 0, lo: 0, hi: 7 }).map((d) => d % 7);
  return {
    minutes: field(f[0], { lo: 0, hi: 59 }), hours: field(f[1], { lo: 0, hi: 23 }),
    dom: field(f[2], { lo: 1, hi: 31 }), months: field(f[3], { names: MON, offset: 1, lo: 1, hi: 12 }),
    dow: [...new Set(dow)].sort((x, y) => x - y), domStar: f[2].startsWith("*"), dowStar: f[4].startsWith("*"),
  };
}
function dayOk(c, y, mo, d) {
  if (!c.months.includes(mo + 1)) return false;
  const wd = new Date(Date.UTC(y, mo, d)).getUTCDay();
  const dm = c.dom.includes(d), dw = c.dow.includes(wd);
  return !c.domStar && !c.dowStar ? dm || dw : dm && dw;
}
export function matches(expr, date) {
  const c = parseCron(expr);
  return dayOk(c, date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) && c.hours.includes(date.getUTCHours()) && c.minutes.includes(date.getUTCMinutes());
}
export function nextRun(expr, from) {
  const c = parseCron(expr);
  const start = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const fromMin = Math.floor(from.getTime() / 60000);
  for (let i = 0; i < 8 * 366; i++) {
    const day = new Date(start + i * 86400000);
    const y = day.getUTCFullYear(), mo = day.getUTCMonth(), d = day.getUTCDate();
    if (!dayOk(c, y, mo, d)) continue;
    for (const h of c.hours) for (const m of c.minutes) {
      const t = Date.UTC(y, mo, d, h, m);
      if (t / 60000 > fromMin) return new Date(t);
    }
  }
  return null;
}
export function nextRuns(expr, from, n) {
  const out = []; let cur = from;
  for (let i = 0; i < n; i++) { const r = nextRun(expr, cur); if (!r) break; out.push(r); cur = r; }
  return out;
}
