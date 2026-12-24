/* Armes · AgentesView: o que cada agente fez em cada mensagem do chat simples (docs/PLANO-VERSAO-SIMPLES.md, 3.10).
   Uma linha por mensagem sua, a mais nova em cima; aberta, mostra o chefe e, embaixo dele, os especialistas que ele chamou:
   pedido, entrega, ações, conferências que dispararam, modelo, tempo e custo.
   Requer: harness/harness.js (Hz), app-data.js (AppData), chat-elements.js (ChatEls). Dados: GET /api/projects/:id/delegacoes.
   API: AgentesView.mount(el, { projectId }) -> { refresh(), destroy() }. Só pergunta ao núcleo com a aba à vista. */
(function (g) {
  "use strict";
  const { ico, esc, pill } = g.Hz;
  const AD = g.AppData;
  const LIMITE = 200;      // nós lidos (o núcleo devolve os mais recentes)
  const POR_VEZ = 20;      // mensagens desenhadas por vez
  const ESPERA = 700;      // junta os eventos de um turno numa leitura só

  const ESTADO = { rodando: ["running", "Trabalhando"], ok: ["done", "Concluído"], parcial: ["waiting", "Parcial"], falhou: ["error", "Falhou"], parado: ["paused", "Parado"] };
  const VERBO = { read_file: "leu", write_file: "gravou", edit_file: "editou", list_dir: "olhou a pasta", bash: "rodou", delegar: "chamou", perguntar: "perguntou", tarefas: "atualizou a lista de tarefas", usar_skill: "carregou o guia", entregar: "entregou" };

  const plural = (n, um, muitos) => n + " " + (n === 1 ? um : muitos);
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
  const usd = (v) => "US$ " + (v > 0 && v < 0.01 ? v.toFixed(4) : (v || 0).toFixed(2)).replace(".", ",");
  const mil = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(".", ",") + " mil" : String(n || 0));
  const dur = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 1 ? "menos de 1 s" : s >= 60 ? Math.floor(s / 60) + " min " + (s % 60) + " s" : s + " s"; };
  const hora = (ts) => { const d = new Date(ts), h = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); return d.toDateString() === new Date().toDateString() ? h : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " " + h; };
  const lista = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
  const soma = (no) => (no.custoUsd || 0) + lista(no.filhos).reduce((s, f) => s + soma(f), 0);

  function mount(el, o) {
    const pid = o.projectId;
    let dados = null, erro = "", dead = false, lendo = false, denovo = false, timer = 0, mostrar = POR_VEZ, html = "";
    const abertos = new Set();   // chaves abertas: mensagem, "pedido:<id>", "acoes:<id>"
    let ultima = "";

    el.classList.add("av-panel");

    const nomeDe = (no) => (no.agente === "principal" ? "Chefe" : no.agente === "medicao" ? "Medição" : (dados.agentes && dados.agentes[no.agente] && dados.agentes[no.agente].nome) || no.agente);
    const papelDe = (no) => (dados.agentes && dados.agentes[no.agente] && dados.agentes[no.agente].papel) || "chefe";
    const rosto = (no, size) => (g.ChatEls && g.ChatEls.faceHTML ? g.ChatEls.faceHTML(papelDe(no), size) : "");
    /* o registro só diz "rodando"; quem está parado numa pergunta vem do estado ao vivo da equipe */
    const espera = (no) => {
      const p = AD.get(pid), vivos = lista(p && p.equipe && p.equipe.agentes);
      if (no.pai) return vivos.some((a) => a.id === no.id && a.state === "waiting");
      const filhos = lista(no.filhos).filter((x) => x.estado === "rodando");
      return filhos.length > 0 && filhos.every(espera);
    };
    const estado = (no) => { const e = no.estado === "rodando" && espera(no) ? ["waiting", "Esperando você"] : ESTADO[no.estado] || ESTADO.parado; return pill(e[0], e[1]); };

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
      const ev = (x) => `<code>${esc(clip(String(x.comando || ""), 200))}</code>${x.resultado ? " " + esc(clip(String(x.resultado), 200)) : ""}`;
      return (texto ? `<p class="av-tx av-tx--main">${esc(clip(texto, 1200))}</p>` : "") +
        itens("Arquivos gravados", lista(e.arquivos).map((a) => `<button type="button" class="av-file" data-file="${esc(a)}">${esc(a)}</button>`)) +
        itens("Provas conferidas", lista(e.evidenciasValidas).map(ev)) +
        itens("Provas descartadas (não batem com o que ele rodou)", lista(e.evidenciasDescartadas).map(ev)) +
        itens("Ficou pendente", lista(e.pendente).map((x) => esc(x))) +
        itens("Perguntas para você", lista(e.perguntas).map((x) => esc(x)));
    }
    function acaoHtml(f) {
      const st = f.status === "denied" ? '<span class="av-bad">bloqueada</span>' : f.status === "error" ? '<span class="av-bad">falhou</span>' : "";
      const alvo = f.nome === "tarefas" || f.nome === "entregar" ? "" : f.resumo;
      return `<li><span>${esc(VERBO[f.nome] || String(f.nome).replace(/_/g, " "))}</span>${alvo ? ` <code title="${esc(alvo)}">${esc(clip(alvo, 140))}</code>` : ""}${st}${f.ms >= 1000 ? `<span class="av-ms">${dur(f.ms)}</span>` : ""}</li>`;
    }
    function noHtml(no) {
      const acoes = lista(no.ferramentas), disparos = lista(no.disparos).filter((d) => !/^snapshot antes/.test(d)), filhos = lista(no.filhos);
      const meta = [no.reserva ? no.reserva + " (reserva)" : no.modelo, plural(no.turnos || 0, "turno", "turnos"), dur((no.fim || Date.now()) - no.inicio), usd(no.custoUsd)];
      if (no.input || no.output) meta.splice(2, 0, mil(no.input) + " lidos, " + mil(no.output) + " escritos");
      const especialista = !!no.pai;
      return `<li class="av-no"><div class="av-no__top"><span class="av-face" aria-hidden="true">${rosto(no, 26)}</span><b>${esc(nomeDe(no))}</b>${estado(no)}` +
        (especialista && no.estado === "rodando" ? `<button type="button" class="cv-mini av-stop" data-stop="${esc(no.id)}" aria-label="Parar ${esc(nomeDe(no))}">Parar</button>` : "") + "</div>" +
        `<p class="av-meta">${meta.filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join("")}</p>` +
        entregaHtml(no) +
        (especialista ? dobra("pedido:" + no.id, "Pedido do chefe", () => pedidoHtml(no)) : "") +
        (acoes.length ? dobra("acoes:" + no.id, plural(acoes.length, "ação", "ações"), () => `<ol class="av-acts">${acoes.map(acaoHtml).join("")}</ol>`) : "") +
        (disparos.length ? dobra("conf:" + no.id, plural(disparos.length, "conferência disparou", "conferências dispararam"), () => `<ul class="av-acts">${disparos.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>`, "is-warn") : "") +
        (filhos.length ? `<ul class="av-kids">${filhos.map(noHtml).join("")}</ul>` : "") + "</li>";
    }
    function msgHtml(raiz) {
      const texto = String((raiz.pedido && (raiz.pedido.texto || raiz.pedido.tarefa)) || "Mensagem").replace(/\s+/g, " ").trim();
      const n = lista(raiz.filhos).length, on = abertos.has(raiz.id);
      return `<li class="av-msg${on ? " is-open" : ""}"><button type="button" class="av-msg__b" data-av="${esc(raiz.id)}" aria-expanded="${on}"><span class="av-chev" aria-hidden="true">${ico("chevron-right", 14)}</span><span class="av-msg__t"><span class="av-msg__q" title="${esc(clip(texto, 400))}">${esc(clip(texto, 160))}</span><span class="av-meta"><span>${hora(raiz.inicio)}</span><span>${n ? plural(n, "especialista", "especialistas") : "só o chefe"}</span><span>${usd(soma(raiz))}</span></span></span>${raiz.estado === "ok" ? "" : estado(raiz)}</button>${on ? `<ul class="av-tree">${noHtml(raiz)}</ul>` : ""}</li>`;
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
      html = h; el.innerHTML = h; el.scrollTop = top;
      if (chave) { const b = [...el.querySelectorAll("[data-av]")].find((x) => x.getAttribute("data-av") === chave); if (b) b.focus({ preventScroll: true }); }
    }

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
      const f = e.target.closest("[data-file]"); if (f) { AD.emit("open-tab", { projectId: pid, id: "f:" + f.dataset.file }); return; }
      const s = e.target.closest("[data-stop]"); if (s) { s.disabled = true; AD.core.pararAgente(pid, s.dataset.stop).then(agendar, () => { s.disabled = false; }); }
    });
    const offs = ["equipe", "act", "usage"].map((k) => AD.on(k, (ev) => { if ((typeof ev === "string" ? ev : ev && ev.projectId) === pid) agendar(); }));

    draw(); ler();
    return { refresh: ler, destroy() { if (dead) return; dead = true; clearTimeout(timer); offs.forEach((f) => f && f()); } };
  }

  g.AgentesView = { mount };
})(window);
