import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { testPassed } from "../src/agent/loop.js";
import { Workspace } from "../src/agent/tools.js";

describe("edit_file", () => {
  const ws = () => { const d = mkdtempSync(join(tmpdir(), "armes-edit-")); writeFileSync(join(d, "a.js"), "x = 1;\ny = 1;\n"); return [d, new Workspace(d)] as const; };
  it("grava `$&` e `$$` literalmente", () => {
    const [d, w] = ws();
    w.exec("edit_file", { path: "a.js", old: "x = 1;", new: 'x = "$&" + "$$";' });
    assert.equal(readFileSync(join(d, "a.js"), "utf8"), 'x = "$&" + "$$";\ny = 1;\n');
  });
  it("recusa trecho repetido sem replace_all", () => {
    const [d, w] = ws();
    assert.match(w.exec("edit_file", { path: "a.js", old: "= 1", new: "= 2" }), /^erro:/);
    assert.match(w.exec("edit_file", { path: "a.js", old: "= 1", new: "= 2", replace_all: true }), /^ok/);
    assert.equal(readFileSync(join(d, "a.js"), "utf8"), "x = 2;\ny = 2;\n");
  });
});

describe("testPassed", () => {
  it("só aceita saída 0 sem falha impressa", () => {
    assert.equal(testPassed("# pass 3\n# fail 0\n[exit 0]"), true);
    assert.equal(testPassed("ℹ fail 1\n[exit 0]"), false);
    assert.equal(testPassed("erro: bloqueado pela política (x)"), false);
    assert.equal(testPassed("\n[tempo esgotado]\n[exit null]"), false);
    assert.equal(testPassed("x\n[exit 1]"), false);
  });
});
