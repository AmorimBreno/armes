// Mini resolvedor de dependências com ranges semver (sem dependências externas).
// A resolução é codificada em SAT (uma variável por pacote@versão) e resolvida
// com CDCL (propagação por watched literals + aprendizado 1UIP + backjumping).

// ---------------------------------------------------------------------------
// Versões
// ---------------------------------------------------------------------------

const VERSION_RE = /^\d+\.\d+\.\d+$/;

/** Devolve [major, minor, patch] ou null se a string não for X.Y.Z. */
function parseVersion(s) {
  if (typeof s !== 'string' || !VERSION_RE.test(s)) return null;
  return s.split('.').map(Number);
}

function cmpTuple(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

export function compareVersions(a, b) {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  if (!va || !vb) throw new TypeError(`versão inválida: ${a} / ${b}`);
  return cmpTuple(va, vb);
}

// ---------------------------------------------------------------------------
// Ranges
// Um range vira uma lista de alternativas (||); cada alternativa é uma lista
// de restrições primitivas {op, v} combinadas por E lógico. Lista vazia = qualquer.
// ---------------------------------------------------------------------------

const rangeCache = new Map();

/** Soma 1 na posição idx e zera as seguintes: bump([1,2,3], 1) = [1,3,0]. */
function bump(v, idx) {
  return [0, 1, 2].map((i) => (i < idx ? v[i] : i === idx ? v[i] + 1 : 0));
}

/**
 * Interpreta uma versão possivelmente parcial (1, 1.2, 1.x, 1.2.*, *, x).
 * fixed = quantas partes numéricas foram especificadas (0..3).
 */
function parsePartial(s) {
  if (typeof s !== 'string' || s === '') throw new TypeError('versão vazia no range');
  if (/^[xX*]$/.test(s)) return { fixed: 0, v: [0, 0, 0] };
  const parts = s.split('.');
  if (parts.length > 3) throw new TypeError(`range inválido: ${s}`);
  const v = [0, 0, 0];
  let fixed = 0;
  for (const p of parts) {
    if (/^[xX*]$/.test(p)) break;
    if (!/^\d+$/.test(p)) throw new TypeError(`range inválido: ${s}`);
    v[fixed] = Number(p);
    fixed++;
  }
  return { fixed, v };
}

const NOTHING = [{ op: '<', v: [0, 0, 0] }]; // nenhuma versão é < 0.0.0

function comparatorConstraints(op, s) {
  const { fixed, v } = parsePartial(s);
  const C = (o, ver) => ({ op: o, v: ver });
  switch (op) {
    case '':
    case '=':
      if (fixed === 0) return [];
      if (fixed === 3) return [C('=', v)];
      return [C('>=', v), C('<', bump(v, fixed - 1))];
    case '>':
      if (fixed === 0) return NOTHING;
      if (fixed === 3) return [C('>', v)];
      return [C('>=', bump(v, fixed - 1))];
    case '>=':
      return fixed === 0 ? [] : [C('>=', v)];
    case '<':
      return fixed === 0 ? NOTHING : [C('<', v)];
    case '<=':
      if (fixed === 0) return [];
      if (fixed === 3) return [C('<=', v)];
      return [C('<', bump(v, fixed - 1))];
    case '~':
      if (fixed === 0) return [];
      return [C('>=', v), C('<', bump(v, fixed === 1 ? 0 : 1))];
    case '^': {
      if (fixed === 0) return [];
      let idx = 0;
      while (idx < fixed - 1 && v[idx] === 0) idx++;
      return [C('>=', v), C('<', bump(v, idx))];
    }
    default:
      throw new TypeError(`operador desconhecido: ${op}`);
  }
}

function hyphenConstraints(a, b) {
  const A = parsePartial(a);
  const B = parsePartial(b);
  const out = [];
  if (A.fixed > 0) out.push({ op: '>=', v: A.v });
  if (B.fixed === 3) out.push({ op: '<=', v: B.v });
  else if (B.fixed > 0) out.push({ op: '<', v: bump(B.v, B.fixed - 1) });
  return out;
}

function parseAlternative(text) {
  const toks = text.split(/\s+/).filter(Boolean);
  if (toks.length === 3 && toks[1] === '-') return hyphenConstraints(toks[0], toks[2]);
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    let t = toks[i];
    // tolera ">= 1.2.3" (operador separado por espaço)
    if (/^(<=|>=|<|>|=|~|\^)$/.test(t) && i + 1 < toks.length) t += toks[++i];
    const m = /^(<=|>=|<|>|=|~|\^)?(.*)$/.exec(t);
    out.push(...comparatorConstraints(m[1] || '', m[2]));
  }
  return out;
}

function parseRange(range) {
  if (typeof range !== 'string') throw new TypeError('range deve ser string');
  let alts = rangeCache.get(range);
  if (!alts) {
    alts = range.split('||').map((alt) => parseAlternative(alt.trim()));
    rangeCache.set(range, alts);
  }
  return alts;
}

function matchesConstraint(t, c) {
  const d = cmpTuple(t, c.v);
  switch (c.op) {
    case '=': return d === 0;
    case '>': return d > 0;
    case '>=': return d >= 0;
    case '<': return d < 0;
    case '<=': return d <= 0;
    default: return false;
  }
}

function tupleSatisfies(t, alts) {
  return alts.some((alt) => alt.every((c) => matchesConstraint(t, c)));
}

export function satisfies(version, range) {
  const alts = parseRange(range);
  const t = parseVersion(version);
  if (!t) return false;
  return tupleSatisfies(t, alts);
}

export function maxSatisfying(versions, range) {
  const alts = parseRange(range);
  let best = null;
  let bestT = null;
  for (const s of versions) {
    const t = parseVersion(s);
    if (!t || !tupleSatisfies(t, alts)) continue;
    if (bestT === null || cmpTuple(t, bestT) > 0) {
      best = s;
      bestT = t;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// SAT (CDCL)
// Literais: var v -> positivo 2v (pacote@versão escolhido), negativo 2v+1.
// ---------------------------------------------------------------------------

/**
 * clauses: arrays de literais com >= 2 literais, sem duplicatas nem tautologias.
 * obligs: [{ lits, guard }] cláusulas que exigem escolha quando o guard (literal)
 *         não está livre; guard = -1 para cláusulas sem guarda (raízes).
 * units: literais forçados no nível 0.
 * Devolve Int8Array de valores (1 verdadeiro, -1 falso) ou null se insatisfazível.
 */
function runSat(numVars, clauses, obligs, units) {
  const val = new Int8Array(numVars + 1);
  const level = new Int32Array(numVars + 1);
  const reason = new Int32Array(numVars + 1).fill(-1);
  const trail = [];
  const trailLim = [];
  let qhead = 0;
  const watches = Array.from({ length: 2 * numVars + 2 }, () => []);

  for (let c = 0; c < clauses.length; c++) {
    watches[clauses[c][0]].push(c);
    watches[clauses[c][1]].push(c);
  }

  const value = (l) => (l & 1 ? -val[l >> 1] : val[l >> 1]);

  const enqueue = (l, r) => {
    const v = l >> 1;
    val[v] = l & 1 ? -1 : 1;
    level[v] = trailLim.length;
    reason[v] = r;
    trail.push(l);
  };

  const propagate = () => {
    while (qhead < trail.length) {
      const p = trail[qhead++];
      const fl = p ^ 1; // literal que acabou de ficar falso
      const ws = watches[fl];
      let i = 0;
      let j = 0;
      while (i < ws.length) {
        const c = ws[i++];
        const lits = clauses[c];
        if (lits[0] === fl) {
          lits[0] = lits[1];
          lits[1] = fl;
        }
        if (value(lits[0]) === 1) {
          ws[j++] = c;
          continue;
        }
        let moved = false;
        for (let k = 2; k < lits.length; k++) {
          if (value(lits[k]) !== -1) {
            lits[1] = lits[k];
            lits[k] = fl;
            watches[lits[1]].push(c);
            moved = true;
            break;
          }
        }
        if (moved) continue;
        ws[j++] = c;
        if (value(lits[0]) === -1) {
          while (i < ws.length) ws[j++] = ws[i++];
          ws.length = j;
          qhead = trail.length;
          return c;
        }
        enqueue(lits[0], c);
      }
      ws.length = j;
    }
    return -1;
  };

  // Análise de conflito 1UIP. Devolve null se o conflito é no nível 0 (insatisfazível).
  const analyze = (confl) => {
    const seen = new Uint8Array(numVars + 1);
    const learnt = [-1];
    const cur = trailLim.length;
    let pathC = 0;
    let p = -1;
    let idx = trail.length - 1;
    let c = confl;
    do {
      for (const q of clauses[c]) {
        if (q === p) continue;
        const v = q >> 1;
        if (!seen[v] && level[v] > 0) {
          seen[v] = 1;
          if (level[v] >= cur) pathC++;
          else learnt.push(q);
        }
      }
      if (pathC === 0) return null;
      while (!seen[trail[idx] >> 1]) idx--;
      p = trail[idx--];
      c = reason[p >> 1];
      seen[p >> 1] = 0;
      pathC--;
    } while (pathC > 0);
    learnt[0] = p ^ 1;

    let bt = 0;
    if (learnt.length > 1) {
      let maxI = 1;
      for (let k = 2; k < learnt.length; k++) {
        if (level[learnt[k] >> 1] > level[learnt[maxI] >> 1]) maxI = k;
      }
      [learnt[1], learnt[maxI]] = [learnt[maxI], learnt[1]];
      bt = level[learnt[1] >> 1];
    }
    return { learnt, bt };
  };

  const backtrack = (lvl) => {
    if (trailLim.length <= lvl) return;
    const lim = trailLim[lvl];
    for (let k = trail.length - 1; k >= lim; k--) {
      const v = trail[k] >> 1;
      val[v] = 0;
      reason[v] = -1;
    }
    trail.length = lim;
    qhead = lim;
    trailLim.length = lvl;
  };

  // Decisão guiada pela estrutura: primeira obrigação não satisfeita, na ordem
  // das raízes e depois das dependências, sempre pela versão mais nova livre.
  const pickDecision = () => {
    for (const ob of obligs) {
      if (ob.guard >= 0 && value(ob.guard) === 0) continue; // pacote ainda não escolhido
      let firstFree = -1;
      let sat = false;
      for (const q of ob.lits) {
        const x = value(q);
        if (x === 1) {
          sat = true;
          break;
        }
        if (x === 0 && firstFree < 0) firstFree = q;
      }
      if (!sat && firstFree >= 0) return firstFree;
    }
    return -1;
  };

  for (const l of units) {
    const x = value(l);
    if (x === -1) return null;
    if (x === 0) enqueue(l, -1);
  }

  for (;;) {
    const confl = propagate();
    if (confl >= 0) {
      if (trailLim.length === 0) return null;
      const res = analyze(confl);
      if (!res) return null;
      backtrack(res.bt);
      const { learnt } = res;
      if (learnt.length === 1) {
        enqueue(learnt[0], -1);
      } else {
        const ci = clauses.length;
        clauses.push(learnt);
        watches[learnt[0]].push(ci);
        watches[learnt[1]].push(ci);
        enqueue(learnt[0], ci);
      }
      continue;
    }
    let lit = pickDecision();
    if (lit < 0) {
      // nada demandado: as variáveis livres podem ser "não escolhidas"
      for (let v = 1; v <= numVars; v++) {
        if (val[v] === 0) {
          lit = 2 * v + 1;
          break;
        }
      }
    }
    if (lit < 0) break; // modelo completo
    trailLim.push(trail.length);
    enqueue(lit, -1);
  }
  return val;
}

// ---------------------------------------------------------------------------
// Resolução
// ---------------------------------------------------------------------------

/**
 * registry: { [pacote]: { [versão]: { [dep]: range } } }
 * roots:    { [pacote]: range }
 * Devolve { [pacote]: versão } ou null se não houver instalação válida.
 */
export function solve(registry, roots) {
  // 1. Variáveis: uma por pacote@versão válida, versões mais novas primeiro.
  const pkgVars = new Map(); // nome -> [{ ver, t, id }]
  const varInfo = [null]; // id -> { name, ver }
  for (const name of Object.keys(registry)) {
    const vers = Object.keys(registry[name])
      .map((ver) => ({ ver, t: parseVersion(ver) }))
      .filter((e) => e.t)
      .sort((a, b) => cmpTuple(b.t, a.t));
    pkgVars.set(
      name,
      vers.map((e) => {
        varInfo.push({ name, ver: e.ver });
        return { ver: e.ver, t: e.t, id: varInfo.length - 1 };
      }),
    );
  }
  const numVars = varInfo.length - 1;

  // 2. Cláusulas.
  const clauses = [];
  const obligs = [];
  const units = [];
  let unsat = false;
  // guard: literal que, se verdadeiro, obriga a cláusula; -1 = raiz; null = não é obrigação.
  const addClause = (lits, guard) => {
    const set = [...new Set(lits)];
    if (set.some((l) => set.includes(l ^ 1))) return; // tautologia
    if (set.length === 0) {
      unsat = true;
      return;
    }
    if (set.length === 1) {
      units.push(set[0]);
      return;
    }
    clauses.push(set);
    if (guard !== null) obligs.push({ lits: set, guard });
  };

  // Raízes: alguma versão aceitável deve ser escolhida.
  for (const [name, range] of Object.entries(roots)) {
    const alts = parseRange(range);
    const accepted = (pkgVars.get(name) || [])
      .filter((e) => tupleSatisfies(e.t, alts))
      .map((e) => 2 * e.id);
    if (accepted.length === 0) return null;
    addClause(accepted, -1);
  }

  // Dependências: escolher pkg@v implica escolher uma versão aceitável de cada dep.
  for (const name of Object.keys(registry)) {
    for (const { ver, id } of pkgVars.get(name)) {
      const deps = registry[name][ver] || {};
      for (const [dep, range] of Object.entries(deps)) {
        const alts = parseRange(range);
        const accepted = (pkgVars.get(dep) || [])
          .filter((e) => tupleSatisfies(e.t, alts))
          .map((e) => 2 * e.id);
        const guard = 2 * id + 1; // ¬x_pkg
        addClause([guard, ...accepted], guard);
      }
    }
  }

  // No máximo uma versão por pacote.
  for (const list of pkgVars.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        addClause([2 * list[i].id + 1, 2 * list[j].id + 1], null);
      }
    }
  }

  if (unsat) return null;

  // 3. Busca.
  const assign = runSat(numVars, clauses, obligs, units);
  if (!assign) return null;

  const chosen = new Map();
  for (let id = 1; id <= numVars; id++) {
    if (assign[id] === 1) chosen.set(varInfo[id].name, varInfo[id].ver);
  }

  // 4. Poda: só o que é alcançável a partir das raízes.
  const result = {};
  const stack = Object.keys(roots);
  while (stack.length > 0) {
    const name = stack.pop();
    if (Object.hasOwn(result, name)) continue;
    const ver = chosen.get(name);
    if (ver === undefined) return null;
    result[name] = ver;
    for (const dep of Object.keys(registry[name][ver] || {})) {
      if (!Object.hasOwn(result, dep)) stack.push(dep);
    }
  }
  return result;
}
