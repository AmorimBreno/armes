/**
 * Busca na web pela OpenRouter, com a chave que o app já tem (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T3.3).
 *
 * É uma chamada de conversa comum com o plugin `web`: o que interessa são as citações (`message.annotations`), que trazem
 * título, endereço e trecho; o texto do modelo é jogado fora, por isso o modelo é o leve e a resposta é curta. O sufixo
 * `:online` não serve: pela documentação ele troca o modelo pelo roteador automático.
 *
 * Em 25/12/2026 a documentação dá o plugin como obsoleto, sem data para sair, e recomenda a ferramenta
 * `openrouter:web_search`. Ele fica porque busca sempre uma vez por pedido; na ferramenta, o modelo decide se busca.
 */
import { LimiteMensalError, PRECO_PADRAO, type ContaDoMes, type PrecoPorMilhao } from "../core/conta-mes.js";

const URL_CONVERSA = "https://openrouter.ai/api/v1/chat/completions";
const MAX_TOKENS = 16;
const PRAZO_MS = 30_000;
const MAX_TRECHO = 1_500;
/** preço do Exa por busca, com até 10 resultados (documentação de 25/12/2026). Só para a reserva e para quando o custo real não vem */
const USD_POR_BUSCA = 0.007;
/** cada resultado entra no pedido do modelo como texto */
const TOKENS_POR_RESULTADO = 1_000;

export interface OpcoesBusca {
  /** quantos resultados, de 1 a 10 */
  maximo: number;
  /** id do modelo leve na OpenRouter */
  modelo: string;
  preco?: PrecoPorMilhao;
  fetch?: typeof fetch;
  signal?: AbortSignal;
  prazoMs?: number;
  /** ausente = sem limite (testes) */
  mes?: ContaDoMes;
  /** de quem é o gasto na conta do mês */
  agente?: string;
  projeto?: string;
}

export interface BuscaFeita {
  resultados: { titulo: string; url: string; trecho: string }[];
  custoUsd: number;
}

const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const texto = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const numero = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);

function estimar(maximo: number, preco: PrecoPorMilhao, uso: Record<string, unknown> = {}): number {
  const entrada = numero(uso.prompt_tokens) ?? 500 + maximo * TOKENS_POR_RESULTADO;
  const saida = numero(uso.completion_tokens) ?? MAX_TOKENS;
  return USD_POR_BUSCA + (entrada * preco.input + saida * preco.output) / 1e6;
}

/** O motivo em português. Nada do que veio do servidor nem do erro original entra: a mensagem pode repetir a chave. */
function motivoDe(status: number): string {
  if (status === 401) return "a OpenRouter recusou a chave";
  if (status === 402) return "a busca não foi feita: falta crédito na OpenRouter, ou a chave chegou ao limite dela";
  if (status === 429) return "a OpenRouter recusou por excesso de buscas; espere um pouco antes de tentar de novo";
  return `a busca falhou: a OpenRouter respondeu ${status}`;
}

function lerCitacoes(corpo: Record<string, unknown>, maximo: number): BuscaFeita["resultados"] {
  const escolha = Array.isArray(corpo.choices) ? objeto(corpo.choices[0]) : {};
  const notas = objeto(escolha.message).annotations;
  const vistos = new Map<string, BuscaFeita["resultados"][number]>();
  for (const n of Array.isArray(notas) ? notas.map(objeto) : []) {
    if (n.type !== "url_citation") continue;
    const c = "url_citation" in n ? objeto(n.url_citation) : n;
    const url = typeof c.url === "string" && URL.canParse(c.url) ? new URL(c.url) : undefined;
    if (!url || !/^https?:$/.test(url.protocol) || vistos.has(url.href)) continue;
    vistos.set(url.href, { titulo: texto(c.title).slice(0, 200) || url.hostname, url: url.href, trecho: texto(c.content).slice(0, MAX_TRECHO) });
  }
  return [...vistos.values()].slice(0, maximo);
}

/** Lança `LimiteMensalError` quando não cabe no mês, e `Error` com o motivo legível nos outros casos. */
export async function buscarNaWeb(chave: string, consulta: string, o: OpcoesBusca): Promise<BuscaFeita> {
  const maximo = Math.min(Math.max(1, Math.trunc(o.maximo) || 1), 10);
  const preco = o.preco ?? PRECO_PADRAO;
  const agente = o.agente ?? "busca-web";
  if (o.signal?.aborted) throw new Error("interrompido");
  const reserva = o.mes?.reservar({ usd: estimar(maximo, preco), agente, ...(o.projeto ? { projeto: o.projeto } : {}) });
  if (reserva && !reserva.ok) throw new LimiteMensalError(reserva.motivo);
  const registrar = (usd: number, estimado: boolean) =>
    o.mes?.registrar({ usd, agente, modelo: o.modelo, ...(o.projeto ? { projeto: o.projeto } : {}), ...(reserva?.ok ? { reserva: reserva.id } : {}), ...(estimado ? { estimado } : {}) });
  try {
    const prazo = AbortSignal.timeout(o.prazoMs ?? PRAZO_MS);
    const parou = () => (o.signal?.aborted ? "interrompido" : prazo.aborted ? "a busca demorou demais e foi cancelada" : undefined);
    let r: Response, corpo: Record<string, unknown>;
    try {
      r = await (o.fetch ?? fetch)(URL_CONVERSA, {
        method: "POST",
        headers: { authorization: `Bearer ${chave}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: o.modelo,
          max_tokens: MAX_TOKENS,
          messages: [{ role: "user", content: consulta }],
          plugins: [{ id: "web", engine: "exa", max_results: maximo }],
          usage: { include: true },
        }),
        signal: o.signal ? AbortSignal.any([o.signal, prazo]) : prazo,
      });
    } catch {
      const motivo = parou();
      // cortada no meio, a busca pode ter sido cobrada; sem conexão, não
      if (motivo) registrar(estimar(maximo, preco), true);
      throw new Error(motivo ?? "não deu para falar com a OpenRouter; confira a conexão");
    }
    if (!r.ok) {
      await r.body?.cancel().catch(() => {});
      throw new Error(motivoDe(r.status));
    }
    try {
      corpo = objeto(await r.json());
    } catch {
      registrar(estimar(maximo, preco), true);
      throw new Error(parou() ?? "a resposta da busca veio ilegível");
    }
    // a OpenRouter também devolve erro do provedor dentro de um 200
    const uso = objeto(corpo.usage);
    const custo = numero(uso.cost);
    if (corpo.error) {
      if (custo) registrar(custo, false);
      throw new Error(motivoDe(numero(objeto(corpo.error).code) ?? 502));
    }
    const custoUsd = custo ?? estimar(maximo, preco, uso);
    registrar(custoUsd, custo === undefined);
    return { resultados: lerCitacoes(corpo, maximo), custoUsd };
  } finally {
    if (reserva?.ok) o.mes?.soltar(reserva.id);
  }
}
