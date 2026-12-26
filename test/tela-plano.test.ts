import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { type CartaoUltracode, type EspecialistaNoPlano, type EstadoUltracode, GRUPOS, type PlanoMaximo } from "../src/conversa/tipos.js";

/** Cartões do plano do Máximo e do ultracode (T5.4): funções puras de HTML, rodadas num contexto sem DOM. */

interface OpcoesPlano { respondido?: string | true; restanteUsd?: number; substituido?: boolean; especialistas?: { id: string; disponivel: boolean; motivo?: string }[]; texto?: string; acoes?: string[] }
interface Tela {
  PlanoCard: { html(p: PlanoMaximo | undefined, o?: OpcoesPlano): string; marcados(el: unknown): string[] };
  UltracodeCard: { html(c: CartaoUltracode | undefined, e?: EstadoUltracode, o?: { respondido?: string | true; acoes?: string[] }): string };
}
const window = {} as Tela;
for (const f of ["plano-card", "ultracode-card"]) runInNewContext(readFileSync(`design/catalogo/components/app/${f}.js`, "utf8"), { window });
const { PlanoCard, UltracodeCard } = window;
const texto = (h: string) => h.replace(/<span data-autor[^>]*>([^<]*)<\/span>/g, "$1").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const botoes = (h: string) => [...h.matchAll(/data-act="([^"]*)"/g)].map((m) => m[1]);
const caixas = (h: string) => [...h.matchAll(/data-especialista value="([^"]*)"( checked)?/g)].map((m) => ({ id: m[1]!, on: !!m[2] }));
const XSS = `"><img src=x onerror=alert(1)><script>x</script>'`;
const semInjecao = (h: string) => { assert.doesNotMatch(h, /<img|<script/i); assert.match(h, /&lt;img src=x onerror=alert\(1\)&gt;/); };

/** 27 especialistas; os 6 primeiros servem */
const equipe = (): EspecialistaNoPlano[] => Array.from({ length: 27 }, (_, i) => ({ id: `e${i}`, nome: `Especialista ${i}`, grupo: GRUPOS[i % 4]!, serve: i < 6, ...(i < 6 ? { tarefa: `tarefa ${i}` } : {}), motivo: `motivo ${i}`, marcado: i < 6 }));
const plano = (x: Partial<PlanoMaximo> = {}): PlanoMaximo => ({
  versao: 2, resumo: "Um site de reservas",
  contrato: { versao: 1, itens: [{ id: "C1", comportamento: "Reserva uma mesa", prova: { tipo: "tela", passos: "reservar" } }], fora: ["Pagamento"], equipe: [] },
  marcos: [{ n: 1, titulo: "Reservar", funciona: "o cliente reserva" }],
  partes: [{ id: "P1", titulo: "Banco", autor: "e1", arquivos: ["src/banco/**"], interface: "criar()", teste: "recusa a segunda", depende: [], marco: 1 }, { id: "P2", titulo: "Página", autor: "chefe", arquivos: ["src/pagina/**"], teste: "abre", depende: ["P1"], marco: 1 }],
  equipe: equipe(), estimativa: { usdDe: 2, usdAte: 5 }, critica: { achados: [], respostas: [] }, ...x,
});

test("plano: os 27 especialistas aparecem com o motivo, e só os que servem vêm marcados", () => {
  const h = PlanoCard.html(plano()), t = texto(h);
  for (let i = 0; i < 27; i++) assert.match(t, new RegExp(`Especialista ${i} .*?[Mm]otivo ${i}\\b`));
  assert.equal(caixas(h).length, 27);
  assert.deepEqual(caixas(h).filter((c) => c.on).map((c) => c.id), ["e0", "e1", "e2", "e3", "e4", "e5"]);
  /* quem não precisa fica atrás de um clique só, e ainda pode ser marcado; nada numa caixa que rola por dentro */
  const [antes, nao] = h.slice(h.indexOf("Quem trabalha")).split('<details class="plc__det plc__nao">');
  assert.equal(caixas(antes!).length, 6);
  assert.match(texto(nao!), /^21 que o Chefe acha que não precisa Especialista 6 /);
  assert.equal(caixas(nao!).length, 21);
  assert.doesNotMatch(readFileSync("design/catalogo/components/app/plano-card.css", "utf8"), /max-height|overflow(-y)?:\s*(auto|scroll)/);
});

test("plano: indisponível aparece com o porquê e sem caixa, mesmo que o plano o marque", () => {
  const h = PlanoCard.html(plano(), { especialistas: [{ id: "e2", disponivel: false, motivo: "Só em projetos de hardware." }, { id: "e3", disponivel: true }] });
  assert.equal(caixas(h).length, 26);
  assert.ok(!caixas(h).some((c) => c.id === "e2"));
  assert.match(texto(h), /Especialista 2 \S+ Indisponível/);
  assert.match(texto(h), /Só em projetos de hardware\./);
});

test("plano: motivo que o Chefe não deu vem em destaque, não como escolha pensada", () => {
  const eq = equipe(); Object.assign(eq[10]!, { semMotivo: true, motivo: "o Chefe não explicou" });
  assert.equal(texto(PlanoCard.html(plano({ equipe: eq }))).match(/O Chefe não explicou/gi)?.length, 1);
});

test("plano: a estimativa é escrita como estimativa e avisa quando passa do que resta no mês", () => {
  const t = (r?: number) => texto(PlanoCard.html(plano(), { restanteUsd: r }));
  assert.match(t(30), /Custo estimado US\$ 2,00 a US\$ 5,00 Resta no mês US\$ 30,00 É uma estimativa/);
  assert.doesNotMatch(t(30), /parar no meio/);
  assert.doesNotMatch(t(5), /parar no meio/);
  assert.match(t(3), /pode parar no meio/);
  assert.match(t(0), /Resta no mês US\$ 0,00.*deve parar no meio/);
  assert.doesNotMatch(t(undefined), /Resta no mês/);
});

test("plano: sem crítica, com crítico que caiu, sem achado e com achados: cada caso diz o seu", () => {
  assert.match(texto(PlanoCard.html(plano({ critica: undefined }))), /Nenhum crítico leu este plano/);
  assert.match(texto(PlanoCard.html(plano({ critica: { achados: [], respostas: [], semCritico: "sem resposta do modelo" } }))), /não conseguiu ler este plano: sem resposta do modelo/);
  assert.match(texto(PlanoCard.html(plano())), /não apontou problema/);
  const a = { revisor: "critico-plano", confianca: "alta" as const, arquivo: "plano/plano.md", como_reproduzir: "" };
  const t = texto(PlanoCard.html(plano({ critica: {
    achados: [{ ...a, id: "A1", gravidade: "grave", problema: "falta o cancelamento" }, { ...a, id: "A2", gravidade: "menor", problema: "nome confuso" }, { ...a, id: "A3", gravidade: "importante", problema: "sem teste" }],
    respostas: [{ id: "A1", decisao: "aceito", motivo: "entrou" }, { id: "A2", decisao: "recusado", motivo: "é do usuário" }],
  } })));
  assert.match(t, /Grave falta o cancelamento O Chefe aceitou: entrou/);
  assert.match(t, /Menor nome confuso O Chefe recusou: é do usuário/);
  assert.match(t, /Importante sem teste O Chefe não respondeu a este ponto/);
});

test("plano: partes com quem faz e a dependência pelo título; parte de etapa que não existe não some", () => {
  const p = plano(); p.partes.push({ id: "P3", titulo: "Perdida", autor: "e0", arquivos: [], teste: "", depende: ["P9"], marco: 7 });
  const t = texto(PlanoCard.html(p));
  assert.match(t, /Banco Quem faz: Especialista 1\./);
  assert.match(t, /Página Quem faz: Chefe, depois de “Banco”\./);
  assert.match(t, /Partes sem etapa Perdida Quem faz: Especialista 0, depois de P9\./);
});

test("plano: aberto tem os três botões e o recado; respondido e substituído não têm botão, caixa nem campo", () => {
  assert.deepEqual(botoes(PlanoCard.html(plano())), ["Aprovar", "Pedir mudança", "Parar"]);
  assert.match(PlanoCard.html(plano()), /<textarea[^>]*data-txt/);
  assert.deepEqual(botoes(PlanoCard.html(plano(), { acoes: ["Aprovar", "Parar"] })), ["Aprovar", "Parar"]);
  for (const o of [{ respondido: "Aprovar" }, { respondido: true as const }, { substituido: true }, { respondido: "Pedir mudança", substituido: true }]) assert.doesNotMatch(PlanoCard.html(plano(), o), /<button|<input|<textarea/);
  assert.match(texto(PlanoCard.html(plano(), { respondido: "Pedir mudança", texto: "sem pagamento" })), /Você escolheu: Pedir mudança “sem pagamento”/);
  assert.match(texto(PlanoCard.html(plano(), { substituido: true })), /trocado por uma versão mais nova/);
});

test("plano aprovado mostra quem entrou de verdade, não o que o Chefe tinha marcado", () => {
  const t = texto(PlanoCard.html(plano({ aprovacao: { em: 1, marcados: ["e7"] } }), { respondido: "Aprovar" }));
  assert.match(t, /Especialista 7 \S+ Entrou/);
  assert.match(t, /Especialista 0 \S+ Não entrou/);
  /* parado sem aprovar: ninguém entrou nem deixou de entrar */
  assert.doesNotMatch(texto(PlanoCard.html(plano(), { respondido: "Parar" })), /ntrou/);
});

test("plano: nota longa sai inteira", () => {
  const nota = "palavra ".repeat(600) + "fim-da-nota";
  assert.ok(PlanoCard.html(plano({ aprovacao: { em: 1, marcados: [], nota } }), { respondido: "Aprovar" }).includes(nota));
});

test("plano: tudo o que o modelo e a pessoa escreveram sai escapado; dados faltando não derrubam o cartão", () => {
  const a = { id: XSS, revisor: XSS, gravidade: "grave" as const, confianca: "alta" as const, arquivo: XSS, problema: XSS, como_reproduzir: XSS, sugestao: XSS };
  const ruim = plano({
    resumo: XSS, marcos: [{ n: 1, titulo: XSS, funciona: XSS }], partes: [{ id: XSS, titulo: XSS, autor: XSS, arquivos: [XSS], interface: XSS, teste: XSS, depende: [XSS, "P9" + XSS], marco: 1 }],
    contrato: { versao: 1, itens: [{ id: XSS, comportamento: XSS, prova: { tipo: "manual", como: XSS } }], fora: [XSS], equipe: [] },
    equipe: [{ id: XSS, nome: XSS, grupo: "ler", serve: true, tarefa: XSS, motivo: XSS, marcado: true }, { id: "b", nome: XSS, grupo: "ler", serve: false, motivo: XSS, marcado: false }],
    critica: { achados: [a], respostas: [{ id: XSS, decisao: "aceito", motivo: XSS }] },
  });
  semInjecao(PlanoCard.html(ruim, { acoes: [XSS], especialistas: [{ id: "b", disponivel: false, motivo: XSS }] }));
  semInjecao(PlanoCard.html(ruim, { respondido: XSS, texto: XSS }));
  semInjecao(PlanoCard.html({ ...ruim, critica: { achados: [], respostas: [], semCritico: XSS } }));
  assert.equal(PlanoCard.html(undefined), "");
  assert.match(texto(PlanoCard.html({ versao: 1, resumo: "só isto" } as PlanoMaximo)), /só isto.*Sem estimativa/);
});

test("plano: marcados devolve os ids marcados no cartão", () => {
  const el = { querySelectorAll: (s: string) => (s === "input[data-especialista]:checked" ? [{ value: "ux" }, { value: "api" }] : []) };
  assert.deepEqual([...PlanoCard.marcados(el)], ["ux", "api"]);
  assert.equal(PlanoCard.marcados(null).length, 0);
});

const cartao = (x: Partial<CartaoUltracode> = {}): CartaoUltracode => ({ total: 40, feitos: 2, falharam: 1, custoPiloto: 0.06, projecaoUsd: 0.74, proximos: 25, ...x });
const estado = (x: Partial<EstadoUltracode> = {}): EstadoUltracode => ({
  criterio: "lista os textos fixos", fase: "esperando-ok", aprovados: 0,
  itens: [{ id: "I1", alvo: "a.tsx", instrucao: "", estado: "feito", resultado: "3 textos" }, { id: "I2", alvo: "b.tsx", instrucao: "", estado: "falhou", motivo: "sem resposta" }, { id: "I3", alvo: "c.tsx", instrucao: "", estado: "falta" }], ...x,
});

test("ultracode: depois do teste mostra custo e acerto reais, a estimativa e quantos agentes o ok libera", () => {
  const h = UltracodeCard.html(cartao(), estado()), t = texto(h);
  assert.match(t, /Rodei 3 itens de 40\. Sigo com os outros\?/);
  assert.match(t, /2 prontos, 1 falhou, 37 faltam/);
  assert.match(t, /Custo do teste US\$ 0,06 Custo estimado do que falta US\$ 0,74/);
  assert.match(t, /libera mais 25 agentes, até 4 ao mesmo tempo\. Depois deles, pergunto de novo/);
  assert.match(t, /O que falhou Falhou b\.tsx sem resposta/);
  assert.deepEqual(botoes(h), ["Continuar", "Parar"]);
  assert.deepEqual(botoes(UltracodeCard.html(cartao(), undefined, { acoes: ["Seguir", "Parar"] })), ["Seguir", "Parar"]);
});

test("ultracode: não promete mais agentes do que itens, e avisa quando metade do teste falhou", () => {
  assert.match(texto(UltracodeCard.html(cartao({ total: 5 }), estado())), /libera mais 2 agentes, até 4 ao mesmo tempo\. Continuar/);
  assert.match(texto(UltracodeCard.html(cartao({ feitos: 1, falharam: 2 }), estado())), /Metade do que rodou, ou mais, falhou/);
  assert.doesNotMatch(texto(UltracodeCard.html(cartao(), estado())), /Metade/);
});

test("ultracode: cada fase tem o seu título, e só a que espera o ok tem botão", () => {
  const de = (fase: EstadoUltracode["fase"], c = cartao()) => UltracodeCard.html(c, estado({ fase }));
  for (const [fase, re] of [["piloto", /Testando com os primeiros itens/], ["ondas", /Rodando os itens/], ["fim", /Terminou, com 1 item que falhou/], ["parado", /Parou antes de terminar/]] as const) {
    assert.match(texto(de(fase)), re);
    assert.deepEqual(botoes(de(fase)), []);
  }
  assert.match(texto(de("fim", cartao({ feitos: 40, falharam: 0 }))), /Todos os itens ficaram prontos/);
  const r = UltracodeCard.html(cartao(), estado(), { respondido: "Parar" });
  assert.deepEqual(botoes(r), []);
  assert.match(texto(r), /Você escolheu: Parar/);
});

test("ultracode: no segundo pedido de ok o gasto é o dos itens; resultado gigante é cortado; HTML sai escapado", () => {
  const e = estado(); e.itens[0]!.custoUsd = 0.5; e.itens[1]!.custoUsd = 0.25; e.itens[0]!.resultado = "x".repeat(40_000);
  const h = UltracodeCard.html(cartao(), e);
  assert.match(texto(h), /Gasto até aqui US\$ 0,75/);
  assert.ok(h.length < 6_000);
  semInjecao(UltracodeCard.html(cartao(), estado({ criterio: XSS, itens: [{ id: "a", alvo: XSS, instrucao: "", estado: "feito", resultado: XSS }, { id: "b", alvo: XSS, instrucao: "", estado: "falhou", motivo: XSS }] }), { acoes: [XSS] }));
  assert.equal(UltracodeCard.html(undefined), "");
  assert.doesNotMatch(UltracodeCard.html(cartao({ total: 0, feitos: 0, falharam: 0 })), /NaN|Infinity/);
});
