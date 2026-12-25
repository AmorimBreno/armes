/* Armes · casca do app (protótipo). Rotas por hash:
   #/ · #/new · #/p/<id>/chat · #/p/<id>/board · #/settings · #/rascunho (o whiteboard solto, guardado até apagar: draft-store.js)
   Consome ChatView, BoardApp, GlobalChat, DiagramEmbed pelo contrato (components/app/CONTRATO.md); se faltar, mostra aviso. */
(function () {
  const { ico, esc, pill, blobHTML, TYPES, toast } = Hz;
  const D = window.AppData;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const screen = $("#screen"), live = $("#live");
  const usd = (n) => "US$ " + (+n || 0).toFixed(D.live && n > 0 && n < 0.01 ? 4 : 2).replace(".", ",");   // gasto real pequeno (frações de centavo) aparece com 4 casas
  const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const go = (h) => { location.hash = h; };

  let cleanup = [];            // desmontagem da tela atual
  let proj = null;             // projeto aberto { id, p, view, ... }
  let pops = {};               // popovers abertos { chave: { close(refocus), el } }
  let firstChat = null;        // id do projeto recém-criado: foca o composer
  let chatOpen = true;         // estado do chat flutuante no whiteboard (sobrevive à troca de tela)

  /* ───────── utilidades ───────── */
  const setTitle = (t) => { document.title = t + " · Armes"; live.textContent = t; };
  function missing(host, nome, tag) {
    host.insertAdjacentHTML("beforeend", `<div class="missing${tag ? " missing--tag" : ""}" role="status"><b>${esc(nome)} ainda não está disponível</b>${tag ? "" : "<p>Não consegui montar esta parte da tela. O resto do app continua funcionando; recarregue a janela (Ctrl+R) para tentar de novo.</p>"}</div>`);
  }
  function safeMount(host, nome, fn, tag) {
    try { const r = fn(); if (r) return r; } catch (e) { console.error(nome, e); }
    missing(host, nome, tag); return null;
  }
  function closePops(except, refocus) { Object.keys(pops).forEach((k) => { if (k !== except) pops[k].close(refocus); }); }
  const iconBtn = (id, name, label, extra) => `<button class="ico-btn ico-btn--lg" type="button" id="${id}" aria-label="${label}" ${extra || ""}>${ico(name, 22)}</button>`;
  /* tema efetivo (claro/escuro) e botão do topo: o ícone e o rótulo dizem o tema de agora e o que o clique faz */
  const effTheme = () => { const t = document.documentElement.dataset.theme; return t === "dark" || t === "light" ? t : (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); };
  const themeLabel = () => (effTheme() === "dark" ? "Tema escuro. Alternar para o claro" : "Tema claro. Alternar para o escuro");
  /* botão do chat global (global-panel.js) e de tema no topo: só sem a barra lateral (ela já tem "Conversa com o Armes" e o tema) */
  const gBtn = () => (window.ArmesGlobal && !window.ArmesSidebar ? ArmesGlobal.button() : "");
  const themeBtn = () => window.ArmesSidebar ? "" : `<button class="ico-btn ico-btn--lg" type="button" data-theme-toggle aria-label="${themeLabel()}" title="${themeLabel()}">${ico(effTheme() === "dark" ? "moon" : "sun", 22)}</button>`;
  function paintThemeBtns() {
    const dark = effTheme() === "dark";
    $$("[data-theme-toggle]").forEach((b) => { const l = themeLabel(); b.setAttribute("aria-label", l); b.title = l; b.innerHTML = ico(dark ? "moon" : "sun", 22); });
  }

  /* ───────── roteador ───────── */
  function parse() {
    let h;
    try { h = decodeURIComponent(location.hash.replace(/^#/, "") || "/"); } catch (e) { return { name: "error", kind: "route" }; } // endereço malformado (%E0%A4%A)
    h = h.replace(/\?.*$/, "").replace(/\/+$/, "") || "/";
    let m;
    if (h === "/") return { name: "home" };
    if (h === "/inicio") return { name: "inicio" };
    if (h === "/new") return { name: "new" };
    if (h === "/settings") return { name: "settings", tab: "geral" };
    if ((m = h.match(/^\/settings\/(geral|modelos|skills|ferramentas|tecnicas|bancadas)$/))) return { name: "settings", tab: m[1] };
    if (h === "/rascunho") return { name: "draft" };
    if ((m = h.match(/^\/p\/([^/]+)\/(chat|board)$/))) return { name: "project", id: m[1], view: m[2] };
    if ((m = h.match(/^\/p\/([^/]+)$/))) return { name: "redirect", to: "#/p/" + encodeURIComponent(m[1]) + "/chat" };
    return { name: "error", kind: "route" };
  }
  function teardown() { cleanup.splice(0).forEach((f) => { try { f(); } catch (e) { console.error(e); } }); pops = {}; }
  /* tela de onde a pessoa veio (o endereço da tela montada antes desta): "Cancelar" e Esc em #/new voltam para lá */
  let rotaAtual = null, rotaAnterior = null;
  /* núcleo com os cinco níveis do chat simples ("niveis" em /api/versao) */
  const comNiveis = () => !!(D.core && D.core.temNiveis && D.core.temNiveis());
  /* modo real (core-link.js): até a primeira carga do núcleo, nenhuma tela de dados abre; mostra só o estado da ligação */
  let gated = false;
  function gateScreen() {
    closePops(); teardown(); proj = null; gated = true;
    const down = D.conn && D.conn.state === "down", fatal = down && D.conn.fatal && D.core && D.core.restartCore;
    setTitle(fatal ? "O núcleo parou" : down ? "Sem conexão com o núcleo" : "Conectando");
    $("#app").dataset.route = "error";
    /* fatal = o núcleo parou de vez (ou não subiu): "Tentar de novo" não adianta; reiniciar o núcleo ou fechar o app.
       Sem ser fatal (núcleo não respondeu agora): "Tentar de novo" pede a carga outra vez. Título e texto não repetem a mesma frase. */
    const detail = down ? String(D.conn.error || "").replace(/^Não consegui falar com o núcleo do Armes\.\s*/, "") : "";
    const h1 = fatal ? "O núcleo do Armes parou" : down ? "Não consegui falar com o núcleo do Armes" : "Conectando ao núcleo do Armes";
    const txt = fatal ? (/não subiu/.test(detail) ? "Ele não subiu quando o app abriu." : "Ele caiu, foi reiniciado uma vez sozinho e caiu de novo.") + " Os projetos e o histórico ficam guardados no computador."
      : down ? (detail ? esc(detail) + " " : "") + "Os projetos ficam guardados no computador e voltam assim que o núcleo responder." : "Carregando os seus projetos.";
    const acts = fatal ? `<button class="fpill fpill--ink" type="button" id="gate-restart">${ico("retry", 18)} Reiniciar o núcleo</button>${D.core.quitApp ? `<button class="fpill" type="button" id="gate-quit">${ico("close", 18)} Fechar o Armes</button>` : ""}`
      : down ? `<button class="fpill fpill--ink" type="button" id="gate-retry">${ico("retry", 18)} Tentar de novo</button>` : "";
    screen.innerHTML = `<main class="errscr" id="main" tabindex="-1" aria-busy="${down ? "false" : "true"}"><span class="ico">${ico(down ? "warning" : "server", 28)}</span><h1>${h1}</h1><p id="gate-p">${txt}</p><p class="errscr__err" id="gate-err" role="alert" hidden></p>${acts ? `<div class="errscr__acts">${acts}</div>` : ""}</main>`;
    const b = $("#gate-retry"); if (b) b.onclick = () => { D.core.boot(); };
    const rs = $("#gate-restart"); if (rs) rs.onclick = () => restartCore(rs, $("#gate-err"));
    const q = $("#gate-quit"); if (q) q.onclick = () => D.core.quitApp();
    $("#main").focus({ preventScroll: true });
  }
  /* "Reiniciar o núcleo": o botão fica ocupado; se não voltar, a mensagem diz o que fazer (a janela recarrega sozinha se o endereço mudou) */
  async function restartCore(btn, errEl) {
    if (!D.core || !D.core.restartCore || btn.disabled) return;
    btn.disabled = true; btn.setAttribute("aria-busy", "true"); const old = btn.innerHTML; btn.innerHTML = '<span class="spin"></span> Reiniciando o núcleo';
    if (errEl) errEl.hidden = true;
    const r = await D.core.restartCore();
    if (r && r.ok) { if (r.reload) return; if (btn.isConnected) { btn.disabled = false; btn.removeAttribute("aria-busy"); btn.innerHTML = old; } toast("Núcleo reiniciado."); return; }
    if (!btn.isConnected) return;
    btn.disabled = false; btn.removeAttribute("aria-busy"); btn.innerHTML = old;
    if (errEl) { errEl.innerHTML = `${ico("warning", 16)}<span>Não consegui reiniciar o núcleo. Feche e abra o Armes.</span>`; errEl.hidden = false; }
    btn.focus({ preventScroll: true });
  }
  /* núcleo parado de vez com o app já aberto numa tela: aviso fixo (não derruba a tela de agora) com as mesmas duas saídas */
  function deadBar() {
    const fatal = D.ready && D.conn && D.conn.fatal && D.core && D.core.restartCore;
    let bar = $("#core-dead");
    if (!fatal) { if (bar) bar.remove(); return; }
    if (bar) return;
    bar = document.createElement("div"); bar.id = "core-dead"; bar.className = "deadbar"; bar.setAttribute("role", "alert");
    bar.innerHTML = `<span class="deadbar__ico">${ico("warning", 18)}</span><div class="deadbar__t"><strong>O núcleo do Armes parou</strong><span id="dead-err">Ele caiu, foi reiniciado uma vez sozinho e caiu de novo. Nada do que já estava salvo se perdeu.</span></div><div class="deadbar__acts"><button class="fpill fpill--ink" type="button" id="dead-restart">${ico("retry", 16)} Reiniciar o núcleo</button>${D.core.quitApp ? `<button class="fpill" type="button" id="dead-quit">Fechar o Armes</button>` : ""}</div>`;
    $("#app").appendChild(bar);
    $("#dead-restart").onclick = () => restartCore($("#dead-restart"), null).then(() => { const e = $("#dead-err"); if (e && D.conn && D.conn.fatal) e.textContent = "Não consegui reiniciar o núcleo. Feche e abra o Armes."; });
    const q = $("#dead-quit"); if (q) q.onclick = () => D.core.quitApp();
  }
  D.on("conn", () => { deadBar(); if (!D.ready) { if (parse().name !== "draft") gateScreen(); } else if (gated) { gated = false; render(); } });
  function render() {
    if (!D.ready && parse().name !== "draft") return gateScreen();   // o Rascunho não depende do núcleo: abre mesmo sem ele
    gated = false;
    const r = parse();
    if (r.name === "redirect") { history.replaceState(null, "", r.to); return render(); }
    if (r.name === "home") { const u = ultimoProjeto(); history.replaceState(null, "", u ? "#/p/" + encodeURIComponent(u.id) + "/chat" : "#/inicio"); return render(); }
    if (r.name === "project" && proj && proj.id === r.id && D.get(r.id) && screen.querySelector(".pbody")) { closePops(); return projectView(r.view, true); }
    if (r.name === "settings" && stTab && screen.querySelector("#st-tabs")) return stTab(r.tab, true);   // troca de aba sem remontar a tela
    closePops(); teardown(); proj = null;
    if (location.hash !== rotaAtual) { rotaAnterior = rotaAtual; rotaAtual = location.hash; }
    $("#app").dataset.route = r.name;
    screen.innerHTML = ""; screen.classList.remove("is-in"); void screen.offsetWidth; screen.classList.add("is-in");
    try { ({ inicio: startScreen, new: newScreen, settings: settingsScreen, draft: draftScreen, project: projectScreen, error: errorScreen }[r.name])(r); }
    catch (e) { // uma tela que quebra não pode deixar a janela em branco: limpa o que ela montou e mostra o aviso
      console.error(e); try { teardown(); } catch (e2) { console.error(e2); } proj = null; screen.innerHTML = ""; errorScreen({ kind: "crash" });
    }
  }
  window.addEventListener("hashchange", render);

  /* ───────── tela de erro ───────── */
  function errorScreen(r) {
    const k = r.kind, proj404 = k === "project", crash = k === "crash", gone = false;
    setTitle(proj404 ? "Projeto não encontrado" : crash ? "Algo deu errado" : "Página não encontrada");
    $("#app").dataset.route = "error";
    screen.innerHTML = `<main class="errscr" id="main" tabindex="-1"><span class="ico">${ico("warning", 28)}</span><h1>${proj404 ? "Não encontrei esse projeto" : crash ? "Não consegui abrir esta tela" : "Essa página não existe"}</h1><p>${gone ? "Esse projeto foi criado na demonstração e ela não guarda nada: projetos criados aqui somem quando a janela é recarregada ou fechada. Crie o projeto de novo ou volte ao chat." : proj404 ? "Ele pode ter sido arquivado ou o endereço está incompleto." : crash ? "Aconteceu um erro ao montar a tela. Volte ao chat e tente de novo." : "O endereço não corresponde a nenhuma tela do app."}</p><div class="errscr__acts"><a class="fpill fpill--ink" href="#/">${ico("chevron-left", 18)} Voltar ao chat</a>${gone ? `<a class="fpill" href="#/new">${ico("plus", 18)} Novo projeto</a>` : ""}</div></main>`;
    $("#main").focus({ preventScroll: true });
  }

  /* ───────── início: o app abre direto num chat ─────────
     "#/" leva à conversa do último projeto aberto; sem projeto, à tela de início (#/inicio): uma caixa de texto no centro.
     Escrever ali cria o projeto (chat simples) com um nome tirado do pedido e manda o pedido como a primeira mensagem. */
  const ULTIMO = "armes.ultimo";
  function ultimoProjeto() {
    const ok = (p) => p && !p.archived && !p.draft;
    let id = null; try { id = localStorage.getItem(ULTIMO); } catch (e) {}
    const p = id && D.get(id);
    return ok(p) ? p : D.projects.find(ok) || null;
  }
  /* "quero uma loja de plantas com carrinho" → "Loja de plantas com carrinho" (até ~40 letras, sem repetir nome).
     Pula saudações ("Olá!", "Oi, tudo bem?") e marcadores de lista ("1.", "-"), corta só no fim de uma frase de verdade
     (não em "Sr.", "2.0" nem "www.site.com"), troca um endereço pelo último pedaço dele e tira as maiúsculas de um texto todo gritado. */
  const SAUDACAO = /^(?:ol[áa]+|oi+|opa|e a[íi]|hey|hello|hi|bom dia|boa tarde|boa noite|tudo bem|tudo bom)(?![\p{L}\d])[\s,!.?…]*/iu;
  const PEDIDO = /^(?:eu |por favor,? )?(?:quero|queria|gostaria de|preciso de|preciso|vamos|bora|crie|criar|cria|faça|faca|fazer|faz|desenvolva|desenvolver|construa|construir|monte|montar|me ajude a|me ajuda a|ajude a|você pode|vc pode|pode|poderia|(?:o )?que (?:você|vc) acha de|que (?:você|vc))[\s,:]+/iu;
  const ARTIGO = /^(?:um|uma|uns|umas|o|a|os|as)\s+/i;
  const ABREV = /(?:^|\s)(?:sr|sra|srta|dr|dra|prof|profa|eng|ex|etc|vs|obs|av|pág|cap|n|nº|no)$/i;
  function nomeDoPedido(t) {
    let txt = String(t).replace(/\r/g, "")
      .replace(/^[ \t]*(?:\d{1,3}[.)]|[-*•–])[ \t]+/gm, "")   // "1. Tela de login" → "Tela de login"
      .replace(/\b(?:https?:\/\/|www\.)[^\s]+/gi, (u) => {     // "https://github.com/usuario/repo" → "repo"
        const partes = u.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/[/?#.,;:!]+$/, "").split(/[/?#]/).filter(Boolean);
        return partes.length > 1 ? partes[partes.length - 1] : partes[0] || "";
      }).trim();
    for (let i = 0; i < 3 && SAUDACAO.test(txt); i++) txt = txt.replace(SAUDACAO, "");
    let s = (txt.split("\n").map((l) => l.trim()).find(Boolean) || "").replace(/\s+/g, " ");
    const fim = /[.!?…]+(?=\s|$)/g; let m;
    while ((m = fim.exec(s))) {
      const antes = s.slice(0, m.index);
      if (m[0] === "." && (ABREV.test(antes) || /(?:^|\s)\S$/.test(antes))) continue;   // "Sr." e "a." não terminam a frase
      s = antes; break;
    }
    for (let i = 0; i < 5; i++) { const n = s.replace(PEDIDO, "").replace(ARTIGO, ""); if (n === s) break; s = n; }
    s = s.replace(/[\s,;:–-]+$/, "").trim();
    if (/\p{Lu}.*\s.*\p{Lu}/u.test(s) && s === s.toUpperCase()) s = s.toLowerCase();   // "QUERO UM SISTEMA" → "Sistema"
    if (s.length > 40) s = s.slice(0, 40).replace(/\s+\S*$/, "");
    s = (s || "Novo projeto").replace(/^./, (c) => c.toUpperCase());
    const usado = (n) => D.projects.some((p) => p.name.toLowerCase() === n.toLowerCase());
    let n = s, i = 2; while (usado(n)) n = s + " " + i++;
    return n;
  }
  /* a mensagem do núcleo às vezes já termina em "Tente de novo.": a tela acrescenta a sua frase sem repetir */
  const semTenteDeNovo = (m) => String(m || "").replace(/\s*Tente de novo\.?\s*$/i, "").trim();
  function startScreen() {
    setTitle("Novo projeto");
    screen.innerHTML = `<main class="ini" id="main" tabindex="-1" aria-label="Começar um projeto"><div class="ini__c">
      <h1 class="ini__t">O que vamos construir?</h1>
      <form class="ini__box" id="ini-f" novalidate><textarea id="ini-q" rows="3" maxlength="4000" placeholder="Descreva o projeto ou a primeira tarefa. O chefe começa por ela." aria-label="Primeira mensagem do projeto"></textarea>
        <div class="ini__row"><span class="ini__hint">Enter envia, Shift+Enter quebra linha</span><button class="ini__send" type="submit" id="ini-go" aria-label="Começar o projeto" disabled>${ico("send", 18)}</button></div></form>
      <p class="ini__err" id="ini-err" role="alert" hidden></p>
      <p class="ini__alt"><a href="#/new">${comNiveis() ? "Mais opções: nome, plataformas e modo de trabalho" : "Mais opções: plataformas e nível de verificação"}</a>${D.live ? ` · <button type="button" id="open-folder" aria-expanded="false" aria-controls="open-folder-box">Abrir uma pasta que já tem código</button>` : ""}</p>
      <form class="of-card" id="open-folder-box" hidden novalidate><div class="of-card__h"><strong>Abrir uma pasta que já tem código</strong><button type="button" class="ico-btn" id="of-close" aria-label="Fechar">${ico("close", 16)}</button></div><p class="of-card__sub">Abre em modo somente leitura: o Armes não muda seu código nem o .git. Ele só cria a pasta .armes/ (com uma cópia de segurança dos arquivos) e põe .armes/ e .scratch/ no .gitignore. Você confirma a confiança antes de liberar edições ou comandos.</p><div class="of-card__row"><label class="of-card__f"><span>Caminho da pasta</span><input class="field mono" id="of-dir" placeholder="Ex.: C:\\Users\\voce\\Projects\\meu-app" autocomplete="off" required></label><label class="of-card__f of-card__f--sm"><span>Nome (opcional)</span><input class="field" id="of-name" maxlength="60" placeholder="Usa o nome da pasta" autocomplete="off"></label></div><p class="of-card__err" id="of-err" role="alert" hidden></p><div class="of-card__acts"><button class="btn btn--primary" type="submit" id="of-go">Abrir em modo somente leitura</button><button class="btn btn--ghost" type="button" id="of-cancel">Cancelar</button></div></form>
      <p class="demo-note" id="demo-note" hidden></p></div></main>`;
    const q = $("#ini-q"), goBtn = $("#ini-go"), err = $("#ini-err");
    if (D.live) {   // sem chave ou sem núcleo: o aviso fica embaixo da caixa
      const note = $("#demo-note");
      const paintNote = () => {
        const down = D.conn && D.conn.state === "down", h = D.health, demo = h && h.semChave === true;
        note.hidden = !down && !demo;
        note.classList.toggle("demo-note--warn", !!down);
        note.innerHTML = down ? `${ico("warning", 16)}<span>${esc(D.conn.error || "Sem conexão com o núcleo do Armes.")}</span>`
          : demo ? `${ico("info", 16)}<span>Sem a chave do OpenRouter, a IA não responde. <a class="demo-note__go" href="#/settings">Adicionar chave</a></span>` : "";
      };
      paintNote(); cleanup.push(D.on("health", paintNote), D.on("conn", paintNote));
    }
    const fit = () => { q.style.height = "auto"; q.style.height = Math.min(320, q.scrollHeight) + "px"; goBtn.disabled = !q.value.trim(); };
    q.addEventListener("input", () => { err.hidden = true; fit(); });
    q.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#ini-f").requestSubmit(); } });
    let dead = false; cleanup.push(() => { dead = true; });
    $("#ini-f").addEventListener("submit", async (e) => {
      e.preventDefault();
      const texto = q.value.trim(); if (!texto || goBtn.disabled) return;
      goBtn.disabled = true; q.readOnly = true; goBtn.setAttribute("aria-busy", "true"); goBtn.innerHTML = '<span class="spin"></span>';
      try {
        const p = await D.create({ name: nomeDoPedido(texto), kind: "web", plataformas: [], verificacao: "equilibrada", incluirProduto: true, modo: "conversa", nivel: "medio" });
        if (dead) return;
        D.core.send(p.id, texto).catch(() => {});   // a mensagem aparece na hora e a resposta chega pelo chat
        firstChat = p.id; go("#/p/" + encodeURIComponent(p.id) + "/chat");
      } catch (x) {
        if (dead) return;
        q.readOnly = false; goBtn.removeAttribute("aria-busy"); goBtn.innerHTML = ico("send", 18); fit();
        err.textContent = semTenteDeNovo((x && x.message) || "Não consegui criar o projeto.") + " O texto continua aqui; tente de novo."; err.hidden = false;
      }
    });
    const ofBtn = $("#open-folder"), ofBox = $("#open-folder-box");
    if (ofBtn && ofBox) {
      const toggleOf = (show) => {
        ofBox.hidden = !show; ofBtn.setAttribute("aria-expanded", String(show));
        $("#of-err").hidden = true;
        if (show) $("#of-dir").focus({ preventScroll: true });
      };
      ofBtn.onclick = () => toggleOf(ofBox.hidden);
      ofBox.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); toggleOf(false); ofBtn.focus({ preventScroll: true }); } });
      $("#of-close").onclick = () => toggleOf(false);
      $("#of-cancel").onclick = () => toggleOf(false);
      ofBox.onsubmit = async (ev) => {
        ev.preventDefault();
        const dirVal = ($("#of-dir").value || "").trim(), nameVal = ($("#of-name").value || "").trim(), e2 = $("#of-err"), btn = $("#of-go");
        if (!dirVal) { e2.textContent = "Informe o caminho completo da pasta do projeto."; e2.hidden = false; $("#of-dir").focus(); return; }
        e2.hidden = true; btn.disabled = true; btn.setAttribute("aria-busy", "true");
        try {
          const r = await D.core.openFolder({ dir: dirVal, ...(nameVal ? { name: nameVal } : {}) });
          if (r && r.project && r.project.id) { firstChat = r.project.id; go("#/p/" + encodeURIComponent(r.project.id) + "/chat"); }
        } catch (x) {
          /* pasta que já é de um projeto (409): o aviso traz o nome; com ele, um botão leva direto ao projeto */
          const msg = (x && x.message) || "Não foi possível abrir essa pasta.", nm = /“([^”]+)”/.exec(msg), dono = nm && D.projects.find((p) => p.name === nm[1]);
          if (x && x.status === 409 && dono && !dono.archived) {
            e2.innerHTML = `Esta pasta já é do projeto “${esc(dono.name)}”. <a href="#/p/${encodeURIComponent(dono.id)}/chat">Abrir ${esc(dono.name)}</a>`;
          } else if (x && x.status === 409 && dono) {
            e2.innerHTML = `Esta pasta já é do projeto “${esc(dono.name)}”, que está arquivado. <a href="#/settings">Restaure-o nas Configurações</a>`;
          } else e2.textContent = msg;
          e2.hidden = false;
        }
        finally { if (btn.isConnected) { btn.disabled = false; btn.removeAttribute("aria-busy"); } }
      };
    }
    q.focus({ preventScroll: true });
  }

  /* ───────── novo projeto (ideia primeiro + chips opcionais de plataforma) ───────── */
  function newScreen() {
    setTitle("Novo projeto");
    const plats = D.PLATAFORMAS || [];
    const platChip = (pl) => `<label class="pchip" title="${esc(pl.desc)}"><input type="checkbox" name="pplat" value="${esc(pl.id)}"><span class="pchip__ic">${ico(pl.icone, 16)}</span><span class="pchip__tx"><b>${esc(pl.rotulo)}</b><small>${esc(pl.desc)}</small></span></label>`;
    const verOpts = [
      ["equilibrada", "Equilibrada", "Checagens automáticas e revisão independente por etapa. (Recomendada)"],
      ["forte", "Forte", "Conferência independente a cada tarefa e confirmação ao fim de cada etapa."],
      ["economica", "Econômica", "Checagens automáticas essenciais e menor gasto, sem revisão extra."],
    ];
    /* Cancelar e Esc voltam para a tela de onde a pessoa veio (em geral #/inicio); aberta direto, vão para #/inicio */
    const volta = rotaAnterior && !/^#\/new\b/.test(rotaAnterior) ? rotaAnterior : "#/inicio";
    screen.innerHTML = `<div class="top"><div class="top__l"><a class="pj-cbtn" id="cancel" href="${esc(volta)}">${ico("close", 16)} Cancelar</a></div><span></span><div class="top__r">${gBtn()}${themeBtn()}</div></div>
      <main class="nw" id="main" tabindex="-1" aria-label="Novo projeto"><div class="flowcard" id="flow">
        <section class="nstep is-on" data-step="1" aria-labelledby="s1"><div class="nstep__body"><div class="dots" aria-hidden="true"><span class="is-done"></span><span></span><span></span></div>
          <h2 id="s1">Comece pela ideia do projeto</h2>
          <p class="nstep__sub">Dê um nome, conte a ideia se quiser e marque as plataformas — ou deixe em branco para descobrir com o Armes.</p>
          <form class="formcol formcol--wide" id="nameform" novalidate>
            <label for="pname">Nome do projeto</label>
            <input class="field" id="pname" maxlength="60" autocomplete="off" placeholder="Ex.: Diário de viagem" aria-describedby="nhelp">
            <div id="nhelp"><p class="count" id="ncount">0 de 60</p></div>
            <label for="psum">O que você quer criar? <span class="tag">opcional</span></label>
            <textarea class="field sumtxt" id="psum" maxlength="600" placeholder="Em poucas linhas: o que é, para quem, e o que não pode faltar." aria-describedby="scount"></textarea>
            <p class="count" id="scount">0 de 600</p>
            <fieldset class="platset"><legend>Onde o produto vai rodar? <span class="tag">opcional · pode marcar mais de uma</span></legend>
              <div class="pchips" id="pplats">${plats.map(platChip).join("")}</div>
              <p class="plat-hint" id="plat-hint">Não sabe ainda? Deixe sem marcar: o chefe do projeto ajuda você a decidir na conversa.</p>
              <div class="ds-banner" id="pds-note" hidden>${ico("sparkle", 15)}<span><b>Design System compartilhado:</b> as plataformas visuais selecionadas vão compartilhar a mesma identidade, tokens e componentes.</span></div>
            </fieldset>
          </form></div>
          <div class="actions"><button class="btn btn--primary" type="submit" form="nameform">Continuar</button></div>
        </section>
        <section class="nstep" data-step="2" aria-labelledby="s2"><div class="nstep__body"><div class="dots" aria-hidden="true"><span class="is-done"></span><span class="is-done"></span><span></span></div>
          <h2 id="s2">Tudo certo para criar?</h2>
          <div class="sum"><div class="sum__col">
            <div class="sum__row"><span class="sum__k">Nome</span><strong id="sum-name"></strong></div>
            <div class="sum__row"><span class="sum__k">Plataformas</span><div id="sum-plats" class="sum-plats"></div></div>
            <div class="ds-banner" id="sum-ds" hidden>${ico("sparkle", 15)}<span>Design System único compartilhado entre as plataformas visuais.</span></div>
            <fieldset class="verset" id="verset"><legend class="sum__k">Nível de verificação inicial</legend>
              <div class="vopts" id="vopts">${verOpts.map(([id, nm, ds]) => `<label class="vopt"><input type="radio" name="pver" value="${id}"${id === "equilibrada" ? " checked" : ""}><span><b>${nm}</b><small>${ds}</small></span></label>`).join("")}</div>
            </fieldset>
          </div>
          <div class="sum__col"><fieldset class="verset"><legend class="sum__k">Como o chat trabalha</legend>
            <div class="vopts" id="mopts">
              <label class="vopt"><input type="radio" name="pmodo" value="conversa" checked><span><b>Chat simples</b><small>O chefe faz o trabalho e chama especialistas quando a tarefa é grande.</small></span></label>
              <label class="vopt"><input type="radio" name="pmodo" value="bancadas"><span><b>Bancadas</b><small>O fluxo antigo, com bancadas e fases.</small></span></label>
            </div>
          </fieldset>
          <div class="sum__row" id="bk-row" hidden><span class="sum__k" id="bk">Bancadas iniciais</span><div class="bpick-wrap"><ul class="chips" id="sum-benches" aria-labelledby="bk"></ul><div class="bpick" id="bpick" hidden></div></div></div></div>
          <p class="sum__k" style="margin:0;max-width:none">Ao criar, o projeto abre no chat. Você pode adicionar plataformas ou trocar o nível${comNiveis() ? "" : " de verificação"} a qualquer momento.</p></div></div>
          <div class="banner" id="err" hidden role="alert">${ico("warning", 16)}<div id="err-t"></div></div>
          <div class="actions"><button class="btn btn--ghost" id="b2" type="button">${ico("chevron-left", 18)} Voltar</button><button class="btn btn--primary" id="create" type="button">Criar projeto</button></div>
        </section>
        <section class="nstep" data-step="3" aria-labelledby="s3"><div class="born"><div class="born__stage" id="born-stage"></div><h2 id="s3">Projeto criado</h2><p id="born-p">Abrindo o chat do projeto.</p><button class="btn btn--primary" id="born-go" type="button">Abrir agora</button></div></section>
      </div></main>`;
    const st = { plataformas: [], type: "web", name: "", verificacao: "equilibrada", step: 1 };
    let timer = 0, swapT = 0, dead = false;
    cleanup.push(() => { dead = true; clearTimeout(timer); clearTimeout(swapT); });
    function step(n) {
      const next = $(`.nstep[data-step="${n}"]`); if (!next || n === st.step) return;
      clearTimeout(swapT);
      const cur = $(`.nstep[data-step="${st.step}"]`);
      $$(".nstep").forEach((s) => { if (s !== cur) s.classList.remove("is-on", "is-out"); });
      if (cur) { const shown = cur.classList.contains("is-on"); cur.classList.remove("is-on"); if (shown && !reduce()) cur.classList.add("is-out"); }
      st.step = n;
      { const nw = $("#main"); if (nw) nw.scrollTop = 0; $$(".nstep__body").forEach((b) => { b.scrollTop = 0; }); }
      const cb = $("#cancel"); if (cb) cb.hidden = n === 3;   // criado: o projeto abre sozinho (ou por "Abrir agora")
      swapT = setTimeout(() => {
        $$(".nstep.is-out").forEach((s) => s.classList.remove("is-out"));
        next.classList.add("is-on");
        const f = n === 3 ? $("#born-go") : next.querySelector("input.field, .btn--primary:not([disabled])");
        if (f) f.focus({ preventScroll: true });
      }, reduce() ? 0 : 200);
    }
    function syncPlats() {
      st.plataformas = [...$$("#pplats input:checked")].map((i) => i.value);
      st.type = D.tipoPrimarioDasPlataformas ? D.tipoPrimarioDasPlataformas(st.plataformas) : "web";
      const ds = D.temDesignSystemCompartilhado ? D.temDesignSystemCompartilhado(st.plataformas) : false;
      $("#pds-note").hidden = !ds;
      $("#plat-hint").hidden = st.plataformas.length > 0;
    }
    $("#pplats").addEventListener("change", syncPlats);
    $("#b2").onclick = () => step(1);
    const clearErr = () => { $("#pname").removeAttribute("aria-invalid"); const m = $("#nhelp .msg-err"); if (m) m.remove(); };
    const nameErr = (t) => { clearErr(); $("#pname").setAttribute("aria-invalid", "true"); $("#nhelp").insertAdjacentHTML("afterbegin", `<p class="msg-err" role="alert">${ico("warning", 16)}${t}</p>`); $("#pname").focus(); };
    $("#pname").addEventListener("input", (e) => { $("#ncount").textContent = e.target.value.length + " de 60"; clearErr(); });
    $("#psum").addEventListener("input", (e) => { $("#scount").textContent = e.target.value.length + " de 600"; });
    $("#nameform").addEventListener("submit", (e) => {
      e.preventDefault(); const v = $("#pname").value.replace(/\s+/g, " ").trim();
      if (!v) return nameErr("Dê um nome ao projeto.");
      if (D.projects.some((p) => p.name.toLowerCase() === v.toLowerCase())) return nameErr("Já existe um projeto com esse nome.");
      syncPlats();
      st.name = v;
      $("#sum-name").textContent = v;
      const pm = D.PLAT_MAP || {};
      $("#sum-plats").innerHTML = st.plataformas.length
        ? st.plataformas.map((id) => `<span class="chip">${ico((pm[id] && pm[id].icone) || "monitor", 14)}${esc((pm[id] && pm[id].curto) || id)}</span>`).join("")
        : '<span class="sum-plats__none">Definir na conversa</span>';
      $("#sum-ds").hidden = !(D.temDesignSystemCompartilhado && D.temDesignSystemCompartilhado(st.plataformas));
      const derived = D.bancadasParaPlataformas ? D.bancadasParaPlataformas(st.plataformas, true) : D.benchSet(st.type);
      $("#sum-benches").innerHTML = derived.map((b) => `<li class="chip">${ico(b.icon, 14)}${esc(b.name)}</li>`).join("");
      benchPick(derived);
      step(2);
    });
    let libOK = false;
    async function benchPick(derived) {
      const box = $("#bpick"); if (!(D.live && D.core && D.core.library)) return;
      libOK = false; box.hidden = false; box.innerHTML = '<p class="bpick__msg">Lendo a biblioteca de bancadas…</p>';
      try {
        const all = (await D.core.library()).bancadas || [];
        const pre = new Set(derived.map((b) => b.def || b.id));
        const hasHw = st.plataformas.includes("hardware");
        const hasMob = st.plataformas.includes("mobile");
        const hasVis = st.plataformas.some((x) => x !== "hardware");
        const list = all.filter((b) => {
          if (pre.has(b.id) || b.id === "produto") return true;
          if (!st.plataformas.length) return true;
          if (!b.tipos || !b.tipos.length) return true;
          return (hasVis && b.tipos.includes("web")) || (hasMob && b.tipos.includes("mobile")) || (hasHw && b.tipos.includes("hardware"));
        });
        if (dead || st.step === 3) return;
        box.innerHTML = list.map((b) => `<label class="bpick__it"><input type="checkbox" value="${esc(b.id)}"${pre.has(b.id) ? " checked" : ""}><span class="bpick__ic">${ico(b.icone === "compass" ? "sparkle" : b.icone || "bench", 16)}</span><span class="bpick__tx"><b>${esc(b.nome)}</b>${b.descricao ? `<small>${esc(b.descricao)}</small>` : ""}</span></label>`).join("") +
          '<button type="button" class="bpick__new" id="bpick-new">' + ico("plus", 16) + " Criar uma bancada nova com o Armes</button>";
        $("#sum-benches").hidden = true; libOK = true;
        const nb = $("#bpick-new"); if (nb) nb.onclick = () => { if (window.ArmesGlobal) window.ArmesGlobal.open(nb, "vamos criar uma bancada que é responsável por: "); };
      } catch (e) { box.hidden = true; $("#sum-benches").hidden = false; }
    }
    const pickedBenches = () => (libOK ? [...$$("#bpick input:checked")].map((i) => i.value) : undefined);
    const modoEscolhido = () => ($('#mopts input:checked') && $('#mopts input:checked').value) || "conversa";
    /* no chat simples com níveis, quem diz quanto conferir é o nível do trabalho (começa no Médio e troca na caixa de texto) */
    const porNivel = () => comNiveis() && modoEscolhido() === "conversa";
    const pintarModo = () => { $("#bk-row").hidden = modoEscolhido() !== "bancadas"; $("#verset").hidden = porNivel(); };
    $$('#mopts input').forEach((i) => i.addEventListener("change", pintarModo)); pintarModo();
    function open(id) { firstChat = id; go("#/p/" + encodeURIComponent(id) + "/chat"); }
    $("#create").onclick = async () => {
      const btn = $("#create"), back = $("#b2"); $("#err").hidden = true; btn.disabled = true; back.disabled = true; btn.setAttribute("aria-busy", "true"); btn.innerHTML = '<span class="spin"></span> Criando';
      if (dead) return;
      const ver = ($('#vopts input:checked') && $('#vopts input:checked').value) || "equilibrada";
      const ds = D.temDesignSystemCompartilhado ? D.temDesignSystemCompartilhado(st.plataformas) : false;
      let p;
      try {
        p = await D.create({
          name: st.name,
          kind: st.type,
          plataformas: st.plataformas,
          designSystemCompartilhado: ds,
          verificacao: porNivel() ? "equilibrada" : ver,
          ...(porNivel() ? { nivel: "medio" } : {}),
          incluirProduto: true,
          summary: $("#psum").value.trim(),
          modo: modoEscolhido(),
          ...(modoEscolhido() === "bancadas" ? { benches: pickedBenches() } : {}),
        });
      } catch (e) {
        console.error(e); if (dead) return;
        btn.disabled = false; back.disabled = false; btn.removeAttribute("aria-busy"); btn.textContent = "Criar projeto";
        $("#err-t").textContent = (e && e.message ? semTenteDeNovo(e.message) + " " : "Não foi possível criar o projeto. ") + "Seus dados continuam aqui; tente de novo."; $("#err").hidden = false; btn.focus({ preventScroll: true }); return;
      }
      if (dead) return;
      $("#born-stage").innerHTML = `<div class="folder pa-host" style="width:100%">${Hz.artHTML({ type: p.kind, agents: [], noOpen: true })}</div>`;
      $("#born-go").onclick = () => { clearTimeout(timer); open(p.id); };
      setTitle("Projeto criado"); step(3);
      timer = setTimeout(() => open(p.id), reduce() ? 300 : 1500);
    };
    const onKey = (e) => { if (e.key === "Escape" && st.step !== 3 && !e.defaultPrevented) go(volta); };
    document.addEventListener("keydown", onKey); cleanup.push(() => document.removeEventListener("keydown", onKey));
    $("#main").focus({ preventScroll: true }); $("#pname").focus({ preventScroll: true });
  }

  /* ───────── configurações ───────── */
  /* só "light" e "dark" valem; qualquer outro valor guardado (corrompido) vira automático e a chave é removida */
  const validTheme = (t) => (t === "light" || t === "dark" ? t : null);
  const getTheme = () => {
    let t = null, stored = false;
    try { t = localStorage.getItem("armes-theme"); stored = true; } catch (e) { t = document.documentElement.dataset.theme; }
    if (validTheme(t)) return t;
    if (stored && t != null) { try { localStorage.removeItem("armes-theme"); } catch (e) {} }
    return "auto";
  };
  function setTheme(t) {
    const root = document.documentElement;
    t = validTheme(t) || "auto";
    try { if (t === "auto") localStorage.removeItem("armes-theme"); else localStorage.setItem("armes-theme", t); } catch (e) {}
    if (t === "auto") delete root.dataset.theme; else root.dataset.theme = t;
    D.prefs.theme = t;
  }
  /* a seção da chave só existe no app de desktop (o preload do Electron expõe window.armesDesktop); a página nunca lê a chave de volta */
  const keyApi = () => (window.armesDesktop && window.armesDesktop.key) || null;
  /* atualizações: só no app instalado (o preload expõe armesDesktop.update; em desenvolvimento o estado é "off") */
  const updApi = () => (window.armesDesktop && window.armesDesktop.update) || null;
  const updSection = () => (!updApi() ? "" : `<section class="sec" aria-labelledby="h-upd"><h2 id="h-upd">Atualizações</h2><p class="sub">O Armes procura versões novas sozinho, mas só instala quando você mandar. Seus projetos e a chave não são tocados.</p>
        <div class="row"><div><strong id="upd-st" role="status">Verificando…</strong><small id="upd-sm"></small></div><div class="acts"><button type="button" id="upd-ck">Verificar agora</button><button type="button" id="upd-go" hidden>Baixar e instalar</button></div></div></section>`);
  const keySection = () => (!keyApi() ? "" : `<section class="sec" aria-labelledby="h-key"><h2 id="h-key">Chave do OpenRouter</h2><p class="sub">O Armes usa essa chave para conversar com os modelos de IA pelo OpenRouter. Ela fica guardada só neste computador, criptografada pelo Windows, e nunca aparece na tela.</p>
        <div class="row"><div><strong id="key-st" role="status">Verificando a chave…</strong><small id="key-sm"></small></div><div class="acts"><button type="button" id="key-ch" disabled>Trocar chave…</button><button type="button" id="key-rm" hidden>Remover…</button></div></div>
        <div class="row row--ask" id="key-c" hidden><span>Remover a chave do OpenRouter deste computador? A IA deixa de responder até você adicionar outra chave.</span><div class="acts"><button type="button" class="is-primary" id="key-y">Remover</button><button type="button" id="key-n">Cancelar</button></div></div></section>`);
  /* abas: Geral (tema, chave, atalhos, uso, arquivados) e as do núcleo (settings-view.js: Modelos, Skills, Ferramentas, Técnicas).
     Rota #/settings/<aba>; trocar de aba não remonta a tela (o foco fica na aba). */
  const ST_TABS = () => [["geral", "Geral", "settings"]].concat(window.SettingsView ? SettingsView.TABS : []);
  let stTab = null;
  function settingsScreen(r) {
    setTitle("Configurações");
    const tabs = ST_TABS();
    screen.innerHTML = `<div class="top"><div class="top__l"><a class="pj-back" href="#/" id="back" aria-label="Voltar ao chat">${ico("chevron-left", 20)}</a></div><span></span><div class="top__r">${gBtn()}${themeBtn()}</div></div>
      <main class="scroller" id="main" tabindex="-1" aria-label="Configurações"><div class="st-wrap"><h1>Configurações</h1><p class="demo-note demo-note--warn st-conn" id="st-conn" role="status" hidden></p>
      <div class="st-tabs" role="tablist" aria-label="Seções das configurações" id="st-tabs">${tabs.map((t) => `<button type="button" role="tab" id="st-tab-${t[0]}" data-tab="${t[0]}" aria-controls="st-panel" aria-selected="false" tabindex="-1">${ico(t[2], 16)}${t[1]}</button>`).join("")}</div>
      <div class="st-panel" id="st-panel" role="tabpanel" tabindex="-1"></div></div></main>`;
    let cur = null;
    const tabClean = [];
    const dropTab = () => tabClean.splice(0).forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
    stTab = (t) => {
      if (!tabs.some((x) => x[0] === t)) t = "geral";
      if (t === cur) return;
      dropTab(); cur = t;
      $$("#st-tabs [role=tab]").forEach((b) => { const on = b.dataset.tab === t; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
      const panel = $("#st-panel"); panel.setAttribute("aria-labelledby", "st-tab-" + t); panel.innerHTML = "";
      const lab = tabs.find((x) => x[0] === t)[1];
      setTitle(t === "geral" ? "Configurações" : "Configurações · " + lab);
      if (t === "geral") geralTab(panel, tabClean);
      else { const v = safeMount(panel, "A aba " + lab, () => SettingsView.mount(panel, { tab: t })); if (v) tabClean.push(() => v.destroy()); }
    };
    cleanup.push(() => { dropTab(); stTab = null; });
    /* sem o núcleo, as abas Modelos, Skills e Ferramentas não gravam: o mesmo aviso discreto do chat e do início */
    const paintConn = () => { const n = $("#st-conn"); if (!n) return; const down = !!(D.conn && D.conn.state === "down"); n.hidden = !down; n.innerHTML = down ? `${ico("warning", 16)}<span>A conexão com o núcleo do Armes caiu. Reconectando… O que você mudar aqui só é salvo quando ela voltar.</span>` : ""; };
    paintConn(); cleanup.push(D.on("conn", paintConn));
    const tl = $("#st-tabs");
    tl.addEventListener("click", (e) => { const b = e.target.closest("[role=tab]"); if (b && b.dataset.tab !== cur) go("#/settings/" + b.dataset.tab); });
    tl.addEventListener("keydown", (e) => {
      const l = $$("#st-tabs [role=tab]"), i = l.indexOf(document.activeElement), to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: l.length - 1 }[e.key];
      if (to == null || i < 0) return;
      e.preventDefault(); const b = l[(to + l.length) % l.length]; b.focus(); go("#/settings/" + b.dataset.tab);
    });
    stTab(r && r.tab);
    $("#main").focus({ preventScroll: true });
  }
  function geralTab(panel, clean) {
    panel.innerHTML = `<section class="sec" aria-labelledby="h-ap"><h2 id="h-ap">Aparência</h2><p class="sub">Escolha o tema. Automático segue o modo do seu sistema.</p><div class="seg" role="radiogroup" aria-label="Tema" id="seg">${[["light", "Claro", "sun"], ["dark", "Escuro", "moon"], ["auto", "Automático", "monitor"]].map((o) => `<button type="button" role="radio" data-t="${o[0]}" aria-checked="false">${ico(o[2], 16)}${o[1]}</button>`).join("")}</div></section>
      ${keySection()}${updSection()}
      <section class="sec" aria-labelledby="h-at"><h2 id="h-at">Atalhos</h2><dl class="keys"><dt><kbd>Esc</kbd></dt><dd>Fecha popovers, cartões e a tela de novo projeto</dd><dt><kbd>Ctrl</kbd> <kbd>B</kbd></dt><dd>Recolhe e fixa a barra lateral; recolhida, ela aparece ao parar o mouse no canto esquerdo</dd><dt><kbd>C</kbd></dt><dd>No whiteboard, abre e fecha o chat do chefe do projeto. Na visão de chat, foca a mensagem para o chefe</dd><dt><kbd>G</kbd></dt><dd>Abre e fecha o Armes (o chat fora dos projetos), em qualquer tela</dd><dt><kbd>←</kbd><kbd>→</kbd></dt><dd>Movem entre itens de listas e abas</dd><dt><kbd>↑</kbd><kbd>↓</kbd></dt><dd>Movem entre os itens de um popover</dd><dt><kbd>Enter</kbd></dt><dd>Envia a mensagem; Shift + Enter quebra a linha</dd></dl></section>
      <section class="sec" aria-labelledby="h-us"><h2 id="h-us">Uso</h2><p class="sub">Gasto real com os modelos, somado por projeto. O contexto é uma estimativa do quanto a conversa ocupa da janela do modelo.</p><div id="us-mes"></div>
        <table class="tbl"><thead><tr><th scope="col">Projeto</th><th scope="col">Tipo</th><th scope="col" class="num">Contexto</th><th scope="col" class="num">Custo</th></tr></thead><tbody id="tb"></tbody><tfoot><tr><td colspan="3">Total</td><td class="num" id="tf"></td></tr></tfoot></table></section>
      <section class="sec" id="arch" aria-labelledby="h-ar" hidden><h2 id="h-ar">Projetos arquivados</h2><p class="sub">Eles saem da lista de projetos, mas nada se perde. Restaure para voltar a abrir, ou exclua de vez (apaga a pasta e o histórico).</p><ul class="rows" id="arch-l"></ul></section>`;
    const paintUse = () => {
      $("#tb").innerHTML = D.projects.map((p) => `<tr><td>${esc(p.name)}${p.archived ? ' <span class="tag">arquivado</span>' : ""}</td><td>${TYPES[p.kind] || ""}</td><td class="num">${Math.round(p.ctx)}%</td><td class="num">${usd(p.cost.total)}</td></tr>`).join("") || '<tr><td colspan="4" class="mute">Sem projetos.</td></tr>';
      $("#tf").textContent = usd(D.projects.reduce((a, p) => a + p.cost.total, 0));
    };
    const paintArch = () => {
      const l = D.projects.filter((p) => p.archived);
      $("#arch").hidden = !l.length;
      $("#arch-l").innerHTML = l.map((p) => `<li class="row"><div><strong>${esc(p.name)}</strong><small>${TYPES[p.kind] || ""} · ${esc(p.createdAt || "")}</small></div><div class="acts"><button type="button" data-restore="${esc(p.id)}" aria-label="Restaurar o projeto ${esc(p.name)}">Restaurar</button><button type="button" data-del="${esc(p.id)}" aria-label="Excluir o projeto ${esc(p.name)}">Excluir…</button></div></li>`).join("");
    };
    const paintMes = () => { const m = $("#us-mes"); if (m) m.innerHTML = window.UsoMes ? UsoMes.html(D.usoMes) : ""; };
    paintUse(); paintArch(); paintMes(); clean.push(D.on("uso-mes", paintMes));
    $("#arch-l").addEventListener("input", (e) => {
      const inp = e.target.closest("[data-dname]"); if (!inp) return;
      const y = $("[data-dyes]", inp.closest(".acts")), yp = y && D.get(y.dataset.dyes);
      if (yp) y.disabled = inp.value.trim() !== yp.name;
    });
    $("#arch-l").addEventListener("click", (e) => {
      const del = e.target.closest("[data-del]"), dp = del && D.get(del.dataset.del);
      if (dp) {   // excluir de vez um arquivado: a linha vira a confirmação (digitar o nome; o núcleo confere de novo)
        const acts = del.closest(".acts");
        acts.innerHTML = `<span class="mute">Apaga a pasta e todo o histórico. Digite o nome:</span><input class="field" data-dname type="text" autocomplete="off" spellcheck="false" aria-label="Nome do projeto ${esc(dp.name)}, para confirmar a exclusão"><button type="button" class="is-primary" data-dyes="${esc(dp.id)}" disabled>Excluir de vez</button><button type="button" data-dno>Cancelar</button>`;
        $("[data-dname]", acts).focus();
        return;
      }
      if (e.target.closest("[data-dno]")) { paintArch(); return; }
      const yes = e.target.closest("[data-dyes]"), yp = yes && D.get(yes.dataset.dyes);
      if (yp) {
        const nome = $("[data-dname]", yes.closest(".acts")).value.trim();
        yes.disabled = true;
        const done = () => { paintUse(); paintArch(); toast("Projeto excluído."); ($("[data-del]", $("#arch-l")) || $("#main")).focus({ preventScroll: true }); };
        if (!D.live) { const i = D.projects.indexOf(yp); if (i >= 0) D.projects.splice(i, 1); D.emit("projects", null); return done(); }
        D.core.excluir(yp.id, nome).then(done, (err) => { yes.disabled = false; toast(esc(err.message || "Não consegui excluir o projeto.")); });
        return;
      }
      const b = e.target.closest("[data-restore]"), p = b && D.get(b.dataset.restore); if (!p) return;
      const li = b.closest("li"), near = li.nextElementSibling || li.previousElementSibling;
      b.disabled = true;   // PATCH { archived: false } no núcleo
      D.core.restore(p.id).then(() => { paintUse(); paintArch(); toast("Projeto restaurado."); const f = near && near.isConnected && $("[data-restore]", near); (f || $("#main")).focus({ preventScroll: true }); },
        (err) => { b.disabled = false; toast(esc(err.message || "Não consegui restaurar o projeto.")); });
    });
    const paint = () => { const t = getTheme(); $$("#seg button").forEach((b) => { b.setAttribute("aria-checked", b.dataset.t === t); b.tabIndex = b.dataset.t === t ? 0 : -1; }); };   // getTheme() sempre devolve um tema válido: um botão tem tabIndex 0
    paint();
    $("#seg").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) { setTheme(b.dataset.t); paint(); } });
    $("#seg").addEventListener("keydown", (e) => {
      const l = $$("#seg button"), i = l.indexOf(document.activeElement), to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: l.length - 1 }[e.key]; if (to == null || i < 0) return;
      e.preventDefault(); const b = l[(to + l.length) % l.length]; b.focus(); setTheme(b.dataset.t); paint();
    });
    const mo = new MutationObserver(paint); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); clean.push(() => mo.disconnect());
    /* confirmações em linha: abrir leva o foco para a ação; cancelar (botão ou Esc) devolve o foco ao gatilho */
    const ask = (open, row, yes, no) => {
      const show = (v, refocus) => { $(row).hidden = !v; if (v) $(yes).focus(); else if (refocus) $(open).focus(); };
      $(open).onclick = () => show(true); $(no).onclick = () => show(false, true);
      return show;
    };
    /* chave do OpenRouter: estado, trocar (abre o modal da primeira abertura) e remover com confirmação em linha */
    if (updApi()) {
      let gone2 = false; clean.push(() => { gone2 = true; });
      const paintUpd = (s) => {
        if (gone2 || !$("#upd-st") || !s) return;
        const T = { off: ["Atualizações desligadas nesta versão.", "Só o app instalado se atualiza."], idle: ["Versão " + s.current, ""], checking: ["Procurando versão nova…", ""], current: ["Você está na versão mais recente (" + s.current + ").", ""], available: ["Nova versão " + s.version + " disponível", "Você está na " + s.current + "."], downloading: ["Baixando a versão " + s.version + "…", s.progress ? Math.round(s.progress * 100) + "%" : ""], ready: ["Abrindo o instalador…", "O Armes fecha e volta já atualizado."], error: ["Não consegui atualizar.", s.error || ""] };
        const t = T[s.state] || T.idle; $("#upd-st").textContent = t[0]; $("#upd-sm").textContent = t[1];
        $("#upd-ck").disabled = s.state === "off" || s.state === "checking" || s.state === "downloading" || s.state === "ready";
        $("#upd-go").hidden = s.state !== "available";
      };
      clean.push(updApi().onStatus(paintUpd));
      updApi().status().then(paintUpd).catch(() => {});
      $("#upd-ck").onclick = () => { updApi().check().then(paintUpd).catch(() => {}); };
      $("#upd-go").onclick = () => { $("#upd-go").hidden = true; updApi().install().catch(() => {}); };
    }
    let askKey = null;
    if (keyApi()) {
      let gone = false, hasKey = false; clean.push(() => { gone = true; });
      askKey = ask("#key-rm", "#key-c", "#key-y", "#key-n");
      const paintKey = async () => {
        let s = null; try { s = await keyApi().status(); } catch (e) { s = null; }
        if (gone || !$("#key-st")) return;
        hasKey = !!(s && s.hasKey);
        $("#key-st").textContent = !s ? "Não consegui ler o estado da chave." : hasKey ? `Chave salva, termina em ${s.last4}` : s.problem === "decifrar" ? "A chave está guardada, mas o Windows não conseguiu abri-la." : s.available === false ? "O Windows não liberou o cofre de senhas." : "Sem chave: a IA não responde";
        $("#key-sm").textContent = !s ? "" : hasKey ? (s.verified ? "Conferida no OpenRouter." : "Salva sem conferir: não havia internet na hora.") : s.problem === "decifrar" ? "Adicione a chave de novo; o motivo fica registrado em armes-key.log, na pasta de dados do Armes." : s.available === false ? "Sem o cofre, a chave não pode ser guardada com segurança." : "Adicione a chave para o Armes conversar com os modelos.";
        const ch = $("#key-ch"); ch.disabled = !s || s.available === false; ch.textContent = hasKey ? "Trocar chave…" : "Adicionar chave…";
        const rm = $("#key-rm"); rm.hidden = !hasKey; if (!hasKey) { $("#key-c").hidden = true; }
      };
      paintKey();
      $("#key-ch").onclick = async () => {
        const FR = window.ArmesFirstRun; if (!FR) return;
        const btn = $("#key-ch"); await FR.open({ replace: hasKey }); await paintKey();
        if (D.live) D.core.health();   // o processo principal repassa a chave ao núcleo: o aviso de chave ausente acompanha
        if (!gone && document.activeElement === document.body) (btn.isConnected ? btn : $("#main")).focus({ preventScroll: true });
      };
      $("#key-y").onclick = async () => {
        $("#key-y").disabled = true; let r = null; try { r = await keyApi().clear(); } catch (e) { r = null; }
        if (gone) return; $("#key-y").disabled = false; askKey(false);
        await paintKey(); toast(r && r.ok ? "Chave removida deste computador." : "Não consegui remover a chave.");
        if (D.live) D.core.health();
        if (!gone) { const f = $("#key-ch"); if (f && !f.disabled) f.focus({ preventScroll: true }); }
      };
    }
    const onEsc = (e) => {
      if (e.key !== "Escape") return;
      if (askKey && !$("#key-c").hidden) { askKey(false, true); e.stopPropagation(); }
    };
    panel.addEventListener("keydown", onEsc); clean.push(() => panel.removeEventListener("keydown", onEsc));
  }

  /* ───────── Rascunho: o whiteboard solto, um só, guardado neste computador até a pessoa apagar ─────────
     Não é projeto: o quadro mora em AppData.draft (fora de AppData.projects) e ArmesDraft (draft-store.js) leva e traz do disco.
     Sem chat e sem diagramas. Sair da tela, esconder ou fechar a janela descarrega na hora; apagar pede confirmação em linha. */
  const DRAFT_FULL = "O rascunho está cheio. Apague algo para continuar.";
  function draftScreen() {
    setTitle("Rascunho");
    const DR = window.ArmesDraft;
    const where = () => (DR ? DR.status().where : "computador");
    screen.innerHTML = `<div class="top"><div class="top__l"><a class="pj-back" href="#/" id="back" aria-label="Voltar ao chat">${ico("chevron-left", 20)}</a>
        <div class="dr-id"><h1 class="dr-h">Rascunho</h1><span class="dr-sub" id="dr-sub"></span></div></div><span></span>
      <div class="top__r dr-top-r"><div class="dr-del" id="dr-del"><button class="fpill" type="button" id="dr-btn" aria-expanded="false" aria-controls="dr-pop">Apagar rascunho…</button>
          <div class="pop dr-pop" id="dr-pop" role="group" aria-labelledby="dr-q"><span id="dr-q">Apagar o rascunho? Isso não dá para desfazer.</span><div class="acts"><button type="button" class="is-primary" id="dr-yes">Apagar</button><button type="button" id="dr-no">Cancelar</button></div></div></div>${gBtn()}${themeBtn()}</div></div>
      <main class="pbody pbody--board" id="main" tabindex="-1" aria-label="Quadro do rascunho" aria-busy="true"><div class="mount" id="mount"></div></main>`;
    if (!DR || !window.BoardApp) { $("#main").removeAttribute("aria-busy"); missing($("#mount"), "O rascunho"); $("#dr-sub").hidden = true; $("#dr-btn").hidden = true; return; }
    let mod = null, gone = false, prevState = "ok";
    const paintSub = () => { const s = DR.status(), bad = s.state === "failed"; $("#dr-sub").classList.toggle("is-bad", bad); $("#dr-sub").innerHTML = bad ? `${ico("warning", 14)}<span>Não salvo</span>` : `<span>Salvo neste ${s.where}</span>`; };
    /* o aviso discreto é o do próprio quadro (fica sob a barra de cima, fora da barra de ferramentas); sem quadro montado, o aviso geral do app */
    const say = (t) => { if (mod && mod.flash) mod.flash(t); else toast(esc(t)); };
    const stopMod = () => { if (mod) { try { mod.destroy(); } catch (e) { console.error(e); } mod = null; } DR.detach(); };
    const mountBoard = () => {
      const host = $("#mount"); host.innerHTML = "";
      mod = safeMount(host, "O quadro do rascunho", () => BoardApp.mount(host, { projectId: DR.ID, holder: D.draft, label: "Quadro do rascunho" }));
      DR.attach(mod ? () => { try { mod.save(); } catch (e) { console.error(e); } } : null);
    };
    paintSub();
    cleanup.push(DR.onStatus((s) => {
      if (gone) return; paintSub();
      if (s.state === "failed" && prevState !== "failed") { if (!DR.status().locked) say(s.reason === "cheio" ? DRAFT_FULL : `Não consegui salvar o rascunho neste ${where()}.`); }   // travado = não deu para abrir: esse aviso é o de abrir, mais abaixo
      else if (s.state === "ok" && prevState === "failed") say("Rascunho salvo.");
      prevState = s.state;
    }));
    cleanup.push(() => { gone = true; stopMod(); DR.flush(); });   // sair da tela grava na hora (stopMod() salva o quadro; flush() leva para o disco)

    /* apagar: confirmação em linha. Abrir leva o foco para "Cancelar" (o gesto não se desfaz); Esc e Cancelar devolvem o foco ao botão */
    const pop = $("#dr-pop"), btn = $("#dr-btn");
    const ask = (open, refocus) => {   // ao abrir, o foco espera o primeiro quadro (o balão sai de "hidden" agora): mesmo padrão do popover do projeto
      pop.classList.toggle("is-open", open); btn.setAttribute("aria-expanded", open);
      if (open) { pops.del = { close: (r) => ask(false, r) }; setTimeout(() => { if (pops.del && pop.isConnected && pop.classList.contains("is-open")) $("#dr-no").focus({ preventScroll: true }); }, 60); } else { delete pops.del; if (refocus) btn.focus({ preventScroll: true }); }
    };
    btn.onclick = () => { const o = !pop.classList.contains("is-open"); closePops("del"); ask(o); };
    $("#dr-no").onclick = () => ask(false, true);
    $("#dr-del").addEventListener("focusout", (e) => { if (e.relatedTarget && !e.relatedTarget.closest("#dr-del") && pops.del) pops.del.close(false); });
    $("#dr-yes").onclick = async () => {
      const yes = $("#dr-yes"); yes.disabled = true; ask(false, false);
      stopMod();                                   // o quadro grava o estado de agora (se apagar falhar, ele volta como estava)
      const r = await DR.clear();
      yes.disabled = false;
      if (gone) return;
      mountBoard();                                // remonta vazio: volta a dica "Quadro vazio"
      say(r.ok ? "Rascunho apagado." : `Não consegui apagar o rascunho deste ${where()}. Ele continua como estava.`);
      btn.focus({ preventScroll: true });
    };

    $("#main").focus({ preventScroll: true });
    (async () => {
      const r = await DR.load();
      if (gone) return;
      $("#main").removeAttribute("aria-busy");
      mountBoard();
      if (!mod && D.draft.board) { await DR.discard(); if (gone) return; mountBoard(); }   // o arquivo tinha um quadro que não montou: guarda como .bak e começa vazio
      paintSub();
      if (!r.ok || DR.status().locked) say(`Não consegui abrir o rascunho salvo neste ${where()}. O que você fizer agora não será salvo.`);
      else { const n = DR.takeNotice(), c = DR.noticeCopy() || "rascunho.bak.json"; if (n) say(n === "grande" ? `O rascunho salvo era grande demais para abrir. Guardei uma cópia (${c}) e comecei um novo.` : `O rascunho salvo estava danificado. Guardei uma cópia (${c}) e comecei um novo.`); }
    })();
  }

  /* ───────── projeto ───────── */
  const BC = ["var(--a-blue)", "var(--a-orange)", "var(--a-violet)", "var(--a-yellow)", "var(--ink-3)"];
  /* projeto que esta janela ainda não conhece (criado em outra janela ou pela API): core-link.js recarrega a lista uma vez.
     Enquanto isso mostra "Abrindo o projeto" por até 1,5 s, em vez de piscar "Não encontrei esse projeto". */
  const esperouProjeto = new Set();
  function waitProject(r) {
    esperouProjeto.add(r.id);
    setTitle("Abrindo o projeto");
    $("#app").dataset.route = "error";
    screen.innerHTML = `<main class="errscr" id="main" tabindex="-1" aria-busy="true"><span class="ico">${ico("server", 28)}</span><h1>Abrindo o projeto</h1><p><span class="spin" aria-hidden="true"></span></p></main>`;
    const hash = location.hash;
    const fim = (achou) => { off(); clearTimeout(t); if (location.hash !== hash) return; if (achou) render(); else { teardown(); errorScreen({ kind: "project", id: r.id }); } };
    const off = D.on("projects", () => { if (D.get(r.id)) fim(true); });
    const t = setTimeout(() => fim(false), 1500);
    cleanup.push(() => { off(); clearTimeout(t); });
  }
  function projectScreen(r) {
    const p = D.get(r.id);
    if (!p && D.core && !esperouProjeto.has(r.id)) return waitProject(r);
    if (!p || p.archived || p.draft) return errorScreen({ kind: "project", id: r.id });
    D.setCurrent(p.id);
    try { localStorage.setItem(ULTIMO, p.id); } catch (e) {}
    proj = { id: p.id, p, view: null, mod: null, chat: null };
    D.usageOf(p);
    screen.innerHTML = `<div class="top top--pj">
      <div class="top__l" id="pid"><a class="pj-back" href="#/" id="back" aria-label="Voltar ao chat">${ico("chevron-left", 20)}</a>
        <button class="pj-cbtn pj-char" type="button" id="cbtn" aria-keyshortcuts="C"><span class="pj-char__art" id="cbtn-art" aria-hidden="true"></span></button>
        <button class="pj-name" type="button" id="p-btn" aria-expanded="false" aria-controls="info"><span id="p-name"></span><span class="chip" id="p-type"></span><span class="chev">${ico("chevron-down", 14)}</span></button>
        <div class="pop info" id="info" role="group" aria-label="Informações e configurações do projeto">
          <div data-pane="read"><h4>Sobre o projeto</h4><p id="p-sum"></p><dl><dt>Plataformas</dt><dd id="i-type"></dd><dt>Design System</dt><dd id="i-ds"></dd><dt id="i-ben-k">Bancadas</dt><dd id="i-ben"></dd><dt>Criado</dt><dd id="i-cr"></dd></dl><div class="acts"><button type="button" id="i-edit">Editar</button><button type="button" id="i-arch">Arquivar…</button><button type="button" id="i-del">Excluir…</button></div>
            <div class="danger" id="i-danger"><p class="err" id="i-aerr" role="alert" hidden></p><div id="i-conf" hidden><span>Arquivar este projeto? Dá para restaurar depois, nas Configurações.</span><div class="acts" style="margin-top:var(--s-2)"><button type="button" class="is-primary" id="i-yes">Arquivar</button><button type="button" id="i-no">Cancelar</button></div></div>
              <div id="i-dconf" hidden><span>Excluir apaga a pasta do projeto, os arquivos e todo o histórico. Não dá para desfazer. Digite o nome do projeto para confirmar.</span><input class="field" id="i-dname" type="text" autocomplete="off" spellcheck="false" aria-label="Nome do projeto, para confirmar a exclusão" aria-describedby="i-derr" style="margin-top:var(--s-2)"><p class="err" id="i-derr" role="alert" hidden></p><div class="acts" style="margin-top:var(--s-2)"><button type="button" class="is-primary" id="i-dyes" disabled>Excluir de vez</button><button type="button" id="i-dno">Cancelar</button></div></div></div></div>
          <div data-pane="edit" hidden><h4>Configurações</h4><label>Nome do projeto<input class="field" id="i-name" type="text" maxlength="60" aria-describedby="i-err"></label><p class="err" id="i-err" role="alert" hidden></p><label>Resumo<textarea class="field" id="i-sum" maxlength="600" rows="3"></textarea></label>
            <fieldset class="info-plats"><legend>Plataformas</legend><div class="info-plats__list" id="i-plats">${(D.PLATAFORMAS || []).map((pl) => `<label class="info-plat"><input type="checkbox" value="${esc(pl.id)}"><span>${esc(pl.curto)}</span></label>`).join("")}</div></fieldset>
            <div class="acts"><button type="button" class="is-primary" id="i-save">Salvar</button><button type="button" id="i-cancel">Cancelar</button></div></div>
        </div></div>
      <div class="pj-mode" role="group" aria-label="Visão do projeto"><span class="pj-mode__ind" id="ind" aria-hidden="true"></span><button type="button" id="m-chat" data-v="chat" aria-pressed="false" title="Chat">${ico("chat", 16)}Chat</button><button type="button" id="m-board" data-v="board" aria-pressed="false" title="Whiteboard">${ico("layout", 16)}Whiteboard</button></div>
      <div class="top__r"><button class="pj-panel" type="button" id="panel-btn" aria-expanded="false" aria-label="Mostrar o painel" title="Mostrar o painel (arquivos, Git e o que estiver aberto)" hidden><span class="pj-panel__i">${ico("sidebar", 18)}</span><span class="pj-panel__n" id="panel-n" aria-hidden="true"></span></button><div class="usage" id="usage" hidden><button class="usage__btn" type="button" id="usage-btn" aria-expanded="false" aria-controls="usage-pop"><span>Contexto <span class="num" id="u-pct"></span></span><span class="bar mini" id="u-mini"></span><span class="num" id="u-cost"></span></button>
          <div class="pop usage__pop" id="usage-pop" role="group" aria-label="Contexto e custo"><div><div class="big" id="c-big"></div><p class="lbl" id="c-sub"></p><div class="bar bar--lim" id="b-ctx"></div><p class="lbl lbl--lim">Marca em 80%: acima disso, compacte a conversa</p><ul class="legend" id="l-ctx"></ul><button class="soft" type="button" id="compact">Compactar conversa</button></div>
            <div><h4>Custo por bancada <span class="num" id="u-cost2"></span></h4><div class="bar" id="b-cost"></div><ul class="legend" id="l-cost"></ul></div><div id="u-mes" hidden></div></div></div></div>
    </div><div id="slot"></div>`;
    fillInfo(); wirePops(); renderUsage();
    cleanup.push(D.on("usage", (id) => { if (proj && proj.id === id) renderUsage(); }));   // mensagens, decisões e diagramas do projeto somam contexto e custo
    cleanup.push(D.on("uso-mes", () => { if (proj) renderUsage(); }));
    cleanup.push(D.on("projects", () => sumiuProjeto(p.id)));   // arquivado ou excluído fora desta janela: avisa em vez de seguir no chat
    const ro = new ResizeObserver(() => placeInd(false)); ro.observe($(".pj-mode")); cleanup.push(() => ro.disconnect());
    const roTop = new ResizeObserver(() => fitTop()); roTop.observe($(".top")); roTop.observe($(".pj-mode")); cleanup.push(() => roTop.disconnect());
    proj.roTop = roTop;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => placeInd(false));
    $(".pj-mode").addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (b && b.dataset.v !== proj.view) go("#/p/" + encodeURIComponent(proj.id) + "/" + b.dataset.v); });
    $(".pj-mode").addEventListener("keydown", (e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const l = $$(".pj-mode button"), i = l.indexOf(document.activeElement); if (i < 0) return; e.preventDefault(); l[(i + (e.key === "ArrowRight" ? 1 : -1) + 2) % 2].focus(); } });
    $("#cbtn").onclick = chatBtn;
    try { if (window.ArmesAgents) { const h = window.ArmesAgents.create("chefe", { mount: $("#cbtn-art") }); cleanup.push(() => { try { h && h.destroy && h.destroy(); } catch (e) {} }); } } catch (e) { console.error(e); }
    cleanup.push(() => { if (proj) projTeardown(); });
    projectView(r.view, false);
  }
  /* projeto aberto que foi arquivado ou excluído fora desta janela (outra janela, a API, o app de desktop): a vigia de core-link.js
     tira ele da lista e emite "projects". A tela fica parada sob um aviso curto, com Restaurar (arquivado) ou ir para outro projeto;
     restaurado (aqui ou fora), a tela monta de novo. Arquivar ou excluir por esta tela marca proj.saindo e não mostra o aviso. */
  function sumiuProjeto(id) {
    if (!proj || proj.id !== id || proj.saindo) return;
    const q = D.get(id), aviso = $("#pj-gone");
    if (q && !q.archived && !q.draft) { if (aviso) { closePops(); teardown(); proj = null; render(); } return; }
    const excluido = !q;
    if (aviso && aviso.dataset.k === (excluido ? "x" : "a")) return;
    if (aviso) aviso.remove();
    closePops();
    const outro = ultimoProjeto(), irTxt = outro ? "Ir para outro projeto" : "Começar um projeto novo";
    screen.insertAdjacentHTML("beforeend", `<div class="pj-gone" id="pj-gone" data-k="${excluido ? "x" : "a"}"><div class="pj-gone__card" role="alertdialog" aria-labelledby="pj-gone-t" aria-describedby="pj-gone-p">` +
      `<span class="pj-gone__ico">${ico("warning", 22)}</span><h2 id="pj-gone-t">${excluido ? "Este projeto foi excluído." : "Este projeto foi arquivado."}</h2>` +
      `<p id="pj-gone-p">${excluido ? "Ele foi excluído fora desta janela, com os arquivos e o histórico." : "Ele foi arquivado fora desta janela. Restaure para continuar de onde parou."}</p>` +
      `<p class="pj-gone__err" id="pj-gone-err" role="alert" hidden></p><div class="pj-gone__acts">${excluido ? "" : `<button class="fpill fpill--ink" type="button" id="pj-gone-r">${ico("retry", 16)} Restaurar</button>`}<button class="fpill" type="button" id="pj-gone-o">${irTxt}</button></div></div></div>`);
    $$(".top, #slot").forEach((el) => { el.inert = true; });
    $("#pj-gone-o").onclick = () => { proj.saindo = true; go(outro ? "#/p/" + encodeURIComponent(outro.id) + "/chat" : "#/inicio"); };
    const rb = $("#pj-gone-r");
    if (rb) rb.onclick = () => {
      const er = $("#pj-gone-err"); er.hidden = true; rb.disabled = true; rb.setAttribute("aria-busy", "true");
      const fim = () => toast("Projeto restaurado.");   // a tela monta de novo pelo evento "projects" (ver o começo desta função)
      if (!D.live) { q.archived = false; D.emit("projects", q); return fim(); }
      D.core.restore(id).then(fim, () => { if (!rb.isConnected) return; rb.disabled = false; rb.removeAttribute("aria-busy"); er.textContent = "Não consegui restaurar o projeto. Tente de novo."; er.hidden = false; rb.focus(); });
    };
    (rb || $("#pj-gone-o")).focus({ preventScroll: true });
  }
  /* barra de cima do projeto: nome | Chat | Whiteboard | botões da direita, numa linha (app.css, .top--pj).
     O nome usa o espaço livre (só encolhe quando não há mais espaço). O seletor fica no centro (do cartão, ou do chat quando o painel
     da direita está aberto ao lado) só se couber entre o nome e os botões; se não couber, encosta à direita do nome.
     fitTop() calcula a margem à esquerda do seletor (--c-ml) a partir da largura natural do nome. */
  function fitTop() {
    const top = $(".top"), l = $("#pid"), mode = $(".pj-mode"), r = $(".top > .top__r"), pn = $("#p-name");
    if (!top || !l || !mode || !r || !pn || !proj) return;
    const cs = getComputedStyle(top), gap = parseFloat(cs.columnGap) || 0, tr = top.getBoundingClientRect();
    const x0 = tr.left + (parseFloat(cs.paddingLeft) || 0), w = top.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    top.classList.remove("is-curto");
    const nat = l.getBoundingClientRect().width + Math.max(0, pn.scrollWidth - pn.clientWidth);   // largura do nome sem cortar
    const rw = r.offsetWidth;
    /* sem lugar para um pedaço do nome ao lado do seletor inteiro (380 px), o seletor fica só com os ícones */
    top.classList.toggle("is-curto", Math.min(nat, 140) + mode.offsetWidth + rw + 2 * gap > w);
    const mw = mode.offsetWidth;
    /* centro desejado: o do cartão; com o painel da direita aberto ao lado (não por cima), o da coluna do chat */
    const sc = proj.view === "chat" ? $("#slot .cv.has-side > .cv-col--side") : null;
    const lado = !!(sc && sc.offsetWidth && getComputedStyle(sc).position !== "absolute");
    const ch = lado ? $("#slot .cv-col--chat") : null, cr = ch && ch.getBoundingClientRect();
    const centro = cr && cr.width ? (cr.left + cr.right) / 2 - x0 : w / 2;
    const livre = Math.max(0, w - nat - mw - rw - 2 * gap);   // o que sobra com tudo encostado
    const ml = Math.round(Math.max(0, Math.min(livre, centro - mw / 2 - nat - gap)));
    top.classList.toggle("has-side", lado);
    top.style.setProperty("--c-ml", ml + "px");
  }
  function placeInd(anim) {
    const on = $('.pj-mode button[aria-pressed="true"]'), ind = $("#ind"); if (!on || !ind || !on.offsetWidth) return;
    ind.style.transition = anim && !reduce() ? "" : "none"; ind.style.width = on.offsetWidth + "px"; ind.style.transform = `translateX(${on.offsetLeft - 4}px)`;
    if (!anim) { void ind.offsetWidth; ind.style.transition = ""; }
  }
  function projTeardown() {
    if (!proj) return;
    try { proj.chat && proj.chat.destroy && proj.chat.destroy(); } catch (e) { console.error(e); }
    try { proj.mod && proj.mod.destroy && proj.mod.destroy(); } catch (e) { console.error(e); }
    if (D.core && D.core.boards) D.core.boards.flush(proj.id);   // sair do quadro grava na hora (o destroy() acabou de salvar em p.board)
    if (proj.stepObs) { proj.stepObs.disconnect(); proj.stepObs = null; }
    proj.chat = proj.mod = null;
  }
  /* aria-current="step" marca uma única etapa (a primeira em andamento). Com bancadas rodando em paralelo várias etapas ficam
     "em andamento" e o chat-view marca todas; aqui o atributo sobra só na primeira, sem mexer no que se vê nem no rótulo de cada etapa */
  function watchCurrentStep(mount) {
    const fix = () => { const cur = mount.querySelectorAll('.cv-step[aria-current="step"]'); for (let i = 1; i < cur.length; i++) cur[i].removeAttribute("aria-current"); };
    fix();
    const o = new MutationObserver(fix); o.observe(mount, { childList: true, subtree: true });
    return o;
  }
  const composer = () => $("#slot textarea");
  function chatBtn() {
    if (!proj) return;
    if (proj.view === "chat") { if (proj.mod && proj.mod.showChat) proj.mod.showChat(); setTimeout(() => { const c = composer(); if (c) c.focus(); }, proj.mod && proj.mod.showChat ? 60 : 0); return; }
    if (!proj.chat) return;
    const open = chatIsOpen(); (open ? proj.chat.close : proj.chat.open).call(proj.chat); chatOpen = !open; syncChatBtn();
    if (chatOpen) setTimeout(() => proj.chat && proj.chat.focus && proj.chat.focus(), 120);
  }
  function chatIsOpen() { return proj.chat && typeof proj.chat.isOpen === "function" ? !!proj.chat.isOpen() : chatOpen; }
  function syncChatBtn() {
    const b = $("#cbtn"); if (!b || !proj) return;
    b.hidden = proj.view !== "board";   // no chat o chefe já está na tela: o botão (blob) só existe no whiteboard
    /* botão de alternar: rótulo fixo e o estado em aria-pressed (o "Fechar" do próprio painel é o único com esse nome) */
    if (proj.view === "board") { b.setAttribute("aria-pressed", chatIsOpen()); b.setAttribute("aria-label", "Chat do chefe do projeto"); b.title = (chatIsOpen() ? "Esconder" : "Mostrar") + " o chat do chefe do projeto (C)"; }
    else { b.removeAttribute("aria-pressed"); b.setAttribute("aria-label", "Escrever para o chefe do projeto"); b.title = "Escrever para o chefe do projeto (C)"; }
  }
  function projectView(view, swap) {
    const p = proj.p, label = view === "chat" ? "Chat" : "Whiteboard";
    proj.view = view; projTeardown();
    $$(".pj-mode button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === view));
    placeInd(swap);
    const slot = $("#slot"); const hadFocus = slot.contains(document.activeElement);
    slot.innerHTML = `<div class="pbody pbody--${view}${swap ? " is-in" : ""}" id="${swap ? "main" : "main"}" tabindex="-1" aria-label="${label} do projeto ${esc(p.name)}"><div class="mount" id="mount"></div></div>`;
    const mount = $("#mount");
    if (view === "chat") {
      const pb = $("#panel-btn");
      const onPanel = (s) => { requestAnimationFrame(fitTop); if (!pb) return; pb.setAttribute("aria-expanded", String(s.open)); const l = (s.open ? "Fechar o painel" : "Mostrar o painel") + (s.n ? ` (${s.n} ${s.n === 1 ? "aba" : "abas"})` : ""); pb.setAttribute("aria-label", l); pb.title = l; $("#panel-n").textContent = s.n ? String(s.n) : ""; };
      proj.mod = safeMount(mount, "A visão de chat", () => window.ChatView && ChatView.mount(mount, { projectId: p.id, enxuto: !!window.ArmesSidebar, onPanel }));
      if (pb) { pb.hidden = !(proj.mod && proj.mod.togglePanel); pb.onclick = () => { if (proj && proj.mod && proj.mod.togglePanel) proj.mod.togglePanel(); }; }
      proj.stepObs = watchCurrentStep(mount);
      { const sc = $("#slot .cv-col--side"); if (sc && proj.roTop) proj.roTop.observe(sc); }   // arrastar a divisória muda a largura do painel
      if (firstChat === p.id) { firstChat = null; setTimeout(() => { const c = composer(); if (c) c.focus({ preventScroll: true }); }, 60); }
      else if (!swap) $("#main").focus({ preventScroll: true });
    } else {
      { const pb = $("#panel-btn"); if (pb) pb.hidden = true; }
      /* o quadro vem do núcleo (GET /api/projects/:id/board) antes de montar; o chat flutuante monta já (o quadro o acha ao montar) */
      const BS = D.core && D.core.boards, me = proj;
      const fl = document.createElement("div"); fl.className = "fl"; $(".pbody").appendChild(fl);
      proj.chat = safeMount(fl, "O chat", () => window.GlobalChat && GlobalChat.mount(fl, { mode: "floating", trigger: $("#cbtn"), getContext: () => ({ projectId: p.id, benchId: null, selection: [] }), onClose: () => { chatOpen = false; syncChatBtn(); } }), true);
      if (proj.chat) { try { (chatOpen ? proj.chat.open : proj.chat.close).call(proj.chat); } catch (e) { console.error(e); } }
      const mountBoard = () => {
        if (proj !== me || proj.view !== "board" || !mount.isConnected || proj.mod) return;
        mount.removeAttribute("aria-busy");
        proj.mod = safeMount(mount, "O whiteboard", () => window.BoardApp && BoardApp.mount(mount, { projectId: p.id }));
        if (proj.mod && BS && BS.failed(p.id) && proj.mod.flash) proj.mod.flash("Não consegui abrir o quadro salvo deste projeto. O que você fizer agora não será salvo.");
      };
      if (BS && !BS.loaded(p.id)) { mount.setAttribute("aria-busy", "true"); BS.load(p.id).then(mountBoard, mountBoard); } else mountBoard();
      if (!swap) $("#main").focus({ preventScroll: true });
    }
    if (swap && !hadFocus && document.activeElement === document.body) $("#main").focus({ preventScroll: true });
    syncChatBtn(); setTitle(p.name + " · " + label); fitTop();
  }

  /* contexto, custo e informações (fiéis a harness/project.html) */
  function seg(list, tot, fmt, key) {
    return { bar: list.map((c, i) => `<i data-k="${key}${i}" style="width:${(c[1] / tot * 100).toFixed(2)}%;--seg:${c[2]}" title="${esc(c[0])}: ${fmt(c[1])}"></i>`).join(""),
      leg: list.map((c, i) => `<li tabindex="0" data-k="${key}${i}"><i style="--seg:${c[2]}"></i><span>${esc(c[0])}</span><span class="num">${fmt(c[1])}</span></li>`).join("") };
  }
  const pct1 = (v) => (v < 10 && Math.round(v * 10) % 10 ? (Math.round(v * 10) / 10).toFixed(1).replace(".", ",") : String(Math.round(v))) + "%";
  function renderUsage() {
    const p = proj.p, u = D.usageOf(p), N = ["Sistema e regras", "Conversa", "Arquivos do projeto", "Ferramentas"], C = ["var(--ink)", "var(--agent-gray)", "var(--agent-brown)", "var(--agent-green)"];
    const raw = u.reduce((a, b) => a + b, 0), used = Math.round(raw); p.ctx = Math.round(raw * 10) / 10;
    const af = document.activeElement, keep = af && af.dataset && af.dataset.k && af.closest("#usage-pop") ? af.dataset.k : null;   // se o foco está numa legenda, ele volta para ela
    const sc = seg(N.map((n, i) => [n, u[i], C[i]]).concat([["Livre", Math.max(0, 100 - raw), "var(--surface-3)"]]), 100, pct1, "c");
    $("#b-ctx").innerHTML = sc.bar; $("#l-ctx").innerHTML = sc.leg;
    const mil = raw * 2;
    $("#c-big").innerHTML = used + "<small>%</small>"; $("#c-sub").textContent = `Contexto usado · ${(mil < 10 ? (Math.round(mil * 10) / 10).toFixed(1).replace(".", ",") : Math.round(mil))} mil de 200 mil tokens`;
    $("#u-pct").textContent = used + "%"; $("#u-mini").innerHTML = `<i style="width:${Math.min(100, raw)}%;--seg:var(--ink)"></i>`;
    const parts = p.cost.parts.map((c, i) => [c[0], c[1], BC[i % BC.length]]), tot = p.cost.parts.reduce((a, c) => a + c[1], 0) || 1, sk = seg(parts, tot, usd, "k");
    $("#b-cost").innerHTML = sk.bar; $("#l-cost").innerHTML = sk.leg; $("#u-cost").textContent = usd(p.cost.total); $("#u-cost2").textContent = usd(p.cost.total);
    $("#usage-btn").setAttribute("aria-label", `Contexto ${used}%, custo ${usd(p.cost.total)}. Ver detalhes`);
    if (D.live) {   // modo real: contexto pequeno aparece com uma casa (0,3%), e compactar ainda não existe no núcleo
      const small = pct1(raw); $("#u-pct").textContent = small; $("#c-big").innerHTML = esc(small.replace("%", "")) + "<small>%</small>";
      $("#usage-btn").setAttribute("aria-label", `Contexto ${small}, custo ${usd(p.cost.total)}. Ver detalhes`);
      $("#compact").hidden = true;
    }
    const mes = window.UsoMes ? UsoMes.html(D.usoMes) : ""; $("#u-mes").hidden = !mes; $("#u-mes").innerHTML = mes;
    $("#compact").disabled = u[1] <= 3; $("#compact").title = u[1] <= 3 ? "A conversa ainda é curta para compactar" : "";
    $$("#usage-pop .bar, #u-mini").forEach((x) => x.setAttribute("aria-hidden", "true"));
    if (keep) { const li = $(`#usage-pop li[data-k="${keep}"]`); if (li) li.focus({ preventScroll: true }); }
  }
  function fillInfo() {
    const p = proj.p, pm = D.PLAT_MAP || {}, pls = Array.isArray(p.plataformas) ? p.plataformas : [];
    const platNames = pls.map((id) => (pm[id] && pm[id].curto) || id);
    const badgeTxt = platNames.length > 1 ? `${platNames[0]} +${platNames.length - 1}` : (platNames[0] || TYPES[p.kind] || "A definir");
    $("#p-name").textContent = p.name; $("#p-btn").title = p.name; $("#p-type").innerHTML = ico(p.kind === "mobile" ? "mobile" : p.kind === "hardware" ? "hardware" : "web", 14) + " " + esc(badgeTxt);
    $("#p-sum").textContent = p.summary || "Sem resumo ainda.";
    $("#i-type").textContent = platNames.length ? platNames.join(", ") : "Definir na conversa";
    const dsEl = $("#i-ds"); if (dsEl) dsEl.textContent = p.designSystemCompartilhado ? "Compartilhado entre plataformas" : "Individual";
    $("#i-ben").textContent = p.benches.map((b) => b.name).join(", ") || "Nenhuma ainda"; $("#i-cr").textContent = p.createdAt || "";
    const semBancadas = p.modo === "conversa"; $("#i-ben-k").hidden = semBancadas; $("#i-ben").hidden = semBancadas;
  }
  function wirePops() {
    const p = proj.p, ub = $("#usage-btn"), pb = $("#p-btn"), us = $("#usage"), info = $("#info"), pid = $("#pid");
    let excluindo = false;
    const mode = (edit) => { $('[data-pane="read"]').hidden = edit; $('[data-pane="edit"]').hidden = !edit; if (!excluindo) { $("#i-conf").hidden = true; $("#i-dconf").hidden = true; } $("#i-err").hidden = true; $("#i-aerr").hidden = true; };
    const mostra = (el) => { el.hidden = false; el.scrollIntoView({ block: "nearest" }); };   // a confirmação fica à vista no balão (ele rola quando a janela é baixa)
    const usage = (open, refocus) => { $("#usage-pop").classList.toggle("is-open", open); ub.setAttribute("aria-expanded", open); if (open) pops.usage = { close: (r) => usage(false, r) }; else { delete pops.usage; if (refocus) ub.focus(); } };
    const infoF = (open, refocus) => { info.classList.toggle("is-open", open); pb.setAttribute("aria-expanded", open); if (open) { pops.info = { close: (r) => infoF(false, r) }; mode(false); setTimeout(() => $("#i-edit") && $("#i-edit").focus({ preventScroll: true }), 60); } else { delete pops.info; if (refocus) pb.focus(); } };
    ub.onclick = () => { const o = !$("#usage-pop").classList.contains("is-open"); closePops("usage"); usage(o); };
    pb.onclick = () => { const o = !info.classList.contains("is-open"); closePops("info"); infoF(o); };
    $("#i-edit").onclick = () => {
      $("#i-name").value = p.name; $("#i-sum").value = p.summary || "";
      const curPlats = new Set(Array.isArray(p.plataformas) ? p.plataformas : []);
      $$("#i-plats input").forEach((inp) => { inp.checked = curPlats.has(inp.value); });
      mode(true); $("#i-name").focus();
    };
    $("#i-cancel").onclick = () => { mode(false); $("#i-edit").focus(); };
    $("#i-name").addEventListener("input", () => { $("#i-name").removeAttribute("aria-invalid"); $("#i-err").hidden = true; });
    const badName = (t) => { $("#i-name").setAttribute("aria-invalid", "true"); $("#i-err").textContent = t; $("#i-err").hidden = false; $("#i-name").focus(); };
    $("#i-save").onclick = () => {
      const n = $("#i-name").value.replace(/\s+/g, " ").trim();
      if (!n) return badName("Dê um nome ao projeto.");
      if (D.projects.some((x) => x !== p && x.name.toLowerCase() === n.toLowerCase())) return badName("Já existe um projeto com esse nome.");
      if (D.live) {   // modo real: PATCH no núcleo; também atualiza plataformas se mudaram
        const sv = $("#i-save"); sv.disabled = true;
        const nextPlats = [...$$("#i-plats input:checked")].map((inp) => inp.value);
        const prevPlats = Array.isArray(p.plataformas) ? p.plataformas : [];
        const platsMudaram = nextPlats.length !== prevPlats.length || nextPlats.some((x, idx) => x !== prevPlats[idx]);
        Promise.resolve()
          .then(() => D.core.update(p.id, { name: n, summary: $("#i-sum").value.trim() }))
          .then(() => (platsMudaram && D.core.setPlataformas ? D.core.setPlataformas(p.id, { plataformas: nextPlats }) : null))
          .then(() => {
            sv.disabled = false; if (!proj || proj.p !== p) return;
            fillInfo(); fitTop(); setTitle(p.name + " · " + (proj.view === "chat" ? "Chat" : "Whiteboard")); infoF(false, true); toast("Projeto salvo.");
          }, (err) => { sv.disabled = false; badName(err.message || "Não consegui salvar o projeto."); });
        return;
      }
      p.name = n; p.summary = $("#i-sum").value.trim(); fillInfo(); setTitle(p.name + " · " + (proj.view === "chat" ? "Chat" : "Whiteboard")); D.emit("projects", p); infoF(false, true); toast("Projeto salvo.");
    };
    $("#i-arch").onclick = () => { if (excluindo) return; $("#i-dconf").hidden = true; $("#i-aerr").hidden = true; mostra($("#i-conf")); $("#i-yes").focus({ preventScroll: true }); };
    $("#i-no").onclick = () => { $("#i-conf").hidden = true; $("#i-arch").focus(); };
    $("#i-yes").onclick = () => {
      if (D.live) {   // modo real: DELETE arquiva no núcleo (para o que estiver rodando; nada é apagado)
        const y = $("#i-yes"); y.disabled = true;
        if (proj) proj.saindo = true;
        D.core.archive(p.id).then(() => { toast("Projeto arquivado."); go("#/"); }, (err) => { if (proj) proj.saindo = false; y.disabled = false; $("#i-aerr").textContent = err.message || "Não consegui arquivar o projeto."; $("#i-aerr").hidden = false; y.focus(); });
        return;
      }
      if (proj) proj.saindo = true; p.archived = true; D.emit("projects", p); toast("Projeto arquivado."); go("#/");
    };
    $("#i-del").onclick = () => { if (excluindo) return; $("#i-conf").hidden = true; $("#i-aerr").hidden = true; $("#i-derr").hidden = true; $("#i-dname").value = ""; $("#i-dyes").disabled = true; mostra($("#i-dconf")); $("#i-dname").focus({ preventScroll: true }); };
    $("#i-dno").onclick = () => { if (excluindo) return; $("#i-dconf").hidden = true; $("#i-del").focus(); };
    $("#i-dname").oninput = () => { $("#i-derr").hidden = true; $("#i-dyes").disabled = $("#i-dname").value.trim() !== p.name; };
    $("#i-dname").onkeydown = (e) => { if (e.key === "Enter" && !$("#i-dyes").disabled) $("#i-dyes").click(); };
    $("#i-dyes").onclick = () => {
      // não desliga o botão no clique (o segundo clique de um duplo cairia no texto e o selecionaria): ignora enquanto exclui
      const y = $("#i-dyes"); if (excluindo || $("#i-dname").value.trim() !== p.name) return;
      excluindo = true; y.setAttribute("aria-busy", "true"); y.textContent = "Excluindo…"; $("#i-derr").hidden = true;
      if (D.live) {   // modo real: o núcleo para o que estiver rodando, apaga a pasta e o histórico
        if (proj) proj.saindo = true;
        D.core.excluir(p.id, $("#i-dname").value.trim()).then(() => { toast("Projeto excluído."); go("#/"); }, (err) => {
          excluindo = false; if (proj) proj.saindo = false; y.removeAttribute("aria-busy"); y.textContent = "Excluir de vez";
          $("#i-derr").textContent = err.message || "Não consegui excluir o projeto."; $("#i-derr").hidden = false; y.focus();
        });
        return;
      }
      if (proj) proj.saindo = true; const i = D.projects.indexOf(p); if (i >= 0) D.projects.splice(i, 1); D.emit("projects", null); toast("Projeto excluído."); go("#/");
    };
    $("#compact").onclick = () => {
      p._ctx[1] = Math.max(2, Math.round(p._ctx[1] * .25)); renderUsage(); toast("Conversa compactada.");
      if ($("#compact").disabled) { const li = $("#l-ctx li[data-k='c1']"); if (li) li.focus({ preventScroll: true }); }   // o botão desliga: o foco não pode se perder
    };
    const hl = (k) => $$("#usage-pop .bar i").forEach((i) => i.classList.toggle("is-hl", !!k && i.dataset.k === k)), pop = $("#usage-pop");
    pop.addEventListener("mouseover", (e) => { const li = e.target.closest("li[data-k]"); hl(li ? li.dataset.k : null); });
    pop.addEventListener("focusin", (e) => { const li = e.target.closest("li[data-k]"); hl(li ? li.dataset.k : null); });
    pop.addEventListener("mouseleave", () => hl(null)); pop.addEventListener("focusout", () => hl(null));
    pop.addEventListener("keydown", (e) => { if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return; const l = $$("#usage-pop li[tabindex], #usage-pop button:not(:disabled)"), i = l.indexOf(document.activeElement); if (i < 0) return; e.preventDefault(); l[Math.max(0, Math.min(l.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))].focus(); });
    const away = (sel, k) => $(sel).addEventListener("focusout", (e) => { if (e.relatedTarget && !e.relatedTarget.closest(sel) && pops[k]) pops[k].close(false); });
    away("#usage", "usage"); away("#pid", "info");
  }

  /* ───────── globais ───────── */
  /* "Perguntar sobre isto" num diagrama (modal, aba ou peça do quadro): o diagrama já mandou os itens como contexto do chat;
     aqui o chat aparece (no whiteboard ele estava fechado) e o foco vai para a caixa de mensagem */
  D.on("ask-chat", (d) => {
    if (!proj || !d || d.projectId !== proj.id) return;
    if (proj.view === "board" && proj.chat && !chatIsOpen()) { try { proj.chat.open(); } catch (e) { console.error(e); } chatOpen = true; syncChatBtn(); }
    setTimeout(() => {
      if (!proj) return;
      if (proj.view === "board") { if (proj.chat && chatIsOpen() && proj.chat.focus) proj.chat.focus(); }
      else { if (proj.mod && proj.mod.showChat) proj.mod.showChat(); const c = composer(); if (c) setTimeout(() => c.focus({ preventScroll: true }), 60); }
    }, 80);   // depois de o modal devolver o foco ao que estava antes
  });
  document.addEventListener("click", (e) => {
    if (!Object.keys(pops).length) return;
    if (!e.target.closest("#usage") && pops.usage) pops.usage.close(false);
    if (!e.target.closest("#pid") && pops.info) pops.info.close(false);
    if (!e.target.closest("#dr-del") && pops.del) pops.del.close(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const k = Object.keys(pops)[0]; if (k) { pops[k].close(true); e.preventDefault(); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]"))) return;
    const r = parse().name;
    if ((e.key === "c" || e.key === "C") && r === "project" && proj) { e.preventDefault(); chatBtn(); }
    else if ((e.key === "g" || e.key === "G") && window.ArmesGlobal && r !== "error") { e.preventDefault(); ArmesGlobal.toggle(document.querySelector("[data-global-btn]")); }
  });
  /* conteúdo adicionado pelos módulos pode trazer <i data-icon>: mantém os ícones montados */
  if (window.ArmesIcons) new MutationObserver((recs) => {
    /* olha só o que entrou (não a tela inteira a cada lote de mudanças: o whiteboard tem milhares de nós) */
    const hosts = new Set();
    for (const r of recs) for (const n of r.addedNodes) if (n.nodeType === 1 && (n.matches("i[data-icon]") || n.querySelector("i[data-icon]"))) hosts.add(n.matches("i[data-icon]") ? n.parentNode : n);
    hosts.forEach((h) => { if (h && h.isConnected) ArmesIcons.mount(h); });
  }).observe(screen, { childList: true, subtree: true });

  /* tema guardado e inválido (corrompido): descartado antes de a tela pintar; o botão de tema acompanha o tema de agora */
  { const cur = document.documentElement.dataset.theme; if (cur && !validTheme(cur)) delete document.documentElement.dataset.theme; getTheme(); }
  new MutationObserver(paintThemeBtns).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  try { window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", paintThemeBtns); } catch (e) {}

  render();
})();
