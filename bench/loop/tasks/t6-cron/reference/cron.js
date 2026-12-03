function field(s, min, max, name, seven) {
  const set = new Set(); let star = false;
  if (s === "") throw new SyntaxError(name);
  for (const part of s.split(",")) {
    const m = part.match(/^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/);
    if (!m) throw new SyntaxError(name + ": " + part);
    let a, b; const step = m[4] === undefined ? 1 : +m[4];
    if (m[4] !== undefined && step === 0) throw new SyntaxError("passo 0");
    if (m[1] === "*") { a = min; b = max; if (s === "*") star = true; }
    else { a = +m[2]; b = m[3] === undefined ? (m[4] === undefined ? a : max) : +m[3]; }
    const hi = seven ? 7 : max;
    if (a < min || b > hi || a > b) throw new SyntaxError(name + " faixa");
    for (let v = a; v <= b; v += step) set.add(seven && v === 7 ? 0 : v);
  }
  return { set, star };
}
export function nextRun(expr, from) {
  if (typeof expr !== "string") throw new SyntaxError("expr");
  const p = expr.trim().split(/\s+/);
  if (p.length !== 5) throw new SyntaxError("campos");
  const mi = field(p[0], 0, 59, "minuto"), ho = field(p[1], 0, 23, "hora"), dm = field(p[2], 1, 31, "dia"), mo = field(p[3], 1, 12, "mês"), dw = field(p[4], 0, 6, "dow", true);
  let t = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), from.getUTCHours(), from.getUTCMinutes()) + 60000;
  const limit = t + 8 * 366 * 86400000;
  while (t <= limit) {
    const x = new Date(t);
    if (!mo.set.has(x.getUTCMonth() + 1)) { t = Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 1); continue; }
    const domOk = dm.set.has(x.getUTCDate()), dowOk = dw.set.has(x.getUTCDay());
    const dayOk = (!dm.star && !dw.star) ? (domOk || dowOk) : (domOk && dowOk);
    if (!dayOk) { t = Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate() + 1); continue; }
    if (!ho.set.has(x.getUTCHours())) { t = Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate(), x.getUTCHours() + 1); continue; }
    if (!mi.set.has(x.getUTCMinutes())) { t += 60000; continue; }
    return x;
  }
  throw new RangeError("sem execução em 8 anos");
}
