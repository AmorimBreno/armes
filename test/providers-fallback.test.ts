import assert from "node:assert/strict";
import { test } from "node:test";
import { backoffMs, ProviderChain, ProviderChainError, type ChainEntry } from "../src/providers/chain.js";
import {
  ProviderAbortError,
  ProviderError,
  type GenerateRequest,
  type GenerateResult,
  type Provider,
  type ProviderErrorKind,
} from "../src/providers/types.js";

type Step = { ok: string } | { err: ProviderErrorKind; status?: number; costUsd?: number } | { abort: true } | { partialThenErr: ProviderErrorKind };

/** Provedor falso com roteiro de respostas por chamada. */
class Scripted implements Provider {
  readonly type = "openrouter" as const;
  calls: GenerateRequest[] = [];
  constructor(readonly name: string, private steps: Step[]) {}
  async generate(req: GenerateRequest): Promise<GenerateResult> {
    this.calls.push(req);
    const s = this.steps.shift() ?? { err: "unknown" as const };
    if ("ok" in s) {
      req.onDelta?.(s.ok);
      return { text: s.ok, model: req.model, usage: { input: 10, output: 2, cacheRead: 0, cacheWrite: 0, costUsd: 0.001, costSource: "provider" } };
    }
    if ("abort" in s) throw new ProviderAbortError("parcial");
    if ("partialThenErr" in s) {
      req.onDelta?.("meio texto");
      throw new ProviderError(s.partialThenErr, `${this.name} caiu`, { provider: this.name });
    }
    throw new ProviderError(s.err, `${this.name} falhou (${s.err})`, {
      provider: this.name,
      status: s.status,
      usage: s.costUsd ? { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, costUsd: s.costUsd, costSource: "provider" } : undefined,
    });
  }
}

const entry = (p: Provider, model = `${p.name}-m`): ChainEntry => ({ provider: p, resolve: (tier) => ({ model, tier, via: "tier" }) });
const RETRY = { attempts: 3, baseMs: 100, maxMs: 1000 };
function chainOf(...ps: Provider[]) {
  const waits: number[] = [];
  const chain = new ProviderChain(ps.map((p) => entry(p)), RETRY, async (ms) => void waits.push(ms));
  return { chain, waits };
}
const req = { tier: "light" as const, system: "s", prompt: "p" };

test("cadeia: erro transitório repete no mesmo provedor com espera crescente e depois acerta", async () => {
  const a = new Scripted("a", [{ err: "transient", status: 503 }, { err: "rate_limit", status: 429 }, { ok: "certo" }]);
  const { chain, waits } = chainOf(a);
  const r = await chain.generate(req);
  assert.equal(r.text, "certo");
  assert.equal(r.provider, "a");
  assert.equal(a.calls.length, 3);
  assert.equal(waits.length, 2);
  assert.ok(waits[0] >= 100 && waits[0] <= 120 && waits[1] >= 200 && waits[1] <= 240, `esperas ${waits}`);
  assert.deepEqual(r.attempts.map((x) => [x.attempt, x.ok]), [[1, false], [2, false], [3, true]]);
});

test("cadeia: limite persistente no principal -> fallback para o próximo perfil", async () => {
  const a = new Scripted("openrouter", [{ err: "rate_limit" }, { err: "rate_limit" }, { err: "rate_limit" }]);
  const b = new Scripted("claude-cli", [{ ok: "do fallback" }]);
  const { chain } = chainOf(a, b);
  const r = await chain.generate(req);
  assert.equal(r.provider, "claude-cli");
  assert.equal(r.model, "claude-cli-m");
  assert.equal(a.calls.length, 3);
  assert.equal(b.calls.length, 1);
});

test("cadeia: chave ausente e modelo indisponível passam adiante sem repetir", async () => {
  const a = new Scripted("anthropic", [{ err: "auth" }]);
  const b = new Scripted("ollama", [{ err: "unavailable", status: 404 }]);
  const c = new Scripted("claude-cli", [{ ok: "c" }]);
  const { chain, waits } = chainOf(a, b, c);
  const r = await chain.generate(req);
  assert.equal(r.provider, "claude-cli");
  assert.deepEqual([a.calls.length, b.calls.length, waits.length], [1, 1, 0]);
});

test("cadeia: pedido inválido, recusa e orçamento não passam adiante (o próximo recusaria igual)", async () => {
  for (const kind of ["bad_request", "refusal", "budget"] as const) {
    const a = new Scripted("a", [{ err: kind, costUsd: kind === "budget" ? 0.002 : undefined }]);
    const b = new Scripted("b", [{ ok: "nunca" }]);
    const { chain } = chainOf(a, b);
    await assert.rejects(chain.generate(req), (e: unknown) => {
      assert.ok(e instanceof ProviderChainError);
      assert.equal(e.last?.kind, kind);
      if (kind === "budget") assert.equal(e.failedCostUsd, 0.002); // custo gasto antes do erro fica registrado
      return true;
    });
    assert.equal(b.calls.length, 0);
  }
});

test("cadeia: todos falham -> mensagem em português lista cada provedor", async () => {
  const a = new Scripted("openrouter", [{ err: "auth" }]);
  const b = new Scripted("claude-cli", [{ err: "transient" }, { err: "transient" }, { err: "transient" }]);
  const { chain } = chainOf(a, b);
  await assert.rejects(chain.generate(req), (e: unknown) => {
    assert.ok(e instanceof ProviderChainError);
    assert.match(e.message, /Todos os provedores falharam: openrouter: sem chave.*claude-cli \(tentativa 3\): erro transitório/);
    assert.equal(e.attempts.length, 4);
    return true;
  });
});

test("cadeia: interrupção não repete nem passa adiante; texto parcial não é repetido", async () => {
  const a = new Scripted("a", [{ abort: true }]);
  const b = new Scripted("b", [{ ok: "x" }]);
  await assert.rejects(chainOf(a, b).chain.generate(req), (e: unknown) => e instanceof ProviderAbortError && e.partialText === "parcial");
  assert.equal(b.calls.length, 0);

  const c = new Scripted("c", [{ partialThenErr: "transient" }, { ok: "não deveria" }]);
  const d = new Scripted("d", [{ ok: "nem este" }]);
  const seen: string[] = [];
  await assert.rejects(chainOf(c, d).chain.generate({ ...req, onDelta: (t) => seen.push(t) }), /no meio da resposta/);
  assert.deepEqual(seen, ["meio texto"]);
  assert.equal(c.calls.length + d.calls.length, 1);
});

test("cadeia: custo de tentativa que falhou é somado ao custo final; perfil sem modelo para o papel é pulado", async () => {
  const a = new Scripted("a", [{ err: "transient", costUsd: 0.01 }, { ok: "ok" }]);
  const skip: ChainEntry = { provider: new Scripted("sem-modelo", []), resolve: () => undefined };
  const chain = new ProviderChain([skip, entry(a)], RETRY, async () => {});
  const r = await chain.generate(req);
  assert.ok(Math.abs(r.usage.costUsd - 0.011) < 1e-12);
  assert.equal(r.failedCostUsd, 0.01);
  assert.equal(r.attempts[0].provider, "sem-modelo");
  assert.equal(chain.preview("light")?.provider, "a");
});

test("backoff: exponencial com teto e respeita retry-after", () => {
  const cfg = { attempts: 5, baseMs: 1000, maxMs: 5000 };
  const zero = () => 0;
  assert.deepEqual([1, 2, 3, 4].map((n) => backoffMs(n, cfg, undefined, zero)), [1000, 2000, 4000, 5000]);
  assert.equal(backoffMs(1, cfg, 3000, zero), 3000);
  assert.equal(backoffMs(1, cfg, 60_000, zero), 5000);
});
