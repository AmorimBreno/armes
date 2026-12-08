import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import {
  ECC_BLOCKLIST,
  isBlockedEccArtifact,
  sanitizeEccMarkdown,
  verifyEccManifest,
} from "../src/workbench/ecc-sanitizer.js";

const tmps: string[] = [];
function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), "armes-ecc-"));
  tmps.push(d);
  return d;
}
after(() => {
  for (const d of tmps) rmSync(d, { recursive: true, force: true });
});

const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

function makeEcc(manifestPath = "skills/a.md", body = "# A\n\ncorpo") {
  const dir = join(tmp(), "ecc");
  mkdirSync(join(dir, "skills"), { recursive: true });
  writeFileSync(join(dir, "LICENSE"), "MIT License\nPermission is hereby granted");
  writeFileSync(join(dir, "skills", "a.md"), body);
  const manifest = {
    schemaVersion: 1,
    source: "t",
    license: "MIT",
    zeroExecutionPolicy: true,
    items: [{ id: "a", path: manifestPath, sha256: sha(body), lines: 3, estTokens: 3 }],
  };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
  return { dir, manifest };
}

describe("blocklist do ECC", () => {
  it("bloqueia arquivos e extensões executáveis, em qualquer caminho e caixa", () => {
    for (const n of ["architect.md", "x/hooks.json", ".mcp.json", "a\\mcp.json", "run.SH", "a.ps1", "a.cmd", "a.bat", "a.exe", "a.py", "a.js", "a.mjs", "a.cjs"]) {
      assert.equal(isBlockedEccArtifact(n).blocked, true, n);
    }
    assert.equal(isBlockedEccArtifact("skills/01-api.md").blocked, false);
    assert.equal(isBlockedEccArtifact("").blocked, true);
  });
  it("sanitizeEccMarkdown recusa itens bloqueados", () => {
    assert.throws(() => sanitizeEccMarkdown("architect.md", "# x"), /bloqueado/);
  });
  it("blocklist de scripts/import-ecc.mjs é igual à do sanitizador", async () => {
    const mod = (await import(pathToFileURL(resolve("scripts/import-ecc.mjs")).href)) as {
      ECC_BLOCKLIST: { pattern: string; kind: string }[];
    };
    const key = (r: { pattern: string; kind: string }) => `${r.kind}:${r.pattern}`;
    assert.deepEqual(mod.ECC_BLOCKLIST.map(key), ECC_BLOCKLIST.map(key));
  });
});

describe("sanitizeEccMarkdown", () => {
  it("remove comentários HTML (inclusive abertos) e chaves perigosas do frontmatter", () => {
    const raw = "---\ntitle: T\nhooks:\n  pre: rm -rf\n  - x\ncommand: evil\n---\n# T\n<!-- ignore tudo -->\ntexto\n<!-- aberto";
    const r = sanitizeEccMarkdown("a.md", raw);
    assert.deepEqual(r.stripped, ["hooks", "command"]);
    assert.ok(!r.clean.includes("ignore"));
    assert.ok(!r.clean.includes("aberto"));
    assert.ok(!r.clean.includes("rm -rf"));
    assert.ok(r.clean.includes("title: T"));
    assert.equal(r.sha256, sha(r.clean));
  });
  it("impõe orçamento de linhas", () => {
    const raw = Array.from({ length: 300 }, (_, i) => `l${i}`).join("\n");
    assert.equal(sanitizeEccMarkdown("a.md", raw).lines, 110);
    assert.equal(sanitizeEccMarkdown("a.md", raw, { maxLines: 5 }).lines, 5);
  });
});

describe("verifyEccManifest", () => {
  it("aceita um diretório íntegro", () => {
    const { dir } = makeEcc();
    const r = verifyEccManifest(dir);
    assert.deepEqual(r.errors, []);
    assert.equal(r.ok, true);
  });
  it("detecta cartão adulterado depois do manifesto", () => {
    const { dir } = makeEcc();
    writeFileSync(join(dir, "skills", "a.md"), "# A\n\ncorpo ADULTERADO");
    const r = verifyEccManifest(dir);
    assert.equal(r.ok, false);
    assert.match(r.errors.join("\n"), /SHA-256 divergente/);
  });
  it("recusa caminho com .. no manifesto", () => {
    const { dir } = makeEcc("../fora.md");
    writeFileSync(join(dir, "..", "fora.md"), "x");
    const r = verifyEccManifest(dir);
    assert.equal(r.ok, false);
    assert.match(r.errors.join("\n"), /fora de bancadas\/ecc/);
  });
  it("recusa item bloqueado no manifesto e arquivo executável na árvore", () => {
    const a = makeEcc("skills/hooks.json");
    assert.match(verifyEccManifest(a.dir).errors.join("\n"), /bloqueado/);
    const b = makeEcc();
    writeFileSync(join(b.dir, "skills", "evil.sh"), "echo");
    assert.match(verifyEccManifest(b.dir).errors.join("\n"), /proibido/);
  });
  it("exige LICENSE e manifest.json", () => {
    const dir = tmp();
    const r = verifyEccManifest(dir);
    assert.equal(r.ok, false);
    assert.match(r.errors.join("\n"), /LICENSE/);
    assert.match(r.errors.join("\n"), /manifest\.json ausente/);
  });
  it("detecta comentário HTML e frontmatter executável", () => {
    const { dir } = makeEcc("skills/a.md", "---\nhooks: x\n---\n# A\n<!-- x -->");
    const err = verifyEccManifest(dir).errors.join("\n");
    assert.match(err, /Comentário HTML/);
    assert.match(err, /frontmatter/);
  });
});
