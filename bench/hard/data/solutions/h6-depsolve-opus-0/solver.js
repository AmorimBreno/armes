// Mini gerenciador de pacotes: ranges semver (sem pré-release) + resolução via CDCL.

const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)$/;

function parseVersion(v) {
  if (typeof v !== 'string') throw new TypeError(`Versão inválida: ${v}`);
  const m = VERSION_RE.exec(v.trim());
  if (!m) throw new TypeError(`Versão inválida: ${v}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function cmpTuple(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return 0;
}

export function compareVersions(a, b) {
  return cmpTuple(parseVersion(a), parseVersion(b));
}

// ---------- ranges ----------

const PARTIAL_RE = /^v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?$/;

function parsePartial(s) {
  const m = PARTIAL_RE.exec(s);
  if (!m) throw new TypeError(`Range inválido: ${s}`);
  const parts = [m[1], m[2], m[3]].map((x) => (x === undefined || /^[xX*]$/.test(x) ? null : Number(x)));
  // tudo após um curinga também é curinga
  for (let i = 1; i < 3; i++) if (parts[i - 1] === null) parts[i] = null;
  return parts;
}

const ANY = 'any';
const NONE = 'none';

// Devolve lista de comparadores primitivos [op, tuple], ou NONE.
function desugar(op, p) {
  const [M, m, pt] = p;
  if (M === null) {
    if (op === '>' || op === '<') return NONE;
    return [];
  }
  const full = m !== null && pt !== null;
  switch (op) {
    case '':
    case '=':
      if (full) return [['=', [M, m, pt]]];
      if (m === null) return [['>=', [M, 0, 0]], ['<', [M + 1, 0, 0]]];
      return [['>=', [M, m, 0]], ['<', [M, m + 1, 0]]];
    case '>':
      if (full) return [['>', [M, m, pt]]];
      if (m === null) return [['>=', [M + 1, 0, 0]]];
      return [['>=', [M, m + 1, 0]]];
    case '>=':
      return [['>=', [M, m ?? 0, pt ?? 0]]];
    case '<':
      return [['<', [M, m ?? 0, pt ?? 0]]];
    case '<=':
      if (full) return [['<=', [M, m, pt]]];
      if (m === null) return [['<', [M + 1, 0, 0]]];
      return [['<', [M, m + 1, 0]]];
    case '~':
      if (m === null) return [['>=', [M, 0, 0]], ['<', [M + 1, 0, 0]]];
      return [['>=', [M, m, pt ?? 0]], ['<', [M, m + 1, 0]]];
    case '^':
      if (m === null) return [['>=', [M, 0, 0]], ['<', [M + 1, 0, 0]]];
      if (M > 0) return [['>=', [M, m, pt ?? 0]], ['<', [M + 1, 0, 0]]];
      if (pt === null) return [['>=', [0, m, 0]], ['<', [0, m + 1, 0]]];
      if (m > 0) return [['>=', [0, m, pt]], ['<', [0, m + 1, 0]]];
      return [['>=', [0, 0, pt]], ['<', [0, 0, pt + 1]]];
    default:
      throw new TypeError(`Operador inválido: ${op}`);
  }
}

const COMP_RE = /^(<=|>=|<|>|=|~|\^)?(.+)$/;

function parseAlternative(alt) {
  const s = alt.trim();
  if (s === '') return [];
  const hy = /^(\S+)\s+-\s+(\S+)$/.exec(s);
  if (hy) {
    const lo = parsePartial(hy[1]);
    const hi = parsePartial(hy[2]);
    const out = [];
    if (lo[0] !== null) out.push(['>=', [lo[0], lo[1] ?? 0, lo[2] ?? 0]]);
    if (hi[0] === null) {
      // limite superior curinga: aceita tudo
    } else if (hi[1] === null) out.push(['<', [hi[0] + 1, 0, 0]]);
    else if (hi[2] === null) out.push(['<', [hi[0], hi[1] + 1, 0]]);
    else out.push(['<=', hi]);
    return out;
  }
  // permite espaço entre operador e versão ("> 1.2.3")
  const norm = s.replace(/(<=|>=|<|>|=|~|\^)\s+/g, '$1');
  const out = [];
  for (const tok of norm.split(/\s+/)) {
    const m = COMP_RE.exec(tok);
    if (!m) throw new TypeError(`Range inválido: ${alt}`);
    const d = desugar(m[1] || '', parsePartial(m[2]));
    if (d === NONE) return NONE;
    out.push(...d);
  }
  return out;
}

const rangeCache = new Map();

function parseRange(range) {
  if (typeof range !== 'string') throw new TypeError(`Range inválido: ${range}`);
  if (rangeCache.has(range)) return rangeCache.get(range);
  const alts = [];
  for (const a of range.split('||')) {
    const r = parseAlternative(a);
    if (r !== NONE) alts.push(r);
  }
  rangeCache.set(range, alts);
  return alts;
}

function testComp([op, t], v) {
  const c = cmpTuple(v, t);
  switch (op) {
    case '=': return c === 0;
    case '>': return c > 0;
    case '>=': return c >= 0;
    case '<': return c < 0;
    case '<=': return c <= 0;
  }
  return false;
}

function satisfiesParsed(tuple, alts) {
  return alts.some((set) => set.every((c) => testComp(c, tuple)));
}

export function satisfies(version, range) {
  const alts = parseRange(range);
  let t;
  try { t = parseVersion(version); } catch { return false; }
  return satisfiesParsed(t, alts);
}

export function maxSatisfying(versions, range) {
  const alts = parseRange(range);
  let best = null, bestT = null;
  for (const v of versions) {
    let t;
    try { t = parseVersion(v); } catch { continue; }
    if (satisfiesParsed(t, alts) && (bestT === null || cmpTuple(t, bestT) > 0)) {
      best = v; bestT = t;
    }
  }
  return best;
}

// ---------- SAT (CDCL) ----------

class Sat {
  constructor(nVars) {
    this.n = nVars;
    this.clauses = [];
    this.watches = Array.from({ length: 2 * (nVars + 1) }, () => []);
    this.assign = new Int8Array(nVars + 1).fill(-1);
    this.level = new Int32Array(nVars + 1);
    this.reason = new Array(nVars + 1).fill(-1);
    this.activity = new Float64Array(nVars + 1);
    this.phase = new Int8Array(nVars + 1).fill(1);
    this.trail = [];
    this.trailLim = [];
    this.qhead = 0;
    this.inc = 1;
    this.unsat = false;
  }
  val(lit) {
    const a = this.assign[lit >> 1];
    return a < 0 ? -1 : a ^ (lit & 1);
  }
  enqueue(lit, reason) {
    const v = lit >> 1;
    this.assign[v] = (lit & 1) ^ 1;
    this.level[v] = this.trailLim.length;
    this.reason[v] = reason;
    this.trail.push(lit);
  }
  addClause(lits) {
    if (this.unsat) return;
    const seen = new Set();
    const out = [];
    for (const l of lits) {
      if (seen.has(l ^ 1)) return; // tautologia
      if (seen.has(l)) continue;
      const vl = this.val(l);
      if (vl === 1) return;
      if (vl === 0) continue;
      seen.add(l); out.push(l);
    }
    if (out.length === 0) { this.unsat = true; return; }
    if (out.length === 1) {
      this.enqueue(out[0], -1);
      if (this.propagate() !== -1) this.unsat = true;
      return;
    }
    this.attach(out);
  }
  attach(c) {
    const idx = this.clauses.length;
    this.clauses.push(c);
    this.watches[c[0] ^ 1].push(idx);
    this.watches[c[1] ^ 1].push(idx);
    return idx;
  }
  propagate() {
    while (this.qhead < this.trail.length) {
      const p = this.trail[this.qhead++]; // p tornou-se verdadeiro; ~p falso
      const ws = this.watches[p];
      const falseLit = p ^ 1;
      let i = 0, j = 0;
      while (i < ws.length) {
        const ci = ws[i++];
        const c = this.clauses[ci];
        if (c[0] === falseLit) { c[0] = c[1]; c[1] = falseLit; }
        if (this.val(c[0]) === 1) { ws[j++] = ci; continue; }
        let found = false;
        for (let k = 2; k < c.length; k++) {
          if (this.val(c[k]) !== 0) {
            c[1] = c[k]; c[k] = falseLit;
            this.watches[c[1] ^ 1].push(ci);
            found = true;
            break;
          }
        }
        if (found) continue;
        ws[j++] = ci;
        if (this.val(c[0]) === 0) {
          while (i < ws.length) ws[j++] = ws[i++];
          ws.length = j;
          this.qhead = this.trail.length;
          return ci;
        }
        this.enqueue(c[0], ci);
      }
      ws.length = j;
    }
    return -1;
  }
  bump(v) {
    this.activity[v] += this.inc;
    if (this.activity[v] > 1e100) {
      for (let i = 1; i <= this.n; i++) this.activity[i] *= 1e-100;
      this.inc *= 1e-100;
    }
  }
  analyze(confl) {
    const seen = new Uint8Array(this.n + 1);
    const learnt = [0];
    let counter = 0;
    let p = -1;
    let idx = this.trail.length - 1;
    const curLevel = this.trailLim.length;
    do {
      const c = this.clauses[confl];
      for (let k = p === -1 ? 0 : 1; k < c.length; k++) {
        const q = c[k];
        const v = q >> 1;
        if (!seen[v] && this.level[v] > 0) {
          seen[v] = 1;
          this.bump(v);
          if (this.level[v] >= curLevel) counter++;
          else learnt.push(q);
        }
      }
      while (!seen[this.trail[idx] >> 1]) idx--;
      p = this.trail[idx];
      idx--;
      confl = this.reason[p >> 1];
      seen[p >> 1] = 0;
      counter--;
    } while (counter > 0);
    learnt[0] = p ^ 1;
    let bt = 0;
    if (learnt.length > 1) {
      let maxI = 1;
      for (let k = 2; k < learnt.length; k++) {
        if (this.level[learnt[k] >> 1] > this.level[learnt[maxI] >> 1]) maxI = k;
      }
      [learnt[1], learnt[maxI]] = [learnt[maxI], learnt[1]];
      bt = this.level[learnt[1] >> 1];
    }
    return { learnt, bt };
  }
  cancelUntil(lvl) {
    if (this.trailLim.length <= lvl) return;
    const lim = this.trailLim[lvl];
    for (let k = this.trail.length - 1; k >= lim; k--) {
      const v = this.trail[k] >> 1;
      this.phase[v] = this.assign[v];
      this.assign[v] = -1;
      this.reason[v] = -1;
    }
    this.trail.length = lim;
    this.trailLim.length = lvl;
    this.qhead = lim;
  }
  pickBranch() {
    let best = 0, bestA = -1;
    for (let v = 1; v <= this.n; v++) {
      if (this.assign[v] < 0 && this.activity[v] > bestA) { best = v; bestA = this.activity[v]; }
    }
    return best;
  }
  solve() {
    if (this.unsat) return false;
    if (this.propagate() !== -1) return false;
    let conflicts = 0;
    let restartLimit = 100;
    for (;;) {
      const confl = this.propagate();
      if (confl !== -1) {
        if (this.trailLim.length === 0) return false;
        conflicts++;
        const { learnt, bt } = this.analyze(confl);
        this.cancelUntil(bt);
        if (learnt.length === 1) this.enqueue(learnt[0], -1);
        else this.enqueue(learnt[0], this.attach(learnt));
        this.inc *= 1.05;
      } else {
        if (conflicts >= restartLimit) {
          conflicts = 0;
          restartLimit = Math.floor(restartLimit * 1.5);
          this.cancelUntil(0);
          continue;
        }
        const v = this.pickBranch();
        if (v === 0) return true;
        this.trailLim.push(this.trail.length);
        this.enqueue(2 * v + (this.phase[v] ? 0 : 1), -1);
      }
    }
  }
}

// ---------- resolução ----------

export function solve(registry, roots) {
  registry = registry || {};
  roots = roots || {};
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // pacotes estaticamente alcançáveis
  const pkgs = [];
  const pkgIndex = new Map();
  const queue = [];
  const visit = (name) => {
    if (pkgIndex.has(name)) return;
    pkgIndex.set(name, pkgs.length);
    const vers = has(registry, name) && registry[name] ? Object.keys(registry[name]) : [];
    const valid = [];
    for (const v of vers) {
      try { valid.push({ v, t: parseVersion(v) }); } catch { /* ignora */ }
    }
    valid.sort((a, b) => cmpTuple(b.t, a.t)); // mais nova primeiro
    pkgs.push({ name, versions: valid, vars: [] });
    queue.push(name);
  };
  for (const r of Object.keys(roots)) { parseRange(roots[r]); visit(r); }
  while (queue.length) {
    const name = queue.shift();
    const p = pkgs[pkgIndex.get(name)];
    for (const { v } of p.versions) {
      const deps = registry[name][v] || {};
      for (const d of Object.keys(deps)) visit(d);
    }
  }

  let n = 0;
  for (const p of pkgs) for (let i = 0; i < p.versions.length; i++) p.vars.push(++n);
  const sat = new Sat(n);
  // preferir versões mais novas: atividade inicial maior; fase inicial: positiva
  for (const p of pkgs) {
    const k = p.versions.length;
    p.vars.forEach((v, i) => { sat.activity[v] = (k - i) / (k + 1) * 1e-3; });
  }

  const matching = (p, range) => {
    const alts = parseRange(range);
    const out = [];
    p.versions.forEach((ver, i) => { if (satisfiesParsed(ver.t, alts)) out.push(p.vars[i]); });
    return out;
  };

  // no máximo uma versão por pacote
  for (const p of pkgs) {
    for (let i = 0; i < p.vars.length; i++)
      for (let j = i + 1; j < p.vars.length; j++)
        sat.addClause([2 * p.vars[i] + 1, 2 * p.vars[j] + 1]);
  }
  // raízes
  for (const r of Object.keys(roots)) {
    const p = pkgs[pkgIndex.get(r)];
    sat.addClause(matching(p, roots[r]).map((v) => 2 * v));
  }
  // dependências
  for (const p of pkgs) {
    p.versions.forEach(({ v }, i) => {
      const deps = registry[p.name][v] || {};
      for (const d of Object.keys(deps)) {
        const dp = pkgs[pkgIndex.get(d)];
        const opts = matching(dp, deps[d]).map((x) => 2 * x);
        sat.addClause([2 * p.vars[i] + 1, ...opts]);
      }
    });
  }

  if (!sat.solve()) return null;

  const chosen = new Map();
  for (const p of pkgs) {
    p.vars.forEach((v, i) => { if (sat.assign[v] === 1) chosen.set(p.name, p.versions[i].v); });
  }
  // mantém só o que é alcançável a partir das raízes com as versões escolhidas
  const result = {};
  const stack = Object.keys(roots);
  while (stack.length) {
    const name = stack.pop();
    if (has(result, name)) continue;
    const v = chosen.get(name);
    result[name] = v;
    const deps = registry[name][v] || {};
    for (const d of Object.keys(deps)) stack.push(d);
  }
  return result;
}
