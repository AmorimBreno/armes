import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/agent/permissions.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { boardShapeError, ProjectManager } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { startServer } from "../src/server/server.js";
import { ARMES_ID, importArmes, loadSeed } from "../tools/seed-armes/importar.js";

/** Quadro (whiteboard) por projeto, rota de imagens da pasta do projeto e o importador opcional do projeto "Armes". */

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));
const emptyBoard = (extra: Record<string, unknown> = {}) => ({ v: 1, n: { idN: 1, folderN: 0, objN: 0, cnt: {} }, pan: { x: 0, y: 0 }, z: 1, items: [], folders: [], objs: [], ...extra });
const note = (id: string) => ({ id, kind: "note", spec: { color: "yellow", title: "Nota", lines: [] }, w: 200, x: 10, y: 20, rot: 0, packed: false, color: null, fmt: null, corner: null });

async function server(dir: string, extra: Record<string, unknown> = {}) {
  mkdirSync(join(dir, "projetos"), { recursive: true });
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", uiDir: join(dir, "sem-ui"), project: join(dir, "principal"), projectsDir: join(dir, "projetos"), ...extra });
  const base = `http://127.0.0.1:${srv.port}`;
  const call = async (method: string, p: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(base + p, { method, headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
    const txt = await r.text();
    let json: any = null;
    try {
      json = JSON.parse(txt);
    } catch {
      /* corpo binário */
    }
    return { status: r.status, body: json, headers: r.headers };
  };
  return { srv, base, call };
}

test("boardShapeError: aceita o formato do BoardApp e recusa formas quebradas", () => {
  assert.equal(boardShapeError(emptyBoard({ items: [note("it-1")] })), null);
  assert.match(boardShapeError(null)!, /objeto/);
  assert.match(boardShapeError({ ...emptyBoard(), v: 2 })!, /versão/);
  assert.match(boardShapeError({ ...emptyBoard(), items: {} })!, /items/);
  assert.match(boardShapeError({ ...emptyBoard(), z: 0 })!, /z/);
  assert.match(boardShapeError({ ...emptyBoard(), pan: { x: "a", y: 0 } })!, /pan/);
  assert.match(boardShapeError(emptyBoard({ items: [{ id: "x", kind: "note" }] }))!, /item/);
  assert.match(boardShapeError(emptyBoard({ folders: [{ id: "f", items: [{}] }] }))!, /pasta/);
});

test("HTTP: GET/PUT /api/projects/:id/board (vazio, grava, relê, forma inválida, 404, 413, arquivado 409, limpar)", async () => {
  const dir = tmp("armes-board-");
  const { srv, call } = await server(dir);
  try {
    const p = (await call("POST", "/api/projects", { name: "Quadro", kind: "web" })).body;
    const empty = await call("GET", `/api/projects/${p.id}/board`);
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.body, { board: null, updatedAt: null, rev: 0 });

    const b1 = emptyBoard({ items: [note("it-1")] });
    const put = await call("PUT", `/api/projects/${p.id}/board`, { board: b1 });
    assert.equal(put.status, 200);
    assert.equal(put.body.ok, true);
    assert.equal(put.body.rev, 1);
    const again = await call("PUT", `/api/projects/${p.id}/board`, { board: emptyBoard({ items: [note("it-1"), note("it-2")] }) });
    assert.equal(again.body.rev, 2);
    const got = await call("GET", `/api/projects/${p.id}/board`);
    assert.equal(got.body.rev, 2);
    assert.deepEqual(got.body.board.items.map((i: any) => i.id), ["it-1", "it-2"]);

    // forma inválida não troca o que estava gravado
    const bad = await call("PUT", `/api/projects/${p.id}/board`, { board: { v: 1, items: "x" } });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /quadro inválido/);
    assert.equal((await call("PUT", `/api/projects/${p.id}/board`, {})).status, 400);
    assert.equal((await call("PUT", `/api/projects/${p.id}/board`, "{quebrado")).status, 400);
    assert.equal((await call("PUT", `/api/projects/${p.id}/board`, { board: b1 }, { "content-type": "text/plain" })).status, 415);
    assert.equal((await call("GET", `/api/projects/${p.id}/board`)).body.board.items.length, 2);

    // grande demais: 413 (o corpo passa de 5 MB)
    const huge = emptyBoard({ items: [{ ...note("big"), spec: { text: "x".repeat(5 * 1024 * 1024 + 10) } }] });
    assert.equal((await call("PUT", `/api/projects/${p.id}/board`, { board: huge })).status, 413);
    assert.equal((await call("GET", `/api/projects/${p.id}/board`)).body.rev, 2);

    assert.equal((await call("GET", `/api/projects/nao-existe/board`)).status, 404);
    assert.equal((await call("PUT", `/api/projects/nao-existe/board`, { board: b1 })).status, 404);
    assert.equal((await call("POST", `/api/projects/${p.id}/board`, { board: b1 })).status, 405);

    // arquivado: lê, mas não grava
    await call("DELETE", `/api/projects/${p.id}`);
    assert.equal((await call("GET", `/api/projects/${p.id}/board`)).status, 200);
    assert.equal((await call("PUT", `/api/projects/${p.id}/board`, { board: b1 })).status, 409);
    await call("PATCH", `/api/projects/${p.id}`, { archived: false });

    const cleared = await call("PUT", `/api/projects/${p.id}/board`, { board: null });
    assert.equal(cleared.status, 200);
    assert.equal((await call("GET", `/api/projects/${p.id}/board`)).body.board, null);
  } finally {
    await srv.close();
  }
});

test("HTTP: o quadro sobrevive a fechar e abrir o núcleo (mesmo banco)", async () => {
  const dir = tmp("armes-board-reopen-");
  let pid = "";
  {
    const { srv, call } = await server(dir);
    try {
      pid = (await call("POST", "/api/projects", { name: "Persiste", kind: "mobile" })).body.id;
      assert.equal((await call("PUT", `/api/projects/${pid}/board`, { board: emptyBoard({ items: [note("a")] }) })).status, 200);
    } finally {
      await srv.close();
    }
  }
  const { srv, call } = await server(dir);
  try {
    const got = await call("GET", `/api/projects/${pid}/board`);
    assert.deepEqual(got.body.board.items.map((i: any) => i.id), ["a"]);
  } finally {
    await srv.close();
  }
});

test("HTTP: GET /api/projects/:id/asset serve imagens da pasta do projeto (token, tipos, caminhos)", async () => {
  const dir = tmp("armes-asset-");
  const token = "t".repeat(40);
  const { srv, call } = await server(dir, { coreToken: token });
  const H = { "x-armes-token": token };
  try {
    const p = (await call("POST", "/api/projects", { name: "Imagens", kind: "web" }, H)).body;
    const pdir = srv.projects.dirOf({ slug: p.slug } as any);
    mkdirSync(join(pdir, "ref"), { recursive: true });
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    writeFileSync(join(pdir, "ref", "a.png"), png);
    writeFileSync(join(pdir, "ref", "b.svg"), "<svg/>");
    const ok = await fetch(`http://127.0.0.1:${srv.port}/api/projects/${p.id}/asset?path=ref/a.png&token=${token}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("content-type"), "image/png");
    assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(Buffer.from(await ok.arrayBuffer()), png);
    assert.equal((await call("GET", `/api/projects/${p.id}/asset?path=ref/a.png`)).status, 401);
    assert.equal((await call("GET", `/api/projects/${p.id}/asset?path=ref/b.svg`, undefined, H)).status, 415);
    assert.equal((await call("GET", `/api/projects/${p.id}/asset?path=../x.png`, undefined, H)).status, 403);
    assert.equal((await call("GET", `/api/projects/${p.id}/asset?path=ref/nada.png`, undefined, H)).status, 404);
    assert.equal((await call("GET", `/api/projects/nao/asset?path=ref/a.png`, undefined, H)).status, 404);
    // POST: imagem anexada a um cartão da descoberta vai para referencias/ (tipo pelos bytes) e volta pelo GET
    const up = await call("POST", `/api/projects/${p.id}/asset`, { nome: "Tela inicial.png", dados: png.toString("base64") }, H);
    assert.equal(up.status, 201);
    assert.equal(up.body.caminho, "referencias/Tela-inicial.png");
    assert.equal((await call("GET", `/api/projects/${p.id}/asset?path=${up.body.caminho}`, undefined, H)).status, 200);
    assert.equal((await call("POST", `/api/projects/${p.id}/asset`, { nome: "x.svg", dados: Buffer.from("<svg/>").toString("base64") }, H)).status, 415);
    assert.equal((await call("POST", `/api/projects/${p.id}/asset`, { nome: "x.png", dados: png.toString("base64") })).status, 401);
  } finally {
    await srv.close();
  }
});

test("importador do Armes: monta o seed, grava num banco temporário, é idempotente e --force recria", () => {
  const dir = tmp("armes-seed-");
  const db = join(dir, "dados", "armes.db");
  const { project } = loadSeed();
  assert.equal(project.name, "Armes");
  assert.equal(boardShapeError(project.board), null);
  assert.ok(JSON.stringify(project.board).includes(`armes-asset:${ARMES_ID}/referencias/`));
  assert.ok(!JSON.stringify(project.board).includes("../../assets"));

  const dry = importArmes({ db, dryRun: true });
  assert.equal(dry.status, "simulado");
  assert.ok(!existsSync(db), "--dry-run não cria o banco");

  const r = importArmes({ db, now: 1_700_000_000_000 });
  assert.equal(r.status, "criado");
  assert.equal(r.id, ARMES_ID);
  assert.ok(r.benches >= 5 && r.messages > 5 && r.diagrams > 3 && r.boardItems > 10 && r.images > 0 && r.files > 0);
  assert.ok(existsSync(join(r.dir, "README.md")));
  assert.ok(existsSync(join(r.dir, "referencias", "01-blob-toolbar.png")));
  assert.match(readFileSync(join(r.dir, ".gitignore"), "utf8"), /\.armes\//);

  // definições das bancadas do Armes criadas na biblioteca do usuário (<dados>/bancadas = pasta do banco)
  assert.ok(r.definicoes.includes("nucleo") && r.definicoes.includes("harness"));
  assert.ok(existsSync(join(dir, "dados", "bancadas", "nucleo", "bancada.yaml")));
  assert.ok(!existsSync(join(ROOT, "bancadas", "nucleo")), "a biblioteca embutida não é tocada");
  const again0 = importArmes({ db });
  assert.equal(again0.status, "ja-existe");
  assert.deepEqual(again0.definicoes, [], "idempotente: nada a criar");

  // visão do núcleo: bancadas, diagramas com dados, mensagens, custo zerado e nada "rodando"
  const cfg = loadConfig();
  const store = new Store(":memory:");
  const projects = new ProjectStore(db);
  const m = new ProjectManager({ cfg, store, projects, makeLlm: () => new Llm(cfg, "demo"), projectsDir: join(dir, "dados", "projetos"), bancadasDir: resolve(ROOT, "bancadas"), userBancadasDir: join(dir, "dados", "bancadas"), chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")), audit: new AuditLog() });
  try {
    const v = m.view(ARMES_ID);
    // com as definições, as bancadas do Armes ficam definidas sem perder as etapas feitas (aba Configurar sem 409)
    assert.ok(v.benches.every((b) => b.definida), "todas as bancadas do Armes têm definição");
    assert.ok(v.benches.some((b) => b.steps.some((x) => x.done)), "as etapas feitas continuam feitas");
    assert.deepEqual(m.library().issues.filter((i) => r.definicoes.includes(i.bancada)), []);
    assert.equal(m.config.view(ARMES_ID, "nucleo").bench.id, "nucleo");
    assert.equal(v.name, "Armes");
    assert.equal(v.kind, "web");
    assert.equal(v.benches.length, r.benches);
    assert.ok(v.benches.every((b) => b.state === "done" || b.state === "idle"));
    assert.ok(v.benches.every((b) => b.agents.length === 0));
    assert.equal(v.cost.total, 0);
    assert.ok(v.benches.some((b) => b.diagrams.some((d) => d.data)));
    assert.ok(v.benches.some((b) => b.decisions.length > 0));
    assert.equal(v.messages.length, r.messages);
    assert.ok(v.messages.filter((x) => x.diagram).every((x) => x.diagram!.projectId === ARMES_ID));
    assert.ok(v.tree.some((n) => n.name === "referencias"));
    const b = m.board(ARMES_ID);
    assert.equal(b.rev, 1);
    assert.ok((b.board as any).items.length > 0);
    const img = m.asset(ARMES_ID, "referencias/01-blob-toolbar.png");
    assert.equal(img.mime, "image/png");
    assert.ok(m.list().some((p) => p.id === ARMES_ID));
  } finally {
    m.close();
    projects.close();
    store.close();
  }

  const again = importArmes({ db, force: true });
  assert.equal(again.status, "recriado");
  assert.equal(again.slug, r.slug, "--force reaproveita a pasta");
  const ps = new ProjectStore(db);
  try {
    assert.equal(ps.listProjects().filter((p) => p.id === ARMES_ID).length, 1);
    assert.equal(ps.getBoard(ARMES_ID)!.rev, 1);
    assert.equal(ps.messages(ARMES_ID).length, r.messages);
  } finally {
    ps.close();
  }
});

test("importador do Armes: não ocupa a pasta de outro projeto chamado armes", () => {
  const dir = tmp("armes-seed-slug-");
  const db = join(dir, "armes.db");
  mkdirSync(join(dir, "projetos", "armes"), { recursive: true });
  writeFileSync(join(dir, "projetos", "armes", "meu.txt"), "não mexa");
  const r = importArmes({ db });
  assert.equal(r.slug, "armes-2");
  assert.equal(readFileSync(join(dir, "projetos", "armes", "meu.txt"), "utf8"), "não mexa");
});
