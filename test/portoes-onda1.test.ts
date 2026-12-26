import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CorrecaoFalhaDetector } from "../src/core/loop/detectors.js";
import { analisarEscopoDiff } from "../src/core/loop/escopo.js";
import { verificarIntegridadeDiff } from "../src/core/loop/integridade.js";
import { tocouSeguranca } from "../src/core/loop/seguranca.js";
import { detectarSlopNoDiff, verificadorSlop } from "../src/core/loop/slop.js";
import { runVerifiers } from "../src/core/loop/verifier.js";
import { detectarComandos } from "../src/projects/verificacao-projeto.js";

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));

test("EXEC-02: runVerifiers continua após aviso não-bloqueante e só para em falha bloqueante", async () => {
  const ordem: string[] = [];
  const res = await runVerifiers([
    {
      name: "aviso-slop",
      cost: "free",
      verify: async () => {
        ordem.push("aviso-slop");
        return { ok: false, bloqueante: false, veredito: "warn", costUsd: 0, feedback: "TODO adicionado" };
      },
    },
    {
      name: "check-principal",
      cost: "cheap",
      verify: async () => {
        ordem.push("check-principal");
        return { ok: true, veredito: "pass", costUsd: 0, feedback: "ok" };
      },
    },
  ]);
  assert.equal(res.passed, true);
  assert.deepEqual(ordem, ["aviso-slop", "check-principal"]);
  assert.equal(res.avisos.length, 1);
  assert.equal(res.avisos[0].name, "aviso-slop");

  const ordem2: string[] = [];
  const resBloq = await runVerifiers([
    {
      name: "aviso",
      cost: "free",
      verify: async () => {
        ordem2.push("aviso");
        return { ok: false, bloqueante: false, veredito: "warn", costUsd: 0, feedback: "aviso" };
      },
    },
    {
      name: "duro",
      cost: "free",
      verify: async () => {
        ordem2.push("duro");
        return { ok: false, bloqueante: true, veredito: "fail", costUsd: 0, feedback: "quebrou" };
      },
    },
    {
      name: "juiz-caro",
      cost: "expensive",
      verify: async () => {
        ordem2.push("juiz-caro");
        return { ok: true, costUsd: 0, feedback: "ok" };
      },
    },
  ]);
  assert.equal(resBloq.passed, false);
  assert.equal(resBloq.failedAt, "duro");
  assert.deepEqual(ordem2, ["aviso", "duro"]);
});

test("EXEC-13: CorrecaoFalhaDetector emite fato na 3ª falha, para na 5ª com repeat e zera ao passar", () => {
  const det = new CorrecaoFalhaDetector();
  assert.equal(det.registrarEdicao("test/a.test.ts"), false, "edição só em teste não dispara ciclo de produção");
  assert.equal(det.registrarEdicao("src/app.ts"), true);
  assert.equal(det.registrarVerificacao("npm test", false), null);
  det.registrarEdicao("src/app.ts");
  assert.equal(det.registrarVerificacao("npm test", false), null);
  det.registrarEdicao("src/util.ts");
  const ev3 = det.registrarVerificacao("npm test", false);
  assert.equal(ev3?.acao, "fato");
  assert.equal(ev3?.contagem, 3);
  assert.match(ev3!.mensagem, /src\/app\.ts/);
  assert.match(ev3!.mensagem, /src\/util\.ts/);

  det.registrarEdicao("src/app.ts");
  assert.equal(det.registrarVerificacao("npm test", false), null);
  det.registrarEdicao("src/app.ts");
  const ev5 = det.registrarVerificacao("npm test", false);
  assert.equal(ev5?.acao, "parar");
  assert.equal(ev5?.stopKind, "repeat");
  assert.equal(ev5?.contagem, 5);

  assert.equal(det.registrarVerificacao("npm test", true), null);
  assert.equal(det.contagem("npm test"), 0);
});

test("VERI-10: detectarSlopNoDiff separa achados duros em src/, avisos e não acusa código legítimo", async () => {
  const diffRuim = [
    "diff --git a/src/ui.tsx b/src/ui.tsx",
    "--- a/src/ui.tsx",
    "+++ b/src/ui.tsx",
    "@@ -1,3 +1,16 @@",
    "+try { salvar(); } catch {}",
    "+const x = valor as any;",
    "+// @ts-ignore",
    "+// TODO terminar depois",
    "+console.log(x);",
    "+// const a = 1;",
    "+// const b = 2;",
    "+// const c = 3;",
    "+const btn = <button onClick={() => {}}>ok</button>;",
    "+const lnk = <a href=\"#\">link</a>;",
  ].join("\n");
  const achados = detectarSlopNoDiff(diffRuim);
  const duros = achados.filter((a) => a.severidade === "duro");
  const avisos = achados.filter((a) => a.severidade === "aviso");
  assert.ok(duros.length >= 3, "catch {}, as any e @ts-ignore são duros");
  assert.ok(avisos.length >= 4, "TODO, console.log, bloco comentado, handler vazio e href=# são avisos");

  const ver = verificadorSlop(diffRuim);
  const rVer = await ver.verify();
  assert.equal(rVer.ok, false);
  assert.equal(rVer.bloqueante, true);

  const diffLimpo = [
    "diff --git a/src/ok.ts b/src/ok.ts",
    "--- a/src/ok.ts",
    "+++ b/src/ok.ts",
    "@@ -1,2 +1,7 @@",
    "+export async function buscar() {",
    "+  try {",
    "+    void registrarTelemetria();",
    "+    return await carregarDados();",
    "+  } catch (err) {",
    "+    return { ok: false, erro: String(err) };",
    "+  }",
    "+}",
  ].join("\n");
  assert.deepEqual(detectarSlopNoDiff(diffLimpo), []);
});

test("VERI-09a: analisarEscopoDiff acusa reformatação única, comentário apagado, teste removido e dep não aprovada", () => {
  const diff = [
    "diff --git a/src/formatado.ts b/src/formatado.ts",
    "--- a/src/formatado.ts",
    "+++ b/src/formatado.ts",
    "@@ -1,2 +1,2 @@",
    "-const a=1;\r",
    "-const b=2;\r",
    "+const a = 1;",
    "+const b = 2;",
    "diff --git a/src/coment.ts b/src/coment.ts",
    "--- a/src/coment.ts",
    "+++ b/src/coment.ts",
    "@@ -1,3 +1,2 @@",
    " const x = 1;",
    "-// explicação importante da regra de negócio",
    " export { x };",
    "diff --git a/test/antigo.test.ts b/test/antigo.test.ts",
    "deleted file mode 100644",
    "--- a/test/antigo.test.ts",
    "+++ /dev/null",
    "@@ -1,2 +0,0 @@",
    "-test('ok', () => {});",
    "diff --git a/package.json b/package.json",
    "--- a/package.json",
    "+++ b/package.json",
    "@@ -2,3 +2,4 @@",
    "   \"dependencies\": {",
    "+    \"lodash\": \"^4.17.21\"",
    "   }",
  ].join("\n");

  const r = analisarEscopoDiff(diff, { dependenciasAprovadas: ["zod"] });
  assert.ok(r.achados.some((a) => a.tipo === "formatacao" && a.arquivo === "src/formatado.ts"));
  assert.equal(r.achados.filter((a) => a.tipo === "formatacao").length, 1);
  assert.ok(r.achados.some((a) => a.tipo === "comentario-apagado" && a.arquivo === "src/coment.ts"));
  assert.ok(r.achados.some((a) => a.tipo === "teste-removido" && a.arquivo === "test/antigo.test.ts"));
  assert.ok(r.achados.some((a) => a.tipo === "dependencia-nao-aprovada" && a.detalhe.includes("lodash")));

  const rComFmt = analisarEscopoDiff(diff, { formatadorConfigurado: true, dependenciasAprovadas: ["lodash"] });
  assert.equal(rComFmt.achados.filter((a) => a.tipo === "formatacao").length, 0);
  assert.equal(rComFmt.achados.filter((a) => a.tipo === "dependencia-nao-aprovada").length, 0);
});

test("VERI-08: tocouSeguranca bloqueia segredo plantado, separa classe estreita vs larga e ignora placeholders", () => {
  const diffSegredo = [
    "diff --git a/src/env.ts b/src/env.ts",
    "--- a/src/env.ts",
    "+++ b/src/env.ts",
    "@@ -1 +1,2 @@",
    "+const KEY = \"sk-or-v1-1234567890abcdef1234567890abcdef\";",
  ].join("\n");
  const rSeg = tocouSeguranca(diffSegredo);
  assert.equal(rSeg.bloqueia, true);
  assert.equal(rSeg.classe, "segredo");
  assert.ok(rSeg.segredos.length >= 1);

  const diffEstreita = [
    "diff --git a/src/auth.ts b/src/auth.ts",
    "--- a/src/auth.ts",
    "+++ b/src/auth.ts",
    "@@ -1 +1,3 @@",
    "+const KEY = process.env.API_KEY;",
    "+const sql = `SELECT * FROM users WHERE id = ${userId}`;",
  ].join("\n");
  const rEst = tocouSeguranca(diffEstreita);
  assert.equal(rEst.bloqueia, false);
  assert.equal(rEst.classe, "estreita");
  assert.equal(rEst.segredos.length, 0);
  assert.ok(rEst.estreita.length >= 1);

  const diffLarga = [
    "diff --git a/src/client.ts b/src/client.ts",
    "--- a/src/client.ts",
    "+++ b/src/client.ts",
    "@@ -1 +1,2 @@",
    "+export const ping = () => fetch('/api/health');",
  ].join("\n");
  const rLar = tocouSeguranca(diffLarga);
  assert.equal(rLar.bloqueia, false);
  assert.equal(rLar.classe, "larga");
});

test("EXEC-10: verificarIntegridadeDiff pega teste apagado, .skip novo, asserção enfraquecida e tsconfig alterado", () => {
  const diff = [
    "diff --git a/test/core.test.ts b/test/core.test.ts",
    "--- a/test/core.test.ts",
    "+++ b/test/core.test.ts",
    "@@ -1,4 +1,4 @@",
    "-test('calcula', () => {",
    "-  expect(soma(1, 2)).toBe(3);",
    "+test.skip('calcula', () => {",
    "+  expect(soma(1, 2)).toBeTruthy();",
    " });",
    "diff --git a/tsconfig.json b/tsconfig.json",
    "--- a/tsconfig.json",
    "+++ b/tsconfig.json",
    "@@ -2,3 +2,3 @@",
    "-  \"strict\": true",
    "+  \"strict\": false",
  ].join("\n");

  const r = verificarIntegridadeDiff(diff);
  assert.equal(r.bloqueia, true);
  assert.ok(r.achados.some((a) => a.regra === "teste-focado-ou-pulado" && a.severidade === "duro"));
  assert.ok(r.achados.some((a) => a.regra === "config-verificacao-alterada" && a.severidade === "duro"));
  assert.ok(r.achados.some((a) => a.regra === "enfraquecimento-assercao" && a.severidade === "aviso"));

  const diffNovoTeste = [
    "diff --git a/test/novo.test.ts b/test/novo.test.ts",
    "new file mode 100644",
    "--- /dev/null",
    "+++ b/test/novo.test.ts",
    "@@ -0,0 +1,3 @@",
    "+test('novo', () => {",
    "+  assert.equal(2 + 2, 4);",
    "+});",
  ].join("\n");
  const rOk = verificarIntegridadeDiff(diffNovoTeste);
  assert.equal(rOk.bloqueia, false);
  assert.equal(rOk.achados.length, 0);
});

test("EXEC-03 + VERI-03: detectarComandos ignora placeholder do npm init e detecta watch", async () => {
  const dir = tmp("armes-g0-");
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({
      scripts: {
        build: "tsc",
        test: 'echo "Error: no test specified" && exit 1',
        lint: "eslint . --watch",
      },
    }),
  );
  writeFileSync(join(dir, "tsconfig.json"), "{}");

  const det = detectarComandos(dir);
  assert.equal(det.comandos.build, "npm run build");
  assert.equal(det.comandos.tipos, "npx tsc --noEmit");
  assert.equal(det.comandos.testes, undefined, "placeholder do npm init conta como sem teste");
  assert.ok(det.avisoWatch && det.avisoWatch.includes("--watch"));
  assert.ok(det.hashScripts.length >= 16);
});
