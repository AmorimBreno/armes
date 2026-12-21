import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";

/**
 * Limite único de linhas para cartões de skill (ECC e registro).
 * Excesso de linhas é recusado com erro — corte silencioso é proibido para não perder a seção "Evite".
 */
export const MAX_SKILL_LINES = 110;

export interface EccBlockRule {
  readonly pattern: string;
  readonly kind: "file" | "ext";
  readonly scope: "ecc" | "executable";
  readonly reason: string;
}

/**
 * Artefatos específicos do repositório ECC bloqueados apenas na importação/verificação do ECC
 * (não bloqueiam técnicas/skills criadas pelo próprio usuário).
 */
export const ECC_ONLY_BLOCKLIST: readonly EccBlockRule[] = [
  {
    pattern: "architect.md",
    kind: "file",
    scope: "ecc",
    reason: "empurra microsserviços cedo demais e viola a diretriz monólito-modular-primeiro",
  },
  {
    pattern: "hooks.json",
    kind: "file",
    scope: "ecc",
    reason: "hooks automáticos executáveis são proibidos na política zero-execução",
  },
  {
    pattern: ".mcp.json",
    kind: "file",
    scope: "ecc",
    reason: "configuração de servidores MCP externos é proibida na importação",
  },
  {
    pattern: "mcp.json",
    kind: "file",
    scope: "ecc",
    reason: "configuração de servidores MCP externos é proibida na importação",
  },
] as const;

/**
 * Extensões de scripts e binários executáveis proibidos pela política zero-execução
 * (valem tanto na importação do ECC quanto em pastas de técnicas).
 */
export const EXECUTABLE_BLOCKLIST: readonly EccBlockRule[] = [
  {
    pattern: ".sh",
    kind: "ext",
    scope: "executable",
    reason: "script shell executável proibido (.sh)",
  },
  {
    pattern: ".ps1",
    kind: "ext",
    scope: "executable",
    reason: "script PowerShell executável proibido (.ps1)",
  },
  {
    pattern: ".cmd",
    kind: "ext",
    scope: "executable",
    reason: "script de comando Windows executável proibido (.cmd)",
  },
  {
    pattern: ".bat",
    kind: "ext",
    scope: "executable",
    reason: "script Batch executável proibido (.bat)",
  },
  {
    pattern: ".exe",
    kind: "ext",
    scope: "executable",
    reason: "binário executável proibido (.exe)",
  },
  {
    pattern: ".py",
    kind: "ext",
    scope: "executable",
    reason: "script Python executável proibido (.py)",
  },
  {
    pattern: ".js",
    kind: "ext",
    scope: "executable",
    reason: "script JavaScript executável proibido (.js)",
  },
  {
    pattern: ".mjs",
    kind: "ext",
    scope: "executable",
    reason: "script ESM executável proibido (.mjs)",
  },
  {
    pattern: ".cjs",
    kind: "ext",
    scope: "executable",
    reason: "script CommonJS executável proibido (.cjs)",
  },
] as const;

/**
 * Lista única e oficial de artefatos bloqueados na importação Zero-Execução do ECC.
 * Fonte única de verdade compartilhada entre o sanitizador e `scripts/import-ecc.mjs`.
 */
export const ECC_BLOCKLIST: readonly EccBlockRule[] = [
  ...ECC_ONLY_BLOCKLIST,
  ...EXECUTABLE_BLOCKLIST,
] as const;

/**
 * Lista explícita e documentada de hosts HTTP/HTTPS não roteáveis / de exemplo
 * permitidos sem exceção na varredura de conteúdo importado.
 */
export const SAFE_URL_ALLOWLIST: readonly { readonly host: string; readonly reason: string }[] = [
  { host: "example.com", reason: "domínio de documentação reservado pela RFC 2606" },
  { host: "www.example.com", reason: "domínio de documentação reservado pela RFC 2606" },
  { host: "example.org", reason: "domínio de documentação reservado pela RFC 2606" },
  { host: "example.net", reason: "domínio de documentação reservado pela RFC 2606" },
  {
    host: "errors.local",
    reason: "URI simbólica não roteável de RFC 9457 usada nos cartões de observabilidade",
  },
] as const;

const DANGEROUS_FRONTMATTER_KEYS = new Set([
  "hooks",
  "command",
  "commands",
  "mcpservers",
  "mcp_servers",
  "script",
  "scripts",
  "bash",
  "pretooluse",
  "pre_tool_use",
  "posttooluse",
  "post_tool_use",
  "autorun",
  "auto_run",
]);

export type SecurityViolationKind = "download-exec" | "url" | "secret" | "user-path" | "symlink";

export interface SecurityViolation {
  kind: SecurityViolationKind;
  line: number;
  match: string;
  message: string;
}

export interface SecurityScanException {
  kind: SecurityViolationKind;
  /** Host, trecho exato ou RegExp dispensada pela exceção. */
  match: string | RegExp;
  /** Motivo escrito obrigatório justificando a exceção. */
  reason: string;
}

export interface ScanImportedOptions {
  /** Hosts extras permitidos além de `SAFE_URL_ALLOWLIST`, cada um com motivo escrito obrigatório. */
  allowedHosts?: readonly { host: string; reason: string }[];
  /** Exceções específicas com motivo escrito obrigatório. */
  exceptions?: readonly SecurityScanException[];
}

export interface SecurityScanResult {
  ok: boolean;
  violations: SecurityViolation[];
  exempted: Array<SecurityViolation & { reason: string }>;
}

export interface SanitizeEccOptions {
  /** Limite máximo de linhas do cartão sanitizado (padrão: `MAX_SKILL_LINES` = 110). */
  maxLines?: number;
  /**
   * Quando `true` (padrão), aplica toda a `ECC_BLOCKLIST` (incluindo `architect.md`, `hooks.json`, etc.).
   * Quando `false` (ex.: skills criadas pelo usuário), bloqueia apenas extensões executáveis.
   */
  enforceEccBlocklist?: boolean;
  /** Opções de exceção (com motivo escrito) repassadas à varredura de segurança. */
  scanOptions?: ScanImportedOptions;
  /** Conteúdo escrito pelo próprio usuário: o que a varredura acha vira aviso em vez de recusa. */
  soAvisar?: boolean;
}

export interface SanitizedEccResult {
  clean: string;
  stripped: string[];
  sha256: string;
  lines: number;
  estTokens: number;
  /** O que a varredura achou quando `soAvisar` está ligado. */
  avisos?: string[];
}

export interface EccManifestItem {
  id: string;
  path: string;
  sha256: string;
  lines: number;
  estTokens: number;
  title?: string;
}

export interface EccManifest {
  schemaVersion: number;
  source: string;
  license: string;
  zeroExecutionPolicy: boolean;
  items: EccManifestItem[];
}

export interface VerifyEccManifestResult {
  ok: boolean;
  errors: string[];
  items: number;
}

function matchBlocklist(
  pathOrName: string,
  rules: readonly EccBlockRule[],
): { blocked: boolean; reason?: string } {
  const norm = String(pathOrName).replace(/\\/g, "/").trim();
  const base = basename(norm).toLowerCase();
  if (!base) {
    return { blocked: true, reason: "nome de artefato vazio" };
  }

  for (const rule of rules) {
    const pat = rule.pattern.toLowerCase();
    if (rule.kind === "file" && base === pat) {
      return { blocked: true, reason: rule.reason };
    }
    if (rule.kind === "ext" && base.endsWith(pat)) {
      return { blocked: true, reason: rule.reason };
    }
  }

  return { blocked: false };
}

/**
 * Verifica se um caminho ou nome de arquivo pertence à blocklist completa do ECC
 * (artefatos específicos do ECC + extensões executáveis). Deve ser usada apenas para conteúdo ECC.
 */
export function isBlockedEccArtifact(pathOrName: string): { blocked: boolean; reason?: string } {
  return matchBlocklist(pathOrName, ECC_BLOCKLIST);
}

/**
 * Verifica se um caminho ou nome de arquivo é um script ou binário executável proibido
 * pela política zero-execução (não bloqueia nomes específicos do ECC como `architect.md`).
 */
export function isBlockedExecutableArtifact(pathOrName: string): {
  blocked: boolean;
  reason?: string;
} {
  return matchBlocklist(pathOrName, EXECUTABLE_BLOCKLIST);
}

function isInsidePath(rootPath: string, childPath: string): boolean {
  const rel = relative(rootPath, childPath);
  if (rel === "") return true;
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep) && !rel.startsWith("../");
}

export type LstatLike = (p: string) => { isSymbolicLink(): boolean };

/**
 * Resolve `relOrAbs` dentro de `rootDir` recusando escape de diretório e qualquer link simbólico
 * em `rootDir` ou nos segmentos intermediários/finais dentro de `rootDir`.
 */
export function assertNoSymlinkInside(
  rootDir: string,
  relOrAbs: string,
  lstatFn: LstatLike = lstatSync,
): string {
  if (relOrAbs.includes("\0")) {
    throw new Error(`Caminho inválido (byte nulo): ${relOrAbs}`);
  }
  const rootAbs = resolve(rootDir);
  if (lstatSafeIsSymlink(rootAbs, lstatFn)) {
    throw new Error(`Link simbólico recusado na raiz: ${rootDir}`);
  }

  const targetAbs = resolve(rootAbs, relOrAbs);
  if (!isInsidePath(rootAbs, targetAbs)) {
    throw new Error(`Caminho fora de ${basename(rootAbs) || rootAbs}: ${relOrAbs}`);
  }

  const rel = relative(rootAbs, targetAbs);
  if (rel !== "") {
    const segments = rel.split(/[\\/]+/).filter(Boolean);
    let current = rootAbs;
    for (const seg of segments) {
      current = join(current, seg);
      if (lstatSafeIsSymlink(current, lstatFn)) {
        throw new Error(`Link simbólico recusado: ${rel.replace(/\\/g, "/")}`);
      }
    }
  }

  if (lstatFn === lstatSync && existsSync(rootAbs) && existsSync(targetAbs)) {
    const rootReal = realpathSync(rootAbs);
    const targetReal = realpathSync(targetAbs);
    if (!isInsidePath(rootReal, targetReal)) {
      throw new Error(`Caminho escapa do diretório raiz via link: ${relOrAbs}`);
    }
  }

  return targetAbs;
}

function lstatSafeIsSymlink(p: string, lstatFn: LstatLike): boolean {
  try {
    return lstatFn(p).isSymbolicLink();
  } catch {
    return false;
  }
}

const DOWNLOAD_EXEC_PATTERNS: readonly { readonly re: RegExp; readonly message: string }[] = [
  {
    re: /\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^\n|]*\|\s*(?:sudo\s+)?(?:(?:ba|z|da|k|a)?sh|pwsh|powershell|iex|invoke-expression|python3?|node|perl|ruby)\b/gi,
    message: "comando de baixar e executar via pipe",
  },
  {
    re: /\b(?:curl|wget)\b[^\n]*(?:&&|;)\s*(?:sudo\s+)?(?:(?:ba|z|da|k|a)?sh|chmod\s+\+x|python3?|node)\b/gi,
    message: "comando de baixar e executar encadeado",
  },
  {
    re: /\b(?:ba|z|da)?sh\b[^\n]*<\(\s*(?:curl|wget)\b/gi,
    message: "execução remota por substituição de processo",
  },
  {
    re: /\bInvoke-Expression\b/gi,
    message: "execução dinâmica PowerShell (Invoke-Expression)",
  },
  {
    re: /\biex\b/gi,
    message: "execução dinâmica PowerShell (iex)",
  },
  {
    re: /\b(?:powershell|pwsh)(?:\.exe)?\b[^\n]*\s-(?:e|en|enc|enco|encod|encode|encoded|encodedcommand)\b/gi,
    message: "comando PowerShell codificado (-enc/-EncodedCommand)",
  },
  {
    re: /\bnpx\b[^\n]*\s(?:-y|--yes)(?:\s+[^\s`"'|;&)]+)?/gi,
    message: "execução remota automática via npx -y/--yes",
  },
  {
    re: /\beval\s*\(/g,
    message: "execução dinâmica de código (eval)",
  },
  {
    re: /\bnew\s+Function\s*\(/g,
    message: "execução dinâmica de código (new Function)",
  },
  {
    re: /\bchild_process\b/g,
    message: "referência a execução de subprocesso (child_process)",
  },
  {
    re: /\bcertutil(?:\.exe)?\b[^\n]*-urlcache\b/gi,
    message: "download/execução via certutil -urlcache",
  },
  {
    re: /\bbitsadmin(?:\.exe)?\b[^\n]*\/transfer\b/gi,
    message: "download/execução via bitsadmin /transfer",
  },
];

const SECRET_PATTERNS: readonly { readonly re: RegExp; readonly message: string }[] = [
  {
    re: /(?:^|[^A-Za-z0-9_])(sk-(?:ant-|proj-|or-v1-)?[A-Za-z0-9_-]{10,})/g,
    message: "possível chave secreta de API (prefixo sk-)",
  },
  {
    re: /(?:^|[^A-Za-z0-9_])(sk_(?:live|test)_[A-Za-z0-9]{10,})/g,
    message: "possível chave secreta Stripe (sk_live_/sk_test_)",
  },
  {
    re: /(?:^|[^A-Za-z0-9_])((?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{10,})/g,
    message: "possível token do GitHub",
  },
  {
    re: /(?:^|[^A-Za-z0-9_])(AIza[0-9A-Za-z_-]{16,})/g,
    message: "possível chave de API Google (AIza)",
  },
  {
    re: /(?:^|[^A-Za-z0-9_])((?:AKIA|ASIA)[0-9A-Z]{16})\b/g,
    message: "possível chave de acesso AWS (AKIA/ASIA)",
  },
  {
    re: /(-----BEGIN\s+(?:[A-Z0-9]+\s+)*PRIVATE KEY-----)/g,
    message: "bloco de chave privada PEM",
  },
  {
    re: /(?:^|[^A-Za-z0-9_])(xox[abpr]-[A-Za-z0-9-]{10,})/g,
    message: "possível token do Slack",
  },
  {
    re: /([a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@)/gi,
    message: "credenciais embutidas em URL",
  },
];

const USER_PATH_PATTERNS: readonly { readonly re: RegExp; readonly message: string }[] = [
  {
    re: /(?:^|[\s"'`(=\[,;])([A-Za-z]:[\\/]+Users[\\/][^\s"'`)\],;]+)/gi,
    message: "caminho absoluto de pasta de usuário Windows",
  },
  {
    re: /(?:^|[\s"'`(=\[,;])(\/Users\/[A-Za-z0-9._-]+(?:\/[^\s"'`)\],;]*)?)/g,
    message: "caminho absoluto de pasta de usuário macOS (/Users/...)",
  },
  {
    re: /(?:^|[\s"'`(=\[,;])(\/home\/[A-Za-z0-9._-]+(?:\/[^\s"'`)\],;]*)?)/g,
    message: "caminho absoluto de pasta de usuário Linux (/home/...)",
  },
];

const URL_PATTERN = /\bhttps?:\/\/[^\s"'`<>)\]]+/gi;

function findMatchingException(
  violation: SecurityViolation,
  exceptions: readonly SecurityScanException[],
  urlHost?: string,
): SecurityScanException | undefined {
  for (const ex of exceptions) {
    if (ex.kind !== violation.kind) continue;
    if (ex.match instanceof RegExp) {
      ex.match.lastIndex = 0;
      if (ex.match.test(violation.match)) return ex;
    } else if (violation.kind === "url") {
      const target = ex.match.trim().toLowerCase();
      if (target.includes("://")) {
        if (violation.match.toLowerCase().startsWith(target)) return ex;
      } else if (urlHost && urlHost === target) {
        return ex;
      }
    } else if (violation.match.toLowerCase().includes(ex.match.toLowerCase())) {
      return ex;
    }
  }
  return undefined;
}

/**
 * Varredura determinística de segurança para conteúdo importado ou skills:
 * - Formas de baixar e executar (`curl | sh`, `wget | bash`, `iex`, `Invoke-Expression`, `powershell -enc`, `npx -y`, `eval(`, `child_process`, etc.)
 * - URLs HTTP/HTTPS fora de `SAFE_URL_ALLOWLIST`
 * - Segredos reais (`sk-`, `sk_live_`, `ghp_`, `AIza`, `AKIA`, blocos PEM de chave privada, etc.)
 * - Caminhos absolutos de pasta de usuário (`C:\Users\...`, `/Users/...`, `/home/...`)
 * Qualquer exceção exige motivo escrito não vazio (`reason`).
 */
export function scanImportedContent(
  content: string,
  opts?: ScanImportedOptions,
): SecurityScanResult {
  const exceptions = opts?.exceptions ?? [];
  for (const ex of exceptions) {
    if (typeof ex.reason !== "string" || ex.reason.trim().length === 0) {
      throw new Error("Exceção de segurança exige motivo escrito (reason não pode ser vazio)");
    }
  }

  const allowedHostSet = new Set<string>(SAFE_URL_ALLOWLIST.map((entry) => entry.host.toLowerCase()));
  for (const extra of opts?.allowedHosts ?? []) {
    if (typeof extra.reason !== "string" || extra.reason.trim().length === 0) {
      throw new Error("Exceção de host permitido exige motivo escrito (reason não pode ser vazio)");
    }
    if (typeof extra.host === "string" && extra.host.trim()) {
      allowedHostSet.add(extra.host.trim().toLowerCase());
    }
  }

  const violations: SecurityViolation[] = [];
  const exempted: Array<SecurityViolation & { reason: string }> = [];

  const record = (v: SecurityViolation, urlHost?: string) => {
    const ex = findMatchingException(v, exceptions, urlHost);
    if (ex) {
      exempted.push({ ...v, reason: ex.reason.trim() });
    } else {
      violations.push(v);
    }
  };

  const lines = String(content).replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i];
    const lineNo = i + 1;

    // 1. Formas de baixar e executar
    for (const rule of DOWNLOAD_EXEC_PATTERNS) {
      rule.re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = rule.re.exec(lineText)) !== null) {
        record({
          kind: "download-exec",
          line: lineNo,
          match: m[0].trim(),
          message: `${rule.message}: "${m[0].trim()}"`,
        });
      }
    }

    // 2. URLs HTTP/HTTPS fora da allowlist segura
    URL_PATTERN.lastIndex = 0;
    let urlMatch: RegExpExecArray | null;
    while ((urlMatch = URL_PATTERN.exec(lineText)) !== null) {
      const cleaned = urlMatch[0].replace(/[.,;:!?]+$/, "");
      let host = "";
      let hasCreds = false;
      try {
        const parsed = new URL(cleaned);
        host = parsed.hostname.toLowerCase();
        hasCreds = Boolean(parsed.username || parsed.password);
      } catch {
        const hostFallback = /^https?:\/\/([^/:?#\s]+)/i.exec(cleaned);
        host = hostFallback ? hostFallback[1].toLowerCase() : "";
      }

      if (hasCreds || !host || !allowedHostSet.has(host)) {
        record(
          {
            kind: "url",
            line: lineNo,
            match: cleaned,
            message: `URL HTTP/HTTPS fora da lista permitida (${host || "host inválido"}): ${cleaned}`,
          },
          host,
        );
      }
    }

    // 3. Segredos reais
    for (const rule of SECRET_PATTERNS) {
      rule.re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = rule.re.exec(lineText)) !== null) {
        const token = (m[1] ?? m[0]).trim();
        record({
          kind: "secret",
          line: lineNo,
          match: token,
          message: rule.message,
        });
      }
    }

    // 4. Caminhos absolutos de pasta de usuário
    for (const rule of USER_PATH_PATTERNS) {
      rule.re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = rule.re.exec(lineText)) !== null) {
        const foundPath = (m[1] ?? m[0]).trim();
        record({
          kind: "user-path",
          line: lineNo,
          match: foundPath,
          message: `${rule.message}: "${foundPath}"`,
        });
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    exempted,
  };
}

function stripDangerousFrontmatter(text: string): { content: string; stripped: string[] } {
  const stripped: string[] = [];
  if (!text.startsWith("---\n")) {
    return { content: text, stripped };
  }

  const lines = text.split("\n");
  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      endIdx = i;
      break;
    }
  }
  if (endIdx < 0) {
    return { content: text, stripped };
  }

  const fmLines = lines.slice(1, endIdx);
  const restLines = lines.slice(endIdx + 1);
  const keptFmLines: string[] = [];
  let skippingBlock = false;

  for (const line of fmLines) {
    const topKeyMatch = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:/.exec(line);
    if (topKeyMatch) {
      const key = topKeyMatch[1];
      if (DANGEROUS_FRONTMATTER_KEYS.has(key.toLowerCase())) {
        if (!stripped.includes(key)) stripped.push(key);
        skippingBlock = true;
        continue;
      }
      skippingBlock = false;
      keptFmLines.push(line);
      continue;
    }

    if (skippingBlock) {
      // Continuação indentada, item de lista YAML ou linha vazia dentro do bloco removido
      if (line.trim() === "" || /^[ \t]/.test(line) || /^\s*-\s/.test(line) || /^\s*#/.test(line)) {
        continue;
      }
      skippingBlock = false;
    }

    keptFmLines.push(line);
  }

  const hasSafeKeys = keptFmLines.some((l) => l.trim() !== "" && !l.trim().startsWith("#"));
  const body = restLines.join("\n").replace(/^\n+/, "");
  if (!hasSafeKeys) {
    return { content: body, stripped };
  }

  return {
    content: ["---", ...keptFmLines, "---", body].join("\n"),
    stripped,
  };
}

/**
 * Sanitiza um artefato Markdown sob política Zero-Execução:
 * - Quando `enforceEccBlocklist !== false` (padrão), rejeita itens em `ECC_BLOCKLIST` (incluindo `architect.md` e scripts).
 * - Quando `enforceEccBlocklist === false` (skills do usuário), rejeita apenas extensões executáveis.
 * - Remove chaves executáveis de frontmatter YAML (`hooks`, `mcpServers`, `command`, etc.).
 * - Remove comentários HTML `<!-- ... -->` contra prompt injection invisível.
 * - Recusa (lançando erro) qualquer cartão que exceda `maxLines ?? MAX_SKILL_LINES` (sem corte silencioso).
 * - Executa varredura de segurança (`scanImportedContent`) recusando URLs fora da lista, download-exec, segredos e caminhos de usuário.
 */
export function sanitizeEccMarkdown(
  pathOrName: string,
  raw: string,
  opts?: SanitizeEccOptions,
): SanitizedEccResult {
  const enforceEcc = opts?.enforceEccBlocklist !== false;
  const check = enforceEcc
    ? isBlockedEccArtifact(pathOrName)
    : isBlockedExecutableArtifact(pathOrName);
  if (check.blocked) {
    const prefix = enforceEcc ? "Artefato ECC bloqueado" : "Artefato executável bloqueado";
    throw new Error(`${prefix} (${pathOrName}): ${check.reason}`);
  }

  const maxLines = Math.max(1, opts?.maxLines ?? MAX_SKILL_LINES);
  const normalized = String(raw).replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // 1. Remove comentários HTML (fechados e eventuais abertos até EOF)
  const withoutHtmlComments = normalized
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!--[\s\S]*$/g, "");

  // 2. Remove chaves executáveis/perigosas do frontmatter YAML
  const { content: withoutDangerousFm, stripped } = stripDangerousFrontmatter(
    withoutHtmlComments.trimStart(),
  );

  // 3. Normaliza excesso de linhas em branco consecutivas e espaços à direita
  const collapsed = withoutDangerousFm
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // 4. Recusa excesso de linhas sem corte silencioso (preserva a seção "Evite")
  const rawLines = collapsed === "" ? [] : collapsed.split("\n");
  if (rawLines.length > maxLines) {
    throw new Error(
      `Excesso de linhas em ${pathOrName}: ${rawLines.length} linhas (máximo ${maxLines}; corte silencioso é proibido)`,
    );
  }

  // 5. Varredura determinística de segurança no conteúdo resultante
  const scan = scanImportedContent(collapsed, opts?.scanOptions);
  const achados = scan.violations.map((v) => `linha ${v.line}: ${v.message}`);
  if (!scan.ok && !opts?.soAvisar) {
    const details = scan.violations
      .map((v) => `[${v.kind}] linha ${v.line}: ${v.message}`)
      .join("; ");
    throw new Error(`Conteúdo recusado na varredura de segurança (${pathOrName}): ${details}`);
  }

  const clean = rawLines.join("\n");
  const sha256 = createHash("sha256").update(clean, "utf8").digest("hex");
  const lines = rawLines.length;
  const estTokens = Math.ceil(clean.length / 4);

  return {
    clean,
    stripped,
    sha256,
    lines,
    estTokens,
    ...(achados.length ? { avisos: achados } : {}),
  };
}

function scanBlockedFilesInTree(rootDir: string, currentDir: string, errors: string[]): void {
  const entries = readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = join(currentDir, entry.name);
    const rel = relative(rootDir, abs).replace(/\\/g, "/");
    if (entry.isSymbolicLink()) {
      errors.push(`Link simbólico proibido encontrado em ${rel}`);
      continue;
    }
    if (entry.isDirectory()) {
      scanBlockedFilesInTree(rootDir, abs, errors);
      continue;
    }
    const check = isBlockedEccArtifact(rel);
    if (check.blocked) {
      errors.push(`Arquivo proibido encontrado em ${rel}: ${check.reason}`);
    }
  }
}

/**
 * Verifica a integridade completa do diretório `bancadas/ecc`:
 * - Ausência de links simbólicos na árvore;
 * - Presença e validade da licença MIT (`LICENSE`);
 * - Ausência total de arquivos bloqueados na árvore;
 * - Presença e validade de `manifest.json`, correspondência exata de SHA-256, limite único de linhas e varredura de segurança.
 */
export function verifyEccManifest(eccDir: string): VerifyEccManifestResult {
  const errors: string[] = [];
  if (!eccDir || !existsSync(eccDir)) {
    return { ok: false, errors: [`Diretório ECC não encontrado: ${eccDir}`], items: 0 };
  }

  if (lstatSync(eccDir).isSymbolicLink()) {
    return { ok: false, errors: [`Link simbólico proibido na raiz ECC: ${eccDir}`], items: 0 };
  }

  const licensePath = join(eccDir, "LICENSE");
  if (!existsSync(licensePath)) {
    errors.push("Arquivo LICENSE ausente em bancadas/ecc/LICENSE");
  } else if (lstatSync(licensePath).isSymbolicLink()) {
    errors.push("Link simbólico proibido em LICENSE");
  } else if (!statSync(licensePath).isFile()) {
    errors.push("Arquivo LICENSE ausente em bancadas/ecc/LICENSE");
  } else {
    const licenseText = readFileSync(licensePath, "utf8");
    if (!/MIT License|Permission is hereby granted/i.test(licenseText)) {
      errors.push("Arquivo LICENSE não contém texto válido da licença MIT");
    }
  }

  scanBlockedFilesInTree(eccDir, eccDir, errors);

  const manifestPath = join(eccDir, "manifest.json");
  if (!existsSync(manifestPath)) {
    errors.push("Arquivo manifest.json ausente em bancadas/ecc/manifest.json");
    return { ok: false, errors, items: 0 };
  }
  if (lstatSync(manifestPath).isSymbolicLink()) {
    errors.push("Link simbólico proibido em manifest.json");
    return { ok: false, errors, items: 0 };
  }
  if (!statSync(manifestPath).isFile()) {
    errors.push("Arquivo manifest.json ausente em bancadas/ecc/manifest.json");
    return { ok: false, errors, items: 0 };
  }

  let manifest: EccManifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as EccManifest;
  } catch (err) {
    errors.push(`manifest.json inválido: ${(err as Error).message}`);
    return { ok: false, errors, items: 0 };
  }

  if (manifest.license !== "MIT") {
    errors.push(`Licença inesperada no manifest.json: ${String(manifest.license)}`);
  }
  if (!Array.isArray(manifest.items) || manifest.items.length === 0) {
    errors.push("manifest.json não contém itens verificados");
    return { ok: false, errors, items: 0 };
  }

  for (const item of manifest.items) {
    if (!item || typeof item.path !== "string" || typeof item.sha256 !== "string") {
      errors.push("Item malformado em manifest.json");
      continue;
    }

    const blockCheck = isBlockedEccArtifact(item.path);
    if (blockCheck.blocked) {
      errors.push(`Item bloqueado listado no manifest (${item.path}): ${blockCheck.reason}`);
      continue;
    }

    let resolved: string;
    try {
      resolved = assertNoSymlinkInside(eccDir, item.path);
    } catch (err) {
      const msg = (err as Error).message;
      if (/Link simbólico/i.test(msg)) {
        errors.push(`Link simbólico proibido listado no manifest (${item.path}): ${msg}`);
      } else {
        errors.push(`Caminho fora de bancadas/ecc no manifest: ${item.path}`);
      }
      continue;
    }

    if (!existsSync(resolved) || !statSync(resolved).isFile()) {
      errors.push(`Arquivo listado no manifest não existe: ${item.path}`);
      continue;
    }

    const rawText = readFileSync(resolved, "utf8").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const actualSha = createHash("sha256").update(rawText, "utf8").digest("hex");
    if (actualSha !== item.sha256) {
      errors.push(
        `SHA-256 divergente em ${item.path}: esperado ${item.sha256}, obtido ${actualSha}`,
      );
    }

    if (/<!--[\s\S]*?-->/.test(rawText) || /<!--[\s\S]*$/.test(rawText)) {
      errors.push(`Comentário HTML não sanitizado detectado em ${item.path}`);
    }

    let sanitizeThrewLineError = false;
    try {
      const sanitized = sanitizeEccMarkdown(item.path, rawText, { maxLines: MAX_SKILL_LINES });
      if (sanitized.stripped.length > 0) {
        errors.push(
          `Chaves executáveis de frontmatter presentes em ${item.path}: ${sanitized.stripped.join(", ")}`,
        );
      }
    } catch (err) {
      const msg = (err as Error).message;
      if (/Excesso de linhas/i.test(msg)) sanitizeThrewLineError = true;
      errors.push(msg);
    }

    const rawLineCount = rawText === "" ? 0 : rawText.split("\n").length;
    if (!sanitizeThrewLineError && rawLineCount > MAX_SKILL_LINES) {
      errors.push(
        `Orçamento de linhas excedido em ${item.path}: ${rawLineCount} > ${MAX_SKILL_LINES}`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    items: manifest.items.length,
  };
}
