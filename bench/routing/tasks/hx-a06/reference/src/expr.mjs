export class ExprError extends Error {
  constructor(msg, line, col) {
    super(`${msg} (${line}:${col})`);
    this.name = "ExprError";
    this.line = line;
    this.col = col;
  }
}

function lex(src) {
  const toks = [];
  let i = 0, line = 1, col = 1;
  const adv = (n = 1) => { for (let k = 0; k < n; k++) { if (src[i] === "\n") { line++; col = 1; } else col++; i++; } };
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\r" || c === "\n") { adv(); continue; }
    const pos = { line, col };
    let m;
    if ((m = /^\d+(\.\d+)?([eE][+-]?\d+)?/.exec(src.slice(i)))) { toks.push({ t: "num", v: Number(m[0]), ...pos }); adv(m[0].length); continue; }
    if ((m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i)))) { toks.push({ t: "id", v: m[0], ...pos }); adv(m[0].length); continue; }
    if (c === '"' || c === "'") {
      adv();
      let s = "";
      for (;;) {
        if (i >= src.length || src[i] === "\n") throw new ExprError("string não terminada", pos.line, pos.col);
        const d = src[i];
        if (d === c) { adv(); break; }
        if (d === "\\") {
          const ep = { line, col };
          const e = src[i + 1];
          const map = { n: "\n", t: "\t", r: "\r", "\\": "\\", '"': '"', "'": "'" };
          if (e !== undefined && e in map && Object.prototype.hasOwnProperty.call(map, e)) { s += map[e]; adv(2); }
          else if (e === "u" && /^[0-9a-fA-F]{4}$/.test(src.slice(i + 2, i + 6))) { s += String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16)); adv(6); }
          else throw new ExprError("escape inválido", ep.line, ep.col);
        } else { s += d; adv(); }
      }
      toks.push({ t: "str", v: s, ...pos });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (["**", "&&", "||", "==", "!=", "<=", ">="].includes(two)) { toks.push({ t: "op", v: two, ...pos }); adv(2); continue; }
    if ("+-*/%<>!?:().".includes(c)) { toks.push({ t: "op", v: c, ...pos }); adv(); continue; }
    throw new ExprError(`caractere inesperado '${c}'`, line, col);
  }
  toks.push({ t: "eof", line, col });
  return toks;
}

function parse(src) {
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v) => toks[p].t === "op" && toks[p].v === v;
  const unexpected = (t) => { throw new ExprError(t.t === "eof" ? "fim inesperado da entrada" : `token inesperado '${t.v}'`, t.line, t.col); };
  const expect = (v) => { if (!isOp(v)) unexpected(peek()); return toks[p++]; };

  function ternary() {
    const c = orE();
    if (isOp("?")) {
      const q = toks[p++];
      const a = ternary();
      expect(":");
      const b = ternary();
      return { k: "tern", c, a, b, line: q.line, col: q.col };
    }
    return c;
  }
  const bin = (next, ops) => () => {
    let l = next();
    while (peek().t === "op" && ops.includes(peek().v)) {
      const o = toks[p++];
      const r = next();
      l = { k: "bin", op: o.v, l, r, line: o.line, col: o.col };
    }
    return l;
  };
  function unary() {
    if (isOp("-") || isOp("!")) { const o = toks[p++]; return { k: "un", op: o.v, e: unary(), line: o.line, col: o.col }; }
    return power();
  }
  function power() {
    const l = postfix();
    if (isOp("**")) { const o = toks[p++]; return { k: "bin", op: "**", l, r: unary(), line: o.line, col: o.col }; }
    return l;
  }
  function postfix() {
    const first = peek();
    let e = primary();
    if (e.k === "id" && first.t === "id") {
      while (isOp(".")) {
        p++;
        const n = peek();
        if (n.t !== "id") unexpected(n);
        p++;
        e = { k: "mem", o: e, name: n.v, line: n.line, col: n.col };
      }
    }
    return e;
  }
  function primary() {
    const t = peek();
    if (t.t === "num" || t.t === "str") { p++; return { k: "lit", v: t.v }; }
    if (t.t === "id") {
      p++;
      if (t.v === "true") return { k: "lit", v: true };
      if (t.v === "false") return { k: "lit", v: false };
      if (t.v === "null") return { k: "lit", v: null };
      return { k: "id", name: t.v, line: t.line, col: t.col };
    }
    if (isOp("(")) { p++; const e = ternary(); expect(")"); return e; }
    unexpected(t);
  }
  const mul = bin(unary, ["*", "/", "%"]), add = bin(mul, ["+", "-"]), rel = bin(add, ["<", "<=", ">", ">="]),
    eq = bin(rel, ["==", "!="]), andE = bin(eq, ["&&"]), orE = bin(andE, ["||"]);
  const ast = ternary();
  if (peek().t !== "eof") unexpected(peek());
  return ast;
}

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const typ = (v) => (v === null ? "null" : typeof v);

export function evaluate(src, vars = {}) {
  const ast = parse(String(src));
  const err = (n, m) => { throw new ExprError(m, n.line, n.col); };
  const ev = (n) => {
    switch (n.k) {
      case "lit": return n.v;
      case "id": if (!own(vars, n.name)) err(n, `variável '${n.name}' não definida`); return vars[n.name];
      case "mem": {
        const o = ev(n.o);
        if (o === null || typeof o !== "object" || !own(o, n.name)) err(n, `campo '${n.name}' inexistente`);
        return o[n.name];
      }
      case "un": {
        const v = ev(n.e);
        if (n.op === "-") { if (typeof v !== "number") err(n, "'-' exige número"); return -v; }
        if (typeof v !== "boolean") err(n, "'!' exige boolean");
        return !v;
      }
      case "tern": {
        const c = ev(n.c);
        if (typeof c !== "boolean") err(n, "condição do ternário deve ser boolean");
        return c ? ev(n.a) : ev(n.b);
      }
      case "bin": {
        const op = n.op;
        if (op === "&&" || op === "||") {
          const l = ev(n.l);
          if (typeof l !== "boolean") err(n, `'${op}' exige boolean`);
          if (op === "&&" ? !l : l) return l;
          const r = ev(n.r);
          if (typeof r !== "boolean") err(n, `'${op}' exige boolean`);
          return r;
        }
        const l = ev(n.l), r = ev(n.r);
        if (op === "==") return l === r;
        if (op === "!=") return l !== r;
        if (op === "+") {
          if (typeof l === "number" && typeof r === "number") return fin(l + r);
          if (typeof l === "string" && typeof r === "string") return l + r;
          err(n, "'+' exige dois números ou duas strings");
        }
        if (["<", "<=", ">", ">="].includes(op)) {
          if (!((typeof l === "number" && typeof r === "number") || (typeof l === "string" && typeof r === "string"))) err(n, `'${op}' exige dois números ou duas strings`);
          return op === "<" ? l < r : op === "<=" ? l <= r : op === ">" ? l > r : l >= r;
        }
        if (typeof l !== "number" || typeof r !== "number") err(n, `'${op}' exige números`);
        if ((op === "/" || op === "%") && r === 0) err(n, "divisão por zero");
        return fin(op === "-" ? l - r : op === "*" ? l * r : op === "/" ? l / r : op === "%" ? l % r : l ** r);
      }
    }
    function fin(x) { if (!Number.isFinite(x)) err(n, "resultado não finito"); return x; }
  };
  return ev(ast);
}
