const VRE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const PRE = /^[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*$/;

function parse(s) {
  if (typeof s !== "string") return null;
  const m = VRE.exec(s.trim());
  if (!m) return null;
  return { M: +m[1], m: +m[2], p: +m[3], pre: m[4] ? m[4].split(".") : [] };
}

function cmpId(a, b) {
  const an = /^\d+$/.test(a), bn = /^\d+$/.test(b);
  if (an && bn) return Math.sign(Number(a) - Number(b));
  if (an) return -1;
  if (bn) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function cmp(a, b) {
  for (const k of ["M", "m", "p"]) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
  if (!a.pre.length && !b.pre.length) return 0;
  if (!a.pre.length) return 1;
  if (!b.pre.length) return -1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    if (a.pre[i] === undefined) return -1;
    if (b.pre[i] === undefined) return 1;
    const c = cmpId(a.pre[i], b.pre[i]);
    if (c) return c;
  }
  return 0;
}

const isX = (s) => s === undefined || s === "" || s === "x" || s === "X" || s === "*";
const V = (M, m, p, pre = []) => ({ M, m, p, pre });
const Z = ["0"]; // prerelease "-0"

const PART = "(\\d+|[xX*])";
const PARTIAL = new RegExp(`^v?${PART}(?:\\.${PART}(?:\\.${PART}(?:-([0-9A-Za-z.-]+))?(?:\\+[0-9A-Za-z.-]+)?)?)?$`);

function partial(s) {
  const m = PARTIAL.exec(s);
  if (!m) return null;
  let [, M, mi, p, pr] = m;
  if (isX(M)) mi = p = undefined;
  if (isX(mi)) p = undefined;
  if (pr !== undefined && !PRE.test(pr)) return null;
  return { M: isX(M) ? null : +M, m: isX(mi) ? null : +mi, p: isX(p) ? null : +p, pre: pr ? pr.split(".") : [] };
}

// devolve lista de comparadores [op, versão]
function desugar(op, s) {
  const x = partial(s);
  if (!x) return null;
  const { M, m, p, pre } = x;
  if (op === "~" || op === "~>") {
    if (M === null) return [];
    if (m === null) return [[">=", V(M, 0, 0)], ["<", V(M + 1, 0, 0, Z)]];
    if (p === null) return [[">=", V(M, m, 0)], ["<", V(M, m + 1, 0, Z)]];
    return [[">=", V(M, m, p, pre)], ["<", V(M, m + 1, 0, Z)]];
  }
  if (op === "^") {
    if (M === null) return [];
    if (m === null) return [[">=", V(M, 0, 0)], ["<", V(M + 1, 0, 0, Z)]];
    if (p === null) return [[">=", V(M, m, 0)], ["<", M === 0 ? V(M, m + 1, 0, Z) : V(M + 1, 0, 0, Z)]];
    const lo = [">=", V(M, m, p, pre)];
    if (M !== 0) return [lo, ["<", V(M + 1, 0, 0, Z)]];
    if (m !== 0) return [lo, ["<", V(M, m + 1, 0, Z)]];
    return [lo, ["<", V(M, m, p + 1, Z)]];
  }
  if (op === "=" || op === "") {
    if (M === null) return [];
    if (m === null) return [[">=", V(M, 0, 0)], ["<", V(M + 1, 0, 0, Z)]];
    if (p === null) return [[">=", V(M, m, 0)], ["<", V(M, m + 1, 0, Z)]];
    return [["=", V(M, m, p, pre)]];
  }
  // > >= < <=
  if (M === null) return op === ">" || op === "<" ? [["<", V(0, 0, 0, Z)]] : [];
  if (m !== null && p !== null) return [[op, V(M, m, p, pre)]];
  if (op === ">") return m === null ? [[">=", V(M + 1, 0, 0)]] : [[">=", V(M, m + 1, 0)]];
  if (op === ">=") return [[">=", V(M, m ?? 0, 0)]];
  if (op === "<") return [["<", V(M, m ?? 0, 0, Z)]];
  /* <= */ return m === null ? [["<", V(M + 1, 0, 0, Z)]] : [["<", V(M, m + 1, 0, Z)]];
}

function parseSet(str) {
  str = str.trim();
  const h = /^(\S+)\s+-\s+(\S+)$/.exec(str);
  if (h) {
    const a = partial(h[1]), b = partial(h[2]);
    if (!a || !b) return null;
    const out = [];
    if (a.M !== null) out.push([">=", a.m === null ? V(a.M, 0, 0) : a.p === null ? V(a.M, a.m, 0) : V(a.M, a.m, a.p, a.pre)]);
    if (b.M !== null) {
      if (b.m === null) out.push(["<", V(b.M + 1, 0, 0, Z)]);
      else if (b.p === null) out.push(["<", V(b.M, b.m + 1, 0, Z)]);
      else out.push(["<=", V(b.M, b.m, b.p, b.pre)]);
    }
    return out;
  }
  str = str.replace(/(~>?|\^|>=|<=|>|<|=)\s+/g, "$1");
  const out = [];
  for (const tok of str.split(/\s+/).filter(Boolean)) {
    const m = /^(~>?|\^|>=|<=|>|<|=)?(.*)$/.exec(tok);
    const d = desugar(m[1] ?? "", m[2]);
    if (!d) return null;
    out.push(...d);
  }
  return out;
}

function parseRange(range) {
  if (typeof range !== "string") return null;
  const sets = [];
  for (const part of range.split("||")) {
    const s = parseSet(part);
    if (!s) return null;
    sets.push(s);
  }
  return sets;
}

function test(c, v) {
  const r = cmp(v, c[1]);
  switch (c[0]) {
    case "=": return r === 0;
    case ">": return r > 0;
    case ">=": return r >= 0;
    case "<": return r < 0;
    case "<=": return r <= 0;
  }
}

function setMatches(set, v) {
  if (!set.every((c) => test(c, v))) return false;
  if (v.pre.length) {
    return set.some((c) => c[1].pre.length && c[1].M === v.M && c[1].m === v.m && c[1].p === v.p);
  }
  return true;
}

function match(v, sets) {
  return sets.some((s) => setMatches(s, v));
}

export function satisfies(version, range) {
  const v = parse(version);
  const sets = parseRange(range);
  if (!v || !sets) return false;
  return match(v, sets);
}

export function maxSatisfying(versions, range) {
  const sets = parseRange(range);
  if (!sets) return null;
  let best = null, bestV = null;
  for (const s of versions) {
    const v = parse(s);
    if (!v || !match(v, sets)) continue;
    if (!bestV || cmp(bestV, v) < 0) { best = s; bestV = v; }
  }
  return best;
}
