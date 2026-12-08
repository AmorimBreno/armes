/* Armes · ligação do app com o núcleo (modo real).
   Carregado DEPOIS de app-data.js e do seed. Só liga quando o app de desktop diz onde o núcleo está
   (window.armesDesktop.core = "http://127.0.0.1:<porta>"); sem isso (navegador, catálogo, testes antigos) nada muda e o
   AppData continua no modo de exemplo (mock), como sempre.

   Modo real: AppData.projects passa a vir de GET /api/projects (+ GET /api/projects/:id), o projeto aberto recebe os eventos
   do SSE (/api/projects/:id/events) e as ações (mensagem, decisão, iniciar bancada, parar, renomear, arquivar) vão para a API.
   Todos os pedidos levam o token do app (cabeçalho x-armes-token; no SSE, ?token=, porque EventSource não manda cabeçalho).
   Os objetos do AppData são atualizados NO LUGAR (as telas guardam referências a eles) e o barramento avisa:
     'projects' (lista ou nome/estado), 'usage' (id), 'bench' ({projectId, benchId}), 'messages' ({projectId, kind, msg}),
     'tree' ({projectId}), 'diagram' ({projectId, benchId, diagram}), 'notice' ({projectId}), 'conn' (estado), 'health'.
   API extra em AppData.core (ver o fim do arquivo). docs/API.md tem as rotas. */
(function (g) {
  "use strict";
  const AD = g.AppData, DESK = g.armesDesktop;
  if (!AD) return;
  AD.live = false;
  const base = DESK && typeof DESK.core === "string" && /^https?:\/\/[^/]+/.test(DESK.core) ? DESK.core.replace(/\/+$/, "") : null;
  if (!base) return;
  const token = DESK && typeof DESK.coreToken === "string" && DESK.coreToken ? DESK.coreToken : null;

  /* ───────── modo real: some o que é de exemplo ───────── */
  AD.live = true;
  AD.demo = false;
  AD.ready = false;
  AD.projects.length = 0;                     // projetos de exemplo e o "Armes" do seed só existem no modo mock
  AD.isCreatedId = () => false;
  AD.account = function () {};               // custo e contexto vêm do núcleo; nada é somado aqui
  AD.conn = { state: "loading", error: null };
  AD.health = null;

  /* ───────── pedidos ───────── */
  class CoreError extends Error {
    constructor(status, message, offline) { super(message); this.status = status; this.offline = !!offline; }
  }
  const OFFLINE_TXT = "Não consegui falar com o núcleo do Armes. Ele pode estar fechado ou reiniciando.";
  const cap = (t) => { t = String(t || "").trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? "" : ".") : ""; };
  function errText(status, msg) {
    if (status === 401 || (status === 403 && /token/i.test(msg || ""))) return "O núcleo recusou o acesso deste app. Feche e abra o Armes de novo.";
    if (status === 403 && /origem/i.test(msg || "")) return "O núcleo recusou a origem desta janela.";
    if (status >= 500) return "O núcleo do Armes teve um erro interno. Tente de novo.";
    return cap(msg) || "O núcleo recusou o pedido (código " + status + ").";
  }
  async function call(method, path, body) {
    const headers = {};
    if (token) headers["x-armes-token"] = token;
    if (body !== undefined) headers["content-type"] = "application/json";
    let r;
    try { r = await fetch(base + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, cache: "no-store" }); }
    catch (e) { throw new CoreError(0, OFFLINE_TXT, true); }
    let data = null;
    try { data = await r.json(); } catch (e) { data = null; }
    if (r.status >= 502 && r.status <= 504) throw new CoreError(r.status, OFFLINE_TXT, true);   // proxy ou porta sem o núcleo
    if (!r.ok) throw new CoreError(r.status, errText(r.status, data && data.error));
    return data;
  }
  const pathOf = (pid, rest) => "/api/projects/" + encodeURIComponent(pid) + (rest || "");

  /* ───────── formato do núcleo → AppData ───────── */
  function ago(ts) {
    if (typeof ts !== "number" || !isFinite(ts)) return typeof ts === "string" ? ts : "";
    const s = Math.max(0, (Date.now() - ts) / 1000), m = s / 60, h = m / 60, d = h / 24;
    if (m < 1) return "agora";
    if (m < 60) return "há " + Math.floor(m) + (Math.floor(m) === 1 ? " minuto" : " minutos");
    if (h < 24) return "há " + Math.floor(h) + (Math.floor(h) === 1 ? " hora" : " horas");
    if (d < 2) return "ontem";
    if (d < 14) return "há " + Math.floor(d) + " dias";
    if (d < 60) return "há " + Math.floor(d / 7) + " semanas";
    try { return new Date(ts).toLocaleDateString("pt-BR"); } catch (e) { return ""; }
  }
  const ICON_FIX = { db: "database", design: "layout" };
  function normBench(b) {
    b.agents = Array.isArray(b.agents) ? b.agents : [];
    b.decisions = Array.isArray(b.decisions) ? b.decisions : [];
    b.files = Array.isArray(b.files) ? b.files : [];
    b.diagrams = Array.isArray(b.diagrams) ? b.diagrams : [];
    b.steps = Array.isArray(b.steps) ? b.steps : [];
    if (!b.progress) b.progress = { done: b.steps.filter((s) => s.done).length, total: b.steps.length };
    b.short = b.short || b.name;
    b.icon = ICON_FIX[b.icon] || b.icon || "bench";
    if (!b.state) b.state = "idle";
    return b;
  }
  function normMsg(pid, m) {
    if (m.ask) {
      m.ask.menu = m.ask.kind === "menu";
      if (m.ask.picked === undefined) m.ask.picked = null;
      if (!Array.isArray(m.ask.opts)) m.ask.opts = [];
    }
    if (m.diagram && typeof m.diagram === "object") {
      if (!m.diagram.projectId) m.diagram.projectId = pid;
      if (!m.diagram.benchId && m.bench) m.diagram.benchId = m.bench;
    }
    return m;
  }
  /* troca o conteúdo de um objeto mantendo a identidade (as telas guardam a referência) */
  function replaceIn(o, n, keep) {
    Object.keys(o).forEach((k) => { if (!(k in n) && !(keep && keep(k))) delete o[k]; });
    return Object.assign(o, n);
  }
  const localKey = (k) => k.charAt(0) === "_" || k === "board" || k === "local" || k === "failed" || k === "error";

  function mergeBench(p, nb, emitDiagrams) {
    nb = normBench(nb);
    let b = p.benches.find((x) => x.id === nb.id);
    const oldDg = b ? b.diagrams : [];
    const fresh = [];
    nb.diagrams = nb.diagrams.map((d) => { const o = oldDg.find((x) => x.id === d.id); if (o) return Object.assign(o, d); fresh.push(d); return d; });
    oldDg.forEach((d) => { if (!nb.diagrams.some((x) => x.id === d.id)) nb.diagrams.push(d); });   // diagrama que chegou por evento próprio e o núcleo ainda não lista
    if (b) replaceIn(b, nb, localKey); else { b = nb; p.benches.push(b); }
    if (emitDiagrams) fresh.forEach((d) => AD.emit("diagram", { projectId: p.id, benchId: b.id, diagram: d }));
    return b;
  }
  function mergeMessages(p, list) {
    const byId = new Map(p.messages.filter((m) => m.id).map((m) => [m.id, m]));
    const out = list.map((m) => { m = normMsg(p.id, m); const o = byId.get(m.id); return o ? replaceIn(o, m, localKey) : m; });
    p.messages.filter((m) => m.local || m.streaming).forEach((m) => { if (!out.includes(m)) out.push(m); });   // envio ainda sem resposta do núcleo
    p.messages.length = 0; out.forEach((m) => p.messages.push(m));
  }
  function setUsage(p, ctx, parts, cost) {
    if (typeof ctx === "number") p.ctx = ctx;
    if (parts) p._ctx = [+parts.sistema || 0, +parts.conversa || 0, +parts.arquivos || 0, +parts.ferramentas || 0];
    else if (!p._ctx) { const c = p.ctx || 0; p._ctx = [c, 0, 0, 0]; }
    if (cost) p.cost = { total: +cost.total || 0, parts: Array.isArray(cost.parts) ? cost.parts : (p.cost && p.cost.parts) || [] };
  }
  /** projeto inteiro (GET /api/projects/:id) → objeto do AppData (o mesmo objeto, se já existe) */
  function adopt(raw) {
    let p = AD.get(raw.id);
    const isNew = !p;
    if (!p) { p = { id: raw.id, benches: [], messages: [], tree: [], steps: [] }; AD.trackSteps(p); }
    p.slug = raw.slug; p.name = raw.name; p.kind = raw.kind; p.status = raw.status || "draft"; p.summary = raw.summary || "";
    p.createdTs = raw.createdAt; p.updatedTs = raw.updatedAt; p.createdAt = ago(raw.createdAt);
    p.archived = !!raw.archived; p.permissionMode = raw.permissionMode;
    p.decisions = Array.isArray(raw.decisions) ? raw.decisions : p.decisions || [];
    (raw.benches || []).forEach((b) => mergeBench(p, b, !isNew));
    p.benches.splice(0, p.benches.length, ...(raw.benches || []).map((b) => p.benches.find((x) => x.id === b.id)));
    if (Array.isArray(raw.steps)) p.steps = raw.steps;
    if (Array.isArray(raw.tree)) p.tree = raw.tree;
    p.treeTruncated = !!raw.treeTruncated;
    if (Array.isArray(raw.messages)) mergeMessages(p, raw.messages);
    setUsage(p, raw.ctx, raw.ctxParts, raw.cost);
    p._full = true;
    p._chat = p._chat || { thinking: null };
    if (isNew) AD.projects.push(p);
    return p;
  }
  /** resumo da lista (GET /api/projects) → só o que muda no cartão */
  function adoptSummary(s) {
    const p = AD.get(s.id); if (!p) return null;
    p.name = s.name; p.status = s.status || p.status; p.summary = s.summary || ""; p.archived = !!s.archived;
    p.createdTs = s.createdAt; p.createdAt = ago(s.createdAt);
    if (typeof s.ctx === "number" && !p._ctx) p.ctx = s.ctx;
    if (s.cost && typeof s.cost.total === "number") p.cost = Object.assign({ parts: [] }, p.cost, { total: s.cost.total });
    (s.benches || []).forEach((x) => { const b = p.benches.find((k) => k.id === x.id); if (b) { b.state = x.state || b.state; if (x.progress) b.progress = x.progress; } });
    return p;
  }
  const sortProjects = () => AD.projects.sort((a, b) => (b.updatedTs || b.createdTs || 0) - (a.updatedTs || a.createdTs || 0));

  /* ───────── estado da ligação ───────── */
  function setConn(state, error) {
    if (AD.conn.state === state && AD.conn.error === (error || null)) return;
    AD.conn = { state, error: error || null };
    AD.emit("conn", AD.conn);
  }
  async function health() {
    try { AD.health = await call("GET", "/api/health"); }
    catch (e) { AD.health = null; }
    AD.emit("health", AD.health);
    return AD.health;
  }

  /* ───────── carga inicial e atualização da lista ───────── */
  let booting = null;
  async function loadAll() {
    const list = await call("GET", "/api/projects?archived=1");
    const ids = new Set((list || []).map((s) => s.id));
    for (let i = AD.projects.length - 1; i >= 0; i--) if (!ids.has(AD.projects[i].id)) AD.projects.splice(i, 1);
    const need = (list || []).filter((s) => !AD.get(s.id) || !AD.get(s.id)._full);
    (list || []).forEach(adoptSummary);
    const views = await Promise.all(need.map((s) => call("GET", pathOf(s.id)).catch(() => null)));
    views.forEach((v) => { if (v) adopt(v); });
    sortProjects();
  }
  function boot() {
    if (booting) return booting;
    setConn("loading");
    booting = (async () => {
      try {
        await Promise.all([loadAll(), health()]);
        AD.ready = true; setConn("ok");
        AD.emit("projects", null);
        if (AD.current) openProject(AD.current);
      } catch (e) {
        setConn("down", e.message || OFFLINE_TXT);
      } finally { booting = null; }
    })();
    return booting;
  }
  async function refresh() {
    if (!AD.ready) return boot();
    try { await loadAll(); setConn("ok"); AD.emit("projects", null); }
    catch (e) { if (e.offline) setConn("down", e.message); }
  }

  /* ───────── projeto aberto: SSE ───────── */
  let es = null, esPid = null, retryT = 0, tries = 0;
  const lastSeq = {};
  const treeT = {};
  function closeStream() { clearTimeout(retryT); retryT = 0; if (es) { es.onmessage = es.onerror = es.onopen = null; es.close(); } es = null; }
  function openStream() {
    closeStream();
    const pid = esPid; if (!pid) return;
    const q = new URLSearchParams();
    if (lastSeq[pid]) q.set("after", String(lastSeq[pid]));
    if (token) q.set("token", token);
    const qs = q.toString();
    try { es = new EventSource(base + pathOf(pid, "/events") + (qs ? "?" + qs : "")); }
    catch (e) { return retry(); }
    es.onopen = () => { tries = 0; if (AD.conn.state !== "ok") { setConn("ok"); refresh(); } };
    es.onmessage = (ev) => {
      let e; try { e = JSON.parse(ev.data); } catch (x) { return; }
      if (e.seq) { if (e.seq <= (lastSeq[pid] || 0)) return; lastSeq[pid] = e.seq; }
      try { handle(pid, e); } catch (x) { console.error("[armes] evento do núcleo", e && e.type, x); }
    };
    es.onerror = () => { setConn("down", "A conexão com o núcleo do Armes caiu. Tentando de novo sozinho."); retry(); };
  }
  function retry() {
    closeStream();
    const ms = [1000, 2000, 4000, 8000, 15000][Math.min(tries++, 4)];
    retryT = setTimeout(openStream, ms);
  }
  async function openProject(pid) {
    if (!pid || pid === AD.draft.id) return;
    if (esPid !== pid) { esPid = pid; openStream(); }
    try { const v = await call("GET", pathOf(pid)); const p = adopt(v); AD.emit("projects", p); AD.emit("bench", { projectId: pid }); AD.emit("usage", pid); AD.emit("tree", { projectId: pid }); AD.emit("messages", { projectId: pid, kind: "sync" }); }
    catch (e) { if (e.offline) setConn("down", e.message); }
  }
  function refreshTree(pid, wait) {
    clearTimeout(treeT[pid]);
    treeT[pid] = setTimeout(async () => {
      try { const r = await call("GET", pathOf(pid, "/tree")); const p = AD.get(pid); if (!p) return; p.tree = r.tree || []; p.treeTruncated = !!r.truncated; AD.emit("tree", { projectId: pid }); }
      catch (e) { /* a árvore volta na próxima mudança */ }
    }, wait == null ? 350 : wait);
  }

  /* ───────── eventos do SSE ───────── */
  const chatOf = (p) => p._chat || (p._chat = { thinking: null });
  function think(p, text) { const c = chatOf(p); if (c.thinking === text) return; c.thinking = text; AD.emit("messages", { projectId: p.id, kind: "state" }); }
  const benchBusy = (p) => p.benches.some((b) => b.state === "running");
  const NOTICE = {
    offline: ["warn", "Sem internet: o trabalho ficou pausado e continua sozinho quando a conexão voltar."],
    infra: ["warn", "O provedor de IA falhou. Estou tentando de novo."],
    account: ["err", "O OpenRouter recusou a chave ou acabou o saldo. Confira a chave em Configurações."],
    fatal_conta: ["err", "O OpenRouter recusou a chave ou acabou o saldo. Confira a chave em Configurações."],
    budget: ["err", "O limite de gasto foi atingido. Nada foi descartado."],
    error: ["err", "Algo deu errado no núcleo do Armes."],
  };
  function notice(p, e) {
    const t = String(e.type), cls = e.class || e.kind || e.reason || t;
    if (t === "online" || e.state === "online" || e.ok === true) { p._notice = null; AD.emit("notice", { projectId: p.id }); return; }
    const d = NOTICE[cls] || NOTICE[t] || ["warn", ""];
    const text = typeof e.message === "string" && e.message ? cap(e.message) : typeof e.text === "string" && e.text ? cap(e.text) : d[1] || "Aviso do núcleo do Armes.";
    p._notice = { level: e.level === "error" ? "err" : d[0], text, at: Date.now() };
    AD.emit("notice", { projectId: p.id });
  }
  function handle(pid, e) {
    const p = AD.get(pid); if (!p) return;
    switch (e.type) {
      case "message": {
        const m = normMsg(pid, e.message || {}); if (!m.id) return;
        let o = p.messages.find((x) => x.id === m.id), isNew = false;
        if (!o && m.from === "me") { o = p.messages.find((x) => x.local && !x.id && x.t === m.t); }
        const was = !!(o && o.streaming);
        if (o) replaceIn(o, m, (k) => k.charAt(0) === "_");
        else { o = m; p.messages.push(o); isNew = true; }
        delete o.streaming; delete o.local; delete o.failed; delete o.error;
        if (o.from === "ai" && !o.bench && (isNew || was)) think(p, null);
        if (o.diagram) addDiagram(p, o.diagram.benchId || o.bench, o.diagram, true);
        if (o.from === "ai" && p._notice && p._notice.level !== "err") p._notice = null;
        AD.emit("messages", { projectId: pid, kind: isNew ? "new" : "update", msg: o });
        if (o.ask && o.ask.picked && o.ask.bench) AD.emit("decision", { projectId: pid, benchId: o.ask.bench });
        return;
      }
      case "delta": {
        if (e.target === "message") {
          let o = p.messages.find((x) => x.id === e.id);
          if (e.start || !o) {
            if (!o) { o = { id: e.id, from: "ai", t: "", streaming: true }; if (e.bench) o.bench = e.bench; p.messages.push(o); }
            if (!e.bench) think(p, null);
            if (e.text) o.t += e.text;
            AD.emit("messages", { projectId: pid, kind: "new", msg: o });
            return;
          }
          if (!o.streaming) return;
          o.t += e.text || "";
          AD.emit("messages", { projectId: pid, kind: "tick", msg: o });
        } else if (e.target === "agent" && !e.bench && !p.messages.some((m) => m.streaming && !m.bench)) think(p, "Trabalhando no pedido");
        return;
      }
      case "bench": {
        const prev = p.benches.find((b) => b.id === (e.bench && e.bench.id));
        const files = prev ? prev.files.length : 0;
        const b = mergeBench(p, e.bench, true);
        if (b.files.length !== files || b.state === "done") refreshTree(pid);
        AD.emit("bench", { projectId: pid, benchId: b.id });
        AD.emit("projects", p);
        return;
      }
      case "project": {
        const s = e.info || {};
        adoptSummary(Object.assign({ id: pid }, s));
        if (s.status && s.status !== "running" && !benchBusy(p)) think(p, null);
        AD.emit("bench", { projectId: pid });
        AD.emit("projects", p);
        return;
      }
      case "usage":
        setUsage(p, e.ctx, e.ctxParts, e.cost);
        AD.emit("usage", pid);
        return;
      case "tool":
        if (e.status === "ok" || e.path) refreshTree(pid);
        return;
      case "diagram":
        addDiagram(p, e.benchId || e.bench, e.diagram, true);
        return;
      case "offline": case "online": case "infra": case "error": case "account": case "notice": case "status":
        notice(p, e);
        return;
      default:
        if (e.class === "infra" || e.class === "fatal_conta") notice(p, e);
    }
  }
  function addDiagram(p, benchId, d, emit) {
    if (!d || !d.id) return null;
    const b = p.benches.find((x) => x.id === benchId) || p.benches[0]; if (!b) return null;
    let dg = b.diagrams.find((x) => x.id === d.id);
    if (dg) { if (d.data && !dg.data) { Object.assign(dg, d); } return dg; }
    if (!d.title && !d.kind && !d.data) return null;       // referência a um diagrama que ainda não chegou
    dg = Object.assign({ kind: "architecture", title: "Diagrama" }, d, { ai: true });
    b.diagrams.push(dg);
    if (emit) AD.emit("diagram", { projectId: p.id, benchId: b.id, diagram: dg });
    return dg;
  }

  /* ───────── ações ───────── */
  const core = {
    base, call, boot, refresh, health, openProject, refreshTree, CoreError,
    /** mensagem do chat: aparece na hora (local) e vira a do núcleo quando o SSE devolver */
    async send(pid, text) {
      const p = AD.get(pid); if (!p) throw new CoreError(404, "Projeto não encontrado.");
      const m = { from: "me", t: text, local: true, ts: Date.now() };
      p.messages.push(m);
      AD.emit("messages", { projectId: pid, kind: "new", msg: m });
      return core.resend(pid, m);
    },
    async resend(pid, m) {
      const p = AD.get(pid); if (!p) return null;
      delete m.failed; delete m.error;
      think(p, "Pensando");
      AD.emit("messages", { projectId: pid, kind: "update", msg: m });
      try {
        const r = await call("POST", pathOf(pid, "/messages"), { text: m.t });
        if (r && r.queued) { m.queuedPos = r.position || 0; AD.emit("messages", { projectId: pid, kind: "update", msg: m }); }
        return r;
      } catch (e) {
        m.failed = true; m.error = e.message; think(p, null);
        AD.emit("messages", { projectId: pid, kind: "update", msg: m });
        if (e.offline) setConn("down", e.message);
        throw e;
      }
    },
    /** responde uma pergunta (menu, aprovação, permissão ou pergunta da bancada) */
    async decide(pid, m, answer) {
      const p = AD.get(pid); const a = m && m.ask; if (!p || !a) return null;
      const before = a.picked;
      a.picked = answer;
      AD.emit("messages", { projectId: pid, kind: "update", msg: m });
      try {
        const body = m.id ? { messageId: m.id, answer } : a.bench ? { bench: a.bench, answer, q: a.q } : { answer };
        const r = await call("POST", pathOf(pid, "/decision"), body);
        if (a.kind === "menu" || (a.kind === "approval" && answer === "Aprovar") || (a.kind === "permission" && answer === "Permitir" && !a.bench)) think(p, "Pensando");
        AD.emit("decision", { projectId: pid, benchId: a.bench });
        return r;
      } catch (e) {
        a.picked = before;
        AD.emit("messages", { projectId: pid, kind: "update", msg: m });
        if (e.offline) setConn("down", e.message);
        throw e;
      }
    },
    async startBench(pid, bid, task) {
      const r = await call("POST", pathOf(pid, "/benches/" + encodeURIComponent(bid) + "/start"), task ? { task } : {});
      const p = AD.get(pid);
      if (p && r && r.bench) { mergeBench(p, r.bench, true); AD.emit("bench", { projectId: pid, benchId: bid }); AD.emit("projects", p); }
      return r;
    },
    async stop(pid) {
      const r = await call("POST", pathOf(pid, "/stop"), {});
      const p = AD.get(pid); if (p) think(p, null);
      return r;
    },
    async update(pid, patch) {
      const v = await call("PATCH", pathOf(pid), patch);
      const p = adopt(v); AD.emit("projects", p); return p;
    },
    async archive(pid) {
      const r = await call("DELETE", pathOf(pid));
      const p = r && r.project ? adopt(r.project) : AD.get(pid); if (p) p.archived = true;
      AD.emit("projects", p); return p;
    },
    restore(pid) { return core.update(pid, { archived: false }); },
    file(pid, path) { return call("GET", pathOf(pid, "/file?path=" + encodeURIComponent(path))); },
    busy(pid) { const p = AD.get(pid); if (!p) return false; return !!(chatOf(p).thinking || p.messages.some((m) => m.streaming) || benchBusy(p)); },
  };
  AD.core = core;

  /* criar projeto (Novo projeto): devolve uma Promise com o projeto do núcleo */
  AD.create = async function ({ name, kind, summary }) {
    const raw = await call("POST", "/api/projects", { name, kind, summary: summary || "" });
    const p = adopt(raw);
    AD.projects.splice(AD.projects.indexOf(p), 1); AD.projects.unshift(p);
    AD.emit("projects", p);
    return p;
  };
  /* diagrama apresentado pela IA (o chat de exemplo chama isto; no modo real eles chegam pelo SSE) */
  AD.addDiagram = function (projectId, benchId, d) {
    const p = AD.get(projectId); if (!p) return null;
    return addDiagram(p, benchId, Object.assign({ id: AD.uid("d") }, d), true);
  };

  AD.on("current", (id) => { if (AD.ready) openProject(id); });
  /* voltar à janela: confere se o núcleo continua de pé e se a chave mudou */
  g.addEventListener("focus", () => { if (AD.ready) health(); });
  boot();
})(window);
