/** O que é segredo e não pode chegar a quem roda dentro do projeto nem a outro modelo: as senhas do app e os arquivos de segredo. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { arquivoDeSegredo } from "./permissions.js";

/** Com elas se responde um cartão no lugar da pessoa (`ARMES_CORE_TOKEN`), se captura a tela ou se gasta a chave. */
const DO_APP = ["ARMES_CORE_TOKEN", "ARMES_CAPTURA_URL", "ARMES_CAPTURA_TOKEN", "ARMES_OPENROUTER_KEY"] as const;
let guardados: NodeJS.ProcessEnv = {};

/** Na abertura do núcleo: o que o app de desktop mandou sai do ambiente, e nenhum processo aberto depois o herda. */
export function guardarSegredosDoApp(env: NodeJS.ProcessEnv = process.env): void {
  for (const k of DO_APP) {
    if (env[k] === undefined) continue;
    guardados[k] = env[k];
    delete env[k];
  }
}

/** O ambiente com o que `guardarSegredosDoApp` tirou, para o núcleo usar. Nunca para um processo filho. */
export const ambienteDoApp = (): NodeJS.ProcessEnv => ({ ...process.env, ...guardados });

/** Só para teste. */
export const esquecerSegredosDoApp = (): void => { guardados = {}; };

/** O ambiente de um comando do projeto: sem as chaves de `tirar` e sem nada do Armes. No Windows o nome não diferencia maiúsculas. */
export function ambienteDosFilhos(tirar: readonly string[], env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const fora = new Set(tirar.map((k) => k.toUpperCase()));
  return Object.fromEntries(Object.entries(env).filter(([k]) => !fora.has(k.toUpperCase()) && !/^ARMES_/i.test(k)));
}

/** O diff que vai a um modelo: de um arquivo de segredo fica o nome, sem o conteúdo, como em `read_file`. */
export function semConteudoDeSegredo(patch: string): string {
  // só depois de `\n`: um `\r` solto dentro do arquivo também começa linha para `^`, e dali em diante o conteúdo passaria
  return patch
    .split(/(?<=\n)(?=diff --git )/)
    .map((b) => {
      const nome = /^diff --git .* "?b\/(.+?)"?\r?\n/.exec(b)?.[1];
      if (!nome || !arquivoDeSegredo(nome)) return b;
      const corpo = b.search(/(?<=\n)@@ /);
      return corpo < 0 ? b : `${b.slice(0, corpo)}@@ -0,0 +0,0 @@ arquivo de segredo: mudou, conteúdo oculto\n`;
    })
    .join("");
}

// ---------------------------------------------------------------- saída dos comandos

export const OCULTO = "[segredo oculto pelo Armes]";
const SEM_SEGREDO = new Set(["node_modules", ".git", ".armes", ".next", ".venv", "venv", "dist", "build", "target", "__pycache__"]);
const MAX_ENTRADAS = 3000;
const MAX_BYTES = 64 * 1024;
const MAX_LINHA = 8192;
const MAX_VALORES = 500;
const MODELO_DE_ENV = /(^|\/)(\.env\.)?(example|exemplo|sample|template)(\.env)?$/i;
/** O nome diz que o valor é segredo. `KEYCLOAK_URL`, `AUTH_PROVIDER` e `AUTHOR` ficam de fora. */
const NOME_DE_SEGREDO = /secret|segredo|senha|passw|passphrase|pwd|token|credential|webhook|dsn|salt|(api|access|private|auth)[_-]?(key|chave)|(^|[_.-])(pass|key|chave)$/i;

interface Segredos {
  /** escondidos onde aparecerem */
  fortes: Set<string>;
  /** `postgres` ou `1234` também são palavras comuns: só somem ao lado do nome (`SENHA=postgres`) */
  fracos: Map<string, Set<string>>;
}
/** Por pasta. O que já foi segredo continua escondido: o comando pode ter mudado o arquivo de nome. */
const vistos = new Map<string, Segredos>();

/** Palavras e números soltos ou ligados por hífen, ponto ou barra (`loja-2024-uploads`, `app:cache`) não parecem segredo. */
const comum = (v: string) => /^[a-z\d\-_.:/]+$/.test(v) && !/[a-z]\d|\d[a-z]/.test(v);
const tipos = (v: string) => [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(v)).length;
const forte = (v: string) => v.length >= 8 && !/\s/.test(v) && !comum(v) && tipos(v) >= 2;

/** As expressões daqui leem arquivo de fora: nenhuma pode voltar atrás em cima de uma linha longa. */
function lerValores(texto: string, para: Segredos): void {
  const esconder = (v: string) => { if (para.fortes.size < MAX_VALORES) para.fortes.add(v); };
  const par = (nome: string, valor: string) => {
    if (!valor || !NOME_DE_SEGREDO.test(nome)) return;
    // endereço sem senha só é segredo quando o nome diz que ele é um gancho (webhook)
    const gancho = /webhook/i.test(nome);
    if (/^[a-z][\w+.-]*:\/\//i.test(valor) && !gancho) return;
    if (gancho || forte(valor) || (/\s/.test(valor) && valor.length >= 16)) esconder(valor);
    else if (para.fracos.size < MAX_VALORES) para.fracos.set(nome, (para.fracos.get(nome) ?? new Set()).add(valor));
  };
  for (const bruta of texto.split("\n")) {
    const linha = bruta.slice(0, MAX_LINHA).trim();
    // NOME=valor, também comentado: o nome da variável não é segredo
    const m = /^(?:#\s*)?(?:export\s+)?["']?([\w.-]+)["']?\s*[:=]\s*(.*)$/.exec(linha);
    const resto = m ? m[2] : linha;
    if (/^[A-Za-z0-9+/=]{40,}$/.test(linha)) esconder(linha);
    // chave gerada, onde estiver: .npmrc, .netrc e conta de serviço não são NOME=valor
    for (const [v] of resto.matchAll(/(?<![A-Za-z0-9_+-])[A-Za-z0-9_+-]{20,}(?![A-Za-z0-9_+-]|["']?\s*[:=]\s*["']?[^\s=])/g)) if (/\d/.test(v) && /[A-Za-z]/.test(v) && forte(v)) esconder(v);
    for (const [url, quem, senha] of resto.matchAll(/(?<![\w+.-])[a-z][\w+.-]*:\/\/([^\s:/@"']*):([^\s/@"']+)@[^\s"']*/gi)) {
      esconder(url);
      esconder(`${quem}:${senha}@`);
      if (forte(senha)) esconder(senha);
    }
    if (!m) for (const [, nome, valor] of linha.matchAll(/"([\w.-]{1,80})"\s*:\s*"([^"]*)"/g)) par(nome, valor);
    if (!m) continue;
    const nota = m[2].search(/\s#/);
    par(m[1], /^(["'])(.*?)\1/.exec(m[2])?.[2] ?? (nota < 0 ? m[2] : m[2].slice(0, nota)).replace(/,$/, "").trimEnd());
  }
}

/** Lê de novo os arquivos de segredo da pasta e soma ao que já se sabia dela. */
function segredosDe(raiz: string): Segredos {
  const antes = vistos.get(raiz);
  const s: Segredos = antes && antes.fortes.size + antes.fracos.size < 4 * MAX_VALORES ? antes : { fortes: new Set(), fracos: new Map() };
  const novos: Segredos = { fortes: new Set(), fracos: new Map() };
  let modelos = "", olhadas = 0;
  const pastas = [""];
  for (let rel = pastas.shift(); rel !== undefined && olhadas < MAX_ENTRADAS; rel = pastas.shift()) {
    try {
      for (const d of readdirSync(join(raiz, rel), { withFileTypes: true })) {
        olhadas++;
        const r = rel ? `${rel}/${d.name}` : d.name;
        if (d.isDirectory()) { if (!SEM_SEGREDO.has(d.name)) pastas.push(r); continue; }
        const modelo = MODELO_DE_ENV.test(r);
        if (!modelo && !arquivoDeSegredo(r)) continue;
        const st = statSync(join(raiz, r), { throwIfNoEntry: false });
        if (!st?.isFile() || st.size > MAX_BYTES) continue;
        const texto = readFileSync(join(raiz, r), "utf8");
        if (modelo) modelos += `${texto}\n`;
        else lerValores(texto, novos);
      }
    } catch { /* pasta ou arquivo que sumiu ou não abre */ }
  }
  // o que está no modelo sem senha (.env.example) é público
  for (const v of novos.fortes) if (!modelos.includes(v)) s.fortes.add(v);
  for (const [nome, valores] of novos.fracos) for (const v of valores) if (!modelos.includes(`${nome}=${v}`)) s.fracos.set(nome, (s.fracos.get(nome) ?? new Set()).add(v));
  if (s.fortes.size || s.fracos.size) vistos.set(raiz, s);
  return s;
}

const literal = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Tira da saída de um comando os valores que estão nos arquivos de segredo da pasta. O filtro de comandos recusa quem cita o `.env`;
 * `grep -r` ou `git show` chegam a ele sem citar. Chame antes de rodar: o comando pode apagar o arquivo, e por isso ele é lido duas vezes.
 */
export function esconderSegredos(raiz: string): (saida: string) => string {
  segredosDe(raiz);
  return (saida) => {
    const { fortes, fracos } = segredosDe(raiz);
    for (const v of [...fortes].sort((a, b) => b.length - a.length)) saida = saida.replaceAll(v, OCULTO);
    for (const [nome, valores] of fracos) for (const v of valores) saida = saida.replace(new RegExp(`(${literal(nome)}["']?\\s*[:=]\\s*["']?)${literal(v)}(?!\\w)`, "g"), (_, antes: string) => antes + OCULTO);
    return saida;
  };
}

// ---------------------------------------------------------------- segredos no meio de um texto

const MARCADOR_REDIGIDO = "[REDIGIDO]";

const PEM_BLOCK_RE =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const PEM_HEADER_RE = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[^\r\n]*/g;

const PREFIXED_SECRET_PATTERNS: readonly RegExp[] = [
  /\bsk-ant-[A-Za-z0-9_-]{6,}\b/g,
  /\bsk_(?:live|test)_[A-Za-z0-9_-]{6,}\b/g,
  /\bsk-[A-Za-z0-9_-]{8,}\b/g,
  /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{10,}\b/g,
  /\bAIza[0-9A-Za-z_-]{16,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bxox[abpr]-[A-Za-z0-9-]{10,}\b/g,
];

const BEARER_RE = /\b(Bearer)\s+(?!\[REDIGIDO\])[A-Za-z0-9._~+/=-]{6,}/gi;
const URL_CRED_RE = /([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi;

const ENV_KV_EQ_RE =
  /\b([A-Za-z0-9_]*(?:API_?KEY|SECRET|PASSWORD|PASSWD|TOKEN|PRIVATE_?KEY))\s*=\s*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|`([^`\r\n]*)`|([^\s,;'"`)\]}]+))/gi;

const KV_COLON_RE =
  /("?[A-Za-z0-9_]*(?:API_?KEY|SECRET|PASSWORD|PASSWD|TOKEN|PRIVATE_?KEY)"?)\s*:\s*(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s,;'"`)\]}]+))/gi;

function ehReferenciaEnvOuRedigido(valor: string): boolean {
  const v = valor.trim();
  if (!v) return true;
  if (v === MARCADOR_REDIGIDO) return true;
  if (/^(?:process\.env|import\.meta\.env|os\.environ)\b/i.test(v)) return true;
  if (/^\$\{?[A-Z_][A-Z0-9_]*\}?$/.test(v)) return true;
  return false;
}

/**
 * Redige chaves, tokens, credenciais e blocos privados PEM de um texto antes de ele ir para o modelo ou o banco,
 * substituindo valores sensíveis por `[REDIGIDO]`.
 */
export function redigirSegredos(texto: string): string {
  if (!texto) return "";
  let out = String(texto);

  // 1. Blocos de chave privada PEM (multilinha e cabeçalho solto)
  out = out.replace(PEM_BLOCK_RE, MARCADOR_REDIGIDO);
  out = out.replace(PEM_HEADER_RE, MARCADOR_REDIGIDO);

  // 2. Credenciais embutidas em URLs (`https://user:pass@host`)
  out = out.replace(URL_CRED_RE, `$1${MARCADOR_REDIGIDO}@`);

  // 3. Prefixos conhecidos de chaves/tokens
  for (const re of PREFIXED_SECRET_PATTERNS) {
    out = out.replace(re, MARCADOR_REDIGIDO);
  }

  // 4. Cabeçalhos Bearer
  out = out.replace(BEARER_RE, `$1 ${MARCADOR_REDIGIDO}`);

  // 5. Atribuições `API_KEY=...`, `SECRET=...`, `PASSWORD=...`, `TOKEN=...`
  out = out.replace(ENV_KV_EQ_RE, (full, chave: string, q1?: string, q2?: string, q3?: string, bare?: string) => {
    const val = q1 ?? q2 ?? q3 ?? bare ?? "";
    if (ehReferenciaEnvOuRedigido(val)) return full;
    return `${chave}=${MARCADOR_REDIGIDO}`;
  });

  // 6. Pares com dois-pontos (`API_KEY: ...`, `"password": "..."`, `TOKEN: ...`)
  out = out.replace(KV_COLON_RE, (full, chave: string, q1?: string, q2?: string, bare?: string) => {
    const quoted = q1 !== undefined || q2 !== undefined;
    const val = q1 ?? q2 ?? bare ?? "";
    if (ehReferenciaEnvOuRedigido(val)) return full;
    const chaveIdentificador =
      chave.startsWith('"') || /[A-Z_]/.test(chave);
    const valorPareceSegredo =
      quoted || val.length >= 10 || /[0-9_\-/+=]/.test(val);
    if (!chaveIdentificador && !valorPareceSegredo) return full;
    return `${chave}: ${MARCADOR_REDIGIDO}`;
  });

  return out;
}
