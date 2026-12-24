import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/agent/permissions.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { GLOBAL_ID, GLOBAL_SESSION_ID } from "../src/projects/global.js";
import { chatSessionId, ProjectManager } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { startServer } from "../src/server/server.js";

/** Chefe do projeto (um por projeto, resumo de estado) e chat global (fora dos projetos, só leitura), no modo demo. */

const tmp = (p = "armes-chefe-") => mkdtempSync(join(tmpdir(), p));
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** `live`: um Llm falso que devolve as respostas em ordem (sem rede, sem chave) e conta as chamadas. */
function setup(live?: string[]) {
  const cfg = loadConfig();
  const store = new Store(":memory:");
  const projects = new ProjectStore(":memory:");
  const dir = tmp();
  const calls: { agent: string; system: string; prompt: string }[] = [];
  const fake = live && {
    mode: "live",
    modelFor: () => "falso",
    run: async (c: any) => {
      calls.push({ agent: c.agent, system: c.system, prompt: c.prompt });
      return { text: live.shift() ?? "ok", model: "falso", usage: { input: 10, output: 5, costUsd: 0.002 } };
    },
  };
  const m = new ProjectManager({
    cfg,
    store,
    projects,
    makeLlm: () => (fake ? (fake as unknown as Llm) : new Llm(cfg, "demo")),
    projectsDir: join(dir, "projetos"),
    bancadasDir: resolve(ROOT, "bancadas"),
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
    propostasFile: join(dir, "propostas.json"),
  });
  return { m, store, projects, dir, calls };
}

/** Espera o chat global ficar livre. */
async function idle(m: ProjectManager) {
  for (let i = 0; i < 200 && m.global.isBusy; i++) await sleep(10);
  assert.equal(m.global.isBusy, false, "o chat global terminou");
}

/** Lista de arquivos (caminho, tamanho, mtime) de uma pasta, para provar que nada foi gravado nela. */
function snapshot(dir: string): string {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else {
        const s = statSync(p);
        out.push(`${p}|${s.size}|${s.mtimeMs}`);
      }
    }
  };
  walk(dir);
  return out.sort().join("\n");
}

test("chefe do projeto: cada projeto tem o seu, com nome, instruções e resumo de estado derivado (sem modelo)", async () => {
  const { m, store } = setup();
  const a = m.create({ name: "Loja da Ana", kind: "web", summary: "Loja com Pix." });
  const b = m.create({ name: "Placa do Beto", kind: "hardware" });
  assert.equal(a.chefe.nome, "Chefe do projeto Loja da Ana");
  assert.equal(b.chefe.nome, "Chefe do projeto Placa do Beto");

  const r = m.resumo(a.id);
  assert.equal(r.projeto.nome, "Loja da Ana");
  assert.equal(r.chefe.nome, "Chefe do projeto Loja da Ana");
  assert.deepEqual(r.bancadas.map((x) => x.id), ["front-end", "banco-de-dados", "api"]);
  assert.ok(r.etapas.some((e) => e.n === "Escopo"));
  assert.equal(r.pendencias.length, 1, "a primeira pergunta do projeto é uma pendência");
  assert.equal(r.custo.total, 0);
  assert.match(r.texto, /Estado do projeto Loja da Ana/);
  assert.match(r.texto, /Pendências \(esperando o usuário\): \[Front-end\] Por onde você quer começar\?\n/);

  // decisão registrada aparece no resumo; instruções do chefe ficam guardadas e entram no prompt dele
  m.decide(a.id, { bench: "api", q: "Banco?", answer: "Postgres" });
  assert.ok(m.resumo(a.id).decisoes.some((d) => d.q === "Banco?" && d.a === "Postgres" && d.bancada === "api"));
  const v = m.update(a.id, { chefe: { instrucoes: "Prefira soluções simples." } });
  assert.equal(v.chefe.instrucoes, "Prefira soluções simples.");
  assert.equal(m.resumo(a.id).chefe.instrucoes, "Prefira soluções simples.");
  assert.throws(() => m.update(a.id, { chefe: { outra: 1 } }), /instrucoes/);
  assert.throws(() => m.update(a.id, { chefe: { instrucoes: "x".repeat(4001) } }), /longas demais/);

  // o chefe responde com o próprio nome (modo demo), e a conversa custa na parte Chat do projeto dele
  m.send(a.id, "oi");
  for (let i = 0; i < 300 && !m.view(a.id).messages.some((x) => x.from === "ai" && /Sou o/.test(x.t)); i++) await sleep(10);
  assert.ok(m.view(a.id).messages.some((x) => /Sou o Chefe do projeto Loja da Ana/.test(x.t)));
  assert.equal(m.view(b.id).messages.filter((x) => x.from === "me").length, 0, "o chefe de B não viu a conversa de A");
  assert.ok(store.getSession(chatSessionId(a.id)));
  m.close();
});

test("chat global em demo: lista os projetos, consulta o chefe pelo resumo e responde custos, sem modelo e sem custo", async () => {
  const { m, store } = setup();
  const a = m.create({ name: "Loja da Ana", kind: "web" });
  m.create({ name: "Diário", kind: "mobile" });
  assert.equal(m.global.view().projetos.length, 2);
  assert.equal(m.global.view().projetos[0].chefe.startsWith("Chefe do projeto"), true);

  m.global.send("oi, como estão as coisas?");
  await idle(m);
  let last = m.global.messages().at(-1)!;
  assert.match(last.t, /chat global/);
  assert.match(last.t, /Loja da Ana/);
  assert.match(last.t, /Diário/);

  m.global.send("Como está a Loja da Ana?");
  await idle(m);
  last = m.global.messages().at(-1)!;
  assert.match(last.t, /Chefe do projeto Loja da Ana responde com o resumo de estado/);
  assert.match(last.t, /Estado do projeto Loja da Ana/);

  m.global.send("Quanto já gastei?");
  await idle(m);
  assert.match(m.global.messages().at(-1)!.t, /Custo real total: US\$ 0\.00/);

  // ferramenta direta: consultar_chefe de projeto inexistente
  const tools = new Map(m.global.ferramentas().map((f) => [f.nome, f]));
  assert.deepEqual([...tools.keys()].slice(0, 4), ["listar_projetos", "consultar_chefe", "consultar_custos", "repassar_ao_chefe"]);
  assert.match(await tools.get("consultar_chefe")!.run({ projeto: "nada" }), /^erro: projeto não encontrado/);
  assert.match(await tools.get("consultar_chefe")!.run({ projeto: a.id }), /Estado do projeto Loja da Ana/);

  assert.equal(m.global.custo(), 0, "demo não gasta");
  assert.equal(m.usage().global, 0);
  assert.equal(store.getSession(GLOBAL_SESSION_ID)?.chatUsd ?? 0, 0);
  assert.throws(() => m.global.send(""), /texto/);
  m.close();
});

test("chat global: projeto de chat simples é descrito pelo chat (parado, tarefas), não por bancadas", async () => {
  const { m } = setup();
  m.create({ name: "Diário simples", kind: "web", modo: "conversa" });
  m.create({ name: "Loja da Ana", kind: "web" });
  const cartao = m.global.view().projetos.find((x) => x.nome === "Diário simples")!;
  assert.deepEqual(cartao.conversa, { ocupada: false, tarefas: 0, feitas: 0, especialistas: 0 });
  const tools = new Map(m.global.ferramentas().map((f) => [f.nome, f]));
  const lista = await tools.get("listar_projetos")!.run({});
  const linha = lista.split("\n").find((l) => l.includes("Diário simples"))!;
  assert.match(linha, /parado, esperando um pedido/);
  assert.doesNotMatch(linha, /bancada|em andamento/);
  assert.match(lista.split("\n").find((l) => l.includes("Loja da Ana"))!, /\d+ bancadas/);
  m.global.send("como estão os projetos?");
  await idle(m);
  const last = m.global.messages().at(-1)!;
  assert.doesNotMatch(last.t, /0 bancadas|Chefe: /);
  assert.match(await tools.get("consultar_chefe")!.run({ projeto: "Diário simples" }), /Chat: parado, esperando um pedido/);
  m.close();
});

test("repassar ao chefe exige confirmação: sem ela nada chega ao projeto; Cancelar não repassa; Confirmar vira mensagem do chefe", async () => {
  const { m } = setup();
  const a = m.create({ name: "Loja da Ana", kind: "web" });
  const before = m.view(a.id).messages.length;

  m.global.send("Diga ao chefe da Loja da Ana que priorize o login");
  await idle(m);
  const ask = m.global.messages().find((x) => x.ask?.kind === "relay")!;
  assert.ok(ask, "pergunta Confirmar/Cancelar criada");
  assert.deepEqual(ask.ask!.opts, ["Confirmar", "Cancelar"]);
  assert.deepEqual(ask.ask!.relay, { projeto: a.id, texto: "priorize o login" });
  await sleep(50);
  assert.equal(m.view(a.id).messages.length, before, "sem confirmação, nada chegou ao chat do projeto");

  assert.throws(() => m.global.decide({ messageId: ask.id, answer: "Talvez" }), /fora das opções/);
  const c = m.global.decide({ messageId: ask.id, answer: "Cancelar" }) as any;
  assert.equal(c.relayed, false);
  assert.equal(m.view(a.id).messages.length, before, "Cancelar não repassa");
  assert.throws(() => m.global.decide({ messageId: ask.id, answer: "Confirmar" }), (e: any) => e.status === 409);

  m.global.send("Repasse ao chefe da Loja da Ana: comece pela API");
  await idle(m);
  const ask2 = m.global.messages().filter((x) => x.ask?.kind === "relay").at(-1)!;
  const ok = m.global.decide({ messageId: ask2.id, answer: "Confirmar" }) as any;
  assert.equal(ok.relayed, true);
  assert.ok(m.view(a.id).messages.some((x) => x.from === "me" && x.t === "Do chat global: comece pela API"), "o chefe recebeu o texto como pedido do usuário");
  assert.match(m.global.messages().at(-1)!.t, /Repassei ao Chefe do projeto Loja da Ana/);
  m.stop(a.id);
  m.close();
});

test("isolamento: o global fica fora dos projetos (mensagens, lista, custo) e as propostas dele são só globais e pendentes", async () => {
  const { m } = setup();
  const a = m.create({ name: "Loja da Ana", kind: "web" });
  m.global.send("oi");
  await idle(m);
  assert.ok(m.global.messages().length >= 2);
  assert.ok(!m.view(a.id).messages.some((x) => x.t === "oi"), "a conversa global não aparece no projeto");
  assert.ok(!m.list(true).some((p) => p.id === GLOBAL_ID), "o global não é um projeto");
  assert.throws(() => m.view(GLOBAL_ID), (e: any) => e.status === 404);
  assert.ok(!m.view(a.id).cost.parts.some(([k]) => /global/i.test(k)));

  const tools = new Map(m.global.ferramentas().map((f) => [f.nome, f]));
  assert.ok(!tools.has("propor_agente"), "agente é sempre de bancada: o global não propõe");
  assert.match(await tools.get("propor_skill")!.run({ nome: "Revisão", descricao: "Revisa", conteudo: "# Revisão\nRevise.", motivo: "ajuda", escopo: "projeto" }), /escopo global/);
  const ok = await tools.get("propor_skill")!.run({ nome: "Revisão curta", descricao: "Revisa em 3 linhas", conteudo: "# Revisão\nRevise em três linhas.", motivo: "ajuda todos" });
  assert.match(ok, /^ok: proposta pr-\w+ registrada como pendente \(skill, escopo global\)/);
  const card = m.global.messages().find((x) => x.ask?.kind === "proposal")!;
  assert.deepEqual(card.ask!.opts, ["Aprovar", "Recusar"]);
  const pr = m.config.propostas!.get(card.ask!.ref!)!;
  assert.equal(pr.status, "pendente");
  assert.equal(pr.escopo, "global");
  assert.equal(pr.projeto, GLOBAL_ID);
  assert.ok(!m.view(a.id).messages.some((x) => x.ask?.kind === "proposal"), "o cartão fica no chat global");
  m.global.decide({ messageId: card.id, answer: "Recusar" });
  assert.equal(m.config.propostas!.get(pr.id)!.status, "recusada");
  m.close();
});

test("global em modo live (Llm falso): laço de ferramentas por texto, repasse só pede confirmação, custo na parte Global, nada gravado na pasta", async () => {
  // respostas do modelo falso, em ordem: consulta o chefe, pede o repasse e dá a resposta final
  const { m, calls } = setup([
    'FERRAMENTA: consultar_chefe {"projeto": "Loja da Ana", "pergunta": "qual o estado?"}',
    'FERRAMENTA: repassar_ao_chefe {"projeto": "Loja da Ana", "texto": "faça o deploy"}',
    "Pedi a sua confirmação para repassar ao chefe.",
  ]);
  const a = m.create({ name: "Loja da Ana", kind: "web" });
  const dir = m.dirOf({ slug: a.slug } as any);
  const before = snapshot(dir);
  m.global.send("Como vai a Loja da Ana? E peça o deploy.");
  await idle(m);
  assert.equal(calls.length, 3);
  assert.ok(calls.every((c) => c.agent === "Chat global"));
  assert.match(calls[0].system, /listar_projetos/);
  assert.match(calls[1].prompt, /Resultado de consultar_chefe:\nChefe do projeto Loja da Ana responde/);
  const ask = m.global.messages().find((x) => x.ask?.kind === "relay")!;
  assert.deepEqual(ask.ask!.relay, { projeto: a.id, texto: "faça o deploy" });
  assert.equal(m.global.messages().at(-1)!.t, "Pedi a sua confirmação para repassar ao chefe.");
  assert.ok(!m.view(a.id).messages.some((x) => x.from === "me"), "nada foi repassado sem confirmação");
  assert.ok(Math.abs(m.usage().global - 0.006) < 1e-9, "custo real do global (3 chamadas)");
  assert.ok(Math.abs(m.usage().total - 0.006) < 1e-9);
  assert.equal(snapshot(dir), before, "o chat global não gravou nada na pasta do projeto");
  m.close();
});

test("HTTP: /api/global (mensagens, SSE com Last-Event-ID, decisão, parar), resumo do projeto, uso com a parte Global e anexar bancada", async () => {
  const dir = tmp("armes-chefe-http-");
  // uma bancada do usuário (biblioteca em <dados>/bancadas) que serve a web, para anexar
  mkdirSync(join(dir, "bancadas", "extra-web"), { recursive: true });
  writeFileSync(
    join(dir, "bancadas", "extra-web", "bancada.yaml"),
    [
      "id: extra-web",
      "nome: Extra",
      "icone: bench",
      "versao: 1",
      "descricao: Bancada de teste.",
      "tipos: [web]",
      "etapas: [Fazer, Conferir]",
      "agentes:",
      "  - id: implementador",
      "    papel: implementador",
      "    principal: true",
      "    gravarEm: [extra/**]",
      "    prompt: Faça.",
      "",
    ].join("\n"),
  );
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", uiDir: join(dir, "sem-ui"), project: join(dir, "principal"), projectsDir: join(dir, "projetos") });
  const base = `http://127.0.0.1:${srv.port}`;
  const call = async (method: string, p: string, body?: unknown) => {
    const r = await fetch(base + p, { method, headers: body !== undefined ? { "content-type": "application/json" } : {}, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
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
  try {
    const p = (await call("POST", "/api/projects", { name: "Loja da Ana", kind: "web" })).body;
    const events: any[] = [];
    const ac = new AbortController();
    void read(`${base}/api/global/events`, {}, events, ac.signal);
    assert.equal((await call("POST", "/api/global/messages", { text: "Como está a Loja da Ana?" })).status, 202);
    for (let i = 0; i < 200 && !events.some((e) => e.type === "message" && e.message.from === "ai"); i++) await sleep(10);
    ac.abort();
    const reply = events.find((e) => e.type === "message" && e.message.from === "ai");
    assert.ok(reply?.seq > 0);
    assert.equal(reply.scope, "global");
    assert.match(reply.message.t, /Estado do projeto Loja da Ana/);
    const later: any[] = [];
    const ac2 = new AbortController();
    void read(`${base}/api/global/events`, { "last-event-id": String(reply.seq) }, later, ac2.signal);
    await sleep(250);
    ac2.abort();
    assert.ok(later.every((e) => e.seq === undefined || e.seq > reply.seq), "Last-Event-ID retoma depois do último visto");

    const g = (await call("GET", "/api/global")).body;
    assert.equal(g.id, "$global");
    assert.equal(g.projetos[0].nome, "Loja da Ana");
    assert.ok((await call("GET", "/api/global/chat")).body.messages.length >= 2);
    assert.equal((await call("POST", "/api/global/decision", { answer: "Confirmar" })).status, 409, "sem pergunta aberta");
    assert.equal((await call("POST", "/api/global/stop", {})).body.ok, true);
    assert.equal((await call("DELETE", "/api/global/messages")).status, 405);
    assert.equal((await call("GET", "/api/global/nada")).status, 404);

    const res = (await call("GET", `/api/projects/${p.id}/resumo`)).body;
    assert.equal(res.chefe.nome, "Chefe do projeto Loja da Ana");
    assert.ok(typeof res.texto === "string" && res.bancadas.length === 3);
    assert.equal((await call("GET", "/api/projects/nao-existe/resumo")).status, 404);

    const u = (await call("GET", "/api/usage")).body;
    assert.equal(u.global, 0);
    assert.ok("nucleo" in u && Array.isArray(u.projects));

    // anexar bancada da biblioteca: tipo validado, duplicada recusada
    assert.equal((await call("POST", `/api/projects/${p.id}/benches`, {})).status, 400);
    assert.equal((await call("POST", `/api/projects/${p.id}/benches`, { id: "nao-tem" })).status, 404);
    assert.equal((await call("POST", `/api/projects/${p.id}/benches`, { id: "firmware" })).status, 422, "firmware é de hardware");
    assert.equal((await call("POST", `/api/projects/${p.id}/benches`, { id: "api" })).status, 409, "já tem");
    const add = await call("POST", `/api/projects/${p.id}/benches`, { id: "extra-web" });
    assert.equal(add.status, 201);
    assert.equal(add.body.bench.id, "extra-web");
    assert.equal(add.body.bench.definida, true);
    assert.deepEqual(add.body.bench.steps.map((x: any) => x.t), ["Fazer", "Conferir"]);
    assert.equal(add.body.project.benches.length, 4);
    assert.equal((await call("POST", `/api/projects/${p.id}/benches`, { id: "extra-web" })).status, 409);

    // a sessão principal (UI antiga) não enxerga a sessão do chat global
    const sessions = (await call("GET", "/api/sessions")).body;
    assert.ok(sessions.every((s: any) => s.id !== GLOBAL_SESSION_ID));
  } finally {
    await srv.close();
  }
});
