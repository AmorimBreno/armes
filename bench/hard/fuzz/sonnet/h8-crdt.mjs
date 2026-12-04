// Fuzzer determinístico para src/rga.js. Roda a si mesmo num processo filho com limite de tempo.
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const self = fileURLToPath(import.meta.url);
if (!process.env.FUZZ_CHILD) {
  const r = spawnSync(process.execPath, [self], {
    env: { ...process.env, FUZZ_CHILD: '1' }, encoding: 'utf8', timeout: 25000, maxBuffer: 1 << 26,
  });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.error || r.status === null) { console.log('FALHA: travamento/timeout da implementação (ou do filho)', r.error?.message ?? ''); process.exit(1); }
  process.exit(r.status === 0 ? 0 : 1);
}

const { Replica } = await import(pathToFileURL(path.resolve(path.dirname(self), '../src/rga.js')).href);
const T0 = Date.now(), LIMIT = 15000;

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

class Fail extends Error {}
const clone = (o) => JSON.parse(JSON.stringify(o));
let LOG = [];
function fail(msg, obtido, esperado) {
  throw new Fail(`FALHA: ${msg}\n--- entrada (passos) ---\n${LOG.join('\n')}\n--- obtido ---\n${JSON.stringify(obtido)}\n--- esperado ---\n${JSON.stringify(esperado)}`);
}
const log = (s) => LOG.push(s);
function guard(desc, f) { try { return f(); } catch (e) { if (e instanceof Fail) throw e; fail(`exceção em ${desc}: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`, 'exceção', 'sem exceção'); } }

function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const ri = (r, n) => Math.floor(r() * n);

let uc = 0;
const fresh = () => String.fromCharCode(0x4e00 + (uc++ % 20000));

function scenario(seed, nrep, steps, opts) {
  LOG = []; uc = 0;
  const r = rng(seed);
  log(`seed=${seed} réplicas=${nrep} passos=${steps}`);
  const reps = Array.from({ length: nrep }, (_, i) => new Replica('r' + i + (opts.idSalt ?? '')));
  const ops = [];              // {op, from}
  const inserted = new Set(), deleted = new Set();
  const snaps = [];
  const seen = reps.map(() => new Set());
  const own = reps.map(() => []);
  const deliver = (k, idx, tag) => {
    const op = clone(ops[idx].op);
    log(`r${k}.apply(${JSON.stringify(op)})${tag || ''}`);
    guard(`r${k}.apply`, () => reps[k].apply(op));
    seen[k].add(idx);
  };
  const T = (k) => guard(`r${k}.text`, () => reps[k].text());
  for (let s = 0; s < steps; s++) {
    const k = ri(r, nrep), rep = reps[k];
    const x = r();
    if (x < 0.55) {
      const before = T(k).split('');
      const mode = r();
      if (mode < 0.5) {
        const i = ri(r, before.length + 1), c = fresh();
        log(`r${k}.insert(${i}, ${JSON.stringify(c)})`);
        const op = guard('insert', () => rep.insert(i, c));
        if (op === null || typeof op !== 'object') fail('insert deve devolver objeto', op, 'objeto');
        ops.push({ op: clone(op), from: k }); own[k].push(ops.length - 1); seen[k].add(ops.length - 1); inserted.add(c);
        before.splice(i, 0, c);
      } else {
        const i = ri(r, before.length + 1), n = 1 + ri(r, 4);
        let str = ''; for (let j = 0; j < n; j++) str += fresh();
        log(`r${k}.insertText(${i}, ${JSON.stringify(str)})`);
        const res = guard('insertText', () => rep.insertText(i, str));
        if (!Array.isArray(res) || res.length !== n) fail('insertText deve devolver lista com 1 op por caractere', res, `array de ${n}`);
        for (const op of res) { ops.push({ op: clone(op), from: k }); own[k].push(ops.length - 1); seen[k].add(ops.length - 1); }
        for (const c of str) inserted.add(c);
        before.splice(i, 0, ...str);
      }
      const after = T(k);
      if (after !== before.join('')) fail('texto após inserção local difere de splice', after, before.join(''));
    } else if (x < 0.7) {
      const before = T(k).split('');
      if (!before.length) continue;
      const i = ri(r, before.length);
      log(`r${k}.delete(${i})`);
      const op = guard('delete', () => rep.delete(i));
      if (op === null || typeof op !== 'object') fail('delete deve devolver objeto', op, 'objeto');
      ops.push({ op: clone(op), from: k }); own[k].push(ops.length - 1); seen[k].add(ops.length - 1);
      deleted.add(before[i]); before.splice(i, 1);
      const after = T(k);
      if (after !== before.join('')) fail('texto após delete local difere de splice', after, before.join(''));
    } else if (ops.length) {
      // entrega fora de ordem (com possíveis duplicatas), inclusive de ops próprias
      const idx = ri(r, ops.length);
      const dup = r() < 0.3;
      if (!seen[k].has(idx) || dup) deliver(k, idx, dup ? ' [dup?]' : '');
    }
    if (r() < 0.2) snaps.push(T(k));
  }
  // entrega final: tudo, embaralhado, com duplicatas, a cada réplica
  const orders = [];
  for (let k = 0; k < nrep; k++) {
    let idxs = ops.map((_, i) => i);
    for (let j = 0; j < ops.length; j++) if (r() < 0.25) idxs.push(j);
    shuffle(idxs, r);
    if (opts.reverse && k === 0) idxs = ops.map((_, i) => i).reverse();
    orders.push(idxs);
    for (const idx of idxs) deliver(k, idx);
  }
  const texts = reps.map((_, k) => T(k));
  for (let k = 1; k < nrep; k++) if (texts[k] !== texts[0]) fail(`réplicas divergem (r0 vs r${k})`, texts[k], texts[0]);
  reps.forEach((rep, k) => { const p = guard('pending', () => rep.pending()); if (p !== 0) fail(`pending() deve ser 0 após entrega completa (r${k})`, p, 0); });
  // réplica nova, ordem totalmente diferente
  const nr = new Replica('novo' + seed);
  const ord = shuffle(ops.map((_, i) => i), r);
  log(`réplica nova recebe ops em ordem ${JSON.stringify(ord)} (ops numeradas na ordem de criação)`);
  log(`ops=${JSON.stringify(ops.map(o => o.op))}`);
  for (const idx of ord) guard('apply(nova)', () => nr.apply(clone(ops[idx].op)));
  if (nr.text() !== texts[0]) fail('réplica nova diverge', nr.text(), texts[0]);
  if (nr.pending() !== 0) fail('pending da nova != 0', nr.pending(), 0);
  // reaplicar tudo é no-op
  for (const o of ops.slice(0, 20)) guard('reapply', () => reps[0].apply(clone(o.op)));
  if (reps[0].text() !== texts[0]) fail('reaplicar operações duplicadas mudou o texto', reps[0].text(), texts[0]);
  // conjunto de caracteres
  const exp = [...inserted].filter((c) => !deleted.has(c)).sort().join('');
  const got = texts[0].split('').sort().join('');
  if (got !== exp) fail('conjunto de caracteres final != inseridos − removidos (reapareceu removido, perda ou duplicata)', texts[0], 'caracteres (ordenados): ' + exp);
  // ordem relativa preservada em relação a snapshots
  const pos = new Map([...texts[0]].map((c, i) => [c, i]));
  for (const sn of snaps) {
    let last = -1;
    for (const c of sn) { if (!pos.has(c)) continue; const p = pos.get(c); if (p < last) fail('ordem relativa de caracteres já visíveis foi alterada', texts[0], 'subsequência de ' + JSON.stringify(sn)); last = p; }
  }
}

function localModel(seed) {
  LOG = []; uc = 0; const r = rng(seed);
  const a = new Replica('solo' + seed); let m = [];
  log(`seed=${seed} modelo local`);
  const n = 5 + ri(r, 40);
  for (let s = 0; s < n; s++) {
    const x = r();
    if (x < 0.1) { // fora de faixa
      const bad = r() < 0.5 ? -1 - ri(r, 3) : m.length + 1 + ri(r, 3), which = ri(r, 3);
      log(`fora de faixa tipo ${which} idx=${bad} len=${m.length}`);
      const f = which === 0 ? () => a.insert(bad, 'z') : which === 1 ? () => a.delete(bad) : () => a.delete(m.length);
      let threw = null; try { f(); } catch (e) { threw = e; }
      if (!(threw instanceof RangeError)) fail('índice fora de faixa deve lançar RangeError', threw ? String(threw) : 'sem exceção', 'RangeError');
      if (a.text() !== m.join('')) fail('texto mudou após RangeError', a.text(), m.join(''));
    } else if (x < 0.2) {
      const i = ri(r, m.length + 1); log(`insertText(${i}, '')`);
      const res = guard('insertText vazio', () => a.insertText(i, ''));
      if (!Array.isArray(res) || res.length) fail('insertText("") deve devolver []', res, []);
    } else if (x < 0.65 || !m.length) {
      const i = ri(r, m.length + 1); const c = r() < 0.3 ? 'aé😀'[ri(r, 3)] : fresh();
      log(`insert(${i}, ${JSON.stringify(c)})`); guard('insert', () => a.insert(i, c)); m.splice(i, 0, c);
    } else if (x < 0.8) {
      const i = ri(r, m.length + 1); let str = ''; for (let j = 0; j < 1 + ri(r, 5); j++) str += fresh();
      log(`insertText(${i}, ${JSON.stringify(str)})`); const res = guard('insertText', () => a.insertText(i, str));
      if (!Array.isArray(res) || res.length !== str.length) fail('insertText: tamanho da lista', res?.length, str.length);
      m.splice(i, 0, ...str);
    } else { const i = ri(r, m.length); log(`delete(${i})`); guard('delete', () => a.delete(i)); m.splice(i, 1); }
    if (a.text() !== m.join('')) fail('texto difere do modelo (splice)', a.text(), m.join(''));
  }
  if (a.pending() !== 0) fail('pending de réplica local != 0', a.pending(), 0);
}

function pendingCase() {
  LOG = [];
  const a = new Replica('pa'); const ins = a.insertText(0, 'ab').map(clone); const del = clone(a.delete(0));
  const b = new Replica('pb');
  log(`ops: ${JSON.stringify([...ins, del])}; b recebe delete primeiro`);
  b.apply(clone(del));
  if (b.text() !== '') fail('delete antes do insert: texto deve ser vazio', b.text(), '');
  if (b.pending() < 1) fail('delete antes do insert deve ficar pendente', b.pending(), '>=1');
  b.apply(clone(del)); // duplicata pendente
  b.apply(ins[0]);
  b.apply(ins[0]);
  b.apply(ins[1]);
  if (b.text() !== 'b') fail('após dependências chegarem, delete aplicado', b.text(), 'b');
  if (b.pending() !== 0) fail('pending deve zerar', b.pending(), 0);
  // ordem totalmente invertida
  const c = new Replica('pc'); for (const o of [del, ...ins].reverse().concat([del])) c.apply(clone(o));
  if (c.text() !== 'b' || c.pending() !== 0) fail('ordem invertida', [c.text(), c.pending()], ['b', 0]);
}

// Sem intercalação: trechos concorrentes na mesma posição.
function interleave(seed) {
  LOG = []; uc = 0; const r = rng(seed);
  const n = 2 + ri(r, 3);
  const reps = Array.from({ length: n }, (_, i) => new Replica('i' + i));
  const base = r() < 0.3 ? '' : Array.from({ length: 1 + ri(r, 6) }, fresh).join('');
  const all = [];
  const bo = reps[0].insertText(0, base); log(`r0.insertText(0,${JSON.stringify(base)})`);
  for (const o of bo) for (let k = 1; k < n; k++) reps[k].apply(clone(o));
  const pos = ri(r, base.length + 1);
  const strs = [];
  for (let k = 0; k < n; k++) {
    let s = ''; const len = 1 + ri(r, 8); for (let j = 0; j < len; j++) s += fresh();
    strs.push(s); log(`r${k}.insertText(${pos}, ${JSON.stringify(s)})`);
    all.push(...reps[k].insertText(pos, s).map(clone));
  }
  // cada réplica recebe as ops alheias em ordem embaralhada (+dups)
  for (let k = 0; k < n; k++) {
    const mine = new Set(); 
    const lst = shuffle(all.map((o, i) => i), r); for (let j = 0; j < 5; j++) lst.push(ri(r, all.length));
    if (r() < 0.3) lst.reverse();
    log(`r${k} recebe ordem ${JSON.stringify(lst)} de ${JSON.stringify(all)}`);
    for (const i of lst) guard('apply', () => reps[k].apply(clone(all[i])));
  }
  const t = reps[0].text();
  for (let k = 1; k < n; k++) if (reps[k].text() !== t) fail('divergência', reps[k].text(), t);
  for (const s of strs) if (!t.includes(s)) fail('trecho concorrente não está inteiro/contíguo', t, `contém ${JSON.stringify(s)}`);
  if (!t.startsWith(base.slice(0, pos)) || !t.endsWith(base.slice(pos))) fail('base alterada', t, `prefixo ${base.slice(0, pos)} sufixo ${base.slice(pos)}`);
}

// Edições concorrentes em que o caractere âncora é removido
function anchorDeleted(seed) {
  LOG = []; uc = 0; const r = rng(seed);
  const a = new Replica('qa'), b = new Replica('qb');
  const base = Array.from({ length: 1 + ri(r, 5) }, fresh).join('');
  const bo = a.insertText(0, base).map(clone); for (const o of bo) b.apply(clone(o));
  const i = ri(r, base.length); const gone = base[i];
  log(`base ${base}; a.delete(${i}); b insere perto`);
  const d = clone(a.delete(i));
  const j = ri(r, base.length + 1); const bi = b.insertText(j, fresh() + fresh()).map(clone);
  const all = [d, ...bi]; shuffle(all, r);
  for (const o of all) a.apply(clone(o));
  b.apply(clone(d));
  if (a.text() !== b.text()) fail('divergência com âncora removida', a.text(), b.text());
  if (a.text().includes(gone)) fail('caractere removido reapareceu', a.text(), 'sem ' + gone);
  if (a.text().length !== base.length - 1 + 2) fail('tamanho', a.text().length, base.length + 1);
}

function perf() {
  LOG = ['desempenho: 4000 inserções aleatórias + 3 réplicas trocando ops'];
  const r = rng(99); const t = Date.now();
  const a = new Replica('pf'); let len = 0;
  for (let i = 0; i < 4000; i++) { a.insert(ri(r, len + 1), 'x'); len++; }
  const x = [new Replica('p1'), new Replica('p2'), new Replica('p3')]; const ops = [];
  for (let i = 0; i < 600; i++) { const k = ri(r, 3); const l = x[k].text().length; ops.push(x[k].insert(ri(r, l + 1), 'y')); if (i % 10 == 0) for (let q = 0; q < 3; q++) x[q].apply(ops[ri(r, ops.length)]); }
  for (const rep of x) for (const o of shuffle(ops.slice(), r)) rep.apply(o);
  if (x[0].text() !== x[1].text() || x[1].text() !== x[2].text()) fail('divergência no teste de desempenho', 'diferem', 'iguais');
  if (a.text().length !== 4000) fail('tamanho após 4000 inserções', a.text().length, 4000);
  if (Date.now() - t > 8000) fail('desempenho: lento demais', Date.now() - t + 'ms', '< 8000ms');
}

try {
  pendingCase();
  let seed = 1, it = 0;
  while (Date.now() - T0 < LIMIT) {
    const sz = Math.min(60, 2 + Math.floor(it / 20));
    localModel(seed * 7 + 1);
    interleave(seed * 13 + 5);
    anchorDeleted(seed * 17 + 3);
    scenario(seed, 1 + (it % 4), sz, { reverse: it % 3 === 0 });
    scenario(seed + 100000, 2 + (it % 3), sz + 5, { reverse: false });
    seed++; it++;
  }
  perf();
  console.log(`OK (${it} iterações)`);
} catch (e) {
  if (e instanceof Fail) { console.log(e.message); process.exit(1); }
  console.log('FALHA: erro inesperado no fuzzer/implementação', e && e.stack); process.exit(1);
}
