/**
 * Imagens da descoberta em fases: referências que o usuário anexa (gravadas em `referencias/`), a ferramenta
 * `ver_imagem` (o agente olha uma imagem da pasta do projeto) e `capturar_tela` (o app de desktop desenha uma página
 * do projeto ou um artefato numa janela escondida e devolve o PNG, gravado em `capturas/`).
 *
 * A captura é do app de desktop (desktop/src/captura.cjs): o núcleo só a usa quando recebe `ARMES_CAPTURA_URL` e
 * `ARMES_CAPTURA_TOKEN`. Sem isso (testes, modo servidor) a ferramenta não aparece e o verificador avalia pelo código.
 */
import { randomBytes } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ToolOutput } from "../agent/loop.js";
import { ambienteDoApp } from "../agent/segredos.js";
import type { ExtraTool } from "../core/session.js";
import { ProjectFileError, safeResolve } from "./files.js";

export const PASTA_REFERENCIAS = "referencias";
export const PASTA_CAPTURAS = "capturas";
/** imagem anexada pelo usuário: até 8 MB */
export const REFERENCIA_MAX_BYTES = 8 * 1024 * 1024;
/** imagem que vai para o modelo: até 5 MB (limite comum dos provedores) */
export const VER_IMAGEM_MAX_BYTES = 5 * 1024 * 1024;
/** corpo do POST de referência: a imagem em base64 (4/3 do tamanho) mais o envelope */
export const REFERENCIA_BODY_LIMIT = Math.ceil((REFERENCIA_MAX_BYTES * 4) / 3) + 4096;

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

/** Tipo pela assinatura dos bytes (não pela extensão): png, jpeg, gif ou webp. */
export function tipoDaImagem(buf: Buffer): string | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString("latin1"))) return "image/gif";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

const EXT_DO_MIME: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };

/** Nome seguro para a pasta: letras, números, - e _, sem extensão (a extensão vem do tipo real). */
function nomeSeguro(nome: string): string {
  const base = nome.replace(/\.[a-z0-9]{1,5}$/i, "").normalize("NFD").replace(/[̀-ͯ]/g, "");
  return base.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "referencia";
}

/**
 * Grava a imagem que o usuário anexou em `referencias/` e devolve o caminho relativo (o que o cartão manda em `anexos`).
 * Confere o tipo pelos bytes; nome repetido ganha sufixo.
 */
export function salvarReferencia(dir: string, nome: unknown, dados: unknown): { caminho: string; bytes: number; mime: string } {
  if (typeof nome !== "string" || !nome.trim()) throw new ProjectFileError("informe o nome do arquivo (nome)");
  if (typeof dados !== "string" || !dados) throw new ProjectFileError("envie a imagem em base64 (dados)");
  const b64 = dados.replace(/^data:[^,]*,/, "");
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(b64)) throw new ProjectFileError("dados precisa ser base64");
  const buf = Buffer.from(b64, "base64");
  if (!buf.length) throw new ProjectFileError("imagem vazia");
  if (buf.length > REFERENCIA_MAX_BYTES) throw new ProjectFileError("imagem grande demais (máximo 8 MB)", 413);
  const mime = tipoDaImagem(buf);
  if (!mime) throw new ProjectFileError("só imagens png, jpg, gif ou webp", 415);
  const pasta = join(dir, PASTA_REFERENCIAS);
  if (existsSync(pasta) && lstatSync(pasta).isSymbolicLink()) throw new ProjectFileError("referencias/ não pode ser um link", 403);
  mkdirSync(pasta, { recursive: true });
  const base = nomeSeguro(nome.trim()), ext = EXT_DO_MIME[mime];
  let arq = `${base}.${ext}`;
  for (let i = 2; existsSync(join(pasta, arq)); i++) arq = `${base}-${i}.${ext}`;
  writeFileSync(join(pasta, arq), buf, { flag: "wx" });
  return { caminho: `${PASTA_REFERENCIAS}/${arq}`, bytes: buf.length, mime };
}

/** Lê uma imagem de `referencias/` ou `capturas/` para mandar ao modelo. */
export function lerImagem(dir: string, caminho: unknown): { rel: string; data: string; mime: string } {
  if (typeof caminho !== "string" || !caminho.trim()) throw new ProjectFileError("informe o caminho da imagem");
  const rel0 = caminho.trim().replace(/\\/g, "/");
  if (!rel0.startsWith(`${PASTA_REFERENCIAS}/`) && !rel0.startsWith(`${PASTA_CAPTURAS}/`)) throw new ProjectFileError(`só imagens de ${PASTA_REFERENCIAS}/ ou ${PASTA_CAPTURAS}/`, 403);
  const ext = (rel0.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
  if (!MIME[ext]) throw new ProjectFileError("só imagens png, jpg, gif ou webp", 415);
  const { abs, rel } = safeResolve(dir, rel0);
  const st = lstatSync(abs);
  if (!st.isFile()) throw new ProjectFileError("não é um arquivo comum", 403);
  if (st.size > VER_IMAGEM_MAX_BYTES) throw new ProjectFileError("imagem grande demais para o modelo (máximo 5 MB)", 413);
  const buf = readFileSync(abs);
  const mime = tipoDaImagem(buf);
  if (!mime) throw new ProjectFileError("o arquivo não é uma imagem válida", 415);
  return { rel, data: buf.toString("base64"), mime };
}

export function ferramentaVerImagem(dir: () => string): ExtraTool {
  return {
    tool: {
      name: "ver_imagem",
      description: `Olha uma imagem da pasta do projeto: as referências que o usuário anexou (${PASTA_REFERENCIAS}/) ou as telas capturadas (${PASTA_CAPTURAS}/). Devolve a imagem para você analisar.`,
      parameters: {
        type: "object",
        properties: { caminho: { type: "string", description: `caminho relativo, como ${PASTA_REFERENCIAS}/notion.png` } },
        required: ["caminho"],
      } as never,
    },
    run: async (args): Promise<string | ToolOutput> => {
      try {
        const img = lerImagem(dir(), args.caminho);
        return { text: `imagem ${img.rel} (${img.mime})`, images: [{ type: "image", data: img.data, mimeType: img.mime }] };
      } catch (e) {
        return `erro: ${(e as Error).message}`;
      }
    },
  };
}

// ---------------------------------------------------------------- captura de tela (ponte do app de desktop)

export interface Captura {
  url: string;
  token: string;
}

/** Captura oferecida pelo app de desktop (variáveis de ambiente), ou null. */
export function capturaDoAmbiente(env: NodeJS.ProcessEnv = ambienteDoApp()): Captura | null {
  const url = env.ARMES_CAPTURA_URL, token = env.ARMES_CAPTURA_TOKEN;
  if (!url || !token || !/^http:\/\/127\.0\.0\.1:\d+\/?$/.test(url)) return null;
  return { url: url.replace(/\/$/, ""), token };
}

export const CAPTURA_TAMANHOS = { desktop: [1440, 900], tablet: [834, 1112], celular: [390, 844] } as const;
type Tamanho = keyof typeof CAPTURA_TAMANHOS;

export interface CapturaCb {
  /** pasta do projeto */
  dir(): string;
  /** HTML de um artefato da bancada (id), ou null */
  htmlDoArtefato(id: string): string | null;
  /** tamanho quando o agente não diz: o da plataforma do projeto (desktop no web, celular no app de celular) */
  tamanhoPadrao?(): Tamanho;
}

/** Pede ao app de desktop o PNG de um arquivo HTML do projeto ou de um HTML pronto. */
export async function pedirCaptura(c: Captura, alvo: { arquivo?: string; html?: string; raiz: string }, tamanho: Tamanho, signal?: AbortSignal): Promise<Buffer> {
  const [largura, altura] = CAPTURA_TAMANHOS[tamanho];
  const r = await fetch(`${c.url}/captura`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-armes-captura": c.token },
    body: JSON.stringify({ ...alvo, largura, altura }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error((await r.text().catch(() => "")).slice(0, 300) || `captura falhou (${r.status})`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (tipoDaImagem(buf) !== "image/png") throw new Error("a captura não devolveu um PNG");
  return buf;
}

/** Partes de uma página capturada inteira (a ponte rola e tira uma tela por parte). */
export interface PartesDaCaptura {
  total: number;
  alturaTotal: number;
  partes: { n: number; png: Buffer }[];
}

/** Pede a página inteira (até 6 partes) ou só a parte `parte`. Ponte antiga (só PNG): devolve a primeira tela como parte 1 de 1. */
export async function pedirPartes(c: Captura, alvo: { arquivo?: string; html?: string; raiz: string }, tamanho: Tamanho, parte?: number, signal?: AbortSignal): Promise<PartesDaCaptura> {
  const [largura, altura] = CAPTURA_TAMANHOS[tamanho];
  const r = await fetch(`${c.url}/captura`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-armes-captura": c.token },
    body: JSON.stringify({ ...alvo, largura, altura, ...(parte ? { parte } : { partes: true }) }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error((await r.text().catch(() => "")).slice(0, 300) || `captura falhou (${r.status})`);
  if (!/json/.test(r.headers.get("content-type") ?? "")) {
    const buf = Buffer.from(await r.arrayBuffer());
    if (tipoDaImagem(buf) !== "image/png") throw new Error("a captura não devolveu um PNG");
    return { total: 1, alturaTotal: altura, partes: [{ n: 1, png: buf }] };
  }
  const j = (await r.json()) as { total?: number; alturaTotal?: number; partes?: { n: number; png: string }[] };
  const partes = (j.partes ?? []).map((x) => ({ n: x.n, png: Buffer.from(x.png, "base64") }));
  if (!partes.length || partes.some((x) => tipoDaImagem(x.png) !== "image/png")) throw new Error("a captura não devolveu PNGs");
  return { total: j.total ?? partes.length, alturaTotal: j.alturaTotal ?? altura, partes };
}

export function ferramentaCapturarTela(c: Captura, cb: CapturaCb): ExtraTool {
  return {
    tool: {
      name: "capturar_tela",
      description: `Desenha uma página HTML do projeto (arquivo) ou um artefato da bancada (artefato) numa janela escondida e devolve a PÁGINA INTEIRA: uma imagem por tela, de cima para baixo (até 6 por chamada; para as seguintes, peça parte: 7, 8…). As imagens ficam em ${PASTA_CAPTURAS}/. Use para ver o resultado de verdade, inteiro, antes de avaliar. Sem rede além de https; scripts da página rodam.`,
      parameters: {
        type: "object",
        properties: {
          arquivo: { type: "string", description: "caminho relativo de um .html do projeto, como src/index.html" },
          artefato: { type: "string", description: "id de um artefato desta bancada (em vez de arquivo)" },
          tamanho: { type: "string", enum: Object.keys(CAPTURA_TAMANHOS), description: "desktop (1440×900), tablet ou celular; sem ele, o da plataforma do projeto" },
          parte: { type: "number", description: "só esta parte (1 = primeira tela); sem ela, a página inteira até 6 partes" },
        },
      } as never,
    },
    run: async (args, ctx): Promise<string | ToolOutput> => {
      try {
        const tamanho: Tamanho = typeof args.tamanho === "string" && args.tamanho in CAPTURA_TAMANHOS ? (args.tamanho as Tamanho) : (cb.tamanhoPadrao?.() ?? "desktop");
        const dir = cb.dir();
        let alvo: { arquivo?: string; html?: string; raiz: string }, nome: string;
        const id = typeof args.artefato === "string" ? args.artefato.trim().replace(/^artefatos\//, "").replace(/\/(index\.html)?$/, "") : "";
        const html = id ? cb.htmlDoArtefato(id) : null;
        // artefato ainda não apresentado: captura o arquivo dele na pasta (artefatos/<id>/index.html), se existir
        const doArquivo = id && html === null && /^[A-Za-z0-9_-]+$/.test(id) && existsSync(join(dir, "artefatos", id, "index.html")) ? `artefatos/${id}/index.html` : "";
        if (id && html === null && !doArquivo) return `erro: artefato não encontrado nesta bancada: ${args.artefato}. Antes de apresentar, capture pelo arquivo (arquivo: artefatos/<id>/index.html).`;
        if (html !== null) {
          alvo = { html, raiz: dir };
          nome = `artefato-${id}`;
        } else if (doArquivo) {
          alvo = { arquivo: safeResolve(dir, doArquivo).abs, raiz: dir };
          nome = `artefato-${id}`;
        } else if (typeof args.arquivo === "string" && args.arquivo.trim()) {
          if (!/\.html?$/i.test(args.arquivo.trim())) return "erro: só arquivos .html";
          const { abs, rel } = safeResolve(dir, args.arquivo.trim());
          alvo = { arquivo: abs, raiz: dir };
          nome = rel.replace(/\.[^.]+$/, "");
        } else return "erro: informe arquivo ou artefato";
        const parte = typeof args.parte === "number" && Number.isInteger(args.parte) && args.parte >= 1 ? args.parte : undefined;
        const cap = await pedirPartes(c, alvo, tamanho, parte, ctx.signal);
        mkdirSync(join(dir, PASTA_CAPTURAS), { recursive: true });
        const base = `${nome.replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 60)}-${tamanho}-${randomBytes(3).toString("hex")}`;
        const linhas: string[] = [];
        const images: { type: "image"; data: string; mimeType: string }[] = [];
        for (const p of cap.partes) {
          const caminho = `${PASTA_CAPTURAS}/${base}${cap.total > 1 ? `-parte${p.n}` : ""}.png`;
          writeFileSync(join(dir, caminho), p.png);
          if (p.png.length > VER_IMAGEM_MAX_BYTES) { linhas.push(`parte ${p.n}: gravada em ${caminho}, grande demais para mostrar`); continue; }
          linhas.push(`parte ${p.n} de ${cap.total}: ${caminho}`);
          images.push({ type: "image", data: p.png.toString("base64"), mimeType: "image/png" });
        }
        const ult = cap.partes[cap.partes.length - 1]?.n ?? 1;
        const resto = !parte && ult < cap.total ? ` A página continua: peça parte: ${ult + 1} até ${cap.total} para ver o resto.` : "";
        const head = cap.total > 1 ? `página capturada (${tamanho}), ${cap.alturaTotal} px de altura em ${cap.total} partes, de cima para baixo:` : `tela capturada (${tamanho}), página inteira:`;
        return { text: `${head}\n${linhas.join("\n")}${resto}`, images };
      } catch (e) {
        return `erro: ${(e as Error).message}`;
      }
    },
  };
}
