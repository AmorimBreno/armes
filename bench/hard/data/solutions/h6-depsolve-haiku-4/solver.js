// Mini resolvedor de dependências com ranges semver (sem pré-release).
// Sem dependências externas. Ranges viram conjuntos de primitivos de comparação;
// a resolução é codificada como SAT e resolvida por CDCL (propagação com
// watched literals, aprendizado 1UIP e backjumping).

const VERSION_RE = /^\d+\.\d+\.\d+$/;
const PARTIAL_RE = /^(?:[xX*]|\d+)(?:\.(?:[xX*]|\d+)){0,2}$/;
const COMPARATOR_RE = /^(<=|>=|<|>|=|~|\^)?(.*)$/;
const WILD = new Set(['x', 'X', '*']);

// ---------- versões ----------

function parseVersion(s) {
  if (typeof s !== 'string' || !VERSION_RE.test(s)) return null;
  return s.split('.').map(Number);
}

function cmpArr(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa) throw new TypeError(`versão inválida: ${a}`);
  if (!pb) throw new TypeError(`versão inválida: ${b}`);
  return cmpArr(pa, pb);
}

// ---------- ranges ----------
// Um range compilado é uma lista de alternativas (||); cada alternativa é uma
// lista de primitivos { c: '=' | '>' | '>=' | '<' | '<=', v: [M, m, p] }.
// Alternativa vazia = qualquer versão.

// Converte uma versão parcial ("1", "1.2", "1.x", "1.2.3") em [M, m, p],
// usando null para as partes curinga/ausentes.
function parsePartial(s) {
  const parts = s.split('.');
  const nums = [null, null, null];
  for (let i = 0; i < parts.length; i++) {
    if (WILD.has(parts[i])) break;
    nums[i] = Number(parts[i]);
  }
  return nums;
}

function comparatorPrims(op, nums) {
  const [M, m, p] = nums;
  const ANY = [];
  const NONE = [{ c: '<', v: [0, 0, 0] }]; // nada é menor que 0.0.0
  if (M === null) {
    // Curinga na major: ">*" e "<*" não aceitam nada; o resto aceita tudo.
    return op === '<' || op === '>' ? NONE : ANY;
  }
  const v = [M, m ?? 0, p ?? 0];
  const full = m !== null && p !== null;
  const fromMajor = [{ c: '>=', v: [M, 0, 0] }, { c: '<', v: [M + 1, 0, 0] }];
  const fromMinor = m === null ? fromMajor : [{ c: '>=', v }, { c: '<', v: [M, m + 1, 0] }];

  switch (op) {
    case '':
    case '=':
      if (full) return [{ c: '=', v }];
      return m === null ? fromMajor : [{ c: '>=', v }, { c: '<', v: [M, m + 1, 0] }];
    case '>':
      if (m === null) return [{ c: '>=', v: [M + 1, 0, 0] }];
      if (p === null) return [{ c: '>=', v: [M, m + 1, 0] }];
      return [{ c: '>', v }];
    case '>=':
      return [{ c: '>=', v }];
    case '<':
      return [{ c: '<', v }];
    case '<=':
      if (m === null) return [{ c: '<', v: [M + 1, 0, 0] }];
      if (p === null) return [{ c: '<', v: [M, m + 1, 0] }];
      return [{ c: '<=', v }];
    case '~':
      return fromMinor;
    case '^': {
      if (m === null) return fromMajor;
      let upper;
      if (M > 0) upper = [M + 1, 0, 0];
      else if (m > 0) upper = [0, m + 1, 0];
      else if (p === null) upper = [0, 1, 0];
      else upper = [0, 0, p + 1];
      return [{ c: '>=', v }, { c: '<', v: upper }];
    }
    default:
      throw new TypeError(`operador desconhecido: ${op}`);
  }
}

function parseComparator(tok) {
  const m = COMPARATOR_RE.exec(tok);
  const op = m[1] ?? '';
  const body = m[2];
  if (!PARTIAL_RE.test(body)) throw new TypeError(`range inválido: "${tok}"`);
  return comparatorPrims(op, parsePartial(body));
}

function parseAlternative(s) {
  if (s === '') return [];
  // "> 1.2" -> ">1.2": permite espaço entre operador e versão.
  const norm = s.replace(/(<=|>=|[<>=~^])\s+/g, '$1');
  const tokens = norm.split(/\s+/);
  if (tokens.length === 3 && tokens[1] === '-') {
    const lo = parsePartial(validPartial(tokens[0]));
    const hi = parsePartial(validPartial(tokens[2]));
    const prims = [];
    if (lo[0] !== null) prims.push({ c: '>=', v: [lo[0], lo[1] ?? 0, lo[2] ?? 0] });
    if (hi[0] !== null) prims.push(...comparatorPrims('<=', hi));
    return prims;
  }
  const prims = [];
  for (const tok of tokens) prims.push(...parseComparator(tok));
  return prims;
}

function validPartial(s) {
  if (!PARTIAL_RE.test(s)) throw new TypeError(`range inválido: "${s}"`);
  return s;
}

const rangeCache = new Map();

function parseRange(range) {
  if (typeof range !== 'string') throw new TypeError('range deve ser string');
  let alts = rangeCache.get(range);
  if (alts === undefined) {
    alts = range.split('||').map((s) => parseAlternative(s.trim()));
    if (rangeCache.size > 10000) rangeCache.clear();
    rangeCache.set(range, alts);
  }
  return alts;
}

function matchesParsed(alts, v) {
  return alts.some((prims) =>
    prims.every((p) => {
      const c = cmpArr(v, p.v);
      switch (p.c) {
        case '=': return c === 0;
        case '>': return c > 0;
        case '>=': return c >= 0;
        case '<': return c < 0;
        case '<=': return c <= 0;
        default: return false;
      }
    }),
  );
}

export function satisfies(version, range) {
  const alts = parseRange(range);
  const v = parseVersion(version);
  return v !== null && matchesParsed(alts, v);
}

export function maxSatisfying(versions, range) {
  const alts = parseRange(range);
  let best = null;
  let bestV = null;
  for (const ver of versions) {
    const v = parseVersion(ver);
    if (!v || !matchesParsed(alts, v)) continue;
    if (bestV === null || cmpArr(v, bestV) > 0) {
      best = ver;
      bestV = v;
    }
  }
  return best;
}

// ---------- SAT / CDCL ----------
// Literais: 2*var = positivo, 2*var+1 = negativo.

class Sat {
  constructor(n) {
    this.n = n;
    this.assign = new Int8Array(n); // 0 livre, 1 verdadeiro, -1 falso
    this.level = new Int32Array(n);
    this.reason = new Int32Array(n).fill(-1);
    this.trail = [];
    this.trailLim = [];
    this.qhead = 0;
    this.clauses = [];
    this.watches = Array.from({ length: 2 * n }, () => []);
    this.units = [];
    this.ok = true;
  }

  value(l) {
    const a = this.assign[l >> 1];
    return l & 1 ? -a : a;
  }

  addClause(lits) {
    const set = new Set(lits);
    for (const l of set) if (set.has(l ^ 1)) return; // tautologia
    const c = [...set];
    if (c.length === 0) {
      this.ok = false;
    } else if (c.length === 1) {
      this.units.push(c[0]);
    } else {
      const ci = this.clauses.length;
      this.clauses.push(c);
      this.watches[c[0]].push(ci);
      this.watches[c[1]].push(ci);
    }
  }

  enqueue(l, reason) {
    const v = l >> 1;
    this.assign[v] = l & 1 ? -1 : 1;
    this.level[v] = this.trailLim.length;
    this.reason[v] = reason;
    this.trail.push(l);
  }

  propagate() {
    while (this.qhead < this.trail.length) {
      const fl = this.trail[this.qhead++] ^ 1; // literal que ficou falso
      const ws = this.watches[fl];
      let i = 0;
      let j = 0;
      while (i < ws.length) {
        const ci = ws[i++];
        const c = this.clauses[ci];
        if (c[0] === fl) {
          c[0] = c[1];
          c[1] = fl;
        }
        const first = c[0];
        if (this.value(first) === 1) {
          ws[j++] = ci;
          continue;
        }
        let moved = false;
        for (let k = 2; k < c.length; k++) {
          if (this.value(c[k]) !== -1) {
            c[1] = c[k];
            c[k] = fl;
            this.watches[c[1]].push(ci);
            moved = true;
            break;
          }
        }
        if (moved) continue;
        ws[j++] = ci;
        if (this.value(first) === -1) {
          while (i < ws.length) ws[j++] = ws[i++];
          ws.length = j;
          this.qhead = this.trail.length;
          return ci;
        }
        this.enqueue(first, ci);
      }
      ws.length = j;
    }
    return -1;
  }

  // Análise de conflito 1UIP. Devolve a cláusula aprendida e o nível de backjump.
  analyze(confl) {
    const seen = new Uint8Array(this.n);
    const out = [-1];
    const dl = this.trailLim.length;
    let pathC = 0;
    let p = -1;
    let idx = this.trail.length - 1;
    let c = confl;
    do {
      for (const q of this.clauses[c]) {
        if (q === p) continue;
        const v = q >> 1;
        if (!seen[v] && this.level[v] > 0) {
          seen[v] = 1;
          if (this.level[v] >= dl) pathC++;
          else out.push(q);
        }
      }
      while (!seen[this.trail[idx] >> 1]) idx--;
      p = this.trail[idx];
      idx--;
      c = this.reason[p >> 1];
      seen[p >> 1] = 0;
      pathC--;
    } while (pathC > 0);
    out[0] = p ^ 1;

    let bt = 0;
    if (out.length > 1) {
      let mi = 1;
      for (let i = 2; i < out.length; i++) {
        if (this.level[out[i] >> 1] > this.level[out[mi] >> 1]) mi = i;
      }
      [out[1], out[mi]] = [out[mi], out[1]];
      bt = this.level[out[1] >> 1];
    }
    return { learnt: out, bt };
  }

  cancelUntil(lvl) {
    if (this.trailLim.length <= lvl) return;
    const lim = this.trailLim[lvl];
    for (let i = this.trail.length - 1; i >= lim; i--) {
      const v = this.trail[i] >> 1;
      this.assign[v] = 0;
      this.reason[v] = -1;
    }
    this.trail.length = lim;
    this.trailLim.length = lvl;
    this.qhead = lim;
  }

  // `pick(sat)` devolve um literal de decisão (não atribuído) ou -1 se completo.
  solve(pick) {
    if (!this.ok) return false;
    for (const u of this.units) {
      const val = this.value(u);
      if (val === -1) return false;
      if (val === 0) this.enqueue(u, -1);
    }
    while (true) {
      const confl = this.propagate();
      if (confl >= 0) {
        if (this.trailLim.length === 0) return false;
        const { learnt, bt } = this.analyze(confl);
        this.cancelUntil(bt);
        if (learnt.length === 1) {
          this.enqueue(learnt[0], -1);
        } else {
          const ci = this.clauses.length;
          this.clauses.push(learnt);
          this.watches[learnt[0]].push(ci);
          this.watches[learnt[1]].push(ci);
          this.enqueue(learnt[0], ci);
        }
      } else {
        const d = pick(this);
        if (d < 0) return true;
        this.trailLim.push(this.trail.length);
        this.enqueue(d, -1);
      }
    }
  }
}

// ---------- resolução ----------

export function solve(registry, roots) {
  const pkgNames = Object.keys(registry);
  const pkgIdx = new Map(pkgNames.map((n, i) => [n, i]));

  // Variáveis: uma por (pacote, versão). Versões de cada pacote, da mais nova para a mais velha.
  const pkgVars = []; // pkgVars[p] = [varId, ...]
  const varPkg = [];
  const varVer = [];
  const varDeps = []; // varDeps[var] = [{ pkg, alts }]
  let nVars = 0;
  for (const name of pkgNames) {
    const verStrs = Object.keys(registry[name]);
    for (const ver of verStrs) {
      if (!parseVersion(ver)) throw new TypeError(`versão inválida no registro: ${name}@${ver}`);
    }
    verStrs.sort((a, b) => compareVersions(b, a));
    const ids = [];
    for (const ver of verStrs) {
      const id = nVars++;
      ids.push(id);
      varPkg.push(pkgIdx.get(name));
      varVer.push(ver);
      const deps = [];
      for (const [dname, range] of Object.entries(registry[name][ver] ?? {})) {
        deps.push({ name: dname, alts: parseRange(range) });
      }
      varDeps.push(deps);
    }
    pkgVars.push(ids);
  }

  const candidates = (name, alts) => {
    const p = pkgIdx.get(name);
    if (p === undefined) return [];
    return pkgVars[p]
      .filter((id) => matchesParsed(alts, parseVersion(varVer[id])))
      .map((id) => id);
  };

  const sat = new Sat(nVars);
  const pos = (id) => 2 * id;
  const neg = (id) => 2 * id + 1;

  // Uma versão por pacote.
  for (const ids of pkgVars) {
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) sat.addClause([neg(ids[i]), neg(ids[j])]);
    }
  }

  // Raízes.
  const rootPkgs = [];
  for (const [name, range] of Object.entries(roots)) {
    const alts = parseRange(range);
    const cands = candidates(name, alts);
    if (cands.length === 0) return null;
    sat.addClause(cands.map(pos));
    rootPkgs.push(pkgIdx.get(name));
  }

  // Dependências: instalar x exige alguma versão que satisfaça cada range.
  const depCands = []; // depCands[var] = [{ pkg, cands }]
  for (let id = 0; id < nVars; id++) {
    depCands[id] = [];
    for (const dep of varDeps[id]) {
      const cands = candidates(dep.name, dep.alts);
      depCands[id].push({ pkg: pkgIdx.get(dep.name) ?? -1, cands });
      sat.addClause([neg(id), ...cands.map(pos)]);
    }
  }

  // Decisão: só em pacotes necessários (raiz ou dependência de algo instalado),
  // que ainda não têm versão; escolhe o pacote com menos opções e a versão mais nova.
  const nPkgs = pkgNames.length;
  const pick = (s) => {
    const needed = new Uint8Array(nPkgs);
    const hasTrue = new Uint8Array(nPkgs);
    for (const p of rootPkgs) needed[p] = 1;
    for (let id = 0; id < nVars; id++) {
      if (s.assign[id] !== 1) continue;
      hasTrue[varPkg[id]] = 1;
      for (const d of depCands[id]) if (d.pkg >= 0) needed[d.pkg] = 1;
    }
    let best = -1;
    let bestCount = Infinity;
    for (let p = 0; p < nPkgs; p++) {
      if (!needed[p] || hasTrue[p]) continue;
      let count = 0;
      for (const id of pkgVars[p]) if (s.assign[id] !== -1) count++;
      if (count < bestCount) {
        best = p;
        bestCount = count;
      }
    }
    if (best < 0) return -1;
    for (const id of pkgVars[best]) if (s.assign[id] === 0) return pos(id);
    return -1;
  };

  if (!sat.solve(pick)) return null;

  // Instalação: versões verdadeiras, mantendo só o que é alcançável a partir das raízes.
  const chosen = new Map(); // pkg index -> var id
  for (let id = 0; id < nVars; id++) {
    if (sat.assign[id] === 1) chosen.set(varPkg[id], id);
  }
  const result = {};
  const stack = [...rootPkgs];
  const seenPkg = new Set();
  while (stack.length) {
    const p = stack.pop();
    if (seenPkg.has(p)) continue;
    seenPkg.add(p);
    const id = chosen.get(p);
    if (id === undefined) return null; // não deveria ocorrer
    result[pkgNames[p]] = varVer[id];
    for (const d of depCands[id]) if (d.pkg >= 0) stack.push(d.pkg);
  }
  return result;
}
