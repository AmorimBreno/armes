/* Armes · estado do app e barramento de eventos. Todos os módulos do app leem e escrevem aqui.
   Não há projetos de exemplo: a lista vem do núcleo (core-link.js, GET /api/projects). Sem o núcleo, o app mostra só o aviso de ligação.
   As páginas de estudo do catálogo que precisam de projetos para demonstrar um componente carregam exemplo-catalogo.js (o app não carrega). */
(function (g) {
  const listeners = {};
  const on = (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); return () => off(ev, fn); };
  const off = (ev, fn) => { listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn); };
  const emit = (ev, detail) => (listeners[ev] || []).slice().forEach((f) => { try { f(detail); } catch (e) { console.error(e); } });
  let seq = 100; const uid = (p) => (p || "id") + "-" + ++seq;

  const projects = [];

  /* ───────── etapas derivadas das bancadas ─────────
     A lista de etapas do projeto (Escopo, uma por bancada, Integração, Entrega) não é guardada à mão: o estado de cada etapa de
     bancada vem do estado da própria bancada (concluída = feita; andando ou esperando você = em andamento; não iniciada = a fazer).
     Assim a aba Resumo e a bancada nunca se contradizem, mesmo depois de responder uma pergunta pendente. */
  const BENCH_TO_STEP = { done: "done", running: "now", waiting: "now", idle: "todo", nao_se_aplica: "done" };
  function stepsOf(p, spec) {
    const bs = p.benches || [], started = bs.some((b) => b.state !== "idle" && b.state !== "nao_se_aplica"), allDone = bs.length > 0 && bs.every((b) => b.state === "done" || b.state === "nao_se_aplica");
    return spec.map((x, i) => {
      if (x.b) { const b = bs.find((k) => k.id === x.b); return { n: x.n, s: b ? BENCH_TO_STEP[b.state] || "todo" : x.s, b: x.b }; }
      if (x.s === "done") return { n: x.n, s: "done" };
      if (i === 0) return { n: x.n, s: started ? "done" : "now" };
      if (i === spec.length - 1) return { n: x.n, s: p.status === "done" ? "done" : "todo" };
      return { n: x.n, s: allDone ? "now" : "todo" };
    });
  }
  /** troca p.steps por uma leitura sempre atual (a lista que veio pronta vira só o molde de nomes e ordem) */
  function trackSteps(p) {
    const spec = (p.steps || []).map((x) => ({ n: x.n, s: x.s, b: x.b }));
    Object.defineProperty(p, "steps", { configurable: true, enumerable: true, get() { return stepsOf(p, spec); }, set(v) { spec.length = 0; (v || []).forEach((x) => spec.push({ n: x.n, s: x.s, b: x.b })); } });
    return p;
  }

  /* ───────── bancadas por tipo: a mesma lista que o passo 1 do "Novo projeto" anuncia (ProjectArt.META) ───────── */
  const slug = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const FALLBACK_SET = { web: [["Front-end", "layout"], ["Banco de dados", "database"], ["API", "api"]], mobile: [["Interface", "layout"], ["API", "api"], ["Publicação", "cloud"]], hardware: [["Esquemático", "file"], ["Firmware", "code"], ["Placa", "server"]] };
  function benchSet(kind) {
    const m = g.ProjectArt && g.ProjectArt.META && g.ProjectArt.META[kind];
    return ((m && m.elements) || FALLBACK_SET[kind] || FALLBACK_SET.web).map((e) => ({ id: slug(e[0]), name: e[0], icon: e[1] }));
  }

  /* ───────── contexto ─────────
     O contexto é uma fração de 200 mil tokens dividida em quatro partes (sistema, conversa, arquivos, ferramentas). Os números vêm do núcleo
     (ctxParts); sem eles, a parte toda fica em "sistema". Custo e contexto nunca são somados aqui: account() não faz nada. */
  function usageOf(p) {
    if (!p._ctx) p._ctx = [p.ctx || 0, 0, 0, 0];
    return p._ctx;
  }
  function account() {}

  /* O Rascunho (whiteboard solto, tela #/rascunho) NÃO é um projeto: fica num objeto à parte, nunca entra em `projects` (nem na grade, na busca, nas contagens
     ou no uso) e `get()` nunca o devolve. Quem precisa do quadro dele recebe este objeto de forma explícita (BoardApp.mount({ holder })).
     O conteúdo vem de e vai para o disco por draft-store.js (ArmesDraft). */
  const draft = { id: "__rascunho", name: "Rascunho", draft: true, benches: [], board: null };

  /* Fila de artefatos: o aviso de artefato novo só abre a aba se a visão de chat do projeto estiver montada naquela hora. Para não perder o aviso
     (outra tela, outro projeto, app fechado), a fila é "o que você ainda não viu": artefatos do projeto atualizados depois que a fila passou a
     existir (desde) e com versão maior que a última aberta neste computador (vistos). A visão de chat esvazia a fila ao montar e a cada aviso. */
  const FILA_CHAVE = "armes.artefatos.vistos", FILA_MAX = 400;
  let fila = null;
  function filaLer() {
    if (fila) return fila;
    try { const v = JSON.parse(localStorage.getItem(FILA_CHAVE) || "null"); if (v && +v.desde > 0 && v.vistos && typeof v.vistos === "object") return (fila = v); } catch (e) { /* storage indisponível ou corrompido: recomeça */ }
    fila = { desde: Date.now(), vistos: {} }; filaGravar(); return fila;
  }
  function filaGravar() {
    const k = Object.keys(fila.vistos); if (k.length > FILA_MAX) k.slice(0, k.length - FILA_MAX).forEach((x) => delete fila.vistos[x]);
    try { localStorage.setItem(FILA_CHAVE, JSON.stringify(fila)); } catch (e) { /* sem storage: a fila vale só nesta sessão */ }
  }
  function artefatosNaFila(projectId) {
    const p = projects.find((x) => x.id === projectId), f = filaLer(); if (!p) return [];
    return (p.artefatos || []).filter((a) => a && a.id && (+a.atualizadoEm || 0) > f.desde && (+a.versao || 0) > (+f.vistos[projectId + "/" + a.id] || 0))
      .sort((a, b) => (+a.atualizadoEm || 0) - (+b.atualizadoEm || 0));
  }
  function artefatoVisto(projectId, a) {
    if (!a || !a.id) return; const f = filaLer(), k = projectId + "/" + a.id, v = +a.versao || 0;
    if ((+f.vistos[k] || 0) >= v) return;
    delete f.vistos[k]; f.vistos[k] = v; filaGravar();   // reinsere: as chaves mais antigas são as primeiras a sair
  }

  /* ───────── plataformas evolutivas e Design System compartilhado ───────── */
  const PLATAFORMAS = [
    { id: "web-desktop", rotulo: "Web (computador)", curto: "Web desktop", icone: "monitor", visual: true, desc: "Aplicação web focada em tela de computador." },
    { id: "web-responsivo", rotulo: "Web responsivo", curto: "Web responsivo", icone: "layout", visual: true, desc: "Site ou app web adaptado para computador e celular." },
    { id: "mobile", rotulo: "Celular", curto: "Celular", icone: "bookmark", visual: true, desc: "Aplicativo nativo ou híbrido para celular." },
    { id: "desktop", rotulo: "Desktop", curto: "Desktop", icone: "server", visual: true, desc: "Aplicativo instalável para Windows, macOS ou Linux." },
    { id: "hardware", rotulo: "Hardware", curto: "Hardware", icone: "code", visual: false, desc: "Esquemático, placa (PCB) e firmware." },
  ];
  const PLAT_MAP = Object.fromEntries(PLATAFORMAS.map((x) => [x.id, x]));
  function temDesignSystemCompartilhado(list) {
    return (list || []).filter((id) => PLAT_MAP[id] && PLAT_MAP[id].visual).length >= 2;
  }
  function tipoPrimarioDasPlataformas(list) {
    const u = (list || []).filter((id) => PLAT_MAP[id]);
    if (u.length && u.every((x) => x === "hardware")) return "hardware";
    if (u.length && u.every((x) => x === "mobile")) return "mobile";
    return "web";
  }
  function bancadasParaPlataformas(list, incluirProduto) {
    const u = (list || []).filter((id) => PLAT_MAP[id]);
    const inc = incluirProduto !== false;
    if (!u.length) return [{ id: "produto", name: "Produto", icon: "sparkle", def: "produto" }];
    const out = [];
    if (inc) out.push({ id: "produto", name: "Produto", icon: "sparkle", def: "produto" });
    const vis = u.filter((id) => PLAT_MAP[id].visual);
    if (vis.length) {
      const soMob = vis.length === 1 && vis[0] === "mobile";
      out.push({ id: soMob ? "interface" : "front-end", name: soMob ? "Interface" : "Front-end", icon: "layout", def: "front-end" });
      out.push({ id: "banco-de-dados", name: "Banco de dados", icon: "database", def: "banco-de-dados" });
      out.push({ id: "api", name: "API", icon: "api", def: "api" });
      if (u.includes("mobile")) out.push({ id: "publicacao", name: "Publicação", icon: "cloud", def: "publicacao" });
    }
    if (u.includes("hardware")) {
      out.push({ id: "esquematico", name: "Esquemático", icon: "file", def: "esquematico" });
      out.push({ id: "placa", name: "Placa", icon: "server", def: "placa" });
      out.push({ id: "firmware", name: "Firmware", icon: "code", def: "firmware" });
    }
    return out;
  }

  const store = {
    artefatosNaFila, artefatoVisto,
    PLATAFORMAS, PLAT_MAP, temDesignSystemCompartilhado, tipoPrimarioDasPlataformas, bancadasParaPlataformas,
    projects, on, off, emit, uid, account, usageOf, benchSet, trackSteps, draft,
    current: null,
    get(id) { return projects.find((p) => p.id === id) || null; },
    setCurrent(id) { store.current = id; emit("current", id); },
    /** criar projeto: só pelo núcleo (core-link.js troca por POST /api/projects) */
    create() { return Promise.reject(new Error("O app não está ligado ao núcleo do Armes.")); },
    /** um diagrama apresentado vira aba na visão de chat e peça no whiteboard (core-link.js troca pela versão ligada ao núcleo) */
    addDiagram(projectId, benchId, d) {
      const p = store.get(projectId), b = p && (p.benches.find((x) => x.id === benchId) || p.benches[0]); if (!b) return null;
      const dg = Object.assign({ id: uid("d"), kind: "architecture", title: "Diagrama" }, d); b.diagrams.push(dg);
      emit("diagram", { projectId, benchId: b.id, diagram: dg }); return dg;
    },
    allDiagrams(projectId) { const p = store.get(projectId); return p ? p.benches.flatMap((b) => b.diagrams.map((d) => Object.assign({ benchId: b.id, benchName: b.name }, d))) : []; },
    prefs: { theme: "auto" }
  };
  g.AppData = store;
})(window);
