import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { niveisParaTela } from "../src/conversa/niveis.js";
import type { CartaoUltracode, EstadoUltracode, Nivel, NivelNaTela, PlanoMaximo } from "../src/conversa/tipos.js";

/**
 * Tela do Máximo e do ultracode (T6.3): os dois cartões ligados no chat, a etapa do plano durante a execução, a caixa "Muitos itens
 * iguais" e a fila de gravação das Configurações. Tudo roda num contexto sem DOM e sem rede; o núcleo do Máximo é imitado com
 * dados na forma de src/conversa/tipos.ts.
 */

const ler = (f: string) => readFileSync("design/catalogo/components/app/" + f, "utf8");

interface Mensagem { id?: string; trabalho?: string; ask?: { kind: string; picked: string | null; opts: string[]; texto?: string; plano?: PlanoMaximo; ultracode?: CartaoUltracode } }
interface Trabalho { id: string; nivel: Nivel; etapa: string; custoUsd: number; andamento?: { marco: number; prontas: string[] }; plano?: PlanoMaximo; ultracode?: EstadoUltracode }
interface ProjetoTela { messages: Mensagem[]; especialistas?: { id: string; disponivel: boolean; motivo?: string }[] }
interface Tela {
  GlobalChat: {
    planoHtml(m: Mensagem, p: ProjetoTela, restanteUsd?: number): string;
    planoTrocado(m: Mensagem, msgs: Mensagem[]): boolean;
    planoDoTrabalho(t: Trabalho, msgs: Mensagem[]): PlanoMaximo | null;
    respostaDoPlano(op: string, marcados: string[], recado: string): { extra?: { marcados?: string[]; texto?: string } | null; falta?: string };
    ultracodeHtml(m: Mensagem, t: Trabalho | null, msgs: Mensagem[]): string;
    trabalhoTxt(t: Trabalho, n: number, niveis: NivelNaTela[], plano?: PlanoMaximo | null): string;
  };
  NivelMenu: { create(o: { niveis: NivelNaTela[]; valor: Nivel; onChange?: (v: { nivel: Nivel; soNesta: boolean }) => void }): { value(): { nivel: Nivel; soNesta: boolean; ultracode: boolean }; paint(p: { niveis?: NivelNaTela[]; nivel?: Nivel }): void; enviada(): void } };
}
const window = {} as Tela;
for (const f of ["nivel-menu.js", "uso-mes.js", "plano-card.js", "ultracode-card.js", "global-chat.js"]) runInNewContext(ler(f), { window });
const { GlobalChat } = window;

const texto = (h: string) => h.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const botoes = (h: string) => [...h.matchAll(/data-act="([^"]*)"/g)].map((m) => m[1]);
/** o que vem de outro contexto do vm tem outro Object.prototype */
const igual = (a: unknown, b: unknown, oque?: string) => assert.deepEqual(structuredClone(a), b, oque);

const plano = (x: Partial<PlanoMaximo> = {}): PlanoMaximo => ({
  versao: 1, resumo: "Um site de reservas",
  contrato: { versao: 1, itens: [], fora: [], equipe: [] },
  marcos: [{ n: 1, titulo: "Reservar", funciona: "o cliente reserva" }, { n: 2, titulo: "Lista do dia", funciona: "o dono vê" }],
  partes: ["P1", "P2", "P3"].map((id, i) => ({ id, titulo: id, autor: "chefe", arquivos: [], teste: "", depende: [], marco: i < 2 ? 1 : 2 })),
  equipe: [{ id: "ux", nome: "UX", grupo: "planejar", serve: true, motivo: "tela nova", marcado: true }, { id: "api", nome: "API", grupo: "construir", serve: false, motivo: "não tem", marcado: false }],
  estimativa: { usdDe: 2, usdAte: 5 }, ...x,
});
const comPlano = (p: Partial<PlanoMaximo> = {}, picked: string | null = null, trabalho = "t1"): Mensagem => ({ trabalho, ask: { kind: "plano", picked, opts: ["Aprovar", "Pedir mudança", "Parar"], plano: plano(p) } });
const cartao = (m: Mensagem, messages = [m], restante?: number) => GlobalChat.planoHtml(m, { messages }, restante);

// ---------------------------------------------------------------- cartão do plano no chat

test("plano: aberto tem os três botões e o que resta no mês; já respondido não tem botão, caixa nem campo", () => {
  const h = cartao(comPlano(), undefined, 3);
  assert.deepEqual(botoes(h), ["Aprovar", "Pedir mudança", "Parar"]);
  assert.match(texto(h), /Resta no mês US\$ 3,00.*pode parar no meio/);
  for (const op of ["Aprovar", "Pedir mudança", "Parar", "—"]) assert.doesNotMatch(cartao(comPlano({}, op)), /<button|<input|<textarea/, op);
});

test("plano: a versão velha aparece como trocada, sem botões, e guarda o que você pediu; a nova continua aberta", () => {
  const v1 = comPlano({}, "Pedir mudança"), v2 = comPlano({ versao: 2 });
  v1.ask!.texto = "sem pagamento";
  const h = cartao(v1, [v1, v2]);
  assert.match(texto(h), /trocado por uma versão mais nova.*Você escolheu: Pedir mudança “sem pagamento”/);
  assert.deepEqual(botoes(h), []);
  assert.deepEqual(botoes(cartao(v2, [v1, v2])), ["Aprovar", "Pedir mudança", "Parar"]);
  /* aberta ainda, mas com outra mais nova: também não aceita resposta */
  const aberta = comPlano();
  assert.deepEqual(botoes(cartao(aberta, [aberta, v2])), []);
});

test("plano: o número é o que a pessoa conta, e o recado escrito no chat não se repete no cartão", () => {
  const a = comPlano({ versao: 2 }, "Pedir mudança"), deNovo = comPlano({ versao: 2 }, "Parar"), b = comPlano({ versao: 4 }), outro = comPlano({ versao: 1 }, null, "t0");
  const msgs = [outro, a, deNovo, b];
  assert.deepEqual(msgs.map((m) => /versão (\d+)/.exec(texto(cartao(m, msgs)))?.[1]), [undefined, undefined, undefined, "2"]);
  const um = comPlano({ marcos: [{ n: 1, titulo: "Reservar", funciona: "o cliente reserva" }] });
  assert.match(texto(cartao(um)), /O que vai ser feito/);
  assert.match(texto(cartao(b)), /Em 2 etapas/);
  a.ask!.texto = "quero Pix";
  assert.match(texto(cartao(a, [a])), /“quero Pix”/);
  assert.doesNotMatch(texto(cartao(a, [a, { t: "quero Pix", entendida: "plano" } as unknown as Mensagem])), /quero Pix/);
});

test("plano: não conta como trocado o aprovado, o parado, o de outro trabalho nem o da mesma versão", () => {
  const novo = comPlano({ versao: 2 });
  for (const m of [comPlano({}, "Aprovar"), comPlano({}, "Parar"), comPlano({ aprovacao: { em: 1, marcados: [] } }, "sim"), comPlano({}, null, "t0"), comPlano({ versao: 2 }), comPlano({ versao: 3 })]) assert.equal(GlobalChat.planoTrocado(m, [m, novo]), false);
  assert.equal(GlobalChat.planoTrocado(comPlano(), [novo]), true);
  assert.equal(GlobalChat.planoTrocado({ ask: { kind: "question", picked: null, opts: [] } }, [novo]), false);
});

test("plano: aprovar leva os marcados e o recado; pedir mudança só vai com texto, e sem os marcados; parar não leva nada", () => {
  igual(GlobalChat.respostaDoPlano("Aprovar", ["ux"], ""), { extra: { marcados: ["ux"] } });
  igual(GlobalChat.respostaDoPlano("Aprovar", [], "em azul"), { extra: { marcados: [], texto: "em azul" } }, "ninguém marcado também é resposta");
  igual(GlobalChat.respostaDoPlano("Pedir mudança", ["ux"], "sem pagamento"), { extra: { texto: "sem pagamento" } });
  assert.match(GlobalChat.respostaDoPlano("Pedir mudança", ["ux"], "").falta ?? "", /Escreva no recado/);
  igual(GlobalChat.respostaDoPlano("Parar", ["ux"], "x"), { extra: null });
  /* o clique passa por ela, e a falta não manda nada ao núcleo */
  assert.match(ler("global-chat.js"), /r = respostaDoPlano\(op, g\.PlanoCard\.marcados\(card\)[^\n]*\n\s*if \(r\.falta\) \{[^}]*return; \}\s*extra = r\.extra;[^]*AD\.core\.decide\(p\.id, m, op, extra\)/);
});

test("plano: o gasto do mês que muda com o cartão aberto troca só o custo", () => {
  const caixa = { innerHTML: "" };
  const el = { querySelector: (s: string) => (s === "[data-plc-custo]" ? caixa : assert.fail(s)) };
  (window as unknown as { PlanoCard: { saldo(el: unknown, p: PlanoMaximo, r: number): void } }).PlanoCard.saldo(el, plano(), 1);
  assert.match(texto(caixa.innerHTML), /Resta no mês US\$ 1,00.*deve parar no meio/);
  assert.doesNotMatch(caixa.innerHTML, /textarea|data-act/);
});

// ---------------------------------------------------------------- etapa e marco durante a execução

test("andamento: do ok à entrega diz a etapa do plano e quantas partes dela estão prontas", () => {
  const n = niveisParaTela(), t = (x: Partial<Trabalho>): Trabalho => ({ id: "t1", nivel: "maximo", etapa: "construir", custoUsd: 0.8, ...x });
  const p = plano(), txt = (x: Partial<Trabalho>, pl: PlanoMaximo | null = p) => GlobalChat.trabalhoTxt(t(x), 2, n, pl);
  assert.equal(txt({ andamento: { marco: 1, prontas: ["P1"] } }), "Máximo · Construindo, etapa 1 de 2: Reservar (1 de 2 partes prontas) · Chefe e 2 especialistas · US$ 0,80");
  assert.match(txt({ etapa: "conferir", andamento: { marco: 2, prontas: ["P1", "P2", "P3"] } }), /Conferindo, etapa 2 de 2: Lista do dia \(1 de 1 parte pronta\)/);
  assert.match(txt({ andamento: { marco: 1, prontas: [] } }, plano({ marcos: [p.marcos[0]!] })), /Construindo, Reservar \(0 de 2/, "um marco só não é \"1 de 1\"");
  /* antes do ok, sem plano, sem andamento ou com marco que o plano não tem: só a etapa do trabalho */
  assert.equal(txt({ etapa: "aprovar", andamento: { marco: 1, prontas: [] } }), "Máximo · Esperando o seu ok no plano · Chefe e 2 especialistas · US$ 0,80");
  for (const s of [txt({}), txt({ andamento: { marco: 9, prontas: [] } }), txt({ andamento: { marco: 1, prontas: [] } }, null)]) assert.equal(s, "Máximo · Construindo · Chefe e 2 especialistas · US$ 0,80");
});

test("andamento: o plano é o do trabalho ou o do cartão mais novo dele", () => {
  const v1 = comPlano(), v2 = comPlano({ versao: 2 }), outro = comPlano({ versao: 5 }, null, "t9");
  const t: Trabalho = { id: "t1", nivel: "maximo", etapa: "construir", custoUsd: 0 };
  assert.equal(GlobalChat.planoDoTrabalho(t, [v1, v2, outro])?.versao, 2);
  assert.equal(GlobalChat.planoDoTrabalho({ ...t, plano: plano({ versao: 3 }) }, [v1])?.versao, 3);
  assert.equal(GlobalChat.planoDoTrabalho(t, [outro, {}]), null);
});

// ---------------------------------------------------------------- muitos itens iguais

const lote = (x: Partial<Mensagem> = {}, picked: string | null = null): Mensagem => ({ trabalho: "t2", ask: { kind: "ultracode", picked, opts: ["Continuar", "Parar"], ultracode: { total: 40, feitos: 2, falharam: 1, custoPiloto: 0.06, projecaoUsd: 0.74, proximos: 25 } }, ...x });
const rodando = (feitos: number, id = "t2"): Trabalho => ({ id, nivel: "alto", etapa: "fazer", custoUsd: 0.3, ultracode: { criterio: "lista os textos", fase: "ondas", aprovados: 25, itens: Array.from({ length: 40 }, (_, i) => ({ id: `I${i}`, alvo: `t${i}.tsx`, instrucao: "", estado: i < feitos ? "feito" : i === feitos ? "falhou" : "falta" })) } });

test("ultracode: pede o ok com botões; respondido, sem eles; e o último cartão acompanha os itens do trabalho em curso", () => {
  const m = lote();
  assert.deepEqual(botoes(GlobalChat.ultracodeHtml(m, null, [m])), ["Continuar", "Parar"]);
  const r = lote({}, "Continuar"), parado = GlobalChat.ultracodeHtml(r, null, [r]);
  assert.deepEqual(botoes(parado), []);
  assert.match(texto(parado), /Rodei 3 itens de 40.*2 prontos, 1 falhou, 37 faltam.*US\$ 0,74.*Você escolheu: Continuar/);
  const vivo = texto(GlobalChat.ultracodeHtml(r, rodando(20), [r]));
  assert.match(vivo, /Rodando os itens 20 prontos, 1 falhou, 19 faltam/);
  assert.match(vivo, /do que falta US\$ 0,38/, "a estimativa encolhe com o que falta");
  /* o cartão antigo do mesmo lote e o de outro trabalho ficam como estavam */
  const segundo = lote();
  for (const h of [GlobalChat.ultracodeHtml(r, rodando(20), [r, segundo]), GlobalChat.ultracodeHtml(r, rodando(20, "t7"), [r])]) assert.match(texto(h), /Rodei 3 itens de 40/);
});

// ---------------------------------------------------------------- telas que precisam de elemento: um DOM de mentira

/** Elemento que cria os filhos conforme o seletor pedido, sempre os mesmos. Serve para o que a tela liga e desliga, não para HTML. */
class No {
  hidden = false; checked = false; disabled = false; value = ""; textContent = ""; innerHTML = ""; className = ""; title = "";
  isConnected = true; tagName = "DIV"; dataset: Record<string, string> = {}; style: Record<string, string> = {};
  readonly atributos = new Map<string, string>(); readonly ouvintes = new Map<string, ((e: unknown) => unknown)[]>(); private filhos = new Map<string, No>();
  classList = { add() { /* sem estilo */ }, remove() { /* sem estilo */ }, toggle() { /* sem estilo */ }, contains: () => false };
  querySelector(s: string): No { const n = this.filhos.get(s) ?? new No(); this.filhos.set(s, n); return n; }
  querySelectorAll(): No[] { return []; }
  closest(s: string): No { return this.querySelector(s); }
  get nextElementSibling(): No { return this.querySelector("+"); }
  matches(s: string): boolean { return s.split(",").some((x) => x.trim() === this.dataset.seletor || (x.trim() === "select" && this.tagName === "SELECT")); }
  contains() { return false; }
  appendChild() { /* sem árvore */ }
  remove() { /* sem árvore */ }
  focus() { /* sem foco */ }
  getBoundingClientRect() { return { width: 0, height: 0, top: 0, bottom: 0, left: 0 }; }
  setAttribute(k: string, v: string) { this.atributos.set(k, v); }
  removeAttribute(k: string) { this.atributos.delete(k); }
  addEventListener(t: string, f: (e: unknown) => unknown) { this.ouvintes.set(t, [...(this.ouvintes.get(t) ?? []), f]); }
  removeEventListener() { /* o teste acaba antes */ }
  disparar(t: string, e: object = {}) { for (const f of this.ouvintes.get(t) ?? []) f({ target: this, preventDefault() { /* nada */ }, ...e }); }
}

function menu(valor: Nivel) {
  const niveis = niveisParaTela().map((n) => ({ ...n, disponivel: true }));
  const doc = Object.assign(new No(), { createElement: () => new No(), body: new No() });
  const w = Object.assign(new No(), {}) as unknown as Tela;
  runInNewContext(ler("nivel-menu.js"), { window: w, document: doc, setInterval: () => 0, clearInterval() { /* sem relógio */ } });
  const m = w.NivelMenu.create({ niveis, valor }) as ReturnType<Tela["NivelMenu"]["create"]> & { el: No };
  const pop = m.el.querySelector(".mm-pop"), caixa = pop.querySelector("[data-ultra]");
  return {
    m, niveis, rotulo: () => { const e = m.el.querySelector(".mm-btn").querySelector(".mm-btn__e"); return e.hidden ? "" : e.textContent; },
    marcar(on: boolean) { caixa.checked = on; caixa.disparar("change"); },
    /** abre o menu (que redesenha) e diz se a caixa aparece e se está marcada */
    abrir() { m.el.querySelector(".mm-btn").disparar("click"); return { aparece: !caixa.closest("[data-ultra-l]").hidden, marcada: caixa.checked }; },
  };
}

test("muitos itens iguais: a caixa some no Baixo e no Médio e aparece do Alto em diante", () => {
  for (const [n, aparece] of [["baixo", false], ["medio", false], ["alto", true], ["extra", true], ["maximo", true]] as const) {
    const t = menu("medio");
    t.m.paint({ nivel: n });
    t.niveis.find((x) => x.id === n)!.disponivel = true;
    assert.deepEqual(t.abrir(), { aparece, marcada: false }, n);
  }
  const t = menu("alto");
  t.m.paint({ niveis: t.niveis.map((x) => ({ ...x, disponivel: x.id !== "alto" })) });
  assert.equal(t.abrir().aparece, false, "nível que não abre não oferece a caixa");
});

test("muitos itens iguais: vale por um envio, aparece no botão e não volta marcada depois de passar pelo Médio", () => {
  const t = menu("alto");
  assert.equal(t.m.value().ultracode, false);
  t.marcar(true);
  assert.deepEqual([t.m.value().ultracode, t.rotulo()], [true, "muitos itens"]);
  t.m.enviada();
  assert.deepEqual([t.m.value().ultracode, t.rotulo(), t.abrir().marcada], [false, "", false]);
  t.marcar(true);
  t.m.paint({ nivel: "medio" });
  assert.equal(t.m.value().ultracode, false);
  t.m.paint({ nivel: "alto" });
  assert.deepEqual([t.m.value().ultracode, t.abrir()], [false, { aparece: true, marcada: false }]);
});

// ---------------------------------------------------------------- Configurações: duas mudanças seguidas

interface Pedido { rota: string; corpo?: { conversa?: { chefe?: { modelo: string; esforco: string } }; niveis?: Record<string, string> }; responder(r: unknown): void; recusar(m: string): void }
const rodada = () => new Promise((r) => setImmediate(r));

async function configuracoes() {
  const pedidos: Pedido[] = [], avisos: string[] = [];
  const el = new No();
  const w = {
    addEventListener() { /* sem rota */ },
    Hz: { esc: String, ico: () => "", toast: (t: string) => { avisos.push(t); } },
    AppData: { live: true, usoMes: null, on: () => () => { /* nada a soltar */ }, core: { call: (m: string, p: string, corpo?: Pedido["corpo"]) => new Promise((ok, erro) => { pedidos.push({ rota: `${m} ${p}`, corpo, responder: ok, recusar: (t) => erro(new Error(t)) }); }) } },
  } as unknown as { SettingsView: { SAMPLE: object; mount(el: No, o: { tab: string }): unknown } };
  runInNewContext(ler("settings-view.js"), { window: w, document: { activeElement: null }, location: { hash: "#/settings/modelos" } });
  const base = w.SettingsView.SAMPLE as { modelos: { catalogo: { id: string }[] } };
  const dados = (modelo: string, esforco: string) => ({ ...base, modelos: { ...base.modelos, conversa: { chefe: { padrao: { modelo: "a/b", esforco: "high" }, escolhido: null, atual: { modelo, esforco } } } } });
  w.SettingsView.mount(el, { tab: "modelos" });
  pedidos.shift()!.responder(dados("a/b", "high"));
  await rodada();
  const lista = (dataset: Record<string, string>, seletor: string, value: string) => {
    const s = Object.assign(new No(), { tagName: "SELECT", value, dataset: { ...dataset, seletor } });
    el.disparar("change", { target: s });
    return s;
  };
  const esforco = el.querySelector('[data-esforco="chefe"]'); esforco.value = "high";
  return {
    pedidos, avisos, el, dados, catalogo: base.modelos.catalogo.map((m) => m.id),
    modeloDoChefe: (v: string) => lista({ papel: "chefe" }, 'select[data-papel="chefe"]', v),
    esforcoDoChefe: (v: string) => { esforco.value = v; return lista({ esforco: "chefe" }, 'select[data-esforco="chefe"]', v); },
    nivel: (n: string, v: string) => lista({ nivel: n }, "select[data-nivel]", v),
  };
}

test("Configurações: a mudança feita enquanto a anterior é gravada vai depois dela, com o que ela gravou, e não se perde", async () => {
  const c = await configuracoes(), novo = c.catalogo[1]!;
  const a = c.modeloDoChefe(novo), b = c.esforcoDoChefe("low");
  c.nivel("light", novo);
  await rodada();
  assert.equal(c.pedidos.length, 1, "uma gravação de cada vez");
  assert.deepEqual([a.disabled, b.disabled], [true, true]);
  c.el.innerHTML = "como estava";
  c.pedidos[0]!.responder(c.dados(novo, "high"));
  await rodada();
  igual(c.pedidos.map((p) => p.corpo), [{ conversa: { chefe: { modelo: novo, esforco: "high" } } }, { conversa: { chefe: { modelo: novo, esforco: "low" } } }], "o esforço vai com o modelo que acabou de ser gravado");
  assert.equal(c.el.innerHTML, "como estava", "a tela não volta ao valor velho do que ainda está na fila");
  c.pedidos[1]!.responder(c.dados(novo, "low"));
  await rodada();
  igual(c.pedidos[2]?.corpo, { niveis: { light: novo } });
  c.pedidos[2]!.responder(c.dados(novo, "low"));
  await rodada();
  assert.match(c.el.innerHTML, /<select/, "gravada a última, a tela é redesenhada");
  assert.deepEqual([c.avisos.length, a.disabled, b.disabled], [3, false, false]);
});

test("Configurações: recusada, a primeira avisa e a segunda ainda é gravada", async () => {
  const c = await configuracoes();
  c.modeloDoChefe(c.catalogo[1]!);
  c.esforcoDoChefe("low");
  await rodada();
  c.pedidos[0]!.recusar("Modelo desconhecido.");
  await rodada();
  igual(c.pedidos[1]?.corpo, { conversa: { chefe: { modelo: "a/b", esforco: "low" } } }, "o modelo recusado não vai de carona");
  c.pedidos[1]!.responder(c.dados("a/b", "low"));
  await rodada();
  assert.equal(c.avisos[0], "Modelo desconhecido.");
  assert.equal(c.avisos.length, 2);
});

// ---------------------------------------------------------------- ligação com o núcleo (core-link.js)

interface MsgTela { id: string; ask?: { picked: string | null; texto?: string } }
interface AppData {
  ready: boolean;
  get(id: string): { messages: MsgTela[] };
  emit(ev: string, d: unknown): void; on(ev: string, f: (d: unknown) => void): void;
  core: {
    decide(pid: string, m: MsgTela, r: string, extra?: object | null): Promise<unknown>;
    send(pid: string, t: string, tier?: string, anexos?: string[], escolha?: unknown, extra?: object): Promise<unknown>;
    abrirArquivo(pid: string, caminho: string): Promise<string>;
  };
}
const ate = async (ok: () => boolean, oque: string) => { for (const fim = Date.now() + 3000; !ok();) { if (Date.now() > fim) assert.fail(`não chegou: ${oque}`); await rodada(); } };

async function ligar(rotas: Record<string, { status: number; corpo: unknown }>, recursos = ["niveis"], embed?: object) {
  const pedidos: { rota: string; corpo?: unknown }[] = [];
  class EventSource { close() { /* nada a fechar */ } }
  const p = { id: "p1", name: "Agenda", modo: "conversa", status: "draft", benches: [], createdAt: 1, updatedAt: 1, conversa: { ocupada: false, agentes: [], tarefas: [] }, messages: [{ id: "m1", from: "ai", t: "", ts: 1, ...comPlano() }] };
  const padrao: Record<string, unknown> = { "GET /api/projects": [p], "GET /api/projects?archived=1": [p], "GET /api/projects/p1": p, "GET /api/health": { ok: true }, "GET /api/versao": { recursos } };
  const fetch = async (url: string, o: { method: string; body?: string }) => {
    const rota = `${o.method} ${url.replace("http://nucleo.test", "")}`;
    pedidos.push({ rota, ...(o.body ? { corpo: JSON.parse(o.body) as unknown } : {}) });
    const r = rotas[rota] ?? { status: 200, corpo: padrao[rota] ?? {} };
    return { ok: r.status < 400, status: r.status, json: async () => structuredClone(r.corpo) };
  };
  const janela = { armesDesktop: { core: "http://nucleo.test" }, ArtefatoEmbed: embed, addEventListener() { /* sem DOM */ }, dispatchEvent() { /* sem DOM */ } } as unknown as { AppData: AppData };
  const contexto = { window: janela, document: { addEventListener() { /* sem DOM */ }, visibilityState: "hidden" }, location: { hash: "" }, localStorage: { getItem: () => null, setItem() { /* não grava */ } }, fetch, EventSource, URLSearchParams, setTimeout: (f: () => void, ms?: number) => setTimeout(f, ms).unref(), clearTimeout, setInterval: () => 0, clearInterval() { /* sem relógio */ }, AbortController, console };
  runInNewContext(ler("app-data.js"), contexto);
  runInNewContext(ler("core-link.js"), contexto);
  const AD = janela.AppData;
  await ate(() => AD.ready, "carga inicial");
  AD.emit("current", "p1");
  await ate(() => !!AD.get("p1").messages.length, "projeto aberto");
  return { AD, corpos: (rota: string) => pedidos.filter((x) => x.rota === rota).map((x) => x.corpo) };
}
const DECISAO = "POST /api/projects/p1/decision";

test("a resposta ao plano chega ao núcleo com os marcados e o recado; recusada, o cartão reabre", async () => {
  const rotas: Record<string, { status: number; corpo: unknown }> = { [DECISAO]: { status: 409, corpo: { error: "este plano não vale mais: responda o mais novo da conversa" } } };
  const { AD, corpos } = await ligar(rotas), m = AD.get("p1").messages[0]!;
  await assert.rejects(AD.core.decide("p1", m, "Aprovar", GlobalChat.respostaDoPlano("Aprovar", ["ux"], "em azul").extra), /não vale mais/i);
  assert.deepEqual([m.ask!.picked, m.ask!.texto], [null, undefined]);
  rotas[DECISAO] = { status: 200, corpo: { ok: true } };
  await AD.core.decide("p1", m, "Pedir mudança", GlobalChat.respostaDoPlano("Pedir mudança", ["ux"], "sem pagamento").extra);
  assert.deepEqual(corpos(DECISAO), [{ messageId: "m1", answer: "Aprovar", marcados: ["ux"], texto: "em azul" }, { messageId: "m1", answer: "Pedir mudança", texto: "sem pagamento" }]);
  assert.deepEqual([m.ask!.picked, m.ask!.texto], ["Pedir mudança", "sem pagamento"]);
});

test("ultracode vai só na mensagem em que foi marcado", async () => {
  const { AD, corpos } = await ligar({});
  await AD.core.send("p1", "liste", undefined, undefined, undefined, { ultracode: true });
  await AD.core.send("p1", "outra", undefined, undefined, undefined, {});
  assert.deepEqual(corpos("POST /api/projects/p1/messages"), [{ text: "liste", ultracode: true }, { text: "outra" }]);
});

test("HTML de artefatos/ abre como página; sem isso no núcleo, em outro lugar ou com erro, abre o código e diz por quê", async () => {
  const ROTA = "POST /api/projects/p1/artefatos", html = "artefatos/direcoes/a.html";
  const abrir = async (recursos: string[], caminho: string, r?: { status: number; corpo: unknown }, available = true) => {
    const paginas: unknown[] = [], abas: unknown[] = [];
    const { AD, corpos } = await ligar(r ? { [ROTA]: r } : {}, recursos, { available, open: (a: unknown) => paginas.push(a) });
    AD.on("open-tab", (d) => abas.push((d as { id: string }).id));
    const erro = await AD.core.abrirArquivo("p1", caminho);
    return { paginas: paginas.length, abas, erro, pedidos: corpos(ROTA) };
  };
  const tem = ["niveis", "artefato-arquivo"], ok = { status: 200, corpo: { id: "direcoes", projectId: "p1", titulo: "Direções", versao: 1 } };
  assert.deepEqual(await abrir(tem, html, ok), { paginas: 1, abas: [], erro: "", pedidos: [{ caminho: html }] });
  assert.deepEqual(await abrir(["niveis"], html), { paginas: 0, abas: ["f:" + html], erro: "", pedidos: [] });
  assert.deepEqual(await abrir(tem, html, ok, false), { paginas: 0, abas: ["f:" + html], erro: "", pedidos: [] }, "no navegador a página não abre");
  for (const c of ["src/index.html", "artefatos/solto.html", "artefatos/direcoes/estilo.css"]) assert.deepEqual(await abrir(tem, c, ok), { paginas: 0, abas: ["f:" + c], erro: "", pedidos: [] });
  const ruim = await abrir(tem, html, { status: 413, corpo: { error: "artefato grande demais" } });
  assert.deepEqual([ruim.paginas, ruim.abas], [0, ["f:" + html]]);
  assert.match(ruim.erro, /^Abri o código, porque não consegui mostrar a página\. Artefato grande demais/);
});

test("app.html inclui os dois cartões uma vez, antes do chat", () => {
  const h = ler("app.html");
  for (const n of ["plano-card", "ultracode-card"]) {
    assert.equal(h.split(`href="${n}.css"`).length, 2);
    assert.equal(h.split(`src="${n}.js"`).length, 2);
    assert.ok(h.indexOf(`src="${n}.js"`) < h.indexOf('src="global-chat.js"'));
  }
});

test("plano: revisor que não dá para chamar diz só o porquê, sem prometer que vai conferir", () => {
  const m = comPlano({ equipe: [{ id: "revisor-fluxo", nome: "Revisor de fluxo", grupo: "revisar", sempre: true, serve: false, motivo: "", marcado: false }] });
  const com = (disponivel: boolean) => texto(GlobalChat.planoHtml(m, { messages: [m], especialistas: [{ id: "revisor-fluxo", disponivel, motivo: "Precisa do aplicativo de desktop para ver a tela." }] }));
  assert.match(com(false), /Indisponível.*Precisa do aplicativo de desktop/);
  assert.doesNotMatch(com(false), /Confere o que for construído/);
  assert.match(com(true), /Confere o que for construído/);
});
