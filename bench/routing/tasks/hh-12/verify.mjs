import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(777);
const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
const pick = (a) => a[Math.floor(R() * a.length)];
const DAY = 1440;
// ---------- oráculo (bitmaps, minuto a minuto)
function oracleRuns(ps, d, b, lo, latest) {
  const hi = latest - d; // último início
  if (hi < lo) return [];
  const N = hi - lo + 1, M = N + d - 1; // minutos relevantes [lo, hi+d)
  const bad = new Int32Array(N + 2);
  const mark = (a, z) => { a = Math.max(a, lo); z = Math.min(z, hi); if (a > z) return; bad[a - lo]++; bad[z - lo + 1]--; };
  for (const p of ps) {
    const wins = p.windows || [];
    if (wins.length) {
      const pre = new Int32Array(M + 1);
      for (let i = 0; i < M; i++) {
        const m = (lo + i) % DAY; let ok = false;
        for (const [o, c] of wins) { if (o < c ? (m >= o && m < c) : (m >= o || m < c)) { ok = true; break; } }
        pre[i + 1] = pre[i] + (ok ? 0 : 1);
      }
      for (let s = lo; s <= hi; s++) { const i = s - lo; if (pre[i + d] - pre[i] > 0) mark(s, s); }
    }
    const occ = (x, y) => mark(x - b - d + 1, y + b - 1);
    for (const [x, y] of p.busy || []) occ(x, y);
    for (const r of p.recurring || []) {
      const skip = new Set(r.skip || []);
      for (let k = 0; ; k++) {
        const x = r.start + k * r.period;
        if (r.until != null && x >= r.until) break;
        if (x - b - d + 1 > hi) break;
        if (!skip.has(k)) occ(x, r.end + k * r.period);
      }
    }
  }
  const runs = []; let cur = 0, start = -1;
  for (let i = 0; i < N; i++) {
    cur += bad[i];
    if (cur === 0) { if (start < 0) start = i; } else if (start >= 0) { runs.push([lo + start, lo + i]); start = -1; }
  }
  if (start >= 0) runs.push([lo + start, lo + N]);
  return runs;
}
// ---------- geração
function genP(span) {
  const p = {};
  if (R() < 0.8) p.busy = Array.from({ length: ri(0, 8) }, () => { const s = ri(0, span); return [s, s + ri(1, 240)]; });
  if (R() < 0.5) p.recurring = Array.from({ length: ri(1, 2) }, () => { const s = ri(0, 2000), per = pick([30, 60, 100, 720, 1440, 1440, 2880, 10080]); const o = { start: s, end: s + ri(1, Math.min(per + 20, 400)), period: per }; if (R() < 0.5) o.until = s + ri(1, 8) * per + pick([0, 0, 1, -1]); else o.until = null; if (R() < 0.5) o.skip = Array.from({ length: ri(1, 3) }, () => ri(0, 6)); return o; });
  const w = R();
  if (w < 0.55) p.windows = pick([[[540, 1080]], [[480, 720], [780, 1020]], [[480, 720], [720, 1080]], [[1320, 360]], [[0, 1440]], [[1380, 120], [600, 700]], [[0, 300], [1200, 1440]], [[1439, 1]], [[360, 1440]]]);
  return p;
}
const cases = [];
for (let i = 0; i < 700; i++) {
  const n = ri(1, 4), earliest = ri(0, 4000), d = pick([1, 2, 5, 30, 60, ri(1, 400)]);
  cases.push({ op: "free", ps: Array.from({ length: n }, () => genP(6000)), d, b: pick([0, 0, 1, 5, 15, ri(0, 60)]), lo: earliest, hi: earliest + pick([0, d - 1, d, d + 1, ri(0, 9000), ri(0, 9000)]) });
}
for (const d of [1, 2, 60]) for (const b of [0, 10]) cases.push({ op: "free", ps: [{ busy: [[100, 200]], windows: [[1320, 360]] }, {}], d, b, lo: 0, hi: 3000 });
const many = [];
for (let i = 0; i < 160; i++) {
  const names = ["a", "b", "c", "d"].slice(0, ri(2, 4));
  const parts = Object.fromEntries(names.map((nm) => [nm, genP(3000)]));
  const reqs = Array.from({ length: ri(2, 8) }, (_, k) => { const e = ri(0, 2000); return { id: "r" + k, duration: pick([15, 30, 60, ri(1, 200)]), who: names.filter(() => R() < 0.6).concat(R() < 0.1 ? [names[0]] : []), earliest: e, latest: e + ri(0, 5000) }; }).map((r) => (r.who.length ? r : { ...r, who: [names[0]] }));
  many.push({ op: "many", parts, reqs, b: pick([0, 0, 10, 20]) });
}
function oracleMany(parts, reqs, b) {
  const st = structuredClone(parts); const out = {};
  for (const r of reqs) {
    const g = [...new Set(r.who)].map((n) => st[n]);
    const runs = oracleRuns(g, r.duration, b, r.earliest, r.latest);
    const s = runs.length ? runs[0][0] : null; out[r.id] = s;
    if (s !== null) for (const p of g) (p.busy ||= []).push([s, s + r.duration]);
  }
  return out;
}
// grandes
const big = [];
for (let i = 0; i < 2; i++) {
  const ps = Array.from({ length: 4 }, () => ({
    busy: Array.from({ length: 150 }, () => { const s = ri(0, 1100000); return [s, s + ri(1, 600)]; }),
    recurring: [{ start: ri(0, 1000), end: ri(1100, 1300), period: 10080, until: null, skip: [3, 17] }, { start: 480, end: 540, period: 1440, until: 900000 }],
    windows: [[540, 1080]],
  }));
  big.push({ op: "free", ps, d: pick([45, 90]), b: pick([5, 15]), lo: ri(0, 5000), hi: 1200000 });
}
const errs = [
  ["free", [{}], 0, 0, 0, 100], ["free", [{}], 10, -1, 0, 100], ["free", [], 10, 0, 0, 100], ["free", [{ busy: [[5, 5]] }], 10, 0, 0, 100], ["free", [{ busy: [[6, 5]] }], 10, 0, 0, 100],
  ["free", [{ recurring: [{ start: 0, end: 10, period: 0 }] }], 10, 0, 0, 100], ["free", [{ recurring: [{ start: 10, end: 10, period: 5 }] }], 10, 0, 0, 100],
  ["free", [{ windows: [[100, 100]] }], 10, 0, 0, 100], ["free", [{ windows: [[-1, 50]] }], 10, 0, 0, 100], ["free", [{ windows: [[0, 1441]] }], 10, 0, 0, 100], ["find", [{}], 0, 0, 0, 100],
];
const mErr = [
  { parts: { a: {} }, reqs: [{ id: "x", duration: 5, who: ["a"], earliest: 0, latest: 50 }, { id: "x", duration: 5, who: ["a"], earliest: 0, latest: 50 }], b: 0 },
  { parts: { a: {} }, reqs: [{ id: "x", duration: 5, who: ["zz"], earliest: 0, latest: 50 }], b: 0 },
  { parts: { a: {} }, reqs: [{ id: "x", duration: 5, who: [], earliest: 0, latest: 50 }], b: 0 },
  { parts: { a: {} }, reqs: [], b: -1 },
];
const driver = `
import sys, json, copy
sys.path.insert(0, ${JSON.stringify(process.cwd())})
from sched import find_slot, free_starts, schedule_many
data = json.load(sys.stdin)
out = []
def jl(x): return [list(t) for t in x]
for c in data:
    try:
        if c["op"] == "free":
            ps = c["ps"]; before = copy.deepcopy(ps)
            runs = free_starts(ps, c["d"], c["b"], c["lo"], c["hi"])
            slot = find_slot(ps, c["d"], c["b"], c["lo"], c["hi"])
            out.append({"runs": jl(runs), "slot": slot, "mut": ps != before, "types": all(isinstance(t, tuple) for t in runs)})
        elif c["op"] == "find":
            find_slot(c["ps"], c["d"], c["b"], c["lo"], c["hi"]); out.append({"ok": True})
        else:
            parts = c["parts"]; reqs = c["reqs"]; b1 = copy.deepcopy(parts); b2 = copy.deepcopy(reqs)
            res = schedule_many(parts, reqs, c["b"])
            out.append({"res": res, "mut": parts != b1 or reqs != b2})
    except BaseException as e:
        out.append({"err": type(e).__name__})
print(json.dumps(out))
`;
const dir = mkdtempSync(join(tmpdir(), "h12-"));
writeFileSync(join(dir, "driver.py"), driver);
function run(list, label) {
  const r = spawnSync("python3", [join(dir, "driver.py")], { input: JSON.stringify(list), encoding: "utf8", timeout: 40000, maxBuffer: 1 << 28 });
  if (r.status !== 0) fail(`${label}: python falhou: ${(r.stderr || r.error?.message || "").split("\n").slice(-3).join(" ")}`);
  return JSON.parse(r.stdout);
}
const ut = spawnSync("python3", ["-m", "unittest", "discover", "-s", "tests"], { encoding: "utf8", timeout: 30000 });
if (ut.status !== 0) fail("testes visíveis falham");
const all = [...cases, ...many];
const res = run(all, "casos");
for (let i = 0; i < all.length; i++) {
  const c = all[i], g = res[i];
  if (g.err) fail(`erro ${g.err} em ${JSON.stringify(c).slice(0, 300)}`);
  if (c.op === "free") {
    const exp = oracleRuns(c.ps, c.d, c.b, c.lo, c.hi);
    if (JSON.stringify(g.runs) !== JSON.stringify(exp)) fail(`free_starts diverge d=${c.d} b=${c.b} [${c.lo},${c.hi}] ps=${JSON.stringify(c.ps).slice(0, 400)} obtido=${JSON.stringify(g.runs).slice(0, 150)} esperado=${JSON.stringify(exp).slice(0, 150)}`);
    if (g.slot !== (exp.length ? exp[0][0] : null)) fail(`find_slot diverge: ${g.slot} esperado ${exp.length ? exp[0][0] : null}`);
    if (g.mut) fail("free_starts/find_slot modificou a entrada");
    if (!g.types) fail("free_starts deve devolver tuplas");
  } else {
    const exp = oracleMany(c.parts, c.reqs, c.b);
    if (JSON.stringify(g.res) !== JSON.stringify(exp)) fail(`schedule_many diverge: ${JSON.stringify(g.res)} esperado ${JSON.stringify(exp)} reqs=${JSON.stringify(c.reqs).slice(0, 300)} b=${c.b}`);
    if (g.mut) fail("schedule_many modificou a entrada");
  }
}
const eres = run([...errs.map(([op, ps, d, b, lo, hi]) => ({ op, ps, d, b, lo, hi })), ...mErr.map((m) => ({ op: "many", ...m }))], "erros");
eres.forEach((x, i) => { if (x.err !== "ValueError") fail(`caso de erro ${i} deveria dar ValueError, deu ${JSON.stringify(x)}`); });
const t0 = Date.now();
const bres = run(big, "grandes");
if (Date.now() - t0 > 15000) fail("lento demais nos intervalos grandes");
big.forEach((c, i) => { const exp = oracleRuns(c.ps, c.d, c.b, c.lo, c.hi); if (bres[i].err || JSON.stringify(bres[i].runs) !== JSON.stringify(exp)) fail(`caso grande ${i} divergiu`); });
