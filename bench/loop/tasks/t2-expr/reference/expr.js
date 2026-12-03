export function evaluate(expr, vars = {}) {
  const toks = [];
  const re = /\s*(?:(\d+(?:\.\d+)?)|([a-zA-Z_]\w*)|(.))/gy;
  let m; let pos = 0;
  while (pos < expr.length) {
    re.lastIndex = pos; m = re.exec(expr); if (!m) break; pos = re.lastIndex;
    if (m[1] !== undefined) toks.push({ t: "n", v: parseFloat(m[1]) });
    else if (m[2] !== undefined) toks.push({ t: "id", v: m[2] });
    else if (m[3] !== undefined && m[3].trim() === "") continue;
    else if ("+-*/^()".includes(m[3])) toks.push({ t: m[3] });
    else throw new SyntaxError("caractere inválido " + m[3]);
  }
  let i = 0;
  const peek = () => toks[i]?.t;
  function add() { let l = mul(); while (peek() === "+" || peek() === "-") { const o = toks[i++].t; const r = mul(); l = o === "+" ? l + r : l - r; } return l; }
  function mul() { let l = unary(); while (peek() === "*" || peek() === "/") { const o = toks[i++].t; const r = unary(); if (o === "/") { if (r === 0) throw new RangeError("div0"); l = l / r; } else l = l * r; } return l; }
  function unary() { if (peek() === "-") { i++; return -unary(); } return pow(); }
  function pow() { const b = atom(); if (peek() === "^") { i++; const e = unaryPow(); return b ** e; } return b; }
  function unaryPow() { if (peek() === "-") { i++; return -unaryPow(); } return pow(); }
  function atom() {
    const t = toks[i++];
    if (!t) throw new SyntaxError("fim inesperado");
    if (t.t === "n") return t.v;
    if (t.t === "id") { if (!(t.v in vars)) throw new ReferenceError(t.v); return vars[t.v]; }
    if (t.t === "(") { const v = add(); if (toks[i++]?.t !== ")") throw new SyntaxError("falta )"); return v; }
    throw new SyntaxError("token inesperado " + t.t);
  }
  const v = add();
  if (i < toks.length) throw new SyntaxError("sobrou token");
  return v;
}
