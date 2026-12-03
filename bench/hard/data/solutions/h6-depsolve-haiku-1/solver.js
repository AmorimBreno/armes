// Mini resolvedor de dependências com ranges semver (sem pré-release, sem dependências externas).

const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)$/;
const PARTIAL_RE = /^(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?$/;
const OP_RE = /^(<=|>=|<|>|=|~>|~|\^)?/;

// ---------- versões ----------

function parseVersion(str) {
  if (typeof str !== 'string') return null;
  const m = VERSION_RE.exec(str);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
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
  if (!pa || !pb) throw new TypeError(`versão inválida: ${a} / ${b}`);
  return cmpArr(pa, pb);
}

// ---------- ranges ----------
// Um range vira uma lista de alternativas (||); cada alternativa é uma lista
// de restrições { op, v } (E lógico). Lista vazia = aceita qualquer versão.

function matchOne(v, c) {
  const cmp = cmpArr(v, c.v);
  switch (c.op) {
    case '=': return cmp === 0;
    case '>=': return cmp >= 0;
    case '>': return cmp > 0;
    case '<=': return cmp <= 0;
    case '<': return cmp < 0;
    default: throw new Error('op interno desconhecido');
  }
}

function matchAlt(v, alt) {
  return alt.every((c) => matchOne(v, c));
}

function matchAlts(v, alts) {
  return alts.some((alt) => matchAlt(v, alt));
}

// Converte um comparador (operador colado na versão parcial/curinga) em restrições.
function parseComparator(tok) {
  const om = OP_RE.exec(tok);
  let op = om[1] ?? '';
  if (op === '~>') op = '~';
  const body = tok.slice(om[0].length).replace(/^v/, '');
  const pm = PARTIAL_RE.exec(body);
  if (!pm) throw new TypeError(`range inválido: ${tok}`);

  const parts = [pm[1], pm[2], pm[3]];
  let n = 0;
  while (n < 3 && parts[n] !== undefined && /^\d+$/.test(parts[n])) n++;
  // n = quantidade de componentes numéricos antes do primeiro curinga

  const nums = [0, 1, 2].map((i) => (i < n ? Number(parts[i]) : 0));
  const [M, m, p] = nums;
  const ver = (a, b, c) => [a, b, c];
  const c = (o, v) => ({ op: o, v });
  const NONE = [c('<', [0, 0, 0])]; // nenhuma versão satisfaz

  if (n === 0) {
    if (op === '>' || op === '<') return NONE;
    return [];
  }

  switch (op) {
    case '':
    case '=':
      if (n === 3) return [c('=', ver(M, m, p))];
      if (n === 2) return [c('>=', ver(M, m, 0)), c('<', ver(M, m + 1, 0))];
      return [c('>=', ver(M, 0, 0)), c('<', ver(M + 1, 0, 0))];
    case '>':
      if (n === 3) return [c('>', ver(M, m, p))];
      if (n === 2) return [c('>=', ver(M, m + 1, 0))];
      return [c('>=', ver(M + 1, 0, 0))];
    case '>=':
      if (n === 3) return [c('>=', ver(M, m, p))];
      if (n === 2) return [c('>=', ver(M, m, 0))];
      return [c('>=', ver(M, 0, 0))];
    case '<':
      if (n === 3) return [c('<', ver(M, m, p))];
      if (n === 2) return [c('<', ver(M, m, 0))];
      return [c('<', ver(M, 0, 0))];
    case '<=':
      if (n === 3) return [c('<=', ver(M, m, p))];
      if (n === 2) return [c('<', ver(M, m + 1, 0))];
      return [c('<', ver(M + 1, 0, 0))];
    case '~':
      if (n === 3) return [c('>=', ver(M, m, p)), c('<', ver(M, m + 1, 0))];
      if (n === 2) return [c('>=', ver(M, m, 0)), c('<', ver(M, m + 1, 0))];
      return [c('>=', ver(M, 0, 0)), c('<', ver(M + 1, 0, 0))];
    case '^': {
      const lower = c('>=', ver(M, m, p));
      if (M > 0 || n === 1) return [lower, c('<', ver(M + 1, 0, 0))];
      if (n === 2 || m > 0) return [lower, c('<', ver(0, m + 1, 0))];
      return [lower, c('<', ver(0, 0, p + 1))];
    }
    default:
      throw new TypeError(`range inválido: ${tok}`);
  }
}

function parseAlt(s) {
  if (s === '') return [];
  // junta operador e versão separados por espaço: ">= 1.2.3" -> ">=1.2.3"
  const toks = s.replace(/(<=|>=|<|>|=|~>|~|\^)\s+/g, '$1').split(/\s+/);
  const hy = toks.indexOf('-');
  if (hy !== -1) {
    if (toks.length !== 3 || hy !== 1) throw new TypeError(`range inválido: ${s}`);
    return [...parseComparator('>=' + toks[0]), ...parseComparator('<=' + toks[2])];
  }
  const cons = [];
  for (const t of toks) cons.push(...parseComparator(t));
  return cons;
}

const rangeCache = new Map();

function parseRange(range) {
  if (typeof range !== 'string') throw new TypeError('range deve ser string');
  let alts = rangeCache.get(range);
  if (alts) return alts;
  alts = range.split('||').map((s) => parseAlt(s.trim()));
  rangeCache.set(range, alts);
  return alts;
}

export function satisfies(version, range) {
  const v = parseVersion(version);
  const alts = parseRange(range);
  if (!v) return false;
  return matchAlts(v, alts);
}

export function maxSatisfying(versions, range) {
  const alts = parseRange(range);
  let best = null;
  let bestV = null;
  for (const s of versions) {
    const v = parseVersion(s);
    if (!v || !matchAlts(v, alts)) continue;
    if (bestV === null || cmpArr(v, bestV) > 0) {
      best = s;
      bestV = v;
    }
  }
  return best;
}

// ---------- resolução ----------

export function solve(registry, roots) {
  // Pré-processa o registro: entradas com versão válida, ordenadas da mais nova para a mais antiga.
  const reg = new Map();
  for (const [name, versions] of Object.entries(registry)) {
    const entries = [];
    for (const [verStr, deps] of Object.entries(versions)) {
      const pv = parseVersion(verStr);
      if (!pv) continue;
      const depList = Object.entries(deps ?? {}).map(([d, r]) => [d, parseRange(r)]);
      entries.push({ ver: verStr, pv, deps: depList });
    }
    entries.sort((a, b) => cmpArr(b.pv, a.pv));
    reg.set(name, entries);
  }

  const rootCons = new Map();
  for (const [name, range] of Object.entries(roots)) {
    rootCons.set(name, [parseRange(range)]);
  }

  // Propagação de consistência de arco sobre os pacotes potencialmente alcançáveis.
  // dom[n] = versões de n ainda possíveis. Uma versão é removida se alguma dependência
  // dela não tem nenhuma versão possível compatível (se ela for escolhida, a dependência
  // é obrigatória). A remoção se propaga até o ponto fixo, então becos sem saída são
  // detectados perto da causa, não depois de uma busca exponencial.
  // Retorna null se algum pacote obrigatório (em `cons`) ficar sem versão.
  function propagate(assigned, cons) {
    const pot = new Set();
    const stack = [...cons.keys()];
    while (stack.length) {
      const n = stack.pop();
      if (pot.has(n)) continue;
      pot.add(n);
      for (const e of reg.get(n) ?? []) for (const [d] of e.deps) if (!pot.has(d)) stack.push(d);
    }

    const dom = new Map();
    for (const n of pot) {
      if (assigned.has(n)) {
        dom.set(n, [assigned.get(n)]);
        continue;
      }
      const rs = cons.get(n) ?? [];
      dom.set(n, (reg.get(n) ?? []).filter((e) => rs.every((alts) => matchAlts(e.pv, alts))));
    }

    let changed = true;
    while (changed) {
      changed = false;
      for (const n of pot) {
        const cur = dom.get(n);
        const next = cur.filter((e) =>
          e.deps.every(([d, alts]) => {
            if (d === n) return matchAlts(e.pv, alts); // auto-dependência
            return dom.get(d).some((e2) => matchAlts(e2.pv, alts));
          }),
        );
        if (next.length !== cur.length) {
          dom.set(n, next);
          changed = true;
        }
      }
    }

    for (const n of cons.keys()) if (dom.get(n).length === 0) return null;
    return dom;
  }

  function search(assigned, cons) {
    const dom = propagate(assigned, cons);
    if (!dom) return null;

    // escolhe o pacote obrigatório não atribuído com menos opções restantes
    let pick = null;
    let pickDom = null;
    for (const name of cons.keys()) {
      if (assigned.has(name)) continue;
      const d = dom.get(name);
      if (pickDom === null || d.length < pickDom.length) {
        pick = name;
        pickDom = d;
      }
    }
    if (pick === null) return assigned; // todos os pacotes alcançáveis estão atribuídos

    for (const entry of pickDom) {
      const a2 = new Map(assigned);
      a2.set(pick, entry);
      const c2 = new Map(cons);
      for (const [d, alts] of entry.deps) {
        c2.set(d, [...(c2.get(d) ?? []), alts]);
      }
      const res = search(a2, c2);
      if (res) return res;
    }
    return null;
  }

  const result = search(new Map(), rootCons);
  if (!result) return null;
  const out = {};
  for (const [name, entry] of result) out[name] = entry.ver;
  return out;
}
