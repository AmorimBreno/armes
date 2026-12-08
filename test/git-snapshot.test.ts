import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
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
