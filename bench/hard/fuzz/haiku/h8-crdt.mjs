// fuzz/fuzz.mjs — fuzzer determinístico para a especificação do CRDT de texto (src/rga.js).
//
//   node fuzz/fuzz.mjs                              testa src/rga.js
//   FUZZ_IMPL=/caminho/impl.js node fuzz/fuzz.mjs   testa outra implementação com a mesma interface
//
// Saída 0: tudo conferiu. Saída 1: imprime o primeiro contraexemplo, já reduzido, com entrada/obtido/esperado.
// Semente fixa, PRNG próprio, sem dependências. A execução roda num worker thread: se a implementação
// travar, o processo principal reporta falha em vez de congelar.
//
// Oráculos (só o que a especificação determina):
//  - texto de uma réplica após insert/delete/insertText local = splice do texto visível anterior;
//  - índices fora de [0, length] / [0, length) lançam RangeError e não mudam o texto;
//  - sem concorrência (cada réplica sincronizada antes de editar) o texto é o modelo sequencial (splice);
//  - após entregar tudo (com duplicatas e em qualquer ordem): convergência, pending() === 0;
//  - com caracteres únicos: texto final = inseridos − removidos, sem repetição; removido nunca volta;
//  - apply repetido / de operação própria não muda texto nem pending();
//  - trechos de insertText concorrentes na mesma posição ficam contíguos, um após o outro.

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const SEMENTE = 0x5eed2026;
const CENARIOS = 2000;
const ORCAMENTO_MS = 10000; // deixa de gerar cenários depois disso (só se nada tiver falhado)
const LIMITE_MS = 18000;    // sem resposta até aqui = travamento = falha

const IDS = ['a', 'b', 'ab', 'a:1', 'alice', 'A', '1', 'a1', 'zz'];
const ALFA = ['a', 'b', 'c', 'é', ' ', '\u0000'];

let Replica; // carregada no worker

// ---------------- utilidades ----------------
class Falha extends Error {
  constructor(check, obtido, esperado) {
    super(check);
    this.check = check;
    this.obtido = obtido;
    this.esperado = esperado;
  }
}
const mostra = (x) => (x === undefined ? 'undefined' : JSON.stringify(x));
const copia = (op) => JSON.parse(JSON.stringify(op));
function norm(op) {
  if (op === null || typeof op !== 'object') {
    throw new Falha('operação devolvida deve ser um objeto JSON', mostra(op), 'objeto');
  }
  const s = JSON.stringify(op);
  if (typeof s !== 'string') throw new Falha('operação não serializável em JSON', String(op), 'JSON');
  return JSON.parse(s);
}
function toFalha(e) {
  if (e instanceof Falha) return e;
  return new Falha('exceção inesperada', `${e && e.name}: ${e && e.message}`, 'nenhuma exceção');
}
function eq(obtido, esperado, check) {
  if (obtido !== esperado) throw new Falha(check, mostra(obtido), mostra(esperado));
}
function esperaRangeError(fn, desc) {
  let erro = null;
  try { fn(); } catch (e) { erro = e; }
  if (!(erro instanceof RangeError)) {
    throw new Falha(`${desc}: deve lançar RangeError`, erro ? `lançou ${erro.name}: ${erro.message}` : 'não lançou', 'RangeError');
  }
}
function prng(semente) {
  let a = semente | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rint = (rng, n) => Math.floor(rng() * n);
const escolhe = (rng, arr) => arr[rint(rng, arr.length)];
function embaralha(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rint(rng, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// L operações: sem semente = ordem reversa (pior caso causal); com semente = embaralhada + 2 duplicatas
function ordemEntrega(L, semente) {
  if (semente === undefined) return Array.from({ length: L }, (_, k) => L - 1 - k);
  const rng = prng(semente);
  const ord = embaralha(rng, Array.from({ length: L }, (_, k) => k));
  if (L > 0) for (let d = 0; d < 2; d++) ord.splice(rint(rng, ord.length + 1), 0, rint(rng, L));
  return ord;
}
function permutacoes(a) {
  if (a.length <= 1) return [a];
  const out = [];
  a.forEach((x, i) => {
    for (const p of permutacoes([...a.slice(0, i), ...a.slice(i + 1)])) out.push([x, ...p]);
  });
  return out;
}
function anuncia(obj) {
  parentPort.postMessage({ type: 'start', entrada: JSON.stringify(obj) });
}

// ---------------- roteiros dirigidos (casos da especificação) ----------------
const DIRIGIDOS = [
  ['estado inicial', () => {
    const a = new Replica('a');
    eq(a.text(), '', 'text() de réplica vazia');
    eq(a.pending(), 0, 'pending() de réplica nova');
  }],
  ['índices fora do intervalo lançam RangeError', () => {
    const a = new Replica('a');
    esperaRangeError(() => a.insert(-1, 'x'), 'insert(-1) em vazio');
    esperaRangeError(() => a.insert(1, 'x'), 'insert(1) em vazio');
    esperaRangeError(() => a.delete(0), 'delete(0) em vazio');
    esperaRangeError(() => a.delete(-1), 'delete(-1) em vazio');
    eq(a.text(), '', 'texto depois dos erros');
    a.insert(0, 'x');
    esperaRangeError(() => a.insert(2, 'y'), 'insert(2) com 1 caractere');
    esperaRangeError(() => a.delete(1), 'delete(1) com 1 caractere');
    a.insert(1, 'y');
    eq(a.text(), 'xy', 'texto após inserções válidas');
  }],
  ['insertText vazio devolve []', () => {
    const a = new Replica('a');
    const ops = a.insertText(0, '');
    if (!Array.isArray(ops) || ops.length !== 0) throw new Falha('insertText(0, "") deve devolver []', mostra(ops), '[]');
    eq(a.text(), '', 'texto após insertText vazio');
  }],
  ['insertText: uma operação por caractere, na ordem', () => {
    const a = new Replica('a');
    const ops = a.insertText(0, 'olá');
    eq(ops.length, 3, 'número de operações de insertText("olá")');
    const b = new Replica('b');
    for (const op of ops) b.apply(copia(op));
    eq(b.text(), 'olá', 'aplicar as operações de insertText em ordem');
    eq(b.pending(), 0, 'pending() após aplicar em ordem');
  }],
  ['insertText aplicado em ordem reversa converge', () => {
    const a = new Replica('a'), b = new Replica('b');
    const ops = a.insertText(0, 'hello');
    for (const o of [...ops].reverse()) b.apply(copia(o));
    eq(b.text(), 'hello', 'texto com operações em ordem reversa');
    eq(b.pending(), 0, 'pending() com operações em ordem reversa');
  }],
  ['exemplo do enunciado', () => {
    const a = new Replica('a'), b = new Replica('b');
    for (const o of a.insertText(0, 'hi')) b.apply(copia(o));
    const oa = a.insert(2, '!'), ob = b.insert(0, '>');
    b.apply(copia(oa));
    a.apply(copia(ob));
    eq(a.text(), '>hi!', 'texto de a');
    eq(b.text(), '>hi!', 'texto de b');
  }],
  ['intenção local (como splice)', () => {
    const a = new Replica('a');
    a.insertText(0, 'abc');
    a.insert(1, 'X');
    a.delete(0);
    eq(a.text(), 'Xbc', 'abc → aXbc → Xbc');
  }],
  ['delete antes do insert fica pendente', () => {
    const a = new Replica('a'), b = new Replica('b');
    const op1 = a.insert(0, 'x');
    const op2 = a.delete(0);
    b.apply(copia(op2));
    eq(b.text(), '', 'texto após delete antecipado');
    eq(b.pending(), 1, 'pending() com um delete esperando o insert');
    b.apply(copia(op1));
    eq(b.text(), '', 'texto após chegar insert e delete');
    eq(b.pending(), 0, 'pending() no fim');
  }],
  ['apply repetido e de operação própria não mudam nada', () => {
    const a = new Replica('a'), b = new Replica('b');
    const op = a.insert(0, 'x');
    b.apply(copia(op));
    b.apply(copia(op));
    eq(b.text(), 'x', 'texto após apply repetido');
    eq(b.pending(), 0, 'pending() após apply repetido');
    a.apply(copia(op));
    eq(a.text(), 'x', 'texto após apply da própria operação');
    eq(a.pending(), 0, 'pending() após apply da própria operação');
    const op2 = a.delete(0);
    const c = new Replica('c');
    c.apply(copia(op2));
    c.apply(copia(op2));
    eq(c.pending(), 1, 'pending() com o mesmo delete recebido duas vezes');
    c.apply(copia(op));
    eq(c.text(), '', 'texto após chegar o insert');
    eq(c.pending(), 0, 'pending() após chegar o insert');
  }],
  ['caractere removido não reaparece com inserção concorrente na âncora', () => {
    const a = new Replica('a'), b = new Replica('b');
    const opX = a.insert(0, 'x');
    b.apply(copia(opX));
    const opD = a.delete(0);
    const opZ = b.insert(1, 'z');
    a.apply(copia(opZ));
    b.apply(copia(opD));
    eq(a.text(), 'z', 'texto de a');
    eq(b.text(), 'z', 'texto de b');
  }],
  ['blocos concorrentes no vazio não se intercalam', () => {
    const a = new Replica('a'), b = new Replica('b');
    const oa = a.insertText(0, 'ab'), ob = b.insertText(0, 'cd');
    for (const o of oa) b.apply(copia(o));
    for (const o of ob) a.apply(copia(o));
    const t = a.text();
    if (t !== 'abcd' && t !== 'cdab') throw new Falha('blocos concorrentes devem ficar contíguos', mostra(t), '"abcd" ou "cdab"');
    eq(b.text(), t, 'convergência');
  }],
  ['blocos concorrentes com texto base', () => {
    const a = new Replica('a'), b = new Replica('b');
    for (const o of a.insertText(0, 'XY')) b.apply(copia(o));
    const oa = a.insertText(1, 'ab'), ob = b.insertText(1, 'cd');
    for (const o of oa) b.apply(copia(o));
    for (const o of ob) a.apply(copia(o));
    const t = a.text();
    if (t !== 'XabcdY' && t !== 'XcdabY') throw new Falha('blocos concorrentes na mesma posição devem ficar contíguos', mostra(t), '"XabcdY" ou "XcdabY"');
    eq(b.text(), t, 'convergência');
  }],
  ['inserções concorrentes no início (ids com prefixo)', () => {
    const a = new Replica('a'), b = new Replica('ab');
    const oa = a.insert(0, 'x'), ob = b.insert(0, 'y');
    b.apply(copia(oa));
    a.apply(copia(ob));
    eq(b.text(), a.text(), 'convergência');
    if (a.text() !== 'xy' && a.text() !== 'yx') throw new Falha('dois caracteres concorrentes devem estar ambos presentes', mostra(a.text()), '"xy" ou "yx"');
    eq(a.pending(), 0, 'pending() de a');
    eq(b.pending(), 0, 'pending() de b');
  }],
];

// ---------------- cenários com réplicas (modo 'serial' e 'concorrente') ----------------
function novoEstado(h) {
  const reps = h.ids.map((id) => new Replica(id));
  return {
    h, serial: h.modo === 'serial', uniq: h.uniq, reps,
    log: [],                          // {op, origem, tipo: 'ins'|'del', ch}
    aplic: h.ids.map(() => new Set()), // índices do log já entregues (ou próprios) a cada réplica
    insIdx: new Map(), dels: [], ins: new Set(), rem: new Set(),
    modelo: '',                       // texto sequencial (só modo serial)
    nxt: 0,                           // contador de caracteres únicos
  };
}
function registra(st, op, origem, tipo, ch) {
  const k = st.log.length;
  st.log.push({ op, origem, tipo, ch });
  st.aplic[origem].add(k);
  if (tipo === 'ins') { st.insIdx.set(ch, k); st.ins.add(ch); }
  else { st.dels.push(k); st.rem.add(ch); }
}
function conf(st, r, esperado, check) {
  eq(st.reps[r].text(), esperado, `${check} (réplica ${st.h.ids[r]})`);
}
// entrega do log[k] à réplica `to` (com cópia), com todas as checagens por operação
function entrega(st, to, k) {
  const ent = st.log[k];
  const rep = st.reps[to];
  const nome = st.h.ids[to];
  const antes = rep.text();
  const pAntes = rep.pending();
  rep.apply(copia(ent.op));
  st.aplic[to].add(k);
  const p = rep.pending();
  if (!Number.isInteger(p) || p < 0) throw new Falha(`pending() deve ser inteiro não negativo (${nome})`, mostra(p), 'inteiro ≥ 0');
  if (ent.origem === to && (rep.text() !== antes || p !== pAntes)) {
    throw new Falha(`apply de operação própria não muda nada (${nome})`, mostra({ texto: rep.text(), pending: p }), mostra({ texto: antes, pending: pAntes }));
  }
  const t1 = rep.text();
  rep.apply(copia(ent.op));
  if (rep.text() !== t1 || rep.pending() !== p) {
    throw new Falha(`apply repetido deve ser idempotente (${nome})`, mostra({ texto: rep.text(), pending: rep.pending() }), mostra({ texto: t1, pending: p }));
  }
  monotonia(st, to);
}
// caractere removido (com inserção e remoção já entregues) nunca pode aparecer de novo
function monotonia(st, to) {
  if (!st.uniq) return;
  const txt = st.reps[to].text();
  const vis = new Set(txt);
  for (const d of st.dels) {
    if (!st.aplic[to].has(d)) continue;
    const ch = st.log[d].ch;
    const ik = st.insIdx.get(ch);
    if (ik === undefined || !st.aplic[to].has(ik)) continue;
    if (vis.has(ch)) throw new Falha(`caractere removido reapareceu (${st.h.ids[to]})`, mostra(txt), `texto sem ${mostra(ch)}`);
  }
}
function sincroniza(st, to, semente) {
  for (const k of ordemEntrega(st.log.length, semente)) entrega(st, to, k);
  const rep = st.reps[to];
  const nome = st.h.ids[to];
  if (rep.pending() !== 0) throw new Falha(`após receber todas as operações, pending() deve ser 0 (${nome})`, mostra(rep.pending()), '0');
  if (st.serial) eq(rep.text(), st.modelo, `sem concorrência, a réplica ${nome} deve ter o texto sequencial`);
}
function local(st, s) {
  if (st.serial) sincroniza(st, s.r, 1000 + st.log.length); // sem concorrência: sincroniza antes de editar
  const rep = st.reps[s.r];
  const antes = st.serial ? st.modelo : rep.text();
  const n = antes.length;
  if (s.t === 'txt') {
    if (s.i < 0 || s.i > n) return; // índice de insertText não especificado fora do intervalo: não testa
    const ops = rep.insertText(s.i, s.s);
    if (!Array.isArray(ops)) throw new Falha('insertText deve devolver a lista de operações', mostra(ops), 'array');
    if (ops.length !== s.s.length) throw new Falha('insertText deve devolver uma operação por caractere', mostra(ops.length), mostra(s.s.length));
    const esp = antes.slice(0, s.i) + s.s + antes.slice(s.i);
    conf(st, s.r, esp, 'insertText local preserva a intenção');
    ops.forEach((op, q) => registra(st, norm(op), s.r, 'ins', s.s[q]));
    st.modelo = esp;
    return;
  }
  if (s.t === 'ins') {
    if (s.i < 0 || s.i > n) {
      esperaRangeError(() => rep.insert(s.i, s.c), `insert(${s.i}) em texto de tamanho ${n}`);
      conf(st, s.r, antes, 'após RangeError o texto não muda');
      return;
    }
    const op = norm(rep.insert(s.i, s.c));
    const esp = antes.slice(0, s.i) + s.c + antes.slice(s.i);
    conf(st, s.r, esp, 'insert local preserva a intenção');
    registra(st, op, s.r, 'ins', s.c);
    st.modelo = esp;
    return;
  }
  // del
  if (s.i < 0 || s.i >= n) {
    esperaRangeError(() => rep.delete(s.i), `delete(${s.i}) em texto de tamanho ${n}`);
    conf(st, s.r, antes, 'após RangeError o texto não muda');
    return;
  }
  const ch = antes[s.i];
  const op = norm(rep.delete(s.i));
  const esp = antes.slice(0, s.i) + antes.slice(s.i + 1);
  conf(st, s.r, esp, 'delete local remove o caractere do índice');
  registra(st, op, s.r, 'del', ch);
  st.modelo = esp;
}
function exec(st, s) {
  if (s.t === 'dlv') { if (s.k < st.log.length) entrega(st, s.to, s.k); return; }
  if (s.t === 'sync') { sincroniza(st, s.to, s.seed); return; }
  local(st, s);
}
function finaliza(st) {
  st.reps.forEach((_, r) => sincroniza(st, r, 7919 * (r + 1) + st.log.length));
  st.reps.forEach((_, r) => sincroniza(st, r)); // segunda rodada: reversa, tudo de novo (duplicatas)
  const ref = st.reps[0].text();
  st.reps.forEach((rep, r) => {
    eq(rep.text(), ref, `convergência: réplica ${st.h.ids[r]} diverge de ${st.h.ids[0]}`);
  });
  if (st.uniq) {
    const esperado = [...st.ins].filter((c) => !st.rem.has(c)).sort().join('');
    const obtido = [...ref].sort().join('');
    eq(obtido, esperado, 'texto final = caracteres inseridos menos removidos (sem repetição)');
  }
}
// gera o próximo passo a partir do estado atual (valores concretos são gravados no roteiro)
function proximoPasso(rng, st) {
  const L = st.h.ids.length;
  const r = rint(rng, L);
  const car = () => (st.uniq ? String.fromCharCode(0x4e00 + st.nxt++) : escolhe(rng, ALFA));
  const sorte = st.serial ? 0 : rng();
  if (st.serial || sorte < 0.5 || st.log.length === 0) {
    const n = st.serial ? st.modelo.length : st.reps[r].text().length;
    const q = rng();
    if (q < 0.5) {
      const z = rng();
      let i;
      if (z < 0.06) i = rng() < 0.5 ? -1 : n + 1;      // inválido: deve lançar RangeError
      else if (z < 0.26) i = 0;
      else if (z < 0.46) i = n;
      else i = rint(rng, n + 1);
      return { t: 'ins', r, i, c: car() };
    }
    if (q < 0.8) {
      let i;
      if (n === 0) i = rng() < 0.5 ? 0 : -1;             // vazio: índice inválido
      else if (rng() < 0.06) i = rng() < 0.5 ? -1 : n;   // inválido
      else i = rint(rng, n);
      return { t: 'del', r, i };
    }
    let s = '';
    const tam = rng() < 0.1 ? 0 : 1 + rint(rng, 4);
    for (let k = 0; k < tam; k++) s += car();
    return { t: 'txt', r, i: rint(rng, n + 1), s };
  }
  if (sorte < 0.9) {
    return { t: 'dlv', to: r, k: rng() < 0.3 ? st.log.length - 1 : rint(rng, st.log.length) };
  }
  return { t: 'sync', to: r, seed: rint(rng, 1e9) };
}

// roda um cenário gerado passo a passo (o gerador lê o estado real das réplicas)
function rodaGerado(h, rng, nPassos) {
  const steps = [];
  try {
    const st = novoEstado(h);
    for (let n = 0; n < nPassos; n++) {
      const s = proximoPasso(rng, st);
      steps.push(s);
      anuncia({ ...h, steps });
      exec(st, s);
    }
    finaliza(st);
    return { steps, falha: null };
  } catch (e) {
    return { steps, falha: toFalha(e) };
  }
}
// reexecução determinística de um roteiro (usada na redução)
function roda(h) {
  anuncia(h);
  try {
    const st = novoEstado(h);
    for (const s of h.steps) exec(st, s);
    finaliza(st);
    return null;
  } catch (e) {
    return toFalha(e);
  }
}
// redução: remove passos enquanto a falha continuar
function minimizaSteps(h, falha) {
  let cur = h.steps, f = falha, mudou = true;
  while (mudou) {
    mudou = false;
    for (let k = cur.length - 1; k >= 0; k--) {
      const cand = cur.slice(0, k).concat(cur.slice(k + 1));
      const g = roda({ ...h, steps: cand });
      if (g) { cur = cand; f = g; mudou = true; }
    }
  }
  return { h: { ...h, steps: cur }, falha: f };
}

// ---------------- cenários de blocos concorrentes (intercalação) ----------------
function rodaBlocos(h) {
  anuncia(h);
  try {
    const reps = h.ids.map((id) => new Replica(id));
    const opsBase = reps[0].insertText(0, h.base).map(norm);
    if (opsBase.length !== h.base.length) throw new Falha('insertText deve devolver uma operação por caractere', mostra(opsBase.length), mostra(h.base.length));
    for (const op of opsBase) reps.forEach((rep) => rep.apply(copia(op)));
    reps.forEach((rep, r) => eq(rep.text(), h.base, `documento base na réplica ${h.ids[r]}`));
    const todas = [];
    reps.forEach((rep, k) => {
      const s = h.blocos[k];
      const ops = rep.insertText(h.p, s);
      if (!Array.isArray(ops) || ops.length !== s.length) throw new Falha('insertText deve devolver uma operação por caractere', mostra(Array.isArray(ops) ? ops.length : ops), mostra(s.length));
      eq(rep.text(), h.base.slice(0, h.p) + s + h.base.slice(h.p), `insertText concorrente, localmente (${h.ids[k]})`);
      for (const o of ops) todas.push(norm(o));
    });
    reps.forEach((rep, r) => {
      for (const k of ordemEntrega(todas.length, 500 + r)) rep.apply(copia(todas[k]));
      eq(rep.pending(), 0, `pending() após receber tudo (${h.ids[r]})`);
    });
    const ref = reps[0].text();
    reps.forEach((rep, r) => eq(rep.text(), ref, `convergência de blocos: ${h.ids[r]} vs ${h.ids[0]}`));
    const esq = h.base.slice(0, h.p), dir = h.base.slice(h.p);
    const cands = permutacoes(h.blocos.map((_, k) => k)).map((p) => esq + p.map((k) => h.blocos[k]).join('') + dir);
    if (!cands.includes(ref)) {
      throw new Falha('trechos concorrentes devem ficar contíguos, um após o outro (sem intercalar)', mostra(ref), mostra(cands));
    }
    return null;
  } catch (e) {
    return toFalha(e);
  }
}
function reducoesBlocos(h) {
  const out = [];
  if (h.blocos.length > 2) {
    h.blocos.forEach((_, k) => out.push({ ...h, ids: h.ids.filter((_, j) => j !== k), blocos: h.blocos.filter((_, j) => j !== k) }));
  }
  h.blocos.forEach((s, k) => {
    if (s.length) out.push({ ...h, blocos: h.blocos.map((t, j) => (j === k ? t.slice(0, -1) : t)) });
  });
  if (h.base.length) out.push({ ...h, base: h.base.slice(0, -1), p: Math.min(h.p, h.base.length - 1) });
  if (h.p > 0) out.push({ ...h, p: h.p - 1 });
  return out;
}
function minimizaBlocos(h, falha) {
  let cur = h, f = falha, mudou = true;
  while (mudou) {
    mudou = false;
    for (const c of reducoesBlocos(cur)) {
      const g = rodaBlocos(c);
      if (g) { cur = c; f = g; mudou = true; break; }
    }
  }
  return { h: cur, falha: f };
}

// ---------------- geração de cabeçalhos ----------------
function geraCabecalho(rng) {
  const q = rng();
  const modo = q < 0.2 ? 'blocos' : q < 0.5 ? 'serial' : 'concorrente';
  const uniq = rng() < 0.75;
  const ids = embaralha(rng, IDS).slice(0, 2 + rint(rng, 3));
  if (modo !== 'blocos') return { modo, uniq, ids };
  let nx = 0;
  const car = () => (uniq ? String.fromCharCode(0x4e00 + nx++) : escolhe(rng, ALFA));
  const str = (max) => {
    let s = '';
    const n = rint(rng, max + 1);
    for (let k = 0; k < n; k++) s += car();
    return s;
  };
  const base = str(6);
  return { modo, uniq, ids, base, p: rint(rng, base.length + 1), blocos: ids.map(() => str(4)) };
}

// ---------------- casos dirigidos + laço principal (worker) ----------------
function reportaFalha(h, f) {
  parentPort.postMessage({ type: 'fail', check: f.check, entrada: JSON.stringify(h), obtido: f.obtido, esperado: f.esperado });
}
async function trabalhador() {
  let entrada = '(carregando src)';
  try {
    const mod = await import(workerData.impl);
    if (typeof mod.Replica !== 'function') {
      throw new Falha('o módulo deve exportar a classe Replica', String(mod.Replica), 'function');
    }
    Replica = mod.Replica;
    for (const [nome, fn] of DIRIGIDOS) {
      entrada = nome;
      anuncia({ caso: nome });
      fn();
    }
    const rng = prng(SEMENTE);
    const t0 = Date.now();
    let cenarios = 0, passos = 0;
    for (let idx = 0; idx < CENARIOS && Date.now() - t0 < ORCAMENTO_MS; idx++) {
      const h = geraCabecalho(rng);
      cenarios++;
      if (h.modo === 'blocos') {
        const f = rodaBlocos(h);
        if (f) {
          const r = minimizaBlocos(h, f);
          return reportaFalha(r.h, r.falha);
        }
      } else {
        const g = rodaGerado(h, rng, 4 + rint(rng, 26));
        passos += g.steps.length;
        if (g.falha) {
          const r = minimizaSteps({ ...h, steps: g.steps }, g.falha);
          return reportaFalha(r.h, r.falha);
        }
      }
    }
    parentPort.postMessage({ type: 'ok', cenarios, passos, ms: Date.now() - t0 });
  } catch (e) {
    const f = toFalha(e);
    parentPort.postMessage({ type: 'fail', check: f.check, entrada, obtido: f.obtido, esperado: f.esperado });
  }
}

// ---------------- processo principal ----------------
function relatorio(r) {
  return `FALHA: ${r.check}\nentrada: ${r.entrada}\nobtido: ${r.obtido}\nesperado: ${r.esperado}`;
}
function principal() {
  const impl = process.env.FUZZ_IMPL
    ? pathToFileURL(resolve(process.env.FUZZ_IMPL)).href
    : new URL('../src/rga.js', import.meta.url).href;
  const w = new Worker(fileURLToPath(import.meta.url), { workerData: { impl } });
  let ultima = '(nenhum cenário iniciado)';
  let fim = false;
  const acaba = (codigo, texto) => {
    if (fim) return;
    fim = true;
    clearTimeout(relogio);
    process.stdout.write(texto + '\n');
    process.exitCode = codigo;
    w.terminate();
  };
  const relogio = setTimeout(() => acaba(1, relatorio({
    check: `travamento: sem resposta em ${LIMITE_MS} ms`,
    entrada: ultima, obtido: 'o cenário não terminou', esperado: 'terminar dentro do limite',
  })), LIMITE_MS);
  w.on('message', (m) => {
    if (m.type === 'start') ultima = m.entrada;
    else if (m.type === 'ok') acaba(0, `OK: ${m.cenarios} cenários (${m.passos} passos gerados), casos dirigidos e blocos incluídos, sem contraexemplo (${m.ms} ms).`);
    else if (m.type === 'fail') acaba(1, relatorio(m));
  });
  w.on('error', (e) => acaba(1, relatorio({
    check: 'exceção não capturada', entrada: ultima, obtido: String((e && e.stack) || e), esperado: 'nenhuma exceção',
  })));
  w.on('exit', () => acaba(1, relatorio({
    check: 'worker terminou sem relatório', entrada: ultima, obtido: '(nenhuma saída)', esperado: 'OK ou FALHA',
  })));
}

if (isMainThread) principal();
else trabalhador();
