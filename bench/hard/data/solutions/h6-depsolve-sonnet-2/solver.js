const pv = (v) => v.split('.').map(Number);

export function compareVersions(a, b) {
  const x = pv(a), y = pv(b);
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  }
  return 0;
}

const WILD = (s) => s === 'x' || s === 'X' || s === '*';

function parsePartial(s) {
  if (s === '') throw new TypeError('range inválido: ' + s);
  const parts = s.split('.');
  if (parts.length > 3) throw new TypeError('range inválido: ' + s);
  const out = [];
  let wild = false;
  for (const p of parts) {
    if (WILD(p)) { wild = true; continue; }
    if (wild || !/^\d+$/.test(p)) throw new TypeError('range inválido: ' + s);
    out.push(Number(p));
  }
  return out; // comprimento = n especificado
}

const ANY = [];
const NONE = [['<', [0, 0, 0]]];
const fill = (p) => [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];

function expand(op, str) {
  const p = parsePartial(str);
  const n = p.length;
  const f = fill(p);
  const nextUp = () => (n === 1 ? [p[0] + 1, 0, 0] : [p[0], p[1] + 1, 0]);
  switch (op) {
    case '': case '=':
      if (n === 0) return ANY;
      if (n === 3) return [['=', f]];
      return [['>=', f], ['<', nextUp()]];
    case '>':
      if (n === 0) return NONE;
      if (n === 3) return [['>', f]];
      return [['>=', nextUp()]];
    case '>=':
      return n === 0 ? ANY : [['>=', f]];
    case '<':
      return n === 0 ? NONE : [['<', f]];
    case '<=':
      if (n === 0) return ANY;
      if (n === 3) return [['<=', f]];
      return [['<', nextUp()]];
    case '~':
      if (n === 0) return ANY;
      return [['>=', f], ['<', n === 1 ? [p[0] + 1, 0, 0] : [p[0], p[1] + 1, 0]]];
    case '^': {
      if (n === 0) return ANY;
      let up;
      if (p[0] > 0 || n === 1) up = [p[0] + 1, 0, 0];
      else if (n === 2 || p[1] > 0) up = [0, p[1] + 1, 0];
      else up = [0, 0, p[2] + 1];
      return [['>=', f], ['<', up]];
    }
  }
  throw new TypeError('operador inválido');
}

function parseComparator(tok) {
  const m = /^(>=|<=|>|<|=|~|\^)?(.*)$/.exec(tok);
  return expand(m[1] ?? '', m[2]);
}

function upperOf(str) {
  const p = parsePartial(str);
  const n = p.length;
  if (n === 0) return ANY;
  if (n === 3) return [['<=', p]];
  return [['<', n === 1 ? [p[0] + 1, 0, 0] : [p[0], p[1] + 1, 0]]];
}

const cache = new Map();
function parseRange(range) {
  if (typeof range !== 'string') throw new TypeError('range inválido');
  let r = cache.get(range);
  if (r) return r;
  r = range.split('||').map((alt) => {
    const toks = alt.trim().split(/\s+/).filter(Boolean);
    const comps = [];
    for (let i = 0; i < toks.length; i++) {
      if (toks[i] === '-') throw new TypeError('range inválido: ' + range);
      if (toks[i + 1] === '-') {
        if (i + 2 >= toks.length) throw new TypeError('range inválido: ' + range);
        const lo = parsePartial(toks[i]);
        if (/^[<>=~^]/.test(toks[i]) || /^[<>=~^]/.test(toks[i + 2])) throw new TypeError('range inválido: ' + range);
        if (lo.length > 0) comps.push(['>=', fill(lo)]);
        comps.push(...upperOf(toks[i + 2]));
        i += 2;
      } else {
        comps.push(...parseComparator(toks[i]));
      }
    }
    return comps;
  });
  cache.set(range, r);
  return r;
}

function test(v, [op, w]) {
  const c = compareVersions(v.join('.'), w.join('.'));
  switch (op) {
    case '=': return c === 0;
    case '>': return c > 0;
    case '>=': return c >= 0;
    case '<': return c < 0;
    case '<=': return c <= 0;
  }
}

export function satisfies(version, range) {
  const alts = parseRange(range);
  const v = pv(version);
  return alts.some((comps) => comps.every((c) => test(v, c)));
}

export function maxSatisfying(versions, range) {
  parseRange(range);
  let best = null;
  for (const v of versions) {
    if (satisfies(v, range) && (best === null || compareVersions(v, best) > 0)) best = v;
  }
  return best;
}

export function solve(registry, roots) {
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // domínios ordenados do mais novo ao mais velho
  const dom = new Map();
  for (const p of Object.keys(registry)) {
    dom.set(p, Object.keys(registry[p]).sort((a, b) => compareVersions(b, a)));
  }
  const sat = (v, r) => satisfies(v, r);
  // poda: versões cujas dependências são impossíveis (ponto fixo)
  let changed = true;
  while (changed) {
    changed = false;
    for (const [p, vs] of dom) {
      const keep = vs.filter((v) => {
        const deps = registry[p][v] || {};
        return Object.keys(deps).every((d) => has(registry, d) && dom.get(d).some((x) => sat(x, deps[d])));
      });
      if (keep.length !== vs.length) { dom.set(p, keep); changed = true; }
    }
  }
  const assigned = new Map();
  const cons = new Map(); // pacote -> lista de ranges
  const addCons = (p, r) => { if (!cons.has(p)) cons.set(p, []); cons.get(p).push(r); };
  const cands = (p) => dom.get(p).filter((v) => cons.get(p).every((r) => sat(v, r)));

  for (const [p, r] of Object.entries(roots)) {
    if (!has(registry, p)) return null;
    addCons(p, r);
  }

  function rec() {
    let bestP = null, bestC = null;
    for (const p of cons.keys()) {
      if (assigned.has(p)) continue;
      const c = cands(p);
      if (c.length === 0) return false;
      if (bestC === null || c.length < bestC.length) { bestP = p; bestC = c; }
    }
    if (bestP === null) return true;
    for (const v of bestC) {
      const deps = registry[bestP][v] || {};
      let ok = true;
      const added = [];
      assigned.set(bestP, v);
      for (const [d, r] of Object.entries(deps)) {
        if (assigned.has(d)) {
          if (!sat(assigned.get(d), r)) { ok = false; break; }
        } else {
          addCons(d, r); added.push(d);
        }
      }
      if (ok) {
        // forward check
        for (const d of new Set(added)) if (!cons.get(d) || cands(d).length === 0) { ok = false; break; }
      }
      if (ok && rec()) return true;
      for (const d of added) {
        const l = cons.get(d); l.pop();
        if (l.length === 0) cons.delete(d);
      }
      assigned.delete(bestP);
    }
    return false;
  }
  if (!rec()) return null;
  const out = {};
  for (const [p, v] of assigned) out[p] = v;
  return out;
}
