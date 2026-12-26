/**
 * Testes unitários e de integração determinísticos (US$ 0) das portas da Onda 0:
 * INC-07(a), INC-05, INC-52, INC-57, CHEF-21, ECON-22, INC-36, INC-53, ECON-05a, ECON-10 e INC-27.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { classificarComando } from "../src/core/loop/comando.js";
import { ensureGitignore } from "../src/projects/manager.js";


// ---------------------------------------------------------------- INC-07(a): classificarComando

test("INC-07(a): classificarComando distingue verificação, recusa, tempo, 0 failed e console.error em cat", () => {
  const recusa = classificarComando("bash", { command: "npm test" }, "erro: permissão negada pelo usuário");
  assert.equal(recusa.verificacao, true);
  assert.equal(recusa.resultado, "recusado");

  const tempo = classificarComando("bash", { command: "npm test" }, "rodando...\n[exit null]");
  assert.equal(tempo.resultado, "tempo");

  const zeroFailed = classificarComando("bash", { command: "npm test" }, "12 passed, 0 failed\n[exit 0]");
  assert.equal(zeroFailed.verificacao, true);
  assert.equal(zeroFailed.resultado, "passou");

  const catConsoleErr = classificarComando("bash", { command: "cat src/app.ts" }, "console.error: falha\n[exit 0]");
  assert.equal(catConsoleErr.verificacao, false);
  assert.equal(catConsoleErr.resultado, "passou");

  const falhou = classificarComando("bash", { command: "node --test test/a.test.ts" }, "ℹ fail 2\n[exit 1]");
  assert.equal(falhou.verificacao, true);
  assert.equal(falhou.resultado, "falhou");
});

// ---------------------------------------------------------------- INC-58 + INC-53 + INC-36 + ECON-10 + ECON-05a

test("INC-58: ensureGitignore adiciona .armes/ e .scratch/", () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-gi-"));
  ensureGitignore(dir);
  ensureGitignore(dir);
  const txt = import("node:fs").then((fs) => fs.readFileSync(join(dir, ".gitignore"), "utf8"));
  return txt.then((s) => {
    assert.match(s, /^\.armes\/$/m);
    assert.match(s, /^\.scratch\/$/m);
  });
});
