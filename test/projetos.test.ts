import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/agent/permissions.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { listTree, ProjectFileError, readProjectFile, safeResolve } from "../src/projects/files.js";
import { benchSessionId, benchTask, benchWorkflow, chatSessionId, planFileOf, ProjectError, ProjectManager } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { startServer } from "../src/server/server.js";
import { loadBancadas } from "../src/workbench/bancada.js";
import { listSnapshots } from "../src/workbench/git-snapshot.js";

/** Camada de projetos (src/projects) e rotas /api/projects, no modo demo (sem chave, sem rede). */

const tmp = (p = "armes-projetos-") => mkdtempSync(join(tmpdir(), p));
const BANCADAS = resolve(ROOT, "bancadas");

function setup() {
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 60, maxSeconds: 600 };
  const store = new Store(":memory:");
  const projects = new ProjectStore(":memory:");
  const dir = tmp();
  const m = new ProjectManager({
    cfg,
    store,
    projects,
    makeLlm: () => new Llm(cfg, "demo"),
    projectsDir: join(dir, "projetos"),
    bancadasDir: BANCADAS,
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
  });
  return { m, store, projects, dir };
}

/** Espera um evento do projeto com seq > after (histórico primeiro, depois ao vivo). */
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

test("criar projeto por tipo: instâncias de bancada certas, etapas derivadas, pasta com .gitignore e primeira pergunta", () => {
  const { m } = setup();
  const web = m.create({ name: "Loja da Ana", kind: "web", summary: "Loja de cerâmica com Pix." });
  assert.deepEqual(web.benches.map((b) => [b.id, b.definida]), [["front-end", true], ["banco-de-dados", true], ["api", true]]);
  assert.deepEqual(web.steps.map((s) => s.n), ["Escopo", "Front-end", "Banco de dados", "API", "Integração", "Entrega"]);
  assert.equal(web.status, "draft");
  assert.equal(web.slug, "loja-da-ana");
  const api = web.benches.find((b) => b.id === "api")!;
  const def = loadBancadas(BANCADAS).bancadas.find((b) => b.id === "api")!;
  assert.deepEqual(api.steps.map((s) => s.t), def.etapas);
  assert.deepEqual(api.progress, { done: 0, total: def.etapas.length });
  assert.equal(web.messages.length, 1);
  assert.equal(web.messages[0].ask?.kind, "menu");
  assert.match(web.messages[0].t, /Loja da Ana/);
  assert.equal(web.cost.total, 0);
  assert.ok(web.ctx > 0 && web.ctx < 100);
  assert.deepEqual(Object.keys(web.ctxParts), ["sistema", "conversa", "arquivos", "ferramentas"]);
  assert.ok(web.tree.some((n) => n.name === "README.md"));
  assert.ok(!web.tree.some((n) => n.name === ".armes"));

  const dir = m.dirOf({ slug: web.slug } as any);
  assert.match(readFileSync(join(dir, ".gitignore"), "utf8"), /^\.armes\/$/m);

  const mob = m.create({ name: "Diário", kind: "mobile" });
  assert.deepEqual(mob.benches.map((b) => [b.id, b.name, b.definida]), [["interface", "Interface", true], ["api", "API", true], ["publicacao", "Publicação", true]]);
  const fe = loadBancadas(BANCADAS).bancadas.find((b) => b.id === "front-end")!;
  assert.deepEqual(mob.benches[0].steps.map((s) => s.t), fe.etapas, "a Interface do mobile usa a definição do Front-end");
  const hw = m.create({ name: "Estufa", kind: "hardware" });
  assert.deepEqual(hw.benches.map((b) => b.id), ["esquematico", "firmware", "placa"]);
  assert.ok(hw.benches.every((b) => b.definida && b.progress.total > 0));

  // mesmo nome: pasta própria
  const again = m.create({ name: "Loja da Ana", kind: "web" });
  assert.equal(again.slug, "loja-da-ana-2");

  assert.throws(() => m.create({ name: "", kind: "web" }), ProjectError);
  assert.throws(() => m.create({ name: "x", kind: "desktop" }), /tipo inválido/);
  assert.throws(() => m.create({ name: "x", kind: "web", permissionMode: "tudo" }), /modo de permissão/);
  assert.equal(m.list().length, 4);
});

test("renomear, arquivar e restaurar; arquivado recusa ações", () => {
  const { m } = setup();
  const p = m.create({ name: "Antigo", kind: "web" });
  const r = m.update(p.id, { name: "Novo nome", summary: "outro resumo", permissionMode: "default" });
  assert.equal(r.name, "Novo nome");
  assert.equal(r.slug, p.slug, "a pasta não muda");
  assert.equal(r.permissionMode, "default");
  assert.throws(() => m.update(p.id, { cor: "azul" } as any), /campos não aceitos/);
  m.archive(p.id);
  assert.equal(m.list().length, 0);
  assert.equal(m.list(true).length, 1);
  assert.throws(() => m.send(p.id, "oi"), (e: any) => e.status === 409);
  m.update(p.id, { archived: false });
  assert.equal(m.list().length, 1);
  assert.throws(() => m.view("nao-existe"), (e: any) => e.status === 404);
});

test("árvore e arquivo: ignora .git/.armes/node_modules, limita profundidade e itens, recusa travessia, absoluto, link e binário", () => {
  const root = tmp("armes-arvore-");
  mkdirSync(join(root, "src/a/b/c"), { recursive: true });
  mkdirSync(join(root, ".git"), { recursive: true });
  mkdirSync(join(root, ".armes"), { recursive: true });
  mkdirSync(join(root, "node_modules/x"), { recursive: true });
  writeFileSync(join(root, "src/index.ts"), "export const a = 1;\n");
  writeFileSync(join(root, "src/a/b/c/fundo.txt"), "fundo");
  writeFileSync(join(root, ".armes/segredo.txt"), "não");
  writeFileSync(join(root, "img.bin"), Buffer.from([1, 2, 0, 3]));
  writeFileSync(join(root, "grande.txt"), "x".repeat(5000));

  const { tree } = listTree(root);
  assert.deepEqual(tree.map((n) => n.name), ["src", "grande.txt", "img.bin"]);
  const shallow = listTree(root, { maxDepth: 2 });
  assert.equal(shallow.truncated, true);
  const few = listTree(root, { maxItems: 2 });
  assert.equal(few.count, 2);
  assert.equal(few.truncated, true);

  assert.equal(readProjectFile(root, "src/index.ts").content, "export const a = 1;\n");
  assert.equal(readProjectFile(root, "./src//index.ts").path, "src/index.ts");
  const cut = readProjectFile(root, "grande.txt", 100);
  assert.equal(cut.content.length, 100);
  assert.equal(cut.truncated, true);
  assert.equal(cut.size, 5000);

  const refused = (p: string, status: number) =>
    assert.throws(() => readProjectFile(root, p), (e: any) => e instanceof ProjectFileError && e.status === status && !e.message.includes(root), p);
  refused("../fora.txt", 403);
  refused("src/../../fora.txt", 403);
  refused("/etc/passwd", 403);
  refused("C:\\Windows\\win.ini", 403);
  refused("\\\\servidor\\x", 403);
  refused(".armes/segredo.txt", 403);
  refused(".git/config", 403);
  refused("nao-existe.txt", 404);
  refused("img.bin", 415);
  refused("", 400);
  assert.throws(() => readProjectFile(root, "src"), /pasta/);

  // link simbólico (junção no Windows) para fora da pasta: nem na árvore, nem lido
  const outside = tmp("armes-fora-");
  writeFileSync(join(outside, "segredo.txt"), "segredo");
  let linked = false;
  try {
    symlinkSync(outside, join(root, "atalho"), "junction");
    linked = true;
  } catch {
    /* sistema sem permissão para links: o resto do teste vale */
  }
  if (linked) {
    assert.ok(!listTree(root).tree.some((n) => n.name === "atalho"));
    refused("atalho/segredo.txt", 403);
    assert.throws(() => safeResolve(root, "atalho"), /link/);
  }
});

test("mensagem no modo demo: o chefe do projeto responde no chat do projeto e o custo real entra na parte Chat", async () => {
  const { m, store } = setup();
  const p = m.create({ name: "Conversa", kind: "web" });
  const after = lastSeq(m, p.id);
  assert.deepEqual(m.send(p.id, "oi"), { ok: true });
  const me = m.view(p.id).messages.find((x) => x.from === "me");
  assert.equal(me?.t, "oi");
  const reply = await waitFor(m, p.id, (e) => e.type === "message" && e.message.from === "ai" && !e.message.system && !e.message.ask, after);
  assert.match(reply.message.t, /Sou o Chefe do projeto Conversa/);
  await waitFor(m, p.id, (e) => e.type === "usage" && e.cost.total > 0, after);
  const v = m.view(p.id);
  const chat = v.cost.parts.find(([k]) => k === "Chat")!;
  const sess = store.getSession(chatSessionId(p.id))!;
  assert.ok(chat[1] > 0);
  assert.ok(Math.abs(chat[1] - (sess.chatUsd + sess.runsUsd)) < 1e-6, "custo vem da sessão do núcleo");
  assert.equal(v.cost.total, chat[1]);
  assert.equal(v.status, "running", "saiu do rascunho");
  assert.equal(m.usage().projects[0].total, v.cost.total);
  assert.throws(() => m.send(p.id, ""), /texto/);
  assert.throws(() => m.send(p.id, "x".repeat(20_001)), (e: any) => e.status === 413);
});

test("decisão: menu apresenta o diagrama, tarefa abre o plano, aprovação vira decisão do projeto e o Implementer grava na pasta do projeto", async () => {
  const { m } = setup();
  // sem a bancada Front-end (descoberta em fases): pedido de construir que nenhuma bancada cobre abre o plano do chefe
  const p = m.create({ name: "Fluxo", kind: "web", benches: ["api"] });
  const kickoff = p.messages[0];
  assert.throws(() => m.decide(p.id, { messageId: kickoff.id, answer: "Outra coisa" }), /fora das opções/);
  let after = lastSeq(m, p.id);
  m.decide(p.id, { messageId: kickoff.id, answer: "Mapear o fluxo de uso" });
  assert.equal(m.view(p.id).messages[0].ask?.picked, "Mapear o fluxo de uso");
  // o menu do front pede diagramas: no modo demo o chefe do projeto apresenta o fluxo (sem abrir tarefa)
  const dg = await waitFor(m, p.id, (e) => e.type === "diagram", after);
  assert.equal(dg.diagram.kind, "flow");
  await waitFor(m, p.id, (e) => e.type === "message" && e.message.diagram?.id === dg.diagram.id, after);
  for (let i = 0; i < 100 && (m as any).lives.get(p.id)?.chat?.session.isBusy; i++) await new Promise((ok) => setTimeout(ok, 20));
  after = lastSeq(m, p.id);
  m.send(p.id, "Implemente a página inicial do projeto");
  const ap = await waitFor(m, p.id, (e) => e.type === "message" && e.message.ask?.kind === "approval" && !e.message.ask.picked, after);
  assert.equal(m.view(p.id).status, "waiting");
  after = lastSeq(m, p.id);
  const r = m.decide(p.id, { messageId: ap.message.id, answer: "Aprovar" });
  assert.deepEqual(r.recorded, { q: ap.message.ask.q, a: "Aprovar" });
  assert.throws(() => m.decide(p.id, { messageId: ap.message.id, answer: "Aprovar" }), (e: any) => e.status === 409);
  await waitFor(m, p.id, (e) => e.type === "project" && e.info.status === "running" && !m.view(p.id).messages.some((x) => x.ask && !x.ask.picked && x.ask.kind !== "menu"), after);
  const dir = m.dirOf({ slug: p.slug } as any);
  // espera o fim da execução (o Implementer grava armes-demo.md no modo acceptEdits)
  for (let i = 0; i < 200 && !existsSync(join(dir, "armes-demo.md")); i++) await new Promise((ok) => setTimeout(ok, 100));
  assert.ok(existsSync(join(dir, "armes-demo.md")), "o agente do chat grava na pasta do projeto");
  assert.deepEqual(m.view(p.id).decisions, []);
  assert.equal(m.view(p.id).aprovacoes?.length, 1);
  assert.equal(m.view(p.id).aprovacoes?.[0].q, ap.message.ask.q);
  assert.equal(m.view(p.id).aprovacoes?.[0].a, "Aprovar");
  assert.equal(m.view(p.id).aprovacoes?.[0].kind, "approval");

  // decisão livre numa bancada
  const free = m.decide(p.id, { bench: "api", q: "Como o cliente paga?", answer: "Pix" });
  assert.deepEqual(free.recorded, { bench: "api", q: "Como o cliente paga?", a: "Pix" });
  assert.deepEqual(m.view(p.id).benches.find((b) => b.id === "api")!.decisions, [{ q: "Como o cliente paga?", a: "Pix" }]);
  assert.throws(() => m.decide(p.id, { bench: "nao-tem", answer: "x", q: "y" }), (e: any) => e.status === 404);
  assert.throws(() => m.decide(p.id, { answer: "" }), /answer/);
  m.stop(p.id);
});

test("bancada roda com o agente principal, grava só em gravarEm na pasta do projeto, cria snapshots antes/depois e soma o custo", async () => {
  const { m, store } = setup();
  const p = m.create({ name: "Pedidos", kind: "web", summary: "API de pedidos." });
  const def = loadBancadas(BANCADAS).bancadas.find((b) => b.id === "api")!;
  assert.equal(planFileOf(def), "src/PLANO-api.md");
  const wf = benchWorkflow(def);
  const node = wf.nodes[0] as any;
  assert.deepEqual(node.writePaths, [...def.agentes.find((a) => a.principal)!.gravarEm!, "artefatos/**"]); // + artefatos HTML
  assert.match(node.system, /01-api-design-rest-openapi/, "índice das skills do agente no prompt");
  assert.match(benchTask({ name: "Pedidos", kind: "web", summary: "", decisions: [] } as any, def, { decisions: [{ q: "Pagamento", a: "Pix", at: 0 }] } as any, ""), /Pagamento: Pix/);

  await assert.rejects(m.startBench(p.id, "nao-tem"), (e: any) => e.status === 404);

  const after = lastSeq(m, p.id);
  const started = await m.startBench(p.id, "api");
  assert.equal(started.bench.state, "running");
  assert.equal(started.agent, "planejador");
  assert.ok(started.snapshot, "snapshot antes da execução");
  await assert.rejects(m.startBench(p.id, "api"), (e: any) => e.status === 409);
  const done = await waitFor(m, p.id, (e) => e.type === "bench" && e.bench.id === "api" && e.bench.state === "done", after);
  const dir = m.dirOf({ slug: p.slug } as any);
  assert.ok(existsSync(join(dir, "src/PLANO-api.md")), "a saída cai na pasta do projeto");
  assert.ok(done.bench.files.includes("src/PLANO-api.md"));
  assert.deepEqual(done.bench.progress, { done: def.etapas.length, total: def.etapas.length });
  assert.equal(done.bench.lastRun.status, "done");
  assert.ok(done.bench.snapshots.length >= 2);
  const snaps = await listSnapshots(dir);
  assert.ok(snaps.ok && snaps.snapshots.length >= 2);
  assert.ok(snaps.ok && snaps.snapshots.some((s) => /depois: bancada api/.test(s.label)));
  const v = m.view(p.id);
  const part = v.cost.parts.find(([k]) => k === "API")!;
  const sess = store.getSession(benchSessionId(p.id, "api"))!;
  assert.ok(part[1] > 0 && Math.abs(part[1] - (sess.runsUsd + sess.chatUsd)) < 1e-6);
  assert.equal(v.steps.find((s) => s.b === "api")!.s, "done");
  assert.ok(v.tree.some((n) => n.name === "src"));
  assert.equal(m.file(p.id, "src/PLANO-api.md").path, "src/PLANO-api.md");
});

test("modo default: gravar pede permissão, a bancada espera você e a resposta vira decisão da bancada", async () => {
  const { m, projects } = setup();
  const p = m.create({ name: "Banco", kind: "web", permissionMode: "default" });
  // posiciona banco-de-dados na fase de implementação (1 tarefa, 1 gravação em db/PLANO-banco-de-dados.md)
  const bDb = projects.benches(p.id).find((x) => x.id === "banco-de-dados")!;
  bDb.fase = {
    atual: "implementacao",
    aprovadas: ["d1-contexto", "d2-contrato-tarefas"],
    tarefas: [{ id: "t1", fase: "implementacao", titulo: "Plano do banco", foco: "Gravar db/PLANO-banco-de-dados.md", tipo: "documento", arquivos: ["db/PLANO-banco-de-dados.md"], feita: false }],
  };
  projects.saveBench(p.id, 1, bDb);
  let after = lastSeq(m, p.id);
  await m.startBench(p.id, "banco-de-dados");
  const ask = await waitFor(m, p.id, (e) => e.type === "message" && e.message.ask?.kind === "permission" && !e.message.ask.picked, after);
  assert.equal(ask.message.ask.bench, "banco-de-dados");
  const v = m.view(p.id);
  const b = v.benches.find((x) => x.id === "banco-de-dados")!;
  assert.equal(b.state, "waiting");
  assert.equal(b.pending?.kind, "permission");
  assert.equal(v.status, "waiting");
  after = lastSeq(m, p.id);
  m.decide(p.id, { bench: "banco-de-dados", answer: "Permitir" });
  const done = await waitFor(m, p.id, (e) => e.type === "bench" && e.bench.id === "banco-de-dados" && e.bench.state === "done", after);
  assert.deepEqual(done.bench.decisions, []);
  assert.equal(done.bench.aprovacoes?.length, 1);
  assert.equal(done.bench.aprovacoes?.[0].q, ask.message.ask.q);
  assert.equal(done.bench.aprovacoes?.[0].a, "Permitir");
  assert.equal(done.bench.aprovacoes?.[0].kind, "permission");
  assert.ok(existsSync(join(m.dirOf({ slug: p.slug } as any), "db/PLANO-banco-de-dados.md")));
});

test("projetos isolados: pastas, sessões, eventos e custos separados; a sessão principal não enxerga os projetos", async () => {
  const { m, store } = setup();
  const a = m.create({ name: "A", kind: "web" });
  const b = m.create({ name: "B", kind: "web" });
  const after = lastSeq(m, a.id);
  await m.startBench(a.id, "api");
  await waitFor(m, a.id, (e) => e.type === "bench" && e.bench.id === "api" && e.bench.state === "done", after);
  const da = m.dirOf({ slug: a.slug } as any);
  const db = m.dirOf({ slug: b.slug } as any);
  assert.ok(existsSync(join(da, "src/PLANO-api.md")));
  assert.ok(!existsSync(join(db, "src")));
  assert.ok(!m.history(b.id).some((e) => e.type === "bench" && e.bench.state === "done"));
  assert.equal(m.view(b.id).cost.total, 0);
  assert.ok(m.view(a.id).cost.total > 0);
  assert.equal(store.latestSession("projeto:"), undefined, "sessão principal não pega a de um projeto");
});

test("HTTP: rotas de projetos, SSE com Last-Event-ID, chave só local, saúde, bancadas, uso e códigos de erro", async () => {
  const dir = tmp("armes-srv-proj-");
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", uiDir: join(dir, "sem-ui"), project: join(dir, "principal"), projectsDir: join(dir, "projetos") });
  const base = `http://127.0.0.1:${srv.port}`;
  const call = async (method: string, p: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(base + p, { method, headers: body !== undefined ? { "content-type": "application/json", ...headers } : headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  /** pedido com Origin (o fetch do Node pode não mandar esse cabeçalho) */
  const withOrigin = (p: string, origin: string, body: unknown) =>
    new Promise<number>((ok, fail) => {
      const req = request(base + p, { method: "POST", headers: { origin, "content-type": "application/json" } }, (res) => (res.resume(), ok(res.statusCode!)));
      req.on("error", fail);
      req.end(JSON.stringify(body));
    });
  try {
    // rotas antigas intactas
    assert.equal((await call("GET", "/api/info")).status, 200);

    const health = await call("GET", "/api/health");
    assert.deepEqual(health.body, { ok: true, protocol: 1, mode: "demo", hasKey: false, semChave: false, projects: 0 });

    const lib = await call("GET", "/api/bancadas");
    assert.deepEqual(lib.body.bancadas.map((b: any) => b.id).sort(), ["api", "banco-de-dados", "esquematico", "firmware", "front-end", "placa", "produto", "publicacao"]);
    assert.deepEqual(lib.body.issues, []);
    assert.ok(lib.body.bancadas.every((b: any) => b.agentes.filter((x: any) => x.principal).length === 1));
    assert.ok(!JSON.stringify(lib.body).includes(BANCADAS), "sem caminho absoluto");

    assert.equal((await call("POST", "/api/projects", { name: "X", kind: "desktop" })).status, 400);
    assert.equal((await call("POST", "/api/projects", "{quebrado")).status, 400);
    assert.equal((await call("POST", "/api/projects", { name: "x".repeat(70_000), kind: "web" })).status, 413);
    const noType = await fetch(base + "/api/projects", { method: "POST", body: "{}" });
    assert.equal(noType.status, 415);
    const created = await call("POST", "/api/projects", { name: "Loja", kind: "web", summary: "teste" });
    assert.equal(created.status, 201);
    const id = created.body.id;
    assert.equal((await call("GET", "/api/projects")).body.length, 1);
    assert.equal((await call("GET", `/api/projects/${id}`)).body.benches.length, 3);
    assert.equal((await call("GET", "/api/projects/nao-existe")).status, 404);
    assert.equal((await call("PUT", `/api/projects/${id}`, {})).status, 405);
    assert.equal((await call("PATCH", `/api/projects/${id}`, { name: "Loja Nova" })).body.name, "Loja Nova");

    const tree = await call("GET", `/api/projects/${id}/tree`);
    assert.ok(tree.body.tree.some((n: any) => n.name === "README.md"));
    const file = await call("GET", `/api/projects/${id}/file?path=README.md`);
    assert.match(file.body.content, /Loja/);
    const trav = await call("GET", `/api/projects/${id}/file?path=${encodeURIComponent("../../armes.db")}`);
    assert.equal(trav.status, 403);
    assert.ok(!JSON.stringify(trav.body).includes(dir));
    assert.equal((await call("GET", `/api/projects/${id}/file?path=${encodeURIComponent(join(dir, "armes.db"))}`)).status, 403);
    assert.equal((await call("POST", `/api/projects/${id}/benches/nao-tem/start`)).status, 404);
    assert.equal((await call("POST", `/api/projects/${id}/messages`, { text: "" })).status, 400);
    assert.equal((await call("POST", `/api/projects/${id}/decision`, { answer: "Pix" })).status, 400);

    // SSE do projeto
    const events: any[] = [];
    const ac = new AbortController();
    const got = (pred: (e: any) => boolean, ms = 30_000) =>
      new Promise<any>((ok, fail) => {
        const t0 = Date.now();
        const tick = () => {
          const e = events.find(pred);
          if (e) return ok(e);
          if (Date.now() - t0 > ms) return fail(new Error("evento SSE não chegou"));
          setTimeout(tick, 50);
        };
        tick();
      });
    const read = async (url: string, headers: Record<string, string>, sink: any[], signal: AbortSignal) => {
      try {
        const r = await fetch(url, { headers, signal });
        const dec = new TextDecoder();
        let buf = "";
        for await (const chunk of r.body as any) {
          buf += dec.decode(chunk, { stream: true });
          let i: number;
          while ((i = buf.indexOf("\n\n")) >= 0) {
            const data = buf.slice(0, i).split("\n").find((l) => l.startsWith("data: "));
            buf = buf.slice(i + 2);
            if (data) sink.push(JSON.parse(data.slice(6)));
          }
        }
      } catch {
        /* fechado */
      }
    };
    void read(`${base}/api/projects/${id}/events`, {}, events, ac.signal);
    assert.equal((await call("POST", `/api/projects/${id}/messages`, { text: "oi" })).status, 202);
    const reply = await got((e) => e.type === "message" && e.message.from === "ai" && !e.message.ask && e.project === id);
    ac.abort();
    assert.ok(reply.seq > 0);
    const later: any[] = [];
    const ac2 = new AbortController();
    void read(`${base}/api/projects/${id}/events`, { "last-event-id": String(reply.seq) }, later, ac2.signal);
    await new Promise((ok) => setTimeout(ok, 300));
    ac2.abort();
    assert.ok(later.every((e) => e.seq === undefined || e.seq > reply.seq), "Last-Event-ID retoma depois do último visto");
    assert.equal((await fetch(`${base}/api/projects/nao-existe/events`)).status, 404);

    // a sessão principal (UI antiga) não lista as sessões do projeto
    const sessions = await call("GET", "/api/sessions");
    assert.ok(sessions.body.every((s: any) => !String(s.id).startsWith("projeto:")));

    const usage = await call("GET", "/api/usage");
    assert.equal(usage.body.projects[0].id, id);
    assert.ok(usage.body.projects[0].total > 0);

    // chave: só do processo local, sem Origin de página; fica só na memória
    assert.equal((await call("POST", "/api/config/key", { key: "abc" })).status, 400);
    assert.equal(await withOrigin("/api/config/key", "armes://app", { key: "sk-or-" + "a".repeat(20) }), 403);
    const set = await call("POST", "/api/config/key", { key: "sk-or-" + "a".repeat(20) });
    assert.equal(set.status, 200);
    assert.deepEqual(set.body, { ok: true, mode: "demo", hasKey: true }, "servidor em modo demo explícito continua demo");
    assert.equal((await call("GET", "/api/health")).body.hasKey, true);
    assert.ok(!JSON.stringify((await call("GET", "/api/health")).body).includes("sk-or-"));
    assert.deepEqual((await call("DELETE", "/api/config/key")).body, { ok: true, mode: "demo", hasKey: false });
    assert.equal((await call("GET", "/api/health")).body.hasKey, false);

    // arquivar
    assert.equal((await call("POST", `/api/projects/${id}/stop`, {})).status, 200);
    assert.equal((await call("DELETE", `/api/projects/${id}`)).body.archived, true);
    assert.equal((await call("GET", "/api/projects")).body.length, 0);
    assert.equal((await call("GET", "/api/projects?archived=1")).body.length, 1);
    assert.equal((await call("POST", `/api/projects/${id}/messages`, { text: "oi" })).status, 409);
    assert.equal((await fetch(base + "/qualquer-tela")).status, 200, "estáticos/UI continuam como antes");
    assert.equal((await call("GET", `/api/projects/${id}/coisa`)).status, 404);
  } finally {
    await srv.close();
  }
});

test("imagens coladas no chat: o chefe as vê junto do texto, os caminhos vão no pedido e a mensagem guarda os anexos", async () => {
  const { m } = setup();
  const p = m.create({ name: "Referências", kind: "web" });
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const a = m.salvarReferencia(p.id, { nome: "image.png", dados: PNG });
  const b = m.salvarReferencia(p.id, { nome: "image.png", dados: PNG });
  assert.notEqual(a.caminho, b.caminho, "duas coladas com o mesmo nome não se sobrescrevem");
  const vistas: any[] = [];
  const orig = Llm.prototype.run;
  Llm.prototype.run = function (c: any) {
    if (c.agent === "Commander-router") vistas.push(c);
    return orig.call(this, c);
  };
  try {
    const after = lastSeq(m, p.id);
    m.send(p.id, "Use estas referências", undefined, undefined, [a.caminho, b.caminho]);
    const me = m.view(p.id).messages.find((x) => x.from === "me");
    assert.deepEqual(me?.anexos, [a.caminho, b.caminho]);
    await waitFor(m, p.id, (e) => e.type === "message" && e.message.from === "ai" && !e.message.system, after);
    assert.equal(vistas[0].images.length, 2);
    assert.equal(vistas[0].images[0].mimeType, "image/png");
    assert.match(vistas[0].prompt, new RegExp(`Imagens de referência coladas pelo usuário.*${a.caminho}.*ver_imagem`));
  } finally {
    Llm.prototype.run = orig;
  }
  assert.throws(() => m.send(p.id, "x", undefined, undefined, ["../fora.png"]), /referencias/);
  assert.throws(() => m.send(p.id, "x", undefined, undefined, "referencias/a.png"), /lista/);
  assert.throws(() => m.send(p.id, "x", undefined, undefined, ["referencias/nao-existe.png"]), /não consegui ler/);
});
