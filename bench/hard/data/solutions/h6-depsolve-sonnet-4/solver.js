const parseVer = (s) => {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(s).trim());
  if (!m) throw new TypeError(`versão inválida: ${s}`);
  return [+m[1], +m[2], +m[3]];
};
const cmp = (a, b) => {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
};
export function compareVersions(a, b) { return cmp(parseVer(a), parseVer(b)); }

const bad = (r) => new TypeError(`range inválido: ${r}`);
function parsePartial(s, whole) {
  if (s === '') throw bad(whole);
  const parts = s.split('.');
  if (parts.length > 3) throw bad(whole);
  const nums = [];
  let wild = false;
  for (const p of parts) {
    if (/^[xX*]$/.test(p)) wild = true;
    else if (/^\d+$/.test(p)) { if (wild) throw bad(whole); nums.push(+p); }
    else throw bad(whole);
  }
  return nums; // só os campos especificados
}
const fill = (n) => [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0];
const bump = (n) => (n.length === 1 ? [n[0] + 1, 0, 0] : [n[0], n[1] + 1, 0]);
const ANY = [];
const NONE = [['<', [0, 0, 0]]];

function lower(n) { return n.length === 0 ? [] : [['>=', fill(n)]]; }
function upper(n) {
  if (n.length === 0) return [];
  return n.length === 3 ? [['<=', n]] : [['<', bump(n)]];
}

function parseComparator(tok, whole) {
  const m = /^(>=|<=|>|<|=|~|\^)?(.*)$/.exec(tok);
  const op = m[1] || '';
  const n = parsePartial(m[2].replace(/^v/, ''), whole);
  const len = n.length;
  if (len === 0) {
    if (op === '>' || op === '<') return NONE;
    return ANY;
  }
  switch (op) {
    case '': case '=':
      return len === 3 ? [['>=', n], ['<=', n]] : [['>=', fill(n)], ['<', bump(n)]];
    case '>': return len === 3 ? [['>', n]] : [['>=', bump(n)]];
    case '>=': return [['>=', fill(n)]];
    case '<': return [['<', fill(n)]];
    case '<=': return upper(n);
    case '~': return [['>=', fill(n)], ['<', bump(n)]];
    case '^': {
      let hi;
      if (n[0] > 0 || len === 1) hi = [n[0] + 1, 0, 0];
      else if (n[1] > 0 || len === 2) hi = [0, n[1] + 1, 0];
      else hi = [0, 0, n[2] + 1];
      return [['>=', fill(n)], ['<', hi]];
    }
  }
  throw bad(whole);
}

const cache = new Map();
function parseRange(range) {
  if (typeof range !== 'string') throw bad(range);
  if (cache.has(range)) return cache.get(range);
  const alts = range.split('||').map((alt) => {
    const toks = alt.trim().split(/\s+/).filter(Boolean);
    let out = [];
    const hy = toks.indexOf('-');
    if (hy !== -1) {
      if (toks.length !== 3 || hy !== 1) throw bad(range);
      out = [...lower(parsePartial(toks[0], range)), ...upper(parsePartial(toks[2], range))];
    } else {
      for (const t of toks) out.push(...parseComparator(t, range));
    }
    return out;
  });
  cache.set(range, alts);
  return alts;
}
function test(v, c) {
  const r = cmp(v, c[1]);
  switch (c[0]) {
    case '>': return r > 0;
    case '>=': return r >= 0;
    case '<': return r < 0;
    case '<=': return r <= 0;
  }
}
export function satisfies(version, range) {
  const v = parseVer(version);
  const alts = parseRange(range);
  return alts.some((a) => a.every((c) => test(v, c)));
}
export function maxSatisfying(versions, range) {
  let best = null;
  for (const v of versions) {
    if (satisfies(v, range) && (best === null || compareVersions(v, best) > 0)) best = v;
  }
  return best;
}

// ---------- solver (SAT/CDCL) ----------
export function solve(registry, roots) {
  const names = Object.keys(registry);
  const varOf = new Map(); // "p\0v" -> id
  const info = []; // id -> {p, v}
  const byPkg = new Map();
  for (const p of names) {
    const vs = Object.keys(registry[p]).sort((a, b) => compareVersions(b, a)); // novas primeiro
    const ids = [];
    for (const v of vs) {
      const id = info.length;
      info.push({ p, v });
      varOf.set(p + '\0' + v, id);
      ids.push(id);
    }
    byPkg.set(p, ids);
  }
  const N = info.length;
  const accepted = (d, r) => {
    const ids = byPkg.get(d) || [];
    return ids.filter((id) => satisfies(info[id].v, r));
  };
  // literal: 2*v (positivo), 2*v+1 (negativo)
  const clauses = [];
  const roots_ = []; // cláusulas "ativas" : {gate: lit|-1, lits}
  const active = [];
  let unsat = false;
  const addClause = (lits) => { clauses.push(lits); return clauses.length - 1; };
  const needs = [];
  for (const [d, r] of Object.entries(roots)) {
    const acc = accepted(d, r);
    if (!acc.length) return null;
    needs.push({ gate: -1, lits: acc.map((i) => 2 * i) });
  }
  for (let id = 0; id < N; id++) {
    const deps = registry[info[id].p][info[id].v] || {};
    for (const [d, r] of Object.entries(deps)) {
      const acc = accepted(d, r);
      needs.push({ gate: 2 * id, lits: acc.map((i) => 2 * i) });
    }
  }
  for (const ids of byPkg.values())
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) addClause([2 * ids[i] + 1, 2 * ids[j] + 1]);
  for (const n of needs) {
    const lits = n.gate >= 0 ? [n.gate ^ 1, ...n.lits] : [...n.lits];
    n.ci = addClause(lits);
  }
  void roots_; void active; void unsat;

  const val = new Int8Array(N).fill(-1); // -1 indef, 0/1
  const level = new Int32Array(N);
  const reason = new Array(N).fill(-1);
  const trail = [];
  const trailLim = [];
  const watches = Array.from({ length: 2 * N }, () => []);
  const litVal = (l) => { const x = val[l >> 1]; return x < 0 ? -1 : (x ^ (l & 1)); };
  let qhead = 0;
  const pending = [];

  const attach = (ci) => {
    const c = clauses[ci];
    watches[c[0]].push(ci);
    if (c.length > 1) watches[c[1]].push(ci);
  };
  const enqueue = (l, r) => {
    val[l >> 1] = (l & 1) ^ 1;
    level[l >> 1] = trailLim.length;
    reason[l >> 1] = r;
    trail.push(l);
  };
  for (let ci = 0; ci < clauses.length; ci++) {
    const c = clauses[ci];
    if (c.length === 0) return null;
    if (c.length === 1) pending.push([c[0], ci]);
    else attach(ci);
  }
  for (const [l, ci] of pending) {
    const x = litVal(l);
    if (x === 0) return null;
    if (x < 0) enqueue(l, ci);
  }

  const propagate = () => {
    while (qhead < trail.length) {
      const p = trail[qhead++];
      const falseLit = p ^ 1;
      const ws = watches[falseLit];
      let i = 0, j = 0;
      while (i < ws.length) {
        const ci = ws[i++];
        const c = clauses[ci];
        if (c[0] === falseLit) { c[0] = c[1]; c[1] = falseLit; }
        if (litVal(c[0]) === 1) { ws[j++] = ci; continue; }
        let found = false;
        for (let k = 2; k < c.length; k++) {
          if (litVal(c[k]) !== 0) {
            c[1] = c[k]; c[k] = falseLit;
            watches[c[1]].push(ci);
            found = true; break;
          }
        }
        if (found) continue;
        ws[j++] = ci;
        if (litVal(c[0]) === 0) {
          while (i < ws.length) ws[j++] = ws[i++];
          ws.length = j;
          return ci;
        }
        enqueue(c[0], ci);
      }
      ws.length = j;
    }
    return -1;
  };

  const analyze = (confl) => {
    const seen = new Uint8Array(N);
    const learnt = [0];
    let counter = 0, p = -1, idx = trail.length - 1;
    const cur = trailLim.length;
    let ci = confl;
    do {
      const c = clauses[ci];
      for (const q of c) {
        if (q === p) continue;
        const v = q >> 1;
        if (!seen[v] && level[v] > 0) {
          seen[v] = 1;
          if (level[v] >= cur) counter++;
          else learnt.push(q);
        }
      }
      while (!seen[trail[idx] >> 1]) idx--;
      p = trail[idx]; idx--;
      ci = reason[p >> 1];
      seen[p >> 1] = 0;
      counter--;
    } while (counter > 0);
    learnt[0] = p ^ 1;
    let bt = 0, bi = 1;
    for (let i = 1; i < learnt.length; i++) {
      const lv = level[learnt[i] >> 1];
      if (lv > bt) { bt = lv; bi = i; }
    }
    if (learnt.length > 1) { const t = learnt[1]; learnt[1] = learnt[bi]; learnt[bi] = t; }
    return [learnt, bt];
  };

  const backtrack = (lv) => {
    while (trailLim.length > lv) {
      const start = trailLim.pop();
      while (trail.length > start) {
        const l = trail.pop();
        val[l >> 1] = -1; reason[l >> 1] = -1;
      }
    }
    qhead = trail.length;
  };

  const pick = () => {
    for (const n of needs) {
      if (n.gate >= 0 && litVal(n.gate ^ 1) !== 0) continue; // gate inativo
      let best = -1, sat = false;
      for (const l of n.lits) {
        const x = litVal(l);
        if (x === 1) { sat = true; break; }
        if (x < 0 && best < 0) best = l; // lits já em ordem de versão? ordenar abaixo
      }
      if (!sat && best >= 0) return best;
    }
    return -1;
  };
  // ordena lits por versão mais nova (ids já são por pacote em ordem decrescente; comparar por versão)
  for (const n of needs) {
    n.lits.sort((a, b) => {
      const A = info[a >> 1], B = info[b >> 1];
      return compareVersions(B.v, A.v) || (A.p < B.p ? -1 : 1);
    });
  }

  for (;;) {
    const confl = propagate();
    if (confl >= 0) {
      if (trailLim.length === 0) return null;
      const [learnt, bt] = analyze(confl);
      backtrack(bt);
      if (learnt.length === 1) {
        enqueue(learnt[0], -1);
      } else {
        const ci = addClause(learnt);
        attach(ci);
        enqueue(learnt[0], ci);
      }
    } else {
      const d = pick();
      if (d < 0) break;
      trailLim.push(trail.length);
      enqueue(d, -1);
    }
  }

  // extrai e poda por alcançabilidade
  const chosen = new Map();
  for (let id = 0; id < N; id++) if (val[id] === 1) chosen.set(info[id].p, info[id].v);
  const out = {};
  const stack = Object.keys(roots);
  while (stack.length) {
    const p = stack.pop();
    if (p in out) continue;
    const v = chosen.get(p);
    out[p] = v;
    for (const d of Object.keys(registry[p][v] || {})) stack.push(d);
  }
  return out;
}
