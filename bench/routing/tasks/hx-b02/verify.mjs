import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
setTimeout(() => fail("timeout geral (iteração travada?)"), 18000).unref();
const unhandled = [];
process.on("unhandledRejection", (e) => unhandled.push(e));
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: obtido ${JSON.stringify(a)}, esperado ${JSON.stringify(b)}`); };
async function drain(it) { const out = []; let err; try { for await (const v of it) out.push(v); } catch (e) { err = e; } return { out, err }; }
try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const S = await import(pathToFileURL(resolve("src/index.mjs")).href);
  const { Emitter, fromArray, map, filter, batch, take, collect, stats, logTo, runJobs } = S;
  for (const [n, s] of [["fromArray", fromArray([1])], ["map", map(fromArray([1]), (x) => x)], ["filter", filter(fromArray([1]), () => true)], ["batch", batch(fromArray([1]), 1)], ["take", take(fromArray([1]), 1)]])
    if (typeof s?.[Symbol.asyncIterator] !== "function") fail(`${n} não é async iterable`);

  // ordem com concorrência e atrasos aleatórios
  const R = rng(777);
  for (let k = 0; k < 25; k++) {
    const c = 1 + Math.floor(R() * 5);
    const items = Array.from({ length: 25 }, (_, i) => ({ i, d: Math.floor(R() * 4) }));
    const r = await drain(map(fromArray(items), async (x) => { await sleep(x.d); return x.i; }, { concurrency: c }));
    if (r.err) fail("map lançou: " + r.err.message);
    eq(r.out, items.map((x) => x.i), `ordem do map (concurrency ${c})`);
  }
  // paralelismo real e limite de concorrência
  for (const c of [1, 3]) {
    let cur = 0, peak = 0;
    const r = await drain(map(fromArray([1, 2, 3, 4, 5, 6, 7, 8]), async (x) => { cur++; peak = Math.max(peak, cur); await sleep(8); cur--; return x; }, { concurrency: c }));
    eq(r.out, [1, 2, 3, 4, 5, 6, 7, 8], "resultado");
    if (peak > c) fail(`concorrência excedida: ${peak} > ${c}`);
    if (c > 1 && peak < 2) fail("map não roda em paralelo com concurrency > 1");
  }
  // backpressure: consumidor lento
  for (const c of [1, 2, 4]) {
    let srcCalls = 0, fnCalls = 0, got = 0;
    const items = Array.from({ length: 20 }, (_, i) => () => { srcCalls++; return i; });
    for await (const v of map(fromArray(items), async (x) => { fnCalls++; await sleep(1); return x; }, { concurrency: c })) {
      got++;
      await sleep(4);
      if (fnCalls > got + c) fail(`backpressure: fn chamada ${fnCalls}x com ${got} consumidos (concurrency ${c})`);
      if (srcCalls > got + c) fail(`backpressure: fonte puxada ${srcCalls}x com ${got} consumidos (concurrency ${c})`);
    }
    eq(got, 20, "itens entregues");
  }
  // erros: ordem de entrega + sem unhandled + onClose
  {
    let closed = 0;
    const err3 = new Error("falha-3");
    const items = [async () => { await sleep(25); return 0; }, async () => { await sleep(5); return 1; }, () => 2, () => { throw err3; }, async () => { await sleep(2); throw new Error("falha-4"); }, () => 5];
    const r = await drain(map(fromArray(items, { onClose: () => closed++ }), async (x) => x, { concurrency: 5 }));
    eq(r.out, [0, 1, 2], "itens anteriores ao erro");
    if (r.err !== err3) fail("erro deveria ser exatamente a falha do item 3, veio " + r.err?.message);
    eq(closed, 1, "onClose após erro");
    // erro na fn
    const e2 = new Error("fn-falhou");
    let closed2 = 0;
    const r2 = await drain(map(fromArray([1, 2, 3, 4, 5, 6], { onClose: () => closed2++ }), async (x) => { await sleep(x === 3 ? 0 : 6 - x); if (x === 3) throw e2; if (x === 5) throw new Error("outro"); return x; }, { concurrency: 4 }));
    eq(r2.out, [1, 2], "itens antes do erro da fn");
    if (r2.err !== e2) fail("erro da fn errado: " + r2.err?.message);
    eq(closed2, 1, "onClose após erro da fn");
    await sleep(40);
    if (unhandled.length) fail("unhandledRejection vazou: " + unhandled[0]?.message);
  }
  // break / take / onClose exatamente uma vez
  {
    let closed = 0, calls = 0;
    const items = Array.from({ length: 10 }, (_, i) => () => { calls++; return i; });
    let seen = [];
    for await (const v of map(fromArray(items, { onClose: () => closed++ }), (x) => x, { concurrency: 2 })) { seen.push(v); if (v === 1) break; }
    eq(seen, [0, 1], "break");
    eq(closed, 1, "onClose no break");
    if (calls > 5) fail(`fonte continuou sendo consumida após break (${calls} chamadas)`);
    let c2 = 0, calls2 = 0;
    const it2 = Array.from({ length: 10 }, (_, i) => () => { calls2++; return i; });
    eq((await drain(take(fromArray(it2, { onClose: () => c2++ }), 3))).out, [0, 1, 2], "take");
    eq(c2, 1, "onClose no take"); if (calls2 > 3) fail(`take puxou ${calls2} itens da fonte (máx 3)`);
    let c3 = 0;
    eq((await drain(fromArray([1, 2], { onClose: () => c3++ }))).out, [1, 2], "fim natural");
    eq(c3, 1, "onClose no fim natural");
    let calls4 = 0;
    eq((await drain(take(fromArray([() => { calls4++; return 1; }]), 0))).out, [], "take(0)");
    eq(calls4, 0, "take(0) não deve puxar");
    let c5 = 0;
    const chain = take(batch(filter(map(fromArray(Array.from({ length: 30 }, (_, i) => i), { onClose: () => c5++ }), async (x) => x + 1, { concurrency: 3 }), (x) => x % 2 === 0), 2), 2);
    eq((await drain(chain)).out, [[2, 4], [6, 8]], "composição");
    eq(c5, 1, "onClose na cadeia");
  }
  // batch com erro
  {
    const e = new Error("src");
    const r = await drain(batch(fromArray([1, 2, 3, () => { throw e; }]), 2));
    eq(r.out, [[1, 2]], "batch descarta parcial"); if (r.err !== e) fail("batch deve propagar o erro");
    eq((await drain(batch(fromArray([1, 2, 3, 4, 5]), 2))).out, [[1, 2], [3, 4], [5]], "batch final parcial");
    eq((await drain(batch(fromArray([]), 3))).out, [], "batch vazio");
  }
  // diferencial: composições aleatórias contra modelo síncrono
  {
    const R2 = rng(4242);
    for (let k = 0; k < 120; k++) {
      let model = Array.from({ length: Math.floor(R2() * 30) }, () => Math.floor(R2() * 100));
      let s = fromArray(model.slice());
      const steps = 1 + Math.floor(R2() * 4);
      let desc = [];
      for (let j = 0; j < steps; j++) {
        const op = Math.floor(R2() * 3);
        if (op === 0) { const a = Math.floor(R2() * 5), c = 1 + Math.floor(R2() * 4); desc.push(`map+${a}/c${c}`); model = model.map((x) => (Array.isArray(x) ? x : x + a)); s = map(s, async (x) => { await sleep(Math.floor(R2() * 3)); return Array.isArray(x) ? x : x + a; }, { concurrency: c }); }
        else if (op === 1) { const m = 2 + Math.floor(R2() * 3); desc.push(`filter%${m}`); const p = (x) => (Array.isArray(x) ? x.length % m !== 0 : x % m !== 0); model = model.filter(p); s = filter(s, p); }
        else { const n = Math.floor(R2() * 12); desc.push(`take${n}`); model = model.slice(0, n); s = take(s, n); }
      }
      const r = await drain(s);
      if (r.err) fail(`caso ${k} ${desc}: lançou ${r.err.message}`);
      eq(r.out, model, `caso ${k} ${desc}`);
    }
  }
  // Emitter.iterate
  {
    const e = new Emitter();
    const it = e.iterate("d");
    e.emit("d", 1); e.emit("d", 2); e.emit("d", 3); e.emit("end"); e.emit("d", 99);
    eq((await drain(it)).out, [1, 2, 3], "iterate: listeners registrados na chamada, fim por 'end'");
    eq([e.listenerCount("d"), e.listenerCount("end"), e.listenerCount("error")], [0, 0, 0], "iterate: limpeza ao terminar");
    // espera por valores futuros
    const e2 = new Emitter();
    const it2 = e2.iterate("x")[Symbol.asyncIterator]();
    const p = it2.next();
    setTimeout(() => { e2.emit("x", "a"); e2.emit("x", "b"); e2.emit("end"); }, 5);
    eq(await p, { value: "a", done: false }, "next pendente");
    eq(await it2.next(), { value: "b", done: false }, "segundo");
    eq((await it2.next()).done, true, "done");
    // erro depois do buffer
    const e3 = new Emitter(); const boom = new Error("boom");
    const it3 = e3.iterate("d"); e3.emit("d", 1); e3.emit("d", 2); e3.emit("error", boom);
    const r3 = await drain(it3); eq(r3.out, [1, 2], "buffer antes do erro"); if (r3.err !== boom) fail("iterate deve lançar o erro emitido");
    // overflow
    const e4 = new Emitter();
    const it4 = e4.iterate("d", { highWaterMark: 2 }); e4.emit("d", 1); e4.emit("d", 2); e4.emit("d", 3); e4.emit("d", 4);
    const r4 = await drain(it4); eq(r4.out, [1, 2], "overflow entrega o já bufferizado"); if (!(r4.err instanceof RangeError)) fail("overflow deve lançar RangeError");
    eq(e4.listenerCount("d"), 0, "overflow remove listeners");
    // break e return() antes de iniciar
    const e5 = new Emitter(); const it5 = e5.iterate("d", { endEvent: "fim", errorEvent: "erro" });
    e5.emit("d", 1); e5.emit("d", 2); e5.emit("d", 3);
    for await (const v of it5) { if (v === 2) break; }
    eq([e5.listenerCount("d"), e5.listenerCount("fim"), e5.listenerCount("erro")], [0, 0, 0], "break remove listeners");
    const e6 = new Emitter(); const it6 = e6.iterate("d");
    eq(e6.listenerCount("d"), 1, "registro imediato");
    await it6.return?.();
    eq(e6.listenerCount("d"), 0, "return() antes de iniciar remove listeners");
    // continua sendo um Emitter normal
    const e7 = new Emitter();
    let thrown = false; try { e7.emit("error", new Error("x")); } catch { thrown = true; }
    if (!thrown) fail("emit('error') sem ouvintes deveria lançar");
    const ia = e7.iterate("d"), ib = e7.iterate("d");
    e7.emit("d", 7); e7.emit("end");
    eq([(await drain(ia)).out, (await drain(ib)).out], [[7], [7]], "dois iteradores independentes");
  }
  // sinks
  {
    eq(await collect(fromArray([])), [], "collect vazio");
    eq(await stats(fromArray([5, -2, 9])), { count: 3, sum: 12, min: -2, max: 9 }, "stats");
    eq(await stats(fromArray([])), { count: 0, sum: 0, min: null, max: null }, "stats vazio");
    const lines = [];
    eq(await logTo(map(fromArray([1, "a", null, { z: [1] }]), async (x) => x, { concurrency: 2 }), (l) => lines.push(l)), 4, "logTo retorno");
    eq(lines, ["[0] 1", '[1] "a"', "[2] null", '[3] {"z":[1]}'], "logTo linhas");
    let cur = 0, peak = 0;
    const jobs = Array.from({ length: 9 }, (_, i) => async () => { cur++; peak = Math.max(peak, cur); await sleep(3 + (i % 3)); cur--; return i * i; });
    eq(await runJobs(jobs, { concurrency: 3 }), [0, 1, 4, 9, 16, 25, 36, 49, 64], "runJobs");
    if (peak > 3 || peak < 2) fail(`runJobs concorrência ${peak}`);
    eq(await runJobs(jobs, { concurrency: 2, batchSize: 4 }), [[0, 1, 4, 9], [16, 25, 36, 49], [64]], "runJobs batch");
    eq(await runJobs([]), [], "runJobs vazio");
    const first = new Error("primeiro");
    try { await runJobs([async () => { await sleep(15); throw first; }, async () => { throw new Error("segundo"); }, () => 3], { concurrency: 3 }); fail("runJobs deveria rejeitar"); } catch (e) { if (e !== first) fail("runJobs deve rejeitar com o primeiro erro na ordem dos jobs, veio: " + e.message); }
    await sleep(40);
    if (unhandled.length) fail("unhandledRejection vazou: " + unhandled[0]?.message);
  }
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
