const parseV = (s) => {
  if (typeof s !== 'string' || !/^\d+\.\d+\.\d+$/.test(s)) throw new TypeError('versão inválida: ' + s);
  return s.split('.').map(Number);
};
const cmp = (a, b) => {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
};
export function compareVersions(a, b) { return cmp(parseV(a), parseV(b)); }

const isWild = (s) => s === 'x' || s === 'X' || s === '*';
function parsePartial(s) {
  if (s === '') throw new TypeError('range inválido');
  const parts = s.split('.');
  if (parts.length > 3) throw new TypeError('range inválido: ' + s);
  const out = [null, null, null];
  let wild = false;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (wild || isWild(p)) { if (!isWild(p) && !/^\d+$/.test(p)) throw new TypeError('range inválido: ' + s); wild = true; continue; }
    if (!/^\d+$/.test(p)) throw new TypeError('range inválido: ' + s);
    out[i] = Number(p);
  }
  return out;
}
const NONE = [{ op: '<', v: [0, 0, 0] }];
const lo = (v) => ({ op: '>=', v });
const lt = (v) => ({ op: '<', v });

function comparator(op, s) {
  const [M, m, p] = parsePartial(s);
  if (M === null) return (op === '>' || op === '<') ? NONE : [];
  const z = (x) => x ?? 0;
  const full = [M, z(m), z(p)];
  const nextMinor = [M, z(m) + 1, 0];
  const nextMajor = [M + 1, 0, 0];
  switch (op) {
    case '': case '=':
      if (p !== null) return [{ op: '=', v: full }];
      return [lo(full), lt(m === null ? nextMajor : nextMinor)];
    case '>':
      if (p !== null) return [{ op: '>', v: full }];
      return [lo(m === null ? nextMajor : nextMinor)];
    case '>=': return [lo(full)];
    case '<': return [lt(full)];
    case '<=':
      if (p !== null) return [{ op: '<=', v: full }];
      return [lt(m === null ? nextMajor : nextMinor)];
    case '~': return [lo(full), lt(m === null ? nextMajor : nextMinor)];
    case '^': {
      let up;
      if (M > 0 || m === null) up = nextMajor;
      else if (m > 0 || p === null) up = nextMinor;
      else up = [0, 0, p + 1];
      return [lo(full), lt(up)];
    }
  }
  throw new TypeError('operador inválido');
}
function hyphen(a, b) {
  const [M1, m1, p1] = parsePartial(a);
  const out = [];
  if (M1 !== null) out.push(lo([M1, m1 ?? 0, p1 ?? 0]));
  const [M, m, p] = parsePartial(b);
  if (M === null) return out;
  if (p !== null) out.push({ op: '<=', v: [M, m, p] });
  else if (m !== null) out.push(lt([M, m + 1, 0]));
  else out.push(lt([M + 1, 0, 0]));
  return out;
}

const cache = new Map();
function parseRange(range) {
  if (typeof range !== 'string') throw new TypeError('range inválido');
  let r = cache.get(range);
  if (r) return r;
  r = range.split('||').map((alt) => {
    const toks = alt.trim().split(/\s+/).filter(Boolean);
    const bounds = [];
    for (let i = 0; i < toks.length; i++) {
      if (toks[i + 1] === '-') {
        if (i + 2 >= toks.length) throw new TypeError('range inválido');
        bounds.push(...hyphen(toks[i], toks[i + 2]));
        i += 2;
        continue;
      }
      const m = /^(>=|<=|>|<|=|~|\^)?(.*)$/.exec(toks[i]);
      bounds.push(...comparator(m[1] ?? '', m[2]));
    }
    return bounds;
  });
  cache.set(range, r);
  return r;
}
function test(v, b) {
  const c = cmp(v, b.v);
  switch (b.op) {
    case '=': return c === 0;
    case '>': return c > 0;
    case '>=': return c >= 0;
    case '<': return c < 0;
    case '<=': return c <= 0;
  }
}
export function satisfies(version, range) {
  const v = parseV(version);
  return parseRange(range).some((alt) => alt.every((b) => test(v, b)));
}
export function maxSatisfying(versions, range) {
  let best = null;
  for (const x of versions) if (satisfies(x, range) && (best === null || compareVersions(x, best) > 0)) best = x;
  return best;
}

export function solve(registry, roots) {
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const sorted = new Map();
  const versionsOf = (pkg) => {
    let s = sorted.get(pkg);
    if (!s) {
      s = has(registry, pkg) ? Object.keys(registry[pkg]).sort((a, b) => compareVersions(b, a)) : [];
      sorted.set(pkg, s);
    }
    return s;
  };
  const cons = new Map(); // pkg -> array of ranges (stack)
  const assigned = new Map();
  const candidates = (pkg) => {
    const rs = cons.get(pkg) || [];
    return versionsOf(pkg).filter((v) => rs.every((r) => satisfies(v, r)));
  };
  const addCons = (pkg, range, trail) => {
    if (assigned.has(pkg)) return satisfies(assigned.get(pkg), range);
    if (!cons.has(pkg)) cons.set(pkg, []);
    cons.get(pkg).push(range);
    trail.push(pkg);
    return candidates(pkg).length > 0;
  };
  const undo = (trail) => { for (const p of trail) cons.get(p).pop(); };
  const required = new Set();

  const failed = new Set();
  const rec = () => {
    let pick = null, pc = null;
    for (const p of required) {
      if (assigned.has(p)) continue;
      const c = candidates(p);
      if (c.length === 0) return false;
      if (pc === null || c.length < pc.length) { pick = p; pc = c; if (c.length === 1) break; }
    }
    if (pick === null) return true;
    for (const v of pc) {
      const trail = [];
      assigned.set(pick, v);
      const added = [];
      let ok = true;
      for (const [d, r] of Object.entries(registry[pick][v])) {
        if (!required.has(d)) { required.add(d); added.push(d); }
        if (!addCons(d, r, trail)) { ok = false; break; }
      }
      if (ok && rec()) return true;
      undo(trail);
      for (const d of added) required.delete(d);
      assigned.delete(pick);
    }
    return false;
  };
  const trail0 = [];
  for (const [p, r] of Object.entries(roots)) {
    parseRange(r);
    required.add(p);
    if (!addCons(p, r, trail0)) return null;
  }
  if (!rec()) return null;
  const res = {};
  for (const [p, v] of assigned) res[p] = v;
  return res;
}
