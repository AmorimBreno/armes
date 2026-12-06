// Funções embutidas. Ver TASK.md, seção 4.5.
// Cada função recebe (args, ctx): ctx.print, ctx.call(f, args), ctx.fail(msg).
import { Builtin, LumeFunction, formatValue, typeOf, isTruthy } from './values.js';

const NUM_RE = /^-?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/;
const isCallable = v => v instanceof LumeFunction || v instanceof Builtin;

export function makeBuiltins() {
  const bad = (c, name) => c.fail(`argumento inválido para ${name}`);

  const defs = {
    print(args, c) {
      c.print(args.map(a => formatValue(a)).join(' '));
      return null;
    },
    len(args, c) {
      const x = args[0];
      if (typeof x === 'string') return Array.from(x).length;
      if (Array.isArray(x)) return x.length;
      if (x instanceof Map) return x.size;
      throw bad(c, 'len');
    },
    str(args) {
      return formatValue(args[0]);
    },
    num(args) {
      const x = args[0];
      if (typeof x === 'number') return x;
      if (typeof x === 'string') {
        const t = x.trim();
        return NUM_RE.test(t) ? Number(t) : null;
      }
      return null;
    },
    type(args) {
      return typeOf(args[0]);
    },
    push(args, c) {
      const [list, ...vals] = args;
      if (!Array.isArray(list)) throw bad(c, 'push');
      list.push(...vals);
      return list;
    },
    pop(args, c) {
      const list = args[0];
      if (!Array.isArray(list)) throw bad(c, 'pop');
      return list.length ? list.pop() : null;
    },
    keys(args, c) {
      const m = args[0];
      if (!(m instanceof Map)) throw bad(c, 'keys');
      return [...m.keys()];
    },
    has(args, c) {
      const [m, k] = args;
      if (!(m instanceof Map)) throw bad(c, 'has');
      return m.has(k);
    },
    del(args, c) {
      const [m, k] = args;
      if (!(m instanceof Map)) throw bad(c, 'del');
      if (!m.has(k)) return null;
      const v = m.get(k);
      m.delete(k);
      return v;
    },
    map(args, c) {
      const [list, f] = args;
      if (!Array.isArray(list) || !isCallable(f)) throw bad(c, 'map');
      const out = [];
      for (const x of list.slice()) out.push(c.call(f, [x]));
      return out;
    },
    filter(args, c) {
      const [list, f] = args;
      if (!Array.isArray(list) || !isCallable(f)) throw bad(c, 'filter');
      const out = [];
      for (const x of list.slice()) if (isTruthy(c.call(f, [x]))) out.push(x);
      return out;
    },
    reduce(args, c) {
      const [list, f, ...rest] = args;
      if (!Array.isArray(list) || !isCallable(f)) throw bad(c, 'reduce');
      let acc;
      let start;
      if (rest.length > 0) {
        acc = rest[0];
        start = 0;
      } else {
        if (list.length === 0) throw c.fail('reduce de lista vazia');
        acc = list[0];
        start = 1;
      }
      const src = list.slice();
      for (let i = start; i < src.length; i++) acc = c.call(f, [acc, src[i]]);
      return acc;
    },
    join(args, c) {
      const [list, sep = ''] = args;
      if (!Array.isArray(list) || typeof sep !== 'string') throw bad(c, 'join');
      return list.map(x => formatValue(x)).join(sep);
    },
    split(args, c) {
      const [s, sep] = args;
      if (typeof s !== 'string' || typeof sep !== 'string') throw bad(c, 'split');
      return sep === '' ? Array.from(s) : s.split(sep);
    },
    sort(args, c) {
      const [list, cmp] = args;
      if (!Array.isArray(list)) throw bad(c, 'sort');
      const out = list.slice();
      if (args.length > 1) {
        if (!isCallable(cmp)) throw bad(c, 'sort');
        return out.sort((a, b) => {
          const r = c.call(cmp, [a, b]);
          if (typeof r !== 'number') throw c.fail('comparador deve devolver número em sort');
          return r;
        });
      }
      if (out.every(x => typeof x === 'number')) return out.sort((a, b) => a - b);
      if (out.every(x => typeof x === 'string')) return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      throw c.fail('itens não comparáveis em sort');
    },
    upper(args, c) {
      if (typeof args[0] !== 'string') throw bad(c, 'upper');
      return args[0].toUpperCase();
    },
    lower(args, c) {
      if (typeof args[0] !== 'string') throw bad(c, 'lower');
      return args[0].toLowerCase();
    },
    abs(args, c) {
      if (typeof args[0] !== 'number') throw bad(c, 'abs');
      return Math.abs(args[0]);
    },
    floor(args, c) {
      if (typeof args[0] !== 'number') throw bad(c, 'floor');
      return Math.floor(args[0]);
    },
  };

  const out = new Map();
  for (const [name, fn] of Object.entries(defs)) out.set(name, new Builtin(name, fn));
  return out;
}
