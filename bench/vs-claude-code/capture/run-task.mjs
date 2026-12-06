#!/usr/bin/env node
// Roda UMA tarefa difícil com o Claude Code real (mesmos flags do braço cc: do runner) através do proxy de captura, e grava stream-json + corpo de cada requisição.
// uso: node run-task.mjs <tarefa> <modelo> <porta> <saída>
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { allTasks } from '../tasks.mjs';
const [id, model, port, out] = process.argv.slice(2); const ALIAS = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5' };
const t = allTasks().find(x => x.id.startsWith(id)); const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-' + id + '-')); const { prompt } = t.prepare(cwd);
fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'prompt-usuario.txt'), prompt);
const tools = 'Bash,Read,Edit,Write,Glob,Grep';
const args = [out, port, cwd, '-p', '--model', ALIAS[model], '--output-format', 'stream-json', '--verbose', '--tools', tools, '--allowedTools', tools.split(',').join(' '), '--no-session-persistence', '--disable-slash-commands', '--strict-mcp-config', '--setting-sources', '', '--max-budget-usd', '2'];
const p = spawn(path.join(import.meta.dirname, 'run-captured.sh'), args, { env: { ...process.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' }, stdio: ['pipe', 'pipe', 'inherit'] });
let so = ''; p.stdout.on('data', d => so += d); p.stdin.end(prompt);
p.on('close', () => { fs.writeFileSync(path.join(out, 'stream.jsonl'), so); const g = t.grade(cwd); fs.writeFileSync(path.join(out, 'nota.json'), JSON.stringify({ task: t.id, model, pass: g.pass, visiblePass: g.visiblePass })); fs.cpSync(cwd, path.join(out, 'workspace-final'), { recursive: true, filter: s => !/node_modules/.test(s) }); console.log(t.id, model, 'pass=', g.pass, 'vis=', g.visiblePass); });
