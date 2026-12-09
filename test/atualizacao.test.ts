import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const { cmpVersion, pickRelease } = createRequire(import.meta.url)("../desktop/src/updater.cjs") as {
  cmpVersion: (a: string, b: string) => number;
  pickRelease: (rel: unknown, current: string) => null | { version: string; url: string; digest: string | null; shaUrl: string | null };
};

const BASE = "https://github.com/AmorimBreno/armes/releases/download/v1.0.1/";
const rel = (over: Record<string, unknown> = {}) => ({
  tag_name: "v1.0.1", draft: false, prerelease: false, body: "notas",
  assets: [
    { name: "Armes-Setup-1.0.1.exe", browser_download_url: BASE + "Armes-Setup-1.0.1.exe", size: 10, digest: "sha256:" + "a".repeat(64) },
    { name: "Armes-Setup-1.0.1.exe.sha256", browser_download_url: BASE + "Armes-Setup-1.0.1.exe.sha256" },
  ],
  ...over,
});

test("comparação de versões", () => {
  assert.equal(cmpVersion("1.0.1", "1.0.0"), 1);
  assert.equal(cmpVersion("1.10.0", "1.9.9"), 1);
  assert.equal(cmpVersion("1.0.0", "v1.0.0"), 0);
  assert.equal(cmpVersion("1.0.0", "1.0.1"), -1);
});

test("só oferece versão maior, estável, com instalador do repositório e hash", () => {
  const ok = pickRelease(rel(), "1.0.0");
  assert.ok(ok);
  assert.equal(ok!.version, "1.0.1");
  assert.equal(ok!.digest, "a".repeat(64));
  assert.equal(pickRelease(rel(), "1.0.1"), null, "mesma versão");
  assert.equal(pickRelease(rel(), "2.0.0"), null, "versão mais velha que a instalada");
  assert.equal(pickRelease(rel({ draft: true }), "1.0.0"), null);
  assert.equal(pickRelease(rel({ prerelease: true }), "1.0.0"), null);
  assert.equal(pickRelease(rel({ tag_name: "nightly" }), "1.0.0"), null);
  assert.equal(pickRelease(rel({ assets: [] }), "1.0.0"), null, "sem instalador");
  // instalador servido de outro lugar que não os releases do repositório: recusa
  const fora = rel({ assets: [{ name: "Armes-Setup-1.0.1.exe", browser_download_url: "https://evil.example/Armes-Setup-1.0.1.exe", digest: "sha256:" + "a".repeat(64) }] });
  assert.equal(pickRelease(fora, "1.0.0"), null);
  assert.equal(pickRelease(null, "1.0.0"), null);
});

test("sem digest do GitHub usa o arquivo .sha256 do release", () => {
  const r = rel({ assets: [
    { name: "Armes-Setup-1.0.1.exe", browser_download_url: BASE + "Armes-Setup-1.0.1.exe", size: 10 },
    { name: "Armes-Setup-1.0.1.exe.sha256", browser_download_url: BASE + "Armes-Setup-1.0.1.exe.sha256" },
  ] });
  const p = pickRelease(r, "1.0.0");
  assert.equal(p!.digest, null);
  assert.equal(p!.shaUrl, BASE + "Armes-Setup-1.0.1.exe.sha256");
});
