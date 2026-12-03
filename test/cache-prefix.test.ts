import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runLive, type LiveOptions, type Streamer } from "../src/agent/live.js";
import { Workspace } from "../src/agent/tools.js";

// Provedor falso: pede list_dir por N turnos e depois conclui; guarda cada pedido serializado.
function fake(turns: number) {
  const requests: { system: string; tools: string; messages: string[] }[] = [];
  let n = 0;
  const s: Streamer = {
    streamSimple(_m, ctx) {
      requests.push({ system: ctx.systemPrompt ?? "", tools: JSON.stringify(ctx.tools), messages: ctx.messages.map((m) => JSON.stringify(m)) });
      const done = n++ >= turns;
      const content = done ? [{ type: "text", text: "pronto" }] : [{ type: "toolCall", id: `c${n}`, name: "list_dir", arguments: { path: "." } }];
      const msg = { role: "assistant", content, stopReason: done ? "stop" : "toolUse", timestamp: n,
        usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } };
      return Object.assign((async function* () {})(), { result: async () => msg as never });
    },
  };
  return { s, requests };
}

const opts = (stablePrefix: boolean): LiveOptions => ({ system: "sistema", task: "x", maxTurns: 10, maxUsd: 1, repeatWindow: 3, truncateChars: 0, pruneKeep: 0, pruneAboveTokens: 0, stablePrefix });

async function run(stable: boolean) {
  const { s, requests } = fake(5);
  const ws = new Workspace(mkdtempSync(join(tmpdir(), "armes-cache-")));
  await runLive(s, {} as never, ws, opts(stable));
  return requests;
}

test("prefixo estável: cada pedido começa com os bytes do anterior (cache reaproveitável)", async () => {
  const reqs = await run(true);
  assert.ok(reqs.length >= 5);
  for (let i = 1; i < reqs.length; i++) {
    assert.equal(reqs[i].system, reqs[0].system);
    assert.equal(reqs[i].tools, reqs[0].tools);
    assert.deepEqual(reqs[i].messages.slice(0, reqs[i - 1].messages.length), reqs[i - 1].messages, `pedido ${i} não estende o ${i - 1}`);
  }
});

test("sem prefixo estável (baseline): o sistema muda a cada turno, então não há prefixo comum", async () => {
  const reqs = await run(false);
  assert.notEqual(reqs[1].system, reqs[0].system);
});
