#!/usr/bin/env node
// Seleciona 30 exercícios do Aider polyglot (semente fixa) e valida que a solução de referência passa em cada um.
// Java fica fora: o gradle precisa de rede para o Maven Central e o proxy da nuvem não libera (reportado em RESULTADOS).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
import { polyglotAll } from '../vs-claude-code/tasks.mjs';
const SEED = 'armes-2026-12-03', QUOTA = { python: 8, javascript: 7, go: 8, rust: 7 };
const h = s => crypto.createHash('sha256').update(SEED + s).digest('hex');
const chosen = [], rejected = [];
for (const lang of Object.keys(QUOTA)) {
  const cands = polyglotAll().filter(t => t.lang === lang).sort((a, b) => h(a.id).localeCompare(h(b.id)));
  let n = 0;
  for (const t of cands) {
    if (n >= QUOTA[lang]) break;
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'poly-val-')); t.prepare(cwd); let g; try { t.installReference(cwd); g = t.grade(cwd); } catch (e) { g = { pass: false, tail: String(e.message) }; }
    fs.rmSync(cwd, { recursive: true, force: true });
    if (g.pass) { chosen.push(t.id); n++; console.log('ok', t.id); } else { rejected.push({ id: t.id, tail: g.tail?.slice(-200) }); console.log('REJEITADO (referência falha)', t.id); }
  }
}
fs.writeFileSync(new URL('./polyglot-30.json', import.meta.url), JSON.stringify({ seed: SEED, quota: QUOTA, ids: chosen, rejected }, null, 2));
console.log(chosen.length, 'selecionados');
