/* Armes · ChatView: visão de chat do projeto em 3 colunas (chat global | abas | árvore de arquivos).
   Requer: shared/icons.js, harness/project-art.js, harness/harness.js (Hz), app/app-data.js (AppData).
   Opcionais (de outros módulos): GlobalChat, DiagramEmbed.
   API: ChatView.mount(el, { projectId, chat }) -> { el, openTab(id), destroy(), chat }
   ids de aba: 'summary' | 'd:<diagramId>' | 'b:<benchId>' | 'f:<caminho>'. openTab também aceita um id de diagrama ou de bancada.
   Escuta AppData: 'diagram' (abre/cria a aba), 'open-diagram' (foca a aba) e 'decision' (atualiza bancadas e decisões). */
(function (g) {
  const { ico, esc, blobHTML, pill } = g.Hz;
  const AD = g.AppData;
  const reduce = () => g.matchMedia && g.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

  const BSTATE = { running: ["running", "Em andamento"], done: ["done", "Concluída"], waiting: ["waiting", "Aguardando você"], idle: ["draft", "Não iniciada"] };
  const ST_LBL = { done: "concluída", now: "em andamento", todo: "não iniciada" };
  const ACT = { working: ["code", "down", "programando"], thinking: ["search", "look", "pesquisando"], waiting: ["moon", "sleep", "dormindo, esperando outro agente"], ask: ["chat", "alert", "esperando você"] };
  const KIND_LBL = { architecture: "Arquitetura", flow: "Fluxo", graph: "Plano" };
  const SUBS = { Escopo: ["Entender o pedido", "Definir o tipo de projeto", "Fechar o escopo inicial", "Aprovar com você"], Integração: ["Ligar as bancadas", "Rodar o fluxo completo", "Corrigir o que quebrou"], Entrega: ["Revisão final", "Empacotar os arquivos", "Publicar"] };
  const GENERIC = ["Planejar a bancada", "Executar o trabalho", "Revisar o plano", "Entregar os arquivos"];
  /* texto só para leitor de tela (a classe hz-sr é ignorada pela auditoria de texto cortado) */
  const sr = (t) => `<span class="hz-sr cv-sr">${t}</span>`;

  const pct = (d, n) => (n ? Math.round(d / n * 100) : 0);
  const ticks = (p, label, text) => `<div class="cv-ticks" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" aria-valuetext="${esc(text)}"><i style="--p:${p}%"></i></div>`;
  const agentState = (a, bench) => (a.state === "waiting" && bench.state === "waiting" ? "ask" : a.state);
  const agb = (a, bench, size) => { const t = ACT[agentState(a, bench)] || ACT.waiting; return `<span class="cv-agb" title="${esc(a.task)}: ${t[2]}">${blobHTML(a.color, { size: size || 28, mood: t[1], label: a.task + ", " + t[2] })}<span class="cv-agb__act" aria-hidden="true">${ico(t[0], 12)}</span></span>`; };

  /* conteúdo de exemplo para a aba Arquivo (mock) */
  function sample(path) {
    const name = path.split("/").pop(), ext = (name.split(".").pop() || "").toLowerCase();
    if (ext === "md") return "# " + name.replace(/\.md$/, "") + "\n\nProjeto gerado pelo Armes.\n\n## Como rodar\n\n1. Instale as dependências\n2. Rode o servidor local\n3. Abra no navegador\n";
    if (ext === "css") return ":root {\n  --cor-fundo: #ffffff;\n  --cor-texto: #111111;\n  --espaco: 16px;\n}\n\nbody {\n  margin: 0;\n  background: var(--cor-fundo);\n  color: var(--cor-texto);\n}\n";
    if (ext === "sql") return "create table produtos (\n  id integer primary key,\n  nome text not null,\n  preco_centavos integer not null\n);\n\ninsert into produtos (nome, preco_centavos) values\n  ('Caneca', 4500),\n  ('Prato fundo', 6800);\n";
    if (ext === "csv") return "ref,componente,valor\nR1,Resistor,10k\nC1,Capacitor,100n\nU1,Sensor,SHT31\n";
    if (ext === "c") return "#include <stdio.h>\n\nint main(void) {\n  float temperatura = 24.5f;\n  printf(\"temp=%.1f\\n\", temperatura);\n  return 0;\n}\n";
    if (ext === "kicad") return "(kicad_sch (version 20230121)\n  (generator armes)\n  (paper \"A4\")\n  (title_block (title \"Sensor de estufa\")))\n";
    return "import { useState } from \"react\";\n\nexport default function " + (name.replace(/\W.*/, "") || "Pagina") + "() {\n  const [qtd, setQtd] = useState(1);\n  return (\n    <section>\n      <h1>Cerâmica da Ana</h1>\n      <button onClick={() => setQtd(qtd + 1)}>Adicionar ({qtd})</button>\n    </section>\n  );\n}\n";
  }

  function mount(el, opts) {
    opts = opts || {};
    const projectId = opts.projectId;
    let P = AD.get(projectId);
    if (!P) { el.textContent = "Projeto não encontrado."; return { el, openTab() {}, destroy() {} }; }
    let seq = 0; const uid = (p) => "cv" + (++seq) + "-" + p;
    const timers = [], cleanups = [];   // tudo o que precisa ser desfeito no destroy()
    const later = (fn, ms) => { const id = setTimeout(() => { const i = timers.indexOf(id); if (i >= 0) timers.splice(i, 1); fn(); }, ms); timers.push(id); return id; };
    let dead = false;

    el.classList.add("cv");
    el.innerHTML = `
      <section class="cv-col cv-col--chat" aria-label="Chat com a IA"><div class="cv-chat" data-chat></div></section>
      <section class="cv-col cv-col--main" aria-label="Projeto: abas">
        <div class="cv-tabsbar"><div class="cv-tabs-wrap" data-wrap><div class="cv-tabs" role="tablist" aria-label="Abas do projeto" data-tabs></div></div></div>
        <div class="cv-panels" data-panels></div>
      </section>
      <aside class="cv-col cv-col--files" aria-label="Arquivos do projeto"><h3 class="cv-files__h">Arquivos</h3><div class="cv-files__scroll"><ul class="cv-tree" role="tree" aria-label="Arquivos e pastas do projeto" data-tree></ul></div></aside>`;
    const $ = (s) => el.querySelector(s);
    const tabsEl = $("[data-tabs]"), wrapEl = $("[data-wrap]"), panelsEl = $("[data-panels]"), treeEl = $("[data-tree]");

    const tabs = [];   // { id, kind, title, icon, closable, panel, benchId, diagram, path, embed, sub, built, refresh, closeSc }
    let active = null;

    /* ── chat docado ── */
    let chatApi = null, ownChat = false;
    const ctxFn = () => { const t = tabs.find((x) => x.id === active); return { projectId, benchId: t && t.benchId || null, selection: [] }; };
    (function () {
      const c = opts.chat, box = $("[data-chat]");
      const GC = (c && typeof c.mount === "function") ? c : g.GlobalChat;
      if (c && c.el && typeof c.mount !== "function") { box.appendChild(c.el); chatApi = c; }
      else if (GC && GC.mount) { chatApi = GC.mount(box, { mode: "docked", getContext: ctxFn, projectId }); ownChat = true; if (chatApi && chatApi.setProject) chatApi.setProject(projectId); }
      else box.innerHTML = `<p class="cv-empty">O chat global ainda não está disponível.</p>`;
    })();

    /* ── abas ── */
    const byId = (id) => tabs.find((t) => t.id === id);
    const tabBtn = (t) => tabsEl.querySelector(`[data-tab="${CSS.escape(t.id)}"]`);

    function addTab(t, activate) {
      if (byId(t.id)) { if (activate) select(t.id); return byId(t.id); }
      t.panel = document.createElement("div");
      t.panel.className = "cv-panel"; t.panel.id = uid("panel"); t.panel.hidden = true;
      t.panel.setAttribute("role", "tabpanel");
      tabs.push(t); panelsEl.appendChild(t.panel);
      const w = document.createElement("div"); w.className = "cv-tab" + (activate && !reduce() ? " is-new" : ""); w.dataset.wrap = t.id;
      w.innerHTML = `<button class="cv-tab__b" type="button" role="tab" id="${uid("tab")}" data-tab="${esc(t.id)}" aria-selected="false" aria-controls="${t.panel.id}" tabindex="-1" title="${esc(t.title)}"><span class="cv-tab__i" aria-hidden="true">${ico(t.icon, 16)}</span><span class="cv-tab__t">${esc(t.title)}</span></button>${t.closable ? `<button class="cv-tab__x" type="button" aria-label="Fechar aba ${esc(t.title)}" title="Fechar aba" tabindex="-1" data-close="${esc(t.id)}">${ico("close", 12)}</button>` : ""}`;
      tabsEl.appendChild(w);
      t.panel.setAttribute("aria-labelledby", w.querySelector("[role=tab]").id);
      if (w.classList.contains("is-new")) w.addEventListener("animationend", () => w.classList.remove("is-new"), { once: true });
      if (activate) select(t.id); else edges();
      return t;
    }

    /* mostra a aba inteira na barra (só a barra rola, nunca a página) */
    function reveal(w) {
      const l = w.offsetLeft, r = l + w.offsetWidth, v = tabsEl.scrollLeft, vw = tabsEl.clientWidth, pad = 28;
      let to = v; if (l - pad < v) to = Math.max(0, l - pad); else if (r + pad > v + vw) to = r + pad - vw;
      if (Math.abs(to - v) > 1) tabsEl.scrollTo({ left: to, behavior: reduce() ? "auto" : "smooth" });
    }

    function select(id, focus) {
      const t = byId(id); if (!t) return;
      active = id;
      tabs.forEach((x) => {
        const on = x.id === id, b = tabBtn(x);
        x.panel.hidden = !on; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
        const cx = b.parentNode.querySelector("[data-close]"); if (cx) cx.tabIndex = on ? 0 : -1;
        if (!on && x.closeSc) x.closeSc(false);
      });
      if (!t.built) { t.built = true; build(t); }
      else if (t.kind === "bench") renderBench(t);
      if (t.kind === "file") revealInTree(t.path);
      const b = tabBtn(t);
      if (focus) b.focus({ preventScroll: true });
      reveal(b.parentNode); edges();
    }

    function closeTab(id) {
      const i = tabs.findIndex((x) => x.id === id), t = tabs[i]; if (!t || !t.closable) return;
      if (t.embed && t.embed.destroy) t.embed.destroy();
      if (t.closeSc) t.closeSc(false);
      const wasActive = active === id, w = tabBtn(t).parentNode;
      /* saída animada só com transform/opacity: a aba some (fantasma) e as vizinhas deslizam para o lugar (FLIP) */
      const sib = [...tabsEl.children].filter((x) => x !== w && !x.classList.contains("is-ghost")), from = sib.map((x) => x.getBoundingClientRect().left);
      const r = w.getBoundingClientRect(), hr = tabsEl.getBoundingClientRect();
      tabs.splice(i, 1); t.panel.remove();
      let ghost = null;
      if (!reduce()) {
        ghost = w.cloneNode(true); ghost.classList.remove("is-new"); ghost.classList.add("is-ghost"); ghost.setAttribute("aria-hidden", "true"); ghost.inert = true;
        ghost.querySelectorAll("[id],[role],[data-tab],[data-close],[aria-controls]").forEach((n) => ["id", "role", "data-tab", "data-close", "aria-controls"].forEach((a) => n.removeAttribute(a)));
        ghost.style.left = (r.left - hr.left + tabsEl.scrollLeft) + "px"; ghost.style.top = (r.top - hr.top) + "px";
      }
      w.remove();
      if (ghost) tabsEl.appendChild(ghost);
      if (wasActive) { const n = tabs[Math.min(i, tabs.length - 1)]; active = null; select(n.id, true); }
      edges();
      if (ghost) {
        const a = ghost.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(4px)" }], { duration: 120, easing: EASE, fill: "forwards" });
        a.onfinish = () => ghost.remove();
        sib.forEach((x, k) => { const dx = from[k] - x.getBoundingClientRect().left; if (Math.abs(dx) > 1) x.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 200, easing: EASE }); });
      }
    }

    function edges() {
      wrapEl.classList.toggle("is-l", tabsEl.scrollLeft > 2);
      wrapEl.classList.toggle("is-r", tabsEl.scrollLeft + tabsEl.clientWidth < tabsEl.scrollWidth - 2);
    }
    tabsEl.addEventListener("scroll", edges, { passive: true });
    const ro = g.ResizeObserver ? new ResizeObserver(edges) : null; if (ro) ro.observe(tabsEl);

    tabsEl.addEventListener("click", (e) => {
      const x = e.target.closest("[data-close]"); if (x) { closeTab(x.dataset.close); return; }
      const b = e.target.closest("[role=tab]"); if (b) select(b.dataset.tab);
    });
    tabsEl.addEventListener("auxclick", (e) => { if (e.button !== 1) return; const b = e.target.closest("[role=tab]"); if (b) { e.preventDefault(); closeTab(b.dataset.tab); } });
    tabsEl.addEventListener("keydown", (e) => {
      const list = [...tabsEl.querySelectorAll("[role=tab]")], at = list.indexOf(document.activeElement);
      if (at < 0) return;
      if (e.key === "Delete" || (e.key === "Backspace" && e.metaKey)) { const t = byId(list[at].dataset.tab); if (t && t.closable) { e.preventDefault(); closeTab(t.id); } return; }
      const to = { ArrowRight: (at + 1) % list.length, ArrowLeft: (at - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[e.key];
      if (to == null) return; e.preventDefault(); select(list[to].dataset.tab, true);
    });

    /* ── construção dos painéis ── */
    function build(t) {
      if (t.kind === "summary") renderSummary(t);
      else if (t.kind === "diagram") renderDiagram(t);
      else if (t.kind === "bench") renderBench(t);
      else if (t.kind === "file") renderFile(t);
    }

    function renderDiagram(t) {
      const d = t.diagram;
      t.panel.classList.add("cv-panel--diagram");
      t.panel.innerHTML = `<header class="cv-phead"><div><h2>${esc(d.title)}</h2><small>${esc(KIND_LBL[d.kind] || "Diagrama")}${d.benchName ? " · " + esc(d.benchName) : ""}</small></div></header><div class="cv-diagram" data-dg></div>`;
      const box = t.panel.querySelector("[data-dg]");
      if (g.DiagramEmbed) t.embed = g.DiagramEmbed.mount(box, d, { interactive: true, fit: true });
      else box.innerHTML = `<p class="cv-empty">O módulo de diagramas ainda não está disponível.</p>`;
    }

    function renderFile(t) {
      const name = t.path.split("/").pop();
      t.panel.innerHTML = `<header class="cv-phead"><div><h2>${esc(name)}</h2><small>Arquivo · ${esc(t.path)} <span class="tag tag--mock">mock</span></small></div></header><pre class="cv-code" tabindex="0" aria-label="Conteúdo de ${esc(name)}"></pre>`;
      t.panel.querySelector("pre").textContent = sample(t.path);
    }

    /* Resumo: etapas + bancadas */
    function renderSummary(t) {
      const steps = P.steps.map((s, i) => {
        const b = s.b && P.benches.find((x) => x.id === s.b), subs = b ? b.steps.map((q) => q.t) : (SUBS[s.n] || GENERIC);
        const done = b ? b.progress.done : s.s === "done" ? subs.length : s.s === "now" ? 2 : 0;
        return { i, n: s.n, s: s.s, b: b || null, subs, done };
      });
      t.panel.innerHTML = `<div class="cv-sum">
        <section class="cv-card cv-card--steps" aria-label="Etapas do projeto"><ol class="cv-steps" data-steps>${steps.map((s) => `<li><button class="cv-step is-${s.s}" type="button" data-s="${s.i}" title="${esc(s.n)}" aria-label="${esc(s.n)}, ${ST_LBL[s.s]}"${s.s === "now" ? ' aria-current="step"' : ""} aria-expanded="false"><i>${s.s === "done" ? ico("check", 14) : ""}</i><span>${esc(s.n)}</span></button></li>`).join("")}</ol>
          <div class="cv-stepcard" role="group" aria-label="Status da etapa" tabindex="-1" inert data-sc></div></section>
        <section class="cv-sec"><h4>Bancadas <span class="tag tag--mock">mock</span></h4><div class="cv-bgrid" data-bgrid></div></section></div>`;
      const grid = t.panel.querySelector("[data-bgrid]");
      t.refresh = () => { P = AD.get(projectId) || P; grid.innerHTML = P.benches.length ? P.benches.map(benchCard).join("") : '<p class="cv-empty">Nenhuma bancada ainda.</p>'; };
      t.refresh();
      const sc = t.panel.querySelector("[data-sc]"), box = t.panel.querySelector(".cv-card--steps"); let opener = null;
      const isOpen = () => sc.classList.contains("is-open");
      /* fechar clicando fora do cartão (em qualquer lugar do app) */
      const outside = (e) => { if (!e.target.closest(".cv-stepcard, .cv-step")) closeSc(false); };
      const closeSc = (refocus) => {
        const was = isOpen(); sc.classList.remove("is-open"); sc.inert = true; document.removeEventListener("pointerdown", outside, true);
        t.panel.querySelectorAll(".cv-step").forEach((x) => x.setAttribute("aria-expanded", "false"));
        if (was && refocus && opener) opener.focus();
      };
      t.closeSc = closeSc; cleanups.push(() => document.removeEventListener("pointerdown", outside, true));
      const openSc = (i) => {
        const s = steps[i], p = pct(s.done, s.subs.length), was = isOpen();
        const st = s.s === "done" ? ["done", "Concluída"] : s.s === "now" ? ["running", "Em andamento"] : ["draft", "Não iniciada"];
        sc.setAttribute("aria-label", "Status: " + s.n);
        sc.innerHTML = `<h5>${esc(s.n)} ${pill(st[0], st[1])}</h5>${ticks(p, "Progresso de " + s.n, s.done + " de " + s.subs.length + " subetapas")}<span class="cv-prog"><span><b>${s.done}</b> de ${s.subs.length} subetapas</span><span>${p}%</span></span><ul class="cv-subs">${s.subs.map((q, k) => `<li class="${k < s.done ? "is-done" : k === s.done ? "is-next" : ""}"><i>${k < s.done ? ico("check", 12) : ""}</i><span>${esc(q)}${sr(k < s.done ? ", feita" : k === s.done ? ", próxima" : ", falta")}</span></li>`).join("")}</ul>${s.b ? `<button class="cv-go" type="button" data-b="${s.b.id}">Abrir bancada</button>` : ""}`;
        opener = t.panel.querySelector(`.cv-step[data-s="${i}"]`);
        const bx = box.getBoundingClientRect(), r = opener.getBoundingClientRect(), w = Math.min(340, bx.width - 16);
        sc.style.left = Math.max(8, Math.min(r.left - bx.left + r.width / 2 - w / 2, bx.width - w - 8)) + "px";
        sc.classList.add("is-open"); sc.inert = false;
        if (was && !reduce()) sc.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 120, easing: EASE });   // trocou de etapa com o cartão aberto
        t.panel.querySelectorAll(".cv-step").forEach((x) => x.setAttribute("aria-expanded", +x.dataset.s === i));
        document.addEventListener("pointerdown", outside, true);
        sc.focus({ preventScroll: true });
      };
      const stepsEl = t.panel.querySelector("[data-steps]");
      stepsEl.addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (!b) return; const open = b.getAttribute("aria-expanded") === "true"; open ? closeSc(true) : openSc(+b.dataset.s); });
      stepsEl.addEventListener("keydown", (e) => {
        const list = [...stepsEl.querySelectorAll(".cv-step")], at = list.indexOf(document.activeElement); if (at < 0) return;
        const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: list.length - 1 }[e.key]; if (to == null) return;
        e.preventDefault(); list[Math.max(0, Math.min(list.length - 1, to))].focus();
      });
      t.panel.addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen()) { e.stopPropagation(); closeSc(true); } });
      t.panel.addEventListener("click", (e) => { const go = e.target.closest("[data-b]"); if (go) openBench(go.dataset.b, true); });
    }

    function benchCard(b) {
      const [d, n] = [b.progress.done, b.progress.total], st = BSTATE[b.state] || BSTATE.idle, k = b.agents.length;
      const label = `${b.name}, ${st[1].toLowerCase()}, ${d} de ${n} itens, ${k} ${k === 1 ? "agente" : "agentes"}${k ? ": " + b.agents.map((a) => a.task + " " + (ACT[agentState(a, b)] || ACT.waiting)[2]).join("; ") : ""}`;
      /* nome e pílula dividem o espaço: lado a lado quando cabe, empilhados (nome inteiro, sem reticências) quando o cartão é estreito */
      return `<button class="cv-bsec" type="button" data-b="${b.id}" aria-label="${esc(label)}"><span class="cv-bsec__head"><span class="cv-bsec__ico">${ico(b.icon, 20)}</span><span class="cv-bsec__ttl"><b>${esc(b.name)}</b>${pill(st[0], st[1])}</span><span class="cv-go-ico">${ico("chevron-right", 16)}</span></span>${b.state === "waiting" ? `<span class="cv-bsec__ask">${ico("chat", 14)}1 pergunta pendente</span>` : ""}${ticks(pct(d, n), "Progresso de " + b.name, d + " de " + n + " itens")}<span class="cv-prog"><span><b>${d}</b> de ${n} itens</span><span class="cv-agrow"><span>${k} ${k === 1 ? "agente" : "agentes"}</span>${b.agents.map((a) => agb(a, b)).join("")}</span></span></button>`;
    }

    /* Bancada: sub-abas */
    const SUBTABS = [["plan", "Plano"], ["files", "Arquivos"], ["dec", "Decisões"], ["ag", "Agentes"], ["dg", "Diagramas"]];
    function renderBench(t, animate) {
      P = AD.get(projectId) || P;
      const b = P.benches.find((x) => x.id === t.benchId); if (!b) return;
      t.sub = t.sub || "plan";
      const st = BSTATE[b.state] || BSTATE.idle, p = pct(b.progress.done, b.progress.total);
      if (!t.panel.querySelector(".cv-bench")) {
        t.panel.innerHTML = `<div class="cv-bench"><header class="cv-phead" data-bh></header>
          <div class="cv-subtabs" role="tablist" aria-label="Áreas da bancada ${esc(b.name)}">${SUBTABS.map(([k, l]) => `<button type="button" role="tab" data-sub="${k}" id="${uid("st")}"><span>${l}</span></button>`).join("")}</div>
          <div class="cv-subpanel" role="tabpanel" tabindex="-1" data-sp></div></div>`;
        const bar = t.panel.querySelector(".cv-subtabs");
        const pick = (k, focus) => { t.sub = k; renderBench(t, true); if (focus) bar.querySelector(`[data-sub="${k}"]`).focus(); };
        bar.addEventListener("click", (e) => { const x = e.target.closest("[data-sub]"); if (x) pick(x.dataset.sub); });
        bar.addEventListener("keydown", (e) => {
          const keys = SUBTABS.map((s) => s[0]), at = keys.indexOf(t.sub);
          const to = { ArrowRight: (at + 1) % keys.length, ArrowLeft: (at - 1 + keys.length) % keys.length, Home: 0, End: keys.length - 1 }[e.key];
          if (to == null) return; e.preventDefault(); pick(keys[to], true);
        });
        t.panel.addEventListener("click", (e) => {
          const f = e.target.closest("[data-file]"); if (f) { openFile(f.dataset.file, true); return; }
          const d = e.target.closest("[data-dgm]"); if (d) openDiagram(d.dataset.dgm, true);
        });
        t.refresh = () => renderBench(t);
      }
      t.panel.querySelector("[data-bh]").innerHTML = `<span class="cv-bsec__ico">${ico(b.icon, 20)}</span><div><h2>${esc(b.name)}</h2><small>${b.progress.done} de ${b.progress.total} passos</small></div>${pill(st[0], st[1])}`;
      t.panel.querySelectorAll("[data-sub]").forEach((x) => { const on = x.dataset.sub === t.sub; x.setAttribute("aria-selected", on); x.tabIndex = on ? 0 : -1; });
      const sp = t.panel.querySelector("[data-sp]");
      const act = t.panel.querySelector(`[data-sub="${t.sub}"]`); if (act) sp.setAttribute("aria-labelledby", act.id);
      let h = "";
      if (t.sub === "plan") {
        const next = b.steps.findIndex((s) => !s.done);
        h = `<div class="cv-card">${ticks(p, "Progresso de " + b.name, b.progress.done + " de " + b.progress.total + " passos")}<span class="cv-prog"><span><b>${b.progress.done}</b> feitos · <b>${b.progress.total - b.progress.done}</b> faltam</span><span>${p}%</span></span>
          <ul class="cv-subs">${b.steps.map((s, k) => `<li class="${s.done ? "is-done" : k === next ? "is-next" : ""}"><i>${s.done ? ico("check", 12) : ""}</i><span>${esc(s.t)}${sr(s.done ? ", feito" : k === next ? ", próximo" : ", falta")}</span></li>`).join("")}</ul></div>`;
      } else if (t.sub === "files") {
        h = b.files.length ? `<ul class="cv-list">${b.files.map((f) => `<li><button type="button" data-file="${esc(f)}"><span aria-hidden="true">${ico("file", 18)}</span><span class="cv-list__t">${esc(f)}</span><span class="cv-go-ico">${ico("chevron-right", 16)}</span></button></li>`).join("")}</ul>` : '<p class="cv-empty">Esta bancada ainda não gerou arquivos.</p>';
      } else if (t.sub === "dec") {
        const pend = b.state === "waiting" ? `<li class="cv-qa cv-qa--open"><span class="cv-qa__q">${ico("chat", 14)}Pergunta pendente</span><span>Responda no chat à esquerda para a bancada continuar.</span></li>` : "";
        h = (b.decisions.length || pend) ? `<ul class="cv-qalist">${pend}${b.decisions.map((d) => `<li class="cv-qa"><span class="cv-qa__q">${esc(d.q)}</span><span class="cv-qa__a">${ico("check", 14)}${esc(d.a)}</span></li>`).join("")}</ul>` : '<p class="cv-empty">Nenhuma decisão registrada nesta bancada.</p>';
      } else if (t.sub === "ag") {
        h = b.agents.length ? `<ul class="cv-agents">${b.agents.map((a, i) => { const s = ACT[agentState(a, b)] || ACT.waiting, tk = 12 + i * 9 + b.progress.done * 4; return `<li class="cv-agent">${agb(a, b, 40)}<div><b>${esc(a.task)}</b><small>${ico(s[0], 12)}${s[2]}</small></div><span class="cv-num">${tk} mil · US$ ${(tk * 0.0085).toFixed(2).replace(".", ",")}</span></li>`; }).join("")}</ul><p class="cv-note">Tokens e custo de exemplo <span class="tag tag--mock">mock</span></p>` : '<p class="cv-empty">Nenhum agente nesta bancada agora.</p>';
      } else {
        h = b.diagrams.length ? `<ul class="cv-list">${b.diagrams.map((d) => `<li><button type="button" data-dgm="${esc(d.id)}"><span aria-hidden="true">${ico("layout", 18)}</span><span class="cv-list__t">${esc(d.title)}<small>${KIND_LBL[d.kind] || "Diagrama"}</small></span><span class="cv-go-ico">${ico("chevron-right", 16)}</span></button></li>`).join("")}</ul>` : '<p class="cv-empty">Nenhum diagrama nesta bancada. Peça um à IA no chat.</p>';
      }
      sp.innerHTML = h;
      /* trocou de sub-aba: o conteúdo novo entra com a mesma animação curta dos painéis */
      if (animate && !reduce()) sp.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: EASE });
    }

    /* ── abrir abas ── */
    function openBench(id, activate) {
      const b = P.benches.find((x) => x.id === id); if (!b) return null;
      return addTab({ id: "b:" + id, kind: "bench", title: b.name, icon: b.icon, closable: true, benchId: id }, activate !== false);
    }
    function openDiagram(did, activate) {
      const d = AD.allDiagrams(projectId).find((x) => x.id === did); if (!d) return null;
      return addTab({ id: "d:" + did, kind: "diagram", title: d.title, icon: "layout", closable: true, diagram: d, benchId: d.benchId }, activate !== false);
    }
    function openFile(path, activate) {
      return addTab({ id: "f:" + path, kind: "file", title: path.split("/").pop(), icon: "file", closable: true, path }, activate !== false);
    }
    function openTab(id) {
      if (!id) return;
      if (id === "summary") return select("summary");
      if (id.startsWith("b:")) return openBench(id.slice(2), true);
      if (id.startsWith("d:")) return openDiagram(id.slice(2), true);
      if (id.startsWith("f:")) return openFile(id.slice(2), true);
      return openDiagram(id, true) || openBench(id, true);
    }

    /* ── árvore de arquivos ── */
    let selPath = null;
    const open = new Set();
    (P.tree || []).forEach((n) => { if (n.type === "dir") open.add(n.name); });
    function nodeHTML(n, base, level) {
      const path = base ? base + "/" + n.name : n.name, dir = n.type === "dir", isOpen = open.has(path);
      return `<li role="treeitem" class="cv-titem${dir ? " is-dir" : ""}${isOpen ? " is-open" : ""}" style="--lvl:${level}" data-path="${esc(path)}" data-type="${n.type}" aria-level="${level}"${dir ? ` aria-expanded="${isOpen}"` : ""} aria-selected="${path === selPath}" tabindex="-1"><div class="cv-trow" role="presentation"><span class="cv-twist" aria-hidden="true">${dir ? ico("chevron-right", 14) : ""}</span><span class="cv-ticon" aria-hidden="true">${ico(dir ? "folder" : "file", 18)}</span><span class="cv-tname" title="${esc(n.name)}">${esc(n.name)}</span></div>${dir ? `<div class="cv-tkids"><ul role="group">${(n.children || []).map((c) => nodeHTML(c, path, level + 1)).join("")}</ul></div>` : ""}</li>`;
    }
    function renderTree() {
      treeEl.innerHTML = (P.tree || []).length ? P.tree.map((n) => nodeHTML(n, "", 1)).join("") : '<li class="cv-empty" role="none">Nenhum arquivo ainda.</li>';
      const f = treeEl.querySelector("[role=treeitem]"); if (f) f.tabIndex = 0;
    }
    const visibleItems = () => [...treeEl.querySelectorAll("[role=treeitem]")].filter((li) => { let p = li.parentElement.closest("[role=treeitem]"); while (p) { if (p.getAttribute("aria-expanded") !== "true") return false; p = p.parentElement.closest("[role=treeitem]"); } return true; });
    function focusItem(li) { treeEl.querySelectorAll("[role=treeitem][tabindex='0']").forEach((x) => (x.tabIndex = -1)); li.tabIndex = 0; li.focus({ preventScroll: true }); li.querySelector(":scope > .cv-trow").scrollIntoView({ block: "nearest" }); }
    function setOpen(li, v) {
      if (!li.classList.contains("is-dir")) return;
      li.setAttribute("aria-expanded", v); li.classList.toggle("is-open", v);
      v ? open.add(li.dataset.path) : open.delete(li.dataset.path);
    }
    function selectItem(li) {
      treeEl.querySelectorAll("[aria-selected=true]").forEach((x) => x.setAttribute("aria-selected", "false"));
      li.setAttribute("aria-selected", "true"); selPath = li.dataset.path;
    }
    /* a aba de arquivo ativa aparece selecionada na árvore (abre as pastas até ela) */
    function revealInTree(path) {
      const li = [...treeEl.querySelectorAll("[role=treeitem]")].find((x) => x.dataset.path === path); if (!li) return;
      let opened = false;
      for (let p = li.parentElement.closest("[role=treeitem]"); p; p = p.parentElement.closest("[role=treeitem]")) if (p.getAttribute("aria-expanded") !== "true") { setOpen(p, true); opened = true; }
      selectItem(li);
      const row = li.querySelector(":scope > .cv-trow");
      later(() => row.scrollIntoView({ block: "nearest" }), opened && !reduce() ? 220 : 0);   // espera a pasta terminar de abrir
    }
    function activate(li) {
      selectItem(li);
      if (li.classList.contains("is-dir")) setOpen(li, li.getAttribute("aria-expanded") !== "true");
      else openFile(li.dataset.path, true);
    }
    treeEl.addEventListener("click", (e) => { const r = e.target.closest(".cv-trow"); if (!r) return; const li = r.parentElement; focusItem(li); activate(li); });
    treeEl.addEventListener("keydown", (e) => {
      const li = e.target.closest("[role=treeitem]"); if (!li || e.target !== li) return;
      const vis = visibleItems(), at = vis.indexOf(li), dir = li.classList.contains("is-dir"), isOpen = li.getAttribute("aria-expanded") === "true";
      let handled = true;
      if (e.key === "ArrowDown") focusItem(vis[Math.min(vis.length - 1, at + 1)]);
      else if (e.key === "ArrowUp") focusItem(vis[Math.max(0, at - 1)]);
      else if (e.key === "Home") focusItem(vis[0]);
      else if (e.key === "End") focusItem(vis[vis.length - 1]);
      else if (e.key === "ArrowRight") { if (dir && !isOpen) setOpen(li, true); else if (dir) { const c = li.querySelector("[role=treeitem]"); if (c) focusItem(c); } }
      else if (e.key === "ArrowLeft") { if (dir && isOpen) setOpen(li, false); else { const p = li.parentElement.closest("[role=treeitem]"); if (p) focusItem(p); } }
      else if (e.key === "Enter" || e.key === " ") activate(li);
      else handled = false;
      if (handled) e.preventDefault();
    });

    /* ── eventos do app ── */
    const offs = [];
    offs.push(AD.on("diagram", (ev) => { if (!ev || ev.projectId !== projectId) return; P = AD.get(projectId); openDiagram(ev.diagram.id, true); tabs.forEach((x) => { if (x.built && x.refresh && (x.kind === "summary" || x.benchId === ev.benchId)) x.refresh(); }); }));
    offs.push(AD.on("open-diagram", (ev) => { if (!ev || ev.projectId !== projectId) return; openDiagram(ev.diagramId, true); }));
    /* a IA registrou uma decisão (e a bancada pode ter voltado a andar): Resumo e abas de bancada refletem na hora */
    offs.push(AD.on("decision", (ev) => { if (!ev || ev.projectId !== projectId) return; tabs.forEach((x) => { if (x.built && x.refresh && (x.kind === "summary" || x.benchId === ev.benchId)) x.refresh(); }); }));

    /* ── início ── */
    renderTree();
    addTab({ id: "summary", kind: "summary", title: "Resumo", icon: "project", closable: false }, true);
    AD.allDiagrams(projectId).forEach((d) => openDiagram(d.id, false));
    select("summary");

    return {
      el, chat: chatApi, openTab,
      destroy() {
        if (dead) return; dead = true;
        offs.forEach((f) => f && f()); cleanups.forEach((f) => f()); timers.forEach(clearTimeout); timers.length = 0;
        if (ro) ro.disconnect();
        tabs.forEach((t) => { if (t.embed && t.embed.destroy) t.embed.destroy(); });
        if (ownChat && chatApi && chatApi.destroy) chatApi.destroy();
        el.classList.remove("cv"); el.innerHTML = "";
      }
    };
  }

  g.ChatView = { mount };
})(window);
