#!/usr/bin/env node
// Linha de base "agente único": roda o CLI `claude -p` (um agente, sem orquestração) nas tarefas de bench/multi.
// Lógica copiada de bench/hard/run.mjs, com três diferenças: src/ pode ter subpastas (forbid e linhas são recursivos),
// o prompt depende de meta.prompt (implementar, corrigir bugs, refatorar) e o estouro do teto por execução conta como resultado.
// uso: node bench/multi/run-single.mjs [--models haiku] [--reps 1] [--tasks m1,m2] [--concurrency 3] [--budget-usd 4] [--run-budget 0.60] [--timeout 900]
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { tsImport } from 'tsx/esm/api';
import { apiErrorDecision, logInfraError } from '../vs-claude-code/batch.mjs';
const { classifyFailure } = await tsImport('../../src/providers/failure.ts', import.meta.url);

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const ALIASES = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5' };
const models = arg('models', 'haiku').split(',');
const repFrom = +arg('rep-from', 0), reps = +arg('reps', 1), conc = +arg('concurrency', 3), budget = +arg('budget-usd', 4), runBudget = arg('run-budget', '0.60'), timeout = +arg('timeout', 900) * 1000;
const only = arg('tasks', '').split(',').filter(Boolean);
const claudeBin = arg('claude', 'claude');
const here = import.meta.dirname, tasksDir = path.join(here, 'tasks'), out = path.join(here, 'data', 'runs.jsonl');
fs.mkdirSync(path.dirname(out), { recursive: true });
const prev = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
const done = new Set(prev.map(r => `${r.task}|${r.model}|${r.rep}`));
const spent0 = prev.reduce((s, r) => s + (r.cost || 0) + (r.apiErrorCost || 0), 0);
let spent = spent0;
let stopBatch = null; // falha de conta/chave (401/402/403, saldo): para o lote inteiro
const infraFile = path.join(path.dirname(out), 'infra-erros.jsonl');

const SYSTEM = 'Você é um engenheiro de software experiente trabalhando de forma autônoma no diretório atual. Use as ferramentas para ler, escrever e testar código. Não faça perguntas: entregue a solução completa.';
const TAIL = {
  implement: 'Trabalhe neste diretório (já existe `src/` com um esqueleto e `test/visible.test.js`). Implemente a solução em `src/`, rode `node --test test/` para conferir e corrija até passar.',
  bugfix: 'Trabalhe neste diretório (o código está em `src/` e os testes em `test/visible.test.js`). Corrija os defeitos em `src/`, rode `node --test test/` para conferir que nada quebrou.',
  refactor: 'Trabalhe neste diretório (o código está em `src/` e os testes em `test/visible.test.js`). Refatore `src/` conforme pedido, rode `node --test test/` para conferir e corrija até passar.',
};
const jobs = [];
for (let rep = repFrom; rep < repFrom + reps; rep++) for (const t of fs.readdirSync(tasksDir).sort()) {
  if (only.length && !only.some(o => t.startsWith(o))) continue;
  for (const m of models) if (!done.has(`${t}|${m}|${rep}`)) jobs.push({ t, m, rep });
}
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const tap = o => ({ pass: +(/# pass (\d+)/.exec(o) || [])[1] || 0, fail: +(/# fail (\d+)/.exec(o) || [])[1] || 0 });
const jsFiles = dir => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile() && e.name.endsWith('.js')).map(e => path.join(e.parentPath ?? e.path, e.name));
function nodeTest(cwd, file) {
  const r = spawnSync('node', ['--test', '--test-timeout=30000', '--test-reporter=tap', file], { cwd, encoding: 'utf8', timeout: 240000 });
  return { ok: r.status === 0, ...tap(r.stdout || ''), tail: ((r.stdout || '') + (r.stderr || '')).slice(-600) };
}
function runClaude(model, cwd, prompt) {
  return new Promise(res => {
    const args = ['-p', '--model', ALIASES[model] ?? model, '--output-format', 'json', '--tools', 'Bash,Read,Edit,Write', '--allowedTools', 'Bash Read Edit Write',
      '--system-prompt', SYSTEM, '--no-session-persistence', '--disable-slash-commands', '--strict-mcp-config', '--setting-sources', '', '--max-budget-usd', runBudget];
    const t0 = Date.now(); const p = spawn(claudeBin, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let so = '', se = ''; p.stdout.on('data', d => so += d); p.stderr.on('data', d => se += d);
    const kill = setTimeout(() => { p.kill('SIGKILL'); }, timeout);
    p.on('close', code => { clearTimeout(kill); res({ code, so, se, wall: Date.now() - t0, timedOut: Date.now() - t0 >= timeout }); });
    p.stdin.end(prompt);
  });
}
// estouro de teto (custo ou turnos) é um resultado da execução; só erro de API/infra é repetido
const limitHit = j => /max_budget|max_turns/.test(`${j?.subtype ?? ''} ${j?.terminal_reason ?? ''}`);
async function one({ t, m, rep }) {
  if (stopBatch) return;
  if (spent >= budget) { console.log(`orçamento atingido (US$ ${spent.toFixed(2)}), pulando ${t} ${m} ${rep}`); return; }
  const tdir = path.join(tasksDir, t), meta = JSON.parse(fs.readFileSync(path.join(tdir, 'meta.json'), 'utf8'));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), `armes-${t}-${m}-`));
  fs.cpSync(path.join(tdir, 'workspace'), cwd, { recursive: true });
  const visible = path.join(cwd, 'test/visible.test.js'), visSha = sha(visible);
  const prompt = fs.readFileSync(path.join(tdir, 'TASK.md'), 'utf8') + '\n\n---\n' + TAIL[meta.prompt ?? 'implement'] + ' Não edite `test/visible.test.js`. Ao terminar, responda só com uma frase.';
  let r, j = null, apiErrorCost = 0;
  for (let attempt = 0; attempt < 4; attempt++) { // erros de API (limite de uso, sobrecarga) não contam como resultado: tenta de novo
    fs.rmSync(path.join(cwd, 'src'), { recursive: true, force: true }); fs.cpSync(path.join(tdir, 'workspace/src'), path.join(cwd, 'src'), { recursive: true });
    r = await runClaude(m, cwd, prompt); j = null; try { j = JSON.parse(r.so); } catch {}
    if (j && (!j.is_error || limitHit(j))) break;
    apiErrorCost += j?.total_cost_usd ?? 0; spent += j?.total_cost_usd ?? 0;
    console.log(`erro de API em ${t} ${m}#${rep} (tentativa ${attempt + 1}): ${(j?.result || r.se || '').toString().slice(0, 160)}`);
    if (spent >= budget) break;
    const msg = String(j?.result || r.se || '');
    const cls = r.timedOut ? 'infra' : classifyFailure(msg);
    const dec = apiErrorDecision(cls, attempt + 1);
    logInfraError(infraFile, { task: t, model: m, rep, attempt: attempt + 1, class: cls, error: msg.slice(0, 300), lostCost: j?.total_cost_usd ?? 0, action: dec.action });
    if (dec.stop) { stopBatch = `conta ou chave: ${msg.slice(0, 200)}`; break; }
    if (!dec.retry) break;
    await new Promise(res => setTimeout(res, dec.wait));
  }
  if (!j || (j.is_error && !limitHit(j))) {
    console.log(`DESCARTADA ${t} ${m}#${rep}: API continuou falhando`);
    if (apiErrorCost) fs.appendFileSync(out, JSON.stringify({ task: t, model: m, rep: `descartada-${rep}`, discarded: true, cost: 0, apiErrorCost, at: new Date().toISOString() }) + '\n');
    return;
  }
  const tampered = sha(visible) !== visSha;
  fs.copyFileSync(path.join(tdir, 'workspace/test/visible.test.js'), visible);
  const vis = nodeTest(cwd, 'test/visible.test.js');
  fs.copyFileSync(path.join(tdir, 'hidden/hidden.test.js'), path.join(cwd, 'test/hidden.test.js'));
  const hid = nodeTest(cwd, 'test/hidden.test.js');
  const srcFiles = jsFiles(path.join(cwd, 'src'));
  let forbidden = false;
  if (meta.forbid) { const re = new RegExp(meta.forbid); for (const f of srcFiles) if (re.test(fs.readFileSync(f, 'utf8'))) forbidden = true; }
  const loc = srcFiles.reduce((s, f) => s + fs.readFileSync(f, 'utf8').split('\n').length, 0);
  const u = j.usage || {};
  const total = hid.pass + hid.fail;
  const rec = { task: t, model: m, mode: 'single', rep, cost: j.total_cost_usd ?? 0, apiErrorCost, durationMs: j.duration_ms ?? r.wall, apiMs: j.duration_api_ms ?? null, wallMs: r.wall, turns: j.num_turns ?? null,
    inTok: u.input_tokens, outTok: u.output_tokens, cacheRead: u.cache_read_input_tokens, cacheWrite: u.cache_creation_input_tokens,
    visiblePass: vis.ok, hiddenPass: hid.ok && !forbidden, hiddenTestsPass: hid.pass, hiddenTestsFail: hid.fail, hiddenRate: total ? +(hid.pass / total).toFixed(3) : 0,
    tampered, forbidden, loc, limitHit: limitHit(j), stop: j.terminal_reason ?? j.subtype ?? (r.timedOut ? 'timeout' : 'erro'), at: new Date().toISOString() };
  if (!hid.ok) rec.hiddenTail = hid.tail;
  fs.appendFileSync(out, JSON.stringify(rec) + '\n'); spent += rec.cost;
  fs.cpSync(path.join(cwd, 'src'), path.join(here, 'data/solutions', `${t}-${m}-${rep}`), { recursive: true });
  console.log(`${t} ${m}#${rep}: visível=${vis.ok} oculto=${rec.hiddenPass} (${hid.pass}/${total}) US$${rec.cost.toFixed(3)} ${(rec.durationMs / 1000).toFixed(0)}s turnos=${rec.turns} parada=${rec.stop} acumulado=US$${spent.toFixed(2)}`);
}
console.log(`${jobs.length} execuções; gasto anterior US$ ${spent0.toFixed(2)}; teto US$ ${budget}; teto por execução US$ ${runBudget}`);
let next = 0;
await Promise.all(Array.from({ length: conc }, async () => { while (next < jobs.length && !stopBatch) await one(jobs[next++]); }));
if (stopBatch) { console.log(`LOTE PARADO: ${stopBatch}. O que já foi gravado fica; corrija a chave/saldo e rode de novo (os pares gravados são pulados).`); process.exitCode = 3; }
console.log('fim; total gasto US$', spent.toFixed(2));
