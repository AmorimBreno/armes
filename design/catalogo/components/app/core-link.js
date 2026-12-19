/* Armes · ligação do app com o núcleo.
   Carregado DEPOIS de app-data.js. O app depende do núcleo: o app de desktop diz onde ele está
   (window.armesDesktop.core = "http://127.0.0.1:<porta>"). Sem isso (navegador, núcleo que não subiu) não há dados de exemplo:
   a tela mostra só o aviso de ligação com "Tentar de novo" (o Rascunho continua abrindo, porque não depende do núcleo).
   O quadro (whiteboard) de cada projeto é carregado e gravado no núcleo (GET/PUT /api/projects/:id/board, AppData.core.boards).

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
  AD.live = true;
  AD.ready = false;
  AD.health = null;
  AD.versao = null;
  const base = DESK && typeof DESK.core === "string" && /^https?:\/\/[^/]+/.test(DESK.core) ? DESK.core.replace(/\/+$/, "") : null;
  /* "Reiniciar o núcleo" e "Fechar o Armes" (só no app de desktop): o processo principal reinicia o núcleo com o mesmo token e repassa a chave;
     se o endereço mudou, a janela recarrega sozinha. Devolve { ok, reload, reason? }. */
  const restartCore = DESK && typeof DESK.restartCore === "function" ? () => DESK.restartCore().catch((e) => ({ ok: false, reason: String(e && e.message) })) : null;
  const quitApp = DESK && typeof DESK.quit === "function" ? () => DESK.quit() : null;
  if (!base) {
    /* sem núcleo: nenhum projeto. No app de desktop o núcleo não subiu (fatal: oferece reiniciar); fora dele (navegador), só o aviso */
    const NO_CORE = DESK ? "O núcleo do Armes não subiu quando o app abriu." : "Esta janela não está ligada ao núcleo do Armes. Abra o Armes pelo atalho do aplicativo de desktop.";
    AD.conn = { state: "down", error: NO_CORE, fatal: !!restartCore };
    const done = () => Promise.resolve(null);
    AD.core = { base: null, boot() { AD.emit("conn", AD.conn); return done(); }, refresh: done, health: done, openProject: done, boards: null, global: null, restartCore, quitApp };
    AD.global = { loaded: false, busy: false, messages: [], projetos: [], custo: 0, error: NO_CORE };
    return;
  }
  const token = DESK && typeof DESK.coreToken === "string" && DESK.coreToken ? DESK.coreToken : null;
  AD.conn = { state: "loading", error: null };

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
    try { r = await fetch(base + path, { method, headers, body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined, cache: "no-store" }); }   // texto = JSON já pronto (quadro)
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
  const ICON_FIX = { db: "database", design: "layout", compass: "sparkle", cpu: "code" };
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
    p.plataformas = Array.isArray(raw.plataformas) ? raw.plataformas.slice() : (p.plataformas || []);
    p.designSystemCompartilhado = !!raw.designSystemCompartilhado;
    p.verificacao = raw.verificacao || p.verificacao || "equilibrada";
    p.autonomia = raw.autonomia || p.autonomia || { pausado: false };
    p.suposicoesNaoRevisadas = typeof raw.suposicoesNaoRevisadas === "number" ? raw.suposicoesNaoRevisadas : (p.suposicoesNaoRevisadas || 0);
    if (Array.isArray(raw.registrosDecisao)) p.registrosDecisao = raw.registrosDecisao;
    if (raw.ciclo) p.ciclo = raw.ciclo;
    if (Array.isArray(raw.contratos)) p.contratos = raw.contratos;
    p.integracaoOk = !!raw.integracaoOk;
    p.revisaoFinalOk = !!raw.revisaoFinalOk;
    if (raw.entregueEm) p.entregueEm = raw.entregueEm;
    else delete p.entregueEm;
    p.filaPerguntas = Array.isArray(raw.filaPerguntas) ? raw.filaPerguntas : [];
    if (raw.pastaExterna) p.pastaExterna = raw.pastaExterna;
    else delete p.pastaExterna;
    p.pastaConfiavel = raw.pastaConfiavel !== false;
    if (raw.reconhecidoEm) p.reconhecidoEm = raw.reconhecidoEm;
    p.createdTs = raw.createdAt; p.updatedTs = raw.updatedAt; p.createdAt = ago(raw.createdAt);
    p.archived = !!raw.archived || raw.status === "archived"; p.permissionMode = raw.permissionMode;
    p.decisions = Array.isArray(raw.decisions) ? raw.decisions : p.decisions || [];
    (raw.benches || []).forEach((b) => mergeBench(p, b, !isNew));
    p.benches.splice(0, p.benches.length, ...(raw.benches || []).map((b) => p.benches.find((x) => x.id === b.id)));
    if (Array.isArray(raw.steps)) p.steps = raw.steps;
    if (Array.isArray(raw.tree)) p.tree = raw.tree;
    p.treeTruncated = !!raw.treeTruncated;
    if (Array.isArray(raw.artefatos)) p.artefatos = raw.artefatos;   // artefatos HTML (resumos; artefato-embed.js)
    if (Array.isArray(raw.messages)) mergeMessages(p, raw.messages);
    setUsage(p, raw.ctx, raw.ctxParts, raw.cost);
    if (raw.modelos) p.modelos = raw.modelos;   // modelo de cada nível (light, medium, heavy)
    p._full = true;
    p._chat = p._chat || { thinking: null };
    if (isNew) AD.projects.push(p);
    return p;
  }
  /** resumo da lista (GET /api/projects) → só o que muda no cartão */
  function adoptSummary(s) {
    const p = AD.get(s.id); if (!p) return null;
    p.name = s.name; p.status = s.status || p.status; p.summary = s.summary || ""; p.archived = !!s.archived || s.status === "archived";
    if (Array.isArray(s.plataformas)) p.plataformas = s.plataformas.slice();
    if (typeof s.designSystemCompartilhado === "boolean") p.designSystemCompartilhado = s.designSystemCompartilhado;
    if (s.verificacao) p.verificacao = s.verificacao;
    if (s.pastaExterna) p.pastaExterna = s.pastaExterna;
    if (typeof s.pastaConfiavel === "boolean") p.pastaConfiavel = s.pastaConfiavel;
    p.createdTs = s.createdAt; p.createdAt = ago(s.createdAt);
    if (typeof s.ctx === "number" && !p._ctx) p.ctx = s.ctx;
    if (s.cost && typeof s.cost.total === "number") p.cost = Object.assign({ parts: [] }, p.cost, { total: s.cost.total });
    (s.benches || []).forEach((x) => { const b = p.benches.find((k) => k.id === x.id); if (b) { b.state = x.state || b.state; if (x.progress) b.progress = x.progress; } });
    return p;
  }
  const sortProjects = () => AD.projects.sort((a, b) => (b.updatedTs || b.createdTs || 0) - (a.updatedTs || a.createdTs || 0));

  /* ───────── estado da ligação ───────── */
  /* núcleo parado de vez (o processo principal avisou "down": caiu, foi reiniciado uma vez e caiu de novo). Enquanto isso, nenhum
     aviso diz "tentando de novo": a mensagem é a do estado real e a tela oferece "Reiniciar o núcleo" (AD.core.restartCore). */
  const DEAD_TXT = "O núcleo do Armes parou e não voltou sozinho.";
  let dead = !!(DESK && DESK.coreState === "down");
  function setConn(state, error) {
    const fatal = dead && state !== "ok";
    if (fatal) { state = "down"; error = DEAD_TXT; }
    if (AD.conn.state === state && AD.conn.error === (error || null) && !!AD.conn.fatal === fatal) return;
    AD.conn = { state, error: error || null, fatal };
    AD.emit("conn", AD.conn);
  }
  if (dead) AD.conn = { state: "down", error: DEAD_TXT, fatal: true };
  async function health() {
    try { AD.health = await call("GET", "/api/health"); }
    catch (e) { AD.health = null; }
    AD.emit("health", AD.health);
    return AD.health;
  }
  async function versao() {
    try { AD.versao = await call("GET", "/api/versao"); }
    catch (e) { AD.versao = null; }
    AD.emit("versao", AD.versao);
    return AD.versao;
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
        await Promise.all([loadAll(), health(), versao()]);
        AD.ready = true; setConn("ok");
        AD.emit("projects", null);
        core.saldo();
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
    es.onerror = () => { if (dead) { closeStream(); setConn("down"); return; } setConn("down", "A conexão com o núcleo do Armes caiu. Reconectando…"); retry(); };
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
  /* atividade do projeto, na ordem do SSE (o histórico chega ao abrir): ferramentas e agentes das bancadas, com o horário do núcleo.
     O chat agrupa entre as mensagens pelo horário (global-chat.js): linhas de ação, cartão dos agentes e arquivos do turno. */
  const ACT_MAX = 4000;
  function actPush(p, ev) {
    const c = chatOf(p), l = c.ev || (c.ev = []);
    l.push(ev); if (l.length > ACT_MAX) l.splice(0, l.length - ACT_MAX);
    AD.emit("act", { projectId: p.id });
  }
  /* retrato da bancada só quando os agentes ou o estado mudam (o progresso sozinho não interessa ao chat) */
  function actBench(p, b, ts) {
    const c = chatOf(p), last = c._bsig || (c._bsig = {});
    const agents = (b.agents || []).map((a) => ({ id: a.id, color: a.color, role: a.role, state: a.state, task: a.task }));
    const steps = (b.steps || []).map((s) => ({ t: s.t, done: !!s.done }));   // o checklist do turno
    const sig = b.state + "|" + JSON.stringify(agents) + "|" + JSON.stringify(steps);
    if (last[b.id] === sig) return; last[b.id] = sig;
    if (!agents.length && !(c.ev || []).some((x) => x.kind === "bench" && x.bench.id === b.id)) return;
    actPush(p, { kind: "bench", ts, bench: { id: b.id, name: b.name, icon: b.icon, state: b.state, fase: b.fase && b.fase.nome, agents, steps } });
  }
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
        if (o.ask && o.ask.picked && (o.ask.bench || o.bench)) AD.emit("decision", { projectId: pid, benchId: o.ask.bench || o.bench });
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
        actBench(p, b, e.ts || Date.now());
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
        core.saldo();   // gastou: o saldo muda (no máximo uma consulta por minuto)
        return;
      case "tool":
        if (e.status === "ok" || e.path) refreshTree(pid);
        if (e.status !== "running") actPush(p, { kind: "tool", ts: e.ts || Date.now(), bench: e.bench || null, agent: e.agent || null, name: e.name, status: e.status, path: e.path, cmd: e.cmd, out: e.out, ms: e.ms });
        return;
      case "narration":   // a frase do agente antes das ferramentas: o chat a põe entre as linhas de ação
        if (e.text) actPush(p, { kind: "say", ts: e.ts || Date.now(), bench: e.bench || null, agent: e.agent || null, text: String(e.text) });
        return;
      case "artefato": {
        /* artefato HTML apresentado ou com versão nova: atualiza a lista do projeto e avisa ('artefato': aba, peça do quadro, modal aberto) */
        const a = e.artefato; if (!a || !a.id) return;
        const old = (p.artefatos || []).find((x) => x.id === a.id);
        if (old && (+old.versao || 0) >= (+a.versao || 0)) return;   // histórico do SSE ao abrir: o GET do projeto já trouxe esta versão
        p.artefatos = (p.artefatos || []).filter((x) => x.id !== a.id); p.artefatos.unshift(a);
        AD.emit("artefato", { projectId: pid, benchId: e.benchId || a.benchId || null, artefato: a });
        return;
      }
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

  /* ───────── quadro do projeto (GET/PUT /api/projects/:id/board) ─────────
     Abrir o whiteboard: load(pid) traz o quadro do núcleo para p.board antes de o BoardApp montar. O BoardApp grava em p.board a cada ~350 ms de
     mudança e avisa 'board-saved'; aqui o PUT sai depois de uma pausa curta (0,7 s sem mudar, no máximo 4 s seguidos mexendo) e na hora ao sair do
     quadro (flush), ao esconder a janela e ao fechar (pagehide, com keepalive quando cabe). Se o quadro salvo não abriu, nada é gravado por cima.
     Imagens da pasta do projeto: no núcleo ficam como `armes-asset:<id>/<caminho>`; na tela viram a rota /asset (com ?token=, porque <img> não manda
     cabeçalho) e voltam ao formato estável ao gravar. */
  const B_DELAY = 700, B_MAXWAIT = 4000, B_RETRY = 5000;
  const bst = {};                                   // pid → { loaded, failed, board, sent, t, tMax, running, hold }
  const ASSET_RE = /^armes-asset:([^/]+)\/(.+)$/;
  const toUrl = (src) => { const m = typeof src === "string" && src.match(ASSET_RE); return m ? base + pathOf(m[1], "/asset?path=" + encodeURIComponent(m[2]) + (token ? "&token=" + encodeURIComponent(token) : "")) : src; };
  const fromUrl = (src) => {
    if (typeof src !== "string" || src.slice(0, base.length + 14) !== base + "/api/projects/") return src;
    try { const u = new URL(src), m = u.pathname.match(/^\/api\/projects\/([^/]+)\/asset$/), p = u.searchParams.get("path"); return m && p ? "armes-asset:" + decodeURIComponent(m[1]) + "/" + p : src; } catch (e) { return src; }
  };
  const eachItem = (b, fn) => { (b.items || []).forEach(fn); (b.folders || []).forEach((f) => (f.items || []).forEach(fn)); };
  const boardJson = (b) => JSON.stringify({ board: b }, (k, v) => (k === "src" ? fromUrl(v) : v));
  const bState = (pid) => bst[pid] || (bst[pid] = { loaded: false, failed: false, board: null, sent: null, t: 0, tMax: 0, running: null, hold: false });
  const bStatus = (pid, state, error) => AD.emit("board-status", { projectId: pid, state, error: error || null });
  async function loadBoard(pid) {
    const s = bState(pid), p = AD.get(pid);
    try {
      const r = await call("GET", pathOf(pid, "/board"));
      const b = r && r.board && r.board.v === 1 ? r.board : null;
      if (b) eachItem(b, (q) => { if (q && q.spec && typeof q.spec.src === "string") q.spec.src = toUrl(q.spec.src); });
      if (p) p.board = b;
      s.loaded = true; s.failed = false; s.hold = false; s.board = b; s.sent = b ? boardJson(b) : null;
      return { ok: true };
    } catch (e) {
      s.loaded = false; s.failed = true;
      if (e.offline) setConn("down", e.message);
      return { ok: false, error: e.message };
    }
  }
  function bCancel(s) { clearTimeout(s.t); clearTimeout(s.tMax); s.t = s.tMax = 0; }
  function bSchedule(pid) {
    const s = bState(pid); clearTimeout(s.t); s.t = setTimeout(() => bRun(pid), B_DELAY);
    if (!s.tMax) s.tMax = setTimeout(() => bRun(pid), B_MAXWAIT);
  }
  function bRun(pid) {
    const s = bState(pid); bCancel(s);
    if (s.running) return s.running;
    if (!s.loaded || s.hold || !s.board) return Promise.resolve();
    const json = boardJson(s.board);
    if (json === s.sent) return Promise.resolve();
    s.running = call("PUT", pathOf(pid, "/board"), json).then(() => { s.sent = json; bStatus(pid, "ok"); }, (e) => {
      if (e.status === 409 || e.status === 413 || e.status === 400) s.hold = true;   // arquivado, grande demais, forma recusada: só uma mudança da pessoa tenta de novo
      else if (!s.t) s.t = setTimeout(() => bRun(pid), B_RETRY);                     // sem núcleo agora: tenta de novo sozinho
      if (e.offline) setConn("down", e.message);
      bStatus(pid, "failed", e.status === 413 ? "O quadro passou de 5 MB e não foi salvo. Tire algumas imagens grandes." : e.message);
    }).then(() => { s.running = null; });
    return s.running;
  }
  async function flushBoard(pid) {
    const ids = pid ? [pid] : Object.keys(bst);
    for (const id of ids) { const s = bst[id]; if (!s) continue; bCancel(s); if (s.running) await s.running; await bRun(id); }
  }
  /** fechar a janela: não há "depois"; manda o que falta sem esperar (keepalive só aceita corpos pequenos) */
  function flushBoardsSync() {
    Object.keys(bst).forEach((pid) => {
      const s = bst[pid]; bCancel(s);
      if (!s.loaded || s.hold || !s.board) return;
      const json = boardJson(s.board); if (json === s.sent) return;
      const headers = { "content-type": "application/json" }; if (token) headers["x-armes-token"] = token;
      try { fetch(base + pathOf(pid, "/board"), { method: "PUT", headers, body: json, keepalive: json.length < 60000 }).catch(() => {}); s.sent = json; } catch (e) { /* segue */ }
    });
  }
  AD.on("board-saved", (e) => {
    if (!e || e.draft || !e.projectId || e.projectId === AD.draft.id || !e.board) return;
    const s = bState(e.projectId); if (!s.loaded) return;   // o quadro salvo não abriu: não grava por cima
    s.board = e.board; s.hold = false; bSchedule(e.projectId);
  });
  g.addEventListener("pagehide", flushBoardsSync);
  g.addEventListener("beforeunload", flushBoardsSync);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushBoard(); });
  const boards = { load: loadBoard, flush: flushBoard, loaded: (pid) => !!(bst[pid] && bst[pid].loaded), failed: (pid) => !!(bst[pid] && bst[pid].failed), toUrl, fromUrl };

  /* ───────── ações ───────── */
  const core = {
    base, call, boot, refresh, health, openProject, refreshTree, CoreError, boards, restartCore, quitApp,
    /** mensagem do chat: aparece na hora (local) e vira a do núcleo quando o SSE devolver */
    async send(pid, text, tier, anexos) {
      const p = AD.get(pid); if (!p) throw new CoreError(404, "Projeto não encontrado.");
      const m = { from: "me", t: text, local: true, ts: Date.now() };
      if (anexos && anexos.length) m.anexos = anexos;   // imagens coladas (já em referencias/): o chefe as vê junto do texto
      if (tier) m.tier = tier;   // nível do modelo com que o chefe responde (seletor da caixa de texto)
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
        const r = await call("POST", pathOf(pid, "/messages"), Object.assign({ text: m.t }, m.tier ? { tier: m.tier } : {}, m.anexos ? { anexos: m.anexos } : {}));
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
    async decide(pid, m, answer, extra) {
      const p = AD.get(pid); const a = m && m.ask; if (!p || !a) return null;
      const before = a.picked, beforeTxt = a.texto;
      const texto = extra && extra.texto ? String(extra.texto) : "", anexos = extra && Array.isArray(extra.anexos) ? extra.anexos : [];
      a.picked = (Array.isArray(answer) ? answer.join("; ") : answer) || "Outra resposta";   // descoberta em fases: várias opções, texto livre e imagens
      if (texto) a.texto = texto;
      AD.emit("messages", { projectId: pid, kind: "update", msg: m });
      try {
        const bench = a.bench || m.bench;
        const body = m.id ? Object.assign({ messageId: m.id, answer }, bench ? { bench } : {}) : bench ? { bench, answer, q: a.q } : { answer };
        if (texto) body.texto = texto;
        if (anexos.length) body.anexos = anexos;
        const r = await call("POST", pathOf(pid, "/decision"), body);
        if (a.kind === "menu" || (a.kind === "approval" && answer === "Aprovar") || (a.kind === "permission" && answer === "Permitir" && !bench)) think(p, "Pensando");
        AD.emit("decision", { projectId: pid, benchId: bench });
        if (a.kind === "proposal" && r && r.editar) { a.picked = null; AD.emit("messages", { projectId: pid, kind: "update", msg: m }); AD.emit("open-proposal", { projectId: pid, benchId: r.bench, proposalId: r.editar }); }   // Editar: o cartão fica aberto e a aba Configurar abre
        return r;
      } catch (e) {
        /* 409: o núcleo já fechou essa pergunta (respondida em outro lugar, ou encerrada quando o app fechou). O cartão fecha
           aqui também e a conversa é relida, em vez de ficar com botões que não fazem nada */
        const fechada = e.status === 409 && /respondida|não está mais aberta|encerrada/i.test(e.message || "");
        if (fechada) { a.picked = before || "—"; a.pending = false; } else { a.picked = before; a.texto = beforeTxt; }
        AD.emit("messages", { projectId: pid, kind: "update", msg: m });
        if (fechada) { core.openProject(pid).catch(() => {}); return { ok: true, fechada: true }; }
        if (e.offline) setConn("down", e.message);
        throw e;
      }
    },
    /** imagem anexada a um cartão da descoberta: grava em referencias/ e devolve { caminho } para ir em anexos */
    anexarReferencia(pid, nome, dados) { return call("POST", pathOf(pid, "/asset"), { nome, dados }); },
    async startBench(pid, bid, task) {
      const r = await call("POST", pathOf(pid, "/benches/" + encodeURIComponent(bid) + "/start"), task ? { task } : {});
      const p = AD.get(pid);
      if (p && r && r.bench) { mergeBench(p, r.bench, true); AD.emit("bench", { projectId: pid, benchId: bid }); AD.emit("projects", p); }
      return r;
    },
    /** biblioteca de bancadas (GET /api/bancadas) */
    library() { return call("GET", "/api/bancadas"); },
    /** anexa uma bancada da biblioteca ao projeto (POST /api/projects/:id/benches { id }); o núcleo confere o tipo */
    async addBench(pid, id) {
      const r = await call("POST", pathOf(pid, "/benches"), { id });
      if (r && r.project) { const p = adopt(r.project); AD.emit("bench", { projectId: pid, benchId: id }); AD.emit("projects", p); }
      return r;
    },
    /** tira uma bancada do projeto (DELETE /api/projects/:id/benches/:bid); o núcleo recusa se ela estiver rodando */
    async removeBench(pid, bid) {
      const r = await call("DELETE", pathOf(pid, "/benches/" + encodeURIComponent(bid)));
      if (r && r.project) { const p = adopt(r.project); AD.emit("bench", { projectId: pid }); AD.emit("projects", p); }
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
    /** excluir de vez (pasta e histórico): o núcleo exige o nome exato do projeto em `confirmar` */
    async excluir(pid, nome) {
      const r = await call("POST", pathOf(pid, "/excluir"), { confirmar: nome });
      const i = AD.projects.findIndex((p) => p.id === pid); if (i >= 0) AD.projects.splice(i, 1);
      AD.emit("projects", null); return r;
    },
    file(pid, path) { return call("GET", pathOf(pid, "/file?path=" + encodeURIComponent(path))); },
    versao,
    async setPlataformas(pid, payload) {
      const v = await call("PATCH", pathOf(pid, "/plataformas"), payload);
      const p = adopt(v); AD.emit("bench", { projectId: pid }); AD.emit("projects", p); return p;
    },
    async setVerificacao(pid, nivel, bench) {
      const r = await call("PATCH", pathOf(pid, "/verificacao"), bench ? { nivel, bench } : { nivel });
      const p = AD.get(pid);
      if (p) {
        if (bench) { const b = p.benches.find((x) => x.id === bench); if (b) b.verificacao = r.nivel; }
        else p.verificacao = r.nivel;
        AD.emit("bench", { projectId: pid, benchId: bench }); AD.emit("projects", p);
      }
      return r;
    },
    async reativarBancada(pid, bid) {
      const r = await call("POST", pathOf(pid, "/benches/" + encodeURIComponent(bid) + "/reativar"), {});
      const p = AD.get(pid);
      if (p && r && r.bench) { mergeBench(p, r.bench, false); AD.emit("bench", { projectId: pid, benchId: bid }); AD.emit("projects", p); }
      return r;
    },
    async pausarAutonomia(pid, pausado) {
      const r = await call("POST", pathOf(pid, "/autonomia"), { pausado: !!pausado });
      const p = AD.get(pid);
      if (p) { p.autonomia = Object.assign({}, p.autonomia, { pausado: !!r.pausado }); AD.emit("projects", p); AD.emit("bench", { projectId: pid }); }
      return r;
    },
    custos(pid) { return call("GET", pathOf(pid, "/custos")); },
    retrabalho(pid) { return call("GET", pathOf(pid, "/retrabalho")); },
    async decisoes(pid, q) {
      const sp = new URLSearchParams();
      if (q && q.status) sp.set("status", q.status);
      if (q && q.tipo) sp.set("tipo", q.tipo);
      if (q && q.bancada) sp.set("bancada", q.bancada);
      if (q && q.naoRevisadas) sp.set("naoRevisadas", "1");
      const qs = sp.toString();
      const r = await call("GET", pathOf(pid, "/decisoes" + (qs ? "?" + qs : "")));
      const p = AD.get(pid);
      if (p && !qs && r && Array.isArray(r.decisoes)) {
        p.registrosDecisao = r.decisoes;
        p.suposicoesNaoRevisadas = r.decisoes.filter((d) => d.tipo === "suposicao" && d.status === "ativa" && !d.revisada).length;
      }
      return r;
    },
    async registrarDecisao(pid, body) {
      const reg = await call("POST", pathOf(pid, "/decisoes"), body);
      const p = AD.get(pid);
      if (p) {
        p.registrosDecisao = (p.registrosDecisao || []).concat([reg]);
        AD.emit("decision", { projectId: pid }); AD.emit("projects", p);
      }
      return reg;
    },
    async atualizarDecisao(pid, did, patch) {
      const reg = await call("PATCH", pathOf(pid, "/decisoes/" + encodeURIComponent(did)), patch);
      const p = AD.get(pid);
      if (p && Array.isArray(p.registrosDecisao)) {
        const i = p.registrosDecisao.findIndex((x) => x.id === did);
        if (i >= 0) p.registrosDecisao[i] = reg;
        p.suposicoesNaoRevisadas = p.registrosDecisao.filter((d) => d.tipo === "suposicao" && d.status === "ativa" && !d.revisada).length;
        AD.emit("decision", { projectId: pid }); AD.emit("projects", p);
      }
      return reg;
    },
    handoffs(pid) { return call("GET", pathOf(pid, "/handoffs")); },
    async ciclo(pid) {
      const r = await call("GET", pathOf(pid, "/ciclo"));
      const p = AD.get(pid);
      if (p && r && r.ciclo) { p.ciclo = r.ciclo; AD.emit("projects", p); }
      return r;
    },
    contratos(pid) { return call("GET", pathOf(pid, "/contratos")); },
    async integracao(pid, opts) {
      const r = await call("POST", pathOf(pid, "/integracao"), opts || {});
      await openProject(pid);
      return r;
    },
    async revisaoFinal(pid, opts) {
      const r = await call("POST", pathOf(pid, "/revisao-final"), opts || {});
      await openProject(pid);
      return r;
    },
    async entrega(pid, opts) {
      const r = await call("POST", pathOf(pid, "/entrega"), opts || { abrirCartao: true });
      await openProject(pid);
      return r;
    },
    async openFolder(payload) {
      const r = await call("POST", "/api/projects/open-folder", payload || {});
      const p = r && r.project ? adopt(r.project) : null;
      if (p) {
        const idx = AD.projects.indexOf(p);
        if (idx >= 0) AD.projects.splice(idx, 1);
        AD.projects.unshift(p);
        AD.emit("projects", p);
      }
      return Object.assign({}, r, p ? { project: p } : {});
    },
    async confiarPasta(pid) {
      const r = await call("POST", pathOf(pid, "/confiar"), {});
      if (r && r.project) {
        const p = adopt(r.project);
        AD.emit("projects", p);
        AD.emit("messages", { projectId: pid, kind: "sync" });
      }
      return r;
    },
    reconhecimento(pid) { return call("GET", pathOf(pid, "/reconhecimento")); },
    observacoes(pid) { return call("GET", pathOf(pid, "/observacoes")); },
    mapa(pid, q) {
      const sp = new URLSearchParams();
      if (q && q.acao) sp.set("acao", q.acao);
      if (q && q.alvo) sp.set("alvo", q.alvo);
      if (q && q.arquivo) sp.set("arquivo", q.arquivo);
      if (q && q.profundidade) sp.set("profundidade", String(q.profundidade));
      const qs = sp.toString();
      return call("GET", pathOf(pid, "/mapa" + (qs ? "?" + qs : "")));
    },
    licoes() { return call("GET", "/api/tecnicas/licoes"); },
    sincronizarLicoes() { return call("POST", "/api/tecnicas/licoes/sincronizar", {}); },
    decidirLicao(id, decisao, motivo) { return call("POST", "/api/tecnicas/licoes/" + encodeURIComponent(id) + "/decidir", { decisao, ...(motivo ? { motivo } : {}) }); },
    stocktake() { return call("GET", "/api/tecnicas/stocktake"); },
    git: {
      status(pid) { return call("GET", pathOf(pid, "/git/status")); },
      diff(pid, path, staged) {
        const sp = new URLSearchParams();
        if (path) sp.set("path", path);
        if (staged) sp.set("staged", "1");
        const qs = sp.toString();
        return call("GET", pathOf(pid, "/git/diff" + (qs ? "?" + qs : "")));
      },
      init(pid, initialBranch) { return call("POST", pathOf(pid, "/git/init"), initialBranch ? { initialBranch } : {}); },
      branch(pid, name, create) { return call("POST", pathOf(pid, "/git/branch"), { name, create: !!create }); },
      commit(pid, payload) { return call("POST", pathOf(pid, "/git/commit"), payload || {}); },
      pull(pid) { return call("POST", pathOf(pid, "/git/pull"), {}); },
      push(pid, setUpstream) { return call("POST", pathOf(pid, "/git/push"), { setUpstream: !!setUpstream }); },
    },
    busy(pid) { const p = AD.get(pid); if (!p) return false; return !!(chatOf(p).thinking || p.messages.some((m) => m.streaming) || benchBusy(p)); },
    /* quanto ainda dá para gastar no OpenRouter (GET /api/saldo): no máximo uma consulta por minuto, salvo `fresco` */
    saldo(fresco) {
      if (saldoP) return saldoP;
      if (!fresco && Date.now() - saldoEm < 60000) return Promise.resolve(AD.saldo);
      saldoP = call("GET", "/api/saldo" + (fresco ? "?fresco=1" : ""))
        .then((r) => { AD.saldo = r && r.ok ? r.saldo : null; AD.saldoMotivo = r && !r.ok ? r.motivo || null : null; return AD.saldo; })
        .catch(() => AD.saldo)
        .finally(() => { saldoEm = Date.now(); saldoP = null; AD.emit("saldo", AD.saldo); });
      return saldoP;
    },
  };
  AD.saldo = null;
  let saldoEm = 0, saldoP = null;
  AD.core = core;

  /* ───────── chat global (fora dos projetos: GET/POST /api/global/*, SSE /api/global/events) ─────────
     AD.global guarda a conversa (sobrevive à troca de tela: o painel lê daqui). O SSE só abre quando o painel abre pela
     primeira vez e continua aberto (retoma com ?after= o último seq visto). Evento do barramento: 'global' ({ kind, msg? }). */
  const glob = AD.global = { loaded: false, busy: false, messages: [], projetos: [], pendencias: [], custo: 0, error: null };
  let ges = null, gSeq = 0, gTries = 0, gRetry = 0;
  const gEmit = (kind, msg) => AD.emit("global", { kind, msg });
  function gUpsert(m) {
    if (!m || !m.id) return null;
    let o = glob.messages.find((x) => x.id === m.id);
    if (!o && m.from === "me") o = glob.messages.find((x) => x.local && x.t === m.t);
    if (o) { Object.keys(o).forEach((k) => { if (!(k in m)) delete o[k]; }); Object.assign(o, m); }
    else { o = m; glob.messages.push(o); }
    return o;
  }
  function gOpen() {
    if (ges) return;
    const q = new URLSearchParams(); if (gSeq) q.set("after", String(gSeq)); if (token) q.set("token", token);
    try { ges = new EventSource(base + "/api/global/events?" + q.toString()); } catch (e) { return gLater(); }
    ges.onopen = () => { gTries = 0; };
    ges.onmessage = (ev) => {
      let e; try { e = JSON.parse(ev.data); } catch (x) { return; }
      if (e.seq) { if (e.seq <= gSeq) return; gSeq = e.seq; }
      if (e.type === "message") { const o = gUpsert(e.message); if (o) gEmit("message", o); }
      else if (e.type === "state") { glob.busy = !!e.busy; gEmit("state"); if (!e.busy) gLoad(); }   // terminou: relê o cartão dos projetos
      else if (e.type === "usage") { glob.custo = +e.custo || 0; gEmit("state"); }
    };
    ges.onerror = () => { gLater(); };
  }
  function gLater() {
    if (ges) { ges.onmessage = ges.onerror = ges.onopen = null; ges.close(); ges = null; }
    clearTimeout(gRetry); if (dead) return;   // núcleo parado de vez: volta a abrir quando ele reiniciar
    gRetry = setTimeout(gOpen, [1000, 2000, 4000, 8000, 15000][Math.min(gTries++, 4)]);
  }
  async function gLoad() {
    try {
      const v = await call("GET", "/api/global");
      glob.projetos = Array.isArray(v.projetos) ? v.projetos : [];
      glob.pendencias = Array.isArray(v.pendencias) ? v.pendencias : [];
      glob.busy = !!v.busy; glob.custo = +v.custo || 0;
      const local = glob.messages.filter((m) => m.local);
      glob.messages.length = 0; (v.messages || []).forEach((m) => glob.messages.push(m)); local.forEach((m) => { if (!glob.messages.some((x) => x.from === "me" && x.t === m.t)) glob.messages.push(m); });
      glob.loaded = true; glob.error = null;   // o SSE que abrir depois repassa o histórico: upsert por id, nada duplica
    } catch (e) { glob.error = e.message; if (e.offline) setConn("down", e.message); }
    gEmit("sync");
    return glob;
  }
  core.global = {
    /** primeira abertura do painel: carrega a conversa e liga o SSE */
    async open() { const r = await gLoad(); gOpen(); return r; },
    refresh: gLoad,
    async pendencias() {
      const r = await call("GET", "/api/global/pendencias");
      glob.pendencias = Array.isArray(r && r.pendencias) ? r.pendencias : [];
      gEmit("sync");
      return glob.pendencias;
    },
    async send(text) {
      const m = { from: "me", t: text, local: true, ts: Date.now() };
      glob.messages.push(m); glob.busy = true; gEmit("message", m);
      try { return await call("POST", "/api/global/messages", { text }); }
      catch (e) { m.failed = true; m.error = e.message; glob.busy = false; gEmit("message", m); throw e; }
    },
    async decide(m, answer) {
      const a = m && m.ask; if (!a) return null;
      const before = a.picked; a.picked = answer; gEmit("message", m);
      try { return await call("POST", "/api/global/decision", { messageId: m.id, answer }); }
      catch (e) { a.picked = before; gEmit("message", m); throw e; }
    },
    stop() { return call("POST", "/api/global/stop", {}); },
  };

  /* criar projeto (Novo projeto): devolve uma Promise com o projeto do núcleo */
  AD.create = async function ({ name, kind, plataformas, designSystemCompartilhado, verificacao, incluirProduto, summary, benches }) {
    const body = { name, summary: summary || "" };
    if (kind) body.kind = kind;
    if (Array.isArray(plataformas)) body.plataformas = plataformas;
    if (typeof designSystemCompartilhado === "boolean") body.designSystemCompartilhado = designSystemCompartilhado;
    if (verificacao) body.verificacao = verificacao;
    if (typeof incluirProduto === "boolean") body.incluirProduto = incluirProduto;
    if (Array.isArray(benches)) body.benches = benches;
    const raw = await call("POST", "/api/projects", body);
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
  /* estado real do núcleo (processo principal): "down" = parou de vez (o reinício automático já foi gasto); "restarted" = voltou */
  if (DESK && typeof DESK.onCoreStatus === "function") DESK.onCoreStatus((s) => {
    if (!s) return;
    if (s.state === "down") { dead = true; closeStream(); clearTimeout(gRetry); if (ges) { ges.onmessage = ges.onerror = ges.onopen = null; ges.close(); ges = null; } setConn("down"); }
    else if (s.state === "restarted" || s.state === "up") {
      const was = dead; dead = false; tries = 0; gTries = 0;
      if (!AD.ready) { boot(); return; }
      setConn("ok"); refresh(); health();
      if (esPid && (was || !es)) openStream();
      if (was && glob.loaded) { gLoad(); gOpen(); }
    }
  });
  boot();
})(window);
