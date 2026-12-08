import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { isBlockedProjectContextPath, loadProjectContext } from "../src/workbench/project-context.js";

const tmps: string[] = [];
function base(): string {
  const d = mkdtempSync(join(tmpdir(), "armes-pc-"));
  tmps.push(d);
  return d;
}
/** Cria `<tmp>/proj` com os arquivos; `<tmp>` serve de "fora da raiz". */
function proj(files: Record<string, string>): string {
  const d = join(base(), "proj");
  mkdirSync(d, { recursive: true });
  for (const [p, c] of Object.entries(files)) {
    const abs = join(d, p);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, c);
  }
  return d;
}
after(() => {
  for (const d of tmps) rmSync(d, { recursive: true, force: true });
});

describe("isBlockedProjectContextPath", () => {
  it("bloqueia segredos e .git, libera .env.example", () => {
    for (const p of [".env", ".env.local", "a/.env.production", ".git/config", "x/.git/HEAD", "k.pem", "a.key", "id_rsa", "c.p12"]) {
      assert.equal(isBlockedProjectContextPath(p), true, p);
    }
    for (const p of [".env.example", "docs/regras.md", "CLAUDE.md"]) {
      assert.equal(isBlockedProjectContextPath(p), false, p);
    }
  });
});

describe("loadProjectContext", () => {
  it("lê AGENTS.md e CLAUDE.md na ordem determinística", () => {
    const d = proj({ "AGENTS.md": "regra A", "CLAUDE.md": "regra C" });
    const r = loadProjectContext(d);
    assert.deepEqual(r.files, ["AGENTS.md", "CLAUDE.md"]);
    assert.ok(r.block.startsWith("<memoria_projeto>"));
    assert.ok(r.block.includes("regra A") && r.block.includes("regra C"));
    assert.equal(r.truncated, false);
    assert.equal(r.chars, r.block.length);
  });
  it("sem arquivos devolve vazio", () => {
    assert.deepEqual(loadProjectContext(proj({ "x.txt": "1" })), { block: "", files: [], chars: 0, truncated: false });
  });
  it("expande @inclusões seguras e ignora .env, .., absolutos e .git", () => {
    const d = proj({
      "CLAUDE.md": "@docs/ok.md\n@.env\n@../fora.txt\n@/etc/passwd\n@.git/config\n@C:/x.md\n@chave.pem",
      "docs/ok.md": "conteudo-ok",
      ".env": "SEGREDO=1",
      ".git/config": "gitsecret",
      "chave.pem": "pemsecret",
    });
    writeFileSync(join(d, "..", "fora.txt"), "FORA");
    const r = loadProjectContext(d);
    assert.deepEqual(r.files, ["CLAUDE.md", "docs/ok.md"]);
    for (const leak of ["SEGREDO", "FORA", "gitsecret", "pemsecret"]) assert.ok(!r.block.includes(leak), leak);
    assert.ok(r.block.includes("conteudo-ok"));
  });
  it("não expande dentro de blocos de código e tolera ciclos", () => {
    const d = proj({ "CLAUDE.md": "```\n@docs/a.md\n```\n@docs/b.md", "docs/a.md": "NAOENTRA", "docs/b.md": "@../CLAUDE.md\nb" });
    const r = loadProjectContext(d);
    assert.ok(!r.block.includes("NAOENTRA"));
    assert.deepEqual(r.files, ["CLAUDE.md", "docs/b.md"]);
  });
  it("não segue symlink para fora da raiz", (t) => {
    const d = proj({ "CLAUDE.md": "@link.md" });
    const out = proj({ "alvo.md": "FORADARAIZ" });
    try {
      symlinkSync(join(out, "alvo.md"), join(d, "link.md"));
    } catch {
      t.skip("symlink indisponível");
      return;
    }
    const r = loadProjectContext(d);
    assert.ok(!r.block.includes("FORADARAIZ"));
    assert.deepEqual(r.files, ["CLAUDE.md"]);
  });
  it("respeita o orçamento maxChars", () => {
    const d = proj({ "CLAUDE.md": "x".repeat(5000) });
    const r = loadProjectContext(d, { maxChars: 500 });
    assert.equal(r.truncated, true);
    assert.ok(r.chars <= 500);
    assert.ok(r.block.includes("[truncado]"));
  });
});
