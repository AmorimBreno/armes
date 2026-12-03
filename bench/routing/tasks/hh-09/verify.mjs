import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const { IntervalMap } = await import(pathToFileURL(process.cwd() + "/src/intervalmap.mjs").href);
  const E = (m) => JSON.stringify(m.entries());
  const eqj = (m, exp, msg) => { if (E(m) !== JSON.stringify(exp)) fail(`${msg}: ${E(m)} esperado ${JSON.stringify(exp)}`); };
  const throwsT = (f, T, msg) => { try { f(); } catch (e) { if (e instanceof T) return; fail(`${msg}: erro errado ${e && e.name}`); } fail(`${msg}: deveria lançar ${T.name}`); };

  // ---- casos manuais
  {
    const m = new IntervalMap();
    m.assign(0, 10, "a"); m.assign(3, 6, "b"); eqj(m, [[0, 3, "a"], [3, 6, "b"], [6, 10, "a"]], "split");
    m.assign(3, 6, "a"); eqj(m, [[0, 10, "a"]], "merge ao sobrescrever com valor igual");
    m.assign(10, 12, "a"); eqj(m, [[0, 12, "a"]], "merge à direita");
    m.assign(-5, 0, "a"); eqj(m, [[-5, 12, "a"]], "merge à esquerda");
    m.assign(2, 2, "zzz"); m.assign(100, 100, "q"); eqj(m, [[-5, 12, "a"]], "intervalo vazio é no-op");
    m.assign(-Infinity, Infinity, "all"); eqj(m, [[-Infinity, Infinity, "all"]], "linha toda");
    m.assign(0, 5, undefined); eqj(m, [[-Infinity, 0, "all"], [5, Infinity, "all"]], "limpar");
    if (m.get(-Infinity) !== "all" || m.get(Infinity) !== undefined || m.get(2) !== undefined || m.get(5) !== "all" || m.get(0) !== undefined || m.get(-1e300) !== "all" || m.get(NaN) !== undefined) fail("get com infinitos/bordas");
    m.assign(0, 5, "all"); eqj(m, [[-Infinity, Infinity, "all"]], "fecha buraco e funde tudo");
    if (m.size !== 1) fail("size");
    const e = m.entries(); e[0][2] = "hack"; e.push([1, 2, 3]);
    if (m.get(0) !== "all" || m.size !== 1) fail("entries deve devolver cópia");
    const z = new IntervalMap(); z.assign(-0, 5, "z");
    if (!Object.is(z.entries()[0][0], 0)) fail("-0 deve virar 0 em entries");
    const seen = []; z.update(-0, 10, (v, a, b) => { seen.push([a, b]); return v; });
    if (seen.some((p) => Object.is(p[0], -0))) fail("-0 em update");
    if (!z.gaps(-0, 10).every((p) => !Object.is(p[0], -0))) fail("-0 em gaps");
    // fracionários
    const f = new IntervalMap(); f.assign(0.5, 1.5, 1); f.assign(1.5, 2.25, 1); f.assign(1, 2, 2);
    eqj(f, [[0.5, 1, 1], [1, 2, 2], [2, 2.25, 1]], "fracionários");
    // NaN na igualdade (Object.is)
    const n = new IntervalMap(); n.assign(0, 1, NaN); n.assign(1, 2, NaN); eqj(n, [[0, 2, NaN]], "NaN igual a NaN com Object.is");
    const zz = new IntervalMap(); zz.assign(0, 1, 0); zz.assign(1, 2, -0); if (zz.size !== 2) fail("0 e -0 são distintos para Object.is");
  }
  // erros
  {
    const m = new IntervalMap();
    for (const op of [(a, b) => m.assign(a, b, 1), (a, b) => m.update(a, b, (v) => v), (a, b) => m.gaps(a, b), (a, b) => m.slice(a, b)]) {
      throwsT(() => op(NaN, 1), TypeError, "NaN lo"); throwsT(() => op(0, NaN), TypeError, "NaN hi"); throwsT(() => op("0", 1), TypeError, "string");
      throwsT(() => op(undefined, 1), TypeError, "undefined"); throwsT(() => op(5, 1), RangeError, "lo>hi"); throwsT(() => op(Infinity, 0), RangeError, "inf>hi");
      throwsT(() => op(0, -Infinity), RangeError, "lo>-inf");
      op(3, 3); op(Infinity, Infinity); op(-Infinity, -Infinity);
    }
    throwsT(() => m.update(0, 1, null), TypeError, "fn inválida");
    if (m.gaps(2, 2).length !== 0 || m.slice(2, 2).size !== 0) fail("vazio");
    if (E(m) !== "[]") fail("mapa deveria seguir vazio");
  }
  // update: peças, ordem, atomicidade, snapshot
  {
    const m = new IntervalMap();
    m.assign(0, 4, "a"); m.assign(4, 8, "b"); m.assign(12, 16, "c");
    const calls = [];
    m.update(2, 14, (v, a, b) => { calls.push([v, a, b]); return v === undefined ? "g" : v; });
    if (JSON.stringify(calls) !== JSON.stringify([["a", 2, 4], ["b", 4, 8], [undefined, 8, 12], ["c", 12, 14]])) fail("peças de update: " + JSON.stringify(calls));
    eqj(m, [[0, 4, "a"], [4, 8, "b"], [8, 12, "g"], [12, 16, "c"]], "resultado de update");
    const snap = E(m);
    throwsT(() => m.update(0, 16, (v, a) => { if (a >= 8) throw new RangeError("boom"); return "X"; }), RangeError, "fn lança");
    if (E(m) !== snap) fail("update deve ser atômico quando fn lança: " + E(m));
    m.update(-Infinity, Infinity, (v) => (v === "b" || v === "g" ? "m" : v));
    eqj(m, [[0, 4, "a"], [4, 12, "m"], [12, 16, "c"]], "update funde peças que passam a ser iguais");
    const calls2 = [];
    m.update(-Infinity, 0, (v, a, b) => { calls2.push([v, a, b]); return 1; });
    if (JSON.stringify(calls2) !== JSON.stringify([[null, null, 0]].map(() => [undefined, null, 0])) && JSON.stringify(calls2) !== '[[null,null,0]]') {
      if (!(calls2.length === 1 && calls2[0][0] === undefined && calls2[0][1] === -Infinity && calls2[0][2] === 0)) fail("gap infinito: " + JSON.stringify(calls2));
    }
    // callback não vê seus próprios efeitos
    const m2 = new IntervalMap(); m2.assign(0, 10, 1); const olds = [];
    m2.update(0, 10, (v, a, b) => { olds.push(v); return v + 1; });
    if (olds.length !== 1) fail("uma peça só");
    const m3 = new IntervalMap(); m3.assign(0, 2, 1); m3.assign(2, 4, 2); m3.assign(4, 6, 1);
    const o3 = []; m3.update(0, 6, (v) => { o3.push(v); return 5; });
    if (o3.join() !== "1,2,1") fail("peças em entradas adjacentes distintas: " + o3);
    eqj(m3, [[0, 6, 5]], "tudo igual funde");
  }
  // equals customizado: o valor da esquerda é mantido
  {
    const m = new IntervalMap({ equals: (a, b) => a.k === b.k });
    const L = { k: 1, tag: "L" }, R = { k: 1, tag: "R" };
    m.assign(0, 5, L); m.assign(5, 10, R);
    if (m.size !== 1 || m.entries()[0][2] !== L) fail("custom equals: funde e mantém valor da esquerda");
    m.assign(3, 7, { k: 2 }); if (m.size !== 3) fail("custom equals split");
    m.assign(3, 7, { k: 1, tag: "X" }); if (m.size !== 1 || m.entries()[0][2] !== L) fail("custom equals refunde mantendo esquerda");
    let bad = false; const m2 = new IntervalMap({ equals: (a, b) => { if (a === undefined || b === undefined) bad = true; return a === b; } });
    m2.assign(0, 5, 1); m2.assign(5, 10, undefined); m2.assign(2, 3, 2); m2.update(0, 20, (v) => v); m2.assign(0, 10, 1);
    if (bad) fail("equals nunca deve receber undefined");
    const s = m.slice(2, 6); if (s.entries()[0][2] !== L) fail("slice mantém referência dos valores");
  }
  // ---- modelo independente + passeio aleatório
  const NC = 32;
  const pos = (x) => (x === -Infinity ? 0 : x === Infinity ? NC : x + 16);
  const back = (p) => (p === 0 ? -Infinity : p === NC ? Infinity : p - 16);
  const R = rng(777);
  const BOUNDS = [-Infinity, ...Array.from({ length: 31 }, (_, i) => i - 15), Infinity];
  const pickB = () => (R() < 0.12 ? (R() < 0.5 ? -Infinity : Infinity) : Math.floor(R() * 31) - 15);
  const VALS = ["a", "b", "c", 1, 2, NaN, undefined];
  for (let walk = 0; walk < 400; walk++) {
    const m = new IntervalMap();
    const cells = Array(NC).fill(undefined);
    const same = (x, y) => (x === undefined || y === undefined ? x === y : Object.is(x, y));
    const modelEntries = () => {
      const out = [];
      for (let i = 0; i < NC; i++) {
        if (cells[i] === undefined) continue;
        const last = out[out.length - 1];
        if (last && last.end === i && same(last.v, cells[i])) last.end = i + 1; else out.push({ s: i, end: i + 1, v: cells[i] });
      }
      return out.map((o) => [back(o.s), back(o.end), o.v]);
    };
    const runs = (a, b) => { // peças dentro de [a,b) em células
      const out = [];
      for (let i = a; i < b; i++) {
        const last = out[out.length - 1];
        if (last && last.end === i && same(last.v, cells[i])) last.end = i + 1; else out.push({ s: i, end: i + 1, v: cells[i] });
      }
      return out;
    };
    for (let step = 0; step < 25; step++) {
      let lo = pickB(), hi = pickB(); if (lo > hi) [lo, hi] = [hi, lo];
      const a = pos(lo), b = pos(hi), op = R();
      const ctx = `walk ${walk} step ${step}`;
      if (op < 0.4) {
        const v = VALS[Math.floor(R() * VALS.length)];
        m.assign(lo, hi, v); for (let i = a; i < b; i++) cells[i] = v;
      } else if (op < 0.65) {
        const results = [VALS[Math.floor(R() * VALS.length)], VALS[Math.floor(R() * VALS.length)], VALS[Math.floor(R() * VALS.length)]];
        const got = [], exp = []; let k = 0;
        const pieces = runs(a, b);
        const newVals = pieces.map((p) => { const r = R() < 0.5 ? p.v : results[(k++) % 3]; exp.push([p.v, back(p.s), back(p.end)]); return r; });
        let j = 0;
        m.update(lo, hi, (v, x, y) => { got.push([v, x, y]); return newVals[j++]; });
        if (!(got.length === exp.length && got.every((g, i) => same(g[0], exp[i][0]) && g[1] === exp[i][1] && g[2] === exp[i][2]))) fail(`${ctx}: peças de update ${JSON.stringify(got)} esperado ${JSON.stringify(exp)}`);
        pieces.forEach((p, i) => { for (let c = p.s; c < p.end; c++) cells[c] = newVals[i]; });
      } else if (op < 0.75) {
        const g = m.gaps(lo, hi);
        const exp = runs(a, b).filter((p) => p.v === undefined).map((p) => [back(p.s), back(p.end)]);
        if (JSON.stringify(g) !== JSON.stringify(exp)) fail(`${ctx}: gaps(${lo},${hi}) ${JSON.stringify(g)} esperado ${JSON.stringify(exp)}`);
      } else if (op < 0.85) {
        const s = m.slice(lo, hi);
        const saved = cells.slice(); for (let i = 0; i < NC; i++) if (i < a || i >= b) cells[i] = undefined;
        const exp = JSON.stringify(modelEntries()); for (let i = 0; i < NC; i++) cells[i] = saved[i];
        if (E(s) !== exp) fail(`${ctx}: slice(${lo},${hi}) ${E(s)} esperado ${exp}`);
        if (s.size !== JSON.parse(exp).length && !exp.includes("null")) fail(`${ctx}: size de slice`);
        s.assign(-Infinity, Infinity, "mut"); // independente do original
      } else {
        // update que lança no meio
        const before = E(m); let n = 0;
        try { m.update(lo, hi, (v) => { if (++n === 2) throw new Error("x"); return "Z"; }); } catch {}
        if (n >= 2 && E(m) !== before) fail(`${ctx}: update não atômico`);
        if (n < 2) { // não lançou: aplicou "Z" em tudo
          for (let i = a; i < b; i++) cells[i] = "Z";
        }
      }
      const exp = modelEntries();
      const expS = JSON.stringify(exp, (k, v) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v));
      const gotS = JSON.stringify(m.entries(), (k, v) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v));
      if (expS !== gotS) fail(`${ctx}: entries ${gotS} esperado ${expS}`);
      if (m.size !== exp.length) fail(`${ctx}: size ${m.size} esperado ${exp.length}`);
      for (let q = 0; q < 4; q++) {
        const x = R() < 0.1 ? (R() < 0.5 ? -Infinity : Infinity) : Math.floor(R() * 41) - 20;
        const ci = x === Infinity ? -1 : x === -Infinity ? 0 : x < -15 ? 0 : x >= 15 ? 31 : x + 16;
        const ev = ci < 0 ? undefined : cells[ci];
        if (!same(m.get(x), ev)) fail(`${ctx}: get(${x}) = ${m.get(x)} esperado ${ev}`);
      }
    }
  }
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
