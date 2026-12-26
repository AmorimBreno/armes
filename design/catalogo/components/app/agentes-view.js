/* Armes · AgentesView: o que cada agente fez em cada mensagem do chat simples (docs/PLANO-VERSAO-SIMPLES.md, 3.10).
   Uma linha por mensagem sua, a mais nova em cima; aberta, mostra o chefe e, embaixo dele, os especialistas que ele chamou:
   pedido, entrega, ações, conferências que dispararam, nível, modelo, esforço, tempo, cache e custo. Em cima, os servidores MCP do
   projeto (mcp-view.js), com pedir e desligar: pedir só abre o cartão no chat.
   Requer: harness/harness.js (Hz), app-data.js (AppData), chat-elements.js (ChatEls). Dados: GET /api/projects/:id/delegacoes e /mcp.
   API: AgentesView.mount(el, { projectId }) -> { refresh(), destroy() }; AgentesView.acaoHtml, metaDoNo, situacao e tituloDe, para os testes. Só pergunta ao núcleo com a aba à vista. */
(function (g) {
  "use strict";
  const { ico, esc, pill } = g.Hz;
  const AD = g.AppData;
  const LIMITE = 200;      // nós lidos (o núcleo devolve os mais recentes)
  const POR_VEZ = 20;      // mensagens desenhadas por vez
  const ESPERA = 700;      // junta os eventos de um turno numa leitura só

  const ESTADO = { rodando: ["running", "Trabalhando"], ok: ["done", "Concluído"], parcial: ["waiting", "Parcial"], falhou: ["error", "Falhou"], parado: ["paused", "Parado"] };
  /* a mensagem mostra o que o recibo diz do trabalho, e não como terminou a última chamada do chefe */
  const TRABALHO = { rodando: ESTADO.rodando, concluido: ESTADO.ok, nao_concluido: ["error", "Não concluído"], parado: ESTADO.parado, esperando_resposta: ["waiting", "Esperando você"], esperando_plano: ["waiting", "Esperando você"], esperando_limite: ["waiting", "Esperando o limite do mês"] };
  /* [tom, rótulo] de um agente ou de uma mensagem. continuou: o mesmo trabalho seguiu numa mensagem mais nova */
  function situacao(no, esperando) {
    if (no.continuou) return ["paused", "Continuou"];
    if (no.estado === "rodando" && esperando) return ["waiting", "Esperando você"];
    if (no.trabalho === "concluido" && no.emParte) return ["waiting", "Concluído em parte"];
    return TRABALHO[no.trabalho] || ESTADO[no.estado] || ESTADO.parado;
  }
  const VERBO = { read_file: "leu", write_file: "gravou", edit_file: "editou", list_dir: "olhou a pasta", bash: "rodou", delegar: "chamou", perguntar: "perguntou", tarefas: "atualizou a lista de tarefas", usar_skill: "carregou o guia", entregar: "entregou",
    grep: "procurou", glob: "procurou arquivos", processo: "olhou o comando em segundo plano", capturar_tela: "capturou a tela", analisar_imagem: "mediu a imagem", analisar_site: "analisou o site",
    web_buscar: "pesquisou na web", web_ler: "leu a página", pedir_mcp: "pediu para ligar um servidor", contrato: "registrou o contrato", responder_revisao: "respondeu à revisão", relatar_revisao: "entregou a revisão",
    decidir_achado: "decidiu o achado", propor_plano: "propôs o plano", lista_de_itens: "dividiu o trabalho em itens" };
  /* o que mostrar ao lado do verbo: as ferramentas sem caminho nem comando guardam os parâmetros em JSON, que pode vir cortado */
  const CAMPO = { grep: "pattern", glob: "pattern", processo: "id", capturar_tela: "url", analisar_site: "url", web_ler: "url", web_buscar: "consulta", usar_skill: "(?:nome|name|skill)", pedir_mcp: "servidor", perguntar: "pergunta" };
  const ESFORCO = { minimal: "mínimo", low: "baixo", medium: "médio", high: "alto" };

  const plural = (n, um, muitos) => n + " " + (n === 1 ? um : muitos);
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
  const usd = (v) => "US$ " + (v > 0 && v < 0.01 ? v.toFixed(4) : (v || 0).toFixed(2)).replace(".", ",");
  const mil = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(".", ",") + " mil" : String(n || 0));
  const dur = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 1 ? "menos de 1 s" : s >= 60 ? Math.floor(s / 60) + " min " + (s % 60) + " s" : s + " s"; };
  const hora = (ts) => { const d = new Date(ts), h = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); return d.toDateString() === new Date().toDateString() ? h : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " " + h; };
  function alvoDe(f) {
    const r = String(f.resumo || "");
    if (r[0] !== "{") return r;
    const m = CAMPO[f.nome] && new RegExp('"' + CAMPO[f.nome] + '":"((?:[^"\\\\]|\\\\.)*)').exec(r); if (!m) return "";   // JSON cru não diz nada a quem lê
    try { return JSON.parse('"' + m[1] + '"'); } catch (e) { return m[1]; }
  }
  /* mcp__servidor__ferramenta: diz de qual servidor é */
  const verboDe = (nome) => { const m = /^mcp__([^_].*?)__(.+)$/.exec(nome); return m ? "usou " + m[2] + " do servidor " + m[1] : VERBO[nome] || String(nome).replace(/_/g, " "); };
  function acaoHtml(f) {
    const st = f.status === "denied" ? '<span class="av-bad">bloqueada</span>' : f.status === "error" ? '<span class="av-bad">falhou</span>' : "", alvo = f.nome === "tarefas" || f.nome === "entregar" ? "" : alvoDe(f);
    return `<li><span>${esc(verboDe(f.nome))}</span>${alvo ? ` <code title="${esc(alvo)}">${esc(clip(alvo, 140))}</code>` : ""}${st}${f.ms >= 1000 ? `<span class="av-ms">${dur(f.ms)}</span>` : ""}</li>`;
  }
  /* a linha de dados de um agente. O cache é lido à parte do `input`: "lidos" soma os dois; sem registro de cache, não inventa zero */
  function metaDoNo(no) {
    const lidos = (no.input || 0) + (no.cacheRead || 0) + (no.cacheWrite || 0), nomeModelo = g.ModelMenu && g.ModelMenu.nome ? g.ModelMenu.nome : (x) => x;
    return [no.nivel && !no.pai ? "Nível " + (g.NivelMenu ? g.NivelMenu.nome(no.nivel) : no.nivel) : "", no.reserva ? nomeModelo(no.reserva) + " (reserva)" : no.modelo ? nomeModelo(no.modelo) : "", no.esforco ? "esforço " + (ESFORCO[no.esforco] || no.esforco) : "", plural(no.turnos || 0, "turno", "turnos"),
      lidos || no.output ? mil(lidos) + " lidos" + (no.cacheRead == null ? "" : " (" + mil(no.cacheRead) + " do cache)") + ", " + mil(no.output) + " escritos" : "", dur((no.fim || Date.now()) - no.inicio), usd(no.custoUsd)].filter(Boolean);
  }
  /* o pedido da pessoa. Sem o título do núcleo (registro antigo), sai o que o app escreveu antes dele: "[Armes, continuar] ... Pedido do usuário: X" */
  const tituloDe = (raiz) => String(raiz.titulo || (raiz.pedido && (raiz.pedido.texto || raiz.pedido.tarefa)) || "Mensagem").replace(/^\[Armes, [^\]]*\][^]*?Pedido do usuário:\s+/, "").replace(/\s+/g, " ").trim();
  const lista = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
  const soma = (no) => (no.custoUsd || 0) + lista(no.filhos).reduce((s, f) => s + soma(f), 0);

  function mount(el, o) {
    const pid = o.projectId;
    let dados = null, erro = "", dead = false, lendo = false, denovo = false, timer = 0, mostrar = POR_VEZ, html = "";
    const abertos = new Set();   // chaves abertas: mensagem, "pedido:<id>", "acoes:<id>"
    let ultima = "";

    el.classList.add("av-panel"); el.innerHTML = '<div class="av-mcp" data-mcp-box hidden></div><div data-av-box></div>';
    const caixa = el.querySelector("[data-av-box]"), mcpEl = el.querySelector("[data-mcp-box]");

    const ela = () => (g.ChatEls && g.ChatEls.quem ? g.ChatEls.quem(AD.get(pid)) : { nome: "Chefe", cor: "" });   // quem conduz: o chefe, ou o Armes fora de projeto
    const nomeDe = (no) => (no.agente === "principal" ? ela().nome : no.agente === "medicao" ? "Medição" : (dados.agentes && dados.agentes[no.agente] && dados.agentes[no.agente].nome) || no.agente);
    const papelDe = (no) => (dados.agentes && dados.agentes[no.agente] && dados.agentes[no.agente].papel) || "chefe";
    const rosto = (no, size) => (g.ChatEls && g.ChatEls.faceHTML ? g.ChatEls.faceHTML(papelDe(no), size, null, undefined, ela().cor) : "");
    /* o registro só diz "rodando"; quem está parado numa pergunta vem do estado ao vivo da equipe */
    const espera = (no) => {
      const p = AD.get(pid), vivos = lista(p && p.equipe && p.equipe.agentes);
      if (no.pai) return vivos.some((a) => a.id === no.id && a.state === "waiting");
      const filhos = lista(no.filhos).filter((x) => x.estado === "rodando");
      return filhos.length > 0 && filhos.every(espera);
    };
    const estado = (no) => pill(...situacao(no, no.estado === "rodando" && espera(no)));

    /* parte que abre e fecha; o que está dentro só é escrito quando aberto (uma conversa longa tem milhares de ações) */
    function dobra(chave, titulo, corpo, cls) {
      const on = abertos.has(chave), id = "av-" + chave.replace(/[^\w-]/g, "_");
      return `<div class="av-fold${cls ? " " + cls : ""}"><button type="button" class="av-fold__b" data-av="${esc(chave)}" aria-expanded="${on}" aria-controls="${esc(id)}"><span class="av-chev" aria-hidden="true">${ico("chevron-right", 14)}</span><span>${titulo}</span></button><div class="av-fold__c" id="${esc(id)}"${on ? "" : " hidden"}>${on ? corpo() : ""}</div></div>`;
    }
    const itens = (titulo, xs) => (xs.length ? `<div class="av-list"><b>${titulo}</b><ul>${xs.map((x) => `<li>${x}</li>`).join("")}</ul></div>` : "");

    function pedidoHtml(no) {
      const p = no.pedido || {};
      return `<p class="av-tx">${esc(p.tarefa || p.texto || "")}</p>` +
        (p.contexto ? `<p class="av-tx"><b>Contexto:</b> ${esc(p.contexto)}</p>` : "") +
        itens("Arquivos citados", lista(p.arquivos).map((a) => `<code>${esc(a)}</code>`)) +
        (p.pronto_quando ? `<p class="av-tx"><b>Pronto quando:</b> ${esc(p.pronto_quando)}</p>` : "");
    }
    function entregaHtml(no) {
      const e = no.entrega; if (!e) return "";
      const texto = e.resumo || e.resposta || (e.erro ? "Erro: " + e.erro : "");
      /* prova é um comando e o que ele disse, ou um trecho de arquivo e o que ele mostra */
      const ev = (x) => { const diz = x.resultado || x.mostra; return `<code>${esc(clip(String(x.comando || [x.arquivo, x.linhas].filter(Boolean).join(":")), 200))}</code>${diz ? " " + esc(clip(String(diz), 200)) : ""}`; };
      return (texto ? `<p class="av-tx av-tx--main">${esc(clip(texto, 1200))}</p>` : "") +
        itens("Arquivos gravados", lista(e.arquivos).map((a) => `<button type="button" class="av-file" data-file="${esc(a)}">${esc(a)}</button>`)) +
        itens("Provas conferidas", lista(e.evidenciasValidas).map(ev)) +
        itens("Provas descartadas (não batem com o que ele rodou)", lista(e.evidenciasDescartadas).map(ev)) +
        itens("Ficou pendente", lista(e.pendente).map((x) => esc(x))) +
        itens("Perguntas para você", lista(e.perguntas).map((x) => esc(x)));
    }
    function noHtml(no) {
      const acoes = lista(no.ferramentas), disparos = lista(no.disparos).filter((d) => !/^snapshot antes/.test(d)), filhos = lista(no.filhos);
      const especialista = !!no.pai;
      return `<li class="av-no"><div class="av-no__top"><span class="av-face" aria-hidden="true">${rosto(no, 26)}</span><b>${esc(nomeDe(no))}</b>${estado(no)}` +
        (especialista && no.estado === "rodando" ? `<button type="button" class="cv-mini av-stop" data-stop="${esc(no.id)}" aria-label="Parar ${esc(nomeDe(no))}">Parar</button>` : "") + "</div>" +
        `<p class="av-meta">${metaDoNo(no).map((x) => `<span>${esc(x)}</span>`).join("")}</p>` +
        entregaHtml(no) +
        (especialista ? dobra("pedido:" + no.id, "Pedido do chefe", () => pedidoHtml(no)) : "") +
        (acoes.length ? dobra("acoes:" + no.id, plural(acoes.length, "ação", "ações"), () => `<ol class="av-acts">${acoes.map(acaoHtml).join("")}</ol>`) : "") +
        (disparos.length ? dobra("conf:" + no.id, plural(disparos.length, "conferência disparou", "conferências dispararam"), () => `<ul class="av-acts">${disparos.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>`, "is-warn") : "") +
        (filhos.length ? `<ul class="av-kids">${filhos.map(noHtml).join("")}</ul>` : "") + "</li>";
    }
    function msgHtml(raiz) {
      const texto = tituloDe(raiz);
      const n = lista(raiz.filhos).length, on = abertos.has(raiz.id), pronto = situacao(raiz, false)[0] === "done";
      return `<li class="av-msg${on ? " is-open" : ""}"><button type="button" class="av-msg__b" data-av="${esc(raiz.id)}" aria-expanded="${on}"><span class="av-chev" aria-hidden="true">${ico("chevron-right", 14)}</span><span class="av-msg__t"><span class="av-msg__q" title="${esc(clip(texto, 400))}">${esc(clip(texto, 160))}</span><span class="av-meta"><span>${hora(raiz.inicio)}</span><span>${n ? plural(n, "especialista", "especialistas") : "só o " + (ela().solta ? "Armes" : "chefe")}</span><span>${usd(soma(raiz))}</span></span></span>${pronto ? "" : estado(raiz)}</button>${on ? `<ul class="av-tree">${noHtml(raiz)}</ul>` : ""}</li>`;
    }

    function draw() {
      if (dead) return;
      let h;
      if (!dados) h = erro ? `<p class="cv-empty" role="alert">${esc(erro)} <button type="button" class="cv-mini" data-again>Tentar de novo</button></p>` : '<p class="cv-empty" role="status">Lendo o que os agentes fizeram…</p>';
      else {
        const raizes = lista(dados.arvore).slice().reverse();
        if (raizes.length && raizes[0].id !== ultima) { ultima = raizes[0].id; abertos.add(ultima); }   // a mensagem mais nova já entra aberta
        const total = raizes.reduce((s, r) => s + soma(r), 0);
        h = `<div class="av-box"><div class="cv-sechead"><h2>Agentes</h2>${raizes.length ? `<span class="av-total">${plural(raizes.length, "mensagem", "mensagens")} · ${usd(total)}</span>` : ""}</div>` +
          (raizes.length ? `<ul class="av-msgs">${raizes.slice(0, mostrar).map(msgHtml).join("")}</ul>` + (raizes.length > mostrar ? '<button type="button" class="cv-mini av-more" data-more-msgs>Mostrar mais antigas</button>' : "")
            : '<p class="cv-empty">Nada por aqui ainda. Quando você mandar uma mensagem, esta aba mostra o que o chefe e os especialistas fizeram e quanto custou.</p>') + "</div>";
      }
      if (h === html) return;
      /* redesenha sem perder o foco nem a rolagem */
      const f = document.activeElement, chave = f && el.contains(f) ? f.getAttribute("data-av") : null, top = el.scrollTop;
      html = h; caixa.innerHTML = h; el.scrollTop = top;
      if (chave) { const b = [...el.querySelectorAll("[data-av]")].find((x) => x.getAttribute("data-av") === chave); if (b) b.focus({ preventScroll: true }); }
    }

    /* ── servidores MCP: a situação vem do GET ao montar e depois pelo evento 'mcp'. Núcleo sem a rota: a parte some ── */
    let mcpAviso = null, mcpAberto = false, mcpIndo = "";
    function drawMcp() {
      const p = AD.get(pid), ss = lista(p && p.mcp); if (dead || !g.McpView) return;
      mcpEl.hidden = !ss.length; if (!ss.length) return;
      const n = (f) => ss.filter((s) => f(s.estado)).length, ligados = n((e) => e === "ligado"), seus = n((e) => e !== "ligado" && e !== "ligando" && e !== "desligado");
      const f = document.activeElement, foco = f && mcpEl.contains(f) ? f.getAttribute("data-mcp") || (f.tagName === "SUMMARY" ? "resumo" : f.closest("details") && "resumo") : "";
      const abertas = new Set([...mcpEl.querySelectorAll(".mcpv__it")].filter((li) => li.querySelector("details[open]")).map((li) => li.dataset.mcpId));
      mcpEl.innerHTML = '<details class="av-mcp__d"' + (mcpAberto ? " open" : "") + '><summary><span class="av-chev" aria-hidden="true">' + ico("chevron-right", 14) + "</span><span><b>Servidores MCP</b> " + [ligados ? plural(ligados, "ligado", "ligados") : "nenhum ligado", seus && plural(seus, "precisa de você", "precisam de você")].filter(Boolean).join(" · ") + "</span></summary>" +
        (mcpAviso ? '<p class="av-mcp__av' + (mcpAviso[0] ? " is-err" : "") + '" role="' + (mcpAviso[0] ? "alert" : "status") + '">' + esc(mcpAviso[1]) + "</p>" : "") + g.McpView.lista(ss, { especialistas: p.especialistas }) + "</details>";
      mcpEl.querySelectorAll(".mcpv__it").forEach((li) => {
        const b = li.querySelector("[data-mcp]"), id = b ? b.dataset.mcp : ""; li.dataset.mcpId = id;
        if (id && abertas.has(id)) li.querySelector("details").open = true;
        if (b && id === mcpIndo) { b.disabled = true; b.setAttribute("aria-busy", "true"); }
      });
      if (foco) { const b = [...mcpEl.querySelectorAll("[data-mcp]")].find((x) => x.dataset.mcp === foco && !x.disabled) || mcpEl.querySelector("summary"); if (b) b.focus({ preventScroll: true }); }
    }
    async function agirMcp(id, acao) {
      if (mcpIndo) return;
      mcpIndo = id; mcpAviso = null; drawMcp();
      try { await AD.core.mcpAcao(pid, id, acao); mcpAviso = [false, acao === "pedir" ? "O pedido está no chat, esperando o seu ok. Nada roda antes dele." : "Servidor desligado.", acao === "pedir" ? id : ""]; }
      catch (e) { mcpAviso = [true, (e && e.message) || "Não consegui fazer isso agora."]; }
      mcpIndo = ""; drawMcp();
      const b = [...mcpEl.querySelectorAll("[data-mcp]")].find((x) => x.dataset.mcp === id); if (b && !dead && (document.activeElement === document.body || mcpEl.contains(document.activeElement))) b.focus({ preventScroll: true });
    }
    mcpEl.addEventListener("toggle", (e) => { if (e.target.classList.contains("av-mcp__d")) mcpAberto = e.target.open; }, true);
    mcpEl.addEventListener("click", (e) => { const b = e.target.closest("[data-mcp-acao]"); if (b) agirMcp(b.dataset.mcp, b.dataset.mcpAcao); });

    const visivel = () => !el.hidden && el.offsetParent !== null;
    async function ler() {
      clearTimeout(timer); timer = 0;
      if (dead) return;
      if (lendo) { denovo = true; return; }
      if (!AD.core || !AD.core.delegacoes) { erro = "Sem conexão com o núcleo do Armes."; draw(); return; }
      lendo = true;
      try { dados = await AD.core.delegacoes(pid, LIMITE); erro = ""; }
      catch (e) { erro = (e && e.message) || "Não consegui ler o que os agentes fizeram."; }
      lendo = false;
      draw();
      if (denovo) { denovo = false; agendar(); }
    }
    function agendar() { if (!dead && !timer && visivel()) timer = setTimeout(ler, ESPERA); }

    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-av]");
      if (b) { const k = b.getAttribute("data-av"); if (abertos.has(k)) abertos.delete(k); else abertos.add(k); draw(); return; }
      if (e.target.closest("[data-again]")) { erro = ""; draw(); ler(); return; }
      if (e.target.closest("[data-more-msgs]")) { mostrar += POR_VEZ; draw(); return; }
      const f = e.target.closest("[data-file]"); if (f) { AD.core.abrirArquivo(pid, f.dataset.file).then((erro) => { if (erro && g.Hz && g.Hz.toast) g.Hz.toast(esc(erro)); }); return; }
      const s = e.target.closest("[data-stop]"); if (s) { s.disabled = true; AD.core.pararAgente(pid, s.dataset.stop).then(agendar, () => { s.disabled = false; }); }
    });
    const offMcp = AD.on("mcp", (ev) => { if (ev && ev.projectId === pid) drawMcp(); });
    /* respondido o cartão, o aviso de que ele espera já não vale */
    const offMsg = AD.on("messages", (ev) => { const a = ev && ev.projectId === pid && ev.msg && ev.msg.ask; if (mcpAviso && mcpAviso[2] && a && a.picked && a.mcp && a.mcp.servidor === mcpAviso[2]) { mcpAviso = null; drawMcp(); } });
    if (g.McpView && AD.core && AD.core.temNiveis && AD.core.temNiveis()) AD.core.mcp(pid).catch(() => {});
    const offs = ["equipe", "act", "usage"].map((k) => AD.on(k, (ev) => { if ((typeof ev === "string" ? ev : ev && ev.projectId) === pid) agendar(); }));

    draw(); ler();
    return { refresh: ler, destroy() { if (dead) return; dead = true; clearTimeout(timer); offs.concat(offMcp, offMsg).forEach((f) => f && f()); } };
  }

  g.AgentesView = { mount, acaoHtml, metaDoNo, situacao, tituloDe };
})(window);
