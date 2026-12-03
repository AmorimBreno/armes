// Mini resolvedor de dependências com ranges semver (sem pré-release, sem dependências externas).

// ---------- versões ----------

function parseVersion(s) {
  if (typeof s !== 'string') return null;
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(s.trim());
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
// Um "parcial" é { M, m, p } onde null significa curinga.

function parsePartial(tok) {
  const s = tok.startsWith('v') ? tok.slice(1) : tok;
  const parts = s.split('.');
  if (parts.length < 1 || parts.length > 3) throw new TypeError(`range inválido: ${tok}`);
  const out = [];
  let wild = false;
  for (let i = 0; i < 3; i++) {
    const part = parts[i];
    if (part === undefined || /^[xX*]$/.test(part)) {
      if (part !== undefined) wild = true;
      out.push(null);
      wild = true;
      continue;
    }
    if (wild || !/^\d+$/.test(part)) throw new TypeError(`range inválido: ${tok}`);
    out.push(Number(part));
  }
  return { M: out[0], m: out[1], p: out[2] };
}

// Cada comparador vira uma lista de predicados [op, limite] (E lógico).
function comparatorPreds(op, tok) {
  const { M, m, p } = parsePartial(tok);
  const lo = [M ?? 0, m ?? 0, p ?? 0];
  switch (op) {
    case '':
    case '=':
      if (M === null) return [];
      if (m === null) return [['>=', [M, 0, 0]], ['<', [M + 1, 0, 0]]];
      if (p === null) return [['>=', [M, m, 0]], ['<', [M, m + 1, 0]]];
      return [['==', lo]];
    case '>':
      if (M === null) return [['never']];
      if (m === null) return [['>=', [M + 1, 0, 0]]];
      if (p === null) return [['>=', [M, m + 1, 0]]];
      return [['>', lo]];
    case '>=':
      if (M === null) return [];
      return [['>=', lo]];
    case '<':
      if (M === null) return [['never']];
      if (m === null) return [['<', [M, 0, 0]]];
      if (p === null) return [['<', [M, m, 0]]];
      return [['<', lo]];
    case '<=':
      if (M === null) return [];
      if (m === null) return [['<', [M + 1, 0, 0]]];
      if (p === null) return [['<', [M, m + 1, 0]]];
      return [['<=', lo]];
    case '~':
      if (M === null) return [];
      if (m === null) return [['>=', [M, 0, 0]], ['<', [M + 1, 0, 0]]];
      return [['>=', lo], ['<', [M, m + 1, 0]]];
    case '^': {
      if (M === null) return [];
      let upper;
      if (M > 0) upper = [M + 1, 0, 0];
      else if (m === null) upper = [1, 0, 0];
      else if (m > 0) upper = [0, m + 1, 0];
      else if (p === null) upper = [0, 1, 0];
      else upper = [0, 0, p + 1];
      return [['>=', lo], ['<', upper]];
    }
    default:
      throw new TypeError(`operador inválido: ${op}`);
  }
}

function hyphenPreds(a, b) {
  const pa = parsePartial(a);
  const pb = parsePartial(b);
  const preds = [];
  if (pa.M !== null) preds.push(['>=', [pa.M, pa.m ?? 0, pa.p ?? 0]]);
  if (pb.M !== null) {
    if (pb.m === null) preds.push(['<', [pb.M + 1, 0, 0]]);
    else if (pb.p === null) preds.push(['<', [pb.M, pb.m + 1, 0]]);
    else preds.push(['<=', [pb.M, pb.m, pb.p]]);
  }
  return preds;
}

function altPreds(alt) {
  const s = alt.trim();
  if (s === '') return [];
  const hy = /^(\S+)\s+-\s+(\S+)$/.exec(s);
  if (hy) return hyphenPreds(hy[1], hy[2]);
  const toks = s.replace(/(<=|>=|[<>=~^])\s+/g, '$1').split(/\s+/);
  const preds = [];
  for (const t of toks) {
    const m = /^(<=|>=|[<>=~^]?)(.+)$/.exec(t);
    if (!m) throw new TypeError(`range inválido: ${alt}`);
    preds.push(...comparatorPreds(m[1], m[2]));
  }
  return preds;
}

function holds(arr, [op, b]) {
  if (op === 'never') return false;
  const c = cmpArr(arr, b);
  switch (op) {
    case '>=': return c >= 0;
    case '>': return c > 0;
    case '<': return c < 0;
    case '<=': return c <= 0;
    case '==': return c === 0;
  }
  return false;
}

// Compila um range em uma função (arr) => boolean.
function compileRange(range) {
  if (typeof range !== 'string') throw new TypeError(`range inválido: ${range}`);
  const alts = range.split('||').map((alt) => altPreds(alt));
  return (arr) => alts.some((preds) => preds.every((p) => holds(arr, p)));
}

const rangeCache = new Map();
function getRange(range) {
  let f = rangeCache.get(range);
  if (!f) {
    f = compileRange(range);
    rangeCache.set(range, f);
  }
  return f;
}

export function satisfies(version, range) {
  const test = getRange(range);
  const v = parseVersion(version);
  if (!v) return false;
  return test(v);
}

export function maxSatisfying(versions, range) {
  const test = getRange(range);
  let best = null;
  let bestArr = null;
  for (const ver of versions) {
    const arr = parseVersion(ver);
    if (!arr || !test(arr)) continue;
    if (bestArr === null || cmpArr(arr, bestArr) > 0) {
      best = ver;
      bestArr = arr;
    }
  }
  return best;
}

// ---------- resolução ----------

export function solve(registry, roots) {
  // Índice: nome -> candidatos (do mais novo para o mais velho).
  const pkgs = new Map();
  for (const [name, versions] of Object.entries(registry)) {
    const list = [];
    for (const [ver, deps] of Object.entries(versions || {})) {
      const arr = parseVersion(ver);
      if (!arr) continue;
      list.push({
        name,
        ver,
        arr,
        deps: Object.entries(deps || {}).map(([d, r]) => ({ name: d, test: getRange(r) })),
      });
    }
    list.sort((a, b) => cmpArr(b.arr, a.arr));
    pkgs.set(name, list);
  }
  const rootTests = Object.entries(roots).map(([name, r]) => ({ name, test: getRange(r) }));

  // Restrições de cada pacote: raízes + dependências das versões escolhidas.
  function requirements(chosen) {
    const reqs = new Map();
    const add = (name, test) => {
      if (!reqs.has(name)) reqs.set(name, []);
      reqs.get(name).push(test);
    };
    for (const r of rootTests) add(r.name, r.test);
    for (const c of chosen.values()) for (const d of c.deps) add(d.name, d.test);
    return reqs;
  }

  // Domínios (versões ainda possíveis) com propagação de consistência de arco.
  function domains(chosen, reqs) {
    const dom = new Map();
    for (const [name, list] of pkgs) {
      const tests = reqs.get(name) || [];
      const base = chosen.has(name) ? [chosen.get(name)] : list;
      dom.set(name, base.filter((c) => tests.every((t) => t(c.arr))));
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const [name, list] of dom) {
        if (list.length === 0) continue;
        const keep = list.filter((c) =>
          c.deps.every((d) => (dom.get(d.name) || []).some((w) => d.test(w.arr))),
        );
        if (keep.length !== list.length) {
          dom.set(name, keep);
          changed = true;
        }
      }
    }
    return dom;
  }

  const failed = new Set();

  function search(chosen) {
    const key = [...chosen.values()].map((c) => `${c.name}@${c.ver}`).sort().join('|');
    if (failed.has(key)) return null;

    const reqs = requirements(chosen);
    const dom = domains(chosen, reqs);

    // Todo pacote exigido precisa ter pelo menos um candidato.
    let pick = null;
    for (const name of reqs.keys()) {
      const list = dom.get(name) || [];
      if (list.length === 0) {
        failed.add(key);
        return null;
      }
      if (!chosen.has(name) && (pick === null || list.length < pick.list.length)) {
        pick = { name, list };
      }
    }
    if (pick === null) return chosen; // tudo exigido já está escolhido e consistente

    for (const cand of pick.list) {
      const next = new Map(chosen);
      next.set(pick.name, cand);
      const res = search(next);
      if (res) return res;
    }
    failed.add(key);
    return null;
  }

  // Raízes sem nenhum candidato (ou sem pacote no registro) já falham na busca.
  const result = search(new Map());
  if (!result) return null;
  const out = {};
  for (const [name, c] of result) out[name] = c.ver;
  return out;
}
