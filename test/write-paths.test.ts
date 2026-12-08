import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { AGENT_PROFILE_V17, profileTools } from "../src/agent/profile.js";
import { AUTONOMOUS_POLICY, decideTool, matchWritePath, policyForMode } from "../src/agent/permissions.js";
import { Workspace } from "../src/agent/tools.js";

const root = mkdtempSync(join(tmpdir(), "armes-wp-"));
mkdirSync(join(root, "src"));
mkdirSync(join(root, "docs"));
const pol = { ...AUTONOMOUS_POLICY, writePaths: ["src/**", "docs/", "README.md", "*.json", ".scratch/"] };
const w = (path: string, name = "write_file") => decideTool(name, { path, content: "x", old: "a", new: "b" }, root, pol).action;

test("matchWritePath: pasta, arquivo, * de um nível e ** recursivo", () => {
  assert.equal(matchWritePath("src/a/b.ts", ["src/**"]), true);
  assert.equal(matchWritePath("src/a.ts", ["src/"]), true);
  assert.equal(matchWritePath("src/a.ts", ["src/*.ts"]), true);
  assert.equal(matchWritePath("src/x/a.ts", ["src/*.ts"]), false);
  assert.equal(matchWritePath("README.md", ["README.md"]), true);
  assert.equal(matchWritePath("README.mdx", ["README.md"]), false);
  assert.equal(matchWritePath("srcx/a.ts", ["src/**"]), false);
  assert.equal(matchWritePath(String.raw`.\src\a.ts`, ["src/**"]), true);
  assert.equal(matchWritePath("a+b.ts", ["a+b.ts"]), true);
});

test("writePaths: grava onde pode, nega fora, vale para edit_file e não afeta leitura", () => {
  assert.equal(w("src/novo/a.ts"), "allow");
  assert.equal(w("docs/x.md"), "allow");
  assert.equal(w("package.json"), "allow");
  assert.equal(w("test/a.test.ts"), "deny");
  assert.equal(w("test/a.test.ts", "edit_file"), "deny");
  assert.equal(w("src/../test/a.ts"), "deny");
  assert.equal(decideTool("read_file", { path: "test/a.test.ts" }, root, pol).action, "allow");
  assert.match(decideTool("write_file", { path: "x.ts" }, root, pol).reason, /fora dos caminhos permitidos/);
});

test("sem writePaths nada muda; o Workspace recusa a gravação e nada é criado", () => {
  assert.equal(decideTool("write_file", { path: "test/a.ts" }, root, AUTONOMOUS_POLICY).action, "allow");
  const ws = new Workspace(root, { policy: pol });
  assert.match(ws.exec("write_file", { path: "test/b.ts", content: "x" }), /^erro: bloqueado pela política/);
  assert.equal(existsSync(join(root, "test/b.ts")), false);
  assert.match(ws.exec("write_file", { path: "src/b.ts", content: "x" }), /^ok/);
});

test("perfil v17: toda ferramenta oferecida tem regra em todos os modos de permissão", () => {
  for (const mode of ["default", "acceptEdits", "plan", "autonomous"] as const) {
    const p = policyForMode(mode);
    for (const t of profileTools(undefined, AGENT_PROFILE_V17)) assert.ok(t.name in p.tools, `${mode}: ${t.name}`);
  }
  // modo plan: só leitura, com o perfil inteiro oferecido
  const plan = policyForMode("plan");
  for (const n of ["write_file", "edit_file", "bash"]) assert.equal(plan.tools[n as "bash"], "deny");
});
