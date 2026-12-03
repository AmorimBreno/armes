import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(1103);
const ri = (n) => Math.floor(R() * n);
const pick = (a) => a[ri(a.length)];
// ---------- oráculo independente
const fm = new Map();
const ldate = (ms, tz) => { let f = fm.get(tz); if (!f) fm.set(tz, f = new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })); return f.format(ms); };
const sc = new Map();
function oStart(date, tz) {
  const k = tz + date; if (sc.has(k)) return sc.get(k);
  const [y, m, d] = date.split("-").map(Number);
  let t = Date.UTC(y, m - 1, d) - 36 * 3600000;
  while (ldate(t, tz) < date) t += 15 * 60000;
  sc.set(k, t); return t;
}
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const pad = (n) => String(n).padStart(2, "0");
const anchorOf = (a, y, m) => { const mm = ((m - 1) % 12 + 12) % 12 + 1, yy = y + Math.floor((m - 1) / 12); return `${yy}-${pad(mm)}-${pad(Math.min(a, dim(yy, mm)))}`; };
function oCycle(a, date) {
  const [y, m] = date.split("-").map(Number);
  let start = anchorOf(a, y, m); let sm = m;
  if (date < start) { sm = m - 1; start = anchorOf(a, y, sm); }
  return { start, end: anchorOf(a, y, sm + 1) };
}
const nd = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
function rdiv(n, d) { const N = BigInt(n), D = BigInt(d); const a = N < 0n ? -N : N; const q = (2n * a + D) / (2n * D); return Number(N < 0n ? -q : q); }
function oAlloc(total, w) {
  const S = w.reduce((a, b) => a + b, 0); if (!S) return w.map(() => 0);
  const base = w.map((x) => Math.floor(x * total / S)); let left = total - base.reduce((a, b) => a + b, 0);
  const order = w.map((x, i) => [(x * total) % S, i]).sort((p, q) => q[0] - p[0] || p[1] - q[1]);
  for (const [, i] of order) { if (left-- > 0) base[i]++; }
  return base;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 20000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const imp = (p) => import(pathToFileURL(resolve(p)).href);
  const tzm = await imp("src/tz.mjs"), cyc = await imp("src/cycles.mjs"), mon = await imp("src/money.mjs"), pro = await imp("src/proration.mjs"), inv = await imp("src/invoice.mjs");
  const ZONES = [["UTC", 2024], ["America/New_York", 2024], ["Europe/Lisbon", 2024], ["Australia/Sydney", 2024], ["Australia/Lord_Howe", 2024], ["America/Sao_Paulo", 2018], ["America/Havana", 2022], ["Asia/Kolkata", 2024], ["Pacific/Auckland", 2024], ["Asia/Beirut", 2023], ["America/Santiago", 2022], ["Asia/Tehran", 2021]];
  // 1. início do dia
  for (const [tz, yr] of ZONES) {
    for (let d = 0; d < 366; d += (tz === "UTC" ? 40 : 1)) {
      const dt = new Date(Date.UTC(yr, 0, 1 + d)); const ds = dt.toISOString().slice(0, 10);
      const got = tzm.startOfLocalDay(ds, tz), exp = oStart(ds, tz);
      if (got !== exp) fail(`startOfLocalDay(${ds}, ${tz}) = ${new Date(got).toISOString()}, esperado ${new Date(exp).toISOString()}`);
    }
  }
  // 2. ciclos
  for (let i = 0; i < 3000; i++) {
    const a = 1 + ri(31), y = pick([2023, 2024, 2025]), m = 1 + ri(12), d = 1 + ri(dim(y, m));
    const ds = `${y}-${pad(m)}-${pad(d)}`;
    const got = cyc.cycleFor(a, ds), exp = oCycle(a, ds);
    if (!same(got, exp)) fail(`cycleFor(${a}, ${ds}) = ${JSON.stringify(got)}, esperado ${JSON.stringify(exp)}`);
  }
  for (let a = 28; a <= 31; a++) for (const ds of ["2024-01-31", "2024-02-29", "2024-03-30", "2024-03-31", "2024-04-30", "2023-02-28", "2023-03-29", "2024-12-31", "2025-01-01"]) {
    if (!same(cyc.cycleFor(a, ds), oCycle(a, ds))) fail(`cycleFor(${a}, ${ds}) divergiu`);
  }
  // 3. money
  for (const [n, d] of [[5, 2], [-5, 2], [7, 2], [-7, 2], [1, 2], [-1, 2], [0, 5], [-0, 5], [-3, 6], [3, 6], [-9, 6], [10, 4], [-10, 4], [123456789, 7], [-123456789, 7]]) {
    const got = mon.roundDiv(n, d); if (!Object.is(got, rdiv(n, d)) && !(got === 0 && rdiv(n, d) === 0)) fail(`roundDiv(${n}, ${d}) = ${got}, esperado ${rdiv(n, d)}`);
    if (Object.is(got, -0)) fail("roundDiv devolveu -0");
  }
  for (let i = 0; i < 2000; i++) { const n = ri(2000001) - 1000000, d = 1 + ri(40); const g = mon.roundDiv(n, d); if (g !== rdiv(n, d) || Object.is(g, -0)) fail(`roundDiv(${n}, ${d}) = ${g}, esperado ${rdiv(n, d)}`); }
  for (let i = 0; i < 500; i++) { const w = Array.from({ length: 1 + ri(6) }, () => (R() < 0.25 ? 0 : ri(500))), tot = ri(100000); const g = mon.allocate(tot, w), e = oAlloc(tot, w); if (!same(g, e)) fail(`allocate(${tot}, ${w}) = ${g}, esperado ${e}`); }
  // 4. pró-rata
  const bounds = (a, tz, at) => { const date = ldate(at, tz); const c = oCycle(a, date); return { date, ...c, total: nd(c.end) - nd(c.start), rem: nd(c.end) - nd(date) }; };
  for (let i = 0; i < 2500; i++) {
    const [tz, yr] = pick(ZONES), a = pick([1, 1, 15, 28, 29, 30, 31, 1 + ri(31)]);
    const at = Date.UTC(yr, 0, 1) + ri(366 * 24 * 12) * 300000;
    const price = pick([0, 1, 199, 999, 2999, 1000 + ri(100000)]), np = ri(200000);
    const b = bounds(a, tz, at);
    const cb = pro.cycleBounds(a, tz, at);
    if (cb.start !== b.start || cb.end !== b.end || cb.startMs !== oStart(b.start, tz) || cb.endMs !== oStart(b.end, tz)) fail(`cycleBounds(${a}, ${tz}, ${new Date(at).toISOString()}) = ${JSON.stringify(cb)}`);
    const exp = rdiv(price * b.rem, b.total), got = pro.prorateRemaining(price, a, tz, at);
    if (got !== exp) fail(`prorateRemaining(${price}, ${a}, ${tz}, ${new Date(at).toISOString()}) = ${got}, esperado ${exp}`);
    const q = pro.quoteChange({ oldPriceCents: price, newPriceCents: np, anchorDay: a, tz }, at);
    const ec = rdiv(-price * b.rem, b.total), eh = rdiv(np * b.rem, b.total);
    if (q.credit !== ec + 0 || q.charge !== eh || q.net !== ec + eh || Object.is(q.credit, -0)) fail(`quoteChange(${price}->${np}, ${a}, ${tz}, ${new Date(at).toISOString()}) = ${JSON.stringify(q)}, esperado ${ec}/${eh}`);
  }
  // 5. fatura
  for (let i = 0; i < 1500; i++) {
    const lines = Array.from({ length: 1 + ri(6) }, (_, k) => ({ desc: "l" + k, cents: R() < 0.25 ? -ri(5000) : ri(20000) }));
    const dbps = pick([0, 0, 500, 1000, 1250, 3333, 10000]), tbps = pick([0, 0, 500, 1825, 2750]);
    const got = inv.buildInvoice({ lines: structuredClone(lines), discountBps: dbps, taxBps: tbps });
    const pos = lines.map((l) => (l.cents > 0 ? l.cents : 0)), psum = pos.reduce((a, b) => a + b, 0);
    const disc = dbps ? rdiv(psum * dbps, 10000) : 0, parts = dbps ? oAlloc(disc, pos) : lines.map(() => 0);
    const sub = lines.reduce((a, l) => a + l.cents, 0), net = sub - disc, tax = rdiv(net * tbps, 10000);
    const exp = { lines: lines.map((l, k) => ({ desc: l.desc, cents: l.cents, discountCents: parts[k] })), subtotal: sub, discount: disc, net, tax, total: net + tax };
    if (!same(JSON.parse(JSON.stringify(got)), JSON.parse(JSON.stringify(exp)))) fail(`buildInvoice(${JSON.stringify(lines)}, ${dbps}, ${tbps}) = ${JSON.stringify(got)}, esperado ${JSON.stringify(exp)}`);
  }
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
