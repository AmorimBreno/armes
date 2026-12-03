function tokenize(p) {
  if (typeof p !== "string" || p[0] !== "$") throw new SyntaxError("começa com $");
  const out = []; let i = 1;
  while (i < p.length) {
    if (p.startsWith("..", i)) {
      i += 2;
      if (p[i] === "*") { out.push({ rec: true, t: "wild" }); i++; }
      else if (p[i] === "[") { const t = bracket(p, i); out.push({ rec: true, ...t.tok }); i = t.next; }
      else { const m = /^[A-Za-z0-9_]+/.exec(p.slice(i)); if (!m) throw new SyntaxError("nome"); out.push({ rec: true, t: "name", v: m[0] }); i += m[0].length; }
    } else if (p[i] === ".") {
      i++;
      if (p[i] === "*") { out.push({ t: "wild" }); i++; }
      else { const m = /^[A-Za-z0-9_]+/.exec(p.slice(i)); if (!m) throw new SyntaxError("nome"); out.push({ t: "name", v: m[0] }); i += m[0].length; }
    } else if (p[i] === "[") { const t = bracket(p, i); out.push(t.tok); i = t.next; }
    else throw new SyntaxError("token " + p[i]);
  }
  return out;
}
function lit(s) {
  s = s.trim();
  if (s === "true") return true; if (s === "false") return false; if (s === "null") return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  const m = /^(["'])(.*)\1$/.exec(s); if (m) return m[2];
  throw new SyntaxError("literal");
}
function bracket(p, i) {
  let depth = 0, j = i, q = null;
  for (; j < p.length; j++) {
    const c = p[j];
    if (q) { if (c === q) q = null; continue; }
    if (c === "'" || c === '"') q = c; else if (c === "[") depth++; else if (c === "]") { depth--; if (depth === 0) break; }
  }
  if (j >= p.length) throw new SyntaxError("colchete");
  const inner = p.slice(i + 1, j); const next = j + 1; let m;
  if (inner === "*") return { tok: { t: "wild" }, next };
  if ((m = /^(["'])(.*)\1$/.exec(inner))) return { tok: { t: "name", v: m[2] }, next };
  if (/^-?\d+$/.test(inner)) return { tok: { t: "index", v: Number(inner) }, next };
  if ((m = /^(-?\d*):(-?\d*)$/.exec(inner))) return { tok: { t: "slice", a: m[1] === "" ? undefined : Number(m[1]), b: m[2] === "" ? undefined : Number(m[2]) }, next };
  if ((m = /^\?\(\s*@\.([A-Za-z0-9_]+)\s*(?:(==|!=|<=|>=|<|>)\s*(.+?))?\s*\)$/.exec(inner))) return { tok: { t: "filter", f: m[1], op: m[2], v: m[2] ? lit(m[3]) : undefined }, next };
  throw new SyntaxError("colchete inválido");
}
const isObj = (x) => x !== null && typeof x === "object";
const kids = (n) => Array.isArray(n) ? n : isObj(n) ? Object.values(n) : [];
function apply(tok, n) {
  switch (tok.t) {
    case "name": return isObj(n) && !Array.isArray(n) && Object.prototype.hasOwnProperty.call(n, tok.v) ? [n[tok.v]] : [];
    case "index": { if (!Array.isArray(n)) return []; const k = tok.v; return k >= 0 && k < n.length ? [n[k]] : []; }
    case "wild": return kids(n);
    case "slice": return Array.isArray(n) ? n.slice(Math.max(0, tok.a ?? 0), tok.b === undefined ? undefined : Math.max(0, tok.b)) : [];
    case "filter": return kids(n).filter((e) => {
      if (!isObj(e) || Array.isArray(e) || !Object.prototype.hasOwnProperty.call(e, tok.f)) return false;
      const x = e[tok.f]; if (!tok.op) return x !== undefined;
      const v = tok.v;
      switch (tok.op) {
        case "==": return x == v; case "!=": return x != v;
        default: { const same = (typeof x === "number" && typeof v === "number") || (typeof x === "string" && typeof v === "string"); if (!same) return false; return tok.op === "<" ? x < v : tok.op === ">" ? x > v : tok.op === "<=" ? x <= v : x >= v; }
      }
    });
  }
}
function descend(n, out) { for (const k of kids(n)) descend(k, out); }
export function query(doc, path) {
  let cur = [doc];
  for (const tok of tokenize(path)) {
    const next = [];
    for (const n of cur) {
      if (tok.rec) { const all = []; descend(n, all); for (const m of all) next.push(...apply(tok, m)); }
      else next.push(...apply(tok, n));
    }
    cur = next.filter((x) => x !== null);
  }
  return cur;
}
