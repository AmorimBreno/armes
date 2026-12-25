/** O contrato do Extra: ler, trocar de versão, provar por comando e pela tela (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T3.2). Sem modelo. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { policyForMode } from "../src/agent/permissions.js";
import { Workspace } from "../src/agent/tools.js";
import { aplicarUsoReal, ferramentaContrato, itensDoRecibo, lerContrato, rodarProvas } from "../src/conversa/contrato.js";
import { montarRecibo, textoDoRecibo } from "../src/conversa/recibo.js";
import type { AchadoRevisao, Contrato, CtxFerramenta, FeitoPeloAgente, SituacaoItem, TrabalhoSalvo } from "../src/conversa/tipos.js";

const cmd = (comportamento: string, comando = "npm test", id?: string) => ({ ...(id ? { id } : {}), comportamento, prova: { tipo: "comando", comando } });
const tela = (comportamento: string, url?: string) => ({ comportamento, prova: { tipo: "tela", passos: "abrir e olhar", ...(url ? { url } : {}) } });
const manual = (comportamento: string) => ({ comportamento, prova: { tipo: "manual", como: "ligar a placa e ver o LED" } });
const TRES = [cmd("soma"), cmd("subtrai"), cmd("divide")];

function ler(itens: unknown[], anterior?: Contrato, o?: { aPedido?: boolean }): Contrato {
  const c = lerContrato({ itens }, anterior, o);
  assert.ok(!("faltou" in c), JSON.stringify(c));
  return c;
}
const faltou = (args: Record<string, unknown>) => {
  const c = lerContrato(args);
  assert.ok("faltou" in c, "devia recusar");
  return c.faltou.join("; ");
};
/** o mesmo contrato com a situação de um item já dada, como o app deixaria */
const com = (c: Contrato, id: string, situacao: SituacaoItem, detalhe = "x") => ({ ...c, itens: c.itens.map((i) => (i.id === id ? { ...i, situacao, detalhe } : i)) });
const situacoes = (c: Contrato) => c.itens.map((i) => i.situacao);
const doId = (c: Contrato, id: string) => c.itens.find((i) => i.id === id);

// ---------------------------------------------------------------- ler

test("lerContrato: de 3 a 10 itens, com id dado pelo app", () => {
  assert.match(faltou({ itens: TRES.slice(0, 2) }), /de 3 a 10 \(vieram 2\)/);
  assert.match(faltou({ itens: Array.from({ length: 11 }, (_, n) => cmd(`item ${n}`)) }), /vieram 11/);
  for (const itens of [undefined, null, "tudo", {}]) assert.match(faltou({ itens }), /vieram 0/);
  assert.equal(ler(Array.from({ length: 10 }, (_, n) => cmd(`item ${n}`))).itens.length, 10);
  const c = lerContrato({ itens: [{ ...TRES[0], id: "C7" }, ...TRES.slice(1)], fora: ["pagar", 3, ""], equipe: [{ agente: "api", motivo: "rotas" }, { motivo: "ninguém" }, null] });
  assert.ok(!("faltou" in c));
  assert.deepEqual([c.versao, c.itens.map((i) => i.id), c.fora, c.equipe], [1, ["C1", "C2", "C3"], ["pagar"], [{ agente: "api", motivo: "rotas" }]]);
});

test("lerContrato: item sem prova, com prova pela metade ou que nunca falha é recusado, dizendo qual", () => {
  const com3 = (i: unknown) => faltou({ itens: [i, cmd("b"), cmd("c")] });
  assert.match(com3({ comportamento: "a" }), /item 1: prova\.tipo/);
  assert.match(com3({ comportamento: "a", prova: { tipo: "fé" } }), /item 1: prova\.tipo/);
  assert.match(com3({ comportamento: "a", prova: { tipo: "comando", comando: " " } }), /item 1: prova\.comando/);
  assert.match(com3({ comportamento: "a", prova: { tipo: "tela", url: "/x" } }), /item 1: prova\.passos/);
  assert.match(com3({ comportamento: "a", prova: { tipo: "manual" } }), /item 1: prova\.como/);
  assert.match(com3({ prova: { tipo: "comando", comando: "npm test" } }), /item 1: comportamento/);
  assert.match(com3(null), /item 1: comportamento.*item 1: prova\.tipo/);
  assert.match(faltou({ itens: [cmd("a"), cmd("A"), cmd("c")] }), /item 2: repete o item 1/);
  for (const c of ["true", "echo ok", "exit 0", "npm test || true", "npm test; echo fim", "node prova.mjs | tail -5", "node prova.mjs 2>&1 | tee log.txt", "node prova.mjs || printf falhou", "node prova.mjs || { echo falhou; }", "node prova.mjs || true && echo ok", "echo a && echo b", "node prova.mjs &", "npm run prova --if-present"]) assert.match(com3(cmd("a", c)), /passa sempre/, c);
  for (const c of ["npm run dev", "npm start", "npx vitest --watch"]) assert.match(com3(cmd("a", c)), /fica rodando/, c);
  const podem = ["npm test && node confere.js", "test -f dist/index.html", 'grep -q "true" x.json', "node prova.mjs && echo ok", "node prova.mjs | grep -q pronto", "set -o pipefail; node prova.mjs | tail -5", "set -e; node prova.mjs; echo ok", "test $(ls dist | wc -l) -eq 3", "node prova.mjs || { echo falhou; exit 1; }"];
  ler(podem.map((c, n) => cmd(`item ${n}`, c)));
});

test("lerContrato: a situação é do app: o que o modelo manda nela não entra", () => {
  assert.deepEqual(situacoes(ler([{ ...TRES[0], situacao: "conferido por comando", detalhe: "confia" }, ...TRES.slice(1)])), [undefined, undefined, undefined]);
});

// ---------------------------------------------------------------- versões

test("versão nova: item igual mantém a situação; o que mudou volta a ser conferido; o novo ganha outro id", () => {
  const v1 = com(ler(TRES), "C1", "conferido por comando");
  const v2 = ler([cmd("multiplica"), cmd("soma", "npm test", "C1"), cmd("subtrai", "npm run outra", "C2"), cmd("divide")], com(v1, "C2", "conferido por comando"));
  assert.equal(v2.versao, 2);
  assert.deepEqual(v2.itens.map((i) => [i.id, i.comportamento, i.situacao]), [["C4", "multiplica", undefined], ["C1", "soma", "conferido por comando"], ["C2", "subtrai", undefined], ["C3", "divide", undefined]]);
  assert.equal(v1.versao, 1, "a versão antiga não é mexida");
});

test("versão nova: item que some sem ter falhado vai para o que fica de fora, e continua lá na seguinte", () => {
  const v1 = ler([...TRES, cmd("raiz")]);
  const v2 = ler(TRES, v1);
  assert.deepEqual([v2.itens.length, v2.fora], [3, ["Saiu do combinado: raiz"]]);
  assert.deepEqual(ler(TRES, v2).fora, ["Saiu do combinado: raiz"]);
  assert.deepEqual(ler([...TRES, cmd("raiz")], v2).fora, [], "voltou ao contrato");
});

const trabalho = (contrato: Contrato): TrabalhoSalvo => ({
  id: "t1", projeto: "p", versao: 1, mensagens: [], raiz: "", nivel: "extra", soNesta: false, estado: "rodando", etapa: "fazer", contrato,
  contadores: { turnos: 1, delegacoes: 0, correcoes: 0, tempoAtivoMs: 0, custoUsd: 0, cotas: 1 }, revisoes: [], criado: 1, atualizado: 1,
  ctx: { pedido: "", porTarefa: [], devolucoes: [], recusados: [], chamadosComArroba: [], escreveu: true, revisado: true, houveRevisao: true, dominios: [], avisos: [] },
});
const PATCH = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1,2 @@\n+export const x = 1;\n";
const recibo = (c: Contrato, patch = PATCH) => montarRecibo({ trabalho: trabalho(c), agentes: [], patch, testes: [{ comando: "npm test", situacao: "passou", assinatura: [] }] });

test("item removido para esconder a falha continua no contrato e aparece no recibo", () => {
  const v1 = com(ler([...TRES, cmd("raiz")]), "C4", "não concluído", "deu 3");
  const v2 = ler(TRES, v1);
  assert.equal(doId(v2, "C4")?.situacao, "não concluído");
  const r = recibo(v2);
  assert.equal(r.estado, "nao_concluido");
  assert.match(textoDoRecibo(r), /Raiz\. Na versão 2, o Chefe tentou tirar este item depois da falha\. deu 3/);
  assert.equal(doId(ler(TRES, v2), "C4")?.detalhe, doId(v2, "C4")?.detalhe, "tentar de novo não muda nada");
});

test("item que falhou e ganhou prova mais fácil passa, mas o recibo conta; nem assim dá para tirá-lo antes de passar", async () => {
  const v1 = com(ler(TRES), "C3", "não concluído");
  const v2 = ler([TRES[0], TRES[1], cmd("divide", "node facil.js", "C3")], v1);
  assert.equal(doId(v2, "C3")?.situacao, undefined);
  assert.ok(doId(ler([TRES[0], TRES[1], cmd("outro")], v2), "C3"), "trocar e depois tirar não limpa a falha");
  const { contrato } = await rodarProvas(v2, { execAsync: async () => "ok\n[exit 0]" });
  assert.equal(doId(contrato, "C3")?.situacao, "conferido por comando");
  assert.match(textoDoRecibo(recibo(contrato)), /a prova deste item deixou de ser “npm test” depois da falha/);
  assert.equal(doId(ler([TRES[0], TRES[1], cmd("outro")], contrato), "C3"), undefined, "depois de passar, pode sair");
});

test("mudança pedida pelo usuário tira até o que falhou", () => {
  const v2 = ler(TRES, com(ler([...TRES, cmd("raiz")]), "C4", "não concluído"), { aPedido: true });
  assert.deepEqual([doId(v2, "C4"), v2.fora], [undefined, ["Saiu do combinado: raiz"]]);
});

test("contrato cheio com um item preso ainda aceita a versão seguinte", () => {
  const dez = Array.from({ length: 10 }, (_, n) => cmd(`item ${n}`));
  const v2 = ler([...dez.slice(1), cmd("novo")], com(ler(dez), "C1", "não concluído"));
  assert.equal(v2.itens.length, 11);
  assert.equal(ler(v2.itens, v2).itens.length, 11);
});

test("ferramenta contrato: registra, mostra os ids e avisa quando um item some; incompleto não registra", async () => {
  let atual: Contrato | undefined;
  const f = ferramentaContrato({ atual: () => atual, registrar: (c) => (atual = c) });
  assert.equal(f.tool.name, "contrato");
  const chamar = (itens: unknown[]) => f.run({ itens }, {} as CtxFerramenta) as Promise<string>;
  assert.match(await chamar(TRES.slice(1)), /^erro: contrato não registrado\. Falta: itens: de 3 a 10/);
  assert.equal(atual, undefined);
  assert.match(await chamar([...TRES, cmd("raiz")]), /^ok: contrato registrado, versão 1[\s\S]*- C4: raiz/);
  assert.match(await chamar(TRES), /C4 saiu do contrato/);
  atual = com(atual!, "C3", "não concluído");
  assert.match(await chamar([TRES[0], TRES[1], cmd("outro")]), /C3 falhou e não pode sair/);
});

// ---------------------------------------------------------------- provas

/** Finge o terminal: a saída de cada comando, e a lista do que rodou. */
function terminal(saidas: Record<string, string>) {
  const rodou: string[] = [];
  return { rodou, execAsync: async (_: string, a: Record<string, unknown>) => (rodou.push(String(a.command)), saidas[String(a.command)] ?? "ok\n[exit 0]") };
}

test("rodarProvas: passou, falhou, recusado, tempo, comando que não existe e saída que não prova nada", async () => {
  const c = ler([cmd("a", "passa"), cmd("b", "falha"), cmd("c", "npm run x"), cmd("d", "demora"), cmd("e", "sumiu"), cmd("f", "vazio"), tela("g"), manual("h")]);
  const ws = terminal({
    falha: "✖ soma dá 4 (2ms)\n[exit 1]",
    "npm run x": "erro: requer aprovação (comando exige aprovação: npm; negado)",
    demora: "\n[tempo esgotado]\n[exit null]",
    sumiu: "bash: sumiu: command not found\n[exit 127]",
    vazio: "ℹ tests 0\nℹ pass 0\n[exit 0]",
  });
  const recusados = new Set<string>();
  const r = await rodarProvas(c, ws, undefined, { recusados });
  assert.deepEqual(situacoes(r.contrato), ["conferido por comando", "não concluído", "não conferido", "não conferido", "não conferido", "não conferido", undefined, undefined]);
  assert.match(doId(r.contrato, "C3")!.detalhe!, /não foi liberado: npm run x/);
  assert.deepEqual([...recusados], ["npm run x"]);
  assert.deepEqual(r.falhas.map((f) => [f.id, f.comando, f.assinatura]), [["C2", "falha", ["teste: soma dá 4"]]]);
  assert.deepEqual(situacoes(c), Array(8).fill(undefined), "o contrato recebido não muda");
});

test("rodarProvas: o mesmo comando roda uma vez, e nenhuma se os testes acabaram de rodá-lo ou se já foi recusado", async () => {
  const ws = terminal({});
  assert.deepEqual(situacoes((await rodarProvas(ler(TRES), ws)).contrato), Array(3).fill("conferido por comando"));
  assert.deepEqual(ws.rodou, ["npm test"]);
  const c = ler([cmd("a"), cmd("b", "lint"), cmd("c", "negado")]);
  const outro = terminal({});
  const r = await rodarProvas(c, outro, undefined, { jaRodados: [{ comando: "npm test", situacao: "falhou", assinatura: ["teste: x"] }], recusados: new Set(["negado"]) });
  assert.deepEqual([situacoes(r.contrato), outro.rodou], [["não concluído", "conferido por comando", "não conferido"], ["lint"]]);
});

test("rodarProvas: prova que já falhava antes do trabalho não volta ao Chefe", async () => {
  const ws = terminal({ "npm test": "✖ velho (1ms)\n[exit 1]" });
  const antes = (nome: string) => ({ antes: [{ comando: "npm test", situacao: "falhou" as const, assinatura: [`teste: ${nome}`] }] });
  const velho = await rodarProvas(ler(TRES), ws, undefined, antes("velho"));
  assert.deepEqual([velho.falhas.length, situacoes(velho.contrato)[0]], [0, "já falhava antes"]);
  assert.equal((await rodarProvas(ler(TRES), ws, undefined, antes("outro"))).falhas.length, 3);
});

test("rodarProvas: parado no meio, o que faltou fica não conferido e nada mais roda", async () => {
  const ac = new AbortController();
  const rodou: string[] = [];
  const ws = { execAsync: async (_: string, a: Record<string, unknown>) => (rodou.push(String(a.command)), ac.abort(), "[interrompido]\n[exit null]") };
  const r = await rodarProvas(ler([cmd("a", "x"), cmd("b", "y"), cmd("c", "z")]), ws, ac.signal);
  assert.deepEqual([situacoes(r.contrato), rodou, r.falhas], [Array(3).fill("não conferido"), ["x"], []]);
});

test("rodarProvas: num terminal de verdade, com a política do app", async () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-contrato-"));
  try {
    const c = ler([cmd("a", 'node -e "process.exit(0)"'), cmd("b", 'node -e "process.exit(3)"'), cmd("c", "npm publish")]);
    const r = await rodarProvas(c, new Workspace(dir, { policy: policyForMode("autonomous") }));
    assert.deepEqual(situacoes(r.contrato), ["conferido por comando", "não concluído", "não conferido"]);
    assert.deepEqual(r.falhas.map((f) => f.id), ["C2"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- uso real

const DUAS_TELAS = [tela("ver a lista", "http://localhost:3000/pedidos"), tela("abrir a ajuda"), cmd("soma")];
const feito = (...urls: string[]): Pick<FeitoPeloAgente, "capturas"> => ({ capturas: urls.map((url, n) => ({ id: `cap-${n}`, url, tamanho: "desktop" })) });
const achado = (problema: string, gravidade: AchadoRevisao["gravidade"] = "grave"): AchadoRevisao => ({ id: "A1", revisor: "revisor-fluxo", gravidade, confianca: "alta", arquivo: "src/a.ts", problema, como_reproduzir: "clique" });
const relato = (o: Partial<Parameters<typeof aplicarUsoReal>[1]> = {}) => ({ estado: "ok" as const, achados: [], naoConferido: [], ...o });

test("uso real: “vi na tela” sem captura no registro não vale", () => {
  const c = aplicarUsoReal(ler(DUAS_TELAS), relato(), feito());
  assert.deepEqual(situacoes(c), ["não conferido", "não conferido", undefined]);
  assert.match(c.itens[0].detalhe!, /nenhuma imagem/);
});

test("uso real: a captura tem de ser da página do item, em qualquer porta", () => {
  const de = (...urls: string[]) => situacoes(aplicarUsoReal(ler(DUAS_TELAS), relato(), feito(...urls)))[0];
  assert.equal(de("http://127.0.0.1:4173/pedidos/?ordem=1"), "conferido na tela");
  assert.equal(de("http://localhost:1/pedidos/12"), "conferido na tela", "chegou a uma página dentro dela");
  assert.equal(de("http://localhost:1/", "http://localhost:1/pedidos-velhos"), "não conferido");
  assert.equal(de("http://localhost:1/%zz"), "não conferido", "endereço quebrado não derruba");
  const pagina = (url: string, captura: string) => situacoes(aplicarUsoReal(ler([tela("x", url), ...TRES]), relato(), feito(captura)))[0];
  assert.equal(pagina("/pedidos/:id", "http://localhost:1/pedidos/7"), "conferido na tela");
  assert.equal(pagina("/pedidos/{id}", "http://localhost:1/pedidos"), "não conferido");
  assert.equal(pagina("localhost:3000/#/ajuda", "http://localhost:1/#/ajuda"), "conferido na tela");
  assert.equal(pagina("localhost:3000/#/ajuda", "http://localhost:1/"), "não conferido");
});

test("uso real: defeito com o id do item reprova o item, e só ele; o que é menor não reprova", () => {
  const c = ler(DUAS_TELAS);
  const capturas = feito("http://localhost:1/pedidos");
  const r = aplicarUsoReal(c, relato({ achados: [achado("C1: a lista abre vazia"), achado("O rodapé some")] }), capturas);
  assert.deepEqual(situacoes(r), ["não concluído", "conferido na tela", undefined]);
  assert.match(r.itens[0].detalhe!, /a lista abre vazia/);
  assert.deepEqual(situacoes(aplicarUsoReal(c, relato({ achados: [achado("C1: demora um pouco", "menor")] }), capturas))[0], "conferido na tela");
  const dez = aplicarUsoReal(ler(Array.from({ length: 10 }, (_, n) => tela(`t${n}`))), relato({ achados: [achado("C10: quebra")] }), capturas);
  assert.deepEqual([situacoes(dez)[0], situacoes(dez)[9]], ["conferido na tela", "não concluído"], "C10 não é C1");
});

test("uso real: o que ele disse que não olhou, parou no meio ou falhou fica não conferido", () => {
  const c = ler(DUAS_TELAS);
  const capturas = feito("http://localhost:1/pedidos");
  const deixou = aplicarUsoReal(c, relato({ naoConferido: ["C2: não achei o botão"] }), capturas);
  assert.deepEqual([situacoes(deixou)[1], deixou.itens[1].detalhe], ["não conferido", "não achei o botão"]);
  assert.deepEqual(situacoes(aplicarUsoReal(c, relato({ estado: "parcial" }), capturas)), ["conferido na tela", "não conferido", undefined], "só vale o que dá para ligar à captura");
  assert.deepEqual(situacoes(aplicarUsoReal(c, relato({ estado: "falhou", motivo: "o app não abriu" }), capturas)), ["não conferido", "não conferido", undefined]);
});

test("uso real: conferir de novo troca o resultado antigo", () => {
  const quebrado = aplicarUsoReal(ler(DUAS_TELAS), relato({ achados: [achado("C1: vazia")] }), feito("http://localhost:1/pedidos"));
  const certo = aplicarUsoReal(quebrado, relato(), feito("http://localhost:1/pedidos"));
  assert.deepEqual([certo.itens[0].situacao, certo.itens[0].detalhe], ["conferido na tela", undefined]);
});

// ---------------------------------------------------------------- recibo

test("itensDoRecibo: um por item, e o que ninguém conferiu diz por quê", () => {
  const itens = itensDoRecibo(ler([cmd("soma"), tela("ver"), manual("acender o LED")]));
  assert.deepEqual(itens.map((i) => i.situacao), Array(3).fill("não conferido"));
  assert.match(itens[0].detalhe!, /não chegou a rodar/);
  assert.match(itens[1].detalhe!, /Ninguém abriu a tela/);
  assert.match(itens[2].detalhe!, /à mão: ligar a placa e ver o LED/);
});

test("recibo com contrato: item que falhou impede o concluído; não conferido só avisa; nada gravado é dito", () => {
  const c = ler(TRES);
  assert.equal(recibo(com(c, "C1", "não concluído")).estado, "nao_concluido");
  assert.equal(recibo(c).estado, "concluido");
  assert.match(textoDoRecibo(recibo(c)), /Pronto, com partes sem conferir/);
  assert.match(textoDoRecibo(recibo(c, "")), /Nenhum arquivo mudou[\s\S]*Soma/);
});
