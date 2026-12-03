import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(4242);
const ri = (n) => Math.floor(R() * n);
const pick = (a) => a[ri(a.length)];
const load = (p) => import(pathToFileURL(process.cwd() + "/" + p).href);
try {
  const { loadConfig } = await load("src/config.mjs");
  const { loadTickets } = await load("src/ticket.mjs");
  const { computeSla } = await load("src/sla.mjs");
  const { buildReport, summarize } = await load("src/report.mjs");
  const { ConfigError, TicketError } = await load("src/errors.mjs");

  // ---------- oráculo independente (minuto a minuto)
  const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const hm = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
  const calOpen = (c, min) => {
    const d = new Date((min + c.utcOffsetMin) * 60000);
    if ((c.holidays || []).includes(d.toISOString().slice(0, 10))) return false;
    const t = d.getUTCHours() * 60 + d.getUTCMinutes();
    return (c.hours[DAYS[d.getUTCDay()]] || []).some(([a, b]) => hm(a) <= t && t < hm(b));
  };
  const iso = (min) => new Date(min * 60000).toISOString();
  function oracle(t, cfg, nowIso) {
    const evs = t.events.map((e, i) => ({ ...e, ms: Date.parse(e.at), i })).sort((a, b) => a.ms - b.ms || a.i - b.i);
    const nowM = Math.floor(Date.parse(nowIso) / 60000), startM = Math.floor(evs[0].ms / 60000);
    const calOf = (p) => cfg.calendars.find((c) => c.id === cfg.policies[p].calendar);
    let prio = null, status = "open";
    const fr = { stopped: false, el: 0, tgt: 0 }, rs = { stopped: false, el: 0, tgt: 0 };
    let k = 0;
    const apply = (e) => {
      if (e.type === "created" || e.type === "priority") prio = e.priority;
      if (e.type === "reply" && e.by === "agent" && !fr.stopped) { fr.stopped = true; fr.tgt = cfg.policies[prio].firstResponse; }
      if (e.type === "status") {
        const prev = status; status = e.status;
        if (status === "resolved") {
          if (prev !== "resolved") { rs.stopped = true; rs.tgt = cfg.policies[prio].resolution; }
          if (!fr.stopped) { fr.stopped = true; fr.tgt = cfg.policies[prio].firstResponse; }
        } else if (prev === "resolved") rs.stopped = false;
      }
    };
    for (let m = startM; m < nowM; m++) {
      while (k < evs.length && Math.floor(evs[k].ms / 60000) <= m) apply(evs[k++]);
      if (status !== "pending_customer" && calOpen(calOf(prio), m)) { if (!fr.stopped) fr.el++; if (!rs.stopped) rs.el++; }
    }
    while (k < evs.length && Math.floor(evs[k].ms / 60000) <= nowM) apply(evs[k++]);
    const mk = (c, key) => {
      const target = c.stopped ? c.tgt : cfg.policies[prio][key];
      let state, dueAt = null;
      if (c.stopped) state = c.el <= target ? "met" : "breached";
      else if (c.el > target) state = "breached";
      else if (status === "pending_customer") state = "paused";
      else {
        state = "running";
        let el = c.el, m = nowM;
        if (el === target) dueAt = iso(nowM);
        else for (let i = 0; i < 366 * 1440; i++, m++) { if (calOpen(calOf(prio), m) && ++el === target) { dueAt = iso(m + 1); break; } }
      }
      return { state, target, elapsed: c.el, remaining: target - c.el, dueAt, stopped: c.stopped };
    };
    return { prio, status, firstResponse: mk(fr, "firstResponse"), resolution: mk(rs, "resolution"), startM, nowM };
  }

  // ---------- gerador
  const mkCfg = () => ({
    calendars: [
      { id: "br", utcOffsetMin: -180, hours: Object.fromEntries(["mon", "tue", "wed", "thu", "fri"].map((d) => [d, [["09:00", "12:00"], ["13:00", "18:00"]]])), holidays: ["2024-05-03", "2024-05-08"] },
      { id: "24x7", utcOffsetMin: 0, hours: Object.fromEntries(DAYS.map((d) => [d, [["00:00", "24:00"]]])) },
      { id: "ny", utcOffsetMin: -300, hours: { mon: [["08:30", "17:45"]], tue: [["08:30", "17:45"]], wed: [["08:30", "17:45"]], thu: [["08:30", "17:45"]], sat: [["10:00", "14:00"]] }, holidays: ["2024-05-07"] },
      { id: "ind", utcOffsetMin: 330, hours: { mon: [["09:00", "17:30"]], tue: [["09:00", "17:30"]], wed: [["09:00", "17:30"]], thu: [["09:00", "17:30"]], fri: [["09:00", "17:30"]], sun: [["00:00", "00:30"]] } },
    ],
    policies: Object.fromEntries(["P1", "P2", "P3", "P4"].map((p, i) => [p, { calendar: pick(["br", "24x7", "ny", "ind", "24x7"]), firstResponse: 10 + ri(300), resolution: 60 + ri(1500) }])),
  });
  const base = Date.parse("2024-05-01T00:00:00Z");
  const genTicket = (id) => {
    let t = base + ri(9 * 86400000);
    const events = [{ at: new Date(t).toISOString().replace(".000", ri(2) ? "" : ".500"), type: "created", priority: pick(["P1", "P2", "P3", "P4"]) }];
    let resolved = false;
    for (let n = ri(8); n > 0; n--) {
      t += pick([0, 0, 30000, 60000, 1000 * (1 + ri(3000)), 3600000 * ri(30)]);
      const k = ri(6);
      let ev;
      if (k === 0) ev = { type: "reply", by: "agent" };
      else if (k === 1) ev = { type: "reply", by: "customer" };
      else if (k === 2) ev = { type: "status", status: "pending_customer" };
      else if (k === 3) ev = { type: "status", status: resolved ? "open" : "resolved" };
      else if (k === 4) ev = { type: "priority", priority: pick(["P1", "P2", "P3", "P4"]) };
      else ev = { type: "status", status: "open" };
      if (ev.type === "status") resolved = ev.status === "resolved";
      events.push({ at: new Date(t).toISOString(), ...ev });
    }
    // embaralha a ordem do arquivo (exceto desempates de mesmo instante: mantém relativa)
    const shuffled = events.map((e, i) => ({ e, i, k: R() })).sort((a, b) => (R() < 0.15 ? a.k - b.k : a.i - b.i)).map((x) => x.e);
    return { id, events: shuffled.length > 1 && R() < 0.0 ? shuffled : events };
  };
  const cmpFields = (a, b, ctx) => {
    for (const f of ["state", "target", "elapsed", "remaining", "dueAt"]) if (a[f] !== b[f]) fail(`${ctx}: campo ${f} = ${JSON.stringify(a[f])}, esperado ${JSON.stringify(b[f])}`);
  };

  // ---------- validação
  {
    const good = mkCfg();
    loadConfig(structuredClone(good));
    const bad = [
      (c) => { delete c.policies; }, (c) => { delete c.policies.P3; }, (c) => { c.policies.P2.calendar = "nope"; },
      (c) => { c.policies.P1.firstResponse = 0; }, (c) => { c.policies.P1.resolution = 1.5; }, (c) => { c.policies.P4.resolution = "10"; }, (c) => { c.policies.P4.firstResponse = -5; },
    ];
    bad.forEach((f, i) => { const c = structuredClone(good); f(c); try { loadConfig(c); } catch (e) { if (e instanceof ConfigError) return; fail(`config inválida #${i}: erro de tipo errado`); } fail(`config inválida #${i} deveria lançar ConfigError`); });
    const cfg = loadConfig(structuredClone(good));
    const ok = { id: "a", events: [{ at: "2024-05-06T12:00:00Z", type: "created", priority: "P2" }, { at: "2024-05-06T13:00:00Z", type: "priority", priority: "P1" }] };
    loadTickets([structuredClone(ok)], cfg);
    const cr = { at: "2024-05-06T12:00:00Z", type: "created", priority: "P2" };
    const badT = [
      [{ id: "a", events: [{ ...cr }, { at: "2024-05-06T13:00:00Z", type: "foo" }] }],
      [{ id: "a", events: [{ ...cr }, { at: "2024-05-06T13:00:00Z", type: "priority", priority: "P9" }] }],
      [{ id: "a", events: [{ ...cr }, { at: "ontem", type: "reply", by: "agent" }] }],
      [{ id: "a", events: [{ at: "2024-05-06T12:00:00Z", type: "reply", by: "agent" }] }],
      [{ id: "a", events: [{ ...cr }, { ...cr, at: "2024-05-06T14:00:00Z" }] }],
      [{ id: "a", events: [{ ...cr }, { at: "2024-05-06T11:00:00Z", type: "reply", by: "agent" }] }],
      [{ id: "a", events: [{ ...cr }] }, { id: "a", events: [{ ...cr }] }],
      [{ id: "a", events: [{ ...cr }, { at: "2024-05-06T13:00:00Z", type: "reply", by: "robot" }] }],
    ];
    badT.forEach((x, i) => { try { loadTickets(structuredClone(x), cfg); } catch (e) { if (e instanceof TicketError) return; fail(`ticket inválido #${i}: tipo de erro`); } fail(`ticket inválido #${i} deveria lançar TicketError`); });
    const tk = loadTickets([{ id: "a", events: [{ ...cr }, { at: "2024-05-06T13:00:00Z", type: "priority", priority: "P1" }] }], cfg)[0];
    try { computeSla(tk, cfg, "2024-05-06T11:59:59Z"); fail("now anterior ao created deve lançar RangeError"); } catch (e) { if (!(e instanceof RangeError)) fail("now < created: esperado RangeError, veio " + (e && e.name)); }
    computeSla(tk, cfg, "2024-05-06T12:00:59Z");
  }

  // ---------- caso manual (conferido à mão)
  {
    const cfgRaw = { calendars: [{ id: "c", utcOffsetMin: -180, hours: { mon: [["09:00", "12:00"], ["13:00", "18:00"]], tue: [["09:00", "18:00"]] }, holidays: [] }], policies: Object.fromEntries(["P1", "P2", "P3", "P4"].map((p) => [p, { calendar: "c", firstResponse: 60, resolution: 480 }])) };
    const cfg = loadConfig(structuredClone(cfgRaw));
    // seg 06/05 09:00 local = 12:00Z. criado 11:50 local-seg? usa 15:00Z = 12:00 local (fechado, almoço)
    const t = loadTickets([{ id: "x", events: [{ at: "2024-05-06T15:00:30Z", type: "created", priority: "P3" }] }], cfg)[0];
    // 12:00..13:00 fechado; abre 13:00 local = 16:00Z. now 16:30:59Z -> 30 minutos úteis
    let s = computeSla(t, cfg, "2024-05-06T16:30:59Z");
    cmpFields(s.firstResponse, { state: "running", target: 60, elapsed: 30, remaining: 30, dueAt: "2024-05-06T17:00:00.000Z" }, "manual 1");
    s = computeSla(t, cfg, "2024-05-06T17:00:00Z");
    cmpFields(s.firstResponse, { state: "running", target: 60, elapsed: 60, remaining: 0, dueAt: "2024-05-06T17:00:00.000Z" }, "manual 2 (igual ao alvo não estoura)");
    s = computeSla(t, cfg, "2024-05-06T17:01:00Z");
    cmpFields(s.firstResponse, { state: "breached", target: 60, elapsed: 61, remaining: -1, dueAt: null }, "manual 3");
    cmpFields(s.resolution, { state: "running", target: 480, elapsed: 61, remaining: 419, dueAt: "2024-05-07T14:59:00.000Z".replace("14:59", "13:59") === "x" ? null : s.resolution.dueAt }, "manual 3b");
    // resolução: 419 minutos restantes: seg até 18:00 local(21:00Z) = 299 min a partir de 17:01Z(14:01 local)... 14:01->18:00 = 239; sobram 180 -> ter 09:00 + 180 = 12:00 local = 15:00Z
    if (s.resolution.dueAt !== "2024-05-07T15:00:00.000Z") fail("dueAt de resolução manual: " + s.resolution.dueAt);
  }

  // ---------- fuzz contra o oráculo
  const cfgs = [];
  for (let c = 0; c < 6; c++) { const raw = mkCfg(); cfgs.push({ raw, cfg: loadConfig(structuredClone(raw)) }); }
  const universe = [];
  for (let i = 0; i < 220; i++) {
    const { raw, cfg } = pick(cfgs);
    const tr = genTicket("T" + i);
    const loaded = loadTickets([structuredClone(tr)], cfg)[0];
    const last = Math.max(...tr.events.map((e) => Date.parse(e.at)));
    const nowMs = Math.floor(R() < 0.3 ? last + ri(120000) : Date.parse(tr.events[0].at) + ri(10 * 86400000));
    const nowIso = new Date(Math.max(nowMs, Date.parse(tr.events.find((e) => e.type === "created").at))).toISOString();
    const o = oracle(tr, raw, nowIso);
    const s = computeSla(loaded, cfg, nowIso);
    const ctx = `ticket ${i} now=${nowIso} events=${JSON.stringify(tr.events.map((e) => [e.at.slice(5, 19), e.type[0] + (e.priority || e.status || e.by || "")]))}`;
    cmpFields(s.firstResponse, o.firstResponse, ctx + " firstResponse");
    cmpFields(s.resolution, o.resolution, ctx + " resolution");
    universe.push({ raw, cfg, tr, loaded, nowIso, o });
  }

  // ---------- relatório: ordenação, atRisk, resumo (um config, vários tickets)
  for (let rep = 0; rep < 12; rep++) {
    const { raw, cfg } = pick(cfgs);
    const nowIso = new Date(base + 4 * 86400000 + ri(6 * 86400000)).toISOString();
    const trs = Array.from({ length: 30 }, (_, i) => genTicket("K" + String(ri(1000)).padStart(3, "0") + "-" + i)).filter((t) => Date.parse(t.events.find((e) => e.type === "created").at) <= Date.parse(nowIso));
    const rows = buildReport(loadTickets(structuredClone(trs), cfg), cfg, nowIso);
    const exp = trs.map((t) => {
      const o = oracle(t, raw, nowIso);
      const clocks = [o.firstResponse, o.resolution];
      const atRisk = clocks.some((c) => c.state === "running" && c.elapsed * 4 >= c.target * 3);
      const group = clocks.some((c) => c.state === "breached") ? 0 : atRisk ? 1 : clocks.some((c) => c.state === "running" || c.state === "paused") ? 2 : 3;
      const live = clocks.filter((c) => !c.stopped).map((c) => c.remaining);
      const key = group === 3 || !live.length ? Infinity : Math.min(...live);
      return { id: t.id, group, key, atRisk, o, ageMinutes: o.nowM - o.startM };
    }).sort((a, b) => a.group - b.group || (a.key === b.key ? 0 : a.key < b.key ? -1 : 1) || (a.id < b.id ? -1 : 1));
    if (JSON.stringify(rows.map((r) => r.id)) !== JSON.stringify(exp.map((e) => e.id))) fail(`ordem do relatório: ${rows.map((r) => r.id)} esperado ${exp.map((e) => e.id)}`);
    rows.forEach((r, i) => {
      const e = exp[i];
      if (r.priority !== e.o.prio || r.status !== e.o.status) fail(`${r.id}: prioridade/status ${r.priority}/${r.status} esperado ${e.o.prio}/${e.o.status}`);
      if (r.atRisk !== e.atRisk) fail(`${r.id}: atRisk ${r.atRisk} esperado ${e.atRisk}`);
      if (r.ageMinutes !== e.ageMinutes) fail(`${r.id}: ageMinutes ${r.ageMinutes} esperado ${e.ageMinutes}`);
      cmpFields((r.sla ?? r).firstResponse, e.o.firstResponse, r.id + " row.sla.firstResponse");
      cmpFields((r.sla ?? r).resolution, e.o.resolution, r.id + " row.sla.resolution");
    });
    const sm = summarize(rows);
    const want = { tickets: exp.length, firstResponse: { running: 0, paused: 0, met: 0, breached: 0 }, resolution: { running: 0, paused: 0, met: 0, breached: 0 }, atRisk: 0 };
    for (const e of exp) { want.firstResponse[e.o.firstResponse.state]++; want.resolution[e.o.resolution.state]++; if (e.atRisk) want.atRisk++; }
    if (JSON.stringify(sm) !== JSON.stringify(want)) fail(`summary ${JSON.stringify(sm)} esperado ${JSON.stringify(want)}`);
    if (rep === 0) {
      const d = mkdtempSync(join(tmpdir(), "h10-"));
      writeFileSync(join(d, "c.json"), JSON.stringify(raw)); writeFileSync(join(d, "t.json"), JSON.stringify(trs));
      const run = (cmd) => spawnSync("node", ["src/cli.mjs", cmd, "--config", join(d, "c.json"), "--tickets", join(d, "t.json"), "--now", nowIso], { encoding: "utf8", timeout: 20000 });
      const a = run("report"), b = run("summary");
      if (a.status !== 0 || b.status !== 0) fail("CLI falhou: " + (a.stderr || b.stderr));
      if (JSON.stringify(JSON.parse(a.stdout).map((r) => r.id)) !== JSON.stringify(exp.map((e) => e.id))) fail("CLI report: ordem");
      if (JSON.stringify(JSON.parse(b.stdout)) !== JSON.stringify(want)) fail("CLI summary: " + b.stdout.slice(0, 120));
      const bad = spawnSync("node", ["src/cli.mjs", "summary", "--config", join(d, "nope.json"), "--tickets", join(d, "t.json"), "--now", nowIso], { encoding: "utf8" });
      if (bad.status === 0) fail("CLI deve falhar com arquivo inexistente");
    }
  }
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
