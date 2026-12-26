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

  /* as configurações são um modal: com elas abertas, a barra segue marcando a tela de baixo */
  let deBaixo = "";
  const route = () => {
    if (!/^#\/settings\b/.test(location.hash)) deBaixo = location.hash;
    let h = ""; try { h = decodeURIComponent((deBaixo || "#/inicio").replace(/^#/, "") || "/"); } catch (e) {}
    h = h.replace(/\?.*$/, "").replace(/\/+$/, "") || "/";
    const m = h.match(/^\/p\/([^/]+)(?:\/(chat|board))?$/), ini = h.match(/^\/inicio(?:\/(.+))?$/);
    if (ini) return { name: "inicio", sub: ini[1] || "" };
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
  const C = g.ArmesConversas;
  let editando = null;   // id com o nome em edição: a barra não se redesenha enquanto a pessoa escreve
  function conversa(p, r, ic, lado) {
    const aqui = r.name === "project" && r.id === p.id;
    return '<li data-cv="' + esc(p.id) + '"><a class="sb-it' + (aqui ? " is-on" : "") + '" href="' + C.link(p) + '"' + (aqui ? ' aria-current="page"' : "") + ' title="' + esc(p.name + (p.pasta ? "\n" + p.pasta : "")) + '">' + ico(ic) + '<span class="sb-it__t">' + esc(p.name) + "</span>" +
      (lado ? '<span class="sb-it__p">' + esc(lado) + "</span>" : "") + (C.fixo(p.id) ? '<span class="sb-fixo" title="Fixada">' + ico("bookmark", 12) + "</span>" : "") + dot(p) + "</a></li>";
  }
  const mais = (href, t) => '<a class="sb-mais" href="' + href + '" aria-label="' + esc(t) + '" title="' + esc(t) + '">' + ico("plus", 16) + "</a>";
  function projeto(p, r) {
    const filhas = C.comFixosAntes(C.doProjeto(p.id)), neta = r.name === "project" && filhas.some((c) => c.id === r.id);
    const aqui = r.name === "project" && (r.id === p.id || neta), aberto = aqui || st.abertos.indexOf(p.id) >= 0, base = "#/p/" + encodeURIComponent(p.id);
    return '<li class="sb-pj' + (aberto ? " is-open" : "") + (aqui ? " is-here" : "") + '"><div class="sb-pj__r"><button type="button" class="sb-pj__h" data-pj="' + esc(p.id) + '" aria-expanded="' + aberto + '"><span class="sb-pj__chev">' + ico("chevron-right", 14) + '</span><span class="sb-pj__n" title="' + esc(p.name) + '">' + esc(p.name) + "</span>" + (C.fixo(p.id) ? '<span class="sb-fixo" title="Fixado">' + ico("bookmark", 12) + "</span>" : "") + (dot(p) || (aberto ? "" : filhas.map(dot).find(Boolean) || "")) + "</button>" + mais("#/inicio/" + encodeURIComponent(p.id), "Nova conversa em " + p.name) + "</div>" +
      '<ul class="sb-pj__l"' + (aberto ? "" : " hidden") + ">" +
      "<li>" + item(base + "/chat", "chat", filhas.length ? "Conversa principal" : "Conversa", aqui && !neta && r.view === "chat") + "</li>" +
      filhas.map((c) => conversa(c, r, "chat")).join("") +
      "<li>" + item(base + "/board", "layout", "Whiteboard", aqui && !neta && r.view === "board") + "</li></ul></li>";
  }
  let ultimaRota = "";
  const rolagem = { codigo: 0, chat: 0 };
  function paint() {
    if (editando) return;
    const r = route(), focado = el.contains(document.activeElement) ? document.activeElement : null;
    const chave = r.name === "project" ? "p:" + r.id : r.name + (r.sub ? "/" + r.sub : ""), mudouRota = chave !== ultimaRota;
    /* entrar em outro projeto mostra a lista de projetos (o projeto aberto fica à vista) */
    const aberta = r.name === "project" ? D.get(r.id) : null, abaDaRota = r.name === "project" ? (aberta && aberta.tipo === "chat" ? "chat" : "codigo") : r.name === "inicio" ? (r.sub === "chat" ? "chat" : "codigo") : null;
    if (mudouRota && abaDaRota && st.aba !== abaDaRota) { st.aba = abaDaRota; save(); }
    const secAntes = el.querySelector(".sb-sec");
    if (secAntes) rolagem[secAntes.dataset.aba] = secAntes.scrollTop;
    const foco = focado && (focado.dataset.pj ? '[data-pj="' + CSS.escape(focado.dataset.pj) + '"]' : focado.getAttribute("href") ? '[href="' + CSS.escape(focado.getAttribute("href")) + '"]' : focado.dataset.sb ? '[data-sb="' + focado.dataset.sb + '"]' : focado.hasAttribute("data-theme-toggle") ? "[data-theme-toggle]" : null);
    const lista = D.ready ? C.comFixosAntes(C.projetos()) : [], soltas = D.ready ? C.comFixosAntes(C.soltas("pasta")) : [], chats = D.ready ? C.comFixosAntes(C.soltas("chat")) : [];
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
      (codigo ? item("#/inicio", "plus", "Nova conversa", !sem && (r.name === "inicio" || r.name === "new")) : item("#/inicio/chat", "plus", "Novo chat", !sem && r.name === "inicio")) +
      item("#/rascunho", "pencil", "Rascunho", r.name === "rascunho") + "</nav>" +
      (codigo
        ? '<div class="sb-sec" data-aba="codigo">' + (soltas.length ? '<section><h2 class="sb-sec__t">Conversas</h2><ul class="sb-pjs">' + soltas.map((p) => conversa(p, r, "folder", p.pastaNome)).join("") + "</ul></section>" : "") + '<section><h2 class="sb-sec__t">Projetos</h2>' + (lista.length ? '<ul class="sb-pjs">' + lista.map((p) => projeto(p, r)).join("") + "</ul>" : '<p class="sb-empty"' + (caiu ? ' role="status"' : "") + ">" + vazio + "</p>") + "</section></div>"
        /* o item do Armes é um [data-global-btn]: global-panel.js abre e fecha o painel e mantém o aria-expanded (o destaque vem dele) */
        : '<div class="sb-sec" data-aba="chat"><h2 class="sb-sec__t">Chat</h2><ul class="sb-pjs"><li><button type="button" class="sb-it" data-sb="armes" data-global-btn aria-controls="gp" aria-expanded="' + gOn + '" aria-keyshortcuts="G" title="Pergunte sobre todos os projetos de uma vez (G)">' + ico("sparkle") + '<span class="sb-it__t">Conversa com o Armes</span></button></li></ul>' + (chats.length ? '<section><h2 class="sb-sec__t">Seus chats</h2><ul class="sb-pjs">' + chats.map((p) => conversa(p, r, "chat")).join("") + "</ul></section>" : '<p class="sb-empty">Um chat não mexe nas suas pastas: serve para pesquisar, tirar dúvida ou criar um artefato.</p>') + "</div>") +
      '<div class="sb-foot">' + item("#/settings", "settings", "Configurações", false) +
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
    if (a === "chat" || a === "codigo") {
      st.aba = a; save();
      if (route().name === "inicio") location.hash = a === "chat" ? "#/inicio/chat" : "#/inicio"; else paint();   // nas boas-vindas, a caixa acompanha a aba
      return;
    }
    // a === "armes": quem abre e fecha o painel é o clique em [data-global-btn] (global-panel.js)
  });
  /* botão direito num projeto ou numa conversa (conversas.js dá os itens); "Mudar o nome" troca o texto por um campo no lugar dele */
  function renomear(p) {
    const alvo = el.querySelector('[data-pj="' + CSS.escape(p.id) + '"], [data-cv="' + CSS.escape(p.id) + '"] > a'); if (!alvo) return;
    const i = document.createElement("input"); i.className = "sb-nome"; i.value = p.name; i.maxLength = 60; i.setAttribute("aria-label", "Nome"); i.spellcheck = false;
    editando = p.id; alvo.hidden = true; alvo.style.display = "none"; alvo.parentNode.insertBefore(i, alvo); i.focus(); i.select();
    let fim = false;
    const sai = async (grava) => {
      if (fim) return; fim = true; const n = i.value.replace(/\s+/g, " ").trim(); editando = null;
      if (!grava || !n || n === p.name) { paint(); return; }
      const repetido = C.ehProjeto(p) && C.projetos().some((x) => x !== p && x.name.toLowerCase() === n.toLowerCase());
      const antes = p.name; if (!repetido) p.name = n; paint();
      try { if (repetido) throw new Error("Já existe um projeto com esse nome."); await D.core.update(p.id, { name: n }); }
      catch (e) { p.name = antes; paint(); if (g.Hz && g.Hz.toast) g.Hz.toast(esc((e && e.message) || "Não consegui mudar o nome.")); }
    };
    i.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); sai(true); } else if (e.key === "Escape") { e.preventDefault(); sai(false); } });
    i.addEventListener("blur", () => sai(true));
  }
  if (g.ArmesMenu) g.ArmesMenu.on(el, "[data-cv], .sb-pj__r", (alvo) => {
    const b = alvo.querySelector("[data-pj]"), p = D.get(alvo.dataset.cv || (b && b.dataset.pj)); return p && C.menu(p, { renomear });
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
