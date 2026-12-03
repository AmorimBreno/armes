const VER_RE = /^\d+\.\d+\.\d+$/;

export function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

const cmpArr = (a, b) => {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
};

function bad(range) { throw new TypeError(`Range inválido: ${range}`); }

const NONE = [{ op: '<', v: [0, 0, 0] }];

function parsePartial(s, range) {
  const m = /^(?:([xX*]|\d+)(?:\.([xX*]|\d+)(?:\.([xX*]|\d+))?)?)$/.exec(s);
  if (!m) bad(range);
  const out = [];
  let wild = false;
  for (let i = 1; i <= 3; i++) {
    const t = m[i];
    if (t === undefined || wild || /[xX*]/.test(t)) { wild = true; out.push(null); } else out.push(Number(t));
  }
  return out;
}

const fill = (p) => [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];
// limite superior exclusivo "incrementando" a última parte presente
function bump(p) {
  if (p[1] === null) return [p[0] + 1, 0, 0];
  if (p[2] === null) return [p[0], p[1] + 1, 0];
  return [p[0], p[1], p[2] + 1];
}

function desugar(op, p) {
  if (p[0] === null) {
    if (op === '>' || op === '<') return NONE;
    return [];
  }
  const full = p[2] !== null;
  switch (op) {
    case '': case '=':
      if (full) return [{ op: '=', v: p }];
      return [{ op: '>=', v: fill(p) }, { op: '<', v: bump(p) }];
    case '>':
      if (full) return [{ op: '>', v: p }];
      return [{ op: '>=', v: bump(p) }];
    case '>=': return [{ op: '>=', v: fill(p) }];
    case '<': return [{ op: '<', v: fill(p) }];
    case '<=':
      if (full) return [{ op: '<=', v: p }];
      return [{ op: '<', v: bump(p) }];
    case '~':
      return [{ op: '>=', v: fill(p) }, { op: '<', v: p[1] === null ? [p[0] + 1, 0, 0] : [p[0], p[1] + 1, 0] }];
    case '^': {
      let hi;
      if (p[0] > 0 || p[1] === null) hi = [p[0] + 1, 0, 0];
      else if (p[1] > 0 || p[2] === null) hi = [0, p[1] + 1, 0];
      else hi = [0, 0, p[2] + 1];
      return [{ op: '>=', v: fill(p) }, { op: '<', v: hi }];
    }
  }
  bad(op);
}

const cache = new Map();
function parseRange(range) {
  if (typeof range !== 'string') bad(range);
  let r = cache.get(range);
  if (r) return r;
  r = range.split('||').map((alt) => {
    const toks = alt.trim().split(/\s+/).filter(Boolean);
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      if (toks[i] === '-') bad(range);
      if (toks[i + 1] === '-') {
        if (i + 2 >= toks.length) bad(range);
        const lo = parsePartial(toks[i], range);
        const hi = parsePartial(toks[i + 2], range);
        if (lo[0] !== null) out.push({ op: '>=', v: fill(lo) });
        if (hi[0] !== null) {
          if (hi[2] !== null) out.push({ op: '<=', v: hi });
          else out.push({ op: '<', v: bump(hi) });
        }
        i += 2;
        continue;
      }
      const m = /^(>=|<=|>|<|=|~|\^)?(.*)$/.exec(toks[i]);
      out.push(...desugar(m[1] || '', parsePartial(m[2], range)));
    }
    return out;
  });
  cache.set(range, r);
  return r;
}

const test = (c, v) => {
  const k = cmpArr(v, c.v);
  switch (c.op) {
    case '=': return k === 0;
    case '>': return k > 0;
    case '>=': return k >= 0;
    case '<': return k < 0;
    default: return k <= 0;
  }
};

export function satisfies(version, range) {
  const alts = parseRange(range);
  if (typeof version !== 'string' || !VER_RE.test(version)) return false;
  const v = version.split('.').map(Number);
  return alts.some((set) => set.every((c) => test(c, v)));
}

export function maxSatisfying(versions, range) {
  let best = null;
  for (const v of versions) if (satisfies(v, range) && (best === null || compareVersions(v, best) > 0)) best = v;
  return best;
}

export function solve(registry, roots) {
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // variáveis
  const varOf = new Map(); // "pkg\0ver" -> id
  const info = [null]; // id -> {pkg, ver}
  const sortedVers = new Map();
  for (const pkg of Object.keys(registry)) {
    const vs = Object.keys(registry[pkg]).sort((a, b) => compareVersions(b, a));
    sortedVers.set(pkg, vs);
    for (const ver of vs) { varOf.set(pkg + '\0' + ver, info.length); info.push({ pkg, ver }); }
  }
  const nv = info.length - 1;
  const P = (id) => id * 2, N = (id) => id * 2 + 1;
  const accepted = (pkg, range) => {
    if (!has(registry, pkg)) return [];
    return sortedVers.get(pkg).filter((v) => satisfies(v, range)).map((v) => P(varOf.get(pkg + '\0' + v)));
  };

  const clauses = [];
  const watches = Array.from({ length: 2 * (nv + 1) }, () => []);
  const assign = new Int8Array(nv + 1);
  const level = new Int32Array(nv + 1);
  const reason = new Array(nv + 1).fill(null);
  const trail = [];
  const trailLim = [];
  let qhead = 0;
  const val = (l) => { const a = assign[l >> 1]; return a === 0 ? 0 : ((l & 1) ? -a : a); };
  const enqueue = (l, r) => {
    assign[l >> 1] = (l & 1) ? -1 : 1;
    level[l >> 1] = trailLim.length;
    reason[l >> 1] = r;
    trail.push(l);
  };

  const reqs = new Array(nv + 1).fill(null).map(() => []); // var -> requisitos (cláusulas de dependência)
  const rootReqs = [];
  let unsat = false;
  const unitsInit = [];

  const addClause = (lits) => {
    const s = [...new Set(lits)];
    for (const l of s) if (s.includes(l ^ 1)) return null;
    if (s.length === 0) { unsat = true; return null; }
    if (s.length === 1) { unitsInit.push(s[0]); return null; }
    const c = s;
    clauses.push(c);
    watches[c[0]].push(c); watches[c[1]].push(c);
    return c;
  };

  for (const pkg of Object.keys(registry)) {
    const vs = sortedVers.get(pkg);
    for (let i = 0; i < vs.length; i++) {
      const id = varOf.get(pkg + '\0' + vs[i]);
      for (let j = i + 1; j < vs.length; j++) addClause([N(id), N(varOf.get(pkg + '\0' + vs[j]))]);
      const deps = registry[pkg][vs[i]] || {};
      for (const d of Object.keys(deps)) {
        const acc = accepted(d, deps[d]);
        reqs[id].push(acc);
        addClause([N(id), ...acc]);
      }
    }
  }
  for (const r of Object.keys(roots)) {
    const acc = accepted(r, roots[r]);
    rootReqs.push(acc);
    addClause(acc);
  }
  if (unsat) return null;

  const propagate = () => {
    while (qhead < trail.length) {
      const fl = trail[qhead++] ^ 1;
      const ws = watches[fl];
      let i = 0, j = 0;
      while (i < ws.length) {
        const c = ws[i++];
        if (c[0] === fl) { c[0] = c[1]; c[1] = fl; }
        if (val(c[0]) === 1) { ws[j++] = c; continue; }
        let found = false;
        for (let k = 2; k < c.length; k++) {
          if (val(c[k]) !== -1) {
            c[1] = c[k]; c[k] = fl; watches[c[1]].push(c); found = true; break;
          }
        }
        if (found) continue;
        ws[j++] = c;
        if (val(c[0]) === -1) {
          while (i < ws.length) ws[j++] = ws[i++];
          ws.length = j;
          return c;
        }
        enqueue(c[0], c);
      }
      ws.length = j;
    }
    return null;
  };

  const backtrack = (lvl) => {
    if (trailLim.length <= lvl) return;
    const start = trailLim[lvl];
    for (let i = trail.length - 1; i >= start; i--) { const v = trail[i] >> 1; assign[v] = 0; reason[v] = null; }
    trail.length = start;
    trailLim.length = lvl;
    qhead = start;
  };

  const analyze = (confl) => {
    const seen = new Uint8Array(nv + 1);
    const learnt = [0];
    let counter = 0, p = -1, idx = trail.length - 1;
    const cur = trailLim.length;
    let c = confl;
    do {
      for (const q of c) {
        if (q === p) continue;
        const v = q >> 1;
        if (!seen[v] && level[v] > 0) {
          seen[v] = 1;
          if (level[v] >= cur) counter++; else learnt.push(q);
        }
      }
      while (!seen[trail[idx] >> 1]) idx--;
      p = trail[idx]; idx--;
      c = reason[p >> 1];
      seen[p >> 1] = 0;
      counter--;
    } while (counter > 0);
    learnt[0] = p ^ 1;
    let bt = 0, bi = 1;
    for (let i = 1; i < learnt.length; i++) if (level[learnt[i] >> 1] > bt) { bt = level[learnt[i] >> 1]; bi = i; }
    if (learnt.length > 1) { const t = learnt[1]; learnt[1] = learnt[bi]; learnt[bi] = t; }
    return { learnt, bt };
  };

  // próximo literal de decisão: primeiro requisito insatisfeito, preferindo versão mais nova
  const pick = (acc) => {
    let first = 0;
    for (const l of acc) {
      const v = val(l);
      if (v === 1) return 0;
      if (v === 0 && !first) first = l;
    }
    return first || -1;
  };
  const nextDecision = () => {
    for (const acc of rootReqs) { const l = pick(acc); if (l) return l; }
    for (let id = 1; id <= nv; id++) {
      if (assign[id] !== 1) continue;
      for (const acc of reqs[id]) { const l = pick(acc); if (l) return l; }
    }
    return 0;
  };

  for (const l of unitsInit) {
    if (val(l) === -1) return null;
    if (val(l) === 0) enqueue(l, null);
  }
  if (propagate()) return null;

  for (;;) {
    const confl = propagate();
    if (confl) {
      if (trailLim.length === 0) return null;
      const { learnt, bt } = analyze(confl);
      backtrack(bt);
      if (learnt.length === 1) enqueue(learnt[0], null);
      else {
        clauses.push(learnt);
        watches[learnt[0]].push(learnt); watches[learnt[1]].push(learnt);
        enqueue(learnt[0], learnt);
      }
      continue;
    }
    const d = nextDecision();
    if (d === 0) break;
    if (d === -1) return null; // não deve ocorrer
    trailLim.push(trail.length);
    enqueue(d, null);
  }

  // poda: apenas alcançáveis
  const chosen = new Map();
  for (let id = 1; id <= nv; id++) if (assign[id] === 1) chosen.set(info[id].pkg, info[id].ver);
  const result = {};
  const stack = Object.keys(roots);
  while (stack.length) {
    const pkg = stack.pop();
    if (has(result, pkg)) continue;
    const ver = chosen.get(pkg);
    result[pkg] = ver;
    for (const d of Object.keys(registry[pkg][ver] || {})) stack.push(d);
  }
  return result;
}
