/* Armes · ArmesEscrita: a caixa de escrever com formatação (chat e boas-vindas).
   O que vale é sempre o texto puro em markdown; a tela só o desenha: "- " e "1. " viram itens com recuo, **negrito** e `código` aparecem formatados.
   Teclas: Shift+Enter continua a lista (num item vazio, sai dela), Tab e Shift+Tab mudam o nível, Ctrl+B põe negrito, Ctrl+Z desfaz.
   O elemento devolvido se comporta como um <textarea>: value, selectionStart/End, setSelectionRange, placeholder, readOnly e o evento "input".
   API: ArmesEscrita.create({ id, rotulo, dica, max, attrs }) -> HTMLElement  ·  ArmesEscrita.html(texto) -> o mesmo desenho, para a mensagem enviada
        ArmesEscrita.puro: as contas sem tela (testadas em test/escrita.test.ts) */
(function (g) {
  "use strict";
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
  const RECUO = 4, GRANDE = 20000;   // texto colado muito grande fica sem desenho: digitar não pode travar

  /* ── contas: { v: texto, a, b: seleção } -> o mesmo, mudado ── */
  function item(l) {
    const m = /^( *)([-*+]|\d{1,9}[.)]) /.exec(l); if (!m) return null;
    const num = /\d/.test(m[2]);
    return { recuo: m[1].length, nivel: Math.min(6, Math.ceil(m[1].length / RECUO)), marca: m[2], num: num ? parseInt(m[2], 10) : null, fim: num ? m[2].slice(-1) : "", tam: m[0].length };
  }
  const linhaDe = (v, p) => { const ini = v.lastIndexOf("\n", p - 1) + 1, f = v.indexOf("\n", p), fim = f < 0 ? v.length : f; return { ini, fim, t: v.slice(ini, fim) }; };
  const troca = (s, a, b, t) => ({ v: s.v.slice(0, a) + t + s.v.slice(b), a: a + t.length, b: a + t.length });

  /* acerta os números do bloco de lista em volta do cursor; o primeiro número de cada nível é de quem escreveu */
  function renumera(s) {
    const ls = s.v.split("\n"), onde = (p) => { const n = s.v.slice(0, p).split("\n").length - 1; return [n, linhaDe(s.v, p).fim - p]; };
    const [la, ra] = onde(s.a), [lb, rb] = onde(s.b);
    let i = la; while (i > 0 && item(ls[i - 1])) i--;
    if (!item(ls[i])) i++;
    const conta = [];
    for (; i < ls.length; i++) {
      const it = item(ls[i]); if (!it) break;
      conta.length = it.nivel + 1;
      if (it.num === null) { conta[it.nivel] = undefined; continue; }
      const n = conta[it.nivel] === undefined ? it.num : conta[it.nivel] + 1; conta[it.nivel] = n;
      if (n !== it.num) ls[i] = " ".repeat(it.recuo) + n + it.fim + ls[i].slice(it.tam - 1);
    }
    const pos = (l, r) => ls.slice(0, l).reduce((x, t) => x + t.length + 1, 0) + Math.max(0, ls[l].length - r);
    return { v: ls.join("\n"), a: pos(la, ra), b: pos(lb, rb) };
  }
  function quebra(s) {
    const l = linhaDe(s.v, s.a), it = item(l.t);
    if (!it || s.a < l.ini + it.tam) return troca(s, s.a, s.b, "\n");
    if (s.a === s.b && l.t.length === it.tam) return recua(s, -1) || renumera(troca(s, l.ini, l.fim, ""));   // item vazio: sobe um nível ou sai da lista
    return renumera(troca(s, s.a, s.b, "\n" + " ".repeat(it.recuo) + (it.num === null ? it.marca : it.num + 1 + it.fim) + " "));
  }
  /* muda o nível de todos os itens da seleção; null = não há o que mudar (o Tab segue para o próximo controle) */
  function recua(s, d) {
    const ini = linhaDe(s.v, s.a).ini, fim = linhaDe(s.v, s.b).fim, ls = s.v.slice(ini, fim).split("\n");
    if (!ls.some(item) || (d < 0 && !ls.some((l) => { const it = item(l); return it && it.recuo; }))) return null;
    let da = 0, db = 0;
    const novo = ls.map((l, i) => {
      const it = item(l); if (!it) return l;
      const r = Math.max(0, Math.min(5, it.nivel + d)) * RECUO, x = r - it.recuo; if (!i) da = x; db += x;
      return " ".repeat(r) + (d > 0 && it.num !== null && r > it.recuo ? "1" + it.fim : it.marca) + l.slice(it.tam - 1);
    });
    const v = s.v.slice(0, ini) + novo.join("\n") + s.v.slice(fim), t = novo.join("\n").length - (fim - ini);
    return renumera({ v, a: Math.max(ini, s.a + (s.a === s.b ? t : da)), b: Math.max(ini, s.b + t) });
  }
  /* apagar sem seleção: no começo do item, tira a marca; no fim de uma linha, junta o item de baixo sem a marca dele */
  function apaga(s, a, b, paraFrente) {
    if (s.a !== s.b) return renumera(troca(s, s.a, s.b, ""));
    const l = linhaDe(s.v, s.a), it = item(l.t);
    if (!paraFrente && it && s.a <= l.ini + it.tam && s.a > l.ini) return recua(s, -1) || renumera(troca(s, l.ini, l.ini + it.tam, ""));
    if (paraFrente && s.a === l.fim && b > s.a) { const p = item(linhaDe(s.v, l.fim + 1).t); if (p) b = l.fim + 1 + p.tam; }
    if (a === b) return s;
    const quebrou = s.v.slice(a, b).includes("\n"), r = troca(s, a, b, ""); return quebrou ? renumera(r) : r;
  }
  function negrito(s) {
    const t = s.v.slice(s.a, s.b), dentro = s.v.slice(s.a - 2, s.a) === "**" && s.v.slice(s.b, s.b + 2) === "**";
    if (dentro) return { v: s.v.slice(0, s.a - 2) + t + s.v.slice(s.b + 2), a: s.a - 2, b: s.b - 2 };
    if (t.includes("\n")) return s;
    return { v: s.v.slice(0, s.a) + "**" + t + "**" + s.v.slice(s.b), a: s.a + 2, b: s.b + 2 };
  }

  /* ── desenho ── */
  function emLinha(t, pronto) {
    const m = (x) => (pronto ? "" : '<span class="es-s">' + x + "</span>");
    return t.split(/(`[^`]+`)/).map((p, i) => i % 2 ? '<code class="es-c">' + m("`") + esc(p.slice(1, -1)) + m("`") + "</code>"
      : esc(p).replace(/\*\*(?=\S)(.*?\S)\*\*/g, (_, x) => "<strong>" + m("**") + x + m("**") + "</strong>")).join("");
  }
  function linha(l, pronto) {
    const it = item(l), t = it ? l.slice(it.tam) : l;
    if (!it) return ["es-l", 0, emLinha(t, pronto) || "<br>"];
    return ["es-l es-li" + (it.num === null ? " es-li--p" : ""), it.nivel, (it.recuo ? '<span class="es-r">' + " ".repeat(it.recuo) + "</span>" : "") + '<span class="es-m">' + l.slice(it.recuo, it.tam) + "</span>" + (emLinha(t, pronto) || "<br>")];
  }
  const formatado = (t) => t.length < GRANDE && (t.split("\n").some(item) || /`[^`\n]+`|\*\*\S/.test(t));
  /* mensagem enviada: igual ao que se viu na caixa, sem os sinais de negrito e código */
  const html = (t) => { t = String(t == null ? "" : t); return formatado(t) ? t.split("\n").map((l) => { const [c, n, h] = linha(l, true); return '<div class="' + c + '" style="--n:' + n + '">' + h + "</div>"; }).join("") : esc(t); };

  function create(o) {
    o = o || {};
    const el = document.createElement("div");
    if (o.id) el.id = o.id;
    el.className = "es"; el.contentEditable = "true"; el.spellcheck = true; el.tabIndex = 0;
    el.setAttribute("role", "textbox"); el.setAttribute("aria-multiline", "true"); if (o.rotulo) el.setAttribute("aria-label", o.rotulo);
    Object.entries(o.attrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
    let s = { v: "", a: 0, b: 0 }, compondo = false, antes = [], depois = [], tipo = "", quando = 0;
    const limpa = (t) => String(t == null ? "" : t).replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").replace(/\t/g, "    ");
    const ativo = () => document.activeElement === el;

    function desenha() {
      const ls = s.v.split("\n"), cru = s.v.length >= GRANDE;
      ls.forEach((l, i) => {
        const [c, n, h] = cru ? ["es-l", 0, esc(l) || "<br>"] : linha(l), sig = c + n + h; let d = el.children[i];
        if (d && d._sig === sig) return;
        if (!d) { d = document.createElement("div"); el.appendChild(d); }
        d.className = c; d.style.setProperty("--n", n); d.innerHTML = h; d._sig = sig;
      });
      while (el.childNodes.length > ls.length) el.lastChild.remove();
      el.classList.toggle("is-vazio", !s.v);
    }
    /* posição no texto <-> ponto na tela */
    function ponto(p) {
      const l = linhaDe(s.v, p), n = s.v.slice(0, l.ini).split("\n").length - 1, d = el.children[n]; let c = p - l.ini;
      if (!d) return [el, 0];
      const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT), ts = []; while (w.nextNode()) ts.push(w.currentNode);
      for (let i = 0; i < ts.length; i++) {
        const t = ts[i], marca = t.parentNode.matches(".es-m, .es-r");
        if (c < t.length || (c === t.length && !marca)) return [t, c];
        c -= t.length;
      }
      return [d, Math.max(0, d.childNodes.length - (d.lastChild && d.lastChild.nodeName === "BR" ? 1 : 0))];
    }
    function pos(no, k) {
      if (no === el) { const ls = s.v.split("\n"); return k >= ls.length ? s.v.length : ls.slice(0, k).reduce((x, t) => x + t.length + 1, 0); }
      let d = no; while (d && d.parentNode !== el) d = d.parentNode; if (!d) return null;
      const n = [...el.children].indexOf(d), r = document.createRange(); r.setStart(d, 0); r.setEnd(no, k);
      return Math.min(s.v.length, s.v.split("\n").slice(0, n).reduce((x, t) => x + t.length + 1, 0) + r.toString().length);
    }
    function le() {
      if (!ativo() || compondo) return;
      const q = getSelection(); if (!q.rangeCount || !el.contains(q.anchorNode)) return;
      const r = q.getRangeAt(0), a = pos(r.startContainer, r.startOffset), b = pos(r.endContainer, r.endOffset);
      if (a === null || b === null) return;
      s.a = Math.min(a, b); s.b = Math.max(a, b);
      /* o cursor não para em cima da marca do item: vai para o começo do texto (dentro dela, Home e End do navegador ficariam presos) */
      const m = s.a === s.b && r.startContainer.nodeType === 3 && r.startContainer.parentNode.closest(".es-m, .es-r"), l = linhaDe(s.v, s.a), it = s.a === s.b && s.v.length < GRANDE ? item(l.t) : null;
      if (it && (m || s.a < l.ini + it.tam)) { s.a = s.b = l.ini + it.tam; mostra(); }
    }
    function mostra() {
      if (!ativo()) return;
      const [x, i] = ponto(s.a), [y, j] = ponto(s.b), q = getSelection();
      if (q.anchorNode !== x || q.anchorOffset !== i || q.focusNode !== y || q.focusOffset !== j) q.setBaseAndExtent(x, i, y, j);
    }
    function aVista() {
      if (el.scrollHeight <= el.clientHeight + 1) return;
      const [x, i] = ponto(s.b), r = document.createRange(); r.setStart(x, i);
      let c = r.getClientRects()[0]; if (!c) c = (x.nodeType === 1 ? x : x.parentNode).getBoundingClientRect();
      const e = el.getBoundingClientRect(); if (c.bottom > e.bottom - 4) el.scrollTop += c.bottom - e.bottom + 8; else if (c.top < e.top + 4) el.scrollTop -= e.top - c.top + 8;
    }
    function muda(n, t) {
      if (!n || el.readOnly) return;
      if (o.max && n.v.length > o.max && n.v.length > s.v.length) return;
      if (n.v !== s.v) { const ag = Date.now(); if (t !== "letra" || tipo !== "letra" || ag - quando > 1000) { antes.push(s); if (antes.length > 200) antes.shift(); } depois = []; tipo = t; quando = ag; }
      const mudou = n.v !== s.v; s = { ...n }; desenha(); mostra();
      if (mudou) el.dispatchEvent(new Event("input", { bubbles: true }));
      aVista();
    }
    function volta(de, para) { if (!de.length || el.readOnly) return; para.push(s); s = de.pop(); tipo = ""; desenha(); mostra(); el.dispatchEvent(new Event("input", { bubbles: true })); aVista(); }

    el.addEventListener("beforeinput", (e) => {
      if (e.isComposing || e.inputType === "insertCompositionText") return;
      e.preventDefault(); le();
      const k = e.inputType, r = e.getTargetRanges()[0], a = r ? pos(r.startContainer, r.startOffset) : s.a, b = r ? pos(r.endContainer, r.endOffset) : s.b;
      if (k === "historyUndo") return volta(antes, depois);
      if (k === "historyRedo") return volta(depois, antes);
      if (k === "insertLineBreak" || k === "insertParagraph") return muda(quebra(s), "linha");
      if (k.startsWith("delete")) return muda(apaga(s, a, b, /Forward/.test(k)), "apaga");
      if (!k.startsWith("insert")) return;
      let t = limpa(e.data != null ? e.data : e.dataTransfer ? e.dataTransfer.getData("text/plain") : ""); if (!t) return;
      const solto = k === "insertReplacementText" || k === "insertFromDrop", x = solto ? a : s.a, y = solto ? b : s.b;
      if (o.max) t = t.slice(0, Math.max(0, o.max - s.v.length + y - x));
      muda(troca(s, x, y, t), k === "insertText" && t !== " " ? "letra" : "texto");
    });
    /* acento composto e outros textos que o próprio navegador escreve: relê a tela e desenha de novo */
    function rele() {
      const v = [...el.childNodes].map((n) => n.textContent).join("\n"), q = getSelection(); let p = s.a;
      if (q.rangeCount && el.contains(q.focusNode)) { let d = q.focusNode; while (d !== el && d.parentNode !== el) d = d.parentNode; if (d !== el) { const r = document.createRange(); r.setStart(d, 0); r.setEnd(q.focusNode, q.focusOffset); let ini = 0; for (const n of el.childNodes) { if (n === d) break; ini += n.textContent.length + 1; } p = ini + r.toString().length; } }
      if (v !== s.v) { antes.push(s); depois = []; tipo = ""; } s = { v: limpa(v), a: p, b: p };
    }
    el.addEventListener("input", (e) => { if (!e.isTrusted) return; rele(); if (!e.isComposing) { [...el.childNodes].forEach((n) => { n._sig = null; if (n.nodeType !== 1) n.remove(); }); desenha(); mostra(); } });
    el.addEventListener("compositionstart", () => { le(); compondo = true; });
    el.addEventListener("compositionend", () => { compondo = false; rele(); [...el.childNodes].forEach((n) => { n._sig = null; if (n.nodeType !== 1) n.remove(); }); desenha(); mostra(); el.dispatchEvent(new Event("input", { bubbles: true })); });
    el.addEventListener("keydown", (e) => {
      if (e.isComposing || el.hasAttribute("aria-controls")) return;   // com a lista de especialistas aberta, as teclas são dela
      le();
      const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (ctrl && !e.altKey && (k === "z" || k === "y")) { e.preventDefault(); if (k === "y" || e.shiftKey) volta(depois, antes); else volta(antes, depois); return; }
      if (ctrl && !e.altKey && k === "b") { e.preventDefault(); e.stopPropagation(); le(); muda(negrito(s), "negrito"); return; }
      if (e.key === "Tab" && !ctrl && !e.altKey) { le(); const n = recua(s, e.shiftKey ? -1 : 1); if (n) { e.preventDefault(); muda(n, "nivel"); } return; }
      /* End colado na marca: o navegador pararia no fim dela; vai para o fim da linha que se vê */
      if (e.key === "End" && !ctrl) {
        const l = linhaDe(s.v, s.a), it = item(l.t); if (!it || s.a !== l.ini + it.tam || (s.a !== s.b && !e.shiftKey)) return;
        const topo = (p) => { const [x, i] = ponto(p), r = document.createRange(); r.setStart(x, i); const c = r.getClientRects()[0]; return c ? c.top : null; }, y = topo(Math.min(l.fim, s.a + 1)); let p = s.a;
        while (p < l.fim) { const t = topo(p + 1); if (t !== null && y !== null && t > y + 8) break; p++; }
        e.preventDefault(); s.b = p; if (!e.shiftKey) s.a = p; mostra(); aVista(); return;
      }
      if (e.key === "ArrowLeft" && !ctrl && !e.shiftKey) { le(); const l = linhaDe(s.v, s.a), it = item(l.t); if (s.a === s.b && it && s.a === l.ini + it.tam) { e.preventDefault(); if (l.ini) { s.a = s.b = l.ini - 1; mostra(); aVista(); } } }
    });
    const leva = (e, corta) => { le(); if (s.a === s.b) return; e.preventDefault(); e.clipboardData.setData("text/plain", s.v.slice(s.a, s.b)); if (corta) muda(apaga(s, s.a, s.b), "corta"); };
    el.addEventListener("copy", (e) => leva(e)); el.addEventListener("cut", (e) => leva(e, true));
    el.addEventListener("dragstart", (e) => e.preventDefault());
    el.addEventListener("focus", () => { mostra(); document.addEventListener("selectionchange", le); });
    el.addEventListener("blur", () => document.removeEventListener("selectionchange", le));

    let trava = false;
    const poe = (nome, get, set) => Object.defineProperty(el, nome, { get, set, configurable: true });
    poe("value", () => s.v, (t) => { t = limpa(t); if (t === s.v) return; s = { v: t, a: t.length, b: t.length }; antes = []; depois = []; tipo = ""; desenha(); mostra(); });
    poe("selectionStart", () => { le(); return s.a; }, (n) => el.setSelectionRange(n, Math.max(n, s.b)));
    poe("selectionEnd", () => { le(); return s.b; }, (n) => el.setSelectionRange(Math.min(s.a, n), n));
    poe("placeholder", () => el.dataset.ph || "", (t) => { el.dataset.ph = t; el.setAttribute("aria-placeholder", t); });
    poe("readOnly", () => trava, (x) => { trava = !!x; el.contentEditable = trava ? "false" : "true"; el.setAttribute("aria-readonly", String(trava)); });
    el.setSelectionRange = (a, b) => { const n = (x) => Math.max(0, Math.min(s.v.length, x)); s.a = n(a); s.b = Math.max(s.a, n(b)); mostra(); };
    el.select = () => { el.focus(); el.setSelectionRange(0, s.v.length); };
    if (o.dica) el.placeholder = o.dica;
    desenha();
    return el;
  }

  g.ArmesEscrita = { create, html, puro: { item, quebra, recua, apaga, negrito, renumera, troca } };
})(typeof window === "undefined" ? globalThis : window);
