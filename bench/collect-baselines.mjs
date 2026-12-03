#!/usr/bin/env node
// Coleta as linhas de base Claude (subagentes): uso real das transcrições + nota do verificador.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const dir = "/root/.claude/projects/-home-user/e4f9a099-fc76-5ef5-ae0f-974a4164acc5/subagents";
const price = JSON.parse(readFileSync(new URL("./lib/pricing.json", import.meta.url))).models;
// agentId -> execução. Duração = duration_ms informado pela ferramenta Agent ao concluir.
const runs = [
  ["basic", "opus", "a265d556eb3b5bb93", 52001], ["basic", "sonnet", "a34231f553894b747", 28579], ["basic", "haiku", "ab0ad1bd9d864a892", 59225],
  ["medium", "opus", "aeddd474bf0520614", 76502], ["medium", "sonnet", "a67da30a13a46ef2c", 49214], ["medium", "haiku", "a370a4c0a07bab6a3", 83275],
  ["hard", "opus", "accb702d06ed29cc8", 46738], ["hard", "sonnet", "a39a487debf023016", 24662], ["hard", "haiku", "ad0588acaa91f9f74", 62852],
];
const out = [];
for (const [task, model, id, ms] of runs) {
  const u = JSON.parse(execFileSync("node", ["bench/lib/transcript-usage.mjs", `${dir}/agent-${id}.jsonl`])); delete u.wallMs;
  const v = JSON.parse(execFileSync("node", ["bench/verify.mjs", task, `/tmp/arena/${task}-${model}`]));
  const p = price[model];
  const cost = (u.input * p.input + u.output * p.output + u.cacheWrite * p.cacheWrite + u.cacheRead * p.cacheRead) / 1e6;
  out.push({ task, model, runtime: "claude-code-subagent", measured: "real", durationMs: ms, ...u, costUsd: +cost.toFixed(4),
    score: v.score, passed: v.passed, total: v.total, features: `${v.featuresWorking}/${v.featuresTotal}`, failures: v.failures, loc: v.loc, sourceFiles: v.sourceFiles, visibleTestsPass: v.visibleTestsPass });
}

writeFileSync("bench/runs/baseline-claude.json", JSON.stringify(out, null, 2));
console.table(out.map((r) => ({ task: r.task, model: r.model, turns: r.turns, in: r.input, out: r.output, cR: r.cacheRead, cW: r.cacheWrite, tools: r.toolCalls, s: r.durationMs / 1000, usd: r.costUsd, score: r.score, feat: r.features, loc: r.loc })));
