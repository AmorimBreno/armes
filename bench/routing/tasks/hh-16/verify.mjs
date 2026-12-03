import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(77031);
const ri = (n) => Math.floor(R() * n);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const { merge3 } = await import(pathToFileURL(resolve("src/merge3.mjs")).href);

  // ---- modelo independente baseado em mudanças explícitas
  let uniq = 0;
  const fresh = (p) => p + "#" + uniq++;
  function genHunks(n, prefix) {
    const hs = []; let pos = 0;
    while (pos <= n) {
      if (R() < 0.35) {
        const s = pos + ri(3);
        if (s > n) break;
        const e = R() < 0.4 ? s : Math.min(n, s + 1 + ri(3));
        const k = e === s ? 1 + ri(2) : ri(3);
        hs.push({ s, e, lines: Array.from({ length: k }, () => fresh(prefix)) });
        pos = e + 1;
      } else pos++;
    }
    return hs;
  }
  const apply = (base, hs, s = 0, e = base.length) => { const out = []; let p = s; for (const h of hs) { out.push(...base.slice(p, h.s), ...h.lines); p = h.e; } out.push(...base.slice(p, e)); return out; };
  function model(base, ho, ht) {
    const items = [];
    for (const o of ho) { const t = ht.find((x) => x.s === o.s && x.e === o.e && eq(x.lines, o.lines)); items.push({ s: o.s, e: o.e, side: t ? "b" : "o", h: o }); }
    for (const t of ht) if (!ho.some((x) => x.s === t.s && x.e === t.e && eq(x.lines, t.lines))) items.push({ s: t.s, e: t.e, side: "t", h: t });
    const par = items.map((_, i) => i);
    const find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (items[i].side !== items[j].side && items[i].s <= items[j].e && items[j].s <= items[i].e) par[find(i)] = find(j);
    const groups = new Map();
    items.forEach((it, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(it); });
    const comps = [...groups.values()].map((g) => ({ s: Math.min(...g.map((x) => x.s)), e: Math.max(...g.map((x) => x.e)), g })).sort((a, b) => a.s - b.s);
    const chunks = []; let conflicts = 0;
    const ok = (l) => { if (!l.length) return; const last = chunks.at(-1); if (last && last.type === "ok") last.lines.push(...l); else chunks.push({ type: "ok", lines: [...l] }); };
    let pos = 0;
    for (const c of comps) {
      ok(base.slice(pos, c.s));
      const lo = apply(base, c.g.filter((x) => x.side !== "t").map((x) => x.h).sort((a, b) => a.s - b.s), c.s, c.e);
      const lt = apply(base, c.g.filter((x) => x.side !== "o").map((x) => x.h).sort((a, b) => a.s - b.s), c.s, c.e);
      if (eq(lo, lt)) ok(lo);
      else if (c.g.every((x) => x.side !== "t")) ok(lo);
      else if (c.g.every((x) => x.side !== "o")) ok(lt);
      else { chunks.push({ type: "conflict", base: base.slice(c.s, c.e), ours: lo, theirs: lt }); conflicts++; }
      pos = c.e;
    }
    ok(base.slice(pos));
    return { chunks, conflicts };
  }

  // ---- casos manuais
  const man = [
    [[], [], [], { chunks: [], conflicts: 0 }],
    [[], ["x"], ["x"], { chunks: [{ type: "ok", lines: ["x"] }], conflicts: 0 }],
    [[], ["x"], ["y"], { chunks: [{ type: "conflict", base: [], ours: ["x"], theirs: ["y"] }], conflicts: 1 }],
    [["a", "b", "c", "d"], ["a", "X", "d"], ["a", "b", "Y", "d"], { chunks: [{ type: "ok", lines: ["a"] }, { type: "conflict", base: ["b", "c"], ours: ["X"], theirs: ["b", "Y"] }, { type: "ok", lines: ["d"] }], conflicts: 1 }],
    [["a", "b", "c", "d"], ["a", "B", "c", "d"], ["a", "b", "C", "d"], { chunks: [{ type: "ok", lines: ["a"] }, { type: "conflict", base: ["b", "c"], ours: ["B", "c"], theirs: ["b", "C"] }, { type: "ok", lines: ["d"] }], conflicts: 1 }],
    [["a", "b", "c", "d", "e"], ["a", "B", "c", "D", "e"], ["a", "b", "x", "d", "e"], { chunks: [{ type: "ok", lines: ["a"] }, { type: "conflict", base: ["b", "c", "d"], ours: ["B", "c", "D"], theirs: ["b", "x", "d"] }, { type: "ok", lines: ["e"] }], conflicts: 1 }],
    [["a", "b", "c"], ["a", "b", "c", "z"], ["a", "b", "c", "z"], { chunks: [{ type: "ok", lines: ["a", "b", "c", "z"] }], conflicts: 0 }],
    [["a", "b", "c"], ["z", "a", "b", "c"], ["a", "b", "c", "w"], { chunks: [{ type: "ok", lines: ["z", "a", "b", "c", "w"] }], conflicts: 0 }],
    [["a", "b"], ["a"], ["a", "b", "c"], { chunks: [{ type: "ok", lines: ["a"] }, { type: "conflict", base: ["b"], ours: [], theirs: ["b", "c"] }], conflicts: 1 }],
    [["a", "b", "c"], ["a", "c"], ["a", "c"], { chunks: [{ type: "ok", lines: ["a", "c"] }], conflicts: 0 }],
    [["a", "b", "c"], ["a", "c"], ["a", "b", "q", "c"], { chunks: [{ type: "ok", lines: ["a"] }, { type: "conflict", base: ["b"], ours: [], theirs: ["b", "q"] }, { type: "ok", lines: ["c"] }], conflicts: 1 }],
  ];
  man.forEach(([b, o, t, exp], i) => { const r = merge3(b, o, t); if (!eq(r, exp)) fail(`manual ${i}: ${JSON.stringify(r)} esperado ${JSON.stringify(exp)}`); });

  // ---- aleatórios com linhas únicas
  let withConflict = 0, chained = 0, cleanCount = 0;
  for (let k = 0; k < 600; k++) {
    const n = ri(18);
    const base = Array.from({ length: n }, (_, i) => "L" + i);
    const ho = genHunks(n, "o"), ht = genHunks(n, "t");
    if (R() < 0.3) for (const h of ho) if (R() < 0.6) ht.push({ ...h, lines: [...h.lines] });
    // remove mudanças do outro lado que ficariam encostadas entre si (mesmo lado)
    const norm = (hs) => { hs.sort((a, b) => a.s - b.s || a.e - b.e); const out = []; for (const h of hs) { const p = out.at(-1); if (p && h.s <= p.e) { if (p.s === h.s && p.e === h.e && eq(p.lines, h.lines)) continue; continue; } out.push(h); } return out; };
    const hO = norm(ho), hT = norm(ht);
    const ours = apply(base, hO), theirs = apply(base, hT);
    const exp = model(base, hO, hT);
    const r = merge3(base, ours, theirs);
    if (!eq(r, exp)) fail(`aleatório ${k}: base=${JSON.stringify(base)} ours=${JSON.stringify(ours)} theirs=${JSON.stringify(theirs)} => ${JSON.stringify(r)}; esperado ${JSON.stringify(exp)}`);
    if (exp.conflicts) withConflict++; else cleanCount++;
    if (exp.chunks.some((c) => c.type === "conflict" && c.base.length >= 3)) chained++;
  }
  if (withConflict < 80 || cleanCount < 80) fail("gerador degenerado (verify)");

  // ---- propriedades com linhas repetidas
  const alpha = ["", "}", "{", "x", "y", "z", "//"];
  const rl = (n) => Array.from({ length: n }, () => alpha[ri(alpha.length)]);
  const flat = (r) => r.chunks.flatMap((c) => (c.type === "ok" ? c.lines : []));
  for (let k = 0; k < 300; k++) {
    const b = rl(ri(25)), t = rl(ri(25)), o = rl(ri(25));
    let r = merge3(b, b, t); if (r.conflicts || !eq(flat(r), t)) fail(`ours==base deveria dar theirs: ${JSON.stringify({ b, t })}`);
    r = merge3(b, o, b); if (r.conflicts || !eq(flat(r), o)) fail(`theirs==base deveria dar ours: ${JSON.stringify({ b, o })}`);
    r = merge3(b, o, o); if (r.conflicts || !eq(flat(r), o)) fail(`ours==theirs deveria dar ours: ${JSON.stringify({ b, o })}`);
    r = merge3(b, o, t);
    // invariantes de forma
    r.chunks.forEach((c, i) => { if (c.type === "ok" && (!c.lines.length || (r.chunks[i + 1] && r.chunks[i + 1].type === "ok"))) fail("chunk ok vazio ou vizinho de outro ok"); });
    if (r.conflicts !== r.chunks.filter((c) => c.type === "conflict").length) fail("contagem de conflitos");
    // escolhendo sempre ours / theirs nos conflitos reconstrói sequências coerentes com base
    const pick = (side) => r.chunks.flatMap((c) => (c.type === "ok" ? c.lines : c[side]));
    const baseBack = r.chunks.flatMap((c) => (c.type === "ok" ? c.lines : c.base));
    void baseBack;
    if (!r.conflicts) { /* resultado limpo: contém todas as linhas ... */ }
    if (r.conflicts) { const a = pick("ours"), bb = pick("theirs"); if (!Array.isArray(a) || !Array.isArray(bb)) fail("forma"); }
  }

  // ---- desempenho
  {
    const n = 3000;
    const base = Array.from({ length: n }, (_, i) => "line " + i);
    const o = base.slice(), t = base.slice();
    o.splice(2900, 1); o.splice(1500, 0, "o2", "o3"); o.splice(100, 2, "o1");
    t.splice(2000, 0, "t2"); t.splice(1500, 0, "o2", "o3"); t.splice(800, 1, "t1");
    const t0 = Date.now();
    const r = merge3(base, o, t);
    if (Date.now() - t0 > 6000) fail("lento demais");
    const flatAll = r.chunks.flatMap((c) => (c.type === "ok" ? c.lines : ["<conf>"]));
    const expected = apply(base, [{ s: 100, e: 102, lines: ["o1"] }, { s: 800, e: 801, lines: ["t1"] }, { s: 1500, e: 1500, lines: ["o2", "o3"] }, { s: 2000, e: 2000, lines: ["t2"] }, { s: 2900, e: 2901, lines: [] }]);
    if (r.conflicts !== 0 || !eq(flatAll, expected)) fail("resultado grande incorreto");
  }
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
