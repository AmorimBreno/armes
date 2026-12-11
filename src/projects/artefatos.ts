import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { extname, isAbsolute, join, relative, resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { ExtraTool } from "../core/session.js";
import { libDe, ARTEFATO_LIBS } from "./artefatos-libs.js";
import { ProjectFileError, safeResolve } from "./files.js";

/**
 * Artefatos HTML apresentados pelos agentes (docs/ARTEFATOS.md). Um artefato é uma página HTML (painel, tabela, gráfico,
 * protótipo) que o agente escreve e o app mostra num iframe isolado (protocolo `armes-artefato://` do app de desktop).
 *
 * - Agente de bancada: grava `artefatos/<id>/index.html` (e, se quiser, CSS/JS/imagens na mesma pasta) e chama a
 *   ferramenta `apresentar_artefato({ caminho, titulo })`.
 * - Chefe do projeto e chat global (sem ferramentas de arquivo): escrevem um bloco cercado ```artefato na resposta (HTML
 *   cru, com o título na linha da cerca, ou JSON `{ titulo, html, id? }`). O núcleo grava o arquivo: o chefe em
 *   `artefatos/<id>/index.html` na pasta do projeto; o global em `<dados>/artefatos-globais/<id>/index.html` (o global
 *   nunca escreve em pasta de projeto).
 * - Registrar = validar o caminho (só dentro de `artefatos/<id>/`, as mesmas defesas do `safeResolve`), EMPACOTAR num
 *   arquivo único (CSS/JS/imagens relativos da pasta do artefato e as bibliotecas `armes:lib/<nome>` viram conteúdo
 *   embutido; nada é buscado na rede), conferir os limites e guardar uma VERSÃO nova. Pedir mudança = registrar de novo
 *   o mesmo id = versão nova (o histórico fica; restaurar cria uma versão nova igual à escolhida).
 *
 * Guardado nas tabelas `project_artefatos` e `project_artefato_versoes` do mesmo SQLite dos projetos (escopo = id do
 * projeto ou `$global`). O HTML empacotado de cada versão fica no banco (é o que o renderizador recebe).
 */

export const ARTEFATO_LIMITES = {
  /** tamanho máximo do HTML depois de empacotado (e do arquivo de entrada) */
  bytes: 2 * 1024 * 1024,
  /** HTML embutido num bloco ```artefato (chefe e global): o texto inteiro passa pelo modelo */
  inline: 256 * 1024,
  porProjeto: 50,
  versoes: 30,
  titulo: 120,
  porMensagem: 2,
  /** profundidade de @import de CSS local */
  imports: 3,
} as const;

/** id do artefato: minúsculas, números e hífen (o nome da pasta; sem maiúsculas para não haver dois ids iguais no Windows) */
export const ARTEFATO_ID = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
export const GLOBAL_ESCOPO = "$global";

/**
 * Política de conteúdo do artefato: scripts e estilos embutidos rodam; nada de rede (connect-src 'none'), de frames,
 * de formulários nem de <base>. `sandbox allow-scripts` deixa a origem opaca mesmo se o HTML for aberto direto. O
 * protocolo `armes-artefato://` do app de desktop manda a mesma política (desktop/src/artefatos.cjs; o teste confere).
 */
export const CSP_ARTEFATO =
  "default-src 'none'; script-src 'unsafe-inline' armes-artefato:; style-src 'unsafe-inline'; img-src data: blob: armes-artefato:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";

export interface ArtefatoVersao {
  versao: number;
  tamanho: number;
  criadoEm: number;
  origem: string;
  /** caminho do arquivo de entrada (relativo à pasta do projeto ou à pasta global) */
  fonte: string;
  avisos?: string[];
  /** versão nova criada por "restaurar" a partir desta */
  restauradaDe?: number;
}

export interface Artefato {
  id: string;
  titulo: string;
  /** id do projeto ou `$global` */
  projectId: string;
  benchId?: string;
  /** quem apresentou: "chefe", "global" ou o id do agente da bancada */
  origem: string;
  versao: number;
  tamanho: number;
  criadoEm: number;
  atualizadoEm: number;
  avisos?: string[];
}

/** Referência na mensagem do chat (cartão "Ver artefato"). `chars` = HTML embutido na resposta (conta no contexto). */
export interface ArtefatoRef {
  id: string;
  projectId: string;
  titulo: string;
  versao: number;
  benchId?: string;
  chars?: number;
}

export class ArtefatoErro extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
    this.name = "ArtefatoErro";
  }
}

const slug = (t: string) =>
  String(t)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
export const idDoTitulo = (t: string) => slug(t) || "artefato";
const kb = (n: number) => `${Math.max(1, Math.round(n / 1024))} KB`;

// ---------------------------------------------------------------- caminhos

/**
 * Valida o caminho de um artefato na pasta do projeto: `artefatos/<id>/<arquivo>.html` (ou `artefatos/<id>`, que vale
 * `artefatos/<id>/index.html`). Recusa: absoluto, `..`, maiúsculas em `artefatos`/id, outra pasta, outra extensão,
 * link simbólico, junção, link físico e caminho real fora da pasta (`safeResolve`). Devolve id, arquivo e pasta.
 */
export function validarCaminho(root: string, caminho: unknown): { id: string; abs: string; rel: string; dir: string } {
  if (typeof caminho !== "string" || !caminho.trim()) throw new ProjectFileError("informe o caminho do artefato (artefatos/<id>/index.html)");
  const raw = caminho.trim().replace(/\\/g, "/");
  if (raw.includes("\0")) throw new ProjectFileError("caminho inválido");
  if (isAbsolute(raw) || /^[a-zA-Z]:/.test(raw) || raw.startsWith("/")) throw new ProjectFileError("caminho absoluto não é aceito: use artefatos/<id>/index.html", 403);
  const parts = raw.split("/").filter((p) => p && p !== ".");
  if (parts.some((p) => p === "..")) throw new ProjectFileError("caminho com .. não é aceito", 403);
  if (parts.length === 2) parts.push("index.html");
  if (parts.length !== 3 || parts[0] !== "artefatos") throw new ProjectFileError("o artefato precisa estar em artefatos/<id>/<arquivo>.html (minúsculas)", 403);
  const id = parts[1];
  if (!ARTEFATO_ID.test(id)) throw new ProjectFileError("id do artefato inválido: use minúsculas, números e hífen (até 48)", 400);
  if (!/\.html?$/i.test(parts[2])) throw new ProjectFileError("o artefato precisa ser um arquivo .html", 415);
  const { abs, rel } = safeResolve(root, parts.join("/"));
  const st = lstatSync(abs);
  if (!st.isFile()) throw new ProjectFileError("o artefato precisa ser um arquivo comum", 403);
  return { id, abs, rel, dir: join(resolve(root), "artefatos", id) };
}

/** Cria `<base>/<...partes>` sem passar por link/junção e sem sair de `base` (para o núcleo gravar o HTML do chefe/global). */
function garantirPasta(base: string, partes: string[]): string {
  mkdirSync(base, { recursive: true });
  const realBase = realpathSync(base);
  let cur = resolve(base);
  for (const p of partes) {
    cur = join(cur, p);
    if (existsSync(cur)) {
      const st = lstatSync(cur);
      if (st.isSymbolicLink() || !st.isDirectory()) throw new ProjectFileError("a pasta do artefato não é uma pasta comum (link ou arquivo)", 403);
    } else mkdirSync(cur);
    const r = relative(realBase, realpathSync(cur));
    if (r.startsWith("..") || isAbsolute(r)) throw new ProjectFileError("pasta do artefato fora do lugar", 403);
  }
  return cur;
}

/** Grava o HTML recusando link no arquivo de destino. */
function gravarHtml(dir: string, html: string) {
  const f = join(dir, "index.html");
  if (existsSync(f)) {
    const st = lstatSync(f);
    if (st.isSymbolicLink() || !st.isFile() || st.nlink > 1) throw new ProjectFileError("index.html do artefato não é um arquivo comum", 403);
  }
  writeFileSync(f, html);
  return f;
}

// ---------------------------------------------------------------- empacotar

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".json": "application/json",
  ".csv": "text/csv",
  ".txt": "text/plain",
};

const EXTERNA = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;
const ignorar = (ref: string) => !ref || /^(data:|blob:|#|about:|javascript:|mailto:)/i.test(ref);

/**
 * Empacota o HTML de um artefato num arquivo único, sem rede: `<script src>` e `<link rel=stylesheet>` locais ou
 * `armes:lib/<nome>` viram `<script>`/`<style>` embutidos; imagens, mídia e `url()` do CSS locais viram `data:`;
 * `@import` local entra no CSS. Referência externa (http/https, `//`) fica como está e vira AVISO: a CSP do renderizador
 * bloqueia, então a página não carrega nada de fora. Biblioteca `armes:lib` desconhecida é erro. Arquivo local que não
 * existe ou está fora da pasta do artefato vira aviso (a referência quebra, nada é lido de fora).
 */
export function empacotar(dirArtefato: string, html: string): { html: string; avisos: string[] } {
  const avisos = new Set<string>();
  const externas = new Set<string>();
  const ler = (ref: string): Buffer | undefined => {
    const limpo = ref.replace(/[?#].*$/, "");
    let rel = limpo;
    try {
      rel = decodeURIComponent(limpo);
    } catch {
      /* fica como veio */
    }
    try {
      const { abs } = safeResolve(dirArtefato, rel);
      const st = statSync(abs);
      if (!st.isFile()) throw new ProjectFileError("não é arquivo");
      if (st.size > ARTEFATO_LIMITES.bytes) throw new ArtefatoErro(`arquivo grande demais para embutir: ${rel} (${kb(st.size)})`, 413);
      return readFileSync(abs);
    } catch (e) {
      if (e instanceof ArtefatoErro) throw e;
      avisos.add(`referência local não embutida (não existe ou está fora da pasta do artefato): ${rel.slice(0, 120)}`);
      return undefined;
    }
  };
  const dataUri = (ref: string): string | undefined => {
    const mime = MIME[extname(ref.replace(/[?#].*$/, "")).toLowerCase()];
    if (!mime) {
      avisos.add(`tipo de arquivo não embutido: ${ref.slice(0, 120)}`);
      return undefined;
    }
    const b = ler(ref);
    return b ? `data:${mime};base64,${b.toString("base64")}` : undefined;
  };
  const externa = (ref: string) => {
    externas.add(ref.slice(0, 160));
    return undefined;
  };

  const css = (texto: string, nivel = 0): string => {
    let out = texto.replace(/@import\s+(?:url\(\s*)?(["']?)([^"')\s;]+)\1\s*\)?[^;]*;/gi, (all, _q, ref: string) => {
      const lib = libDe(ref);
      if (lib) return lib.tipo === "css" ? lib.conteudo : all;
      if (/^armes:/i.test(ref)) throw new ArtefatoErro(`biblioteca desconhecida: ${ref} (há: ${Object.keys(ARTEFATO_LIBS).join(", ")})`);
      if (EXTERNA.test(ref)) return externa(ref) ?? all;
      if (ignorar(ref)) return all;
      if (nivel >= ARTEFATO_LIMITES.imports) {
        avisos.add(`@import aninhado demais: ${ref.slice(0, 120)}`);
        return "";
      }
      const b = ler(ref);
      return b ? css(b.toString("utf8"), nivel + 1) : "";
    });
    out = out.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (all, _q, ref: string) => {
      ref = ref.trim();
      if (ignorar(ref)) return all;
      if (EXTERNA.test(ref)) return externa(ref) ?? all;
      const d = dataUri(ref);
      return d ? `url("${d}")` : all;
    });
    return out;
  };
  const semFechamento = (s: string, tag: string) => s.replace(new RegExp(`</${tag}`, "gi"), `<\\/${tag}`);
  const attr = (tag: string, nome: string) => new RegExp(`\\s${nome}\\s*=\\s*(["'])(.*?)\\1`, "i").exec(tag)?.[2];

  let out = html;
  // <script src="...">...</script>
  out = out.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (all, attrs: string, corpo: string) => {
    const src = attr(attrs, "src");
    if (src === undefined) return all;
    const resto = attrs.replace(/\s(src|integrity|crossorigin)\s*=\s*(["']).*?\2/gi, "");
    const lib = libDe(src);
    if (lib) {
      if (lib.tipo !== "js") throw new ArtefatoErro(`armes:lib/${lib.nome} é CSS: use <link rel="stylesheet">`);
      return `<script${resto}>${semFechamento(lib.conteudo, "script")}</script>`;
    }
    if (/^armes:/i.test(src)) throw new ArtefatoErro(`biblioteca desconhecida: ${src} (há: ${Object.keys(ARTEFATO_LIBS).join(", ")})`);
    if (EXTERNA.test(src)) return externa(src) ?? all;
    if (ignorar(src)) return all;
    const b = ler(src);
    return b ? `<script${resto}>${semFechamento(b.toString("utf8"), "script")}${corpo.trim() ? "\n" + corpo : ""}</script>` : all;
  });
  // <link rel="stylesheet" href="..."> (e ícones locais)
  out = out.replace(/<link\b[^>]*>/gi, (tag) => {
    const href = attr(tag, "href");
    const rel = (attr(tag, "rel") ?? "").toLowerCase();
    if (href === undefined) return tag;
    const lib = libDe(href);
    if (rel.includes("stylesheet")) {
      if (lib) {
        if (lib.tipo !== "css") throw new ArtefatoErro(`armes:lib/${lib.nome} é JavaScript: use <script src>`);
        return `<style>${semFechamento(lib.conteudo, "style")}</style>`;
      }
      if (/^armes:/i.test(href)) throw new ArtefatoErro(`biblioteca desconhecida: ${href} (há: ${Object.keys(ARTEFATO_LIBS).join(", ")})`);
      if (EXTERNA.test(href)) return externa(href) ?? tag;
      if (ignorar(href)) return tag;
      const b = ler(href);
      return b ? `<style>${semFechamento(css(b.toString("utf8")), "style")}</style>` : tag;
    }
    if (EXTERNA.test(href)) return externa(href) ?? tag;
    if (ignorar(href) || lib) return tag;
    const d = rel.includes("icon") ? dataUri(href) : undefined;
    return d ? tag.replace(href, d) : tag;
  });
  // <style> embutido: url() e @import locais
  out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi, (_all, a: string, corpo: string, z: string) => `${a}${css(corpo)}${z}`);
  // src/poster de imagens e mídia
  out = out.replace(/(<(?:img|source|video|audio|track|input|embed)\b[^>]*?\s)(src|poster)(\s*=\s*)(["'])(.*?)\4/gi, (all, a: string, nome: string, eq: string, q: string, ref: string) => {
    if (ignorar(ref)) return all;
    if (EXTERNA.test(ref)) return externa(ref) ?? all;
    const d = dataUri(ref);
    return d ? `${a}${nome}${eq}${q}${d}${q}` : all;
  });
  // style="...url(...)..."
  out = out.replace(/(\sstyle\s*=\s*)(["'])(.*?)\2/gi, (all, a: string, q: string, corpo: string) => (/url\(/i.test(corpo) ? `${a}${q}${css(corpo).replace(new RegExp(q, "g"), q === '"' ? "'" : '"')}${q}` : all));

  if (externas.size) avisos.add(`referências externas bloqueadas pela política do renderizador (o artefato não acessa a rede): ${[...externas].slice(0, 5).join(", ")}${externas.size > 5 ? "…" : ""}`);
  if (/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/.test(out)) avisos.add("o código tenta acessar a rede (fetch/XMLHttpRequest/WebSocket): no renderizador isso falha (connect-src 'none')");
  return { html: out, avisos: [...avisos] };
}

// ---------------------------------------------------------------- bloco ```artefato (chefe e global)

const FENCE = "```artefato";
const BLOCK = /```artefato([^\n]*)\n([\s\S]*?)\n?```(?!\w)/g;

export interface ArtefatoBloco {
  titulo: string;
  html: string;
  id?: string;
}

/**
 * Tira os blocos ```artefato do texto. Formas aceitas:
 *   ```artefato Título do painel        (HTML cru no corpo; o título é o resto da linha da cerca)
 *   ```artefato  + {"titulo": "...", "html": "...", "id": "opcional"}
 * Devolve o texto sem os blocos, os blocos válidos e os erros (em português).
 */
export function extrairArtefatos(text: string): { text: string; blocos: ArtefatoBloco[]; erros: string[] } {
  const blocos: ArtefatoBloco[] = [];
  const erros: string[] = [];
  if (!text.includes(FENCE)) return { text, blocos, erros };
  let n = 0;
  let out = text.replace(BLOCK, (_all, info: string, corpo: string) => {
    n++;
    if (n > ARTEFATO_LIMITES.porMensagem) {
      if (n === ARTEFATO_LIMITES.porMensagem + 1) erros.push(`no máximo ${ARTEFATO_LIMITES.porMensagem} artefatos por resposta`);
      return "";
    }
    let titulo = info.trim();
    let html = corpo;
    let id: string | undefined;
    if (corpo.trimStart().startsWith("{")) {
      try {
        const o = JSON.parse(corpo) as Record<string, unknown>;
        titulo = typeof o.titulo === "string" ? o.titulo : typeof o.title === "string" ? o.title : titulo;
        html = typeof o.html === "string" ? o.html : "";
        if (o.id !== undefined) id = typeof o.id === "string" ? o.id : "";
      } catch {
        erros.push("o JSON do bloco artefato está quebrado");
        return "";
      }
    }
    titulo = titulo.replace(/\s+/g, " ").trim();
    if (!titulo) erros.push("falta o título do artefato (na linha ```artefato Título)");
    else if (titulo.length > ARTEFATO_LIMITES.titulo) erros.push(`título longo demais (máximo ${ARTEFATO_LIMITES.titulo} caracteres)`);
    else if (!html.trim()) erros.push("o artefato está vazio (falta o HTML)");
    else if (Buffer.byteLength(html, "utf8") > ARTEFATO_LIMITES.inline) erros.push(`HTML grande demais no bloco (máximo ${ARTEFATO_LIMITES.inline / 1024} KB; use a ferramenta apresentar_artefato)`);
    else if (id !== undefined && !ARTEFATO_ID.test(id)) erros.push("id do artefato inválido: minúsculas, números e hífen");
    else blocos.push({ titulo, html, ...(id ? { id } : {}) });
    return "";
  });
  const open = out.indexOf(FENCE);
  if (open >= 0) {
    out = out.slice(0, open);
    erros.push("bloco artefato sem o fechamento ```");
  }
  return { text: out.replace(/\n{3,}/g, "\n\n").trim(), blocos, erros };
}

/** Parte visível de um texto que ainda está chegando: sem blocos ```artefato (completos ou abertos) e sem começo de cerca no fim. */
export function semArtefatoAoVivo(acc: string): string {
  let out = acc.includes(FENCE) ? acc.replace(BLOCK, "") : acc;
  const open = out.indexOf(FENCE);
  if (open >= 0) out = out.slice(0, open);
  for (let k = Math.min(FENCE.length - 1, out.length); k > 0; k--) {
    if (FENCE.startsWith(out.slice(-k))) {
      out = out.slice(0, -k);
      break;
    }
  }
  return out;
}

const LIBS_TXT = Object.values(ARTEFATO_LIBS)
  .map((l) => `armes:lib/${l.nome} (${l.descricao})`)
  .join("; ");

/** Instrução para o chefe do projeto e o chat global (bloco na resposta). */
export const ARTEFATO_HELP_BLOCO = `Para APRESENTAR uma página visual (painel, tabela, gráfico, protótipo de tela), escreva uma frase curta e depois um bloco com HTML completo, com o título na linha da cerca:
\`\`\`artefato Título curto
<!doctype html><html><head><link rel="stylesheet" href="armes:lib/estilo.css"></head><body>...</body></html>
\`\`\`
O app mostra a página isolada, SEM rede (nada de CDN, fetch ou imagens da internet). Bibliotecas embutidas: ${LIBS_TXT}. Até ${ARTEFATO_LIMITES.inline / 1024} KB. Para mudar um artefato, apresente de novo com o MESMO título (vira uma versão nova).`;

/** Instrução para os agentes das bancadas (ferramenta). */
export const ARTEFATO_HELP_FERRAMENTA = `Para APRESENTAR uma página visual ao usuário (painel, tabela, gráfico, protótipo), grave artefatos/<id>/index.html (id em minúsculas com hífen; CSS, JS e imagens podem ficar na mesma pasta, referenciados por caminho relativo) e chame apresentar_artefato com o caminho e um título. Sem rede: nada de CDN, fetch ou imagens da internet. Bibliotecas embutidas por nome: ${LIBS_TXT}. Para mudar, edite o arquivo e chame de novo (versão nova). Até ${ARTEFATO_LIMITES.bytes / 1024 / 1024} MB depois de embutir tudo.`;

// ---------------------------------------------------------------- registro

export interface ArtefatosPorts {
  db: DatabaseSync;
  now: () => number;
  /** pasta do projeto (lança se o projeto não existe); `ativo` = recusa arquivado (409) */
  pastaDoProjeto: (pid: string, ativo: boolean) => string;
  /** `<dados>/artefatos-globais` */
  pastaGlobal: string;
  /** evento no SSE do projeto (ou do chat global, escopo `$global`) */
  emitir: (escopo: string, payload: Record<string, unknown> & { type: string }) => void;
}

export class Artefatos {
  constructor(private p: ArtefatosPorts) {
    p.db.exec(`
      CREATE TABLE IF NOT EXISTS project_artefatos (project_id TEXT, id TEXT, payload TEXT, PRIMARY KEY (project_id, id));
      CREATE TABLE IF NOT EXISTS project_artefato_versoes (project_id TEXT, artefato_id TEXT, versao INTEGER, html TEXT, meta TEXT, PRIMARY KEY (project_id, artefato_id, versao));
    `);
  }

  /** Excluir projeto: apaga os artefatos e as versões dele (o HTML fica no banco; nada na pasta do projeto). */
  removerProjeto(pid: string) {
    this.p.db.prepare("DELETE FROM project_artefato_versoes WHERE project_id = ?").run(pid);
    this.p.db.prepare("DELETE FROM project_artefatos WHERE project_id = ?").run(pid);
  }

  // ------------------------------------------------ leitura

  /** Confere que o escopo existe (projeto: 404 se não existe; `$global` sempre existe). */
  checarEscopo(escopo: string) {
    if (escopo !== GLOBAL_ESCOPO) this.p.pastaDoProjeto(escopo, false);
  }

  lista(escopo: string): Artefato[] {
    const rows = this.p.db.prepare("SELECT payload FROM project_artefatos WHERE project_id = ?").all(escopo) as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as Artefato).sort((a, b) => b.atualizadoEm - a.atualizadoEm);
  }

  get(escopo: string, id: string): Artefato | undefined {
    const r = this.p.db.prepare("SELECT payload FROM project_artefatos WHERE project_id = ? AND id = ?").get(escopo, id) as { payload: string } | undefined;
    return r ? (JSON.parse(r.payload) as Artefato) : undefined;
  }

  private exigir(escopo: string, id: string): Artefato {
    const a = typeof id === "string" ? this.get(escopo, id) : undefined;
    if (!a) throw new ArtefatoErro("artefato não encontrado", 404);
    return a;
  }

  versoes(escopo: string, id: string): ArtefatoVersao[] {
    const rows = this.p.db.prepare("SELECT meta FROM project_artefato_versoes WHERE project_id = ? AND artefato_id = ? ORDER BY versao DESC").all(escopo, id) as { meta: string }[];
    return rows.map((r) => JSON.parse(r.meta) as ArtefatoVersao);
  }

  /** Metadados e versões (GET .../artefatos/:aid). */
  detalhe(escopo: string, id: string) {
    const a = this.exigir(escopo, id);
    return { ...a, versoes: this.versoes(escopo, id) };
  }

  /** HTML empacotado de uma versão (padrão: a atual). */
  conteudo(escopo: string, id: string, versao?: unknown): { html: string; versao: number; artefato: Artefato } {
    const a = this.exigir(escopo, id);
    let v = a.versao;
    if (versao !== undefined && versao !== null && versao !== "") {
      v = Number(versao);
      if (!Number.isInteger(v) || v < 1) throw new ArtefatoErro("versão inválida (v precisa ser um número inteiro)");
    }
    const r = this.p.db.prepare("SELECT html FROM project_artefato_versoes WHERE project_id = ? AND artefato_id = ? AND versao = ?").get(escopo, id, v) as { html: string } | undefined;
    if (!r) throw new ArtefatoErro(`versão ${v} não encontrada`, 404);
    return { html: r.html, versao: v, artefato: a };
  }

  /** Soma do HTML embutido nas mensagens (para a parte "conversa" do contexto). */
  static charsEmbutidos(msgs: { artefato?: { chars?: number } }[]) {
    return msgs.reduce((s, m) => s + (m.artefato?.chars ?? 0), 0);
  }

  // ------------------------------------------------ escrita

  /**
   * Registra (ou versiona) um artefato a partir de um arquivo da pasta do projeto: `caminho` = artefatos/<id>/...html.
   * Usado pela ferramenta `apresentar_artefato` dos agentes das bancadas.
   */
  registrarArquivo(pid: string, o: { caminho: unknown; titulo: unknown; benchId?: string; origem: string }): Artefato {
    const root = this.p.pastaDoProjeto(pid, true);
    const titulo = this.titulo(o.titulo);
    const c = validarCaminho(root, o.caminho);
    return this.gravar(pid, c.id, titulo, c.dir, c.abs, c.rel, o.origem, o.benchId);
  }

  /**
   * Registra um artefato vindo de um bloco ```artefato: o núcleo grava o HTML (`artefatos/<id>/index.html` na pasta do
   * projeto; no escopo global, `<dados>/artefatos-globais/<id>/index.html`) e registra como se fosse da ferramenta.
   * Mesmo título (ou mesmo `id`) de um artefato que já existe = versão nova.
   */
  registrarBloco(escopo: string, b: ArtefatoBloco, o: { origem: string; benchId?: string }): Artefato {
    const global = escopo === GLOBAL_ESCOPO;
    const root = global ? this.p.pastaGlobal : this.p.pastaDoProjeto(escopo, true);
    const titulo = this.titulo(b.titulo);
    const ex = this.lista(escopo).find((a) => a.titulo === titulo);
    const id = b.id ?? ex?.id ?? idDoTitulo(titulo);
    if (!ARTEFATO_ID.test(id)) throw new ArtefatoErro("id do artefato inválido");
    this.checarLimite(escopo, id);
    if (Buffer.byteLength(b.html, "utf8") > ARTEFATO_LIMITES.bytes) throw new ArtefatoErro(`artefato grande demais (máximo ${ARTEFATO_LIMITES.bytes / 1024 / 1024} MB)`, 413);
    const dir = global ? garantirPasta(root, [id]) : garantirPasta(root, ["artefatos", id]);
    const abs = gravarHtml(dir, b.html);
    const rel = global ? `${id}/index.html` : `artefatos/${id}/index.html`;
    return this.gravar(escopo, id, titulo, dir, abs, rel, o.origem, o.benchId);
  }

  /** Restaurar = versão nova com o conteúdo da versão escolhida (nada se perde). 409 se já é a atual. */
  restaurar(escopo: string, id: string, versao: unknown): Artefato {
    if (escopo !== GLOBAL_ESCOPO) this.p.pastaDoProjeto(escopo, true);
    const a = this.exigir(escopo, id);
    const v = Number(versao);
    if (!Number.isInteger(v) || v < 1) throw new ArtefatoErro("informe a versão a restaurar (versao: número inteiro)");
    if (v === a.versao) throw new ArtefatoErro(`a versão ${v} já é a atual`, 409);
    const c = this.conteudo(escopo, id, v);
    const meta = this.versoes(escopo, id).find((x) => x.versao === v);
    return this.salvarVersao(escopo, a, c.html, { origem: "restaurar", fonte: meta?.fonte ?? "", avisos: meta?.avisos, restauradaDe: v });
  }

  private titulo(t: unknown): string {
    const s = typeof t === "string" ? t.replace(/\s+/g, " ").trim() : "";
    if (!s) throw new ArtefatoErro("informe o título do artefato (titulo)");
    if (s.length > ARTEFATO_LIMITES.titulo) throw new ArtefatoErro(`título longo demais (máximo ${ARTEFATO_LIMITES.titulo} caracteres)`);
    return s;
  }

  private checarLimite(escopo: string, id: string) {
    if (this.get(escopo, id)) return;
    const n = (this.p.db.prepare("SELECT COUNT(*) AS n FROM project_artefatos WHERE project_id = ?").get(escopo) as { n: number }).n;
    if (n >= ARTEFATO_LIMITES.porProjeto) throw new ArtefatoErro(`limite de ${ARTEFATO_LIMITES.porProjeto} artefatos atingido: atualize um que já existe (mesmo id)`, 409);
  }

  private gravar(escopo: string, id: string, titulo: string, dir: string, abs: string, rel: string, origem: string, benchId?: string): Artefato {
    this.checarLimite(escopo, id);
    const st = statSync(abs);
    if (st.size > ARTEFATO_LIMITES.bytes) throw new ArtefatoErro(`artefato grande demais (${kb(st.size)}; máximo ${ARTEFATO_LIMITES.bytes / 1024 / 1024} MB)`, 413);
    const bruto = readFileSync(abs, "utf8");
    const pac = empacotar(dir, bruto);
    const tamanho = Buffer.byteLength(pac.html, "utf8");
    if (tamanho > ARTEFATO_LIMITES.bytes) throw new ArtefatoErro(`artefato grande demais depois de embutir CSS/JS/imagens (${kb(tamanho)}; máximo ${ARTEFATO_LIMITES.bytes / 1024 / 1024} MB)`, 413);
    const prev = this.get(escopo, id);
    const t = this.p.now();
    const base: Artefato = prev
      ? { ...prev, titulo, origem, ...(benchId ? { benchId } : {}) }
      : { id, titulo, projectId: escopo, origem, versao: 0, tamanho: 0, criadoEm: t, atualizadoEm: t, ...(benchId ? { benchId } : {}) };
    return this.salvarVersao(escopo, base, pac.html, { origem, fonte: rel, avisos: pac.avisos });
  }

  private salvarVersao(escopo: string, a: Artefato, html: string, o: { origem: string; fonte: string; avisos?: string[]; restauradaDe?: number }): Artefato {
    const t = this.p.now();
    const max = (this.p.db.prepare("SELECT COALESCE(MAX(versao), 0) AS v FROM project_artefato_versoes WHERE project_id = ? AND artefato_id = ?").get(escopo, a.id) as { v: number }).v;
    const versao = Math.max(max, a.versao) + 1;
    const tamanho = Buffer.byteLength(html, "utf8");
    const meta: ArtefatoVersao = { versao, tamanho, criadoEm: t, origem: o.origem, fonte: o.fonte, ...(o.avisos?.length ? { avisos: o.avisos } : {}), ...(o.restauradaDe ? { restauradaDe: o.restauradaDe } : {}) };
    const novo: Artefato = { ...a, versao, tamanho, atualizadoEm: t };
    if (o.avisos?.length) novo.avisos = o.avisos;
    else delete novo.avisos;
    const db = this.p.db;
    db.exec("BEGIN");
    try {
      db.prepare("INSERT INTO project_artefato_versoes (project_id, artefato_id, versao, html, meta) VALUES (?,?,?,?,?)").run(escopo, a.id, versao, html, JSON.stringify(meta));
      db.prepare("DELETE FROM project_artefato_versoes WHERE project_id = ? AND artefato_id = ? AND versao <= ?").run(escopo, a.id, versao - ARTEFATO_LIMITES.versoes);
      db.prepare("INSERT INTO project_artefatos (project_id, id, payload) VALUES (?,?,?) ON CONFLICT(project_id, id) DO UPDATE SET payload=excluded.payload").run(escopo, a.id, JSON.stringify(novo));
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    this.p.emitir(escopo, { type: "artefato", projectId: escopo, ...(novo.benchId ? { benchId: novo.benchId } : {}), artefato: novo });
    return novo;
  }

  // ------------------------------------------------ integração com o chat e as bancadas

  /** Referência para a mensagem do chat. */
  static ref(a: Artefato, chars?: number): ArtefatoRef {
    return { id: a.id, projectId: a.projectId, titulo: a.titulo, versao: a.versao, ...(a.benchId ? { benchId: a.benchId } : {}), ...(chars ? { chars } : {}) };
  }

  /**
   * Resposta do chefe (ou do global): tira os blocos ```artefato, registra os válidos e liga a mensagem ao primeiro
   * (`artefato`, o cartão "Ver artefato"). Bloco inválido vira nota na mensagem. Devolve a mensagem alterada.
   */
  anexarDoTexto<M extends { t: string; artefato?: ArtefatoRef }>(escopo: string, msg: M, o: { origem: string; benchId?: string }): M {
    const ex = extrairArtefatos(msg.t);
    if (!ex.blocos.length && !ex.erros.length) return msg;
    const erros = [...ex.erros];
    const refs: ArtefatoRef[] = [];
    for (const b of ex.blocos) {
      try {
        refs.push(Artefatos.ref(this.registrarBloco(escopo, b, o), Buffer.byteLength(b.html, "utf8")));
      } catch (e) {
        erros.push(e instanceof Error ? e.message : String(e));
      }
    }
    let t = ex.text;
    if (!t && refs.length) t = `Apresentei ${refs.length > 1 ? "os artefatos" : "o artefato"} ${refs.map((r) => `“${r.titulo}”`).join(" e ")}.`;
    if (erros.length) t = `${t}${t ? "\n\n" : ""}_(artefato recusado: ${erros.join("; ")})_`;
    msg.t = t;
    if (refs.length) msg.artefato = refs.length > 1 ? { ...refs[0], chars: refs.reduce((s, r) => s + (r.chars ?? 0), 0) } : refs[0];
    return msg;
  }

  /**
   * Ferramenta `apresentar_artefato` de um agente de bancada. Registra e avisa no chat (mensagem da bancada com o
   * cartão). Devolve ok/erro em texto para o agente.
   */
  ferramenta(pid: string, bid: string, o: { nomeBancada: () => string; salvarMensagem: (m: { id: string; from: "ai"; t: string; ts: number; bench: string; artefato: ArtefatoRef }) => void; id: () => string }): ExtraTool {
    return {
      tool: {
        name: "apresentar_artefato",
        description: `Apresenta ao usuário uma página HTML (painel, tabela, gráfico, protótipo) que você gravou em artefatos/<id>/index.html. O Armes embute CSS/JS/imagens da pasta e as bibliotecas armes:lib/<nome> num arquivo só e mostra isolado, sem rede. Chamar de novo com o mesmo caminho = versão nova.`,
        parameters: {
          type: "object",
          properties: {
            caminho: { type: "string", description: "artefatos/<id>/index.html (id: minúsculas, números e hífen)" },
            titulo: { type: "string", description: "título curto do artefato" },
          },
          required: ["caminho", "titulo"],
        } as never,
      },
      run: async (args, ctx) => {
        try {
          const a = this.registrarArquivo(pid, { caminho: args.caminho, titulo: args.titulo, benchId: bid, origem: ctx.agent });
          o.salvarMensagem({ id: o.id(), from: "ai", bench: bid, t: `${o.nomeBancada()} apresentou o artefato “${a.titulo}” (versão ${a.versao}).`, ts: this.p.now(), artefato: Artefatos.ref(a) });
          return `ok: artefato “${a.titulo}” registrado (id ${a.id}, versão ${a.versao}, ${kb(a.tamanho)}).${a.avisos?.length ? ` Avisos: ${a.avisos.join("; ")}.` : ""}`;
        } catch (e) {
          return `erro: ${e instanceof Error ? e.message : String(e)}`;
        }
      },
    };
  }
}
