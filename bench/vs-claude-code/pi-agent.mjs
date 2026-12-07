// Adaptador do Pi básico (CLI `pi`, sem extensões/skills/contexto) para o runner de comparação, via OpenRouter.
// uso: node pi-agent.mjs --cwd DIR --model haiku|sonnet|opus --prompt-file F [--thinking off]
// Imprime uma linha JSON: { ok, costUsd, turns, input, output, cacheRead, cacheWrite, toolCalls, stopReason, wallMs }.
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process'; import os from 'node:os';
const a = process.argv.slice(2); const val = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const OR = { haiku: 'anthropic/claude-haiku-5.5', sonnet: 'anthropic/claude-sonnet-5.5', opus: 'anthropic/claude-opus-5.5' };
const cwd = val('cwd'), model = OR[val('model', 'haiku')] ?? val('model'), prompt = fs.readFileSync(val('prompt-file'), 'utf8'), thinking = val('thinking', 'off');
const cli = path.join(os.homedir(), 'AppData/Roaming/npm/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js');
const args = [cli, '-p', '--mode', 'json', '--no-session', '--no-extensions', '--no-skills', '--no-prompt-templates', '--no-context-files', '--no-themes', '--no-mcp', '--offline',
  '--provider', 'openrouter', '--model', model, '--thinking', thinking, prompt];
const t0 = Date.now();
const p = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
let so = '', se = ''; p.stdout.on('data', d => so += d); p.stderr.on('data', d => se += d);
p.on('close', code => {
  if (process.env.TRANSCRIPT_DIR) { fs.mkdirSync(process.env.TRANSCRIPT_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.TRANSCRIPT_DIR, path.basename(cwd) + '.pi.jsonl'), so); }
  const r = { ok: code === 0, costUsd: 0, turns: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, toolCalls: 0, stopReason: 'ok', wallMs: Date.now() - t0 };
  for (const l of so.split('\n')) {
    let e; try { e = JSON.parse(l); } catch { continue; }
    if (e.type !== 'turn_end') continue;
    const m = e.message; if (!m || m.role !== 'assistant' || !m.usage) continue;
    r.turns++; r.input += m.usage.input ?? 0; r.output += m.usage.output ?? 0; r.cacheRead += m.usage.cacheRead ?? 0; r.cacheWrite += m.usage.cacheWrite ?? 0; r.costUsd += m.usage.cost?.total ?? 0;
    r.toolCalls += (m.content || []).filter(c => c.type === 'toolCall').length; if (m.stopReason === 'error') { r.ok = false; r.error = m.errorMessage; r.stopReason = 'error'; }
    else if (code === 0) { r.ok = true; delete r.error; r.stopReason = 'ok'; } // o Pi repetiu o turno e se recuperou
  }
  if (!r.ok && !r.error) r.error = (se || so).slice(-300);
  console.log(JSON.stringify(r));
});
