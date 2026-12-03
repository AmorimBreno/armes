// Mini gerenciador de pacotes: ranges semver (sem pré-release) + resolvedor CDCL.

const FULL = /^v?(\d+)\.(\d+)\.(\d+)$/;

function parseFull(v) {
  const m = typeof v === 'string' && FULL.exec(v.trim());
  if (!m) throw new TypeError(`versão inválida: ${v}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function cmp(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

export function compareVersions(a, b) {
  return cmp(parseFull(a), parseFull(b));
}

// ---------- ranges ----------
const PARTIAL = /^v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?$/;
const COMP = /^(<=|>=|<|>|=|~>|~|\^)?\s*(.*)$/;

function parsePartial(s) {
  const m = PARTIAL.exec(s);
  if (!m) throw new TypeError(`versão inválida no range: ${s}`);
  const parts = [m[1], m[2], m[3]].map((x) => (x === undefined || /^[xX*]$/.test(x) ? null : Number(x)));
  // após um curinga, tudo é curinga
  for (let i = 1; i < 3; i++) if (parts[i - 1] === null) parts[i] = null;
  return parts;
}

const ANY = { kind: 'any' };
const NONE = { kind: 'none' };
const c = (op, v) => ({ kind: 'cmp', op, v });

function lowerFill([M, m, p]) {
  return [M, m ?? 0, p ?? 0];
}

function desugar(op, parts) {
  const [M, m, p] = parts;
  switch (op) {
    case '':
    case '=':
      if (M === null) return [ANY];
      if (m === null) return [c('>=', [M, 0, 0]), c('<', [M + 1, 0, 0])];
      if (p === null) return [c('>=', [M, m, 0]), c('<', [M, m + 1, 0])];
      return [c('=', [M, m, p])];
    case '~':
    case '~>':
      if (M === null) return [ANY];
      if (m === null) return [c('>=', [M, 0, 0]), c('<', [M + 1, 0, 0])];
      return [c('>=', [M, m, p ?? 0]), c('<', [M, m + 1, 0])];
    case '^':
      if (M === null) return [ANY];
      if (m === null) return [c('>=', [M, 0, 0]), c('<', [M + 1, 0, 0])];
      if (p === null) {
        if (M > 0) return [c('>=', [M, m, 0]), c('<', [M + 1, 0, 0])];
        return [c('>=', [0, m, 0]), c('<', [0, m + 1, 0])];
      }
      if (M > 0) return [c('>=', [M, m, p]), c('<', [M + 1, 0, 0])];
      if (m > 0) return [c('>=', [0, m, p]), c('<', [0, m + 1, 0])];
      return [c('>=', [0, 0, p]), c('<', [0, 0, p + 1])];
    case '>':
      if (M === null) return [NONE];
      if (m === null) return [c('>=', [M + 1, 0, 0])];
      if (p === null) return [c('>=', [M, m + 1, 0])];
      return [c('>', [M, m, p])];
    case '>=':
      if (M === null) return [ANY];
      return [c('>=', lowerFill(parts))];
    case '<':
      if (M === null) return [NONE];
      return [c('<', lowerFill(parts))];
    case '<=':
      if (M === null) return [ANY];
      if (m === null) return [c('<', [M + 1, 0, 0])];
      if (p === null) return [c('<', [M, m + 1, 0])];
      return [c('<=', [M, m, p])];
  }
  throw new TypeError(`operador inválido: ${op}`);
}

function hyphenHigh(parts) {
  const [M, m, p] = parts;
  if (M === null) return [ANY];
  if (m === null) return [c('<', [M + 1, 0, 0])];
  if (p === null) return [c('<', [M, m + 1, 0])];
  return [c('<=', [M, m, p])];
}

function hyphenLow(parts) {
  if (parts[0] === null) return [ANY];
  return [c('>=', lowerFill(parts))];
}

const rangeCache = new Map();

function parseRange(range) {
  if (typeof range !== 'string') throw new TypeError(`range inválido: ${range}`);
  let cached = rangeCache.get(range);
  if (cached) return cached;
  const alts = range.split('||').map((alt) => {
    // junta operador separado da versão por espaço (">= 1.2.3")
    const s = alt.trim().replace(/(<=|>=|<|>|=|~>|~|\^)\s+(?=[0-9vxX*])/g, '$1');
    const toks = s.length ? s.split(/\s+/) : [];
    const comps = [];
    for (let i = 0; i < toks.length; i++) {
      if (toks[i + 1] === '-') {
        if (i + 2 >= toks.length) throw new TypeError(`range inválido: ${range}`);
        comps.push(...hyphenLow(parsePartial(toks[i])), ...hyphenHigh(parsePartial(toks[i + 2])));
        i += 2;
        continue;
      }
      const m = COMP.exec(toks[i]);
      if (!m || !m[2]) throw new TypeError(`range inválido: ${range}`);
      comps.push(...desugar(m[1] ?? '', parsePartial(m[2])));
    }
    return comps;
  });
  cached = alts;
  rangeCache.set(range, cached);
  return cached;
}

function testComp(comp, v) {
  if (comp.kind === 'any') return true;
  if (comp.kind === 'none') return false;
  const r = cmp(v, comp.v);
  switch (comp.op) {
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
  try { v = parseFull(version); } catch { return false; }
  return alts.some((comps) => comps.every((cp) => testComp(cp, v)));
}

export function maxSatisfying(versions, range) {
  parseRange(range);
  let best = null;
  let bestP = null;
  for (const ver of versions) {
    if (!satisfies(ver, range)) continue;
    const p = parseFull(ver);
    if (best === null || cmp(p, bestP) > 0) { best = ver; bestP = p; }
  }
  return best;
}

// ---------- resolução (SAT/CDCL) ----------
export function solve(registry, roots) {
  registry = registry || {};
  const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
  const versionsOf = (pkg) => {
    if (!own(registry, pkg) || !registry[pkg]) return [];
    return Object.keys(registry[pkg])
      .filter((v) => FULL.test(v))
      .sort((a, b) => compareVersions(b, a)); // mais nova primeiro
  };

  // variáveis: 1..n, cada uma (pacote, versão)
  const varPkg = [null], varVer = [null];
  const pkgVars = new Map(); // pkg -> [var] (mais nova primeiro)
  const ensurePkg = (pkg) => {
    if (pkgVars.has(pkg)) return pkgVars.get(pkg);
    const vs = versionsOf(pkg).map((ver) => {
      varPkg.push(pkg); varVer.push(ver);
      return varPkg.length - 1;
    });
    pkgVars.set(pkg, vs);
    return vs;
  };
  const matching = (pkg, range) => ensurePkg(pkg).filter((x) => satisfies(varVer[x], range));

  const clauses = []; // arrays de literais (inteiros com sinal)
  const reqClauses = []; // índices das cláusulas de requisito (para decisões)

  // raízes
  for (const pkg of Object.keys(roots || {})) {
    const lits = matching(pkg, roots[pkg]);
    if (!lits.length) return null;
    reqClauses.push(clauses.length);
    clauses.push(lits.slice());
  }
  // fecho: dependências de todas as versões alcançáveis
  const queue = [...pkgVars.keys()];
  const done = new Set();
  while (queue.length) {
    const pkg = queue.shift();
    if (done.has(pkg)) continue;
    done.add(pkg);
    const vs = pkgVars.get(pkg);
    // no máximo uma versão
    for (let i = 0; i < vs.length; i++)
      for (let j = i + 1; j < vs.length; j++) clauses.push([-vs[i], -vs[j]]);
    for (const x of vs) {
      const deps = registry[pkg][varVer[x]] || {};
      for (const dep of Object.keys(deps)) {
        const isNew = !pkgVars.has(dep);
        const lits = matching(dep, deps[dep]);
        if (isNew) queue.push(dep);
        if (lits.includes(x)) continue; // autodependência satisfeita por si mesma
        reqClauses.push(clauses.length);
        clauses.push([-x, ...lits]);
      }
    }
  }

  const n = varPkg.length - 1;
  const val = new Int8Array(n + 1); // 0 indefinido, 1 verdadeiro, -1 falso
  const level = new Int32Array(n + 1);
  const reason = new Array(n + 1).fill(-1);
  const trail = [];
  const trailLim = [];
  const watches = new Map();
  const wl = (lit) => { let w = watches.get(lit); if (!w) { w = []; watches.set(lit, w); } return w; };
  const litVal = (lit) => (lit > 0 ? val[lit] : -val[-lit]);
  const activity = new Float64Array(n + 1);
  let inc = 1;

  const assign = (lit, why) => {
    const v = Math.abs(lit);
    val[v] = lit > 0 ? 1 : -1;
    level[v] = trailLim.length;
    reason[v] = why;
    trail.push(lit);
  };

  const units = [];
  for (let i = 0; i < clauses.length; i++) {
    const cl = clauses[i];
    if (cl.length === 0) return null;
    if (cl.length === 1) { units.push(i); continue; }
    wl(cl[0]).push(i); wl(cl[1]).push(i);
  }
  for (const i of units) {
    const lit = clauses[i][0];
    const lv = litVal(lit);
    if (lv === -1) return null;
    if (lv === 0) assign(lit, i);
  }

  let qhead = 0;
  const propagate = () => {
    while (qhead < trail.length) {
      const falseLit = -trail[qhead++];
      const ws = watches.get(falseLit);
      if (!ws) continue;
      let i = 0, j = 0;
      for (; i < ws.length; i++) {
        const ci = ws[i];
        const cl = clauses[ci];
        if (cl[0] === falseLit) { cl[0] = cl[1]; cl[1] = falseLit; }
        if (litVal(cl[0]) === 1) { ws[j++] = ci; continue; }
        let found = false;
        for (let k = 2; k < cl.length; k++) {
          if (litVal(cl[k]) !== -1) {
            cl[1] = cl[k]; cl[k] = falseLit;
            wl(cl[1]).push(ci);
            found = true;
            break;
          }
        }
        if (found) continue;
        ws[j++] = ci;
        if (litVal(cl[0]) === -1) {
          for (i++; i < ws.length; i++) ws[j++] = ws[i];
          ws.length = j;
          return ci;
        }
        assign(cl[0], ci);
      }
      ws.length = j;
    }
    return -1;
  };

  const backtrack = (lvl) => {
    if (trailLim.length <= lvl) return;
    const lim = trailLim[lvl];
    for (let k = trail.length - 1; k >= lim; k--) {
      const v = Math.abs(trail[k]);
      val[v] = 0; reason[v] = -1;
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
    const seen = new Uint8Array(n + 1);
    const learnt = [0];
    let counter = 0;
    let p = 0;
    let idx = trail.length - 1;
    const cur = trailLim.length;
    let ci = confl;
    do {
      const cl = clauses[ci];
      for (const q of cl) {
        if (q === p) continue;
        const v = Math.abs(q);
        if (seen[v] || level[v] === 0) continue;
        seen[v] = 1; bump(v);
        if (level[v] === cur) counter++;
        else learnt.push(q);
      }
      while (!seen[Math.abs(trail[idx])]) idx--;
      p = trail[idx--];
      ci = reason[Math.abs(p)];
      seen[Math.abs(p)] = 0;
      counter--;
    } while (counter > 0);
    learnt[0] = -p;
    inc *= 1.05;
    let bt = 0, bi = 1;
    for (let k = 1; k < learnt.length; k++) {
      const l = level[Math.abs(learnt[k])];
      if (l > bt) { bt = l; bi = k; }
    }
    if (learnt.length > 1) [learnt[1], learnt[bi]] = [learnt[bi], learnt[1]];
    return { learnt, bt };
  };

  // decisão: primeira cláusula de requisito não satisfeita -> versão mais nova possível
  const decide = () => {
    let bestLit = 0, bestAct = -1;
    for (const ci of reqClauses) {
      const cl = clauses[ci];
      let sat = false;
      for (const l of cl) if (litVal(l) === 1) { sat = true; break; }
      if (sat) continue;
      // cláusula com antecedente ainda indefinido (¬x com x indefinido) também conta como satisfazível;
      // só decidimos quando o antecedente é verdadeiro ou é raiz
      if (cl.some((l) => l < 0 && litVal(l) === 0)) continue;
      // literais positivos ordenados (mais nova primeiro) — usa a ordem original
      const orig = origOrder.get(ci);
      for (const l of orig) if (l > 0 && litVal(l) === 0) {
        const a = activity[Math.abs(l)];
        if (bestLit === 0 || a > bestAct) { bestLit = l; bestAct = a; }
        break;
      }
    }
    return bestLit;
  };
  const origOrder = new Map();
  for (const ci of reqClauses) origOrder.set(ci, clauses[ci].slice());

  if (propagate() !== -1) return null;
  for (;;) {
    const confl = propagate();
    if (confl !== -1) {
      if (trailLim.length === 0) return null;
      const { learnt, bt } = analyze(confl);
      backtrack(bt);
      if (learnt.length === 1) {
        assign(learnt[0], -1);
        reason[Math.abs(learnt[0])] = -1;
      } else {
        const ci = clauses.length;
        clauses.push(learnt);
        wl(learnt[0]).push(ci); wl(learnt[1]).push(ci);
        assign(learnt[0], ci);
      }
      continue;
    }
    const lit = decide();
    if (lit === 0) break;
    trailLim.push(trail.length);
    assign(lit, -1);
  }

  // monta solução só com pacotes alcançáveis
  const chosen = new Map();
  for (let v = 1; v <= n; v++) if (val[v] === 1) chosen.set(varPkg[v], varVer[v]);
  const result = {};
  const stack = Object.keys(roots || {});
  while (stack.length) {
    const pkg = stack.pop();
    if (own(result, pkg)) continue;
    const ver = chosen.get(pkg);
    if (ver === undefined) return null; // não deveria ocorrer
    result[pkg] = ver;
    for (const dep of Object.keys(registry[pkg][ver] || {})) stack.push(dep);
  }
  return result;
}
