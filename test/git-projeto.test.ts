import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  gitBranch,
  gitCommit,
  gitDiff,
  gitInit,
  gitPull,
  gitPush,
  gitStatus,
  isValidBranchName,
  parsePorcelainV2Z,
  sanitizeRemoteUrl,
} from "../src/workbench/git-projeto.js";
import { createSnapshot, listSnapshots, restoreSnapshot } from "../src/workbench/git-snapshot.js";

function tmp(prefix = "armes-gitproj-"): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function w(dir: string, rel: string, content: string | Buffer): void {
  const p = join(dir, rel);
  mkdirSync(join(p, ".."), { recursive: true });
  writeFileSync(p, content);
}

function g(dir: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd: dir, encoding: "utf8" });
}

function setLocalIdentity(dir: string, name = "Teste Armes", email = "teste@armes.local"): void {
  g(dir, "config", "user.name", name);
  g(dir, "config", "user.email", email);
}

test("gitStatus antes de git init devolve isRepo=false com campos vazios", async () => {
  const d = tmp();
  try {
    w(d, "readme.txt", "olá");
    const st = await gitStatus(d);
    assert.equal(st.ok, true);
    assert.equal(st.gitDisponivel, true);
    assert.equal(st.isRepo, false);
    assert.equal(st.branch, null);
    assert.deepEqual(st.branches, []);
    assert.equal(st.ahead, 0);
    assert.equal(st.behind, 0);
    assert.deepEqual(st.staged, []);
    assert.deepEqual(st.modified, []);
    assert.deepEqual(st.untracked, []);
    assert.deepEqual(st.conflicted, []);
    assert.deepEqual(st.log, []);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("gitInit cria .git (branch main), garante .armes/ e .scratch/ no .gitignore e isola .armes/snapshots.git", async () => {
  const d = tmp();
  try {
    w(d, "app.ts", "export const v = 1;\n");
    w(d, ".gitignore", "node_modules/\n");

    // 1. Cria snapshot sombra ANTES do gitInit
    const snap1 = await createSnapshot(d, "antes-git-init");
    assert.ok(snap1.ok);
    if (!snap1.ok) return;

    // 2. Inicializa o repo Git real do projeto
    const initRes = await gitInit(d);
    assert.ok(initRes.ok, initRes.error);
    assert.equal(existsSync(join(d, ".git")), true);
    assert.equal(existsSync(join(d, ".armes", "snapshots.git", "HEAD")), true);

    const gi = readFileSync(join(d, ".gitignore"), "utf8");
    assert.match(gi, /^node_modules\/$/m);
    assert.match(gi, /^\.armes\/$/m);
    assert.match(gi, /^\.scratch\/$/m);

    // Idempotência: chamar gitInit novamente não duplica entradas no .gitignore
    const initRes2 = await gitInit(d);
    assert.ok(initRes2.ok);
    const gi2 = readFileSync(join(d, ".gitignore"), "utf8");
    assert.equal(gi2, gi);

    // 3. Mesmo com GIT_DIR/GIT_WORK_TREE contaminados apontando para o repo sombra, git-projeto isola totalmente!
    setLocalIdentity(d);
    const prevGitDir = process.env.GIT_DIR;
    const prevWorkTree = process.env.GIT_WORK_TREE;
    process.env.GIT_DIR = join(d, ".armes", "snapshots.git");
    process.env.GIT_WORK_TREE = d;
    try {
      const stBefore = await gitStatus(d);
      assert.equal(stBefore.ok, true);
      assert.equal(stBefore.isRepo, true);
      assert.equal(stBefore.branch, "main");
      assert.ok(stBefore.untracked.includes("app.ts"));
      assert.equal(stBefore.untracked.some((p) => p.startsWith(".armes")), false);

      const c1 = await gitCommit(d, { message: "primeiro commit real", stageAll: true });
      assert.ok(c1.ok, c1.error);
      assert.ok(c1.hash && c1.hash.length >= 4);

      // Repo real NÃO contém `.armes/`
      const tracked = g(d, "ls-files");
      assert.doesNotMatch(tracked, /\.armes/);
      assert.match(tracked, /app\.ts/);

      const stAfter = await gitStatus(d);
      assert.equal(stAfter.ok, true);
      assert.equal(stAfter.log.length, 1);
      assert.equal(stAfter.log[0].subject, "primeiro commit real");
      assert.equal(stAfter.log[0].author, "Teste Armes");
      assert.ok(stAfter.log[0].date.includes("T"));
    } finally {
      if (prevGitDir === undefined) delete process.env.GIT_DIR;
      else process.env.GIT_DIR = prevGitDir;
      if (prevWorkTree === undefined) delete process.env.GIT_WORK_TREE;
      else process.env.GIT_WORK_TREE = prevWorkTree;
    }

    // 4. Repo sombra continua intacto com exatamente 1 snapshot e consegue restaurar sem corromper .git
    w(d, "app.ts", "export const v = 2;\n");
    const snap2 = await createSnapshot(d, "depois-commit");
    assert.ok(snap2.ok);
    const snaps = await listSnapshots(d);
    assert.ok(snaps.ok && snaps.snapshots.length === 2);
    assert.deepEqual(snaps.snapshots.map((s) => s.label), ["depois-commit", "antes-git-init"]);

    const restored = await restoreSnapshot(d, snap1.id);
    assert.ok(restored.ok);
    assert.equal(readFileSync(join(d, "app.ts"), "utf8"), "export const v = 1;\n");
    // O HEAD e histórico do .git real permanecem intocados!
    const stReal = await gitStatus(d);
    assert.equal(stReal.ok, true);
    assert.equal(stReal.log.length, 1);
    assert.equal(stReal.log[0].subject, "primeiro commit real");
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("status (staged/modified/untracked/detached), gitDiff (tracked/untracked/binário/recusa traversal e flags)", async () => {
  const d = tmp();
  try {
    assert.ok((await gitInit(d)).ok);
    setLocalIdentity(d);
    w(d, "a.txt", "linha 1\nlinha 2\n");
    w(d, "b.txt", "beta 1\n");
    assert.ok((await gitCommit(d, { message: "base", stageAll: true })).ok);

    // Modifica a.txt (staged + unstaged), modifica b.txt (unstaged), cria untracked texto e binário
    w(d, "a.txt", "linha 1\nlinha 2 staged\n");
    g(d, "add", "a.txt");
    w(d, "a.txt", "linha 1\nlinha 2 unstaged\n");
    w(d, "b.txt", "beta 2\n");
    w(d, "novo.txt", "conteudo novo\nsegunda linha\n");
    w(d, "grande.txt", "x".repeat(500) + "\n");
    w(d, "binario.dat", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02]));

    const st = await gitStatus(d);
    assert.equal(st.ok, true);
    assert.equal(st.staged.some((f) => f.path === "a.txt" && f.status === "M"), true);
    assert.equal(st.modified.some((f) => f.path === "a.txt" && f.status === "M"), true);
    assert.equal(st.modified.some((f) => f.path === "b.txt" && f.status === "M"), true);
    assert.equal(st.untracked.includes("novo.txt"), true);
    assert.equal(st.untracked.includes("binario.dat"), true);

    // Diff tracked unstaged
    const dUnstaged = await gitDiff(d, { path: "b.txt" });
    assert.equal(dUnstaged.ok, true);
    assert.equal(dUnstaged.untracked, false);
    assert.match(dUnstaged.diff, /-beta 1/);
    assert.match(dUnstaged.diff, /\+beta 2/);

    // Diff tracked staged
    const dStaged = await gitDiff(d, { path: "a.txt", staged: true });
    assert.equal(dStaged.ok, true);
    assert.match(dStaged.diff, /\+linha 2 staged/);

    // Diff untracked texto
    const dUntracked = await gitDiff(d, { path: "novo.txt" });
    assert.equal(dUntracked.ok, true);
    assert.equal(dUntracked.untracked, true);
    assert.match(dUntracked.diff, /\+\+\+ b\/novo\.txt/);
    assert.match(dUntracked.diff, /\+conteudo novo/);
    assert.match(dUntracked.diff, /\+segunda linha/);

    // Diff untracked respeita maxChars
    const dCut = await gitDiff(d, { path: "grande.txt", maxChars: 150 });
    assert.equal(dCut.ok, true);
    assert.equal(dCut.truncated, true);
    assert.equal(dCut.diff.length, 150);

    // Diff untracked binário é recusado
    const dBin = await gitDiff(d, { path: "binario.dat" });
    assert.equal(dBin.ok, false);
    assert.equal(dBin.binary, true);
    assert.equal(dBin.diff, "");

    // Recusa travessia, absoluto, null byte, flags e .git
    for (const bad of ["../fora.txt", "sub/../../fora.txt", "/etc/passwd", "C:\\Windows\\win.ini", "--no-index", "-p", "a\0b", ".git/config"]) {
      const r = await gitDiff(d, { path: bad });
      assert.equal(r.ok, false, `esperava recusa para caminho: ${bad}`);
      assert.equal(r.diff, "");
    }

    // Detached HEAD
    const headHash = g(d, "rev-parse", "HEAD").trim();
    g(d, "checkout", "--detach", headHash);
    const stDetached = await gitStatus(d);
    assert.equal(stDetached.ok, true);
    assert.equal(stDetached.detached, true);
    assert.equal(stDetached.branch, null);
    assert.equal(stDetached.headCommit, headHash.slice(0, 7));
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("gitBranch cria, troca e recusa nomes inválidos; gitCommit valida mensagem, files e ausência de identidade", async () => {
  const d = tmp();
  try {
    assert.ok((await gitInit(d)).ok);
    setLocalIdentity(d);
    w(d, "f1.txt", "1\n");
    w(d, "f2.txt", "2\n");

    // Validações de mensagem
    assert.equal((await gitCommit(d, { message: "   ", stageAll: true })).ok, false);
    assert.equal((await gitCommit(d, { message: "a".repeat(501), stageAll: true })).ok, false);
    // Validação de files
    assert.equal((await gitCommit(d, { message: "bad", files: ["../fora.txt"] })).ok, false);
    assert.equal((await gitCommit(d, { message: "bad", files: ["--all"] })).ok, false);

    // Staging seletivo com files
    const cSel = await gitCommit(d, { message: "so f1", files: ["f1.txt"] });
    assert.ok(cSel.ok, cSel.error);
    const st1 = await gitStatus(d);
    assert.equal(st1.untracked.includes("f2.txt"), true);
    assert.equal(st1.untracked.includes("f1.txt"), false);

    // Criar e trocar branch
    const brCreate = await gitBranch(d, { name: "feat/nova-tela", create: true });
    assert.ok(brCreate.ok, brCreate.error);
    const stBr = await gitStatus(d);
    assert.equal(stBr.branch, "feat/nova-tela");
    assert.ok(stBr.branches.includes("main"));
    assert.ok(stBr.branches.includes("feat/nova-tela"));

    const brSwitch = await gitBranch(d, { name: "main" });
    assert.ok(brSwitch.ok, brSwitch.error);
    assert.equal((await gitStatus(d)).branch, "main");

    // Nomes de branch inválidos recusados estritamente
    for (const bad of ["", "-flag", "--orphan", "feat..bar", "feat@{1}", "feat.lock", "feat/", "feat.", ".hidden", "a//b", "com espaco", "a".repeat(82)]) {
      assert.equal(isValidBranchName(bad), false, `isValidBranchName deveria rejeitar: ${bad}`);
      const r = await gitBranch(d, { name: bad, create: true });
      assert.equal(r.ok, false, `gitBranch deveria rejeitar: ${bad}`);
    }

    // Fallback amigável quando user.name / user.email não está configurado
    const dNoId = tmp("armes-noid-");
    const prevGlobal = process.env.GIT_CONFIG_GLOBAL;
    const prevNoSys = process.env.GIT_CONFIG_NOSYSTEM;
    try {
      assert.ok((await gitInit(dNoId)).ok);
      w(dNoId, "x.txt", "x\n");
      process.env.GIT_CONFIG_GLOBAL = process.platform === "win32" ? "NUL" : "/dev/null";
      process.env.GIT_CONFIG_NOSYSTEM = "1";
      const rNoId = await gitCommit(dNoId, { message: "sem identidade", stageAll: true });
      assert.equal(rNoId.ok, false);
      assert.match(rNoId.error ?? "", /user\.name/i);
      assert.match(rNoId.error ?? "", /user\.email/i);
    } finally {
      if (prevGlobal === undefined) delete process.env.GIT_CONFIG_GLOBAL;
      else process.env.GIT_CONFIG_GLOBAL = prevGlobal;
      if (prevNoSys === undefined) delete process.env.GIT_CONFIG_NOSYSTEM;
      else process.env.GIT_CONFIG_NOSYSTEM = prevNoSys;
      rmSync(dNoId, { recursive: true, force: true });
    }
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("gitCommit com stageAll garante que .armes/ é ignorado mesmo em repo criado fora do gitInit", async () => {
  const d = tmp();
  try {
    g(d, "init", "-q", "-b", "main");
    setLocalIdentity(d);
    w(d, "codigo.ts", "export const x = 1;\n");
    assert.ok((await createSnapshot(d, "snap")).ok);

    const res = await gitCommit(d, { message: "commit geral", stageAll: true });
    assert.ok(res.ok, res.error);
    const tracked = g(d, "ls-files");
    assert.match(tracked, /codigo\.ts/);
    assert.doesNotMatch(tracked, /\.armes/);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("sanitização de credenciais em URL de remoto, conflito real, limite de 15 commits no log e parsePorcelainV2Z", async () => {
  // Sanitização unitária de formatos diversos
  assert.equal(sanitizeRemoteUrl("https://usuario:senha_secreta@github.com/org/repo.git"), "https://github.com/org/repo.git");
  assert.equal(sanitizeRemoteUrl("https://ghp_token123456@github.com/org/repo.git"), "https://github.com/org/repo.git");
  assert.equal(sanitizeRemoteUrl("ssh://git:segredo@github.com/org/repo.git"), "ssh://git@github.com/org/repo.git");
  assert.equal(sanitizeRemoteUrl("git@github.com:org/repo.git"), "git@github.com:org/repo.git");
  assert.equal(sanitizeRemoteUrl("user:pass@github.com:org/repo.git"), "user@github.com:org/repo.git");

  // Parse de rename (entrada tipo 2 com -z) e conflito (entrada tipo u)
  const parsed = parsePorcelainV2Z(
    [
      "# branch.oid 1234567890abcdef",
      "# branch.head main",
      "# branch.upstream origin/main",
      "# branch.ab +2 -1",
      "2 R. N... 100644 100644 100644 abcdef0 abcdef1 R100 novo nome.txt",
      "antigo nome.txt",
      "u UU N... 100644 100644 100644 100644 h1 h2 h3 conflito.ts",
      "? solto com espaco.txt",
    ].join("\0") + "\0",
  );
  assert.equal(parsed.branch, "main");
  assert.equal(parsed.ahead, 2);
  assert.equal(parsed.behind, 1);
  assert.deepEqual(parsed.staged, [{ path: "novo nome.txt", status: "R", origPath: "antigo nome.txt" }]);
  assert.deepEqual(parsed.conflicted, [{ path: "conflito.ts", status: "UU" }]);
  assert.deepEqual(parsed.untracked, ["solto com espaco.txt"]);

  const d = tmp("armes-meta-");
  try {
    assert.ok((await gitInit(d)).ok);
    setLocalIdentity(d);
    g(d, "remote", "add", "origin", "https://bot:supersecret@example.com/team/app.git");

    // Cria 17 commits e verifica teto de 15 no log
    for (let i = 1; i <= 17; i++) {
      w(d, "cont.txt", `v${i}\n`);
      assert.ok((await gitCommit(d, { message: `commit ${i}`, stageAll: true })).ok);
    }
    const st = await gitStatus(d);
    assert.equal(st.ok, true);
    assert.equal(st.remote, "https://example.com/team/app.git");
    assert.doesNotMatch(st.remote ?? "", /supersecret|bot/);
    assert.equal(st.log.length, 15);
    assert.equal(st.log[0].subject, "commit 17");
    assert.equal(st.log[14].subject, "commit 3");

    // Cria conflito real de merge e verifica detecção em `conflicted`
    assert.ok((await gitBranch(d, { name: "ramo-b", create: true })).ok);
    w(d, "cont.txt", "versao ramo-b\n");
    assert.ok((await gitCommit(d, { message: "edit b", stageAll: true })).ok);

    assert.ok((await gitBranch(d, { name: "main" })).ok);
    w(d, "cont.txt", "versao main\n");
    assert.ok((await gitCommit(d, { message: "edit main", stageAll: true })).ok);

    try {
      g(d, "merge", "ramo-b");
    } catch {
      /* conflito esperado */
    }
    const stConf = await gitStatus(d);
    assert.equal(stConf.ok, true);
    assert.equal(stConf.conflicted.some((c) => c.path === "cont.txt" && c.status === "UU"), true);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("gitPush e gitPull contra bare repo local (ff-only, sem --force)", async () => {
  const base = tmp("armes-remote-");
  try {
    const bare = join(base, "origin.git");
    const repoA = join(base, "repo-a");
    const repoB = join(base, "repo-b");
    mkdirSync(bare, { recursive: true });
    mkdirSync(repoA, { recursive: true });

    g(bare, "init", "--bare", "-q", "-b", "main");
    assert.ok((await gitInit(repoA)).ok);
    setLocalIdentity(repoA);
    g(repoA, "remote", "add", "origin", bare);
    w(repoA, "hello.txt", "v1\n");
    assert.ok((await gitCommit(repoA, { message: "c1", stageAll: true })).ok);

    // Push com setUpstream
    const push1 = await gitPush(repoA, { setUpstream: true });
    assert.ok(push1.ok, push1.error);

    const stA = await gitStatus(repoA);
    assert.equal(stA.ok, true);
    assert.equal(stA.upstream, "origin/main");
    assert.equal(stA.ahead, 0);
    assert.equal(stA.behind, 0);
    assert.equal(stA.remote?.replace(/\\/g, "/"), bare.replace(/\\/g, "/"));

    // Clona repoB a partir do bare, cria commit c2 e faz push
    g(base, "clone", "-q", bare, repoB);
    setLocalIdentity(repoB);
    w(repoB, "hello.txt", "v2\n");
    assert.ok((await gitCommit(repoB, { message: "c2", stageAll: true })).ok);
    const pushB = await gitPush(repoB);
    assert.ok(pushB.ok, pushB.error);

    // repoA busca e puxa com --ff-only
    g(repoA, "fetch", "-q");
    const stBehind = await gitStatus(repoA);
    assert.equal(stBehind.behind, 1);

    const pullA = await gitPull(repoA);
    assert.ok(pullA.ok, pullA.error);
    assert.equal(readFileSync(join(repoA, "hello.txt"), "utf8").replace(/\r\n/g, "\n"), "v2\n");

    // Cria divergência: repoA e repoB fazem commits diferentes
    w(repoA, "a-only.txt", "lado A\n");
    assert.ok((await gitCommit(repoA, { message: "div-a", stageAll: true })).ok);

    w(repoB, "b-only.txt", "lado B\n");
    assert.ok((await gitCommit(repoB, { message: "div-b", stageAll: true })).ok);
    assert.ok((await gitPush(repoB)).ok);

    // gitPull em repoA deve FALHAR porque só permite --ff-only (nunca merge silencioso!)
    const pullDiv = await gitPull(repoA);
    assert.equal(pullDiv.ok, false);

    // gitPush em repoA deve FALHAR porque nunca usa --force!
    const pushDiv = await gitPush(repoA);
    assert.equal(pushDiv.ok, false);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
