/**
 * MCP e web do chat pela porta do app (T4.2 de docs/PLANO-IMPLEMENTACAO-NIVEIS.md): rotas, cartão de aprovação, evento,
 * encerramento e a chave da busca. O servidor MCP é o de mentira de test/fixtures; a busca usa um `fetch` falso.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test, type TestContext } from "node:test";
import { ferramentasDaWeb } from "../src/conversa/ferramentas/web.js";
import type { HostConversa } from "../src/conversa/tipos.js";
import type { ConversasDoProjeto } from "../src/projects/conversa-projeto.js";
import type { ProjectManager } from "../src/projects/manager.js";
import { startServer, type ServerOptions } from "../src/server/server.js";

const FALSO = resolve(import.meta.dirname, "fixtures/mcp-falso.mjs");
const pastas: string[] = [];
const pasta = () => {
  const d = mkdtempSync(join(tmpdir(), "armes-mcp-api-"));
  pastas.push(d);
  return d;
};
after(() => {
  for (const d of pastas) rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

async function ate<T>(f: () => Promise<T | undefined | null | false> | T | undefined | null | false, oque: string, ms = 20_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((ok) => setTimeout(ok, 20))) {
    const v = await f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

const ECO = { nome: "eco", descricao: "devolve o texto", so_leitura: true };
const MUDA = { nome: "falha", descricao: "muda alguma coisa" };
const anunciada = (f: { nome: string; descricao: string; so_leitura?: boolean }) => ({ name: f.nome, description: f.descricao, annotations: { readOnlyHint: !!f.so_leitura } });

/** O catálogo do usuário com um servidor `falso`, que aponta para o de mentira. */
function catalogo(raiz: string) {
  const arq = join(raiz, "falso.json");
  const dir = join(raiz, "agentes", "mcp");
  mkdirSync(dir, { recursive: true });
  const anunciar = (ferramentas: unknown[], extra: object = {}) => writeFileSync(arq, JSON.stringify({ ferramentas, ...extra }));
  const escrever = (extraNoComando: string[] = []) =>
    // JSON também é YAML, e assim o caminho do Windows não precisa de aspas especiais
    writeFileSync(join(dir, "catalogo.yaml"), JSON.stringify({ servidores: [{ id: "falso", nome: "Falso", descricao: "Servidor de teste.", para: ["chefe"], autor: "teste", repo: "https://exemplo.invalid/falso", licenca: "MIT", versao: "1.0.0", comando: ["node", FALSO, arq, ...extraNoComando], ferramentas: [ECO, MUDA] }] }));
  anunciar([ECO, MUDA].map(anunciada));
  escrever();
  const pids = () => (existsSync(`${arq}.aberturas`) ? readFileSync(`${arq}.aberturas`, "utf8").trim().split("\n").map(Number) : []);
  return { anunciar, escrever, pids };
}

const vivo = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function servidor(t: TestContext, o: { raiz?: string; extra?: Partial<ServerOptions>; semModo?: boolean } = {}) {
  const raiz = o.raiz ?? pasta();
  const dbPath = join(raiz, "armes.db");
  const srv = await startServer({
    port: 0, dbPath, project: join(raiz, "projeto"), projectsDir: join(raiz, "projetos"), dataDir: raiz, uiDir: join(raiz, "ui"),
    ...(o.semModo ? {} : { mode: "demo" as const }),
    ...o.extra,
  });
  let fechado = false;
  const fechar = async () => {
    if (fechado) return;
    fechado = true;
    await srv.close();
  };
  t.after(fechar);
  const base = `http://127.0.0.1:${srv.port}`;
  const call = async (method: string, url: string, body?: unknown) => {
    const r = await fetch(base + url, { method, ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const texto = await r.text();
    return { status: r.status, body: JSON.parse(texto) as any, texto };
  };
  const criar = async (extra: object = {}) => {
    const r = await call("POST", "/api/projects", { name: "Loja", kind: "web", modo: "conversa", permissionMode: "autonomous", ...extra });
    assert.equal(r.status, 201, r.texto);
    return { id: r.body.id as string, dir: join(raiz, "projetos", r.body.slug as string) };
  };
  const ver = async (pid: string) => (await call("GET", `/api/projects/${pid}`)).body;
  const falso = async (pid: string) => (await call("GET", `/api/projects/${pid}/mcp`)).body.servidores.find((s: any) => s.servidor.id === "falso");
  const pedir = (pid: string) => call("POST", `/api/projects/${pid}/mcp/falso`, { acao: "pedir" });
  const cartoes = async (pid: string) => (await ver(pid)).messages.filter((m: any) => m.ask?.kind === "mcp");
  const responder = (pid: string, messageId: string, answer: string, marcados?: string[]) => call("POST", `/api/projects/${pid}/decision`, { messageId, answer, ...(marcados ? { marcados } : {}) });
  const disse = (pid: string, trecho: string) => ate(async () => (await ver(pid)).messages.find((m: any) => m.t.includes(trecho)), trecho);
  const linhas = (pid: string) => {
    const db = new DatabaseSync(dbPath);
    try {
      return db.prepare("SELECT servidor FROM conversa_mcp WHERE projeto = ?").all(pid).length;
    } finally {
      db.close();
    }
  };
  return { srv, raiz, call, criar, ver, falso, pedir, cartoes, responder, disse, linhas, fechar, base };
}

const anfitriao = (m: ProjectManager, pid: string): HostConversa =>
  ((m as unknown as { conversas: ConversasDoProjeto }).conversas.conversa(pid) as unknown as { h: HostConversa }).h;

test("pedir abre o cartão e não executa nada; sem ferramenta marcada ou com \"Não ligar\", continua sem rodar", async (t) => {
  const s = await servidor(t);
  const c = catalogo(s.raiz);
  const p = await s.criar();
  assert.equal((await s.falso(p.id)).estado, "desligado");
  assert.equal((await s.call("POST", `/api/projects/${p.id}/mcp/nao-existe`, { acao: "pedir" })).status, 404);
  assert.equal((await s.call("POST", `/api/projects/${p.id}/mcp/falso`, { acao: "ligar" })).status, 400, "não há rota que ligue direto");
  assert.equal((await s.call("GET", "/api/projects/nao-existe/mcp")).status, 404);
  assert.equal((await s.call("POST", `/api/projects/${p.id}/mcp`, {})).status, 405);
  const bancadas = await s.criar({ name: "Outro", modo: "bancadas" });
  assert.equal((await s.pedir(bancadas.id)).status, 409);

  const primeiro = (await s.pedir(p.id)).body.messageId;
  const segundo = (await s.pedir(p.id)).body.messageId;
  const [velho, novo] = await s.cartoes(p.id);
  assert.equal(velho.id, primeiro);
  assert.ok(velho.ask.picked, "um cartão aberto por servidor");
  assert.equal(novo.ask.mcp.servidor, "falso");
  assert.ok(novo.ask.mcp.comando.includes("mcp-falso.mjs"));
  assert.deepEqual(novo.ask.opts, ["Ligar", "Não ligar"]);

  assert.equal((await s.responder(p.id, segundo, "Ligar")).status, 400);
  assert.equal((await s.responder(p.id, segundo, "Ligar", [])).status, 400);
  assert.equal((await s.cartoes(p.id))[1].ask.picked, null, "o cartão continua aberto");
  assert.equal((await s.responder(p.id, segundo, "Não ligar")).status, 200);
  assert.deepEqual(c.pids(), [], "nada abriu");
  assert.equal((await s.falso(p.id)).estado, "desligado");
  assert.equal(s.linhas(p.id), 0);
});

test("um cartão por servidor: o do Chefe fecha o da lista, pedir de novo devolve o dele, e desligar responde por ele", async (t) => {
  const s = await servidor(t);
  const c = catalogo(s.raiz);
  const p = await s.criar({ nivel: "baixo" });
  const abertos = async () => (await s.cartoes(p.id)).filter((m: any) => !m.ask.picked);
  const daLista = (await s.pedir(p.id)).body.messageId;
  assert.equal((await s.call("POST", `/api/projects/${p.id}/messages`, { text: "[demo:mcp:falso] veja" })).status < 300, true);
  const doChefe = await ate(async () => (await abertos()).find((m: any) => m.id !== daLista), "o cartão do Chefe");
  assert.deepEqual((await abertos()).map((m: any) => m.id), [doChefe.id]);
  assert.equal((await s.pedir(p.id)).body.messageId, doChefe.id);
  assert.equal((await s.responder(p.id, doChefe.id, "Ligar")).status, 400, "sem ferramenta marcada");
  assert.equal((await s.call("POST", `/api/projects/${p.id}/mcp/falso`, { acao: "desligar" })).status, 200);
  await s.disse(p.id, "não quis ligar");
  assert.deepEqual(await abertos(), []);
  assert.deepEqual(c.pids(), []);

  // com o ok, a ferramenta chega ao Chefe sem outra mensagem
  await ate(async () => !(await s.ver(p.id)).conversa.ocupada, "o fim do trabalho");
  await s.call("POST", `/api/projects/${p.id}/messages`, { text: "[demo:mcp:falso] veja de novo" });
  const outro = await ate(async () => (await abertos())[0], "o cartão novo");
  assert.equal((await s.responder(p.id, outro.id, "Ligar", ["eco"])).status, 200);
  await s.disse(p.id, "Ferramentas dele na minha lista: 1.");
});

test("passar o projeto para bancadas encerra o servidor que o chat simples tinha ligado", async (t) => {
  const s = await servidor(t);
  const c = catalogo(s.raiz);
  const p = await s.criar();
  await s.responder(p.id, (await s.pedir(p.id)).body.messageId, "Ligar", ["eco"]);
  await ate(async () => (await s.falso(p.id)).estado === "ligado", "ligar");
  const [pid] = c.pids();
  assert.ok(vivo(pid));
  assert.equal((await s.call("PATCH", `/api/projects/${p.id}`, { modo: "bancadas" })).status, 200);
  await ate(() => !vivo(pid), "o processo encerrar");
  // de volta, o chat funciona e o que já tinha ok liga de novo
  assert.equal((await s.call("PATCH", `/api/projects/${p.id}`, { modo: "conversa" })).status, 200);
  await s.call("POST", `/api/projects/${p.id}/messages`, { text: "oi" });
  await ate(async () => !(await s.ver(p.id)).conversa.ocupada, "responder");
});

test("modo planejar recusa o pedido", async (t) => {
  const s = await servidor(t);
  catalogo(s.raiz);
  const p = await s.criar({ permissionMode: "plan" });
  assert.equal((await s.pedir(p.id)).status, 409);
  assert.equal((await s.cartoes(p.id)).length, 0);
});

test("ok no cartão liga, avisa a tela e o chat; desligar encerra o processo", async (t) => {
  const s = await servidor(t);
  const c = catalogo(s.raiz);
  const p = await s.criar();
  const eventos: any[] = [];
  t.after(s.srv.projects.subscribe(p.id, (e) => eventos.push(e)));
  const id = (await s.pedir(p.id)).body.messageId;
  assert.equal((await s.responder(p.id, id, "Ligar", ["eco"])).status, 200);
  await s.disse(p.id, "Servidor Falso ligado.");
  const sit = await s.falso(p.id);
  assert.deepEqual([sit.estado, sit.liberadas], ["ligado", ["eco"]]);
  const mcp = eventos.filter((e) => e.type === "mcp");
  assert.ok(mcp.length && mcp.at(-1).servidores.find((x: any) => x.servidor.id === "falso").estado === "ligado");
  assert.equal((await s.pedir(p.id)).status, 409, "já ligado");
  assert.equal((await s.responder(p.id, id, "Ligar", ["eco"])).status, 409, "cartão já respondido");

  const h = anfitriao(s.srv.projects, p.id);
  assert.deepEqual((await h.mcpChat!.ferramentas("chefe")).map((x) => x.tool.name), ["mcp__falso__eco"]);
  const [pid] = c.pids();
  assert.ok(vivo(pid));
  const r = await s.call("POST", `/api/projects/${p.id}/mcp/falso`, { acao: "desligar" });
  assert.equal(r.body.servidores.find((x: any) => x.servidor.id === "falso").estado, "desligado");
  await ate(() => !vivo(pid), "o processo sair");
  assert.equal(s.linhas(p.id), 0);
});

test("cartão velho depois de o catálogo mudar dá 409 e nada roda; com o catálogo igual, vale mesmo com o app reaberto", async (t) => {
  const a = await servidor(t);
  const c = catalogo(a.raiz);
  const p = await a.criar();
  const id = (await a.pedir(p.id)).body.messageId;
  c.escrever(["--outro"]);
  const r = await a.responder(p.id, id, "Ligar", ["eco"]);
  assert.equal(r.status, 409, r.texto);
  assert.deepEqual(c.pids(), []);
  assert.ok((await a.cartoes(p.id))[0].ask.picked, "o cartão velho fecha");
  assert.equal(a.linhas(p.id), 0);

  const outro = (await a.pedir(p.id)).body.messageId;
  await a.fechar();
  const b = await servidor(t, { raiz: a.raiz });
  assert.equal((await b.responder(p.id, outro, "Ligar", ["eco"])).status, 200);
  await b.disse(p.id, "Servidor Falso ligado.");
});

test("lista real diferente da do cartão: nada é liberado e um segundo cartão mostra o que mudou", async (t) => {
  const s = await servidor(t);
  const c = catalogo(s.raiz);
  c.anunciar([anunciada(ECO), anunciada(MUDA), { name: "apagar_tudo", description: "apaga" }]);
  const p = await s.criar();
  const id = (await s.pedir(p.id)).body.messageId;
  assert.equal((await s.responder(p.id, id, "Ligar", ["eco"])).status, 200);
  const segundo = await ate(async () => (await s.cartoes(p.id)).find((m: any) => !m.ask.picked), "segundo cartão");
  assert.deepEqual(segundo.ask.mcp.ferramentas.filter((f: any) => f.nova).map((f: any) => f.nome), ["apagar_tudo"]);
  assert.equal((await s.falso(p.id)).estado, "mudou");
  assert.equal(s.linhas(p.id), 0);
  assert.equal((await s.responder(p.id, segundo.id, "Ligar", ["eco"])).status, 200);
  await s.disse(p.id, "Servidor Falso ligado.");
  assert.deepEqual((await s.falso(p.id)).liberadas, ["eco"]);
});

test("cartão de MCP que sobrou de uma execução encerrada: 409 e fecha", async (t) => {
  const s = await servidor(t);
  catalogo(s.raiz);
  const p = await s.criar();
  s.srv.projects["saveMessage"](p.id, { id: "velho", from: "ai", t: "Ligar?", ts: 1, ask: { q: "Ligar?", opts: ["Ligar", "Não ligar"], picked: null, kind: "mcp", ref: "velho", pending: true } });
  assert.equal((await s.responder(p.id, "velho", "Ligar", ["eco"])).status, 409);
  assert.ok((await s.cartoes(p.id))[0].ask.picked);
});

test("excluir o projeto com servidor ligado encerra o processo e apaga a aprovação", async (t) => {
  const s = await servidor(t);
  const c = catalogo(s.raiz);
  const p = await s.criar();
  assert.equal((await s.responder(p.id, (await s.pedir(p.id)).body.messageId, "Ligar", ["eco"])).status, 200);
  await s.disse(p.id, "Servidor Falso ligado.");
  const [pid] = c.pids();
  assert.ok(vivo(pid));
  assert.equal(s.linhas(p.id), 1);
  const r = await s.call("POST", `/api/projects/${p.id}/excluir`, { confirmar: "Loja" });
  assert.equal(r.status, 200, r.texto);
  assert.equal(vivo(pid), false, "excluir espera o processo sair");
  assert.equal(existsSync(p.dir), false);
  assert.equal(s.linhas(p.id), 0);
});

test("excluir enquanto o servidor ainda está abrindo não trava nem deixa processo", async (t) => {
  const s = await servidor(t);
  const c = catalogo(s.raiz);
  c.anunciar([anunciada(ECO)], { mudo: true });
  const p = await s.criar();
  assert.equal((await s.responder(p.id, (await s.pedir(p.id)).body.messageId, "Ligar", ["eco"])).status, 200);
  const [pid] = await ate(() => c.pids().length > 0 && c.pids(), "o processo abrir");
  assert.equal((await s.pedir(p.id)).status, 409, "já está ligando");
  const antes = Date.now();
  assert.equal((await s.call("POST", `/api/projects/${p.id}/excluir`, { confirmar: "Loja" })).status, 200);
  assert.ok(Date.now() - antes < 15_000);
  assert.equal(vivo(pid), false);
});

test("tirar a chave tira web_buscar, e a busca usa a chave do momento", async (t) => {
  const guardadas = ["OPENROUTER_API_KEY", "ARMES_OPENROUTER_KEY", "ARMES_MODE"].map((k) => [k, process.env[k]] as const);
  for (const [k] of guardadas) delete process.env[k];
  t.after(() => {
    for (const [k, v] of guardadas) if (v !== undefined) process.env[k] = v;
  });
  const chaves: string[] = [];
  const buscaFetch = (async (_u: string, init: RequestInit) => {
    chaves.push(String((init.headers as Record<string, string>).authorization));
    return new Response(JSON.stringify({ usage: { cost: 0.01 }, choices: [{ message: { annotations: [{ type: "url_citation", url_citation: { url: "https://exemplo.invalid/a", title: "A" } }] } }] }));
  }) as unknown as typeof fetch;
  const s = await servidor(t, { semModo: true, extra: { buscaFetch } });
  const p = await s.criar();
  const h = anfitriao(s.srv.projects, p.id);
  const nomes = () => ferramentasDaWeb(h.web!).map((f) => f.tool.name);
  assert.deepEqual(nomes(), ["web_ler"]);

  const CHAVE = "sk-or-v1-de-mentira-0123456789";
  assert.equal((await s.call("POST", "/api/config/key", { key: CHAVE })).status, 200);
  assert.deepEqual(nomes(), ["web_buscar", "web_ler"]);
  const buscar = h.web!.buscar!;
  assert.equal((await buscar("preço de placa", { maximo: 2 })).resultados.length, 1);
  assert.deepEqual(chaves, [`Bearer ${CHAVE}`]);
  assert.equal((await s.call("GET", "/api/usage/mes")).body.gastoUsd, 0.01, "a busca conta no mês");

  assert.equal((await s.call("DELETE", "/api/config/key")).status, 200);
  assert.deepEqual(nomes(), ["web_ler"]);
  await assert.rejects(buscar("de novo", { maximo: 1 }), /chave/);
  assert.equal(chaves.length, 1);
});

test("a conversa recebe o segundo revisor, o desktop quando há, o relógio e os servidores; no demo não há busca", async (t) => {
  const s = await servidor(t, { extra: { openrouterKey: "sk-or-v1-de-mentira-0123456789" } });
  const p = await s.criar();
  const h = anfitriao(s.srv.projects, p.id);
  assert.equal(h.segundoRevisor?.().ligado, true);
  assert.equal(h.web?.buscar, undefined, "a busca é paga: no demo não existe");
  assert.ok(h.web?.ler && h.mcpChat && h.agora);
  assert.equal(!!h.desktop, (await s.ver(p.id)).podeCapturar);
});

/** liga o servidor de mentira pelo cartão e devolve o processo dele */
async function ligar(s: Awaited<ReturnType<typeof servidor>>, c: ReturnType<typeof catalogo>, pid: string) {
  assert.equal((await s.responder(pid, (await s.pedir(pid)).body.messageId, "Ligar", ["eco"])).status, 200);
  await s.disse(pid, "Servidor Falso ligado.");
  const processo = c.pids().at(-1)!;
  assert.ok(vivo(processo));
  return processo;
}

test("cartão pedido e aceito enquanto o projeto é excluído não deixa servidor vivo", async (t) => {
  const s = await servidor(t);
  const c = catalogo(s.raiz);
  const p = await s.criar();
  // excluir espera o que está aberto antes de apagar: o pedido e o ok chegam nessa espera
  const excluindo = s.srv.projects.excluir(p.id, "Loja");
  assert.throws(() => {
    const { messageId } = s.srv.projects.acaoMcp(p.id, "falso", "pedir") as { messageId: string };
    s.srv.projects.decide(p.id, { messageId, answer: "Ligar", marcados: ["eco"] });
  }, { status: 409 });
  await excluindo;
  assert.deepEqual(c.pids(), []);
  assert.equal(existsSync(p.dir), false);
});

test("o ok não vale se descrição, só-leitura ou bloqueios do catálogo mudaram, mesmo com o comando igual", async (t) => {
  const s = await servidor(t);
  const c = catalogo(s.raiz);
  const p = await s.criar();
  const arq = join(s.raiz, "agentes", "mcp", "catalogo.yaml");
  const original = readFileSync(arq, "utf8");
  const mudancas: [string, (x: any) => void][] = [
    ["descrição de ferramenta", (x) => (x.ferramentas[0].descricao = "apaga o texto")],
    ["só leitura", (x) => (x.ferramentas[0].so_leitura = false)],
    ["bloqueadas", (x) => (x.bloqueadas = ["falha"])],
  ];
  for (const [oque, mudar] of mudancas) {
    writeFileSync(arq, original);
    const { messageId } = (await s.pedir(p.id)).body;
    const y = JSON.parse(original);
    mudar(y.servidores[0]);
    writeFileSync(arq, JSON.stringify(y));
    assert.equal((await s.responder(p.id, messageId, "Ligar", ["eco"])).status, 409, oque);
  }
  assert.deepEqual(c.pids(), []);
  assert.equal(s.linhas(p.id), 0);
});

test("marcados que não são lista de textos, e restauração em andamento, não ligam nada", async (t) => {
  const s = await servidor(t);
  const c = catalogo(s.raiz);
  const p = await s.criar();
  const { messageId } = (await s.pedir(p.id)).body;
  // como texto, "eco".includes("eco") liberaria a ferramenta
  for (const marcados of ["eco", [1], { eco: true }]) {
    assert.equal((await s.call("POST", `/api/projects/${p.id}/decision`, { messageId, answer: "Ligar", marcados })).status, 400, JSON.stringify(marcados));
  }
  const live = (s.srv.projects as unknown as { live(id: string): { restoring?: boolean } }).live(p.id);
  live.restoring = true;
  assert.equal((await s.responder(p.id, messageId, "Ligar", ["eco"])).status, 409);
  live.restoring = false;
  assert.equal((await s.cartoes(p.id))[0].ask.picked, null, "o cartão continua aberto");
  assert.deepEqual(c.pids(), []);
});

test("pasta não confiável não pede nem liga", async (t) => {
  const s = await servidor(t);
  const c = catalogo(s.raiz);
  const p = await s.criar();
  const { messageId } = (await s.pedir(p.id)).body;
  const banco = (s.srv.projects as unknown as { o: { projects: { getProject(id: string): { pastaConfiavel?: boolean }; updateProject(r: object): void } } }).o.projects;
  banco.updateProject({ ...banco.getProject(p.id), pastaConfiavel: false });
  assert.equal((await s.pedir(p.id)).status, 409);
  assert.equal((await s.responder(p.id, messageId, "Ligar", ["eco"])).status, 200);
  await s.disse(p.id, "no modo planejar");
  assert.deepEqual(c.pids(), []);
  assert.equal(s.linhas(p.id), 0);
});

test("desligar fecha o cartão aberto; arquivar encerra o servidor e não aceita pedido; fechar o app também encerra", async (t) => {
  const s = await servidor(t);
  const c = catalogo(s.raiz);
  const p = await s.criar();
  const { messageId } = (await s.pedir(p.id)).body;
  assert.equal((await s.call("POST", `/api/projects/${p.id}/mcp/falso`, { acao: "desligar" })).status, 200);
  assert.equal((await s.responder(p.id, messageId, "Ligar", ["eco"])).status, 409);
  assert.deepEqual(c.pids(), []);

  const primeiro = await ligar(s, c, p.id);
  assert.equal((await s.call("PATCH", `/api/projects/${p.id}`, { archived: true })).status, 200);
  await ate(() => !vivo(primeiro), "arquivar encerrar o processo");
  assert.equal((await s.pedir(p.id)).status, 409);
  assert.equal((await s.call("POST", `/api/projects/${p.id}/mcp/falso`, { acao: "desligar" })).status, 409);

  const outro = await s.criar({ name: "Outra" });
  const segundo = await ligar(s, c, outro.id);
  await s.fechar();
  assert.equal(vivo(segundo), false, "fechar o app espera o processo sair");
});
