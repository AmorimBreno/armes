/* Armes · GlobalChat: o único chat com a IA (protótipo, IA mockada por palavras-chave).
   Requer: app/app-data.js. Usa se existirem: shared/icons.js (ArmesIcons), agents/agents-kit.js (ArmesAgents, blob do
   assistente), diagrams/diagram-embed.js (DiagramEmbed, mini prévia). CSS: global-chat.css.

   GlobalChat.mount(el, { mode: 'docked'|'floating', getContext, onClose, trigger })
     -> { el, open, close, toggle, focus, isOpen, setProject, destroy }
   getContext: () => ({ projectId, benchId, selection: [ids ou {id,title}] })
   trigger: elemento (botão) que recebe o foco ao fechar; sem ele volta ao elemento que tinha o foco ao abrir.
   Mensagens persistem em AppData.get(id).messages: { from:'ai'|'me', t, ctx?:[ids], ask?:{q,opts,picked}, diagram?:{id,benchId,projectId} }.
   Eventos: escuta AppData 'board-selection' e 'current'; emite 'open-diagram' ({projectId,benchId,diagramId}); AppData.addDiagram emite 'diagram'. */
(function (g) {
  "use strict";
  const AD = g.AppData;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reduced = () => (g.ArmesMotion ? g.ArmesMotion.reduce() : matchMedia("(prefers-reduced-motion: reduce)").matches);
  const ico = (n, s) => (g.ArmesIcons ? g.ArmesIcons.svg(n, { size: s || 20 }) : "");
  const KIND = { architecture: "Arquitetura", flow: "Fluxo", graph: "Grafo de execução" };
  const SUGGEST = ["Mostrar a arquitetura", "Resumir o andamento", "Mostrar o fluxo", "Qual a vibe do projeto?"];
  const plural = (n, a, b) => n + " " + (n === 1 ? a : b);
  let seq = 0;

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
      const parts = p.benches.map((b) => b.name + ": " + b.progress.done + " de " + b.progress.total + " etapas").join("\n");
      const wait = p.benches.filter((b) => b.state === "waiting").map((b) => b.name);
      return { text: pre + "Andamento de " + p.name + ":\n" + parts + (wait.length ? "\n\nEstou esperando você em " + wait.join(" e ") + "." : "\n\nNão há nada esperando por você agora.") };
    }
    if (/\b(oi|ol[aá]|bom dia|boa tarde|boa noite)\b/.test(t)) return { text: "Oi! Posso resumir o andamento de " + p.name + ", mostrar a arquitetura ou o fluxo, ou tirar uma dúvida." };
    return { text: pre + "Entendi. Ainda sou um protótipo e respondo só a alguns pedidos: tente \"arquitetura\", \"fluxo\", \"plano\", \"resumo\" ou \"vibe\"." };
  }

  function mount(host, o) {
    o = o || {};
    if (!AD) throw new Error("GlobalChat precisa de AppData");
    const floating = o.mode === "floating", uid = ++seq;
    const root = document.createElement("section");
    root.className = "gchat " + (floating ? "gchat--floating" : "gchat--docked");
    root.setAttribute("aria-label", "Chat com a IA");
    root.innerHTML =
      '<div class="gc-head"><span class="gc-blob" data-blob></span>' +
      '<div class="gc-title"><strong data-name></strong><span>Assistente</span></div>' +
      '<button class="gc-ib" type="button" data-new aria-label="Nova conversa" title="Nova conversa">' + ico("plus") + "</button>" +
      (floating ? '<button class="gc-ib" type="button" data-close aria-label="Fechar chat" title="Fechar (Esc)">' + ico("close") + "</button>" : "") + "</div>" +
      '<div class="gc-log" role="log" aria-live="polite" aria-label="Mensagens" tabindex="0" data-log></div>' +
      '<div class="gc-sugg" data-sugg role="group" aria-label="Sugestões"></div>' +
      '<div class="gc-foot"><form class="gc-comp" data-form><div class="gc-ctx" data-ctx></div>' +
      '<textarea rows="1" data-input placeholder="Pergunte ou peça algo" aria-label="Mensagem para a IA"></textarea>' +
      '<div class="gc-row"><span class="gc-hint">Enter envia, Shift+Enter quebra linha</span>' +
      '<button class="gc-send" type="submit" data-send aria-label="Enviar mensagem" disabled>' + ico("send") + "</button></div></form></div>";
    host.appendChild(root);
    const $ = (s) => root.querySelector(s);
    const log = $("[data-log]"), input = $("[data-input]"), sendBtn = $("[data-send]"), ctxEl = $("[data-ctx]"), suggEl = $("[data-sugg]");

    const st = { pid: null, busy: false, live: null, typing: null, selection: [], open: !floating, opener: null, timers: [], embeds: [], dead: false };
    const later = (fn, ms) => { const id = setTimeout(() => { st.timers = st.timers.filter((x) => x !== id); fn(); }, ms); st.timers.push(id); return id; };

    /* blob do assistente: pensando enquanto espera, digitando (teclado) enquanto escreve */
    let blob = null;
    const blobOn = () => { if (!blob && g.ArmesAgents) { try { blob = g.ArmesAgents.create("chefe", { mount: $("[data-blob]") }); } catch (e) { blob = null; } } };
    /* fechado/oculto: destrói o blob (o laço global do kit anima tudo que existe) */
    const blobOff = () => { if (blob) { try { blob.destroy(); } catch (e) {} blob = null; } };
    if (!floating) blobOn();
    const mood = (s) => { if (blob) try { blob.setState(s); } catch (e) {} };

    const proj = () => AD.get(st.pid);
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

    /* ── render ── */
    function clearEmbeds() { st.embeds.forEach((e) => { try { e.destroy(); } catch (x) {} }); st.embeds = []; }
    function findDiagram(d) {
      const p = AD.get(d.projectId), b = p && p.benches.find((x) => x.id === d.benchId);
      return b && b.diagrams.find((x) => x.id === d.id) || { id: d.id, title: "Diagrama", kind: "architecture" };
    }
    function msgHtml(m, i) {
      if (m.from === "me") {
        const n = m.ctx ? m.ctx.length : 0;
        return '<div class="gm gm--me">' + (n ? '<span class="gc-chip"><span>' + plural(n, "item como contexto", "itens como contexto") + "</span></span>" : "") + '<div class="gm__b">' + esc(m.t) + "</div></div>";
      }
      let h = m.t ? '<p class="gm__t">' + esc(m.t) + "</p>" : "";
      if (m.diagram) {
        const dg = findDiagram(m.diagram);
        h += '<button type="button" class="gdg" data-dg="' + i + '" aria-label="Ver diagrama: ' + esc(dg.title) + '"><span class="gdg__pv" data-pv hidden></span><span class="gdg__row"><span class="gdg__ico">' + ico("layout", 20) + '</span><span class="gdg__t"><strong>' + esc(dg.title) + "</strong><span>" + (KIND[dg.kind] || "Diagrama") + '</span></span><span class="gdg__go">Ver diagrama ' + ico("arrow-up-right", 14) + "</span></span></button>";
      }
      if (m.ask) {
        const a = m.ask;
        if (a.picked) return '<div class="gm gm--ai">' + h + '<div class="gm gm--ask"><span class="gm__q">' + esc(a.q) + '</span><span class="gm__done">Você escolheu: <strong>' + esc(a.picked) + "</strong></span></div></div>";
        h += '<div class="gm gm--ask" data-ask="' + i + '"><span class="gm__q" id="gq-' + uid + "-" + i + '">' + esc(a.q) + '</span><div class="gm__opts" role="group" aria-labelledby="gq-' + uid + "-" + i + '">' +
          a.opts.map((x) => '<button type="button" aria-pressed="false" data-o="' + esc(x) + '">' + esc(x) + "</button>").join("") + '</div><button class="gm__ok" type="button" data-ok disabled>Confirmar</button></div>';
      }
      return '<div class="gm gm--ai">' + h + "</div>";
    }
    function renderLog(stick) {
      const p = proj(); clearEmbeds();
      const msgs = (p && p.messages) || [];
      if (!msgs.length && !st.live && !st.typing) {
        log.innerHTML = '<div class="gc-empty"><h3>Como posso ajudar' + (p ? " em " + esc(p.name) : "") + "?</h3><p>Peça um resumo, um diagrama ou uma decisão. Eu apresento o resultado aqui e nas outras telas.</p></div>";
      } else {
        log.innerHTML = msgs.map(msgHtml).join("") +
          (st.typing ? '<div class="gc-typing" role="status">' + esc(st.typing) + "</div>" : "") +
          (st.live != null ? '<div class="gm gm--ai"><p class="gm__t gc-live" data-live></p></div>' : "");
        if (st.live != null) log.querySelector("[data-live]").textContent = st.live;
        if (g.DiagramEmbed) {
          const cards = [...log.querySelectorAll("[data-dg]")].slice(-3);
          cards.forEach((c) => {
            const m = msgs[+c.dataset.dg], pv = c.querySelector("[data-pv]");
            try { st.embeds.push(g.DiagramEmbed.mount(pv, findDiagram(m.diagram), { interactive: false, fit: true })); pv.hidden = false; } catch (e) { pv.hidden = true; }
          });
        }
      }
      if (stick !== false) log.scrollTop = log.scrollHeight;
      sugg();
    }
    function sugg() {
      suggEl.innerHTML = SUGGEST.map((s) => '<button type="button" data-s="' + esc(s) + '"' + (st.busy ? " disabled" : "") + ">" + esc(s) + "</button>").join("");
    }
    function head() {
      const p = proj(); $("[data-name]").textContent = p ? p.name : "Sem projeto";
      $("[data-new]").disabled = st.busy;
    }
    function fit() { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px"; sendBtn.disabled = st.busy || !input.value.trim(); }

    /* ── envio e resposta ── */
    function send(text) {
      const p = proj(); text = (text || "").trim(); if (!p || !text || st.busy) return;
      const ids = selIds(), m = { from: "me", t: text }; if (ids.length) m.ctx = ids;
      p.messages.push(m); input.value = ""; fit(); respond(text, p, ids.length);
    }
    function respond(text, p, nSel) {
      st.busy = true; st.typing = "Pensando"; mood("thinking"); head(); fit(); renderLog();
      const r = mockAI(text, p, ctxNow(), nSel);
      later(() => {
        st.typing = null; st.live = ""; mood("coding"); renderLog();
        const full = r.text, step = reduced() ? full.length : 3;
        (function tick() {
          if (st.dead) return;
          st.live = full.slice(0, (st.live || "").length + step);
          const el = log.querySelector("[data-live]"); if (el) { el.textContent = st.live; log.scrollTop = log.scrollHeight; }
          if (st.live.length < full.length) { later(tick, 22); return; }
          finish(r, p);
        })();
      }, reduced() ? 200 : 750);
    }
    function finish(r, p) {
      const m = { from: "ai", t: r.text };
      if (r.diagram) {
        const ctx = ctxNow(), bid = (p.benches.find((b) => b.id === ctx.benchId) || p.benches[0] || {}).id;
        const ex = r.diagram.reuse;
        if (ex) { m.diagram = { id: ex.id, benchId: ex.benchId, projectId: p.id }; }
        else { const dg = AD.addDiagram(p.id, bid, { title: r.diagram.title, kind: r.diagram.kind, ai: true }); if (dg) m.diagram = { id: dg.id, benchId: bid, projectId: p.id }; }
      }
      if (r.ask) m.ask = { q: r.ask.q, opts: r.ask.opts, picked: null, bench: r.ask.bench };
      p.messages.push(m); st.live = null; st.busy = false; mood("idle");
      head(); fit(); renderLog();
      if (r.diagram && r.diagram.reuse && m.diagram) AD.emit("open-diagram", { projectId: p.id, benchId: m.diagram.benchId, diagramId: m.diagram.id });
    }

    /* ── eventos da interface ── */
    root.addEventListener("click", (e) => {
      const t = e.target;
      let x;
      if ((x = t.closest("[data-s]"))) { send(x.dataset.s); return; }
      if ((x = t.closest("[data-dg]"))) {
        const m = proj().messages[+x.dataset.dg];
        AD.emit("open-diagram", { projectId: m.diagram.projectId, benchId: m.diagram.benchId, diagramId: m.diagram.id }); return;
      }
      if ((x = t.closest("[data-o]"))) {
        x.closest(".gm--ask").querySelectorAll("[data-o]").forEach((b) => b.setAttribute("aria-pressed", b === x));
        x.closest(".gm--ask").querySelector("[data-ok]").disabled = false; return;
      }
      if ((x = t.closest("[data-ok]"))) {
        const card = x.closest(".gm--ask"), pick = card.querySelector('[data-o][aria-pressed="true"]'), p = proj();
        if (!pick || st.busy) return;
        const m = p.messages[+card.dataset.ask]; m.ask.picked = pick.dataset.o;
        const b = p.benches.find((k) => k.id === m.ask.bench) || p.benches[0];
        if (b) b.decisions.push({ q: m.ask.q, a: m.ask.picked });
        st.busy = true; st.typing = "Pensando"; mood("thinking"); head(); fit(); renderLog();
        later(() => { st.typing = null; st.busy = false; mood("idle"); p.messages.push({ from: "ai", t: "Anotado: " + m.ask.picked.toLowerCase() + ". Guardei a decisão em " + (b ? b.name : p.name) + " e passo isso adiante." }); head(); fit(); renderLog(); input.focus({ preventScroll: true }); }, reduced() ? 100 : 600);
        return;
      }
      if (t.closest("[data-new]")) { if (st.busy) return; const p = proj(); if (p) p.messages.length = 0; renderLog(); input.focus(); return; }
      if (t.closest("[data-close]")) { api.close(); return; }
      if (t.closest("[data-ctx-rm]")) { st.selection = []; renderCtx(); input.focus(); }
    });
    input.addEventListener("input", fit);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); } });
    $("[data-form]").addEventListener("submit", (e) => { e.preventDefault(); send(input.value); });
    root.addEventListener("keydown", (e) => { if (floating && e.key === "Escape" && st.open) { e.stopPropagation(); api.close(); } });

    const offSel = AD.on("board-selection", (d) => {
      d = d || {}; if (d.projectId && st.pid && d.projectId !== st.pid) return;
      st.selection = (d.items || []).map(norm); renderCtx();
    });
    const offCur = AD.on("current", (id) => { if (id && id !== st.pid) api.setProject(id); });

    /* ── API ── */
    function setOpen(v) {
      if (!floating || v === st.open) return;
      const hadFocus = root.contains(document.activeElement);
      st.open = v; root.classList.toggle("is-open", v); root.inert = !v;
      if (v) {
        blobOn();
        st.opener = o.trigger || (root.contains(document.activeElement) ? null : document.activeElement);
        renderLog(); later(() => input.focus({ preventScroll: true }), 30);
      } else {
        blobOff();
        const back = o.trigger || st.opener, had = hadFocus;
        if (had && back && back.focus) back.focus({ preventScroll: true });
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
        st.pid = pickProject(id); st.live = null; st.typing = null; st.busy = false; mood("idle");
        st.timers.forEach(clearTimeout); st.timers = [];
        head(); fit(); renderLog(); renderCtx();
      },
      destroy() {
        st.dead = true; st.timers.forEach(clearTimeout); clearEmbeds(); offSel(); offCur();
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
