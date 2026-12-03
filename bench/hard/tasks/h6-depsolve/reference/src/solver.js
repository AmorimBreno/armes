const parseV = s => { const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(s); if (!m) throw new TypeError('versão inválida: ' + s); return [+m[1], +m[2], +m[3]]; };
export function compareVersions(a, b) { const x = parseV(a), y = parseV(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return 0; }
const cmpT = (x, y) => { for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return 0; };
function partial(s) {
  const parts = s.split('.'); if (parts.length > 3 || s === '') throw new TypeError('versão parcial inválida: ' + s);
  const out = [];
  for (const p of parts) {
    if (/^[xX*]$/.test(p)) break;
    if (!/^\d+$/.test(p)) throw new TypeError('versão parcial inválida: ' + s);
    out.push(+p);
  }
  // depois de um curinga não pode vir número
  const rest = parts.slice(out.length); if (rest.some(p => !/^[xX*]$/.test(p))) throw new TypeError('curinga seguido de número: ' + s);
  return out; // 0..3 componentes
}
const fill = p => [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];
// cada comparador vira {lo, loInc, hi, hiInc} (null = sem limite); NONE = nada casa
const NONE = { none: true };
function comparator(tok) {
  const m = /^(>=|<=|>|<|=|~|\^)?(.*)$/.exec(tok); const op = m[1] ?? '=', p = partial(m[2]), n = p.length;
  const rng = (lo, hi) => ({ lo, loInc: true, hi, hiInc: false });
  switch (op) {
    case '=': if (n === 0) return rng(null, null); if (n === 1) return rng([p[0], 0, 0], [p[0] + 1, 0, 0]); if (n === 2) return rng([p[0], p[1], 0], [p[0], p[1] + 1, 0]); return { lo: p, loInc: true, hi: p, hiInc: true };
    case '>': if (n === 0) return NONE; if (n === 1) return rng([p[0] + 1, 0, 0], null); if (n === 2) return rng([p[0], p[1] + 1, 0], null); return { lo: p, loInc: false, hi: null };
    case '>=': return n === 0 ? rng(null, null) : rng(fill(p), null);
    case '<': return n === 0 ? NONE : { lo: null, hi: fill(p), hiInc: false };
    case '<=': if (n === 0) return rng(null, null); if (n === 1) return { lo: null, hi: [p[0] + 1, 0, 0], hiInc: false }; if (n === 2) return { lo: null, hi: [p[0], p[1] + 1, 0], hiInc: false }; return { lo: null, hi: p, hiInc: true };
    case '~': if (n === 0) return rng(null, null); if (n === 1) return rng(fill(p), [p[0] + 1, 0, 0]); return rng(fill(p), [p[0], p[1] + 1, 0]);
    case '^':
      if (n === 0) return rng(null, null);
      if (p[0] > 0 || n === 1) return rng(fill(p), [p[0] + 1, 0, 0]);
      if (n === 2) return rng(fill(p), p[1] > 0 ? [0, p[1] + 1, 0] : [0, 1, 0]);
      if (p[1] > 0) return rng(fill(p), [0, p[1] + 1, 0]);
      return rng(fill(p), [0, 0, p[2] + 1]);
  }
}
function hyphen(a, b) {
  const pa = partial(a), pb = partial(b); const c = { lo: pa.length ? fill(pa) : null, loInc: true, hi: null, hiInc: false };
  if (pb.length === 3) { c.hi = pb; c.hiInc = true; } else if (pb.length === 2) c.hi = [pb[0], pb[1] + 1, 0]; else if (pb.length === 1) c.hi = [pb[0] + 1, 0, 0];
  return c;
}
const cache = new Map();
function parseRange(r) {
  if (cache.has(r)) return cache.get(r);
  if (typeof r !== 'string') throw new TypeError('range inválido');
  const alts = r.split('||').map(alt => {
    const s = alt.trim();
    if (s === '') return [{ lo: null, hi: null }];
    const h = /^(\S+)\s+-\s+(\S+)$/.exec(s);
    if (h) return [hyphen(h[1], h[2])];
    return s.split(/\s+/).map(comparator);
  });
  cache.set(r, alts); return alts;
}
const okC = (v, c) => {
  if (c.none) return false;
  if (c.lo) { const d = cmpT(v, c.lo); if (d < 0 || (d === 0 && c.loInc === false)) return false; }
  if (c.hi) { const d = cmpT(v, c.hi); if (d > 0 || (d === 0 && !c.hiInc)) return false; }
  return true;
};
export function satisfies(version, range) { const v = parseV(version); return parseRange(range).some(alt => alt.every(c => okC(v, c))); }
export function maxSatisfying(versions, range) { let best = null; for (const v of versions) if (satisfies(v, range) && (best === null || compareVersions(v, best) > 0)) best = v; return best; }

export function solve(registry, roots) {
  const vers = {};
  for (const p of Object.keys(registry)) vers[p] = Object.keys(registry[p]).sort((a, b) => compareVersions(b, a));
  // poda: versões viáveis (ponto fixo)
  const viable = {}; for (const p in vers) viable[p] = new Set(vers[p]);
  for (let changed = true; changed;) {
    changed = false;
    for (const p in vers) for (const v of [...viable[p]]) {
      for (const [d, r] of Object.entries(registry[p][v])) {
        if (!vers[d] || ![...viable[d]].some(x => satisfies(x, r))) { viable[p].delete(v); changed = true; break; }
      }
    }
  }
  const cands = (p, rs) => (vers[p] ?? []).filter(v => viable[p].has(v) && rs.every(r => satisfies(v, r)));
  function dfs(chosen, cons) {
    let best = null, bc = null;
    for (const p of Object.keys(cons)) if (!(p in chosen)) { const c = cands(p, cons[p]); if (!c.length) return null; if (!best || c.length < bc.length) { best = p; bc = c; } }
    if (best === null) return chosen;
    for (const v of bc) {
      const nc = { ...chosen, [best]: v }; const ncons = {}; for (const k in cons) ncons[k] = cons[k];
      let ok = true;
      for (const [d, r] of Object.entries(registry[best][v])) {
        if (d in nc && !satisfies(nc[d], r)) { ok = false; break; }
        ncons[d] = [...(ncons[d] ?? []), r];
      }
      if (!ok) continue;
      const res = dfs(nc, ncons); if (res) return res;
    }
    return null;
  }
  const cons = {}; for (const [p, r] of Object.entries(roots)) { if (!vers[p]) return null; cons[p] = [r]; }
  return dfs({}, cons);
}
