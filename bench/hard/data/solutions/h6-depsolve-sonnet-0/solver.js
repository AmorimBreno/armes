const NUM = /^\d+$/;

function parseV(s) {
  if (typeof s !== 'string' || !/^\d+\.\d+\.\d+$/.test(s)) throw new TypeError(`versão inválida: ${s}`);
  return s.split('.').map(Number);
}
function cmp(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}
export function compareVersions(a, b) { return cmp(parseV(a), parseV(b)); }

function partial(s) {
  const parts = s.split('.');
  if (parts.length < 1 || parts.length > 3) throw new TypeError(`range inválido: ${s}`);
  const out = [null, null, null];
  let wild = false;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p === 'x' || p === 'X' || p === '*') { wild = true; continue; }
    if (!NUM.test(p) || wild) throw new TypeError(`range inválido: ${s}`);
    out[i] = Number(p);
  }
  return out;
}
const fill = (p) => [p[0], p[1] ?? 0, p[2] ?? 0];
const nextUp = (p) => (p[1] === null ? [p[0] + 1, 0, 0] : [p[0], p[1] + 1, 0]);
const GE = (v) => ({ op: '>=', v }), LT = (v) => ({ op: '<', v }), LE = (v) => ({ op: '<=', v }), GT = (v) => ({ op: '>', v });
const NONE = [{ op: '<', v: [0, 0, 0] }];

function comparator(tok) {
  const m = /^(>=|<=|>|<|=|~|\^)?(.*)$/.exec(tok);
  const op = m[1] || '';
  if (!m[2]) throw new TypeError(`range inválido: ${tok}`);
  const p = partial(m[2]);
  if (p[0] === null) {
    if (op === '>' || op === '<') return NONE;
    return [];
  }
  switch (op) {
    case '': case '=':
      return p[1] === null || p[2] === null ? [GE(fill(p)), LT(nextUp(p))] : [GE(fill(p)), LE(fill(p))];
    case '>':
      return p[2] !== null ? [GT(fill(p))] : [GE(nextUp(p))];
    case '>=': return [GE(fill(p))];
    case '<': return [LT(fill(p))];
    case '<=': return p[2] !== null ? [LE(fill(p))] : [LT(nextUp(p))];
    case '~': return [GE(fill(p)), LT(nextUp(p))];
    case '^': {
      let hi;
      if (p[0] > 0) hi = [p[0] + 1, 0, 0];
      else if (p[1] === null) hi = [1, 0, 0];
      else if (p[1] > 0) hi = [0, p[1] + 1, 0];
      else if (p[2] === null) hi = [0, 1, 0];
      else hi = [0, 0, p[2] + 1];
      return [GE(fill(p)), LT(hi)];
    }
  }
  throw new TypeError(`range inválido: ${tok}`);
}

function alternative(str) {
  const toks = str.trim().split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    if (toks[i + 1] === '-') {
      if (i + 2 >= toks.length) throw new TypeError(`range inválido: ${str}`);
      const lo = partial(toks[i]), hi = partial(toks[i + 2]);
      if (lo[0] !== null) out.push(GE(fill(lo)));
      if (hi[0] !== null) out.push(hi[2] !== null ? LE(fill(hi)) : LT(nextUp(hi)));
      i += 2;
    } else if (toks[i] === '-') {
      throw new TypeError(`range inválido: ${str}`);
    } else out.push(...comparator(toks[i]));
  }
  return out;
}

const parseCache = new Map();
function parseRange(range) {
  if (typeof range !== 'string') throw new TypeError('range deve ser string');
  let r = parseCache.get(range);
  if (!r) {
    r = range.split('||').map(alternative);
    parseCache.set(range, r);
  }
  return r;
}
function test(v, c) {
  const d = cmp(v, c.v);
  switch (c.op) {
    case '>': return d > 0;
    case '>=': return d >= 0;
    case '<': return d < 0;
    case '<=': return d <= 0;
  }
  return false;
}
export function satisfies(version, range) {
  const alts = parseRange(range);
  const v = parseV(version);
  return alts.some((a) => a.every((c) => test(v, c)));
}
export function maxSatisfying(versions, range) {
  let best = null, bv = null;
  for (const s of versions) {
    if (!satisfies(s, range)) continue;
    const v = parseV(s);
    if (bv === null || cmp(v, bv) > 0) { best = s; bv = v; }
  }
  return best;
}

export function solve(registry, roots) {
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const sorted = new Map(); // pkg -> versions desc
  const verList = (p) => {
    let l = sorted.get(p);
    if (!l) {
      l = has(registry, p) ? Object.keys(registry[p]).sort((a, b) => compareVersions(b, a)) : [];
      sorted.set(p, l);
    }
    return l;
  };
  const matchCache = new Map();
  const matching = (p, r) => {
    const k = p + '\0' + r;
    let s = matchCache.get(k);
    if (!s) { s = new Set(verList(p).filter((v) => satisfies(v, r))); matchCache.set(k, s); }
    return s;
  };

  const assigned = new Map();
  const cons = new Map(); // pkg -> array of ranges
  const domain = (p) => {
    const rs = cons.get(p) || [];
    return verList(p).filter((v) => rs.every((r) => matching(p, r).has(v)));
  };

  // validate roots
  const rootEntries = Object.entries(roots);
  for (const [p, r] of rootEntries) {
    parseRange(r);
    if (!has(registry, p)) return null;
  }
  for (const p of Object.keys(registry)) for (const v of Object.keys(registry[p])) {
    parseV(v);
    for (const r of Object.values(registry[p][v])) parseRange(r);
  }

  const pending = new Set();
  for (const [p, r] of rootEntries) {
    if (!cons.has(p)) cons.set(p, []);
    cons.get(p).push(r);
    pending.add(p);
  }
  for (const p of pending) if (domain(p).length === 0) return null;

  function rec() {
    if (pending.size === 0) return true;
    let pick = null, dom = null;
    for (const p of pending) {
      const d = domain(p);
      if (d.length === 0) return false;
      if (!dom || d.length < dom.length) { pick = p; dom = d; if (d.length === 1) break; }
    }
    pending.delete(pick);
    for (const v of dom) {
      const deps = Object.entries(registry[pick][v]);
      const pushed = [];
      const added = [];
      let ok = true;
      assigned.set(pick, v);
      for (const [d, r] of deps) {
        if (assigned.has(d)) {
          if (!satisfies(assigned.get(d), r)) { ok = false; break; }
          continue;
        }
        if (!cons.has(d)) cons.set(d, []);
        cons.get(d).push(r);
        pushed.push(d);
        if (!pending.has(d)) { pending.add(d); added.push(d); }
        if (domain(d).length === 0) { ok = false; break; }
      }
      if (ok && rec()) return true;
      for (const d of pushed) cons.get(d).pop();
      for (const d of added) pending.delete(d);
      assigned.delete(pick);
    }
    pending.add(pick);
    return false;
  }
  if (!rec()) return null;
  const out = {};
  for (const [p, v] of assigned) out[p] = v;
  return out;
}
