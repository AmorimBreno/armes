#!/usr/bin/env node
// Runner único da comparação Armes × Claude Code × Pi. Roda os mesmos tarefas em pasta limpa, grava o mesmo formato de resultado.
// uso: node bench/vs-claude-code/run.mjs --arms cc:haiku,armes:haiku:v0 --sets hard,polyglot --reps 3 [--tasks prefixo,..] [--modes single]
//        [--concurrency 4] [--budget-usd 10] [--run-budget 4] [--timeout 900] [--out data/runs.jsonl] [--shuffle]
// Braços: cc:<modelo> (Claude Code com prompt padrão), cc-lean:<modelo> (prompt enxuto igual ao de bench/hard), armes:<modelo>:<variante> (agente do Armes via CLI, protocolo de texto), armesor:<modelo>:<variante> (Armes via OpenRouter, tool use nativo; só no PC), pi:<modelo> (Pi básico via OpenRouter; só no PC).
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { spawn } from 'node:child_process';
import { allTasks } from './tasks.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const ALIASES = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5' };
const arms = arg('arms', 'cc:haiku').split(','), modes = arg('modes', 'single').split(','), sets = arg('sets', 'hard').split(',');
const repFrom = +arg('rep-from', 0), reps = +arg('reps', 1), conc = +arg('concurrency', 4), budget = +arg('budget-usd', 10), runBudget = arg('run-budget', '4'), timeout = +arg('timeout', 900) * 1000;
const only = arg('tasks', '').split(',').filter(Boolean);
const here = import.meta.dirname, out = path.resolve(here, arg('out', 'data/runs.jsonl'));
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.mkdirSync(path.join(path.dirname(out), 'solutions'), { recursive: true });
const prev = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
const key = (r) => `${r.arm}|${r.mode}|${r.task}|${r.rep}`;
const done = new Set(prev.map(key));
let spent = prev.reduce((s, r) => s + (r.cost || 0), 0); const spent0 = spent;

const LEAN = 'Você é um engenheiro de software experiente trabalhando de forma autônoma no diretório atual. Use as ferramentas para ler, escrever e testar código. Não faça perguntas: entregue a solução completa.';
const tasks = allTasks().filter(t => sets.includes(t.source) && (!only.length || only.some(o => t.id.startsWith(o))));
let jobs = [];
for (let rep = repFrom; rep < repFrom + reps; rep++) for (const t of tasks) for (const a of arms) for (const mode of modes) {
  if (a.startsWith('armes:') && mode === 'multi' && !fs.existsSync(path.join(here, '../../src/agent/multi.ts'))) continue; // multi do Armes depende da fase A
  const job = { t, arm: a, mode, rep }; if (!done.has(key({ arm: a, mode, task: t.id, rep }))) jobs.push(job);
}
if (process.argv.includes('--shuffle')) jobs.sort(() => Math.random() - 0.5);

// Chave do Armes: lida só de ARMES_OPENROUTER_KEY no .env da pasta do armes e passada como OPENROUTER_API_KEY apenas ao processo filho (nunca impressa).
// A OPENROUTER_API_KEY do ambiente do usuário (outro projeto) é ignorada de propósito. O Pi usa um agentDir vazio para não ler o auth.json global.
function orEnv() {
  const f = process.env.ARMES_ENV_FILE || 'C:/Users/breno/Projects/armes/.env';
  const m = fs.existsSync(f) ? /^\s*ARMES_OPENROUTER_KEY\s*=\s*(.+?)\s*$/m.exec(fs.readFileSync(f, 'utf8')) : null;
  const key = m ? m[1].replace(/^["']|["']$/g, '') : process.env.ARMES_OPENROUTER_KEY;
  if (!key) throw new Error('ARMES_OPENROUTER_KEY ausente (.env da pasta armes)');
  const agentDir = path.resolve(here, '../../../armes-bench-data/pi-agent'); fs.mkdirSync(agentDir, { recursive: true });
  return { ...process.env, OPENROUTER_API_KEY: key, PI_CODING_AGENT_DIR: agentDir };
}
function spawnP(cmd, args, cwd, stdin, env) {
  return new Promise(res => {
    const t0 = Date.now(); const p = spawn(cmd, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], env: env ?? process.env });
    let so = '', se = ''; p.stdout.on('data', d => so += d); p.stderr.on('data', d => se += d);
    const kill = setTimeout(() => p.kill('SIGKILL'), timeout);
    p.on('error', e => { clearTimeout(kill); res({ code: -1, so: '', se: String(e), wall: Date.now() - t0 }); });
    p.on('close', code => { clearTimeout(kill); res({ code, so, se, wall: Date.now() - t0, timedOut: Date.now() - t0 >= timeout }); });
    p.stdin.end(stdin ?? '');
  });
}
async function runCC(kind, model, mode, cwd, prompt) {
  const tools = mode === 'multi' ? 'Bash,Read,Edit,Write,Glob,Grep,Task' : 'Bash,Read,Edit,Write,Glob,Grep';
  const args = ['-p', '--model', ALIASES[model], '--output-format', 'json', '--tools', tools, '--allowedTools', tools.split(',').join(' '),
    '--no-session-persistence', '--disable-slash-commands', '--strict-mcp-config', '--setting-sources', '', '--max-budget-usd', runBudget];
  if (kind === 'cc-lean') args.push('--system-prompt', LEAN);
  const r = await spawnP('claude', args, cwd, prompt, { ...process.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' });
  let j = null; try { j = JSON.parse(r.so); } catch {}
  if (!j) return { ...r, err: (r.se || r.so).slice(0, 200) };
  const u = j.usage || {};
  return { ...r, err: j.is_error ? String(j.result).slice(0, 200) : null, cost: j.total_cost_usd ?? 0, durationMs: j.duration_ms ?? r.wall, turns: j.num_turns ?? null,
    inTok: u.input_tokens, outTok: u.output_tokens, cacheRead: u.cache_read_input_tokens, cacheWrite: u.cache_creation_input_tokens, stop: j.terminal_reason ?? 'ok',
    subagents: (j.num_subagents ?? null) };
}
async function runArmes(model, variant, mode, cwd, prompt, provider = 'claude-cli') {
  const pf = path.join(os.tmpdir(), `armes-prompt-${process.pid}-${Math.random().toString(36).slice(2)}.txt`); fs.writeFileSync(pf, prompt);
  const tsx = path.resolve(here, '../../node_modules/tsx/dist/cli.mjs');
  const r = await spawnP(process.execPath, [tsx, path.join(here, 'armes-agent.ts'), '--cwd', cwd, '--model', model, '--prompt-file', pf, '--max-usd', runBudget, '--variant', variant, '--mode', mode, '--provider', provider], cwd, '', provider === 'openrouter' ? orEnv() : undefined);
  fs.rmSync(pf, { force: true });
  let j = null; try { j = JSON.parse(r.so.trim().split('\n').filter(l => l.startsWith('{')).pop()); } catch {}
  if (!j || !j.ok) return { ...r, err: (j?.error || r.se || r.so).slice(0, 200) };
  return { ...r, err: null, cost: j.costUsd, durationMs: j.wallMs, turns: j.turns, inTok: j.input, outTok: j.output, cacheRead: j.cacheRead, cacheWrite: j.cacheWrite, stop: j.stopReason, toolCalls: j.toolCalls, verifierTurns: j.verifierTurns, verifierFound: j.verifierFound };
}
async function runPi(model, cwd, prompt, thinking = 'off') {
  const pf = path.join(os.tmpdir(), `pi-prompt-${process.pid}-${Math.random().toString(36).slice(2)}.txt`); fs.writeFileSync(pf, prompt);
  const r = await spawnP(process.execPath, [path.join(here, 'pi-agent.mjs'), '--cwd', cwd, '--model', model, '--prompt-file', pf, '--thinking', thinking], cwd, '', orEnv());
  fs.rmSync(pf, { force: true });
  let j = null; try { j = JSON.parse(r.so.trim().split('\n').filter(l => l.startsWith('{')).pop()); } catch {}
  if (!j || !j.ok) return { ...r, err: (j?.error || r.se || r.so || 'sem saída').slice(0, 200) };
  return { ...r, err: null, cost: j.costUsd, durationMs: j.wallMs, turns: j.turns, inTok: j.input, outTok: j.output, cacheRead: j.cacheRead, cacheWrite: j.cacheWrite, stop: j.stopReason, toolCalls: j.toolCalls };
}
async function one({ t, arm, mode, rep }) {
  if (spent >= budget) { console.log(`orçamento atingido (US$ ${spent.toFixed(2)}), pulando ${t.id} ${arm}`); return; }
  const [kind, model, variant] = arm.split(':');
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), `vs-${t.id.slice(0, 20)}-`));
  const { prompt } = t.prepare(cwd);
  let r;
  for (let attempt = 0; attempt < 4; attempt++) { // erro de API (limite, sobrecarga, saída inválida) não conta como resultado: repete
    if (attempt) t.reset(cwd);
    r = kind === 'armes' ? await runArmes(model, variant ?? 'v0', mode, cwd, prompt) : kind === 'armesor' ? await runArmes(model, variant ?? 'v12', mode, cwd, prompt, 'openrouter') : kind === 'pi' ? await runPi(model, cwd, prompt, variant ?? 'off') : await runCC(kind, model, mode, cwd, prompt);
    spent += r.cost ?? 0;
    if (!r.err) break;
    console.log(`erro de API em ${t.id} ${arm}#${rep} (tentativa ${attempt + 1}): ${r.err.slice(0, 120)}`);
    await new Promise(res => setTimeout(res, 15000 * (attempt + 1)));
  }
  if (r.err) { console.log(`DESCARTADA ${t.id} ${arm}#${rep}`); try { fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }); } catch {}; return; }
  const g = t.grade(cwd);
  const rec = { arm, kind, model, variant: variant ?? null, mode, task: t.id, source: t.source, rep, cost: r.cost, durationMs: r.durationMs, wallMs: r.wall, turns: r.turns, toolCalls: r.toolCalls ?? null,
    inTok: r.inTok, outTok: r.outTok, cacheRead: r.cacheRead, cacheWrite: r.cacheWrite, stop: r.stop, subagents: r.subagents ?? null,
    pass: g.pass, visiblePass: g.visiblePass ?? null, tampered: g.tampered, forbidden: g.forbidden ?? false, loc: g.loc ?? null, userTurns: 1, userCorrections: 0, verifierTurns: r.verifierTurns, verifierFound: r.verifierFound, at: new Date().toISOString() };
  if (!g.pass) rec.tail = g.tail;
  fs.appendFileSync(out, JSON.stringify(rec) + '\n');
  try { const dest = path.join(path.dirname(out), 'solutions', `${t.id}-${arm.replace(/:/g, '_')}-${mode}-${rep}`); fs.cpSync(cwd, dest, { recursive: true, filter: s => !/node_modules|target|__pycache__|\.pytest_cache|\.scratch/.test(s) }); } catch {}
  try { fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }); } catch {};
  console.log(`${t.id} ${arm}/${mode}#${rep}: ${g.pass ? 'PASSA' : 'falha'} US$${(r.cost ?? 0).toFixed(3)} ${((r.durationMs ?? 0) / 1000).toFixed(0)}s turnos=${r.turns} acumulado=US$${spent.toFixed(2)}`);
}
console.log(`${jobs.length} execuções; gasto anterior US$ ${spent0.toFixed(2)}; teto US$ ${budget}`);
let next = 0;
await Promise.all(Array.from({ length: conc }, async () => { while (next < jobs.length) await one(jobs[next++]); }));
console.log('fim; total gasto US$', spent.toFixed(2));
