#!/usr/bin/env node
// Coleta as linhas de base Claude (subagentes): uso real das transcrições + nota do verificador.
// Cada execução trabalha em /tmp/arena/<tarefa>-<modelo>-<n>; a pasta é lida do 1º prompt da transcrição.
// As 9 execuções da rodada 1 (n=1) têm pastas /tmp/arena/<tarefa>-<modelo> e duração informada pela ferramenta Agent.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
const dir = "/root/.claude/projects/-home-user/e4f9a099-fc76-5ef5-ae0f-974a4164acc5/subagents";
const price = JSON.parse(readFileSync(new URL("./lib/pricing.json", import.meta.url))).models;
const legacy = { // rodada 1: agentId -> duração (ms) reportada pelo Agent
  a265d556eb3b5bb93: 52001, a34231f553894b747: 28579, ab0ad1bd9d864a892: 59225, aeddd474bf0520614: 76502, a67da30a13a46ef2c: 49214,
  a370a4c0a07bab6a3: 83275, accb702d06ed29cc8: 46738, a39a487debf023016: 24662, ad0588acaa91f9f74: 62852,
};
const old = { a265d556eb3b5bb93: "basic-opus", a34231f553894b747: "basic-sonnet", ab0ad1bd9d864a892: "basic-haiku", aeddd474bf0520614: "medium-opus", a67da30a13a46ef2c: "medium-sonnet",
  a370a4c0a07bab6a3: "medium-haiku", accb702d06ed29cc8: "hard-opus", a39a487debf023016: "hard-sonnet", ad0588acaa91f9f74: "hard-haiku" };
const out = [], skipped = [];
for (const f of readdirSync(dir).filter((x) => x.endsWith(".jsonl"))) {
  const id = f.slice(6, -6);
  const txt = readFileSync(`${dir}/${f}`, "utf8");
  let key, n, folder;
  if (old[id]) { key = old[id]; n = 1; folder = `/tmp/arena/${key}`; }
  else {
    const m = txt.match(/Trabalhe SOMENTE na pasta \/tmp\/arena\/([a-z]+)-([a-z]+)-(\d+)/); if (!m) continue;
    key = `${m[1]}-${m[2]}`; n = +m[3]; folder = `/tmp/arena/${key}-${n}`;
  }
  const [task, model] = key.split("-");
  const u = JSON.parse(execFileSync("node", ["bench/lib/transcript-usage.mjs", `${dir}/${f}`]));
  const done = /"name":"SubagentHandback"/.test(txt) || (() => { const l = JSON.parse(txt.split("\n").filter(Boolean).at(-1)); return l.type === "assistant" && !(l.message?.content ?? []).some((c) => c.type === "tool_use"); })();
  if (!done) { skipped.push(`${task}-${model}-${n}`); continue; }
  const ms = legacy[id] ?? u.wallMs; delete u.wallMs; delete u.toolNames;
  const v = JSON.parse(execFileSync("node", ["bench/verify.mjs", task, folder]));
  const p = price[model];
  const cost = (u.input * p.input + u.output * p.output + u.cacheWrite * p.cacheWrite + u.cacheRead * p.cacheRead) / 1e6;
  out.push({ task, model, sample: n, runtime: "claude-code-subagent", measured: "real", durationMs: ms, ...u, costUsd: +cost.toFixed(4),
    score: v.score, passed: v.passed, total: v.total, features: `${v.featuresWorking}/${v.featuresTotal}`, failures: v.failures, loc: v.loc, sourceFiles: v.sourceFiles, visibleTestsPass: v.visibleTestsPass });
}
out.sort((a, b) => a.task.localeCompare(b.task) || a.model.localeCompare(b.model) || a.sample - b.sample);
writeFileSync("bench/runs/baseline-claude.json", JSON.stringify(out, null, 2));
console.table(out.map((r) => ({ t: r.task, m: r.model, n: r.sample, turns: r.turns, out: r.output, s: Math.round(r.durationMs / 1000), usd: r.costUsd, score: r.score, vis: r.visibleTestsPass })));
if (skipped.length) console.log("ainda em andamento/ignoradas:", skipped.join(", "));
