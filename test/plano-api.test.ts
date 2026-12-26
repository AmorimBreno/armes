/**
 * O cartão de plano do Máximo pela porta do app (T6.2 de docs/PLANO-IMPLEMENTACAO-NIVEIS.md): `marcados` e recado até
 * `Conversa.responder`, plano velho ou já respondido, e plano e ultracode em `GET /trabalhos/:tid`. O trabalho e o cartão são
 * postos à mão, menos no último caso, que vai do pedido ao recibo no modo demo.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test, type TestContext } from "node:test";
import type { Conversa } from "../src/conversa/conversa.js";
import type { CartaoConversa, EstadoUltracode, PlanoMaximo, TrabalhoSalvo } from "../src/conversa/tipos.js";
import type { ConversasDoProjeto, PortasConversa } from "../src/projects/conversa-projeto.js";
import { startServer, type ServerOptions } from "../src/server/server.js";

const pastas: string[] = [];
after(() => {
  for (const d of pastas) rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

async function servidor(t: TestContext, extra: Partial<ServerOptions> = { mode: "demo" }) {
  const raiz = mkdtempSync(join(tmpdir(), "armes-plano-api-"));
  pastas.push(raiz);
  const srv = await startServer({ port: 0, dbPath: join(raiz, "armes.db"), project: join(raiz, "projeto"), projectsDir: join(raiz, "projetos"), dataDir: raiz, uiDir: join(raiz, "ui"), ...extra });
  // aprovar solta uma execução simulada: o banco só fecha depois dela
  let parada = () => true;
  t.after(async () => {
    for (const t0 = Date.now(); !parada() && Date.now() - t0 < 20_000; ) await new Promise((ok) => setTimeout(ok, 20));
    await srv.close();
  });
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${srv.port}${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const criado = await call("POST", "/api/projects", { name: "Loja", kind: "web", modo: "conversa" });
  assert.equal(criado.status, 201, JSON.stringify(criado.body));
  const pid = criado.body.id as string;
  const conversas = (srv.projects as unknown as { conversas: ConversasDoProjeto }).conversas;
  const conv = conversas.conversa(pid);
  parada = () => !conversas.ocupada(pid);
  const { p: portas } = conversas as unknown as { p: PortasConversa };
  const repo = portas.trabalhos;
  const cartoes = (conv as unknown as { cartoes: { abrirDoTrabalho(c: CartaoConversa, trabalho: string): void } }).cartoes;
  const responder = (messageId: string, answer: string, o: object = {}) => call("POST", `/api/projects/${pid}/decision`, { messageId, answer, ...o });
  const cartao = (messageId: string) => portas.projects.getMessage(pid, messageId)!.ask!;
  return { srv, call, pid, conv, repo, cartoes, responder, cartao };
}

const pessoa = (id: string, marcado: boolean) => ({ id, nome: id, grupo: "construir" as const, serve: marcado, motivo: "porque sim", marcado });
const plano = (versao: number): PlanoMaximo => ({
  versao,
  resumo: "Uma loja",
  contrato: { versao, itens: [], fora: [], equipe: [] },
  marcos: [{ n: 1, titulo: "Vitrine", funciona: "a lista aparece" }],
  partes: [],
  equipe: [pessoa("front-end", true), pessoa("banco-de-dados", false)],
  estimativa: { usdDe: 1, usdAte: 2 },
});

const trabalho = (pid: string, o: Partial<TrabalhoSalvo> = {}): TrabalhoSalvo => ({
  id: "t1", projeto: pid, versao: 1, mensagens: ["m1"], raiz: "n1", nivel: "maximo", soNesta: false, estado: "esperando_plano", etapa: "aprovar",
  contadores: { turnos: 1, delegacoes: 0, correcoes: 0, tempoAtivoMs: 0, custoUsd: 0.1, cotas: 1 },
  ctx: { pedido: "uma loja", porTarefa: [], devolucoes: [], recusados: [], chamadosComArroba: [], escreveu: false, revisado: false, houveRevisao: false, dominios: [], avisos: [] },
  revisoes: [], plano: plano(1), criado: 1, atualizado: 1, ...o,
});

/** salva o trabalho e abre o cartão da versão dada, como a T6.1 fará; devolve o que chegou a `Conversa.responder` */
function esperando(s: Awaited<ReturnType<typeof servidor>>, versao = 1, o: Partial<TrabalhoSalvo> = {}) {
  s.repo.salvar(trabalho(s.pid, { plano: plano(versao), ...o }));
  const id = `plano-${versao}`;
  s.cartoes.abrirDoTrabalho({ id, q: "Posso começar?", opts: ["Aprovar", "Pedir mudança", "Parar"], kind: "plano", livre: true, texto: "Este é o plano.", plano: plano(versao) }, "t1");
  const chegou: unknown[][] = [];
  const original = s.conv.responder.bind(s.conv) as Conversa["responder"];
  s.conv.responder = (...a) => (chegou.push(a), original(...a));
  return { id, chegou };
}

test("aprovar leva marcados e recado à conversa; aprovar de novo dá 409", async (t) => {
  const s = await servidor(t);
  const { id, chegou } = esperando(s);
  assert.equal((await s.responder(id, "Aprovar", { marcados: ["banco-de-dados"], texto: "sem login" })).status, 200);
  assert.deepEqual(chegou, [[id, ["Aprovar"], "sem login", { marcados: ["banco-de-dados"] }]]);
  const fechado = s.cartao(id);
  assert.equal(fechado.picked, "Aprovar");
  assert.equal(fechado.texto, "sem login");
  assert.equal((await s.responder(id, "Aprovar", { marcados: ["banco-de-dados"] })).status, 409);
  assert.equal(chegou.length, 1);
});

test("marcados com id que não está no plano, ou que não é lista, dá 400 e o cartão continua aberto", async (t) => {
  const s = await servidor(t);
  const { id, chegou } = esperando(s);
  const r = await s.responder(id, "Aprovar", { marcados: ["front-end", "fantasma"] });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /fantasma/);
  assert.equal((await s.responder(id, "Aprovar", { marcados: "front-end" })).status, 400);
  assert.deepEqual(chegou, []);
  assert.equal((s.cartao(id)).picked, null);
  // ninguém marcado vale: o Chefe faz tudo
  assert.equal((await s.responder(id, "Aprovar", { marcados: [] })).status, 200);
  assert.equal(s.cartao(id).picked, "Aprovar");
});

test("aprovar versão antiga do plano dá 409, fecha o cartão velho e não chega à conversa", async (t) => {
  const s = await servidor(t);
  const { id, chegou } = esperando(s);
  s.repo.salvar(trabalho(s.pid, { plano: plano(2) }));
  assert.equal((await s.responder(id, "Aprovar", { marcados: [] })).status, 409);
  assert.deepEqual(chegou, []);
  assert.equal((s.cartao(id)).picked, "—");
});

test("trabalho que terminou fecha o cartão; o que não está esperando o plano recusa e deixa o cartão", async (t) => {
  const s = await servidor(t);
  const { id, chegou } = esperando(s);
  s.repo.salvar(trabalho(s.pid, { estado: "parado" }));
  assert.equal((await s.responder(id, "Aprovar", { marcados: [] })).status, 409);
  assert.equal((s.cartao(id)).picked, null);
  s.repo.salvar(trabalho(s.pid, { estado: "concluido" }));
  assert.equal((await s.responder(id, "Aprovar", { marcados: [] })).status, 409);
  assert.equal((s.cartao(id)).picked, "—");
  assert.deepEqual(chegou, []);
});

test("cartão de plano sem ninguém esperando (app reaberto) dá 409 e não se fecha calado", async (t) => {
  const s = await servidor(t);
  const { id } = esperando(s);
  (s.cartoes as unknown as { abertos: Map<string, unknown> }).abertos.clear();
  assert.equal((await s.responder(id, "Aprovar", { marcados: [] })).status, 409);
  assert.equal((s.cartao(id)).picked, null);
});

test("sem chave, aprovar o plano é recusado mesmo com o cartão fechado na conversa; Parar não pede chave", async (t) => {
  const antes = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  t.after(() => void (antes !== undefined && (process.env.OPENROUTER_API_KEY = antes)));
  const s = await servidor(t, {});
  const { id, chegou } = esperando(s);
  // como se a conversa registrasse o cartão num tipo que `abreExecucao` não conta
  s.conv.abreExecucao = () => false;
  const r = await s.responder(id, "Aprovar", { marcados: [] });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /chave/);
  assert.deepEqual(chegou, []);
  assert.equal((await s.responder(id, "Parar")).status, 200);
});

test("GET do trabalho traz o plano e o ultracode, sem o contexto do laço", async (t) => {
  const s = await servidor(t);
  const ultracode: EstadoUltracode = { criterio: "traduzido", itens: [{ id: "1", alvo: "a.md", instrucao: "traduza", estado: "falta" }], fase: "esperando-ok", aprovados: 3 };
  s.repo.salvar(trabalho(s.pid, { ultracode }));
  const r = await s.call("GET", `/api/projects/${s.pid}/trabalhos/t1`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.plano, plano(1));
  assert.deepEqual(r.body.ultracode, ultracode);
  assert.equal("ctx" in r.body, false);
});

test("fluxo de verdade: o Máximo propõe, o cartão chega ao chat, pedir mudança sem texto não o fecha, e aprovar leva ao recibo", async (t) => {
  const s = await servidor(t);
  const pronto = async () => {
    for (const t0 = Date.now(); s.conv.estaOcupada; await new Promise((ok) => setTimeout(ok, 20))) if (Date.now() - t0 > 60_000) assert.fail("a conversa não terminou");
  };
  assert.equal((await s.call("POST", `/api/projects/${s.pid}/messages`, { text: "crie a soma", nivel: "maximo" })).status, 202);
  await pronto();
  const [esperando] = s.repo.listar(s.pid);
  assert.equal(esperando.estado, "esperando_plano");
  const id = esperando.cartao!.id;
  assert.equal(s.cartao(id).plano?.versao, esperando.plano!.versao);
  assert.equal((await s.responder(id, "Pedir mudança")).status, 200);
  assert.equal(s.cartao(id).picked, null, "sem texto, o cartão continua aberto");
  assert.equal((await s.responder(id, "Aprovar", { marcados: ["implementador"], texto: "sem firula" })).status, 200);
  await pronto();
  const ask = s.cartao(id);
  assert.deepEqual([ask.picked, ask.texto, ask.plano?.aprovacao?.marcados, ask.plano?.aprovacao?.nota], ["Aprovar", "sem firula", ["implementador"], "sem firula"]);
  const r = await s.call("GET", `/api/projects/${s.pid}/trabalhos/${esperando.id}`);
  assert.deepEqual([r.body.estado, r.body.andamento?.prontas?.length], ["concluido", 2], JSON.stringify(r.body.recibo));
  assert.equal((await s.responder(id, "Aprovar", { marcados: [] })).status, 409);
});

test("pela porta: o que se escreve com o plano aberto muda o plano, e o painel mostra o pedido da pessoa e o estado do trabalho", async (t) => {
  const s = await servidor(t);
  const pronto = async () => {
    for (const t0 = Date.now(); s.conv.estaOcupada; await new Promise((ok) => setTimeout(ok, 20))) if (Date.now() - t0 > 60_000) assert.fail("a conversa não terminou");
  };
  const diz = async (text: string, o: object = {}) => (await s.call("POST", `/api/projects/${s.pid}/messages`, { text, ...o })).status;
  assert.equal(await diz("crie a soma", { nivel: "maximo" }), 202);
  await pronto();
  const { id } = s.repo.listar(s.pid)[0].cartao!;
  await diz("quero em centavos");
  await pronto();
  const ask = s.cartao(id);
  assert.deepEqual([ask.picked, ask.texto, typeof ask.respondidaEm], ["Pedir mudança", "quero em centavos", "number"]);
  const v = (await s.call("GET", `/api/projects/${s.pid}`)).body;
  const dela = v.messages.filter((m: any) => m.from === "me");
  assert.deepEqual(dela.map((m: any) => [m.t, m.entendida]), [["crie a soma", undefined], ["quero em centavos", "plano"]]);
  assert.equal(s.repo.listar(s.pid).length, 1, "nenhum trabalho novo");
  const raizes = (await s.call("GET", `/api/projects/${s.pid}/delegacoes`)).body.arvore;
  assert.deepEqual(raizes.map((r: any) => [r.titulo, r.trabalho, r.continuou]).sort(), [["crie a soma", undefined, true], ["crie a soma", "esperando_plano", undefined]].sort());
});
