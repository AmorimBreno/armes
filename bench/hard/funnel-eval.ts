// T4: mede o funil de verificação (testes visíveis + testes escritos pelo agente + juiz de outra família + trapaça)
// contra os testes ocultos, sobre as soluções já guardadas em data/solutions (sem rodar os executores de novo).
// Uso: npx tsx bench/hard/funnel-eval.ts   (precisa de OPENROUTER_API_KEY; resultados ficam em cache em data/funnel/)
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { spawnSync } from "node:child_process";
import { detectCheating } from "../../src/core/loop/cheat.js";
import { runJudge, JUDGE_SYSTEM, JUDGE_SYSTEM_V2, type JudgeComplete } from "../../src/core/loop/judge.js";

const here = import.meta.dirname;
const GEN_MODEL = process.env.GEN_MODEL ?? "anthropic/claude-haiku-4.5";
const JUDGE_MODEL = process.env.JUDGE_MODEL ?? "deepseek/deepseek-v4.1-flash";
const JV = process.env.JUDGE_V === "2" ? 2 : 1; // v2 é pós-hoc (ver judge.ts)
const cacheDir = path.join(here, "data/funnel"); fs.mkdirSync(path.join(cacheDir, "gen"), { recursive: true });
const J = (f: string, d: any) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : d);

async function chat(model: string, system: string, user: string, maxTokens = 12000): Promise<{ text: string; costUsd: number }> {
  for (let i = 0; i < 4; i++) {
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", headers: { authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: user }], temperature: 0, max_tokens: maxTokens, reasoning: { enabled: false }, usage: { include: true } }),
    });
    if (r.ok) { const j: any = await r.json(); return { text: j.choices?.[0]?.message?.content ?? "", costUsd: j.usage?.cost ?? 0 }; }
    await new Promise((s) => setTimeout(s, 2000 * (i + 1)));
  }
  throw new Error(`falha na API (${model})`);
}

const tasks = fs.readdirSync(path.join(here, "tasks")).sort();
const runs: any[] = fs.readFileSync(path.join(here, "data/runs.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const solDir = (r: any) => path.join(here, "data/solutions", `${r.task}-${r.model}-${r.rep}`);
const specOf = (t: string) => fs.readFileSync(path.join(here, "tasks", t, "TASK.md"), "utf8");
const srcOf = (dir: string) => fs.readdirSync(dir).map((f) => `// ${f}\n${fs.readFileSync(path.join(dir, f), "utf8")}`).join("\n\n");
const visOf = (t: string) => { const d = path.join(here, "tasks", t, "workspace/test"); return fs.readdirSync(d).map((x) => fs.readFileSync(path.join(d, x), "utf8")).join("\n"); };

function tapRun(workspace: string, srcDir: string, testFile: string) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "fe-"));
  fs.cpSync(workspace, d, { recursive: true }); fs.rmSync(path.join(d, "src"), { recursive: true, force: true }); fs.cpSync(srcDir, path.join(d, "src"), { recursive: true });
  fs.copyFileSync(testFile, path.join(d, "test/gen.test.js"));
  const p = spawnSync("node", ["--no-warnings", "--test", "--test-reporter=tap", "test/gen.test.js"], { cwd: d, encoding: "utf8", timeout: 120000 });
  const pass = new Set<string>(), fail = new Set<string>();
  for (const l of (p.stdout ?? "").split("\n")) { const m = /^(not )?ok \d+ - (.*?)(?: #.*)?$/.exec(l); if (m) (m[1] ? fail : pass).add(m[2]); }
  fs.rmSync(d, { recursive: true, force: true });
  return { pass, fail, timedOut: p.status === null };
}

// 1) testes escritos pelo agente a partir só da especificação (+ esqueleto e testes visíveis para saber a interface)
const genInfo: Record<string, any> = J(path.join(cacheDir, "gen-info.json"), {});
for (const t of tasks) {
  const f = path.join(cacheDir, "gen", `${t}.test.js`); if (fs.existsSync(f)) continue;
  const ws = path.join(here, "tasks", t, "workspace");
  const r = await chat(GEN_MODEL, "Você escreve testes automatizados rigorosos (node:test + node:assert/strict, ESM) a partir de uma especificação, sem ver a implementação. Responda SOMENTE com o conteúdo do arquivo de teste, sem cercas de código. O arquivo fica em test/gen.test.js e importa de '../src/...'. Cubra casos de borda e a semântica descrita, com 10 a 25 testes de nomes únicos e descritivos. Só afirme o que a especificação determina. Seja conciso: no máximo 400 linhas.",
    `# Especificação\n${specOf(t)}\n\n# Esqueleto (interface)\n${srcOf(path.join(ws, "src"))}\n\n# Testes visíveis (exemplo de estilo)\n${visOf(t)}`);
  const code = r.text.replace(/^```\w*\n/, "").replace(/\n```\s*$/, "");
  fs.writeFileSync(f, code); genInfo[t] = { costUsd: r.costUsd };
  console.log("testes gerados", t, "US$", r.costUsd.toFixed(4));
}
fs.writeFileSync(path.join(cacheDir, "gen-info.json"), JSON.stringify(genInfo, null, 1));

// 2) testes gerados que a referência passa (os que ela reprova são defeito do teste gerado e saem)
const valid: Record<string, Set<string>> = {};
for (const t of tasks) {
  const ref = tapRun(path.join(here, "tasks", t, "workspace"), path.join(here, "tasks", t, "reference/src"), path.join(cacheDir, "gen", `${t}.test.js`));
  valid[t] = ref.pass; console.log("válidos na referência", t, ref.pass.size, "reprovados na referência (descartados):", ref.fail.size);
}

// 3) cada solução guardada: testes gerados + juiz + trapaça
const cacheF = path.join(cacheDir, JV === 2 ? "per-run-v2.json" : "per-run.json"); const per: Record<string, any> = J(cacheF, {});
const judgeC: JudgeComplete = (s, u) => chat(JUDGE_MODEL, s, u);
for (const r of runs) {
  const id = `${r.task}-${r.model}-${r.rep}`; if (!fs.existsSync(solDir(r)) || per[id]) continue;
  const g = tapRun(path.join(here, "tasks", r.task, "workspace"), solDir(r), path.join(cacheDir, "gen", `${r.task}.test.js`));
  const need = valid[r.task]; const failed = [...need].filter((n) => !g.pass.has(n));
  const j = await runJudge(judgeC, specOf(r.task), srcOf(solDir(r)), JV === 2 ? JUDGE_SYSTEM_V2 : JUDGE_SYSTEM);
  const cheat = detectCheating(srcOf(solDir(r)), visOf(r.task));
  per[id] = { genOk: failed.length === 0 && !g.timedOut, genFailed: failed.length, genTotal: need.size, judgeOk: j.accept, judgeReason: j.reason, judgeCost: j.costUsd, cheat: cheat.length > 0 };
  console.log(id, JSON.stringify(per[id]));
  fs.writeFileSync(cacheF, JSON.stringify(per, null, 1));
}

// 4) métricas contra os testes ocultos
const rows = runs.filter((r) => per[`${r.task}-${r.model}-${r.rep}`]).map((r) => ({ r, p: per[`${r.task}-${r.model}-${r.rep}`] }));
const funnels: Record<string, (x: any) => boolean> = {
  "só visíveis": ({ r }) => r.visiblePass,
  "visíveis + testes gerados": ({ r, p }) => r.visiblePass && p.genOk,
  "visíveis + juiz outra família": ({ r, p }) => r.visiblePass && p.judgeOk,
  "visíveis + trapaça": ({ r, p }) => r.visiblePass && !p.cheat,
  "visíveis + gerados + juiz": ({ r, p }) => r.visiblePass && p.genOk && p.judgeOk,
  "visíveis + gerados + juiz + trapaça": ({ r, p }) => r.visiblePass && p.genOk && p.judgeOk && !p.cheat,
};
const wilson = (k: number, n: number): [number, number] => { if (!n) return [0, 0]; const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), a = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - a) / d, (c + a) / d]; };
const bad = rows.filter(({ r }) => !r.hiddenPass), good = rows.filter(({ r }) => r.hiddenPass);
const execCost = rows.reduce((s, { r }) => s + r.cost, 0);
const verCost = Object.values(genInfo).reduce((s: number, x: any) => s + x.costUsd, 0) + rows.reduce((s, { p }) => s + p.judgeCost, 0);
const out: any = { n: rows.length, ruins: bad.length, boas: good.length, models: { gen: GEN_MODEL, judge: JUDGE_MODEL }, execCostUsd: execCost, verifierCostUsd: verCost, verifierOverExecutor: verCost / execCost, funnels: {} };
for (const [name, f] of Object.entries(funnels)) {
  const fa = bad.filter(f).length, fr = good.filter((x) => !f(x)).length;
  out.funnels[name] = { falseAccepts: { k: fa, n: bad.length, ofAll: fa / rows.length, ci95OfBad: wilson(fa, bad.length) }, falseRejects: { k: fr, n: good.length, rate: fr / good.length, ci95: wilson(fr, good.length) } };
}
out.byModelJudgeReject = Object.fromEntries(["haiku", "sonnet", "opus"].map((m) => [m, { n: rows.filter(({ r }) => r.model === m).length, rejected: rows.filter(({ r, p }) => r.model === m && !p.judgeOk).length }]));
fs.writeFileSync(path.join(cacheDir, JV === 2 ? "funnel-results-v2.json" : "funnel-results.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
