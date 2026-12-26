import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/agent/permissions.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { candidatos, GLOBAL_ID } from "../src/projects/armes.js";
import { CORES_DO_CHEFE, sobreAConversa, sortearCor } from "../src/projects/chefe.js";
import { ProjectManager } from "../src/projects/manager.js";
import { ProjectStore, type ProjectMessage, type ProjectRow } from "../src/projects/store.js";
import { startServer } from "../src/server/server.js";

/** Cada projeto tem o seu chefe (nome, cor, instruções, resumo); fora de projeto quem fala é o Armes, que fala com os chefes. Modo demo. */

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

function gerente(projects = new ProjectStore(":memory:"), dir = mkdtempSync(join(tmpdir(), "armes-chefes-"))) {
  const cfg = loadConfig();
  const m = new ProjectManager({
    cfg,
    store: new Store(":memory:"),
    projects,
    makeLlm: (c) => new Llm(c ?? cfg, "demo"),
    projectsDir: join(dir, "projetos"),
    eccDir: resolve(ROOT, "skills-ecc"),
    agentesDir: resolve(ROOT, "agentes"),
    audit: new AuditLog(),
  });
  const mensagens = (id: string) => m.view(id).messages as ProjectMessage[];
  /** manda e espera a resposta ou um cartão */
  const pede = async (id: string, texto: string) => {
    const antes = mensagens(id).length;
    m.send(id, texto);
    for (let i = 0; i < 400; i++) {
      await sleep(10);
      const novas = mensagens(id).slice(antes + 1).filter((x) => x.from === "ai");
      if (novas.at(-1)?.ask?.pending || (novas.length && !m.view(id).conversa.ocupada)) return novas.at(-1)!;
    }
    throw new Error("sem resposta");
  };
  return { m, dir, projects, mensagens, pede, chat: () => m.criarConversa({ tipo: "chat", name: "Conversa" }).id };
}

test("chefe do projeto: cada um tem o seu, com nome, cor, instruções e resumo, e se apresenta ao nascer", async () => {
  const { m, mensagens } = gerente();
  const a = m.create({ name: "Loja da Ana", kind: "web", summary: "Loja com Pix." });
  const b = m.create({ name: "Placa do Beto", kind: "hardware" });
  assert.deepEqual([a.chefe.nome, b.chefe.nome], ["Chefe do projeto Loja da Ana", "Chefe do projeto Placa do Beto"]);
  assert.ok(CORES_DO_CHEFE.includes(a.chefe.cor!) && a.chefe.cor !== b.chefe.cor, "cores diferentes");
  assert.match(mensagens(a.id)[0].t, /^Oi! Eu sou o chefe do projeto Loja da Ana e, a partir de agora, sou o responsável por ele\. Li o seu resumo: “Loja com Pix\.”/);
  assert.equal(m.list().find((x) => x.id === a.id)!.chefe.cor, a.chefe.cor, "a lista também diz a cor");

  const r = m.resumo(a.id);
  assert.deepEqual([r.pendencias, r.ocupado, r.especialistas, r.custo.total], [[], false, 0, 0]);
  assert.match(r.texto, /Estado do projeto Loja da Ana: parado, esperando um pedido\.\nResumo: Loja com Pix\.\nPendências: nenhuma\./);

  // instruções e conselho entram e saem sem mexer na cor, e a outra conversa do projeto é do mesmo chefe
  assert.deepEqual(m.update(a.id, { chefe: { instrucoes: "Prefira o simples." } }).chefe, { nome: a.chefe.nome, cor: a.chefe.cor, instrucoes: "Prefira o simples." });
  assert.deepEqual(m.update(a.id, { chefe: {} }).chefe, { nome: a.chefe.nome, cor: a.chefe.cor });
  assert.deepEqual(m.criarConversa({ tipo: "conversa", pai: a.id }).chefe, { nome: a.chefe.nome, cor: a.chefe.cor });
  assert.throws(() => m.update(a.id, { chefe: { cor: "azul" } }), /instrucoes/);
  assert.throws(() => m.update(a.id, { chefe: { instrucoes: "x".repeat(4001) } }), /longas demais/);
  await m.close();
});

test("cor sorteada: não repete enquanto houver uma livre", () => {
  const usadas: ReturnType<typeof sortearCor>[] = [];
  for (let i = 0; i < CORES_DO_CHEFE.length * 2; i++) usadas.push(sortearCor(usadas));
  assert.deepEqual(new Set(usadas.slice(0, CORES_DO_CHEFE.length)), new Set(CORES_DO_CHEFE));
  for (const c of CORES_DO_CHEFE) assert.equal(usadas.filter((u) => u === c).length, 2);
});

test("fora de projeto quem fala é o Armes: vê os projetos sem mexer neles, e os chefes não ganham as ferramentas dele", async () => {
  const { m, pede, chat, mensagens } = gerente();
  const a = m.create({ name: "Loja da Ana", kind: "web" });
  m.create({ name: "Diário", kind: "mobile" });
  const c = chat();
  assert.deepEqual(m.view(c).chefe, { nome: "Armes" }, "sem cor: o Armes é o de sempre");
  assert.match(sobreAConversa({ tipo: "chat" }), /^Você é o próprio Armes/);
  assert.match(sobreAConversa({ tipo: "pasta" }), /^Você é o próprio Armes/);

  assert.match((await pede(c, "quais projetos eu tenho?")).t, /Loja da Ana: parado, esperando um pedido; US\$ 0,00\.\n- Diário|Diário: .*\n- Loja da Ana/);
  assert.match((await pede(c, "como está a Loja da Ana?")).t, /Estado do projeto Loja da Ana[\s\S]*Conversa recente com o chefe:\nChefe: Oi! Eu sou o chefe/);
  assert.match((await pede(c, "quanto já gastei?")).t, /^Custo total: US\$ [\s\S]*- Loja da Ana: US\$ 0,00/);
  assert.match((await pede(c, "o que espera por mim?")).t, /^Nada espera pelo usuário agora/);
  assert.match((await pede(c, "como está o projeto Inexistente?")).t, /^Projeto não encontrado \(Inexistente\)/);
  assert.equal(mensagens(a.id).length, 1, "consultar não escreve no chat do projeto");
  assert.match((await pede(a.id, "quais projetos eu tenho?")).t, /No modo demo/, "o chefe não tem as ferramentas do Armes");
  await m.close();
});

test("recado ao chefe só vai com o Permitir da pessoa", async () => {
  const { m, pede, chat, mensagens } = gerente();
  const a = m.create({ name: "Loja da Ana", kind: "web" });
  const c = chat();
  const recebidas = () => mensagens(a.id).filter((x) => x.from === "me").map((x) => x.t);
  const responder = async (id: string, resposta: string) => {
    m.decide(c, { messageId: id, answer: resposta });
    for (let i = 0; i < 300 && m.view(c).conversa.ocupada; i++) await sleep(10);
    return mensagens(c).at(-1)!.t;
  };
  const cartao = await pede(c, "Diga ao chefe da Loja da Ana: priorize o login");
  assert.equal(cartao.ask?.q, "Permitir repassar_ao_chefe: Chefe do projeto Loja da Ana: “priorize o login”?");
  assert.deepEqual(recebidas(), []);
  assert.match(await responder(cartao.id, "Negar"), /Não mandei o recado/);
  assert.deepEqual(recebidas(), []);

  const outro = await pede(c, "Peça ao chefe da Loja da Ana: comece pela API");
  assert.match(await responder(outro.id, "Permitir"), /^Recado entregue ao Chefe do projeto Loja da Ana/);
  assert.deepEqual(recebidas(), ["Recado do Armes: comece pela API"]);
  m.stop(a.id);
  m.archive(a.id);
  assert.match((await pede(c, "Diga ao chefe da Loja da Ana: volte")).t, /está arquivado/);
  await m.close();
});

test("projeto achado pelo nome: por palavra inteira, e mais de um pede para escolher", () => {
  const p = (name: string) => ({ id: `p-${name.length}`, slug: name.toLowerCase().replace(/ /g, "-"), name }) as ProjectRow;
  const todos = [p("App"), p("Loja"), p("Loja Norte"), p("Diário")];
  const nomes = (ref: unknown) => candidatos(todos, ref).map((r) => r.name);
  assert.deepEqual(nomes("aplicativo"), [], "'App' não casa dentro de 'aplicativo'");
  assert.deepEqual(nomes("loja"), ["Loja"], "nome exato ganha do parecido");
  assert.deepEqual(nomes("norte"), ["Loja Norte"]);
  assert.deepEqual(nomes("DIARIO"), ["Diário"]);
  assert.deepEqual(nomes("a loja norte e a loja"), ["Loja", "Loja Norte"]);
  assert.deepEqual([nomes(""), nomes(undefined)], [[], []]);
});

test("banco de antes: o chat global vira uma conversa com o Armes, e os projetos ganham cor uma vez só", async () => {
  const projects = new ProjectStore(":memory:");
  const um = gerente(projects);
  const a = um.m.create({ name: "Antigo", kind: "web" });
  projects.updateProject({ ...projects.getProject(a.id)!, chefe: { instrucoes: "Fale pouco." } });
  projects.saveMessage(GLOBAL_ID, { id: "1", from: "me", t: "oi", ts: 5 });
  projects.saveMessage(GLOBAL_ID, { id: "2", from: "ai", t: "Posso repassar?", ts: 9, ask: { q: "Repassar?", opts: ["Confirmar", "Cancelar"], picked: null, kind: "relay" as never } });
  await um.m.close();

  const { m } = gerente(projects, um.dir);
  const [chat] = m.list().filter((x) => x.tipo === "chat");
  assert.deepEqual([chat.name, chat.updatedAt], ["Conversa com o Armes", 9]);
  const v = m.view(chat.id).messages;
  assert.deepEqual(v.map((x) => x.id), ["1", "2"]);
  assert.equal(v[1].ask!.picked, "—", "a pergunta antiga fecha");
  assert.deepEqual(projects.messages(GLOBAL_ID), []);
  const { chefe } = m.view(a.id);
  assert.ok(chefe.cor && chefe.instrucoes === "Fale pouco.");
  await m.close();
  const tres = gerente(projects, um.dir).m;
  assert.equal(tres.list().length, 2, "não cria outra");
  assert.equal(tres.view(a.id).chefe.cor, chefe.cor);
  await tres.close();
});

test("HTTP: as rotas do chat global saíram, e o resumo e o uso continuam", async () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-chefes-http-"));
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", projectsDir: join(dir, "projetos") });
  const call = async (method: string, p: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${srv.port}${p}`, { method, ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: await r.json() };
  };
  try {
    const p = (await call("POST", "/api/projects", { name: "Loja da Ana", kind: "web" })).body;
    for (const [m, r] of [["GET", ""], ["POST", "/messages"], ["GET", "/events"], ["POST", "/decision"], ["GET", "/pendencias"]]) assert.equal((await call(m, `/api/global${r}`, m === "POST" ? { text: "oi" } : undefined)).status, 404, r);
    const res = (await call("GET", `/api/projects/${p.id}/resumo`)).body;
    assert.deepEqual([res.chefe.nome, res.chefe.cor, res.tarefas.total], ["Chefe do projeto Loja da Ana", p.chefe.cor, 0]);
    assert.equal((await call("GET", "/api/projects/nao-existe/resumo")).status, 404);
    const u = (await call("GET", "/api/usage")).body;
    assert.deepEqual([u.global, u.projects.length], [0, 1]);
    assert.deepEqual(readdirSync(join(dir, "projetos")), ["loja-da-ana"]);
  } finally {
    await srv.close();
  }
});
