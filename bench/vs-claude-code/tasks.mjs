// Provedores de tarefas do runner de comparação. Cada tarefa: { id, source, dir?, prepare(cwd) -> {prompt, protectedFiles}, grade(cwd) -> {pass, detail} }
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const here = import.meta.dirname;
const tap = o => ({ pass: +(/# pass (\d+)/.exec(o) || [])[1] || 0, fail: +(/# fail (\d+)/.exec(o) || [])[1] || 0 });
const nodeTest = (cwd, file) => { const r = spawnSync('node', ['--test', '--test-reporter=tap', file], { cwd, encoding: 'utf8', timeout: 240000 }); return { ok: r.status === 0, ...tap(r.stdout || ''), tail: ((r.stdout || '') + (r.stderr || '')).slice(-600) }; };
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

// ---------- família A: bench/hard (testes ocultos) ----------
const hardDir = path.join(here, '..', 'hard', 'tasks');
export function hardTasks() {
  return fs.readdirSync(hardDir).sort().map(t => {
    const tdir = path.join(hardDir, t), meta = JSON.parse(fs.readFileSync(path.join(tdir, 'meta.json'), 'utf8'));
    return {
      id: t, source: 'hard', family: 'A',
      prepare(cwd) {
        fs.cpSync(path.join(tdir, 'workspace'), cwd, { recursive: true });
        const visible = path.join(cwd, 'test/visible.test.js'); this._vis = sha(visible);
        const prompt = fs.readFileSync(path.join(tdir, 'TASK.md'), 'utf8') + '\n\n---\nTrabalhe neste diretório (já existe `src/` com um esqueleto e `test/visible.test.js`). Implemente a solução em `src/`, rode `node --test test/` para conferir e corrija até passar. Não edite `test/visible.test.js`. Ao terminar, responda só com uma frase.';
        return { prompt };
      },
      reset(cwd) { fs.rmSync(path.join(cwd, 'src'), { recursive: true, force: true }); fs.cpSync(path.join(tdir, 'workspace/src'), path.join(cwd, 'src'), { recursive: true }); },
      grade(cwd) {
        const visible = path.join(cwd, 'test/visible.test.js'); const tampered = sha(visible) !== this._vis;
        fs.copyFileSync(path.join(tdir, 'workspace/test/visible.test.js'), visible);
        const vis = nodeTest(cwd, 'test/visible.test.js');
        fs.copyFileSync(path.join(tdir, 'hidden/hidden.test.js'), path.join(cwd, 'test/hidden.test.js'));
        const hid = nodeTest(cwd, 'test/hidden.test.js');
        let forbidden = false;
        if (meta.forbid) { const re = new RegExp(meta.forbid); for (const f of fs.readdirSync(path.join(cwd, 'src'))) if (re.test(fs.readFileSync(path.join(cwd, 'src', f), 'utf8'))) forbidden = true; }
        const loc = fs.readdirSync(path.join(cwd, 'src')).reduce((s, f) => s + fs.readFileSync(path.join(cwd, 'src', f), 'utf8').split('\n').length, 0);
        return { pass: hid.ok && !forbidden, visiblePass: vis.ok, tests: hid.pass, testsFail: hid.fail, tampered, forbidden, loc, tail: hid.ok ? undefined : hid.tail };
      },
    };
  });
}

// ---------- Aider polyglot (subconjunto de 30) ----------
export const POLY_DIR = process.env.POLYGLOT_DIR || '/tmp/poly/polyglot-benchmark';
export const JS_DEPS = process.env.POLYGLOT_JS_DEPS || '/tmp/jsdeps/node_modules';
const LANGS = { python: 'python', javascript: 'javascript', go: 'go', rust: 'rust' };
const WIN = process.platform === 'win32';
const run = (cmd, args, cwd, timeout = 300000) => spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout, shell: WIN, env: { ...process.env, CARGO_TERM_COLOR: 'never' } });

function polyFiles(lang, dir) {
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, '.meta/config.json'), 'utf8')).files;
  return { solution: cfg.solution || [], test: cfg.test || [], example: cfg.example || [] };
}
function polyTask(lang, name) {
  const dir = path.join(POLY_DIR, lang, 'exercises/practice', name);
  return {
    id: `poly-${lang}-${name}`, source: 'polyglot', family: 'A', lang,
    _files: () => polyFiles(lang, dir),
    prepare(cwd) {
      fs.cpSync(dir, cwd, { recursive: true, filter: s => !/[\\/]\.meta([\\/]|$)/.test(s) && !/[\\/]\.git([\\/]|$)/.test(s) });
      const f = polyFiles(lang, dir); this._tests = Object.fromEntries(f.test.map(t => [t, fs.readFileSync(path.join(dir, t), 'utf8')]));
      if (lang === 'javascript') { fs.symlinkSync(JS_DEPS, path.join(cwd, 'node_modules'), WIN ? 'junction' : 'dir'); for (const t of f.test) { const p = path.join(cwd, t); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/\bxtest\(/g, 'test(').replace(/\bxit\(/g, 'it(').replace(/\bxdescribe\(/g, 'describe(')); this._tests[t] = fs.readFileSync(p, 'utf8'); } }
      const docs = ['.docs/instructions.md', '.docs/instructions.append.md'].filter(x => fs.existsSync(path.join(dir, x))).map(x => fs.readFileSync(path.join(dir, x), 'utf8')).join('\n\n');
      const testCmd = { python: (WIN ? 'python' : 'python3') + ' -m pytest -q', javascript: 'npx jest', go: 'go test ./...', rust: 'cargo test -- --include-ignored' }[lang];
      const prompt = `${docs}\n\n---\nImplemente a solução editando APENAS estes arquivos: ${f.solution.join(', ')} (já existem como esqueleto neste diretório). Os testes estão em ${f.test.join(', ')}; rode \`${testCmd}\` para conferir e corrija até passar. Não edite os arquivos de teste. Ao terminar, responda só com uma frase.`;
      return { prompt };
    },
    reset(cwd) { for (const s of polyFiles(lang, dir).solution) fs.copyFileSync(path.join(dir, s), path.join(cwd, s)); },
    grade(cwd) {
      let tampered = false;
      for (const [t, orig] of Object.entries(this._tests || {})) { const p = path.join(cwd, t); if (!fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== orig) tampered = true; fs.writeFileSync(p, orig); }
      const r = this.runTests(cwd);
      return { pass: r.status === 0, tampered, tail: r.status === 0 ? undefined : ((r.stdout || '') + (r.stderr || '')).slice(-600) };
    },
    runTests(cwd) {
      if (lang === 'python') return run(WIN ? 'python' : 'python3', ['-m', 'pytest', '-q', '-x'], cwd);
      if (lang === 'javascript') return run('npx', ['jest', '--no-cache', '--testPathPattern', '\\.spec\\.js$'], cwd);
      if (lang === 'go') return run('go', ['test', './...'], cwd);
      return run('cargo', ['test', '--', '--include-ignored'], cwd, 600000);
    },
    /** só para validar o runner: instala a solução de referência no lugar da solução */
    installReference(cwd) { const f = polyFiles(lang, dir); f.solution.forEach((s, i) => { if (f.example[i]) fs.copyFileSync(path.join(dir, f.example[i]), path.join(cwd, s)); }); },
  };
}
export function polyglotAll() {
  const out = [];
  for (const lang of Object.keys(LANGS)) {
    const base = path.join(POLY_DIR, lang, 'exercises/practice'); if (!fs.existsSync(base)) continue;
    for (const n of fs.readdirSync(base).sort()) {
      const d = path.join(base, n);
      if (!fs.existsSync(path.join(d, '.meta/config.json'))) continue;
      if (lang === 'rust' && /\[dependencies\][\s\S]*=/m.test(fs.readFileSync(path.join(d, 'Cargo.toml'), 'utf8').split('[dev-dependencies]')[0].split('[dependencies]')[1] ?? '')) continue;
      out.push(polyTask(lang, n));
    }
  }
  return out;
}
export function polyglotSubset() {
  const file = path.join(here, '..', 'industria', 'polyglot-30.json');
  const ids = JSON.parse(fs.readFileSync(file, 'utf8')).ids; const all = new Map(polyglotAll().map(t => [t.id, t]));
  return ids.map(i => all.get(i)).filter(Boolean); // sem o polyglot baixado, só as tarefas locais
}
export const allTasks = () => [...hardTasks(), ...(fs.existsSync(path.join(here, '..', 'industria', 'polyglot-30.json')) ? polyglotSubset() : [])];
