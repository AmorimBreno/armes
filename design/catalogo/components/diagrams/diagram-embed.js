/* Armes: DiagramEmbed. Reaproveita o diagram-kit (components/diagrams) para dois usos:
   - prévia silenciosa "estilo vídeo/gif" (interactive:false): renderizada de verdade, com movimento leve, sem interação;
   - diagrama completo e interativo (interactive:true) e um modal que o mostra em tela grande.
   Quem usa só inclui este arquivo: o kit, o CSS e os scripts de apoio são carregados daqui, sob demanda.
   API: DiagramEmbed.mount(el, diagram, opts) | .modal(diagram, {onClose, onAsk}) | .sample(kind) | .kinds | .ready
   diagram = { id, title, kind: 'architecture'|'flow'|'graph', data? } (data = JSON da IA; sem data usa o exemplo). */
(function (global) {
  "use strict";
  if (global.DiagramEmbed) return;

  const BASE = (function () {
    const s = document.currentScript;
    return s && s.src ? s.src.replace(/[^/]*$/, "") : new URL("components/diagrams/", location.href).href;
  })();
  const SHARED = new URL("../../shared/", BASE).href;

  const KINDS = {
    architecture: { label: "Arquitetura", internal: "architecture", hint: "Cubos e ligações do sistema" },
    flow: { label: "Fluxo do app", internal: "app-flow", hint: "Telas e como o usuário passa de uma para outra" },
    graph: { label: "Plano de execução", internal: "graph", hint: "Etapas, agentes e decisões do harness" }
  };
  const kindOf = (d) => (d && KINDS[d.kind] ? d.kind : d && d.kind === "app-flow" ? "flow" : "architecture");

  /* ───────── carregamento sob demanda ───────── */
  const loading = {};
  function loadCss(href) {
    if (loading[href]) return loading[href];
    return (loading[href] = new Promise((res) => {
      if ([...document.styleSheets].some((s) => s.href === href) || document.querySelector('link[href="' + href + '"]')) return res();
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; l.onload = l.onerror = () => res(); document.head.appendChild(l);
    }));
  }
  function loadJs(src, present) {
    if (present()) return Promise.resolve();
    if (loading[src]) return loading[src];
    return (loading[src] = new Promise((res, rej) => {
      const s = document.createElement("script"); s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error("Falha ao carregar " + src)); document.head.appendChild(s);
    }));
  }
  let readyP = null;
  function ready() {
    if (readyP) return readyP;
    const hasTokens = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
    return (readyP = Promise.all([
      hasTokens ? 0 : loadCss(SHARED + "tokens.css"),
      loadCss(SHARED + "status.css"),
      loadCss(BASE + "diagram-kit.css"),
      loadCss(BASE + "diagram-embed.css"),
      loadJs(SHARED + "motion.js", () => global.ArmesMotion).then(() => loadJs(SHARED + "icons.js", () => global.ArmesIcons || document.querySelector('script[src$="icons.js"]')))
    ]).then(() => loadJs(BASE + "diagram-kit.js", () => global.ArmesDiagram)));
  }
  /* o CSS próprio entra já na chamada de mount, para o estado "carregando" ter estilo */
  loadCss(BASE + "diagram-embed.css");

  const reduce = () => !!(global.ArmesMotion ? global.ArmesMotion.reduce() : matchMedia("(prefers-reduced-motion: reduce)").matches);
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /* ───────── exemplos (extraídos das páginas de estudo do catálogo) ───────── */
  const FLOW_FULL = {
    nodes: [
      { id: "home", label: "Projetos", sub: "/projetos", desc: "Lista de pastas, uma por projeto. É daqui que se cria ou se abre um projeto.", screen: { blocks: [{ k: "title" }, { k: "tiles", n: 4, id: "tiles" }, { k: "button", id: "btn-new" }] } },
      { id: "new", label: "Novo projeto", sub: "/novo", desc: "Escolha do tipo: Aplicativo Web, Mobile ou Hardware. O tipo define as bancadas iniciais.", screen: { blocks: [{ k: "title" }, { k: "cards", n: 3 }, { k: "button", id: "btn-go" }] } },
      { id: "quiz", label: "Questionário", sub: "/projeto/perguntas", desc: "Uma pergunta por vez, em cartões. As respostas definem escopo, vibe e arquitetura.", screen: { blocks: [{ k: "progress" }, { k: "title" }, { k: "text" }, { k: "chips", n: 3 }, { k: "button", id: "btn-next" }] } },
      { id: "arch", label: "Arquitetura", sub: "/projeto/arquitetura", desc: "O diagrama de cubos que a IA desenha. Dá para selecionar uma parte e perguntar sobre ela.", screen: { blocks: [{ k: "title" }, { k: "graph" }, { k: "text" }, { k: "button", id: "btn-ok" }] } },
      { id: "flow", label: "Flow do app", sub: "/projeto/flow", desc: "Esta própria visão: as telas do aplicativo e como o usuário passa de uma para outra.", screen: { blocks: [{ k: "title" }, { k: "hero" }, { k: "list", n: 2 }, { k: "button", id: "btn-ok" }] } },
      { id: "harness", label: "Harness", sub: "/projeto/execucao", desc: "Mostra os agentes trabalhando, quantos já terminaram e em que fase do plano estamos.", screen: { blocks: [{ k: "tabs" }, { k: "list", n: 4 }, { k: "progress" }, { k: "button", soft: true, id: "btn-bench" }] } }
    ],
    edges: [
      { from: "home", to: "new", label: "Criar projeto", gesture: "tap", fromHot: "btn-new", main: true },
      { from: "new", to: "quiz", label: "Escolher tipo", gesture: "type", fromHot: "btn-go", main: true },
      { from: "quiz", to: "arch", label: "Responder tudo", gesture: "doubletap", fromHot: "btn-next", main: true },
      { from: "arch", to: "flow", label: "Aprovar desenho", gesture: "hold", fromHot: "btn-ok", main: true },
      { from: "flow", to: "harness", label: "Aprovar flow", gesture: "swipe-up", fromHot: "btn-ok", main: true },
      { from: "arch", to: "quiz", label: "Ajustar respostas", gesture: "key" }
    ],
    groups: [{ id: "criar", label: "Criar o projeto", members: ["new", "quiz", "arch", "flow"] }]
  };
  const SAMPLES = {
    architecture: {
      id: "arch-demo", kind: "architecture", title: "Como o Armes conversa por dentro",
      nodes: [
        { id: "client", type: "client", label: "Interface", sub: "Electron + React", desc: "A janela do Armes. Mostra o chat, o whiteboard e os agentes, e só fala com o núcleo por HTTP e SSE.",
          detail: { title: "GET /events?after=<seq>", lines: ["id: 128", "data: {\"type\":\"diagram\"}"], side: "br" } },
        { id: "api", type: "api", label: "Núcleo HTTP", sub: "127.0.0.1:4317", accent: "violet", desc: "Recebe as mensagens, decide se é conversa ou trabalho e transmite cada evento de volta pelo SSE. É o nó que todo fluxo atravessa.",
          detail: { title: "POST /api/message", lines: ["{ \"text\": \"o que é isso?\",", "  \"refs\": [{ \"kind\": \"diagram-node\",", "    \"id\": \"api\" }] }"], hl: [1, 2], side: "tl" } },
        { id: "db", type: "db", label: "Log de eventos", sub: "persistido", desc: "Guarda cada evento com seq e ts. Ao reabrir o app, a interface reconstrói todo o estado lendo esse log.",
          detail: { title: "StoredEvent", lines: ["{ seq: 128, ts: 17648…,", "  type: \"agent\", … }"], side: "tl" } },
        { id: "queue", type: "queue", label: "Fila de mensagens", sub: "proposto", desc: "Segura mensagens enviadas durante uma execução, em vez de recusá-las. Ainda não existe no núcleo (contrato 4.5).",
          detail: { title: "POST /api/message", lines: ["202 { ok: true,", "      queued: true }"], hl: [1], side: "br" } },
        { id: "ext", type: "external", label: "Provedor de modelo", sub: "serviço externo", desc: "A API do modelo de linguagem. Cada chamada vira custo e sai marcada com ~ quando é estimada.",
          detail: { title: "POST /v1/messages", lines: ["{ model: \"…\", stream: true }"], side: "br" } }
      ],
      edges: [
        { from: "client", to: "api", label: "POST /api/message", mono: true, flow: true },
        { from: "api", to: "db", label: "grava evento", flow: true, labelAt: 0.68 },
        { from: "api", to: "queue", label: "enfileira" },
        { from: "queue", to: "ext", label: "chama o modelo", flow: true }
      ]
    },
    flow: Object.assign({ id: "flow-demo", kind: "app-flow", title: "Do projeto novo ao harness rodando" }, FLOW_FULL),
    graph: {
      id: "graph-demo", kind: "graph", title: "Execução do harness", runId: "run-demo-1",
      nodes: [
        { id: "plan", type: "task", label: "Planejar", status: "pending", tier: "heavy", agentId: "ag-plan" },
        { id: "approve", type: "approval", label: "Aprovar o plano", status: "pending" },
        { id: "par", type: "parallel", label: "Dividir o trabalho", status: "pending" },
        { id: "api", type: "task", label: "Implementar API", status: "pending", tier: "medium", agentId: "ag-api" },
        { id: "ui", type: "task", label: "Implementar tela", status: "pending", tier: "medium", agentId: "ag-ui" },
        { id: "docs", type: "task", label: "Atualizar docs", status: "pending", tier: "light", agentId: "ag-docs" },
        { id: "join", type: "join", label: "Reunir resultados", status: "pending" },
        { id: "check", type: "route", label: "Testes passam?", status: "pending" },
        { id: "fix", type: "loop", label: "Corrigir (até 3x)", status: "pending", tier: "medium", agentId: "ag-fix" },
        { id: "end", type: "end", label: "Concluir", status: "pending" }
      ],
      edges: [
        { from: "plan", to: "approve" }, { from: "approve", to: "par" },
        { from: "par", to: "api" }, { from: "par", to: "ui" }, { from: "par", to: "docs" },
        { from: "api", to: "join" }, { from: "ui", to: "join" }, { from: "docs", to: "join" },
        { from: "join", to: "check" },
        { from: "check", to: "fix", label: "não" }, { from: "fix", to: "check", label: "de novo" },
        { from: "check", to: "end", label: "sim" }
      ]
    }
  };
  /* passos do mock de execução (mesmos da página execution-graph) */
  const STEPS = [
    [["plan", "running"]],
    [["plan", "done"], ["approve", "waiting"]],
    [["approve", "done"], ["par", "done"], ["api", "running"], ["ui", "running"], ["docs", "skipped"]],
    [["api", "done"]],
    [["ui", "done"]],
    [["join", "done"], ["check", "running"]],
    [["check", "done"], ["fix", "running"]],
    [["fix", "done"], ["check", "running"]],
    [["check", "done"], ["end", "done"]]
  ];

  function sample(kind) { return clone(SAMPLES[KINDS[kind] ? kind : "architecture"]); }

  /* o JSON que o kit entende: data > o próprio diagrama (se já traz nós) > exemplo */
  function rawOf(diagram) {
    const k = kindOf(diagram);
    let r = diagram && diagram.data && diagram.data.nodes ? diagram.data : diagram && diagram.nodes ? diagram : null;
    r = r ? clone(r) : sample(k);
    r.kind = KINDS[k].internal;
    return r;
  }

  /* ───────── mount ───────── */
  function mount(host, diagram, opts) {
    opts = Object.assign({ interactive: false, fit: true }, opts || {});
    diagram = diagram || { kind: "architecture" };
    const kind = kindOf(diagram), title = diagram.title || KINDS[kind].label;
    const el = document.createElement("div");
    el.className = "dge dge--" + (opts.interactive ? "live" : "preview") + " dge--" + kind;
    if (!opts.interactive) {
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", "Prévia animada: " + title);
    }
    const stage = document.createElement("div"); stage.className = "dge__stage"; el.appendChild(stage);
    const wait = document.createElement("div"); wait.className = "dge__wait"; wait.textContent = "Carregando diagrama…"; wait.setAttribute("role", "status"); el.appendChild(wait);
    host.appendChild(el);

    const inst = { el, viewer: null, destroy };
    let dead = false, cleanups = [];
    function destroy() {
      if (dead) return; dead = true;
      cleanups.forEach((f) => { try { f(); } catch (e) {} });
      if (inst.viewer) { inst.viewer._gone = true; try { inst.viewer.ro.disconnect(); } catch (e) {} }
      el.remove();
    }
    ready().then(() => {
      if (dead) return;
      wait.remove();
      try { opts.interactive ? live(inst, stage, diagram, kind, opts, cleanups) : preview(inst, stage, diagram, kind, opts, cleanups); }
      catch (err) { console.error("[DiagramEmbed]", err); wait.textContent = "Não foi possível desenhar este diagrama."; el.appendChild(wait); }
    }, () => { wait.textContent = "Não foi possível carregar o diagrama."; });
    return inst;
  }

  /* prévia: o mesmo desenho, sem interação, com movimento leve contínuo */
  function preview(inst, stage, diagram, kind, opts, cleanups) {
    const D = global.ArmesDiagram, still = reduce();
    const raw = rawOf(diagram);
    /* o fluxo corre em todas as ligações: é o "vídeo" */
    if (kind !== "graph") raw.edges.forEach((e) => { e.flow = true; });
    const fitOn = opts.fit !== false;
    const v = new D.Viewer(stage, {
      kind: KINDS[kind].internal, interactive: false, legend: false, askBar: false, align: "center",
      minFit: 0.02, maxFit: opts.maxFit || (kind === "architecture" ? 1.5 : 1.2),
      pad: opts.pad || { t: 18, r: 18, b: 18, l: 18 }, label: diagram.title || KINDS[kind].label
    });
    inst.viewer = v;
    const first = D.normalize(raw, KINDS[kind].internal);
    let spec = first.spec;
    v.setSpec(spec, { animate: false, fit: true });
    if (!fitOn) { v.touched = true; v.view = { k: 1, tx: 24, ty: 24 }; v._apply(); }

    let timer = null, i = 0;
    const apply = (list) => {
      list.forEach(([id, st]) => { const n = raw.nodes.find((x) => x.id === id); if (n) n.status = st; });
      spec = D.normalize(raw, "graph").spec; v.patchStatus(spec);
    };
    const reset = () => { raw.nodes.forEach((n) => { n.status = "pending"; }); spec = D.normalize(raw, "graph").spec; v.patchStatus(spec); };
    const hasStatus = kind === "graph" && raw.nodes.some((n) => n.status && n.status !== "pending");
    let tick = null, delay = 1300;
    if (kind === "graph" && !hasStatus) {
      reset();
      if (still) { for (let s = 0; s < 6; s++) apply(STEPS[s]); }
      else tick = () => { if (i >= STEPS.length + 2) { i = 0; reset(); } else if (i < STEPS.length) apply(STEPS[i]); i++; };
    } else if (kind === "flow") {
      const path = raw.edges.filter((e) => e.main).flatMap((e, j) => (j ? [e.to] : [e.from, e.to]));
      const seq = path.length ? path : raw.nodes.map((n) => n.id);
      delay = 1500;
      tick = () => { v._fh = seq[i % seq.length]; v.root.classList.remove("has-hl"); v._hl && v._hl(null); v._reforce(); i++; };
    } else if (kind === "architecture") {
      const seq = raw.nodes.map((n) => n.id);
      delay = 1700;
      tick = () => { v._fh = seq[i % seq.length]; v._hl && v._hl(null); v._reforce(); i++; };
    }
    if (still && kind !== "graph") { v._fh = null; v._hl && v._hl(null); tick = null; }
    if (still) stage.classList.add("is-still");

    /* só anima enquanto visível na tela e na aba */
    let seen = true;
    const run = () => { stop(); if (tick && seen && !document.hidden) { tick(); timer = setInterval(tick, delay); } stage.classList.toggle("is-paused", !(seen && !document.hidden)); };
    const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
    const io = "IntersectionObserver" in global ? new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; run(); }) : null;
    if (io) io.observe(inst.el);
    const vis = () => run(); document.addEventListener("visibilitychange", vis);
    const mq = matchMedia("(prefers-reduced-motion: reduce)"), onMq = () => { if (mq.matches) { stop(); stage.classList.add("is-still"); } };
    mq.addEventListener && mq.addEventListener("change", onMq);
    cleanups.push(stop, () => io && io.disconnect(), () => document.removeEventListener("visibilitychange", vis), () => mq.removeEventListener && mq.removeEventListener("change", onMq));
    run();
  }

  /* completo: seleção, arrastar, painéis (JSON da IA, detalhes do nó) */
  function live(inst, stage, diagram, kind, opts, cleanups) {
    const D = global.ArmesDiagram;
    const raw = rawOf(diagram), internal = KINDS[kind].internal;
    if (kind === "graph" && !raw.nodes.some((n) => n.status && n.status !== "pending")) {
      for (let s = 0; s < 6; s++) STEPS[s].forEach(([id, st]) => { const n = raw.nodes.find((x) => x.id === id); if (n) n.status = st; });
    }
    let spec = D.normalize(raw, internal).spec, ov, openId = null;
    const base = { kind: internal, label: diagram.title || KINDS[kind].label, minFit: 0.2, askBar: !!opts.onAsk, onAsk: opts.onAsk || null };
    const per = {
      architecture: { maxFit: 1.7, pad: { t: 104, r: 64, b: 116, l: 64 }, replay: true, pause: true, dragNodes: true, zoom: true, pan: true, persistKey: "dge-" + (diagram.id || "arch") },
      flow: { pan: true, zoom: true, focusOnClick: true, align: "left", maxFit: 1.35, pad: { t: 104, r: 64, b: 116, l: 64 } },
      graph: { pan: true, zoom: true, pause: true, finish: true, askBar: false, align: "left", maxFit: 1.35, pad: { t: 104, r: 64, b: 116, l: 64 }, onNodeClick: (id) => openNode(id) }
    }[kind];
    const v = new D.Viewer(stage, Object.assign(base, per, opts.viewer || {}));
    inst.viewer = v;
    if (opts.onSelect) v.o.onSelect = opts.onSelect;
    ov = new D.Overlay(stage);
    inst.isOverlayOpen = () => ov.isOpen();
    const panelEl = D.h("div");
    const dock = new D.Dock(stage, [{ id: "draw", label: "Diagrama", icon: "diamond" }, { id: "json", label: "JSON da IA", icon: "code" }],
      (id) => (id === "json" ? ov.open(panelEl, "JSON da IA", { width: 900, key: "json" }) : ov.close()));
    dock.set("draw");
    ov.onOpen = (k) => dock.set(k === "json" ? "json" : "draw");
    ov.afterClose = () => { dock.set("draw"); if (openId) { openId = null; v.clearSelection(); } };
    new D.JsonPanel(panelEl, {
      kind: internal, eventType: "diagram", initial: raw,
      onSpec: (s) => { spec = s; v.setState(null); v.setSpec(s, { animate: false }); }, onError: () => {}
    });
    function openNode(id) {
      const n = spec.nodes.find((x) => x.id === id); if (!n) return;
      openId = id;
      const box = D.h("div", { class: "dge__node" });
      const h3 = D.h("h3", { text: n.label }); const idl = D.h("div", { class: "dge__nodeid", text: n.id + " · " + (n.type || "") });
      box.append(h3, idl);
      if (n.status) box.appendChild(D.h("div", { class: "dge__nodest", html: D.stPill(n.status) }));
      const outs = spec.edges.filter((e) => e.from === id).map((e) => (spec.nodes.find((x) => x.id === e.to) || {}).label).filter(Boolean);
      const ins = spec.edges.filter((e) => e.to === id).map((e) => (spec.nodes.find((x) => x.id === e.from) || {}).label).filter(Boolean);
      box.appendChild(D.h("p", { text: (ins.length ? "Recebe de " + ins.join(", ") + ". " : "") + (outs.length ? "Envia para " + outs.join(", ") + "." : "Não envia para ninguém.") }));
      ov.open(box, "Detalhes do nó", { width: 480, key: "node" });
    }
    v.setSpec(spec, { animate: !reduce(), fit: true });
    cleanups.push(() => ov.isOpen() && ov.close());
  }

  /* ───────── modal ───────── */
  const X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.7 5.3 12 10.6l5.3-5.3 1.4 1.4-5.3 5.3 5.3 5.3-1.4 1.4-5.3-5.3-5.3 5.3-1.4-1.4 5.3-5.3-5.3-5.3z"/></svg>';
  let MID = 0;
  function modal(diagram, opts) {
    opts = opts || {}; diagram = diagram || { kind: "architecture" };
    const kind = kindOf(diagram), title = diagram.title || KINDS[kind].label, id = "dge-m" + ++MID;
    const prev = document.activeElement;
    const root = document.createElement("div"); root.className = "dge-modal";
    root.innerHTML = '<div class="dge-modal__card" role="dialog" aria-modal="true" aria-labelledby="' + id + '-t" tabindex="-1">' +
      '<header class="dge-modal__head"><div><span class="dge-modal__kind"></span><h2 class="dge-modal__title" id="' + id + '-t"></h2></div>' +
      '<button type="button" class="dge-modal__x" aria-label="Fechar diagrama">' + X_ICON + '<span>Fechar</span></button></header>' +
      '<div class="dge-modal__body"></div></div>';
    const card = root.querySelector(".dge-modal__card"), body = root.querySelector(".dge-modal__body"), x = root.querySelector(".dge-modal__x");
    root.querySelector(".dge-modal__title").textContent = title;
    root.querySelector(".dge-modal__kind").textContent = KINDS[kind].label;
    document.body.appendChild(root);
    const inert = [...document.body.children].filter((c) => c !== root && !c.hasAttribute("inert") && c.tagName !== "SCRIPT");
    inert.forEach((c) => c.setAttribute("inert", ""));
    const prevOverflow = document.documentElement.style.overflow; document.documentElement.style.overflow = "hidden";
    const inst = mount(body, diagram, { interactive: true, onAsk: opts.onAsk, onSelect: opts.onSelect });
    let closed = false, guard = false;
    function close() {
      if (closed) return; closed = true;
      document.removeEventListener("keydown", onKey, true); document.removeEventListener("keydown", onKeyAfter, false);
      inst.destroy(); root.remove();
      inert.forEach((c) => c.removeAttribute("inert")); document.documentElement.style.overflow = prevOverflow;
      if (prev && prev.focus && document.contains(prev)) prev.focus({ preventScroll: true });
      if (opts.onClose) opts.onClose();
    }
    /* Esc: antes fecha o que está aberto por dentro (cartão de nó, JSON) ou limpa a seleção; depois fecha o modal */
    function onKey(e) {
      if (e.key === "Escape") guard = (inst.isOverlayOpen && inst.isOverlayOpen()) || !!(inst.viewer && inst.viewer.sel && inst.viewer.sel.size);
      if (e.key !== "Tab") return;
      const f = [...card.querySelectorAll('button:not([disabled]), [href], input, textarea, select, [tabindex]:not([tabindex="-1"])')].filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (!f.length) { e.preventDefault(); card.focus(); return; }
      const first = f[0], last = f[f.length - 1], a = document.activeElement;
      if (!card.contains(a)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && (a === first || a === card)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    }
    function onKeyAfter(e) { if (e.key === "Escape" && !guard) { e.stopPropagation(); close(); } guard = false; }
    document.addEventListener("keydown", onKey, true); document.addEventListener("keydown", onKeyAfter, false);
    x.addEventListener("click", close);
    root.addEventListener("pointerdown", (e) => { if (e.target === root) close(); });
    card.focus({ preventScroll: true });
    return { close, el: root };
  }

  global.DiagramEmbed = { mount, modal, sample, kinds: KINDS, ready, version: 1 };
})(window);
