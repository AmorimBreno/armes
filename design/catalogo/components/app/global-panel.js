/* Armes · Chat global (fora dos projetos). Requer: app/app-data.js, app/core-link.js (AD.core.global, AD.global), harness.js (Hz).
   Não é o chat de um projeto: cada projeto tem o seu chefe (o chat do projeto, global-chat.js). O chat global consulta os chefes
   para responder sobre o estado dos projetos e só repassa uma instrução a um chefe depois de o usuário confirmar.

   ArmesGlobal.button()        -> HTML do botão "Chat global" (o app põe no topo de TODAS as telas: projetos, projeto, whiteboard, configurações)
   ArmesGlobal.toggle(opener)  -> abre/fecha o painel por cima da tela atual (não troca de rota); opener recebe o foco ao fechar
   ArmesGlobal.open(opener) / close() / isOpen()
   Atalho: G (fora de campos de texto), ligado pelo app.js. Esc fecha. O painel é um só (montado em #app, fora de #screen):
   a conversa, o rascunho e a rolagem continuam iguais ao trocar de tela. Cartão curto com o estado dos projetos no começo da conversa. */
(function (g) {
  "use strict";
  const AD = g.AppData;
  if (!AD) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ico = (n, s) => (g.ArmesIcons ? g.ArmesIcons.svg(n, { size: s || 20 }) : "");
  /* o Armes é o blob preto (o orquestrador): decorativo, o nome vem do texto ao lado */
  const armesBlob = (size) => (g.Hz && g.Hz.blobHTML ? '<span class="gp-blob" aria-hidden="true">' + g.Hz.blobHTML("ink", { size, chief: true, label: "Armes" }) + "</span>" : ico("chat", 20));
  const usd = (n) => "US$ " + (+n || 0).toFixed(n > 0 && n < 0.01 ? 4 : 2).replace(".", ",");
  /* selo do cartão. Bancadas: o status do projeto, como antes. Chat simples (o cartão traz "conversa"): o status fica "running"
     mesmo com o chat parado, então o selo diz só "Trabalhando" ou "Parado", nunca "Em andamento". Trabalhando vem do "ocupado"
     de GET /api/projects que a vigia do core-link guarda (o mesmo ponto da barra lateral, mais novo que o cartão); sem ele,
     do próprio cartão (conversa.ocupada). */
  const STATUS = { draft: ["draft", "Rascunho"], running: ["running", "Em andamento"], waiting: ["waiting", "Aguardando você"], done: ["done", "Concluído"], archived: ["skipped", "Arquivado"] };
  /* custo do projeto: o vivo (core-link atualiza a cada turno) quando a tela conhece o projeto; senão o do cartão */
  function custoVivo(p) { const v = AD.get && AD.get(p.id); return v && v.cost && typeof v.cost.total === "number" ? Math.max(v.cost.total, +p.custo || 0) : p.custo; }
  function estado(p) {
    if (p.arquivado) return STATUS.archived;
    if (!p.conversa) return STATUS[p.status] || STATUS.draft;
    const vivo = AD.core && AD.core.busy && AD.get && AD.get(p.id);
    return (vivo ? AD.core.busy(p.id) : p.conversa.ocupada) ? ["running", "Trabalhando"] : ["paused", "Parado"];
  }
  const pill = (p) => { const x = estado(p); return g.Hz && g.Hz.pill ? g.Hz.pill(x[0], x[1]) : "<span>" + x[1] + "</span>"; };
  const SUGG = ["Como estão os projetos?", "O que está esperando por mim?", "Quanto já gastei?"];
  const STICK = 48;

  let root = null, log = null, input = null, sendBtn = null, stopBtn = null, noteEl = null, whereEl = null, suggEl = null;
  const st = { open: false, opener: null, loaded: false, stick: true, err: null, settle: 0, els: new Map() };

  function build() {
    if (root) return root;
    const host = document.getElementById("app") || document.body;
    root = document.createElement("section");
    root.className = "gp";
    root.id = "gp";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "false");
    root.setAttribute("aria-labelledby", "gp-t");
    root.setAttribute("aria-describedby", "gp-d");
    root.inert = true;
    root.innerHTML =
      '<header class="gp-head"><span class="gp-ico" aria-hidden="true">' + armesBlob(34) + "</span>" +
      '<div class="gp-title"><strong id="gp-t">Armes</strong><span id="gp-d">Fora dos projetos. Consulta os chefes de cada projeto.</span></div>' +
      '<button class="gp-stop" type="button" data-gp-stop hidden aria-label="Parar a resposta do Armes">' + ico("stop", 16) + "<span>Parar</span></button>" +
      '<button class="gp-ib" type="button" data-gp-close aria-label="Fechar o Armes" title="Fechar (Esc)">' + ico("close", 20) + "</button></header>" +
      '<p class="gp-where" data-where hidden></p>' +
      '<div class="gp-log" role="log" aria-live="polite" aria-label="Conversa com o Armes" tabindex="0" data-log></div>' +
      '<div class="gp-note" data-note role="status" hidden></div>' +
      '<div class="gp-sugg" role="group" aria-label="Sugestões para o Armes" data-sugg></div>' +
      '<form class="gp-comp" data-form><label class="gp-vh" for="gp-in">Mensagem para o Armes</label>' +
      '<textarea id="gp-in" rows="1" placeholder="Pergunte sobre os projetos" data-in></textarea>' +
      '<button class="gp-send" type="submit" data-send aria-label="Enviar ao Armes" disabled>' + ico("send", 20) + "</button></form>";
    host.appendChild(root);
    const $ = (s) => root.querySelector(s);
    log = $("[data-log]"); input = $("[data-in]"); sendBtn = $("[data-send]"); stopBtn = $("[data-gp-stop]"); noteEl = $("[data-note]"); whereEl = $("[data-where]"); suggEl = $("[data-sugg]");
    log.addEventListener("scroll", () => { st.stick = log.scrollHeight - log.scrollTop - log.clientHeight < STICK; }, { passive: true });
    input.addEventListener("input", fit);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); } });
    $("[data-form]").addEventListener("submit", (e) => { e.preventDefault(); send(input.value); });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); close(); return; }
      /* Tab circula dentro do painel (o painel fica no fim da página: sem isso, o Tab seguinte voltaria para a tela de baixo
         e "Fechar" só seria alcançado depois de percorrer a tela inteira) */
      if (e.key !== "Tab") return;
      const f = [...root.querySelectorAll('button, textarea, a[href], [tabindex="0"]')].filter((x) => !x.disabled && !x.hidden && x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    root.addEventListener("click", onClick);
    AD.on("global", onGlobal);
    AD.on("conn", () => { if (st.open) paint(); });
    AD.on("projects", () => { if (st.open) render(); });   // 1ª carga terminou: o cartão deixa de dizer "Carregando…"
    /* um projeto começou ou parou de trabalhar: o selo do cartão acompanha (os mesmos avisos do ponto da barra lateral;
       render() só troca o cartão se o HTML mudou) */
    ["equipe", "messages", "bench", "usage"].forEach((k) => AD.on(k, () => { if (st.open) render(); }));
    g.addEventListener("hashchange", () => { if (st.open) where(); });
    return root;
  }

  /* ── desenho ── */
  function cardHTML() {
    const G = AD.global || {}, list = (G.projetos || []).filter((p) => !p.arquivado);
    const pends = Array.isArray(G.pendencias) ? G.pendencias : [];
    /* antes da 1ª carga, lista vazia não quer dizer "nenhum projeto": diz que está carregando (ou que a conexão caiu) */
    const down = !(AD.core && AD.core.global) || (AD.conn && AD.conn.state === "down");
    const cedo = !list.length && (!AD.ready || !G.loaded);
    const rows = list.length
      ? "<ul>" + list.map((p) => '<li><span class="gp-card__n" title="' + esc(p.nome) + '">' + esc(p.nome) + "</span>" + pill(p) +
          '<span class="gp-card__m">' + (p.pendencias ? p.pendencias + (p.pendencias === 1 ? " pendência" : " pendências") + " · " : "") + '<span class="gp-num">' + usd(custoVivo(p)) + "</span></span></li>").join("") + "</ul>"
      : cedo && down ? '<p class="gp-card__e">Os projetos aparecem aqui quando a conexão com o núcleo voltar.</p>'
      : cedo ? '<p class="gp-card__e" aria-busy="true">Carregando os projetos…</p>'
      : '<p class="gp-card__e">Nenhum projeto ainda. Crie um em Novo projeto.</p>';
    const TIPO_P = { cartao: "Ação pendente", parada: "Execução parada", suposicao_alto_custo: "Suposição de alto custo", contrato: "Aguardando contrato" };
    const pendCard = pends.length
      ? '<section class="gp-card gp-card--pend" aria-labelledby="gp-pend-t"><h3 id="gp-pend-t">O que espera por você (' + pends.length + ')</h3><ul class="gp-pends">' +
          pends.slice(0, 8).map((it) =>
            '<li><button type="button" class="gp-pend" data-jump-proj="' + esc(it.projetoId) + '"><span class="gp-pend__top"><strong>' + esc(it.projetoNome) + '</strong><span class="gp-pend__tag">' + esc(TIPO_P[it.tipo] || "Pendente") + '</span></span><span class="gp-pend__tx">' + esc(it.titulo) + "</span></button></li>"
          ).join("") +
          "</ul></section>"
      : "";
    return '<section class="gp-card" aria-labelledby="gp-card-t"><h3 id="gp-card-t">Estado dos projetos agora</h3>' + rows + "</section>" + pendCard;
  }
  function askHTML(m) {
    const a = m.ask;
    const opts = Array.isArray(a.opts) ? a.opts.filter((x) => typeof x === "string" && x.trim()) : [];
    const extra = (a.resumo ? '<p class="gp-ask__done">' + esc(a.resumo) + "</p>" : "") +
      (a.detalhe ? '<details class="gp-ask__det"><summary>Ver detalhes</summary><pre>' + esc(a.detalhe) + "</pre></details>" : "");
    if (a.picked) return '<div class="gp-ask"><span class="gp-ask__q">' + esc(a.q || "") + "</span>" + extra + '<span class="gp-ask__done">' + (a.picked === "—" ? "Pergunta encerrada sem resposta." : "Você escolheu: <strong>" + esc(a.picked) + "</strong>") + "</span></div>";
    const qid = "gpq-" + esc(m.id);
    if (!opts.length) return '<div class="gp-ask"><span class="gp-ask__q" id="' + qid + '">' + esc(a.q || "") + "</span>" + extra + '<span class="gp-ask__done">Responda no chat para continuar.</span></div>';
    return '<div class="gp-ask"><span class="gp-ask__q" id="' + qid + '">' + esc(a.q || "") + "</span>" + extra + '<div class="gp-ask__acts" role="group" aria-labelledby="' + qid + '">' +
      opts.map((o, i) => '<button type="button" data-ans="' + esc(o) + '"' + ((a.recomendada ? o === a.recomendada : i === 0) ? ' class="is-primary"' : "") + ">" + esc(o) + "</button>").join("") + "</div></div>";
  }
  function msgHTML(m) {
    if (m.from === "me") return '<div class="gp-m__b">' + esc(m.t) + "</div>" + (m.failed ? '<span class="gp-m__err" role="alert">' + ico("warning", 14) + "<span>Não enviada. " + esc(m.error || "") + "</span></span>" : "");
    const body = m.system ? '<p class="gp-m__t is-sys">' + esc(m.t) + "</p>"
      : '<div class="gp-m__t md">' + (g.ArmesMarkdown ? g.ArmesMarkdown.render(tidy(m.t), { headings: false }) : "<p>" + esc(tidy(m.t)) + "</p>") + "</div>";
    return '<span class="gp-m__from">Armes</span>' + (m.t ? body : "") + (m.artefato && g.ArtefatoEmbed ? g.ArtefatoEmbed.cardHtml(m.artefato, { preview: true }) : "") + (m.ask ? askHTML(m) : "");
  }
  /* texto do núcleo para a tela: sem o id interno do projeto ("(p-armes)"), valor em reais/dólares com vírgula ("US$ 0,00")
     e sem o rótulo dobrado "Chefe: Chefe do projeto X" */
  function tidy(t) {
    return String(t || "")
      .replace(/\s*\((?:id:?\s*)?p-[a-z0-9][\w-]*\)/gi, "")
      .replace(/(US\$|R\$)\s?(\d+)\.(\d{2,4})(?!\d)/g, "$1 $2,$3")
      .replace(/\bChefe:\s*(Chefe do projeto)/g, "$1");
  }
  const sig = (m) => (m.t || "").length + "|" + (m.ask ? m.ask.picked || "" : "") + (m.failed ? "f" : "") + (m.local ? "l" : "");
  function render() {
    if (!root || !st.open) return;
    const G = AD.global || { messages: [] }, want = [];
    let card = log.querySelector(".gp-cardwrap");
    if (!card) { card = document.createElement("div"); card.className = "gp-cardwrap"; }
    const ch = cardHTML(); if (card._h !== ch) { card._h = ch; card.innerHTML = ch; }   // só redesenha se mudou (o log é aria-live)
    want.push(card);
    const alive = new Set();
    G.messages.forEach((m) => {
      alive.add(m);
      let el = st.els.get(m);
      if (!el || el._sig !== sig(m)) {
        const fresh = !el;
        if (!el) { el = document.createElement("div"); st.els.set(m, el); el._m = m; }
        el._sig = sig(m);
        el.className = "gp-m " + (m.from === "me" ? "gp-m--me" : "gp-m--ai") + (fresh && st.loaded ? " is-new" : "");
        el.innerHTML = msgHTML(m);
      }
      want.push(el);
    });
    st.els.forEach((el, m) => { if (!alive.has(m)) st.els.delete(m); });
    if (G.busy) { let t = log.querySelector(".gp-typing"); if (!t) { t = document.createElement("div"); t.className = "gp-typing"; t.setAttribute("role", "status"); t.textContent = "Consultando os chefes"; } want.push(t); log.setAttribute("aria-busy", "true"); }
    else log.removeAttribute("aria-busy");
    want.forEach((n, i) => { if (log.childNodes[i] !== n) log.insertBefore(n, log.childNodes[i] || null); });
    while (log.childNodes.length > want.length) log.lastChild.remove();
    if (st.stick) log.scrollTop = log.scrollHeight;
  }
  function paint() {
    if (!root) return;
    const G = AD.global || {}, core = AD.core && AD.core.global;
    stopBtn.hidden = !G.busy;
    let txt = "", lvl = "";
    if (!core) { lvl = "err"; txt = G.error || "Sem ligação com o núcleo do Armes."; }
    else if (st.err) { lvl = "err"; txt = st.err; }
    else if (AD.conn && AD.conn.state === "down") { lvl = "err"; txt = AD.conn.error || "Sem conexão com o núcleo do Armes."; }
    else if (AD.health && AD.health.semChave === true) { lvl = "info"; txt = "Sem a chave do OpenRouter, a IA não responde. Adicione a chave nas Configurações."; }
    noteEl.hidden = !lvl; noteEl.className = "gp-note" + (lvl ? " is-" + lvl : ""); noteEl.setAttribute("role", lvl === "err" ? "alert" : "status");
    noteEl.innerHTML = lvl ? ico(lvl === "err" ? "warning" : "info", 14) + "<span>" + esc(txt) + "</span>" : "";
    suggEl.innerHTML = (G.messages && G.messages.length ? [] : SUGG).map((s) => '<button type="button" data-s="' + esc(s) + '"' + (G.busy || !core ? " disabled" : "") + ">" + esc(s) + "</button>").join("");
    suggEl.hidden = !!(G.messages && G.messages.length);
    fit();
    render();
  }
  function where() {
    const m = (location.hash || "").match(/^#\/p\/([^/]+)\//), p = m && AD.get && AD.get(decodeURIComponent(m[1]));
    whereEl.hidden = !p;
    whereEl.innerHTML = p ? ico("info", 14) + "<span>Você está no projeto <strong>" + esc(p.name) + "</strong>. Aqui é o Armes, fora dos projetos; para falar só com o chefe deste projeto, use o chat do projeto.</span>" : "";
  }
  function fit() {
    if (!input) return;
    input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px";
    const G = AD.global || {};
    sendBtn.disabled = !input.value.trim() || !!G.busy || !(AD.core && AD.core.global);
  }

  /* ── ações ── */
  function send(text) {
    text = String(text || "").trim();
    const core = AD.core && AD.core.global, G = AD.global || {};
    if (!text || !core || G.busy) return;
    input.value = ""; st.err = null; st.stick = true; fit();
    core.send(text).catch((e) => { st.err = (e && e.message) || "Não consegui enviar."; paint(); });
    paint();
  }
  function onClick(e) {
    const t = e.target, core = AD.core && AD.core.global;
    let x;
    if ((x = t.closest("[data-gp-close]"))) { close(); return; }
    if ((x = t.closest("[data-jump-proj]"))) {
      const pid = x.dataset.jumpProj;
      close();
      if (pid) location.hash = "#/p/" + encodeURIComponent(pid) + "/chat";
      return;
    }
    if ((x = t.closest("[data-s]"))) { send(x.dataset.s); return; }
    if ((x = t.closest("[data-gp-stop]")) && core) { x.disabled = true; core.stop().then(() => { x.disabled = false; }, () => { x.disabled = false; }); return; }
    if ((x = t.closest("[data-ans]")) && core) {
      const el = x.closest(".gp-m"), m = el && el._m; if (!m) return;
      x.closest(".gp-ask__acts").querySelectorAll("button").forEach((b) => { b.disabled = true; });
      st.stick = true;
      core.decide(m, x.dataset.ans).then(() => { input.focus({ preventScroll: true }); }, (err) => { st.err = (err && err.message) || "Não consegui enviar a resposta."; paint(); });
    }
  }
  function onGlobal(d) {
    if (!root) return;
    if (d && d.kind === "message" && d.msg && d.msg.from === "ai") st.err = null;
    paint();
  }

  /* ── abrir e fechar (por cima da tela atual; a rota não muda) ── */
  function syncBtns() {
    document.querySelectorAll("[data-global-btn]").forEach((b) => {
      b.setAttribute("aria-expanded", String(st.open));
      b.setAttribute("aria-label", st.open ? "Fechar o Armes" : "Abrir o Armes (chat fora dos projetos)");
      b.title = (st.open ? "Fechar o Armes" : "Armes: pergunte sobre todos os projetos") + " (G)";
    });
  }
  /* texto pronto no campo (ex.: "vamos criar uma bancada que é responsável por: "); o cursor fica no fim para o usuário continuar */
  function prefill(t) {
    if (!t || !input) return;
    input.value = t; input.dispatchEvent(new Event("input", { bubbles: true })); fit();
    input.focus({ preventScroll: true }); input.setSelectionRange(t.length, t.length);
  }
  function open(opener, text) {
    build();
    if (st.open) { if (text) prefill(text); else input.focus({ preventScroll: true }); return; }
    st.open = true; st.opener = opener || (root.contains(document.activeElement) ? null : document.activeElement);
    clearTimeout(st.settle);
    root.inert = false; root.classList.add("is-open"); hostOn(true);
    where(); syncBtns(); paint();
    const core = AD.core && AD.core.global;
    if (core) core[st.loaded ? "refresh" : "open"]().then(() => { st.loaded = true; paint(); });
    if (text) prefill(text);
    setTimeout(() => { if (st.open) { input.focus({ preventScroll: true }); if (text) input.setSelectionRange(input.value.length, input.value.length); } }, 30);
  }
  function close(force) {
    if (!root || !st.open) return;
    const had = force === true || root.contains(document.activeElement) || document.activeElement === document.body;
    st.open = false; root.classList.remove("is-open"); root.inert = true; hostOn(false); syncBtns();
    const back = st.opener && st.opener.isConnected ? st.opener : document.querySelector("[data-global-btn]");
    if (had && back && back.focus) back.focus({ preventScroll: true });
  }
  /* #app.gp-on: em janela larga a tela encolhe para o painel caber ao lado (global-panel.css) */
  /* o aviso "armes" deixa o chat do projeto (chat-view.js) fechar o painel da direita quando não há espaço para os dois */
  function hostOn(v) { const h = document.getElementById("app"); if (h) h.classList.toggle("gp-on", v); if (AD.emit) AD.emit("armes", { open: v }); }
  function toggle(opener) { st.open ? close() : open(opener); }
  function button() {
    return '<button class="gp-btn" type="button" data-global-btn aria-controls="gp" aria-expanded="' + st.open + '" aria-keyshortcuts="G" aria-label="' + (st.open ? "Fechar o Armes" : "Abrir o Armes (chat fora dos projetos)") + '" title="Armes: pergunte sobre todos os projetos (G)">' + armesBlob(32) + "<span>Armes</span></button>";
  }
  /* o botão é desenhado por cada tela (app.js); um clique em qualquer um deles abre ou fecha o painel */
  document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("[data-global-btn]"); if (b) { e.preventDefault(); toggle(b); } });
  /* Esc também fecha com o foco fora do painel (ex.: a tela de baixo trocou e o foco foi para ela), se nada mais tratou a tecla */
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !st.open || e.defaultPrevented) return;
    const a = document.activeElement;
    if (a && a !== document.body && a.closest && a.closest("[role=dialog], [aria-modal=true], .pop, [data-sc]") && !root.contains(a)) return;
    close(true);
  });

  g.ArmesGlobal = { button, open, close, toggle, isOpen: () => st.open, syncButtons: syncBtns };
})(window);
