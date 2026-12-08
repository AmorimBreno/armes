#!/usr/bin/env node
// Runner único da comparação Armes × Claude Code × Pi. Roda os mesmos tarefas em pasta limpa, grava o mesmo formato de resultado.
// uso: node bench/vs-claude-code/run.mjs --arms cc:haiku,armes:haiku:v0 --sets hard,polyglot --reps 3 [--tasks prefixo,..] [--modes single]
//        [--concurrency 4] [--budget-usd 10] [--run-budget 4] [--timeout 900] [--out data/runs.jsonl] [--shuffle]
//        [--tentativas 4] [--checar-saldo 10] [--custo-estimado 0.15] [--ignorar-saldo]
// Falhas (docs/RESILIENCIA.md): infraestrutura repete; conta/saldo para o lote (saída 3); o que se perdeu vai para infra-erros.jsonl.
// Braços: cc:<modelo> (Claude Code com prompt padrão), cc-lean:<modelo> (prompt enxuto igual ao de bench/hard), armes:<modelo>:<variante> (agente do Armes via CLI, protocolo de texto), armesor:<modelo>:<variante> (Armes via OpenRouter, tool use nativo; só no PC), pi:<modelo> (Pi básico via OpenRouter; só no PC).
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { spawn } from 'node:child_process';
import { tsImport } from 'tsx/esm/api';
import { allTasks } from './tasks.mjs';
import { acquireLock, batchReport, estimateCost, readBalance, releaseLock, runBatch, staleNotice } from './batch.mjs';
const { classifyFailure } = await tsImport('../../src/providers/failure.ts', import.meta.url);

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const ALIASES = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5' };
const arms = arg('arms', 'cc:haiku').split(','), modes = arg('modes', 'single').split(','), sets = arg('sets', 'hard').split(',');
const repFrom = +arg('rep-from', 0), reps = +arg('reps', 1), conc = +arg('concurrency', 4), budget = +arg('budget-usd', 10), runBudget = arg('run-budget', '4'), timeout = +arg('timeout', 900) * 1000;
const only = arg('tasks', '').split(',').filter(Boolean);
const here = import.meta.dirname, out = path.resolve(here, arg('out', 'data/runs.jsonl'));
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.mkdirSync(path.join(path.dirname(out), 'solutions'), { recursive: true });
// lock/heartbeat: dois lotes no mesmo --out corromperiam o arquivo (docs/RESILIENCIA.md, P2 item 7)
const lock = acquireLock(out + '.lock');
if (!lock.ok) { console.error(`LOTE NÃO INICIADO: ${lock.reason}`); process.exit(4); }
if (lock.previous) console.log(`aviso: ${staleNotice(lock.previous)}`);
const unlock = () => releaseLock(lock.handle);
process.on('exit', unlock); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { unlock(); process.exit(130); });
const prev = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
const key = (r) => `${r.arm}|${r.mode}|${r.task}|${r.rep}`;
const done = new Set(prev.map(key));
const errFile = path.join(path.dirname(out), 'infra-erros.jsonl');
const lostBefore = fs.existsSync(errFile) ? fs.readFileSync(errFile, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(e => e.out === path.basename(out)) : [];
let spent = prev.reduce((s, r) => s + (r.cost || 0), 0) + lostBefore.reduce((s, e) => s + (e.lostCost || 0), 0); const spent0 = spent;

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
  const limit = /max_budget|max_turns/.test(`${j.subtype ?? ''} ${j.terminal_reason ?? ''}`);
  return { ...r, err: j.is_error && !limit ? String(j.result || j.subtype).slice(0, 200) : null, apiStatus: j.api_error_status ?? undefined, cost: j.total_cost_usd ?? 0, durationMs: j.duration_ms ?? r.wall, turns: j.num_turns ?? null,
    inTok: u.input_tokens, outTok: u.output_tokens, cacheRead: u.cache_read_input_tokens, cacheWrite: u.cache_creation_input_tokens, stop: j.terminal_reason ?? j.subtype ?? 'ok',
    subagents: (j.num_subagents ?? null) };
}
async function runArmes(model, variant, mode, cwd, prompt, provider = 'claude-cli') {
  const pf = path.join(os.tmpdir(), `armes-prompt-${process.pid}-${Math.random().toString(36).slice(2)}.txt`); fs.writeFileSync(pf, prompt);
  const tsx = path.resolve(here, '../../node_modules/tsx/dist/cli.mjs');
  const r = await spawnP(process.execPath, [tsx, path.join(here, 'armes-agent.ts'), '--cwd', cwd, '--model', model, '--prompt-file', pf, '--max-usd', runBudget, '--variant', variant, '--mode', mode, '--provider', provider], cwd, '', provider === 'openrouter' ? orEnv() : undefined);
  fs.rmSync(pf, { force: true });
  let j = null; try { j = JSON.parse(r.so.trim().split('\n').filter(l => l.startsWith('{')).pop()); } catch {}
  if (!j || !j.ok) return { ...r, err: (j?.error || r.se || r.so || 'sem saída').slice(0, 300), cost: j?.costUsd ?? 0 };
  return { ...r, err: null, cost: j.costUsd, durationMs: j.wallMs, turns: j.turns, inTok: j.input, outTok: j.output, cacheRead: j.cacheRead, cacheWrite: j.cacheWrite, stop: j.stopReason, toolCalls: j.toolCalls, verifierTurns: j.verifierTurns, verifierFound: j.verifierFound, apiRetries: j.apiRetries ?? 0, apiErrorCost: j.apiErrorCostUsd ?? 0 };
}
async function runPi(model, cwd, prompt, thinking = 'off') {
  const pf = path.join(os.tmpdir(), `pi-prompt-${process.pid}-${Math.random().toString(36).slice(2)}.txt`); fs.writeFileSync(pf, prompt);
  const r = await spawnP(process.execPath, [path.join(here, 'pi-agent.mjs'), '--cwd', cwd, '--model', model, '--prompt-file', pf, '--thinking', thinking], cwd, '', orEnv());
  fs.rmSync(pf, { force: true });
  let j = null; try { j = JSON.parse(r.so.trim().split('\n').filter(l => l.startsWith('{')).pop()); } catch {}
  if (!j || !j.ok) return { ...r, err: (j?.error || r.se || r.so || 'sem saída').slice(0, 300), cost: j?.costUsd ?? 0 };
  return { ...r, err: null, cost: j.costUsd, durationMs: j.wallMs, turns: j.turns, inTok: j.input, outTok: j.output, cacheRead: j.cacheRead, cacheWrite: j.cacheWrite, stop: j.stopReason, toolCalls: j.toolCalls };
}
const label = ({ t, arm, rep }) => `${t.id} ${arm}#${rep}`;
const dirs = new Map(); // job -> pasta de trabalho, reaproveitada entre tentativas
const drop = (job) => { try { fs.rmSync(dirs.get(job).cwd, { recursive: true, force: true, maxRetries: 3 }); } catch {} dirs.delete(job); };
async function run(job, attempt) {
  const { t, arm, mode } = job;
  const [kind, model, variant] = arm.split(':');
  let d = dirs.get(job);
  if (!d) { const cwd = fs.mkdtempSync(path.join(os.tmpdir(), `vs-${t.id.slice(0, 20)}-`)); d = { cwd, prompt: t.prepare(cwd).prompt }; dirs.set(job, d); }
  else if (attempt > 1) t.reset(d.cwd);
  const r = kind === 'armes' ? await runArmes(model, variant ?? 'v17', mode, d.cwd, d.prompt) : kind === 'armesor' ? await runArmes(model, variant ?? 'v17', mode, d.cwd, d.prompt, 'openrouter') : kind === 'pi' ? await runPi(model, d.cwd, d.prompt, variant ?? 'off') : await runCC(kind, model, mode, d.cwd, d.prompt);
  spent += (r.cost ?? 0) + (r.apiErrorCost ?? 0);
  return r;
}
function record(job, r) {
  const { t, arm, mode, rep } = job;
  const [kind, model, variant] = arm.split(':');
  const { cwd } = dirs.get(job);
  const g = t.grade(cwd);
  const rec = { arm, kind, model, variant: variant ?? null, mode, task: t.id, source: t.source, rep, cost: r.cost, durationMs: r.durationMs, wallMs: r.wall, turns: r.turns, toolCalls: r.toolCalls ?? null,
    inTok: r.inTok, outTok: r.outTok, cacheRead: r.cacheRead, cacheWrite: r.cacheWrite, stop: r.stop, subagents: r.subagents ?? null,
    apiRetries: r.apiRetries ?? 0, apiErrorCost: r.apiErrorCost ?? 0,
    pass: g.pass, visiblePass: g.visiblePass ?? null, tampered: g.tampered, forbidden: g.forbidden ?? false, loc: g.loc ?? null, userTurns: 1, userCorrections: 0, verifierTurns: r.verifierTurns, verifierFound: r.verifierFound, at: new Date().toISOString() };
  if (!g.pass) rec.tail = g.tail;
  fs.appendFileSync(out, JSON.stringify(rec) + '\n');
  try { const dest = path.join(path.dirname(out), 'solutions', `${t.id}-${arm.replace(/:/g, '_')}-${mode}-${rep}`); fs.cpSync(cwd, dest, { recursive: true, filter: s => !/node_modules|target|__pycache__|\.pytest_cache/.test(s) }); } catch {}
  drop(job);
  console.log(`${t.id} ${arm}/${mode}#${rep}: ${g.pass ? 'PASSA' : 'falha'} US$${(r.cost ?? 0).toFixed(3)} ${((r.durationMs ?? 0) / 1000).toFixed(0)}s turnos=${r.turns} acumulado=US$${spent.toFixed(2)}`);
}
const logError = (job, e) => {
  fs.appendFileSync(errFile, JSON.stringify({ at: new Date().toISOString(), out: path.basename(out), arm: job.arm, mode: job.mode, task: job.t.id, rep: job.rep, ...e }) + '\n');
  if (e.action !== 'repetida') drop(job);
};

// Saldo do OpenRouter: confere antes de começar e a cada N execuções (só nos braços que gastam a chave).
const usesKey = (j) => /^(armesor|pi):/.test(j.arm);
const checkEvery = +arg('checar-saldo', 10), perJob = +arg('custo-estimado', 0.15), ignoreBalance = process.argv.includes('--ignorar-saldo');
async function checkBalance(pending) {
  const paid = pending.filter(usesKey);
  if (!paid.length || ignoreBalance) return null;
  const b = await readBalance(orEnv().OPENROUTER_API_KEY);
  if (b.fatal) return b.fatal;
  if (b.saldo === null) { console.log('aviso: não deu para ler o saldo do OpenRouter; o lote para no primeiro 402'); return null; }
  const need = Math.min(estimateCost(paid, prev, perJob), Math.max(0, budget - spent));
  console.log(`saldo OpenRouter US$ ${b.saldo.toFixed(2)}; estimativa do que falta US$ ${need.toFixed(2)}`);
  return b.saldo < need ? `saldo US$ ${b.saldo.toFixed(2)} menor que a estimativa US$ ${need.toFixed(2)} (--ignorar-saldo para rodar mesmo assim)` : null;
}

console.log(`${jobs.length} execuções; gasto anterior US$ ${spent0.toFixed(2)}; teto US$ ${budget}`);
console.log(batchReport({ out, pending: jobs, budget, title: 'Estado ao iniciar' }).text);
const first = await checkBalance(jobs);
// sem process.exit: no Windows, sair logo depois de um fetch derruba o Node numa asserção do libuv
if (first) { console.log(`LOTE NÃO INICIADO: ${first}`); process.exitCode = 3; jobs = []; }
let lastCheck = 0;
const sum = await runBatch({
  jobs, conc, run, record, logError, classify: classifyFailure, label, attempts: +arg('tentativas', 4),
  over: () => spent >= budget,
  before: async (i) => {
    if (!checkEvery || i - lastCheck < checkEvery) return null;
    lastCheck = i;
    // durante o lote basta ter saldo para as próximas execuções; a conta toda já foi conferida no início
    return checkBalance(jobs.slice(i, i + checkEvery));
  },
});
console.log(`concluídas ${sum.done}; descartadas ${sum.discarded}; não rodadas ${sum.skipped}; perdido em erros US$ ${sum.lostCost.toFixed(2)}; total gasto US$ ${spent.toFixed(2)}`);
console.log(batchReport({ out, pending: jobs.slice(jobs.length - sum.skipped), budget, title: 'Estado ao terminar' }).text);
if (sum.discarded) console.log(`detalhes em ${errFile}; rodar o mesmo comando de novo refaz só o que falta`);
if (sum.stop) { console.log(`LOTE PARADO: ${sum.stop}`); process.exitCode = 3; }
