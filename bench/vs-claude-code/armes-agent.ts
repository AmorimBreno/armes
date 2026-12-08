// Adaptador do Armes para o runner de comparação: roda o agente (runLive) num diretório, falando com Claude pela CLI.
// uso: tsx armes-agent.ts --cwd DIR --model haiku|sonnet|opus --prompt-file F [--max-usd 4] [--max-turns 80] [--mode single|multi] [--variant NOME]
// Imprime uma linha JSON com custo, tokens, turnos, motivo de parada.
import { readFileSync } from "node:fs";
import { runLive, type LiveOptions } from "../../src/agent/live.js";
import { Workspace } from "../../src/agent/tools.js";
import { AUTONOMOUS_POLICY } from "../../src/agent/permissions.js";
import { claudeCliStreamer } from "../../src/agent/claude-cli.js";
import { createModels } from "@earendil-works/pi-ai";
import { openrouterProvider } from "@earendil-works/pi-ai/providers/openrouter";
import { armesOptions, DEFAULT_VARIANT } from "./armes-config.js";

const a = process.argv.slice(2);
const val = (n: string, d?: string) => { const i = a.indexOf("--" + n); return i < 0 ? d : a[i + 1]; };
const cwd = val("cwd")!, modelId = val("model", "haiku")!, prompt = readFileSync(val("prompt-file")!, "utf8");
const variant = val("variant", DEFAULT_VARIANT)!;
const TDIR = process.env.TRANSCRIPT_DIR; let lastCtx: { messages: unknown[] } | null = null;
const opts: LiveOptions = { ...armesOptions(variant), task: prompt, maxUsd: +(val("max-usd", "4")!), maxTurns: +(val("max-turns", "80")!) };
// --provider openrouter: tool use NATIVO via OpenRouter (pi-ai); padrão claude-cli: protocolo de ferramentas em texto (nuvem).
const OR_IDS: Record<string, string> = { haiku: "anthropic/claude-haiku-5.5", sonnet: "anthropic/claude-sonnet-5.5", opus: "anthropic/claude-opus-5.5" };
let streamer: never, model: never;
if (val("provider", "claude-cli") === "openrouter") {
  if (!process.env.OPENROUTER_API_KEY) { console.log(JSON.stringify({ ok: false, error: "OPENROUTER_API_KEY ausente" })); process.exit(0); }
  const models = createModels(); models.setProvider(openrouterProvider());
  streamer = models as never; model = models.getModel("openrouter", OR_IDS[modelId] ?? modelId) as never;
  if (!model) { console.log(JSON.stringify({ ok: false, error: "modelo não encontrado: " + modelId })); process.exit(0); }
} else {
  streamer = claudeCliStreamer() as never;
  model = { id: modelId, provider: "claude-cli", api: "claude-cli", name: modelId, reasoning: false } as never;
}
if (TDIR) { const inner = streamer as unknown as { streamSimple: (...x: unknown[]) => unknown }; streamer = { streamSimple: (m: unknown, c: { messages: unknown[] }, o: unknown) => { lastCtx = c; return inner.streamSimple(m, c, o); } } as never; }
try {
  const r = await runLive(streamer, model, new Workspace(cwd, {
    // até a v16 o ambiente era outro (bash de 25 s e edit_file antigo): mantido para as variantes continuarem comparáveis
    policy: opts.parity ? AUTONOMOUS_POLICY : { ...AUTONOMOUS_POLICY, bash: { ...AUTONOMOUS_POLICY.bash, timeoutMs: 25_000 } },
    legacyEdit: !opts.parity,
  }), opts);
  if (TDIR && lastCtx) { const { mkdirSync, writeFileSync } = await import("node:fs"); mkdirSync(TDIR, { recursive: true }); writeFileSync(`${TDIR}/${cwd.split(/[\\/]/).pop()}.json`, JSON.stringify(lastCtx.messages, null, 1)); }
  console.log(JSON.stringify({ ok: true, ...r }));
} catch (e) {
  const p = (e as { partial?: { costUsd: number; apiErrorCostUsd: number } }).partial;
  console.log(JSON.stringify({ ok: false, error: (e as Error).message, costUsd: p ? p.costUsd + p.apiErrorCostUsd : 0 }));
}
