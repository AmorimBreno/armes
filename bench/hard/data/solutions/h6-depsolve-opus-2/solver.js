// Mini gerenciador de pacotes: ranges semver (sem pré-release) + resolvedor CDCL.

function parseVersion(v) {
  if (typeof v !== 'string') throw new TypeError(`versão inválida: ${v}`);
  const m = /^\s*v?(\d+)\.(\d+)\.(\d+)\s*$/.exec(v);
  if (!m) throw new TypeError(`versão inválida: ${v}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function cmp(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

export function compareVersions(a, b) {
  return cmp(parseVersion(a), parseVersion(b));
}

// ---------- ranges ----------

const PART = '(\\d+|[xX*])';
const COMP_RE = new RegExp(`^(=|>=|<=|>|<|~>?|\\^)?v?${PART}(?:\\.${PART}(?:\\.${PART})?)?$`);
const PLAIN_RE = new RegExp(`^v?${PART}(?:\\.${PART}(?:\\.${PART})?)?$`);

function parts(m1, m2, m3) {
  const conv = (s) => (s === undefined || /^[xX*]$/.test(s) ? null : Number(s));
  let M = conv(m1), m = conv(m2), p = conv(m3);
  if (M === null) { m = null; p = null; }
  if (m === null) p = null;
  return [M, m, p];
}

const ANY = [];
const NONE = [{ op: 'none' }];

function c(op, v) { return { op, v }; }

function desugar(op, [M, m, p]) {
  switch (op) {
    case '':
    case '=':
      if (M === null) return ANY;
      if (m === null) return [c('>=', [M, 0, 0]), c('<', [M + 1, 0, 0])];
      if (p === null) return [c('>=', [M, m, 0]), c('<', [M, m + 1, 0])];
      return [c('=', [M, m, p])];
    case '>':
      if (M === null) return NONE;
      if (m === null) return [c('>=', [M + 1, 0, 0])];
      if (p === null) return [c('>=', [M, m + 1, 0])];
      return [c('>', [M, m, p])];
    case '>=':
      if (M === null) return ANY;
      return [c('>=', [M, m ?? 0, p ?? 0])];
    case '<':
      if (M === null) return NONE;
      return [c('<', [M, m ?? 0, p ?? 0])];
    case '<=':
      if (M === null) return ANY;
      if (m === null) return [c('<', [M + 1, 0, 0])];
      if (p === null) return [c('<', [M, m + 1, 0])];
      return [c('<=', [M, m, p])];
    case '~':
    case '~>':
      if (M === null) return ANY;
      if (m === null) return [c('>=', [M, 0, 0]), c('<', [M + 1, 0, 0])];
      return [c('>=', [M, m, p ?? 0]), c('<', [M, m + 1, 0])];
    case '^':
      if (M === null) return ANY;
      if (m === null) return [c('>=', [M, 0, 0]), c('<', [M + 1, 0, 0])];
      if (p === null) {
        if (M > 0) return [c('>=', [M, m, 0]), c('<', [M + 1, 0, 0])];
        return [c('>=', [0, m, 0]), c('<', [0, m + 1, 0])];
      }
      if (M > 0) return [c('>=', [M, m, p]), c('<', [M + 1, 0, 0])];
      if (m > 0) return [c('>=', [0, m, p]), c('<', [0, m + 1, 0])];
      return [c('>=', [0, 0, p]), c('<', [0, 0, p + 1])];
  }
  throw new TypeError(`operador inválido: ${op}`);
}

function parsePlain(tok, range) {
  const m = PLAIN_RE.exec(tok);
  if (!m) throw new TypeError(`range inválido: ${range}`);
  return parts(m[1], m[2], m[3]);
}

const rangeCache = new Map();

function parseRange(range) {
  if (typeof range !== 'string') throw new TypeError(`range inválido: ${range}`);
  if (rangeCache.has(range)) return rangeCache.get(range);
  const alts = [];
  for (const altRaw of range.split('||')) {
    const toks = altRaw.trim().split(/\s+/).filter(Boolean);
    const comps = [];
    for (let i = 0; i < toks.length; i++) {
      if (toks[i + 1] === '-') {
        const lo = parsePlain(toks[i], range);
        if (i + 2 >= toks.length) throw new TypeError(`range inválido: ${range}`);
        const hi = parsePlain(toks[i + 2], range);
        if (lo[0] !== null) comps.push(c('>=', [lo[0], lo[1] ?? 0, lo[2] ?? 0]));
        if (hi[0] !== null) {
          if (hi[1] === null) comps.push(c('<', [hi[0] + 1, 0, 0]));
          else if (hi[2] === null) comps.push(c('<', [hi[0], hi[1] + 1, 0]));
          else comps.push(c('<=', hi));
        }
        i += 2;
        continue;
      }
      const m = COMP_RE.exec(toks[i]);
      if (!m) throw new TypeError(`range inválido: ${range}`);
      comps.push(...desugar(m[1] ?? '', parts(m[2], m[3], m[4])));
    }
    alts.push(comps);
  }
  rangeCache.set(range, alts);
  return alts;
}

function testComp(v, { op, v: w }) {
  if (op === 'none') return false;
  const r = cmp(v, w);
  switch (op) {
    case '=': return r === 0;
    case '>': return r > 0;
    case '>=': return r >= 0;
    case '<': return r < 0;
    case '<=': return r <= 0;
  }
  return false;
}

export function satisfies(version, range) {
  const alts = parseRange(range);
  let v;
  try { v = parseVersion(version); } catch { return false; }
  return alts.some((comps) => comps.every((cp) => testComp(v, cp)));
}

export function maxSatisfying(versions, range) {
  parseRange(range);
  let best = null;
  for (const v of versions) {
    if (satisfies(v, range) && (best === null || compareVersions(v, best) > 0)) best = v;
  }
  return best;
}

// ---------- resolvedor (SAT/CDCL) ----------

export function solve(registry, roots) {
  registry = registry || {};
  // variáveis: um booleano por (pacote, versão)
  const varPkg = [null], varVer = [null];
  const pkgVars = new Map(); // pacote -> [var] ordenado do mais novo para o mais velho
  const getPkgVars = (name) => {
    if (pkgVars.has(name)) return pkgVars.get(name);
    const vers = Object.prototype.hasOwnProperty.call(registry, name) && registry[name]
      ? Object.keys(registry[name]).filter((v) => { try { parseVersion(v); return true; } catch { return false; } })
      : [];
    vers.sort((a, b) => compareVersions(b, a));
    const ids = vers.map((v) => { varPkg.push(name); varVer.push(v); return varPkg.length - 1; });
    pkgVars.set(name, ids);
    return ids;
  };

  const clauses = [];
  const needClauses = []; // { ante: var|0, pkg, lits: [vars] }
  const queue = [];
  const seen = new Set();
  const visit = (name) => { if (!seen.has(name)) { seen.add(name); queue.push(name); } };

  for (const [name, range] of Object.entries(roots || {})) {
    const ids = getPkgVars(name).filter((x) => satisfies(varVer[x], range));
    needClauses.push({ ante: 0, pkg: name, lits: ids });
    clauses.push(ids.slice());
    visit(name);
  }
  while (queue.length) {
    const name = queue.shift();
    const ids = getPkgVars(name);
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) clauses.push([-ids[i], -ids[j]]);
    for (const x of ids) {
      const deps = registry[name][varVer[x]] || {};
      for (const [d, range] of Object.entries(deps)) {
        const dIds = getPkgVars(d).filter((y) => satisfies(varVer[y], range));
        needClauses.push({ ante: x, pkg: d, lits: dIds });
        clauses.push([-x, ...dIds]);
        visit(d);
      }
    }
  }

  const n = varPkg.length - 1;
  const value = new Int8Array(n + 1); // 0 indefinido, 1 verdadeiro, -1 falso
  const level = new Int32Array(n + 1);
  const reason = new Array(n + 1).fill(null);
  const activity = new Float64Array(n + 1);
  let inc = 1;
  const trail = [];
  const trailLim = [];
  const watches = new Map();
  const W = (lit) => { let w = watches.get(lit); if (!w) { w = []; watches.set(lit, w); } return w; };
  const litVal = (lit) => (lit > 0 ? value[lit] : -value[-lit]);

  const assign = (lit, why) => {
    const v = Math.abs(lit);
    value[v] = lit > 0 ? 1 : -1;
    level[v] = trailLim.length;
    reason[v] = why;
    trail.push(lit);
  };

  const units = [];
  const addClause = (cl) => {
    const uniq = [...new Set(cl)];
    if (uniq.length === 0) return false;
    if (uniq.length === 1) { units.push(uniq); return true; }
    W(-uniq[0]).push(uniq);
    W(-uniq[1]).push(uniq);
    return true;
  };
  for (const cl of clauses) if (!addClause(cl)) return null;

  let qhead = 0;
  const propagate = () => {
    while (qhead < trail.length) {
      const lit = trail[qhead++];
      const ws = W(lit); // cláusulas que observam -lit (agora falso)
      let i = 0, j = 0;
      for (; i < ws.length; i++) {
        const cl = ws[i];
        if (cl[0] === -lit) { cl[0] = cl[1]; cl[1] = -lit; }
        if (litVal(cl[0]) === 1) { ws[j++] = cl; continue; }
        let found = false;
        for (let k = 2; k < cl.length; k++) {
          if (litVal(cl[k]) !== -1) {
            cl[1] = cl[k]; cl[k] = -lit;
            W(-cl[1]).push(cl);
            found = true;
            break;
          }
        }
        if (found) continue;
        ws[j++] = cl;
        if (litVal(cl[0]) === -1) {
          for (i++; i < ws.length; i++) ws[j++] = ws[i];
          ws.length = j;
          return cl;
        }
        assign(cl[0], cl);
      }
      ws.length = j;
    }
    return null;
  };

  const backtrack = (lvl) => {
    if (trailLim.length <= lvl) return;
    const lim = trailLim[lvl];
    for (let k = trail.length - 1; k >= lim; k--) {
      const v = Math.abs(trail[k]);
      value[v] = 0; reason[v] = null;
    }
    trail.length = lim;
    trailLim.length = lvl;
    qhead = lim;
  };

  const bump = (v) => {
    activity[v] += inc;
    if (activity[v] > 1e100) { for (let k = 1; k <= n; k++) activity[k] *= 1e-100; inc *= 1e-100; }
  };

  const analyze = (confl) => {
    const seenV = new Uint8Array(n + 1);
    const learnt = [0];
    let counter = 0, p = 0, idx = trail.length - 1;
    const cur = trailLim.length;
    let cl = confl;
    for (;;) {
      for (const q of cl) {
        if (p !== 0 && q === p) continue;
        const v = Math.abs(q);
        if (seenV[v] || level[v] === 0) continue;
        seenV[v] = 1;
        bump(v);
        if (level[v] === cur) counter++;
        else learnt.push(q);
      }
      while (!seenV[Math.abs(trail[idx])]) idx--;
      p = trail[idx--];
      counter--;
      if (counter === 0) break;
      cl = reason[Math.abs(p)];
    }
    learnt[0] = -p;
    let bt = 0, bi = 1;
    for (let k = 1; k < learnt.length; k++) {
      const l = level[Math.abs(learnt[k])];
      if (l > bt) { bt = l; bi = k; }
    }
    if (learnt.length > 1) { const t = learnt[1]; learnt[1] = learnt[bi]; learnt[bi] = t; }
    inc *= 1.05;
    return { learnt, bt };
  };

  for (const [l] of units) {
    const lv = litVal(l);
    if (lv === -1) return null;
    if (lv === 0) assign(l, null);
  }
  if (propagate()) return null;

  const pickDecision = () => {
    // pacote "necessário": antecedente verdadeiro e nenhuma versão aceitável escolhida
    let best = null, bestScore = -1;
    for (const nc of needClauses) {
      if (nc.ante !== 0 && value[nc.ante] !== 1) continue;
      let sat = false, cand = 0;
      for (const x of nc.lits) {
        if (value[x] === 1) { sat = true; break; }
        if (value[x] === 0 && cand === 0) cand = x; // lits estão do mais novo ao mais velho
      }
      if (sat || cand === 0) continue;
      let score = 0;
      for (const x of nc.lits) if (value[x] === 0) score = Math.max(score, activity[x]);
      if (best === null || score > bestScore) { best = cand; bestScore = score; }
    }
    if (best !== null) return best;
    for (let v = 1; v <= n; v++) if (value[v] === 0) return -v;
    return 0;
  };

  for (;;) {
    const confl = propagate();
    if (confl) {
      if (trailLim.length === 0) return null;
      const { learnt, bt } = analyze(confl);
      backtrack(bt);
      if (learnt.length === 1) {
        assign(learnt[0], null);
      } else {
        W(-learnt[0]).push(learnt);
        W(-learnt[1]).push(learnt);
        assign(learnt[0], learnt);
      }
      continue;
    }
    const d = pickDecision();
    if (d === 0) break;
    trailLim.push(trail.length);
    assign(d, null);
  }

  // extrai a solução, mantendo só o alcançável a partir das raízes
  const chosen = new Map();
  for (let v = 1; v <= n; v++) if (value[v] === 1) chosen.set(varPkg[v], varVer[v]);
  const result = {};
  const stack = Object.keys(roots || {});
  while (stack.length) {
    const name = stack.pop();
    if (Object.prototype.hasOwnProperty.call(result, name)) continue;
    const ver = chosen.get(name);
    if (ver === undefined) return null;
    result[name] = ver;
    for (const d of Object.keys(registry[name][ver] || {})) stack.push(d);
  }
  return result;
}
