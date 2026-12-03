// Mini gerenciador de pacotes: ranges semver (sem pré-release) e resolução via SAT (CDCL).

const STRICT = /^(\d+)\.(\d+)\.(\d+)$/;

function parseStrict(v) {
  const m = STRICT.exec(String(v).trim());
  if (!m) throw new TypeError(`Versão inválida: ${v}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function cmpArr(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

export function compareVersions(a, b) {
  return cmpArr(parseStrict(a), parseStrict(b));
}

// ---------- ranges ----------

const PARTIAL = /^[vV]?(\d+|[xX*])(?:\.(\d+|[xX*])(?:\.(\d+|[xX*]))?)?$/;

// Devolve [M, m, p] com null para partes ausentes/curinga.
function parsePartial(s) {
  const m = PARTIAL.exec(s);
  if (!m) throw new TypeError(`Versão inválida no range: ${s}`);
  const out = [];
  let wild = false;
  for (let i = 1; i <= 3; i++) {
    const t = m[i];
    if (wild || t === undefined || t === 'x' || t === 'X' || t === '*') {
      wild = true;
      out.push(null);
    } else out.push(Number(t));
  }
  return out;
}

const ANY = [];
const NONE = [{ op: 'none' }];

function c(op, v) { return { op, v }; }

function desugar(op, p) {
  const [M, m, pa] = p;
  if (op === '~' ) {
    if (M === null) return ANY;
    if (m === null) return [c('>=', [M, 0, 0]), c('<', [M + 1, 0, 0])];
    return [c('>=', [M, m, pa ?? 0]), c('<', [M, m + 1, 0])];
  }
  if (op === '^') {
    if (M === null) return ANY;
    if (m === null) return [c('>=', [M, 0, 0]), c('<', [M + 1, 0, 0])];
    if (pa === null) {
      if (M > 0) return [c('>=', [M, m, 0]), c('<', [M + 1, 0, 0])];
      return [c('>=', [0, m, 0]), c('<', [0, m + 1, 0])];
    }
    const lo = c('>=', [M, m, pa]);
    if (M > 0) return [lo, c('<', [M + 1, 0, 0])];
    if (m > 0) return [lo, c('<', [0, m + 1, 0])];
    return [lo, c('<', [0, 0, pa + 1])];
  }
  if (M === null) {
    if (op === '>' || op === '<') return NONE;
    return ANY;
  }
  const full = m !== null && pa !== null;
  const lowFill = [M, m ?? 0, pa ?? 0];
  const upNext = m === null ? [M + 1, 0, 0] : [M, m + 1, 0];
  switch (op) {
    case '':
    case '=':
      if (full) return [c('=', lowFill)];
      return [c('>=', lowFill), c('<', upNext)];
    case '>':
      if (full) return [c('>', lowFill)];
      return [c('>=', upNext)];
    case '>=':
      return [c('>=', lowFill)];
    case '<':
      return [c('<', lowFill)];
    case '<=':
      if (full) return [c('<=', lowFill)];
      return [c('<', upNext)];
  }
  throw new TypeError(`Operador inválido: ${op}`);
}

const COMP = /^(<=|>=|<|>|=|~>|~|\^)?(.*)$/;

function parseAlternative(str) {
  let s = str.trim().replace(/(<=|>=|<|>|=|~>|~|\^)\s+/g, '$1');
  if (s === '') return ANY;
  const toks = s.split(/\s+/);
  const comps = [];
  for (let i = 0; i < toks.length; i++) {
    if (toks[i + 1] === '-') {
      if (i + 2 >= toks.length) throw new TypeError(`Range inválido: ${str}`);
      const lo = parsePartial(toks[i]);
      const hi = parsePartial(toks[i + 2]);
      if (lo[0] !== null) comps.push(...desugar('>=', lo));
      if (hi[0] !== null) comps.push(...desugar('<=', hi));
      i += 2;
      continue;
    }
    if (toks[i] === '-') throw new TypeError(`Range inválido: ${str}`);
    const m = COMP.exec(toks[i]);
    let op = m[1] || '';
    if (op === '~>') op = '~';
    if (m[2] === '') throw new TypeError(`Range inválido: ${str}`);
    comps.push(...desugar(op, parsePartial(m[2])));
  }
  return comps;
}

const rangeCache = new Map();

function parseRange(range) {
  if (typeof range !== 'string') throw new TypeError('Range deve ser string');
  let r = rangeCache.get(range);
  if (r) return r;
  r = range.split('||').map(parseAlternative);
  rangeCache.set(range, r);
  return r;
}

function testComp(v, comp) {
  if (comp.op === 'none') return false;
  const d = cmpArr(v, comp.v);
  switch (comp.op) {
    case '=': return d === 0;
    case '>': return d > 0;
    case '>=': return d >= 0;
    case '<': return d < 0;
    case '<=': return d <= 0;
  }
  return false;
}

function satisfiesParsed(v, parsed) {
  return parsed.some((alt) => alt.every((comp) => testComp(v, comp)));
}

export function satisfies(version, range) {
  const parsed = parseRange(range);
  let v;
  try { v = parseStrict(version); } catch { return false; }
  return satisfiesParsed(v, parsed);
}

export function maxSatisfying(versions, range) {
  const parsed = parseRange(range);
  let best = null, bestArr = null;
  for (const ver of versions) {
    let v;
    try { v = parseStrict(ver); } catch { continue; }
    if (satisfiesParsed(v, parsed) && (bestArr === null || cmpArr(v, bestArr) > 0)) {
      best = ver; bestArr = v;
    }
  }
  return best;
}

// ---------- resolução (CDCL) ----------

export function solve(registry, roots) {
  const has = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
  // Pacotes alcançáveis (por qualquer versão) a partir das raízes.
  const pkgIndex = new Map();
  const pkgs = []; // { name, vars: [varIds ordenados do mais novo ao mais velho] }
  const varPkg = [], varVer = [], varDeps = []; // varDeps: [{pkg, accepted: varIds}]
  const queue = [];
  const getPkg = (name) => {
    if (pkgIndex.has(name)) return pkgIndex.get(name);
    const id = pkgs.length;
    pkgIndex.set(name, id);
    const vers = has(registry, name) ? Object.keys(registry[name]) : [];
    const valid = [];
    for (const ver of vers) {
      try { valid.push([ver, parseStrict(ver)]); } catch { /* ignora */ }
    }
    valid.sort((a, b) => cmpArr(b[1], a[1]));
    const vars = [];
    for (const [ver, arr] of valid) {
      const vid = varPkg.length;
      varPkg.push(id); varVer.push([ver, arr]); varDeps.push(null);
      vars.push(vid);
    }
    pkgs.push({ name, vars });
    queue.push(id);
    return id;
  };
  const accepted = (pid, range) => {
    const parsed = parseRange(range);
    return pkgs[pid].vars.filter((v) => satisfiesParsed(varVer[v][1], parsed));
  };

  const rootReqs = [];
  for (const name of Object.keys(roots)) rootReqs.push({ name, range: roots[name] });
  for (const r of rootReqs) r.pkg = getPkg(r.name);
  while (queue.length) {
    const pid = queue.shift();
    for (const vid of pkgs[pid].vars) {
      const deps = registry[pkgs[pid].name][varVer[vid][0]] || {};
      const list = [];
      for (const dn of Object.keys(deps)) {
        const q = getPkg(dn);
        list.push({ pkg: q, range: deps[dn] });
      }
      varDeps[vid] = list;
    }
  }
  for (const r of rootReqs) r.accepted = accepted(r.pkg, r.range);
  for (let vid = 0; vid < varDeps.length; vid++) {
    for (const d of varDeps[vid]) d.accepted = accepted(d.pkg, d.range);
  }

  const n = varPkg.length;
  const value = new Int8Array(n); // 0, 1, -1
  const level = new Int32Array(n);
  const reason = new Array(n).fill(null);
  const trail = [];
  const trailLim = [];
  let qhead = 0;
  const watches = Array.from({ length: 2 * n }, () => []);
  const pkgAct = new Float64Array(pkgs.length);
  let actInc = 1;

  const litVal = (l) => { const v = value[l >> 1]; return (l & 1) ? -v : v; };
  const enqueue = (l, r) => {
    const v = l >> 1;
    value[v] = (l & 1) ? -1 : 1;
    level[v] = trailLim.length;
    reason[v] = r;
    trail.push(l);
  };

  let unsat = false;
  const addClause = (lits) => {
    const set = new Set();
    for (const l of lits) {
      if (set.has(l ^ 1)) return; // tautologia
      set.add(l);
    }
    const cl = [...set];
    if (cl.length === 0) { unsat = true; return; }
    if (cl.length === 1) {
      const val = litVal(cl[0]);
      if (val === -1) unsat = true;
      else if (val === 0) enqueue(cl[0], null);
      return;
    }
    watches[cl[0]].push(cl);
    watches[cl[1]].push(cl);
  };

  for (const r of rootReqs) addClause(r.accepted.map((v) => 2 * v));
  for (const p of pkgs) {
    for (let i = 0; i < p.vars.length; i++)
      for (let j = i + 1; j < p.vars.length; j++)
        addClause([2 * p.vars[i] + 1, 2 * p.vars[j] + 1]);
  }
  for (let vid = 0; vid < n; vid++) {
    for (const d of varDeps[vid]) addClause([2 * vid + 1, ...d.accepted.map((v) => 2 * v)]);
  }
  if (unsat) return null;

  const propagate = () => {
    while (qhead < trail.length) {
      const p = trail[qhead++];
      const fl = p ^ 1;
      const ws = watches[fl];
      let i = 0, j = 0;
      while (i < ws.length) {
        const cl = ws[i++];
        if (cl[0] === fl) { cl[0] = cl[1]; cl[1] = fl; }
        if (litVal(cl[0]) === 1) { ws[j++] = cl; continue; }
        let found = false;
        for (let k = 2; k < cl.length; k++) {
          if (litVal(cl[k]) !== -1) {
            cl[1] = cl[k]; cl[k] = fl;
            watches[cl[1]].push(cl);
            found = true;
            break;
          }
        }
        if (found) continue;
        ws[j++] = cl;
        if (litVal(cl[0]) === -1) {
          while (i < ws.length) ws[j++] = ws[i++];
          ws.length = j;
          qhead = trail.length;
          return cl;
        }
        enqueue(cl[0], cl);
      }
      ws.length = j;
    }
    return null;
  };

  const backtrack = (lvl) => {
    if (trailLim.length <= lvl) return;
    const lim = trailLim[lvl];
    for (let i = trail.length - 1; i >= lim; i--) {
      const v = trail[i] >> 1;
      value[v] = 0; reason[v] = null;
    }
    trail.length = lim;
    trailLim.length = lvl;
    qhead = lim;
  };

  const seen = new Uint8Array(n);
  const analyze = (confl) => {
    const learnt = [-1];
    const cur = trailLim.length;
    let counter = 0, p = -1, idx = trail.length - 1;
    do {
      for (let k = p === -1 ? 0 : 1; k < confl.length; k++) {
        const q = confl[k];
        const v = q >> 1;
        if (!seen[v] && level[v] > 0) {
          seen[v] = 1;
          pkgAct[varPkg[v]] += actInc;
          if (level[v] === cur) counter++;
          else learnt.push(q);
        }
      }
      while (!seen[trail[idx] >> 1]) idx--;
      p = trail[idx--];
      confl = reason[p >> 1];
      seen[p >> 1] = 0;
      counter--;
    } while (counter > 0);
    learnt[0] = p ^ 1;
    for (let k = 1; k < learnt.length; k++) seen[learnt[k] >> 1] = 0;
    let bt = 0;
    if (learnt.length > 1) {
      let mi = 1;
      for (let k = 2; k < learnt.length; k++) if (level[learnt[k] >> 1] > level[learnt[mi] >> 1]) mi = k;
      [learnt[1], learnt[mi]] = [learnt[mi], learnt[1]];
      bt = level[learnt[1] >> 1];
    }
    actInc *= 1.05;
    if (actInc > 1e100) { for (let i = 0; i < pkgAct.length; i++) pkgAct[i] *= 1e-100; actInc *= 1e-100; }
    return { learnt, bt };
  };

  const trueOf = (pid) => {
    for (const v of pkgs[pid].vars) if (value[v] === 1) return v;
    return -1;
  };

  // Escolhe a próxima decisão: um pacote necessário ainda sem versão.
  const decide = () => {
    const reqs = [];
    for (const r of rootReqs) reqs.push(r);
    for (let v = 0; v < n; v++) if (value[v] === 1) for (const d of varDeps[v]) reqs.push(d);
    let best = null, bestAct = -1;
    for (const r of reqs) {
      if (trueOf(r.pkg) !== -1) continue;
      if (pkgAct[r.pkg] > bestAct) { bestAct = pkgAct[r.pkg]; best = r; }
    }
    if (!best) return -1;
    for (const v of best.accepted) if (value[v] === 0) return 2 * v;
    for (const v of pkgs[best.pkg].vars) if (value[v] === 0) return 2 * v;
    return -2; // não deveria ocorrer com propagação completa
  };

  for (;;) {
    const confl = propagate();
    if (confl) {
      if (trailLim.length === 0) return null;
      const { learnt, bt } = analyze(confl);
      backtrack(bt);
      if (learnt.length === 1) enqueue(learnt[0], null);
      else {
        watches[learnt[0]].push(learnt);
        watches[learnt[1]].push(learnt);
        enqueue(learnt[0], learnt);
      }
      continue;
    }
    const lit = decide();
    if (lit === -1) break;
    if (lit === -2) return null;
    trailLim.push(trail.length);
    enqueue(lit, null);
  }

  // Monta a solução só com o que é alcançável a partir das raízes.
  const result = {};
  const stack = rootReqs.map((r) => r.pkg);
  const done = new Set();
  while (stack.length) {
    const pid = stack.pop();
    if (done.has(pid)) continue;
    done.add(pid);
    const v = trueOf(pid);
    if (v === -1) return null;
    result[pkgs[pid].name] = varVer[v][0];
    for (const d of varDeps[v]) stack.push(d.pkg);
  }
  return result;
}
