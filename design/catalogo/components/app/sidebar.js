/* Armes · barra lateral fixa à esquerda (como no Claude Code): Chat | Código no topo, Novo projeto e Rascunho, projetos com a conversa
   e o quadro de cada um, e embaixo Configurações e tema.
   Recolher: o botão do topo da barra (ou Ctrl+B) esconde a barra; com ela recolhida, parar o mouse no canto esquerdo
   por 1/4 de segundo mostra a barra por cima da tela, e o mesmo botão volta a fixá-la. Recolhida, um botão pequeno no canto
   de cima à esquerda (fora do cartão) também volta a mostrá-la, em todas as telas.
   Janela estreita: a barra recolhe sozinha e só aparece por cima da tela, sem mexer na escolha guardada.
   Aba "Código": projetos. Aba "Chat": o chat com o Armes (fora dos projetos). Abrir o app numa rota de projeto, ou entrar
   em outro projeto, volta para a aba Código (senão o projeto aberto some da barra).
   Estado guardado no aparelho: armes.sb (recolhida, aba, projetos abertos). Requer AppData (app-data.js) e Hz (harness.js). */
(function (g) {
  "use strict";
  const D = g.AppData;
  const host = document.getElementById("app");
  if (!D || !host) return;
  const ico = (n, s) => (g.Hz && g.Hz.ico ? g.Hz.ico(n, s || 18) : "");
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PEEK_MS = 250, HIDE_MS = 320;

  const KEY = "armes.sb";
  const st = (() => { try { const v = JSON.parse(localStorage.getItem(KEY) || "{}"); return { recolhida: !!v.recolhida, aba: v.aba === "chat" ? "chat" : "codigo", abertos: Array.isArray(v.abertos) ? v.abertos : [] }; } catch (e) { return { recolhida: false, aba: "codigo", abertos: [] }; } })();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };

  const estreita = g.matchMedia ? g.matchMedia("(max-width: 860px)") : { matches: false, addEventListener() {} };
  const fechada = () => st.recolhida || estreita.matches;

  const el = document.createElement("aside");
  el.className = "sb"; el.id = "sb"; el.setAttribute("aria-label", "Navegação");
  const edge = document.createElement("div");
  edge.className = "sb-edge"; edge.setAttribute("aria-hidden", "true");
  /* com a barra recolhida: o botão que a mostra de novo (fica fora do #screen, que cada tela redesenha) */
  const abrir = document.createElement("button");
  abrir.type = "button"; abrir.className = "sb-open"; abrir.setAttribute("aria-controls", "sb");
  abrir.setAttribute("aria-label", "Mostrar a barra lateral"); abrir.title = "Mostrar a barra lateral (Ctrl+B)"; abrir.innerHTML = ico("sidebar");
  host.insertBefore(el, document.getElementById("screen"));
  host.insertBefore(abrir, el);
  host.appendChild(edge);
  host.classList.add("has-sb");

  const route = () => {
    let h = ""; try { h = decodeURIComponent(location.hash.replace(/^#/, "") || "/"); } catch (e) {}
    h = h.replace(/\?.*$/, "").replace(/\/+$/, "") || "/";
    const m = h.match(/^\/p\/([^/]+)(?:\/(chat|board))?$/);
    return m ? { name: "project", id: m[1], view: m[2] || "chat" } : { name: h === "/" ? "home" : h.replace(/^\//, "").split("/")[0] };
  };
  /* tema efetivo (claro/escuro), como no app.js: o ícone do botão mostra o tema de agora */
  const escuro = () => { const t = document.documentElement.dataset.theme; return t === "dark" || (t !== "light" && !!(g.matchMedia && g.matchMedia("(prefers-color-scheme: dark)").matches)); };
  const temaRotulo = () => (escuro() ? "Tema escuro. Alternar para o claro" : "Tema claro. Alternar para o escuro");
  function pintarTema() {
    const b = el.querySelector("[data-theme-toggle]"); if (!b) return;
    const l = temaRotulo(); b.setAttribute("aria-label", l); b.title = l; b.innerHTML = ico(escuro() ? "moon" : "sun");
  }
  const busy = (p) => !!(D.core && D.core.busy && D.core.busy(p.id));
  const dot = (p) => (busy(p) ? '<i class="sb-dot sb-dot--run" title="Trabalhando"></i>' : p.status === "waiting" ? '<i class="sb-dot sb-dot--wait" title="Esperando você"></i>' : "");

  function item(href, icon, label, on, extra) {
    return '<a class="sb-it' + (on ? " is-on" : "") + '" href="' + href + '"' + (on ? ' aria-current="page"' : "") + (extra || "") + ">" + ico(icon) + '<span class="sb-it__t">' + esc(label) + "</span></a>";
  }
  function projeto(p, r) {
    const aqui = r.name === "project" && r.id === p.id, aberto = aqui || st.abertos.indexOf(p.id) >= 0, base = "#/p/" + encodeURIComponent(p.id);
    return '<li class="sb-pj' + (aberto ? " is-open" : "") + (aqui ? " is-here" : "") + '"><button type="button" class="sb-pj__h" data-pj="' + esc(p.id) + '" aria-expanded="' + aberto + '"><span class="sb-pj__chev">' + ico("chevron-right", 14) + '</span><span class="sb-pj__n" title="' + esc(p.name) + '">' + esc(p.name) + "</span>" + dot(p) + "</button>" +
      '<ul class="sb-pj__l"' + (aberto ? "" : " hidden") + ">" +
      "<li>" + item(base + "/chat", "chat", "Conversa", aqui && r.view === "chat") + "</li>" +
      "<li>" + item(base + "/board", "layout", "Whiteboard", aqui && r.view === "board") + "</li></ul></li>";
  }
  let ultimaRota = "";
  const rolagem = { codigo: 0, chat: 0 };
  function paint() {
    const r = route(), focado = el.contains(document.activeElement) ? document.activeElement : null;
    const chave = r.name === "project" ? "p:" + r.id : r.name, mudouRota = chave !== ultimaRota;
    /* entrar em outro projeto mostra a lista de projetos (o projeto aberto fica à vista) */
    if (mudouRota && r.name === "project" && st.aba !== "codigo") { st.aba = "codigo"; save(); }
    const secAntes = el.querySelector(".sb-sec");
    if (secAntes) rolagem[secAntes.dataset.aba] = secAntes.scrollTop;
    const foco = focado && (focado.dataset.pj ? '[data-pj="' + CSS.escape(focado.dataset.pj) + '"]' : focado.getAttribute("href") ? '[href="' + CSS.escape(focado.getAttribute("href")) + '"]' : focado.dataset.sb ? '[data-sb="' + focado.dataset.sb + '"]' : focado.hasAttribute("data-theme-toggle") ? "[data-theme-toggle]" : null);
    const lista = (D.ready ? D.projects : []).filter((p) => !p.archived && !p.draft);
    const codigo = st.aba === "codigo";
    /* sem o núcleo, a tela mostra só o aviso da ligação: nada abre além do rascunho, então nada além dele fica marcado */
    const sem = !D.ready, caiu = sem && D.conn && D.conn.state === "down";
    const vazio = D.ready ? "Nenhum projeto ainda." : caiu ? "Sem conexão com o núcleo do Armes." : "Carregando…";
    const gOn = !!(g.ArmesGlobal && g.ArmesGlobal.isOpen && g.ArmesGlobal.isOpen());
    el.innerHTML =
      '<div class="sb-top"><div class="sb-tabs" role="group" aria-label="Aba da barra lateral">' +
      '<button type="button" data-sb="chat" aria-pressed="' + !codigo + '" title="Chat com o Armes, fora dos projetos">' + ico("chat") + '<span class="hz-sr">Chat</span></button>' +
      '<button type="button" data-sb="codigo" aria-pressed="' + codigo + '" title="Projetos de código">' + ico("code") + '<span class="hz-sr">Código</span></button></div>' +
      '<button type="button" class="sb-ib" data-sb="recolher" aria-label="' + (st.recolhida && !estreita.matches ? "Fixar a barra lateral" : "Recolher a barra lateral") + '" title="' + (st.recolhida && !estreita.matches ? "Fixar a barra lateral" : "Recolher a barra lateral") + ' (Ctrl+B)">' + ico("sidebar") + "</button></div>" +
      '<nav class="sb-acts" aria-label="Atalhos">' +
      item("#/inicio", "plus", "Novo projeto", !sem && (r.name === "inicio" || r.name === "new")) +
      item("#/rascunho", "pencil", "Rascunho", r.name === "rascunho") + "</nav>" +
      (codigo
        ? '<div class="sb-sec" data-aba="codigo"><h2 class="sb-sec__t">Projetos</h2>' + (lista.length ? '<ul class="sb-pjs">' + lista.map((p) => projeto(p, r)).join("") + "</ul>" : '<p class="sb-empty"' + (caiu ? ' role="status"' : "") + ">" + vazio + "</p>") + "</div>"
        /* o item do Armes é um [data-global-btn]: global-panel.js abre e fecha o painel e mantém o aria-expanded (o destaque vem dele) */
        : '<div class="sb-sec" data-aba="chat"><h2 class="sb-sec__t">Chat</h2><ul class="sb-pjs"><li><button type="button" class="sb-it" data-sb="armes" data-global-btn aria-controls="gp" aria-expanded="' + gOn + '" aria-keyshortcuts="G">' + ico("sparkle") + '<span class="sb-it__t">Conversa com o Armes</span></button></li></ul><p class="sb-empty">Fora dos projetos: pergunte sobre todos eles de uma vez.</p></div>') +
      '<div class="sb-foot">' + item("#/settings", "settings", "Configurações", !sem && r.name === "settings") +
      '<button class="sb-ib" type="button" data-theme-toggle aria-label="' + temaRotulo() + '" title="' + temaRotulo() + '">' + ico(escuro() ? "moon" : "sun") + "</button></div>";
    if (foco) { const b = el.querySelector(foco); if (b) b.focus({ preventScroll: true }); }
    /* a lista mantém a rolagem; quando a rota muda, rola só o necessário para o projeto aberto ficar à vista */
    const sec = el.querySelector(".sb-sec");
    if (sec) {
      sec.scrollTop = rolagem[sec.dataset.aba] || 0;
      const pj = mudouRota && sec.querySelector(".sb-pj.is-here");
      if (pj) {
        const alvo = pj.getBoundingClientRect();   // o grupo inteiro: nome, Conversa e Whiteboard
        const topo = alvo.top, s = sec.getBoundingClientRect(), cab = 28;   // cab: título "Projetos"
        if (topo < s.top + cab) sec.scrollTop -= s.top + cab - topo;
        else if (alvo.bottom > s.bottom) sec.scrollTop += Math.min(alvo.bottom - s.bottom + 4, topo - s.top - cab);
        rolagem[sec.dataset.aba] = sec.scrollTop;
      }
    }
    if (D.ready) ultimaRota = chave;   // antes da carga não há lista: o projeto aberto é procurado de novo quando ela chegar
  }

  /* recolher, espiar e fixar */
  let tPeek = 0, tHide = 0;
  function aplicar() {
    host.classList.toggle("sb-off", fechada());
    if (!fechada()) host.classList.remove("sb-peek");
    el.inert = fechada() && !host.classList.contains("sb-peek");
  }
  function peek(on) {
    clearTimeout(tPeek); clearTimeout(tHide);
    host.classList.toggle("sb-peek", on && fechada());
    el.inert = fechada() && !on;
  }
  function recolher(v) {
    const dentro = el.contains(document.activeElement), noAbrir = document.activeElement === abrir;
    if (estreita.matches) peek(!v); else { st.recolhida = v; save(); aplicar(); paint(); }
    /* o foco não pode ficar na barra que sumiu (iria para o <body>): vai para o botão que a mostra de novo, e volta ao fixar */
    if (v && dentro) abrir.focus({ preventScroll: true });
    else if (!v && (dentro || noAbrir)) { const b = el.querySelector('[data-sb="recolher"]'); if (b) b.focus({ preventScroll: true }); }
  }
  const aVista = () => !fechada() || host.classList.contains("sb-peek");
  const alternar = () => recolher(estreita.matches ? aVista() : !st.recolhida);
  estreita.addEventListener("change", () => { host.classList.remove("sb-peek"); aplicar(); paint(); });
  edge.addEventListener("pointerenter", () => { if (!fechada()) return; clearTimeout(tHide); tPeek = setTimeout(() => peek(true), PEEK_MS); });
  /* sair do canto antes de 1/4 de segundo cancela; depois que a barra aparece (por cima do canto), quem decide é a posição do mouse */
  edge.addEventListener("pointerleave", () => { if (!host.classList.contains("sb-peek")) clearTimeout(tPeek); });
  document.addEventListener("pointermove", (e) => {
    if (!host.classList.contains("sb-peek")) return;
    const fora = e.clientX > el.getBoundingClientRect().right + 12;
    if (!fora) clearTimeout(tHide);
    else if (!el.contains(document.activeElement)) { clearTimeout(tHide); tHide = setTimeout(() => peek(false), HIDE_MS); }
  }, { passive: true });
  el.addEventListener("focusout", (e) => { if (host.classList.contains("sb-peek") && !el.contains(e.relatedTarget)) tHide = setTimeout(() => peek(false), HIDE_MS); });

  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-sb], [data-pj]");
    if (!b) { if (host.classList.contains("sb-peek") && e.target.closest("a[href]")) peek(false); return; }
    const a = b.dataset.sb;
    if (b.dataset.pj) {
      const id = b.dataset.pj, i = st.abertos.indexOf(id), aqui = route().id === id;
      if (aqui) { if (i >= 0) st.abertos.splice(i, 1); else st.abertos.push(id); }   // no projeto aberto o cabeçalho só lembra a escolha
      else { if (i < 0) st.abertos.push(id); location.hash = "#/p/" + encodeURIComponent(id) + "/chat"; if (estreita.matches) peek(false); }
      save(); paint(); return;
    }
    if (a === "recolher") { alternar(); return; }
    if (a === "chat" || a === "codigo") { st.aba = a; save(); paint(); return; }
    // a === "armes": quem abre e fecha o painel é o clique em [data-global-btn] (global-panel.js)
  });
  abrir.addEventListener("click", () => recolher(false));
  /* Ctrl+B: em campo de texto ou editor (o negrito do whiteboard), a tecla é de quem escreve */
  document.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || (e.key !== "b" && e.key !== "B") || e.defaultPrevented) return;
    const t = e.target;
    if (t && t.closest && t.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
    e.preventDefault(); alternar();
  });

  /* repinta depois de quem trata a rota: o app.js pode trocar o endereço (history.replaceState, sem hashchange) ao montar a tela */
  let agendado = 0;
  const depois = () => { if (!agendado) agendado = requestAnimationFrame(() => { agendado = 0; paint(); }); };
  if (route().name === "project" && st.aba !== "codigo") { st.aba = "codigo"; save(); }   // abrir o app num projeto: a lista à vista
  aplicar(); paint();
  g.addEventListener("hashchange", depois);
  new MutationObserver(depois).observe(host, { attributes: true, attributeFilter: ["data-route"] });   // cada tela que o app.js monta
  new MutationObserver(pintarTema).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  try { g.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", pintarTema); } catch (e) {}
  D.on("projects", depois);
  D.on("conn", depois);
  /* o ponto de "trabalhando" de cada projeto: repinta só quando o estado de algum muda */
  const sigNow = () => (D.ready ? D.projects : []).map((p) => p.id + (busy(p) ? "1" : "0") + (p.status || "")).join();
  let sig = "", raf = 0;
  const talvez = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const s = sigNow(); if (s !== sig) { sig = s; paint(); } }); };
  D.on("messages", talvez); D.on("equipe", talvez); D.on("projeto", talvez);
  g.ArmesSidebar = { paint, recolher, isCollapsed: fechada };
})(window);
