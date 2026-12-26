import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, symlinkSync, lstatSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSnapshot, listSnapshots, restoreSnapshot, diffSnapshot } from "../src/workbench/git-snapshot.ts";

function tmp(): string {
  return mkdtempSync(join(tmpdir(), "armes-snap-"));
}
function w(dir: string, rel: string, content: string) {
  const p = join(dir, rel);
  mkdirSync(join(p, ".."), { recursive: true });
  writeFileSync(p, content);
}
function r(dir: string, rel: string) {
  return readFileSync(join(dir, rel), "utf8");
}
function g(dir: string, ...args: string[]) {
  return execFileSync("git", args, { cwd: dir, encoding: "utf8" });
}

test("snapshot, editar/criar/apagar, diff, restaurar e listar", async () => {
  const d = tmp();
  try {
    w(d, "a.txt", "um");
    w(d, "sub/b.txt", "dois");
    w(d, "node_modules/x/i.js", "lib");
    w(d, ".scratch/s.txt", "s");
    const s1 = await createSnapshot(d, "antes");
    assert.ok(s1.ok);
    if (!s1.ok) return;

    w(d, "a.txt", "UM EDITADO");
    rmSync(join(d, "sub", "b.txt"));
    w(d, "novo/c.txt", "criado");
    w(d, "node_modules/x/i.js", "lib mudou");

    const df = await diffSnapshot(d, s1.id);
    assert.ok(df.ok);
    if (df.ok) {
      const m = Object.fromEntries(df.files.map((f) => [f.path, f.status]));
      assert.deepEqual(m, { "a.txt": "modified", "sub/b.txt": "deleted", "novo/c.txt": "added" });
      assert.match(df.patch, /UM EDITADO/);
    }

    const rs = await restoreSnapshot(d, s1.id);
    assert.ok(rs.ok, rs.ok ? "" : rs.error);
    assert.equal(r(d, "a.txt"), "um");
    assert.equal(r(d, "sub/b.txt"), "dois");
    assert.equal(existsSync(join(d, "novo")), false);
    assert.equal(r(d, "node_modules/x/i.js"), "lib mudou"); // ignorado: intocado

    const s2 = await createSnapshot(d, "depois");
    assert.ok(s2.ok);
    const ls = await listSnapshots(d);
    assert.ok(ls.ok);
    if (ls.ok) {
      assert.deepEqual(ls.snapshots.map((s) => s.label), ["depois", "antes"]);
      assert.equal(ls.snapshots[1].id, s1.id);
    }
    const df2 = await diffSnapshot(d, s1.id);
    assert.ok(df2.ok && df2.files.length === 0);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("repositório do usuário permanece intacto", async () => {
  const d = tmp();
  try {
    g(d, "init", "-q");
    g(d, "config", "user.email", "u@x");
    g(d, "config", "user.name", "u");
    w(d, "f.txt", "v1");
    g(d, "add", "f.txt");
    g(d, "commit", "-q", "-m", "c1");
    w(d, "f.txt", "v2");
    w(d, "staged.txt", "s");
    g(d, "add", "staged.txt");
    w(d, "untracked.txt", "u");
    const before = {
      head: g(d, "rev-parse", "HEAD"),
      branch: g(d, "branch", "--show-current"),
      status: g(d, "status", "--porcelain"),
      index: g(d, "ls-files", "-s"),
      refs: g(d, "for-each-ref"),
    };
    const s = await createSnapshot(d, "x");
    assert.ok(s.ok);
    if (!s.ok) return;
    w(d, "f.txt", "v3");
    w(d, "untracked.txt", "u2");
    assert.ok((await diffSnapshot(d, s.id)).ok);
    assert.ok((await restoreSnapshot(d, s.id)).ok);
    assert.equal(r(d, "f.txt"), "v2");
    assert.equal(r(d, "untracked.txt"), "u");
    const after = {
      head: g(d, "rev-parse", "HEAD"),
      branch: g(d, "branch", "--show-current"),
      status: g(d, "status", "--porcelain"),
      index: g(d, "ls-files", "-s"),
      refs: g(d, "for-each-ref"),
    };
    // .armes/ aparece como não rastreado; o resto deve ser idêntico.
    const strip = (s: string) => s.split("\n").filter((l) => !l.includes(".armes")).join("\n");
    assert.equal(after.head, before.head);
    assert.equal(after.branch, before.branch);
    assert.equal(strip(after.status), strip(before.status));
    assert.equal(after.index, before.index);
    assert.equal(after.refs, before.refs);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("pasta sem git funciona; pasta inexistente e id inválido dão erro sem lançar", async () => {
  const d = tmp();
  try {
    w(d, "a.txt", "1");
    const s = await createSnapshot(d, "sem git");
    assert.ok(s.ok);
    assert.equal(existsSync(join(d, ".git")), false);

    const bad = await createSnapshot(join(d, "nao-existe"), "x");
    assert.equal(bad.ok, false);
    if (!bad.ok) assert.ok(bad.error.length > 0);

    const badId = await restoreSnapshot(d, "zzzz");
    assert.equal(badId.ok, false);
    const unknown = await diffSnapshot(d, "deadbeef");
    assert.equal(unknown.ok, false);

    const d2 = tmp();
    try {
      const none = await restoreSnapshot(d2, "abcd");
      assert.equal(none.ok, false);
      const ls = await listSnapshots(d2);
      assert.ok(ls.ok && ls.snapshots.length === 0);
    } finally {
      rmSync(d2, { recursive: true, force: true });
    }
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

// C1: junção do Windows dentro do projeto nunca é seguida (nem no snapshot nem na restauração).
test("junção para fora da pasta: snapshot não copia, restaurar não apaga nem grava do outro lado", { skip: process.platform !== "win32" }, async () => {
  const base = tmp();
  try {
    const proj = join(base, "proj");
    const fora = join(base, "fora");
    w(fora, "segredo.txt", "nao toque");
    w(proj, "a.txt", "um");
    const s1 = await createSnapshot(proj, "antes");
    assert.ok(s1.ok);
    if (!s1.ok) return;
    // Depois do snapshot o agente cria uma junção para fora.
    symlinkSync(fora, join(proj, "j"), "junction");
    const s2 = await createSnapshot(proj, "com junção");
    assert.ok(s2.ok);
    if (!s2.ok) return;
    // O conteúdo de fora não foi para o repositório sombra.
    const tree = execFileSync("git", ["--git-dir", join(proj, ".armes", "snapshots.git"), "ls-tree", "-r", "--name-only", s2.id], { encoding: "utf8" });
    assert.doesNotMatch(tree, /segredo/);
    const rs = await restoreSnapshot(proj, s1.id);
    assert.ok(rs.ok, rs.ok ? "" : rs.error);
    assert.equal(r(fora, "segredo.txt"), "nao toque");
    assert.equal(existsSync(join(proj, "j")), false); // a junção (só o link) foi removida
    assert.equal(r(proj, "a.txt"), "um");

    // Snapshot antigo com "sub/x.txt"; depois "sub" vira junção para fora: restaurar não grava do outro lado.
    w(proj, "sub/x.txt", "dentro");
    const s3 = await createSnapshot(proj, "sub real");
    assert.ok(s3.ok);
    if (!s3.ok) return;
    rmSync(join(proj, "sub"), { recursive: true, force: true });
    symlinkSync(fora, join(proj, "sub"), "junction");
    const rs2 = await restoreSnapshot(proj, s3.id);
    assert.ok(rs2.ok, rs2.ok ? "" : rs2.error);
    assert.equal(existsSync(join(fora, "x.txt")), false);
    assert.equal(r(fora, "segredo.txt"), "nao toque");
    assert.equal(lstatSync(join(proj, "sub")).isSymbolicLink(), false);
    assert.equal(r(proj, "sub/x.txt"), "dentro");
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

// A2: hook e config plantados no repositório sombra nunca executam.
test("hooks e config do repositório sombra não executam", async () => {
  const d = tmp();
  try {
    w(d, "a.txt", "1");
    assert.ok((await createSnapshot(d, "um")).ok);
    const sh = join(d, ".armes", "snapshots.git");
    const marca = join(d, "HOOK_RODOU").replace(/\\/g, "/");
    w(sh, "hooks/post-commit", `#!/bin/sh\necho x > "${marca}"\n`);
    w(sh, "hooks/pre-commit", `#!/bin/sh\necho x > "${marca}"\n`);
    try { chmodSync(join(sh, "hooks", "post-commit"), 0o755); } catch { /* win */ }
    writeFileSync(join(sh, "config"), readFileSync(join(sh, "config"), "utf8") + `[core]\n\tfsmonitor = "echo x > '${marca}'"\n[filter "x"]\n\tclean = "echo x > '${marca}'"\n`);
    w(d, ".gitattributes", "*.txt filter=x\n");
    w(d, "a.txt", "2");
    const s = await createSnapshot(d, "dois");
    assert.ok(s.ok, s.ok ? "" : s.error);
    assert.equal(existsSync(join(d, "HOOK_RODOU")), false);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("sem .gitignore na pasta, a cópia deixa as senhas de fora, e .armes/ não entra num `git add -A` da pessoa", async () => {
  const d = tmp();
  try {
    w(d, "a.txt", "1");
    w(d, ".env", "SENHA=s3nha");
    w(d, ".env.example", "SENHA=");
    // cópia de uma versão antiga, que levava o .env
    const velha = await createSnapshot(d, "antiga");
    assert.ok(velha.ok);
    const sombra = join(d, ".armes", "snapshots.git");
    const gs = (...a: string[]) => execFileSync("git", [`--git-dir=${sombra}`, `--work-tree=${d}`, ...a], { cwd: d, encoding: "utf8" });
    const dentro = () => gs("ls-tree", "-r", "--name-only", "HEAD").trim().split("\n").sort();
    assert.deepEqual(dentro(), [".env.example", "a.txt"]);
    gs("add", "-f", ".env");
    gs("-c", "user.name=x", "-c", "user.email=x@x", "commit", "-qm", "levava a senha");
    assert.ok(dentro().includes(".env"));
    const nova = await createSnapshot(d, "nova");
    assert.ok(nova.ok);
    assert.deepEqual(dentro(), [".env.example", "a.txt"]);
    assert.equal(existsSync(join(d, ".env")), true, "o arquivo da pessoa fica onde está");
    const dif = await diffSnapshot(d, nova.ok ? nova.id : "");
    assert.deepEqual(dif.ok && dif.files, []);
    execFileSync("git", ["init", "-q"], { cwd: d });
    execFileSync("git", ["add", "-A"], { cwd: d });
    assert.doesNotMatch(execFileSync("git", ["ls-files"], { cwd: d, encoding: "utf8" }), /\.armes/);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
