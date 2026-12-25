import { capturaDoAmbiente, tipoDaImagem, type Captura } from "../../projects/imagens.js";
import type { CapacidadesDesktop, CapturaFeita, ExtracaoSite, PedidoCaptura, PixelsImagem } from "../tipos.js";

/**
 * O que só o app desktop sabe fazer, visto do núcleo: três rotas de desktop/src/captura.cjs, que decide quais endereços abre.
 * Sem o app (modo servidor, testes) não há cliente, e quem chama não oferece as ferramentas.
 *
 * Passos: `clicar` e `rolar` usam `alvo` (seletor CSS ou texto visível; `rolar` sem alvo desce uma tela); `digitar` troca o valor
 * do campo por `texto`; `tecla` aperta `texto` ("Enter", "Ctrl+K"); `esperar` aguarda o alvo aparecer, ou `ms`.
 */

type Fetch = typeof fetch;

/** O app dá 30 s a cada pedido e atende um por vez: a sobra é a fila de quem pediu antes. */
const PRAZO_MS = 120_000;
const SEM_RESPOSTA = "o app desktop não respondeu direito";

/** Capacidades do app desktop pelas variáveis que ele passa ao núcleo, ou `undefined`. */
export function desktopDoAmbiente(env: NodeJS.ProcessEnv, buscar: Fetch = fetch, prazoMs = PRAZO_MS): CapacidadesDesktop | undefined {
  const c = capturaDoAmbiente(env);
  if (!c) return undefined;
  return {
    capturar: async (p, sig) => conferirCaptura(await json(c, buscar, prazoMs, "/captura-url", p, sig)),
    extrairSite: async (url, sig) => conferirExtracao(await json(c, buscar, prazoMs, "/extrair", { url }, sig)),
    pixels: (i, sig) => pedir(c, buscar, prazoMs, "/pixels", i, sig, async (r) => conferirPixels(r.headers.get("x-armes-imagem"), new Uint8Array(await r.arrayBuffer()))),
  };
}

async function pedir<T>(c: Captura, buscar: Fetch, prazoMs: number, rota: string, corpo: PedidoCaptura | { url: string } | { mime: string; base64: string }, sig: AbortSignal | undefined, ler: (r: Response) => Promise<T>): Promise<T> {
  const prazo = AbortSignal.timeout(prazoMs);
  let r: Response;
  try {
    r = await buscar(`${c.url}${rota}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-armes-captura": c.token },
      body: JSON.stringify(corpo),
      signal: sig ? AbortSignal.any([sig, prazo]) : prazo,
    });
    if (r.ok) return await ler(r);
  } catch (e) {
    if (sig?.aborted) throw sig.reason;   // o usuário parou: não é falha da captura
    if (prazo.aborted) throw new Error(`o app desktop não respondeu em ${Math.round(prazoMs / 1000)} s`);
    if (e instanceof RespostaRuim) throw e;
    // conexão que cai no meio do corpo chega como TypeError "terminated"; JSON cortado, como SyntaxError
    throw new Error(`${SEM_RESPOSTA}: ${e instanceof SyntaxError ? "a resposta veio cortada" : (e as Error).message}`);
  }
  if (r.status === 401) throw new Error("o app desktop recusou o pedido (token inválido): reinicie o Armes");
  throw new Error((await r.text().catch(() => "")).slice(0, 300) || `${SEM_RESPOSTA} (${r.status})`);
}

const json = (c: Captura, buscar: Fetch, prazoMs: number, rota: string, corpo: PedidoCaptura | { url: string }, sig?: AbortSignal): Promise<unknown> =>
  pedir(c, buscar, prazoMs, rota, corpo, sig, (r) => r.json() as Promise<unknown>);

class RespostaRuim extends Error {}

function conferirCaptura(j: unknown): CapturaFeita {
  const c = j as Partial<CapturaFeita> | null;
  if (!c || typeof c.url !== "string" || !Array.isArray(c.partes) || !c.partes.length) throw new RespostaRuim(`${SEM_RESPOSTA}: veio sem imagem`);
  if (c.partes.some((p) => typeof p?.png !== "string" || tipoDaImagem(Buffer.from(p.png.slice(0, 64), "base64")) !== "image/png")) throw new RespostaRuim(`${SEM_RESPOSTA}: a imagem não é um PNG`);
  return { ...c, url: c.url, partes: c.partes, titulo: c.titulo ?? "", alturaTotal: c.alturaTotal ?? 0, erros: c.erros ?? [] };
}

function conferirExtracao(j: unknown): ExtracaoSite {
  const e = j as Partial<ExtracaoSite> | null;
  if (!e || typeof e.url !== "string" || !Array.isArray(e.fontes) || !Array.isArray(e.cores)) throw new RespostaRuim(`${SEM_RESPOSTA}: a leitura do site veio incompleta`);
  return e as ExtracaoSite;
}

function conferirPixels(medidas: string | null, rgba: Uint8Array): PixelsImagem {
  const m = JSON.parse(medidas ?? "null") as Omit<PixelsImagem, "rgba"> | null;
  const inteiro = (n: unknown): boolean => Number.isInteger(n) && (n as number) > 0;
  if (!m || ![m.larguraOriginal, m.alturaOriginal, m.largura, m.altura].every(inteiro)) throw new RespostaRuim(`${SEM_RESPOSTA}: a imagem veio sem medidas`);
  if (rgba.length !== m.largura * m.altura * 4) throw new RespostaRuim(`${SEM_RESPOSTA}: a imagem veio cortada`);
  return { larguraOriginal: m.larguraOriginal, alturaOriginal: m.alturaOriginal, largura: m.largura, altura: m.altura, rgba };
}
