import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join, relative } from "node:path";
import { parse as parseYaml } from "yaml";
import { ehArquivoTeste } from "../core/loop/detectors.js";
import { diffSnapshot, type DiffEntry } from "../workbench/git-snapshot.js";

const TETO_PADRAO_CHARS = 40_000;

export interface OpcoesPacoteRevisao {
  tetoChars?: number;
  g0?: unknown;
  escopo?: unknown;
  slop?: unknown;
  seguranca?: unknown;
  integridade?: unknown;
  diffFn?: typeof diffSnapshot;
  id?: string;
}

export type PacoteRevisao =
  | { ok: false; motivo: "sem-git"; erro?: string }
  | {
      ok: true;
      antes: string;
      depois?: string;
      arquivos: DiffEntry[];
      /** Diff embrulhado em `<diff_nao_confiavel>...</diff_nao_confiavel>` com corte por arquivo dentro de `tetoChars`. */
      diffSeguro: string;
      cortado: boolean;
      arquivosOmitidos: string[];
      caminhoExcedente?: string;
      totalCharsOriginal: number;
      g0?: unknown;
      escopo?: unknown;
      slop?: unknown;
      seguranca?: unknown;
      integridade?: unknown;
    };

interface SecaoArquivoDiff {
  caminho: string;
  texto: string;
}

function dividirPatchPorArquivo(patch: string): SecaoArquivoDiff[] {
  if (!patch) return [];
  const partes = patch.split(/(?=^diff --git )/m).filter(Boolean);
  if (partes.length > 1 || patch.startsWith("diff --git ")) {
    return partes.map((texto) => {
      const mGit = /^diff --git (?:"?a\/(.+?)"?)\s+(?:"?b\/(.+?)"?)/m.exec(texto);
      const mPlus = /^\+\+\+ (?:b\/)?([^\t\r\n]+)/m.exec(texto);
      const caminho =
        (mPlus && mPlus[1] !== "/dev/null" ? mPlus[1] : undefined) ??
        mGit?.[2] ??
        mGit?.[1] ??
        "desconhecido";
      return { caminho: caminho.replace(/\\/g, "/"), texto };
    });
  }
  const porHeader = patch.split(/(?=^--- (?:a\/|\/dev\/null))/m).filter(Boolean);
  return porHeader.map((texto) => {
    const mPlus = /^\+\+\+ (?:b\/)?([^\t\r\n]+)/m.exec(texto);
    const mMinus = /^--- (?:a\/)?([^\t\r\n]+)/m.exec(texto);
    const caminho =
      (mPlus && mPlus[1] !== "/dev/null" ? mPlus[1] : undefined) ??
      (mMinus && mMinus[1] !== "/dev/null" ? mMinus[1] : undefined) ??
      "desconhecido";
    return { caminho: caminho.replace(/\\/g, "/"), texto };
  });
}

function neutralizarDelimitador(texto: string): string {
  return texto.replace(/<\/diff_nao_confiavel>/gi, "<\\/diff_nao_confiavel>");
}

function embrulharDiffNaoConfiavel(conteudo: string): string {
  return `<diff_nao_confiavel>\n${neutralizarDelimitador(conteudo)}\n</diff_nao_confiavel>`;
}

/**
 * Monta o pacote de revisão a partir de um snapshot git (VERI-04):
 * - Sem `antes` ou se `diffSnapshot` falhar: retorna `{ ok: false, motivo: "sem-git" }` (nunca finge "sem diferenças").
 * - Corta por arquivo respeitando `tetoChars = 40_000` e grava o excedente em `.scratch/revisao/<id>.diff`.
 * - Delimita o diff com `<diff_nao_confiavel>...</diff_nao_confiavel>`.
 */
export async function pacoteDeRevisao(
  dir: string,
  antes: string | undefined,
  depois?: string,
  opts: OpcoesPacoteRevisao = {},
): Promise<PacoteRevisao> {
  if (!antes || !antes.trim()) {
    return { ok: false, motivo: "sem-git", erro: "snapshot anterior ausente" };
  }

  const fn = opts.diffFn ?? diffSnapshot;
  let res: Awaited<ReturnType<typeof diffSnapshot>>;
  try {
    res = await fn(dir, antes);
  } catch (e) {
    return {
      ok: false,
      motivo: "sem-git",
      erro: e instanceof Error ? e.message : String(e),
    };
  }

  if (!res.ok) {
    return { ok: false, motivo: "sem-git", erro: res.error };
  }

  const teto = Math.max(1, opts.tetoChars ?? TETO_PADRAO_CHARS);
  const patch = res.patch ?? "";
  const secoes = dividirPatchPorArquivo(patch);

  let incluido = "";
  const excedentes: string[] = [];
  const arquivosOmitidos: string[] = [];
  let cortado = false;

  for (const secao of secoes) {
    if (!cortado && incluido.length + secao.texto.length <= teto) {
      incluido += secao.texto;
      continue;
    }

    if (!cortado && incluido.length === 0 && secao.texto.length > teto) {
      incluido = secao.texto.slice(0, teto);
      excedentes.push(secao.texto);
      arquivosOmitidos.push(secao.caminho);
      cortado = true;
      continue;
    }

    cortado = true;
    arquivosOmitidos.push(secao.caminho);
    excedentes.push(secao.texto);
  }

  let caminhoExcedente: string | undefined;
  if (cortado && dir) {
    const idBruto = opts.id ?? `${Date.now().toString(36)}-${antes.slice(0, 8)}`;
    const idSeguro = idBruto.replace(/[^a-zA-Z0-9_-]/g, "") || "revisao";
    const rel = `.scratch/revisao/${idSeguro}.diff`;
    const absDir = join(dir, ".scratch", "revisao");
    await mkdir(absDir, { recursive: true });
    await writeFile(join(absDir, `${idSeguro}.diff`), excedentes.join(""), "utf8");
    caminhoExcedente = rel;
  }

  return {
    ok: true,
    antes,
    ...(depois !== undefined ? { depois } : {}),
    arquivos: res.files ?? [],
    diffSeguro: embrulharDiffNaoConfiavel(incluido),
    cortado,
    arquivosOmitidos,
    ...(caminhoExcedente ? { caminhoExcedente } : {}),
    totalCharsOriginal: patch.length,
    ...(opts.g0 !== undefined ? { g0: opts.g0 } : {}),
    ...(opts.escopo !== undefined ? { escopo: opts.escopo } : {}),
    ...(opts.slop !== undefined ? { slop: opts.slop } : {}),
    ...(opts.seguranca !== undefined ? { seguranca: opts.seguranca } : {}),
    ...(opts.integridade !== undefined ? { integridade: opts.integridade } : {}),
  };
}

// ---------------------------------------------------------------- VERI-14a: Conferência Front ↔ OpenAPI

export interface RotaOpenApi {
  metodo: string;
  caminho: string;
}

export interface ChamadaFront {
  arquivo: string;
  linha: number;
  metodo: string;
  caminho: string;
}

export interface DivergenciaRota {
  tipo: "rota-inexistente" | "metodo-nao-definido";
  arquivo: string;
  linha: number;
  metodo: string;
  caminho: string;
  metodosDisponiveis?: string[];
  mensagem: string;
}

export interface ResultadoRotasFrontApi {
  aplicavel: boolean;
  ok: boolean;
  arquivosOpenApi: string[];
  rotasOpenApi: RotaOpenApi[];
  chamadasFront: ChamadaFront[];
  divergencias: DivergenciaRota[];
}

const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete", "head", "options"]);
const FRONT_DIRS = ["src", "ui", "web", "app", "frontend"];
const IGNORE_DIRS = new Set(["node_modules", ".git", ".armes", ".scratch", "dist", "build", ".next"]);
const CODE_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".vue", ".svelte"]);
const OPENAPI_EXTS = new Set([".yaml", ".yml", ".json"]);
const EXTERNAL_URL_RE = /^(?:https?:|\/\/|wss?:|data:|blob:|mailto:)/i;
const STATIC_ASSET_RE = /\.(?:png|jpe?g|gif|svg|ico|css|woff2?|ttf|eot|mp4|webm|webp|map)$/i;

function listarArquivos(baseDir: string, exts: Set<string>, ignorarTestes: boolean): string[] {
  if (!existsSync(baseDir)) return [];
  const out: string[] = [];
  const walk = (d: string) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isSymbolicLink()) continue;
      const full = join(d, e.name);
      if (e.isDirectory()) {
        if (IGNORE_DIRS.has(e.name)) continue;
        walk(full);
      } else if (e.isFile()) {
        if (!exts.has(extname(e.name).toLowerCase())) continue;
        if (ignorarTestes && ehArquivoTeste(full)) continue;
        out.push(full);
      }
    }
  };
  walk(baseDir);
  return out.sort();
}

function normalizarCaminhoRota(p: string): string {
  const semQuery = p.split(/[?#]/)[0].trim();
  const comTemplate = semQuery.replace(/\$\{[^}]+\}/g, "{param}");
  const comBarra = comTemplate.startsWith("/") ? comTemplate : `/${comTemplate}`;
  return comBarra.length > 1 ? comBarra.replace(/\/+$/, "") : comBarra;
}

function extrairPrefixoServer(url: string): string {
  const trimmed = url.trim();
  if (!trimmed || trimmed === "/") return "";
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const u = new URL(trimmed);
      return u.pathname === "/" ? "" : u.pathname.replace(/\/+$/, "");
    }
  } catch {
    return "";
  }
  const norm = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return norm.replace(/\/+$/, "");
}

function compilarRegexRota(caminhoOpenApi: string): RegExp {
  const norm = normalizarCaminhoRota(caminhoOpenApi);
  const segmentos = norm.split("/").map((seg) => {
    if (/^\{[^}]+\}$/.test(seg) || /^:[^/]+$/.test(seg)) return "[^/]+";
    return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  });
  return new RegExp(`^${segmentos.join("/")}$`);
}

interface RotaCompilada extends RotaOpenApi {
  regex: RegExp;
}

function extrairRotasOpenApi(arquivo: string): RotaCompilada[] {
  let raw: string;
  try {
    raw = readFileSync(arquivo, "utf8");
  } catch {
    return [];
  }

  let doc: unknown;
  try {
    doc = extname(arquivo).toLowerCase() === ".json" ? JSON.parse(raw) : parseYaml(raw);
  } catch {
    return [];
  }

  if (!doc || typeof doc !== "object") return [];
  const obj = doc as { paths?: Record<string, unknown>; servers?: { url?: string }[] };
  if (!obj.paths || typeof obj.paths !== "object") return [];

  const prefixos = new Set<string>([""]);
  if (Array.isArray(obj.servers)) {
    for (const s of obj.servers) {
      if (s && typeof s.url === "string") {
        const p = extrairPrefixoServer(s.url);
        if (p) prefixos.add(p);
      }
    }
  }

  const rotas: RotaCompilada[] = [];
  const vistos = new Set<string>();

  for (const [pathKey, pathVal] of Object.entries(obj.paths)) {
    if (!pathVal || typeof pathVal !== "object") continue;
    const normPath = normalizarCaminhoRota(pathKey);
    for (const [k, v] of Object.entries(pathVal as Record<string, unknown>)) {
      const mLower = k.toLowerCase();
      if (!HTTP_METHODS.has(mLower) || !v) continue;
      const metodo = mLower.toUpperCase();

      for (const pref of prefixos) {
        const completo =
          pref && normPath !== pref && !normPath.startsWith(`${pref}/`)
            ? normalizarCaminhoRota(`${pref}${normPath}`)
            : normPath;
        const chave = `${metodo} ${completo}`;
        if (vistos.has(chave)) continue;
        vistos.add(chave);
        rotas.push({ metodo, caminho: completo, regex: compilarRegexRota(completo) });
      }
    }
  }

  return rotas;
}

function extrairChamadasDoArquivo(absPath: string, relPath: string): ChamadaFront[] {
  let raw: string;
  try {
    raw = readFileSync(absPath, "utf8");
  } catch {
    return [];
  }

  const linhas = raw.split(/\r?\n/);
  const chamadas: ChamadaFront[] = [];
  const fetchRe = /\bfetch\s*\(\s*(["'`])([^"'`\r\n]+)\1/g;
  const axiosRe = /\baxios\s*\.\s*(get|post|put|patch|delete)\s*(?:<[^>]*>)?\s*\(\s*(["'`])([^"'`\r\n]+)\2/gi;

  for (let i = 0; i < linhas.length; i++) {
    const linhaTxt = linhas[i];
    if (/^\s*(?:\/\/|\*)/.test(linhaTxt)) continue;

    // 1) fetch(...)
    fetchRe.lastIndex = 0;
    let mf: RegExpExecArray | null;
    while ((mf = fetchRe.exec(linhaTxt)) !== null) {
      const urlBruta = mf[2].trim();
      if (!urlBruta.startsWith("/") || EXTERNAL_URL_RE.test(urlBruta) || STATIC_ASSET_RE.test(urlBruta)) {
        continue;
      }
      const janela = linhas.slice(i, Math.min(linhas.length, i + 6)).join("\n");
      const aposUrl = janela.slice(mf.index + mf[0].length);
      const fimChamada = aposUrl.indexOf(")");
      const opcoesTrecho = fimChamada >= 0 ? aposUrl.slice(0, fimChamada + 1) : aposUrl.slice(0, 240);
      const mMetodo = /\bmethod\s*:\s*["'`](GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)["'`]/i.exec(opcoesTrecho);
      const metodo = mMetodo ? mMetodo[1].toUpperCase() : "GET";
      chamadas.push({
        arquivo: relPath,
        linha: i + 1,
        metodo,
        caminho: normalizarCaminhoRota(urlBruta),
      });
    }

    // 2) axios.(get|post|put|patch|delete)(...)
    axiosRe.lastIndex = 0;
    let ma: RegExpExecArray | null;
    while ((ma = axiosRe.exec(linhaTxt)) !== null) {
      const metodo = ma[1].toUpperCase();
      const urlBruta = ma[3].trim();
      if (!urlBruta.startsWith("/") || EXTERNAL_URL_RE.test(urlBruta) || STATIC_ASSET_RE.test(urlBruta)) {
        continue;
      }
      chamadas.push({
        arquivo: relPath,
        linha: i + 1,
        metodo,
        caminho: normalizarCaminhoRota(urlBruta),
      });
    }
  }

  return chamadas;
}

/**
 * Cruza rotas declaradas em `openapi/*.yaml|*.yml|*.json` contra chamadas relativas `fetch(...)` / `axios.*(...)`
 * em `src/`, `ui/`, `web/`, `app/`, `frontend/` (VERI-14a).
 */
export function verificarRotasFrontApi(dir: string): ResultadoRotasFrontApi {
  const openApiDir = join(dir, "openapi");
  const arquivosOpenApiAbs = listarArquivos(openApiDir, OPENAPI_EXTS, false);

  if (arquivosOpenApiAbs.length === 0) {
    return {
      aplicavel: false,
      ok: true,
      arquivosOpenApi: [],
      rotasOpenApi: [],
      chamadasFront: [],
      divergencias: [],
    };
  }

  const rotasCompiladas: RotaCompilada[] = [];
  for (const arq of arquivosOpenApiAbs) {
    rotasCompiladas.push(...extrairRotasOpenApi(arq));
  }

  const chamadasFront: ChamadaFront[] = [];
  for (const sub of FRONT_DIRS) {
    const absSub = join(dir, sub);
    for (const arq of listarArquivos(absSub, CODE_EXTS, true)) {
      const rel = relative(dir, arq).replace(/\\/g, "/");
      chamadasFront.push(...extrairChamadasDoArquivo(arq, rel));
    }
  }

  const divergencias: DivergenciaRota[] = [];
  for (const ch of chamadasFront) {
    const rotasCaminho = rotasCompiladas.filter((r) => r.regex.test(ch.caminho));
    if (rotasCaminho.length === 0) {
      divergencias.push({
        tipo: "rota-inexistente",
        arquivo: ch.arquivo,
        linha: ch.linha,
        metodo: ch.metodo,
        caminho: ch.caminho,
        mensagem: `rota ${ch.metodo} ${ch.caminho} chamada em ${ch.arquivo}:${ch.linha} não existe no OpenAPI`,
      });
      continue;
    }
    const bateMetodo = rotasCaminho.some((r) => r.metodo === ch.metodo);
    if (!bateMetodo) {
      const disponiveis = [...new Set(rotasCaminho.map((r) => r.metodo))].sort();
      divergencias.push({
        tipo: "metodo-nao-definido",
        arquivo: ch.arquivo,
        linha: ch.linha,
        metodo: ch.metodo,
        caminho: ch.caminho,
        metodosDisponiveis: disponiveis,
        mensagem: `método ${ch.metodo} não definido para ${ch.caminho} em ${ch.arquivo}:${ch.linha} (disponíveis: ${disponiveis.join(", ")})`,
      });
    }
  }

  return {
    aplicavel: true,
    ok: divergencias.length === 0,
    arquivosOpenApi: arquivosOpenApiAbs.map((a) => relative(dir, a).replace(/\\/g, "/")),
    rotasOpenApi: rotasCompiladas.map(({ metodo, caminho }) => ({ metodo, caminho })),
    chamadasFront,
    divergencias,
  };
}
