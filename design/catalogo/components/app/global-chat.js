/* Armes · GlobalChat: o chat do CHEFE DO PROJETO (cada projeto tem o seu; o nome do módulo ficou por compatibilidade).
   O chat global de verdade (fora dos projetos, consulta os chefes) é outro módulo: global-panel.js (ArmesGlobal).
   Sem núcleo (protótipo), a IA é mockada por palavras-chave.
   Requer: app/app-data.js. Usa se existirem: shared/icons.js (ArmesIcons), agents/agents-kit.js (ArmesAgents, blob do
   assistente), diagrams/diagram-embed.js (DiagramEmbed, mini prévia). CSS: global-chat.css.

   GlobalChat.mount(el, { mode: 'docked'|'floating', getContext, onClose, trigger })
     -> { el, open, close, toggle, focus, isOpen, setProject, destroy }
   getContext: () => ({ projectId, benchId, selection: [ids ou {id,title}] })
   trigger: elemento (botão) que recebe o foco ao fechar; sem ele volta ao elemento que tinha o foco ao abrir.
   open() não rouba o foco (o hospedeiro abre ao restaurar a tela); quem abriu por gesto do usuário chama focus().
   Mensagens persistem em AppData.get(id).messages: { from:'ai'|'me', t, ctx?:[ids], ask?:{q,opts,picked,bench,pending?,menu?,runs?}, diagram?:{id,benchId,projectId} }.
   ask.pending: pergunta que uma bancada "Aguardando você" espera; responder retoma a bancada. A bancada pode guardar o molde em b.pending = { q, opts, work }
   (usado quando a pergunta ainda não está em nenhuma mensagem). ask.menu: menu de próximos passos (não é uma decisão do projeto): escolher executa o
   pedido de ask.runs[i] como se o usuário o tivesse digitado.
   A conversa (resposta em andamento, rascunho) vive FORA da tela, por projeto: trocar Chat ⇄ Whiteboard não perde a resposta;
   ao desmontar a última tela, a resposta pendente é concluída na hora (nenhum timer sobra).
   Eventos: escuta AppData 'board-selection' e 'current'; emite 'open-diagram' ({projectId,benchId,diagramId}) e 'decision'
   ({projectId,benchId}); AppData.addDiagram emite 'diagram'. */
(function (g) {
  "use strict";
  const AD = g.AppData;
  /* modo real (core-link.js): mensagens, perguntas e respostas vêm do núcleo pelo SSE; a IA de exemplo abaixo não roda */
  const LIVE = () => !!(AD && AD.live && AD.core);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reduced = () => (g.ArmesMotion ? g.ArmesMotion.reduce() : matchMedia("(prefers-reduced-motion: reduce)").matches);
  const ico = (n, s) => (g.ArmesIcons ? g.ArmesIcons.svg(n, { size: s || 20 }) : "");
  const KIND = { architecture: "Arquitetura", flow: "Fluxo", graph: "Grafo de execução" };
  const clip = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; };
  const NEXT = { opts: ["Desenhar a arquitetura", "Mapear o fluxo de uso", "Montar o plano de execução"], runs: ["arquitetura", "fluxo", "plano"] };
  const SUGGEST = ["Mostrar a arquitetura", "Resumir o andamento", "Mostrar o fluxo", "Qual a vibe do projeto?"];
  const SUGGEST_LIVE = ["Resumir o andamento", "Montar o plano de execução", "Explicar a estrutura do projeto", "O que falta fazer?"];
  /* sugestões iniciais por tipo de projeto */
  const SUGGEST_KIND = {
    web: ["Resumir o andamento", "Mostrar as telas e o fluxo de uso", "Montar o plano de execução", "O que falta fazer?"],
    mobile: ["Resumir o andamento", "Mostrar as telas do aplicativo", "Montar o plano de execução", "O que falta fazer?"],
    hardware: ["Resumir o andamento", "Mostrar o esquema elétrico", "Planejar o firmware", "Montar a lista de materiais"],
  };
  /* resposta da IA: markdown seguro (markdown.js); sem o módulo, texto simples */
  const mdOf = (t) => (g.ArmesMarkdown ? g.ArmesMarkdown.render(t, { headings: false }) : "<p>" + esc(t) + "</p>");
  const plural = (n, a, b) => n + " " + (n === 1 ? a : b);
  const STICK_PX = 48;   // a menos de 48 px do fim, a rolagem acompanha a resposta
  let seq = 0;

  /* ── perguntas pendentes das bancadas "Aguardando você" (a aba Decisões manda responder aqui) ──
     A pergunta vem da própria bancada (b.pending) ou já está numa mensagem do projeto (ask.pending); sem nenhuma das duas, uma pergunta genérica. */
  const openAsk = (p, bid) => p.messages.some((m) => m.ask && !m.ask.picked && m.ask.bench === bid);
  function ensurePending(p) {
    if (LIVE()) return;   // no modo real a pergunta da bancada já é uma mensagem do núcleo (com id)
    p.benches.forEach((b) => {
      if (b.state !== "waiting" || openAsk(p, b.id)) return;
      const d = b.pending && b.pending.q ? b.pending : { q: "Como seguimos em " + b.name + "?", opts: ["Seguir o plano", "Ajustar o plano"] };
      p.messages.push({ from: "ai", t: b.name + " está esperando a sua resposta.", ask: { q: d.q, opts: d.opts.slice(), picked: null, bench: b.id, pending: true } });
    });
  }
  /* nova conversa: apaga o histórico, mas a pergunta real que uma bancada espera continua lá (não vira uma pergunta genérica) */
  function restart(p) {
    const keep = p.messages.filter((m) => m.ask && m.ask.pending && !m.ask.picked);
    p.messages.length = 0; keep.forEach((m) => p.messages.push(m));
    ensurePending(p); AD.account(p, { type: "reset" });
  }
  /* respondeu a pergunta pendente: a bancada volta a andar e o projeto deixa de aguardar */
  function resume(p, b) {
    b.state = "running";
    b.agents.forEach((a) => { if (a.state === "waiting") { a.state = "working"; a.task = (b.pending && b.pending.work) || "Retomando o trabalho"; } });
    if (p.status === "waiting" && !p.benches.some((x) => x.state === "waiting")) { p.status = "running"; AD.emit("projects", p); }
  }

  /* ── IA mockada ── */
  function mockAI(text, p, ctx, nSel) {
    const t = text.toLowerCase(), pre = nSel ? "Considerei " + plural(nSel, "item selecionado", "itens selecionados") + " no quadro. " : "";
    const bench = (p.benches.find((b) => b.id === ctx.benchId) || p.benches[0] || {});
    const dia = (kind, title, msg) => {
      const ex = AD.allDiagrams(p.id).find((d) => d.ai && d.kind === kind);
      return ex ? { text: pre + "Esse diagrama já está pronto, então abri o mesmo de novo em vez de criar outro.", diagram: { kind, title, reuse: ex } } : { text: pre + msg, diagram: { kind, title } };
    };
    if (/arquitetur|estrutura|camadas/.test(t)) return dia("architecture", "Arquitetura de " + p.name, "Montei a arquitetura do projeto. Ela já aparece como aba e como peça no whiteboard.");
    if (/fluxo|jornada|passo a passo/.test(t)) return dia("flow", "Fluxo de " + p.name, "Desenhei o fluxo principal. Dá para abrir e conferir cada passo.");
    if (/plano|grafo|execu[cç]/.test(t)) return dia("graph", "Plano de execução de " + p.name, "Organizei o plano como um grafo de execução, com o que depende de quê.");
    if (/vibe|estilo|paleta|visual|tom\b/.test(t)) return { text: pre + "Para seguir com o design, preciso de uma decisão sua.", ask: { q: "Qual a vibe de " + p.name + "?", opts: ["Calma", "Divertida", "Minimalista"], bench: bench.id } };
    if (/resum|andamento|status|falta|pendente|como est/.test(t)) {
      const parts = p.benches.map((b) => b.name + ": " + b.progress.done + " de " + b.progress.total + " passos").join("\n");
      const wait = p.benches.filter((b) => b.state === "waiting").map((b) => b.name);
      return { text: pre + "Andamento de " + p.name + ":\n" + parts + (wait.length ? "\n\nEstou esperando você em " + wait.join(" e ") + "." : "\n\nNão há nada esperando por você agora.") };
    }
    if (/\b(oi|ol[aá]|bom dia|boa tarde|boa noite)\b/.test(t)) return { text: "Oi! Posso resumir o andamento de " + p.name + ", mostrar a arquitetura ou o fluxo, ou tirar uma dúvida." };
    /* pedido livre: cita o que o projeto já diz (o resumo, ou o que o usuário acabou de escrever) e oferece os três caminhos */
    const cite = p.summary ? "Pelo resumo de " + p.name + " (“" + clip(p.summary, 140) + "”)" : "Sobre o que você escreveu (“" + clip(text, 100) + "”)";
    return { text: pre + cite + ", posso seguir de três jeitos. Escolha um, ou peça um resumo do andamento.", ask: { q: "Por onde começamos?", opts: NEXT.opts.slice(), runs: NEXT.runs.slice(), bench: bench.id, menu: true } };
  }

  /* ── conversa por projeto (fora da tela) ──
     busy: respondendo · typing: texto do "pensando" · live: texto que está sendo escrito · job: conclui a resposta na hora */
  const convos = {};
  const convoOf = (pid) => convos[pid] || (convos[pid] = { pid, busy: false, typing: null, live: null, job: null, timers: [], views: [], draft: "" });
  const notify = (c, kind) => c.views.slice().forEach((v) => v(kind));
  function wait(c, fn, ms) { const id = setTimeout(() => { c.timers = c.timers.filter((x) => x !== id); fn(); }, ms); c.timers.push(id); }
  function flush(c) { c.timers.forEach(clearTimeout); c.timers = []; const j = c.job; c.job = null; if (j) j(); }

  function finish(c, p, r, bid) {
    const m = { from: "ai", t: r.text };
    let reuse = null;
    if (r.diagram) {
      reuse = r.diagram.reuse;
      if (reuse) m.diagram = { id: reuse.id, benchId: reuse.benchId, projectId: p.id };
      else { const dg = AD.addDiagram(p.id, bid, { title: r.diagram.title, kind: r.diagram.kind, ai: true }); if (dg) m.diagram = { id: dg.id, benchId: bid, projectId: p.id }; }
    }
    if (r.ask) m.ask = Object.assign({}, r.ask, { picked: null });
    AD.account(p, { type: "ai", chars: (r.text || "").length });
    p.messages.push(m); c.live = null; c.typing = null; c.busy = false; c.job = null;
    notify(c, "done");
    if (reuse && m.diagram) AD.emit("open-diagram", { projectId: p.id, benchId: m.diagram.benchId, diagramId: m.diagram.id });
  }
  /* "Pensando" -> texto aparecendo -> mensagem final. r = { text, diagram?, ask? } */
  function reply(c, p, r, bid) {
    c.busy = true; c.typing = "Pensando"; c.live = null; c.job = () => finish(c, p, r, bid);
    notify(c, "typing");
    wait(c, () => {
      c.typing = null; c.live = ""; notify(c, "live");
      const full = r.text, step = reduced() ? full.length : 3;
      (function tick() {
        c.live = full.slice(0, c.live.length + step);
        notify(c, "tick");
        if (c.live.length < full.length) wait(c, tick, 22); else finish(c, p, r, bid);
      })();
    }, reduced() ? 200 : 750);
  }

  function mount(host, o) {
    o = o || {};
    if (!AD) throw new Error("GlobalChat precisa de AppData");
    const floating = o.mode === "floating", uid = ++seq;
    const root = document.createElement("section");
    root.className = "gchat " + (floating ? "gchat--floating is-boot" : "gchat--docked");
    root.setAttribute("aria-label", "Chat com o chefe do projeto");
    root.innerHTML =
      '<div class="gc-head"><span class="gc-blob" data-blob></span>' +
      '<div class="gc-title"><strong data-name></strong><span data-gc-role>Chefe do projeto</span></div>' +
      '<button class="gc-stop" type="button" data-stop hidden aria-label="Parar o que está rodando neste projeto" title="Parar o chat e as bancadas deste projeto">' + ico("stop", 16) + "<span>Parar</span></button>" +
      '<button class="gc-ib" type="button" data-new aria-label="Nova conversa" title="Nova conversa" aria-expanded="false" aria-controls="gcn-' + uid + '"' + (LIVE() ? " hidden" : "") + ">" + ico("plus") + "</button>" +
      (floating ? '<button class="gc-ib" type="button" data-close aria-label="Fechar o chat do chefe do projeto" title="Fechar (Esc)">' + ico("close") + "</button>" : "") + "</div>" +
      '<div class="gc-confirm" id="gcn-' + uid + '" data-confirm hidden role="group" aria-label="Confirmar nova conversa"><span>Começar uma nova conversa? A conversa atual será apagada.</span><div class="gc-confirm__acts"><button type="button" class="is-primary" data-new-yes>Apagar e começar</button><button type="button" data-new-no>Cancelar</button></div></div>' +
      '<div class="gc-log" role="log" aria-live="polite" aria-label="Mensagens" tabindex="0" data-log></div>' +
      '<div class="gc-note" data-note role="status" hidden></div>' +
      '<div class="gc-sugg" data-sugg role="group" aria-label="Sugestões"></div>' +
      '<div class="gc-foot"><form class="gc-comp" data-form><div class="gc-ctx" data-ctx></div>' +
      '<textarea rows="1" data-input placeholder="Escreva para o chefe do projeto" aria-label="Mensagem para o chefe do projeto"></textarea>' +
      '<div class="gc-row"><span class="gc-hint">Enter envia, Shift+Enter quebra linha</span>' +
      '<button class="gc-send" type="submit" data-send aria-label="Enviar mensagem" disabled>' + ico("send") + "</button></div></form></div>";
    host.appendChild(root);
    const $ = (s) => root.querySelector(s);
    const log = $("[data-log]"), input = $("[data-input]"), sendBtn = $("[data-send]"), newBtn = $("[data-new]"), ctxEl = $("[data-ctx]"), suggEl = $("[data-sugg]"), confirmEl = $("[data-confirm]"), stopBtn = $("[data-stop]"), noteEl = $("[data-note]");
    /* "+" Nova conversa pede confirmação em linha: abrir leva o foco para a ação; cancelar (botão, "+" de novo ou Esc) devolve o foco ao "+" */
    const askNew = (open, refocus) => {
      confirmEl.hidden = !open; newBtn.setAttribute("aria-expanded", String(open));
      if (open) $("[data-new-yes]").focus({ preventScroll: true }); else if (refocus) newBtn.focus({ preventScroll: true });
    };

    const st = { pid: null, conv: null, selection: [], open: !floating, opener: null, timers: [], embeds: new Map(), stick: true, dirty: false, ready: false, dead: false, settle: 0, raf: 0, pend: new Set() };
    const later = (fn, ms) => { const id = setTimeout(() => { st.timers = st.timers.filter((x) => x !== id); fn(); }, ms); st.timers.push(id); return id; };
    /* elemento de cada mensagem (as já desenhadas não são refeitas: sem animação repetida, sem prévia remontada) */
    const els = new Map(), owner = new WeakMap();
    let liveEl = null, liveText = null, qn = 0;

    /* flutuante: nasce sem animar (o hospedeiro abre logo em seguida ao restaurar a tela) */
    if (floating) st.raf = requestAnimationFrame(() => { st.raf = requestAnimationFrame(() => { st.raf = 0; root.classList.remove("is-boot"); }); });

    /* blob do assistente: pensando enquanto espera, digitando (teclado) enquanto escreve */
    let blob = null;
    const blobOn = () => { if (!blob && g.ArmesAgents) { try { blob = g.ArmesAgents.create("chefe", { mount: $("[data-blob]") }); } catch (e) { blob = null; } } };
    /* fechado/oculto: destrói o blob (o laço global do kit anima tudo que existe) */
    const blobOff = () => { if (blob) { try { blob.destroy(); } catch (e) {} blob = null; } };
    if (!floating) blobOn();
    const mood = (s) => { if (blob) try { blob.setState(s); } catch (e) {} };

    const proj = () => AD.get(st.pid);
    /* modo real: "Pensando" enquanto o núcleo não começa a escrever a resposta do chat */
    const liveTyping = () => { if (!LIVE()) return null; const p = proj(); if (!p || !p._chat || !p._chat.thinking) return null; return p.messages.some((m) => m.streaming && !m.bench) ? null : p._chat.thinking; };
    const ctxNow = () => (o.getContext ? o.getContext() || {} : {});
    function pickProject(id) { return id || ctxNow().projectId || AD.current || (AD.projects[0] && AD.projects[0].id) || null; }

    /* ── seleção do whiteboard como contexto ── */
    const norm = (x) => (typeof x === "object" ? { id: x.id, title: x.title || x.id } : { id: x, title: String(x) });
    function selIds() {
      const ids = st.selection.map((x) => x.id);
      (ctxNow().selection || []).map(norm).forEach((x) => { if (ids.indexOf(x.id) < 0) ids.push(x.id); });
      return ids;
    }
    function renderCtx() {
      const n = selIds().length;
      ctxEl.innerHTML = n ? '<span class="gc-chip" title="' + esc(st.selection.map((x) => x.title).join(", ")) + '"><span>' + plural(n, "item como contexto", "itens como contexto") + '</span><button type="button" data-ctx-rm aria-label="Remover contexto">' + ico("close", 14) + "</button></span>" : "";
    }

    /* ── mensagens ── */
    function findDiagram(d) {
      const p = AD.get(d.projectId), b = p && p.benches.find((x) => x.id === d.benchId);
      return b && b.diagrams.find((x) => x.id === d.id) || { id: d.id, title: "Diagrama", kind: "architecture" };
    }
    /* assinatura do que se vê: muda = redesenha o elemento (no modo real o texto também muda: upsert do núcleo) */
    const sigOf = (m) => (m.ask ? m.ask.picked || "" : "") + (LIVE() ? "|" + (m.streaming ? "s" : (m.t || "").length) + (m.failed ? "f" : "") + (m.local ? "l" : "") + (m.queued ? "q" : "") + (m.discarded ? "d" : "") + (m.diagram ? "g" : "") : "");
    const benchName = (bid) => { const p = proj(), b = p && bid && p.benches.find((x) => x.id === bid); return b ? b.name : ""; };
    function askHtml(m, pop) {
      const a = m.ask, id = "gq-" + uid + "-" + (++qn), cls = "gask" + (pop ? " is-pop" : "");
      if (a.picked === "—") return '<div class="' + cls + '"><span class="gask__q">' + esc(a.q) + '</span><span class="gm__done">Pergunta encerrada sem resposta.</span></div>';
      /* cartão de fase: resumo da entrega e o parecer do verificador (recolhido) antes das opções */
      const extra = (a.resumo ? '<div class="gask__sum md">' + mdOf(a.resumo) + "</div>" : "") +
        (a.parecer ? '<details class="gask__rev"><summary>' + ico("check", 14) + "Parecer do verificador de design</summary>" + '<div class="md">' + mdOf(a.parecer) + "</div></details>" : "");
      const head = '<span class="gask__q"' + (a.picked ? "" : ' id="' + id + '"') + ">" + esc(a.q) + "</span>" + extra;
      const anexados = a.anexados && a.anexados.length ? '<span class="gask__said">' + ico("image", 14) + " " + plural(a.anexados.length, "imagem anexada", "imagens anexadas") + "</span>" : "";
      if (a.picked) return '<div class="' + cls + '">' + head + '<span class="gm__done">Você escolheu: <strong>' + esc(a.picked) + "</strong>" + (a.texto ? "<span class=\"gask__said\">“" + esc(a.texto) + "”</span>" : "") + anexados + "</span></div>";
      const hint = a.multipla ? '<span class="gask__hint">Pode escolher mais de uma.</span>' : "";
      return '<div class="' + cls + (a.kind === "phase" ? " is-phase" : "") + '"' + (a.multipla ? " data-multi" : "") + ">" + head + hint + '<div class="gask__opts" role="group" aria-labelledby="' + id + '">' +
        a.opts.map((x) => {
          const rec = a.recomendada === x;
          return '<button type="button" aria-pressed="false" data-o="' + esc(x) + '" title="' + esc(x) + '"' + (rec ? ' class="is-rec"' : "") + ">" + esc(x) + (rec ? '<span class="gask__rec">recomendada</span>' : "") + "</button>";
        }).join("") + "</div>" +
        (a.livre ? '<textarea class="gask__txt" data-txt rows="2" maxlength="2000" placeholder="' + (a.kind === "phase" ? "O que ajustar? (opcional para aprovar)" : "Outra resposta…") + '" aria-label="Resposta livre"></textarea>' : "") +
        (a.anexos ? '<div class="gask__att"><label class="gask__attbtn">' + ico("attach", 16) + '<span>Anexar imagens</span><input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple data-att></label><ul class="gask__files" data-files aria-live="polite"></ul></div>' : "") +
        '<button class="gask__ok" type="button" data-ok disabled>Confirmar</button></div>';
    }
    function msgInner(m, pop) {
      if (m.from === "me") {
        const n = m.ctx ? m.ctx.length : 0;
        let st = "";
        if (m.failed) st = '<span class="gm__st is-err" role="alert">' + ico("warning", 14) + "<span>Não enviada. " + esc(m.error || "") + '</span><button type="button" data-retry>Tentar de novo</button></span>';
        else if (m.discarded) st = '<span class="gm__st">Descartada ao parar</span>';
        return (n ? '<span class="gc-chip"><span>' + plural(n, "item como contexto", "itens como contexto") + "</span></span>" : "") + '<div class="gm__b">' + esc(m.t) + "</div>" + st;
      }
      const from = m.bench && benchName(m.bench) ? '<span class="gm__from">' + ico("bench", 12) + esc(benchName(m.bench)) + "</span>" : "";
      if (m.streaming) return from + '<p class="gm__t gc-live" data-live>' + esc(m.t || "") + "</p>";
      let h = from + (m.t ? (m.system ? '<p class="gm__t gm__t--sys">' + esc(m.t) + "</p>" : '<div class="gm__t md">' + mdOf(m.t) + "</div>") : "");
      if (m.diagram) {
        const dg = findDiagram(m.diagram);
        h += '<button type="button" class="gdg' + (pop ? " is-pop" : "") + '" data-dg aria-label="Ver diagrama: ' + esc(dg.title) + '">' + (g.DiagramEmbed ? '<span class="gdg__pv" data-pv></span>' : "") + '<span class="gdg__row"><span class="gdg__ico">' + ico("layout", 20) + '</span><span class="gdg__t"><strong title="' + esc(dg.title) + '">' + esc(dg.title) + "</strong><span>" + (KIND[dg.kind] || "Diagrama") + '</span></span><span class="gdg__go">Ver diagrama ' + ico("arrow-up-right", 14) + "</span></span></button>";
      }
      if (m.artefato && g.ArtefatoEmbed) h += g.ArtefatoEmbed.cardHtml(m.artefato);   // artefato HTML: "Ver artefato" abre a aba (artefato-embed.js)
      if (m.ask) h += askHtml(m, pop);
      return h;
    }
    function nodeFor(m) {
      let el = els.get(m);
      if (el && el._sig === sigOf(m)) return el;
      const fresh = !el;
      if (!el) { el = document.createElement("div"); els.set(m, el); owner.set(el, m); }
      el._sig = sigOf(m);
      el.className = "gm " + (m.from === "me" ? "gm--me" : "gm--ai") + (fresh && st.ready ? " is-new" : "");
      el.innerHTML = msgInner(m, false);
      return el;
    }
    const msgOf = (n) => { const el = n && n.closest(".gm"); return el ? owner.get(el) : null; };
    function liveNode() {
      if (!liveEl) {
        liveEl = document.createElement("div"); liveEl.className = "gm gm--ai gm--live" + (st.ready ? " is-new" : "");
        const p = document.createElement("p"); p.className = "gm__t gc-live"; liveText = document.createTextNode(""); p.appendChild(liveText); liveEl.appendChild(p);
      }
      return liveEl;
    }
    /* a mensagem escrita vira a definitiva no mesmo elemento: sem piscar nem pular */
    function adopt(m) {
      if (!liveEl || !liveEl.isConnected) return;
      els.set(m, liveEl); owner.set(liveEl, m); liveEl._sig = sigOf(m); liveEl.className = "gm gm--ai";
      liveEl.innerHTML = msgInner(m, true); liveEl = null; liveText = null;
    }
    const typEl = document.createElement("div"); typEl.className = "gc-typing"; typEl.setAttribute("role", "status");
    const emptyEl = document.createElement("div"); emptyEl.className = "gc-empty";
    function patch(want) {
      for (let i = 0; i < want.length; i++) { const n = want[i]; if (log.childNodes[i] !== n) log.insertBefore(n, log.childNodes[i] || null); }
      while (log.childNodes.length > want.length) log.lastChild.remove();
    }

    /* prévia viva dos 3 últimos cartões de diagrama; fechado/oculto não anima nada */
    function clearEmbeds() { st.embeds.forEach((e) => { try { e.destroy(); } catch (x) {} }); st.embeds.clear(); st.pend.clear(); }
    function previews() {
      if (!g.DiagramEmbed || (floating && !st.open)) return;
      const p = proj(), last = (p ? p.messages : []).filter((m) => m.diagram).slice(-3);
      st.embeds.forEach((e, m) => { if (last.indexOf(m) < 0) { try { e.destroy(); } catch (x) {} st.embeds.delete(m); const pv = els.get(m) && els.get(m).querySelector("[data-pv]"); if (pv) pv.hidden = true; } });
      /* uma prévia por vez, depois da mensagem aparecer: cada uma desenha um diagrama inteiro (junto com a aba, vira um quadro longo) */
      let k = 0;
      last.forEach((m) => {
        if (st.embeds.has(m) || st.pend.has(m)) return;
        st.pend.add(m);
        later(() => {
          if (!st.pend.delete(m) || st.dead || hidden() || st.embeds.has(m)) return;
          const pv = els.get(m) && els.get(m).querySelector("[data-pv]"); if (!pv || !pv.isConnected) return;
          try { st.embeds.set(m, g.DiagramEmbed.mount(pv, findDiagram(m.diagram), { interactive: false, fit: true })); } catch (e) { pv.hidden = true; }
        }, 240 + 280 * k++);
      });
    }

    function render(quiet) {
      if (st.dead) return;
      if (floating && !st.open) { st.dirty = true; return; }
      st.dirty = false;
      const was = st.ready; if (quiet) st.ready = false;
      if (!(st.conv && st.conv.live != null)) liveEl = liveText = null;
      const p = proj(), c = st.conv, msgs = p ? p.messages : [], want = [];
      const lt = liveTyping();
      if (LIVE()) {
        if (!msgs.length && !lt) { emptyEl.innerHTML = "<h3>Chefe do projeto" + (p ? " " + esc(p.name) : "") + "</h3><p>Ele conhece o estado deste projeto e coordena as bancadas. Peça um plano, uma explicação ou uma mudança.</p>"; want.push(emptyEl); }
        else { msgs.forEach((m) => want.push(nodeFor(m))); if (lt) { typEl.textContent = lt; want.push(typEl); } }
      } else if (!msgs.length && !(c && (c.typing || c.live != null))) {
        emptyEl.innerHTML = "<h3>Chefe do projeto" + (p ? " " + esc(p.name) : "") + "</h3><p>Peça um resumo, um diagrama ou uma decisão. Eu apresento o resultado aqui e nas outras telas.</p>";
        want.push(emptyEl);
      } else {
        msgs.forEach((m) => want.push(nodeFor(m)));
        if (c.typing) { typEl.textContent = c.typing; want.push(typEl); }
        if (c.live != null) { want.push(liveNode()); liveText.data = c.live; }
      }
      patch(want);
      const alive = new Set(msgs); els.forEach((el, m) => { if (!alive.has(m)) els.delete(m); });
      st.ready = was;
      previews();
    }
    function sugg() {
      const busy = !!(st.conv && st.conv.busy);
      const pk = proj() && proj().kind;
      suggEl.innerHTML = (LIVE() ? SUGGEST_KIND[pk] || SUGGEST_LIVE : SUGGEST).map((s) => '<button type="button" data-s="' + esc(s) + '"' + (busy ? " disabled" : "") + ">" + esc(s) + "</button>").join("");
    }
    /* ── modo real: aviso único acima da caixa de mensagem (erro, ligação caída, aviso do núcleo, modo demonstração) ── */
    let noteKey = "";
    function paintNote() {
      if (!LIVE() || st.dead) return;
      const p = proj(), down = AD.conn && AD.conn.state === "down", n = p && p._notice, h = AD.health;
      let lvl = null, txt = "", act = "";
      if (st.err) { lvl = "err"; txt = st.err; }
      else if (down) { lvl = "err"; txt = AD.conn.error || "Sem conexão com o núcleo do Armes."; }
      else if (n) { lvl = n.level === "err" ? "err" : "warn"; txt = n.text; if (/chave|saldo/i.test(txt)) act = '<a href="#/settings">Abrir configurações</a>'; }
      else if (st.flash) { lvl = "info"; txt = st.flash; }
      else if (h && h.semChave === true) { lvl = "info"; txt = "Sem a chave do OpenRouter, a IA não responde."; act = '<a href="#/settings">Adicionar chave</a>'; }
      const key = lvl + "|" + txt + "|" + act;
      if (key === noteKey) return; noteKey = key;
      noteEl.hidden = !lvl; noteEl.className = "gc-note" + (lvl ? " is-" + lvl : "");
      noteEl.setAttribute("role", lvl === "err" ? "alert" : "status");
      noteEl.innerHTML = lvl ? ico(lvl === "info" ? "info" : "warning", 14) + "<span>" + esc(txt) + (act ? " " + act : "") + "</span>" + (st.err ? '<button type="button" class="gc-note__x" data-note-x aria-label="Fechar aviso" title="Fechar aviso">' + ico("close", 12) + "</button>" : "") : "";
    }
    function liveErr(t) { st.err = t || null; paintNote(); }
    function say(t) { st.flash = t; paintNote(); clearTimeout(st.flashT); st.flashT = later(() => { st.flash = null; paintNote(); }, 5000); }
    function moodLive() {
      const p = proj(); if (!p) return;
      const streaming = p.messages.some((m) => m.streaming && !m.bench), lt = liveTyping();
      mood(streaming ? "coding" : lt ? "thinking" : "idle");
      if (streaming || lt) log.setAttribute("aria-busy", "true"); else log.removeAttribute("aria-busy");
    }
    function liveMsg(d) {
      if (st.dead) return;
      if (d.kind === "tick" && d.msg) {
        if (hidden()) { st.dirty = true; return; }
        const el = els.get(d.msg), lv = el && el.querySelector("[data-live]");
        if (lv) { lv.textContent = d.msg.t; if (st.stick) toEnd(); return; }
      }
      if (d.kind === "new" && d.msg && d.msg.from === "me") st.err = null;
      render(); head(); fit(); syncAsks(); moodLive(); paintNote();
      if (st.stick && !hidden()) toEnd();
    }
    function head() {
      const p = proj(), busy = !!(st.conv && st.conv.busy);
      if (LIVE()) stopBtn.hidden = !(p && AD.core.busy(p.id));
      $("[data-name]").textContent = p ? p.name : "Sem projeto";
      /* com quem se fala: rótulo visível e nome acessível (o chat global é outro painel, com o rótulo "Chat global") */
      $("[data-gc-role]").textContent = p ? "Chefe do projeto · " + p.name : "Chefe do projeto";
      root.setAttribute("aria-label", p ? "Chat com o chefe do projeto " + p.name : "Chat com o chefe do projeto");
      newBtn.disabled = busy || !(p && p.messages.length);
      if (newBtn.disabled && !confirmEl.hidden) askNew(false);
      sugg();
    }
    function fit() {
      input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px";
      sendBtn.disabled = !!(st.conv && st.conv.busy) || !input.value.trim() || !proj();
    }
    /* rolagem: instantânea (smooth brigaria com a escrita a cada 22 ms); só acompanha se o usuário está no fim */
    const toEnd = () => { log.scrollTop = log.scrollHeight; };
    const hidden = () => floating && !st.open;
    log.addEventListener("scroll", () => { st.stick = log.scrollHeight - log.scrollTop - log.clientHeight < STICK_PX; }, { passive: true });
    const ro = g.ResizeObserver ? new ResizeObserver(() => { if (st.stick && !hidden()) toEnd(); }) : null; if (ro) ro.observe(log);
    /* imagens anexadas a um cartão (descoberta em fases): enviadas na hora para referencias/, os caminhos vão em anexos */
    const ANEXO_MAX = 8 * 1024 * 1024, ANEXOS_MAX = 6, anexosEl = new WeakMap();
    const anexosDe = (card) => { let a = anexosEl.get(card); if (!a) { a = { caminhos: [], subindo: 0 }; anexosEl.set(card, a); } return a; };
    function anexar(card, files) {
      const p = proj(), a = anexosDe(card), ul = card.querySelector("[data-files]");
      const item = (nome, st) => { const li = document.createElement("li"); li.className = "gask__file" + (st ? " is-" + st : ""); li.textContent = nome; ul.appendChild(li); return li; };
      [...files].forEach((f) => {
        if (a.caminhos.length + a.subindo >= ANEXOS_MAX) { item(f.name + ": no máximo " + ANEXOS_MAX + " imagens", "err"); return; }
        if (f.size > ANEXO_MAX) { item(f.name + ": maior que 8 MB", "err"); return; }
        const li = item(f.name + " · enviando…", "up");
        if (!LIVE() || !p) { a.caminhos.push("referencias/" + f.name); li.textContent = f.name; li.className = "gask__file"; syncAsks(); return; }   // catálogo: só mostra
        a.subindo++; syncAsks();
        const rd = new FileReader();
        rd.onload = () => AD.core.anexarReferencia(p.id, f.name, String(rd.result)).then(
          (r) => { a.caminhos.push(r.caminho); li.textContent = f.name; li.className = "gask__file"; li.title = r.caminho; },
          (err) => { li.textContent = f.name + ": " + ((err && err.message) || "não consegui enviar"); li.className = "gask__file is-err"; }
        ).finally(() => { a.subindo--; syncAsks(); });
        rd.onerror = () => { a.subindo--; li.textContent = f.name + ": não consegui ler"; li.className = "gask__file is-err"; syncAsks(); };
        rd.readAsDataURL(f);
      });
    }
    function syncAsks() { const busy = !!(st.conv && st.conv.busy); log.querySelectorAll("[data-ok]").forEach((b) => { const card = b.closest(".gask"); const txt = card.querySelector("[data-txt]"), att = anexosDe(card); b.disabled = busy || att.subindo > 0 || !(card.querySelector('[data-o][aria-pressed="true"]') || (txt && txt.value.trim()) || att.caminhos.length); }); }

    /* reação ao que a conversa faz (vale para qualquer tela montada) */
    function onConv(kind) {
      if (st.dead) return;
      const c = st.conv;
      if (kind === "tick") { if (hidden()) return; if (liveText) liveText.data = c.live; if (st.stick) toEnd(); return; }
      if (kind === "typing") { mood("thinking"); log.setAttribute("aria-busy", "true"); }
      else if (kind === "live") mood("coding");
      else if (kind === "done") { mood("idle"); log.removeAttribute("aria-busy"); const p = proj(); if (p && !hidden()) adopt(p.messages[p.messages.length - 1]); }
      head(); fit(); render();
      if (kind === "done") syncAsks();
      if (st.stick && !hidden()) toEnd();
    }

    /* ── envio ── */
    function send(text) {
      const p = proj(), c = st.conv; text = (text || "").trim(); if (!p || !c || !text || c.busy) return;
      if (LIVE()) {   // modo real: POST /messages; a mensagem aparece na hora e a resposta chega pelo SSE (com o núcleo ocupado, ela entra na fila)
        const sel = st.selection.map((x) => x.title).filter(Boolean);
        const body = sel.length ? text + "\n\n(Contexto do quadro: " + sel.join(", ") + ")" : text;
        input.value = ""; c.draft = ""; st.stick = true;
        AD.core.send(p.id, body).catch(() => {});
        fit(); return;
      }
      const ctx = ctxNow(), ids = selIds(), m = { from: "me", t: text }; if (ids.length) m.ctx = ids;
      p.messages.push(m); input.value = ""; c.draft = ""; st.stick = true;
      if (!confirmEl.hidden) askNew(false);
      AD.account(p, { type: "me", chars: text.length });
      reply(c, p, mockAI(text, p, ctx, ids.length), (p.benches.find((b) => b.id === ctx.benchId) || p.benches[0] || {}).id);
      fit();
    }

    /* ── eventos da interface ── */
    root.addEventListener("click", (e) => {
      const t = e.target, p = proj(), c = st.conv;
      let x;
      if ((x = t.closest("[data-s]"))) { send(x.dataset.s); return; }
      if ((x = t.closest("[data-retry]")) && LIVE()) { const m = msgOf(x); if (p && m) { x.disabled = true; AD.core.resend(p.id, m).catch(() => {}); } return; }
      if ((x = t.closest("[data-stop]")) && LIVE()) {
        if (!p) return; x.disabled = true;
        AD.core.stop(p.id).then((r) => { x.disabled = false; liveErr(null); say("Parei o que estava rodando" + (r && r.discarded ? " e descartei " + plural(r.discarded, "mensagem da fila", "mensagens da fila") : "") + "."); head(); input.focus({ preventScroll: true }); },
          (err) => { x.disabled = false; liveErr(err.message || "Não consegui parar."); });
        return;
      }
      if ((x = t.closest("[data-dg]"))) {
        const m = msgOf(x);
        if (m && m.diagram) AD.emit("open-diagram", { projectId: m.diagram.projectId, benchId: m.diagram.benchId, diagramId: m.diagram.id });
        return;
      }
      if ((x = t.closest("[data-o]"))) {
        const card = x.closest(".gask");
        if (card.hasAttribute("data-multi")) x.setAttribute("aria-pressed", x.getAttribute("aria-pressed") !== "true");   // escolha múltipla: cada opção liga e desliga
        else card.querySelectorAll("[data-o]").forEach((b) => b.setAttribute("aria-pressed", b === x));
        syncAsks(); return;
      }
      if ((x = t.closest("[data-ok]"))) {
        const card = x.closest(".gask"), picks = [...card.querySelectorAll('[data-o][aria-pressed="true"]')].map((b) => b.dataset.o), m = msgOf(card);
        const txtEl = card.querySelector("[data-txt]"), texto = txtEl ? txtEl.value.trim() : "";
        const pick = picks.length ? { dataset: { o: picks.join("; ") } } : null;
        if (!p || !c || !m || (!pick && !texto && !anexosDe(card).caminhos.length) || c.busy) return;
        if (LIVE()) {   // modo real: POST /decision (menu envia o pedido ao chat; aprovação e permissão destravam o núcleo)
          x.disabled = true; st.stick = true;
          const att = anexosDe(card), extra = m.ask.multipla || m.ask.livre || m.ask.anexos ? { texto: texto || undefined, anexos: att.caminhos } : null;
          if (att.subindo) { x.disabled = false; return; }
          AD.core.decide(p.id, m, m.ask.multipla ? picks : (picks[0] || ""), extra).then(() => { input.focus({ preventScroll: true }); }, (err) => { liveErr(err.message || "Não consegui enviar a resposta."); });
          return;
        }
        const a = m.ask; a.picked = pick ? pick.dataset.o : "Outra resposta"; if (texto) a.texto = texto;
        const b = p.benches.find((k) => k.id === a.bench) || p.benches[0];
        if (a.menu) {   // menu de próximos passos: executa o pedido escolhido, sem registrar decisão
          input.focus({ preventScroll: true }); st.stick = true;
          AD.account(p, { type: "me", chars: a.picked.length });
          reply(c, p, mockAI((a.runs || [])[a.opts.indexOf(a.picked)] || a.picked, p, ctxNow(), 0), b && b.id);
          return;
        }
        if (b) {
          b.decisions.push({ q: a.q, a: a.picked });
          if (a.pending && b.state === "waiting" && !openAsk(p, b.id)) resume(p, b);
        }
        input.focus({ preventScroll: true });
        st.stick = true;
        reply(c, p, { text: "Anotado: " + (a.pending ? a.picked : a.picked.toLowerCase()) + ". Guardei a decisão em " + (b ? b.name : p.name) + " e passo isso adiante." }, b && b.id);
        AD.account(p, { type: "decision" });
        AD.emit("decision", { projectId: p.id, benchId: b && b.id });
        return;
      }
      if (t.closest("[data-new]")) {
        if (!p || !c || c.busy) return;
        askNew(confirmEl.hidden); return;
      }
      if (t.closest("[data-new-no]")) { askNew(false, true); return; }
      if (t.closest("[data-new-yes]")) {
        askNew(false);
        if (!p || !c || c.busy) return;
        restart(p); els.clear(); clearEmbeds(); head(); render(true); st.stick = true; log.scrollTop = 0; input.focus(); return;
      }
      if (t.closest("[data-note-x]")) { liveErr(null); input.focus({ preventScroll: true }); return; }
      if (t.closest("[data-close]")) { api.close(); return; }
      if (t.closest("[data-ctx-rm]")) { st.selection = []; renderCtx(); input.focus(); }
    });
    log.addEventListener("change", (e) => { const t = e.target; if (t.matches && t.matches("[data-att]") && t.files && t.files.length) { anexar(t.closest(".gask"), t.files); t.value = ""; } });
    log.addEventListener("input", (e) => { if (e.target.matches && e.target.matches("[data-txt]")) syncAsks(); });
    input.addEventListener("input", () => { if (st.conv) st.conv.draft = input.value; fit(); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); } });
    $("[data-form]").addEventListener("submit", (e) => { e.preventDefault(); send(input.value); });
    root.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (!confirmEl.hidden) { e.stopPropagation(); askNew(false, true); return; }   // Esc fecha primeiro a confirmação, depois o chat
      if (floating && st.open) { e.stopPropagation(); api.close(); }
    });

    const offSel = AD.on("board-selection", (d) => {
      d = d || {}; if (d.projectId && st.pid && d.projectId !== st.pid) return;
      st.selection = (d.items || []).map(norm); renderCtx();
    });
    const fixed = !!(o.projectId || ctxNow().projectId);   // o hospedeiro já escolheu o projeto: "current" não troca
    const offCur = AD.on("current", (id) => { if (!fixed && id && id !== st.pid) api.setProject(id); });
    /* decisão registrada em outra tela montada (ex.: bancada que voltou a andar): atualiza o cabeçalho */
    const offDec = AD.on("decision", () => head());
    /* modo real: o que o núcleo manda pelo SSE (core-link.js) */
    const offLive = [];
    if (LIVE()) {
      const mine = (d) => d && d.projectId === st.pid;
      offLive.push(AD.on("messages", (d) => { if (mine(d)) liveMsg(d); }));
      offLive.push(AD.on("notice", (d) => { if (mine(d)) paintNote(); }));
      offLive.push(AD.on("conn", () => paintNote()), AD.on("health", () => paintNote()));
      offLive.push(AD.on("bench", (d) => { if (mine(d)) head(); }));
      offLive.push(AD.on("projects", () => { if (!st.dead && proj()) head(); }));
    }

    /* ── API ── */
    function detach() {
      const c = st.conv; if (!c) return;
      c.views = c.views.filter((v) => v !== onConv);
      if (!c.views.length) flush(c);   // ninguém mais olhando: conclui a resposta pendente na hora (sem timers sobrando)
      st.conv = null;
    }
    function setOpen(v) {
      if (!floating || v === st.open) return;
      const hadFocus = root.contains(document.activeElement);
      st.open = v; root.classList.toggle("is-open", v); root.inert = !v;
      if (!v && !confirmEl.hidden) { confirmEl.hidden = true; newBtn.setAttribute("aria-expanded", "false"); }
      clearTimeout(st.settle);
      if (v) {
        blobOn();
        st.opener = o.trigger || (root.contains(document.activeElement) ? null : document.activeElement);
        if (st.dirty || !log.firstChild) render(true); else previews();
        head(); if (st.stick) toEnd();
      } else {
        const back = o.trigger || st.opener;
        if (hadFocus && back && back.focus) back.focus({ preventScroll: true });
        /* depois da saída: some com o blob e com as prévias (nada anima escondido) */
        st.settle = later(() => { if (!st.open) { blobOff(); clearEmbeds(); } }, 360);
      }
    }
    const api = {
      el: root,
      open() { setOpen(true); },
      close() { const was = st.open; setOpen(false); if (was && o.onClose) o.onClose(); },
      toggle() { st.open ? api.close() : api.open(); },
      focus() { input.focus({ preventScroll: true }); },
      isOpen() { return st.open; },
      setProject(id) {
        const pid = pickProject(id);
        if (st.conv && pid === st.pid) { head(); fit(); return; }
        askNew(false); detach(); clearEmbeds(); els.clear(); st.pid = pid; st.selection = []; st.stick = true; st.ready = false;
        const p = proj();
        if (p) { ensurePending(p); st.conv = convoOf(pid); st.conv.views.push(onConv); input.value = st.conv.draft; }
        else input.value = "";
        log.textContent = ""; liveEl = liveText = null;
        head(); fit(); render(true); renderCtx();
        if (LIVE()) { st.err = null; noteKey = ""; moodLive(); paintNote(); }
        else if (st.conv && st.conv.busy) { mood(st.conv.live != null ? "coding" : "thinking"); log.setAttribute("aria-busy", "true"); } else { mood("idle"); log.removeAttribute("aria-busy"); }
        st.ready = true; if (!hidden()) toEnd();
      },
      destroy() {
        if (st.dead) return;
        st.dead = true; st.timers.forEach(clearTimeout); st.timers = [];
        if (st.raf) cancelAnimationFrame(st.raf);
        if (ro) ro.disconnect();
        offSel(); offCur(); offDec(); offLive.forEach((f) => f()); detach(); clearEmbeds();
        if (blob) try { blob.destroy(); } catch (e) {}
        root.remove();
      }
    };
    if (floating) { root.inert = true; }
    api.setProject(pickProject());
    return api;
  }

  g.GlobalChat = { mount };
})(window);
