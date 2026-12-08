import test from "node:test";
import assert from "node:assert/strict";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import { runAgentLoop, type AgentLoopError, type TurnDriver } from "../src/agent/loop.js";
import { classifyFailure } from "../src/providers/failure.js";
import { classifyErrorMessage, kindFromStatus, ProviderError } from "../src/providers/types.js";
// @ts-expect-error módulo .mjs sem tipos
import { readBalance, runBatch } from "../bench/vs-claude-code/batch.mjs";

test("classes de erro", () => {
  for (const m of ["fetch failed", "read ECONNRESET", "502 Bad Gateway", "429 rate limit", "529 overloaded", "stream ended before message_stop"]) assert.equal(classifyFailure(m), "infra", m);
  for (const m of ["402 This request requires more credits", "Insufficient credits", "401 Unauthorized", "Credit balance is too low", "429 insufficient_quota"]) assert.equal(classifyFailure(m), "fatal_conta", m);
  assert.equal(classifyFailure("error_max_budget_usd"), "tarefa");
  assert.equal(classifyFailure("modelo não encontrado: x"), "desconhecido");
  assert.equal(kindFromStatus(402), "budget");
  assert.equal(classifyErrorMessage("Insufficient credits").kind, "budget");
});

const msg = (stopReason: string, errorMessage?: string) => ({ role: "assistant", content: [{ type: "text", text: "ok" }], stopReason, errorMessage }) as unknown as AssistantMessage;
const usage = (costUsd: number) => ({ input: 1, output: 1, cacheRead: 0, cacheWrite: 0, costUsd });
const opts = { system: "s", prompt: "p", tools: [], maxTurns: 5, maxUsd: 1, repeatWindow: 0, truncateChars: 0, pruneKeep: 0, pruneAboveTokens: 0, stablePrefix: true, retryBaseMs: 1 };
const scripted = (steps: (() => AssistantMessage)[]): TurnDriver & { calls: number; sizes: number[] } => ({
  model: "falso", calls: 0, sizes: [],
  async turn(ctx) { this.sizes.push(ctx.messages.length); const message = steps[Math.min(this.calls++, steps.length - 1)](); return { message, usage: usage(0.01) }; },
});
const exec = { exec: async () => "" };

test("laço repete falha de infraestrutura sem sujar o histórico nem o custo", async () => {
  const d = scripted([() => msg("error", "502 Bad Gateway"), () => { throw new ProviderError("transient", "caiu"); }, () => msg("stop")]);
  const r = await runAgentLoop(d, opts, exec);
  assert.equal(r.stopReason, "concluiu");
  assert.deepEqual([r.apiRetries, r.turns, r.costUsd, r.apiErrorCostUsd], [2, 1, 0.01, 0.01]);
  assert.deepEqual(d.sizes, [1, 1, 1]);
});

test("laço não repete 402 e desiste depois do máximo, guardando o gasto", async () => {
  const d = scripted([() => msg("error", "402 Insufficient credits")]);
  await assert.rejects(runAgentLoop(d, opts, exec), /402/);
  assert.equal(d.calls, 1);
  const e = scripted([() => msg("error", "fetch failed")]);
  await assert.rejects(runAgentLoop(e, { ...opts, maxRetries: 2 }, exec), (err: AgentLoopError) => err.partial.apiErrorCostUsd > 0.029);
  assert.equal(e.calls, 3);
});

const batch = async (results: Record<string, { err: string | null; cost?: number; timedOut?: boolean }[]>) => {
  const recorded: string[] = [], errors: { job: string; action: string }[] = [], calls: string[] = [];
  const sum = await runBatch({
    jobs: Object.keys(results), conc: 1, classify: classifyFailure, baseMs: 1, sleep: async () => {}, log: () => {},
    run: async (job: string, n: number) => { calls.push(job); return results[job][Math.min(n, results[job].length) - 1]; },
    record: (job: string) => { recorded.push(job); },
    logError: (job: string, e: { action: string }) => { errors.push({ job, action: e.action }); },
  });
  return { sum, recorded, errors, calls };
};

test("lote: repete infra, descarta o desconhecido e para no 402", async () => {
  const { sum, recorded, errors, calls } = await batch({
    a: [{ err: "fetch failed", cost: 0.1 }, { err: null }],
    b: [{ err: "algo estranho" }],
    c: [{ err: "502" }],
    d: [{ err: "402 Insufficient credits" }],
    e: [{ err: null }],
  });
  assert.deepEqual(recorded, ["a"]);
  assert.equal(calls.filter((c) => c === "c").length, 4);
  assert.equal(calls.filter((c) => c === "d").length, 1);
  assert.ok(!calls.includes("e"));
  assert.deepEqual([sum.done, sum.discarded, sum.skipped, sum.lostCost], [1, 3, 1, 0.1]);
  assert.match(sum.stop, /402/);
  assert.equal(errors.at(-1)!.action, "lote parado");
});

test("saldo: menor entre chave e conta; /credits negado não é fatal", async () => {
  const fake = (key: unknown, credits: unknown, status = 200) => async (url: string) => {
    const data = url.endsWith("/key") ? key : credits;
    return { ok: data !== null && status === 200, status: url.endsWith("/key") ? status : data ? 200 : 403, json: async () => ({ data }) };
  };
  assert.equal((await readBalance("k", fake({ limit_remaining: 5 }, { total_credits: 10, total_usage: 8 }))).saldo, 2);
  assert.deepEqual(await readBalance("k", fake({ limit_remaining: null }, null)), { saldo: null });
  assert.match((await readBalance("k", fake(null, null, 401))).fatal, /401/);
});

test("timeout de ociosidade: stream parado é abortado e o turno repete; atividade reinicia o relógio", async () => {
  let calls = 0;
  const hang: TurnDriver = {
    model: "falso",
    async turn(_ctx, t) {
      calls++;
      if (calls === 1) {
        // não manda nenhum evento: só termina quando o loop aborta
        await new Promise<void>((ok) => t.signal?.addEventListener("abort", () => ok(), { once: true }));
        return { message: msg("aborted"), usage: usage(0.02) };
      }
      return { message: msg("stop"), usage: usage(0.01) };
    },
  };
  const r = await runAgentLoop(hang, { ...opts, idleTimeoutMs: 30 }, exec);
  assert.equal(r.stopReason, "concluiu");
  assert.deepEqual([r.apiRetries, calls, r.costUsd, r.apiErrorCostUsd], [1, 2, 0.01, 0.02]);

  // lento mas vivo: eventos a cada 20 ms por 100 ms com limite de 50 ms não estouram
  const slow: TurnDriver = {
    model: "falso",
    async turn(_ctx, t) {
      for (let i = 0; i < 5; i++) { await new Promise((ok) => setTimeout(ok, 20)); t.onActivity?.(); }
      return { message: msg("stop"), usage: usage(0.01) };
    },
  };
  const s = await runAgentLoop(slow, { ...opts, idleTimeoutMs: 50 }, exec);
  assert.deepEqual([s.stopReason, s.apiRetries], ["concluiu", 0]);
});

test("timeout de ociosidade: Parar (signal externo) continua sendo interrupção, não repetição", async () => {
  const ac = new AbortController();
  const d: TurnDriver = {
    model: "falso",
    async turn(_c, t) {
      setTimeout(() => ac.abort(), 5);
      await new Promise<void>((ok) => t.signal?.addEventListener("abort", () => ok(), { once: true }));
      return { message: msg("aborted"), usage: usage(0) };
    },
  };
  const r = await runAgentLoop(d, { ...opts, idleTimeoutMs: 5000, signal: ac.signal }, exec);
  assert.equal(r.status, "aborted");
  assert.equal(r.apiRetries, 0);
});

test("decisão por erro de API dos runners hard/multi: infra repete com espera, conta para o lote, o resto descarta", async () => {
  // @ts-expect-error módulo .mjs sem tipos
  const { apiErrorDecision } = await import("../bench/vs-claude-code/batch.mjs");
  const infra = apiErrorDecision("infra", 1, { baseMs: 1000, rand: () => 0 });
  assert.deepEqual([infra.retry, infra.stop, infra.wait], [true, false, 1000]);
  assert.equal(apiErrorDecision("infra", 2, { baseMs: 1000, rand: () => 0 }).wait, 2000);
  assert.equal(apiErrorDecision("infra", 4).retry, false, "esgotou as tentativas");
  assert.deepEqual(apiErrorDecision("fatal_conta", 1), { retry: false, stop: true, action: "lote parado" });
  assert.equal(apiErrorDecision("desconhecido", 1).retry, false);
});
