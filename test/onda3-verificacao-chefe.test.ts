import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { ROOT } from "../src/core/config.js";
import { extrairArquivosTesteDoDiff, provarVermelhoNoSnapshot } from "../src/core/loop/prova-vermelho.js";
import type { ExtraToolCtx } from "../src/core/session.js";
import type { CriterioAceite } from "../src/projects/aceite.js";
import {
  avaliarMedidasTela,
  carregarLinhaBaseVisual,
  compararLinhaBaseVisual,
  salvarLinhaBaseVisual,
  type CaixaElemento,
} from "../src/projects/auditoria-tela.js";
import { ferramentasDoChefe, type AbrirTarefaArgs, type AcionarBancadaArgs } from "../src/projects/chefe-tools.js";
import {
  avaliarFronteiraContexto,
  contarExecucoesAcimaLimiar,
  podeRecomecarNaFronteira,
} from "../src/projects/contexto-fronteira.js";
import {
  montarPacotesPorCriterio,
  validarConformidadeCriterios,
  type RespostaConformidade,
} from "../src/projects/entrega.js";
import type { PerguntaArgs, SuposicaoArgs } from "../src/projects/fases.js";
import type { HandoffRegistro } from "../src/projects/handoff.js";
import {
  aplicarRefutacao,
  deduplicarAchadosPorProva,
  precisaRodadaCorrecao,
  selecionarAchadosParaRefutacao,
  type AchadoParecer,
  type ParecerEstruturado,
} from "../src/projects/parecer.js";
import { TecnicaRegistry } from "../src/tecnicas/registry.js";
import { createSnapshot } from "../src/workbench/git-snapshot.js";

function criarDirTmp(prefixo: string): string {
  return mkdtempSync(join(tmpdir(), `armes-onda3-${prefixo}-`));
}

const TOOL_CTX_FAKE: ExtraToolCtx = {
  agent: "commander",
  permissionMode: "default",
  autorizar: async () => ({ ok: true, humano: false }),
};

// ---------------------------------------------------------------- CONT-16

test("CONT-16: telemetria >60%, fronteiras 59%/65%/86% e bloqueio de recomeço sem handoff", () => {
  const stats = contarExecucoesAcimaLimiar([
    { tokensEntrada: 50_000, janelaModelo: 100_000, custoUsd: 0.1 },
    { tokensEntrada: 60_000, janelaModelo: 100_000, custoUsd: 0.15 },
    { tokensEntrada: 65_000, janelaModelo: 100_000, custoUsd: 0.4 },
    { tokensEntrada: 90_000, janelaModelo: 100_000, custoUsd: 0.85 },
    { tokensEntrada: 40_000, custoUsd: 0.05 }, // sem janela conhecida
  ]);

  assert.equal(stats.totalExecucoes, 5);
  assert.equal(stats.comJanelaConhecida, 4);
  assert.equal(stats.acimaLimiar, 2);
  assert.equal(stats.taxaAcimaLimiar, 0.5);
  assert.equal(stats.custoTotalUsd, 1.55);
  assert.equal(stats.custoCaudaUsd, 1.25);
  assert.equal(stats.maiorRazaoUso, 0.9);

  // Fronteiras: 59% normal, 65% aviso, 86% parar (stopKind: contexto)
  const d59 = avaliarFronteiraContexto(59_000, 100_000);
  assert.equal(d59.acao, "normal");
  assert.equal(d59.stopKind, undefined);
  assert.equal(d59.mensagem, undefined);

  const d65 = avaliarFronteiraContexto(65_000, 100_000);
  assert.equal(d65.acao, "aviso");
  assert.equal(d65.stopKind, undefined);
  assert.match(d65.mensagem ?? "", /item atual/i);
  assert.match(d65.mensagem ?? "", /handoff/i);

  const d86 = avaliarFronteiraContexto(86_000, 100_000);
  assert.equal(d86.acao, "parar");
  assert.equal(d86.stopKind, "contexto");
  assert.ok(d86.razaoUso >= 0.85);

  // Sem handoff, nunca recomeça
  assert.equal(
    podeRecomecarNaFronteira({ stopKind: "contexto", temHandoffValido: false, recomecosJaFeitos: 0 }),
    false,
  );
  // Com handoff válido e abaixo do limite, pode recomeçar
  assert.equal(
    podeRecomecarNaFronteira({ stopKind: "contexto", temHandoffValido: true, recomecosJaFeitos: 0 }),
    true,
  );
  // Acima do limite de recomeços ou outro stopKind: não recomeça
  assert.equal(
    podeRecomecarNaFronteira({ stopKind: "contexto", temHandoffValido: true, recomecosJaFeitos: 1, maxRecomecos: 1 }),
    false,
  );
  assert.equal(
    podeRecomecarNaFronteira({ stopKind: "maxTurns", temHandoffValido: true, recomecosJaFeitos: 0 }),
    false,
  );
});

// ---------------------------------------------------------------- VERI-12

test("VERI-12: linha de base visual acusa botão deslocado em 12px, aceita captura idêntica e devolve inconclusivo sem base", () => {
  const dir = criarDirTmp("veri12");
  try {
    const caixasBase: CaixaElemento[] = [
      { seletor: "header.topo", x: 0, y: 0, largura: 1280, altura: 64 },
      { seletor: "button#salvar", x: 100, y: 200, largura: 140, altura: 40 },
    ];

    // Sem base devolve inconclusivo
    const semBase = compararLinhaBaseVisual(null, caixasBase);
    assert.equal(semBase.status, "inconclusivo");
    assert.deepEqual(semBase.achados, []);
    assert.match(semBase.motivo ?? "", /sem linha de base/i);

    // Salva e recarrega de .armes/visual-baseline/animacoes-ui.json
    const salva = salvarLinhaBaseVisual(dir, "animacoes-ui", caixasBase);
    assert.ok(existsSync(join(dir, ".armes", "visual-baseline", "animacoes-ui.json")));
    assert.equal(salva.hash.length, 64);

    const carregada = carregarLinhaBaseVisual(dir, "animacoes-ui");
    assert.ok(carregada);
    assert.equal(carregada.hash, salva.hash);

    // Mesma captura 2x (inclusive em ordem diferente) -> ok, 0 achados
    const mesmaTela = compararLinhaBaseVisual(carregada, [caixasBase[1], caixasBase[0]]);
    assert.equal(mesmaTela.status, "ok");
    assert.deepEqual(mesmaTela.achados, []);

    // Botão deslocado em 12px na fase de animações (não altera layout) -> falha com seletor, deltaPx, antes e depois
    const deslocada: CaixaElemento[] = [
      { seletor: "header.topo", x: 0, y: 0, largura: 1280, altura: 64 },
      { seletor: "button#salvar", x: 112, y: 200, largura: 140, altura: 40 },
    ];
    const cmpAnimacoes = compararLinhaBaseVisual(carregada, deslocada);
    assert.equal(cmpAnimacoes.status, "falha");
    assert.equal(cmpAnimacoes.achados.length, 1);
    assert.equal(cmpAnimacoes.achados[0].seletor, "button#salvar");
    assert.equal(cmpAnimacoes.achados[0].deltaPx, 12);
    assert.equal(cmpAnimacoes.achados[0].antes.x, 100);
    assert.equal(cmpAnimacoes.achados[0].depois.x, 112);

    // Fase que altera layout não acusa deslocamento
    const cmpLayout = compararLinhaBaseVisual(carregada, deslocada, { faseAlteraLayout: true });
    assert.equal(cmpLayout.status, "ok");
    assert.deepEqual(cmpLayout.achados, []);

    // Garantia de compatibilidade com comportamento existente de VERI-11a
    assert.equal(avaliarMedidasTela(null).veredito, "inconclusive");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- VERI-15

test("VERI-15: pacotes por critério respeitam teto e validarConformidadeCriterios exige P0, proíbe nota geral e aceita nao_verificavel", () => {
  const dir = criarDirTmp("veri15");
  try {
    mkdirSync(join(dir, "src"), { recursive: true });
    mkdirSync(join(dir, "test"), { recursive: true });
    writeFileSync(join(dir, "src", "auth.ts"), `export function criarConta() { return 201; }\n${"// linha\n".repeat(400)}`);
    writeFileSync(join(dir, "src", "export-csv.ts"), `export function exportarCsv() { return "id,nome\\n"; }\n`);
    writeFileSync(join(dir, "src", "unrelated.ts"), `export const ruido = "nao relacionado";\n`);
    writeFileSync(join(dir, "test", "auth.test.ts"), `// teste auth\n`);

    const criterios: CriterioAceite[] = [
      {
        id: "AC-001",
        prioridade: "P0",
        titulo: "Criar conta",
        cenario: "Visitante no cadastro",
        acao: "Envia email e senha",
        esperado: "Retorna HTTP 201 via src/auth.ts",
        naoPode: "Salvar senha em texto puro",
        verificacao: "npx tsx --test test/auth.test.ts",
        executavel: { id: "AC-001", prioridade: "P0", tipo: "test", comando: "npx tsx --test test/auth.test.ts" },
        linha: 10,
      },
      {
        id: "AC-002",
        prioridade: "P0",
        titulo: "Exportar CSV",
        cenario: "Usuário logado",
        acao: "Clica em exportar",
        esperado: "Gera CSV em src/export-csv.ts",
        naoPode: "Vazar dados de outro cliente",
        verificacao: "manual: conferir download",
        executavel: { id: "AC-002", prioridade: "P0", tipo: "manual", motivoManual: "conferir download" },
        linha: 20,
      },
    ];

    const teto = 600;
    const pacotes = montarPacotesPorCriterio(dir, criterios, ["Verificar exportação CSV"], teto);
    assert.equal(pacotes.length, 3);
    for (const p of pacotes) {
      assert.ok(p.conteudo.length <= teto, `pacote ${p.criterioId} excedeu teto (${p.conteudo.length} > ${teto})`);
      assert.ok(!p.arquivos.includes("src/unrelated.ts"), `pacote ${p.criterioId} não deve puxar arquivo não relacionado`);
    }
    assert.equal(pacotes[0].criterioId, "AC-001");
    assert.equal(pacotes[0].truncado, true);
    assert.ok(pacotes[0].arquivos.includes("src/auth.ts") || pacotes[0].arquivos.includes("test/auth.test.ts"));
    assert.equal(pacotes[1].criterioId, "AC-002");
    assert.ok(pacotes[1].arquivos.includes("src/export-csv.ts"));
    assert.equal(pacotes[2].criterioId, "FOCO-01");

    // Válido com P0 cumprido + P0 nao_verificavel
    const okRes = validarConformidadeCriterios(
      [
        { criterioId: "AC-001", status: "cumprido", evidencia: "src/auth.ts:1 retorna 201 e test/auth.test.ts passou" },
        { criterioId: "AC-002", status: "nao_verificavel", evidencia: "requer conferência manual do arquivo baixado no navegador" },
      ],
      criterios,
    );
    assert.equal(okRes.ok, true);
    assert.deepEqual(okRes.p0Faltando, []);
    assert.deepEqual(okRes.cumpridos, ["AC-001"]);
    assert.deepEqual(okRes.naoVerificaveis, ["AC-002"]);
    assert.equal(okRes.precisaCorrecao, false);

    // Falha: falta P0 AC-002
    const faltaP0 = validarConformidadeCriterios(
      [{ criterioId: "AC-001", status: "cumprido", evidencia: "src/auth.ts:1 ok" }],
      criterios,
    );
    assert.equal(faltaP0.ok, false);
    assert.deepEqual(faltaP0.p0Faltando, ["AC-002"]);

    // Falha: evidência vazia
    const semEvidencia = validarConformidadeCriterios(
      [
        { criterioId: "AC-001", status: "cumprido", evidencia: "   " },
        { criterioId: "AC-002", status: "cumprido", evidencia: "src/export-csv.ts:1" },
      ],
      criterios,
    );
    assert.equal(semEvidencia.ok, false);
    assert.ok(semEvidencia.erros.some((e) => /evidência/i.test(e)));

    // Falha: nota geral proibida (tanto campo quanto texto)
    const comNotaCampo = validarConformidadeCriterios(
      [
        { criterioId: "AC-001", status: "cumprido", evidencia: "ok", notaGeral: 9 } as RespostaConformidade,
        { criterioId: "AC-002", status: "cumprido", evidencia: "Nota geral: 8.5/10" },
      ],
      criterios,
    );
    assert.equal(comNotaCampo.ok, false);
    assert.ok(comNotaCampo.erros.filter((e) => /nota geral/i.test(e)).length >= 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- VERI-22

test("VERI-22: deduplicação por prova, importante nunca entra na refutação e grave só cai com ancora válida", () => {
  const achadosComDup: AchadoParecer[] = [
    {
      id: "A-01",
      severidade: "menor",
      categoria: "qualidade",
      onde: "src/api.ts:2",
      falha: "variável hardcoded",
      prova: "  const token = 'abc';  ",
      correcao: "ler de env",
    },
    {
      id: "A-02",
      severidade: "grave",
      categoria: "seguranca",
      onde: "src/api.ts:2",
      falha: "segredo literal",
      prova: "const token = 'abc';",
      correcao: "ler de env",
    },
    {
      id: "A-03",
      severidade: "importante",
      categoria: "spec",
      onde: "src/api.ts:5",
      falha: "status 200 em vez de 201",
      prova: "res.status(200)",
      correcao: "usar 201",
    },
    {
      id: "A-04",
      severidade: "grave",
      categoria: "bug",
      onde: "src/api.ts:6",
      falha: "retorno nulo inesperado",
      prova: "return null;",
      correcao: "lançar erro",
    },
  ];

  const dedup = deduplicarAchadosPorProva(achadosComDup);
  assert.equal(dedup.length, 3);
  assert.equal(dedup[0].id, "A-02", "mantém o achado de maior severidade na duplicata");
  assert.equal(dedup[0].severidade, "grave");

  const parecer: ParecerEstruturado = {
    veredito_spec: "corrigir",
    veredito_qualidade: "corrigir",
    achados: dedup,
    nao_verificavel: [],
  };

  // Somente graves entram na seleção de refutação (NUNCA importante ou menor)
  const paraRefutar = selecionarAchadosParaRefutacao(parecer);
  assert.deepEqual(
    paraRefutar.map((a) => a.id),
    ["A-02", "A-04"],
  );
  assert.ok(paraRefutar.every((a) => a.severidade === "grave"));

  const ctx = {
    arquivosNoPacote: ["src/api.ts"],
    conteudoPorArquivo: {
      "src/api.ts": "import env from './env';\n// exemplo de teste\nconst x = 1;\nconst y = 2;\nres.status(200);\nreturn null;\n",
    },
  };

  const res = aplicarRefutacao(
    parecer,
    [
      // Grave A-02: refutado com arquivo:linha existente -> derrubado!
      { id: "A-02", refutado: true, onde: "src/api.ts:2", evidencia: "é comentário de documentação" },
      // Grave A-04: linha 999 não existe -> NÃO verificável, continua valendo!
      { id: "A-04", refutado: true, onde: "src/api.ts:999", evidencia: "linha inventada" },
      // Importante A-03: mesmo com âncora válida, NUNCA pode ser derrubado!
      { id: "A-03", refutado: true, onde: "src/api.ts:5", evidencia: "tentando derrubar importante" },
      // ID inexistente: NUNCA cria achado novo
      { id: "A-99", refutado: false, onde: "src/api.ts:1", evidencia: "achado inventado" },
    ],
    ctx,
  );

  assert.deepEqual(res.derrubados, ["A-02"]);
  assert.deepEqual(res.mantidos, ["A-03", "A-04"]);
  assert.deepEqual(
    res.parecer.achados.map((a) => a.id),
    ["A-03", "A-04"],
  );

  // Sem contexto: nenhum grave cai (fail-closed)
  const semCtx = aplicarRefutacao(
    parecer,
    [{ id: "A-02", refutado: true, onde: "src/api.ts:2", evidencia: "sem ctx para conferir" }],
    undefined,
  );
  assert.deepEqual(semCtx.derrubados, []);
  assert.equal(semCtx.parecer.achados.length, 3);

  // Quando o único achado grave é derrubado, o parecer não força mais rodada de correção
  const soGrave: ParecerEstruturado = {
    veredito_spec: "corrigir",
    veredito_qualidade: "corrigir",
    achados: [dedup[0]],
    nao_verificavel: [],
  };
  const limpo = aplicarRefutacao(
    soGrave,
    [{ id: "A-02", refutado: true, onde: "src/api.ts:2", evidencia: "âncora confirmada" }],
    ctx,
  );
  assert.deepEqual(limpo.derrubados, ["A-02"]);
  assert.equal(limpo.parecer.achados.length, 0);
  assert.equal(precisaRodadaCorrecao(limpo.parecer), false);
});

// ---------------------------------------------------------------- EXEC-08b

test("EXEC-08b: prova do vermelho no Windows com junção de node_modules preserva original e valida vermelho vs verde", async () => {
  const dir = criarDirTmp("exec08b");
  const nmOrigem = join(dir, "node_modules");
  const pkgSentinelaDir = join(nmOrigem, "pkg-sentinela");
  const arquivoSentinela = join(pkgSentinelaDir, "index.js");
  const conteudoSentinela = "module.exports = { somaSeguro: (a, b) => a + b };\n";

  try {
    mkdirSync(join(dir, "src"), { recursive: true });
    mkdirSync(join(dir, "test"), { recursive: true });
    mkdirSync(pkgSentinelaDir, { recursive: true });
    writeFileSync(join(pkgSentinelaDir, "package.json"), JSON.stringify({ name: "pkg-sentinela", main: "index.js" }), "utf8");
    writeFileSync(arquivoSentinela, conteudoSentinela, "utf8");

    // Estado "antes": implementação bugada (subtrai em vez de somar)
    writeFileSync(
      join(dir, "src", "calc.mjs"),
      `import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { somaSeguro } = require("pkg-sentinela");
export function somar(a, b) {
  return somaSeguro(a, -b); // defeito original
}
`,
      "utf8",
    );
    writeFileSync(
      join(dir, "test", "calc.test.mjs"),
      `import assert from "node:assert/strict";
import { test } from "node:test";
import { somar } from "../src/calc.mjs";
test("placeholder", () => { assert.equal(typeof somar, "function"); });
`,
      "utf8",
    );

    const snap = await createSnapshot(dir, "antes-da-correcao");
    assert.equal(snap.ok, true, "snapshot git precisa funcionar no ambiente de teste");
    const snapId = snap.ok ? snap.id : "";

    // 1) Sem snapshot -> inconclusivo
    const semSnap = await provarVermelhoNoSnapshot({
      dirProjeto: dir,
      diffTexto: "+++ b/test/calc.test.mjs\n+test\n",
      comandoTeste: "node --test test/calc.test.mjs",
    });
    assert.equal(semSnap.status, "inconclusivo");
    assert.match(semSnap.motivo, /sem snapshot anterior/i);

    // 2) Diff sem arquivo de teste -> falha
    const semTeste = await provarVermelhoNoSnapshot({
      dirProjeto: dir,
      snapshotAntes: snapId,
      diffTexto: "+++ b/src/calc.mjs\n+return somaSeguro(a, b);\n",
      comandoTeste: "node --test test/calc.test.mjs",
    });
    assert.equal(semTeste.status, "falha");
    assert.match(semTeste.motivo, /nenhum arquivo de teste/i);
    assert.deepEqual(extrairArquivosTesteDoDiff("+++ b/src/calc.mjs\n+ok\n"), []);

    // Aplica correção no código atual
    writeFileSync(
      join(dir, "src", "calc.mjs"),
      `import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { somaSeguro } = require("pkg-sentinela");
export function somar(a, b) {
  return somaSeguro(a, b);
}
`,
      "utf8",
    );

    const diffTeste = `diff --git a/test/calc.test.mjs b/test/calc.test.mjs
--- a/test/calc.test.mjs
+++ b/test/calc.test.mjs
@@ -1,4 +1,4 @@
+test("somar", () => {});
`;

    // 3) (a) Teste fraco que JÁ PASSAVA no código anterior -> recusado ("falha")
    writeFileSync(
      join(dir, "test", "calc.test.mjs"),
      `import assert from "node:assert/strict";
import { test } from "node:test";
import { somar } from "../src/calc.mjs";
test("já passava antes", () => {
  assert.equal(somar(5, 0), 5);
});
`,
      "utf8",
    );

    let dirTmpUsadoPassou = "";
    let juncaoVerificada = false;
    const resJaPassava = await provarVermelhoNoSnapshot({
      dirProjeto: dir,
      snapshotAntes: snapId,
      diffTexto: diffTeste,
      comandoTeste: "node --test test/calc.test.mjs",
      executarComando: async (_cmd, cwd) => {
        dirTmpUsadoPassou = cwd;
        const nmNoTmp = join(cwd, "node_modules");
        if (existsSync(nmNoTmp)) {
          const stNm = lstatSync(nmNoTmp);
          assert.equal(stNm.isSymbolicLink(), true, "node_modules temporário deve ser junção/symlink");
          juncaoVerificada = true;
        }
        return { exitCode: 0, output: "# pass 1\n" };
      },
    });
    assert.equal(resJaPassava.status, "falha");
    assert.equal(Boolean(resJaPassava.juncaoUsada), juncaoVerificada);
    assert.match(resJaPassava.motivo, /já passava antes/i);
    assert.ok(dirTmpUsadoPassou && !existsSync(dirTmpUsadoPassou), "pasta temporária deve ser removida no finally");
    assert.equal(readFileSync(arquivoSentinela, "utf8"), conteudoSentinela, "sentinela em node_modules intacto");

    // 3b) Mesmo teste fraco rodando o comando REAL (`node --test`) no snapshot restaurado com junção real!
    const resJaPassavaReal = await provarVermelhoNoSnapshot({
      dirProjeto: dir,
      snapshotAntes: snapId,
      diffTexto: diffTeste,
      comandoTeste: "node --test test/calc.test.mjs",
    });
    assert.equal(resJaPassavaReal.status, "falha");
    assert.equal(resJaPassavaReal.exitCode, 0);
    assert.equal(readFileSync(arquivoSentinela, "utf8"), conteudoSentinela, "sentinela intacto após execução real (verde)");

    // 4) (b) Teste de vermelho verdadeiro rodando o comando REAL (`node --test`) no snapshot anterior
    writeFileSync(
      join(dir, "test", "calc.test.mjs"),
      `import assert from "node:assert/strict";
import { test } from "node:test";
import { somar } from "../src/calc.mjs";
test("prova o defeito de soma", () => {
  assert.equal(somar(2, 3), 5);
});
`,
      "utf8",
    );

    const resVermelhoReal = await provarVermelhoNoSnapshot({
      dirProjeto: dir,
      snapshotAntes: snapId,
      diffTexto: diffTeste,
      comandoTeste: "node --test test/calc.test.mjs",
    });
    assert.equal(resVermelhoReal.status, "ok", `esperava vermelho comprovado, veio: ${JSON.stringify(resVermelhoReal)}`);
    assert.notEqual(resVermelhoReal.exitCode, 0);
    assert.match(resVermelhoReal.motivo, /vermelho comprovado/i);

    // 5) Mesmo quando executarComando lança erro, o finally limpa dirTmp sem tocar node_modules original
    let dirTmpErro = "";
    await assert.rejects(
      provarVermelhoNoSnapshot({
        dirProjeto: dir,
        snapshotAntes: snapId,
        diffTexto: diffTeste,
        comandoTeste: "node --test test/calc.test.mjs",
        executarComando: async (_cmd, cwd) => {
          dirTmpErro = cwd;
          throw new Error("falha simulada no executor");
        },
      }),
      /falha simulada/,
    );
    assert.ok(dirTmpErro && !existsSync(dirTmpErro), "dirTmp deve ser limpo mesmo após exceção");

    // 6) (d) Confirmação final: node_modules original + arquivo sentinela 100% intactos
    assert.equal(existsSync(nmOrigem), true);
    assert.equal(existsSync(arquivoSentinela), true);
    assert.equal(readFileSync(arquivoSentinela, "utf8"), conteudoSentinela);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- CHEF-02

test("CHEF-02: ferramentasDoChefe expõe 5 ferramentas tipadas, valida DESC-03 e isola ler_entrega", async () => {
  const acionamentos: AcionarBancadaArgs[] = [];
  const perguntas: PerguntaArgs[] = [];
  const suposicoes: SuposicaoArgs[] = [];
  const tarefas: AbrirTarefaArgs[] = [];
  const entregasLidas: string[] = [];

  const handoffApi: HandoffRegistro = {
    id: "H-0001",
    projeto: "p1",
    bancada: "api",
    fase: "implementacao",
    resumo: "Rotas de pedidos criadas e testadas.",
    entregue: [{ item: "POST /pedidos", evidencia: { tipo: "arquivo", ref: "src/pedidos.ts" } }],
    pendente: [],
    naoFuncionou: [],
    aprendido: ["Usar validação de schema"],
    arquivos: ["src/pedidos.ts"],
    verificacoes: [{ comando: "npm test", resultado: "passou", ultimaLinha: "5 passing" }],
    suposicoes: [],
    artefatos: [],
    custoUsd: 0.12,
    status: "ativo",
    at: 1700000000000,
  };

  const tools = ferramentasDoChefe({
    bancadasValidas: () => ["front-end", "api", "banco"],
    acionarBancada: (a) => {
      acionamentos.push(a);
      return null;
    },
    perguntarUsuario: (p) => {
      perguntas.push(p);
      return null;
    },
    registrarSuposicao: (s) => {
      suposicoes.push(s);
      return null;
    },
    abrirTarefa: (t) => {
      tarefas.push(t);
      return null;
    },
    lerEntrega: (bench) => {
      entregasLidas.push(bench);
      return bench === "api" ? handoffApi : null;
    },
  });

  assert.deepEqual(
    tools.map((t) => t.tool.name),
    ["acionar_bancada", "perguntar_usuario", "registrar_suposicao", "abrir_tarefa", "ler_entrega"],
  );
  const byName = (name: string) => tools.find((t) => t.tool.name === name)!;

  // 1) acionar_bancada
  assert.match(String(await byName("acionar_bancada").run({ bench: "inexistente" }, TOOL_CTX_FAKE)), /^erro:/);
  assert.match(String(await byName("acionar_bancada").run({ bench: "../etc" }, TOOL_CTX_FAKE)), /^erro:/);
  assert.match(
    String(
      await byName("acionar_bancada").run(
        { bench: "front-end", pedido: "Aprovar protótipo", aprovar: true },
        TOOL_CTX_FAKE,
      ),
    ),
    /^ok:/,
  );
  assert.equal(acionamentos.length, 1);
  assert.equal(acionamentos[0].aprovar, true);

  // 2) perguntar_usuario (aplica DESC-03 via validarPergunta)
  assert.match(
    String(
      await byName("perguntar_usuario").run(
        { pergunta: "Qual tema?", opcoes: ["Claro"], recomendada: "Claro" },
        TOOL_CTX_FAKE,
      ),
    ),
    /^erro:.*2 a 4/i,
  );
  assert.match(
    String(
      await byName("perguntar_usuario").run(
        { pergunta: "Qual tema?", opcoes: ["Claro", "Escuro"] },
        TOOL_CTX_FAKE,
      ),
    ),
    /^erro:.*recomendada/i,
  );
  const rPerg = await byName("perguntar_usuario").run(
    { pergunta: "Qual tema inicial?", opcoes: ["Claro", "Escuro"], recomendada: "Escuro", muda: "Tema padrão da interface" },
    TOOL_CTX_FAKE,
  );
  assert.equal(typeof rPerg, "object");
  assert.equal((rPerg as { encerrar?: boolean }).encerrar, true);
  assert.equal(perguntas.length, 1);
  assert.equal(perguntas[0].recomendada, "Escuro");

  // 3) registrar_suposicao
  assert.match(
    String(
      await byName("registrar_suposicao").run(
        { tema: "api", suposicao: "Usar REST", motivo: "Padrão simples", custo_se_errado: "extremo", muda_produto: false },
        TOOL_CTX_FAKE,
      ),
    ),
    /^erro:/,
  );
  assert.match(
    String(
      await byName("registrar_suposicao").run(
        { tema: "api", suposicao: "Usar REST", motivo: "Padrão simples", custo_se_errado: "baixo" },
        TOOL_CTX_FAKE,
      ),
    ),
    /^erro:.*muda_produto/i,
  );
  assert.match(
    String(
      await byName("registrar_suposicao").run(
        { tema: "api", suposicao: "Usar REST JSON", motivo: "Simples", custo_se_errado: "medio", muda_produto: false },
        TOOL_CTX_FAKE,
      ),
    ),
    /^ok:/,
  );
  assert.equal(suposicoes.length, 1);
  assert.equal(suposicoes[0].custoSeErrado, "medio");

  // 4) abrir_tarefa
  assert.match(
    String(
      await byName("abrir_tarefa").run(
        { titulo: "Corrigir README", resumo: "Atualizar comandos", tipo: "invalido" },
        TOOL_CTX_FAKE,
      ),
    ),
    /^erro:/,
  );
  assert.match(
    String(
      await byName("abrir_tarefa").run(
        { titulo: "Corrigir README", resumo: "Atualizar comandos de instalação", tipo: "ajuste" },
        TOOL_CTX_FAKE,
      ),
    ),
    /^ok:/,
  );
  assert.equal(tarefas.length, 1);
  assert.equal(tarefas[0].tipo, "ajuste");

  // 5) ler_entrega: somente leitura de handoff, recusa caminhos arbitrários
  for (const caminhoMalicioso of ["../package.json", "src/projects/chefe.ts", "C:\\Windows\\win.ini", "api/../../x"]) {
    const r = String(await byName("ler_entrega").run({ bench: caminhoMalicioso }, TOOL_CTX_FAKE));
    assert.match(r, /^erro:/, `deve recusar caminho "${caminhoMalicioso}"`);
  }
  assert.equal(entregasLidas.length, 0, "callback lerEntrega não deve ser chamado com caminhos inválidos");

  const entregaTxt = String(await byName("ler_entrega").run({ bench: "api" }, TOOL_CTX_FAKE));
  const entregaObj = JSON.parse(entregaTxt) as Record<string, unknown>;
  assert.equal(entregaObj.id, "H-0001");
  assert.equal(entregaObj.bancada, "api");
  assert.equal(entregaObj.resumo, "Rotas de pedidos criadas e testadas.");

  const semEntrega = String(await byName("ler_entrega").run({ bench: "banco" }, TOOL_CTX_FAKE));
  assert.match(semEntrega, /Sem entrega registrada/i);
});

// ---------------------------------------------------------------- 5 técnicas [MEDIR]

test("Onda 3 [MEDIR]: todas as 5 técnicas carregam no TecnicaRegistry sem issues e com ativa: false", () => {
  const reg = new TecnicaRegistry({
    fontes: [{ dir: resolve(ROOT, "tecnicas"), origem: "embutida" }],
  });

  assert.deepEqual(reg.issues(), [], `issues inesperadas: ${JSON.stringify(reg.issues())}`);

  const idsOnda3 = [
    "recomeco-fronteira",
    "conformidade-final",
    "segunda-leitura-grave",
    "prova-vermelho",
    "chefe-ferramentas",
  ];

  for (const id of idsOnda3) {
    const t = reg.get(id);
    assert.ok(t, `técnica ${id} deve ser carregada`);
    assert.equal(t.origem, "embutida", `${id} deve ter origem embutida`);
    assert.equal(t.ativa, false, `${id} é [MEDIR] e deve começar com ativa: false`);
  }
});
