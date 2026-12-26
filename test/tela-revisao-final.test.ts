import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { niveisParaTela } from "../src/conversa/niveis.js";
import type { BotaoTrabalho, CartaoMcp, EspecialistaNoPlano, NivelNaTela, PlanoMaximo, Recibo } from "../src/conversa/tipos.js";
import type { UsoDoMes } from "../src/core/conta-mes.js";

/** O que a revisão final achou na tela (rodada 3): a ordem da conversa, os cartões e as palavras deles. Contexto sem DOM e sem rede. */

const ler = (f: string) => readFileSync("design/catalogo/components/app/" + f, "utf8");

interface Msg { id: string; from: "me" | "ai"; t?: string; ts: number; system?: boolean; recibo?: object; contrato?: object; ask?: { kind: string; picked: string | null; q?: string; respondidaEm?: number; quem?: object; plano?: { aprovacao?: { em: number } } } }
interface Evento { kind: "tool" | "say"; ts: number; name?: string; text?: string; status?: string }
interface Item { value: string; checked: boolean }
interface Autor { dataset: { autor: string; nome: string }; textContent: string }
interface Tela {
  GlobalChat: {
    filaTxt(pos: number, t?: { etapa: string; estado: string }): string;
    ordemRespondidas(m: Msg[]): { movidas: Set<Msg>; ocultas: Set<Msg>; depois: Map<number, Msg[]> };
    gruposDe(e: Evento[], m: Msg[]): Map<string, { items: Evento[] }>;
    acoesDoRecibo(m: object, msgs: object[]): { acao: string }[];
    naoTxt(acao: string, ask?: { prazoMin?: number; explica?: Record<string, string> }): string;
    motivoTxt(porque: string, alvo: string): string;
    pedidoTxt(q: string): string;
    escolhaHtml(a: { kind?: string; picked: string; texto?: string }): string;
    botoesHtml(opts: string[], rec: string | null, attr: string, id: string, explica?: Record<string, string>): string;
    escrevendo(etapa: string): string;
    saiuLinha(v: { n: number; ult?: object }, itens: object[]): boolean;
    vazia(m: { streaming?: boolean; bench?: string; t?: string }): boolean;
    semEscolha(m: { t: string; ask: { kind: string; picked: string | null } }): string;
    respostaEm(msgs: { ask?: { kind: string; respondidaEm?: number } }[]): number;
    limiteHtml(l: { qual: string; uso: string; subirPara?: string }, n: NivelNaTela[], explica?: unknown): string;
  };
  McpView: { cartao(c: CartaoMcp, o?: { acoes?: string[]; prazoMin?: number; respondido?: string | true }): string };
  PlanoCard: { html(p: PlanoMaximo, o?: { especialistas?: { id: string; disponivel: boolean; motivo?: string }[]; respondido?: string }): string; quemFaz(el: { querySelectorAll(s: string): unknown[] }): void };
  NivelMenu: { menuHtml(n: NivelNaTela[], atual: string, id: string): string };
  Recibo: { html(r: Recibo, a?: BotaoTrabalho[]): string };
  UsoMes: { aviso(u: UsoDoMes): string; linha(u: UsoDoMes): string };
  AgentesView: { situacao(no: object, esperando?: boolean): string[]; tituloDe(raiz: object): string; acaoHtml(f: { nome: string; resumo: string; status: string; ms: number }): string };
}
const escHtml = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const window = { Hz: { esc: escHtml, ico: () => "", pill: () => "" } } as unknown as Tela;
for (const f of ["nivel-menu.js", "recibo.js", "uso-mes.js", "plano-card.js", "mcp-view.js", "contrato-card.js", "global-chat.js", "agentes-view.js"]) runInNewContext(ler(f), { window });
const { GlobalChat, McpView, PlanoCard, NivelMenu, Recibo: ReciboTela, UsoMes, AgentesView } = window;

const texto = (h: string) => h.replace(/<\/?span[^>]*>/g, "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const XSS = `"><script>alert(1)</script>'`;
const semInjecao = (h: string) => { assert.doesNotMatch(h, /<script/i); assert.match(h, /&lt;script&gt;/); };

// ---------------------------------------------------------------- a ordem da conversa

const fala = (id: string, ts: number, x: Partial<Msg> = {}): Msg => ({ id, from: "ai", t: id, ts, ...x });
/** a conversa como a tela a mostra: o cartão respondido desce para depois da última fala que veio antes da resposta */
function comoAparece(msgs: Msg[]): string[] {
  const { movidas, ocultas, depois } = GlobalChat.ordemRespondidas(msgs), out: string[] = [];
  msgs.forEach((m, i) => { if (!movidas.has(m) && !ocultas.has(m)) out.push(m.id); for (const x of depois.get(i) ?? []) out.push(x.id); });
  return out;
}

test("cartão respondido fica entre o que o Chefe disse antes e o que veio da resposta, seja pergunta, plano ou lista", () => {
  for (const kind of ["question", "plano", "ultracode", "mcp"]) {
    const conversa = [fala("pedido", 1, { from: "me" }), fala("cartao", 2, { ask: { kind, picked: "Aprovar", respondidaEm: 10 } }), fala("antes", 3), fala("depois", 11)];
    assert.deepEqual(comoAparece(conversa), ["pedido", "antes", "cartao", "depois"], kind);
  }
  /* conversa antiga, sem a hora: a do plano aprovado vem do plano; sem nenhuma, só a fala que o Chefe manda junto do cartão */
  assert.deepEqual(comoAparece([fala("cartao", 2, { ask: { kind: "plano", picked: "Aprovar", plano: { aprovacao: { em: 10 } } } }), fala("a", 3), fala("b", 4), fala("depois", 11)]), ["a", "b", "cartao", "depois"]);
  assert.deepEqual(comoAparece([fala("cartao", 2, { ask: { kind: "plano", picked: "Parar" } }), fala("mando o plano", 3), fala("depois", 4)]), ["mando o plano", "cartao", "depois"]);
});

test("o cartão respondido não passa por cima de recibo, contrato, aviso, outro cartão nem mensagem sua; aberto, não sai do lugar", () => {
  const ask = { kind: "question", picked: "A", respondidaEm: 99 };
  for (const x of [{ from: "me" }, { recibo: {} }, { contrato: {} }, { system: true }, { ask: { kind: "limite", picked: null } }] as Partial<Msg>[])
    assert.deepEqual(comoAparece([fala("cartao", 2, { ask }), fala("barra", 3, x), fala("fim", 4)]), ["cartao", "barra", "fim"], JSON.stringify(x));
  assert.deepEqual(comoAparece([fala("cartao", 2, { ask: { kind: "plano", picked: null } }), fala("fala", 3)]), ["cartao", "fala"]);
});

test("a ação que abriu o cartão termina depois dele, mas aparece antes; as seguintes ficam depois", () => {
  const msgs = [fala("pedido", 1, { from: "me" }), fala("cartao", 5, { ask: { kind: "plano", picked: null } })];
  const nomes = (e: Evento[]) => Object.fromEntries([...GlobalChat.gruposDe(e, msgs)].map(([k, g]) => [k, [...g.items].map((i) => i.name)]));
  assert.deepEqual(nomes([{ kind: "tool", name: "read_file", ts: 2 }, { kind: "tool", name: "propor_plano", ts: 6 }, { kind: "tool", name: "write_file", ts: 7 }]), { pedido: ["read_file", "propor_plano"], cartao: ["write_file"] });
  assert.deepEqual(nomes([{ kind: "tool", name: "write_file", ts: 6 }, { kind: "tool", name: "propor_plano", ts: 7 }]), { cartao: ["write_file", "propor_plano"] }, "só a primeira depois do cartão pode ser a dele");
});

// ---------------------------------------------------------------- cartões

test("permissão: diz o que o Não faz e o prazo, só quando há um; o motivo não repete o comando", () => {
  assert.equal(GlobalChat.naoTxt("comando"), "Se você disser Não, o comando não roda, e o Chefe segue sem ele.");
  assert.match(GlobalChat.naoTxt("gravar", { prazoMin: 5 }), /não é gravado.* Sem resposta em 5 minutos, vale o Não\.$/);
  assert.match(GlobalChat.naoTxt("", { prazoMin: 1 }), /em 1 minuto,/);
  assert.equal(GlobalChat.naoTxt("comando", { explica: { Negar: "Nada roda." } }), "Nada roda.", "a frase do núcleo vale mais");
  assert.equal(GlobalChat.motivoTxt("instala ou baixa pacotes: npm install", "npm install"), "Instala ou baixa pacotes.");
  assert.equal(GlobalChat.motivoTxt("apaga arquivos", "rm x"), "Apaga arquivos.");
  assert.equal(GlobalChat.motivoTxt("npm install", "npm install"), "");
});

test("cartão respondido: a ação em palavras, a resposta escrita no chat e a que venceu o prazo", () => {
  assert.equal(GlobalChat.pedidoTxt("Permitir bash: npm install?"), "Rodar o comando npm install");
  assert.equal(GlobalChat.pedidoTxt("Permitir write_file em src/a b.ts?"), "Gravar o arquivo src/a b.ts");
  assert.equal(GlobalChat.pedidoTxt("Permitir web_ler: https://x.y?"), "Permitir web_ler: https://x.y?", "o que a tela não conhece sai como veio");
  const diz = (a: Parameters<typeof GlobalChat.escolhaHtml>[0]) => texto(GlobalChat.escolhaHtml(a));
  assert.equal(diz({ picked: "resposta no chat", texto: "prefiro o B" }), "Respondida no chat.", "o texto já está na sua mensagem");
  assert.equal(diz({ kind: "permission", picked: "Negar" }), "Você escolheu: Não");
  assert.match(diz({ kind: "permission", picked: "Negar", texto: "Sem resposta a tempo." }), /^Sem resposta a tempo: valeu Não/);
  semInjecao(GlobalChat.escolhaHtml({ picked: XSS, texto: XSS }));
});

test("cartão de limite: uma linha embaixo de cada escolha, ligada ao botão; sem as frases, como antes", () => {
  const h = GlobalChat.botoesHtml(["Continuar", "Parar", "constructor"], "Continuar", "data-act", "q1", { Continuar: "Gasta de novo.", Parar: XSS });
  assert.match(h, /data-act="Continuar" class="is-pri" aria-describedby="q1-e0">Continuar<\/button><span id="q1-e0">Gasta de novo\.</);
  assert.match(h, /data-act="constructor">constructor<\/button><\/div>/);
  semInjecao(h);
  assert.doesNotMatch(GlobalChat.botoesHtml(["Continuar"], null, "data-act", "q1"), /gask__esc|aria-describedby/);
  const l = { qual: "correcoes", uso: "2 de 2", subirPara: "alto" };
  assert.match(texto(GlobalChat.limiteHtml(l, niveisParaTela())), /Nível Alto/);
  assert.equal(GlobalChat.limiteHtml(l, niveisParaTela(), {}), "", "a frase acima do cartão e as das escolhas já dizem");
});

test("MCP: avisa quando baixa da internet, também com variável antes do comando; descrição em inglês fica dobrada", () => {
  const cartao = (comando: string, descricao = "Search the docs"): CartaoMcp => ({ servidor: "s", nome: "S", motivo: "", comando, origem: "a", ferramentas: [{ nome: "buscar", descricao, soLeitura: true }] });
  const o = { acoes: ["Ligar", "Não ligar"] }, avisa = (c: string) => /baixa um programa da internet/.test(McpView.cartao(cartao(c), o));
  for (const c of ["npx -y x@1", "OTEL_SDK_DISABLED=true npx -y x@1", 'A="b c" D= uvx x', "npx.cmd x", "docker run x", "pnpm dlx x"]) assert.ok(avisa(c), c);
  for (const c of ["node servidor.js", "C:/npx/servidor.exe", "python -m npx_falso"]) assert.ok(!avisa(c), c);
  const h = McpView.cartao(cartao("npx x"), { ...o, prazoMin: 5 });
  assert.ok(h.indexOf("O que o programa diz de cada uma") < h.indexOf("Search the docs"));
  assert.match(texto(h), /Se você não ligar, o Chefe segue sem ele\. Sem resposta em 5 minutos, ele não liga\./);
  assert.doesNotMatch(McpView.cartao(cartao("npx x", "Busca na documentação"), o), /O que o programa diz/);
  assert.doesNotMatch(McpView.cartao(cartao("npx x"), { respondido: "Não ligar" }), /baixa um programa|Se você não ligar/);
  semInjecao(McpView.cartao(cartao("npx x", XSS), o));
});

const pessoa = (id: string, x: Partial<EspecialistaNoPlano> = {}): EspecialistaNoPlano => ({ id, nome: id, grupo: "construir", serve: false, motivo: "este pedido não tem trabalho da área dele", marcado: false, ...x });
const plano = (x: Partial<PlanoMaximo> = {}): PlanoMaximo => ({
  versao: 1, resumo: "r", contrato: { versao: 1, itens: [], fora: [], equipe: [] }, marcos: [{ n: 1, titulo: "m", funciona: "f" }],
  partes: [{ id: "P1", titulo: "Base", autor: "api", arquivos: [], teste: "", depende: [], marco: 1 }],
  equipe: [pessoa("api", { serve: true, marcado: true, motivo: "escreve a base" }), pessoa("ux"), pessoa("revisor-codigo", { grupo: "revisar" }), pessoa("revisor-fluxo", { grupo: "revisar", sempre: true })],
  estimativa: { usdDe: 1, usdAte: 2 }, ...x,
});

test("plano: quem revisa sempre não é escolha nem aparece como sem trabalho; o resto fica recolhido e ainda pode ser marcado", () => {
  const h = PlanoCard.html(plano()), [vista, nao] = h.split("plc__nao");
  assert.deepEqual([...h.matchAll(/data-especialista value="([^"]*)"/g)].map((m) => m[1]), ["api", "ux"]);
  assert.match(texto(vista!), /Revisam sempre revisor-codigo.*no fim de cada etapa\. revisor-fluxo/);
  assert.doesNotMatch(texto(vista!), /não tem trabalho/);
  assert.match(texto(nao!), /1 que o Chefe acha que não precisa ux/);
  /* quem não pode ser chamado diz só o porquê de verdade */
  const t = texto(PlanoCard.html(plano(), { especialistas: [{ id: "ux", disponivel: false, motivo: "Falta a chave." }] }));
  assert.match(t, /Falta a chave\./); assert.doesNotMatch(t, /não tem trabalho/);
});

test("plano: desmarcar quem faz uma parte passa a parte para o Chefe na hora, e marcar de novo devolve", () => {
  assert.match(texto(PlanoCard.html(plano())), /Quem faz: api\./);
  assert.match(texto(PlanoCard.html(plano({ aprovacao: { em: 1, marcados: [] } }), { respondido: "Aprovar" })), /Quem faz: Chefe\./);
  const caixa: Item = { value: "api", checked: false }, autor: Autor = { dataset: { autor: "api", nome: "API" }, textContent: "API" }, chefe: Autor = { dataset: { autor: "chefe", nome: "Chefe" }, textContent: "Chefe" };
  const el = { querySelectorAll: (s: string) => (s === "[data-autor]" ? [autor, chefe] : [caixa]) };
  PlanoCard.quemFaz(el); assert.equal(autor.textContent, "Chefe");
  caixa.checked = true; PlanoCard.quemFaz(el); assert.deepEqual([autor.textContent, chefe.textContent], ["API", "Chefe"]);
});

test("a frase do Chefe que virou mensagem não aparece de novo como nota, e o Mudar fica só no cartão do contrato", () => {
  const diz = (ts: number, text: string): Evento => ({ kind: "say", ts, text });
  const msgs: Msg[] = [{ id: "a", from: "me", t: "oi", ts: 1 }, { id: "b", from: "ai", t: "Preciso de uma decisão.", ts: 5 }, { id: "c", from: "me", t: "de novo", ts: 6 }, { id: "d", from: "ai", t: "Leio o pedido.", ts: 9 }];
  const g = GlobalChat.gruposDe([diz(2, "Leio o pedido."), diz(3, "Preciso de uma decisão. "), diz(7, "Preciso de uma decisão.")], msgs);
  assert.deepEqual([...g].map(([k, x]) => [k, ...x.items.map((i) => i.ts)]), [["a", 2], ["c", 7]], "só a do mesmo turno sai");
  const acoes = [{ acao: "continuar" }, { acao: "mudar-contrato" }], recibo = { trabalho: "t1", acoes };
  const quais = (m: object, l: object[]) => GlobalChat.acoesDoRecibo(m, l).map((a) => a.acao);
  assert.deepEqual(quais(recibo, [{ contrato: {}, trabalho: "t1" }, recibo]), ["continuar"]);
  assert.deepEqual(quais(recibo, [{ contrato: {}, trabalho: "t2" }, recibo]), ["continuar", "mudar-contrato"], "sem o cartão dele na conversa, o botão fica");
});

// ---------------------------------------------------------------- menu, recibo, mês e painel Agentes

test("menu de nível: cada um compara o gasto sem inventar número, e os limites ficam em Detalhes, fechado", () => {
  const h = NivelMenu.menuHtml(niveisParaTela().map((n) => ({ ...n, disponivel: true, motivo: undefined })), "medio", "nm");
  assert.match(texto(h), /Baixo ?gasta pouco.*Médio ?gasta o normal.*Alto ?gasta mais.*Extra ?gasta bem mais.*Máximo ?é o que mais gasta/);
  assert.equal(h.match(/<details class="nm-det__m">/g)?.length, 5);
  assert.doesNotMatch(texto(h.replace(/<details[^]*?<\/details>/g, "")), /Quem confere|passos|US\$/);
});

test("recibo: concluído em parte não sai verde, e a frase do núcleo diz por que não havia o que conferir", () => {
  const r: Recibo = { trabalho: "t", nivel: "medio", estado: "concluido", agentes: [], custoUsd: 0.1, tempoAtivoMs: 1000, arquivos: 0, itens: [] };
  assert.match(ReciboTela.html(r), /data-g="ok"/);
  const parte = ReciboTela.html({ ...r, emParte: true, semItens: "O comando não foi liberado." });
  assert.match(texto(parte), /^Concluído em parte ?O comando não foi liberado\./);
  assert.doesNotMatch(parte, /data-g="ok"/);
  assert.match(ReciboTela.html({ ...r, estado: "nao_concluido", emParte: true }), /data-g="erro"/, "só vale em trabalho concluído");
  const b = ReciboTela.html(r, [{ acao: "continuar", rotulo: "Consertar", precisaDeSaldo: true, explica: XSS }]);
  semInjecao(b); assert.doesNotMatch(b, /limite/);
});

test("mês: o que resta e não paga um passo conta como limite, com o valor; zerado, diz que acabou", () => {
  const u = (x: Partial<UsoDoMes>): UsoDoMes => ({ mes: "2026-12", limiteUsd: 30, gastoUsd: 29.95, reservadoUsd: 0, restanteUsd: 0.05, reiniciaEm: new Date(2027, 0, 1).toISOString(), aviso80: true, atingido: true, simulado: false, ...x });
  assert.match(UsoMes.aviso(u({})), /^O que resta do limite do mês \(US\$ 0,05\) não cobre mais um passo\. Nada novo começa até 1º de janeiro/);
  assert.match(UsoMes.aviso(u({ restanteUsd: 0 })), /^O limite do mês acabou\./);
  assert.match(UsoMes.linha(u({})), /href="#\/settings\/modelos\?limite"/);
});

test("painel Agentes: a mensagem mostra o estado do recibo e o pedido da pessoa; o que o app devolveu não é falha", () => {
  const diz = (no: object, espera = false) => AgentesView.situacao(no, espera)[1];
  assert.equal(diz({ estado: "ok", trabalho: "nao_concluido" }), "Não concluído");
  assert.equal(diz({ estado: "parcial", trabalho: "concluido" }), "Concluído");
  assert.equal(diz({ estado: "ok", trabalho: "esperando_plano" }), "Esperando você");
  assert.equal(diz({ estado: "parcial", continuou: true }), "Continuou");
  assert.equal(diz({ estado: "ok", trabalho: "concluido", emParte: true }), "Concluído em parte");
  assert.equal(diz({ estado: "parcial" }), "Parcial", "especialista e registro antigo seguem o estado deles");
  assert.equal(diz({ estado: "rodando" }, true), "Esperando você");
  assert.equal(AgentesView.tituloDe({ titulo: "Crie um site", pedido: { texto: "outro" } }), "Crie um site");
  assert.equal(AgentesView.tituloDe({ pedido: { texto: "[Armes, continuar] O trabalho parou.\n\nPedido do usuário:\nCrie  um site" } }), "Crie um site");
  assert.equal(AgentesView.tituloDe({ pedido: { texto: "Pedido do usuário: x" } }), "Pedido do usuário: x", "só tira o que o app escreveu");
  const acao = (status: string) => texto(AgentesView.acaoHtml({ nome: "propor_plano", resumo: "{}", status, ms: 0 }));
  assert.equal(acao("devolvida"), "propôs o plano");
  assert.match(acao("error"), /falhou/);
});

const w = { Hz: { ico: () => "", esc: String, blobHTML: () => "" } } as unknown as { ChatEls: { palavraComum(antes: string): boolean; toolLine(e: object, quem: object): { k: string; verb: string; out?: string; tail?: string } } };
runInNewContext(ler("chat-elements.js"), { window: w, document: { documentElement: {} }, matchMedia: () => ({ matches: false }) });

test("Parar com uma permissão aberta: a tela não diz que você escolheu Não, nem que o comando rodou e deu erro", () => {
  const perm = (nota: string, picked: string | null = "Negar") => GlobalChat.semEscolha({ t: "Chefe pede permissão (instala pacotes)." + nota, ask: { kind: "permission", picked } });
  assert.equal(perm("\n\n_(parado)_"), "Pergunta encerrada sem resposta.");
  assert.equal(perm("\n\n_(sem resposta a tempo: negado)_"), "Sem resposta a tempo: valeu o Não.");
  assert.equal(perm(""), "", "você clicou em Não");
  assert.equal(perm("\n\n_(parado)_", null), "", "ainda aberto");
  assert.equal(GlobalChat.semEscolha({ t: "", ask: { kind: "question", picked: "parado" } }), "Pergunta encerrada sem resposta.");
  const linha = (out: string) => w.ChatEls.toolLine({ name: "bash", status: "error", cmd: "npm install", out }, { name: "Chefe", role: "chefe" });
  const parada = linha("erro: interrompido");
  assert.deepEqual([parada.k === "error", parada.verb, parada.out, parada.tail], [false, "ia rodar", undefined, "· parado"]);
  assert.equal(linha("erro: não achei o arquivo").k, "error");
});

test("texto do chat: \"só um revisor\" é palavra comum, e não ganha o retrato de um agente", () => {
  for (const antes of ["Só um ", "a mudança: o segundo ", "Cada "]) assert.equal(w.ChatEls.palavraComum(antes), true, antes);
  for (const antes of ["", "Chamei o ", "pelo ", "algum texto e o "]) assert.equal(w.ChatEls.palavraComum(antes), false, antes);
});

test("relógio do trabalho: recomeça quando você responde ao plano, e não numa permissão no meio dele", () => {
  const plano = { ask: { kind: "plano", respondidaEm: 50 } }, permissao = { ask: { kind: "permission", respondidaEm: 90 } };
  assert.equal(GlobalChat.respostaEm([{}, plano, permissao, { ask: { kind: "mcp", respondidaEm: 95 } }, { ask: { kind: "question" } }]), 50);
  assert.equal(GlobalChat.respostaEm([]), 0);
});

test("durante o trabalho: a frase de cima não contradiz a etapa, e a resposta sem texto não deixa um vão", () => {
  assert.deepEqual(["", "fazer", "entregar"].map(GlobalChat.escrevendo), Array(3).fill("Escrevendo a resposta"));
  assert.deepEqual(["entender", "planejar", "criticar", "conferir", "revisar"].map(GlobalChat.escrevendo), Array(5).fill("Trabalhando no pedido"));
  assert.deepEqual([{ streaming: true, t: " " }, { streaming: true }, { streaming: true, t: "Oi" }, { t: "" }, { streaming: true, bench: "b" }].map(GlobalChat.vazia), [true, true, false, false, false]);
});

test("a nota que vira mensagem depois de desenhada sai da tela, e a ação seguinte não é pulada", () => {
  const nota = { kind: "say", ts: 1, text: "Mando o plano." }, acao = { kind: "tool", ts: 2, name: "propor_plano" }, outra = { kind: "tool", ts: 3, name: "bash" };
  const v = { n: 2, ult: acao };
  assert.equal(GlobalChat.saiuLinha(v, [nota, acao]), false);
  assert.equal(GlobalChat.saiuLinha(v, [nota, { ...acao }, outra]), false, "chegou mais uma: só acrescenta");
  assert.equal(GlobalChat.saiuLinha(v, [acao]), true);
  assert.equal(GlobalChat.saiuLinha(v, [acao, outra]), true, "mesmo tamanho, mas a nota saiu");
  assert.equal(GlobalChat.saiuLinha({ n: 0 }, [nota]), false);
});

test("mensagem na fila: antes de o plano abrir, ela diz que entra nele", () => {
  const diz = (etapa: string, estado = "rodando") => GlobalChat.filaTxt(1, { etapa, estado });
  for (const etapa of ["entender", "planejar", "criticar"]) assert.equal(diz(etapa), "Na fila (1ª). Se abrir um plano, entra nele.");
  for (const etapa of ["fazer", "aprovar", "construir"]) assert.equal(diz(etapa), "Na fila (1ª). Roda quando o chefe terminar.");
  assert.equal(diz("planejar", "parado"), "Na fila (1ª). Roda quando o chefe terminar.");
  assert.equal(GlobalChat.filaTxt(2), "Na fila (2ª). Roda quando o chefe terminar.");
});
