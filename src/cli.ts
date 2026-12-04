import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { AuditLog } from "./agent/permissions.js";
import { loadConfig, loadWorkflow, ROOT } from "./core/config.js";
import { Llm } from "./core/llm.js";
import { Session } from "./core/session.js";
import { Store } from "./core/store.js";
import { PERMISSION_MODES, type PermissionMode } from "./core/types.js";

const USAGE = `Uso: npm run cli -- "descreva a tarefa" [--yes] [--workflow arquivo.yaml] [--project pasta] [--mode default|acceptEdits|plan|autonomous]
  --yes        aprova o plano e os pedidos de permissão sozinho
  --workflow   workflow no lugar do da config (ex.: workflows/plan-and-build.yaml, com ferramentas)
  --project    pasta onde os agentes com ferramentas trabalham (padrão: ARMES_PROJECT, config ou .armes/projeto)
  --mode       modo de permissão das ferramentas (padrão: default, gravar arquivo pede aprovação)`;

// argumentos: --yes é bandeira; --workflow, --project e --mode levam valor; o resto é a tarefa
const argv = process.argv.slice(2);
const flags: Record<string, string | true> = {};
const words: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--yes") flags.yes = true;
  else if (a === "--workflow" || a === "--project" || a === "--mode") flags[a.slice(2)] = argv[++i] ?? "";
  else if (a.startsWith("--")) {
    const [k, v] = a.slice(2).split("=");
    flags[k] = v ?? true;
  } else words.push(a);
}
const auto = flags.yes === true;
const task = words.join(" ").trim();
const mode = typeof flags.mode === "string" ? (flags.mode as PermissionMode) : undefined;
if (!task || (mode && !PERMISSION_MODES.includes(mode))) {
  console.error(USAGE);
  process.exit(2);
}

const cfg = loadConfig();
if (typeof flags.workflow === "string") cfg.workflow = flags.workflow;
const dbPath = process.env.ARMES_DB ?? resolve(ROOT, ".armes/armes.db");
const session = new Session(cfg, loadWorkflow(cfg), new Llm(cfg), new Store(dbPath), {
  audit: new AuditLog(dbPath),
  ...(typeof flags.project === "string" ? { project: resolve(flags.project) } : {}),
  ...(mode ? { permissionMode: mode } : {}),
});
const rl = createInterface({ input: process.stdin, output: process.stdout });
let done: () => void;
const finished = new Promise<void>((r) => (done = r));
const open = new Set<string>();
// perguntas ao humano uma de cada vez (plano e permissões não podem disputar o terminal)
let asking: Promise<unknown> = Promise.resolve();
const ask = (q: string) => (asking = asking.then(() => rl.question(q))) as Promise<string>;

if (session.mode === "demo") console.log("[sistema] Modo demonstração: respostas simuladas, ferramentas reais na pasta do projeto.");
console.log(`[sistema] workflow ${cfg.workflow} · projeto ${session.projectDir} · permissões ${session.permissionMode}`);

session.subscribe(async (e: any) => {
  if (e.type === "message" && e.role !== "user" && !e.streaming) console.log(`\n[${e.role}] ${e.text}`);
  if (e.type === "agent" && e.agent.id !== "commander" && ["done", "error"].includes(e.agent.status) && !open.has(e.agent.id + e.agent.status)) {
    open.add(e.agent.id + e.agent.status);
    const a = e.agent;
    const cache = a.usage.cacheRead || a.usage.cacheWrite ? ` (cache: ${a.usage.cacheRead ?? 0} lidos, ${a.usage.cacheWrite ?? 0} gravados)` : "";
    console.log(`\n── ${a.name} · ${a.model} · ${a.usage.input}→${a.usage.output} tok${cache}${a.turns ? ` · ${a.turns} turnos` : ""} · US$ ${a.usage.costUsd.toFixed(4)}\n${a.output ?? a.error}`);
  }
  if (e.type === "tool" && e.status !== "running") {
    console.log(`[ferramenta] ${e.name} ${e.path ?? e.args?.command ?? ""} → ${e.status}${e.ms !== undefined ? ` (${e.ms} ms)` : ""}`);
  }
  if (e.type === "permission") {
    if (e.status !== "pending") return console.log(`[permissão] ${e.tool} → ${e.status}${e.decidedBy ? ` (${e.decidedBy})` : ""}`);
    const what = e.tool === "bash" ? e.args.command : e.args.path;
    if (auto) {
      console.log(`[permissão] ${e.tool} ${what}: ${e.reason} → aprovado por --yes`);
      return session.answerPermission(e.id, true);
    }
    const ans = (await ask(`\n[permissão] ${e.tool} ${what} (${e.reason}). Permitir? [s]im / [n]ão / [t]odas desta sessão: `)).trim();
    session.answerPermission(e.id, /^(s|sim|y|yes|t|todas)?$/i.test(ans), /^(t|todas)$/i.test(ans) ? "session" : undefined);
  }
  if (e.type === "approval" && e.status === "pending") {
    if (auto) return session.decide({ kind: "approve" });
    const ans = (await ask("\nAprovar o plano? [s]im / [n]ão / texto para pedir ajustes: ")).trim();
    if (/^(s|sim|y|yes)?$/i.test(ans)) session.decide({ kind: "approve" });
    else if (/^(n|não|nao|no)$/i.test(ans)) session.decide({ kind: "reject" });
    else session.decide({ kind: "revise", feedback: ans });
  }
  if (e.type === "run" && ["done", "stopped", "interrupted", "rejected", "error"].includes(e.run.status)) {
    console.log(`\nStatus: ${e.run.status}${e.run.stopReason ? ` (${e.run.stopReason})` : ""} · ${e.run.iterations} chamadas · US$ ${e.run.totalUsd.toFixed(4)}`);
    done();
  }
});

process.on("SIGINT", () => {
  console.log("\n[sistema] Parando...");
  session.stop();
});

session.startTask(task);
await finished;
rl.close();
process.exit(0);
