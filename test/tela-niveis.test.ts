import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { niveisParaTela } from "../src/conversa/niveis.js";
import type { BotaoTrabalho, CartaoConversa, Nivel, NivelNaTela, Recibo } from "../src/conversa/tipos.js";
import type { UsoDoMes } from "../src/core/conta-mes.js";

/** Tela dos níveis (T2.4): as funções puras de HTML e a ligação com o núcleo, rodadas num contexto sem DOM e sem rede. */

const PASTA = "design/catalogo/components/app/";
const ler = (f: string) => readFileSync(PASTA + f, "utf8");

interface Raiz { querySelectorAll(s: string): unknown[] }
interface Especialista { id: string; nome: string; quandoUsar?: string; disponivel?: boolean; motivo?: string }
interface Tela {
  NivelMenu: { menuHtml(n: NivelNaTela[], atual: Nivel, id: string): string; nome(id: string, n?: NivelNaTela[]): string };
  Recibo: { html(r: Recibo | undefined, acoes?: BotaoTrabalho[], o?: { semSaldo?: boolean }): string; linha(r: Recibo): string; saldo(raiz: Raiz, semSaldo: boolean): void };
  UsoMes: { html(u: UsoDoMes | null): string; linha(u: UsoDoMes | null): string; aviso(u: UsoDoMes): string };
  GlobalChat: {
    trabalhoTxt(t: { nivel: Nivel; etapa: string; custoUsd: number }, n: number, niveis: NivelNaTela[]): string;
    limiteHtml(l: CartaoConversa["limite"], niveis: NivelNaTela[]): string;
    termoArroba(t: string, pos: number): { ini: number; q: string } | null;
    acharEspecialistas(l: Especialista[], q: string): Especialista[];
    arrobaHtml(l: Especialista[], at: number, id: string): string;
  };
  SettingsView: { limitesHtml(l: Record<string, number | null>, o: { ro?: string; niveis?: boolean }): string; chefeHtml(m: unknown, ro: string): string };
}
const window = {} as Tela;
for (const f of ["nivel-menu.js", "recibo.js", "uso-mes.js", "global-chat.js", "settings-view.js"]) runInNewContext(ler(f), { window });
const { NivelMenu, Recibo: ReciboTela, UsoMes, GlobalChat, SettingsView } = window;

const texto = (h: string) => h.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
/** a marca de abertura do primeiro elemento que tem este trecho */
const marca = (h: string, trecho: string) => h.match(/<[^>]*>/g)?.find((m) => m.includes(trecho)) ?? assert.fail(`sem ${trecho}`);
const XSS = `"><script>alert(1)</script>'`;
const semInjecao = (h: string) => { assert.doesNotMatch(h, /<script/i); assert.match(h, /&quot;&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;&#39;/); };

const niveis = (mudar: Partial<Record<Nivel, Partial<NivelNaTela>>> = {}): NivelNaTela[] =>
  niveisParaTela().map((n) => ({ ...n, disponivel: true, motivo: undefined, ...mudar[n.id] }));
const recibo = (x: Partial<Recibo> = {}): Recibo => ({ trabalho: "t1", nivel: "medio", estado: "concluido", agentes: [], custoUsd: 0.42, tempoAtivoMs: 125_000, arquivos: 2, itens: [], ...x });
const uso = (x: Partial<UsoDoMes> = {}): UsoDoMes => ({ mes: "2026-12", limiteUsd: 30, gastoUsd: 4.2, reservadoUsd: 0, restanteUsd: 25.8, reiniciaEm: new Date(2027, 0, 1).toISOString(), aviso80: false, atingido: false, simulado: false, ...x });
const ACOES: BotaoTrabalho[] = [{ acao: "continuar", rotulo: "Continuar", precisaDeSaldo: true }, { acao: "entregar", rotulo: "Entregar como está" }];

test("menu de nível: as cinco paradas, a atual marcada, e nome com <script> sai escapado", () => {
  const h = NivelMenu.menuHtml(niveis(), "medio", "nm1");
  assert.deepEqual([...h.matchAll(/data-n="([^"]*)" aria-checked="([^"]*)"/g)].map((m) => [m[1], m[2]]), [["baixo", "false"], ["medio", "true"], ["alto", "false"], ["extra", "false"], ["maximo", "false"]]);
  assert.match(h, /role="radiogroup" aria-label="Nível do trabalho"/);
  /* só a atual entra no Tab; as outras se alcançam pelas setas */
  assert.equal(h.match(/tabindex="0"/g)?.length, 1);
  semInjecao(NivelMenu.menuHtml(niveis({ alto: { nome: XSS } }), "medio", "nm1"));
  semInjecao(NivelMenu.menuHtml(niveis({ alto: { paraQue: XSS } }), "medio", "nm1"));
  semInjecao(NivelMenu.menuHtml(niveis({ alto: { disponivel: false, motivo: XSS } }), "medio", "nm1"));
});

test("menu de nível: o bloqueado diz o motivo em texto e não é clicável", () => {
  const h = NivelMenu.menuHtml(niveis({ extra: { disponivel: false, motivo: "Falta a revisão dupla." }, maximo: { disponivel: false } }), "medio", "nm1");
  assert.match(marca(h, 'data-n="extra"'), /aria-disabled="true"/);
  assert.doesNotMatch(marca(h, 'data-n="alto"'), /aria-disabled/);
  assert.match(texto(h), /Extra Bloqueado/);
  assert.match(texto(h), /Falta a revisão dupla\./);
  assert.match(texto(h), /Ainda não está pronto nesta versão\./, "sem motivo do núcleo, ainda assim explica");
  /* o motivo é lido junto da opção, não só mostrado perto dela */
  assert.equal(marca(h, 'data-n="extra"').match(/aria-describedby="([^"]*)"/)?.[1], "nm1-d3");
  assert.match(h, /id="nm1-d3"[^]*Falta a revisão dupla/);
  /* a escolha passa por uma porta só, e ela recusa o que não está disponível */
  assert.match(ler("nivel-menu.js"), /if \(!livre\(/);
});

test("recibo: sem itens diz o que houve, sem lista vazia; sem recibo e sem botões não aparece nada", () => {
  const nada = ReciboTela.html(recibo({ arquivos: 0, custoUsd: 0.003 }));
  assert.match(texto(nada), /Concluído Nenhum arquivo mudou\. US\$ 0,0030/);
  assert.doesNotMatch(nada, /<ul/);
  assert.match(ReciboTela.linha(recibo({ arquivos: 2 })), /^Nada foi conferido\. US\$ 0,42$/, "mudou arquivo e não conferiu: não pode parecer que deu tudo certo");
  assert.equal(ReciboTela.html(undefined, []), "");
  assert.equal(ReciboTela.html(undefined), "");
  assert.match(ReciboTela.html(undefined, ACOES), /data-tr-acao="continuar"/, "mensagem só com botões");
});

test("recibo: cada situação tem texto, a desconhecida conta como não conferida, e o que veio de fora sai escapado", () => {
  const r = recibo({
    estado: "nao_concluido", motivo: `Parou: ${XSS}`, simulado: true,
    itens: [{ texto: "Reserva", situacao: "conferido por comando" }, { texto: "Tela", situacao: "conferido na tela" }, { texto: XSS, situacao: "não concluído", detalhe: XSS }, { texto: "Antigo", situacao: "já falhava antes" }, { texto: "Novo", situacao: "inventada" as "revisado" }],
    agentes: [{ agente: "chefe", nome: XSS, modelo: "google/gemini", custoUsd: 0.4, turnos: 1 }],
  });
  const um = { itens: [{ texto: "Não foi liberado, e ficou sem fazer: “npm install”", situacao: "não conferido" as const }] };
  assert.equal(ReciboTela.linha(recibo({ ...um, emParte: true })), "Não foi liberado, e ficou sem fazer: “npm install”. US$ 0,42", "um item só: a linha diz qual");
  assert.equal(ReciboTela.linha(recibo(um)), "Não conferido: 1. US$ 0,42", "concluído: a contagem não deixa o item parecer conferido");
  assert.equal(ReciboTela.linha(r), "Conferido: 2. Não conferido: 1. Não concluído: 1. Já falhava antes: 1. US$ 0,42 (simulado)");
  const h = ReciboTela.html(r, [{ acao: "continuar", rotulo: XSS }]), t = texto(h);
  semInjecao(h);
  for (const s of ["Conferido por comando", "Conferido na tela", "Não concluído", "Já falhava antes", "1 turno ", "Nível Médio · 2 min de trabalho · 2 arquivos mudados · valores simulados"]) assert.ok(t.includes(s), s);
});

test("uso do mês: gasto, reserva, aviso de 80% e limite atingido em texto; sem dados não aparece", () => {
  assert.match(texto(UsoMes.html(uso({ reservadoUsd: 0.8, restanteUsd: 25 }))), /US\$ 4,20 de US\$ 30,00 em dezembro US\$ 0,80 reservados .* Ainda dá para gastar US\$ 25,00\. Recomeça do zero em 1º de janeiro\.$/);
  assert.equal(UsoMes.aviso(uso()), "");
  assert.match(texto(UsoMes.html(uso({ aviso80: true }))), /mais de 80% do limite/);
  const cheio = uso({ gastoUsd: 31, restanteUsd: 0, aviso80: true, atingido: true });
  assert.match(UsoMes.aviso(cheio), /Nada novo começa até 1º de janeiro/);
  assert.match(texto(UsoMes.linha(cheio)), /no limite$/);
  assert.doesNotMatch(UsoMes.html(cheio), /Ainda dá para gastar|width:1[0-9]{2}\.[1-9]/);
  assert.match(texto(UsoMes.html(uso({ simulado: true }))), /Simulado .*nada é cobrado/);
  assert.equal(UsoMes.html(null) + UsoMes.linha(null), "");
});

test("trabalho em curso e cartão de limite: nível, etapa, equipe e gasto; o nível de cima só com ele na lista", () => {
  const n = niveis();
  assert.equal(GlobalChat.trabalhoTxt({ nivel: "medio", etapa: "conferir", custoUsd: 0.03 }, 2, n), "Médio · Conferindo · Chefe e 2 especialistas · US$ 0,03");
  assert.equal(GlobalChat.trabalhoTxt({ nivel: "baixo", etapa: "etapa-nova", custoUsd: 0 }, 0, n), "Baixo · Trabalhando · só o Chefe · US$ 0,00");
  assert.match(texto(GlobalChat.limiteHtml({ qual: "turnos", uso: "60 de 60", subirPara: "alto" }, n)), /^Limite de turnos: 60 de 60 Nível Alto\. Quem faz: .+ Quem confere: .+/);
  assert.doesNotMatch(GlobalChat.limiteHtml({ qual: "tempo", uso: "20 min" }, n), /Quem faz/);
  assert.doesNotMatch(GlobalChat.limiteHtml({ qual: "tempo", uso: "20 min", subirPara: "alto" }, []), /Quem faz/);
  semInjecao(GlobalChat.limiteHtml({ qual: "tempo", uso: XSS }, n));
  assert.equal(GlobalChat.limiteHtml(undefined, n), "");
});

test("@especialista: acha sem acento, ignora e-mail, e o indisponível diz por quê", () => {
  const l: Especialista[] = [{ id: "revisor-codigo", nome: "Revisor de segurança", quandoUsar: "Ler o diff" }, { id: "seguranca", nome: "Segurança", quandoUsar: "Conferir login" }, { id: "designer", nome: "Designer", disponivel: false, motivo: XSS }];
  const termo = (t: string) => { const r = GlobalChat.termoArroba(t, t.length); return r && [r.ini, r.q]; };
  assert.deepEqual(termo("Peça ao @seg"), [8, "seg"]);
  assert.deepEqual(termo("@"), [0, ""]);
  assert.equal(termo("maria@exemplo"), null);
  assert.equal(termo("@seguranca confere"), null);
  assert.deepEqual([...GlobalChat.acharEspecialistas(l, "SEGURANÇA")].map((e) => e.id), ["seguranca", "revisor-codigo"], "quem começa com o termo vem antes");
  assert.equal(GlobalChat.acharEspecialistas(l, "xyz").length, 0);
  const h = GlobalChat.arrobaHtml(l, 1, "a");
  assert.match(marca(h, 'data-esp="designer"'), /aria-disabled="true"/);
  assert.match(marca(h, 'data-esp="seguranca"'), /id="a-1".*aria-selected="true"/);
  assert.match(texto(h), /Não dá para chamar agora\./);
  semInjecao(h);
});

test("Configurações: com níveis diz \"Por execução das bancadas (US$)\" e tem o limite do mês; núcleo antigo fica como era", () => {
  const L = { mensalUsd: 30, projetoUsd: null, execucaoUsd: 1.5, execucaoPadrao: 0.5 };
  const novo = SettingsView.limitesHtml(L, { niveis: true });
  assert.match(texto(novo), /Limite do mês \(US\$\).*Por projeto \(US\$\).*Por execução das bancadas \(US\$\)/);
  assert.match(marca(novo, 'name="mensalUsd"'), /value="30"/);
  assert.match(marca(novo, 'name="execucaoUsd"'), /value="1,5" placeholder="0,5"/);
  const antigo = SettingsView.limitesHtml(L, { niveis: false });
  assert.match(texto(antigo), /Por execução \(US\$\)/);
  assert.match(marca(antigo, 'name="execucaoUsd"'), /value="1\.5" placeholder="0\.5"/);
  assert.doesNotMatch(antigo, /mensalUsd|data-uso|das bancadas/);
});

test("Configurações, modelo do Chefe: escapa o catálogo, avisa quando falta modelo, e some em núcleo que não o manda", () => {
  const catalogo = [{ id: "x/y", nome: XSS, entrada: 1, saida: 2 }];
  semInjecao(SettingsView.chefeHtml({ catalogo, conversa: { chefe: { atual: { modelo: "x/y", esforco: "high" }, escolhido: { modelo: "x/y", esforco: "high" } } } }, ""));
  const falta = SettingsView.chefeHtml({ catalogo: [], conversa: { chefe: { falta: "Escolha um modelo para o Chefe." } } }, "");
  assert.match(falta, /role="alert"[^]*Escolha um modelo para o Chefe\./);
  assert.match(marca(falta, 'data-esforco="chefe"'), / disabled/);
  assert.equal(SettingsView.chefeHtml({ catalogo }, ""), "");
});

test("app.html lista todo arquivo novo uma vez, antes de quem o usa, e nenhum listado falta na pasta", () => {
  const h = ler("app.html"), pos = (s: string) => { assert.equal(h.split(s).length, 2, `${s} uma vez`); return h.indexOf(s); };
  for (const n of ["nivel-menu", "recibo", "uso-mes"]) {
    pos(`href="${n}.css"`);
    assert.ok(pos(`src="${n}.js"`) < pos('src="global-chat.js"'), `${n}.js antes do chat`);
  }
  for (const m of h.matchAll(/(?:src|href)="([\w./-]+\.(?:js|css))"/g)) assert.doesNotThrow(() => ler(m[1]!), m[1]);
});

// ---------------------------------------------------------------- ligação com o núcleo (core-link.js)

interface Mensagem { t: string; from: string; failed?: boolean; codigo?: string; nivel?: Nivel; soNesta?: boolean }
interface Projeto { id: string; nivel?: Nivel; niveis?: NivelNaTela[]; messages: Mensagem[]; trabalho?: { id: string; etapa?: string; custoUsd?: number } | null }
interface AppData {
  ready: boolean; usoMes: UsoDoMes | null; projects: Projeto[];
  get(id: string): Projeto; on(ev: string, f: (d: unknown) => void): () => void; emit(ev: string, d: unknown): void;
  create(o: Record<string, unknown>): Promise<Projeto>;
  core: {
    temNiveis(): boolean; setNivel(pid: string, n: Nivel): Promise<unknown>;
    send(pid: string, t: string, tier?: string, anexos?: string[], escolha?: unknown, extra?: { nivel?: Nivel; soNesta?: boolean }): Promise<unknown>;
    acaoTrabalho(pid: string, tid: string, acao: string, texto?: string): Promise<unknown>;
  };
}
type Resposta = { status: number; corpo: unknown };
interface Pedido { rota: string; corpo?: Record<string, unknown> }

const ate = async (ok: () => boolean, oque: string) => {
  for (const fim = Date.now() + 3000; !ok();) { if (Date.now() > fim) assert.fail(`não chegou: ${oque}`); await new Promise((r) => setImmediate(r)); }
};
const projeto = (x: Record<string, unknown> = {}) => ({ id: "p1", name: "Agenda", modo: "conversa", status: "draft", benches: [], messages: [], createdAt: 1, updatedAt: 1, conversa: { ocupada: false, agentes: [], tarefas: [] }, ...x });

/** o app ligado a um núcleo falso: `responder` pode trocar a resposta de uma rota; o resto segue o padrão */
async function ligar(recursos: string[], responder: (p: Pedido) => Resposta | Promise<Resposta> | undefined = () => undefined) {
  const pedidos: Pedido[] = [];
  let aviso: (d: Record<string, unknown>) => void = () => assert.fail("sem SSE aberto");
  class EventSource {
    onmessage?: (e: { data: string }) => void;
    constructor() { aviso = (d) => this.onmessage?.({ data: JSON.stringify(d) }); }
    close() { /* nada a fechar */ }
  }
  const visao = projeto(recursos.includes("niveis") ? { nivel: "medio", niveis: niveis() } : {});
  const padrao = (rota: string): unknown => ({
    "GET /api/projects": [visao], "GET /api/projects?archived=1": [visao], "GET /api/projects/p1": visao, "GET /api/health": { ok: true },
    "GET /api/versao": { recursos }, "GET /api/usage/mes": uso(), "POST /api/projects": { ...visao, id: "p2" }, "POST /api/projects/p1/messages": { ok: true },
  })[rota] ?? {};
  const fetch = async (url: string, o: { method: string; body?: string }) => {
    const p: Pedido = { rota: `${o.method} ${url.replace("http://nucleo.test", "")}`, ...(o.body ? { corpo: JSON.parse(o.body) as Record<string, unknown> } : {}) };
    pedidos.push(p);
    const r = (await responder(p)) ?? { status: 200, corpo: padrao(p.rota) };
    return { ok: r.status < 400, status: r.status, json: async () => r.corpo };
  };
  const janela = { armesDesktop: { core: "http://nucleo.test" }, addEventListener() { /* sem DOM */ }, dispatchEvent() { /* sem DOM */ } } as unknown as { AppData: AppData };
  /* a vigia dos projetos se reagenda para sempre: sem segurar o processo do teste */
  const setTimeoutSolto = (f: () => void, ms?: number) => setTimeout(f, ms).unref();
  const contexto = { window: janela, document: { addEventListener() { /* sem DOM */ }, visibilityState: "hidden" }, location: { hash: "" }, localStorage: { getItem: () => null, setItem() { /* não grava */ } }, fetch, EventSource, URLSearchParams, setTimeout: setTimeoutSolto, clearTimeout, console };
  runInNewContext(ler("app-data.js"), contexto);
  runInNewContext(ler("core-link.js"), contexto);
  const AD = janela.AppData;
  await ate(() => AD.ready, "carga inicial");
  AD.emit("current", "p1");
  await ate(() => pedidos.filter((p) => p.rota === "GET /api/projects/p1").length > 1, "projeto aberto");
  return { AD, pedidos, evento: (d: Record<string, unknown>) => aviso(d), ultimo: (rota: string) => pedidos.filter((p) => p.rota === rota).at(-1) };
}

test("botão que precisa de saldo desliga e religa com o evento uso-mes, e um evento velho não vale", async () => {
  const { AD, evento } = await ligar(["niveis"]);
  await ate(() => AD.usoMes !== null, "gasto do mês na carga");
  const ocupado = new Set<string>();
  const botao = { disabled: false, hasAttribute: (a: string) => ocupado.has(a) };
  const raiz: Raiz = { querySelectorAll: (s) => (s === "[data-saldo]" ? [botao] : []) };
  AD.on("uso-mes", () => ReciboTela.saldo(raiz, !!AD.usoMes?.atingido));
  const agora = Date.now() + 1000;
  evento({ type: "uso-mes", seq: 1, ts: agora, ...uso({ atingido: true }) });
  assert.equal(botao.disabled, true);
  evento({ type: "uso-mes", seq: 2, ts: agora - 60_000, ...uso() });
  assert.equal(botao.disabled, true, "o histórico repassado ao abrir o projeto não religa o botão");
  evento({ type: "uso-mes", seq: 3, ts: agora + 1, ...uso() });
  assert.equal(botao.disabled, false);
  ocupado.add("aria-busy");
  evento({ type: "uso-mes", seq: 4, ts: agora + 2, ...uso() });
  assert.equal(botao.disabled, true, "com a ação a caminho, o saldo não religa");
  /* e o mesmo no HTML já desenhado sem saldo; quem não gasta continua ligado */
  const h = ReciboTela.html(recibo(), ACOES, { semSaldo: true });
  assert.match(marca(h, 'data-tr-acao="continuar"'), / data-saldo disabled/);
  assert.doesNotMatch(texto(h), /limite/i, "o aviso acima da caixa de texto já diz, uma vez só");
  assert.doesNotMatch(marca(h, 'data-tr-acao="entregar"'), /disabled|data-saldo/);
  assert.doesNotMatch(marca(ReciboTela.html(recibo(), ACOES), 'data-tr-acao="continuar"'), /disabled/);
});

test("mensagem leva nivel e soNesta; recusada por limite do mês, guarda o código e relê o gasto", async () => {
  let cheio = false;
  const { AD, pedidos, ultimo } = await ligar(["niveis"], (p) => (cheio && p.rota.endsWith("/messages") ? { status: 409, corpo: { error: "o limite do mês acabou", codigo: "limite-mensal" } } : undefined));
  await AD.core.send("p1", "faça", undefined, undefined, undefined, { nivel: "alto", soNesta: true });
  assert.deepEqual(ultimo("POST /api/projects/p1/messages")?.corpo, { text: "faça", nivel: "alto", soNesta: true });
  assert.equal(AD.get("p1").nivel, "medio", "só nesta: o projeto continua onde estava");
  await AD.core.send("p1", "outra");
  assert.deepEqual(ultimo("POST /api/projects/p1/messages")?.corpo, { text: "outra" });
  cheio = true;
  const antes = pedidos.filter((p) => p.rota === "GET /api/usage/mes").length;
  await assert.rejects(AD.core.send("p1", "mais uma"), { codigo: "limite-mensal", status: 409 });
  const m = AD.get("p1").messages.at(-1);
  assert.deepEqual([m?.t, m?.failed, m?.codigo], ["mais uma", true, "limite-mensal"]);
  assert.equal(pedidos.filter((p) => p.rota === "GET /api/usage/mes").length, antes + 1);
});

test("troca de nível aparece na hora e volta atrás se o núcleo recusar", async () => {
  let soltar: (r: Resposta) => void = () => assert.fail("PATCH não saiu");
  const { AD, ultimo } = await ligar(["niveis"], (p) => (p.rota === "PATCH /api/projects/p1/nivel" ? new Promise<Resposta>((r) => { soltar = r; }) : undefined));
  const ruim = AD.core.setNivel("p1", "extra");
  assert.equal(AD.get("p1").nivel, "extra");
  await ate(() => !!ultimo("PATCH /api/projects/p1/nivel"), "PATCH");
  soltar({ status: 409, corpo: { error: "o nível Extra ainda não está pronto", codigo: "nivel-bloqueado" } });
  await assert.rejects(ruim, { codigo: "nivel-bloqueado", message: "O nível Extra ainda não está pronto." });
  assert.equal(AD.get("p1").nivel, "medio");
  const bom = AD.core.setNivel("p1", "baixo");
  await ate(() => ultimo("PATCH /api/projects/p1/nivel")?.corpo?.nivel === "baixo", "segundo PATCH");
  soltar({ status: 200, corpo: projeto({ nivel: "baixo", niveis: niveis() }) });
  await bom;
  assert.equal(AD.get("p1").nivel, "baixo");
});

test("trocar de nível e mandar em seguida: a resposta da troca, pedida antes, não apaga o que chegou depois dela", async () => {
  let soltar: (r: Resposta) => void = () => assert.fail("PATCH não saiu");
  const { AD, evento, ultimo } = await ligar(["niveis"], (p) => (p.rota === "PATCH /api/projects/p1/nivel" ? new Promise<Resposta>((r) => { soltar = r; }) : undefined));
  const cartao = (picked: string | null) => ({ id: "q1", from: "ai", t: "Qual?", ts: 5, ask: { kind: "question", q: "Qual?", opts: ["A", "B"], picked } });
  evento({ type: "message", seq: 1, ts: 5, message: cartao(null) });
  evento({ type: "message", seq: 2, ts: 6, message: { id: "velha", from: "ai", t: "não existe mais no núcleo", ts: 6 } });
  const troca = AD.core.setNivel("p1", "extra");
  await ate(() => !!ultimo("PATCH /api/projects/p1/nivel"), "PATCH");
  await AD.core.send("p1", "faça a página");
  const agora = Date.now() + 5;
  evento({ type: "message", seq: 3, ts: agora, message: cartao("B") });
  evento({ type: "message", seq: 4, ts: agora, message: { id: "m1", from: "me", t: "faça a página", ts: agora } });
  evento({ type: "equipe", seq: 5, ts: agora, ocupada: true, agentes: [], tarefas: [], trabalho: { id: "t1", nivel: "extra", etapa: "fazer", custoUsd: 0 } });
  soltar({ status: 200, corpo: projeto({ nivel: "extra", niveis: niveis(), messages: [cartao(null)] }) });
  await troca;
  const p = AD.get("p1") as unknown as { messages: { id: string; ask?: { picked: string | null } }[]; equipe: { ocupada: boolean }; trabalho: { id: string } | null };
  assert.deepEqual([...p.messages].map((m) => m.id), ["q1", "m1"], "a mensagem fica, e a que já não existia sai");
  assert.equal(p.messages[0]?.ask?.picked, "B", "o cartão respondido não reabre");
  assert.deepEqual([p.equipe.ocupada, p.trabalho?.id], [true, "t1"], "o trabalho que começou continua na tela");
});

test("trabalho: o evento junta etapa e gasto, some quando a equipe para, e a ação vai para a rota dele", async () => {
  const { AD, evento, ultimo } = await ligar(["niveis"]);
  evento({ type: "equipe", seq: 1, ts: 1, ocupada: true, agentes: [], tarefas: [], trabalho: { id: "t1", nivel: "medio", etapa: "fazer", custoUsd: 0 } });
  evento({ type: "trabalho", seq: 2, ts: 2, id: "t1", etapa: "conferir", custoUsd: 0.03 });
  assert.deepEqual({ ...AD.get("p1").trabalho }, { id: "t1", nivel: "medio", etapa: "conferir", custoUsd: 0.03 });
  await AD.core.acaoTrabalho("p1", "t1", "simplificar");
  assert.deepEqual(ultimo("POST /api/projects/p1/trabalhos/t1/acao")?.corpo, { acao: "simplificar" });
  evento({ type: "equipe", seq: 3, ts: 3, ocupada: false, agentes: [], tarefas: [] });
  assert.equal(AD.get("p1").trabalho, null);
});

test("núcleo antigo: sem \"niveis\" em /api/versao, nenhum pedido novo e nenhum campo novo sai da tela", async () => {
  const { AD, pedidos, ultimo } = await ligar(["conversa"]);
  assert.equal(AD.core.temNiveis(), false);
  assert.equal(AD.usoMes, null);
  await AD.core.send("p1", "oi", undefined, undefined, { modelo: "x/y", esforco: "medium" });
  assert.deepEqual(ultimo("POST /api/projects/p1/messages")?.corpo, { text: "oi", modelo: "x/y", esforco: "medium" });
  await AD.create({ name: "Novo", modo: "conversa", nivel: "medio" });
  assert.equal("nivel" in (ultimo("POST /api/projects")?.corpo ?? {}), false);
  assert.deepEqual(pedidos.filter((p) => /usage\/mes|\/nivel|\/trabalhos|\/mcp/.test(p.rota)), []);
});
