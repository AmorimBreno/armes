import { existsSync, mkdirSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * Permissões das ferramentas do agente (T5/T15). IMPORTANTE: isto NÃO é um sandbox de sistema operacional.
 * É uma política estática (caminhos resolvidos com realpath, análise do comando bash, variáveis de ambiente
 * limpas, tempo e saída limitados) que barra o óbvio e o acidental. Quem precisa de isolamento forte deve
 * rodar o agente em contêiner/VM. Ver docs/PERMISSOES.md (inclui os limites conhecidos da análise).
 */
export type Action = "allow" | "ask" | "deny";
export interface Decision { action: Action; reason: string }

export interface PermissionPolicy {
  tools: { read_file: Action; list_dir: Action; write_file: Action; edit_file: Action; bash: Action };
  bash: {
    /** primeiras palavras que exigem aprovação humana (ex.: rm, git push) */
    ask: string[];
    /** comandos sempre proibidos (rede, privilégio, destrutivos, leitura de segredos) */
    deny: string[];
    /** rede desligada por padrão: bloqueia os comandos de rede acima e /dev/tcp */
    network: boolean;
    timeoutMs: number;
    maxOutputBytes: number;
    /** variáveis de ambiente removidas do processo */
    scrubEnv: string[];
  };
  /**
   * Caminhos (relativos ao projeto) onde write_file e edit_file podem gravar. Entradas: arquivo exato (`a/b.ts`),
   * pasta (`src/` ou `src/**`) ou padrão com `*` (um nível) e `**` (vários). Ausente = qualquer lugar do projeto.
   * Vale só para as ferramentas de arquivo: o `bash` não é analisado por isto (ver docs/PERMISSOES.md).
   */
  writePaths?: string[];
  /** CONT-10: zona de exclusão (caminhos removidos/proibidos registrados no projeto, com motivo). */
  excludePaths?: { padrao: string; motivo: string }[];
}

/** `src/` e `src/**` valem a pasta inteira; `*` não atravessa `/`, `**` atravessa. */
export function matchWritePath(rel: string, patterns: readonly string[]): boolean {
  const norm = (s: string) => s.replace(/\\/g, "/").replace(/^\.\//, "");
  const r = norm(rel);
  return patterns.some((raw) => {
    let p = norm(raw);
    if (p.endsWith("/")) p += "**";
    const esc = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
    const re = p.split("**").map((seg) => seg.split("*").map(esc).join("[^/]*")).join(".*");
    return new RegExp(`^${re}$`).test(r);
  });
}

// ---------- protocolo de aprovação (ask) ----------

/** Pedido de aprovação humana emitido quando a política decide `ask`. */
export interface AskRequest {
  /** identificador único do pedido (vai para a auditoria e para a UI) */
  id: string;
  tool: string;
  args: Record<string, unknown>;
  /** motivo dado pela política (ex.: "comando exige aprovação: rm") */
  reason: string;
  /** hora do pedido (ms desde a época) */
  createdAt: number;
  /** quanto tempo o Workspace espera antes de negar sozinho */
  timeoutMs: number;
}
/** Resposta do humano. Qualquer coisa diferente de "allow" conta como negação. */
export type AskDecision = "allow" | "deny";
/**
 * Callback de aprovação. Recebe um `AbortSignal` que é abortado quando o pedido expira (para a UI fechar o diálogo).
 * Aceita `boolean` por compatibilidade com a versão anterior (true = allow).
 */
export type AskHandler = (req: AskRequest, signal: AbortSignal) => AskDecision | boolean | Promise<AskDecision | boolean>;
/** Quem fechou a decisão registrada na auditoria. */
export type DecidedBy = "policy" | "human" | "timeout" | "no_handler" | "error" | "sync_pending" | "aborted";
/** Tempo padrão de espera por uma resposta humana; ao esgotar, nega. */
export const DEFAULT_ASK_TIMEOUT_MS = 300_000;

const NETWORK = ["curl", "wget", "nc", "ncat", "netcat", "ssh", "scp", "sftp", "ftp", "tftp", "telnet", "rsync", "socat", "nslookup", "dig", "host", "whois", "ping", "ping6", "traceroute", "tracepath", "nmap", "aria2c", "lynx", "w3m", "links", "http", "https", "xh", "httpie", "smbclient", "sendmail", "mail", "mutt", "invoke-webrequest", "iwr", "irm", "invoke-restmethod", "certutil", "bitsadmin", "bunx", "pipx", "uvx"];
const PRIVILEGE = ["sudo", "su", "doas", "runas", "pkexec", "chown", "chmod", "chgrp", "chattr", "setcap", "mount", "umount", "chroot", "nsenter", "unshare", "setx", "reg", "schtasks", "crontab", "at", "systemctl", "systemd-run", "service", "apt", "apt-get", "yum", "dnf", "apk", "pacman", "zypper", "brew", "choco", "winget", "scoop", "snap", "flatpak"];
const DESTRUCTIVE = ["mkfs", "dd", "shutdown", "reboot", "halt", "poweroff", "format", "diskpart", "del", "rd", "rmdir", "killall", "pkill", "kill", "taskkill", "shred", "wipefs"];
const SECRETS = ["printenv", "env", "set", "export", "declare", "typeset", "compgen", "gh", "aws", "gcloud", "az", "docker", "podman", "kubectl", "gpg", "ssh-keygen", "ssh-add", "keyctl", "security", "secret-tool", "pass"];
const SHELLS = ["bash", "sh", "zsh", "dash", "ksh", "fish", "csh", "tcsh", "pwsh", "powershell", "cmd", "eval", "source", ".", "exec", "xargs", "nohup", "setsid", "script", "busybox", "wsl", "trap", "enable", "fc", "watch", "parallel", "strace", "ltrace", "gdb", "expect", "vi", "vim", "nvim", "view", "ex", "ed", "emacs", "nano", "start", "explorer", "rundll32", "regsvr32", "mshta", "cscript", "wscript"];

export const DEFAULT_POLICY: PermissionPolicy = {
  tools: { read_file: "allow", list_dir: "allow", write_file: "allow", edit_file: "allow", bash: "allow" },
  bash: {
    ask: ["rm", "mv", "cp", "git", "npm", "npx", "pnpm", "yarn", "pip", "pip3"],
    deny: [...PRIVILEGE, ...DESTRUCTIVE, ...SECRETS, ...SHELLS],
    network: false,
    timeoutMs: 120_000,
    maxOutputBytes: 1_000_000,
    scrubEnv: ["OPENROUTER_API_KEY", "TAVILY_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GITHUB_TOKEN", "GH_TOKEN", "AWS_SECRET_ACCESS_KEY", "AWS_ACCESS_KEY_ID", "NODE_TEST_CONTEXT"],
  },
};

// ---------- caminhos ----------

/** Resolve `p` a partir de `base` (já real e dentro de `rootReal`). Segue links simbólicos do trecho existente. Lança se escapar. */
function resolveFrom(rootReal: string, base: string, p: string): string {
  if (p.includes("\0")) throw new Error("caminho inválido (byte nulo)");
  const full = resolve(base, p);
  // realpath do trecho que já existe; o resto (arquivo novo) é anexado depois
  let probe = full;
  const tail: string[] = [];
  while (!existsSync(probe)) {
    const up = dirname(probe);
    if (up === probe) break;
    tail.unshift(basename(probe));
    probe = up;
  }
  let real: string;
  try { real = resolve(realpathSync(probe), ...tail); } catch { real = full; }
  if (!isInside(rootReal, real)) throw new Error("caminho fora do espaço de trabalho");
  return real;
}

/** Resolve `p` dentro de `root`. Segue links simbólicos (realpath do ancestral existente mais próximo). Lança se escapar. */
export function resolveInside(root: string, p: string): string {
  if (p.includes("\0")) throw new Error("caminho inválido (byte nulo)");
  const rootReal = realpathSync(root);
  return resolveFrom(rootReal, rootReal, p);
}

/** `child` está em `root` (ou é ele)? Em outra unidade do Windows `relative` devolve um caminho absoluto. */
export function isInside(root: string, child: string): boolean {
  const rel = relative(root, child);
  if (rel === "") return true;
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep) && !rel.startsWith("../");
}

/** Caminho absoluto no estilo Windows (`C:\`, `C:/`, `C:` sozinho ou UNC `\\servidor`). Tratado em QUALQUER plataforma. */
export function isWindowsAbsolute(p: string): boolean {
  return /^[A-Za-z]:([\\/]|$)/.test(p) || /^\\\\/.test(p);
}

// ---------- comandos bash: tokenização ----------

/** Comando simples depois da tokenização. */
interface SimpleCmd {
  words: string[];
  /** recebe a saída de outro comando por `|` */
  piped: boolean;
  /** está dentro de `$(...)`, crase ou `<(...)`: a saída vira argumento de outro comando */
  inSub: boolean;
  /** corpo de here-doc (`<<EOF`) ou here-string (`<<<`) que vai para a entrada padrão */
  stdin: string | null;
}

/** Marcadores internos que nunca aparecem em comandos reais (o comando com \0 é barrado antes). */
const REDIR_OUT = "\0>";
const REDIR_IN = "\0<";
const HERESTRING = "\0<<<";
/** Resultado de substituição de comando: valor desconhecido na análise estática. */
const SUB = "$__SUB__";

function decodeAnsiC(s: string): string {
  return s.replace(/\\(x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{1,4}|U[0-9a-fA-F]{1,8}|[0-7]{1,3}|c.|.)/gs, (_, e: string) => {
    const k = e[0];
    if (k === "x" || k === "u" || k === "U") return String.fromCodePoint(parseInt(e.slice(1), 16));
    if (/[0-7]/.test(k)) return String.fromCharCode(parseInt(e, 8));
    if (k === "c") return String.fromCharCode(e.charCodeAt(1) & 31);
    return ({ n: "\n", t: "\t", r: "\r", a: "\x07", b: "\b", e: "\x1b", E: "\x1b", f: "\f", v: "\v" } as Record<string, string>)[k] ?? k;
  });
}

/** Lê `$(...)` ou `<(...)` a partir do índice do `(`; devolve o conteúdo e o índice depois do `)` correspondente. */
function readParen(cmd: string, open: number): { inner: string; end: number } {
  let depth = 0;
  let q: string | null = null;
  for (let i = open; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { if (c === "\\" && q === '"') { i++; continue; } if (c === q) q = null; continue; }
    if (c === "\\") { i++; continue; }
    if (c === "'" || c === '"') { q = c; continue; }
    if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return { inner: cmd.slice(open + 1, i), end: i + 1 };
  }
  return { inner: cmd.slice(open + 1), end: cmd.length };
}

function readBacktick(cmd: string, open: number): { inner: string; end: number } {
  for (let i = open + 1; i < cmd.length; i++) {
    if (cmd[i] === "\\") { i++; continue; }
    if (cmd[i] === "`") return { inner: cmd.slice(open + 1, i), end: i + 1 };
  }
  return { inner: cmd.slice(open + 1), end: cmd.length };
}

/** Substituições `$(...)` e crase dentro de um texto (corpo de here-doc sem aspas). */
function substitutionsIn(text: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") { i++; continue; }
    if (text[i] === "$" && text[i + 1] === "(") { const r = readParen(text, i + 1); out.push(r.inner); i = r.end - 1; }
    else if (text[i] === "`") { const r = readBacktick(text, i); out.push(r.inner); i = r.end - 1; }
  }
  return out;
}

/**
 * Divide o comando em comandos simples por ; & | && || quebra de linha, grupos e subshells.
 * Respeita aspas simples, duplas e ANSI-C (`$'\x2f'` é decodificado), barra invertida, here-doc e here-string.
 * O conteúdo de `$(...)`, crase e `<(...)` vira comando próprio (marcado `inSub`) e o lugar dele vira `$__SUB__`.
 */
function tokenize(cmd: string, inSub = false, depth = 0): SimpleCmd[] {
  const out: SimpleCmd[] = [];
  let cur: SimpleCmd = { words: [], piped: false, inSub, stdin: null };
  let tok = "";
  let has = false;
  const heredocs: { delim: string; strip: boolean; quoted: boolean; target: SimpleCmd }[] = [];
  const pushTok = () => { if (has) cur.words.push(tok); tok = ""; has = false; };
  const pushCmd = (piped = false) => { pushTok(); if (cur.words.length || cur.stdin !== null) out.push(cur); cur = { words: [], piped, inSub, stdin: null }; };
  const sub = (inner: string) => { if (depth < 8) out.push(...tokenize(inner, true, depth + 1)); tok += SUB; has = true; };
  const isWs = (c: string | undefined) => c === undefined || c === " " || c === "\t" || c === "\n";
  let i = 0;
  while (i < cmd.length) {
    const c = cmd[i];
    if (c === "'") { const j = cmd.indexOf("'", i + 1); const end = j < 0 ? cmd.length : j; tok += cmd.slice(i + 1, end); has = true; i = end + 1; continue; }
    if (c === "$" && cmd[i + 1] === "'") {
      let j = i + 2; let raw = "";
      while (j < cmd.length && cmd[j] !== "'") { if (cmd[j] === "\\" && j + 1 < cmd.length) { raw += cmd[j] + cmd[j + 1]; j += 2; continue; } raw += cmd[j++]; }
      tok += decodeAnsiC(raw); has = true; i = j + 1; continue;
    }
    if (c === '"' || (c === "$" && cmd[i + 1] === '"')) {
      i += c === "$" ? 2 : 1; has = true;
      while (i < cmd.length && cmd[i] !== '"') {
        const d = cmd[i];
        if (d === "\\" && i + 1 < cmd.length) { if ('$`"\\\n'.includes(cmd[i + 1])) { if (cmd[i + 1] !== "\n") tok += cmd[i + 1]; } else tok += d + cmd[i + 1]; i += 2; continue; }
        if (d === "$" && cmd[i + 1] === "(") { const r = readParen(cmd, i + 1); sub(r.inner); i = r.end; continue; }
        if (d === "`") { const r = readBacktick(cmd, i); sub(r.inner); i = r.end; continue; }
        tok += d; i++;
      }
      i++; continue;
    }
    if (c === "\\") { if (cmd[i + 1] === "\n") { i += 2; continue; } if (i + 1 < cmd.length) { tok += cmd[i + 1]; has = true; } i += 2; continue; }
    if (c === "$" && cmd[i + 1] === "(") { const r = readParen(cmd, i + 1); sub(r.inner); i = r.end; continue; }
    if (c === "`") { const r = readBacktick(cmd, i); sub(r.inner); i = r.end; continue; }
    if ((c === "<" || c === ">") && cmd[i + 1] === "(") { pushTok(); const r = readParen(cmd, i + 1); sub(r.inner); pushTok(); i = r.end; continue; }
    if (c === "\n") {
      pushCmd();
      i++;
      // corpos de here-doc começam na linha seguinte
      for (const h of heredocs.splice(0)) {
        const lines: string[] = [];
        while (i < cmd.length) {
          let e = cmd.indexOf("\n", i); if (e < 0) e = cmd.length;
          const line = cmd.slice(i, e);
          i = e + 1;
          if ((h.strip ? line.replace(/^\t+/, "") : line) === h.delim) break;
          lines.push(line);
        }
        const body = lines.join("\n");
        h.target.stdin = (h.target.stdin ?? "") + body;
        if (!h.quoted) for (const s of substitutionsIn(body)) if (depth < 8) out.push(...tokenize(s, true, depth + 1));
      }
      continue;
    }
    if (c === "&" && cmd[i + 1] === ">") { pushTok(); cur.words.push(REDIR_OUT); i += cmd[i + 2] === ">" ? 3 : 2; continue; }
    if (c === ";" || c === "&" || c === "|" || c === "(" || c === ")") {
      const piped = c === "|" && cmd[i + 1] !== "|";
      if ((c === "|" || c === "&" || c === ";") && cmd[i + 1] === c) i++;
      else if (c === "|" && cmd[i + 1] === "&") i++;
      pushCmd(piped); i++; continue;
    }
    // { e } só agrupam quando são palavras isoladas; senão fazem parte da palavra (expansão de chaves)
    if ((c === "{" || c === "}") && !has && isWs(cmd[i + 1] === ";" ? undefined : cmd[i + 1])) { pushCmd(); i++; continue; }
    if (c === ">" || c === "<") {
      if (/^\d+$/.test(tok)) { tok = ""; has = false; } // descritor (2>) não é argumento
      pushTok();
      if (c === "<" && cmd.startsWith("<<<", i)) { cur.words.push(HERESTRING); i += 3; continue; }
      if (c === "<" && cmd[i + 1] === "<") {
        i += 2; const strip = cmd[i] === "-"; if (strip) i++;
        while (cmd[i] === " " || cmd[i] === "\t") i++;
        let delim = ""; let quoted = false;
        while (i < cmd.length && !isWs(cmd[i]) && !";|&<>()".includes(cmd[i])) {
          if (cmd[i] === "'" || cmd[i] === '"') { quoted = true; const q = cmd[i]; const j = cmd.indexOf(q, i + 1); const e = j < 0 ? cmd.length : j; delim += cmd.slice(i + 1, e); i = e + 1; continue; }
          if (cmd[i] === "\\") { quoted = true; i++; }
          delim += cmd[i++] ?? "";
        }
        heredocs.push({ delim, strip, quoted, target: cur });
        if (cur.stdin === null) cur.stdin = "";
        continue;
      }
      i++;
      if (cmd[i] === ">" || cmd[i] === "|") i++; // >> e >|
      if (c === "<" && cmd[i] === ">") i++; // <>
      if (cmd[i] === "&") { // >&2, <&0, >&- : duplicação de descritor, sem alvo
        i++; while (/[0-9-]/.test(cmd[i] ?? "")) i++;
        continue;
      }
      cur.words.push(c === ">" ? REDIR_OUT : REDIR_IN);
      continue;
    }
    if (c === " " || c === "\t" || c === "\r") { pushTok(); i++; continue; }
    tok += c; has = true; i++;
  }
  pushCmd();
  // corpo de here-doc sem quebra de linha depois: fica vazio
  return out;
}

/** Expansão de chaves `{a,b}` (como o bash faz antes de executar). Limitada para não explodir. */
function expandBraces(w: string, limit = 64): string[] {
  let depth = 0; let start = -1;
  for (let i = 0; i < w.length; i++) {
    if (w[i] === "{") { if (depth++ === 0) start = i; }
    else if (w[i] === "}" && depth > 0 && --depth === 0) {
      const inner = w.slice(start + 1, i);
      const parts: string[] = []; let d = 0; let last = 0;
      for (let j = 0; j < inner.length; j++) {
        if (inner[j] === "{") d++; else if (inner[j] === "}") d--;
        else if (inner[j] === "," && d === 0) { parts.push(inner.slice(last, j)); last = j + 1; }
      }
      if (!parts.length) continue; // {x} ou {1..3}: deixa como está
      parts.push(inner.slice(last));
      const pre = w.slice(0, start); const post = w.slice(i + 1);
      const res: string[] = [];
      for (const p of parts) for (const e of expandBraces(pre + p + post, limit)) { if (res.length >= limit) return res; res.push(e); }
      return res;
    }
  }
  return [w];
}

const INVISIBLE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/g;
/** Normaliza homóglifos de compatibilidade (／ → /, ｃ → c, ．． → ..) e remove caracteres invisíveis. */
function normalizeWord(w: string): string { return w.normalize("NFKC").replace(INVISIBLE, ""); }

// ---------- comandos bash: regras ----------

const ENV_ASSIGN = /^([A-Za-z_][A-Za-z0-9_]*)\+?=/;
const WRAPPERS = new Set(["command", "builtin", "time", "nice", "ionice", "chrt", "taskset", "timeout", "stdbuf", "coproc", "!", "then", "do", "else", "elif", "if", "while", "until"]);
/** Variáveis de ambiente que mudam o que o shell/interpretador executa: atribuir é proibido. */
const DANGEROUS_ENV = /^(LD_\w+|DYLD_\w+|BASH_ENV|ENV|BASH_FUNC_.*|PROMPT_COMMAND|PS4|SHELLOPTS|BASHOPTS|IFS|CDPATH|GLOBIGNORE|NODE_OPTIONS|PYTHONSTARTUP|PYTHONINSPECT|PERL5OPT|PERL5DB|RUBYOPT|JAVA_TOOL_OPTIONS|_JAVA_OPTIONS|GIT_(?!AUTHOR_|COMMITTER_|PAGER$)\w+|SSH_\w+|npm_config_\w+|NPM_CONFIG_\w+|[a-z]*_proxy|[A-Z]*_PROXY|HOME|USERPROFILE|TMPDIR|XDG_\w+)$/;
/** Variáveis que só podem receber um valor inofensivo (paginador/editor). */
const PAGER_ENV = /^(GIT_PAGER|PAGER|EDITOR|VISUAL|MANPAGER|SYSTEMD_PAGER|LESSOPEN|LESSCLOSE)$/;
/** Comandos que transformam texto: dentro de `$(...)` geram um argumento que a análise não enxerga (ofuscação). */
const TRANSFORMERS = new Set(["base64", "base32", "basenc", "xxd", "od", "hexdump", "openssl", "rev", "tr", "sed", "awk", "gawk", "mawk", "nawk", "perl", "ruby", "python", "node", "nodejs", "php", "iconv", "uudecode", "zcat", "gunzip", "gzip", "bzcat", "xzcat", "printf"]);
const SAFE_ABSOLUTE = new Set(["/dev/null", "/dev/stdin", "/dev/stdout", "/dev/stderr", "/dev/zero", "/dev/urandom", "/dev/random", "NUL", "nul"]);
/** Arquivos de segredo (nome ou caminho). */
const SECRET_FILE = /(^|[\\/])\.env(\.|$)|id_rsa|id_ed25519|id_ecdsa|id_dsa|\.npmrc$|\.netrc$|\.pgpass$|\.pypirc$|\.git-credentials$|credentials(\.json)?$|\.aws([\\/]|$)|\.ssh([\\/]|$)|\.gnupg([\\/]|$)|\.kube[\\/]config|\.docker[\\/]config\.json|\.pem$|\.p12$|\.pfx$/i;
/** Variável com segredo citada no comando (expansão `$X`/`${X}`, inclusive indireta `${!X}`). */
const SECRET_VAR = /\$\{!|\$\{?[A-Za-z0-9_]*(KEY|TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|CREDENTIAL|PRIVATE|COOKIE)[A-Za-z0-9_]*|\$\{?[a-z0-9_]*_(key|token|secret|password|passwd)\b/;
/** Variáveis que apontam para fora do espaço de trabalho. */
const OUTSIDE_VAR = /\$\{?(HOME|USERPROFILE|APPDATA|LOCALAPPDATA|PROGRAMDATA|ProgramData|ProgramFiles|TMP|TEMP|TMPDIR|OLDPWD|XDG_\w+|SYSTEMROOT|SystemRoot|WINDIR|windir|MSYSTEM_PREFIX)\b|%[A-Za-z_][A-Za-z0-9_()]+%/;
/** `.git/hooks`, `.git/config` e `.git/info` executam código no próximo comando git: não podem ser tocados pelo bash. */
const GIT_INTERNALS = /(^|\/)\.git\/(hooks|config|info)(\/|$)/;

/**
 * Normaliza um caminho relativo para comparar com nomes protegidos como o Windows compara:
 * minúsculas, sem ponto/espaço no fim de cada segmento e sem fluxo NTFS (`.git::$INDEX_ALLOCATION`).
 * `.GIT/hooks`, `.git./config` e `.Armes/x` viram `.git/hooks`, `.git/config` e `.armes/x`.
 */
export function normProtected(rel: string): string {
  return rel
    .replace(/\\/g, "/")
    .split("/")
    .map((s) => s.toLowerCase().replace(/:.*$/, "").replace(/[. ]+$/, (m) => (s === "." || s === ".." ? m : "")))
    .join("/");
}
/** Modelos de `.env` sem segredo, feitos para ir ao repositório. Só o nome sai da conta: a pasta continua valendo (`.ssh/.env.example`). */
const ENV_DE_EXEMPLO = /(^|[\\/])\.env\.(example|sample|template)$/i;
/**
 * `p` é um arquivo de segredo? Para as ferramentas de arquivo do chat (o bash usa SECRET_FILE direto, sem as exceções).
 * Confere também o caminho como o Windows o abre: `.env::$DATA` e `.env ` são o mesmo arquivo que `.env`.
 */
export function arquivoDeSegredo(p: string): boolean {
  return [p, normProtected(p)].some((c) => SECRET_FILE.test(c.replace(ENV_DE_EXEMPLO, "$1")));
}
/** `.armes/` (snapshots, histórico, hooks do repositório sombra) não pode ser tocado pelo agente. */
const ARMES_DIR = /(^|\/)\.armes(\/|$)/;
/** Motivo da recusa se `rel` (relativo à raiz) é interno do git ou do Armes; `write` protege o `.git` inteiro. */
export function protectedPath(rel: string, write: boolean): string | null {
  const n = normProtected(rel);
  if (ARMES_DIR.test(n)) return "pasta interna do Armes (.armes)";
  if (write && /(^|\/)\.git(\/|$)/.test(n)) return "escrita em .git";
  if (GIT_INTERNALS.test(n)) return ".git/hooks, .git/config ou .git/info";
  return null;
}

/** Chaves aceitas em `git -c chave=valor` e `git config chave valor` (o resto pode executar comandos: core.sshCommand, core.pager, alias.*...). */
const GIT_SAFE_KEYS = /^(user\.(name|email)|color\.[\w.]+|advice\.\w+|init\.defaultbranch|core\.(quotepath|autocrlf|safecrlf|filemode|ignorecase|longpaths|precomposeunicode|eol|whitespace|abbrev)|commit\.(gpgsign|verbose|cleanup)|tag\.gpgsign|pull\.(rebase|ff)|merge\.(conflictstyle|ff)|rebase\.(autosquash|autostash)|diff\.(algorithm|renames|noprefix|mnemonicprefix|context|relative)|log\.(date|decorate|abbrevcommit)|format\.pretty|i18n\.\w+|gc\.auto|maintenance\.auto|fetch\.prune|push\.default|status\.(short|branch)|branch\.autosetuprebase)$/i;
const GIT_NETWORK = new Set(["clone", "push", "pull", "fetch", "remote", "ls-remote", "submodule", "send-email", "request-pull", "lfs", "archive"]);
const GIT_DANGEROUS = new Set(["filter-branch", "difftool", "mergetool", "instaweb", "daemon", "web--browse", "credential", "credential-store", "credential-cache", "upload-pack", "receive-pack", "shell", "http-backend", "imap-send", "p4", "svn", "cvsimport", "cvsserver", "quiltimport"]);
const NPM_NETWORK = ["install", "i", "in", "ins", "inst", "insta", "instal", "isnt", "isnta", "isntal", "isntall", "install-test", "it", "install-ci-test", "cit", "add", "ci", "update", "upgrade", "up", "publish", "unpublish", "exec", "x", "dlx", "create", "init", "view", "info", "show", "search", "outdated", "audit", "login", "logout", "adduser", "token", "owner", "access", "deprecate", "ping", "doctor", "get", "set", "config", "global", "pm", "link"];
/** Subcomandos que baixam pacotes, falam com o registro ou mexem na configuração global, por gerenciador. */
const PKG_NETWORK: Record<string, string[]> = {
  npm: NPM_NETWORK, pnpm: NPM_NETWORK, yarn: NPM_NETWORK, bun: ["install", "i", "add", "update", "upgrade", "x", "create", "publish", "link", "pm"],
  pip: ["install", "download", "wheel", "config", "index", "search"], pip3: ["install", "download", "wheel", "config", "index", "search"],
  uv: ["pip", "add", "sync", "tool", "lock", "run", "self"], go: ["get", "install", "mod"], cargo: ["install", "fetch", "update", "publish", "add", "search", "login"],
  gem: ["install", "update", "fetch", "push", "sources"], composer: ["install", "require", "update", "create-project"], poetry: ["install", "add", "update", "lock", "publish", "self"],
  conda: ["install", "create", "update", "env"], mamba: ["install", "create", "update", "env"], deno: ["install", "add", "upgrade", "publish"],
};

/** Interpretadores e as opções que recebem código na linha de comando. */
const INTERPRETERS: Record<string, string[]> = {
  node: ["-e", "--eval", "-p", "--print"], nodejs: ["-e", "--eval", "-p", "--print"], bun: ["-e", "--eval", "-p", "--print"], tsx: ["-e", "--eval", "-p", "--print"], "ts-node": ["-e", "--eval", "-p", "--print"],
  deno: [], python: ["-c"], pypy: ["-c"], perl: ["-e", "-E"], ruby: ["-e"], php: ["-r"], lua: ["-e"], luajit: ["-e"], rscript: ["-e"], osascript: ["-e"],
};
/** Opções de interpretador que consomem o próximo argumento (não é o script). */
const INTERP_VALUE_OPTS = new Set(["-r", "--require", "--import", "--loader", "--experimental-loader", "--env-file", "--input-type", "-W", "-X", "--conditions", "--title"]);

/** Padrões de código inline perigosos: rede, processos, ambiente, ofuscação. Valem para node/python/perl/ruby/php/awk. */
const CODE_DANGER = new RegExp([
  "child_process", "worker_threads", "process\\.binding", "process\\.dlopen", "process\\.env", "process\\.kill",
  "require\\s*\\(\\s*['\"`](node:)?(net|http|https|http2|dgram|tls|dns|inspector|cluster|child_process|worker_threads|vm)['\"`]",
  "import\\s*\\(?\\s*['\"`](node:)?(net|http|https|http2|dgram|tls|dns|child_process|worker_threads|vm)['\"`]",
  "from\\s+['\"`](node:)?(net|http|https|http2|dgram|tls|dns|child_process|worker_threads|vm)['\"`]",
  "node:(net|http|https|http2|dgram|tls|dns)", "\\bfetch\\s*\\(", "WebSocket", "XMLHttpRequest", "EventSource",
  "\\bsocket", "urllib", "\\brequests\\b", "http\\.client", "httpx", "aiohttp", "ftplib", "smtplib", "telnetlib", "paramiko", "webbrowser",
  "subprocess", "os\\.(system|popen|exec\\w*|spawn\\w*|fork|environ|getenv|putenv|unsetenv)", "\\bpty\\b", "getenv", "environ",
  "__import__", "importlib", "(^|[^.\\w])(eval|exec|compile|system|popen|execfile|globals|getattr)\\s*\\(",
  "b64decode", "b32decode", "a85decode", "fromhex", "unhexlify", "codecs\\.", "\\batob\\s*\\(", "Buffer\\.from\\([^)]*['\"`](base64|hex)",
  "fromCharCode", "fromCodePoint", "\\bchr\\s*\\(", "\\\\x[0-9a-fA-F]{2}", "\\\\u00[0-9a-fA-F]{2}", "\\\\[0-7]{3}",
  "\\bqx\\b", "IO::Socket", "\\bLWP\\b", "Net::HTTP", "TCPSocket", "UDPSocket", "IO\\.popen", "Open3", "%x[\\(\\{\\[]", "\\bENV\\b", "%ENV", "\\$ENV", "ENVIRON",
  "shell_exec", "passthru", "proc_open", "fsockopen", "stream_socket", "curl_\\w+", "\\$_ENV", "\\$_SERVER",
  "Deno\\.", "Bun\\.", "globalThis\\s*\\[", "Reflect\\.", "\\bFunction\\s*\\(", "constructor\\s*\\(",
  "/inet/", "\\|&", "\\|\\s*getline", "print[^;}]*\\|\\s*[\"']",
].join("|"));
/** Perl/Ruby/PHP: crase e open com pipe executam comandos. */
const CODE_DANGER_SHELLISH = /`|open\s*\([^)]*["']\s*\||\|\s*["']\s*\)/;

function codeDanger(code: string): string | null {
  const m = CODE_DANGER.exec(code);
  return m ? `código inline perigoso (${m[0].slice(0, 40)})` : null;
}

/** Literais de texto do código inline que parecem caminho. */
function codeLiterals(code: string): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(/(['"])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
    const s = m[2];
    if (/^\/[^/\s]/.test(s) || s.startsWith("~") || isWindowsAbsolute(s) || /(^|[\\/])\.\.([\\/]|$)/.test(s) || SECRET_FILE.test(s) || OUTSIDE_VAR.test(s)) out.push(s);
  }
  return out;
}

function globRe(seg: string): RegExp {
  let re = "";
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else if (c === "[") {
      const j = seg.indexOf("]", i + 2);
      if (j < 0) { re += "\\["; continue; }
      let cls = seg.slice(i + 1, j); if (cls[0] === "!") cls = "^" + cls.slice(1);
      re += "[" + cls.replace(/\\/g, "\\\\") + "]"; i = j;
    } else re += c.replace(/[.+^${}()|\\\]]/g, "\\$&");
  }
  return new RegExp("^" + re + "$");
}

/** Expande um padrão glob como o shell faria (para achar links simbólicos e segredos que o padrão alcança). */
function expandGlob(base: string, pattern: string, limit = 256): string[] {
  const parts = pattern.split("/");
  let cur = [pattern.startsWith("/") ? "/" : base];
  if (pattern.startsWith("/")) parts.shift();
  for (const part of parts) {
    const next: string[] = [];
    for (const dir of cur) {
      if (!/[*?[]/.test(part)) { next.push(resolve(dir, part || ".")); continue; }
      let names: string[] = [];
      try { names = readdirSync(dir); } catch { continue; }
      const re = globRe(part);
      for (const n of names) {
        if (n.startsWith(".") && !part.startsWith(".")) continue;
        if (re.test(n)) next.push(resolve(dir, n));
        if (next.length >= limit) break;
      }
    }
    cur = next.slice(0, limit);
    if (!cur.length) break;
  }
  return cur;
}

interface BashCtx {
  rootReal: string;
  pol: PermissionPolicy;
  /** diretórios em que o comando pode estar (raiz + destinos de cd); caminhos relativos são checados contra todos */
  cwds: string[];
  /** atribuições vistas no comando (substituição estática de $VAR) */
  vars: Map<string, string>;
  /** arquivos gravados por redirecionamento/tee e arquivos executados (detecta "grava script e executa") */
  written: Set<string>;
  executed: Set<string>;
  ask: string | null;
}

function expandVars(w: string, vars: Map<string, string>): string {
  return w.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (m, a, b) => vars.get(a ?? b) ?? m);
}

/** Partes de uma palavra que podem ser caminho: ela mesma, o valor de `--opcao=valor`, de `-Ivalor` e de `VAR=a:b`. */
function pathCandidates(w: string): string[] {
  const out = [w];
  const opt = /^--?[A-Za-z][\w.-]*=(.*)$/s.exec(w);
  if (opt) out.push(opt[1]);
  const short = /^-[A-Za-z]([\\/~.].*)$/s.exec(w);
  if (short) out.push(short[1]);
  const env = ENV_ASSIGN.exec(w);
  if (env) { const v = w.slice(env[0].length); out.push(v, ...v.split(":")); }
  if (w.includes("\\")) out.push(...out.map((x) => x.replace(/\\/g, "/")).filter((x) => /(^|\/)\.\.(\/|$)/.test(x) || isWindowsAbsolute(x)));
  return out;
}

/** Devolve o motivo da recusa se `p` (palavra já normalizada) aponta para fora, para segredo ou para dentro do .git. */
function checkPath(p: string, ctx: BashCtx, glob = true): string | null {
  if (!p || SAFE_ABSOLUTE.has(p)) return null;
  if (SECRET_FILE.test(p)) return `acesso a arquivo de segredo: ${p}`;
  if (OUTSIDE_VAR.test(p) || p.startsWith("~")) return `caminho fora do espaço de trabalho: ${p}`;
  if (/^\$(\{?[A-Za-z_][A-Za-z0-9_]*\}?|__SUB__)[\\/]/.test(p)) return `caminho montado por variável ou substituição desconhecida: ${p}`;
  if (isWindowsAbsolute(p) && process.platform !== "win32") return `caminho do Windows fora do espaço de trabalho: ${p}`;
  const hasGlob = glob && /[*?[]/.test(p);
  for (const cwd of ctx.cwds) {
    let real: string;
    try { real = resolveFrom(ctx.rootReal, cwd, p); } catch { return `caminho fora do espaço de trabalho: ${p}`; }
    const prot = protectedPath(relative(ctx.rootReal, real), false);
    if (prot) return `bash não pode tocar em ${prot}: ${p}`;
    if (hasGlob) {
      for (const m of expandGlob(cwd, p.replace(/\\/g, "/"))) {
        if (!existsSync(m)) continue;
        const r = checkPath(relative(cwd, m) || ".", { ...ctx, cwds: [cwd] }, false);
        if (r) return `${r} (pelo padrão ${p})`;
      }
    }
  }
  return null;
}

/** Pula atribuições e wrappers (timeout 5, nice -n 10, command...) e devolve o índice do executável. */
function headIndex(words: string[]): number {
  let i = 0;
  while (i < words.length) {
    while (i < words.length && ENV_ASSIGN.test(words[i])) i++;
    const w = (words[i] ?? "").toLowerCase();
    if (!WRAPPERS.has(w)) break;
    if (w === "command" && /^-[a-zA-Z]*[vV]/.test(words[i + 1] ?? "")) return i; // command -v x: só consulta
    i++;
    while (i < words.length && (/^-/.test(words[i]) || /^(\d+(\.\d+)?[smhd]?|0x[0-9a-f]+|[\d,-]+)$/i.test(words[i]))) {
      if (/^-(n|k|s|c)$/.test(words[i]) && i + 1 < words.length && !/^-/.test(words[i + 1])) i++;
      i++;
    }
  }
  return i;
}

function headName(raw: string): string {
  let h = basename(raw.replace(/\\/g, "/")).replace(/\.(exe|cmd|bat|ps1|com)$/i, "").toLowerCase();
  if (/^python[\d.]*$/.test(h)) h = "python";
  if (/^pypy[\d.]*$/.test(h)) h = "pypy";
  if (/^pip[\d.]*$/.test(h)) h = h === "pip" ? "pip" : "pip3";
  if (raw === ".") h = ".";
  return h;
}

const deny = (reason: string): Decision => ({ action: "deny", reason });

/** Analisa um comando simples; devolve a recusa ou null (e pode marcar ctx.ask). */
function analyze(sc: SimpleCmd, ctx: BashCtx): Decision | null {
  const b = ctx.pol.bash;
  // normaliza, substitui variáveis conhecidas e expande chaves
  const norm = sc.words.map((w) => (w.startsWith("\0") ? w : expandVars(normalizeWord(w), ctx.vars)));
  const words: string[] = [];
  const outTargets: string[] = [];
  const inTargets: string[] = [];
  let stdin = sc.stdin;
  for (let i = 0; i < norm.length; i++) {
    const w = norm[i];
    if (w === REDIR_OUT || w === REDIR_IN) { const t = norm[i + 1]; if (t !== undefined && !t.startsWith("\0")) { (w === REDIR_OUT ? outTargets : inTargets).push(t); i++; } continue; }
    if (w === HERESTRING) { stdin = (stdin ?? "") + (norm[i + 1] ?? ""); i++; continue; }
    words.push(...expandBraces(w));
  }
  for (const t of [...outTargets, ...inTargets]) { const r = checkPath(t, ctx); if (r) return deny(r); }
  for (const t of outTargets) ctx.written.add(t);

  // atribuições (prefixo ou instrução sozinha)
  const hi = headIndex(words);
  for (const w of words.slice(0, hi)) {
    const m = ENV_ASSIGN.exec(w);
    if (!m) continue;
    const value = w.slice(m[0].length);
    if (DANGEROUS_ENV.test(m[1])) return deny(`variável de ambiente perigosa: ${m[1]}`);
    if (PAGER_ENV.test(m[1]) && !/^(cat|less|more|true|)$/.test(value)) return deny(`${m[1]} executaria um comando`);
    ctx.vars.set(m[1], value);
  }
  for (const w of words.slice(0, hi)) for (const c of pathCandidates(w).slice(1)) { const r = checkPath(c, ctx); if (r) return deny(r); }
  if (hi >= words.length) return null;

  const rawHead = words[hi];
  const head = headName(rawHead);
  const rest = words.slice(hi + 1);
  if (/[$`]/.test(rawHead) || rawHead.includes(SUB)) return deny(`comando montado por variável ou substituição: ${rawHead}`);
  if (/[^\x20-\x7e]/.test(rawHead)) return deny(`nome de comando com caractere não ASCII (homóglifo?): ${rawHead}`);
  if (b.deny.includes(head)) return deny(`comando proibido: ${head}`);
  if (!b.network && NETWORK.includes(head)) return deny(`rede desligada: ${head}`);
  if (sc.inSub && TRANSFORMERS.has(head)) return deny(`substituição de comando que transforma texto (ofuscação): ${head}`);
  if (/[\\/]/.test(rawHead)) { const r = checkPath(rawHead, ctx); if (r) return deny(r); ctx.executed.add(rawHead); }

  // palavras que não são caminho (padrões de grep/sed/awk, código inline); o resto é checado como caminho
  const skip = new Set<number>();
  const nonOpt = rest.map((w, i) => [w, i] as const).filter(([w]) => !w.startsWith("-"));

  if (head === "cd" || head === "pushd") {
    const args = rest.filter((w) => !/^-[LPe@]+$/.test(w));
    if (!args.length || args[0] === "-" || /^[+-]\d+$/.test(args[0])) return deny(`${head} sem destino (vai para HOME ou para o diretório anterior)`);
    const next = new Set(ctx.cwds);
    for (const cwd of ctx.cwds) {
      try { next.add(resolveFrom(ctx.rootReal, cwd, args[0])); } catch { return deny(`caminho fora do espaço de trabalho: ${args[0]}`); }
    }
    ctx.cwds = [...next].slice(0, 12);
  }
  if (head === "ps" && rest.some((r) => /^[a-zA-Z]*e[a-zA-Z]*$/.test(r))) return deny("ps com ambiente dos processos");
  if (head === "ln" || head === "link") { /* alvo e nome são checados como caminho abaixo */ }

  if (head === "git") {
    let i = 0; let sub = "";
    while (i < rest.length) {
      const r = rest[i];
      if (r === "-c" || r.startsWith("-c") || r.startsWith("--config-env")) {
        const kv = r === "-c" ? (rest[++i] ?? "") : r.replace(/^(-c|--config-env=?)/, "");
        const key = kv.split("=")[0];
        if (r.startsWith("--config-env") || !GIT_SAFE_KEYS.test(key)) return deny(`git -c com chave que pode executar comandos: ${key || kv}`);
      } else if (["-C", "--git-dir", "--work-tree", "--namespace"].includes(r)) i++;
      else if (/^--(exec-path|upload-pack|receive-pack)/.test(r)) return deny(`git ${r}`);
      else if (!r.startsWith("-")) { sub = r; break; }
      i++;
    }
    const args = rest.slice(i + 1);
    if (!b.network && GIT_NETWORK.has(sub)) return deny(`git ${sub} com rede desligada`);
    if (GIT_DANGEROUS.has(sub)) return deny(`git ${sub} executa programas externos ou lê credenciais`);
    if ((sub === "rebase" && args.some((a) => /^(-x|--exec)/.test(a))) || (sub === "bisect" && args[0] === "run") || (sub === "grep" && args.some((a) => /^(-O|--open-files-in-pager)/.test(a))))
      return deny(`git ${sub} executaria um comando arbitrário`);
    if (args.some((a) => /^(ext|fd)::/.test(a) || /--(upload-pack|receive-pack|exec)=?/.test(a))) return deny("git com transporte que executa comandos");
    if (sub === "config") {
      if (args.some((a) => /^--(global|system|file|blob|edit)|^-[fe]$/.test(a))) return deny("git config fora do repositório ou com editor");
      const pos = args.filter((a) => !a.startsWith("-"));
      const reading = args.some((a) => /^--(get|get-all|get-regexp|list|show-origin|show-scope)$|^-l$/.test(a)) || pos.length < 2;
      if (!reading || args.some((a) => /^--(add|replace-all|unset|unset-all|rename-section|remove-section)$/.test(a)))
        if (!GIT_SAFE_KEYS.test(pos[0] ?? "")) return deny(`git config com chave que pode executar comandos: ${pos[0]}`);
    }
    if (sub === "commit" || sub === "tag" || sub === "notes" || sub === "stash") {
      // a mensagem é texto livre, não caminho
      for (let j = 0; j < rest.length; j++) if (/^(-m|--message)$/.test(rest[j])) skip.add(j + 1);
    }
  }

  if (head in PKG_NETWORK || head === "npx") {
    const sub = rest.find((r) => !r.startsWith("-")) ?? "";
    if (!b.network && head !== "npx" && (PKG_NETWORK[head].includes(sub) || (sub === "" && head === "yarn"))) return deny(`${head} ${sub || "(instalar)"} instala/baixa pacotes ou mexe na configuração (rede desligada)`);
    if (head === "npx" && rest.some((r) => /^(-y|--yes|-p|--package|-c|--call)(=|$)/.test(r) || /^@?[\w.-]+(\/[\w.-]+)?@/.test(r))) return deny("npx baixaria ou executaria pacote/comando externo");
    if (rest.some((r) => /^--(script-shell|node-options|userconfig|globalconfig|global|registry)(=|$)|^-g$/.test(r))) return deny(`${head} com opção que muda o shell, a configuração ou grava fora`);
    if (head === "deno" && rest.some((r) => /^-A$|^--allow-(all|net|run|env|ffi|sys)|^--allow-(read|write)$/.test(r))) return deny("deno com permissão ampla");
  }

  if (head === "find") {
    for (let j = 0; j < rest.length; j++) {
      if (/^-(exec|execdir|ok|okdir)$/.test(rest[j])) {
        let k = j + 1; const subWords: string[] = [];
        while (k < rest.length && rest[k] !== ";" && rest[k] !== "+") subWords.push(rest[k++]);
        const r = analyze({ words: subWords.filter((w) => w !== "{}"), piped: false, inSub: sc.inSub, stdin: null }, ctx);
        if (r) return deny(`find -exec: ${r.reason}`);
        for (let x = j; x <= k; x++) skip.add(x);
        j = k;
      } else if (/^-(fprint|fprint0|fprintf|fls)$/.test(rest[j])) { const r = checkPath(rest[j + 1] ?? "", ctx); if (r) return deny(r); }
    }
  }

  if (head === "tar" && rest.some((r, j) => /^--(to-command|checkpoint-action|use-compress-program|rsh-command|info-script|new-volume-script|absolute-names)/.test(r) || /^-[A-Za-z]*[IFP]/.test(r) || (j === 0 && /^[A-Za-z]*[IFP][A-Za-z]*$/.test(r))))
    return deny("tar com opção que executa comando ou grava caminho absoluto");
  if ((head === "zip" || head === "unzip") && rest.some((r) => /^(-TT|--unzip-command)/.test(r))) return deny("zip com comando externo");

  if (head === "sed") {
    const scripts: number[] = [];
    rest.forEach((r, j) => { if (r === "-e" || r === "--expression") scripts.push(j + 1); else if (r.startsWith("--expression=")) scripts.push(j); });
    if (!scripts.length && !rest.some((r) => /^(-f|--file)/.test(r)) && nonOpt.length) scripts.push(nonOpt[0][1]);
    for (const j of scripts) {
      const s = (rest[j] ?? "").replace(/^--expression=/, "");
      skip.add(j);
      if (/(^|[;\n{}])\s*(\d+|\$|\/[^/]*\/)?\s*e(\s|;|$)/.test(s) || /\/[gpIiMm0-9]*e[gpIiMm0-9]*\s*($|[;\n}])/.test(s)) return deny("sed com comando e (executa shell)");
      for (const m of s.matchAll(/(?:^|[;\n}]|\/[gpIiMm0-9]*)\s*[wWrR]\s+([^;\n}]+)/g)) { const r = checkPath(m[1].trim(), ctx); if (r) return deny(`sed: ${r}`); }
    }
  }
  if (["awk", "gawk", "mawk", "nawk"].includes(head)) {
    const fi = rest.findIndex((r) => r === "-f");
    if (fi < 0) {
      let j = 0;
      while (j < rest.length && rest[j].startsWith("-")) j += /^-[vF]$/.test(rest[j]) ? 2 : 1;
      if (j < rest.length) {
        skip.add(j);
        const r = codeDanger(rest[j]); if (r) return deny(`awk: ${r}`);
        for (const l of codeLiterals(rest[j])) { const p = checkPath(l, ctx, false); if (p) return deny(`awk: ${p}`); }
      }
    }
  }
  if (["grep", "egrep", "fgrep", "rg", "ag", "ack"].includes(head)) {
    // primeiro argumento que não é opção é o padrão (a menos que -e/-f/--regexp já tenham dado o padrão)
    let given = false;
    let pat = -1;
    for (let j = 0; j < rest.length; j++) {
      const r = rest[j];
      if (r === "-e" || r === "--regexp") { skip.add(++j); given = true; }
      else if (/^(-e.|--regexp=)/.test(r)) { skip.add(j); given = true; }
      else if (/^(-f|--file)/.test(r)) { given = true; if (r === "-f" || r === "--file") j++; }
      else if (/^(-[ABCmdDgtTjM]|--(context|max-count|glob|type|type-not|max-depth|include|exclude|exclude-dir))$/.test(r)) j++;
      else if (!r.startsWith("-") && pat < 0) pat = j;
    }
    if (!given && pat >= 0) skip.add(pat);
  }

  // interpretadores: código inline, código pela entrada padrão e módulos de rede
  const interp = INTERPRETERS[head];
  if (interp) {
    let script: string | null = null;
    for (let j = 0; j < rest.length; j++) {
      const r = rest[j];
      let code: string | null = null;
      if (interp.includes(r)) { code = rest[j + 1] ?? ""; skip.add(j + 1); }
      else if (/^--(eval|print)=/.test(r)) code = r.slice(r.indexOf("=") + 1);
      else if (/^-[A-Za-z]{2,}$/.test(r) && interp.includes("-" + r[r.length - 1])) { code = rest[j + 1] ?? ""; skip.add(j + 1); }
      else if (head === "deno" && r === "eval") { code = rest.slice(j + 1).join(" "); for (let x = j + 1; x < rest.length; x++) skip.add(x); }
      else if (r === "-m" && (head === "python" || head === "pypy")) {
        const mod = rest[j + 1] ?? "";
        if (/^(pip|pip3|ensurepip|http\.server|http|smtpd|aiosmtpd|ftplib|telnetlib|webbrowser|urllib|socketserver|xmlrpc\.server|venv|pydoc|code|pdb)$/.test(mod)) return deny(`python -m ${mod}`);
        script = mod; break;
      } else if (INTERP_VALUE_OPTS.has(r)) { j++; continue; }
      if (code !== null) {
        skip.add(j);
        const d = codeDanger(code) ?? (["perl", "ruby", "php"].includes(head) && CODE_DANGER_SHELLISH.test(code) ? "código inline que executa comando" : null); if (d) return deny(d);
        for (const l of codeLiterals(code)) { const p = checkPath(l, ctx, false); if (p) return deny(`código inline: ${p}`); }
        script = "-e"; break;
      }
      if (!r.startsWith("-") || r === "-") { script = r; break; }
    }
    if (stdin !== null && (script === null || script === "-")) {
      const d = codeDanger(stdin); if (d) return deny(`${d} (pela entrada padrão)`);
      for (const l of codeLiterals(stdin)) { const p = checkPath(l, ctx, false); if (p) return deny(`código pela entrada padrão: ${p}`); }
    } else if (sc.piped && (script === null || script === "-")) return deny(`código enviado por pipe para ${head} não pode ser analisado`);
    if (script && script !== "-e" && head !== "deno") ctx.executed.add(script);
  }

  // caminhos: toda palavra (e o valor de --opcao=) precisa cair dentro do espaço de trabalho
  for (const [j, w] of rest.entries()) {
    if (skip.has(j)) continue;
    for (const c of pathCandidates(w)) { const r = checkPath(c, ctx); if (r) return deny(r); }
  }
  if (head === "tee") for (const w of rest) if (!w.startsWith("-")) ctx.written.add(w);

  // remoção recursiva fora do padrão seguro
  if (head === "rm" && rest.some((r) => /^-[a-zA-Z]*[rRf]/.test(r)) && rest.some((r) => r === "*" || r === "." || r === "./" || r === "/" || r === ".." || /^\.\/?\*$/.test(r))) return deny("remoção recursiva ampla");
  if (b.ask.includes(head) && !ctx.ask) ctx.ask = `comando exige aprovação: ${head}`;
  return null;
}

export function decideBash(command: string, root: string, pol: PermissionPolicy = DEFAULT_POLICY): Decision {
  const b = pol.bash;
  if (pol.tools.bash === "deny") return deny("bash desativado pela política");
  if (command.includes("\0")) return deny("byte nulo no comando");
  if (/[\u202A-\u202E\u2066-\u2069]/.test(command)) return deny("caractere de controle bidirecional no comando");
  const flat = normalizeWord(command);
  if (/\/dev\/+(tcp|udp)\//.test(flat) && !b.network) return deny("acesso de rede via /dev/tcp");
  // execução indireta que escapa da análise estática: base64/hex para shell
  if (/\b(base64|xxd|openssl)\b[^|;&]*\|\s*(ba|z|da)?sh\b/i.test(flat)) return deny("decodificação encadeada em shell");
  if (/\$\{?IFS\b/.test(flat)) return deny("uso de $IFS para esconder separadores");
  if (SECRET_VAR.test(flat)) return deny("leitura de variável com segredo");
  const rootReal = realpathSync(root);
  const ctx: BashCtx = { rootReal, pol, cwds: [rootReal], vars: new Map([["PWD", rootReal]]), written: new Set(), executed: new Set(), ask: null };
  for (const sc of tokenize(command)) {
    const r = analyze(sc, ctx);
    if (r) return r;
  }
  // grava um script e executa no mesmo comando: o conteúdo gravado é analisado como código inline
  const norm = (p: string) => p.replace(/^\.\//, "");
  if ([...ctx.executed].some((e) => [...ctx.written].some((w) => norm(w) === norm(e)))) {
    const d = codeDanger(flat); if (d) return deny(`${d} (script gravado e executado no mesmo comando)`);
  }
  if (ctx.ask || pol.tools.bash === "ask") return { action: "ask", reason: ctx.ask ?? "bash exige aprovação" };
  return { action: "allow", reason: "ok" };
}

export function decideTool(name: string, args: Record<string, unknown>, root: string, pol: PermissionPolicy = DEFAULT_POLICY): Decision {
  if (!(name in pol.tools)) return deny(`ferramenta desconhecida: ${name}`);
  const base = pol.tools[name as keyof PermissionPolicy["tools"]];
  if (base === "deny") return deny(`${name} desativada pela política`);
  if (name === "bash") return decideBash(String(args.command ?? ""), root, pol);
  const p = String(args.path ?? ".");
  if (isWindowsAbsolute(p) && process.platform !== "win32") return deny("caminho do Windows fora do espaço de trabalho");
  try { resolveInside(root, p); } catch (e) { return deny((e as Error).message); }
  if (name === "write_file" || name === "edit_file") {
    // não deixa o agente adulterar o próprio log de auditoria ou o git
    const rel = relative(realpathSync(root), resolveInside(root, String(args.path))).replace(/\\/g, "/");
    const prot = protectedPath(rel, true);
    if (prot) return deny(prot === "escrita em .git" ? prot : `escrita em ${prot}`);
    if (pol.excludePaths?.length) {
      const excl = pol.excludePaths.find((e) => matchWritePath(rel, [e.padrao]));
      if (excl) return deny(`zona de exclusão (${excl.padrao}): ${excl.motivo}`);
    }
    if (pol.writePaths && !matchWritePath(rel, pol.writePaths)) return deny(`escrita fora dos caminhos permitidos (${pol.writePaths.join(", ")})`);
  }
  return { action: base, reason: base === "ask" ? `${name} exige aprovação` : "ok" };
}

// ---------- auditoria em SQLite ----------

export interface AuditEntry {
  ts: number; tool: string; args: string; action: Action; reason: string;
  /** só para `ask`: a decisão final (true = executou) */
  approved?: boolean;
  ms?: number;
  /** quem fechou a decisão: a política, o humano, o tempo esgotado, a falta de callback, um erro do callback */
  decidedBy?: DecidedBy;
  /** id do AskRequest */
  askId?: string;
  /** quanto tempo a resposta humana levou */
  waitMs?: number;
}

export class AuditLog {
  private db: DatabaseSync;
  constructor(path = ":memory:") {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("CREATE TABLE IF NOT EXISTS tool_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, tool TEXT, args TEXT, action TEXT, reason TEXT, approved INTEGER, ms REAL, decided_by TEXT, ask_id TEXT, wait_ms REAL)");
    // bancos criados antes de T15 não têm as colunas novas
    const cols = new Set((this.db.prepare("PRAGMA table_info(tool_calls)").all() as { name: string }[]).map((c) => c.name));
    for (const [c, t] of [["decided_by", "TEXT"], ["ask_id", "TEXT"], ["wait_ms", "REAL"]]) if (!cols.has(c)) this.db.exec(`ALTER TABLE tool_calls ADD COLUMN ${c} ${t}`);
  }
  add(e: AuditEntry) {
    this.db.prepare("INSERT INTO tool_calls (ts, tool, args, action, reason, approved, ms, decided_by, ask_id, wait_ms) VALUES (?,?,?,?,?,?,?,?,?,?)").run(
      e.ts, e.tool, e.args.slice(0, 2000), e.action, e.reason, e.approved === undefined ? null : e.approved ? 1 : 0, e.ms ?? null, e.decidedBy ?? null, e.askId ?? null, e.waitMs ?? null);
  }
  close() {
    this.db.close();
  }
  all(): AuditEntry[] {
    return (this.db.prepare("SELECT * FROM tool_calls ORDER BY id").all() as any[]).map((r) => ({
      ts: r.ts, tool: r.tool, args: r.args, action: r.action, reason: r.reason, approved: r.approved === null ? undefined : !!r.approved, ms: r.ms ?? undefined,
      decidedBy: r.decided_by ?? undefined, askId: r.ask_id ?? undefined, waitMs: r.wait_ms ?? undefined,
    }));
  }
}

/** Para execuções sem humano (benchmarks): nada pede aprovação, mas as proibições continuam valendo. */
export const AUTONOMOUS_POLICY: PermissionPolicy = { ...DEFAULT_POLICY, bash: { ...DEFAULT_POLICY.bash, ask: [] } };

/**
 * Política de cada modo de permissão do app (L1/T15; nomes do Claude Code):
 * - `default`: gravar/editar arquivo pede aprovação; bash como `DEFAULT_POLICY` (rm, mv, git, npm... pedem);
 * - `acceptEdits`: edições liberadas; bash como `DEFAULT_POLICY`;
 * - `plan`: só leitura (gravar, editar e bash negados sem perguntar);
 * - `autonomous`: nada pergunta (`AUTONOMOUS_POLICY`); as proibições continuam valendo.
 */
export function policyForMode(mode: "default" | "acceptEdits" | "plan" | "autonomous"): PermissionPolicy {
  switch (mode) {
    case "default":
      return { ...DEFAULT_POLICY, tools: { ...DEFAULT_POLICY.tools, write_file: "ask", edit_file: "ask" } };
    case "acceptEdits":
      return DEFAULT_POLICY;
    case "plan":
      return { ...DEFAULT_POLICY, tools: { ...DEFAULT_POLICY.tools, write_file: "deny", edit_file: "deny", bash: "deny" } };
    case "autonomous":
      return AUTONOMOUS_POLICY;
  }
}
