import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { ROOT } from "../src/core/config.js";
import {
  analisarEscopoDiff,
  verificarArquivosForaDoEscopo,
} from "../src/core/loop/escopo.js";
import { criarMapaCodigo, deveIgnorarCaminho, ehArquivoSensivel } from "../src/mapa/index.js";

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


// ================================================================ CONT-17

test("CONT-17: 18 consultas reais conferidas contra o repositório do Armes (def, quemUsa, esboco, afetados)", () => {
  const mapa = criarMapaCodigo(ROOT);

  // --- def (consultas reais) ---
  // 1) classe
  const q1 = mapa.def("Session");
  assert.ok(q1.some((d) => d.arquivo === "src/agent/session.ts" && d.tipo === "class"), "Q1: Session");

  // 2) matchWritePath
  const q2 = mapa.def("matchWritePath");
  assert.ok(q2.some((d) => d.arquivo === "src/agent/permissions.ts" && d.tipo === "function"), "Q2: matchWritePath");

  // 3) parseDiffUnificado
  const q3 = mapa.def("parseDiffUnificado");
  assert.ok(q3.some((d) => d.arquivo === "src/core/loop/escopo.ts" && d.tipo === "function"), "Q3: parseDiffUnificado");

  // 4) ProjectManager
  const q4 = mapa.def("ProjectManager");
  assert.ok(q4.some((d) => d.arquivo === "src/projects/manager.ts" && d.tipo === "class"), "Q4: ProjectManager");

  // 5) loadConfig
  const q5 = mapa.def("loadConfig");
  assert.ok(q5.some((d) => d.arquivo === "src/core/config.ts" && d.tipo === "function"), "Q5: loadConfig");

  // 6) verificarArquivosForaDoEscopo
  const q6 = mapa.def("verificarArquivosForaDoEscopo");
  assert.ok(q6.some((d) => d.arquivo === "src/core/loop/escopo.ts" && d.tipo === "function"), "Q6: verificarArquivosForaDoEscopo");

  // --- quemUsa (consultas reais) ---
  // 7) matchWritePath (AST + texto)
  const q7 = mapa.quemUsa("matchWritePath", "src/agent/permissions.ts");
  assert.ok(q7.some((r) => !r.somenteTexto && r.arquivo !== "src/agent/permissions.ts"), "Q7a: AST em outro arquivo");
  assert.ok(q7.some((r) => !r.somenteTexto && r.arquivo === "test/write-paths.test.ts"), "Q7b: AST em write-paths.test.ts");
  assert.ok(q7.some((r) => r.somenteTexto && r.arquivo === "test/write-paths.test.ts"), "Q7c: match textual em descrição do teste");

  // 8) parseDiffUnificado
  const q8 = mapa.quemUsa("parseDiffUnificado", "src/core/loop/escopo.ts");
  assert.ok(q8.some((r) => !r.somenteTexto && r.arquivo === "src/core/loop/slop.ts"), "Q8a: slop.ts");
  assert.ok(q8.some((r) => !r.somenteTexto && r.arquivo === "src/core/loop/integridade.ts"), "Q8b: integridade.ts");

  // 9) MetricStore
  const q9 = mapa.quemUsa("MetricStore", "src/tecnicas/metricas.ts");
  assert.ok(q9.some((r) => !r.somenteTexto && r.arquivo === "src/ajustes/index.ts"), "Q9: ajustes/index.ts");

  // 10) ProjectStore
  const q10 = mapa.quemUsa("ProjectStore", "src/projects/store.ts");
  assert.ok(q10.some((r) => !r.somenteTexto && r.arquivo === "src/projects/manager.ts"), "Q10: manager.ts");

  // --- esboco (consultas reais) ---
  // 13) esboco de src/core/loop/escopo.ts
  const q13 = mapa.esboco("src/core/loop/escopo.ts");
  assert.ok(q13.some((i) => i.nome === "parseDiffUnificado" && /^src\/core\/loop\/escopo\.ts:\d+ /.test(i.terso)), "Q13a: parseDiffUnificado");
  assert.ok(q13.some((i) => i.nome === "analisarEscopoDiff"), "Q13b: analisarEscopoDiff");
  assert.ok(q13.some((i) => i.nome === "verificarArquivosForaDoEscopo"), "Q13c: verificarArquivosForaDoEscopo");
  assert.ok(q13.some((i) => i.nome === "analisarSimplicidadeDiff"), "Q13d: analisarSimplicidadeDiff");

  // 14) esboco de src/projects/store.ts
  const q14 = mapa.esboco("src/projects/store.ts");
  assert.ok(q14.some((i) => i.nome === "ProjectMessage" && i.tipo === "interface"), "Q14a: ProjectMessage");
  assert.ok(q14.some((i) => i.nome === "ProjectStore" && i.tipo === "class"), "Q14b: ProjectStore");

  // 15) esboco de src/mapa/index.ts
  const q15 = mapa.esboco("src/mapa/index.ts");
  assert.ok(q15.some((i) => i.nome === "MapaCodigo" && i.tipo === "class"), "Q15a: MapaCodigo");
  assert.ok(q15.some((i) => i.nome === "criarMapaCodigo" && i.tipo === "function"), "Q15b: criarMapaCodigo");

  // 16) esboco de pasta `src/mapa`
  const q16 = mapa.esboco("src/mapa");
  assert.ok(q16.some((i) => i.arquivo === "src/mapa/index.ts"), "Q16a: index.ts");

  // --- afetados (consultas reais) ---
  // 17) afetados de src/core/loop/escopo.ts (1 nível)
  const q17 = mapa.afetados(["src/core/loop/escopo.ts"], 1);
  assert.ok(q17.arquivos.includes("src/core/loop/slop.ts"), "Q17a: slop.ts");
  assert.ok(q17.arquivos.includes("src/core/loop/integridade.ts"), "Q17b: integridade.ts");

  // 18) afetados de src/agent/permissions.ts (1 nível)
  const q18 = mapa.afetados(["src/agent/permissions.ts"], 1);
  assert.ok(q18.arquivos.includes("src/projects/manager.ts"), "Q18: manager.ts");

  // 19) afetados de src/tecnicas/metricas.ts (2 níveis)
  const q19 = mapa.afetados(["src/tecnicas/metricas.ts"], 2);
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
