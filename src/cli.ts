import { createInterface } from "node:readline/promises";
import { loadConfig, loadWorkflow, ROOT } from "./core/config.js";
import { Llm } from "./core/llm.js";
import { Session } from "./core/session.js";
import { Store } from "./core/store.js";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const auto = args.includes("--yes");
const task = args.filter((a) => !a.startsWith("--")).join(" ").trim();
if (!task) {
  console.error('Uso: npm run cli -- "descreva a tarefa" [--yes]   (--yes aprova o plano sozinho)');
  process.exit(2);
}

const cfg = loadConfig();
const session = new Session(cfg, loadWorkflow(cfg), new Llm(cfg), new Store(process.env.ARMES_DB ?? resolve(ROOT, ".armes/armes.db")));
const rl = createInterface({ input: process.stdin, output: process.stdout });
let done: () => void;
const finished = new Promise<void>((r) => (done = r));
const open = new Set<string>();

session.subscribe(async (e: any) => {
  if (e.type === "message" && e.role !== "user" && !e.streaming) console.log(`\n[${e.role}] ${e.text}`);
  if (e.type === "agent" && e.agent.id !== "commander" && ["done", "error"].includes(e.agent.status) && !open.has(e.agent.id + e.agent.status)) {
    open.add(e.agent.id + e.agent.status);
    const a = e.agent;
    console.log(`\n── ${a.name} · ${a.model} · ${a.usage.input}→${a.usage.output} tok · US$ ${a.usage.costUsd.toFixed(4)}\n${a.output ?? a.error}`);
  }
  if (e.type === "approval" && e.status === "pending") {
    if (auto) return session.decide({ kind: "approve" });
    const ans = (await rl.question("\nAprovar o plano? [s]im / [n]ão / texto para pedir ajustes: ")).trim();
    if (/^(s|sim|y|yes)?$/i.test(ans)) session.decide({ kind: "approve" });
    else if (/^(n|não|nao|no)$/i.test(ans)) session.decide({ kind: "reject" });
    else session.decide({ kind: "revise", feedback: ans });
  }
  if (e.type === "run" && ["done", "stopped", "interrupted", "rejected", "error"].includes(e.run.status)) {
    console.log(`\nStatus: ${e.run.status}${e.run.stopReason ? ` (${e.run.stopReason})` : ""} · ${e.run.iterations} chamadas · US$ ${e.run.totalUsd.toFixed(4)}`);
    done();
  }
});

session.startTask(task);
await finished;
rl.close();
process.exit(0);
