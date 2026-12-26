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
 *   snapshot e, portanto, não são restaurados nem apagados. As senhas (`.env*`) também ficam fora sem precisar de um
 *   `.gitignore` na pasta; uma regra da pessoa para elas no `.gitignore` vale mais.
 * - A restauração não usa git reset: lê a árvore do snapshot no índice SOMBRA,
 *   apaga o que foi criado depois e reescreve os arquivos rastreados.
 * - Nenhuma função lança: todas devolvem { ok: false, error } em caso de falha
 *   (git ausente, pasta não gravável, id inválido).
 * - Git é chamado via execFile, sem shell, sem config global/do sistema, com hooks e fsmonitor
 *   desligados (`core.hooksPath` = NUL) e com o `config` do repositório sombra regravado a cada uso:
 *   nada que o agente grave em `.armes/` consegue executar código no processo do núcleo.
 * - Links e junções (pontos de reparse) NUNCA são seguidos: o snapshot os exclui (não copia o
 *   conteúdo de fora), a restauração os remove sem entrar e recusa caminho cujo pai real saia da
 *   pasta do projeto.
 */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, rm, rmdir, writeFile, access, constants, lstat, readdir, realpath, unlink } from "node:fs/promises";
import { dirname, join, resolve, relative, isAbsolute } from "node:path";
import { IGNORE_DAS_SENHAS } from "../projects/files.js";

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

const EXCLUDES = [".git", "/.armes/", "node_modules/", ".scratch/", ...IGNORE_DAS_SENHAS];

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

const NULL_DEV = process.platform === "win32" ? "NUL" : "/dev/null";

/** Config fixa do repositório sombra: regravada a cada uso (o agente não consegue plantar filtros/aliases). */
const SAFE_CONFIG =
  `[core]\n\trepositoryformatversion = 0\n\tfilemode = ${process.platform !== "win32"}\n\tbare = false\n\tlogallrefupdates = true\n` +
  (process.platform === "win32" || process.platform === "darwin" ? "\tignorecase = true\n" : "");

function git(ctx: GitCtx, args: string[], opts: { allowFail?: boolean } = {}): Promise<string> {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith("GIT_") && k !== "GIT_EXEC_PATH") delete env[k];
  env.GIT_CONFIG_NOSYSTEM = "1";
  env.GIT_CONFIG_GLOBAL = NULL_DEV;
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
    "-c", `core.hooksPath=${NULL_DEV}`,
    "-c", "core.fsmonitor=false",
    "-c", "core.symlinks=false",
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
  // a pasta .armes/ se ignora sozinha: um `git init` feito por fora, sem .gitignore, não leva a cópia de segurança para o repositório
  await writeFile(join(dirname(gitDir), ".gitignore"), "*\n", { encoding: "utf8", flag: "wx" }).catch(() => {});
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
  await writeFile(join(gitDir, "config"), SAFE_CONFIG, "utf8");
  await writeExcludes(ctx, await findReparsePoints(workTree));
  return ctx;
}

// ---------- links e junções ----------

/** Nomes ignorados na varredura (os mesmos de EXCLUDES; `.armes` só na raiz). */
function skipName(name: string, atRoot: boolean): boolean {
  const n = name.toLowerCase().replace(/[. ]+$/, "");
  return n === ".git" || n === "node_modules" || n === ".scratch" || (atRoot && n === ".armes");
}

/** Lista (relativo, com "/") todo link simbólico/junção da pasta, sem entrar neles. */
export async function findReparsePoints(root: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string, rel: string) => {
    let ents;
    try {
      ents = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      if (skipName(e.name, rel === "")) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) out.push(r);
      else if (e.isDirectory()) await walk(join(dir, e.name), r);
    }
  };
  await walk(root, "");
  return out;
}

function escapeIgnore(rel: string): string {
  return "/" + rel.replace(/[\\*?[\]!#]/g, (c) => "\\" + c).replace(/ $/, "\\ ");
}

async function writeExcludes(ctx: GitCtx, reparse: string[]): Promise<void> {
  await mkdir(join(ctx.gitDir, "info"), { recursive: true });
  const lines = [...EXCLUDES, ...reparse.map(escapeIgnore)];
  await writeFile(join(ctx.gitDir, "info", "exclude"), lines.join("\n") + "\n", "utf8");
}

function inside(root: string, p: string): boolean {
  const r = relative(root, p);
  return r === "" || (!r.startsWith("..") && !isAbsolute(r));
}

/** Remove um caminho sem seguir link: link/junção é desligado (unlink), nunca percorrido. */
async function removeNoFollow(p: string): Promise<void> {
  let st;
  try {
    st = await lstat(p);
  } catch {
    return;
  }
  if (st.isSymbolicLink()) await unlink(p).catch(() => rmdir(p));
  else await rm(p, { force: true });
}

/**
 * Confere um caminho relativo antes de apagar/gravar: lstat de cada segmento. Se um segmento
 * intermediário é link/junção, remove o link (sem entrar) e devolve "reparse". Recusa (lança)
 * se o pai real sair da pasta.
 */
async function checkRel(root: string, rootReal: string, rel: string): Promise<"ok" | "reparse"> {
  const parts = rel.split("/").filter(Boolean);
  if (parts.some((p) => p === "..") || isAbsolute(rel)) throw new Error(`caminho recusado: ${rel}`);
  let cur = root;
  for (let i = 0; i < parts.length - 1; i++) {
    cur = join(cur, parts[i]);
    let st;
    try {
      st = await lstat(cur);
    } catch {
      return "ok"; // não existe: será criado como pasta real
    }
    if (st.isSymbolicLink()) {
      await removeNoFollow(cur);
      return "reparse";
    }
    if (!st.isDirectory()) return "ok";
  }
  let real: string;
  try {
    real = await realpath(dirname(join(root, ...parts)));
  } catch {
    return "ok";
  }
  if (!inside(rootReal, real)) throw new Error(`caminho sai da pasta do projeto: ${rel}`);
  return "ok";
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
  await writeFile(join(ctx.gitDir, "config"), SAFE_CONFIG, "utf8");
  return ctx;
}

/** Última cópia pedida em cada pasta: duas conversas na mesma pasta usam o mesmo repositório sombra, uma de cada vez. */
const naFila = new Map<string, Promise<unknown>>();

export function createSnapshot(projectDir: string, label: string): Promise<Result<{ id: string; label: string }>> {
  const chave = resolve(projectDir);
  const minha = (naFila.get(chave) ?? Promise.resolve()).then(() => criarSnapshot(projectDir, label));
  naFila.set(chave, minha);
  void minha.finally(() => naFila.get(chave) === minha && naFila.delete(chave));
  return minha;
}

/** O que entrou numa cópia antiga e hoje é ignorado sai do índice: senão a cópia segue levando o arquivo, e o diff o dá como apagado. */
async function soltarIgnorados(ctx: GitCtx): Promise<void> {
  const nomes = await git(ctx, ["ls-files", "-z", "-c", "-i", "--exclude-standard"]);
  if (!nomes) return;
  const lista = join(ctx.gitDir, `ignorados-${process.pid}-${randomUUID()}`);
  try {
    await writeFile(lista, nomes, "utf8");
    await git(ctx, ["--literal-pathspecs", "rm", "--cached", "--quiet", "-f", "--ignore-unmatch", `--pathspec-from-file=${lista}`, "--pathspec-file-nul"]);
  } finally {
    await rm(lista, { force: true }).catch(() => {});
  }
}

async function criarSnapshot(projectDir: string, label: string): Promise<Result<{ id: string; label: string }>> {
  try {
    const ctx = await ensureShadow(projectDir);
    await git(ctx, ["add", "-A", "--", "."]);
    await soltarIgnorados(ctx);
    const msg = (label || "snapshot").replace(/\0/g, "");
    await git(ctx, ["commit", "--quiet", "--allow-empty", "--no-verify", "-m", msg]);
    const id = (await git(ctx, ["rev-parse", "HEAD"])).trim();
    return { ok: true, id, label: msg };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

/** Os dois snapshots têm a mesma árvore (nada mudou na pasta entre eles)? `undefined` se não deu para conferir. */
export async function sameTree(projectDir: string, a: string, b: string): Promise<boolean | undefined> {
  try {
    const ctx = await existingShadow(projectDir);
    const ta = (await git(ctx, ["rev-parse", `${await resolveId(ctx, a)}^{tree}`])).trim();
    const tb = (await git(ctx, ["rev-parse", `${await resolveId(ctx, b)}^{tree}`])).trim();
    return ta === tb;
  } catch {
    return undefined;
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
    const rootReal = await realpath(ctx.workTree);
    let removed = 0;
    const dirs = new Set<string>();
    // 1) Links/junções são removidos (só o link; o destino nunca é percorrido nem tocado).
    for (const rel of await findReparsePoints(ctx.workTree)) {
      await removeNoFollow(join(ctx.workTree, ...rel.split("/")));
      removed++;
      dirs.add(dirname(rel));
    }
    await writeExcludes(ctx, []);
    // Índice sombra := árvore do snapshot (não toca no índice do usuário).
    await git(ctx, ["read-tree", full]);
    const inSnap = (await git(ctx, ["ls-files", "-z"])).split("\0").filter(Boolean);
    const extras = (await git(ctx, ["ls-files", "-z", "--others", "--exclude-standard"]))
      .split("\0")
      .filter(Boolean);
    for (const rel of extras) {
      if ((await checkRel(ctx.workTree, rootReal, rel)) === "reparse") continue;
      await removeNoFollow(join(ctx.workTree, ...rel.split("/")));
      removed++;
      dirs.add(dirname(rel));
    }
    // 2) Antes de reescrever: nenhum pai de arquivo do snapshot pode ser link nem sair da pasta.
    for (const rel of inSnap) await checkRel(ctx.workTree, rootReal, rel);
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
    await writeExcludes(ctx, await findReparsePoints(ctx.workTree));
    const full = await resolveId(ctx, id);
    // Índice temporário: estado atual da pasta, comparado com o snapshot. Nome sorteado: dois diffs no mesmo
    // milissegundo não podem dividir o índice.
    tmpIndex = join(ctx.gitDir, `index.diff-${process.pid}-${randomUUID()}`);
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
