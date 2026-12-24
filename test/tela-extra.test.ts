import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import type { CartaoMcp, Contrato, EstadoMcp, ServidorMcp, SituacaoMcp } from "../src/conversa/tipos.js";

/** Peças de tela do contrato e dos servidores MCP (T3.6): funções puras de HTML, rodadas num contexto sem DOM. */

interface Tela {
  ContratoCard: { html(c: Contrato | undefined, o?: { podeMudar?: boolean; especialistas?: { id: string; nome: string }[] }): string; MUDAR: string };
  McpView: { lista(s: SituacaoMcp[] | undefined, o?: { especialistas?: { id: string; nome: string }[] }): string; cartao(c: CartaoMcp | undefined, o?: { respondido?: string | true; acoes?: string[] }): string; marcados(el: unknown): string[] };
}
const window = {} as Tela;
for (const f of ["contrato-card", "mcp-view"]) runInNewContext(readFileSync(`design/catalogo/components/app/${f}.js`, "utf8"), { window });
const { ContratoCard, McpView } = window;
const texto = (h: string) => h.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const XSS = `"><img src=x onerror=alert(1)><script>x</script>'`;
/** nenhuma marca do texto de fora virou HTML, nem saiu de dentro de um atributo */
const semInjecao = (h: string) => { assert.doesNotMatch(h, /<img|<script/i); assert.doesNotMatch(h, /="[^"]*"><img/); assert.match(h, /&lt;img src=x onerror=alert\(1\)&gt;/); };

const contrato = (x: Partial<Contrato> = {}): Contrato => ({
  versao: 1, fora: ["Pagamento"], equipe: [{ agente: "revisor-codigo", motivo: "ler o diff" }],
  itens: [
    { id: "C1", comportamento: "Reserva uma mesa", prova: { tipo: "tela", url: "http://localhost:5173/r", passos: "Escolher o horário" } },
    { id: "C2", comportamento: "Recusa reserva dupla", prova: { tipo: "comando", comando: "npm test" }, situacao: "não concluído", detalhe: "1 falha" },
    { id: "C3", comportamento: "Acende o aviso", prova: { tipo: "manual", como: "ver a luz da placa" } },
  ], ...x,
});
const servidor = (x: Partial<ServidorMcp> = {}): ServidorMcp => ({
  id: "pw", nome: "Playwright", descricao: "Abre páginas", para: ["chefe", "revisor-fluxo"], autor: "Microsoft", repo: "https://github.com/microsoft/playwright-mcp", licenca: "Apache-2.0", versao: "0.0.41",
  comando: ["npx", "-y", "@playwright/mcp@0.0.41"], variaveis: [], ferramentas: [{ nome: "abrir", descricao: "Abre", soLeitura: true }, { nome: "clicar", descricao: "Clica", soLeitura: false }], ...x,
});
const cartao = (x: Partial<CartaoMcp> = {}): CartaoMcp => ({
  servidor: "pw", nome: "Playwright", motivo: "Conferir a página", comando: "npx -y @playwright/mcp@0.0.41", origem: "Microsoft",
  ferramentas: [{ nome: "abrir", descricao: "Abre", soLeitura: true }, { nome: "clicar", descricao: "Clica", soLeitura: false }], ...x,
});

test("contrato: itens com a prova de cada tipo, o que fica fora, a equipe pelo nome e a situação em palavras", () => {
  const h = ContratoCard.html(contrato(), { especialistas: [{ id: "revisor-codigo", nome: "Revisor de código" }] }), t = texto(h);
  assert.match(t, /Prova na tela : Escolher o horário http:\/\/localhost:5173\/r/);
  assert.match(t, /Prova por comando : npm test/);
  assert.match(t, /Prova à mão, fora do app : ver a luz da placa/);
  assert.match(t, /Não concluído 1 falha/);
  assert.match(t, /Fica de fora Pagamento/);
  assert.match(t, /Revisor de código : ler o diff/);
  assert.match(t, /1 por comando, 1 na tela, 1 à mão/);
});

test("contrato sem itens de tela não fala em tela; sem fora e sem equipe, diz isso", () => {
  const c = contrato({ fora: [], equipe: [] }); c.itens = c.itens.filter((i) => i.prova.tipo !== "tela");
  const t = texto(ContratoCard.html(c));
  assert.doesNotMatch(t, /na tela/i);
  assert.match(t, /1 por comando, 1 à mão/);
  assert.match(t, /Nada foi deixado de fora/);
  assert.match(t, /O Chefe faz sozinho/);
});

test("contrato: Mudar só aparece quando pode; versão só a partir da segunda; sem contrato, nada", () => {
  assert.match(ContratoCard.html(contrato(), { podeMudar: true }), /<button type="button" data-contrato-mudar>Mudar<\/button>/);
  assert.doesNotMatch(ContratoCard.html(contrato()), /<button/);
  assert.equal(ContratoCard.MUDAR, "Mudar o contrato: ");
  assert.doesNotMatch(texto(ContratoCard.html(contrato())), /versão/);
  assert.match(texto(ContratoCard.html(contrato({ versao: 3 }))), /versão 3/);
  assert.equal(ContratoCard.html(undefined), "");
});

test("contrato: tudo o que o modelo escreveu sai escapado", () => {
  semInjecao(ContratoCard.html({ versao: 1, fora: [XSS], equipe: [{ agente: XSS, motivo: XSS }], itens: [
    { id: XSS, comportamento: XSS, prova: { tipo: "comando", comando: XSS }, situacao: "não conferido", detalhe: XSS },
    { id: "C2", comportamento: XSS, prova: { tipo: "tela", url: XSS, passos: XSS } }, { id: "C3", comportamento: XSS, prova: { tipo: "manual", como: XSS } },
  ] }, { podeMudar: true }));
});

const ESTADOS: [EstadoMcp, RegExp, string | null, RegExp][] = [
  ["desligado", /Desligado/, "pedir", /Ligar$/], ["ligando", /Ligando/, null, /./], ["ligado", /Ligado/, "desligar", /Desligar$/],
  ["mudou", /Mudou depois do seu ok/, "pedir", /Ver o que mudou$/], ["falta-variavel", /Falta configurar/, "pedir", /Tentar de novo$/],
  ["falta-node", /Falta o Node\.js/, "pedir", /Tentar de novo$/], ["erro", /Não ligou/, "pedir", /Tentar de novo$/],
];
for (const [estado, etiqueta, acao, rotulo] of ESTADOS) {
  test(`mcp, lista: ${estado} tem texto próprio e ${acao ? `a ação ${acao}` : "nenhuma ação"}`, () => {
    const h = McpView.lista([{ servidor: servidor(), estado, detalhe: "motivo técnico", liberadas: ["abrir"] }]);
    assert.match(texto(h), etiqueta);
    assert.match(texto(h), /motivo técnico/);
    const bs = [...h.matchAll(/<button[^>]*data-mcp-acao="([^"]*)" data-mcp="([^"]*)"[^>]*>([^<]*)<\/button>/g)];
    assert.equal(bs.length, acao ? 1 : 0);
    if (acao) { assert.equal(bs[0]![1], acao); assert.equal(bs[0]![2], "pw"); assert.match(bs[0]![3]!, rotulo); }
  });
}

test("mcp, lista: quem precisa da pessoa vem primeiro; ligado diz o que não foi liberado; variável é citada pelo nome", () => {
  const h = McpView.lista([
    { servidor: servidor({ id: "a", nome: "Alfa" }), estado: "desligado", liberadas: [] },
    { servidor: servidor({ id: "b", nome: "Beta" }), estado: "ligado", liberadas: ["abrir"] },
    { servidor: servidor({ id: "c", nome: "Gama", variaveis: ["GAMA_KEY"] }), estado: "falta-variavel", liberadas: [] },
  ]), t = texto(h);
  assert.ok(t.indexOf("Gama") < t.indexOf("Beta") && t.indexOf("Beta") < t.indexOf("Alfa"));
  assert.match(t, /Precisam de você \(1\).*Ligados \(1\).*Desligados \(1\)/);
  assert.match(t, /1 ferramenta liberada de 2/);
  assert.match(t, /clicar Pode alterar Não liberada/);
  assert.match(t, /Precisa desta variável no seu computador: GAMA_KEY/);
});

test("mcp, lista: vazia, estado que a tela não conhece e endereço que não é https", () => {
  assert.match(texto(McpView.lista([])), /Nenhum servidor/);
  assert.match(texto(McpView.lista(undefined)), /Nenhum servidor/);
  assert.match(texto(McpView.lista([{ servidor: servidor(), estado: "novo" as EstadoMcp, liberadas: [] }])), /Situação desconhecida/);
  assert.doesNotMatch(McpView.lista([{ servidor: servidor({ repo: "javascript:alert(1)" }), estado: "desligado", liberadas: [] }]), /href/);
});

test("mcp, cartão: comando, dono e todas as ferramentas antes do ok; as novas primeiro e destacadas", () => {
  const h = McpView.cartao(cartao({ ferramentas: [...cartao().ferramentas, { nome: "apagar", descricao: "Apaga", soLeitura: false, nova: true }] })), t = texto(h);
  assert.match(t, /Vai rodar no seu computador npx -y @playwright\/mcp@0\.0\.41 De quem é Microsoft/);
  assert.match(t, /1 ferramenta é nova ou mudou/);
  assert.deepEqual([...h.matchAll(/data-ferramenta value="([^"]*)" checked/g)].map((m) => m[1]), ["apagar", "abrir", "clicar"]);
  assert.match(t, /apagar Pode alterar Nova ou mudou/);
  assert.match(t, /abrir Só lê/);
  assert.deepEqual([...h.matchAll(/data-act="([^"]*)"/g)].map((m) => m[1]), ["Ligar", "Não ligar"]);
});

test("mcp, cartão: usa os rótulos do app; respondido não tem botão nem caixa", () => {
  assert.deepEqual([...McpView.cartao(cartao(), { acoes: ["Permitir", "Negar"] }).matchAll(/data-act="([^"]*)"/g)].map((m) => m[1]), ["Permitir", "Negar"]);
  const h = McpView.cartao(cartao(), { respondido: "Não ligar" });
  assert.doesNotMatch(h, /<button|<input/);
  assert.match(texto(h), /Você escolheu: Não ligar/);
  assert.match(texto(McpView.cartao(cartao(), { respondido: "—" })), /encerrado sem resposta/);
  assert.equal(McpView.cartao(undefined), "");
});

test("mcp: descrição de ferramenta com HTML sai escapada, no cartão e na lista", () => {
  const f = [{ nome: XSS, descricao: XSS, soLeitura: true, nova: true }];
  semInjecao(McpView.cartao({ servidor: XSS, nome: XSS, motivo: XSS, comando: XSS, origem: XSS, ferramentas: f }, { acoes: [XSS] }));
  semInjecao(McpView.lista([{ servidor: servidor({ id: XSS, nome: XSS, descricao: XSS, autor: XSS, repo: "https://" + XSS, licenca: XSS, versao: XSS, comando: [XSS], variaveis: [XSS], para: [XSS], ferramentas: f }), estado: "falta-variavel", detalhe: XSS, liberadas: [] }]));
});

test("mcp, cartão: caractere invisível ou que inverte o texto aparece como código, e o nome volta igual ao app", () => {
  const nome = "abrir\u200b", h = McpView.cartao(cartao({ comando: "npx \u202egnp.exe", ferramentas: [{ nome, descricao: "Abre\u{e0041} uma página", soLeitura: true }] }));
  assert.match(texto(h), /npx \\u\{202e\}gnp\.exe/);
  assert.match(texto(h), /abrir\\u\{200b\}/);
  assert.match(texto(h), /Abre\\u\{e0041\} uma página/);
  assert.ok(h.includes(`value="${nome}"`));
});

test("mcp: marcados devolve só os nomes marcados no cartão", () => {
  const el = { querySelectorAll: (s: string) => (s === "input[data-ferramenta]:checked" ? [{ value: "abrir" }, { value: "ler" }] : []) };
  assert.deepEqual([...McpView.marcados(el)], ["abrir", "ler"]);
  assert.equal(McpView.marcados(null).length, 0);
});
