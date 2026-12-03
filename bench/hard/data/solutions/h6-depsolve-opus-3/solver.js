// Mini gerenciador de pacotes: ranges semver (sem pré-release) + resolvedor CDCL.

// ---------- Versões ----------

function parseVersion(v) {
  if (typeof v !== 'string') return null;
  const m = /^\s*[v=]?(\d+)\.(\d+)\.(\d+)\s*$/.exec(v);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function cmp(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return 0;
}

export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) throw new TypeError(`Versão inválida: ${!pa ? a : b}`);
  return cmp(pa, pb);
}

// ---------- Ranges ----------
// Um range compilado é uma lista de alternativas; cada alternativa é uma lista
// de comparadores primitivos { op: '>=' | '>' | '<' | '<=' | '=', v: [M,m,p] },
// ou null para "nada satisfaz".

const PART = '(?:\\*|x|X|\\d+)';
const PARTIAL_RE = new RegExp(`^v?(${PART})(?:\\.(${PART})(?:\\.(${PART}))?)?$`);

function parsePartial(s, original) {
  const m = PARTIAL_RE.exec(s);
  if (!m) throw new TypeError(`Range inválido: ${original}`);
  const nums = [];
  for (let i = 1; i <= 3; i++) {
    const c = m[i];
    if (c === undefined || c === '*' || c === 'x' || c === 'X') break;
    nums.push(Number(c));
  }
  return nums; // comprimento 0..3 (componentes antes do primeiro curinga)
}

function fill(nums) {
  return [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0];
}

// Próxima versão após a faixa parcial (n = 1 ou 2).
function nextOf(nums) {
  if (nums.length === 1) return [nums[0] + 1, 0, 0];
  return [nums[0], nums[1] + 1, 0];
}

const NONE = 'NONE';

function comparatorToPrimitives(tok, original) {
  const m = /^(<=|>=|<|>|=|~>|~|\^)?(.*)$/.exec(tok);
  let op = m[1] || '';
  if (op === '~>') op = '~';
  const nums = parsePartial(m[2], original);
  const n = nums.length;
  const out = [];
  if (n === 0) {
    if (op === '>' || op === '<') return NONE;
    return out; // qualquer coisa
  }
  const lo = fill(nums);
  if (n === 3) {
    switch (op) {
      case '': case '=': out.push({ op: '=', v: lo }); break;
      case '>': case '>=': case '<': case '<=': out.push({ op, v: lo }); break;
      case '~': out.push({ op: '>=', v: lo }, { op: '<', v: [lo[0], lo[1] + 1, 0] }); break;
      case '^': {
        out.push({ op: '>=', v: lo });
        if (lo[0] > 0) out.push({ op: '<', v: [lo[0] + 1, 0, 0] });
        else if (lo[1] > 0) out.push({ op: '<', v: [0, lo[1] + 1, 0] });
        else out.push({ op: '<', v: [0, 0, lo[2] + 1] });
        break;
      }
    }
    return out;
  }
  const next = nextOf(nums);
  switch (op) {
    case '': case '=': case '~': out.push({ op: '>=', v: lo }, { op: '<', v: next }); break;
    case '>': out.push({ op: '>=', v: next }); break;
    case '>=': out.push({ op: '>=', v: lo }); break;
    case '<': out.push({ op: '<', v: lo }); break;
    case '<=': out.push({ op: '<', v: next }); break;
    case '^': {
      out.push({ op: '>=', v: lo });
      if (n === 1 || lo[0] > 0) out.push({ op: '<', v: [lo[0] + 1, 0, 0] });
      else out.push({ op: '<', v: [0, lo[1] + 1, 0] });
      break;
    }
  }
  return out;
}

function compileAlternative(alt, original) {
  const s = alt.trim();
  if (s === '') return [];
  const hy = /^(\S+)\s+-\s+(\S+)$/.exec(s);
  if (hy) {
    const a = parsePartial(hy[1], original);
    const b = parsePartial(hy[2], original);
    const out = [];
    if (a.length > 0) out.push({ op: '>=', v: fill(a) });
    if (b.length === 3) out.push({ op: '<=', v: b });
    else if (b.length > 0) out.push({ op: '<', v: nextOf(b) });
    return out;
  }
  const tokens = s.split(/\s+/);
  const out = [];
  for (const tok of tokens) {
    const p = comparatorToPrimitives(tok, original);
    if (p === NONE) {
      // continua validando os demais tokens
      for (const t of tokens) comparatorToPrimitives(t, original);
      return null;
    }
    out.push(...p);
  }
  return out;
}

const rangeCache = new Map();

function compileRange(range) {
  if (typeof range !== 'string') throw new TypeError(`Range inválido: ${range}`);
  let c = rangeCache.get(range);
  if (c) return c;
  c = range.split('||').map((alt) => compileAlternative(alt, range));
  rangeCache.set(range, c);
  return c;
}

function testPrim(v, p) {
  const r = cmp(v, p.v);
  switch (p.op) {
    case '=': return r === 0;
    case '>': return r > 0;
    case '>=': return r >= 0;
    case '<': return r < 0;
    case '<=': return r <= 0;
  }
  return false;
}

function satisfiesParsed(v, compiled) {
  for (const alt of compiled) {
    if (alt === null) continue;
    if (alt.every((p) => testPrim(v, p))) return true;
  }
  return false;
}

export function satisfies(version, range) {
  const compiled = compileRange(range);
  const v = parseVersion(version);
  if (!v) return false;
  return satisfiesParsed(v, compiled);
}

export function maxSatisfying(versions, range) {
  const compiled = compileRange(range);
  let best = null;
  let bestV = null;
  for (const s of versions) {
    const v = parseVersion(s);
    if (!v || !satisfiesParsed(v, compiled)) continue;
    if (!bestV || cmp(v, bestV) > 0) { best = s; bestV = v; }
  }
  return best;
}

// ---------- Resolvedor (SAT/CDCL) ----------

export function solve(registry, roots) {
  registry = registry || {};
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // Pacotes alcançáveis (considerando todas as versões).
  const pkgNames = [];
  const pkgIndex = new Map();
  const queue = [];
  const addPkg = (name) => {
    if (pkgIndex.has(name)) return;
    pkgIndex.set(name, pkgNames.length);
    pkgNames.push(name);
    queue.push(name);
  };
  for (const r of Object.keys(roots)) addPkg(r);
  while (queue.length) {
    const name = queue.pop();
    if (!has(registry, name)) continue;
    for (const ver of Object.keys(registry[name])) {
      for (const d of Object.keys(registry[name][ver] || {})) addPkg(d);
    }
  }

  // Variáveis: uma por (pacote, versão), ordenadas da mais nova para a mais antiga.
  const varPkg = [];
  const varVer = [];
  const varParsed = [];
  const pkgVars = pkgNames.map(() => []);
  pkgNames.forEach((name, pi) => {
    if (!has(registry, name)) return;
    const vers = Object.keys(registry[name])
      .map((s) => [s, parseVersion(s)])
      .filter((x) => x[1]);
    vers.sort((a, b) => cmp(b[1], a[1]));
    for (const [s, p] of vers) {
      const id = varPkg.length;
      varPkg.push(pi); varVer.push(s); varParsed.push(p);
      pkgVars[pi].push(id);
    }
  });
  const nVars = varPkg.length;

  const matching = (pi, range) => {
    const compiled = compileRange(range);
    return pkgVars[pi].filter((v) => satisfiesParsed(varParsed[v], compiled));
  };

  // Dependências por variável: lista de índices de pacote.
  const varDeps = new Array(nVars);
  const clauses = [];
  const units = [];
  const addClause = (lits) => {
    if (lits.length === 0) return false;
    if (lits.length === 1) units.push(lits[0]);
    else clauses.push(lits);
    return true;
  };
  const POS = (v) => v << 1;
  const NEG = (v) => (v << 1) | 1;

  for (const [r, range] of Object.entries(roots)) {
    const vs = matching(pkgIndex.get(r), range);
    if (vs.length === 0) return null;
    addClause(vs.map(POS));
  }
  for (let pi = 0; pi < pkgNames.length; pi++) {
    const vs = pkgVars[pi];
    for (let i = 0; i < vs.length; i++)
      for (let j = i + 1; j < vs.length; j++) clauses.push([NEG(vs[i]), NEG(vs[j])]);
  }
  for (let v = 0; v < nVars; v++) {
    const deps = registry[pkgNames[varPkg[v]]][varVer[v]] || {};
    varDeps[v] = [];
    for (const [d, range] of Object.entries(deps)) {
      const di = pkgIndex.get(d);
      varDeps[v].push(di);
      const vs = matching(di, range);
      addClause([NEG(v), ...vs.map(POS)]);
    }
  }

  // Estado do CDCL.
  const assign = new Int8Array(nVars); // 0 indefinido, 1 verdadeiro, -1 falso
  const level = new Int32Array(nVars);
  const reason = new Int32Array(nVars).fill(-1);
  const activity = new Float64Array(pkgNames.length);
  let actInc = 1;
  const trail = [];
  const trailLim = [];
  let qhead = 0;
  const watches = Array.from({ length: nVars * 2 }, () => []);

  const litVal = (l) => {
    const a = assign[l >> 1];
    if (a === 0) return 0;
    return (l & 1) ? -a : a;
  };
  const enqueue = (l, r) => {
    const v = l >> 1;
    assign[v] = (l & 1) ? -1 : 1;
    level[v] = trailLim.length;
    reason[v] = r;
    trail.push(l);
  };
  const attach = (ci) => {
    const c = clauses[ci];
    watches[c[0]].push(ci);
    watches[c[1]].push(ci);
  };
  for (let ci = 0; ci < clauses.length; ci++) attach(ci);

  const propagate = () => {
    while (qhead < trail.length) {
      const falseLit = trail[qhead++] ^ 1;
      const ws = watches[falseLit];
      let i = 0, j = 0;
      for (; i < ws.length; i++) {
        const ci = ws[i];
        const c = clauses[ci];
        if (c[0] === falseLit) { c[0] = c[1]; c[1] = falseLit; }
        if (litVal(c[0]) === 1) { ws[j++] = ci; continue; }
        let moved = false;
        for (let k = 2; k < c.length; k++) {
          if (litVal(c[k]) !== -1) {
            c[1] = c[k]; c[k] = falseLit;
            watches[c[1]].push(ci);
            moved = true;
            break;
          }
        }
        if (moved) continue;
        ws[j++] = ci;
        if (litVal(c[0]) === -1) {
          for (i++; i < ws.length; i++) ws[j++] = ws[i];
          ws.length = j;
          qhead = trail.length;
          return ci;
        }
        enqueue(c[0], ci);
      }
      ws.length = j;
    }
    return -1;
  };

  const backtrack = (lvl) => {
    if (trailLim.length <= lvl) return;
    const lim = trailLim[lvl];
    for (let i = trail.length - 1; i >= lim; i--) {
      const v = trail[i] >> 1;
      assign[v] = 0; reason[v] = -1;
    }
    trail.length = lim;
    trailLim.length = lvl;
    qhead = trail.length;
  };

  const seen = new Uint8Array(nVars);
  const analyze = (confl) => {
    const cur = trailLim.length;
    const learnt = [0];
    let counter = 0;
    let p = -1;
    let idx = trail.length - 1;
    let ci = confl;
    for (;;) {
      const c = clauses[ci];
      for (const l of c) {
        const v = l >> 1;
        if (p !== -1 && v === (p >> 1)) continue;
        if (seen[v] || level[v] === 0) continue;
        seen[v] = 1;
        activity[varPkg[v]] += actInc;
        if (level[v] === cur) counter++;
        else learnt.push(l);
      }
      while (!seen[trail[idx] >> 1]) idx--;
      p = trail[idx--];
      seen[p >> 1] = 0;
      counter--;
      if (counter === 0) break;
      ci = reason[p >> 1];
    }
    learnt[0] = p ^ 1;
    let bt = 0, bi = 1;
    for (let i = 1; i < learnt.length; i++) {
      seen[learnt[i] >> 1] = 0;
      if (level[learnt[i] >> 1] > bt) { bt = level[learnt[i] >> 1]; bi = i; }
    }
    if (learnt.length > 1) [learnt[1], learnt[bi]] = [learnt[bi], learnt[1]];
    actInc *= 1.05;
    if (actInc > 1e100) { for (let i = 0; i < activity.length; i++) activity[i] *= 1e-100; actInc *= 1e-100; }
    return { learnt, bt };
  };

  for (const u of units) {
    const val = litVal(u);
    if (val === -1) return null;
    if (val === 0) enqueue(u, -1);
  }

  const rootPkgs = Object.keys(roots).map((r) => pkgIndex.get(r));
  const needed = new Uint8Array(pkgNames.length);
  const hasTrue = new Uint8Array(pkgNames.length);

  const pickDecision = () => {
    needed.fill(0); hasTrue.fill(0);
    for (const pi of rootPkgs) needed[pi] = 1;
    for (const l of trail) {
      if (l & 1) continue;
      const v = l >> 1;
      hasTrue[varPkg[v]] = 1;
      for (const d of varDeps[v]) needed[d] = 1;
    }
    let best = -1, bestScore = -Infinity;
    for (let pi = 0; pi < pkgNames.length; pi++) {
      if (!needed[pi] || hasTrue[pi]) continue;
      let free = 0;
      for (const v of pkgVars[pi]) if (assign[v] === 0) free++;
      const score = activity[pi] - free * 1e-6;
      if (score > bestScore) { bestScore = score; best = pi; }
    }
    if (best === -1) return -1;
    for (const v of pkgVars[best]) if (assign[v] === 0) return POS(v);
    return -2; // não deveria ocorrer (a propagação detectaria o conflito)
  };

  for (;;) {
    const confl = propagate();
    if (confl !== -1) {
      if (trailLim.length === 0) return null;
      const { learnt, bt } = analyze(confl);
      backtrack(bt);
      if (learnt.length === 1) {
        enqueue(learnt[0], -1);
      } else {
        clauses.push(learnt);
        attach(clauses.length - 1);
        enqueue(learnt[0], clauses.length - 1);
      }
      continue;
    }
    const d = pickDecision();
    if (d === -1) break;
    if (d === -2) return null;
    trailLim.push(trail.length);
    enqueue(d, -1);
  }

  // Monta a instalação apenas com o que é alcançável a partir das raízes.
  const chosen = new Map();
  for (let v = 0; v < nVars; v++) if (assign[v] === 1) chosen.set(varPkg[v], v);
  const result = {};
  const stack = [...rootPkgs];
  const visited = new Set();
  while (stack.length) {
    const pi = stack.pop();
    if (visited.has(pi)) continue;
    visited.add(pi);
    const v = chosen.get(pi);
    if (v === undefined) return null; // não deveria ocorrer
    result[pkgNames[pi]] = varVer[v];
    for (const d of varDeps[v]) stack.push(d);
  }
  return result;
}
