/**
 * Saldo do OpenRouter, para o app mostrar quanto ainda dá para gastar.
 *
 * - `GET /api/v1/key` (qualquer chave): o que ESTA chave ainda pode gastar (`limit_remaining`, US$), o limite e quando
 *   ele reinicia, e o gasto do dia e do mês. Sem limite na chave, `limit`/`limit_remaining` vêm null.
 * - `GET /api/v1/credits` (só chave de gerenciamento): crédito comprado e usado na conta. Com a chave comum devolve 403,
 *   e o saldo da conta fica de fora (o app mostra só o da chave).
 *
 * O que trava uma chamada é o menor dos dois: o 402 "requires more credits" vem do limite da chave ou do saldo da conta.
 */

const BASE = "https://openrouter.ai/api/v1";

export interface SaldoOpenRouter {
  /** quanto ainda dá para gastar, em US$: o menor entre o restante da chave e o saldo da conta (null se nenhum é conhecido) */
  disponivel: number | null;
  /** de onde veio `disponivel` */
  fonte: "chave" | "conta" | null;
  chave: {
    rotulo?: string;
    /** limite de gasto da chave em US$ (null: sem limite) */
    limite: number | null;
    restante: number | null;
    /** "daily" | "weekly" | "monthly" | null */
    reinicio: string | null;
    usoDia: number;
    usoMes: number;
    uso: number;
    gratuita: boolean;
  };
  /** só com chave de gerenciamento */
  conta?: { comprado: number; usado: number; saldo: number };
  /** quando foi consultado (ms) */
  em: number;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export async function consultarSaldoOpenRouter(chave: string, f: typeof fetch = fetch, agora = Date.now()): Promise<SaldoOpenRouter> {
  const pedir = (p: string) => f(`${BASE}${p}`, { headers: { authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(8000) });
  const [rk, rc] = await Promise.all([pedir("/key"), pedir("/credits").catch(() => undefined)]);
  if (!rk.ok) {
    const motivo = rk.status === 401 ? "o OpenRouter recusou a chave" : `o OpenRouter respondeu ${rk.status}`;
    throw Object.assign(new Error(motivo), { status: rk.status });
  }
  const k = ((await rk.json()) as { data?: Record<string, unknown> }).data ?? {};
  const chaveInfo: SaldoOpenRouter["chave"] = {
    ...(typeof k.label === "string" ? { rotulo: k.label } : {}),
    limite: num(k.limit),
    restante: num(k.limit_remaining),
    reinicio: typeof k.limit_reset === "string" ? k.limit_reset : null,
    usoDia: num(k.usage_daily) ?? 0,
    usoMes: num(k.usage_monthly) ?? 0,
    uso: num(k.usage) ?? 0,
    gratuita: k.is_free_tier === true,
  };
  let conta: SaldoOpenRouter["conta"];
  if (rc?.ok) {
    const c = ((await rc.json().catch(() => ({}))) as { data?: Record<string, unknown> }).data ?? {};
    const comprado = num(c.total_credits), usado = num(c.total_usage);
    if (comprado !== null && usado !== null) conta = { comprado, usado, saldo: Math.max(0, comprado - usado) };
  }
  const opcoes: [number, "chave" | "conta"][] = [];
  if (chaveInfo.restante !== null) opcoes.push([Math.max(0, chaveInfo.restante), "chave"]);
  if (conta) opcoes.push([conta.saldo, "conta"]);
  const menor = opcoes.sort((a, b) => a[0] - b[0])[0];
  return { disponivel: menor ? menor[0] : null, fonte: menor ? menor[1] : null, chave: chaveInfo, ...(conta ? { conta } : {}), em: agora };
}
