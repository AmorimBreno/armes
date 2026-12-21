/**
 * Camada explícita de Git do projeto do usuário (`dir/.git`).
 *
 * REGRAS DE SEGURANÇA E ISOLAMENTO:
 * - Camada EXCLUSIVA da interface do usuário: NUNCA deve ser exposta como ferramenta aos agentes de IA.
 * - Isolamento TOTAL do repositório sombra `.armes/snapshots.git`: todas as variáveis de ambiente
 *   que redirecionam o Git (`GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`, etc.) são removidas antes
 *   de chamar `git`, e `GIT_CEILING_DIRECTORIES` impede escapar para repositórios em pastas pai.
 * - Execução sem shell (`execFile`, `windowsHide: true`) com `GIT_TERMINAL_PROMPT=0` para nunca
 *   travar esperando entrada interativa no Windows.
 * - Validação estrita de caminhos (contra travessia `..`, absolutos, null byte, flags `-`) e de
 *   nomes de branch.
 * - `gitPull` usa apenas `--ff-only` (sem merge silencioso); `gitPush` NUNCA usa `--force`.
 * - `core.fsmonitor`, diff externo e textconv ficam sempre desligados: a configuração da pasta não escolhe
 *   programa para rodar. Filtros e hooks não têm como desligar por aqui, então as rotas só chamam esta
 *   camada depois que o usuário confirma que confia na pasta (`src/server/git-api.ts`).
 * - URLs de remotos têm credenciais embutidas removidas antes de retornar.
 * - Nenhuma função lança exceção não tratada: todas retornam resultado estruturado `{ ok, ... }`.
 */
import { execFile } from "node:child_process";
import { access, constants, lstat, mkdir, open, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

export interface GitFileEntry {
  path: string;
  /** Código de status Git (ex.: "M", "A", "D", "R", "C", "UU"). */
  status: string;
  /** Caminho original em caso de rename/copy. */
  origPath?: string;
}

export interface GitCommitEntry {
  hash: string;
  subject: string;
  author: string;
  date: string;
}

export interface GitProjectStatus {
  ok: boolean;
  error?: string;
  gitDisponivel: boolean;
  isRepo: boolean;
  branch: string | null;
  detached?: boolean;
  headCommit?: string | null;
  upstream?: string | null;
  remote?: string | null;
  branches: string[];
  ahead: number;
  behind: number;
  staged: GitFileEntry[];
  modified: GitFileEntry[];
  untracked: string[];
  conflicted: GitFileEntry[];
  log: GitCommitEntry[];
}

export interface GitDiffResult {
  ok: boolean;
  error?: string;
  diff: string;
  truncated?: boolean;
  binary?: boolean;
  untracked?: boolean;
  path?: string;
}

export interface GitActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  output?: string;
  hash?: string;
  branch?: string;
}

const DEFAULT_MAX_DIFF_CHARS = 60_000;
const DEFAULT_TIMEOUT_MS = 15_000;
const REMOTE_TIMEOUT_MS = 30_000;
/** Commit roda os hooks do projeto (lint, testes), que passam fácil do prazo comum. */
const COMMIT_TIMEOUT_MS = 180_000;
const MAX_COMMIT_MSG_CHARS = 500;
const BINARY_CHECK_BYTES = 8_192;
const REQUIRED_IGNORE_ENTRIES = [".armes/", ".scratch/"] as const;

/** Variáveis `GIT_*` que podem redirecionar o repositório e contaminar o `.git` real com o sombra. */
const STRIP_GIT_ENV_VARS = new Set([
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_COMMON_DIR",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_NAMESPACE",
  "GIT_PREFIX",
  "GIT_SUPER_PREFIX",
  "GIT_SHALLOW_FILE",
  "GIT_GRAFT_FILE",
  "GIT_CEILING_DIRECTORIES",
  "GIT_DISCOVERY_ACROSS_FILESYSTEM",
  "GIT_CONFIG_PARAMETERS",
  "GIT_CONFIG_COUNT",
]);

const BRANCH_RE = /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,80}$/;

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function emptyStatus(overrides: Partial<GitProjectStatus> = {}): GitProjectStatus {
  return {
    ok: true,
    gitDisponivel: true,
    isRepo: false,
    branch: null,
    detached: false,
    headCommit: null,
    upstream: null,
    remote: null,
    branches: [],
    ahead: 0,
    behind: 0,
    staged: [],
    modified: [],
    untracked: [],
    conflicted: [],
    log: [],
    ...overrides,
  };
}

/** Valida estritamente um nome de branch Git. */
export function isValidBranchName(name: string): boolean {
  if (typeof name !== "string") return false;
  if (!BRANCH_RE.test(name)) return false;
  if (name.includes("..")) return false;
  if (name.includes("@{")) return false;
  if (name.includes("//")) return false;
  if (name.includes("/.")) return false;
  if (name.endsWith(".lock") || name.endsWith("/") || name.endsWith(".")) return false;
  return true;
}

/**
 * Remove credenciais embutidas (user:pass@ ou token@) de URLs de remotos Git antes de expor ao usuário/UI.
 */
export function sanitizeRemoteUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  // URLs com esquema (https://, http://, ssh://, git://, ftp://)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      if (u.protocol === "ssh:") {
        u.password = "";
      } else {
        u.username = "";
        u.password = "";
      }
      return u.toString().replace(/\/$/, trimmed.endsWith("/") ? "/" : "");
    } catch {
      // Fallback conservador se URL estiver malformada: mascara userinfo antes de '@'
      return trimmed.replace(/^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^/@]+@/, "$1");
    }
  }
  // Formato SCP com senha acidental: user:pass@host:org/repo.git -> user@host:org/repo.git
  const scpPass = /^([^/:@\s]+):([^@\s]+)@([^\s]+:.+)$/.exec(trimmed);
  if (scpPass) return `${scpPass[1]}@${scpPass[3]}`;
  return trimmed;
}

/** Mascara credenciais em URLs dentro de mensagens de saída/erro do Git. */
function sanitizeTextUrls(text: string): string {
  return text.replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^/\s@]+@/g, "$1");
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/**
 * Valida caminho relativo contra travessia (`..`), absolutos, null byte, controle e flags (`-`).
 * Retorna o caminho normalizado (POSIX) ou `null` se inválido.
 */
export function validateRelativePath(
  rawPath: string,
  projectDir: string,
  opts: { allowArmes?: boolean } = {},
): string | null {
  if (typeof rawPath !== "string") return null;
  if (rawPath.length === 0) return null;
  if (rawPath.includes("\0") || /[\r\n]/.test(rawPath)) return null;
  if (rawPath.startsWith("-")) return null;
  if (rawPath.startsWith("/") || rawPath.startsWith("\\")) return null;
  if (/^[a-zA-Z]:/.test(rawPath)) return null;
  if (isAbsolute(rawPath)) return null;

  const norm = rawPath.replace(/\\/g, "/").replace(/\/+$/, "");
  if (!norm || norm.startsWith("-")) return null;

  const segments = norm.split("/");
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg || seg === "." || seg === "..") return null;
    if (seg.toLowerCase() === ".git") return null;
    if (!opts.allowArmes && i === 0 && seg.toLowerCase() === ".armes") return null;
  }

  const root = resolve(projectDir);
  const resolved = resolve(root, ...segments);
  if (!isInside(root, resolved) || resolved === root) return null;
  return segments.join("/");
}

interface ExecGitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number | null;
  enoent: boolean;
  timedOut: boolean;
}

function buildSafeEnv(workTree: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (STRIP_GIT_ENV_VARS.has(key.toUpperCase())) delete env[key];
  }
  env.GIT_TERMINAL_PROMPT = "0";
  const parent = dirname(workTree);
  if (parent && parent !== workTree) {
    env.GIT_CEILING_DIRECTORIES = parent;
  }
  return env;
}

function execGit(
  cwd: string,
  args: string[],
  opts: { timeoutMs?: number; raw?: boolean } = {},
): Promise<ExecGitResult> {
  const workTree = resolve(cwd);
  const env = buildSafeEnv(workTree);
  const baseArgs = opts.raw
    ? []
    : ["-c", "core.quotepath=off", "-c", "core.longpaths=true", "-c", "core.fsmonitor=false"];
  const timeout = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return new Promise((res) => {
    execFile(
      "git",
      [...baseArgs, ...args],
      {
        cwd: workTree,
        env,
        timeout,
        maxBuffer: 64 * 1024 * 1024,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        const out = String(stdout ?? "");
        const errText = String(stderr ?? "");
        if (!err) {
          res({ ok: true, stdout: out, stderr: errText, code: 0, enoent: false, timedOut: false });
          return;
        }
        const e = err as NodeJS.ErrnoException & { killed?: boolean; signal?: string; code?: string | number };
        const enoent = e.code === "ENOENT";
        const timedOut = Boolean(e.killed && (e.signal === "SIGTERM" || e.code === "ETIMEDOUT"));
        const code = typeof e.code === "number" ? e.code : null;
        res({
          ok: false,
          stdout: out,
          stderr: errText || e.message,
          code,
          enoent,
          timedOut,
        });
      },
    );
  });
}

async function isGitAvailable(cwd: string): Promise<boolean> {
  const r = await execGit(cwd, ["--version"], { raw: true, timeoutMs: 5_000 });
  return r.ok && !r.enoent;
}

async function hasDotGit(projectDir: string): Promise<boolean> {
  try {
    const st = await lstat(join(resolve(projectDir), ".git"));
    return st.isDirectory() || st.isFile();
  } catch {
    return false;
  }
}

async function ensureDirExists(dir: string): Promise<string | null> {
  const root = resolve(dir);
  try {
    const st = await lstat(root);
    if (!st.isDirectory()) return `caminho não é um diretório: ${dir}`;
    await access(root, constants.R_OK);
    return null;
  } catch (e) {
    return `diretório indisponível: ${errMsg(e)}`;
  }
}

/** Extrai o restante da string após exatamente `count` espaços. */
function afterSpaces(record: string, count: number): string {
  let idx = -1;
  for (let n = 0; n < count; n++) {
    idx = record.indexOf(" ", idx + 1);
    if (idx === -1) return "";
  }
  return record.slice(idx + 1);
}

export interface ParsedPorcelainV2 {
  branch: string | null;
  detached: boolean;
  headCommit: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  staged: GitFileEntry[];
  modified: GitFileEntry[];
  untracked: string[];
  conflicted: GitFileEntry[];
}

/** Faz parse preciso de `git status --porcelain=v2 --branch -uall -z`. */
export function parsePorcelainV2Z(output: string): ParsedPorcelainV2 {
  const res: ParsedPorcelainV2 = {
    branch: null,
    detached: false,
    headCommit: null,
    upstream: null,
    ahead: 0,
    behind: 0,
    staged: [],
    modified: [],
    untracked: [],
    conflicted: [],
  };

  const records = output.split("\0");
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (!rec) continue;

    if (rec.startsWith("# ")) {
      if (rec.startsWith("# branch.oid ")) {
        const oid = rec.slice("# branch.oid ".length).trim();
        res.headCommit = oid && oid !== "(initial)" ? oid.slice(0, 7) : null;
      } else if (rec.startsWith("# branch.head ")) {
        const head = rec.slice("# branch.head ".length).trim();
        if (head === "(detached)") {
          res.branch = null;
          res.detached = true;
        } else {
          res.branch = head || null;
          res.detached = false;
        }
      } else if (rec.startsWith("# branch.upstream ")) {
        res.upstream = rec.slice("# branch.upstream ".length).trim() || null;
      } else if (rec.startsWith("# branch.ab ")) {
        const m = /^\+(\d+)\s+-(\d+)$/.exec(rec.slice("# branch.ab ".length).trim());
        if (m) {
          res.ahead = Number(m[1]);
          res.behind = Number(m[2]);
        }
      }
      continue;
    }

    if (rec.startsWith("1 ")) {
      const xy = rec.slice(2, 4);
      const path = afterSpaces(rec, 8);
      if (!path) continue;
      if (xy[0] && xy[0] !== ".") res.staged.push({ path, status: xy[0] });
      if (xy[1] && xy[1] !== ".") res.modified.push({ path, status: xy[1] });
      continue;
    }

    if (rec.startsWith("2 ")) {
      const xy = rec.slice(2, 4);
      const path = afterSpaces(rec, 9);
      const origPath = records[i + 1] ?? "";
      i++; // consome origPath (próximo token NUL-delimitado no modo -z)
      if (!path) continue;
      if (xy[0] && xy[0] !== ".") {
        res.staged.push({ path, status: xy[0], ...(origPath ? { origPath } : {}) });
      }
      if (xy[1] && xy[1] !== ".") res.modified.push({ path, status: xy[1] });
      continue;
    }

    if (rec.startsWith("u ")) {
      const xy = rec.slice(2, 4);
      const path = afterSpaces(rec, 10);
      if (path) res.conflicted.push({ path, status: xy });
      continue;
    }

    if (rec.startsWith("? ")) {
      const path = rec.slice(2);
      if (path) res.untracked.push(path);
    }
  }

  return res;
}

/** Consulta o status completo do repositório Git real do projeto. */
export async function gitStatus(dir: string): Promise<GitProjectStatus> {
  try {
    const dirErr = await ensureDirExists(dir);
    if (dirErr) {
      return emptyStatus({ ok: false, error: dirErr, gitDisponivel: false, isRepo: false });
    }
    const root = resolve(dir);
    const available = await isGitAvailable(root);
    if (!available) {
      return emptyStatus({ ok: true, gitDisponivel: false, isRepo: false });
    }
    if (!(await hasDotGit(root))) {
      return emptyStatus({ ok: true, gitDisponivel: true, isRepo: false });
    }

    const statusRes = await execGit(root, ["status", "--porcelain=v2", "--branch", "-uall", "-z"]);
    if (!statusRes.ok) {
      return emptyStatus({
        ok: false,
        gitDisponivel: true,
        isRepo: true,
        error: sanitizeTextUrls(statusRes.stderr.trim() || "falha ao ler git status"),
      });
    }

    const parsed = parsePorcelainV2Z(statusRes.stdout);

    const [branchesRes, remoteRes, logRes] = await Promise.all([
      execGit(root, ["branch", "--format=%(refname:short)"]),
      execGit(root, ["remote", "get-url", "origin"]),
      execGit(root, ["log", "-n", "15", "--pretty=format:%h%x1f%s%x1f%an%x1f%aI%x1e"]),
    ]);

    const branches = branchesRes.ok
      ? branchesRes.stdout.split(/\r?\n/).map((b) => b.trim()).filter(Boolean)
      : [];

    const remote = remoteRes.ok && remoteRes.stdout.trim()
      ? sanitizeRemoteUrl(remoteRes.stdout.trim())
      : null;

    const log: GitCommitEntry[] = logRes.ok
      ? logRes.stdout
          .split("\x1e")
          .map((r) => r.trim())
          .filter(Boolean)
          .map((r) => {
            const [hash = "", subject = "", author = "", date = ""] = r.split("\x1f");
            return { hash, subject, author, date };
          })
          .filter((e) => e.hash.length > 0)
      : [];

    return {
      ok: true,
      gitDisponivel: true,
      isRepo: true,
      branch: parsed.branch,
      detached: parsed.detached,
      headCommit: parsed.headCommit,
      upstream: parsed.upstream,
      remote,
      branches,
      ahead: parsed.ahead,
      behind: parsed.behind,
      staged: parsed.staged,
      modified: parsed.modified,
      untracked: parsed.untracked,
      conflicted: parsed.conflicted,
      log,
    };
  } catch (e) {
    return emptyStatus({ ok: false, error: errMsg(e), gitDisponivel: false, isRepo: false });
  }
}

function truncateDiff(text: string, maxChars: number): { diff: string; truncated: boolean } {
  if (text.length <= maxChars) return { diff: text, truncated: false };
  return { diff: text.slice(0, maxChars), truncated: true };
}

/** Gera preview seguro (formato unified diff) de arquivo untracked, recusando binários e links para fora. */
async function untrackedFilePreview(
  root: string,
  normPath: string,
  maxChars: number,
): Promise<GitDiffResult> {
  const fullPath = join(root, ...normPath.split("/"));
  let st;
  try {
    st = await lstat(fullPath);
  } catch {
    return { ok: true, diff: "", untracked: true, path: normPath };
  }
  if (st.isSymbolicLink()) {
    try {
      const [rootReal, fileReal] = await Promise.all([realpath(root), realpath(fullPath)]);
      if (!isInside(rootReal, fileReal)) {
        return { ok: false, error: `caminho aponta para fora do projeto: ${normPath}`, diff: "", path: normPath };
      }
      st = await lstat(fileReal);
    } catch {
      return { ok: false, error: `link simbólico inválido: ${normPath}`, diff: "", path: normPath };
    }
  } else {
    try {
      const [rootReal, fileReal] = await Promise.all([realpath(root), realpath(fullPath)]);
      if (!isInside(rootReal, fileReal)) {
        return { ok: false, error: `caminho sai da pasta do projeto: ${normPath}`, diff: "", path: normPath };
      }
    } catch {
      return { ok: false, error: `não foi possível resolver caminho: ${normPath}`, diff: "", path: normPath };
    }
  }
  if (!st.isFile()) {
    return { ok: true, diff: "", untracked: true, path: normPath };
  }

  // Lê amostra limitada para evitar OOM em arquivos enormes
  const maxBytes = Math.min(st.size, Math.max(maxChars * 4, 256 * 1024));
  let buf: Buffer;
  let exceededReadCap = st.size > maxBytes;
  if (maxBytes === 0) {
    buf = Buffer.alloc(0);
  } else {
    const fh = await open(fullPath, "r");
    try {
      buf = Buffer.allocUnsafe(maxBytes);
      const { bytesRead } = await fh.read(buf, 0, maxBytes, 0);
      buf = buf.subarray(0, bytesRead);
    } finally {
      await fh.close();
    }
  }

  const probeLen = Math.min(buf.length, BINARY_CHECK_BYTES);
  for (let i = 0; i < probeLen; i++) {
    if (buf[i] === 0) {
      return {
        ok: false,
        binary: true,
        untracked: true,
        path: normPath,
        diff: "",
        error: `arquivo binário recusado para preview: ${normPath}`,
      };
    }
  }

  const rawText = buf.toString("utf8").replace(/\r\n/g, "\n");
  const lines = rawText.length === 0 ? [] : rawText.endsWith("\n") ? rawText.slice(0, -1).split("\n") : rawText.split("\n");
  const header = `--- /dev/null\n+++ b/${normPath}\n@@ -0,0 +1,${lines.length} @@\n`;
  const body = lines.map((l) => `+${l}`).join("\n") + (lines.length > 0 ? "\n" : "");
  const full = header + body;
  const cut = truncateDiff(full, maxChars);
  return {
    ok: true,
    diff: cut.diff,
    truncated: cut.truncated || exceededReadCap,
    untracked: true,
    path: normPath,
  };
}

/** Obtém o diff (staged, unstaged ou preview seguro de untracked). */
export async function gitDiff(
  dir: string,
  opts: { path?: string; staged?: boolean; maxChars?: number } = {},
): Promise<GitDiffResult> {
  try {
    const dirErr = await ensureDirExists(dir);
    if (dirErr) return { ok: false, error: dirErr, diff: "" };
    const root = resolve(dir);
    if (!(await isGitAvailable(root))) return { ok: false, error: "git não encontrado no PATH", diff: "" };
    if (!(await hasDotGit(root))) return { ok: false, error: "diretório não é um repositório Git", diff: "" };

    const maxChars = Math.max(128, Math.floor(opts.maxChars ?? DEFAULT_MAX_DIFF_CHARS));
    const staged = Boolean(opts.staged);

    if (opts.path !== undefined) {
      const normPath = validateRelativePath(opts.path, root);
      if (!normPath) {
        return { ok: false, error: `caminho inválido para diff: ${opts.path}`, diff: "" };
      }

      if (!staged) {
        const [inIndex, inHead] = await Promise.all([
          execGit(root, ["ls-files", "--error-unmatch", "--", normPath]),
          execGit(root, ["cat-file", "-e", `HEAD:${normPath}`]),
        ]);
        if (!inIndex.ok && !inHead.ok) {
          return untrackedFilePreview(root, normPath, maxChars);
        }
      }

      const args = ["diff", "--no-color", "--no-ext-diff", "--no-textconv", ...(staged ? ["--cached"] : []), "--", normPath];
      const res = await execGit(root, args);
      if (!res.ok) {
        return {
          ok: false,
          error: sanitizeTextUrls(res.stderr.trim() || "falha ao obter diff"),
          diff: "",
          path: normPath,
        };
      }
      const cut = truncateDiff(res.stdout, maxChars);
      return { ok: true, diff: cut.diff, truncated: cut.truncated, untracked: false, path: normPath };
    }

    const args = ["diff", "--no-color", "--no-ext-diff", "--no-textconv", ...(staged ? ["--cached"] : [])];
    const res = await execGit(root, args);
    if (!res.ok) {
      return { ok: false, error: sanitizeTextUrls(res.stderr.trim() || "falha ao obter diff"), diff: "" };
    }
    const cut = truncateDiff(res.stdout, maxChars);
    return { ok: true, diff: cut.diff, truncated: cut.truncated };
  } catch (e) {
    return { ok: false, error: errMsg(e), diff: "" };
  }
}

/** Garante que `.armes/` e `.scratch/` estejam presentes no arquivo de ignore indicado. */
async function ensureIgnoreEntries(filePath: string, root: string): Promise<void> {
  const rootReal = await realpath(root);
  try {
    const st = await lstat(filePath);
    if (st.isSymbolicLink()) {
      const targetReal = await realpath(filePath);
      if (!isInside(rootReal, targetReal)) {
        throw new Error(`arquivo de ignore aponta para fora do projeto: ${filePath}`);
      }
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }

  let existing = "";
  try {
    existing = await readFile(filePath, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }

  const lines = existing
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));
  const normalized = new Set(lines.map((l) => l.replace(/^\/+/, "").replace(/\/+$/, "")));

  const missing: string[] = [];
  for (const entry of REQUIRED_IGNORE_ENTRIES) {
    const bare = entry.replace(/\/+$/, "");
    if (!normalized.has(bare)) missing.push(entry);
  }
  if (missing.length === 0) return;

  const prefix = existing.length === 0 ? "" : existing.endsWith("\n") ? existing : `${existing}\n`;
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${prefix}${missing.join("\n")}\n`, "utf8");
}

/**
 * Inicializa `.git` no diretório do projeto (default branch `main`) garantindo `.armes/` e `.scratch/`
 * no `.gitignore`. Nunca toca `.armes/snapshots.git`.
 */
export async function gitInit(
  dir: string,
  opts: { initialBranch?: string } = {},
): Promise<GitActionResult> {
  try {
    const dirErr = await ensureDirExists(dir);
    if (dirErr) return { ok: false, error: dirErr };
    const root = resolve(dir);
    await access(root, constants.W_OK);

    const branch = opts.initialBranch ?? "main";
    if (!isValidBranchName(branch)) {
      return { ok: false, error: `nome de branch inválido: ${branch}` };
    }
    if (!(await isGitAvailable(root))) {
      return { ok: false, error: "git não encontrado no PATH" };
    }

    const already = await hasDotGit(root);
    if (!already) {
      const res = await execGit(root, ["init", "-b", branch]);
      if (!res.ok) {
        // Fallback para versões muito antigas do Git sem `-b`
        const fallback = await execGit(root, ["init"]);
        if (!fallback.ok) {
          return { ok: false, error: sanitizeTextUrls(fallback.stderr.trim() || "falha ao executar git init") };
        }
        await execGit(root, ["symbolic-ref", "HEAD", `refs/heads/${branch}`]);
      }
    }

    await ensureIgnoreEntries(join(root, ".gitignore"), root);

    return {
      ok: true,
      branch: already ? undefined : branch,
      message: already
        ? "Repositório Git já inicializado (.gitignore verificado)"
        : `Repositório Git inicializado na branch ${branch}`,
    };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

/** Cria (`create: true`) ou alterna para uma branch local, com validação estrita do nome. */
export async function gitBranch(
  dir: string,
  input: { name: string; create?: boolean },
): Promise<GitActionResult> {
  try {
    const dirErr = await ensureDirExists(dir);
    if (dirErr) return { ok: false, error: dirErr };
    const root = resolve(dir);
    const name = input?.name;
    if (!isValidBranchName(name)) {
      return { ok: false, error: `nome de branch inválido: ${String(name ?? "")}` };
    }
    if (!(await isGitAvailable(root))) return { ok: false, error: "git não encontrado no PATH" };
    if (!(await hasDotGit(root))) return { ok: false, error: "diretório não é um repositório Git" };

    // o `--` final diz que o nome é branch: sem ele, um arquivo com o mesmo nome teria as mudanças descartadas
    const args = input.create ? ["checkout", "-b", name] : ["checkout", name, "--"];
    const res = await execGit(root, args);
    if (!res.ok) {
      return {
        ok: false,
        error: sanitizeTextUrls((res.stderr || res.stdout).trim() || `falha ao trocar para branch ${name}`),
      };
    }
    return {
      ok: true,
      branch: name,
      output: sanitizeTextUrls((res.stdout || res.stderr).trim()),
      message: input.create ? `Branch ${name} criada e ativada` : `Branch alterada para ${name}`,
    };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

/** Faz staging (opcional) e cria um commit no repositório real do projeto. */
export async function gitCommit(
  dir: string,
  input: { message: string; files?: string[]; stageAll?: boolean },
): Promise<GitActionResult> {
  try {
    const dirErr = await ensureDirExists(dir);
    if (dirErr) return { ok: false, error: dirErr };
    const root = resolve(dir);

    const rawMsg = typeof input?.message === "string" ? input.message.trim() : "";
    if (!rawMsg) return { ok: false, error: "mensagem de commit obrigatória" };
    if (rawMsg.length > MAX_COMMIT_MSG_CHARS) {
      return { ok: false, error: `mensagem de commit excede o limite de ${MAX_COMMIT_MSG_CHARS} caracteres` };
    }
    if (rawMsg.includes("\0")) return { ok: false, error: "mensagem de commit inválida" };

    if (!(await isGitAvailable(root))) return { ok: false, error: "git não encontrado no PATH" };
    if (!(await hasDotGit(root))) return { ok: false, error: "diretório não é um repositório Git" };

    // com arquivos escolhidos, só eles entram: o que já estava preparado fica para o próximo commit
    let soEstes: string[] = [];
    if (Array.isArray(input.files) && input.files.length > 0) {
      const validated: string[] = [];
      for (const f of input.files) {
        const norm = validateRelativePath(f, root);
        if (!norm) return { ok: false, error: `caminho inválido para staging: ${String(f)}` };
        validated.push(norm);
      }
      const st = await execGit(root, ["status", "--porcelain=v2", "-uall", "-z"]);
      const preparados = st.ok ? parsePorcelainV2Z(st.stdout).staged : [];
      const saiu = new Set(preparados.filter((f) => f.status === "D").map((f) => f.path));
      const adicionar = validated.filter((f) => !saiu.has(f));
      if (adicionar.length) {
        const addRes = await execGit(root, ["--literal-pathspecs", "add", "--", ...adicionar]);
        if (!addRes.ok) {
          return { ok: false, error: sanitizeTextUrls(addRes.stderr.trim() || "falha ao adicionar arquivos ao stage") };
        }
      }
      // arquivo renomeado: o nome antigo vai junto, senão a remoção dele sobra preparada
      const antigos = preparados.filter((f) => f.status === "R" && f.origPath && validated.includes(f.path)).map((f) => f.origPath!);
      soEstes = [...new Set([...validated, ...antigos])];
    } else if (input.stageAll) {
      // Garante que `.armes/` está ignorado antes de `git add -A` para nunca commitar o repo sombra
      const ignored = await execGit(root, ["check-ignore", "-q", "--", ".armes/"]);
      if (!ignored.ok) {
        const excludePathRes = await execGit(root, ["rev-parse", "--git-path", "info/exclude"]);
        const excludePath = excludePathRes.ok && excludePathRes.stdout.trim()
          ? resolve(root, excludePathRes.stdout.trim())
          : join(root, ".git", "info", "exclude");
        await ensureIgnoreEntries(excludePath, root);
      }
      const addRes = await execGit(root, ["add", "-A"]);
      if (!addRes.ok) {
        return { ok: false, error: sanitizeTextUrls(addRes.stderr.trim() || "falha ao adicionar alterações ao stage") };
      }
    }

    const commitRes = await execGit(
      root,
      soEstes.length ? ["--literal-pathspecs", "commit", "-m", rawMsg, "--only", "--", ...soEstes] : ["commit", "-m", rawMsg],
      { timeoutMs: COMMIT_TIMEOUT_MS },
    );
    if (!commitRes.ok) {
      if (commitRes.timedOut) return { ok: false, error: "O commit passou de 3 minutos e foi interrompido. Veja se um hook do projeto ficou travado." };
      const combined = `${commitRes.stderr}\n${commitRes.stdout}`;
      if (/author identity unknown|please tell me who you are|unable to auto-detect email|empty ident name/i.test(combined)) {
        return {
          ok: false,
          error:
            'Identidade Git (user.name e user.email) não configurada. Configure antes de commitar com: git config --global user.name "Seu Nome" e git config --global user.email "voce@exemplo.com".',
        };
      }
      if (/nothing to commit|nothing added to commit|no changes added to commit/i.test(combined)) {
        return { ok: false, error: "Nenhuma alteração preparada para commit." };
      }
      return {
        ok: false,
        error: sanitizeTextUrls((commitRes.stderr || commitRes.stdout).trim() || "falha ao criar commit"),
      };
    }

    const hashRes = await execGit(root, ["rev-parse", "--short", "HEAD"]);
    const hash = hashRes.ok ? hashRes.stdout.trim() : undefined;
    return {
      ok: true,
      hash,
      message: rawMsg,
      output: sanitizeTextUrls(commitRes.stdout.trim()),
    };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

/** Atualiza a branch atual a partir do remoto usando exclusivamente `--ff-only` (timeout 30s). */
export async function gitPull(dir: string): Promise<GitActionResult> {
  try {
    const dirErr = await ensureDirExists(dir);
    if (dirErr) return { ok: false, error: dirErr };
    const root = resolve(dir);
    if (!(await isGitAvailable(root))) return { ok: false, error: "git não encontrado no PATH" };
    if (!(await hasDotGit(root))) return { ok: false, error: "diretório não é um repositório Git" };

    const res = await execGit(root, ["pull", "--ff-only"], { timeoutMs: REMOTE_TIMEOUT_MS });
    if (!res.ok) {
      if (res.timedOut) {
        return { ok: false, error: "Tempo limite de 30s excedido ao executar git pull." };
      }
      return {
        ok: false,
        error: sanitizeTextUrls((res.stderr || res.stdout).trim() || "falha ao executar git pull --ff-only"),
      };
    }
    return {
      ok: true,
      output: sanitizeTextUrls((res.stdout || res.stderr).trim()),
      message: "Alterações recebidas com sucesso (fast-forward)",
    };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

/** Envia commits para o remoto (NUNCA usa `--force`, timeout 30s). */
export async function gitPush(
  dir: string,
  opts: { setUpstream?: boolean } = {},
): Promise<GitActionResult> {
  try {
    const dirErr = await ensureDirExists(dir);
    if (dirErr) return { ok: false, error: dirErr };
    const root = resolve(dir);
    if (!(await isGitAvailable(root))) return { ok: false, error: "git não encontrado no PATH" };
    if (!(await hasDotGit(root))) return { ok: false, error: "diretório não é um repositório Git" };

    let args = ["push"];
    if (opts.setUpstream) {
      const headRes = await execGit(root, ["symbolic-ref", "--short", "HEAD"]);
      const branch = headRes.ok ? headRes.stdout.trim() : "";
      if (!branch) {
        return { ok: false, error: "Não é possível definir upstream em estado HEAD destacado (detached HEAD)." };
      }
      if (!isValidBranchName(branch)) {
        return { ok: false, error: `nome de branch inválido: ${branch}` };
      }
      args = ["push", "-u", "origin", branch];
    }

    const res = await execGit(root, args, { timeoutMs: REMOTE_TIMEOUT_MS });
    if (!res.ok) {
      if (res.timedOut) {
        return { ok: false, error: "Tempo limite de 30s excedido ao executar git push." };
      }
      return {
        ok: false,
        error: sanitizeTextUrls((res.stderr || res.stdout).trim() || "falha ao executar git push"),
      };
    }
    return {
      ok: true,
      output: sanitizeTextUrls((res.stdout || res.stderr).trim()),
      message: "Alterações enviadas com sucesso",
    };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}
