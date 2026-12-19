import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { ROOT } from "../src/core/config.js";
import {
  analisarEscopoDiff,
  analisarSimplicidadeDiff,
  verificarArquivosForaDoEscopo,
} from "../src/core/loop/escopo.js";
import type { ExtraToolCtx } from "../src/core/session.js";
import { ferramentaMapa, RESUMO_MAPA_MAX_CHARS, resumoMapaProjeto } from "../src/mapa/ferramenta.js";
import { criarMapaCodigo, deveIgnorarCaminho, ehArquivoSensivel } from "../src/mapa/index.js";
import { verificarMapaNoDiff } from "../src/mapa/verificacoes.js";
import { TecnicaRegistry } from "../src/tecnicas/registry.js";

function criarProjetoTemp(arquivos: Record<string, string>, prefixo = "armes-mapa-"): { dir: string; limpar: () => void } {
  const dir = mkdtempSync(join(tmpdir(), prefixo));
  for (const [rel, conteudo] of Object.entries(arquivos)) {
    const abs = join(dir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, conteudo, "utf8");
  }
  return {
    dir,
    limpar: () => rmSync(dir, { recursive: true, force: true }),
  };
}

const CTX_FAKE: ExtraToolCtx = {
  agent: "implementador",
  permissionMode: "default",
  autorizar: async () => ({ ok: true, humano: false }),
};

// ================================================================ CONT-17

test("CONT-17: 20 consultas reais conferidas contra o repositório do Armes (def, quemUsa, esboco, afetados)", () => {
  const mapa = criarMapaCodigo(ROOT);

  // --- def (6 consultas reais) ---
  // 1) Símbolo ambíguo real do Armes (`Session` em src/agent/session.ts e src/core/session.ts)
  const q1 = mapa.def("Session");
  assert.ok(q1.some((d) => d.arquivo === "src/agent/session.ts" && d.tipo === "class"), "Q1a: Session em src/agent/session.ts");
  assert.ok(q1.some((d) => d.arquivo === "src/core/session.ts" && d.tipo === "class"), "Q1b: Session em src/core/session.ts");

  // 2) matchWritePath
  const q2 = mapa.def("matchWritePath");
  assert.ok(q2.some((d) => d.arquivo === "src/agent/permissions.ts" && d.tipo === "function"), "Q2: matchWritePath");

  // 3) parseDiffUnificado
  const q3 = mapa.def("parseDiffUnificado");
  assert.ok(q3.some((d) => d.arquivo === "src/core/loop/escopo.ts" && d.tipo === "function"), "Q3: parseDiffUnificado");

  // 4) TecnicaRegistry
  const q4 = mapa.def("TecnicaRegistry");
  assert.ok(q4.some((d) => d.arquivo === "src/tecnicas/registry.ts" && d.tipo === "class"), "Q4: TecnicaRegistry");

  // 5) loadBancada
  const q5 = mapa.def("loadBancada");
  assert.ok(q5.some((d) => d.arquivo === "src/workbench/bancada.ts" && d.tipo === "function"), "Q5: loadBancada");

  // 6) verificarArquivosForaDoEscopo
  const q6 = mapa.def("verificarArquivosForaDoEscopo");
  assert.ok(q6.some((d) => d.arquivo === "src/core/loop/escopo.ts" && d.tipo === "function"), "Q6: verificarArquivosForaDoEscopo");

  // --- quemUsa (6 consultas reais) ---
  // 7) matchWritePath (AST + texto)
  const q7 = mapa.quemUsa("matchWritePath", "src/agent/permissions.ts");
  assert.ok(q7.some((r) => !r.somenteTexto && r.arquivo === "src/mapa/verificacoes.ts"), "Q7a: AST em verificacoes.ts");
  assert.ok(q7.some((r) => !r.somenteTexto && r.arquivo === "test/write-paths.test.ts"), "Q7b: AST em write-paths.test.ts");
  assert.ok(q7.some((r) => r.somenteTexto && r.arquivo === "test/write-paths.test.ts"), "Q7c: match textual em descrição do teste");

  // 8) parseDiffUnificado
  const q8 = mapa.quemUsa("parseDiffUnificado", "src/core/loop/escopo.ts");
  assert.ok(q8.some((r) => !r.somenteTexto && r.arquivo === "src/core/loop/slop.ts"), "Q8a: slop.ts");
  assert.ok(q8.some((r) => !r.somenteTexto && r.arquivo === "src/core/loop/integridade.ts"), "Q8b: integridade.ts");
  assert.ok(q8.some((r) => !r.somenteTexto && r.arquivo === "src/projects/manager.ts"), "Q8c: manager.ts");

  // 9) verificarArquivosForaDoEscopo
  const q9 = mapa.quemUsa("verificarArquivosForaDoEscopo", "src/core/loop/escopo.ts");
  assert.ok(q9.some((r) => !r.somenteTexto && r.arquivo === "src/projects/manager.ts"), "Q9: manager.ts usa verificarArquivosForaDoEscopo");

  // 10) TecnicaRegistry
  const q10 = mapa.quemUsa("TecnicaRegistry", "src/tecnicas/registry.ts");
  assert.ok(q10.some((r) => !r.somenteTexto && r.arquivo === "src/ajustes/index.ts"), "Q10a: ajustes/index.ts");
  assert.ok(q10.some((r) => !r.somenteTexto && r.arquivo === "test/config-registro.test.ts"), "Q10b: config-registro.test.ts");

  // 11) loadBancadas
  const q11 = mapa.quemUsa("loadBancadas", "src/workbench/bancada.ts");
  assert.ok(q11.some((r) => !r.somenteTexto && r.arquivo === "src/workbench/biblioteca.ts"), "Q11: biblioteca.ts usa loadBancadas");

  // 12) ferramentaMapa — inclui referência textual no manifesto YAML `tecnicas/mapa-codigo/tecnica.yaml`
  const q12 = mapa.quemUsa("ferramentaMapa", "src/mapa/ferramenta.ts");
  assert.ok(
    q12.some((r) => r.somenteTexto && r.arquivo === "tecnicas/mapa-codigo/tecnica.yaml"),
    "Q12: referência textual em tecnicas/mapa-codigo/tecnica.yaml",
  );

  // --- esboco (4 consultas reais) ---
  // 13) esboco de src/core/loop/escopo.ts
  const q13 = mapa.esboco("src/core/loop/escopo.ts");
  assert.ok(q13.some((i) => i.nome === "parseDiffUnificado" && /^src\/core\/loop\/escopo\.ts:\d+ /.test(i.terso)), "Q13a: parseDiffUnificado");
  assert.ok(q13.some((i) => i.nome === "analisarEscopoDiff"), "Q13b: analisarEscopoDiff");
  assert.ok(q13.some((i) => i.nome === "verificarArquivosForaDoEscopo"), "Q13c: verificarArquivosForaDoEscopo");
  assert.ok(q13.some((i) => i.nome === "analisarSimplicidadeDiff"), "Q13d: analisarSimplicidadeDiff");

  // 14) esboco de src/workbench/bancada.ts
  const q14 = mapa.esboco("src/workbench/bancada.ts");
  assert.ok(q14.some((i) => i.nome === "BancadaDef" && i.tipo === "interface"), "Q14a: BancadaDef");
  assert.ok(q14.some((i) => i.nome === "loadBancada" && i.tipo === "function"), "Q14b: loadBancada");

  // 15) esboco de src/mapa/index.ts
  const q15 = mapa.esboco("src/mapa/index.ts");
  assert.ok(q15.some((i) => i.nome === "MapaCodigo" && i.tipo === "class"), "Q15a: MapaCodigo");
  assert.ok(q15.some((i) => i.nome === "criarMapaCodigo" && i.tipo === "function"), "Q15b: criarMapaCodigo");

  // 16) esboco de pasta `src/mapa`
  const q16 = mapa.esboco("src/mapa");
  assert.ok(q16.some((i) => i.arquivo === "src/mapa/index.ts"), "Q16a: index.ts");
  assert.ok(q16.some((i) => i.arquivo === "src/mapa/ferramenta.ts"), "Q16b: ferramenta.ts");
  assert.ok(q16.some((i) => i.arquivo === "src/mapa/verificacoes.ts"), "Q16c: verificacoes.ts");

  // --- afetados (4 consultas reais) ---
  // 17) afetados de src/core/loop/escopo.ts (1 nível)
  const q17 = mapa.afetados(["src/core/loop/escopo.ts"], 1);
  assert.ok(q17.arquivos.includes("src/core/loop/slop.ts"), "Q17a: slop.ts");
  assert.ok(q17.arquivos.includes("src/core/loop/integridade.ts"), "Q17b: integridade.ts");
  assert.ok(q17.arquivos.includes("src/mapa/verificacoes.ts"), "Q17c: verificacoes.ts");
  assert.ok(q17.arquivos.includes("src/projects/manager.ts"), "Q17d: manager.ts");

  // 18) afetados de src/agent/permissions.ts (1 nível)
  const q18 = mapa.afetados(["src/agent/permissions.ts"], 1);
  assert.ok(q18.arquivos.includes("src/core/session.ts"), "Q18a: session.ts");
  assert.ok(q18.arquivos.includes("src/mapa/verificacoes.ts"), "Q18b: verificacoes.ts");

  // 19) afetados de src/tecnicas/registry.ts (2 níveis)
  const q19 = mapa.afetados(["src/tecnicas/registry.ts"], 2);
  assert.ok(q19.itens.some((i) => i.arquivo === "src/ajustes/index.ts" && i.profundidade === 1), "Q19a: nível 1 ajustes/index.ts");
  assert.ok(q19.itens.some((i) => i.arquivo === "src/projects/manager.ts" && i.profundidade <= 2), "Q19b: nível <= 2 manager.ts");

  // 20) afetados por nome de símbolo (`parseDiffUnificado`)
  const q20 = mapa.afetados(["parseDiffUnificado"], 1);
  assert.deepEqual(q20.sementes, ["src/core/loop/escopo.ts"], "Q20a: semente resolvida pelo símbolo");
  assert.ok(q20.arquivos.includes("src/core/loop/slop.ts"), "Q20b: dependente slop.ts");
});

test("CONT-17: ignora diretórios gerados, arquivos sensíveis e não cria aresta em empate ambíguo", () => {
  assert.equal(ehArquivoSensivel(".env"), true);
  assert.equal(ehArquivoSensivel(".env.production"), true);
  assert.equal(ehArquivoSensivel("certs/server.pem"), true);
  assert.equal(ehArquivoSensivel("certs/tls.key"), true);
  assert.equal(ehArquivoSensivel("config/app-secret.ts"), true);
  assert.equal(ehArquivoSensivel("config/db-credentials.json"), true);
  assert.equal(deveIgnorarCaminho("node_modules/pkg/index.js"), true);
  assert.equal(deveIgnorarCaminho("dist/index.js"), true);
  assert.equal(deveIgnorarCaminho(".armes/cache.ts"), true);
  assert.equal(deveIgnorarCaminho("src/ok.ts"), false);

  const fx = criarProjetoTemp({
    "src/app.ts": 'import { x } from "./util";\nexport function iniciar() { return x; }\n',
    // Empate proposital: `util.ts` E `util/index.ts` para o mesmo import `./util`
    "src/util.ts": "export const x = 1;\n",
    "src/util/index.ts": "export const x = 2;\n",
    "node_modules/lib/index.js": "export function vazarNodeModules() { return 1; }\n",
    "dist/app.js": "export function vazarDist() { return 1; }\n",
    ".armes/interno.ts": "export function vazarArmes() { return 1; }\n",
    ".env": "SEGREDO_SUPER=iniciar\n",
    ".env.local": "TOKEN_SECRETO=iniciar\n",
    "chave.pem": "-----BEGIN PRIVATE KEY-----\niniciar\n",
    "priv.key": "iniciar\n",
    "src/my-secret.ts": "export function segredoNaoIndexado() { return iniciar(); }\n",
    "config/credentials.json": '{"cmd": "iniciar"}\n',
  });

  try {
    const mapa = criarMapaCodigo(fx.dir);
    const cod = mapa.arquivosCodigo();
    const txt = mapa.arquivosTexto();

    assert.deepEqual(cod, ["src/app.ts", "src/util.ts", "src/util/index.ts"]);
    assert.ok(!txt.some((f) => f.includes("node_modules") || f.includes("dist/") || f.includes(".armes")));
    assert.ok(!txt.some((f) => f.includes(".env") || f.endsWith(".pem") || f.endsWith(".key") || f.includes("secret") || f.includes("credentials")));

    assert.deepEqual(mapa.def("vazarNodeModules"), []);
    assert.deepEqual(mapa.def("vazarDist"), []);
    assert.deepEqual(mapa.def("vazarArmes"), []);
    assert.deepEqual(mapa.def("segredoNaoIndexado"), []);
    assert.deepEqual(mapa.quemUsa("iniciar"), [], "nunca lê .env, .pem, .key, *secret* ou *credentials*");

    // Regra "preferir não ligar a ligar errado": empate em `./util` fica sem aresta
    const grafo = mapa.grafoImports();
    const arestaUtil = grafo.arestas.find((a) => a.origem === "src/app.ts" && a.especificador === "./util");
    assert.ok(arestaUtil, "aresta registrada");
    assert.equal(arestaUtil!.ambiguo, true);
    assert.equal(arestaUtil!.destino, undefined);
    assert.deepEqual(grafo.porOrigem.get("src/app.ts"), []);
  } finally {
    fx.limpar();
  }
});

// ================================================================ CONT-18

test("CONT-18: ferramenta mapa devolve todas as candidatas em nome ambíguo, 'desconhecido' sem resultado e match só textual", async () => {
  const fx = criarProjetoTemp({
    "src/a.ts": "export function duplicado(v: number) { return v + 1; }\n",
    "src/b.ts": "export function duplicado(v: string) { return v.trim(); }\n",
    "src/uso.ts": 'import { duplicado } from "./a.js";\nexport const r = duplicado(2);\n',
    "config/rotas.yaml": "rota: /api/duplicado\nhandler: duplicado\n",
  });

  try {
    const tool = ferramentaMapa(fx.dir);
    assert.equal(tool.tool.name, "mapa");

    // Nome ambíguo -> devolve TODAS as candidatas no formato `arquivo:linha rótulo`
    const resDef = String(await tool.run({ acao: "def", alvo: "duplicado" }, CTX_FAKE));
    assert.match(resDef, /src\/a\.ts:1 export function duplicado/);
    assert.match(resDef, /src\/b\.ts:1 export function duplicado/);

    // quem_usa inclui AST e match só textual (`[texto]`)
    const resUsos = String(await tool.run({ acao: "quem_usa", alvo: "duplicado" }, CTX_FAKE));
    assert.match(resUsos, /src\/uso\.ts:1 /);
    assert.match(resUsos, /src\/uso\.ts:2 /);
    assert.match(resUsos, /config\/rotas\.yaml:\d+ \[texto\] /);

    // Ausência de resultado SEMPRE retorna "desconhecido" (NUNCA "nenhum uso")
    for (const args of [
      { acao: "def", alvo: "SimboloInexistenteXYZ" },
      { acao: "quem_usa", alvo: "SimboloInexistenteXYZ" },
      { acao: "esboco", arquivo: "src/nao-existe.ts" },
      { acao: "afetados", alvo: "src/uso.ts" },
    ]) {
      const out = String(await tool.run(args, CTX_FAKE));
      assert.equal(out, "desconhecido", `esperado 'desconhecido' para ${JSON.stringify(args)}`);
      assert.doesNotMatch(out, /nenhum uso/i);
    }
  } finally {
    fx.limpar();
  }
});

test("CONT-18: resumoMapaProjeto respeita <= 1500 chars e técnicas mapa-codigo/mapa-resumo carregam com ativa: false", () => {
  const resumoArmes = resumoMapaProjeto(ROOT);
  assert.ok(resumoArmes.startsWith("<mapa_projeto>\n"));
  assert.ok(resumoArmes.endsWith("\n</mapa_projeto>"));
  assert.ok(resumoArmes.length <= RESUMO_MAPA_MAX_CHARS, `tamanho ${resumoArmes.length} excedeu ${RESUMO_MAPA_MAX_CHARS}`);
  assert.match(resumoArmes, /entradas:/);
  assert.match(resumoArmes, /modulos:/);

  const resumoCurto = resumoMapaProjeto(ROOT, 300);
  assert.ok(resumoCurto.length <= 300, `tamanho ${resumoCurto.length} excedeu 300`);
  assert.ok(resumoCurto.startsWith("<mapa_projeto>"));
  assert.ok(resumoCurto.endsWith("</mapa_projeto>"));

  // Ambas as técnicas [MEDIR] carregam no TecnicaRegistry com zero issues e ativa: false
  const reg = new TecnicaRegistry({
    fontes: [{ dir: resolve(ROOT, "tecnicas"), origem: "embutida" }],
  });
  assert.deepEqual(reg.issues(), []);

  const mapaCodigo = reg.get("mapa-codigo");
  assert.ok(mapaCodigo, "técnica mapa-codigo registrada");
  assert.equal(mapaCodigo!.ativa, false);
  assert.equal(mapaCodigo!.origem, "embutida");

  const mapaResumo = reg.get("mapa-resumo");
  assert.ok(mapaResumo, "técnica mapa-resumo registrada");
  assert.equal(mapaResumo!.ativa, false);
  assert.equal(mapaResumo!.origem, "embutida");
});

// ================================================================ CONT-19

test("CONT-19: detecta import quebrado, nome não exportado, ciclo novo, export removido usado e escalada entre bancadas", () => {
  const fx = criarProjetoTemp({
    "src/core/sub.ts": "export function reexportada() { return 42; }\n",
    "src/core/barrel.ts": 'export * from "./sub.js";\nexport function mantida() { return 1; }\n',
    "src/core/quebrado.ts": [
      'import { nada } from "./nao-existe.js";',
      'import { reexportada, fantasma } from "./barrel.js";',
      "export const v = [nada, reexportada(), fantasma];",
    ].join("\n"),
    // Ciclo runtime: ciclo-a -> ciclo-b -> ciclo-a
    "src/core/ciclo-a.ts": 'import { b } from "./ciclo-b.js";\nexport const a = () => b();\n',
    "src/core/ciclo-b.ts": 'import { a } from "./ciclo-a.js";\nexport const b = () => a();\n',
    // Ciclo somente tipo (NÃO deve acusar ciclo_novo)
    "src/core/tipo-a.ts": 'import type { TipoB } from "./tipo-b.js";\nexport interface TipoA { b?: TipoB; }\n',
    "src/core/tipo-b.ts": 'import type { TipoA } from "./tipo-a.js";\nexport interface TipoB { a?: TipoA; }\n',
    // Export removido (`calcularAntigo`) em `src/core/calc.ts`, ainda usado em `src/api/rota.ts` e `src/ui/Tela.tsx` (2 níveis!)
    "src/core/calc.ts": "export function calcularNovo(n: number) { return n * 2; }\n",
    "src/api/rota.ts": 'import { calcularAntigo, calcularNovo } from "../core/calc.js";\nexport function handler() { return calcularAntigo(1) + calcularNovo(2); }\n',
    "src/ui/Tela.tsx": 'import { handler } from "../api/rota.js";\nexport function Tela() { return handler(); }\n',
  });

  try {
    const diffTexto = [
      "diff --git a/src/core/calc.ts b/src/core/calc.ts",
      "--- a/src/core/calc.ts",
      "+++ b/src/core/calc.ts",
      "@@ -1,2 +1 @@",
      "-export function calcularAntigo(n: number) { return n + 1; }",
      "-export function calcularNovo(n: number) { return n * 2; }",
      "+export function calcularNovo(n: number) { return n * 2; }",
    ].join("\n");

    const rel = verificarMapaNoDiff({
      dirProjeto: fx.dir,
      arquivosAlterados: ["src/core/quebrado.ts", "src/core/ciclo-a.ts", "src/core/tipo-a.ts", "src/core/calc.ts"],
      diffTexto,
      bancadaAtual: "core",
      gravarEmAtual: ["src/core/**"],
      bancadas: [
        { id: "core", gravarEm: ["src/core/**"] },
        { id: "api", gravarEm: ["src/api/**"] },
        { id: "front-end", gravarEm: ["src/ui/**"] },
      ],
    });

    assert.equal(rel.ok, false);
    assert.equal(rel.bloqueante, false, "CONT-19 padrão é aviso direto (não bloqueante)");

    // 1) import_nao_resolvido
    const impQuebrado = rel.achados.find((a) => a.tipo === "import_nao_resolvido");
    assert.ok(impQuebrado, "detectou import quebrado");
    assert.equal(impQuebrado!.arquivo, "src/core/quebrado.ts");
    assert.equal(impQuebrado!.linha, 1);
    assert.equal(impQuebrado!.alvo, "./nao-existe.js");

    // 2) export_ausente_no_alvo (pega `fantasma`, mas NÃO acusa `reexportada` vinda de `export *`)
    const ausentes = rel.achados.filter((a) => a.tipo === "export_ausente_no_alvo");
    assert.equal(ausentes.length, 1);
    assert.equal(ausentes[0].simbolo, "fantasma");
    assert.equal(ausentes[0].arquivo, "src/core/quebrado.ts");
    assert.equal(ausentes[0].linha, 2);

    // 3) ciclo_novo (pega ciclo-a <-> ciclo-b, mas NÃO pega tipo-a <-> tipo-b)
    const ciclos = rel.achados.filter((a) => a.tipo === "ciclo_novo");
    assert.equal(ciclos.length, 1);
    assert.ok(ciclos[0].arquivosRelacionados?.includes("src/core/ciclo-a.ts"));
    assert.ok(ciclos[0].arquivosRelacionados?.includes("src/core/ciclo-b.ts"));

    // 4) export_removido_usado (pega `calcularAntigo` com arquivo:linha do consumidor, NÃO pega `calcularNovo`)
    const removidos = rel.achados.filter((a) => a.tipo === "export_removido_usado");
    assert.equal(removidos.length, 1);
    assert.equal(removidos[0].simbolo, "calcularAntigo");
    assert.equal(removidos[0].arquivo, "src/api/rota.ts");
    assert.equal(removidos[0].linha, 1);
    assert.match(removidos[0].detalhe, /src\/api\/rota\.ts:1/);

    // 5) afetados_outra_bancada: 1 nível (`api`) E 2 níveis (`front-end`) marcados como desatualizados
    assert.deepEqual(rel.bancadasDesatualizadas, ["api", "front-end"]);
    const escApi = rel.achados.find((a) => a.tipo === "afetados_outra_bancada" && a.bancadaAfetada === "api");
    const escFront = rel.achados.find((a) => a.tipo === "afetados_outra_bancada" && a.bancadaAfetada === "front-end");
    assert.ok(escApi?.arquivosRelacionados?.includes("src/api/rota.ts"));
    assert.ok(escFront?.arquivosRelacionados?.includes("src/ui/Tela.tsx"));
  } finally {
    fx.limpar();
  }
});

test("CONT-19: roda em arquivos reais compiláveis do Armes com 0 falsos avisos de import", () => {
  const arquivosReais = [
    "src/core/session.ts",
    "src/core/loop/escopo.ts",
    "src/core/loop/slop.ts",
    "src/core/loop/integridade.ts",
    "src/agent/permissions.ts",
    "src/workbench/bancada.ts",
    "src/tecnicas/registry.ts",
    "src/mapa/index.ts",
    "src/mapa/ferramenta.ts",
    "src/mapa/verificacoes.ts",
    "electron/main.ts",
    "ui/src/main.tsx",
  ];
  const rel = verificarMapaNoDiff({
    dirProjeto: ROOT,
    arquivosAlterados: arquivosReais,
  });
  assert.deepEqual(
    rel.achados,
    [],
    `esperado 0 falsos avisos em arquivos reais do Armes, mas retornou: ${JSON.stringify(rel.achados)}`,
  );
  assert.equal(rel.ok, true);
});

// ================================================================ VERI-18

test("VERI-18: aponta export novo sem uso e repasse único como 'extra' não bloqueante; poupa match textual e validação de fronteira", () => {
  const fx = criarProjetoTemp({
    "src/servico.ts": [
      "function salvarNoBanco(id: string) { return { ok: true, id }; }",
      "function assertNonEmpty(s: string) { if (!s) throw new Error('vazio'); return s; }",
      // 1) Export novo sem nenhum uso AST nem textual -> DEVE apontar `export_sem_uso`
      "export function funcaoOrfaNova() { return 123; }",
      // 2) Export novo usado apenas por texto em rota/YAML -> NÃO deve apontar
      "export function comandoViaTexto() { return 'ok'; }",
      // 3) Validação de fronteira inline + helper validate* + wrapper assert* de 1 linha usado 1x -> NUNCA apontar
      "function validateId(id: string) { if (!id.trim()) throw new Error('id inválido'); }",
      "const assertEntrada = (id: string) => assertNonEmpty(id);",
      // 4) Função nova de repasse trivial de 1 linha usada 1 única vez -> DEVE apontar `repasse_unico`
      "function repasseUnico(id: string) { return salvarNoBanco(id); }",
      // 5) Função nova de repasse usada 2 vezes -> NÃO deve apontar `repasse_unico`
      "const repasseDuplo = (id: string) => salvarNoBanco(id);",
      "export function criarRegistro(id: string) {",
      "  if (!id) throw new Error('id obrigatório');",
      "  validateId(id);",
      "  assertEntrada(id);",
      "  repasseDuplo(id);",
      "  repasseDuplo(id);",
      "  return repasseUnico(id);",
      "}",
    ].join("\n"),
    "src/consumidor.ts": 'import { criarRegistro } from "./servico.js";\nexport const res = criarRegistro("abc");\n',
    "config/comandos.yaml": "comandos:\n  - nome: comandoViaTexto\n    rota: /cmd/comandoViaTexto\n",
  });

  try {
    const diffTexto = [
      "diff --git a/src/servico.ts b/src/servico.ts",
      "--- a/src/servico.ts",
      "+++ b/src/servico.ts",
      "@@ -1,2 +1,16 @@",
      " function salvarNoBanco(id: string) { return { ok: true, id }; }",
      " function assertNonEmpty(s: string) { if (!s) throw new Error('vazio'); return s; }",
      "+export function funcaoOrfaNova() { return 123; }",
      "+export function comandoViaTexto() { return 'ok'; }",
      "+function validateId(id: string) { if (!id.trim()) throw new Error('id inválido'); }",
      "+const assertEntrada = (id: string) => assertNonEmpty(id);",
      "+function repasseUnico(id: string) { return salvarNoBanco(id); }",
      "+const repasseDuplo = (id: string) => salvarNoBanco(id);",
      "+export function criarRegistro(id: string) {",
      "+  if (!id) throw new Error('id obrigatório');",
      "+  validateId(id);",
      "+  assertEntrada(id);",
      "+  repasseDuplo(id);",
      "+  repasseDuplo(id);",
      "+  return repasseUnico(id);",
      "+}",
    ].join("\n");

    const res = analisarSimplicidadeDiff({
      dirProjeto: fx.dir,
      diffTexto,
    });

    // Simplicidade NUNCA reprova sozinha
    assert.equal(res.ok, true);
    assert.equal(res.bloqueante, false);
    assert.ok(res.achados.every((a) => a.categoria === "extra" && a.bloqueante === false));

    // Export novo sem uso é apontado
    const orfa = res.achados.find((a) => a.tipo === "export_sem_uso" && a.simbolo === "funcaoOrfaNova");
    assert.ok(orfa, "deve apontar export novo sem uso (funcaoOrfaNova)");
    assert.equal(orfa!.arquivo, "src/servico.ts");
    assert.equal(orfa!.linha, 3);

    // Export usado só por texto (YAML/rota) NÃO é apontado
    assert.equal(
      res.achados.some((a) => a.simbolo === "comandoViaTexto"),
      false,
      "export referenciado apenas por texto em YAML/rota não pode ser apontado",
    );

    // Export usado por AST (`criarRegistro`) NÃO é apontado
    assert.equal(
      res.achados.some((a) => a.simbolo === "criarRegistro"),
      false,
      "export usado em src/consumidor.ts não pode ser apontado",
    );

    // Validações de fronteira NUNCA são apontadas
    assert.equal(res.achados.some((a) => a.simbolo === "validateId"), false, "validate* nunca é apontado");
    assert.equal(res.achados.some((a) => a.simbolo === "assertEntrada"), false, "assert* nunca é apontado");

    // Função de repasse único É apontada como `extra` não bloqueante
    const repasse = res.achados.find((a) => a.tipo === "repasse_unico" && a.simbolo === "repasseUnico");
    assert.ok(repasse, "deve apontar função nova de repasse único");
    assert.equal(repasse!.categoria, "extra");
    assert.equal(repasse!.bloqueante, false);

    // Função de repasse usada 2 vezes NÃO é apontada
    assert.equal(
      res.achados.some((a) => a.simbolo === "repasseDuplo"),
      false,
      "função usada 2 vezes não é repasse único",
    );
  } finally {
    fx.limpar();
  }
});

test("VERI-09b preservado: verificarArquivosForaDoEscopo e analisarEscopoDiff seguem intactos", () => {
  const esc = verificarArquivosForaDoEscopo(
    ["src/a.ts", "package-lock.json", "src/extra.ts"],
    ["src/a.ts"],
  );
  assert.equal(esc.ok, false);
  assert.deepEqual(esc.extras, ["src/extra.ts"]);

  const diff = [
    "diff --git a/src/a.ts b/src/a.ts",
    "--- a/src/a.ts",
    "+++ b/src/a.ts",
    "@@ -1 +1 @@",
    "-const a=1;",
    "+const a = 1;",
  ].join("\n");
  const r = analisarEscopoDiff(diff);
  assert.equal(r.ok, true);
  assert.deepEqual(r.arquivosReformatados, ["src/a.ts"]);
});
