// Motor de regex por backtracking com continuações (referência).
const LT = new Set(["\n", "\r", " ", " "]);
const SP = new Set([" ", "\t", "\n", "\v", "\f", "\r", " ", " ", " ", " ", " ", " ", "　", "﻿", ...Array.from({ length: 11 }, (_, i) => String.fromCharCode(0x2000 + i))]);
const isW = (c) => c !== undefined && /[A-Za-z0-9_]/.test(c);
const isD = (c) => c >= "0" && c <= "9" && c.length === 1;
const cls = { d: (c) => isD(c), w: isW, s: (c) => SP.has(c) };
const bad = (m) => { throw new SyntaxError(m); };

function parse(src, flags) {
  let p = 0, ngroups = 0, maxRef = 0;
  const peek = () => src[p];
  function alt() {
    const alts = [seq()];
    while (peek() === "|") { p++; alts.push(seq()); }
    return alts.length === 1 ? alts[0] : { t: "alt", alts };
  }
  function seq() {
    const items = [];
    while (p < src.length && peek() !== "|" && peek() !== ")") items.push(quant(atom()));
    return { t: "seq", items };
  }
  function braces() {
    const m = /^\{(\d+)(,(\d*))?\}/.exec(src.slice(p));
    if (!m) return null;
    p += m[0].length;
    const min = +m[1], max = m[2] === undefined ? min : m[3] === "" ? Infinity : +m[3];
    if (min > max) bad("quantificador inválido");
    return { min, max };
  }
  function quant(a) {
    let q = null;
    const c = peek();
    if (c === "*") { p++; q = { min: 0, max: Infinity }; }
    else if (c === "+") { p++; q = { min: 1, max: Infinity }; }
    else if (c === "?") { p++; q = { min: 0, max: 1 }; }
    else if (c === "{") q = braces();
    if (!q) return a;
    if (a.t === "bol" || a.t === "eol" || a.t === "wb" || a.t === "nwb") bad("nada para repetir");
    let lazy = false;
    if (peek() === "?") { p++; lazy = true; }
    return { t: "rep", node: a, lazy, ...q, g0: a.g0 ?? 0, g1: a.g1 ?? 0 };
  }
  function esc(inClass) {
    const c = src[p++];
    if (c === undefined) bad("escape no fim");
    if (c in cls) return { t: "set", f: cls[c], neg: false };
    if (c === "D" || c === "W" || c === "S") return { t: "set", f: cls[c.toLowerCase()], neg: true };
    if (c === "n") return { t: "ch", c: "\n" };
    if (c === "r") return { t: "ch", c: "\r" };
    if (c === "t") return { t: "ch", c: "\t" };
    if (c === "v") return { t: "ch", c: "\v" };
    if (c === "f") return { t: "ch", c: "\f" };
    if (c === "0") return { t: "ch", c: "\0" };
    if (!inClass && c >= "1" && c <= "9") { maxRef = Math.max(maxRef, +c); return { t: "ref", n: +c }; }
    return { t: "ch", c };
  }
  function atom() {
    const c = src[p++];
    if (c === "(") {
      let capture = true, look = null;
      if (peek() === "?") {
        const k = src[p + 1];
        if (k === ":") { capture = false; p += 2; }
        else if (k === "=" || k === "!") { look = k === "!"; p += 2; capture = false; }
        else bad("grupo inválido");
      }
      const idx = capture ? ++ngroups : 0;
      const g0 = ngroups - (capture ? 1 : 0) + 1;
      const inner = alt();
      if (peek() !== ")") bad("parêntese sem par");
      p++;
      if (look !== null) return { t: "look", node: inner, neg: look, g0, g1: ngroups };
      return { t: "group", idx, node: inner, g0: capture ? idx : g0, g1: ngroups };
    }
    if (c === ")") bad("parêntese sem par");
    if (c === "*" || c === "+" || c === "?") bad("nada para repetir");
    if (c === "{") { p--; if (braces()) bad("nada para repetir"); p++; return { t: "ch", c: "{" }; }
    if (c === ".") return { t: "any" };
    if (c === "^") return { t: "bol" };
    if (c === "$") return { t: "eol" };
    if (c === "[") return charClass();
    if (c === "\\") {
      if (src[p] === "b") { p++; return { t: "wb" }; }
      if (src[p] === "B") { p++; return { t: "nwb" }; }
      return esc(false);
    }
    return { t: "ch", c };
  }
  function charClass() {
    let neg = false;
    if (peek() === "^") { neg = true; p++; }
    const items = [];
    let first = true;
    while (true) {
      if (p >= src.length) bad("classe sem fechamento");
      let c = src[p];
      if (c === "]" ) { p++; break; }
      first = false;
      p++;
      let lo;
      if (c === "\\") { const e = esc(true); if (e.t === "set") { items.push(e); continue; } lo = e.c; } else lo = c;
      if (src[p] === "-" && src[p + 1] !== "]" && p + 1 < src.length) {
        p++;
        let hi = src[p++];
        if (hi === "\\") { const e = esc(true); if (e.t === "set") { items.push({ t: "ch", c: lo }, { t: "ch", c: "-" }, e); continue; } hi = e.c; }
        if (hi < lo) bad("intervalo inválido");
        items.push({ t: "range", lo, hi });
      } else items.push({ t: "ch", c: lo });
    }
    void first;
    return { t: "class", items, neg };
  }
  const ast = alt();
  if (p < src.length) bad("parêntese sem par");
  if (maxRef > ngroups) bad("referência a grupo inexistente");
  return { ast, ngroups };
}

export function compile(pattern, flags = "") {
  if (typeof pattern !== "string") throw new SyntaxError("padrão");
  const seen = new Set();
  for (const f of flags) { if (!"ims".includes(f) || seen.has(f)) throw new SyntaxError("flag " + f); seen.add(f); }
  const I = seen.has("i"), M = seen.has("m"), S = seen.has("s");
  const { ast, ngroups } = parse(pattern, flags);
  const fold = (c) => (I ? c.toLowerCase() : c);

  function m(n, s, i, caps, k) {
    switch (n.t) {
      case "ch": return i < s.length && fold(s[i]) === fold(n.c) ? k(i + 1, caps) : false;
      case "any": return i < s.length && (S || !LT.has(s[i])) ? k(i + 1, caps) : false;
      case "set": { if (i >= s.length) return false; return n.f(s[i]) !== n.neg ? k(i + 1, caps) : false; }
      case "class": {
        if (i >= s.length) return false;
        const c = s[i];
        let hit = false;
        for (const it of n.items) {
          if (it.t === "ch") hit = fold(c) === fold(it.c);
          else if (it.t === "range") hit = (c >= it.lo && c <= it.hi) || (I && ((c.toLowerCase() >= it.lo && c.toLowerCase() <= it.hi) || (c.toUpperCase() >= it.lo && c.toUpperCase() <= it.hi)));
          else hit = it.f(c) !== it.neg;
          if (hit) break;
        }
        return hit !== n.neg ? k(i + 1, caps) : false;
      }
      case "seq": return seqm(n.items, 0, s, i, caps, k);
      case "alt": for (const a of n.alts) { if (m(a, s, i, caps, k)) return true; } return false;
      case "group": return m(n.node, s, i, caps, (j, c2) => { if (!n.idx) return k(j, c2); const c3 = c2.slice(); c3[n.idx] = [i, j]; return k(j, c3); });
      case "bol": return i === 0 || (M && LT.has(s[i - 1])) ? k(i, caps) : false;
      case "eol": return i === s.length || (M && LT.has(s[i])) ? k(i, caps) : false;
      case "wb": case "nwb": { const a = i > 0 && isW(s[i - 1]), b = i < s.length && isW(s[i]); return (a !== b) === (n.t === "wb") ? k(i, caps) : false; }
      case "ref": { const g = caps[n.n]; if (!g) return k(i, caps); const t = s.slice(g[0], g[1]); if (s.length - i < t.length) return false; return fold(s.substr(i, t.length)) === fold(t) ? k(i + t.length, caps) : false; }
      case "look": {
        let out = null;
        const r = m(n.node, s, i, caps, (_j, c2) => { out = c2; return true; });
        if (n.neg) return r ? false : k(i, caps);
        return r ? k(i, out) : false;
      }
      case "rep": return rep(n, s, i, caps, k, 0);
    }
    throw new Error("nó " + n.t);
  }
  function seqm(items, idx, s, i, caps, k) {
    if (idx === items.length) return k(i, caps);
    return m(items[idx], s, i, caps, (j, c2) => seqm(items, idx + 1, s, j, c2, k));
  }
  function rep(n, s, i, caps, k, count) {
    const more = () => {
      if (count >= n.max) return false;
      let c1 = caps;
      if (n.g1 >= n.g0 && n.g0 > 0) { c1 = caps.slice(); for (let g = n.g0; g <= n.g1; g++) c1[g] = undefined; }
      return m(n.node, s, i, c1, (j, c2) => (j === i && count >= n.min ? false : rep(n, s, j, c2, k, count + 1)));
    };
    const stop = () => (count >= n.min ? k(i, caps) : false);
    return n.lazy ? stop() || more() : more() || stop();
  }

  function exec(str) {
    for (let start = 0; start <= str.length; start++) {
      let result = null;
      const ok = m(ast, str, start, new Array(ngroups + 1), (j, caps) => { result = { end: j, caps }; return true; });
      if (ok) {
        const groups = [];
        for (let g = 1; g <= ngroups; g++) groups.push(result.caps[g] ? str.slice(result.caps[g][0], result.caps[g][1]) : undefined);
        return { index: start, match: str.slice(start, result.end), groups };
      }
    }
    return null;
  }
  return { exec, test: (s) => exec(s) !== null };
}
