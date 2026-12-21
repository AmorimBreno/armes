import { ehArquivoTeste } from "./detectors.js";
import { parseDiffUnificado } from "./escopo.js";

export type ClasseSeguranca = "segredo" | "estreita" | "larga" | "nenhuma";

export interface AchadoSeguranca {
  classe: Exclude<ClasseSeguranca, "nenhuma">;
  regra: string;
  arquivo: string;
  linha: number;
  trecho: string;
  mensagem: string;
}

export interface ResultadoSeguranca {
  bloqueia: boolean;
  segredos: AchadoSeguranca[];
  estreita: AchadoSeguranca[];
  larga: AchadoSeguranca[];
  classe: ClasseSeguranca;
}

function mascararComentarios(linha: string): string {
  let out = "";
  let quote: string | null = null;
  let escaped = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    const next = linha[i + 1] ?? "";
    if (quote) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "/" && next === "/") break;
    if (ch === "/" && next === "*") {
      const end = linha.indexOf("*/", i + 2);
      if (end === -1) break;
      out += " ".repeat(end + 2 - i);
      i = end + 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      out += ch;
      continue;
    }
    out += ch;
  }
  return out;
}

function mascararStringsEComentarios(linha: string): string {
  const semComent = mascararComentarios(linha);
  let out = "";
  let quote: string | null = null;
  let escaped = false;
  for (let i = 0; i < semComent.length; i++) {
    const ch = semComent[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      out += " ";
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      out += " ";
      continue;
    }
    out += ch;
  }
  return out;
}

function ocultarSegredo(texto: string, match: string): string {
  const visivel = match.length > 10 ? `${match.slice(0, 8)}***` : "***";
  return texto.replace(match, visivel).trim().slice(0, 160);
}

const PLACEHOLDER_PALAVRA_RE =
  /(?:example|exemplo|placeholder|dummy|fake|changeme|troque|sua[-_ ]?chave|seu[-_ ]?segredo|your[-_ ]?(?:api[-_ ]?)?key|replace[-_ ]?me|^xxx+$|^000+$|^\*+$|^todo$|^tbd$|^test(?:e)?$|^null$|^undefined$|^none$)/i;

function ehPlaceholderGenerico(valor: string): boolean {
  const v = valor.trim();
  if (!v || v.length < 6) return true;
  if (/^<[^>]+>$/.test(v) || /^\$\{[^}]+\}$/.test(v) || /^\{\{[^}]+\}\}$/.test(v) || /^\[[^\]]+\]$/.test(v)) {
    return true;
  }
  if (/^(.)\1{4,}$/.test(v)) return true;
  return PLACEHOLDER_PALAVRA_RE.test(v);
}

/** Valor de atribuição com cara de segredo: rótulo ("Chave de API") e nome de campo ("campo_segredo") não são. */
function pareceSegredo(valor: string): boolean {
  const v = valor.trim();
  return !ehPlaceholderGenerico(v) && !/\s/.test(v) && (/\d/.test(v) || v.length >= 20);
}

function ehPlaceholderPrefixo(token: string): boolean {
  return /<[^>]+>|example|exemplo|placeholder|sua-chave|your-key|xxx{2,}/i.test(token);
}

const PREFIX_SECRET_PATTERNS: { regra: string; re: RegExp; filtrarExemplo: boolean }[] = [
  { regra: "chave-openrouter", re: /\bsk-or-(?:v1-)?[A-Za-z0-9_-]{6,}\b/, filtrarExemplo: true },
  { regra: "chave-anthropic", re: /\bsk-ant-[A-Za-z0-9_-]{6,}\b/, filtrarExemplo: true },
  { regra: "chave-openai-proj", re: /\bsk-proj-[A-Za-z0-9_-]{6,}\b/, filtrarExemplo: true },
  { regra: "token-github", re: /\bghp_[A-Za-z0-9]{10,}\b/, filtrarExemplo: true },
  { regra: "token-github", re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/, filtrarExemplo: true },
  { regra: "chave-openai", re: /\bsk-[A-Za-z0-9]{32,}\b/, filtrarExemplo: true },
  { regra: "chave-stripe", re: /\b[sr]k_live_[A-Za-z0-9]{10,}\b/, filtrarExemplo: true },
  { regra: "chave-google", re: /\bAIza[0-9A-Za-z_-]{30,}/, filtrarExemplo: true },
  { regra: "token-slack", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/, filtrarExemplo: true },
  { regra: "chave-aws", re: /\bAKIA[0-9A-Z]{16}\b/, filtrarExemplo: false },
  { regra: "chave-privada-pem", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, filtrarExemplo: false },
];

const QUOTED_SECRET_ASSIGN_RE =
  /\b([A-Z0-9_]*(?:API_KEY|SECRET|PRIVATE_KEY|ACCESS_TOKEN|AUTH_TOKEN)|(?:apiKey|apiSecret|secretKey|clientSecret|jwtSecret|privateKey))\b\s*[:=]\s*["'`]([^"'`\r\n]*)["'`]/;
const ENV_SECRET_ASSIGN_RE =
  /^\s*(?:export\s+)?([A-Z0-9_]*(?:API_KEY|SECRET|PRIVATE_KEY|ACCESS_TOKEN|AUTH_TOKEN))\s*=\s*([^\s"'`#;,)]+)/;
const ENV_LOOKUP_RE = /\b(?:process\.env|import\.meta\.env|os\.environ|Deno\.env|Bun\.env)\b|\$\{?[A-Z_][A-Z0-9_]*\}?/;

// Superfície estreita (VERI-08)
const AUTH_RE =
  /\b(?:auth|auth[A-Z]\w*|[a-z]+Auth|jwt|jsonwebtoken|signToken|verifyToken|bearer|oauth|passport|session|sessao|Set-Cookie|cookieParser|httpOnly|sameSite|rbac|hasPermission|checkPermission|permiss(?:ao|oes)|authorize|requireAuth|authenticate|autentica\w*|bcrypt|argon2|scrypt|pbkdf2|timingSafeEqual)\b/i;
const SQL_TEMPLATE_RE = /`[^`]*\b(?:SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b[^`]*\$\{/i;
const SQL_CONCAT_RE = /["'][^"']*\b(?:SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b[^"']*["']\s*\+/i;
const EXEC_DIRECT_RE = /(?:^|[^.\w$])exec\s*\(|\b(?:child_process|cp|childProcess)\s*\.\s*exec\s*\(|\bexecSync\s*\(/;
const SPAWN_SHELL_RE = /\bspawn(?:Sync)?\s*\([\s\S]*?\bshell\s*:\s*(?:true|["'])/;
const EVAL_RE = /(?:^|[^.\w$])eval\s*\(/;
const NEW_FUNCTION_RE = /\bnew\s+Function\s*\(/;
const DANGEROUS_HTML_RE = /\bdangerouslySetInnerHTML\b/;
const INNER_HTML_RE = /\.(?:innerHTML|outerHTML)\s*=/;

// Superfície larga (VERI-08)
const FETCH_RE = /(?:^|[^.\w$])fetch\s*\(/;
const FS_RE = /\b(?:fs|fsp|fsPromises)\s*\.\s*\w+\s*\(|\bfrom\s+["']node:fs(?:\/promises)?["']/;
const DB_QUERY_RE =
  /\b(?:db|pool|client|prisma|knex|sequelize|mongoose|sqlite|conn|connection)\s*\.\s*(?:query|execute|prepare|run|all|get|findMany|findUnique|findFirst|create|update|delete|raw)\s*\(/i;

/**
 * Classifica o impacto de segurança de um diff unificado (VERI-08):
 * - `segredos`: bloqueia em todos os níveis;
 * - `estreita`: superfície sensível (auth/sessão/JWT/cookies/RBAC, SQL concatenado, exec/spawn shell, eval, new Function, innerHTML);
 * - `larga`: I/O externo ou persistência (`fetch`, `fs.`, queries de banco).
 */
export function tocouSeguranca(diff: string): ResultadoSeguranca {
  const arquivos = parseDiffUnificado(diff);
  const segredos: AchadoSeguranca[] = [];
  const estreita: AchadoSeguranca[] = [];
  const larga: AchadoSeguranca[] = [];

  for (const arq of arquivos) {
    if (arq.apagado || arq.binario || !arq.caminho) continue;

    for (const hunk of arq.hunks) {
      const adicionadas = hunk.linhas.filter((l) => l.tipo === "+" && l.linhaNova !== undefined);

      for (let i = 0; i < adicionadas.length; i++) {
        const l = adicionadas[i];
        const linha = l.linhaNova!;
        const texto = l.texto;
        const semComent = mascararComentarios(texto);
        const codigo = mascararStringsEComentarios(texto);

        // 1) Segredos (duro)
        let achouSegredoNaLinha = false;
        for (const pat of PREFIX_SECRET_PATTERNS) {
          const m = pat.re.exec(texto);
          if (m && (!pat.filtrarExemplo || !ehPlaceholderPrefixo(m[0]))) {
            achouSegredoNaLinha = true;
            segredos.push({
              classe: "segredo",
              regra: pat.regra,
              arquivo: arq.caminho,
              linha,
              trecho: ocultarSegredo(texto, m[0]),
              mensagem: `possível segredo (${pat.regra}) em ${arq.caminho}:${linha}`,
            });
          }
        }

        // em teste, atribuição genérica é quase sempre valor fictício; chave com prefixo de provedor continua barrada acima
        if (!achouSegredoNaLinha && !ehArquivoTeste(arq.caminho) && !ENV_LOOKUP_RE.test(semComent)) {
          const mq = QUOTED_SECRET_ASSIGN_RE.exec(semComent);
          if (mq) {
            const [, chave, valor] = mq;
            if (pareceSegredo(valor)) {
              segredos.push({
                classe: "segredo",
                regra: "atribuicao-segredo",
                arquivo: arq.caminho,
                linha,
                trecho: ocultarSegredo(texto, valor),
                mensagem: `possível segredo atribuído a ${chave} em ${arq.caminho}:${linha}`,
              });
            }
          } else {
            const me = ENV_SECRET_ASSIGN_RE.exec(texto);
            if (me) {
              const [, chave, valor] = me;
              if (pareceSegredo(valor) && !/^[a-zA-Z_$][\w$.]*$/.test(valor)) {
                segredos.push({
                  classe: "segredo",
                  regra: "atribuicao-segredo",
                  arquivo: arq.caminho,
                  linha,
                  trecho: ocultarSegredo(texto, valor),
                  mensagem: `possível segredo em variável ${chave} em ${arq.caminho}:${linha}`,
                });
              }
            }
          }
        }

        // 2) Superfície estreita
        if (SQL_TEMPLATE_RE.test(semComent) || SQL_CONCAT_RE.test(semComent)) {
          estreita.push({
            classe: "estreita",
            regra: "sql-concatenado",
            arquivo: arq.caminho,
            linha,
            trecho: texto.trim().slice(0, 160),
            mensagem: `SQL concatenado/interpolado em ${arq.caminho}:${linha}`,
          });
        }

        if (AUTH_RE.test(codigo) || /\bSet-Cookie\b/i.test(semComent)) {
          estreita.push({
            classe: "estreita",
            regra: "auth-sessao-permissoes",
            arquivo: arq.caminho,
            linha,
            trecho: texto.trim().slice(0, 160),
            mensagem: `código de autenticação/sessão/permissões em ${arq.caminho}:${linha}`,
          });
        }

        const janelaSpawn = adicionadas
          .slice(i, Math.min(adicionadas.length, i + 4))
          .map((x) => mascararComentarios(x.texto))
          .join(" ");
        if (
          EXEC_DIRECT_RE.test(codigo) ||
          (/\bspawn(?:Sync)?\s*\(/.test(codigo) && SPAWN_SHELL_RE.test(janelaSpawn))
        ) {
          estreita.push({
            classe: "estreita",
            regra: "execucao-shell",
            arquivo: arq.caminho,
            linha,
            trecho: texto.trim().slice(0, 160),
            mensagem: `execução de comando com shell (exec/execSync/spawn) em ${arq.caminho}:${linha}`,
          });
        }

        if (EVAL_RE.test(codigo) || NEW_FUNCTION_RE.test(codigo)) {
          estreita.push({
            classe: "estreita",
            regra: "eval-dinamico",
            arquivo: arq.caminho,
            linha,
            trecho: texto.trim().slice(0, 160),
            mensagem: `execução dinâmica (eval/new Function) em ${arq.caminho}:${linha}`,
          });
        }

        if (DANGEROUS_HTML_RE.test(codigo) || INNER_HTML_RE.test(codigo)) {
          estreita.push({
            classe: "estreita",
            regra: "html-inseguro",
            arquivo: arq.caminho,
            linha,
            trecho: texto.trim().slice(0, 160),
            mensagem: `injeção direta de HTML (dangerouslySetInnerHTML/innerHTML) em ${arq.caminho}:${linha}`,
          });
        }

        // 3) Superfície larga
        if (FETCH_RE.test(codigo)) {
          larga.push({
            classe: "larga",
            regra: "fetch-rede",
            arquivo: arq.caminho,
            linha,
            trecho: texto.trim().slice(0, 160),
            mensagem: `chamada de rede fetch() em ${arq.caminho}:${linha}`,
          });
        }
        if (FS_RE.test(semComent)) {
          larga.push({
            classe: "larga",
            regra: "sistema-arquivos",
            arquivo: arq.caminho,
            linha,
            trecho: texto.trim().slice(0, 160),
            mensagem: `acesso a sistema de arquivos (fs) em ${arq.caminho}:${linha}`,
          });
        }
        if (DB_QUERY_RE.test(codigo)) {
          larga.push({
            classe: "larga",
            regra: "consulta-banco",
            arquivo: arq.caminho,
            linha,
            trecho: texto.trim().slice(0, 160),
            mensagem: `consulta ao banco de dados em ${arq.caminho}:${linha}`,
          });
        }
      }
    }
  }

  const bloqueia = segredos.length > 0;
  const classe: ClasseSeguranca =
    segredos.length > 0 ? "segredo" : estreita.length > 0 ? "estreita" : larga.length > 0 ? "larga" : "nenhuma";

  return { bloqueia, segredos, estreita, larga, classe };
}
