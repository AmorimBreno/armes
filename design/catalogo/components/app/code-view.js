/* Armes · ArmesCode: visualizador de código (colorido, com números de linha, Copiar e Formatar). Sem biblioteca externa para colorir.
   O conteúdo é de terceiros: vira texto (textContent / nós de texto), nunca HTML.
   API: ArmesCode.mount(host, { path, text, wrap, label, onInfo }) -> { el, destroy(), getText(), isFormatted() }
        ArmesCode.langOf(path) -> { id, label, scan, parser, wrap } · ArmesCode.tokenize(text, pathOuLang) -> [[tipo, texto], ...] (a soma dos textos é o texto de entrada)
        ArmesCode.format(text, path) -> Promise<string> (Prettier standalone, carregado só no 1º uso; vendor/prettier/)
   Tipos de token: c comentário · s string · n número · k palavra-chave · t tipo/classe · f função · p propriedade · o operador · u pontuação · h título (markdown). */
(function (g) {
  "use strict";
  const SRC = document.currentScript && document.currentScript.src;
  const VENDOR = SRC ? new URL("../../vendor/prettier/", SRC).href : "";

  /* ───────────────────────── linguagens (pela extensão) ───────────────────────── */
  const LANGS = {};
  const def = (exts, o) => exts.split(" ").forEach((e) => { LANGS[e] = Object.assign({ id: exts.split(" ")[0] }, o); });
  def("ts mts cts", { label: "TypeScript", scan: "js", ts: true, parser: "typescript" });
  def("tsx", { label: "TypeScript JSX", scan: "js", ts: true, jsx: true, parser: "typescript" });
  def("js", { label: "JavaScript", scan: "js", jsx: true, parser: "babel" });
  def("jsx", { label: "JavaScript JSX", scan: "js", jsx: true, parser: "babel" });
  def("mjs cjs", { label: "JavaScript", scan: "js", parser: "babel" });
  def("json jsonc", { label: "JSON", scan: "json", parser: "json" });
  def("css", { label: "CSS", scan: "css", parser: "css" });
  def("html htm", { label: "HTML", scan: "html", parser: "html" });
  def("svg xml", { label: "SVG/XML", scan: "html" });
  def("md markdown", { label: "Markdown", scan: "md", parser: "markdown", wrap: true });
  def("txt", { label: "Texto", scan: null, wrap: true });
  def("sh bash zsh", { label: "Shell", scan: "sh" });
  def("ps1", { label: "PowerShell", scan: "sh", ps: true });
  def("py", { label: "Python", scan: "py" });
  def("sql", { label: "SQL", scan: "sql" });
  def("yml yaml", { label: "YAML", scan: "yaml", parser: "yaml" });
  def("toml", { label: "TOML", scan: "toml" });
  def("env", { label: ".env", scan: "env" });
  def("csv tsv", { label: "CSV", scan: "csv" });
  const PLAIN = { id: "txt", label: "Texto simples", scan: null };
  function langOf(path) {
    const name = String(path || "").split("/").pop().toLowerCase();
    if (/^\.env(\.|$)/.test(name)) return LANGS.env;
    const i = name.lastIndexOf("."), ext = i > 0 ? name.slice(i + 1) : "";
    return LANGS[ext] || PLAIN;
  }
  const resolveLang = (x) => (typeof x === "string" ? (LANGS[x] || langOf(x)) : x || PLAIN);

  /* ───────────────────────── tokenizadores (geradores de [tipo, texto]; a soma dos textos = entrada) ───────────────────────── */
  const C = "c", S = "s", N = "n", K = "k", T = "t", F = "f", P = "p", O = "o", U = "u", H = "h";
  const words = (s) => new Set(s.split(" "));
  const nextCh = (text, i) => { while (i < text.length && (text.charCodeAt(i) === 32 || text.charCodeAt(i) === 9)) i++; return i; };

  /* JavaScript / TypeScript / JSX */
  const JS_KW = words("break case catch class const continue debugger default delete do else enum export extends finally for function if implements import in instanceof interface let new return static super switch this throw try typeof var void while with yield await true false null undefined NaN Infinity");
  const JS_SOFT = words("type from of get set as is async declare namespace module abstract readonly keyof satisfies override infer unique asserts private public protected");
  const JS_TYPES = words("string number boolean any unknown never object symbol bigint");
  const JS_AFTER_TYPE = words("new extends implements class interface enum type as satisfies");
  const JS_RE_KW = words("return typeof case delete void throw new in of instanceof yield await else do");
  const JS_TAG_KW = words("return yield default case else");
  const R_JS = {
    ws: /\s+/y, lc: /\/\/[^\n]*/y, bc: /\/\*[\s\S]*?(?:\*\/|$)/y,
    sd: /"(?:[^"\\\n]|\\[\s\S])*"?/y, ss: /'(?:[^'\\\n]|\\[\s\S])*'?/y,
    num: /0[xX][\da-fA-F_]+n?|0[bB][01_]+n?|0[oO][0-7_]+n?|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?n?/y,
    id: /[\p{L}_$#][\p{L}\p{N}_$]*/uy, dec: /@[\p{L}_$][\w$.]*/uy,
    re: /\/(?![*\/])(?:[^\/\\\n\[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[dgimsuvy]*/y,
    op: /=>|\.\.\.|[=!]==?|<=|>=|&&=?|\|\|=?|\?\?=?|\?\.|\+\+|--|\*\*=?|<<=?|>>>?=?|[-+*\/%&|^]=?|[<>=!~?:]/y,
    tpl: /(?:[^`\\$]|\\[\s\S]|\$(?!\{))+/y,
    tagName: /[A-Za-z_$][\w$.:-]*/y, attr: /[^\s"'<>\/={}]+/y, txt: /[^<{]+/y,
  };
  const at = (re, text, i) => { re.lastIndex = i; return re.exec(text); };
  function* jsScan(text, o) {
    const n = text.length, jsx = !!o.jsx;
    const st = [{ m: "code", d: 0 }];
    let i = 0, prev = "", prevT = "", nl = true, m;
    const sig = (t, s) => { prevT = t; prev = s; nl = false; };
    while (i < n) {
      const top = st[st.length - 1], c = text[i];
      if (top.m === "tpl") {
        if ((m = at(R_JS.tpl, text, i))) { yield [S, m[0]]; i += m[0].length; continue; }
        if (c === "`") { yield [S, "`"]; i++; st.pop(); sig("str", "`"); continue; }
        if (c === "$") { yield [U, "${"]; i += 2; st.push({ m: "expr", d: 0 }); prevT = ""; prev = ""; continue; }
        yield [S, c]; i++; continue;
      }
      if (top.m === "kids") {
        if ((m = at(R_JS.txt, text, i))) { yield ["", m[0]]; i += m[0].length; continue; }
        if (c === "{") { yield [U, "{"]; i++; st.push({ m: "expr", d: 0 }); prevT = ""; prev = ""; continue; }
        if (c === "<") {
          if (text[i + 1] === "/") { yield [U, "</"]; i += 2; st.push({ m: "tag", closing: true, named: false }); }
          else if (/[A-Za-z_$>]/.test(text[i + 1] || "")) { yield [U, "<"]; i++; st.push({ m: "tag", closing: false, named: false }); }
          else { yield ["", c]; i++; }
          continue;
        }
        yield ["", c]; i++; continue;
      }
      if (top.m === "tag") {
        if ((m = at(R_JS.ws, text, i))) { yield ["", m[0]]; i += m[0].length; continue; }
        if (c === "/" && text[i + 1] === ">") { yield [U, "/>"]; i += 2; st.pop(); sig("p", ")"); continue; }
        if (c === ">") {
          yield [U, ">"]; i++;
          if (top.closing) { st.pop(); if (st[st.length - 1].m === "kids") st.pop(); sig("p", ")"); }
          else { st.pop(); st.push({ m: "kids" }); }
          continue;
        }
        if (c === "{") { yield [U, "{"]; i++; st.push({ m: "expr", d: 0 }); prevT = ""; prev = ""; continue; }
        if (c === '"' || c === "'") { m = at(c === '"' ? R_JS.sd : R_JS.ss, text, i); yield [S, m[0]]; i += m[0].length; continue; }
        if (c === "=") { yield [O, "="]; i++; continue; }
        if (!top.named && (m = at(R_JS.tagName, text, i))) { top.named = true; yield [/^[A-Z]|\./.test(m[0]) ? T : K, m[0]]; i += m[0].length; continue; }
        if ((m = at(R_JS.attr, text, i))) { yield [P, m[0]]; i += m[0].length; continue; }
        yield ["", c]; i++; continue;
      }
      /* código (frame base ou expressão dentro de {} / ${}) */
      if ((m = at(R_JS.ws, text, i))) { yield ["", m[0]]; i += m[0].length; if (m[0].includes("\n")) nl = true; continue; }
      if (c === "/" && text[i + 1] === "/") { m = at(R_JS.lc, text, i); yield [C, m[0]]; i += m[0].length; continue; }
      if (c === "/" && text[i + 1] === "*") { m = at(R_JS.bc, text, i); yield [C, m[0]]; i += m[0].length; continue; }
      if (c === '"' || c === "'") { m = at(c === '"' ? R_JS.sd : R_JS.ss, text, i); yield [S, m[0]]; i += m[0].length; sig("str", m[0]); continue; }
      if (c === "`") { yield [S, "`"]; i++; st.push({ m: "tpl" }); continue; }
      if ((c >= "0" && c <= "9") || (c === "." && text[i + 1] >= "0" && text[i + 1] <= "9")) { m = at(R_JS.num, text, i); if (m) { yield [N, m[0]]; i += m[0].length; sig("num", m[0]); continue; } }
      if ((m = at(R_JS.id, text, i))) {
        const w = m[0], j = nextCh(text, i + w.length), a = text[j], dot = prev === "." || prev === "?.";
        let ty = "";
        if (dot) ty = a === "(" ? F : P;
        else if (JS_KW.has(w)) ty = K;
        else if (JS_SOFT.has(w) && prev !== "." && ((a && /[\p{L}_$"'{*]/u.test(a)) || (w === "async" && a === "("))) ty = K;
        else if (JS_TYPES.has(w)) ty = T;
        else if (JS_AFTER_TYPE.has(prev) && /^[A-Za-z_$]/.test(w)) ty = T;
        else if (a === "(") ty = F;
        else if ((a === ":" || (a === "?" && text[j + 1] === ":")) && (nl || prev === "{" || prev === "," || prev === ";" || prev === "(" || prev === "")) ty = P;
        else if (/^[A-Z]/.test(w) && !/^[A-Z][A-Z0-9_]+$/.test(w)) ty = T;
        yield [ty, w]; i += w.length; sig(ty === K ? "kw" : "id", w); continue;
      }
      if (c === "@" && (m = at(R_JS.dec, text, i))) { yield [F, m[0]]; i += m[0].length; sig("id", m[0]); continue; }
      if (c === "/") {
        const reOk = prevT === "" || prevT === "op" || (prevT === "p" && prev !== ")" && prev !== "]" && prev !== "}") || (prevT === "kw" && JS_RE_KW.has(prev));
        if (reOk && (m = at(R_JS.re, text, i))) { yield [S, m[0]]; i += m[0].length; sig("str", m[0]); continue; }
      }
      if (c === "<" && jsx && /[A-Za-z_$>]/.test(text[i + 1] || "") && (prev === "" || (prevT === "op") || (prevT === "p" && prev !== ")" && prev !== "]" && prev !== "}") || (prevT === "kw" && JS_TAG_KW.has(prev)))
        && !/^<[A-Z]\w*\s*(,|extends\b|=[^>])/.test(text.slice(i, i + 40))) {
        yield [U, "<"]; i++; st.push({ m: "tag", closing: false, named: false }); continue;
      }
      if (c === "{") { top.d++; yield [U, "{"]; i++; sig("p", "{"); continue; }
      if (c === "}") {
        if (st.length > 1 && top.m === "expr" && top.d === 0) { yield [U, "}"]; i++; st.pop(); sig("p", ")"); continue; }
        if (top.d > 0) top.d--;
        yield [U, "}"]; i++; sig("p", "}"); continue;
      }
      if ((m = at(R_JS.op, text, i))) { yield [O, m[0]]; i += m[0].length; sig("op", m[0]); continue; }
      if (/[()\[\];,.]/.test(c)) { yield [U, c]; i++; sig("p", c); continue; }
      yield ["", c]; i++;
    }
  }

  /* JSON (aceita comentários, como tsconfig) */
  function* jsonScan(text) {
    const n = text.length; let i = 0, m;
    const R = { ws: /\s+/y, lc: /\/\/[^\n]*/y, bc: /\/\*[\s\S]*?(?:\*\/|$)/y, str: /"(?:[^"\\\n]|\\[\s\S])*"?/y, num: /-?\d+\.?\d*(?:[eE][+-]?\d+)?/y, kw: /(?:true|false|null)\b/y, pun: /[{}\[\],:]/y, other: /[^\s"{}\[\],:\/\d-]+/y };
    while (i < n) {
      if ((m = at(R.ws, text, i))) { yield ["", m[0]]; i += m[0].length; continue; }
      const c = text[i];
      if (c === "/" && text[i + 1] === "/") { m = at(R.lc, text, i); yield [C, m[0]]; i += m[0].length; continue; }
      if (c === "/" && text[i + 1] === "*") { m = at(R.bc, text, i); yield [C, m[0]]; i += m[0].length; continue; }
      if (c === '"') { m = at(R.str, text, i); i += m[0].length; yield [text[nextCh(text, i)] === ":" ? P : S, m[0]]; continue; }
      if ((m = at(R.num, text, i))) { yield [N, m[0]]; i += m[0].length; continue; }
      if ((m = at(R.kw, text, i))) { yield [K, m[0]]; i += m[0].length; continue; }
      if ((m = at(R.pun, text, i))) { yield [U, m[0]]; i++; continue; }
      if ((m = at(R.other, text, i))) { yield ["", m[0]]; i += m[0].length; continue; }
      yield ["", c]; i++;
    }
  }

  /* CSS */
  function* cssScan(text) {
    const n = text.length; let i = 0, depth = 0, inValue = false, paren = 0, m;
    const R = { ws: /\s+/y, bc: /\/\*[\s\S]*?(?:\*\/|$)/y, sd: /"(?:[^"\\\n]|\\[\s\S])*"?/y, ss: /'(?:[^'\\\n]|\\[\s\S])*'?/y, at: /@[\w-]+/y,
      prop: /([-\w]+)(\s*):(?=[^;{}]*[;}])/y, parenProp: /[-\w]+(?=\s*:)/y, imp: /!\s*important/y, hex: /#[0-9a-fA-F]{3,8}\b/y,
      num: /[+-]?(?:\d*\.\d+|\d+)(?:[eE][+-]?\d+)?(?:%|[a-zA-Z]+)?/y, fn: /[-\w]+(?=\()/y, id: /[-\w]+/y, url: /[^)\s"']+/y,
      cls: /[.#][-\w]+/y, pseudo: /::?[-\w]+/y, pct: /\d+%/y };
    while (i < n) {
      if ((m = at(R.ws, text, i))) { yield ["", m[0]]; i += m[0].length; continue; }
      const c = text[i];
      if (c === "/" && text[i + 1] === "*") { m = at(R.bc, text, i); yield [C, m[0]]; i += m[0].length; continue; }
      if (c === '"' || c === "'") { m = at(c === '"' ? R.sd : R.ss, text, i); yield [S, m[0]]; i += m[0].length; continue; }
      if (c === "{") { yield [U, c]; i++; depth++; inValue = false; paren = 0; continue; }
      if (c === "}") { yield [U, c]; i++; depth = Math.max(0, depth - 1); inValue = false; paren = 0; continue; }
      if (c === ";") { yield [U, c]; i++; inValue = false; paren = 0; continue; }
      if (c === "@" && !inValue && (m = at(R.at, text, i))) { yield [K, m[0]]; i += m[0].length; continue; }
      if (inValue || paren > 0) {
        if (paren > 0 && (m = at(R.parenProp, text, i))) { yield [P, m[0]]; i += m[0].length; continue; }
        if ((m = at(R.imp, text, i))) { yield [K, m[0]]; i += m[0].length; continue; }
        if (c === "#" && (m = at(R.hex, text, i))) { yield [N, m[0]]; i += m[0].length; continue; }
        if ((c >= "0" && c <= "9") || ((c === "." || c === "-" || c === "+") && /[\d.]/.test(text[i + 1] || ""))) { if ((m = at(R.num, text, i))) { yield [N, m[0]]; i += m[0].length; continue; } }
        if ((m = at(R.fn, text, i))) {
          yield [F, m[0]]; i += m[0].length;
          if (m[0].toLowerCase() === "url" && text[i] === "(" && text[i + 1] !== '"' && text[i + 1] !== "'") { yield [U, "("]; i++; const u = at(R.url, text, i); if (u) { yield [S, u[0]]; i += u[0].length; } }
          continue;
        }
        if ((m = at(R.id, text, i))) { yield ["", m[0]]; i += m[0].length; continue; }
        if (c === "(") { paren++; yield [U, c]; i++; continue; }
        if (c === ")") { paren = Math.max(0, paren - 1); yield [U, c]; i++; continue; }
        yield [/[,\/]/.test(c) ? U : O, c]; i++; continue;
      }
      if (depth > 0 && (m = at(R.prop, text, i))) { yield [P, m[1]]; if (m[2]) yield ["", m[2]]; yield [U, ":"]; i += m[0].length; inValue = true; continue; }
      if ((m = at(R.cls, text, i))) { yield [T, m[0]]; i += m[0].length; continue; }
      if ((m = at(R.pseudo, text, i))) { yield [K, m[0]]; i += m[0].length; continue; }
      if ((m = at(R.pct, text, i))) { yield [N, m[0]]; i += m[0].length; continue; }
      if ((m = at(R.id, text, i))) { yield [K, m[0]]; i += m[0].length; continue; }
      if (c === "(") { paren++; yield [U, c]; i++; continue; }
      yield [/[>+~*]/.test(c) ? O : U, c]; i++;
    }
  }

  /* HTML / SVG / XML (com <script> e <style> embutidos) */
  function* htmlScan(text) {
    const n = text.length; let i = 0, m;
    const R = { tag: /<(\/?)([A-Za-z][\w:.-]*)/y, dt: /<![A-Za-z][^>]*>/y, ent: /&#?\w+;/y, txt: /[^<&]+/y, ws: /\s+/y, attr: /[^\s"'<>\/=]+/y, qs: /"[^"]*"?|'[^']*'?/y, uq: /[^\s"'<>=`]+/y };
    while (i < n) {
      const c = text[i];
      if (c === "<" && text.startsWith("<!--", i)) { let e = text.indexOf("-->", i + 4); e = e < 0 ? n : e + 3; yield [C, text.slice(i, e)]; i = e; continue; }
      if (c === "<" && (m = at(R.dt, text, i))) { yield [K, m[0]]; i += m[0].length; continue; }
      if (c === "<" && (m = at(R.tag, text, i))) {
        const name = m[2], lname = name.toLowerCase(), m1 = m[1]; let attrs = "";
        yield [U, "<" + m[1]]; yield [/^[A-Z]|-/.test(name) ? T : K, name]; i += m[0].length;
        let selfClose = false;
        while (i < n) {
          const d = text[i];
          if ((m = at(R.ws, text, i))) { yield ["", m[0]]; i += m[0].length; continue; }
          if (d === "/" && text[i + 1] === ">") { yield [U, "/>"]; i += 2; selfClose = true; break; }
          if (d === ">") { yield [U, ">"]; i++; break; }
          if (d === "<") break;   // tag mal fechada: deixa o resto para o laço de fora
          if (d === "=") { yield [O, "="]; i++; continue; }
          if (d === '"' || d === "'") { m = at(R.qs, text, i); yield [S, m[0]]; attrs += m[0]; i += m[0].length; continue; }
          if ((m = at(R.attr, text, i))) { yield [P, m[0]]; attrs += " " + m[0]; i += m[0].length; if (text[i] === "=" && text[i + 1] !== '"' && text[i + 1] !== "'") { yield [O, "="]; i++; const v = at(R.uq, text, i); if (v) { yield [S, v[0]]; i += v[0].length; } } continue; }
          yield ["", d]; i++;
        }
        if (!selfClose && !m1 && (lname === "script" || lname === "style") && text[i - 1] === ">") {
          const re = new RegExp("</" + lname + "\\b", "i"); re.lastIndex = 0;
          const rest = text.slice(i), k = rest.search(re), body = k < 0 ? rest : rest.slice(0, k);
          if (body) {
            if (lname === "style") yield* cssScan(body);
            else if (/type\s*=\s*["']?(?:application\/(?:ld\+)?json|importmap)/i.test(attrs)) yield* jsonScan(body);
            else if (/type\s*=\s*["']?(?:text\/(?!javascript)|module)/i.test(attrs) && !/module/i.test(attrs)) yield ["", body];
            else yield* jsScan(body, { jsx: false });
          }
          i += body.length;
        }
        continue;
      }
      if (c === "&" && (m = at(R.ent, text, i))) { yield [O, m[0]]; i += m[0].length; continue; }
      if ((m = at(R.txt, text, i))) { yield ["", m[0]]; i += m[0].length; continue; }
      yield ["", c]; i++;
    }
  }

  /* Markdown */
  function* mdInline(line) {
    const R = /`[^`\n]+`|\*\*|__|!?\[([^\]\n]*)\]\(([^)\n]*)\)|<!--.*?-->|https?:\/\/[^\s)>\]]+|\|/g, table = /^\s*\|/.test(line);
    let last = 0, m;
    while ((m = R.exec(line))) {
      if (m[0] === "|" && !table) continue;
      if (m.index > last) yield ["", line.slice(last, m.index)];
      const s = m[0];
      if (s[0] === "`") yield [S, s];
      else if (s === "**" || s === "__" || s === "|") yield [U, s];
      else if (s[0] === "<") yield [C, s];
      else if (s[0] === "h") yield [F, s];
      else { const bang = s[0] === "!" ? 1 : 0; yield [U, s.slice(0, bang + 1)]; yield [F, m[1]]; yield [U, "]("]; yield [C, m[2]]; yield [U, ")"]; }
      last = m.index + s.length;
    }
    if (last < line.length) yield ["", line.slice(last)];
  }
  function* mdScan(text) {
    const n = text.length; let i = 0;
    while (i < n) {
      let e = text.indexOf("\n", i); const nl = e >= 0; if (!nl) e = n;
      const line = text.slice(i, e), eol = nl ? "\n" : "";
      let m = /^(\s*)(`{3,}|~{3,})([ \t]*)([\w+#.-]*)(.*)$/.exec(line);
      if (m) {
        yield ["", m[1]]; yield [U, m[2]]; if (m[3]) yield ["", m[3]]; if (m[4]) yield [K, m[4]]; if (m[5]) yield ["", m[5]]; yield ["", eol];
        i = e + eol.length;
        const close = new RegExp("^\\s*" + (m[2][0] === "`" ? "`" : "~") + "{" + m[2].length + ",}\\s*$");
        let j = i, bodyEnd = n;
        while (j < n) { let le = text.indexOf("\n", j); if (le < 0) le = n; if (close.test(text.slice(j, le))) { bodyEnd = j; break; } j = le + 1; }
        const body = text.slice(i, bodyEnd), lg = LANGS[(m[4] || "").toLowerCase().replace(/^(javascript)$/, "js").replace(/^(typescript)$/, "ts").replace(/^(shell|console)$/, "sh").replace(/^(python)$/, "py").replace(/^(yaml)$/, "yml")];
        if (body) { if (lg && lg.scan && SCAN[lg.scan]) yield* SCAN[lg.scan](body, lg); else yield ["", body]; }
        i = bodyEnd;
        if (bodyEnd < n) { let le = text.indexOf("\n", bodyEnd); const hasNl = le >= 0; if (!hasNl) le = n; const cl = /^(\s*)(\S+)(.*)$/.exec(text.slice(bodyEnd, le)); yield ["", cl[1]]; yield [U, cl[2]]; if (cl[3]) yield ["", cl[3]]; if (hasNl) yield ["", "\n"]; i = le + (hasNl ? 1 : 0); }
        continue;
      }
      if ((m = /^(#{1,6})(\s.*|)$/.exec(line))) { yield [H, line]; }
      else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line) || /^\s*\|?[\s:|-]*-[\s:|-]*\|[\s:|-]*$/.test(line)) { yield [U, line]; }
      else {
        let rest = line;
        if ((m = /^(\s*(?:>\s?)+)/.exec(rest))) { yield [C, m[1]]; rest = rest.slice(m[1].length); }
        if ((m = /^(\s*)([-*+]|\d+[.)])(\s+)/.exec(rest))) { yield ["", m[1]]; yield [U, m[2]]; yield ["", m[3]]; rest = rest.slice(m[0].length); }
        yield* mdInline(rest);
      }
      if (nl) yield ["", "\n"];
      i = e + eol.length;
    }
  }

  /* Shell (sh/bash/zsh) e PowerShell */
  const SH_KW = words("if then else elif fi for while until do done case esac in function select time return exit break continue export local readonly declare unset set shift source alias trap eval exec");
  const PS_KW = words("if else elseif switch for foreach while do until function filter param begin process end try catch finally throw trap return break continue exit class enum using in data workflow parallel");
  const PS_OP = /^-(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|and|or|xor|not|is|isnot|as|replace|split|join|f)$/i;
  function* shScan(text, o) {
    const n = text.length, ps = !!o.ps, KW = ps ? PS_KW : SH_KW; let i = 0, cmd = true, m;
    const R = { ws: /[ \t]+/y, sd: /"(?:[^"\\]|\\[\s\S])*"?/y, ss: /'[^']*'?/y, psss: /'(?:[^']|'')*'?/y, vr: /\$\{[^}\n]*\}?|\$[A-Za-z_][\w]*(?::[\w]+)?|\$[@#?$!*0-9-]/y, num: /\d+(?:\.\d+)?\b/y,
      flag: /--?[A-Za-z][\w-]*/y, word: /[^\s"'`$|&;<>(){}=#\\]+/y, op: /&&|\|\||>>|2>&1|[|&;<>!]/y, hs: /@(["'])[\s\S]*?\n\1@/y, bc: /<#[\s\S]*?(?:#>|$)/y };
    while (i < n) {
      const c = text[i];
      if (c === "\n") { yield ["", "\n"]; i++; cmd = true; continue; }
      if ((m = at(R.ws, text, i))) { yield ["", m[0]]; i += m[0].length; continue; }
      if (c === "#" && (i === 0 || /[\s;]/.test(text[i - 1]))) { const e = text.indexOf("\n", i); const x = text.slice(i, e < 0 ? n : e); yield [C, x]; i += x.length; continue; }
      if (ps && c === "<" && text[i + 1] === "#" && (m = at(R.bc, text, i))) { yield [C, m[0]]; i += m[0].length; continue; }
      if (ps && c === "@" && (m = at(R.hs, text, i))) { yield [S, m[0]]; i += m[0].length; cmd = false; continue; }
      if (c === "\\" && text[i + 1] === "\n") { yield ["", "\\\n"]; i += 2; continue; }
      if (ps && c === "`") { yield [U, c]; i++; if (i < n && text[i] !== "\n") { yield ["", text[i]]; i++; } continue; }
      if (c === '"') { m = at(R.sd, text, i); yield [S, m[0]]; i += m[0].length; cmd = false; continue; }
      if (c === "'") { m = at(ps ? R.psss : R.ss, text, i); yield [S, m[0]]; i += m[0].length; cmd = false; continue; }
      if (c === "$" && (m = at(R.vr, text, i))) { yield [P, m[0]]; i += m[0].length; cmd = false; continue; }
      if (c === "(" || c === ")" || c === "{" || c === "}") { yield [U, c]; i++; if (c === "(" || c === "{") cmd = true; continue; }
      if (c === "=") { yield [O, c]; i++; continue; }
      if ((m = at(R.op, text, i))) { yield [O, m[0]]; i += m[0].length; cmd = m[0] !== ">" && m[0] !== ">>" && m[0] !== "<"; continue; }
      if (c === "-" && (m = at(R.flag, text, i))) { yield [ps && PS_OP.test(m[0]) ? O : P, m[0]]; i += m[0].length; cmd = false; continue; }
      if (c >= "0" && c <= "9" && (m = at(R.num, text, i))) { yield [N, m[0]]; i += m[0].length; cmd = false; continue; }
      if ((m = at(R.word, text, i))) {
        const w = m[0], lw = ps ? w.toLowerCase() : w; i += w.length;
        if (KW.has(lw)) { yield [K, w]; cmd = /^(then|else|elif|do|elseif|try|finally)$/.test(lw) || lw === "if" || lw === "while" || lw === "until"; if (lw === "if" || lw === "while" || lw === "until") cmd = true; continue; }
        if (ps && /^\[[\w.,\[\]]+\]$/.test(w)) { yield [T, w]; continue; }
        if (text[i] === "=" && cmd) { yield [P, w]; cmd = false; continue; }
        if (cmd) { yield [F, w]; cmd = false; continue; }
        yield ["", w]; continue;
      }
      yield ["", c]; i++;
    }
  }

  /* Python */
  const PY_KW = words("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case True False None self cls");
  const PY_TYPES = words("int str float bool list dict set tuple bytes object bytearray frozenset complex type");
  function* pyScan(text) {
    const n = text.length; let i = 0, prev = "", m;
    const R = { ws: /\s+/y, cm: /#[^\n]*/y, tq: /(?:[rRbBuUfF]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$))/y, sq: /(?:[rRbBuUfF]{1,2})?(?:"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?)/y,
      num: /0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?[jJ]?/y, id: /[\p{L}_][\p{L}\p{N}_]*/uy, dec: /@[\p{L}_][\w.]*/uy, op: /\*\*=?|\/\/=?|->|:=|[=!<>]=|<<=?|>>=?|[-+*\/%&|^~<>=@:]=?/y };
    while (i < n) {
      if ((m = at(R.ws, text, i))) { yield ["", m[0]]; i += m[0].length; continue; }
      const c = text[i];
      if (c === "#") { m = at(R.cm, text, i); yield [C, m[0]]; i += m[0].length; continue; }
      if ((m = at(R.tq, text, i)) && m[0].length) { yield [S, m[0]]; i += m[0].length; prev = "str"; continue; }
      if ((c === '"' || c === "'" || /[rRbBuUfF]/.test(c)) && (m = at(R.sq, text, i)) && m[0].length) { yield [S, m[0]]; i += m[0].length; prev = "str"; continue; }
      if ((c >= "0" && c <= "9") || (c === "." && text[i + 1] >= "0" && text[i + 1] <= "9")) { m = at(R.num, text, i); if (m) { yield [N, m[0]]; i += m[0].length; prev = "num"; continue; } }
      if (c === "@" && (i === 0 || text[i - 1] === "\n" || /^[ \t]*$/.test(text.slice(text.lastIndexOf("\n", i - 1) + 1, i))) && (m = at(R.dec, text, i))) { yield [F, m[0]]; i += m[0].length; continue; }
      if ((m = at(R.id, text, i))) {
        const w = m[0], a = text[nextCh(text, i + w.length)]; let ty = "";
        if (prev === ".") ty = a === "(" ? F : P;
        else if (prev === "def") ty = F;
        else if (prev === "class") ty = T;
        else if (PY_KW.has(w)) ty = K;
        else if (PY_TYPES.has(w)) ty = T;
        else if (a === "(") ty = /^[A-Z]/.test(w) ? T : F;
        else if (/^[A-Z]/.test(w) && !/^[A-Z][A-Z0-9_]+$/.test(w)) ty = T;
        yield [ty, w]; i += w.length; prev = ty === K ? w : "id"; continue;
      }
      if ((m = at(R.op, text, i))) { yield [O, m[0]]; i += m[0].length; prev = "op"; continue; }
      yield [/[()\[\]{},.;]/.test(c) ? U : "", c]; i++; prev = c;
    }
  }

  /* SQL */
  const SQL_KW = words("select from where and or not null insert into values update set delete create table drop alter add column primary key foreign references unique default check index on join left right inner outer full cross natural group by order having limit offset distinct as union all intersect except case when then else end in is like ilike between exists constraint if view trigger begin commit rollback transaction pragma with returning autoincrement asc desc using over partition cascade restrict replace temp temporary virtual true false explain analyze vacuum attach database rename to")
  const SQL_TYPES = words("integer int text real blob numeric varchar char boolean bool date datetime timestamp float double decimal bigint smallint serial uuid json jsonb tinyint");
  function* sqlScan(text) {
    const n = text.length; let i = 0, m;
    const R = { ws: /\s+/y, lc: /--[^\n]*/y, bc: /\/\*[\s\S]*?(?:\*\/|$)/y, str: /'(?:[^']|'')*'?/y, qid: /"[^"\n]*"?|`[^`\n]*`?|\[[^\]\n]*\]/y, num: /\d+\.?\d*(?:[eE][+-]?\d+)?/y, id: /[\p{L}_][\p{L}\p{N}_$]*/uy, op: /<>|<=|>=|!=|\|\||[-+*\/%=<>!]/y };
    while (i < n) {
      if ((m = at(R.ws, text, i))) { yield ["", m[0]]; i += m[0].length; continue; }
      const c = text[i];
      if (c === "-" && text[i + 1] === "-") { m = at(R.lc, text, i); yield [C, m[0]]; i += m[0].length; continue; }
      if (c === "/" && text[i + 1] === "*") { m = at(R.bc, text, i); yield [C, m[0]]; i += m[0].length; continue; }
      if (c === "'") { m = at(R.str, text, i); yield [S, m[0]]; i += m[0].length; continue; }
      if (c === '"' || c === "`" || c === "[") { m = at(R.qid, text, i); if (m) { yield [P, m[0]]; i += m[0].length; continue; } }
      if (c >= "0" && c <= "9") { m = at(R.num, text, i); yield [N, m[0]]; i += m[0].length; continue; }
      if ((m = at(R.id, text, i))) {
        const w = m[0], lw = w.toLowerCase(), a = text[nextCh(text, i + w.length)];
        yield [SQL_KW.has(lw) ? K : SQL_TYPES.has(lw) ? T : a === "(" ? F : "", w]; i += w.length; continue;
      }
      if ((m = at(R.op, text, i))) { yield [O, m[0]]; i += m[0].length; continue; }
      yield [/[(),;.]/.test(c) ? U : "", c]; i++;
    }
  }

  /* YAML (por linha) */
  const YAML_KW = /^(?:true|false|null|yes|no|on|off|~)$/i;
  function* yamlValue(v) {
    const R = /\s+#.*$|"(?:[^"\\]|\\.)*"?|'(?:[^']|'')*'?|[&*][\w-]+|!+[\w!-]*|[\[\]{},]|[|>][+-]?\d?(?=\s*$)|-?\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?(?=$|[\s,\]}])|[A-Za-z~][\w.~-]*(?=$|[\s,\]}])/g;
    let last = 0, m;
    while ((m = R.exec(v))) {
      if (m.index > last) yield ["", v.slice(last, m.index)];
      const s = m[0];
      yield [/^\s+#/.test(s) ? C : s[0] === '"' || s[0] === "'" ? S : /^[&*!]/.test(s) ? T : /^[\[\]{},]$/.test(s) || /^[|>]/.test(s) ? U : /^-?\d/.test(s) ? N : YAML_KW.test(s) ? K : "", s];
      last = m.index + s.length;
    }
    if (last < v.length) yield ["", v.slice(last)];
  }
  function* yamlScan(text) {
    const n = text.length; let i = 0, block = -1;
    while (i < n) {
      let e = text.indexOf("\n", i); const nl = e >= 0; if (!nl) e = n;
      const line = text.slice(i, e); let m;
      const ind = /^\s*/.exec(line)[0].length, blank = !line.trim();
      if (block >= 0 && (blank || ind > block)) yield [S, line];
      else {
        block = -1;
        if (/^\s*#/.test(line)) yield [C, line];
        else if (/^(---|\.\.\.)(\s|$)/.test(line)) { yield [U, line.slice(0, 3)]; yield* yamlValue(line.slice(3)); }
        else {
          let rest = line, lead = "";
          if ((m = /^(\s*(?:-\s+)*)/.exec(rest)) && m[1]) { for (const part of m[1].split(/(-)/)) if (part) yield [part === "-" ? U : "", part]; rest = rest.slice(m[1].length); lead = m[1]; }
          if ((m = /^((?:"[^"]*"|'[^']*'|[^\s#:'"\[{][^:#]*?))(\s*)(:)(?=\s|$)/.exec(rest))) { yield [P, m[1]]; if (m[2]) yield ["", m[2]]; yield [U, ":"]; rest = rest.slice(m[0].length); if (/(?:^|\s)[|>][+-]?\d?\s*(?:#.*)?$/.test(rest)) block = lead.length + ind - lead.length >= 0 ? ind : 0; }
          if (rest) yield* yamlValue(rest);
        }
      }
      if (nl) yield ["", "\n"];
      i = e + (nl ? 1 : 0);
    }
  }

  /* TOML (por linha) */
  function* tomlScan(text) {
    const n = text.length; let i = 0, m;
    while (i < n) {
      let e = text.indexOf("\n", i); const nl = e >= 0; if (!nl) e = n;
      const line = text.slice(i, e);
      if (/^\s*#/.test(line)) yield [C, line];
      else if ((m = /^(\s*)(\[\[?)([^\]]+)(\]\]?)(.*)$/.exec(line))) { yield ["", m[1]]; yield [U, m[2]]; yield [T, m[3]]; yield [U, m[4]]; if (m[5]) yield* yamlValue(m[5]); }
      else if ((m = /^(\s*)((?:"[^"]*"|'[^']*'|[\w.-]+)(?:\s*\.\s*(?:"[^"]*"|[\w-]+))*)(\s*)(=)(.*)$/.exec(line))) { yield ["", m[1]]; yield [P, m[2]]; if (m[3]) yield ["", m[3]]; yield [O, "="]; yield* tomlValue(m[5]); }
      else yield ["", line];
      if (nl) yield ["", "\n"];
      i = e + (nl ? 1 : 0);
    }
  }
  function* tomlValue(v) {
    const R = /\s+#.*$|"(?:[^"\\]|\\.)*"?|'[^']*'?|\d{4}-\d\d-\d\d(?:[T ][\d:.]+(?:Z|[+-]\d\d:\d\d)?)?|[+-]?\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?|\b(?:true|false)\b|[\[\]{},=]/g;
    let last = 0, m;
    while ((m = R.exec(v))) {
      if (m.index > last) yield ["", v.slice(last, m.index)];
      const s = m[0];
      yield [/^\s+#/.test(s) ? C : s[0] === '"' || s[0] === "'" ? S : /^[\[\]{},=]$/.test(s) ? U : /^(true|false)$/.test(s) ? K : N, s];
      last = m.index + s.length;
    }
    if (last < v.length) yield ["", v.slice(last)];
  }

  /* .env (por linha) */
  function* envScan(text) {
    const n = text.length; let i = 0, m;
    while (i < n) {
      let e = text.indexOf("\n", i); const nl = e >= 0; if (!nl) e = n;
      const line = text.slice(i, e);
      if (/^\s*#/.test(line)) yield [C, line];
      else if ((m = /^(\s*)(export\s+)?([A-Za-z_][\w.]*)(\s*)(=)(.*)$/.exec(line))) {
        yield ["", m[1]]; if (m[2]) yield [K, m[2]]; yield [P, m[3]]; if (m[4]) yield ["", m[4]]; yield [O, "="];
        const v = m[6], q = /^(\s*)("(?:[^"\\]|\\.)*"|'[^']*')(.*)$/.exec(v);
        if (q) { if (q[1]) yield ["", q[1]]; yield [S, q[2]]; if (q[3]) yield* yamlValue(q[3]); }
        else { const h = /^(.*?)(\s+#.*)$/.exec(v); if (h) { if (h[1]) yield [S, h[1]]; yield [C, h[2]]; } else if (v) yield [S, v]; }
      } else yield ["", line];
      if (nl) yield ["", "\n"];
      i = e + (nl ? 1 : 0);
    }
  }

  /* CSV (por linha; a primeira é o cabeçalho) */
  function* csvScan(text) {
    const n = text.length; let i = 0, first = true, d = ",";
    const head = text.slice(0, Math.min(n, text.indexOf("\n") < 0 ? n : text.indexOf("\n")));
    for (const x of [";", "\t"]) if (head.split(x).length > head.split(d).length) d = x;
    while (i < n) {
      let e = text.indexOf("\n", i); const nl = e >= 0; if (!nl) e = n;
      const line = text.slice(i, e), R = new RegExp('"(?:[^"]|"")*"?|[^' + (d === "\t" ? "\\t" : d) + '"]+|' + (d === "\t" ? "\\t" : d), "g");
      let m;
      while ((m = R.exec(line))) {
        const s = m[0];
        if (s === d) yield [U, s];
        else yield [first ? P : s[0] === '"' ? S : /^\s*-?\d[\d.,]*\s*$/.test(s) ? N : "", s];
      }
      if (nl) yield ["", "\n"];
      first = false; i = e + (nl ? 1 : 0);
    }
  }

  const SCAN = { js: jsScan, json: jsonScan, css: cssScan, html: htmlScan, md: mdScan, sh: shScan, py: pyScan, sql: sqlScan, yaml: yamlScan, toml: tomlScan, env: envScan, csv: csvScan };
  /* linha enorme (código minificado, dado em uma linha só): as expressões regulares do tokenizador podem ficar quadráticas nela e travar a tela.
     Se alguma linha passa disto, o arquivo todo aparece sem cor (só texto e números de linha). */
  const LONG_LINE = 8000;
  function hasLongLine(text) {
    const n = text.length; if (n <= LONG_LINE) return false;
    for (let i = 0; i < n;) { let e = text.indexOf("\n", i); if (e < 0) e = n; if (e - i > LONG_LINE) return true; i = e + 1; }
    return false;
  }
  const scannerOf = (lang, text) => (lang.scan && SCAN[lang.scan] && !hasLongLine(text) ? SCAN[lang.scan](text, lang) : null);
  /* acima disto não colore (texto simples): protege contra arquivo gigante */
  const MAX_COLOR = 2.5e6;

  function tokenize(text, x) {
    const lang = resolveLang(x), gen = text.length <= MAX_COLOR ? scannerOf(lang, text) : null;
    if (!gen) return [["", text]];
    const out = []; for (const t of gen) out.push(t);
    return out;
  }

  /* fonte de linhas: entrega as linhas coloridas aos poucos (take(n)), sem nunca partir um token no meio do estado do tokenizador.
     lang nulo (tipo sem cor ou arquivo grande demais) = o texto todo como um token só, que vira linhas do mesmo jeito. */
  function* plainGen(text) { yield ["", text]; }
  function lineSource(text, lang) {
    const gen = (lang && text.length <= MAX_COLOR ? scannerOf(lang, text) : null) || plainGen(text);
    let carry = null, done = false;
    return {
      take(count) {
        const out = []; let cur = [];
        while (out.length < count) {
          let tk;
          if (carry) { tk = carry; carry = null; }
          else if (done) { out.push(cur); cur = []; continue; }
          else { const r = gen.next(); if (r.done) { done = true; out.push(cur); cur = []; continue; } tk = r.value; }
          let s = tk[1], k;
          while ((k = s.indexOf("\n")) >= 0) {
            if (k > 0) cur.push([tk[0], s.slice(0, k)]);
            out.push(cur); cur = []; s = s.slice(k + 1);
            if (out.length >= count) { if (s) carry = [tk[0], s]; return out; }
          }
          if (s) cur.push([tk[0], s]);
        }
        return out;
      },
    };
  }

  /* ───────────────────────── Prettier sob demanda ───────────────────────── */
  const PARSER_PLUGINS = { typescript: ["typescript", "estree"], babel: ["babel", "estree"], json: ["babel", "estree"], css: ["postcss"], markdown: ["markdown"], html: ["html", "babel", "estree", "postcss"], yaml: ["yaml"] };
  const loaded = {};
  function loadScript(url) {
    if (loaded[url]) return loaded[url];
    return (loaded[url] = new Promise((res, rej) => {
      const s = document.createElement("script"); s.src = url; s.async = true;
      s.onload = () => res(); s.onerror = () => { delete loaded[url]; s.remove(); rej(new Error("Não consegui carregar " + url.split("/").pop())); };
      document.head.appendChild(s);
    }));
  }
  async function loadPrettier(parser) {
    await loadScript(VENDOR + "standalone.js");
    await Promise.all(PARSER_PLUGINS[parser].map((p) => loadScript(VENDOR + "plugins/" + p + ".js")));
    return PARSER_PLUGINS[parser].map((p) => g.prettierPlugins[p]);
  }
  const OPTS = { tabWidth: 2, useTabs: false, singleQuote: false, jsxSingleQuote: false, semi: true, printWidth: 100 };
  async function format(text, path, hooks) {
    const lang = langOf(path); if (!lang.parser) throw Object.assign(new Error("Sem formatador para este tipo."), { code: "noparser" });
    const plugins = await loadPrettier(lang.parser);
    if (hooks && hooks.onLoaded) await hooks.onLoaded();
    return g.prettier.format(text, Object.assign({ parser: lang.parser, plugins, filepath: path }, OPTS));
  }
  const nextPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

  /* ───────────────────────── visualizador ───────────────────────── */
  const ico = (n, s) => (g.ArmesIcons ? g.ArmesIcons.svg(n, { size: s || 16 }) : "");
  /* até SYNC_MAX linhas monta tudo de uma vez (cabe em ~40 ms); acima mostra o texto cru e colore aos poucos, CHUNK linhas por trecho,
     SLICE_MS por quadro. Acima de MAX_LINES (ou MAX_COLOR caracteres) não colore: só números de linha, sem o custo de um nó por token. */
  const SYNC_MAX = 300, CHUNK = 100, SLICE_MS = 4, STEP_LINES = 10, MAX_LINES = 10000;
  const FORMAT_MAX = 250000;   // o Prettier roda na thread da tela: acima disto (~6000 linhas de código) a interface travaria por segundos, então não formata
  const normalize = (t) => String(t).replace(/\r\n?/g, "\n");
  const splitLines = (t) => { if (t === "") return []; const a = t.split("\n"); if (a.length > 1 && a[a.length - 1] === "") a.pop(); return a; };

  function rowEl(num, toks) {
    const r = document.createElement("span"); r.className = "cd-l";
    const ln = document.createElement("span"); ln.className = "cd-ln"; ln.setAttribute("aria-hidden", "true"); ln.setAttribute("data-n", num); r.appendChild(ln);
    let plain = "", ty = "", run = "";   // junta tokens vizinhos do mesmo tipo num nó só (menos nós = menos memória)
    const flush = () => { if (run) { const sp = document.createElement("span"); sp.className = "cd-" + ty; sp.textContent = run; r.appendChild(sp); run = ""; } };
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (!t[0]) { flush(); plain += t[1]; continue; }
      if (plain) { r.appendChild(document.createTextNode(plain)); plain = ""; }
      if (t[0] !== ty) flush();
      ty = t[0]; run += t[1];
    }
    flush();
    if (plain) r.appendChild(document.createTextNode(plain));
    else if (r.lastChild === ln) r.appendChild(document.createTextNode("\n"));   // linha em branco: sem este \n a cópia perde a linha vazia (e ele não muda a altura)
    return r;
  }

  function mount(host, o) {
    o = o || {};
    const path = o.path || "", lang = langOf(path), wrap = o.wrap != null ? !!o.wrap : !!lang.wrap;
    const original = normalize(o.text == null ? "" : o.text);
    let shown = original, formatted = false, busy = false, dead = false, job = 0, ticket = 0, statusTimer = 0, copyTimer = 0, raf = 0;
    const el = document.createElement("div"); el.className = "cd"; el.setAttribute("data-lang", lang.id);
    /* o.render (texto -> HTML seguro, ex.: markdown) liga o par "Código | Visualizar"; o.view = "preview" abre na visualização */
    const canView = typeof o.render === "function";
    let view = canView && o.view === "preview" ? "preview" : "code";
    const seg = canView ? `<div class="cd-seg" role="group" aria-label="Como mostrar o arquivo"><button type="button" data-view="code" aria-pressed="false">${ico("code", 16)}<span>Código</span></button><button type="button" data-view="preview" aria-pressed="false">${ico("eye", 16)}<span>Visualizar</span></button></div>` : "";
    /* o.onPage: quem hospeda mostra o arquivo como página (HTML) */
    const pagina = o.onPage ? `<button type="button" class="cd-btn" data-page>${ico("eye", 16)}<span class="cd-bl">Ver página</span></button>` : "";
    el.innerHTML = `<div class="cd-bar" role="group" aria-label="Ações do código">${seg}<span class="cd-lang"></span><span class="cd-status" data-st></span>${pagina}<button type="button" class="cd-btn" data-copy aria-label="Copiar o código">${ico("copy", 16)}<span class="cd-bl">Copiar</span></button><button type="button" class="cd-btn" data-fmt>${ico("code", 16)}<span class="cd-bl">Formatar código</span></button><span class="cd-sr" role="status" aria-live="polite" data-live></span></div><pre class="cv-code cd-code${wrap ? " cv-code--wrap cd-wrap" : ""}" tabindex="0"></pre>${canView ? `<div class="cd-view md md--doc" tabindex="0" hidden></div>` : ""}`;
    el.querySelector(".cd-lang").textContent = lang.label;
    const pre = el.querySelector("pre"), stEl = el.querySelector("[data-st]"), live = el.querySelector("[data-live]");
    const bCopy = el.querySelector("[data-copy]"), bFmt = el.querySelector("[data-fmt]");
    pre.setAttribute("aria-label", o.label || "Conteúdo de " + (path.split("/").pop() || "arquivo"));
    host.appendChild(el);

    /* formatar: só para os tipos que o Prettier conhece */
    const canFormat = !!lang.parser;
    if (!canFormat) { bFmt.setAttribute("aria-disabled", "true"); bFmt.classList.add("is-off"); bFmt.title = "Sem formatador para este tipo"; bFmt.setAttribute("aria-label", "Formatar código: sem formatador para este tipo"); }
    else bFmt.title = "Reindentar e organizar o código só na tela (o arquivo do projeto não muda)";

    const setStatus = (text, kind, ms) => {
      clearTimeout(statusTimer); stEl.textContent = text || ""; stEl.title = text || ""; stEl.className = "cd-status" + (kind ? " is-" + kind : "");
      if (text && ms) statusTimer = setTimeout(() => { stEl.textContent = ""; stEl.title = ""; stEl.className = "cd-status"; }, ms);
    };
    const info = () => { if (o.onInfo) o.onInfo({ lines: splitLines(shown).length, formatted }); };

    /* ── desenho do texto: poucas linhas = tudo na hora; muitas = texto cru já na tela (mesma altura) e linhas coloridas trecho a trecho ── */
    function draw(text) {
      cancelAnimationFrame(raf); job++;
      const my = job, lines = splitLines(text), nLines = lines.length;
      el.style.setProperty("--cd-d", String(Math.max(2, String(nLines).length)));
      pre.scrollTop = 0; pre.scrollLeft = 0;
      const source = lineSource(text, nLines <= MAX_LINES ? lang : null), box = document.createElement("span"); box.className = "cd-rows";
      if (nLines <= SYNC_MAX) {
        const src = source.take(nLines), frag = document.createDocumentFragment();
        for (let i = 0; i < nLines; i++) frag.appendChild(rowEl(i + 1, src[i] || []));
        box.appendChild(frag); pre.replaceChildren(box); return;
      }
      const chunks = [];
      for (let a = 0; a < nLines; a += CHUNK) {
        const ck = document.createElement("span"); ck.className = "cd-ck"; ck.style.setProperty("--n", String(Math.min(CHUNK, nLines - a))); ck.textContent = lines.slice(a, a + CHUNK).join("\n"); chunks.push(ck); box.appendChild(ck);
      }
      pre.replaceChildren(box);
      /* cada quadro constrói linhas por no máximo SLICE_MS (fora da página, num fragmento) e só insere o trecho quando ele fica completo */
      let k = 0, frag = null, built = 0;
      const step = () => {
        if (dead || my !== job) return;
        const t0 = performance.now();
        while (k < chunks.length && performance.now() - t0 < SLICE_MS) {
          const a = k * CHUNK, total = Math.min(CHUNK, nLines - a);
          if (!frag) { frag = document.createDocumentFragment(); built = 0; }
          const rows = source.take(Math.min(STEP_LINES, total - built));
          for (let i = 0; i < rows.length; i++) frag.appendChild(rowEl(a + built + i + 1, rows[i]));
          built += rows.length;
          if (built >= total) { chunks[k].classList.add("is-on"); chunks[k].replaceChildren(frag); frag = null; k++; }
        }
        if (k < chunks.length) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }

    /* ── Copiar (o que está na tela) ── */
    async function copyText(t) {
      try { if (g.navigator && navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(t); return true; } } catch (e) { /* cai no plano B */ }
      const prevFocus = document.activeElement, ta = document.createElement("textarea");
      ta.value = t; ta.setAttribute("readonly", ""); ta.setAttribute("aria-hidden", "true"); ta.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0;";
      document.body.appendChild(ta); ta.select(); let ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      ta.remove(); if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
      return ok;
    }
    bCopy.addEventListener("click", async () => {
      const ok = await copyText(shown); if (dead) return;
      clearTimeout(copyTimer);
      const bl = bCopy.querySelector(".cd-bl");
      if (ok) { bl.textContent = "Copiado"; bCopy.classList.add("is-done"); live.textContent = ""; live.textContent = "Copiado"; setStatus("", ""); copyTimer = setTimeout(() => { bl.textContent = "Copiar"; bCopy.classList.remove("is-done"); live.textContent = ""; }, 1500); }
      else setStatus("Não consegui copiar. Selecione o texto e use Ctrl+C.", "err", 4000);
    });

    /* ── Formatar ⇄ Original ── */
    const setFmtLabel = (t, busyNow) => { bFmt.querySelector(".cd-bl").textContent = t; bFmt.toggleAttribute("aria-busy", !!busyNow); bFmt.classList.toggle("is-busy", !!busyNow); };
    bFmt.addEventListener("click", async () => {
      if (busy) return;
      if (!canFormat) { const m = "Sem formatador para arquivos " + lang.label + "."; setStatus(m, "", 4000); live.textContent = ""; live.textContent = m; return; }
      if (!formatted && original.length > FORMAT_MAX) { const m = "Arquivo grande demais para formatar na tela (" + splitLines(original).length + " linhas)."; setStatus(m, "", 5000); live.textContent = ""; live.textContent = m; return; }
      if (formatted) { formatted = false; shown = original; bFmt.classList.remove("is-on"); setFmtLabel("Formatar código"); setStatus("", ""); draw(shown); info(); return; }
      busy = true; const my = ++ticket; setStatus("", "");
      setFmtLabel(g.prettier ? "Formatando…" : "Carregando…", true); bFmt.setAttribute("aria-disabled", "true");
      let out = null, err = null;
      try {
        await nextPaint(); if (dead || my !== ticket) return;
        out = await format(original, path, { onLoaded: async () => { if (!dead) { setFmtLabel("Formatando…", true); await nextPaint(); } } });
      } catch (e) { err = e; }
      busy = false; if (dead || my !== ticket) return;
      bFmt.removeAttribute("aria-disabled"); setFmtLabel("Formatar código");
      if (err) {
        const loc = err.loc && err.loc.start ? ` (linha ${err.loc.start.line}, coluna ${err.loc.start.column})` : "";
        /* o exemplo do projeto traz só as primeiras linhas e termina com "… (arquivo continua)": o código fica cortado no meio e o Prettier não consegue ler */
        const cut = /\(arquivo continua\)\s*$/.test(original);
        const msg = /Não consegui carregar/.test(err.message) ? err.message : cut ? "Não deu para formatar: este arquivo de exemplo está cortado no meio (só as primeiras linhas). Mostrando o original." : "Não deu para formatar: sintaxe inválida" + loc + ". Mostrando o original.";
        setStatus(msg, "err"); live.textContent = ""; live.textContent = msg; return;
      }
      out = normalize(out);
      if (out === original) { setStatus("Já está formatado.", "", 3000); live.textContent = ""; live.textContent = "Já está formatado."; return; }
      formatted = true; shown = out; bFmt.classList.add("is-on"); setFmtLabel("Ver original"); draw(shown); info();
    });

    /* Ctrl+A dentro do código seleciona só o código (e a calha de números não entra na cópia: é user-select:none e sem texto) */
    pre.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "a") {
        e.preventDefault(); const sel = g.getSelection(), rows = pre.querySelector(".cd-rows"); if (sel && rows) sel.selectAllChildren(rows);
      }
    });

    /* Código | Visualizar (markdown): a visualização é redesenhada do texto mostrado; Formatar só vale no modo Código */
    const vEl = el.querySelector(".cd-view");
    function setView(v, focus) {
      if (!canView) return;
      view = v; const pv = v === "preview";
      if (pv) vEl.innerHTML = o.render(shown);
      vEl.hidden = !pv; pre.hidden = pv; bFmt.hidden = pv;
      el.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === v)));
      if (focus) (pv ? vEl : pre).focus({ preventScroll: true });
    }
    if (o.onPage) el.querySelector("[data-page]").addEventListener("click", () => o.onPage());
    if (canView) el.querySelector(".cd-seg").addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (b && b.dataset.view !== view) setView(b.dataset.view); });
    draw(shown); info(); setView(view);
    return {
      el, getText: () => shown, isFormatted: () => formatted,
      destroy() { if (dead) return; dead = true; cancelAnimationFrame(raf); clearTimeout(statusTimer); clearTimeout(copyTimer); el.remove(); },
    };
  }

  g.ArmesCode = { mount, langOf, tokenize, format, canFormat: (path) => !!langOf(path).parser };
})(window);
