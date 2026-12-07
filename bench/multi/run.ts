#!/usr/bin/env -S npx tsx
// T10: compara `single` (um agente) e `multi` (Commander divide, executores paralelos, junção) nas tarefas de bench/multi/tasks
// (e, com --tasks-dir, nas de bench/hard). Agentes Claude reais via CLI. Cada execução em pasta limpa; erro de API repete.
// uso: npx tsx bench/multi/run.ts --arms single-haiku,single-sonnet,multi --reps 1 [--tasks m1,m2] [--budget-usd 8] [--concurrency 2]
//        [--max-branches 4] [--context minimal|summary|full] [--orch sonnet|haiku|opus] [--exec haiku|sonnet] [--retries 0] [--repairs 1] [--tag base]
import fs from "node:fs"; import path from "node:path";
import { runMulti, type MultiDeps, type Plan, type Subtask } from "../../src/commander/multi.js";
import { freshWorkspace, hiddenResult, listFiles, nodeTest, runClaudeRetry, tmp } from "./lib.js";

const arg = (n: string, d: string) => { const i = process.argv.indexOf("--" + n); return i < 0 ? d : process.argv[i + 1]; };
const here = import.meta.dirname;
const tasksDir = path.resolve(here, arg("tasks-dir", "tasks"));
const arms = arg("arms", "single-haiku,multi").split(","), reps = +arg("reps", "1"), repFrom = +arg("rep-from", "0"), budget = +arg("budget-usd", "8"), conc = +arg("concurrency", "2");
const only = arg("tasks", "").split(",").filter(Boolean);
const maxBranches = +arg("max-branches", "4"), contextMode = arg("context", "minimal") as any, orch = arg("orch", "sonnet"), execModel = arg("exec", "haiku");
const retries = +arg("retries", "0"), repairs = +arg("repairs", "1"), tag = arg("tag", "base");
const out = path.join(here, "data", `runs-${tag}.jsonl`); fs.mkdirSync(path.dirname(out), { recursive: true });
const prev = fs.existsSync(out) ? fs.readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
const done = new Set(prev.map((r) => `${r.task}|${r.arm}|${r.rep}`));
let spent = prev.reduce((s, r) => s + (r.cost || 0), 0);

const SYS = "Você é um engenheiro de software experiente trabalhando de forma autônoma no diretório atual. Use as ferramentas para ler, escrever e testar código. Não faça perguntas: entregue a solução completa.";
const SYS_ORCH = "Você é o Commander, orquestrador de agentes de código. Responda SOMENTE com JSON válido, sem texto ao redor.";
const TASK_TAIL = "\n\n---\nTrabalhe neste diretório (já existe `src/` com um esqueleto e `test/visible.test.js`). Implemente a solução em `src/`, rode `node --test test/` para conferir e corrija até passar. Não edite `test/visible.test.js`. Ao terminar, responda só com uma frase.";

async function single(taskDir: string, task: string, model: string) {
  const cwd = freshWorkspace(taskDir, `s-${task}`);
  const r = await runClaudeRetry(model, cwd, fs.readFileSync(path.join(taskDir, "TASK.md"), "utf8") + TASK_TAIL, { system: SYS, budgetUsd: 4 });
  if (r.apiError) throw new Error("erro de API: execução fora da amostra");
  return { cwd, cost: r.costUsd, wallMs: r.ms, turns: r.turns, inTok: r.inTok, outTok: r.outTok, cacheRead: r.cacheRead, cacheWrite: r.cacheWrite, extra: {} as any };
}

function parsePlan(text: string): Plan {
  const m = text.match(/\{[\s\S]*\}/); if (!m) throw new Error("sem JSON na divisão");
  const j = JSON.parse(m[0]);
  if (!Array.isArray(j.subtasks) || !j.subtasks.length) throw new Error("sem subtarefas");
  return { contract: String(j.contract ?? ""), subtasks: j.subtasks.map((s: any, i: number) => ({ id: String(s.id ?? `s${i + 1}`), title: String(s.title ?? ""), files: (s.files ?? []).map(String), spec: String(s.spec ?? "") })) as Subtask[] };
}

async function multi(taskDir: string, task: string) {
  const spec = fs.readFileSync(path.join(taskDir, "TASK.md"), "utf8");
  const skeleton = freshWorkspace(taskDir, `m-${task}-base`);
  const skFiles = Object.keys(listFiles(skeleton));
  let apiFail = false;
  const call = async (...a: Parameters<typeof runClaudeRetry>) => { const r = await runClaudeRetry(...a); if (r.apiError) apiFail = true; return r; };
  const deps: MultiDeps = {
    async decompose(_t, { maxBranches: n }) {
      const r = await call(orch, skeleton, `${spec}\n\n---\nDivida esta tarefa em NO MÁXIMO ${n} subtarefas que possam ser feitas EM PARALELO por agentes que não se veem. Esqueleto atual: ${skFiles.join(", ")}.
Regras: cada arquivo de \`src/\` pertence a UMA subtarefa (campo files, caminhos relativos como "src/x.js"); o campo contract deve fixar as interfaces entre módulos (nomes exportados, assinaturas, formatos) para que cada agente trabalhe sem ver os outros; se a tarefa for pequena ou muito acoplada, use UMA subtarefa só.
JSON: {"contract":"...","subtasks":[{"id":"s1","title":"...","files":["src/a.js"],"spec":"o que implementar, com a interface exata"}]}`, { system: SYS_ORCH, tools: "", budgetUsd: 1 });
      if (r.apiError) throw new Error("API");
      return { plan: parsePlan(r.text), costUsd: r.costUsd, inTok: r.inTok, outTok: r.outTok, cacheRead: r.cacheRead, cacheWrite: r.cacheWrite };
    },
    async execute(sub, ctx) {
      const cwd = freshWorkspace(taskDir, `m-${task}-${sub.id}`);
      const s = Date.now();
      const prompt = `${ctx.context ? ctx.context + "\n\n" : ""}CONTRATO ENTRE MÓDULOS (obrigatório):\n${ctx.contract}\n\nSUA SUBTAREFA (${sub.id}): ${sub.title}\n${sub.spec}\n\nVocê só pode criar/editar estes arquivos: ${sub.files.join(", ")}. Outros agentes fazem o resto em paralelo; não os implemente nem os edite. Pode escrever testes próprios em /tmp ou em arquivos de teste temporários que você apagará. Não edite test/visible.test.js. Quando terminar, responda com uma frase.${ctx.handoff ? "\n\n" + ctx.handoff : ""}\n\nEspecificação completa da tarefa, para referência:\n${spec}`;
      const r = await call(execModel, cwd, prompt, { system: SYS, budgetUsd: 1.5 });
      const all = listFiles(cwd), files: Record<string, string> = {};
      for (const f of sub.files) if (f in all) files[f] = all[f];
      // arquivos criados fora do escopo contam como invasão (a junção os descarta)
      for (const f of Object.keys(all)) if (!skFiles.includes(f) && !(f in files)) files[f] = all[f];
      const ok = !r.apiError && sub.files.every((f) => f in all && all[f] !== listFiles(skeleton)[f]);
      return { files, summary: r.text.slice(0, 300), ok, costUsd: r.costUsd, inTok: r.inTok, outTok: r.outTok, cacheRead: r.cacheRead, cacheWrite: r.cacheWrite, startMs: s, endMs: s + r.ms };
    },
    async verify(files) {
      const cwd = freshWorkspace(taskDir, `m-${task}-join`); for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(cwd, f)), { recursive: true }); fs.writeFileSync(path.join(cwd, f), c); }
      const v = nodeTest(cwd, "test/visible.test.js"); lastJoin = cwd; return { ok: v.ok, feedback: v.tail };
    },
    async repair(files, feedback, plan) {
      const cwd = freshWorkspace(taskDir, `m-${task}-repair`); for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(cwd, f)), { recursive: true }); fs.writeFileSync(path.join(cwd, f), c); }
      const r = await call(orch, cwd, `${spec}\n\nOs módulos foram escritos por agentes diferentes em paralelo e a junção reprova nos testes visíveis. Corrija o que for preciso em \`src/\` até \`node --test test/\` passar. Contrato usado: ${plan.contract}\n\nSaída dos testes:\n${feedback.slice(-1500)}${TASK_TAIL}`, { system: SYS, budgetUsd: 2 });
      return { files: listFiles(cwd), ok: !r.apiError, costUsd: r.costUsd, inTok: r.inTok, outTok: r.outTok, cacheRead: r.cacheRead, cacheWrite: r.cacheWrite };
    },
  };
  let lastJoin = "";
  const o = await runMulti(spec, deps, { maxBranches, contextMode, executorTier: execModel === "haiku" ? "light" : "medium", orchestratorTier: orch === "haiku" ? "light" : "medium", maxRetriesPerBranch: retries, maxRepairs: repairs, onBranchFailure: "continue" });
  const cwd = freshWorkspace(taskDir, `m-${task}-final`); fs.rmSync(path.join(cwd, "src"), { recursive: true, force: true });
  for (const [f, c] of Object.entries(o.files)) { fs.mkdirSync(path.dirname(path.join(cwd, f)), { recursive: true }); fs.writeFileSync(path.join(cwd, f), c); }
  void lastJoin;
  if (apiFail) throw new Error("erro de API: execução fora da amostra");
  const m = o.metrics;
  return { cwd, cost: m.totalCostUsd, wallMs: m.wallMs, turns: 0, inTok: m.agents.reduce((s, a) => s + a.inTok, 0), outTok: m.agents.reduce((s, a) => s + a.outTok, 0), cacheRead: m.agents.reduce((s, a) => s + (a.cacheRead ?? 0), 0), cacheWrite: m.agents.reduce((s, a) => s + (a.cacheWrite ?? 0), 0), extra: { stop: o.stop, nSubtasks: m.nSubtasks, filesPerSubtask: m.filesPerSubtask, conflicts: m.conflicts, outOfScope: m.outOfScope, rework: m.reworkBranches, repairs: m.repairs, costByRole: m.costByRole, tokensByRole: m.tokensByRole, coordinationShare: m.coordinationShare, parallelFraction: m.parallelFraction, plan: o.plan } };
}

const jobs: { t: string; arm: string; rep: number }[] = [];
for (let rep = repFrom; rep < repFrom + reps; rep++) for (const t of fs.readdirSync(tasksDir).sort()) { if (only.length && !only.some((o) => t.startsWith(o))) continue; for (const arm of arms) if (!done.has(`${t}|${arm}|${rep}`)) jobs.push({ t, arm, rep }); }
// ordem embaralhada de forma determinística para não favorecer um braço pelo horário
jobs.sort((a, b) => ((a.t + a.arm + a.rep).split("").reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) - (b.t + b.arm + b.rep).split("").reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)));
console.log(`${jobs.length} execuções; gasto anterior US$ ${spent.toFixed(2)}; teto US$ ${budget}`);
let next = 0;
await Promise.all(Array.from({ length: conc }, async () => { while (next < jobs.length) {
  const { t, arm, rep } = jobs[next++];
  if (spent >= budget) { console.log("orçamento atingido, pulando", t, arm); continue; }
  const taskDir = path.join(tasksDir, t), meta = JSON.parse(fs.readFileSync(path.join(taskDir, "meta.json"), "utf8"));
  try {
    const r = arm === "multi" ? await multi(taskDir, t) : await single(taskDir, t, arm.replace("single-", ""));
    const h = hiddenResult(taskDir, r.cwd, meta.forbid);
    const rec = { task: t, arm, rep, tag, cost: r.cost, wallMs: r.wallMs, turns: r.turns, inTok: r.inTok, outTok: r.outTok, cacheRead: r.cacheRead, cacheWrite: r.cacheWrite, ...h, ...r.extra, at: new Date().toISOString() };
    spent += r.cost; fs.appendFileSync(out, JSON.stringify(rec) + "\n");
    console.log(`${t} ${arm}#${rep}: visível=${h.visiblePass} oculto=${h.hiddenPass} (${h.hiddenTestsPass}/${h.hiddenTestsPass + h.hiddenTestsFail}) US$${r.cost.toFixed(3)} ${(r.wallMs / 1000).toFixed(0)}s acumulado=US$${spent.toFixed(2)}`);
  } catch (e) { console.log("ERRO", t, arm, String(e).slice(0, 200)); }
} }));
console.log("fim; gasto total US$", spent.toFixed(2));
