// Adaptador do Armes para o runner de comparação: roda o agente (runLive) num diretório, falando com Claude pela CLI.
// uso: tsx armes-agent.ts --cwd DIR --model haiku|sonnet|opus --prompt-file F [--max-usd 4] [--max-turns 80] [--mode single|multi] [--variant NOME]
// Imprime uma linha JSON com custo, tokens, turnos, motivo de parada.
import { readFileSync } from "node:fs";
import { runLive, type LiveOptions } from "../../src/agent/live.js";
import { Workspace } from "../../src/agent/tools.js";
import { AUTONOMOUS_POLICY } from "../../src/agent/permissions.js";
import { claudeCliStreamer } from "../../src/agent/claude-cli.js";
import { armesOptions } from "./armes-config.js";

const a = process.argv.slice(2);
const val = (n: string, d?: string) => { const i = a.indexOf("--" + n); return i < 0 ? d : a[i + 1]; };
const cwd = val("cwd")!, modelId = val("model", "haiku")!, prompt = readFileSync(val("prompt-file")!, "utf8");
const variant = val("variant", "v0")!;
const opts: LiveOptions = { ...armesOptions(variant), task: prompt, maxUsd: +(val("max-usd", "4")!), maxTurns: +(val("max-turns", "80")!) };
const streamer = claudeCliStreamer();
const model = { id: modelId, provider: "claude-cli", api: "claude-cli", name: modelId, reasoning: false } as never;
try {
  const r = await runLive(streamer, model, new Workspace(cwd, { policy: AUTONOMOUS_POLICY }), opts);
  console.log(JSON.stringify({ ok: true, ...r }));
} catch (e) {
  console.log(JSON.stringify({ ok: false, error: (e as Error).message }));
}
