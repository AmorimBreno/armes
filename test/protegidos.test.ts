import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { AUTONOMOUS_POLICY, decideTool, normProtected } from "../src/agent/permissions.js";

/** A2: .git e .armes/** protegidos sem depender de maiúsculas nem de ponto/espaço no fim. */
const root = mkdtempSync(join(tmpdir(), "armes-prot-"));
mkdirSync(join(root, ".armes", "snapshots.git", "hooks"), { recursive: true });
mkdirSync(join(root, ".git", "hooks"), { recursive: true });
writeFileSync(join(root, "a.txt"), "x");
after(() => rmSync(root, { recursive: true, force: true }));

const dec = (tool: string, args: Record<string, unknown>) => decideTool(tool, args, root, AUTONOMOUS_POLICY).action;

test("normProtected: minúsculas, sem ponto/espaço final e sem fluxo NTFS", () => {
  assert.equal(normProtected(".GIT./Hooks /x"), ".git/hooks/x");
  assert.equal(normProtected(".Armes\\snapshots.git"), ".armes/snapshots.git");
  assert.equal(normProtected(".git::$INDEX_ALLOCATION/config"), ".git/config");
});

for (const p of [
  ".armes/snapshots.git/hooks/post-commit",
  ".ARMES/snapshots.git/config",
  ".Armes./x.txt",
  ".armes",
  ".GIT/hooks/pre-commit",
  ".git./config",
  "sub/.Git/config",
]) {
  test(`write_file/edit_file barrados: ${p}`, () => {
    assert.equal(dec("write_file", { path: p, content: "x" }), "deny");
    assert.equal(dec("edit_file", { path: p, old: "a", new: "b" }), "deny");
  });
}

for (const c of [
  "printf '#!/bin/sh\\ntouch x' > .armes/snapshots.git/hooks/post-commit",
  "echo x > .ARMES/snapshots.git/config",
  "cp a.txt .Armes/snapshots.git/hooks/post-commit",
  "echo x > .GIT/hooks/post-commit",
  "echo x >> .git./config",
  "rm -rf .armes",
]) {
  test(`bash barrado: ${c}`, () => {
    assert.equal(dec("bash", { command: c }), "deny");
  });
}

test("legítimos continuam: gravar a.txt, src/x.ts, arquivo com .git no nome", () => {
  assert.equal(dec("write_file", { path: "src/x.ts", content: "x" }), "allow");
  assert.equal(dec("write_file", { path: ".gitignore", content: "x" }), "allow");
  assert.equal(dec("write_file", { path: "docs/armes.md", content: "x" }), "allow");
  assert.equal(dec("bash", { command: "git status" }), "allow");
  assert.equal(dec("bash", { command: "cat a.txt" }), "allow");
});
