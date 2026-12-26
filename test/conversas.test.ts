import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cabeNoSnapshot } from "../src/projects/abrir-pasta.js";
import { startServer } from "../src/server/server.js";
import { createSnapshot, listSnapshots } from "../src/workbench/git-snapshot.js";

/** Conversas que não são projeto: várias num projeto, soltas numa pasta do computador, e chats sem pasta. */

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));
const quadro = { v: 1, n: { idN: 1 }, pan: { x: 0, y: 0 }, z: 1, items: [], folders: [], objs: [] };

async function comServidor(fn: (c: { call: (m: string, p: string, b?: unknown) => Promise<{ status: number; body: any }>; dir: string; parado: (id: string) => Promise<any> }) => Promise<void>) {
  const dir = tmp("armes-conversas-");
  mkdirSync(join(dir, "projetos"), { recursive: true });
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", projectsDir: join(dir, "projetos") });
  const call = async (method: string, p: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${srv.port}/api/projects${p}`, { method, ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const parado = async (id: string) => {
    for (let i = 0; i < 200; i++) {
      const v = (await call("GET", `/${id}`)).body;
      if (!v.conversa.ocupada && v.messages.some((m: any) => m.from === "ai")) return v;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    throw new Error("a conversa não terminou");
  };
  try {
    await fn({ call, dir, parado });
  } finally {
    await srv.close();
  }
}

test("outra conversa do projeto: divide pasta, quadro, instruções e permissões, e tem o próprio histórico", () =>
  comServidor(async ({ call, dir, parado }) => {
    const p = (await call("POST", "", { name: "Loja", kind: "web" })).body;
    const r = await call("POST", "/conversas", { tipo: "conversa", pai: p.id, name: "Arrumar o carrinho" });
    assert.equal(r.status, 201);
    const c = r.body;
    assert.equal(c.tipo, "conversa");
    assert.equal(c.pai, p.id);
    assert.equal(c.projetoNome, "Loja");
    assert.equal(c.chefe.nome, "Chefe do projeto Loja");
    assert.deepEqual(c.messages, []);
    assert.deepEqual(c.tree, p.tree, "a árvore é a da pasta do projeto");
    assert.deepEqual(readdirSync(join(dir, "projetos")), ["loja"], "nenhuma pasta nova");

    // mudar permissão ou instruções numa conversa muda no projeto; o nome é só dela
    const m = (await call("PATCH", `/${c.id}`, { name: "Carrinho", permissionMode: "plan", chefe: { instrucoes: "Fale pouco." } })).body;
    assert.equal(m.name, "Carrinho");
    const p2 = (await call("GET", `/${p.id}`)).body;
    assert.equal(p2.name, "Loja");
    assert.equal(p2.permissionMode, "plan");
    assert.equal(p2.chefe.instrucoes, "Fale pouco.");
    await call("PATCH", `/${p.id}`, { permissionMode: "acceptEdits" });
    assert.equal((await call("GET", `/${c.id}`)).body.permissionMode, "acceptEdits");

    // um quadro só
    await call("PUT", `/${c.id}/board`, { board: quadro });
    assert.deepEqual((await call("GET", `/${p.id}/board`)).body.board, quadro);

    // as duas trabalham ao mesmo tempo, cada uma no seu chat
    await Promise.all([call("POST", `/${c.id}/messages`, { text: "oi da conversa" }), call("POST", `/${p.id}/messages`, { text: "oi do projeto" })]);
    const [vc, vp] = [await parado(c.id), await parado(p.id)];
    assert.ok(vc.messages.some((x: any) => x.t === "oi da conversa"));
    assert.ok(!vp.messages.some((x: any) => x.t === "oi da conversa"));

    // conversa pedida a partir de outra conversa é do mesmo projeto
    assert.equal((await call("POST", "/conversas", { tipo: "conversa", pai: c.id })).body.pai, p.id);
  }));

test("arquivar o projeto leva as conversas, restaurar traz de volta; excluir uma conversa não toca na pasta", () =>
  comServidor(async ({ call, dir }) => {
    const p = (await call("POST", "", { name: "Loja", kind: "web" })).body;
    const c = (await call("POST", "/conversas", { tipo: "conversa", pai: p.id, name: "A" })).body;
    const d = (await call("POST", "/conversas", { tipo: "conversa", pai: p.id, name: "B" })).body;
    await call("DELETE", `/${p.id}`);
    assert.deepEqual((await call("GET", "")).body, []);
    assert.equal((await call("POST", `/${c.id}/messages`, { text: "oi" })).status, 409);
    assert.equal((await call("PATCH", `/${c.id}`, { archived: false })).status, 409, "quem volta é o projeto");
    await call("PATCH", `/${p.id}`, { archived: false });
    assert.equal((await call("GET", "")).body.length, 3);

    assert.equal((await call("POST", `/${c.id}/excluir`, { confirmar: "outro" })).status, 400);
    const x = await call("POST", `/${c.id}/excluir`, { confirmar: "A" });
    assert.equal(x.body.pastaPreservada, true);
    assert.ok(existsSync(join(dir, "projetos", "loja", "README.md")));
    assert.equal((await call("GET", `/${p.id}`)).status, 200);

    assert.equal((await call("POST", `/${p.id}/excluir`, { confirmar: "Loja" })).status, 200);
    assert.equal((await call("GET", `/${d.id}`)).status, 404, "as conversas do projeto saem com ele");
    assert.ok(!existsSync(join(dir, "projetos", "loja")));
  }));

test("conversa numa pasta do computador: confiança pedida uma vez, sem arquivo de organização, e a pasta nunca é apagada", () =>
  comServidor(async ({ call, dir }) => {
    const pasta = join(dir, "minhas-notas");
    mkdirSync(pasta);
    writeFileSync(join(pasta, "nota.txt"), "oi");
    const nova = (b: object) => call("POST", "/conversas", { tipo: "pasta", ...b });
    assert.equal((await nova({})).status, 400);
    assert.equal((await nova({ dir: join(dir, "nao-existe") })).status, 400);
    assert.match((await nova({ dir: process.platform === "win32" ? "C:\\" : "/" })).body.error, /disco/);

    const a = (await nova({ dir: pasta, name: "Ler notas" })).body;
    assert.equal(a.tipo, "pasta");
    assert.equal(a.pastaNome, "minhas-notas");
    assert.equal(a.pastaConfiavel, false);
    assert.equal(a.chefe.nome, "Chefe");
    assert.deepEqual(readdirSync(pasta), ["nota.txt"], "criar a conversa não grava nada na pasta");
    await call("POST", `/${a.id}/confiar`, {});
    assert.ok(!existsSync(join(pasta, "plano")), "confiar também não");
    // já confiou nesta pasta: a segunda conversa não pergunta de novo
    assert.equal((await nova({ dir: pasta })).body.pastaConfiavel, true);

    // a conversa não é dona da pasta: dá para abrir um projeto nela
    const proj = await call("POST", "/open-folder", { dir: pasta });
    assert.equal(proj.status, 201);
    assert.equal((await call("POST", `/${a.id}/excluir`, { confirmar: "Ler notas" })).body.pastaPreservada, true);
    assert.ok(existsSync(join(pasta, "nota.txt")));
  }));

test("chat sem pasta: tem pasta privada, que sai com ele, e não aparece como projeto", () =>
  comServidor(async ({ call, dir, parado }) => {
    const c = (await call("POST", "/conversas", { tipo: "chat", name: "Dúvida de imposto" })).body;
    assert.equal(c.tipo, "chat");
    assert.equal(c.pasta, undefined, "o caminho privado não vai para a tela");
    const privada = join(dir, "projetos", ".chats", c.id);
    assert.ok(existsSync(privada));
    await call("POST", `/${c.id}/messages`, { text: "oi" });
    await parado(c.id);
    assert.equal((await call("POST", `/${c.id}/excluir`, { confirmar: "Dúvida de imposto" })).status, 200);
    assert.ok(!existsSync(privada));

    assert.equal((await call("POST", "/conversas", { tipo: "projeto" })).status, 400);
    const outro = (await call("POST", "/conversas", { tipo: "chat" })).body;
    assert.equal((await call("POST", "/conversas", { tipo: "conversa", pai: outro.id })).status, 400, "só projeto tem várias conversas");
  }));

test("a cópia de segurança para de contar no limite, e duas ao mesmo tempo na mesma pasta não se atropelam", async () => {
  const dir = tmp("armes-copia-");
  for (let i = 0; i < 5; i++) writeFileSync(join(dir, `a${i}.txt`), "x".repeat(10));
  assert.equal(cabeNoSnapshot(dir), true);
  assert.equal(cabeNoSnapshot(dir, 3), false);
  assert.equal(cabeNoSnapshot(dir, 100, 20), false);
  const feitas = await Promise.all([createSnapshot(dir, "a"), createSnapshot(dir, "b"), createSnapshot(dir, "c")]);
  assert.ok(feitas.every((s) => s.ok));
  assert.equal(new Set(feitas.map((s) => (s.ok ? s.id : ""))).size, 3);
  const l = await listSnapshots(dir);
  assert.deepEqual(l.ok && l.snapshots.map((s) => s.label).sort(), ["a", "b", "c"]);
});
