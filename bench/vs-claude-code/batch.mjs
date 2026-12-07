// Regras do lote (docs/RESILIENCIA.md, P0), separadas do runner para poderem ser testadas sem gastar nada.
// - falha de infraestrutura: repete a execução com espera exponencial; não entra na amostra
// - falha de conta (401/402/403, saldo, cota): para o lote inteiro
// - erro não reconhecido: descarta a execução sem repetir; também não entra na amostra
// - limite de turnos/custo: é resultado da execução e conta

export const waitMs = (attempt, baseMs = 5000, maxMs = 60000, rand = Math.random) => {
  const exp = Math.min(maxMs, baseMs * 2 ** (attempt - 1));
  return Math.min(maxMs, exp * (1 + 0.2 * rand()));
};

/**
 * Roda os jobs com `conc` trabalhadores.
 * run(job, attempt) -> { err, cost, timedOut, apiStatus, ... }; record(job, result) grava o resultado válido.
 * classify(msg, status) -> 'infra' | 'fatal_conta' | 'tarefa' | 'desconhecido'.
 * before() (opcional) roda antes de cada job e pode devolver o motivo para parar o lote.
 */
export async function runBatch({ jobs, conc, run, record, classify, logError, before, over = () => false, attempts = 4, baseMs = 5000,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log, label = (j) => JSON.stringify(j) }) {
  const sum = { done: 0, discarded: 0, skipped: 0, lostCost: 0, stop: null };
  let next = 0;
  async function one(job) {
    for (let attempt = 1; ; attempt++) {
      const r = await run(job, attempt);
      const cls = !r.err ? 'tarefa' : r.timedOut ? 'infra' : classify(r.err, r.apiStatus);
      // 'tarefa' com erro = a execução bateu no teto de turnos/custo: vale como resultado
      if (cls === 'tarefa') { await record(job, r); sum.done++; return; }
      const retry = cls === 'infra' && attempt < attempts && !sum.stop && !over();
      if (cls === 'fatal_conta') sum.stop ??= `conta ou chave: ${String(r.err).slice(0, 200)}`;
      sum.lostCost += r.cost ?? 0;
      logError(job, { attempt, class: cls, error: String(r.err).slice(0, 300), lostCost: r.cost ?? 0, action: retry ? 'repetida' : cls === 'fatal_conta' ? 'lote parado' : 'descartada' });
      log(`erro (${cls}) em ${label(job)}, tentativa ${attempt}: ${String(r.err).slice(0, 120)}`);
      if (!retry) { sum.discarded++; return; }
      await sleep(waitMs(attempt, baseMs));
      if (sum.stop) { sum.discarded++; return; }
    }
  }
  await Promise.all(Array.from({ length: conc }, async () => {
    while (next < jobs.length && !sum.stop && !over()) {
      const why = await before?.(next);
      if (why) sum.stop ??= why;
      if (sum.stop || next >= jobs.length) break;
      await one(jobs[next++]);
    }
  }));
  sum.skipped = jobs.length - sum.done - sum.discarded;
  return sum;
}

/**
 * Saldo em US$ disponível para a chave: o menor entre o limite da própria chave (/key) e os créditos da conta
 * (/credits, que só responde a chave de gerenciamento). { saldo: null } = não deu para saber.
 */
export async function readBalance(key, fetchFn = fetch) {
  const get = async (p) => {
    try {
      const r = await fetchFn(`https://openrouter.ai/api/v1/${p}`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
      return { status: r.status, data: r.ok ? (await r.json()).data : null };
    } catch (e) { return { status: 0, data: null, error: String(e) }; }
  };
  const k = await get('key');
  if (k.status === 401 || k.status === 402) return { saldo: null, fatal: `OpenRouter recusou a chave (HTTP ${k.status})` };
  const c = await get('credits');
  const values = [];
  if (typeof k.data?.limit_remaining === 'number') values.push(k.data.limit_remaining);
  if (typeof c.data?.total_credits === 'number') values.push(c.data.total_credits - (c.data.total_usage ?? 0));
  return { saldo: values.length ? Math.min(...values) : null };
}

/** Custo esperado dos jobs: média já medida do mesmo braço, senão a média geral, senão `fallback`. */
export function estimateCost(jobs, prev, fallback = 0.15) {
  const mean = (rs) => (rs.length ? rs.reduce((s, r) => s + (r.cost || 0), 0) / rs.length : null);
  const all = mean(prev.filter((r) => /^(armesor|pi):/.test(r.arm ?? '')));
  return jobs.reduce((s, j) => s + (mean(prev.filter((r) => r.arm === j.arm)) ?? all ?? fallback), 0);
}
