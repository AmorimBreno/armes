#!/usr/bin/env node
// Soma o uso real (tokens de entrada, saída, cache) de uma transcrição JSONL de subagente.
// Uso: node bench/lib/transcript-usage.mjs <transcricao.jsonl>
import { readFileSync } from "node:fs";
const lines = readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean);
const byMsg = new Map();
let toolCalls = 0, first = null, last = null;
const toolNames = {};
for (const l of lines) {
  let d; try { d = JSON.parse(l); } catch { continue; }
  if (d.timestamp) { const t = Date.parse(d.timestamp); first ??= t; last = t; }
  const m = d.message;
  if (d.type !== "assistant" || !m?.usage) continue;
  const key = m.id ?? d.uuid;
  byMsg.set(key, m.usage); // mensagens repetidas (streaming) sobrescrevem: vale a última
  for (const c of m.content ?? []) if (c.type === "tool_use") { toolNames[c.name] = (toolNames[c.name] ?? 0) + 1; }
}
const s = { turns: byMsg.size, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
for (const u of byMsg.values()) { s.input += u.input_tokens ?? 0; s.output += u.output_tokens ?? 0; s.cacheRead += u.cache_read_input_tokens ?? 0; s.cacheWrite += u.cache_creation_input_tokens ?? 0; }
s.toolCalls = Object.values(toolNames).reduce((a, b) => a + b, 0);
s.toolNames = toolNames;
s.wallMs = first && last ? last - first : null;
console.log(JSON.stringify(s));
