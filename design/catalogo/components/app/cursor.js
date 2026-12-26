/* Armes · cursor.js: o cursor blob ligado no app inteiro. Global: ArmesCursorApp { on(), set(v), disponivel }.
   O CSS continua mandando: na partida, cada regra com `cursor: X` das folhas do app ganha ao lado um `--cur: X`, que herda igual ao cursor.
   Aqui se lê o --cur do elemento embaixo do mouse e o kit (../cursor/cursor-kit.js) desenha a forma. Quem quer uma forma que o CSS não tem
   escreve `--cur: pencil` (ou eraser, rotate, prop, lasso...) na própria regra. Outros sinais lidos do elemento ou de quem está em volta:
     data-ang = giro das setas · data-cur-badge = selo ("3", "plus", "down", "no", "15°") · --cur-tint = cor da ponta do lápis e do post-it
   Desligado (Configurações > Aparência), sem mouse fino, ou se alguma folha não puder ser lida, vale o cursor do sistema.
   Dentro de um artefato (iframe isolado) também vale o do sistema: a página de lá não é do app. */
(function (g) {
  "use strict";
  const K = g.ArmesCursor, D = document, H = D.documentElement, CH = "armes-cursor-blob";
  const api = (g.ArmesCursorApp = { on: () => false, set() {}, disponivel: false });
  if (!K || !g.matchMedia || !g.matchMedia("(any-hover: hover) and (any-pointer: fine)").matches || !("popover" in H)) return;

  /* ── o --cur ao lado de cada cursor ── */
  function anda(regras) {
    for (const r of regras) {
      if (r.style && r.style.cursor && !r.style.getPropertyValue("--cur")) r.style.setProperty("--cur", r.style.cursor, r.style.getPropertyPriority("cursor"));
      if (r.cssRules && r.cssRules.length) anda(r.cssRules);
      if (r.styleSheet) anda(r.styleSheet.cssRules);
    }
  }
  try { for (const f of D.styleSheets) if (!f.href || new URL(f.href, location.href).host === location.host) anda(f.cssRules); } catch (e) { return; }
  const base = D.createElement("style");
  /* o que o navegador faz sozinho, com peso zero: qualquer regra do app ganha */
  base.textContent = `:where(button, select, label, input, summary) { --cur: default }
:where(a[href]) { --cur: pointer }
:where(textarea, [contenteditable="true"], input:not([type="button"], [type="submit"], [type="reset"], [type="checkbox"], [type="radio"], [type="range"], [type="file"], [type="color"], [type="image"])) { --cur: text }
.tem-cur, .tem-cur * { cursor: none !important }
#cur-l { position: fixed; inset: 0; width: auto; height: auto; margin: 0; padding: 0; border: 0; background: none; overflow: hidden; pointer-events: none; color: inherit; --cur-rays: var(--ink) }
#cur-l::backdrop { display: none }
#cur-eu { position: absolute; left: 0; top: 0; opacity: 0; transition: opacity 120ms }`;
  D.head.prepend(base);

  const L = D.createElement("div"), eu = D.createElement("div"); L.id = "cur-l"; eu.id = "cur-eu"; L.setAttribute("popover", "manual"); L.setAttribute("aria-hidden", "true"); L.appendChild(eu);
  let cur = null, ligado = false, visivel = false, px = 0, py = 0, tempo = 0, calma = 0, sono = 0, quieto = 0, raf = 0, forcado = null, fimForcado = 0, digitando = false, alvo = null, apaga = () => {};
  const NAO = "#c8322f", INK = "#0b0b0c", SELO = { down: null, plus: INK, no: NAO, check: "#00794a", out: INK };

  const letra = (el) => Math.max(0.8, Math.min(2.4, (parseFloat(getComputedStyle(el).fontSize) || 16) / 16));
  /* cursor: auto sobre texto que dá para selecionar vira o traço, como no navegador */
  function sobreTexto(el, cs) {
    if (cs.userSelect === "none") return false; if (el.isContentEditable) return true;
    if (!D.caretPositionFromPoint) return false;
    const c = D.caretPositionFromPoint(px, py), n = c && c.offsetNode; if (!n || n.nodeType !== 3 || !el.contains(n)) return false;
    const r = D.createRange(), o = c.offset; r.setStart(n, Math.max(0, o - 1)); r.setEnd(n, Math.min(n.length, o + 1));
    return Array.from(r.getClientRects()).some((b) => px >= b.left - 2 && px <= b.right + 2 && py >= b.top && py <= b.bottom);
  }
  function qual(el) {
    if (!el || !el.closest) return ["arrow"];
    const ocupado = el.closest('[aria-busy="true"]'), preso = el.closest('button:disabled, input:disabled, select:disabled, textarea:disabled, [aria-disabled="true"]');
    if (ocupado && preso) return ["wait"];
    if (ocupado && ocupado.matches("button, a, [role=button]")) return ["progress"];
    if (preso) return ["block"];
    const cs = getComputedStyle(el), v = cs.getPropertyValue("--cur").trim() || "auto";
    if (v !== "wave" && el.closest(".ab") && !el.closest("a[href], button, [role=button]")) return ["wave"];
    const selo = el.closest("[data-cur-badge]"), giro = el.closest("[data-ang]"), q = {};
    let st = K.FROM_CSS[v] || (K.states.includes(v) ? v : "arrow");
    if (v === "auto" && sobreTexto(el, cs)) st = "text";
    if (st === "text") q.tall = letra(el);
    if (v === "zoom-in" || v === "zoom-out") q.glyph = v === "zoom-in" ? "plus" : "minus";
    if (v === "row-resize") q.ang = 90; if (v === "ns-resize") q.ang = 90; if (v === "nwse-resize") q.ang = 45; if (v === "nesw-resize") q.ang = 135;
    if (giro && (st === "resize" || st === "prop" || st === "rotate")) q.ang = +giro.dataset.ang || 0;
    if (st === "pencil" || st === "note") q.color = cs.getPropertyValue("--cur-tint").trim() || undefined;
    if (selo && (st === "grab" || st === "grabbing" || st === "rotate")) { q.badge = selo.dataset.curBadge; q.bcolor = q.badge in SELO ? SELO[q.badge] || undefined : /°$/.test(q.badge) ? INK : undefined; if (st === "grab") st = "grabbing"; }
    if (st === "pointer") { const a = el.closest("a[href]"); if (a && /^https?:$/.test(a.protocol) && a.host !== location.host) { q.badge = "out"; q.bcolor = INK; } }
    return [st, q];
  }
  let ultimo = "";
  function pinta() {
    if (!cur) return;
    const r = forcado || (digitando ? ["typing"] : qual(alvo)), k = JSON.stringify(r);
    if (k !== ultimo) { ultimo = k; cur.set(r[0], r[1]); }
  }
  const olha = () => { if (!raf && visivel) raf = requestAnimationFrame(() => { raf = 0; if (!visivel) return; const p = D.elementFromPoint(px, py); if (p && !(alvo && alvo.isConnected && preso)) alvo = p; pinta(); }); };
  let preso = false;   // o mouse está capturado por um arrasto: o alvo é quem capturou, não o que está embaixo
  function forca(r, ms) { forcado = r; clearTimeout(fimForcado); if (ms) fimForcado = setTimeout(() => { forcado = null; olha(); }, ms); pinta(); }
  const some = () => { visivel = false; eu.style.opacity = 0; };
  const dentroDeQuadro = (el) => !!el && el.tagName === "IFRAME";
  const lugar = () => { eu.style.transform = `translate(${px - 32}px,${py - 32}px)`; };
  /* um minuto parado: deita e respira; meio minuto depois para de se mexer, para não gastar bateria */
  function acorda() {
    clearTimeout(sono); clearTimeout(quieto); if (cur) cur.still(false); if (forcado && forcado[0] === "sleep") { forcado = null; }
    sono = setTimeout(() => { if (!visivel || forcado || digitando || preso) return; forca(["sleep", { badge: "z", bcolor: INK }]); quieto = setTimeout(() => cur && cur.still(true), 30000); }, 60000);
  }
  const eventos = [
    [g, "pointermove", (e) => {
      if (e.pointerType === "touch") { some(); return; }
      const agora = performance.now(), dt = Math.max(8, agora - tempo); tempo = agora;
      if (visivel) cur.speed((e.clientX - px) / dt * 0.9, (e.clientY - py) / dt * 0.9);
      clearTimeout(calma); calma = setTimeout(() => { cur && cur.speed(0, 0); olha(); }, 50);
      const parado = e.clientX === px && e.clientY === py; px = e.clientX; py = e.clientY; alvo = e.target; preso = !!e.buttons && !!alvo.hasPointerCapture && alvo.hasPointerCapture(e.pointerId); lugar();
      if (dentroDeQuadro(alvo)) { some(); return; }
      if (!parado) digitando = false;
      if (!visivel) { visivel = true; eu.style.opacity = 1; }
      acorda(); pinta();
    }],
    [g, "pointerdown", (e) => {
      if (e.pointerType === "touch") return; px = e.clientX; py = e.clientY; lugar(); acorda(); cur.press(true); olha();
      if (e.button === 0) { apaga(); apaga = K.burst(L, px, py, { kind: K.tap(px, py) }); }
    }],
    [g, "pointerup", () => { preso = false; cur.press(false); olha(); }], [g, "pointercancel", () => { preso = false; cur.press(false); olha(); }],
    [g, "contextmenu", (e) => { if (e.button !== 2) return; apaga(); apaga = K.burst(L, e.clientX, e.clientY, { kind: "context" }); }],
    [g, "input", (e) => { if (e.target.closest && e.target.closest('textarea, input, [contenteditable="true"]')) { digitando = true; pinta(); } }],
    [g, "keydown", olha], [g, "keyup", olha], [g, "scroll", olha],
    [g, "wheel", (e) => { if (e.ctrlKey && e.target.closest && e.target.closest(".bf-vp") && e.deltaY) forca(["lens", { glyph: e.deltaY < 0 ? "plus" : "minus" }], 500); else olha(); }],
    [g, "copy", () => copiado()],
    /* arquivo vindo do computador: a seta é do sistema durante o arrasto; o blob dá só o selo ao lado dela */
    [g, "dragover", (e) => { if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes("Files")) return; px = e.clientX; py = e.clientY; lugar(); visivel = true; eu.style.opacity = 1; const ok = !!(e.target.closest && e.target.closest(".bf-win, .gchat form, .ne")); forca(["typing", ok ? { badge: "plus" } : { badge: "no", bcolor: NAO }], 250); clearTimeout(calma); calma = setTimeout(some, 250); }],
    [H, "mouseleave", some], [g, "blur", () => { cur.press(false); }],
    /* uma janela modal entra por cima de tudo: o cursor sobe de novo depois dela */
    [D, "toggle", (e) => { if (e.target !== L && e.newState === "open") sobe(); }],
  ];
  const copiado = () => { if (visivel) forca(["arrow", { badge: "check", bcolor: SELO.check }], 1000); };
  function sobe() { if (!ligado) return; if (L.matches(":popover-open")) L.hidePopover(); L.showPopover(); }
  /* os botões "Copiar" escrevem direto na área de transferência, sem evento: o aviso sai quando a cópia dá certo */
  try { const cb = g.navigator.clipboard, w = cb.writeText.bind(cb); cb.writeText = (t) => { const p = w(t); if (ligado) p.then(copiado, () => {}); return p; }; } catch (e) { /* sem área de transferência: só falta o visto */ }

  function liga(v) {
    if (v === ligado) return; ligado = v;
    if (v) { D.body.appendChild(L); cur = K.create({}); eu.appendChild(cur.el); ultimo = ""; sobe(); eventos.forEach(([t, n, f]) => t.addEventListener(n, f, { capture: true, passive: true })); }
    else { eventos.forEach(([t, n, f]) => t.removeEventListener(n, f, { capture: true })); [calma, sono, quieto, fimForcado].forEach(clearTimeout); some(); forcado = null; digitando = false; preso = false; cur.destroy(); cur = null; L.remove(); }
    H.classList.toggle("tem-cur", v);
  }
  api.disponivel = true; api.on = () => ligado;
  api.set = (v) => { liga(!!v); try { if (v) localStorage.removeItem(CH); else localStorage.setItem(CH, "0"); } catch (e) {} };
  let quer = true; try { quer = localStorage.getItem(CH) !== "0"; } catch (e) {}
  liga(quer);
})(window);
