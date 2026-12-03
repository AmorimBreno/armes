// Roda UMA tarefa do benchmark com o agente do Armes e um modelo real via OpenRouter, e verifica o resultado.
// Uso: OPENROUTER_API_KEY=... npx tsx bench/run-live.ts <basic|medium|hard|rx|queue|orders|ambig> <modelo-openrouter> [--config baseline|armes] [--out arquivo.json]
// Sem chave: use --faux para testar o loop com o provedor falso (NÃO produz números de modelo).
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
// @ts-ignore módulo .mjs sem tipos
import { prepareRun } from "./prepare-run.mjs";
import { createModels, fauxAssistantMessage, fauxProvider, fauxToolCall } from "@earendil-works/pi-ai";
import { openrouterProvider } from "@earendil-works/pi-ai/providers/openrouter";
import { runLive, type LiveOptions } from "../src/agent/live.js";
import { Workspace } from "../src/agent/tools.js";
import { AUTONOMOUS_POLICY } from "../src/agent/permissions.js";

const [task, modelId, ...rest] = process.argv.slice(2);
if (!task || !modelId) { console.error("uso: run-live.ts <basic|medium|hard|rx|queue|orders|ambig> <modelo> [--config baseline|armes] [--faux] [--out f.json]"); process.exit(64); }
const flag = (n: string) => rest.includes(n);
const val = (n: string) => rest[rest.indexOf(n) + 1];
const config = val("--config") ?? "armes";
const dir = `${tmpdir().split("\\").join("/")}/armes-live/${task}-${modelId.replace(/\W+/g, "_")}-${config}-${Date.now()}`;
prepareRun(task, dir);

const base: LiveOptions = {
  system: "Você é um agente de programação. Use as ferramentas para implementar a tarefa descrita em TASK.md dentro do diretório atual (Node 22, sem dependências). Rode os testes visíveis e confira seu trabalho. Ao terminar, responda sem chamar ferramentas.",
  task: "leia TASK.md e faça tudo o que ele pede, seguindo as regras dele (se pedir uma pergunta em vez de código, crie o arquivo indicado)",
  maxTurns: 40, maxUsd: 0.2, repeatWindow: 3, truncateChars: 0, pruneKeep: 0, pruneAboveTokens: 0, stablePrefix: false,
};
const opts: LiveOptions = config === "armes" ? { ...base, stablePrefix: true, truncateChars: 3000, pruneKeep: 4, pruneAboveTokens: 30000 } : base;

const models = createModels();
let model;
if (flag("--faux")) {
  const f = fauxProvider({ provider: "faux", models: [{ id: "faux/x", name: "x", reasoning: false, cost: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 } }] });
  f.setResponses([fauxAssistantMessage(fauxToolCall("write_file", { path: "hello.txt", content: "oi" })), fauxAssistantMessage("pronto")]);
  models.setProvider(f.provider);
  model = f.getModel("faux/x");
} else {
  if (!process.env.OPENROUTER_API_KEY) { console.error("OPENROUTER_API_KEY não definida"); process.exit(2); }
  models.setProvider(openrouterProvider());
  model = models.getModel("openrouter", modelId);
}
if (!model) { console.error(`modelo ${modelId} não encontrado`); process.exit(2); }
const result = await runLive(models as never, model, new Workspace(dir, { policy: AUTONOMOUS_POLICY }), opts);
const v = JSON.parse(spawnSync("node", ["bench/verify.mjs", task, dir], { encoding: "utf8" }).stdout || "{}");
const out = { task, model: modelId, config, runtime: flag("--faux") ? "faux (sem valor científico)" : "armes+pi-ai", measured: flag("--faux") ? "não" : "real", ...result, score: v.score, features: `${v.featuresWorking}/${v.featuresTotal}`, failures: v.failures, loc: v.loc };
console.log(JSON.stringify(out, null, 2));
const file = val("--out") ?? `bench/runs/live-${task}-${modelId.replace(/\W+/g, "_")}-${config}.json`;
writeFileSync(file, JSON.stringify(out, null, 2));
void readFileSync;
