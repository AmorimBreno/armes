/**
 * Imagens do projeto: as que a pessoa cola no chat (gravadas em `referencias/`), a leitura delas para o modelo e o endereço
 * da captura de tela do app de desktop (desktop/src/captura.cjs). Sem o app de desktop não há captura.
 */
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ambienteDoApp } from "../agent/segredos.js";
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
