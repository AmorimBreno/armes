// Funções embutidas. Cada uma recebe (args, ctx); ctx.call(f, args) chama uma função Lume; ctx.print(linha) imprime.
import { RuntimeError } from './errors.js';
import { Builtin, formatValue, typeName, isMap, isCallable, truthy } from './values.js';

const NUM_RE = /^-?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/;

function need(cond, name) { if (!cond) throw new RuntimeError(`argumento inválido para ${name}`); }
const isList = Array.isArray;
const isStr = v => typeof v === 'string';
const isNum = v => typeof v === 'number';

function compareDefault(a, b) {
  if (isNum(a) && isNum(b)) return a - b;
  if (isStr(a) && isStr(b)) return a < b ? -1 : a > b ? 1 : 0;
  throw new RuntimeError('argumento inválido para sort');
}

const DEFS = {
  print(args, ctx) { ctx.print(args.map(a => formatValue(a)).join(' ')); return null; },
  len([x]) {
    if (isStr(x)) return [...x].length;
    if (isList(x)) return x.length;
    if (isMap(x)) return x.size;
    need(false, 'len');
  },
  str([x]) { return formatValue(x === undefined ? null : x); },
  num([x]) {
    if (isNum(x)) return x;
    if (isStr(x)) { const t = x.trim(); return NUM_RE.test(t) ? Number(t) : null; }
    return null;
  },
  type([x]) { return typeName(x === undefined ? null : x); },
  push([list, ...vals]) { need(isList(list), 'push'); list.push(...vals); return list; },
  pop([list]) { need(isList(list), 'pop'); return list.length ? list.pop() : null; },
  keys([m]) { need(isMap(m), 'keys'); return [...m.keys()]; },
  has([m, k]) { need(isMap(m) && isStr(k), 'has'); return m.has(k); },
  del([m, k]) {
    need(isMap(m) && isStr(k), 'del');
    if (!m.has(k)) return null;
    const v = m.get(k); m.delete(k); return v;
  },
  map([list, f], ctx) { need(isList(list) && isCallable(f), 'map'); return list.map(x => ctx.call(f, [x])); },
  filter([list, f], ctx) { need(isList(list) && isCallable(f), 'filter'); return list.filter(x => truthy(ctx.call(f, [x]))); },
  reduce(args, ctx) {
    const [list, f] = args;
    need(isList(list) && isCallable(f), 'reduce');
    let i = 0, acc;
    if (args.length >= 3) acc = args[2];
    else {
      if (!list.length) throw new RuntimeError('reduce de lista vazia');
      acc = list[0]; i = 1;
    }
    for (; i < list.length; i++) acc = ctx.call(f, [acc, list[i]]);
    return acc;
  },
  join([list, sep = '']) { need(isList(list) && isStr(sep), 'join'); return list.map(x => formatValue(x)).join(sep); },
  split([s, sep]) {
    need(isStr(s) && isStr(sep), 'split');
    return sep === '' ? [...s] : s.split(sep);
  },
  sort([list, cmp], ctx) {
    need(isList(list) && (cmp === undefined || cmp === null || isCallable(cmp)), 'sort');
    const copy = [...list];
    if (cmp === undefined || cmp === null) return copy.sort(compareDefault);
    return copy.sort((a, b) => {
      const r = ctx.call(cmp, [a, b]);
      need(isNum(r), 'sort');
      return r;
    });
  },
  upper([s]) { need(isStr(s), 'upper'); return s.toUpperCase(); },
  lower([s]) { need(isStr(s), 'lower'); return s.toLowerCase(); },
  abs([x]) { need(isNum(x), 'abs'); return Math.abs(x); },
  floor([x]) { need(isNum(x), 'floor'); return Math.floor(x); },
};

export const BUILTIN_NAMES = Object.keys(DEFS);

export function createBuiltins() {
  const out = new Map();
  for (const [name, fn] of Object.entries(DEFS)) out.set(name, new Builtin(name, fn));
  return out;
}
