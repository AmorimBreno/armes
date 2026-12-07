/* Armes: DiagramEmbed. Reaproveita o diagram-kit (components/diagrams) para dois usos:
   - prévia silenciosa "estilo vídeo/gif" (interactive:false): renderizada de verdade, com movimento leve, sem interação;
   - diagrama completo e interativo (interactive:true) e um modal que o mostra em tela grande.
   Quem usa só inclui este arquivo: o kit, o CSS e os scripts de apoio são carregados daqui, sob demanda.
   API: DiagramEmbed.mount(el, diagram, opts) -> { el, viewer, destroy(), setPaused(p), fit() }
        DiagramEmbed.modal(diagram, { onClose, onAsk, onSelect }) -> { close(), el }
        DiagramEmbed.sample(kind) | .kinds | .ready
   diagram = { id, title, kind: 'architecture'|'flow'|'graph', data? } (data = JSON da IA; sem data usa o exemplo).
   Custo: a prévia anda só com transform/opacity (pontos no compositor); some do relógio quando sai da tela ou a janela some. */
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
      const s = document.createElement("script"); s.src = src; s.onload = () => res(); s.onerror = () => { delete loading[src]; s.remove(); rej(new Error("Falha ao carregar " + src)); }; document.head.appendChild(s);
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
    ]).then(() => loadJs(BASE + "diagram-kit.js", () => global.ArmesDiagram)).catch((err) => { readyP = null; throw err; }));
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
    flow: Object.assign({ id: "flow-demo", kind: "flow", title: "Do projeto novo ao harness rodando" }, FLOW_FULL),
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
  /* mock: o que viria dos eventos `agent` (reais) */
  const AGENTS = {
    plan: { name: "Planejador", role: "plan", cost: 0.082, out: "Plano em 3 frentes: API, tela e documentação. A tela depende da API; a documentação só muda se o contrato mudar." },
    api: { name: "Construtor de API", role: "implement", cost: 0.041, out: "Criou a rota de leitura e o tipo da resposta. Sem mudança no contrato existente." },
    ui: { name: "Construtor de tela", role: "implement", cost: 0.036, out: "Montou a tela com o componente de lista e os estados vazio e erro." },
    docs: { name: "Redator", role: "docs", cost: 0.006, out: "Dispensado: nenhum contrato mudou, então não há o que documentar." },
    fix: { name: "Corretor", role: "fix", cost: 0.028, out: "Ajustou o estado vazio da lista e rodou os testes de novo." }
  };
  const SIM_IDS = ["plan", "approve", "par", "api", "ui", "docs", "join", "check", "fix", "end"];

  function sample(kind) { const k = KINDS[kind] ? kind : kind === "app-flow" ? "flow" : "architecture"; return clone(SAMPLES[k]); }

  /* o JSON que o kit entende: data > o próprio diagrama (se já traz nós) > exemplo */
  function rawOf(diagram) {
    const k = kindOf(diagram);
    let r = diagram && diagram.data && diagram.data.nodes ? diagram.data : diagram && diagram.nodes ? diagram : null;
    r = r ? clone(r) : sample(k);
    r.kind = KINDS[k].internal;
    return r;
  }

  /* projeto de quem está olhando: a rota é a fonte de verdade; depois o que o app declarou */
  function projectIdOf(diagram, opts) {
    const m = /#\/p\/([^/?#]+)/.exec(location.hash || "");
    return (opts && opts.projectId) || (diagram && diagram.projectId) || (m && decodeURIComponent(m[1])) || (global.AppData && global.AppData.current) || null;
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

    let dead = false; const cleanups = [];
    const inst = {
      el, viewer: null, isOverlayOpen: null, destroy,
      setPaused(p) { if (inst.viewer) inst.viewer.setPaused(p); if (inst._onPause) inst._onPause(!!p); },
      fit() { if (inst.viewer) { inst.viewer.touched = false; inst.viewer.fit(true); } }
    };
    /* desmonta de verdade: observadores, temporizadores, animações, ouvintes de fora e o próprio Viewer */
    function destroy() {
      if (dead) return; dead = true;
      while (cleanups.length) { try { cleanups.pop()(); } catch (e) { /* ok */ } }
      if (inst.viewer) { try { inst.viewer.destroy(); } catch (e) { /* ok */ } inst.viewer = null; }
      el.remove();
    }
    ready().then(() => {
      if (dead) return;
      wait.remove();
      try { opts.interactive ? live(inst, stage, diagram, kind, opts, cleanups) : preview(inst, stage, diagram, kind, opts, cleanups); }
      catch (err) { console.error("[DiagramEmbed]", err); wait.textContent = "Não foi possível desenhar este diagrama."; el.appendChild(wait); }
    }, () => { if (!dead) wait.textContent = "Não foi possível carregar o diagrama."; });
    return inst;
  }

  /* visível de verdade: dentro da tela (IntersectionObserver) e com a janela à vista */
  function watchVisible(node, cb, cleanups) {
    let seen = true;
    const emit = () => cb(seen && !document.hidden);
    const io = "IntersectionObserver" in global ? new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; emit(); }) : null;
    if (io) io.observe(node);
    document.addEventListener("visibilitychange", emit);
    cleanups.push(() => { if (io) io.disconnect(); document.removeEventListener("visibilitychange", emit); });
    return emit;
  }

  /* prévia: o mesmo desenho, sem interação, com movimento leve contínuo.
     Arquitetura e fluxo: pontos de tráfego correndo pelas ligações (compositor, quase sem CPU).
     Execução: os estados avançam passo a passo e a ligação ativa ganha pontos. */
  function preview(inst, stage, diagram, kind, opts, cleanups) {
    const D = global.ArmesDiagram, still = reduce();
    const raw = rawOf(diagram);
    if (kind !== "graph") raw.edges.forEach((e) => { e.flow = true; });   /* o fluxo corre em todas as ligações: é o "vídeo" */
    const v = new D.Viewer(stage, {
      kind: KINDS[kind].internal, interactive: false, legend: false, askBar: false, align: "center", flowTail: false,
      minFit: 0.02, maxFit: opts.maxFit || (kind === "architecture" ? 1.5 : 1.2),
      pad: opts.pad || { t: 18, r: 18, b: 18, l: 18 }, label: diagram.title || KINDS[kind].label
    });
    inst.viewer = v;
    v.celebrate = function () { /* sem fogos na prévia silenciosa */ };
    v.setSpec(D.normalize(raw, KINDS[kind].internal).spec, { animate: false, fit: true });
    if (opts.fit === false) { v.touched = true; v.view = { k: 1, tx: 24, ty: 24 }; v._apply(); }
    if (still) stage.classList.add("is-still");

    let timer = null, i = 0, tick = null, delay = 1300;
    const apply = (list) => {
      list.forEach(([id, st]) => { const n = raw.nodes.find((x) => x.id === id); if (n) n.status = st; });
      v.patchStatus(D.normalize(raw, "graph").spec);
    };
    const reset = () => { raw.nodes.forEach((n) => { n.status = "pending"; }); v.patchStatus(D.normalize(raw, "graph").spec); };
    if (kind === "graph" && !raw.nodes.some((n) => n.status && n.status !== "pending")) {
      reset();
      if (still) { for (let s = 0; s < 6; s++) apply(STEPS[s]); }
      else tick = () => { if (i >= STEPS.length + 2) { i = 0; reset(); } else if (i < STEPS.length) apply(STEPS[i]); i++; };
    }

    /* só anda enquanto visível na tela e na aba; fora disso para tudo (pontos e passos) */
    const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
    let on = true;
    const run = (visible) => {
      on = visible; stop(); v.setAutoPause(!visible);
      if (visible && tick && !still && !v._gone) { tick(); timer = setInterval(tick, delay); }
    };
    const emit = watchVisible(inst.el, run, cleanups);
    const mq = matchMedia("(prefers-reduced-motion: reduce)"), onMq = () => { if (mq.matches) { stop(); stage.classList.add("is-still"); tick = null; } };
    if (mq.addEventListener) mq.addEventListener("change", onMq);
    cleanups.push(stop, () => mq.removeEventListener && mq.removeEventListener("change", onMq));
    inst._onPause = (p) => { if (p) stop(); else if (on) run(true); };
    emit();
  }

  /* completo: seleção (vira referência no chat), arrastar, painéis (JSON da IA, detalhes do nó) e, na execução, o resumo e a gaveta do agente */
  function live(inst, stage, diagram, kind, opts, cleanups) {
    const D = global.ArmesDiagram, AD = global.AppData, h = D.h;
    const raw = rawOf(diagram), internal = KINDS[kind].internal, dId = diagram.id || kind;
    const pid = projectIdOf(diagram, opts), source = "diagram:" + dId;
    const baseRaw = clone(raw);
    const hasStatus = kind === "graph" && raw.nodes.some((n) => n.status && n.status !== "pending");
    let spec = D.normalize(raw, internal).spec, ov, openId = null, panel = null, sim = null;

    /* ── seleção → contexto do chat ── */
    const labelOf = (id) => { const n = spec.nodes.find((x) => x.id === id); return n ? n.label : null; };
    const refOf = (key) => {
      if (key.indexOf("e:") === 0) { const m = key.slice(2).replace(/#\d+$/, "").split(">"); return { id: "dg:" + dId + ":" + key, title: (labelOf(m[0]) || m[0]) + " → " + (labelOf(m[1]) || m[1]) }; }
      return { id: "dg:" + dId + ":" + key, title: labelOf(key) || key };
    };
    let emitted = false, keepSel = false, lastSel = [];
    const emitSel = (ids) => {
      lastSel = ids.slice();
      if (!AD || !pid) return;
      if (ids.length) emitted = true; else if (!emitted) return;
      AD.emit("board-selection", { projectId: pid, items: ids.map(refOf), source });
    };
    const focusComposer = () => {
      const c = [...document.querySelectorAll("textarea[data-input]")].find((x) => x.offsetParent !== null && !x.closest("[inert], [aria-hidden='true']"));
      if (c) c.focus({ preventScroll: true });
    };
    const onAsk = (ids) => {
      emitSel(ids); keepSel = true;
      if (AD && pid) AD.emit("ask-chat", { projectId: pid, items: ids.map(refOf), source });
      if (opts.onAsk) opts.onAsk(ids, ids.map(refOf)); else focusComposer();
    };

    const base = {
      kind: internal, label: diagram.title || KINDS[kind].label, minFit: 0.2, askBar: kind !== "graph" && !!(opts.onAsk || (AD && pid)), onAsk, keepOnAsk: true, selectEdges: true,
      onSelect: (ids) => { emitSel(ids); if (opts.onSelect) opts.onSelect(ids); }
    };
    const pad = { t: 104, r: 48, b: 76, l: 48 };
    const per = {
      architecture: { maxFit: 1.7, pad, replay: true, pause: true, dragNodes: true, zoom: true, pan: true, persistKey: "dge-" + dId },
      flow: { pan: true, zoom: true, focusOnClick: true, align: "left", maxFit: 1.35, pad, pause: true },
      graph: { pan: true, zoom: true, pause: true, finish: true, askPulse: true, align: "left", maxFit: 1.35, pad: Object.assign({}, pad, { b: 150 }), onNodeClick: (id) => openNode(id) }
    }[kind];
    const v = new D.Viewer(stage, Object.assign(base, per, opts.viewer || {}));
    inst.viewer = v;
    ov = new D.Overlay(stage);
    inst.isOverlayOpen = () => ov.isOpen();
    const panelEl = h("div");
    const dock = new D.Dock(stage, [{ id: "draw", label: kind === "graph" ? "Grafo" : "Diagrama", icon: "diamond" }, { id: "json", label: "JSON da IA", icon: "code" }],
      (id) => (id === "json" ? ov.open(panelEl, "JSON da IA", { width: 900, key: "json" }) : ov.close()));
    Object.keys(dock.btns).forEach((k) => { dock.btns[k].title = dock.btns[k].textContent; });
    dock.set("draw");
    ov.onOpen = (k) => dock.set(k === "json" ? "json" : "draw");
    ov.afterClose = () => { dock.set("draw"); if (openId) { openId = null; v.clearSelection(); } };

    /* descrição de cada nó como dica nativa e descrição acessível (a IA manda `desc`) */
    const describe = () => { if (kind === "graph") return; v.nodes.forEach((b) => { const n = b.n; if (!n || !n.desc) return; b.g.setAttribute("aria-description", n.desc); b.g.querySelectorAll(":scope > title").forEach((t) => t.remove()); b.g.insertBefore(D.el("title", { text: n.label + ": " + n.desc }), b.g.firstChild); }); };
    const redraw = (s, animate) => { spec = s; v.setState(null); v.setSpec(s, { animate: !!animate && !reduce(), fit: true }); describe(); };

    let booting = true;   /* o painel avisa já na criação; o primeiro desenho é o de baixo */
    panel = new D.JsonPanel(panelEl, {
      kind: internal, eventType: "diagram", initial: raw,
      onSpec: (s, r) => { if (booting) return; if (sim) sim.adopt(r); else redraw(s, false); }, onError: () => {}
    });
    booting = false;

    /* ── execução (grafo): resumo flutuante, simulação que espera pela sua decisão e gaveta do agente ── */
    function openNode(id) {
      const n = spec.nodes.find((x) => x.id === id); if (!n) return;
      openId = id; renderDrawer(); ov.open(drawer, "Detalhes do nó", { width: 480, key: "node" });
    }
    const drawer = h("aside", { class: "dgdrawer", "aria-label": "Detalhes do nó" });
    const fmt = (c, est) => (est ? "~" : "") + "$" + c.toFixed(3).replace(".", ",");
    const agentOf = (n) => AGENTS[n.id] || (n.agentId ? { name: "Agente de " + n.label.toLowerCase(), role: n.type, cost: 0.03, out: "Trabalho de “" + n.label + "” registrado pelo agente." } : null);
    function renderDrawer() {
      if (!openId) return; const n = spec.nodes.find((x) => x.id === openId); if (!n) { ov.close(); return; }
      const a = agentOf(n), st = n.status || "pending";
      drawer.textContent = "";
      const top = h("div", { class: "dgdrawer__top" }, h("div", {}, h("h3", { text: n.label }), h("div", { class: "dgdrawer__id", text: n.id + " · " + (n.type || "") })));
      drawer.appendChild(top);
      drawer.appendChild(h("div", { class: "dgdrawer__chip", html: D.stPill(st) }));
      const dl = h("dl"); const row = (k, val, mono) => { const dd = h("dd"); if (mono) dd.appendChild(h("code", { text: val })); else dd.textContent = val; dl.append(h("dt", { text: k }), dd); };
      if (a) {
        row("Agente", a.name); row("Papel", a.role, true); row("Nível", D.TIER_PT[n.tier] || "Médio");
        const c = st === "done" ? a.cost : st === "running" ? a.cost * 0.4 : st === "error" ? a.cost * 0.7 : 0, none = st === "pending" || st === "skipped" || st === "waiting";
        row("Custo", none ? "sem custo ainda" : fmt(c, st === "running"), !none);
      } else row("Agente", "Sem agente: nó de controle");
      drawer.appendChild(dl);
      drawer.appendChild(h("div", { class: "dgdrawer__out", text: !a ? (n.type === "approval" ? "Aguarda a sua decisão sobre o plano antes de seguir." : "Este nó decide ou reúne o fluxo; não gera saída própria.")
        : st === "done" ? a.out : st === "running" ? "Trabalhando agora. A saída chega em pedaços pelo evento delta." : st === "error" ? "Falhou: o agente parou aqui e a execução não seguiu." : st === "skipped" ? a.out : "Ainda não iniciou." }));
      drawer.appendChild(h("span", { class: "tag tag--mock", style: "align-self:flex-start", text: "mock: dados do agente simulados" }));
      const acts = h("div", { class: "dgdrawer__acts" });
      const btn = (t, cls, fn) => { const b = h("button", { type: "button", class: "dgbtn " + (cls || ""), text: t }); b.addEventListener("click", fn); acts.appendChild(b); };
      if (sim && st === "waiting" && n.type === "approval") { btn("Aprovar", "dgbtn--ink", () => sim.decide("approve")); btn("Revisar", "", () => sim.decide("revise")); btn("Rejeitar", "", () => sim.decide("reject")); }
      if (sim && st === "running") btn("Parar", "", () => sim.stop());
      if (acts.children.length) drawer.appendChild(acts);
    }

    if (kind === "graph") {
      const sumEl = h("div", { class: "dgsum dgsum--float", "aria-label": "Resumo da execução" });
      const main = h("strong", { "aria-live": "polite" }), sub = h("span"), bar = h("div", { class: "dgsum__bar", role: "img" });
      const bPlay = h("button", { type: "button", class: "dgbtn dgbtn--ink" }), bStep = h("button", { type: "button", class: "dgbtn", "aria-label": "Avançar um passo", title: "Avançar um passo" }), bReset = h("button", { type: "button", class: "dgbtn", "aria-label": "Reiniciar a simulação", title: "Reiniciar a simulação" });
      const hint = h("p", { class: "dgsum__hint", role: "status", hidden: true });
      const act = h("div", { class: "dgsum__act" });
      sumEl.append(h("div", { class: "dgsum__txt" }, main, sub), bar, act, hint); stage.appendChild(sumEl);
      /* o resumo manda no respiro de baixo: o desenho nunca fica por trás dele */
      const roS = new ResizeObserver(() => { const b = Math.ceil(sumEl.offsetHeight + 44); if (Math.abs(b - v.o.pad.b) > 2) { v.o.pad = Object.assign({}, v.o.pad, { b }); if (!v.touched) v.fit(false); } });
      roS.observe(sumEl); cleanups.push(() => roS.disconnect());

      let startRaw = clone(baseRaw), r = startRaw, step = 0, playing = false, timer = null, stopped = null, canSim = !hasStatus && SIM_IDS.every((id) => raw.nodes.some((n) => n.id === id)), paused = false;
      const nodeOf = (id) => r.nodes.find((n) => n.id === id);
      const setStatus = (id, s) => { const n = nodeOf(id); if (n && n.status !== s) n.status = s; };
      const waiting = () => r.nodes.find((n) => n.status === "waiting");
      function renderSummary() {
        const N = r.nodes.length, c = {}; r.nodes.forEach((n) => { c[n.status] = (c[n.status] || 0) + 1; });
        const done = c.done || 0; main.textContent = done + " de " + N + " concluídos";
        const parts = []; if (c.running) parts.push(c.running + " executando"); if (c.waiting) parts.push("esperando você"); if (c.skipped) parts.push(c.skipped + " pulado" + (c.skipped > 1 ? "s" : "")); if (c.error) parts.push(c.error + " com erro");
        sub.textContent = parts.length ? parts.join(" · ") : done === N ? "execução completa" : "nenhum nó em andamento";
        bar.textContent = ""; r.nodes.forEach((n) => { bar.appendChild(h("i", { class: "s-" + n.status, title: n.label + ": " + D.STATUS_PT[n.status] })); });
        bar.setAttribute("aria-label", "Progresso: " + done + " de " + N + " nós concluídos");
        const w = waiting();
        if (stopped) { hint.hidden = false; hint.innerHTML = D.iconSvg("alert"); hint.appendChild(document.createTextNode(stopped)); }
        else if (w) { hint.hidden = false; hint.innerHTML = D.iconSvg("user"); hint.appendChild(document.createTextNode("A execução está parada à espera da sua decisão em “" + w.label + "”. Clique no nó para decidir.")); }
        else hint.hidden = true;
        if (canSim) {
          bStep.disabled = !!w || !!stopped || step >= STEPS.length; bPlay.disabled = !!w || !!stopped || step >= STEPS.length;
          bPlay.innerHTML = D.iconSvg(playing ? "pause" : "play") + "<span>" + (playing ? "Pausar" : "Play") + "</span>"; bStep.innerHTML = D.iconSvg("step") + "<span>Passo</span>"; bReset.innerHTML = D.iconSvg("reset") + "<span>Reiniciar</span>";
          bPlay.setAttribute("aria-label", playing ? "Pausar simulação" : "Rodar simulação");
        }
        act.hidden = !canSim;
      }
      function refresh() {
        spec = D.normalize(r, "graph").spec; v.patchStatus(spec); panel.update(r); renderSummary(); renderDrawer();
        const a = r.nodes.find((n) => n.status === "running" || n.status === "waiting"); if (a) v.ensureVisible(a.id);
      }
      const halt = () => { playing = false; clearInterval(timer); timer = null; renderSummary(); };
      function advance(force) {
        if (stopped || step >= STEPS.length) return halt();
        if (force !== true && waiting()) return;
        STEPS[step].forEach(([id, s]) => setStatus(id, s)); step++;
        if (step >= STEPS.length) halt();
        refresh();
      }
      const go = () => { if (timer || paused) return; playing = true; timer = setInterval(() => advance(), 1100); renderSummary(); };
      sim = {
        decide(kindOf) {
          const w = waiting(); if (!w) return;
          if (kindOf === "approve") { advance(true); go(); }
          else if (kindOf === "reject") { setStatus(w.id, "error"); stopped = "Plano rejeitado (POST /api/decision reject, simulado). A execução parou."; halt(); refresh(); }
          else { setStatus(w.id, "pending"); setStatus("plan", "running"); step = 1; refresh(); }
        },
        stop() { const n = r.nodes.find((x) => x.status === "running"); if (!n) return; stopped = "Parado por você (POST /api/stop, simulado)."; setStatus(n.id, "error"); halt(); refresh(); },
        /* JSON editado na aba da IA: vira o novo ponto de partida */
        adopt(newRaw) { startRaw = clone(newRaw); canSim = !startRaw.nodes.some((n) => n.status && n.status !== "pending") && SIM_IDS.every((id) => startRaw.nodes.some((n) => n.id === id)); begin(false); },
        pause(p) { paused = p; if (p) { clearInterval(timer); timer = null; } else if (playing && !timer) { timer = setInterval(() => advance(), 1100); } }
      };
      /* começa no ponto em que o harness pede a sua decisão: dá para ver o nó esperando, abrir a gaveta e aprovar */
      function begin(animate) {
        halt(); stopped = null; step = 0; r = clone(startRaw);
        if (canSim) { STEPS[0].concat(STEPS[1]).forEach(([id, s]) => setStatus(id, s)); step = 2; }
        spec = D.normalize(r, "graph").spec; redraw(spec, animate); v.touched = false; v.fit(false); panel.update(r); renderSummary(); renderDrawer();
      }
      bPlay.addEventListener("click", () => (playing ? halt() : go())); bStep.addEventListener("click", () => { halt(); advance(); }); bReset.addEventListener("click", () => begin(true));
      act.append(bPlay, bStep, bReset);
      r = clone(startRaw);
      if (canSim) { STEPS[0].concat(STEPS[1]).forEach(([id, s]) => setStatus(id, s)); step = 2; }
      spec = D.normalize(r, "graph").spec; panel.update(r);
      cleanups.push(() => { clearInterval(timer); timer = null; });
      renderSummary();
    }

    redraw(spec, true);

    /* fora da tela ou janela oculta: pausa os pontos e a simulação */
    watchVisible(inst.el, (vis) => { v.setAutoPause(!vis); if (sim) sim.pause(!vis); }, cleanups)();
    inst._onPause = (p) => { if (sim) sim.pause(p); };
    cleanups.push(() => {
      ov.onClose = null; ov.afterClose = null; ov.root.hidden = true;
      if (AD && pid && emitted && !keepSel) AD.emit("board-selection", { projectId: pid, items: [], source });
    });
  }

  /* ───────── modal ───────── */
  const X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.7 5.3 12 10.6l5.3-5.3 1.4 1.4-5.3 5.3 5.3 5.3-1.4 1.4-5.3-5.3-5.3 5.3-1.4-1.4 5.3-5.3-5.3-5.3z"/></svg>';
  const DUR = 300;   /* = --dur-3 */
  let MID = 0;
  /* Abre e fecha com a mesma transição (opacity e transform, no compositor); dá para interromper nos dois sentidos:
     fechar no meio da abertura volta de onde estava, sem salto. O desenho monta depois do primeiro quadro, para a entrada não esperar o layout. */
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
    /* o foco entra no modal ANTES de esconder o resto (esconder um ancestral do foco é bloqueado pelo navegador).
       O fundo fica com aria-hidden em vez de inert: inert recalcula o estilo e refaz a árvore de acessibilidade de toda a página,
       um quadro de dezenas de ms em telas grandes (whiteboard); aria-hidden esconde do leitor de tela por quase nada.
       Quem impede o clique é o próprio modal (cobre a tela) e quem prende o Tab é onKey. */
    card.focus({ preventScroll: true });
    const hidden = [...document.body.children].filter((c) => c !== root && !c.hasAttribute("aria-hidden") && c.tagName !== "SCRIPT");
    hidden.forEach((c) => c.setAttribute("aria-hidden", "true"));
    const prevOverflow = document.documentElement.style.overflow; document.documentElement.style.overflow = "hidden";
    let inst = null, closed = false, guard = false, raf1 = 0, raf2 = 0, tEnd = 0;
    void root.offsetWidth; root.classList.add("is-in");
    raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => { if (closed) return; inst = mount(body, diagram, { interactive: true, onAsk: opts.onAsk || askAndClose, onSelect: opts.onSelect, projectId: opts.projectId }); }); });

    function askAndClose() { close(); setTimeout(() => { const c = [...document.querySelectorAll("textarea[data-input]")].find((n) => n.offsetParent !== null); if (c) c.focus({ preventScroll: true }); }, 0); }
    function finish() { clearTimeout(tEnd); if (inst) inst.destroy(); root.remove(); }
    function close() {
      if (closed) return; closed = true;
      cancelAnimationFrame(raf1); cancelAnimationFrame(raf2);
      document.removeEventListener("keydown", onKey, true); document.removeEventListener("keydown", onKeyAfter, false);
      /* o app volta a responder já no início da saída: foco devolvido e o fundo à vista; o modal que sai deixa de receber ponteiro */
      hidden.forEach((c) => c.removeAttribute("aria-hidden")); document.documentElement.style.overflow = prevOverflow;
      if (prev && prev.focus && document.contains(prev)) prev.focus({ preventScroll: true });
      else if (root.contains(document.activeElement)) document.activeElement.blur();
      root.style.pointerEvents = "none"; root.setAttribute("aria-hidden", "true"); root.classList.remove("is-in");
      if (inst && inst.viewer) inst.viewer.setAutoPause(true);
      if (opts.onClose) opts.onClose();
      if (reduce()) finish(); else tEnd = setTimeout(finish, DUR + 60);
    }
    /* Esc: antes fecha o que está aberto por dentro (cartão de nó, JSON) ou limpa a seleção; depois fecha o modal */
    function onKey(e) {
      if (e.key === "Escape") guard = (inst && inst.isOverlayOpen && inst.isOverlayOpen()) || !!(inst && inst.viewer && inst.viewer.sel && inst.viewer.sel.size);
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
    return { close, el: root, get instance() { return inst; }, get closed() { return closed; } };
  }

  /* Aquecimento: a primeira vez que cada espécie é pintada na sessão a GPU rasteriza as ~30 sombras de filtro (drop-shadow) do desenho
     pela primeira vez: um quadro de 130 a 250 ms, sem nenhum script (só estilo/layout/raster), que some na segunda montagem. Para a
     primeira prévia no chat não pagar isso, o kit monta as três espécies, uma por vez, num canto da tela com 2% de opacidade
     (aria-hidden, sem ponteiro) quando o app está ocioso, e por fim uma aba interativa de arquitetura em tamanho cheio. Medido: primeira
     prévia de arquitetura 133 ms -> 17 ms; primeira mensagem do chat com diagrama (prévia + aba) 83 ms -> 34 ms no pior quadro. */
  let warmDone; const warmup = new Promise((res) => { warmDone = res; });
  function warm() {
    if (document.hidden) { warmDone(false); return; }
    const host = document.createElement("div"); host.setAttribute("aria-hidden", "true"); host.setAttribute("data-dge-warm", "");
    host.style.cssText = "position:fixed;right:4px;bottom:4px;width:200px;height:120px;opacity:.02;pointer-events:none;z-index:2147483000;overflow:hidden";
    document.body.appendChild(host);
    const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
    (async () => {
      for (const k of ["architecture", "flow", "graph"]) {
        const box = document.createElement("div"); box.style.cssText = "width:100%;height:100%"; host.appendChild(box);
        const inst = mount(box, { id: "dge-warm-" + k, kind: k, title: "" }, { interactive: false, fit: true });
        for (let i = 0; i < 40 && !inst.viewer; i++) await frame();
        await frame(); await frame(); await new Promise((r) => setTimeout(r, 120));
        inst.destroy(); box.remove();
      }
      /* a aba interativa é grande (cerca de 950 x 800): a primeira pintura nesse tamanho é a mais cara (100 ms), então ela entra também */
      host.style.width = "951px"; host.style.height = "640px";
      const big = document.createElement("div"); big.style.cssText = "width:100%;height:100%"; host.appendChild(big);
      const live = mount(big, { id: "dge-warm-live", kind: "architecture", title: "" }, { interactive: true, fit: true });
      for (let i = 0; i < 40 && !live.viewer; i++) await frame();
      await frame(); await frame(); await new Promise((r) => setTimeout(r, 150));
      live.destroy(); big.remove();
    })().catch(() => { /* aquecimento é só otimização */ }).then(() => { host.remove(); warmDone(true); });
  }

  global.DiagramEmbed = { mount, modal, sample, kinds: KINDS, ready, warmup, version: 2 };

  /* carrega o kit (CSS e JS) quando o navegador estiver ocioso: a primeira prévia ou aba não paga o download e o parse do kit
     dentro da própria montagem. Falha de rede aqui é silenciosa; o mount tenta de novo. Depois do kit, o aquecimento acima. */
  const idle = global.requestIdleCallback ? (f, t) => global.requestIdleCallback(f, { timeout: t }) : (f) => setTimeout(f, 1500);
  idle(() => { ready().then(() => setTimeout(() => idle(warm, 4000), 800), () => warmDone(false)); }, 4000);
})(window);
