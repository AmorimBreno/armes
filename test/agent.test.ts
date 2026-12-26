import test from "node:test";
import assert from "node:assert/strict";
import { classifyByRules, cascade } from "../bench/commander/router-agente.js";
import { buildScenarios, assertNeedsExist } from "../src/agent/scenarios.js";
import { runScenario } from "../src/agent/session.js";
import { costOf } from "../src/agent/pricing.js";

const root = process.cwd();
const scs = buildScenarios(root);

test("fatos exigidos existem nas especificações", () => assertNeedsExist(root, scs));

test("cache com prefixo estável custa menos que sem cache", () => {
  const sc = scs.find((s) => s.name === "basic")!;
  const naive = runScenario(sc, { cache: false, stablePrefix: false, pin: false, lazy: false });
  const stable = runScenario(sc, { cache: true, stablePrefix: true, pin: false, lazy: false });
  assert.ok(stable.costUsd.sonnet < naive.costUsd.sonnet * 0.4);
  assert.ok(stable.use.cacheRead > 0 && naive.use.cacheRead === 0);
});

test("cache com bloco dinâmico no início é pior que prefixo estável", () => {
  const sc = scs.find((s) => s.name === "basic")!;
  const bad = runScenario(sc, { cache: true, stablePrefix: false, pin: false, lazy: false });
  const good = runScenario(sc, { cache: true, stablePrefix: true, pin: false, lazy: false });
  assert.ok(good.costUsd.sonnet < bad.costUsd.sonnet);
});

test("detector de repetição para a sessão presa e não a saudável", () => {
  const stop = { maxTurns: 99, maxUsd: 99, repeatWindow: 3 };
  const L = { cache: true, stablePrefix: true, pin: true, lazy: true, stop };
  assert.match(runScenario(scs.find((s) => s.name === "stuck")!, L).stopReason ?? "", /sem progresso/);
  assert.equal(runScenario(scs.find((s) => s.name === "basic")!, L).stopReason, undefined);
});

test("roteador por regras separa o óbvio", () => {
  assert.equal(classifyByRules("Renomeie a variável tmp para resultado").tier, "light");
  assert.equal(classifyByRules("Investigue a condição de corrida que corrompe o estado da fila em produção").tier, "heavy");
});

test("cascata escala quando o verificador reprova", async () => {
  const r = await cascade("light", async (t) => ({ ok: t === "medium", costUsd: 1 }));
  assert.deepEqual(r.attempts, ["light", "medium"]);
  assert.equal(r.costUsd, 2);
});

test("preço: leitura de cache do Sonnet 5.5 é 0,05x a entrada", () => {
  assert.equal(costOf({ input: 0, output: 0, cacheRead: 1e6, cacheWrite: 0 }, "sonnet"), 0.1);
});

test("espaço de trabalho: bloqueia saída por .., aceita arquivo '..x'", async () => {
  const { Workspace } = await import("../src/agent/tools.js");
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const ws = new Workspace(mkdtempSync(join(tmpdir(), "ws-")));
  assert.match(ws.exec("read_file", { path: "../x" }), /fora do espaço/);
  assert.match(ws.exec("write_file", { path: "..ok.txt", content: "a" }), /^ok/);
});
