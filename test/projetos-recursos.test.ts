import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/agent/permissions.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Session } from "../src/core/session.js";
import { Store } from "../src/core/store.js";
import { DIAGRAM_LIMITS, extractDiagrams, validateDiagram, visibleWhileStreaming } from "../src/projects/diagrams.js";
import { benchSessionId, chatSessionId, ProjectManager } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { sameToken, startServer } from "../src/server/server.js";

/**
 * Recursos da camada de projetos: diagramas apresentados pela IA, token local do núcleo, restaurar snapshot,
 * reinício com execução aberta e troca da chave na sessão principal. Tudo no modo demo (sem chave, sem rede).
 */

const tmp = (p = "armes-recursos-") => mkdtempSync(join(tmpdir(), p));
const BANCADAS = resolve(ROOT, "bancadas");

function setup(opts: { dbPath?: string; bancadasDir?: string; projectsDir?: string } = {}) {
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 60, maxSeconds: 600 };
  const store = new Store(opts.dbPath ?? ":memory:");
  const projects = new ProjectStore(opts.dbPath ?? ":memory:");
  const dir = tmp();
  const m = new ProjectManager({
    cfg,
    store,
    projects,
    makeLlm: () => new Llm(cfg, "demo"),
    projectsDir: opts.projectsDir ?? join(dir, "projetos"),
    bancadasDir: opts.bancadasDir ?? BANCADAS,
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
  });
  return { m, store, projects, dir, cfg };
}

function waitFor(m: ProjectManager, pid: string, pred: (e: any) => boolean, after = 0, ms = 60_000): Promise<any> {
  const hit = m.history(pid, after).find(pred);
  if (hit) return Promise.resolve(hit);
  return new Promise((ok, fail) => {
    const t = setTimeout(() => (off(), fail(new Error("evento não chegou"))), ms);
    const off = m.subscribe(pid, (e) => {
      if (e.seq !== undefined && e.seq <= after) return;
      if (pred(e)) (clearTimeout(t), off(), ok(e));
    });
  });
}
const lastSeq = (m: ProjectManager, pid: string) => m.history(pid).at(-1)?.seq ?? 0;
const idle = async (m: ProjectManager, pid: string) => {
  for (let i = 0; i < 300 && (m as any).lives.get(pid)?.chat?.session.isBusy; i++) await new Promise((ok) => setTimeout(ok, 20));
};

const ARCH = { title: "Arquitetura", kind: "architecture", data: { nodes: [{ id: "a", label: "A" }, { id: "b" }], edges: [{ from: "a", to: "b" }] } };
const block = (o: unknown) => "```diagrama\n" + JSON.stringify(o) + "\n```";

// ---------------------------------------------------------------- diagramas: validação e extração

test("diagrama: valida tipo, forma e tamanho, com mensagem para cada recusa", () => {
  const ok = validateDiagram(ARCH);
  assert.ok(ok.ok && ok.diagram.kind === "architecture" && ok.diagram.data.edges.length === 1);
  const no = (raw: unknown, re: RegExp) => {
    const r = validateDiagram(raw);
    assert.ok(!r.ok && re.test(r.error), JSON.stringify(r));
  };
  no([], /objeto/);
  no({ ...ARCH, title: "" }, /título/);
  no({ ...ARCH, kind: "pizza" }, /tipo inválido/);
  no({ ...ARCH, data: [] }, /data precisa/);
  no({ ...ARCH, data: { nodes: [] } }, /ao menos um nó/);
  no({ ...ARCH, data: { nodes: [{ id: "a" }, { id: "a" }] } }, /repetido/);
  no({ ...ARCH, data: { nodes: [{ label: "sem id" }] } }, /precisa de "id"/);
  no({ ...ARCH, data: { nodes: [{ id: "a" }], edges: [{ from: "a", to: "x" }] } }, /não existe em nodes/);
  no({ ...ARCH, data: { nodes: Array.from({ length: DIAGRAM_LIMITS.nodes + 1 }, (_, i) => ({ id: `n${i}` })) } }, /nós demais/);
  no({ ...ARCH, data: { nodes: [{ id: "a", desc: "x".repeat(40_000) }] } }, /grande demais/);
  no({ ...ARCH, bench: 3 }, /bench/);
});

test("diagrama de fluxo: moldura, formas, elemento por cima, sim/não e descrições", () => {
  const FLOW = {
    title: "Login",
    kind: "flow",
    data: {
      device: "browser",
      nodes: [
        { id: "ini", shape: "start", label: "Início" },
        { id: "login", label: "Entrar", sub: "/entrar", desc: "tela de login", screen: { blocks: [{ k: "input", id: "user", desc: "usuário insere o nome no campo" }, { k: "button", id: "ok" }] } },
        { id: "tem", shape: "decision", label: "Dados certos?" },
        { id: "erro", label: "Entrar", screen: { overlay: "snackbar", ghost: true } },
        { id: "fim", shape: "end", label: "Painel" },
      ],
      edges: [
        { from: "ini", to: "login", main: true },
        { from: "login", to: "tem", fromHot: "ok", gesture: "tap" },
        { from: "tem", to: "fim", answer: "sim", main: true },
        { from: "tem", to: "erro", answer: "nao", desc: "mostra o aviso de erro" },
      ],
    },
  };
  assert.ok(validateDiagram(FLOW).ok);
  const com = (mud: (d: any) => void) => { const d = JSON.parse(JSON.stringify(FLOW)); mud(d.data); return validateDiagram(d); };
  const no = (r: ReturnType<typeof validateDiagram>, re: RegExp) => assert.ok(!r.ok && re.test(r.error), JSON.stringify(r));
  no(com((d) => (d.device = "tv")), /device inválido/);
  no(com((d) => (d.nodes[2].shape = "hexagono")), /shape inválido/);
  no(com((d) => (d.nodes[3].screen.overlay = "modal")), /overlay inválido/);
  no(com((d) => (d.nodes[3].screen.ghost = "sim")), /ghost/);
  no(com((d) => (d.edges[2].answer = "yes")), /answer inválido/);
  no(com((d) => (d.nodes[1].screen.blocks[0].desc = "x".repeat(400))), /desc/);
  // os campos novos só valem no fluxo: arquitetura com "shape" estranho continua aceita
  assert.ok(validateDiagram({ ...ARCH, data: { ...ARCH.data, nodes: [{ id: "a", shape: "x" }, { id: "b" }] } }).ok);
});

test("diagrama: blocos saem do texto; JSON quebrado, bloco aberto e excesso viram erro; ao vivo o bloco nunca aparece", () => {
  const ex = extractDiagrams(`Montei a arquitetura.\n\n${block(ARCH)}\n\nQuer ajustar?`);
  assert.equal(ex.text, "Montei a arquitetura.\n\nQuer ajustar?");
  assert.equal(ex.diagrams.length, 1);
  assert.deepEqual(ex.errors, []);
  assert.deepEqual(extractDiagrams("sem bloco").diagrams, []);
  assert.match(extractDiagrams("x\n```diagrama\n{quebrado\n```").errors[0], /quebrado/);
  const open = extractDiagrams('antes\n```diagrama\n{"title":');
  assert.equal(open.text, "antes");
  assert.match(open.errors[0], /fechamento/);
  const many = extractDiagrams([1, 2, 3, 4].map(() => block(ARCH)).join("\n"));
  assert.equal(many.diagrams.length, DIAGRAM_LIMITS.perMessage);
  assert.match(many.errors[0], /no máximo/);

  // texto chegando caractere a caractere: o visível só cresce e nunca mostra a cerca do bloco
  const full = `Olha o desenho: \`código\` e\n${block(ARCH)}\nFim.`;
  let acc = "";
  let prev = "";
  for (const ch of full) {
    acc += ch;
    const vis = visibleWhileStreaming(acc);
    assert.ok(vis.startsWith(prev), "só cresce");
    assert.ok(!vis.includes("```diagrama") && !vis.includes('"nodes"'));
    prev = vis;
  }
  assert.equal(prev, "Olha o desenho: `código` e\n\nFim.");
});

// ---------------------------------------------------------------- diagramas: chat do projeto no modo demo

test("chat demo: 'arquitetura' apresenta um diagrama (evento diagram, bancada, mensagem com cartão, contexto); repetir atualiza o mesmo", async () => {
  const { m } = setup();
  const p = m.create({ name: "Loja da Ana", kind: "web" });
  const ctx0 = m.view(p.id).ctxParts.conversa;
  let after = lastSeq(m, p.id);
  const deltas: string[] = [];
  const off = m.subscribe(p.id, (e) => e.type === "delta" && deltas.push(String(e.text)));
  m.send(p.id, "Mostre a arquitetura do projeto");
  const ev = await waitFor(m, p.id, (e) => e.type === "diagram", after);
  // contrato do evento (o front depende dele)
  assert.deepEqual(Object.keys(ev).filter((k) => !["seq", "ts"].includes(k)).sort(), ["benchId", "diagram", "project", "projectId", "type"]);
  assert.equal(ev.projectId, p.id);
  assert.equal(ev.benchId, "front-end", "sem foco: a primeira bancada");
  assert.deepEqual(Object.keys(ev.diagram).sort(), ["ai", "at", "data", "id", "kind", "source", "title"]);
  assert.equal(ev.diagram.kind, "architecture");
  assert.equal(ev.diagram.title, "Arquitetura de Loja da Ana");
  assert.equal(ev.diagram.source, "chat");
  assert.ok(ev.diagram.data.nodes.some((n: any) => n.label === "API"));
  const msg = await waitFor(m, p.id, (e) => e.type === "message" && e.message.diagram, after);
  assert.deepEqual(msg.message.diagram, { id: ev.diagram.id, benchId: "front-end", projectId: p.id });
  assert.doesNotMatch(msg.message.t, /```/);
  assert.match(msg.message.t, /arquitetura/);
  await idle(m, p.id);
  off();
  assert.ok(deltas.length > 0 && !deltas.join("").includes("```"), "o bloco não vai ao vivo");

  const v = m.view(p.id);
  const bench = v.benches.find((b) => b.id === "front-end")!;
  assert.equal(bench.diagrams.length, 1);
  assert.equal(bench.diagrams[0].id, ev.diagram.id);
  assert.ok(v.ctxParts.conversa > ctx0, "o diagrama conta no contexto");
  assert.ok(v.cost.parts.find(([k]) => k === "Chat")![1] > 0, "custo real da chamada que gerou o diagrama");

  // de novo: mesmo tipo e título = atualização (mesmo id), não cópia
  after = lastSeq(m, p.id);
  m.send(p.id, "mostre a arquitetura de novo");
  const again = await waitFor(m, p.id, (e) => e.type === "diagram", after);
  assert.equal(again.diagram.id, ev.diagram.id);
  await idle(m, p.id);
  assert.equal(m.view(p.id).benches.find((b) => b.id === "front-end")!.diagrams.length, 1);

  // bancada em foco (POST messages com bench) recebe o diagrama; o plano vira grafo
  after = lastSeq(m, p.id);
  m.send(p.id, "Monte o plano de execução", "api");
  const plan = await waitFor(m, p.id, (e) => e.type === "diagram", after);
  assert.equal(plan.benchId, "api");
  assert.equal(plan.diagram.kind, "graph");
  assert.ok(plan.diagram.data.nodes.some((n: any) => n.type === "parallel"));
  await idle(m, p.id);
  assert.throws(() => m.send(p.id, "oi", "nao-tem"), (e: any) => e.status === 404);
  assert.throws(() => m.send(p.id, "oi", 3), /bench/);
});

test("diagrama inválido é recusado com mensagem; saída de agente de bancada com diagrama vira peça da bancada", () => {
  const { m } = setup();
  const p = m.create({ name: "Recusa", kind: "web" });
  const on = (m as any).onEvent.bind(m);
  on(p.id, undefined, { type: "message", id: "m-ruim", role: "commander", text: `Veja.\n${block({ title: "X", kind: "pizza", data: { nodes: [{ id: "a" }] } })}` });
  const bad = m.view(p.id).messages.find((x) => x.id === "m-ruim")!;
  assert.match(bad.t, /^Veja\.\n\n_\(diagrama recusado: tipo inválido/);
  assert.equal((bad as any).diagram, undefined);
  on(p.id, undefined, { type: "message", id: "m-fora", role: "commander", text: block({ ...ARCH, bench: "nao-tem" }) });
  assert.match(m.view(p.id).messages.find((x) => x.id === "m-fora")!.t, /bancada desconhecida/);
  assert.ok(m.view(p.id).benches.every((b) => b.diagrams.length === 0));

  const agent = { id: "r1-executar-1", runId: "r1", name: "API · implementador", role: "executor", tier: "medium", model: "x", status: "done", usage: { input: 0, output: 0, costUsd: 0 }, output: `Pronto.\n${block({ ...ARCH, title: "Rotas da API", bench: "front-end" })}` };
  on(p.id, "api", { type: "agent", agent });
  on(p.id, "api", { type: "agent", agent }); // o mesmo evento de novo não duplica
  const api = m.view(p.id).benches.find((b) => b.id === "api")!;
  assert.equal(api.diagrams.length, 1, "o diagrama do agente fica na bancada dele");
  assert.equal(api.diagrams[0].title, "Rotas da API");
  const card = m.view(p.id).messages.filter((x) => (x as any).diagram?.benchId === "api");
  assert.equal(card.length, 1);
  assert.equal(card[0].bench, "api");
  assert.ok(m.history(p.id).some((e) => e.type === "diagram" && e.benchId === "api"));
});

// ---------------------------------------------------------------- bancadas: definição de todas e sincronização

test("todas as bancadas dos três tipos têm definição; projeto antigo ganha a definição quando ela entra na biblioteca", async () => {
  const lib = tmp("armes-lib-");
  cpSync(join(BANCADAS, "ecc"), join(lib, "ecc"), { recursive: true });
  cpSync(join(BANCADAS, "_base"), join(lib, "_base"), { recursive: true });
  cpSync(join(BANCADAS, "api"), join(lib, "api"), { recursive: true });
  const dir = tmp();
  const db = join(dir, "armes.db");
  const a = setup({ dbPath: db, bancadasDir: lib, projectsDir: join(dir, "projetos") });
  const p = a.m.create({ name: "Antigo", kind: "mobile" });
  assert.deepEqual(p.benches.map((b) => [b.id, b.definida]), [["interface", false], ["api", true], ["publicacao", false]]);
  await assert.rejects(a.m.startBench(p.id, "interface"), (e: any) => e.status === 409 && /definição/.test(e.message));
  a.m.close();

  // a biblioteca completa chega (novo início do app): as instâncias passam a ter definição e etapas
  const b = setup({ dbPath: db, projectsDir: join(dir, "projetos") });
  const v = b.m.view(p.id);
  assert.ok(v.benches.every((x) => x.definida && x.progress.total > 0), JSON.stringify(v.benches.map((x) => [x.id, x.definida])));
  assert.equal(v.benches[0].name, "Interface");
  for (const kind of ["web", "mobile", "hardware"] as const) assert.ok(b.m.create({ name: `T ${kind}`, kind }).benches.every((x) => x.definida));

  // a Interface roda com a definição do Front-end (descoberta em fases: começa pelo designer), numa sessão própria da instância
  const after = lastSeq(b.m, p.id);
  const started = await b.m.startBench(p.id, "interface");
  assert.equal(started.agent, "designer");
  // o demo não pergunta: a fase de referências termina e vira o cartão de aprovação (a bancada espera)
  await waitFor(b.m, p.id, (e) => e.type === "bench" && e.bench.id === "interface" && e.bench.state === "waiting" && e.bench.fase?.atual === "referencias", after);
  assert.ok(b.store.getSession(benchSessionId(p.id, "interface")));
  assert.ok(b.projects.messages(p.id).some((m) => m.ask?.kind === "phase" && m.ask.bench === "interface" && m.ask.fase === "referencias"));
});

// ---------------------------------------------------------------- restaurar snapshot

test("restaurar snapshot: volta a pasta, guarda o estado anterior, 404/400/409 e recusa com bancada rodando", async () => {
  const { m } = setup();
  const p = m.create({ name: "Desfazer", kind: "web" });
  const dir = m.dirOf({ slug: p.slug } as any);
  let after = lastSeq(m, p.id);
  await m.startBench(p.id, "api");
  const done = await waitFor(m, p.id, (e) => e.type === "bench" && e.bench.id === "api" && e.bench.state === "done", after);
  assert.ok(existsSync(join(dir, "src/PLANO-api.md")));
  const before = done.bench.snapshots.find((s: any) => /^antes: bancada api/.test(s.label));
  assert.ok(before, "snapshot de antes da bancada");
  writeFileSync(join(dir, "README.md"), "mexido\n");
  writeFileSync(join(dir, "extra.txt"), "novo\n");

  await assert.rejects(m.restoreBench(p.id, "api", "nao-existe"), (e: any) => e.status === 404);
  await assert.rejects(m.restoreBench(p.id, "api", undefined), (e: any) => e.status === 400);
  await assert.rejects(m.restoreBench(p.id, "nao-tem", before.id), (e: any) => e.status === 404);
  await assert.rejects(m.restoreBench("p-nao", "api", before.id), (e: any) => e.status === 404);

  after = lastSeq(m, p.id);
  const r = await m.restoreBench(p.id, "api", before.id);
  assert.equal(r.ok, true);
  assert.ok(r.backup, "o estado anterior vira snapshot");
  assert.ok(!existsSync(join(dir, "src/PLANO-api.md")), "o que a bancada gravou saiu");
  assert.ok(!existsSync(join(dir, "extra.txt")));
  assert.match(readFileSync(join(dir, "README.md"), "utf8"), /^# Desfazer/);
  assert.ok(r.bench.snapshots.some((s) => s.id === r.backup && /antes de restaurar/.test(s.label)));
  await waitFor(m, p.id, (e) => e.type === "message" && e.message.system && /Restaurei/.test(e.message.t), after);

  // desfazer a restauração com o snapshot guardado
  await m.restoreBench(p.id, "api", r.backup!);
  assert.ok(existsSync(join(dir, "src/PLANO-api.md")) && existsSync(join(dir, "extra.txt")));

  // bancada rodando (esperando permissão no modo default): 409
  const q = m.create({ name: "Rodando", kind: "web", permissionMode: "default" });
  after = lastSeq(m, q.id);
  const st = await m.startBench(q.id, "banco-de-dados");
  await waitFor(m, q.id, (e) => e.type === "message" && e.message.ask?.kind === "permission", after);
  await assert.rejects(m.restoreBench(q.id, "banco-de-dados", st.snapshot), (e: any) => e.status === 409 && /rodando/.test(e.message));
  m.stop(q.id);
});

// ---------------------------------------------------------------- reinício com execução aberta

test("reinício com execução aberta: bancada e chat voltam interrompidos, pergunta fechada e custo sem duplicar", async () => {
  const dir = tmp();
  const db = join(dir, "armes.db");
  const projectsDir = join(dir, "projetos");
  const a = setup({ dbPath: db, projectsDir });
  const p = a.m.create({ name: "Queda", kind: "web" });
  // estado gravado no instante da queda: execução aberta na bancada api e no chat, bancada "rodando", permissão pendente
  const bsid = benchSessionId(p.id, "api");
  const csid = chatSessionId(p.id);
  a.store.createSession(bsid, Date.now(), projectsDir);
  a.store.createSession(csid, Date.now(), projectsDir);
  a.store.saveRun({ id: "run-b", task: "bancada api", workflow: "bancada-api", status: "running", iterations: 2, totalUsd: 0.0123, activeMs: 1000, startedAt: Date.now() - 5000, session: bsid });
  a.store.saveRun({ id: "run-c", task: "tarefa do chat", workflow: "plan-and-build", status: "waiting_approval", iterations: 1, totalUsd: 0.002, activeMs: 500, startedAt: Date.now() - 4000, session: csid });
  const bench = a.projects.benches(p.id).find((b) => b.id === "api")!;
  bench.state = "waiting";
  bench.agents = [{ id: "run-b-executar-1", color: "blue", state: "waiting", task: "Aguardando sua resposta" }];
  bench.pending = { q: "Permitir write_file em src/x.ts?", opts: ["Permitir", "Negar"], kind: "permission", ref: "perm-1" };
  a.projects.saveBench(p.id, 2, bench);
  a.projects.saveMessage(p.id, { id: "perm-perm-1", from: "ai", t: "API pede permissão.", ts: Date.now(), bench: "api", ask: { q: "Permitir?", opts: ["Permitir", "Negar"], picked: null, kind: "permission", ref: "perm-1", pending: true, bench: "api" } });
  const costBefore = a.m.view(p.id).cost;
  assert.ok(Math.abs(costBefore.total - 0.0143) < 1e-9);
  const vistoAte = Math.max(0, ...a.m.history(p.id, 0).map((e: any) => e.seq ?? 0));   // a tela viu até aqui antes da queda
  a.m.close();

  // o app volta: novo gerente no mesmo banco
  const b = setup({ dbPath: db, projectsDir });
  await waitFor(b.m, p.id, (e) => e.type === "bench" && e.bench.id === "api" && e.bench.lastRun?.status === "interrupted");
  const v = b.m.view(p.id);
  const api = v.benches.find((x) => x.id === "api")!;
  assert.equal(api.state, "idle");
  assert.equal(api.pending, undefined);
  assert.ok(api.agents.every((x) => x.state !== "working" && x.state !== "waiting"));
  assert.equal(b.store.getRun("run-b")!.status, "interrupted");
  assert.equal(b.store.getRun("run-c")!.status, "interrupted", "chat sem checkpoint: encerra em vez de retomar");
  assert.deepEqual(b.store.openRuns(), []);
  const perm = v.messages.find((x) => x.id === "perm-perm-1")!;
  assert.equal(perm.ask!.picked, "—");
  assert.match(perm.t, /o app foi fechado/);
  // a tela que volta a se ligar com ?after= recebe o fechamento (antes ela seguia com o cartão aberto e o clique dava 409)
  const depois = b.m.history(p.id, vistoAte);
  assert.ok(depois.some((e: any) => e.type === "message" && e.message.id === "perm-perm-1" && e.message.ask.picked === "—"), "evento do cartão encerrado");
  assert.ok(depois.some((e: any) => e.type === "bench" && e.bench.id === "api" && e.bench.state === "idle"), "evento da bancada parada");
  assert.ok(v.messages.some((x) => x.system && /interrompida porque o app foi fechado/.test(x.t)));
  assert.notEqual(v.status, "running");
  assert.equal(v.cost.total, costBefore.total, "custo igual: nada é cobrado de novo");
  assert.deepEqual(v.cost.parts, costBefore.parts);
});

// ---------------------------------------------------------------- chave na sessão principal

test("chave nova vale na sessão principal sem reiniciar: livre troca já, ocupada troca quando terminar", async () => {
  const cfg = loadConfig();
  const store = new Store(":memory:");
  const s = new Session(cfg, loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")), new Llm(cfg, "demo"), store, { project: tmp(), audit: new AuditLog() });
  const live = new Llm(cfg, "live", { env: { OPENROUTER_API_KEY: "sk-or-" + "a".repeat(24) } });
  s.send("oi");
  assert.equal(s.isBusy, true);
  s.setLlm(live);
  assert.equal(s.mode, "demo", "no meio da resposta continua o mesmo provedor");
  for (let i = 0; i < 300 && s.isBusy; i++) await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(s.mode, "live");
  s.setLlm(new Llm(cfg, "demo"));
  assert.equal(s.mode, "demo", "livre: troca na hora");
});

test("HTTP: a chave enviada pelo app troca o modo da sessão principal (sem modo fixo; nenhuma chamada ao modelo)", async () => {
  // sem chave nem modo no ambiente durante o teste (uma chave real no ambiente da máquina não pode ser usada aqui)
  const saved = Object.fromEntries(["ARMES_MODE", "OPENROUTER_API_KEY", "ARMES_OPENROUTER_KEY"].map((k) => [k, process.env[k]]));
  for (const k of Object.keys(saved)) delete process.env[k];
  const dir = tmp("armes-srv-chave-");
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), uiDir: join(dir, "sem-ui"), project: join(dir, "principal"), projectsDir: join(dir, "projetos") });
  const base = `http://127.0.0.1:${srv.port}`;
  try {
    assert.equal(srv.session.mode, "demo");
    const set = await fetch(base + "/api/config/key", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: "sk-or-" + "b".repeat(24) }) });
    assert.deepEqual(await set.json(), { ok: true, mode: "live", hasKey: true });
    assert.equal(srv.session.mode, "live");
    assert.equal((await (await fetch(base + "/api/info")).json()).mode, "live");
    await fetch(base + "/api/config/key", { method: "DELETE" });
    assert.equal(srv.session.mode, "demo");
  } finally {
    await srv.close();
    for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v;
  }
});

// ---------------------------------------------------------------- token local

test("token local: comparação em tempo constante, /api/* exige x-armes-token ou ?token= (menos GET /api/health), /events também", async () => {
  assert.equal(sameToken("abc", "abc"), true);
  assert.equal(sameToken("abd", "abc"), false);
  assert.equal(sameToken("", "abc"), false);
  assert.equal(sameToken("abc-mais-longo", "abc"), false);

  const dir = tmp("armes-srv-token-");
  const token = "tok-" + "z".repeat(40);
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", uiDir: join(dir, "sem-ui"), project: join(dir, "principal"), projectsDir: join(dir, "projetos"), coreToken: token });
  const base = `http://127.0.0.1:${srv.port}`;
  const st = async (p: string, init: RequestInit = {}) => (await fetch(base + p, init)).status;
  try {
    assert.equal(await st("/api/health"), 200, "saúde sem token (a ponte espera o núcleo subir)");
    const r401 = await fetch(base + "/api/projects");
    assert.equal(r401.status, 401);
    assert.match((await r401.json()).error, /token/);
    assert.equal(await st("/api/projects", { headers: { "x-armes-token": "errado" } }), 401);
    assert.equal(await st("/api/projects", { headers: { "x-armes-token": token } }), 200);
    assert.equal(await st(`/api/projects?token=${token}`), 200);
    assert.equal(await st("/api/info"), 401, "rotas antigas em /api também");
    assert.equal(await st("/api/health", { method: "POST" }), 401, "só o GET da saúde é livre");
    assert.equal(await st("/api/config/key", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: "sk-or-" + "a".repeat(20) }) }), 401);
    assert.equal(await st("/api/config/key", { method: "POST", headers: { "content-type": "application/json", "x-armes-token": token }, body: JSON.stringify({ key: "sk-or-" + "a".repeat(20) }) }), 200);
    const created = await fetch(base + "/api/projects", { method: "POST", headers: { "content-type": "application/json", "x-armes-token": token }, body: JSON.stringify({ name: "Com token", kind: "web" }) });
    const id = (await created.json()).id;
    assert.equal(await st(`/api/projects/${id}/events`), 401);
    const ac = new AbortController();
    const sse = await fetch(`${base}/api/projects/${id}/events?token=${token}`, { signal: ac.signal });
    assert.equal(sse.status, 200, "EventSource não manda cabeçalho: ?token= vale");
    ac.abort();
    assert.equal(await st("/events"), 401);
    assert.equal(await st("/qualquer-tela"), 200, "estáticos fora de /api ficam livres");
    // preflight do navegador passa sem token e anuncia o cabeçalho
    const pre = await new Promise<{ code: number; allow: string }>((ok, fail) => {
      const req = request(base + "/api/projects", { method: "OPTIONS", headers: { origin: "armes://app", "access-control-request-headers": "x-armes-token" } }, (res) => (res.resume(), ok({ code: res.statusCode!, allow: String(res.headers["access-control-allow-headers"]) })));
      req.on("error", fail);
      req.end();
    });
    assert.equal(pre.code, 204);
    assert.match(pre.allow, /x-armes-token/);
  } finally {
    await srv.close();
  }

  // sem token: comportamento antigo; com ARMES_CORE_TOKEN no ambiente: exige
  const prev = process.env.ARMES_CORE_TOKEN;
  process.env.ARMES_CORE_TOKEN = token;
  const dir2 = tmp("armes-srv-token-env-");
  const srv2 = await startServer({ port: 0, dbPath: join(dir2, "armes.db"), mode: "demo", uiDir: join(dir2, "sem-ui"), project: join(dir2, "principal"), projectsDir: join(dir2, "projetos") });
  try {
    assert.equal((await fetch(`http://127.0.0.1:${srv2.port}/api/projects`)).status, 401);
  } finally {
    if (prev === undefined) delete process.env.ARMES_CORE_TOKEN;
    else process.env.ARMES_CORE_TOKEN = prev;
    await srv2.close();
  }
});

test("HTTP: restaurar snapshot pela rota (corpo, 404, 409 com bancada rodando)", async () => {
  const dir = tmp("armes-srv-restore-");
  mkdirSync(join(dir, "projetos"), { recursive: true });
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", uiDir: join(dir, "sem-ui"), project: join(dir, "principal"), projectsDir: join(dir, "projetos") });
  const base = `http://127.0.0.1:${srv.port}`;
  const call = async (method: string, p: string, body?: unknown) => {
    const r = await fetch(base + p, { method, headers: body !== undefined ? { "content-type": "application/json" } : {}, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  try {
    const p = (await call("POST", "/api/projects", { name: "Rota", kind: "web" })).body;
    assert.equal((await call("POST", `/api/projects/${p.id}/benches/api/restore`, { snapshotId: "x" })).status, 404);
    assert.equal((await call("POST", `/api/projects/${p.id}/benches/api/restore`, {})).status, 400);
    assert.equal((await call("GET", `/api/projects/${p.id}/benches/api/restore`)).status, 405);
    const started = await call("POST", `/api/projects/${p.id}/benches/api/start`, {});
    assert.equal(started.status, 202);
    const busy = await call("POST", `/api/projects/${p.id}/benches/api/restore`, { snapshotId: started.body.snapshot });
    assert.equal(busy.status, 409);
    for (let i = 0; i < 1200; i++) {
      const v = (await call("GET", `/api/projects/${p.id}`)).body;
      if (v.benches.find((b: any) => b.id === "api").state === "done") break;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    const ok = await call("POST", `/api/projects/${p.id}/benches/api/restore`, { snapshotId: started.body.snapshot });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.ok, true);
    assert.ok(ok.body.backup);
  } finally {
    await srv.close();
  }
});
