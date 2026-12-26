/* Armes · context-menu.js: o menu do botão direito, um só para o app inteiro. Global: ArmesMenu.
   ArmesMenu.open({ x, y, items, label, back }) abre no ponto; fecha com Esc, clique fora, rolagem ou perda de foco e devolve o foco a `back`.
   Item: { label, icon, key, run, on, off, danger, sub }   "-" = divisória; valores vazios são ignorados
     key = atalho mostrado à direita; uma letra só também funciona com o menu aberto · on = true/false mostra a marca · off = desativado · sub = lista (ou função) do submenu · dot = cor
   ArmesMenu.on(raiz, seletor, (alvo, evento) => itens) liga o clique direito (e Shift+F10 / tecla Menu) a um pedaço da tela.
   Teclado: setas, Home, End, Enter, seta direita abre o submenu, letra pula para o item. Sem rede, sem dependências (ícones: ArmesIcons, se houver). */
(function (g) {
  "use strict";
  let aberto = null;
  const mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const ico = (n) => (n && g.ArmesIcons ? g.ArmesIcons.svg(n, { size: 16 }) : "");
  const limpa = (l) => {
    const o = (typeof l === "function" ? l() : l || []).filter(Boolean);
    return o.filter((q, i) => q !== "-" || (i > 0 && o[i - 1] !== "-" && o.slice(i + 1).some((r) => r !== "-")));   // sem divisória solta nas pontas nem repetida
  };

  function painel(itens, label, pai) {
    const el = mk("div", "cm"), lista = limpa(itens), icones = lista.some((q) => q.icon || q.dot), marcas = lista.some((q) => q.on !== undefined);
    el.setAttribute("role", "menu"); el.setAttribute("aria-label", label || "Ações"); el.tabIndex = -1;
    const p = { el, pai, filho: null, dono: null, t: 0 };
    lista.forEach((q) => {
      if (q === "-") { const s = mk("div", "cm__sep"); s.setAttribute("role", "separator"); el.appendChild(s); return; }
      const b = mk("button", "cm__i" + (q.danger ? " is-danger" : "")); b.type = "button"; b.tabIndex = -1;
      b.setAttribute("role", q.on !== undefined ? "menuitemcheckbox" : "menuitem"); if (q.on !== undefined) b.setAttribute("aria-checked", !!q.on);
      if (q.off) b.setAttribute("aria-disabled", "true");
      if (icones) { const i = mk("span", "cm__ic"); if (q.dot) { const d = mk("i", "cm__dot"); d.style.background = q.dot; i.appendChild(d); } else i.innerHTML = ico(q.icon); b.appendChild(i); }
      b.appendChild(mk("span", "cm__l", q.label));
      if (q.key) { const k = mk("span", "cm__k", q.key); k.setAttribute("aria-hidden", "true"); b.appendChild(k); }
      if (marcas) { const m = mk("span", "cm__m"); if (q.on) m.innerHTML = ico("check"); b.appendChild(m); }
      if (q.sub) { const s = mk("span", "cm__s"); s.innerHTML = ico("chevron-right"); b.appendChild(s); b.setAttribute("aria-haspopup", "menu"); b.setAttribute("aria-expanded", "false"); }
      b.addEventListener("pointerenter", () => { if (b.getAttribute("aria-disabled") !== "true") b.focus({ preventScroll: true }); clearTimeout(p.t); p.t = setTimeout(() => { if (q.sub && !q.off) abreSub(p, b, q); else fechaSub(p); }, 110); });
      b.addEventListener("click", (e) => { e.stopPropagation(); if (q.off) return; if (q.sub) { abreSub(p, b, q, true); return; } fecha(true); try { if (q.run) q.run(); } catch (err) { console.error(err); } });
      b._q = q; el.appendChild(b);
    });
    if (!lista.length) el.appendChild(mk("p", "cm__v", "Nada para fazer aqui."));
    return p;
  }
  function posiciona(p, x, y, dono) {
    document.body.appendChild(p.el);
    const w = p.el.offsetWidth, h = p.el.offsetHeight, W = innerWidth, H = innerHeight, m = 8;
    let l = x, t = y;
    if (dono) { const r = dono.getBoundingClientRect(); l = r.right + 4; t = r.top - 6; if (l + w > W - m) l = r.left - w - 4; } else if (l + w > W - m) l = x - w;
    if (t + h > H - m) t = dono ? H - h - m : Math.max(m, y - h);
    l = Math.max(m, Math.min(l, W - w - m)); t = Math.max(m, Math.min(t, H - h - m));
    p.el.style.left = l + "px"; p.el.style.top = t + "px";
    p.el.style.transformOrigin = (l < x - 4 ? "100%" : "0") + " " + (t < y - 4 && !dono ? "100%" : "0");
    void p.el.offsetWidth; p.el.classList.add("is-on");
  }
  function fechaSub(p) { if (!p.filho) return; fechaSub(p.filho); p.filho.el.remove(); p.filho = null; if (p.dono) { p.dono.setAttribute("aria-expanded", "false"); p.dono = null; } }
  function abreSub(p, b, q, foco) {
    if (p.dono === b) { if (foco) passo(p.filho, 1, true); return; }
    fechaSub(p); p.filho = painel(q.sub, q.label, p); p.dono = b; b.setAttribute("aria-expanded", "true"); posiciona(p.filho, 0, 0, b); if (foco) passo(p.filho, 1, true);
  }
  const itensDe = (p) => Array.from(p.el.querySelectorAll('.cm__i:not([aria-disabled="true"])'));
  function passo(p, d, ini) { const l = itensDe(p); if (!l.length) return; const i = l.indexOf(document.activeElement); l[ini || i < 0 ? (d > 0 ? 0 : l.length - 1) : (i + d + l.length) % l.length].focus({ preventScroll: true }); }
  const doFoco = () => { let p = aberto && aberto.p; while (p && p.filho && p.filho.el.contains(document.activeElement)) p = p.filho; return p; };

  function fecha(foco) {
    if (!aberto) return; const a = aberto; aberto = null;
    fechaSub(a.p); clearTimeout(a.p.t); a.p.el.remove(); a.off.forEach((f) => f());
    if (foco && a.back && a.back.isConnected) a.back.focus({ preventScroll: true });
    if (a.onClose) a.onClose();
  }
  function open(o) {
    fecha(false);
    const p = painel(o.items, o.label), off = [], liga = (t, ev, f, c) => { t.addEventListener(ev, f, c); off.push(() => t.removeEventListener(ev, f, c)); };
    aberto = { p, off, back: o.back || document.activeElement, onClose: o.onClose };
    posiciona(p, o.x, o.y);
    const dentro = (e) => e.target.closest && e.target.closest(".cm");
    liga(document, "pointerdown", (e) => { if (!dentro(e)) fecha(false); }, true);
    liga(document, "contextmenu", (e) => { if (dentro(e)) { e.preventDefault(); e.stopPropagation(); } }, true);
    liga(g, "blur", () => fecha(false)); liga(g, "resize", () => fecha(false)); liga(document, "wheel", (e) => { if (!dentro(e)) fecha(false); }, { capture: true, passive: true });
    liga(g, "hashchange", () => fecha(false));
    liga(document, "keydown", (e) => {
      const q = doFoco(); if (!q) return; const b = document.activeElement, it = b && b._q; e.stopPropagation();
      if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); if (q.pai && e.key === "Escape") { const d = q.pai.dono; fechaSub(q.pai); if (d) d.focus({ preventScroll: true }); } else fecha(true); }
      else if (e.key === "ArrowDown") { e.preventDefault(); passo(q, 1); } else if (e.key === "ArrowUp") { e.preventDefault(); passo(q, -1); }
      else if (e.key === "Home") { e.preventDefault(); passo(q, 1, true); } else if (e.key === "End") { e.preventDefault(); passo(q, -1, true); }
      else if (e.key === "ArrowRight") { e.preventDefault(); if (it && it.sub && !it.off) abreSub(q, b, it, true); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); if (q.pai) { const d = q.pai.dono; fechaSub(q.pai); if (d) d.focus({ preventScroll: true }); } }
      else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey) {
        e.preventDefault(); const l = itensDe(q), i = l.indexOf(b), n = e.key.toLowerCase(); const at = l.find((x) => (x._q.key || "").toLowerCase() === n); if (at) { at.click(); return; }
        const alvo = l.slice(i + 1).concat(l.slice(0, i + 1)).find((x) => x._q.label.toLowerCase().startsWith(n)); if (alvo) alvo.focus({ preventScroll: true });
      }
    }, true);
    if (o.teclado) passo(p, 1, true); else p.el.focus({ preventScroll: true });
    return { close: () => fecha(false) };
  }
  const editavel = (t) => !!(t.closest && t.closest('input, textarea, select, [contenteditable="true"]'));
  function on(raiz, sel, fn) {
    const f = (e) => {
      const sel0 = g.getSelection && g.getSelection();
      if (e.defaultPrevented || editavel(e.target) || (sel0 && !sel0.isCollapsed && sel0.containsNode(e.target, true))) return;   // com texto selecionado, vale o copiar do sistema
        // campo de texto fica com o menu de recortar, copiar e colar do sistema
      const alvo = sel ? e.target.closest && e.target.closest(sel) : raiz; if (!alvo || (sel && !raiz.contains(alvo))) return;
      const itens = fn(alvo, e); if (!itens) return; e.preventDefault(); e.stopPropagation();
      const tecla = !e.clientX && !e.clientY || e.button < 0 || e.detail === 0 && e.pointerType === "", r = alvo.getBoundingClientRect();
      const x = e.clientX || r.left + 16, y = e.clientY || r.top + 16;
      open({ x, y, items: itens, label: alvo.getAttribute && alvo.getAttribute("aria-label"), teclado: tecla && e.button !== 2, back: document.activeElement && alvo.contains(document.activeElement) ? document.activeElement : alvo.focus && alvo.tabIndex >= 0 ? alvo : null });
    };
    raiz.addEventListener("contextmenu", f); return () => raiz.removeEventListener("contextmenu", f);
  }
  const copiar = (t) => { try { return g.navigator.clipboard.writeText(t).then(() => true, () => false); } catch (e) { return Promise.resolve(false); } };
  g.ArmesMenu = { open, on, close: () => fecha(false), copiar, get aberto() { return !!aberto; } };
})(window);
