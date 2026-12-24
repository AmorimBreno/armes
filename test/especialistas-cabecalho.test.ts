/**
 * Cabeçalho do especialista, pedido de `delegar` e entrega conferida (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, 2.3 e 2.4).
 * Sem modelo: os motoristas são roteiros escritos aqui ou os do modo demo.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fauxAssistantMessage, fauxText, fauxToolCall, type Context, type FauxContentBlock } from "@earendil-works/pi-ai";
import type { TurnResult } from "../src/agent/loop.js";
import { ROOT } from "../src/core/config.js";
import { Conversa, type HostConversa } from "../src/conversa/conversa.js";
import { conferirEvidencias, devolucaoDaEntrega, lerEntrega, lerPedido, textoDaEntrega, type PedidoDelegacao } from "../src/conversa/entrega.js";
import { aPartirDePadrao, carregarEspecialistas, dentroDasAreas, grupoPadrao, lerEspecialista, type Especialista } from "../src/conversa/especialistas.js";
import { podeChamar } from "../src/conversa/niveis.js";
import { RegistroConversa } from "../src/conversa/registro.js";
import type { FeitoPeloAgente } from "../src/conversa/tipos.js";

function comPasta<T>(f: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "armes-cabecalho-"));
  const apagar = () => rmSync(dir, { recursive: true, force: true });
  let r: T;
  try {
    r = f(dir);
  } catch (e) {
    apagar();
    throw e;
  }
  if (r instanceof Promise) return r.finally(apagar) as T;
  apagar();
  return r;
}

const texto = (campos: string) => `---\nnome: Teste\nquando_usar: teste\n${campos}\n---\nFaça.\n`;
/** lê um cabeçalho; devolve o especialista ou o motivo da recusa */
const ler = (campos: string) =>
  comPasta((dir) => {
    writeFileSync(join(dir, "x.md"), texto(campos));
    return lerEspecialista(join(dir, "x.md"), "usuario");
  });
const lido = (campos: string): Especialista => {
  const r = ler(campos);
  assert.equal(typeof r, "object", String(r));
  return r as Especialista;
};

const LE = "ferramentas: [read_file, list_dir]";
const grava = (...areas: string[]) => `ferramentas: [read_file, write_file, bash]\nescrita: ${JSON.stringify(areas)}`;

// ---------------------------------------------------------------- cabeçalho

test("cabeçalho completo: todos os campos novos chegam ao especialista, e as ferramentas novas valem", () => {
  const e = lido(
    [
      "grupo: revisar",
      "a_partir_de: extra",
      "modelo: medio",
      "modelo_reserva: pesado",
      "esforco: high",
      "papel: revisor",
      "ferramentas: [read_file, list_dir, grep, glob, bash, processo, capturar_tela, analisar_imagem, analisar_site, web_buscar, web_ler, usar_skill]",
      "exige: [capturar_tela]",
      "escrita: []",
      "skills: [guia-curto]",
      "guias: [guia-revisao-fluxo]",
      "mcp: [playwright]",
      "max_turnos: 40",
    ].join("\n"),
  );
  assert.deepEqual([e.grupo, e.aPartirDe, e.esforco], ["revisar", "extra", "high"]);
  assert.deepEqual([e.exige, e.skills, e.guias, e.mcp], [["capturar_tela"], ["guia-curto"], ["guia-revisao-fluxo"], ["playwright"]]);
  assert.ok(e.ferramentas.includes("processo") && e.ferramentas.includes("web_ler"));
});

test("arquivo antigo do usuário, sem campo novo: o grupo e o nível saem das ferramentas e do papel, e teto_usd é ignorado", () => {
  const casos: [string, string, string][] = [
    [LE, "ler", "medio"],
    [grava("src/**"), "construir", "alto"],
    [`papel: revisor\n${LE}`, "revisar", "alto"],
    [`papel: verificador\n${LE}`, "revisar", "alto"],
    [`papel: planejador\n${LE}`, "planejar", "extra"],
    // planejador que grava só nas pastas de plano continua planejando; fora delas, constrói
    [`papel: planejador\n${grava("plano/produto.md", "artefatos/**", "referencias/fotos/**")}`, "planejar", "extra"],
    [`papel: planejador\n${grava("hw/**", "plano/hardware.md")}`, "construir", "alto"],
    [`papel: planejador\n${grava("plano**")}`, "construir", "alto"],
  ];
  for (const [campos, grupo, nivel] of casos) {
    const e = lido(`teto_usd: 0.60\n${campos}`);
    assert.deepEqual([e.grupo, e.aPartirDe], [grupo, nivel], campos);
    assert.deepEqual([e.guias, e.exige, e.esforco], [[], [], undefined], campos);
    assert.ok(!("tetoUsd" in e));
  }
  // o valor não é nem conferido: um teto que não é número não derruba o arquivo
  assert.equal(lido(`teto_usd: muito\n${LE}`).grupo, "ler");
  // campo em branco é o mesmo que ausente
  assert.equal(lido(`grupo:\na_partir_de:\nesforco:\n${LE}`).grupo, "ler");
});

test("o que o arquivo declara vence o padrão, também para quem lê um especialista montado sem o campo", () => {
  const e = lido(`grupo: planejar\na_partir_de: medio\n${LE}`);
  assert.deepEqual([grupoPadrao(e), e.aPartirDe], ["planejar", "medio"]);
  const { grupo: _g, ...semCampo } = e;
  assert.equal(grupoPadrao(semCampo), "ler");
  // o grupo declarado também dá o nível padrão
  assert.equal(lido(`grupo: planejar\n${LE}`).aPartirDe, aPartirDePadrao("planejar"));
  // e o Médio não chama quem planeja, mesmo que o arquivo peça
  assert.equal(podeChamar("medio", { grupo: e.grupo, aPartirDe: e.aPartirDe }), false);
});

test("valor desconhecido recusa só aquele arquivo, com o motivo e o que vale", () => {
  assert.match(String(ler(`grupo: pintar\n${LE}`)), /^grupo desconhecido: pintar \(use ler, construir, revisar, planejar\)$/);
  assert.match(String(ler(`grupo: [ler]\n${LE}`)), /^grupo desconhecido/);
  assert.match(String(ler(`a_partir_de: forte\n${LE}`)), /^a_partir_de desconhecido: forte \(use baixo, medio, alto, extra, maximo\)$/);
  assert.match(String(ler(`esforco: xhigh\n${LE}`)), /^esforco desconhecido: xhigh/);
  assert.match(String(ler(`exige: [telepatia]\n${LE}`)), /^exige ferramentas desconhecidas: telepatia$/);
  assert.match(String(ler("ferramentas: [read_file, entregar]")), /^ferramentas desconhecidas: entregar$/);
  comPasta((dir) => {
    writeFileSync(join(dir, "bom.md"), texto(LE));
    writeFileSync(join(dir, "ruim.md"), texto(`grupo: pintar\n${LE}`));
    const r = carregarEspecialistas([{ dir, origem: "usuario" }]);
    assert.deepEqual(r.lista.map((e) => e.id), ["bom"]);
    assert.equal(r.erros.length, 1);
    assert.match(r.erros[0], /^ruim\.md: grupo desconhecido/);
  });
});

test("os arquivos de agentes/ carregam sem erro e caem no grupo certo", () => {
  const r = carregarEspecialistas([{ dir: join(ROOT, "agentes"), origem: "armes" }]);
  assert.deepEqual(r.erros, []);
  const grupo = Object.fromEntries(r.lista.map((e) => [e.id, e.grupo]));
  assert.deepEqual([grupo.explorador, grupo.implementador, grupo["revisor-codigo"], grupo.produto], ["ler", "construir", "revisar", "planejar"]);
});

// ---------------------------------------------------------------- pedido

test("área dentro de área: curinga só cabe em curinga igual ou mais largo", () => {
  const dentro: [string, string][] = [["src/api/**", "src/**"], ["src/a.ts", "src/**"], ["src/*.ts", "src/*"], ["src/x/", "src/**"], ["./src\\a.ts", "src/**"], ["index.html", "index.html"], ["a/b", "**"], ["src/**", "src/"]];
  const fora: [string, string][] = [["src/**", "src/*"], ["src/**", "src/api/**"], ["src/**", "src/*/**"], ["src/**", "src/*/*"], ["srcx/a.ts", "src/**"], ["**", "src/**"], ["*", "index.html"], ["index-html", "index.html"], ["src", "src/**"]];
  for (const [p, a] of dentro) assert.equal(dentroDasAreas(p, [a]), true, `${p} em ${a}`);
  for (const [p, a] of fora) assert.equal(dentroDasAreas(p, [a]), false, `${p} em ${a}`);
  assert.equal(dentroDasAreas("src/a.ts", []), false);
});

test("grava_em: dentro das áreas passa; fora delas, com .., absoluto ou para quem só lê é recusado com o que vale", () => {
  const areas: Record<string, string[]> = { api: ["src/**", "test/api/**"], leitor: [] };
  const pedir = (extra: Record<string, unknown>, agente = "api") => lerPedido({ agente, tarefa: "t", pronto_quando: "p", ...extra }, Object.keys(areas), (a) => areas[a]);
  const faltou = (extra: Record<string, unknown>, agente?: string) => {
    const r = pedir(extra, agente);
    assert.ok("faltou" in r, JSON.stringify(r));
    return r.faltou.join("; ");
  };
  assert.deepEqual((pedir({ grava_em: ["src/pedidos/**", "test/api/a.test.ts"] }) as PedidoDelegacao).grava_em, ["src/pedidos/**", "test/api/a.test.ts"]);
  assert.match(faltou({ grava_em: ["src/a.ts", "docs/**"] }), /áreas de api, que são src\/\*\*, test\/api\/\*\* \(fora delas: docs\/\*\*\)/);
  for (const ruim of ["src/../docs/a.md", "..", "/etc/x", "\\x", "C:/x", "**", "test/**"]) assert.match(faltou({ grava_em: [ruim] }), /fora delas/, ruim);
  assert.match(faltou({ grava_em: ["src/a.ts"] }, "leitor"), /leitor só lê/);
  // sem saber as áreas, nada passa
  assert.ok("faltou" in lerPedido({ agente: "api", tarefa: "t", pronto_quando: "p", grava_em: ["src/a.ts"] }, ["api"]));
  // vazio é ausente; um texto no lugar da lista vale, em vez de liberar as áreas inteiras em silêncio
  assert.equal((pedir({ grava_em: [] }) as PedidoDelegacao).grava_em, undefined);
  assert.deepEqual((pedir({ grava_em: "src/a.ts", fora_do_escopo: "a tela" }) as PedidoDelegacao).grava_em, ["src/a.ts"]);
  assert.equal((pedir({ fora_do_escopo: "a tela" }) as PedidoDelegacao).fora_do_escopo, "a tela");
});

// ---------------------------------------------------------------- evidências

const feito = (o: Partial<FeitoPeloAgente>): FeitoPeloAgente => ({ rodados: [], lidos: [], capturas: [], rodadosAntesDaUltimaGravacao: 0, ...o });
const rodou = (comando: string, saida = "saída\n[exit 0]", ok = true) => ({ comando, saida, ok });
const entrega = (...evidencias: Record<string, unknown>[]) => lerEntrega({ estado: "ok", resumo: "feito", evidencias });

test("trecho lido: vale só com linhas que ele leu, somando leituras seguidas", () => {
  const f = feito({ lidos: [{ path: "src\\a.ts", de: 1, ate: 100 }, { path: "./src/a.ts", de: 101, ate: 200 }, { path: "src/b.ts", de: 1, ate: 10 }, { path: "src/b.ts", de: 20, ate: 30 }] });
  const vale = (arquivo: string, linhas: unknown) => conferirEvidencias(entrega({ arquivo, linhas, mostra: "x" }), f).validas.length === 1;
  for (const l of ["12-30", "12", 12, "L90-L110", "90–110", "3-5, 150", "linhas 12 a 30"]) assert.equal(vale("src/a.ts", l), true, String(l));
  for (const l of ["190-201", "0-5", "30-12", "", "o arquivo todo", "3-5, 300"]) assert.equal(vale("src/a.ts", l), false, String(l));
  assert.equal(vale("src/b.ts", "5-25"), false, "pulou o meio");
  assert.equal(vale("a.ts", "1-2"), false, "outro arquivo");
  const conf = conferirEvidencias(entrega({ arquivo: "src/c.ts", linhas: "1-2", mostra: "x" }), f);
  assert.equal(conf.descartadas.length, 1);
});

test("quem gravou não passa só com trecho lido, nem com comando de antes da última gravação; quem só leu passa", () => {
  const lidos = [{ path: "src/a.ts", de: 1, ate: 50 }];
  const trecho = { arquivo: "src/a.ts", linhas: "1-5", mostra: "x" };
  const teste = { comando: "npm test", resultado: "passou" };

  const soLeu = conferirEvidencias(entrega(trecho), feito({ lidos }));
  assert.equal(devolucaoDaEntrega(entrega(trecho), soLeu, false), null);
  assert.match(devolucaoDaEntrega(entrega(trecho), soLeu, true) ?? "", /^Entrega recusada: .*Trecho lido não basta/);

  const antes = conferirEvidencias(entrega(teste, trecho), feito({ lidos, rodados: [rodou("npm test")], rodadosAntesDaUltimaGravacao: 1 }));
  assert.deepEqual([antes.validas.length, antes.antigas.length, antes.descartadas.length], [1, 1, 0]);
  assert.match(devolucaoDaEntrega(entrega(teste, trecho), antes, true) ?? "", /`npm test`: rodou antes da última gravação/);

  // rodou de novo depois: vale, e a saída é a da segunda vez
  const depois = conferirEvidencias(entrega(teste), feito({ rodados: [rodou("npm test", "1 falhou\n[exit 1]"), rodou("npm  test", "tudo certo\n[exit 0]")], rodadosAntesDaUltimaGravacao: 1 }));
  assert.deepEqual(depois.validas, [{ comando: "npm test", resultado: "tudo certo\n[exit 0]" }]);
  assert.equal(devolucaoDaEntrega(entrega(teste), depois, true), null);

  // comando recusado pela política não é prova; "parcial" é aceito sem prova
  const recusado = conferirEvidencias(entrega(teste), feito({ rodados: [rodou("npm test", "erro: requer aprovação", false)] }));
  assert.equal(recusado.descartadas.length, 1);
  assert.equal(devolucaoDaEntrega(lerEntrega({ estado: "parcial", resumo: "x" }), recusado, true), null);
});

test("resultado inventado é trocado pelo fim da saída real, cortado sem partir um emoji", () => {
  const inventado = entrega({ comando: "npm test", resultado: "todos os 40 testes passaram" });
  const conf = conferirEvidencias(inventado, [rodou("npm test", "Arquivos mudados: nenhum.\n3 falharam\n[exit 1]")]);
  const t = textoDaEntrega({ agente: "Teste", entrega: inventado, conferidas: conf, arquivos: ["a.ts"], custoUsd: 0, turnos: 1 });
  assert.doesNotMatch(t, /40 testes/);
  // a barra impede que a saída passe por uma linha do app
  assert.match(t, /- `npm test` mostrou:\n  \| Arquivos mudados: nenhum\.\n  \| 3 falharam\n  \| \[exit 1\]/);
  assert.match(t, /^Arquivos mudados: a\.ts\.$/m);

  for (const enchimento of [799, 800, 801]) {
    const [longa] = conferirEvidencias(entrega({ comando: "x", resultado: "" }), [rodou("x", `início ${"🎉"}${"a".repeat(enchimento)}`)]).validas;
    const r = (longa as { resultado: string }).resultado;
    assert.ok(r.startsWith("…") && r.length <= 802 && !r.includes("início"), String(r.length));
    assert.ok(r.isWellFormed(), "sem metade de emoji");
  }
  assert.deepEqual(conferirEvidencias(entrega({ comando: "true", resultado: "ok" }), [rodou("true", "  ")]).validas, [{ comando: "true", resultado: "(sem saída)" }]);
});

test("entrega: não conferido, comando antigo e descartado aparecem para o Chefe; argumento fora do formato não some nem derruba", () => {
  const e = lerEntrega({
    estado: "ok",
    resumo: "feito",
    evidencias: [{ comando: "npm test", resultado: "ok" }, { arquivo: "src/a.ts", linhas: "1-3", mostra: "a rota" }, { arquivo: "src/z.ts" }, {}, null, "npm test", { resultado: "solto" }],
    nao_conferido: "não abri a tela",
    pendente: ["o rodapé", 3, ""],
  });
  assert.deepEqual(e.nao_conferido, ["não abri a tela"]);
  assert.deepEqual(e.pendente, ["o rodapé"]);
  assert.equal(e.evidencias.length, 3);
  const conferidas = conferirEvidencias(e, feito({ rodados: [rodou("npm test")], rodadosAntesDaUltimaGravacao: 1, lidos: [{ path: "src/a.ts", de: 1, ate: 9 }] }));
  const t = textoDaEntrega({ agente: "Teste", entrega: e, conferidas, arquivos: [], custoUsd: 0.01, turnos: 2 });
  assert.match(t, /- src\/a\.ts:1-3, lido por ele: a rota/);
  assert.match(t, /Rodados só antes da última gravação, não provam como ficou: `npm test`\./);
  assert.match(t, /Evidências descartadas [^\n]*: src\/z\.ts:\(sem linhas\)\./);
  assert.match(t, /Não conferido:\n- não abri a tela/);
  assert.deepEqual(lerEntrega({}), { estado: "parcial", resumo: "(sem resumo)", evidencias: [], nao_conferido: [], pendente: [], perguntas: [] });
});

// ---------------------------------------------------------------- na delegação

const turno = (blocos: string | FauxContentBlock | FauxContentBlock[], custo = 0): TurnResult => {
  const l = typeof blocos === "string" ? [fauxText(blocos)] : Array.isArray(blocos) ? blocos : [blocos];
  return { message: fauxAssistantMessage(l, { stopReason: l.some((b) => b.type === "toolCall") ? "toolUse" : "stop" }), usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, costUsd: custo } };
};

/** roda um especialista sozinho numa pasta com README; sem `roteiro`, usa o do modo demo */
const rodar = (campos: string, pedido: Record<string, unknown> = {}, roteiro?: (ctx: Context, n: number) => TurnResult) =>
  comPasta(async (dir) => {
    writeFileSync(join(dir, "README.md"), "# Projeto\n");
    const registro = new RegistroConversa(":memory:");
    let n = 0;
    const host: HostConversa = {
      projeto: "p",
      dir: () => dir,
      nomeChefe: () => "Chefe",
      modoPermissao: () => "autonomous",
      nivel: () => "equilibrada",
      conselho: () => false,
      memoria: () => undefined,
      driver: (spec) => ({ model: spec.agente, turn: async (ctx) => (roteiro ? roteiro(ctx, ++n) : turno(spec.roteiro(ctx))) }),
      especialistas: () => [{ ...lido(campos), id: "teste" }],
      skills: () => ({ indice: () => [], carregar: () => "" }),
      mcp: () => [],
      snapshot: async () => undefined,
      diff: async () => undefined,
      comandosDeTeste: () => [],
      registro,
      mensagem: () => {},
      fecharCartao: () => {},
      evento: () => {},
      custo: () => {},
    };
    const { texto: saida } = await new Conversa(host).medirEspecialista({ agente: "teste", tarefa: "faça", pronto_quando: "feito", ...pedido });
    const raiz = registro.arvore("p", 10)[0];
    return { saida, raiz, no: raiz.filhos[0] };
  });

test("delegação: sem teto em dólar, fora_do_escopo chega ao especialista, e o Chefe recebe a saída real", async () => {
  let prompt = "";
  const { saida, no } = await rodar(grava("src/**"), { fora_do_escopo: "o banco de dados" }, (ctx, n) => {
    if (n === 1) prompt = JSON.stringify(ctx.messages);
    const entregar = fauxToolCall("entregar", { estado: "ok", resumo: "gravei", evidencias: [{ comando: "echo real", resultado: "inventado" }], nao_conferido: ["a tela"] });
    // cada turno custa mais que qualquer teto antigo; a primeira entrega cita um comando de antes da gravação
    return turno([fauxToolCall("bash", { command: "echo real" }), fauxToolCall("write_file", { path: "src/a.ts", content: "a" }), entregar, fauxToolCall("bash", { command: "echo real" }), entregar][n - 1] ?? "fim", 60);
  });
  assert.match(prompt, /Fora do escopo: o banco de dados/);
  assert.match(saida, /^Entrega de Teste: ok\./);
  assert.match(saida, /- `echo real` mostrou:\n  \| real\n/);
  assert.doesNotMatch(saida, /inventado|parou no teto/);
  assert.match(saida, /Não conferido:\n- a tela/);
  assert.match(saida, /Custo: US\$ 300\.0000 em 5 turno/);
  assert.ok(no.disparos.some((d) => /entrega recusada: .*1 de antes da última gravação/.test(d)), JSON.stringify(no.disparos));
});

test("delegação: grava_em fora das áreas não chega a rodar, e o motivo volta ao Chefe", async () => {
  let turnos = 0;
  const { saida, raiz } = await rodar(grava("src/**"), { grava_em: ["docs/**"] }, () => (turnos++, turno("oi")));
  assert.match(saida, /^erro: pedido recusado\. Falta: grava_em dentro das áreas de teste, que são src\/\*\* \(fora delas: docs\/\*\*\)/);
  assert.equal(turnos, 0);
  assert.equal(raiz.filhos.length, 0);
});

test("demo sem bash: quem lê cita um trecho que abriu; quem grava entrega parcial e diz que nada rodou", async () => {
  const leitor = await rodar(LE);
  assert.deepEqual(leitor.no.ferramentas.map((f) => f.nome), ["list_dir", "read_file", "entregar"]);
  assert.deepEqual((leitor.no.entrega as { evidencias: unknown }).evidencias, [{ arquivo: "README.md", linhas: "1", mostra: "o começo do arquivo" }]);
  assert.match(leitor.saida, /^Entrega de Teste: ok/);

  const escritor = await rodar(`ferramentas: [read_file, write_file]\nescrita: ["src/**"]`);
  assert.match(escritor.saida, /^Entrega de Teste: parcial/);
  assert.match(escritor.saida, /Nenhum comando rodou, porque não tenho terminal/);
  assert.match(escritor.saida, /Arquivos mudados: src\/demo-teste\.md/);
});
