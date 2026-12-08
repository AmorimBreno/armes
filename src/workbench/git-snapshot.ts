/**
 * Snapshots para desfazer edições do agente.
 *
 * Opção escolhida: REPOSITÓRIO SOMBRA em <projectDir>/.armes/snapshots.git, usado
 * com GIT_DIR e GIT_WORK_TREE separados. É a opção mais segura porque nunca toca
 * no .git do usuário (nem HEAD, nem índice, nem refs, nem config, nem objetos):
 * uma ref oculta no repo do usuário ainda mexeria no banco de objetos dele e
 * quebraria em pastas sem git. Aqui o mesmo código serve para pastas com e sem git.
 *
 * Regras:
 * - Ignora sempre .armes/, .git, node_modules/ e .scratch/ (info/exclude do repo
 *   sombra). Arquivos ignorados pelo .gitignore do projeto também não entram no
 *   snapshot e, portanto, não são restaurados nem apagados.
 * - A restauração não usa git reset: lê a árvore do snapshot no índice SOMBRA,
 *   apaga o que foi criado depois e reescreve os arquivos rastreados.
 * - Nenhuma função lança: todas devolvem { ok: false, error } em caso de falha
 *   (git ausente, pasta não gravável, id inválido).
 * - Git é chamado via execFile, sem shell.
 */
import { execFile } from "node:child_process";
import { mkdir, rm, rmdir, writeFile, access, constants } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface SnapshotInfo {
  id: string;
  label: string;
  date: string;
}

export interface DiffEntry {
  status: "added" | "modified" | "deleted" | "other";
  path: string;
}

const EXCLUDES = [".git", "/.armes/", "node_modules/", ".scratch/"];

function shadowDir(projectDir: string): string {
  return join(resolve(projectDir), ".armes", "snapshots.git");
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

interface GitCtx {
  gitDir: string;
  workTree: string;
  indexFile?: string;
}

function git(ctx: GitCtx, args: string[], opts: { allowFail?: boolean } = {}): Promise<string> {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith("GIT_") && k !== "GIT_EXEC_PATH") delete env[k];
  env.GIT_DIR = ctx.gitDir;
  env.GIT_WORK_TREE = ctx.workTree;
  if (ctx.indexFile) env.GIT_INDEX_FILE = ctx.indexFile;
  env.GIT_TERMINAL_PROMPT = "0";
  const base = [
    "-c", "core.autocrlf=false",
    "-c", "core.safecrlf=false",
    "-c", "core.quotepath=off",
    "-c", "core.longpaths=true",
    "-c", "commit.gpgsign=false",
    "-c", "gc.auto=0",
    "-c", "user.name=Armes",
    "-c", "user.email=armes@localhost",
  ];
  return new Promise((res, rej) => {
    execFile(
      "git",
      [...base, ...args],
      { env, cwd: ctx.workTree, maxBuffer: 256 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          if ((err as NodeJS.ErrnoException).code === "ENOENT") {
            rej(new Error("git não encontrado no PATH"));
          } else if (opts.allowFail) {
            res("");
          } else {
            rej(new Error(`git ${args[0]} falhou: ${String(stderr || err.message).trim()}`));
          }
          return;
        }
        res(String(stdout));
      },
    );
  });
}

async function ensureShadow(projectDir: string): Promise<GitCtx> {
  const workTree = resolve(projectDir);
  const gitDir = shadowDir(projectDir);
  const ctx: GitCtx = { gitDir, workTree };
  await access(workTree, constants.W_OK);
  await mkdir(dirname(gitDir), { recursive: true });
  let exists = true;
  try {
    await access(join(gitDir, "HEAD"), constants.R_OK);
  } catch {
    exists = false;
  }
  if (!exists) {
    await mkdir(gitDir, { recursive: true });
    await git(ctx, ["init", "--quiet"]);
  }
  await mkdir(join(gitDir, "info"), { recursive: true });
  await writeFile(join(gitDir, "info", "exclude"), EXCLUDES.join("\n") + "\n", "utf8");
  return ctx;
}

async function resolveId(ctx: GitCtx, id: string): Promise<string> {
  if (!/^[0-9a-fA-F]{4,64}$/.test(id)) throw new Error(`id de snapshot inválido: ${id}`);
  const out = (await git(ctx, ["rev-parse", "--verify", "--quiet", `${id}^{commit}`], { allowFail: true })).trim();
  if (!out) throw new Error(`snapshot não encontrado: ${id}`);
  return out;
}

async function existingShadow(projectDir: string): Promise<GitCtx> {
  const ctx: GitCtx = { gitDir: shadowDir(projectDir), workTree: resolve(projectDir) };
  try {
    await access(join(ctx.gitDir, "HEAD"), constants.R_OK);
  } catch {
    throw new Error("nenhum snapshot existe para esta pasta");
  }
  return ctx;
}

export async function createSnapshot(projectDir: string, label: string): Promise<Result<{ id: string; label: string }>> {
  try {
    const ctx = await ensureShadow(projectDir);
    await git(ctx, ["add", "-A", "--", "."]);
    const msg = (label || "snapshot").replace(/\0/g, "");
    await git(ctx, ["commit", "--quiet", "--allow-empty", "--no-verify", "-m", msg]);
    const id = (await git(ctx, ["rev-parse", "HEAD"])).trim();
    return { ok: true, id, label: msg };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function listSnapshots(projectDir: string): Promise<Result<{ snapshots: SnapshotInfo[] }>> {
  try {
    let ctx: GitCtx;
    try {
      ctx = await existingShadow(projectDir);
    } catch {
      return { ok: true, snapshots: [] };
    }
    const out = await git(ctx, ["log", "--format=%H%x1f%cI%x1f%s%x1e"], { allowFail: true });
    const snapshots = out
      .split("\x1e")
      .map((r) => r.trim())
      .filter(Boolean)
      .map((r) => {
        const [id, date, label] = r.split("\x1f");
        return { id, date, label: label ?? "" };
      });
    return { ok: true, snapshots };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function restoreSnapshot(
  projectDir: string,
  id: string,
): Promise<Result<{ restored: number; removed: number }>> {
  try {
    const ctx = await existingShadow(projectDir);
    const full = await resolveId(ctx, id);
    // Índice sombra := árvore do snapshot (não toca no índice do usuário).
    await git(ctx, ["read-tree", full]);
    const inSnap = (await git(ctx, ["ls-files", "-z"])).split("\0").filter(Boolean);
    const extras = (await git(ctx, ["ls-files", "-z", "--others", "--exclude-standard"]))
      .split("\0")
      .filter(Boolean);
    let removed = 0;
    const dirs = new Set<string>();
    for (const rel of extras) {
      await rm(join(ctx.workTree, rel), { force: true });
      removed++;
      dirs.add(dirname(rel));
    }
    await git(ctx, ["checkout-index", "-a", "-f"]);
    // Remove diretórios que ficaram vazios (do mais fundo para o mais raso).
    const all = new Set<string>();
    for (const d of dirs) {
      let cur = d;
      while (cur && cur !== "." && !all.has(cur)) {
        all.add(cur);
        cur = dirname(cur);
      }
    }
    for (const d of [...all].sort((a, b) => b.length - a.length)) {
      try {
        await rmdir(join(ctx.workTree, d));
      } catch {
        /* não vazio ou protegido: ignora */
      }
    }
    return { ok: true, restored: inSnap.length, removed };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function diffSnapshot(
  projectDir: string,
  id: string,
): Promise<Result<{ files: DiffEntry[]; patch: string }>> {
  let tmpIndex = "";
  try {
    const ctx = await existingShadow(projectDir);
    const full = await resolveId(ctx, id);
    // Índice temporário: estado atual da pasta, comparado com o snapshot.
    tmpIndex = join(ctx.gitDir, `index.diff-${process.pid}-${Date.now()}`);
    const tctx: GitCtx = { ...ctx, indexFile: tmpIndex };
    await git(tctx, ["add", "-A", "--", "."]);
    const ns = (await git(tctx, ["diff", "--cached", "--name-status", "-z", "--no-renames", full]))
      .split("\0")
      .filter(Boolean);
    const files: DiffEntry[] = [];
    for (let i = 0; i + 1 < ns.length; i += 2) {
      const s = ns[i];
      files.push({
        status: s === "A" ? "added" : s === "M" ? "modified" : s === "D" ? "deleted" : "other",
        path: ns[i + 1],
      });
    }
    const patch = await git(tctx, ["diff", "--cached", "--no-renames", "--no-color", full]);
    return { ok: true, files, patch };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  } finally {
    if (tmpIndex) await rm(tmpIndex, { force: true }).catch(() => {});
  }
}
