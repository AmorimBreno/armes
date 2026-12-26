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
    /**
     * O que fazer, com `network: false`, com comando de rede ou de instalação. Ausente ou "negar": recusa (bancadas).
     * "perguntar" (agentes do chat): pede aprovação em qualquer modo, e o resto do comando continua sendo analisado.
     */
    rede?: "negar" | "perguntar";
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
  /** comando que outro executa (`find -exec`, `npx`): a rede dele é sempre negada, mesmo com `rede: "perguntar"` */
  semRede?: boolean;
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
 * `comentarios`: pula `# ...` até o fim da linha. Só com `rede: "perguntar"`: sem isso, uma aspa no comentário esconde as linhas seguintes.
 */
function tokenize(cmd: string, inSub = false, depth = 0, comentarios = false): SimpleCmd[] {
  const out: SimpleCmd[] = [];
  let cur: SimpleCmd = { words: [], piped: false, inSub, stdin: null };
  let tok = "";
  let has = false;
  const heredocs: { delim: string; strip: boolean; quoted: boolean; target: SimpleCmd }[] = [];
  const pushTok = () => { if (has) cur.words.push(tok); tok = ""; has = false; };
  const pushCmd = (piped = false) => { pushTok(); if (cur.words.length || cur.stdin !== null) out.push(cur); cur = { words: [], piped, inSub, stdin: null }; };
  const sub = (inner: string) => { if (depth < 8) out.push(...tokenize(inner, true, depth + 1, comentarios)); tok += SUB; has = true; };
  const isWs = (c: string | undefined) => c === undefined || c === " " || c === "\t" || c === "\n";
  let i = 0;
  while (i < cmd.length) {
    const c = cmd[i];
    if (comentarios && c === "#" && !has && (i === 0 || " \t\n;|&(".includes(cmd[i - 1]))) { const e = cmd.indexOf("\n", i); i = e < 0 ? cmd.length : e; continue; }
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
        if (!h.quoted) for (const s of substitutionsIn(body)) if (depth < 8) out.push(...tokenize(s, true, depth + 1, comentarios));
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
/** Os que não têm nome próprio de ferramenta: `prod.env`, chave de certificado, conta de serviço. Vale para caminho de arquivo; num comando, `.key` também é filtro do jq. */
const OUTRO_SEGREDO = /(^|[\\/])(?!(example|exemplo|sample|template)\.env$)([^\\/]+\.env|\.envrc|\.dev\.vars|\.htpasswd|secrets?\.(json|ya?ml|toml)|[^\\/]*(service[-_]?account|firebase-adminsdk|client_secret)[^\\/]*\.json|[^\\/]+\.(key|ppk|p8|jks|keystore))$/i;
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
const ENV_DE_EXEMPLO = /(^|[\\/])\.env\.(example|exemplo|sample|template)$/i;
/**
 * `p` é um arquivo de segredo? Para as ferramentas de arquivo do chat (o bash usa SECRET_FILE direto, sem as exceções).
 * Confere também o caminho como o Windows o abre: `.env::$DATA` e `.env ` são o mesmo arquivo que `.env`.
 */
export function arquivoDeSegredo(p: string): boolean {
  return [p, normProtected(p)].some((c) => SECRET_FILE.test(c.replace(ENV_DE_EXEMPLO, "$1")) || OUTRO_SEGREDO.test(c));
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
      const classe = "[" + cls.replace(/\\/g, "\\\\") + "]";
      // `[nao-existe]` não é intervalo em JavaScript, e no bash depende do idioma: vale qualquer letra, para não esconder um segredo
      try { new RegExp(classe); re += classe; } catch { re += "[^/]"; }
      i = j;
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
  /** só com `rede: "perguntar"`; null = rede negada (ou liberada por `network`), como sempre foi */
  rede: PedidoDeRede | null;
}

/** O que a análise junta enquanto o comando só tem rede que pergunta; `recusaNoFim` cruza tudo depois do último comando. */
interface PedidoDeRede {
  /** motivos do pedido, na ordem em que apareceram */
  motivos: Set<string>;
  /** algum programa que fala direto com a rede (curl, ssh...) aparece no comando */
  baixou: boolean;
  /** arquivos que curl, wget e parecidos leem para enviar */
  enviados: Set<string>;
  /** arquivos que podem ter vindo da rede neste comando */
  baixados: Set<string>;
  /** arquivos citados por comandos que criam ou copiam (tar, cp...): o conteúdo deles não dá para conferir ainda */
  criados: Set<string>;
  /** arquivos entregues a quem executa código, além dos de `executed` */
  executados: Set<string>;
  /** um interpretador lê o código da entrada padrão */
  leEntrada: boolean;
  /** `shopt` muda como o shell expande nomes (dotglob, extglob), e a análise supõe o padrão */
  shopt: boolean;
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
    if (OUTRO_SEGREDO.test(real) && existsSync(real)) return `acesso a arquivo de segredo: ${p}`;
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

// ---------- rede com `rede: "perguntar"` ----------

/** Continuam negados: abrem conexão crua, enviam pasta inteira ou rodam programa local por opção ou roteiro que a análise não vê. */
const REDE_FECHADA = new Set(["nc", "ncat", "netcat", "socat", "telnet", "scp", "sftp", "ftp", "tftp", "rsync", "smbclient", "nmap", "aria2c", "lynx", "w3m", "links", "sendmail", "mail", "mutt", "certutil", "bitsadmin", "wget2", "curlie", "axel", "websocat", "rclone", "s3cmd"]);
/** Baixam, instalam ou publicam em qualquer uso. As bancadas não os barram; no chat perguntam. */
const OUTROS_DE_REDE = new Set(["corepack", "rustup", "nvm", "fnm", "volta", "asdf", "nuget", "pod", "yt-dlp", "youtube-dl", "ngrok", "cloudflared", "vercel", "netlify", "wrangler", "firebase", "heroku", "fly", "flyctl", "supabase", "stripe", "terraform", "svn", "hg", "tracert", "test-netconnection"]);
/** O que o npm faz sem registro. O resto pergunta: ele aceita apelido e abreviação (`npm ic`, `npm publ`), e uma lista do proibido sempre deixaria um de fora. */
const NPM_LOCAL = /^(run(-script)?|rum|urn|t|tst|test|start|stop|restart|ls|list|ll|la|why|explain|pack|prune|rebuild|rb|root|prefix|bin|version|help|query|pkg|shrinkwrap|completion|uninstall|unlink|remove|rm|r|un|fund|sbom|)$/;
const NPM_COM_VALOR = /^(--(prefix|workspace|loglevel|cache|tag|omit|include)|-C|-w)$/;
/** Apelidos e subcomandos de rede que faltam em `PKG_NETWORK`, que as bancadas também usam. */
const SUB_DE_REDE: Record<string, RegExp> = {
  yarn: /^(npm|import|up|upgrade-interactive|policies)$/, pnpm: /^(fetch|import|deploy|env|self-update|setup)$/, bun: /^(a|c|ci|init|outdated|audit|info)$/,
  cargo: /^(login|yank|owner)$/, gem: /^(i|in|ins.*|up.*|fe.*|pu.*|so.*)$/, uv: /^(publish|python|build|remove)$/, deno: /^(cache|outdated|init|x)$/,
  bundle: /^(install|i|add|update|outdated|lock|package|cache|)$/, bundler: /^(install|i|add|update|outdated|lock|package|cache|)$/, composer: /^(i|in|ins.*|u|up.*|r|req.*|gl.*|cr.*|outdated)$/,
  dotnet: /^(add|restore|tool|nuget|workload)$/, flutter: /^(pub|upgrade)$/, dart: /^pub$/, playwright: /^install/, puppeteer: /^browsers$/,
  git: /^(subtree|remote-(https?|ftps?)|http-(push|fetch)|fetch-pack|send-pack)$/, openssl: /^(s_client|s_server|s_time)$/,
};

/** Falam com um banco: no desta máquina passam, em outro servidor perguntam. */
const CLIENTES_DE_BANCO = new Set(["psql", "pg_dump", "pg_dumpall", "pg_restore", "mysql", "mysqldump", "mariadb", "mongosh", "mongodump", "mongorestore", "redis-cli", "sqlcmd"]);
function bancoDeFora(rest: string[]): boolean {
  const daqui = /^(localhost|127\.0\.0\.1|\[?::1\]?|\.|\(localdb\).*|\/.*)?$/i;
  return rest.some((w, i) => {
    if (w.includes("$")) return true; // o endereço pode estar na variável
    const servidor = /:\/\/(?:[^/@]*@)?(\[[^\]]*\]|[^/:?,]*)/.exec(w)?.[1] ?? /^(?:--(?:host|server)=|-[hS](?=.)|host(?:addr)?=)(\S+)/.exec(w)?.[1] ?? (/^(-h|--host|-S|--server)$/.test(rest[i - 1] ?? "") ? w : undefined);
    return servidor !== undefined && !daqui.test(servidor.replace(/[,:]\d+$/, ""));
  });
}

/** Motivo do pedido quando o comando usa a rede ou instala por um caminho que `NETWORK` e `PKG_NETWORK` não cobrem. */
function outraRede(head: string, rest: string[], ctx: BashCtx): string | null {
  if (OUTROS_DE_REDE.has(head) || (CLIENTES_DE_BANCO.has(head) && bancoDeFora(rest))) return `acessa a rede: ${head}`;
  const soltas = rest.filter((w, i) => !w.startsWith("-") && !w.startsWith("+") && !(head === "npm" && NPM_COM_VALOR.test(rest[i - 1] ?? "")));
  const sub = soltas[0] ?? "";
  if (head === "npx") {
    // com --no ele recusa em vez de instalar; sem terminal, como aqui, instala sem perguntar o que não estiver no projeto
    if (!sub || rest.some((w) => w === "--no" || w === "--no-install")) return null;
    if (!pacoteLocal(sub, ctx)) return `baixa e executa pacote: npx ${sub}`;
    return outraRede(sub, rest.slice(rest.indexOf(sub) + 1), ctx);
  }
  if (head === "npm" ? !NPM_LOCAL.test(sub) : SUB_DE_REDE[head]?.test(sub) || (head in PKG_NETWORK && (sub.includes("$") || (rest[0]?.startsWith("+") && PKG_NETWORK[head].includes(sub))))) return `instala, baixa ou publica: ${head} ${sub}`.trim();
  if (head === "deno" && soltas.some((w) => /^(https?|npm|jsr):/.test(w))) return "baixa e executa código: deno";
  if (head === "go" && sub === "run" && soltas.some((w) => /@/.test(w))) return "baixa e executa pacote: go run";
  return null;
}

/** `npx nome` roda o que está em `node_modules/.bin` da pasta ou de uma acima; o que não está, ele baixa. */
function pacoteLocal(nome: string, ctx: BashCtx): boolean {
  if (/[\\/$]/.test(nome)) return false;
  return ctx.cwds.some((cwd) => {
    for (let d = cwd; isInside(ctx.rootReal, d); d = dirname(d)) if (existsSync(resolve(d, "node_modules", ".bin", nome))) return true;
    return false;
  });
}
const HTTP = new Set(["curl", "wget", "http", "https", "xh", "httpie", "invoke-webrequest", "iwr", "irm", "invoke-restmethod"]);
/** Opções curtas que levam valor: num grupo como `-sST.env`, o resto da palavra é o valor da primeira delas. */
const CURTAS_COM_VALOR: Record<string, string> = { curl: "AbcCdDeEFhHKmoPQrtTuUwxXyYz", wget: "aABDeiIloOPQRtTUwX" };
/** Opções cujo valor é um arquivo lido para enviar (as formas com `@` ficam em `arquivosEnviados`). Prefixo basta: os dois aceitam nome abreviado. */
const OPCAO_ENVIA: Record<string, RegExp> = { curl: /^(-T|-b|-E|--up|--cookie$|--etag-c)/, wget: /^(-i|--post-f|--body-f|--inp)/ };
const OPCAO_GRAVA: Record<string, RegExp> = { curl: /^(-[cDo]$|--outp)/, wget: /^(-[aoOP]$|--output-)/ };
/** Leem opções, senha ou variável de ambiente de um lugar que a análise não vê, ou carregam código. */
const OPCAO_FECHADA: Record<string, RegExp> = { curl: /^(-K|-n|--conf|--netr|--var|--expand|--eng)/, wget: /^(--conf|--use-a)/ };
/** Comandos que não criam arquivo: citar neles o arquivo enviado não muda o que é enviado. */
const NAO_CRIA = new Set(["cat", "ls", "head", "tail", "wc", "jq", "grep", "egrep", "fgrep", "rg", "ag", "ack", "test", "[", "[[", "echo", "printf", "file", "stat", "du", "which", "type", "where", "whereis", "man", "command", "hash", "for", "diff", "cmp", "sha256sum", "shasum", "md5sum", "less", "more", "true", "read", "cd", "pushd", "mkdir", "sleep", "rm"]);
/** Quem pode receber por pipe o que veio da rede sem executar (interpretador com script próprio também pode). */
const FILTROS = new Set([...NAO_CRIA, "sed", "awk", "gawk", "mawk", "nawk", "sort", "uniq", "cut", "tr", "tee", "tar", "gzip", "gunzip", "zcat", "bzip2", "xz", "unzip", "column", "fold", "nl", "rev", "base64", "hexdump", "xxd", "od", "strings", "iconv", "xmllint", "yq"]);
/** Em qualquer posição depois de `npx` e parecidos: as opções deles com valor escondem onde o comando começa. */
const SHELL_DIRETO = /^((ba|z|da|k|c|tc|fi)?sh|pwsh|powershell|cmd|busybox|wsl|xargs|curl|wget)(\.exe)?$/i;

/** Opções do curl e do wget, com os grupos de curtas abertos. Valor de opção longa sem `=` é a palavra seguinte, mesmo que ela não leve valor. */
function opcoesDe(head: string, rest: string[]): { nome: string; valor: string }[] {
  const comValor = CURTAS_COM_VALOR[head] ?? "";
  const out: { nome: string; valor: string }[] = [];
  rest.forEach((w, j) => {
    const seguinte = rest[j + 1] ?? "";
    if (w.startsWith("--")) { const i = w.indexOf("="); out.push(i < 0 ? { nome: w, valor: seguinte } : { nome: w.slice(0, i), valor: w.slice(i + 1) }); return; }
    if (!w.startsWith("-")) return;
    for (let i = 1; i < w.length; i++) {
      const leva = comValor.includes(w[i]);
      out.push({ nome: `-${w[i]}`, valor: leva ? w.slice(i + 1) || seguinte : "" });
      if (leva) return;
    }
  });
  return out;
}

/** Arquivos que curl, wget e httpie leriam para enviar: `@arq`, `campo=@arq`, `campo=<arq`, `f=@a,b;type=x`, `-T arq`, `--post-file arq`. */
function arquivosEnviados(head: string, rest: string[]): string[] {
  const out = new Set<string>();
  const junta = (p: string) => { const t = p.trim().replace(/^["']+/, ""); out.add(t); out.add(t.replace(/["'].*$/s, "")); };
  // `"@` no meio de um JSON é texto; no curl, o `@` que lê arquivo nunca vem depois de aspas
  for (const w of rest) for (const m of w.matchAll(/(?<!["'])@|=\s*</g)) { const p = w.slice(m.index + m[0].length); junta(p); p.split(/[;,]/).forEach(junta); }
  for (const o of opcoesDe(head, rest)) if (OPCAO_ENVIA[head]?.test(o.nome)) junta(o.nome === "-T" && o.valor === "." ? "-" : o.valor);
  out.delete("");
  return [...out];
}

/** Motivo da recusa se `p` não pode sair pela rede: fora do projeto, segredo pelo nome (`prod.env` conta) ou pelo arquivo a que ele leva (link, nome curto 8.3). */
function recusaDeEnvio(p: string, ctx: BashCtx): string | null {
  for (const c of pathCandidates(p)) { const r = checkPath(c, ctx); if (r) return r; }
  const segredo = (x: string) => SECRET_FILE.test(x) || OUTRO_SEGREDO.test(x) || /\.env(\.|$)/i.test(x);
  if (segredo(p) || segredo(normProtected(p))) return `acesso a arquivo de segredo: ${p}`;
  for (const cwd of ctx.cwds) {
    try { if (segredo(relative(ctx.rootReal, realpathSync.native(resolve(cwd, p))))) return `acesso a arquivo de segredo: ${p}`; } catch { /* não existe ainda */ }
  }
  return null;
}

/** Comando que `npx`, `pnpm exec`, `uv run`... executam: passa pelas mesmas regras; texto para shell não tem como ser analisado. */
function recusaDeExecutor(resto: string[], sc: SimpleCmd, stdin: string | null, ctx: BashCtx): Decision | null {
  if (resto.some((w) => /^(-c|--cal|--shell-mode)/.test(w) || SHELL_DIRETO.test(w))) return deny("o pacote executaria um comando de shell que não pode ser analisado");
  const k = resto.findIndex((w) => !w.startsWith("-") && w !== "run" && w !== "tool");
  if (k < 0) return null;
  // `tsx@4` roda como `tsx`
  return analyze({ words: [resto[k].replace(/(.)@[^/]*$/, "$1"), ...resto.slice(k + 1)], piped: sc.piped, inSub: sc.inSub, stdin, semRede: true }, ctx);
}

/** Programa de rede que vai perguntar: o que ele envia precisa estar escrito no comando ou num arquivo que dá para conferir. */
function recusaDeRede(head: string, sc: SimpleCmd, rest: string[], entradas: string[], saidas: string[], stdin: string | null, ctx: BashCtx, rede: PedidoDeRede): Decision | null {
  if (REDE_FECHADA.has(head)) return deny(`${head} não é permitido: a análise não vê o que ele envia ou executa`);
  if (head === "bunx" || head === "uvx" || head === "pipx") return recusaDeExecutor(rest, sc, stdin, ctx);
  rede.baixou = true;
  if (sc.words.some((w) => !w.startsWith("\0") && /\$[\w{@*#!?(]/.test(w))) return deny(`${head} com variável ou substituição, que pode levar um segredo: escreva o valor por extenso`);
  // `expandBraces` para em 64 palavras: o que passasse disso ficaria sem conferir
  if (rest.length >= 64) return deny(`${head} com palavras demais para conferir: ponha os dados num arquivo`);
  const opcoes = opcoesDe(head, rest);
  if (head === "ssh" && rest.some((w) => /(proxy|local|knownhosts)command|provider|include/i.test(w) || /^-[46AaCfGgKkMNnqsTtVvXxYy]*[FI]/.test(w))) return deny("ssh com opção que executa programa local");
  if (HTTP.has(head)) {
    const config = [...ctx.vars.keys()].find((v) => /^(CURL_|HTTPIE_|XH_|NETRC$)|WGETRC$/.test(v));
    if (config) return deny(`variável que aponta a configuração do ${head}: ${config}`);
    // o curl também expande `{a,b}` e `[a-z]` por conta própria, até no esquema do endereço e no nome do arquivo enviado
    const local = rest.find((w) => /^["'\s]*(--?[\w-]+=)?["'\s]*file:/i.test(w) || /^[\w[\]{},-]*[[{][\w[\]{},-]*:\//.test(w));
    if (local) return deny(`${head} lendo arquivo da máquina: ${local}`);
    if (rest.some((w) => /%output\{/i.test(w))) return deny(`${head} gravaria arquivo pelo formato de saída`);
    for (const o of opcoes) {
      if (OPCAO_FECHADA[head]?.test(o.nome) || (head === "wget" && /^(-e|--exe)/.test(o.nome) && !/^\s*robots\s*=/i.test(o.valor))) return deny(`${head} ${o.nome} usa configuração, senha ou programa que a análise não vê`);
      if (head === "curl" && /^--proto/.test(o.nome) && /file|all/i.test(o.valor)) return deny("curl lendo arquivo da máquina");
      if (head === "curl" && /^(-T|--up)/.test(o.nome) && /[*?[\]{}]/.test(o.valor)) return deny(`curl enviando arquivo por padrão: ${o.valor}`);
      if (OPCAO_GRAVA[head]?.test(o.nome)) { const r = checkPath(o.valor, ctx); if (r) return deny(r); rede.baixados.add(o.valor); }
    }
  }
  const enviados = [...entradas, ...arquivosEnviados(head, rest)];
  // httpie e ssh mandam a entrada padrão sem precisar de opção
  const mandaEntrada = enviados.some((p) => p === "-" || p === "/dev/stdin") || (sc.piped && head !== "curl" && head !== "wget" && (HTTP.has(head) || head === "ssh"));
  const semOrigem = stdin === null ? !entradas.some((p) => p !== "/dev/stdin") : /\$[\w{@*(]|`/.test(stdin);
  if (mandaEntrada && semOrigem) return deny(`${head} enviaria dados que vêm de outro comando e não dá para conferir: escreva os dados no comando ou use um arquivo`);
  for (const p of enviados) { const r = recusaDeEnvio(p, ctx); if (r) return deny(r); rede.enviados.add(p); }
  for (const w of [...rest, ...saidas]) rede.baixados.add(w.replace(/[?#].*$/, ""));
  return null;
}

/** Git com rede que vai perguntar: opções dos subcomandos que executariam programa local (as globais já foram conferidas). */
function recusaDeGitComRede(sub: string, args: string[]): Decision | null {
  if (sub === "send-email" || (sub === "submodule" && args.includes("foreach"))) return deny(`git ${sub} executaria um comando arbitrário`);
  if (args.some((a) => /^--(upl|rece|exe|tem)/.test(a)) || ((sub === "clone" || sub === "ls-remote") && args.some((a) => /^-[a-zA-Z]*u/.test(a)))) return deny(`git ${sub} com opção que executa programa ou instala hooks`);
  for (const a of args) {
    const chave = /^(?:-[a-zA-Z]*c|--conf[a-z]*=)?([A-Za-z][\w-]*\.[^=]*)=/.exec(a)?.[1];
    if (sub === "clone" && chave && !GIT_SAFE_KEYS.test(chave)) return deny(`git clone com chave que pode executar comandos: ${chave}`);
  }
  return null;
}

/** Cruza o comando inteiro: baixar e executar, ou montar e enviar, de uma vez só não dá à pessoa o que conferir. */
function recusaNoFim(ctx: BashCtx, rede: PedidoDeRede): string | null {
  if (!rede.baixou) return null;
  if (rede.shopt) return "shopt muda como o shell expande nomes de arquivo; rode sem ele num comando com rede";
  const nomes = (l: Iterable<string>) => new Set([...l].map((p) => basename(p.replace(/\\/g, "/")).toLowerCase()).filter(Boolean));
  const cruza = (a: Iterable<string>, b: Iterable<string>) => { const y = nomes(b); return [...nomes(a)].some((x) => y.has(x)); };
  // `zip -r x .` cria x.zip: o nome sem as extensões também conta
  const semExtensao = [...rede.enviados].flatMap((p) => { const partes = basename(p.replace(/\\/g, "/")).split("."); return partes.map((_, i) => partes.slice(0, i + 1).join(".")); });
  if (cruza(semExtensao, [...ctx.written, ...rede.criados])) return "o arquivo enviado é criado no mesmo comando e não dá para conferir: crie num comando e envie em outro";
  if (rede.leEntrada || cruza(rede.baixados, [...ctx.executed, ...rede.executados])) return "código baixado e executado no mesmo comando: baixe, leia e só então execute, em outro comando";
  return null;
}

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
  // rede que pergunta; dentro de `$(...)` a resposta viraria texto de outro comando, e ali continua negada
  const rede = sc.inSub || sc.semRede ? null : ctx.rede;
  let perguntou = false;
  const usaRede = (negado: string, motivo: string): Decision | null => {
    if (!rede) return deny(ctx.rede ? `${negado}: dentro de $(...) ou chamada por outro programa, a rede é sempre negada` : negado);
    rede.motivos.add(motivo); perguntou = true;
    return null;
  };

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
  // `(curl x) > a.js` chega aqui como um redirecionamento sem comando
  if (rede?.baixou && (sc.piped || hi >= words.length)) for (const t of outTargets) rede.baixados.add(t);
  if (hi >= words.length) return null;

  const rawHead = words[hi];
  // `py` é o lançador do Python no Windows
  const head = ctx.rede && headName(rawHead) === "py" ? "python" : headName(rawHead);
  const rest = words.slice(hi + 1);
  if (/[$`]/.test(rawHead) || rawHead.includes(SUB)) return deny(`comando montado por variável ou substituição: ${rawHead}`);
  if (/[^\x20-\x7e]/.test(rawHead)) return deny(`nome de comando com caractere não ASCII (homóglifo?): ${rawHead}`);
  if (b.deny.includes(head)) return deny(`comando proibido: ${head}`);
  if (!b.network && NETWORK.includes(head)) {
    const r = usaRede(`rede desligada: ${head}`, `acessa a rede: ${head}`) ?? (rede && recusaDeRede(head, sc, rest, inTargets, outTargets, stdin, ctx, rede));
    if (r) return r;
  } else if (ctx.rede) {
    // `winpty curl ...`: quem roda outro programa não esconde o envio
    const k = rest.findIndex((w) => /^(curl|wget)(\.exe)?$/i.test(w));
    if (k >= 0 && !NAO_CRIA.has(head) && head !== "git" && head !== "npx" && !(head in PKG_NETWORK)) {
      // as palavras originais, se der: a regra das variáveis precisa vê-las antes da troca
      const bruta = sc.words.findIndex((w) => /^(curl|wget)(\.exe)?$/i.test(w));
      const r = analyze(bruta >= 0 ? { ...sc, words: sc.words.slice(bruta) } : { ...sc, words: rest.slice(k), stdin }, ctx); if (r) return r;
    } else if (!NAO_CRIA.has(head)) for (const w of rest) ctx.rede.criados.add(w.replace(/^--?[\w-]+=/, ""));
    if (head === "shopt") ctx.rede.shopt = true;
    if (/^(awk|gawk|mawk|nawk|sed|g?make)$/.test(head)) {
      const f = /(?:^| )(?:-[a-zA-Z]*f|--(?:file|makefile)=?) ?(\S+)/.exec(rest.join(" "))?.[1];
      if (f === "-" || f === "/dev/stdin") ctx.rede.leEntrada = true; else if (f) ctx.rede.executados.add(f);
    }
    if (ctx.rede.baixou && sc.piped && !FILTROS.has(head) && !INTERPRETERS[head]) return deny(`dados da rede enviados por pipe para ${head} não podem ser analisados`);
  }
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
    if (!b.network && GIT_NETWORK.has(sub)) {
      const r = usaRede(`git ${sub} com rede desligada`, `acessa a rede: git ${sub}`) ?? recusaDeGitComRede(sub, args);
      if (r) return r;
    }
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
    const primeiro = rest.find((r) => !r.startsWith("-")) ?? "";
    // `npm --prefix app install`: a primeira palavra solta é o valor da opção
    const sub = (rede && rest[0]?.startsWith("-") && rest.find((r) => PKG_NETWORK[head]?.includes(r))) || primeiro;
    if (!b.network && head !== "npx" && (PKG_NETWORK[head].includes(sub) || (sub === "" && head === "yarn"))) {
      const r = usaRede(`${head} ${sub || "(instalar)"} instala/baixa pacotes ou mexe na configuração (rede desligada)`, `instala ou baixa pacotes: ${head} ${sub}`.trim())
        ?? (/^(exec|x|dlx|run|tool)$/.test(sub) ? recusaDeExecutor(rest.slice(rest.indexOf(sub) + 1), sc, stdin, ctx) : null);
      if (r) return r;
      // mesmo efeito das opções recusadas logo abaixo
      if (sub === "global" || sub === "set" || (sub === "config" && rest.some((r) => /^(set|edit|delete)$/.test(r)) && !head.startsWith("pip"))) return deny(`${head} ${sub} muda a configuração ou grava fora`);
    }
    if (head === "npx" && rest.some((r) => /^(-y|--yes|-p|--package|-c|--call)(=|$)/.test(r) || /^@?[\w.-]+(\/[\w.-]+)?@/.test(r))) {
      const r = usaRede("npx baixaria ou executaria pacote/comando externo", "baixa e executa pacote: npx") ?? recusaDeExecutor(rest, sc, stdin, ctx);
      if (r) return r;
    }
    if (ctx.rede) {
      for (const w of nonOpt.slice(0, 3)) if (/\.\w+$/.test(w[0])) ctx.rede.executados.add(w[0]);
      if ((nonOpt.length === 1 && INTERPRETERS[nonOpt[0][0]]) || rest.some((r) => r === "-" || r === "/dev/stdin")) ctx.rede.leEntrada = stdin === null || ctx.rede.leEntrada;
    }
    if (rest.some((r) => /^--(script-shell|node-options|userconfig|globalconfig|global|registry)(=|$)|^-g$/.test(r))) return deny(`${head} com opção que muda o shell, a configuração ou grava fora`);
    if (head === "deno" && rest.some((r) => /^-A$|^--allow-(all|net|run|env|ffi|sys)|^--allow-(read|write)$/.test(r))) return deny("deno com permissão ampla");
  }

  if (ctx.rede && !perguntou) {
    if (REDE_FECHADA.has(head)) return deny(`${head} não é permitido: a análise não vê o que ele envia ou executa`);
    const motivo = outraRede(head, rest, ctx);
    // chamado por `npx` e parecidos, o pedido já está feito
    if (motivo && !(sc.semRede && ctx.rede.motivos.size)) { const r = usaRede(motivo, motivo); if (r) return r; }
  }

  if (head === "find") {
    for (let j = 0; j < rest.length; j++) {
      if (/^-(exec|execdir|ok|okdir)$/.test(rest[j])) {
        let k = j + 1; const subWords: string[] = [];
        while (k < rest.length && rest[k] !== ";" && rest[k] !== "+") subWords.push(rest[k++]);
        const r = analyze({ words: subWords.filter((w) => w !== "{}"), piped: false, inSub: sc.inSub, stdin: null, semRede: true }, ctx);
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
      // `-mpip` e `-Im pip` são o mesmo que `-m pip`; a análise antiga não os vê
      const modulo = r === "-m" ? "" : ctx.rede ? /^-[bBdEhiIOPqsSuvVx]*m(.*)$/.exec(r)?.[1] : undefined;
      if (modulo !== undefined && (head === "python" || head === "pypy")) {
        const mod = modulo || (rest[j + 1] ?? "");
        if (/^(pip|pip3|ensurepip|http\.server|http|smtpd|aiosmtpd|ftplib|telnetlib|webbrowser|urllib|socketserver|xmlrpc\.server|venv|pydoc|code|pdb)$/.test(mod)) {
          if (!/^(pip3?|ensurepip|venv)$/.test(mod)) return deny(`python -m ${mod}`);
          const d = usaRede(`python -m ${mod}`, `instala ou baixa pacotes: python -m ${mod}`); if (d) return d;
        }
        if (ctx.rede && /^(pipx|uv|twine|poetry|conda)$/.test(mod)) { const d = usaRede(`python -m ${mod}`, `instala ou baixa pacotes: python -m ${mod}`); if (d) return d; }
        script = mod; break;
      }
      if (interp.includes(r)) { code = rest[j + 1] ?? ""; skip.add(j + 1); }
      else if (/^--(eval|print)=/.test(r)) code = r.slice(r.indexOf("=") + 1);
      else if (/^-[A-Za-z]{2,}$/.test(r) && interp.includes("-" + r[r.length - 1])) { code = rest[j + 1] ?? ""; skip.add(j + 1); }
      else if (head === "deno" && r === "eval") { code = rest.slice(j + 1).join(" "); for (let x = j + 1; x < rest.length; x++) skip.add(x); }
      else if (INTERP_VALUE_OPTS.has(r)) { ctx.rede?.executados.add(rest[j + 1] ?? ""); j++; continue; }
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
    // `curl x | (node)`: o grupo esconde o pipe, então vale qualquer interpretador que leia código da entrada
    if (ctx.rede && stdin === null && (script === "-" || script === "/dev/stdin" || (script === null && !rest.some((r) => /^(--test|--version|--help|-V|-h)$/.test(r) || (r === "-v" && !head.startsWith("py")))))) ctx.rede.leEntrada = true;
  }

  // caminhos: toda palavra (e o valor de --opcao=) precisa cair dentro do espaço de trabalho
  for (const [j, w] of rest.entries()) {
    if (skip.has(j)) continue;
    for (const c of pathCandidates(w)) { const r = checkPath(c, ctx); if (r) return deny(r); }
  }
  if (head === "tee") for (const w of rest) if (!w.startsWith("-")) { ctx.written.add(w); if (sc.piped && rede?.baixou) rede.baixados.add(w); }

  // remoção recursiva fora do padrão seguro
  if (head === "rm" && rest.some((r) => /^-[a-zA-Z]*[rRf]/.test(r)) && rest.some((r) => r === "*" || r === "." || r === "./" || r === "/" || r === ".." || /^\.\/?\*$/.test(r))) return deny("remoção recursiva ampla");
  if (b.ask.includes(head) && !ctx.ask && !perguntou) ctx.ask = `comando exige aprovação: ${head}`;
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
  const ctx: BashCtx = { rootReal, pol, cwds: [rootReal], vars: new Map([["PWD", rootReal]]), written: new Set(), executed: new Set(), ask: null,
    rede: !b.network && b.rede === "perguntar" ? { motivos: new Set(), baixou: false, enviados: new Set(), baixados: new Set(), criados: new Set(), executados: new Set(), leEntrada: false, shopt: false } : null };
  for (const sc of tokenize(command, false, 0, ctx.rede !== null)) {
    const r = analyze(sc, ctx);
    if (r) return r;
  }
  // grava um script e executa no mesmo comando: o conteúdo gravado é analisado como código inline
  const norm = (p: string) => p.replace(/^\.\//, "");
  if ([...ctx.executed].some((e) => [...ctx.written].some((w) => norm(w) === norm(e)))) {
    const d = codeDanger(flat); if (d) return deny(`${d} (script gravado e executado no mesmo comando)`);
  }
  if (ctx.rede) {
    // rede de segurança para o que a análise acima não enxergar (texto montado, programa que chama o curl); "...-Credentials" solto é nome de cabeçalho
    if (/\b(curl|wget)\b/i.test(flat) && flat.split(/[\s'"`@=<>,;|&(){}]+/).some((w) => SECRET_FILE.test(w.replace(ENV_DE_EXEMPLO, "$1")) && !/^[\w-]*credentials:?$/i.test(w))) return deny("curl ou wget no mesmo comando que um arquivo de segredo");
    const r = recusaNoFim(ctx, ctx.rede); if (r) return deny(r);
    // rede e instalação perguntam em todos os modos, inclusive com `ask` vazio (autonomous)
    if (ctx.rede.motivos.size) return { action: "ask", reason: [...ctx.rede.motivos, ...(ctx.ask ? [ctx.ask] : [])].join("; ") };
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
