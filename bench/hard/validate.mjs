// Confere que cada tarefa é viável: a solução de referência passa nos testes ocultos e o esqueleto falha.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawnSync } from 'node:child_process';
const root = path.join(import.meta.dirname, 'tasks');
const only = process.argv[2];
for (const id of fs.readdirSync(root).filter(d => !only || d.startsWith(only))) {
  const t = path.join(root, id);
  const run = (useRef) => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'hv-'));
    fs.cpSync(path.join(t, 'workspace'), d, { recursive: true });
    if (useRef) fs.cpSync(path.join(t, 'reference'), d, { recursive: true });
    fs.copyFileSync(path.join(t, 'hidden/hidden.test.js'), path.join(d, 'test/hidden.test.js'));
    const r = spawnSync('node', ['--test', 'test/hidden.test.js'], { cwd: d, encoding: 'utf8', timeout: 180000 });
    const v = spawnSync('node', ['--test', 'test/visible.test.js'], { cwd: d, encoding: 'utf8', timeout: 180000 });
    fs.rmSync(d, { recursive: true, force: true });
    return { hidden: r.status === 0, visible: v.status === 0, out: r.stdout + r.stderr };
  };
  const ref = run(true), stub = run(false);
  console.log(`${id}: referência oculto=${ref.hidden} visível=${ref.visible} | esqueleto oculto=${stub.hidden}`);
  if (!ref.hidden) console.log(ref.out.split('\n').filter(l => /not ok|Error|expected|actual|message/i.test(l)).slice(0, 15).join('\n'));
}
