/* Armes · formatação inline estilo Notion (barra flutuante, atalhos, markdown ao digitar, fórmulas).
   API:
     NotionFormat.attach(neRoot, opts?) → { destroy() }
     NotionFormat.sanitize(html)        → HTML só com b, i, u, s, code, a[href], span[data-c], span[data-formula]
     NotionFormat.renderFormulas(root)  → renderiza todo span[data-formula] dentro de root (preview estático)
     NotionFormat.renderTeX(latex)      → elemento DOM da fórmula
   Eventos (em neRoot): `ne:input` (bubbles) a cada mudança de formatação; `ne:turninto` {type, blocks}.
   Modelo: cada .ne-t vira uma lista de "caracteres" com marcas, a marca é aplicada na lista e o DOM é
   regerado; a seleção é restaurada por deslocamentos de texto. Sem document.execCommand.
   Depende de shared/icons.js (ArmesIcons) para os ícones; sem ele a barra mostra só texto. */
(function (global) {
  "use strict";

  /* ───────────────────────── utilidades ───────────────────────── */
  const ZW = "\u200b";                       // ancora de cursor depois de marca/fórmula (removida no sanitize)
  const COLORS = [["gray", "Cinza"], ["brown", "Marrom"], ["orange", "Laranja"], ["yellow", "Amarelo"], ["green", "Verde"], ["blue", "Azul"], ["violet", "Violeta"], ["red", "Vermelho"]];
  const COLOR_OK = new Set(COLORS.map((c) => c[0]));
  const KEYS = ["a", "c", "g", "b", "i", "u", "s", "code"];   // ordem de aninhamento ao gerar HTML
  const BLOCK_TAGS = new Set(["p", "div", "li", "ul", "ol", "tr", "blockquote", "pre", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article", "table"]);
  const TYPES = [
    ["text", "Texto", "text"], ["h1", "Título 1", "H1"], ["h2", "Título 2", "H2"], ["h3", "Título 3", "H3"],
    ["bullet", "Lista com marcadores", "list"], ["number", "Lista numerada", "1."], ["todo", "Lista de tarefas", "check"],
    ["quote", "Citação", "\u201c"], ["code", "Código", "code"], ["callout", "Chamada", "info"]
  ];
  const ico = (n, s) => (global.ArmesIcons ? global.ArmesIcons.svg(n, { size: s || 18 }) : "");
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const escA = (s) => esc(s).replace(/"/g, "&quot;");
  const raf = global.requestAnimationFrame ? global.requestAnimationFrame.bind(global) : (f) => setTimeout(f, 16);

  function safeHref(h) {
    h = String(h || "").trim();
    if (!h) return "";
    if (/^(https?:|mailto:|tel:)/i.test(h) || /^[/#.]/.test(h)) return h;
    if (/^[a-z][a-z0-9+.-]*:/i.test(h)) return "";            // javascript:, data:, etc.
    return h;
  }
  function safeColor(v) {
    v = String(v || "");
    let m = /^(texto|fundo):([a-z]+)$/.exec(v);
    if (!m) { const l = /^(bg-)?([a-z]+)$/.exec(v); if (l) m = [v, l[1] ? "fundo" : "texto", l[2]]; }   // vocabulário do editor ("blue", "bg-blue"): vira o da barra em vez de perder a cor ao formatar
    return m && COLOR_OK.has(m[2]) ? m : null;
  }

  /* ───────────────────────── modelo: DOM ⇄ lista de caracteres ─────────────────────────
     char = { c: "x", m: marcas }  |  { f: "latex", m: marcas }  (fórmula é uma unidade atômica) */
  function toChars(root, trimTail) {
    const out = [];
    (function walk(n, m) {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { for (const ch of c.data) out.push({ c: ch, m }); continue; }
        if (c.nodeType !== 1) continue;
        const t = c.tagName.toLowerCase();
        if (t === "script" || t === "style" || t === "template") continue;
        if (t === "br") { out.push({ c: "\n", m }); continue; }
        if (c.hasAttribute("data-formula")) { out.push({ f: c.getAttribute("data-formula") || "", m }); continue; }
        let nm = m;
        const set = (k, v) => { if (nm === m) nm = Object.assign({}, m); if (v === undefined) delete nm[k]; else nm[k] = v; };
        const st = c.getAttribute("style") || "";
        if (t === "b" || t === "strong") { if (!/font-weight\s*:\s*(normal|400)/i.test(st)) set("b", 1); }
        else if (t === "i" || t === "em") set("i", 1);
        else if (t === "u" || t === "ins") set("u", 1);
        else if (t === "s" || t === "strike" || t === "del") set("s", 1);
        else if (t === "code" || t === "kbd" || t === "samp" || t === "tt") set("code", 1);
        else if (t === "a") { const h = safeHref(c.getAttribute("href")); if (h) set("a", h); }
        else if (t === "span") {
          const col = safeColor(c.getAttribute("data-c"));
          if (col) set(col[1] === "texto" ? "c" : "g", col[2]);
          else if (c.hasAttribute("data-c")) { /* cor inválida: ignora */ }
        }
        if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(st)) set("b", 1);
        if (/font-style\s*:\s*italic/i.test(st)) set("i", 1);
        if (/text-decoration[^;]*underline/i.test(st)) set("u", 1);
        if (/text-decoration[^;]*line-through/i.test(st)) set("s", 1);
        const blk = BLOCK_TAGS.has(t);
        if (blk && out.length && out[out.length - 1].c !== "\n") out.push({ c: "\n", m: {} });
        walk(c, nm);
        if (blk && out.length && out[out.length - 1].c !== "\n") out.push({ c: "\n", m: {} });
      }
    })(root, {});
    if (trimTail) { while (out.length && out[out.length - 1].c === "\n") out.pop(); }
    else if (root.lastChild && root.lastChild.nodeName === "BR" && out.length && out[out.length - 1].c === "\n") out.pop();
    return out;
  }
  const sameM = (a, b) => { for (const k of KEYS) if (a[k] !== b[k]) return false; return true; };
  function serialize(chars, live) {
    let out = "", i = 0;
    const list = live ? chars : chars.filter((ch) => ch.c !== ZW);
    while (i < list.length) {
      let j = i + 1;
      while (j < list.length && sameM(list[j].m, list[i].m)) j++;
      const m = list[i].m;
      let open = "", close = "";
      if (m.a) { open += '<a href="' + escA(m.a) + '"' + (live ? ' rel="noopener"' : "") + ">"; close = "</a>" + close; }
      if (m.c) { open += '<span data-c="texto:' + m.c + '">'; close = "</span>" + close; }
      if (m.g) { open += '<span data-c="fundo:' + m.g + '">'; close = "</span>" + close; }
      for (const k of ["b", "i", "u", "s", "code"]) if (m[k]) { open += "<" + (k === "b" || k === "i" || k === "u" || k === "s" ? k : "code") + ">"; close = "</" + (k === "code" ? "code" : k) + ">" + close; }
      let txt = "";
      for (let x = i; x < j; x++) {
        const ch = list[x];
        if (ch.f !== undefined) txt += '<span data-formula="' + escA(ch.f) + '"' + (live ? ' contenteditable="false"' : "") + "></span>";
        else if (ch.c === "\n") txt += "<br>";
        else txt += esc(ch.c);
      }
      out += open + txt + close;
      i = j;
    }
    return out;
  }
  function sanitize(html) {
    const t = document.createElement("template");
    t.innerHTML = String(html == null ? "" : html);
    return serialize(toChars(t.content, true), false);
  }
  const plainOf = (chars) => chars.map((c) => (c.f !== undefined ? c.f : c.c === "\n" ? " " : c.c)).join("");

  /* unidades (para deslocamentos): cada caractere de texto = 1, <br> = 1, fórmula = 1 */
  function eachUnit(root, cb) {
    (function w(n) {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) cb({ t: c, len: c.data.length });
        else if (c.nodeType === 1) {
          if (c.nodeName === "BR" || c.hasAttribute("data-formula")) cb({ x: c, len: c.nodeName === "BR" ? 1 : 1 });
          else w(c);
        }
      }
    })(root);
  }
  const lengthOf = (el) => { let n = 0; eachUnit(el, (u) => { n += u.len; }); return n; };
  function offsetOf(el, node, off) {
    if (node !== el && !el.contains(node)) {
      if (node.contains(el)) {
        let c = el; while (c.parentNode !== node) c = c.parentNode;
        return off <= Array.prototype.indexOf.call(node.childNodes, c) ? 0 : lengthOf(el);
      }
      return el.compareDocumentPosition(node) & 4 ? lengthOf(el) : 0;
    }
    const f = (node.nodeType === 1 ? node : node.parentElement).closest("[data-formula]");
    if (f && el.contains(f)) { const r0 = document.createRange(); r0.setStartBefore(f); node = f.parentNode; off = Array.prototype.indexOf.call(node.childNodes, f); }
    const r = document.createRange();
    r.selectNodeContents(el);
    r.setEnd(node, off);
    let n = 0;
    const d = document.createElement("div");
    d.appendChild(r.cloneContents());
    eachUnit(d, (u) => { n += u.len; });
    return n;
  }
  function posOf(el, off, preferNext) {
    let rem = off, res = null;
    eachUnit(el, (u) => {
      if (res) return;
      if (u.t) {
        if (rem < u.len || (rem === u.len && !preferNext)) res = [u.t, rem];
        else rem -= u.len;
      } else {
        if (rem === 0) res = [u.x.parentNode, Array.prototype.indexOf.call(u.x.parentNode.childNodes, u.x)];
        else rem -= 1;
      }
    });
    return res || [el, el.childNodes.length];
  }
  function unitEl(el, off) {
    let cum = 0, res = null;
    eachUnit(el, (u) => { if (!res && u.x && cum === off) res = u.x; cum += u.len; });
    return res;
  }

  /* ───────────────────────── mini-renderizador TeX ───────────────────────── */
  const GREEK = { alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", varpi: "ϖ", rho: "ρ", sigma: "σ", tau: "τ", upsilon: "υ", phi: "ϕ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω" };
  const REL = { pm: "±", mp: "∓", times: "×", div: "÷", cdot: "·", ast: "∗", leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠", approx: "≈", equiv: "≡", sim: "∼", simeq: "≃", propto: "∝", ll: "≪", gg: "≫", in: "∈", notin: "∉", ni: "∋", subset: "⊂", supset: "⊃", subseteq: "⊆", supseteq: "⊇", cup: "∪", cap: "∩", to: "→", rightarrow: "→", leftarrow: "←", leftrightarrow: "↔", Rightarrow: "⇒", Leftarrow: "⇐", Leftrightarrow: "⇔", mapsto: "↦", implies: "⇒", iff: "⇔", perp: "⊥", parallel: "∥", oplus: "⊕", otimes: "⊗", land: "∧", lor: "∨", wedge: "∧", vee: "∨" };
  const ORD = { infty: "∞", partial: "∂", nabla: "∇", forall: "∀", exists: "∃", neg: "¬", emptyset: "∅", angle: "∠", degree: "°", prime: "′", dots: "…", ldots: "…", cdots: "⋯", vdots: "⋮", ddots: "⋱", hbar: "ℏ", ell: "ℓ", Re: "ℜ", Im: "ℑ", aleph: "ℵ", triangle: "△", star: "★", square: "□", checkmark: "✓" };
  const BIGOP = { sum: "∑", prod: "∏", coprod: "∐", int: "∫", iint: "∬", iiint: "∭", oint: "∮", bigcup: "⋃", bigcap: "⋂" };
  const SIDE_LIM = new Set(["int", "iint", "iiint", "oint"]);
  const FUNCS = new Set(["sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "log", "ln", "lg", "exp", "lim", "limsup", "liminf", "min", "max", "sup", "inf", "det", "dim", "gcd", "ker", "deg", "arg", "mod"]);
  const SPACE = { ",": ".17em", ":": ".22em", ";": ".28em", " ": ".28em", quad: "1em", qquad: "2em", "!": "-.17em" };

  const h = (cls, kids, tag) => {
    const e = document.createElement(tag || "span");
    if (cls) e.className = cls;
    for (const k of [].concat(kids || [])) if (k != null) e.appendChild(typeof k === "string" ? document.createTextNode(k) : k);
    return e;
  };

  function parseTeX(src) {
    let i = 0;
    const peek = () => src[i];
    const skipWs = () => { while (i < src.length && /\s/.test(src[i])) i++; };

    function seq(inGroup) {
      const out = [];
      while (i < src.length) {
        if (inGroup && src[i] === "}") break;
        const a = atom();
        if (a) out.push(withScripts(a));
      }
      return out;
    }
    function groupArg() {            // {…} ou um único átomo
      skipWs();
      if (src[i] === "{") { i++; const k = seq(true); if (src[i] === "}") i++; return h("nf-g", k); }
      if (i >= src.length) return h("nf-g");
      return atom() || h("nf-g");
    }
    function rawGroup() {            // texto cru de {…}
      skipWs();
      if (src[i] !== "{") { return src[i++] || ""; }
      let d = 0, s = "";
      while (i < src.length) {
        const c = src[i++];
        if (c === "{") { if (d++ === 0) continue; }
        else if (c === "}") { if (--d === 0) break; }
        s += c;
      }
      return s;
    }
    function withScripts(base) {
      let sup = null, sub = null;
      for (;;) {
        skipWs();
        const c = src[i];
        if (c === "^" && !sup) { i++; sup = groupArg(); }
        else if (c === "_" && !sub) { i++; sub = groupArg(); }
        else break;
      }
      if (!sup && !sub) return base;
      if (base && base.dataset && base.dataset.lim) {
        return h("nf-lim", [sup ? h("nf-lim-t", [sup]) : null, base, sub ? h("nf-lim-b", [sub]) : null]);
      }
      const scr = (sup && sub) ? h("nf-scr", [h("nf-sup", [sup]), h("nf-sub", [sub])]) : h(sup ? "nf-sup" : "nf-sub", [sup || sub]);
      return h("nf-sc", [base || h("nf-g"), scr]);
    }
    function atom() {
      skipWs();
      if (i >= src.length) return null;
      const c = src[i];
      if (c === "{") { i++; const k = seq(true); if (src[i] === "}") i++; return h("nf-g", k); }
      if (c === "}") { i++; return null; }
      if (c === "^" || c === "_") return h("nf-g");
      if (c === "\\") return command();
      i++;
      if (/[0-9]/.test(c)) { let s = c; while (i < src.length && (/[0-9]/.test(src[i]) || (src[i] === "." && /[0-9]/.test(src[i + 1] || "")))) s += src[i++]; return h("nf-n", s); }
      if (/\p{L}/u.test(c)) return h("nf-v", c);
      if ("+-=<>".includes(c)) return h("nf-bin", c === "-" ? "−" : c);
      if (c === ",") return h("nf-pn", ",");
      if ("()[]|!/".includes(c)) return h("nf-o", c);
      if (c === "'") return h("nf-o", "′");
      if (c === "*") return h("nf-bin", "∗");
      return h("nf-o", c);
    }
    function command() {
      i++;                                          // '\'
      let name = "";
      const m = /^[a-zA-Z]+/.exec(src.slice(i));
      if (m) { name = m[0]; i += name.length; } else { name = src[i] || ""; i++; }
      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        const n = groupArg(), d = groupArg();
        return h("nf-frac", [h("nf-num", [n]), h("nf-den", [d])]);
      }
      if (name === "sqrt") {
        skipWs();
        let idx = null;
        if (src[i] === "[") { const e = src.indexOf("]", i); if (e > 0) { idx = h("nf-idx", [parseTeXInner(src.slice(i + 1, e))]); i = e + 1; } }
        const a = groupArg();
        return h("nf-sqrt", [idx, h("nf-rad", "√"), h("nf-rc", [a])]);
      }
      if (name === "text" || name === "mathrm" || name === "operatorname" || name === "mbox" || name === "textrm") return h("nf-t", rawGroup());
      if (name === "mathbf" || name === "boldsymbol" || name === "bf" || name === "textbf") return h("nf-bf", [groupArg()]);
      if (name === "mathit" || name === "textit") return h("nf-it", [groupArg()]);
      if (name === "overline" || name === "bar") return h("nf-over", [groupArg()]);
      if (name === "vec") return acc("→");
      if (name === "hat") return acc("^");
      if (name === "tilde") return acc("~");
      if (name === "dot") return acc("·");
      if (name === "left" || name === "right") { const d = src[i++] || ""; return d === "." ? null : h("nf-o nf-big", d === "\\" ? (src[i++] || "") : d); }
      if (name === "\\") return h("nf-sp", "\u00a0");
      if (name in SPACE) { const e = h("nf-sp"); e.style.width = SPACE[name]; return e; }
      if (name in GREEK) return h("nf-v", GREEK[name]);
      if (name in BIGOP) { const e = h("nf-bigop" + (SIDE_LIM.has(name) ? " nf-int" : ""), BIGOP[name]); if (!SIDE_LIM.has(name)) e.dataset.lim = "1"; return e; }
      if (name in REL) return h("nf-bin", REL[name]);
      if (name in ORD) return h("nf-o", ORD[name]);
      if (FUNCS.has(name)) { const e = h("nf-fn", name); if (name === "lim" || name === "min" || name === "max" || name === "sup" || name === "inf") e.dataset.lim = "1"; return e; }
      if ("{}%$&#_".includes(name) && name) return h("nf-o", name);
      if (name === "") return null;
      return h("nf-err", "\\" + name);
    }
    function acc(ch) { const e = h("nf-acc", [groupArg()]); e.setAttribute("data-a", ch); return e; }
    function parseTeXInner(s) { const sv = [src, i]; src = s; i = 0; const k = seq(false); src = sv[0]; i = sv[1]; return h("nf-g", k); }
    return h("nf-f-in", seq(false));
  }

  function renderTeX(latex) {
    const root = h("nf-f");
    root.setAttribute("data-formula", latex);
    fillFormula(root, latex);
    return root;
  }
  function fillFormula(el, latex) {
    el.textContent = "";
    el.setAttribute("role", "math");
    el.setAttribute("aria-label", "Fórmula: " + latex);
    if (!String(latex).trim()) { el.classList.add("is-empty"); return; }
    el.classList.remove("is-empty");
    try { el.appendChild(parseTeX(String(latex))); } catch (e) { el.appendChild(h("nf-err", String(latex))); }
  }
  function renderFormulas(root) {
    (root || document).querySelectorAll("[data-formula]").forEach((el) => {
      el.classList.add("nf-f");
      if (!el.closest(".ne-t") && !el.closest(".ne")) { /* preview estático */ }
      el.setAttribute("contenteditable", "false");
      fillFormula(el, el.getAttribute("data-formula") || "");
    });
  }

  /* ───────────────────────── anexar ao editor ───────────────────────── */
  function attach(neRoot, opts) {
    opts = opts || {};
    const doc = document;
    const st = { sel: null, down: false, pop: null, fp: null, raf: 0 };

    /* ── DOM da barra ── */
    const bar = doc.createElement("div");
    bar.className = "nf-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Formatação de texto");
    const B = (a, inner, label, extra) => '<button type="button" class="nf-b' + (extra || "") + '" data-a="' + a + '" aria-label="' + label + '" title="' + label + '" tabindex="-1">' + inner + "</button>";
    bar.innerHTML =
      '<span class="nf-mw"><button type="button" class="nf-b nf-b--turn" data-a="turn" aria-haspopup="menu" aria-expanded="false" aria-label="Transformar em" title="Transformar em" tabindex="-1"><span class="nf-lbl">Texto</span>' + ico("chevron-down", 16) + '</button><div class="nf-pop nf-menu" data-p="turn" role="menu" aria-label="Transformar em"></div></span>' +
      '<i class="nf-sep"></i>' +
      B("b", '<b class="nf-g1">B</b>', "Negrito (Ctrl+B)") + B("i", '<i class="nf-g1">I</i>', "Itálico (Ctrl+I)") + B("u", '<u class="nf-g1">U</u>', "Sublinhado (Ctrl+U)") + B("s", '<s class="nf-g1">S</s>', "Tachado (Ctrl+Shift+S)") +
      B("code", ico("code", 18), "Código inline (Ctrl+E)") + B("f", '<span class="nf-g1 nf-g1--f">∑</span>', "Fórmula (Ctrl+Shift+E)") +
      '<span class="nf-mw">' + B("link", ico("link", 18), "Link (Ctrl+K)") + '<div class="nf-pop nf-linkpop" data-p="link" role="dialog" aria-label="Link"><input class="nf-in" type="url" inputmode="url" spellcheck="false" autocomplete="off" placeholder="Cole ou digite um link" aria-label="Endereço do link"><button type="button" class="nf-go" data-a="link-ok" aria-label="Aplicar link" title="Aplicar link">' + ico("check", 18) + '</button><button type="button" class="nf-go nf-go--sec" data-a="link-del" aria-label="Remover link" title="Remover link">' + ico("close", 16) + "</button></div></span>" +
      '<span class="nf-mw">' + B("color", ico("color", 18), "Cor") + '<div class="nf-pop nf-colorpop" data-p="color" role="dialog" aria-label="Cor"></div></span>' +
      '<i class="nf-sep"></i>' + B("clear", ico("eraser", 18), "Limpar formatação (Ctrl+\\)");
    doc.body.appendChild(bar);

    /* ── seleção ── */
    function readSel() {
      const s = global.getSelection();
      if (!s || !s.rangeCount) return null;
      const r = s.getRangeAt(0);
      if (!neRoot.contains(r.commonAncestorContainer)) return null;
      const ce = (n) => (n.nodeType === 1 ? n : n.parentElement);
      const sEl = ce(r.startContainer).closest(".ne-t"), eEl = ce(r.endContainer).closest(".ne-t");
      if (!sEl && !eEl) {
        if (!r.collapsed && ce(r.commonAncestorContainer).querySelector && !ce(r.commonAncestorContainer).querySelector(".ne-t")) return null;
      }
      const items = [];
      if (r.collapsed && !sEl) return null;
      for (const el of (r.collapsed ? [sEl] : neRoot.querySelectorAll(".ne-t"))) {   // cursor simples: só o bloco dele (documentos longos)
        if (!el.isContentEditable || !r.intersectsNode(el)) continue;
        const from = offsetOf(el, r.startContainer, r.startOffset), to = offsetOf(el, r.endContainer, r.endOffset);
        if (r.collapsed ? (el === sEl) : to > from) items.push({ el, from, to });
      }
      if (!items.length) return null;
      return { items, collapsed: r.collapsed, range: r };
    }
    function saveSel() { const s = readSel(); if (s) st.sel = s.items.map((x) => ({ el: x.el, from: x.from, to: x.to })); return s; }
    function setSel(items, preferNext) {
      if (!items || !items.length) return;
      const a = items[0], b = items[items.length - 1];
      const r = doc.createRange(), p1 = posOf(a.el, a.from, preferNext && a.from === b.to), p2 = a === b && a.from === a.to ? p1 : posOf(b.el, b.to);
      r.setStart(p1[0], p1[1]); r.setEnd(p2[0], p2[1]);
      const s = global.getSelection(); s.removeAllRanges(); s.addRange(r);
    }
    function focusBlock() {
      const a = st.sel && st.sel[0];
      if (a && doc.activeElement !== a.el && !(doc.activeElement && doc.activeElement.closest && doc.activeElement.closest(".ne-t"))) a.el.focus({ preventScroll: true });
    }
    const emit = (el) => neRoot.dispatchEvent(new CustomEvent("ne:input", { bubbles: true, detail: { source: "format", el: el || null } }));

    /* ── edição pelo modelo ── */
    function setChars(el, chars) {
      const last = chars[chars.length - 1];
      if (last && last.f !== undefined) chars.push({ c: ZW, m: {} });
      el.innerHTML = serialize(chars, true);
      renderFormulas(el);
    }
    function wordAt(el, off) {
      const chars = toChars(el), isW = (c) => typeof c === "string" && /[\p{L}\p{N}_]/u.test(c);
      let s = off, e = off;
      while (s > 0 && isW(chars[s - 1].c)) s--;
      while (e < chars.length && isW(chars[e].c)) e++;
      return e > s ? { from: s, to: e } : null;
    }
    /* fn(chars, from, to, item, index) → variação de comprimento no último bloco */
    function mutate(fn, opt) {
      opt = opt || {};
      const sel = readSel() || (st.sel && { items: st.sel.map((x) => Object.assign({}, x)), collapsed: false });
      if (!sel) return false;
      let items = sel.items.map((x) => Object.assign({}, x));
      const keep = sel.collapsed ? { from: items[0].from, to: items[0].to } : null;
      if (sel.collapsed) {
        if (opt.block) { items[0].from = 0; items[0].to = lengthOf(items[0].el); }
        else { const w = wordAt(items[0].el, items[0].from); if (!w) return false; items[0].from = w.from; items[0].to = w.to; }
      }
      let dEnd = 0;
      items.forEach((it, idx) => {
        const chars = toChars(it.el);
        const d = fn(chars, it.from, it.to, it, idx) || 0;
        setChars(it.el, chars);
        if (idx === items.length - 1) dEnd = d;
      });
      const out = keep ? [{ el: items[0].el, from: keep.from, to: keep.to }] : items.map((it, idx) => ({ el: it.el, from: it.from, to: it.to + (idx === items.length - 1 ? dEnd : 0) }));
      st.sel = out;
      if (!opt.noSel) setSel(out);
      items.forEach((it) => emit(it.el));
      return true;
    }
    function charsIn(items) {
      const out = [];
      for (const it of items) { const ch = toChars(it.el); for (let k = it.from; k < it.to; k++) if (ch[k] && ch[k].c !== ZW && ch[k].c !== "\n") out.push(ch[k]); }
      return out;
    }
    function stateOf(items) {
      const ch = charsIn(items), s = {};
      if (!ch.length) return s;
      for (const k of ["b", "i", "u", "s", "code"]) s[k] = ch.every((c) => c.m[k]);
      for (const k of ["a", "c", "g"]) { const v = ch[0].m[k]; s[k] = v && ch.every((c) => c.m[k] === v) ? v : (ch.some((c) => c.m[k]) ? "*" : null); }
      s.f = ch.every((c) => c.f !== undefined);
      return s;
    }
    function setMark(k, val) {
      return mutate((chars, from, to) => {
        for (let x = from; x < to; x++) {
          const ch = chars[x]; if (ch.c === ZW || ch.c === "\n") continue;
          const m = Object.assign({}, ch.m);
          if (val === null || val === undefined) delete m[k]; else m[k] = val;
          ch.m = m;
        }
      });
    }
    function toggle(k) {
      const sel = readSel(); if (!sel) return;
      let items = sel.items;
      if (sel.collapsed) { const w = wordAt(items[0].el, items[0].from); if (!w) return; items = [{ el: items[0].el, from: w.from, to: w.to }]; }
      const on = !!stateOf(items)[k];
      setMark(k, on ? null : 1);
      afterChange();
    }
    function clearFormat() {
      const sel = readSel(); if (!sel) return;
      mutate((chars, from, to) => { for (let x = from; x < to; x++) chars[x].m = {}; }, { block: sel.collapsed });
      afterChange();
    }
    function linkValue() {
      const s = st.sel && stateOf(st.sel.map((x) => x));
      return s && s.a && s.a !== "*" ? s.a : "";
    }
    function applyLink(url) {
      let u = String(url || "").trim();
      if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^[/#.]/.test(u)) u = (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u) ? "mailto:" : "https://") + u;
      u = safeHref(u);
      closePop(true); focusBlock(); setSel(st.sel);
      setMark("a", u || null); afterChange();
    }
    function applyColor(kind, name) {
      closePop(true); focusBlock(); setSel(st.sel);
      setMark(kind, name || null); afterChange();
    }
    function formulaAction() {
      const sel = readSel(); if (!sel) return;
      const it = sel.items[0];
      if (!sel.collapsed && sel.items.length === 1 && it.to - it.from === 1) {
        const ch = toChars(it.el)[it.from];
        if (ch && ch.f !== undefined) { const fe = unitEl(it.el, it.from); if (fe) return openFormula(fe, false); }
      }
      const from = it.from, to = sel.items.length > 1 ? lengthOf(it.el) : it.to;
      const chars = toChars(it.el);
      const latex = plainOf(chars.slice(from, to)).replace(/​/g, "");
      chars.splice(from, to - from, { f: latex, m: {} });
      setChars(it.el, chars);
      st.sel = [{ el: it.el, from, to: from + 1 }];
      setSel(st.sel);
      emit(it.el);
      const fe = unitEl(it.el, from);
      if (fe) openFormula(fe, !latex);
    }

    /* ── barra: estado, posição, popups ── */
    function typeOf() {
      const b = st.sel && st.sel[0] && st.sel[0].el.closest(".ne-block");
      const t = b && (b.getAttribute("data-type") || b.dataset.type);
      const f = TYPES.find((x) => x[0] === t);
      return f || TYPES[0];
    }
    function paint() {
      if (!st.sel) return;
      const s = stateOf(st.sel);
      bar.querySelectorAll("[data-a]").forEach((b) => {
        const a = b.dataset.a;
        if (["b", "i", "u", "s", "code", "f"].includes(a)) b.setAttribute("aria-pressed", s[a] ? "true" : "false");
        else if (a === "link") b.setAttribute("aria-pressed", s.a ? "true" : "false");
        else if (a === "color") b.setAttribute("aria-pressed", s.c || s.g ? "true" : "false");
      });
      const t = typeOf();
      bar.querySelector(".nf-lbl").textContent = t[1];
      const sw = bar.querySelector('[data-a="color"] svg');
      if (sw) sw.style.setProperty("--c", s.c && s.c !== "*" ? "var(--nf-t-" + s.c + ")" : "currentColor");
    }
    function position(anchorRect) {
      const vw = global.innerWidth, vh = global.innerHeight;
      let r = anchorRect;
      if (!r) {
        const s = global.getSelection();
        if (!s.rangeCount) return;
        const rg = s.getRangeAt(0); r = rg.getBoundingClientRect();
        if (!r.width && !r.height) { const l = rg.getClientRects(); if (l.length) r = l[l.length - 1]; }
      }
      const w = bar.offsetWidth, hh = bar.offsetHeight;
      let x = r.left + r.width / 2 - w / 2, y = r.top - hh - 10, below = false;
      if (y < 8) { y = r.bottom + 10; below = true; }
      x = Math.max(8, Math.min(x, vw - w - 8));
      y = Math.max(8, Math.min(y, vh - hh - 8));
      bar.style.left = x + "px"; bar.style.top = y + "px";
      bar.classList.toggle("is-below", below);
    }
    function showBar() {
      paint();
      bar.classList.add("is-on");
      position();
    }
    function hideBar() {
      closePop(true);
      bar.classList.remove("is-on");
    }
    function afterChange() {
      saveSel();
      if (bar.classList.contains("is-on") || st.sel) { paint(); if (bar.classList.contains("is-on")) position(); }
    }
    function update() {
      st.raf = 0;
      if (st.down) return;
      const a = doc.activeElement;
      if (a && (bar.contains(a) || (st.fp && st.fp.box.contains(a)))) return;
      const s = readSel();
      if (!s || s.collapsed) { hideBar(); return; }
      st.sel = s.items.map((x) => ({ el: x.el, from: x.from, to: x.to }));
      showBar();
    }
    const schedule = () => { if (!st.raf) st.raf = raf(update); };

    function clampPop(pop) {
      pop.style.translate = ""; pop.classList.remove("is-up");
      const r = pop.getBoundingClientRect(), vw = global.innerWidth, vh = global.innerHeight;
      if (r.right > vw - 8) pop.style.translate = (vw - 8 - r.right) + "px 0";
      else if (r.left < 8) pop.style.translate = (8 - r.left) + "px 0";
      if (r.bottom > vh - 8 && bar.getBoundingClientRect().top > r.height + 20) pop.classList.add("is-up");
    }
    function openPop(name) {
      if (st.pop === name) { closePop(true); return; }
      closePop(false);
      const pop = bar.querySelector('[data-p="' + name + '"]');
      if (!pop) return;
      if (name === "turn") buildTurn(pop);
      if (name === "color") buildColor(pop);
      if (name === "link") { const inp = pop.querySelector("input"); inp.value = linkValue(); }
      pop.classList.add("is-on");
      st.pop = name;
      const trig = pop.parentNode.querySelector(".nf-b");
      if (trig) trig.setAttribute("aria-expanded", "true");
      clampPop(pop);
      const f = name === "link" ? pop.querySelector("input") : pop.querySelector("button");
      if (f) { f.focus({ preventScroll: true }); if (name === "link") f.select(); }
    }
    function closePop(refocus) {
      if (!st.pop) return;
      const pop = bar.querySelector('[data-p="' + st.pop + '"]');
      if (pop) pop.classList.remove("is-on");
      bar.querySelectorAll("[aria-expanded]").forEach((b) => b.setAttribute("aria-expanded", "false"));
      st.pop = null;
      if (refocus && st.sel && bar.contains(doc.activeElement)) { focusBlock(); setSel(st.sel); }
    }
    function buildTurn(pop) {
      const cur = typeOf()[0];
      pop.innerHTML = TYPES.map((t) => '<button type="button" role="menuitem" class="nf-mi" data-t="' + t[0] + '"><span class="nf-mi__i">' + (/^[a-z-]+$/.test(t[2]) && t[2].length > 2 && t[2] !== "H1" ? ico(t[2], 18) : '<b class="nf-g1">' + esc(t[2]) + "</b>") + '</span><span class="nf-mi__l">' + t[1] + "</span>" + (t[0] === cur ? '<span class="nf-mi__c">' + ico("check", 16) + "</span>" : "") + "</button>").join("");
    }
    function buildColor(pop) {
      const s = st.sel ? stateOf(st.sel) : {};
      const tile = (kind, name, label) => '<button type="button" class="nf-sw" data-k="' + kind + '" data-n="' + name + '" aria-label="' + label + '" title="' + label + '" aria-pressed="' + ((s[kind] || "") === name ? "true" : "false") + '"><span class="nf-sw__a" ' + (name ? 'data-c="' + (kind === "c" ? "texto" : "fundo") + ":" + name + '"' : "") + ">A</span></button>";
      pop.innerHTML = '<div class="nf-hd">Cor do texto</div><div class="nf-swg">' + tile("c", "", "Texto padrão") + COLORS.map((c) => tile("c", c[0], "Texto " + c[1].toLowerCase())).join("") + '</div><div class="nf-hd">Cor de fundo</div><div class="nf-swg">' + tile("g", "", "Fundo padrão") + COLORS.map((c) => tile("g", c[0], "Fundo " + c[1].toLowerCase())).join("") + "</div>";
    }

    /* ── editor inline de fórmula ── */
    function openFormula(fe, isNew) {
      closeFormula(true);
      closePop(false);
      const box = doc.createElement("div");
      box.className = "nf-pop nf-fpop is-on";
      box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Editar fórmula");
      box.innerHTML = '<label class="nf-fl">LaTeX<textarea class="nf-in nf-in--mono" rows="2" spellcheck="false" autocomplete="off" aria-label="Código LaTeX da fórmula" placeholder="\\frac{a}{b} + \\sqrt{x}"></textarea></label><div class="nf-pv" aria-live="polite" aria-label="Pré-visualização"></div><div class="nf-fr"><span class="nf-hint">Enter aplica · Esc cancela</span><button type="button" class="nf-go nf-go--sec" data-f="cancel" aria-label="Cancelar" title="Cancelar">' + ico("close", 16) + '</button><button type="button" class="nf-go" data-f="ok" aria-label="Aplicar fórmula" title="Aplicar">' + ico("check", 18) + "</button></div>";
      doc.body.appendChild(box);
      const ta = box.querySelector("textarea"), pv = box.querySelector(".nf-pv");
      const orig = fe.getAttribute("data-formula") || "";
      ta.value = orig;
      const draw = () => { const v = ta.value; pv.textContent = ""; if (v.trim()) { pv.appendChild(renderTeX(v)); } else { pv.textContent = "A pré-visualização aparece aqui"; pv.classList.add("is-empty"); return; } pv.classList.remove("is-empty"); };
      draw();
      ta.addEventListener("input", () => { draw(); placeF(); });
      const f = st.fp = { box, fe, ta, orig, isNew, block: fe.closest(".ne-t") };
      f.off = lengthBefore(fe);
      function placeF() {
        const r = fe.getBoundingClientRect(), bw = box.offsetWidth, bh = box.offsetHeight, vw = global.innerWidth, vh = global.innerHeight;
        let x = Math.max(8, Math.min(r.left, vw - bw - 8)), y = r.bottom + 10;
        if (y + bh > vh - 8 && r.top - bh - 10 > 8) y = r.top - bh - 10;
        box.style.left = x + "px"; box.style.top = y + "px";
      }
      f.place = placeF; placeF();
      hideBarOnly();
      ta.focus({ preventScroll: true }); ta.select();
    }
    function lengthBefore(node) {
      const el = node.closest(".ne-t"); if (!el) return 0;
      let n = 0, done = false;
      eachUnit(el, (u) => { if (done) return; if (u.x === node) { done = true; return; } n += u.len; });
      return n;
    }
    function hideBarOnly() { bar.classList.remove("is-on"); }
    function closeFormula(apply, cancel) {
      const f = st.fp; if (!f) return;
      st.fp = null;
      let el = f.fe;
      if (!el.isConnected && f.block && f.block.isConnected) el = unitEl(f.block, f.off) || el;
      const val = f.ta.value;
      f.box.remove();
      if (el.isConnected) {
        if (cancel || (!apply && false)) {
          if (f.isNew && !f.orig) { removeFormula(el, f); return; }
        } else {
          if (!val.trim()) { removeFormula(el, f); return; }
          if (val !== f.orig) { el.setAttribute("data-formula", val); fillFormula(el, val); emit(f.block); }
        }
        if (f.block) { f.block.focus({ preventScroll: true }); const p = posOf(f.block, f.off + 1, true); const r = doc.createRange(); r.setStart(p[0], p[1]); r.collapse(true); const s = global.getSelection(); s.removeAllRanges(); s.addRange(r); }
      }
    }
    function removeFormula(el, f) {
      const blk = f.block;
      const chars = toChars(blk); chars.splice(f.off, 1);
      setChars(blk, chars);
      blk.focus({ preventScroll: true });
      const p = posOf(blk, f.off, true), r = doc.createRange(); r.setStart(p[0], p[1]); r.collapse(true);
      const s = global.getSelection(); s.removeAllRanges(); s.addRange(r);
      emit(blk);
    }

    /* ── markdown inline ao digitar ── */
    const MD = [
      { re: /\*\*(?=\S)(.+?)(?<=\S)\*\*$/, d: 2, k: "b" },
      { re: /~~(?=\S)(.+?)(?<=\S)~~$/, d: 2, k: "s" },
      { re: /(?<!\*)\*(?=[^\s*])([^*]+?)(?<=[^\s*])\*$/, d: 1, k: "i" },
      { re: /(?<!`)`([^`]+)`$/, d: 1, k: "code" },
      { re: /(?<!\$)\$(?=[^\s$])([^$]+?)(?<=[^\s$])\$$/, d: 1, k: "f" }
    ];
    function tryMarkdown(e) {
      if (e.isComposing || !/^insertText$|^insertCompositionText$/.test(e.inputType || "insertText")) return;
      const el = e.target.closest && e.target.closest(".ne-t");
      if (!el || !neRoot.contains(el)) return;
      const s = global.getSelection();
      if (!s.rangeCount || !s.isCollapsed) return;
      const r = s.getRangeAt(0), node = r.startContainer;
      if (node.nodeType !== 3 || !el.contains(node)) return;
      if (node.parentElement.closest("code")) return;
      const before = node.data.slice(0, r.startOffset);
      if (!/[*~`$]$/.test(before)) return;
      for (const p of MD) {
        const m = p.re.exec(before);
        if (!m) continue;
        const base = offsetOf(el, node, 0), s0 = base + m.index, e0 = base + before.length;
        const chars = toChars(el);
        const inner = chars.slice(s0 + p.d, e0 - p.d);
        if (!inner.length) return;
        let mid;
        if (p.k === "f") mid = [{ f: plainOf(inner), m: {} }];
        else mid = inner.map((c) => ({ c: c.c, f: c.f, m: Object.assign({}, c.m, { [p.k]: 1 }) }));
        if (p.k !== "f") mid.forEach((c) => { if (c.f === undefined) delete c.f; });
        const tail = [{ c: ZW, m: {} }];   // âncora fora da marca: o próximo caractere digitado sai sem formatação
        const out = chars.slice(0, s0).concat(mid, tail, chars.slice(e0));
        setChars(el, out);
        const caret = s0 + mid.length + 1;
        const pos = posOf(el, caret, false), rr = doc.createRange();
        rr.setStart(pos[0], pos[1]); rr.collapse(true); s.removeAllRanges(); s.addRange(rr);
        emit(el);
        return;
      }
    }

    /* ── colar: só as tags permitidas ── */
    function onPaste(e) {
      if (opts.paste === false || e.defaultPrevented || neRoot.getAttribute("data-paste") === "blocks") return;   // no NotionEditor quem cola é o editor (blocos); aqui seria colar duas vezes
      const el = e.target.closest && e.target.closest(".ne-t");
      if (!el || !neRoot.contains(el) || !e.clipboardData) return;
      const html = e.clipboardData.getData("text/html"), text = e.clipboardData.getData("text/plain");
      let chars;
      if (html) { const t = doc.createElement("template"); t.innerHTML = html; chars = toChars(t.content, true); }
      else if (text) chars = Array.from(text.replace(/\r\n?/g, "\n")).map((c) => ({ c, m: {} }));
      else return;
      e.preventDefault();
      const s = readSel(); if (!s) return;
      const it = s.items[0], last = s.items[s.items.length - 1];
      // com seleção em vários blocos, cola no primeiro e apaga o resto do intervalo no primeiro bloco
      const own = toChars(it.el), to = s.items.length > 1 ? own.length : it.to;
      const pasted = chars.map((c) => Object.assign({}, c, { m: Object.assign({}, c.m) }));
      const res = own.slice(0, it.from).concat(pasted, own.slice(to));
      setChars(it.el, res);
      const p = posOf(it.el, it.from + pasted.length, true), r = doc.createRange();
      r.setStart(p[0], p[1]); r.collapse(true);
      const g = global.getSelection(); g.removeAllRanges(); g.addRange(r);
      void last; emit(it.el);
    }

    /* ── eventos ── */
    function onKey(e) {
      if (e.key === "F10" && e.altKey && bar.classList.contains("is-on")) {
        e.preventDefault(); const b = bar.querySelector(".nf-b"); b.focus(); return;
      }
      if (e.key === "Escape" && !st.pop && !st.fp && bar.classList.contains("is-on") && e.target.closest && e.target.closest(".ne-t")) { hideBar(); return; }
      const t = e.target;
      if (!t.closest || !t.closest(".ne-t") || !neRoot.contains(t)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.altKey) return;
      const k = e.key.toLowerCase();
      let a = null;
      if (!e.shiftKey) a = ({ b: "b", i: "i", u: "u", e: "code", k: "link", "\\": "clear" })[k] || null;
      else a = ({ s: "s", e: "f" })[k] || null;
      if (!a) return;
      e.preventDefault(); e.stopPropagation();
      saveSel();
      run(a);
    }
    function run(a) {
      if (["b", "i", "u", "s", "code"].includes(a)) { toggle(a); return; }
      if (a === "clear") { clearFormat(); return; }
      if (a === "f") { formulaAction(); return; }
      if (a === "link") {
        const s = readSel(); if (!s) return;
        if (s.collapsed) { const w = wordAt(s.items[0].el, s.items[0].from); if (!w) return; st.sel = [{ el: s.items[0].el, from: w.from, to: w.to }]; setSel(st.sel); }
        else saveSel();
        showBar(); openPop("link"); return;
      }
      if (a === "color") { openPop("color"); return; }
      if (a === "turn") { openPop("turn"); return; }
    }
    function onBarClick(e) {
      const b = e.target.closest("[data-a],[data-t],[data-k]");
      if (!b || !bar.contains(b)) return;
      if (b.dataset.t) {
        const blocks = (st.sel || []).map((x) => x.el.closest(".ne-block")).filter(Boolean);
        closePop(false); hideBar();
        neRoot.dispatchEvent(new CustomEvent("ne:turninto", { bubbles: true, detail: { type: b.dataset.t, blocks } }));
        return;
      }
      if (b.dataset.k !== undefined && b.classList.contains("nf-sw")) { applyColor(b.dataset.k, b.dataset.n); return; }
      const a = b.dataset.a;
      if (a === "link-ok") { applyLink(bar.querySelector('[data-p="link"] input').value); return; }
      if (a === "link-del") { applyLink(""); return; }
      if (!st.sel || !st.sel.length || !readSel()) { if (st.sel) { focusBlock(); setSel(st.sel); } }
      if (["b", "i", "u", "s", "code", "clear", "f"].includes(a)) { saveSel(); run(a); }
      else run(a);
    }
    function onBarKey(e) {
      const inInput = e.target.tagName === "INPUT";
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (st.pop) closePop(true); else { focusBlock(); setSel(st.sel); } return; }
      if (inInput) { if (e.key === "Enter") { e.preventDefault(); applyLink(e.target.value); } return; }
      const pop = e.target.closest(".nf-pop");
      const list = Array.from((pop || bar).querySelectorAll(pop ? "button" : ".nf-b")).filter((b) => b.offsetParent !== null && (pop || !b.closest(".nf-pop")));
      const i = list.indexOf(e.target);
      const go = (n) => { e.preventDefault(); const t = list[(n + list.length) % list.length]; if (t) t.focus(); };
      if (pop && pop.classList.contains("nf-colorpop")) {
        if (e.key === "ArrowRight") go(i + 1); else if (e.key === "ArrowLeft") go(i - 1);
        else if (e.key === "ArrowDown") go(i + 9); else if (e.key === "ArrowUp") go(i - 9);
        return;
      }
      if (e.key === (pop ? "ArrowDown" : "ArrowRight")) go(i + 1);
      else if (e.key === (pop ? "ArrowUp" : "ArrowLeft")) go(i - 1);
      else if (e.key === "Home") go(0); else if (e.key === "End") go(list.length - 1);
      else if (!pop && e.key === "ArrowDown" && e.target.getAttribute("aria-haspopup")) { e.preventDefault(); e.target.click(); }
    }
    function onFpopKey(e) {
      if (!st.fp || !st.fp.box.contains(e.target)) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeFormula(false, true); }
      else if (e.key === "Enter" && !e.shiftKey && e.target.tagName === "TEXTAREA") { e.preventDefault(); closeFormula(true); }
    }
    function onFpopClick(e) {
      const b = e.target.closest("[data-f]"); if (!b) return;
      closeFormula(b.dataset.f === "ok", b.dataset.f === "cancel");
    }
    function onDocDown(e) {
      if (st.fp && !st.fp.box.contains(e.target) && !(e.target.closest && e.target.closest("[data-formula]") === st.fp.fe)) closeFormula(true);
      if (st.pop && !bar.contains(e.target)) closePop(false);
    }
    function onRootDown(e) {
      if (e.button !== undefined && e.button !== 0) return;
      st.down = true;
      if (bar.classList.contains("is-on") && !bar.contains(e.target)) hideBar();
    }
    function onUp() { if (st.down) { st.down = false; schedule(); } }
    function onClick(e) {
      const f = e.target.closest && e.target.closest("[data-formula]");
      if (f && neRoot.contains(f) && f.closest(".ne-t")) { e.preventDefault(); saveSel(); openFormula(f, false); return; }
      const a = e.target.closest && e.target.closest("a[href]");
      if (a && neRoot.contains(a) && (e.ctrlKey || e.metaKey)) { e.preventDefault(); global.open(a.href, "_blank", "noopener"); }
    }
    const onBarDown = (e) => { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.preventDefault(); };
    const onScroll = () => { if (bar.classList.contains("is-on")) position(); if (st.fp) st.fp.place(); };
    const onInput = (e) => tryMarkdown(e);

    bar.addEventListener("mousedown", onBarDown);
    bar.addEventListener("click", onBarClick);
    bar.addEventListener("keydown", onBarKey);
    neRoot.addEventListener("keydown", onKey, true);
    neRoot.addEventListener("input", onInput);
    neRoot.addEventListener("paste", onPaste, true);
    neRoot.addEventListener("mousedown", onRootDown);
    neRoot.addEventListener("click", onClick);
    doc.addEventListener("mouseup", onUp);
    doc.addEventListener("selectionchange", schedule);
    doc.addEventListener("pointerdown", onDocDown, true);
    doc.addEventListener("keydown", onFpopKey, true);
    doc.addEventListener("click", onFpopClick);
    global.addEventListener("scroll", onScroll, true);
    global.addEventListener("resize", onScroll);
    renderFormulas(neRoot);

    /* o editor avisa (`ne:destroy`) quando é destruído: quem montou o editor e esqueceu de chamar destroy() aqui não deixa barra nem ouvintes no documento */
    let gone = false;
    const api = {
      destroy() {
        if (gone) return; gone = true;
        neRoot.removeEventListener("ne:destroy", api.destroy);
        closeFormula(false, true);
        if (st.raf) { if (global.cancelAnimationFrame) global.cancelAnimationFrame(st.raf); st.raf = 0; }
        st.down = false; st.sel = null; st.pop = null;
        bar.removeEventListener("mousedown", onBarDown);
        bar.removeEventListener("click", onBarClick);
        bar.removeEventListener("keydown", onBarKey);
        neRoot.removeEventListener("keydown", onKey, true);
        neRoot.removeEventListener("input", onInput);
        neRoot.removeEventListener("paste", onPaste, true);
        neRoot.removeEventListener("mousedown", onRootDown);
        neRoot.removeEventListener("click", onClick);
        doc.removeEventListener("mouseup", onUp);
        doc.removeEventListener("selectionchange", schedule);
        doc.removeEventListener("pointerdown", onDocDown, true);
        doc.removeEventListener("keydown", onFpopKey, true);
        doc.removeEventListener("click", onFpopClick);
        global.removeEventListener("scroll", onScroll, true);
        global.removeEventListener("resize", onScroll);
        bar.remove();
      }
    };
    neRoot.addEventListener("ne:destroy", api.destroy);
    return api;
  }

  global.NotionFormat = { attach, sanitize, renderFormulas, renderTeX, _toChars: toChars };
})(window);
