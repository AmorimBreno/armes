#!/usr/bin/env node
// T8: gera UMA vez por tarefa um fuzzer (diferencial contra oráculo local, ou baseado em propriedades) a partir só da
// especificação + esqueleto + testes visíveis. Não vê solução de referência nem testes ocultos.
// uso: node bench/hard/fuzz-gen.mjs [--model sonnet] [--tasks h1,h9] [--budget-usd 6] [--run-budget 1.2]
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { spawn } from 'node:child_process';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const ALIAS = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5' };
const model = arg('model', 'sonnet'), budget = +arg('budget-usd', 6), runBudget = arg('run-budget', '1.2'), only = arg('tasks', '').split(',').filter(Boolean);
const here = import.meta.dirname, tasksDir = path.join(here, 'tasks'), outDir = path.join(here, 'fuzz', model); fs.mkdirSync(outDir, { recursive: true });
const ledger = path.join(here, 'fuzz', 'ledger.jsonl'); let spent = 0;
const SYSTEM = 'Você é um engenheiro de testes. Escreve fuzzers determinísticos e rápidos.';
const PROMPT = t => fs.readFileSync(path.join(tasksDir, t, 'TASK.md'), 'utf8') + `

---
SUA TAREFA É OUTRA: NÃO implemente a solução. Escreva um **fuzzer** em \`fuzz/fuzz.mjs\` que verifica uma implementação desta especificação (o módulo em \`src/\`, mesma interface do esqueleto).
Regras:
- \`node fuzz/fuzz.mjs\` importa a implementação de \`src/\`, gera entradas pseudoaleatórias com semente fixa (PRNG próprio, sem dependências), roda no máximo ~20 s e sai com código 0 se tudo conferiu, ou código 1 imprimindo na saída o PRIMEIRO contraexemplo mínimo (entrada, obtido, esperado). Exceção ou travamento da implementação conta como falha (use limite de tempo/iterações, nunca trave o fuzzer).
- Se a especificação cita um OPONENTE/ORÁCULO disponível localmente (por exemplo \`node:sqlite\`, \`RegExp\` do JS, \`node:zlib\`), use-o em teste DIFERENCIAL. Se não há oráculo, use propriedades da especificação (invariantes, ida e volta, comparação com um modelo ingênuo escrito por você dentro do fuzzer, metamórficos). Cubra casos de borda que a especificação destaca E os sutis (nulos, vazios, negativos, ordem, empates, limites).
- O fuzzer NÃO pode ter falsos alarmes: só afirme o que a especificação determina. Em dúvida sobre o que a especificação manda, NÃO verifique aquilo.
- Valide o fuzzer rodando-o contra o esqueleto e contra uma implementação mínima correta que você escreva em um arquivo TEMPORÁRIO fora de \`src/\` (se for viável); apague o temporário depois.
- Não edite \`src/\` nem \`test/\`. Ao terminar, responda com uma frase.`;
function runClaude(cwd, prompt) {
  return new Promise(res => {
    const p = spawn('claude', ['-p', '--model', ALIAS[model], '--output-format', 'json', '--tools', 'Bash,Read,Edit,Write', '--allowedTools', 'Bash Read Edit Write',
      '--system-prompt', SYSTEM, '--no-session-persistence', '--disable-slash-commands', '--strict-mcp-config', '--setting-sources', '', '--max-budget-usd', runBudget], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let so = ''; p.stdout.on('data', d => so += d); const k = setTimeout(() => p.kill('SIGKILL'), 900000);
    p.on('close', () => { clearTimeout(k); try { res(JSON.parse(so)); } catch { res(null); } }); p.stdin.end(prompt);
  });
}
const tasks = fs.readdirSync(tasksDir).sort().filter(t => !only.length || only.some(o => t.startsWith(o)));
let next = 0;
await Promise.all(Array.from({ length: 3 }, async () => { while (next < tasks.length) {
  const t = tasks[next++]; if (fs.existsSync(path.join(outDir, `${t}.mjs`))) continue; if (spent >= budget) { console.log('orçamento, pulando', t); continue; }
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), `fz-${t}-`)); fs.cpSync(path.join(tasksDir, t, 'workspace'), cwd, { recursive: true }); fs.mkdirSync(path.join(cwd, 'fuzz'));
  let j; for (let a = 0; a < 3; a++) { j = await runClaude(cwd, PROMPT(t)); if (j && !j.is_error) break; await new Promise(r => setTimeout(r, 15000)); }
  const f = path.join(cwd, 'fuzz/fuzz.mjs'); const cost = j?.total_cost_usd ?? 0; spent += cost;
  fs.appendFileSync(ledger, JSON.stringify({ task: t, model, cost, turns: j?.num_turns, ok: fs.existsSync(f) }) + '\n');
  if (fs.existsSync(f)) fs.copyFileSync(f, path.join(outDir, `${t}.mjs`));
  console.log(t, fs.existsSync(f) ? 'ok' : 'SEM FUZZER', `US$${cost.toFixed(3)} turnos=${j?.num_turns}`);
} }));
console.log('gasto US$', spent.toFixed(2));
