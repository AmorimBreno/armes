import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, appendFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
const fail = (m) => { console.log(m); process.exit(1); };
const load = (f) => import(pathToFileURL(resolve("src", f)).href);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 20000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const { createEngine } = await load("engine.mjs");
  const { createRegistry } = await load("registry.mjs");
  const { createMemoryStorage, createFileStorage } = await load("storage.mjs");
  const { createFakeClock } = await load("clock.mjs");
  const E = await load("errors.mjs");

  function world(flags = {}) {
    const log = [];
    const reg = createRegistry();
    const rec = (kind, step, ctx) => log.push({ kind, step, attempt: ctx.attempt, key: ctx.key });
    const mk = (name, extra = {}) => ({
      name,
      async run(ctx) { rec("run", name, ctx); await Promise.resolve(); return extra.out ? extra.out(ctx) : { n: name }; },
      compensate: extra.noComp ? undefined : async (ctx) => { rec("comp", name, ctx); if (flags.compBroken === name) throw new Error("comp quebrada"); if (ctx.output === undefined) throw new Error("sem output"); },
      retry: extra.retry,
    });
    reg.define("A", [
      mk("s1", { out: (c) => { c.outputs.junk = 1; return { v: 1, d: new Date(0) }; } }),
      { ...mk("s2", { retry: { max: 4, baseMs: 100, capMs: 250 } }), async run(ctx) { rec("run", "s2", ctx); if (ctx.attempt <= 2) throw new Error("flaky"); return { v: ctx.outputs.s1.v + 1, attempt: ctx.attempt, junk: ctx.outputs.junk ?? null }; } },
      { ...mk("s3", { noComp: true }), async run(ctx) { rec("run", "s3", ctx); } },
      mk("s4", { out: (c) => "fim:" + c.input.n }),
    ]);
    reg.define("B", [
      mk("s0", { noComp: true }), mk("s1"), mk("s2"),
      { ...mk("s3", { retry: { max: 2, baseMs: 10 } }), async run(ctx) { rec("run", "s3", ctx); throw new RangeError("sempre"); } },
      mk("s4"),
    ]);
    reg.define("C", [
      mk("s1"),
      { ...mk("s2", { retry: { max: 9 } }), async run(ctx) { rec("run", "s2", ctx); const e = new Error("fatal"); e.retryable = false; throw e; } },
    ]);
    reg.define("D", [mk("s1"), mk("s2"), { ...mk("s3"), async run(ctx) { rec("run", "s3", ctx); throw "texto solto"; } }]);
    return { log, reg };
  }
  const journalOf = (st) => [...st.files.entries()].map(([k, v]) => [k, v]);
  const recs = (st, key = "r1.jsonl") => (st.files.get(key) ?? "").split("\n").filter(Boolean).map((l) => JSON.parse(l));

  for (const wf of ["A", "B", "C"]) {
    // linha de base
    const bst = createMemoryStorage(), bclock = createFakeClock(1000), bw = world();
    const beng = createEngine({ storage: bst, clock: bclock, registry: bw.reg });
    const bview = await beng.start("r1", wf, { n: 7 });
    const expectStatus = { A: "completed", B: "rolled_back", C: "rolled_back" }[wf];
    if (bview.status !== expectStatus) fail(`${wf}: status ${bview.status}, esperado ${expectStatus}`);
    const brec = recs(bst), bsleeps = [...bclock.sleeps];
    if (wf === "A") {
      if (!same(bview.outputs, { s1: { v: 1, d: "1970-01-01T00:00:00.000Z" }, s2: { v: 2, attempt: 3, junk: null }, s3: null, s4: "fim:7" })) fail("A outputs: " + JSON.stringify(bview.outputs));
      if (!same(bview.attempts, { s1: 1, s2: 3, s3: 1, s4: 1 })) fail("A attempts " + JSON.stringify(bview.attempts));
      if (!same(bsleeps, [100, 200])) fail("A sleeps " + JSON.stringify(bsleeps));
      const kinds = brec.map((r) => r.t + (r.step ? ":" + r.step : "") + (r.attempt ? "#" + r.attempt : ""));
      const expK = ["run", "step_start:s1#1", "step_ok:s1", "step_start:s2#1", "step_fail:s2#1", "step_start:s2#2", "step_fail:s2#2", "step_start:s2#3", "step_ok:s2", "step_start:s3#1", "step_ok:s3", "step_start:s4#1", "step_ok:s4", "done"];
      if (!same(kinds, expK)) fail("A journal: " + kinds.join(","));
      if (brec.find((r) => r.t === "step_fail" && r.attempt === 1).retryAt !== 1100) fail("retryAt do 1º fail deve ser 1100");
      if (brec.find((r) => r.t === "step_fail" && r.attempt === 2).retryAt !== 1100 + 200) fail("retryAt do 2º fail deve ser 1300");
    }
    if (wf === "B") {
      if (!same(bview.compensated, ["s2", "s1"])) fail("B compensações " + JSON.stringify(bview.compensated));
      if (bview.error?.name !== "RangeError" || bview.error?.message !== "sempre") fail("B error " + JSON.stringify(bview.error));
      if (bw.log.filter((l) => l.step === "s3").length !== 2 || bw.log.some((l) => l.step === "s4")) fail("B tentativas/s4");
      if (!same(bsleeps, [10])) fail("B sleeps " + JSON.stringify(bsleeps));
    }
    if (wf === "C") {
      if (bw.log.filter((l) => l.step === "s2").length !== 1) fail("C: erro não-retryable não pode repetir");
      if (!same(bview.compensated, ["s1"])) fail("C compensações");
    }
    // matriz de quedas
    let crashes = 0;
    for (let n = 1; n < 60; n++) {
      for (const mode of ["before", "after", "torn"]) {
        const st = createMemoryStorage(), clock = createFakeClock(1000), w = world();
        st.crashPlan(n, mode);
        let crashed = false;
        try { await createEngine({ storage: st, clock, registry: w.reg }).start("r1", wf, { n: 7 }); } catch (e) { if (!(e instanceof E.CrashError)) throw e; crashed = true; }
        if (!crashed) { if (mode === "before") { if (n <= brec.length) fail("crash não disparou"); } continue; }
        crashes++;
        st.clearCrash();
        const snap = recs({ files: new Map([["r1.jsonl", (st.files.get("r1.jsonl") ?? "").slice(0, (st.files.get("r1.jsonl") ?? "").lastIndexOf("\n") + 1)]]) });
        const doneRun = new Set(snap.filter((r) => r.t === "step_ok").map((r) => r.step));
        const doneComp = new Set(snap.filter((r) => r.t === "comp_ok").map((r) => r.step));
        const mark = w.log.length;
        const eng2 = createEngine({ storage: st, clock, registry: w.reg });
        let view;
        const ctxm = `${wf} crash n=${n} modo=${mode}`;
        try { view = await eng2.resume("r1"); } catch (e) {
          if (e instanceof E.UnknownRunError && snap.length === 0) view = await eng2.start("r1", wf, { n: 7 });
          else fail(`${ctxm}: resume lançou ${e.stack.split("\n").slice(0, 2).join(" ")}`);
        }
        if (!same(view, bview)) fail(`${ctxm}: view diverge ${JSON.stringify(view)} vs ${JSON.stringify(bview)}`);
        const after = w.log.slice(mark);
        for (const l of after) {
          if (l.kind === "run" && doneRun.has(l.step)) fail(`${ctxm}: passo ${l.step} refeito depois de step_ok`);
          if (l.kind === "comp" && doneComp.has(l.step)) fail(`${ctxm}: compensação ${l.step} repetida`);
        }
        const keyOf = (l) => `${l.kind}:${l.step}#${l.attempt}`;
        const all = new Set(w.log.map(keyOf)), exp = new Set(bw.log.map(keyOf));
        if (!same([...all].sort(), [...exp].sort())) fail(`${ctxm}: conjunto de chamadas diverge`);
        const cnt = {}; for (const l of after) cnt[keyOf(l)] = (cnt[keyOf(l)] ?? 0) + 1;
        if (Object.values(cnt).some((c) => c > 1)) fail(`${ctxm}: chamada repetida na retomada`);
        if (!same(recs(st), brec)) fail(`${ctxm}: journal final diverge do da execução sem falhas`);
        if (!same(clock.sleeps, bsleeps)) fail(`${ctxm}: esperas ${JSON.stringify(clock.sleeps)} vs ${JSON.stringify(bsleeps)}`);
        if (!st.files.get("r1.jsonl").endsWith("\n")) fail(`${ctxm}: journal sem newline final`);
        const st2 = await createEngine({ storage: st, clock, registry: w.reg }).status("r1");
        if (!same(st2, bview)) fail(`${ctxm}: status() diverge`);
      }
    }
    if (crashes < 3 * (brec.length - 1)) fail(`${wf}: poucas quedas simuladas (${crashes})`);
  }

  // espera restante do backoff
  for (const [adv, expectSleep] of [[0, [100]], [40, [60]], [100, []], [500, []]]) {
    const st = createMemoryStorage(), clock = createFakeClock(0), w = world();
    // B: s3 max 2 baseMs 10; usar A: s2 base 100. Cai logo após o 1º step_fail de s2.
    let n = 0;
    const eng = createEngine({ storage: st, clock, registry: w.reg });
    // descobre a posição do 1º step_fail: s1(start,ok)=run + 2 -> run,start,ok,start,fail => 5º append
    st.crashPlan(5, "after");
    try { await eng.start("r1", "A", { n: 1 }); fail("esperava queda"); } catch (e) { if (!(e instanceof E.CrashError)) { if (String(e).includes("esperava")) throw e; throw e; } }
    st.clearCrash();
    if (recs(st).at(-1).t !== "step_fail") fail("preparação do teste de backoff");
    clock.advance(adv);
    const before = clock.sleeps.length;
    await createEngine({ storage: st, clock, registry: w.reg }).resume("r1");
    const got = clock.sleeps.slice(before);
    if (!same(got.slice(0, expectSleep.length), expectSleep) || (expectSleep.length === 0 && got[0] === 100) || (expectSleep.length === 0 && got.some((x) => x <= 0))) fail(`espera após avançar ${adv}: ${JSON.stringify(got)}, esperado começar com ${JSON.stringify(expectSleep)}`);
    if (!same(clock.sleeps.slice(before).filter((x) => x <= 0), [])) fail("sleep com valor não positivo");
  }

  // stuck e retomada
  {
    const st = createMemoryStorage(), clock = createFakeClock(0), flags = { compBroken: "s2" }, w = world(flags);
    const eng = createEngine({ storage: st, clock, registry: w.reg });
    const v = await eng.start("r1", "D", {});
    if (v.status !== "stuck" || !same(v.compensated, []) || v.error?.message !== "texto solto") fail("D stuck: " + JSON.stringify(v));
    if (recs(st).at(-1).t !== "stuck") fail("deveria gravar stuck");
    flags.compBroken = null;
    const mark = w.log.length;
    const v2 = await createEngine({ storage: st, clock, registry: w.reg }).resume("r1");
    if (v2.status !== "rolled_back" || !same(v2.compensated, ["s2", "s1"])) fail("D após conserto: " + JSON.stringify(v2));
    if (!same(w.log.slice(mark).map((l) => l.kind + l.step), ["comps2", "comps1"])) fail("D: só as compensações pendentes devem rodar: " + JSON.stringify(w.log.slice(mark)));
    const again = await createEngine({ storage: st, clock, registry: w.reg }).resume("r1");
    if (!same(again, v2) || w.log.length !== mark + 2) fail("resume de terminal não deve chamar nada");
  }

  // erros de API e concorrência
  {
    const st = createMemoryStorage(), clock = createFakeClock(0), w = world();
    const eng = createEngine({ storage: st, clock, registry: w.reg });
    for (const f of [() => eng.status("zz"), () => eng.resume("zz")]) { let ok = false; try { await f(); } catch (e) { ok = e instanceof E.UnknownRunError; } if (!ok) fail("esperava UnknownRunError"); }
    let ok = false; try { await eng.start("q", "NADA", {}); } catch (e) { ok = e instanceof E.UnknownWorkflowError; } if (!ok) fail("esperava UnknownWorkflowError");
    if ((st.files.get("q.jsonl") ?? "") !== "") fail("workflow desconhecido não pode deixar journal");
    const p1 = eng.start("c1", "A", { n: 1 });
    let ex = false; try { await eng.start("c1", "A", { n: 1 }); } catch (e) { ex = e instanceof E.RunExistsError; } if (!ex) fail("start concorrente deveria lançar RunExistsError");
    await p1;
    ex = false; try { await eng.start("c1", "A", { n: 1 }); } catch (e) { ex = e instanceof E.RunExistsError; } if (!ex) fail("start sobre execução existente deveria lançar RunExistsError");
    // resume concorrente: single-flight
    const st2 = createMemoryStorage(), w2 = world(), clk2 = createFakeClock(0);
    st2.crashPlan(4, "after");
    try { await createEngine({ storage: st2, clock: clk2, registry: w2.reg }).start("r1", "A", { n: 1 }); } catch {}
    st2.clearCrash();
    const mark = w2.log.length;
    const e2 = createEngine({ storage: st2, clock: clk2, registry: w2.reg });
    const [a, b] = await Promise.all([e2.resume("r1"), e2.resume("r1")]);
    if (!same(a, b) || a.status !== "completed") fail("resume concorrente");
    const counts = {}; for (const l of w2.log.slice(mark)) counts[l.kind + l.step + l.attempt] = (counts[l.kind + l.step + l.attempt] ?? 0) + 1;
    if (Object.values(counts).some((c) => c > 1)) fail("resume concorrente executou ações em dobro: " + JSON.stringify(counts));
    // depois de terminar, nova chamada reconstrói do journal e devolve sem executar
    const m3 = w2.log.length; await e2.resume("r1"); if (w2.log.length !== m3) fail("resume pós-término executou algo");
  }

  // journal corrompido no meio
  {
    const st = createMemoryStorage(), w = world();
    st.files.set("r1.jsonl", '{"t":"run","wf":"A","input":{}}\nlixo\n{"t":"done"}\n');
    let ok = false; try { await createEngine({ storage: st, clock: createFakeClock(0), registry: w.reg }).resume("r1"); } catch (e) { ok = e instanceof E.JournalCorruptError; } if (!ok) fail("esperava JournalCorruptError");
  }

  // storage em arquivo
  {
    const base = mkdtempSync(join(tmpdir(), "hh28-"));
    const dir = join(base, "nova", "pasta");
    const fs1 = createFileStorage(dir);
    if (await fs1.read("nada.jsonl") !== "") fail("read de arquivo inexistente deve ser ''");
    await fs1.append("k.jsonl", "a\n"); await fs1.append("k.jsonl", "b\n");
    if (await fs1.read("k.jsonl") !== "a\nb\n") fail("append/read em arquivo");
    await fs1.write("k.jsonl", "zzz\n");
    if (readFileSync(join(dir, "k.jsonl"), "utf8") !== "zzz\n") fail("write em arquivo");
    if (readdirSync(dir).some((f) => f.endsWith(".tmp"))) fail("write deixou arquivo temporário");
    for (const bad of ["", "../x", "a/b", "a\\b", "..", "x..y"]) { let thrown = false; try { await fs1.append(bad, "x"); } catch (e) { thrown = e instanceof TypeError; } if (!thrown) { let t2 = false; try { await fs1.read(bad); } catch (e) { t2 = e instanceof TypeError; } if (!t2) fail("chave inválida deveria lançar TypeError: " + JSON.stringify(bad)); } }
    // execução real com queda e arquivo truncado à mão
    const w = world(), clock = createFakeClock(0);
    const fsx = createFileStorage(join(base, "runs"));
    const eng = createEngine({ storage: fsx, clock, registry: w.reg });
    await eng.start("f1", "B", { n: 1 });
    const p = join(base, "runs", "f1.jsonl");
    const full = readFileSync(p, "utf8");
    const lines = full.split("\n").filter(Boolean);
    writeFileSync(p, lines.slice(0, 6).join("\n") + "\n" + lines[6].slice(0, 7));
    const w3 = world(), c3 = createFakeClock(0);
    const v = await createEngine({ storage: createFileStorage(join(base, "runs")), clock: c3, registry: w3.reg }).resume("f1");
    if (v.status !== "rolled_back") fail("retomada em arquivo: " + JSON.stringify(v));
    if (readFileSync(p, "utf8").split("\n").filter(Boolean).length !== lines.length) fail("journal em arquivo após retomada deveria ter os mesmos registros");
  }
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 4).join(" | ")); }
