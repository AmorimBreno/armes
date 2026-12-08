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

test("fila offline: sem rede depois de esgotar as tentativas o laço pausa, sonda e continua quando a rede volta", async () => {
  let calls = 0, probes = 0;
  const ev: boolean[] = [];
  const d: TurnDriver = {
    model: "falso",
    async turn() {
      calls++;
      if (calls <= 4) return { message: msg("error", "fetch failed"), usage: usage(0.01) }; // 1 + 3 repetições
      return { message: msg("stop"), usage: usage(0.01) };
    },
  };
  const r = await runAgentLoop(d, { ...opts, onlineProbe: async () => ++probes >= 3, offlinePollMs: 1, offlineMaxMs: 5000 }, { exec: async () => "", onOffline: (i) => { ev.push(i.waiting); } });
  assert.equal(r.stopReason, "concluiu");
  assert.deepEqual(ev, [true, false]);
  assert.equal(probes, 3);
  assert.deepEqual([r.turns, r.costUsd], [1, 0.01]);
  assert.ok(Math.abs(r.apiErrorCostUsd - 0.04) < 1e-9);
});

test("fila offline: desiste depois do tempo máximo e não pausa para erro que não é de conectividade", async () => {
  const down: TurnDriver = { model: "falso", async turn() { return { message: msg("error", "fetch failed"), usage: usage(0.01) }; } };
  await assert.rejects(runAgentLoop(down, { ...opts, onlineProbe: async () => false, offlinePollMs: 1, offlineMaxMs: 30 }, exec), /fetch failed/);
  let probed = 0;
  const srv: TurnDriver = { model: "falso", async turn() { return { message: msg("error", "502 Bad Gateway"), usage: usage(0.01) }; } };
  await assert.rejects(runAgentLoop(srv, { ...opts, onlineProbe: async () => (probed++, true) }, exec), /502/);
  assert.equal(probed, 0);
  // Parar durante a pausa interrompe
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 20);
  const r = await runAgentLoop(down, { ...opts, onlineProbe: async () => false, offlinePollMs: 5, offlineMaxMs: 5000, signal: ac.signal }, exec);
  assert.equal(r.status, "aborted");
});

/** Gerador pseudoaleatório com semente (mulberry32), para o teste de caos ser reproduzível. */
const rng = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test("caos: erros injetados em turnos aleatórios não mudam o resultado nem o custo do agente; o gasto das falhas fica à parte", async () => {
  const TURNS = 8;
  const toolMsg = (i: number) => ({ role: "assistant", content: [{ type: "toolCall", id: `c${i}`, name: "list_dir", arguments: { path: "." } }], stopReason: "toolUse" }) as unknown as AssistantMessage;
  const mk = (chaos: boolean, seed: number) => {
    const rand = rng(seed);
    let good = 0, failures = 0, streak = 0, lost = 0;
    const d: TurnDriver = {
      model: "falso",
      async turn(_c, t) {
        if (chaos && streak < 2 && rand() < 0.45) {
          streak++; failures++;
          const kind = Math.floor(rand() * 5);
          if (kind !== 2) lost += 0.005; // só as falhas que devolvem uso entram na conta
          if (kind === 0) return { message: msg("error", "429 rate limit"), usage: usage(0.005) };
          if (kind === 1) return { message: msg("error", "502 Bad Gateway"), usage: usage(0.005) };
          if (kind === 2) throw new ProviderError("transient", "caiu a conexão");
          if (kind === 3) return { message: msg("error", "stream ended before message_stop"), usage: usage(0.005) };
          await new Promise<void>((ok) => t.signal?.addEventListener("abort", () => ok(), { once: true })); // stream parado
          return { message: msg("aborted"), usage: usage(0.005) };
        }
        streak = 0;
        const i = good++;
        return { message: i < TURNS ? toolMsg(i) : msg("stop"), usage: usage(0.01) };
      },
    };
    return { d, failures: () => failures, lost: () => lost };
  };
  const base = await runAgentLoop(mk(false, 0).d, { ...opts, maxTurns: 50, idleTimeoutMs: 20 }, exec);
  assert.equal(base.stopReason, "concluiu");
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const { d, failures, lost } = mk(true, seed);
    const r = await runAgentLoop(d, { ...opts, maxTurns: 50, idleTimeoutMs: 20, maxRetries: 3 }, exec);
    assert.equal(r.stopReason, "concluiu", `semente ${seed}`);
    assert.equal(r.turns, base.turns, `semente ${seed}: mesmo número de turnos`);
    assert.ok(Math.abs(r.costUsd - base.costUsd) < 1e-9, `semente ${seed}: custo do agente igual ao sem falhas`);
    assert.equal(r.apiRetries, failures(), `semente ${seed}: cada falha virou uma repetição`);
    assert.ok(Math.abs(r.apiErrorCostUsd - lost()) < 1e-9, `semente ${seed}: gasto das falhas separado`);
  }
});

test("caos: 402 no meio da execução para na hora, sem repetir, e o gasto já feito fica registrado", async () => {
  let n = 0;
  const d: TurnDriver = {
    model: "falso",
    async turn() {
      n++;
      if (n === 3) return { message: msg("error", "402 Insufficient credits"), usage: usage(0.01) };
      return { message: { role: "assistant", content: [{ type: "toolCall", id: `c${n}`, name: "list_dir", arguments: {} }], stopReason: "toolUse" } as unknown as AssistantMessage, usage: usage(0.01) };
    },
  };
  await assert.rejects(runAgentLoop(d, { ...opts, maxTurns: 20 }, exec), (e: unknown) => {
    const p = (e as AgentLoopError).partial;
    return /402/.test((e as Error).message) && n === 3 && Math.abs(p.costUsd - 0.02) < 1e-9 && Math.abs(p.apiErrorCostUsd - 0.01) < 1e-9;
  });
});
