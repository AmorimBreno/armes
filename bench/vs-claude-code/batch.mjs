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

// ---- Lock/heartbeat e relatório de estado (docs/RESILIENCIA.md, P2 item 7) ----
import fs from 'node:fs';
import path from 'node:path';

/** PID vivo? EPERM significa que existe mas é de outro usuário. */
export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}

const readLock = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

/**
 * Tenta pegar `<out>.lock`. Devolve { ok: true, handle, previous } ou { ok: false, reason, holder }.
 * Lock com heartbeat recente (< staleMs) E PID vivo recusa; lock velho ou PID morto é retomado (previous = o lock antigo).
 */
export function acquireLock(file, { pid = process.pid, now = Date.now, alive = isPidAlive, staleMs = 60000, intervalMs = 10000 } = {}) {
  const cur = fs.existsSync(file) ? readLock(file) : null;
  let previous = null;
  if (cur) {
    const age = now() - (cur.heartbeat ?? cur.startedAt ?? 0);
    if (cur.pid !== pid && age < staleMs && alive(cur.pid)) {
      return { ok: false, holder: cur, reason: `já há um lote rodando neste --out (PID ${cur.pid}, última atividade há ${Math.round(age / 1000)} s, lock ${file})` };
    }
    previous = cur;
  }
  const startedAt = now();
  const write = () => fs.writeFileSync(file, JSON.stringify({ pid, startedAt, heartbeat: now() }));
  write();
  const timer = setInterval(() => { try { write(); } catch {} }, intervalMs);
  timer.unref?.();
  return { ok: true, previous, handle: { file, pid, timer, beat: write } };
}

/** Para o heartbeat e remove o lock (só se ainda for nosso). */
export function releaseLock(handle) {
  if (!handle) return;
  clearInterval(handle.timer);
  const cur = readLock(handle.file);
  if (!cur || cur.pid === handle.pid) { try { fs.rmSync(handle.file, { force: true }); } catch {} }
}

/** Mensagem de retomada quando o lock anterior estava morto. */
export function staleNotice(previous, now = Date.now()) {
  if (!previous) return null;
  const last = new Date(previous.heartbeat ?? previous.startedAt ?? now).toISOString();
  return `lote anterior morreu (PID ${previous.pid}, última atividade ${last}); retomando`;
}

const readJsonl = (f) => (f && fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);

/**
 * Relatório de estado do lote. Puro (só lê arquivos). `pending` = jobs que vão rodar ({arm, mode, rep, t:{id}} ou {task}).
 * Gasto = custo dos pares já gravados + custo perdido em erros de infra deste --out.
 */
export function batchReport({ out, pending = [], budget = null, errFile = path.join(path.dirname(out), 'infra-erros.jsonl'), title = 'Estado do lote', maxOrder = 5 } = {}) {
  const runs = readJsonl(out);
  const errs = readJsonl(errFile).filter((e) => !e.out || e.out === path.basename(out));
  const discarded = errs.filter((e) => e.action && e.action !== 'repetida');
  const retried = errs.length - discarded.length;
  const lost = errs.reduce((s, e) => s + (e.lostCost || 0), 0);
  const spent = runs.reduce((s, r) => s + (r.cost || 0) + (r.apiErrorCost || 0), 0) + lost;
  const lab = (j) => `${j.t?.id ?? j.task} ${j.arm}${j.mode ? '/' + j.mode : ''}#${j.rep}`;
  const order = pending.slice(0, maxOrder).map(lab);
  const lines = [
    `${title}: ${path.basename(out)}`,
    `  concluídos: ${runs.length}`,
    `  pendentes: ${pending.length}`,
    `  descartados por infra: ${discarded.length} (repetições: ${retried}, custo perdido US$ ${lost.toFixed(2)})`,
    `  gasto acumulado: US$ ${spent.toFixed(2)}${budget != null ? ` de US$ ${Number(budget).toFixed(2)} (restam US$ ${Math.max(0, budget - spent).toFixed(2)})` : ''}`,
    `  ordem de retomada: ${order.length ? order.join(', ') + (pending.length > order.length ? `, ... (+${pending.length - order.length})` : '') : 'nada a rodar'}`,
  ];
  return { text: lines.join('\n'), completed: runs.length, pending: pending.length, discarded: discarded.length, retried, lost, spent, order };
}

// ---- Decisão por erro de API para os runners que repetem dentro da própria função (bench/hard, bench/multi) ----
/** cls = 'infra' | 'fatal_conta' | 'tarefa' | 'desconhecido' (src/providers/failure.ts). */
export function apiErrorDecision(cls, attempt, { attempts = 4, baseMs = 5000, rand = Math.random } = {}) {
  if (cls === 'fatal_conta') return { retry: false, stop: true, action: 'lote parado' };
  if (cls === 'infra' && attempt < attempts) return { retry: true, stop: false, wait: waitMs(attempt, baseMs, 60000, rand), action: 'repetida' };
  return { retry: false, stop: false, action: 'descartada' };
}

/** Acrescenta uma linha a `infra-erros.jsonl` (mesmo formato do run.mjs: tarefa, classe, custo perdido). */
export function logInfraError(file, rec) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...rec }) + '\n');
}
