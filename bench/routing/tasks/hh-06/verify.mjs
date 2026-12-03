import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
process.on("unhandledRejection", (e) => fail("unhandledRejection: " + (e && e.message)));
const deferred = () => { let res, rej; const promise = new Promise((a, b) => { res = a; rej = b; }); return { promise, resolve: res, reject: rej }; };
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const settle = (p) => { const s = { state: "pending" }; p.then((v) => { s.state = "ok"; s.value = v; }, (e) => { s.state = "err"; s.error = e; }); return s; };
const must = (c, m) => { if (!c) fail(m); };
const isAbort = (s) => s.state === "err" && s.error && s.error.name === "AbortError";
const withTimeout = (ms, label, p) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error("timeout: " + label)), ms))]);

try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const { createPool } = await import(pathToFileURL(resolve("src/index.mjs")).href);
  const sleepCtl = () => { const calls = []; const sleep = (ms) => { const d = deferred(); calls.push({ ms, d }); return d.promise; }; return { sleep, calls }; };

  // 1. concorrência, FIFO
  {
    const pool = createPool({ concurrency: 2 });
    const started = [], ds = [];
    const ps = [0, 1, 2, 3, 4].map((i) => { const d = deferred(); ds.push(d); return settle(pool.run(() => { started.push(i); return d.promise; })); });
    await flush();
    must(JSON.stringify(started) === "[0,1]", "só 2 devem iniciar: " + started);
    must(pool.stats().active === 2 && pool.stats().queued === 3, "stats " + JSON.stringify(pool.stats()));
    ds[1].resolve("b"); await flush();
    must(JSON.stringify(started) === "[0,1,2]", "FIFO: " + started);
    ds[0].resolve("a"); ds[2].resolve("c"); await flush();
    ds[3].resolve("d"); ds[4].resolve("e"); await flush();
    must(ps.map((p) => p.value).join() === "a,b,c,d,e", "resultados");
    must(pool.stats().active === 0 && pool.stats().queued === 0, "stats finais");
  }
  // 2. abort na fila não vaza vaga
  {
    const pool = createPool({ concurrency: 1 });
    const A = deferred(); const ran = [];
    const pa = settle(pool.run(() => A.promise));
    const acB = new AbortController(), acB2 = new AbortController();
    const pb = settle(pool.run(() => { ran.push("B"); }, { signal: acB.signal }));
    const pb2 = settle(pool.run(() => { ran.push("B2"); }, { signal: acB2.signal }));
    const pc = settle(pool.run(() => { ran.push("C"); return "c"; }));
    await flush();
    acB.abort(); acB2.abort(); await flush();
    must(isAbort(pb) && isAbort(pb2), "abort na fila deve rejeitar imediatamente");
    must(pool.stats().queued === 1, "queued deve contar só C: " + pool.stats().queued);
    A.resolve(1); await flush();
    must(pc.state === "ok" && pc.value === "c", "chamada seguinte ficou presa (vaga vazada) " + pc.state);
    must(ran.join() === "C", "fn cancelada na fila não pode rodar: " + ran);
    must(pool.stats().active === 0, "active deveria ser 0");
    // reutilizável depois
    const again = await withTimeout(500, "reuso", pool.run(() => 9));
    must(again === 9, "reuso");
  }
  // 2b. vaga entregue e abort no mesmo tick
  {
    const pool = createPool({ concurrency: 1 });
    const A = deferred(); const ran = [];
    pool.run(() => A.promise);
    const ac = new AbortController();
    const pb = settle(pool.run(() => { ran.push("B"); }, { signal: ac.signal }));
    const pc = settle(pool.run(() => { ran.push("C"); return 1; }));
    await flush();
    A.resolve(); ac.abort(); await flush();
    must(isAbort(pb), "B deve rejeitar com AbortError: " + pb.state);
    must(!ran.includes("B"), "B cancelada não deve executar");
    must(pc.state === "ok", "C deve executar depois do abort simultâneo");
    must(pool.stats().active === 0, "active 0");
  }
  // 3. abort com fn executando: vaga só volta quando fn termina
  {
    const pool = createPool({ concurrency: 1, retries: 3, sleep: async () => {} });
    const A = deferred(); let sigA, callsA = 0; const ran = [];
    const ac = new AbortController();
    const pa = settle(pool.run(({ signal }) => { callsA++; sigA = signal; return A.promise; }, { signal: ac.signal }));
    const pb = settle(pool.run(() => { ran.push("B"); return "b"; }));
    await flush();
    ac.abort(); await flush();
    must(isAbort(pa), "run deve rejeitar com AbortError imediatamente");
    must(sigA.aborted === true, "signal de fn deve ser abortado");
    must(ran.length === 0 && pool.stats().active === 1, "vaga deve continuar ocupada até fn terminar");
    A.reject(new Error("late")); await flush();
    must(callsA === 1, "não deve haver retry após abort: " + callsA);
    must(pb.state === "ok", "B deve rodar quando fn termina");
    must(pool.stats().active === 0, "active 0 após tudo");
  }
  // 4. abort durante backoff
  {
    const sc = sleepCtl();
    const pool = createPool({ concurrency: 1, retries: 3, backoff: (n) => 100 + n, sleep: sc.sleep });
    let calls = 0; const ran = [];
    const ac = new AbortController();
    const pa = settle(pool.run(async () => { calls++; throw new Error("x"); }, { signal: ac.signal }));
    const pb = settle(pool.run(() => { ran.push("B"); return "b"; }));
    await flush();
    must(sc.calls.length === 1 && sc.calls[0].ms === 100 && calls === 1, "primeiro backoff: " + JSON.stringify(sc.calls.map((c) => c.ms)));
    ac.abort(); await flush(3);
    must(isAbort(pa), "abort no backoff deve rejeitar imediatamente");
    must(pb.state === "ok" && ran.join() === "B", "vaga deve ser devolvida imediatamente no abort durante backoff");
    sc.calls[0].d.resolve(); await flush();
    must(calls === 1, "tentativa zumbi após abort: " + calls);
    must(pool.stats().active === 0, "active 0");
  }
  // 4b. retry normal, permanent, backoff index, último erro, attempt
  {
    const sc = sleepCtl();
    const pool = createPool({ retries: 2, backoff: (n) => 5 * (n + 1), sleep: sc.sleep });
    const seen = [];
    const p = settle(pool.run(({ attempt }) => { seen.push(attempt); throw Object.assign(new Error("e" + attempt), {}); }));
    await flush(); sc.calls[0].d.resolve(); await flush(); sc.calls[1].d.resolve(); await flush();
    must(p.state === "err" && p.error.message === "e2", "último erro");
    must(seen.join() === "0,1,2" && sc.calls.map((c) => c.ms).join() === "5,10", "tentativas/backoff " + seen + " " + sc.calls.map((c) => c.ms));
    let n = 0;
    const q = settle(pool.run(() => { n++; throw Object.assign(new Error("perm"), { permanent: true }); }));
    await flush();
    must(q.state === "err" && n === 1, "permanent não faz retry");
    let m = 0; const sc2 = sleepCtl();
    const pool2 = createPool({ retries: 1, sleep: sc2.sleep });
    const r = settle(pool2.run(() => { if (++m < 2) throw new Error("t"); return "ok"; }));
    await flush(); sc2.calls[0].d.resolve(); await flush();
    must(r.state === "ok" && r.value === "ok", "sucesso na segunda tentativa");
  }
  // 5. single-flight
  {
    const pool = createPool({ concurrency: 4 });
    const D = deferred(); let calls = 0; let sig;
    const fn = ({ signal }) => { calls++; sig = signal; return D.promise; };
    const a1 = new AbortController(), a2 = new AbortController();
    const pa = settle(pool.run(fn, { key: "k", signal: a1.signal }));
    const pb = settle(pool.run(fn, { key: "k", signal: a2.signal }));
    const pc = settle(pool.run(fn, { key: "k" }));
    await flush();
    must(calls === 1 && pool.stats().flights === 1, "deve haver uma execução compartilhada");
    a1.abort(); await flush();
    must(isAbort(pa), "chamador cancelado rejeita");
    must(sig.aborted === false, "cancelar um chamador não pode abortar a execução compartilhada");
    must(pb.state === "pending" && pc.state === "pending", "outros chamadores seguem pendentes");
    D.resolve("v"); await flush();
    must(pb.state === "ok" && pb.value === "v" && pc.value === "v", "outros chamadores recebem o resultado");
    must(pool.stats().flights === 0, "key liberada");
    const again = await pool.run(() => "novo", { key: "k" });
    must(again === "novo", "key liberada deve executar de novo");
    // erro libera a key
    const pe = settle(pool.run(() => { throw new Error("boom"); }, { key: "e" })); await flush();
    must(pe.state === "err" && pool.stats().flights === 0, "erro libera key");
    // signal já abortado
    const ab = new AbortController(); ab.abort(); let called = false;
    const pz = settle(pool.run(() => { called = true; }, { key: "z", signal: ab.signal })); await flush();
    must(isAbort(pz) && !called && pool.stats().flights === 0, "signal já abortado com key");
  }
  // 6. todos cancelam -> execução abortada; nova chamada com mesma key é nova execução; execução velha não derruba a nova
  {
    const pool = createPool({ concurrency: 4 });
    const D1 = deferred(), D2 = deferred(); const sigs = []; let calls = 0;
    const mk = (d) => ({ signal }) => { calls++; sigs.push(signal); return d.promise; };
    const a1 = new AbortController(), a2 = new AbortController();
    const p1 = settle(pool.run(mk(D1), { key: "k", signal: a1.signal }));
    const p2 = settle(pool.run(mk(D1), { key: "k", signal: a2.signal }));
    await flush();
    a1.abort(); await flush();
    must(sigs[0].aborted === false, "ainda há um interessado");
    a2.abort(); await flush();
    must(isAbort(p1) && isAbort(p2) && sigs[0].aborted === true, "todos cancelaram: execução deve ser abortada");
    const p3 = settle(pool.run(mk(D2), { key: "k" }));
    await flush();
    must(calls === 2, "nova chamada deve iniciar execução nova, não herdar a abortada: calls=" + calls);
    must(p3.state === "pending", "p3 não deve herdar AbortError");
    D1.resolve("old"); await flush();   // a execução antiga termina agora
    const p4 = settle(pool.run(mk(D2), { key: "k" })); await flush();
    must(calls === 2, "término da execução antiga não pode liberar a key da nova: calls=" + calls);
    D2.resolve("new"); await flush();
    must(p3.value === "new" && p4.value === "new", "resultado da execução nova");
    must(pool.stats().flights === 0 && pool.stats().active === 0, "stats finais " + JSON.stringify(pool.stats()));
  }
  // 7. stress determinístico: invariantes
  {
    let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const C = 3; const pool = createPool({ concurrency: C });
    let running = 0, max = 0; const ps = []; const ctls = [];
    for (let i = 0; i < 60; i++) {
      const ac = new AbortController(); ctls.push(ac);
      ps.push(settle(pool.run(async () => { running++; max = Math.max(max, running); await new Promise((r) => setTimeout(r, 1 + Math.floor(rnd() * 3))); running--; return i; }, { signal: ac.signal })));
      if (rnd() < 0.3) setTimeout(() => ctls[Math.floor(rnd() * ctls.length)].abort(), Math.floor(rnd() * 8));
    }
    await new Promise((r) => setTimeout(r, 120));
    must(max <= C, "concorrência excedida: " + max);
    must(ps.every((p) => p.state !== "pending"), "chamadas penduradas após o stress: " + ps.filter((p) => p.state === "pending").length);
    must(pool.stats().active === 0 && pool.stats().queued === 0, "stats após stress " + JSON.stringify(pool.stats()));
    const last = await withTimeout(500, "pós-stress", pool.run(() => "fim"));
    must(last === "fim", "pool deve continuar funcional");
  }
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
