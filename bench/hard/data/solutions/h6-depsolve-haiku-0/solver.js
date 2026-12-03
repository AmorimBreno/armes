// Mini resolvedor de dependências com ranges semver (sem pré-release, sem dependências externas).

const VERSION_RE = /^\d+\.\d+\.\d+$/;

function parseVersion(v) {
  if (typeof v !== 'string' || !VERSION_RE.test(v)) {
    throw new TypeError(`versão inválida: ${JSON.stringify(v)}`);
  }
  return v.split('.').map(Number);
}

function isVersion(v) {
  return typeof v === 'string' && VERSION_RE.test(v);
}

function cmpVec(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

export function compareVersions(a, b) {
  return cmpVec(parseVersion(a), parseVersion(b));
}

// ---------- parsing de ranges ----------
// Um range vira uma lista de alternativas (||); cada alternativa é uma lista de
// predicados { op, v } combinados por E lógico. Lista vazia = aceita tudo.

// Converte uma versão possivelmente parcial em [major, minor, patch] com null para curingas.
function parseXVersion(s, original) {
  const parts = s.split('.');
  if (parts.length > 3) throw new TypeError(`range inválido: ${original}`);
  const out = [null, null, null];
  let wild = false;
  for (let i = 0; i < 3; i++) {
    const p = parts[i];
    if (p === undefined || /^[xX*]$/.test(p)) {
      wild = true;
      continue;
    }
    if (wild || !/^\d+$/.test(p)) throw new TypeError(`range inválido: ${original}`);
    out[i] = Number(p);
  }
  return out;
}

const ANY = null;

function comparatorPreds(tok, original) {
  const m = /^(<=|>=|<|>|=|~|\^)?v?(.*)$/.exec(tok);
  const op = m[1] ?? '';
  const body = m[2];
  if (body === '' && op === '') throw new TypeError(`range inválido: ${original}`);

  const [a, b, c] = parseXVersion(body === '' ? '*' : body, original);

  if (a === null) {
    // Major curinga: >=* e <=* e =*, ~* e ^* aceitam tudo; >* e <* não aceitam nada.
    if (op === '>' || op === '<') return [{ op: '<', v: [0, 0, 0] }];
    return ANY;
  }

  const full = b !== null && c !== null;
  const lo = [a, b ?? 0, c ?? 0];
  const upper = b === null ? [a + 1, 0, 0] : c === null ? [a, b + 1, 0] : null;

  switch (op) {
    case '':
    case '=':
      return full ? [{ op: '=', v: lo }] : [{ op: '>=', v: lo }, { op: '<', v: upper }];
    case '>':
      return full ? [{ op: '>', v: lo }] : [{ op: '>=', v: upper }];
    case '>=':
      return [{ op: '>=', v: lo }];
    case '<':
      return [{ op: '<', v: lo }]; // "<1.2" = "<1.2.0"; "<1" = "<1.0.0"
    case '<=':
      return full ? [{ op: '<=', v: lo }] : [{ op: '<', v: upper }];
    case '~':
      return [{ op: '>=', v: lo }, { op: '<', v: b === null ? [a + 1, 0, 0] : [a, b + 1, 0] }];
    case '^': {
      let hi;
      if (a > 0) hi = [a + 1, 0, 0];
      else if (b === null) hi = [1, 0, 0];
      else if (b > 0) hi = [0, b + 1, 0];
      else hi = c === null ? [0, 1, 0] : [0, 0, c + 1];
      return [{ op: '>=', v: lo }, { op: '<', v: hi }];
    }
    default:
      throw new TypeError(`range inválido: ${original}`);
  }
}

function hyphenPreds(from, to, original) {
  const [a, b, c] = parseXVersion(from, original);
  if (a === null) throw new TypeError(`range inválido: ${original}`);
  const preds = [{ op: '>=', v: [a, b ?? 0, c ?? 0] }];
  const [ta, tb, tc] = parseXVersion(to, original);
  if (ta === null) return preds; // limite superior curinga: sem teto
  if (tb === null) preds.push({ op: '<', v: [ta + 1, 0, 0] });
  else if (tc === null) preds.push({ op: '<', v: [ta, tb + 1, 0] });
  else preds.push({ op: '<=', v: [ta, tb, tc] });
  return preds;
}

function parseAlternative(s, original) {
  // Junta operador e versão separados por espaço (">= 1.2.3") e normaliza espaços.
  const t = s.trim().replace(/(<=|>=|<|>|=|~|\^)\s+/g, '$1');
  const tokens = t.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const preds = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i + 1] === '-') {
      if (i + 2 >= tokens.length) throw new TypeError(`range inválido: ${original}`);
      preds.push(...hyphenPreds(tokens[i], tokens[i + 2], original));
      i += 2;
    } else {
      const p = comparatorPreds(tokens[i], original);
      if (p !== ANY) preds.push(...p);
    }
  }
  return preds;
}

const rangeCache = new Map();

function parseRange(range) {
  if (typeof range !== 'string') throw new TypeError('range deve ser string');
  let alts = rangeCache.get(range);
  if (alts) return alts;
  alts = range.split('||').map((s) => parseAlternative(s, range));
  if (rangeCache.size > 10000) rangeCache.clear();
  rangeCache.set(range, alts);
  return alts;
}

function testPred(vec, p) {
  const c = cmpVec(vec, p.v);
  switch (p.op) {
    case '=': return c === 0;
    case '>': return c > 0;
    case '>=': return c >= 0;
    case '<': return c < 0;
    case '<=': return c <= 0;
    default: return false;
  }
}

function satisfiesVec(vec, alts) {
  return alts.some((preds) => preds.every((p) => testPred(vec, p)));
}

export function satisfies(version, range) {
  const alts = parseRange(range);
  if (!isVersion(version)) return false;
  return satisfiesVec(parseVersion(version), alts);
}

export function maxSatisfying(versions, range) {
  const alts = parseRange(range);
  let best = null;
  for (const v of versions) {
    if (!isVersion(v)) continue;
    if (best === null || compareVersions(v, best) > 0) {
      if (satisfiesVec(parseVersion(v), alts)) best = v;
    }
  }
  return best;
}

// ---------- resolução ----------
// Busca com backtracking guiado por:
// - filtragem para frente: o domínio de cada pacote é filtrado por TODAS as
//   restrições já acumuladas; domínio vazio falha imediatamente;
// - escolha da variável com menor domínio/peso (dom/wdeg): pacotes que causam
//   falhas ganham peso e passam a ser decididos mais cedo;
// - versões testadas da mais nova para a mais antiga.
// Como só pacotes requeridos por alguém entram na instalação, o resultado
// contém apenas pacotes alcançáveis a partir das raízes.

export function solve(registry, roots) {
  const rootReqs = new Map();
  for (const [pkg, range] of Object.entries(roots)) {
    parseRange(range);
    rootReqs.set(pkg, [range]);
  }

  const versionCache = new Map();
  const versionsOf = (pkg) => {
    let list = versionCache.get(pkg);
    if (!list) {
      const entries = Object.keys(registry[pkg] ?? {}).filter(isVersion);
      list = entries.sort((x, y) => compareVersions(y, x));
      versionCache.set(pkg, list);
    }
    return list;
  };

  const weight = new Map();
  const bump = (pkg) => weight.set(pkg, (weight.get(pkg) ?? 1) + 1);

  // Chave de estado que determina se a busca a partir daqui tem solução:
  // restrições pendentes + versões já escolhidas dos pacotes assinaláveis por
  // alguma dependência alcançável a partir dos pendentes.
  function stateKey(assign, reqs) {
    const pending = [];
    const queue = [];
    const seen = new Set();
    for (const [pkg, ranges] of reqs) {
      if (assign.has(pkg)) continue;
      pending.push(`${pkg}:${[...new Set(ranges)].sort().join(',')}`);
      seen.add(pkg);
      queue.push(pkg);
    }
    const relevant = new Set();
    while (queue.length) {
      const pkg = queue.pop();
      if (assign.has(pkg)) {
        relevant.add(`${pkg}@${assign.get(pkg)}`);
        continue;
      }
      for (const ver of versionsOf(pkg)) {
        for (const dep of Object.keys(registry[pkg][ver] ?? {})) {
          if (!seen.has(dep)) {
            seen.add(dep);
            queue.push(dep);
          }
        }
      }
    }
    pending.sort();
    return pending.join(';') + '|' + [...relevant].sort().join(';');
  }

  const failed = new Set();

  function search(assign, reqs) {
    const key = stateKey(assign, reqs);
    if (failed.has(key)) return null;
    const result = expand(assign, reqs);
    if (!result) failed.add(key);
    return result;
  }

  function expand(assign, reqs) {
    let best = null;
    let bestDomain = null;
    let bestScore = Infinity;

    for (const [pkg, ranges] of reqs) {
      if (assign.has(pkg)) continue;
      const dom = versionsOf(pkg).filter((v) => ranges.every((r) => satisfies(v, r)));
      if (dom.length === 0) {
        bump(pkg);
        return null;
      }
      const score = dom.length / (weight.get(pkg) ?? 1);
      if (score < bestScore) {
        bestScore = score;
        best = pkg;
        bestDomain = dom;
      }
    }

    if (best === null) return assign;

    for (const ver of bestDomain) {
      const next = new Map(assign);
      next.set(best, ver);
      const nreqs = new Map(reqs);
      const deps = registry[best][ver] ?? {};
      let ok = true;
      for (const [dep, range] of Object.entries(deps)) {
        if (next.has(dep)) {
          if (!satisfies(next.get(dep), range)) {
            bump(dep);
            bump(best);
            ok = false;
            break;
          }
        }
        nreqs.set(dep, [...(nreqs.get(dep) ?? []), range]);
      }
      if (!ok) continue;
      const result = search(next, nreqs);
      if (result) return result;
    }
    return null;
  }

  const result = search(new Map(), rootReqs);
  if (!result) return null;
  return Object.fromEntries(result);
}
