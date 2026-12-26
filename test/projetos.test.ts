import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/agent/permissions.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { listTree, ProjectFileError, readProjectFile, safeResolve } from "../src/projects/files.js";
import { ensureGitignore, ProjectManager } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { startServer } from "../src/server/server.js";

/** Camada de projetos (src/projects) e rotas /api/projects, no modo demo (sem chave, sem rede). */

const tmp = (p = "armes-projetos-") => mkdtempSync(join(tmpdir(), p));

function setup() {
  const cfg = loadConfig();
  const store = new Store(":memory:");
  const projects = new ProjectStore(":memory:");
  const dir = tmp();
  const m = new ProjectManager({
    cfg,
    store,
    projects,
    makeLlm: () => new Llm(cfg, "demo"),
    projectsDir: join(dir, "projetos"),
    eccDir: resolve(ROOT, "skills-ecc"),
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
  /* o .gitignore que uma versão antiga deixou numa pasta sem Git não aparece; com Git, ou com uma linha da pessoa, aparece */
  const nomes = () => listTree(root).tree.map((n) => n.name);
  ensureGitignore(root);
  assert.ok(nomes().includes(".gitignore"));
  rmSync(join(root, ".git"), { recursive: true });
  assert.ok(!nomes().includes(".gitignore"));
  writeFileSync(join(root, ".gitignore"), ".armes/\ndist/\n");
  assert.ok(nomes().includes(".gitignore"));
  rmSync(join(root, ".gitignore"));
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
  const { m } = setup();
  const p = m.create({ name: "Conversa", kind: "web" });
  const after = lastSeq(m, p.id);
  assert.deepEqual(m.send(p.id, "oi"), { ok: true });
  const me = m.view(p.id).messages.find((x) => x.from === "me");
  assert.equal(me?.t, "oi");
  const reply = await waitFor(m, p.id, (e) => e.type === "message" && e.message.from === "ai" && !e.message.system && !e.message.ask, after);
  assert.ok(reply.message.t.length > 0);
  await waitFor(m, p.id, (e) => e.type === "usage" && e.cost.total > 0, after);
  const v = m.view(p.id);
  const chat = v.cost.parts.find(([k]) => k === "Chat")!;
  assert.ok(chat[1] > 0);
  assert.equal(v.cost.total, chat[1]);
  assert.equal(v.status, "running", "saiu do rascunho");
  assert.equal(m.usage().projects[0].total, v.cost.total);
  assert.throws(() => m.send(p.id, ""), /texto/);
  assert.throws(() => m.send(p.id, "x".repeat(20_001)), (e: any) => e.status === 413);
});

test("projetos isolados: pastas, eventos e custos separados", async () => {
  const { m } = setup();
  const a = m.create({ name: "A", kind: "web" });
  const b = m.create({ name: "B", kind: "web" });
  const after = lastSeq(m, a.id);
  m.send(a.id, "crie a pagina inicial em index.html");
  await waitFor(m, a.id, (e) => e.type === "usage" && e.cost.total > 0, after);
  for (let i = 0; m.view(a.id).conversa.ocupada && i < 1000; i++) await new Promise((ok) => setTimeout(ok, 20));
  const da = m.dirOf({ slug: a.slug } as any);
  const db = m.dirOf({ slug: b.slug } as any);
  assert.ok(existsSync(join(da, "demo")));
  assert.ok(!existsSync(join(db, "demo")));
  assert.ok(!m.history(b.id).some((e) => e.type === "tool"));
  assert.equal(m.view(b.id).cost.total, 0);
  assert.ok(m.view(a.id).cost.total > 0);
});

test("HTTP: rotas de projetos, SSE com Last-Event-ID, chave só local, saúde, uso e códigos de erro", async () => {
  const dir = tmp("armes-srv-proj-");
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", projectsDir: join(dir, "projetos") });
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
    for (const velha of ["/api/info", "/api/sessions", "/api/bancadas", "/api/tecnicas", "/events"]) assert.equal((await call("GET", velha)).status, 404, velha);

    const health = await call("GET", "/api/health");
    assert.deepEqual(health.body, { ok: true, protocol: 2, mode: "demo", hasKey: false, semChave: false, projects: 0 });


    assert.equal((await call("POST", "/api/projects", { name: "X", kind: "desktop" })).status, 400);
    assert.equal((await call("POST", "/api/projects", "{quebrado")).status, 400);
    assert.equal((await call("POST", "/api/projects", { name: "x".repeat(70_000), kind: "web" })).status, 413);
    const noType = await fetch(base + "/api/projects", { method: "POST", body: "{}" });
    assert.equal(noType.status, 415);
    const created = await call("POST", "/api/projects", { name: "Loja", kind: "web", summary: "teste" });
    assert.equal(created.status, 201);
    const id = created.body.id;
    assert.equal((await call("GET", "/api/projects")).body.length, 1);
    assert.equal((await call("GET", `/api/projects/${id}`)).body.benches, undefined);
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
    assert.equal((await call("POST", `/api/projects/${id}/benches`)).status, 404);
    assert.equal((await call("POST", `/api/projects/${id}/messages`, { text: "" })).status, 400);
    assert.equal((await call("POST", `/api/projects/${id}/decision`, { answer: "Pix" })).status, 404, "não há pergunta aberta");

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
    await got((e) => e.type === "usage" && e.cost.total > 0);
    ac.abort();
    assert.ok(reply.seq > 0);
    const later: any[] = [];
    const ac2 = new AbortController();
    void read(`${base}/api/projects/${id}/events`, { "last-event-id": String(reply.seq) }, later, ac2.signal);
    await new Promise((ok) => setTimeout(ok, 300));
    ac2.abort();
    assert.ok(later.every((e) => e.seq === undefined || e.seq > reply.seq), "Last-Event-ID retoma depois do último visto");
    assert.equal((await fetch(`${base}/api/projects/nao-existe/events`)).status, 404);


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
    assert.equal((await call("GET", `/api/projects/${id}/coisa`)).status, 404);
  } finally {
    await srv.close();
  }
});

test("imagens coladas no chat: o chefe as vê junto do texto e a mensagem guarda os anexos", async () => {
  const { m } = setup();
  const p = m.create({ name: "Referências", kind: "web" });
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const a = m.salvarReferencia(p.id, { nome: "image.png", dados: PNG });
  const b = m.salvarReferencia(p.id, { nome: "image.png", dados: PNG });
  assert.notEqual(a.caminho, b.caminho, "duas coladas com o mesmo nome não se sobrescrevem");
  // o que o modelo do Chefe recebe
  const h = (m as any).conversas.conversa(p.id).h, driver = h.driver;
  const vistas: any[] = [];
  h.driver = (spec: any) => {
    const d = driver(spec);
    return { ...d, turn: (c: any, ...resto: any[]) => (vistas.push(...c.messages.flatMap((x: any) => (Array.isArray(x.content) ? x.content : [{ type: "text", text: x.content }]))), d.turn(c, ...resto)) };
  };
  const after = lastSeq(m, p.id);
  m.send(p.id, "Use estas referências", { anexos: [a.caminho, b.caminho] });
  assert.deepEqual(m.view(p.id).messages.find((x) => x.from === "me")?.anexos, [a.caminho, b.caminho]);
  await waitFor(m, p.id, (e) => e.type === "message" && e.message.from === "ai" && !e.message.system, after);
  assert.equal(vistas.filter((x) => x.type === "image" && x.mimeType === "image/png").length >= 2, true);
  assert.throws(() => m.send(p.id, "x", { anexos: ["../fora.png"] }), /referencias/);
  assert.throws(() => m.send(p.id, "x", { anexos: "referencias/a.png" }), /lista/);
  assert.throws(() => m.send(p.id, "x", { anexos: ["referencias/nao-existe.png"] }), /não consegui ler/);
});
