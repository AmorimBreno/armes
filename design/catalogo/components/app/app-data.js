/* Armes · app completo (protótipo): dados de exemplo (mock) e barramento de eventos.
   Todos os módulos do app leem e escrevem aqui. Nada sai do navegador. */
(function (g) {
  const listeners = {};
  const on = (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); return () => off(ev, fn); };
  const off = (ev, fn) => { listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn); };
  const emit = (ev, detail) => (listeners[ev] || []).slice().forEach((f) => { try { f(detail); } catch (e) { console.error(e); } });
  let seq = 100; const uid = (p) => (p || "id") + "-" + ++seq;
  const STEP_T = ["Levantar requisitos", "Desenhar a estrutura", "Implementar o núcleo", "Ligar as partes", "Testar o caminho feliz", "Revisar e ajustar"];

  const bench = (id, name, short, icon, state, done, total, extra) => Object.assign({
    id, name, short, icon, state, progress: { done, total },
    steps: Array.from({ length: total }, (_, i) => ({ t: STEP_T[i % 6], done: i < done })),
    agents: [], decisions: [], files: [], diagrams: []
  }, extra || {});

  const projects = [
    { id: "loja", name: "Loja da Ana", kind: "web", status: "running", summary: "Loja online de cerâmica artesanal, com catálogo, carrinho e pagamento por Pix.", createdAt: "há 3 dias",
      ctx: 62, cost: { total: 2.35, parts: [["Design e front-end", 0.71], ["Banco de dados", 0.48], ["API", 0.45], ["Chat", 0.71]] },
      benches: [
        bench("front", "Design e front-end", "Front-end", "design", "running", 3, 6, { agents: [{ id: "a1", color: "blue", state: "working", task: "Montando o catálogo" }, { id: "a2", color: "orange", state: "thinking", task: "Escolhendo a paleta" }], decisions: [{ q: "Estilo do catálogo", a: "Grade com fotos grandes" }], files: ["src/pages/catalogo.tsx", "src/components/Produto.tsx", "src/styles/tokens.css"], diagrams: [{ id: "d-loja-arq", title: "Arquitetura da loja", kind: "architecture" }] }),
        bench("db", "Banco de dados", "Banco de dados", "db", "done", 4, 4, { agents: [{ id: "a3", color: "green", state: "waiting", task: "Concluído" }], decisions: [{ q: "Banco", a: "SQLite no início" }], files: ["db/schema.sql", "db/seed.sql"], diagrams: [] }),
        bench("api", "API", "API", "api", "waiting", 1, 5, { agents: [{ id: "a4", color: "violet", state: "waiting", task: "Aguardando sua resposta" }], decisions: [], pending: { q: "Como o cliente vai pagar o pedido?", opts: ["Pix", "Cartão", "Pix e cartão"], work: "Montando os pedidos" }, files: ["api/pedidos.ts"], diagrams: [{ id: "d-loja-fluxo", title: "Fluxo de compra", kind: "flow" }] })
      ],
      steps: [{ n: "Escopo", s: "done" }, { n: "Front-end", s: "now", b: "front" }, { n: "Banco de dados", s: "done", b: "db" }, { n: "API", s: "todo", b: "api" }, { n: "Integração", s: "todo" }, { n: "Entrega", s: "todo" }],
      tree: [{ name: "src", type: "dir", children: [{ name: "pages", type: "dir", children: [{ name: "catalogo.tsx", type: "file" }, { name: "carrinho.tsx", type: "file" }] }, { name: "components", type: "dir", children: [{ name: "Produto.tsx", type: "file" }, { name: "Header.tsx", type: "file" }] }, { name: "styles", type: "dir", children: [{ name: "tokens.css", type: "file" }] }] }, { name: "api", type: "dir", children: [{ name: "pedidos.ts", type: "file" }] }, { name: "db", type: "dir", children: [{ name: "schema.sql", type: "file" }, { name: "seed.sql", type: "file" }] }, { name: "README.md", type: "file" }],
      messages: [{ from: "ai", t: "Oi! Já montei o catálogo e o banco. Falta a API de pedidos: preciso de uma decisão sua." }] },
    { id: "estufa", name: "Sensor de estufa", kind: "hardware", status: "waiting", summary: "Placa que mede temperatura e umidade e avisa quando passa do limite.", createdAt: "há 1 semana",
      ctx: 38, cost: { total: 1.12, parts: [["Esquemático", 0.52], ["Firmware", 0.2], ["Chat", 0.4]] },
      benches: [
        bench("schem", "Esquemático", "Esquemático", "file", "waiting", 2, 5, { agents: [{ id: "b1", color: "brown", state: "waiting", task: "Aguardando você" }], decisions: [], pending: { q: "Qual sensor de umidade você prefere?", opts: ["SHT31", "DHT22", "BME280"], work: "Fechando o esquemático" }, files: ["hw/esquematico.kicad", "hw/bom.csv"], diagrams: [{ id: "d-est-graph", title: "Plano do esquemático", kind: "graph" }] }),
        bench("firmware", "Firmware", "Firmware", "firmware", "idle", 0, 4, { agents: [], files: ["fw/main.c"], diagrams: [] })
      ],
      steps: [{ n: "Escopo", s: "done" }, { n: "Esquemático", s: "now", b: "schem" }, { n: "Firmware", s: "todo", b: "firmware" }, { n: "Entrega", s: "todo" }],
      tree: [{ name: "hw", type: "dir", children: [{ name: "esquematico.kicad", type: "file" }, { name: "bom.csv", type: "file" }] }, { name: "fw", type: "dir", children: [{ name: "main.c", type: "file" }] }, { name: "README.md", type: "file" }],
      messages: [{ from: "ai", t: "O esquemático está quase pronto. Qual sensor de umidade você prefere?" }] },
    { id: "diario", name: "Diário de treino", kind: "mobile", status: "done", summary: "App de celular para registrar treinos e ver a evolução.", createdAt: "há 2 semanas",
      ctx: 21, cost: { total: 3.08, parts: [["Design e front-end", 1.4], ["API", 0.9], ["Chat", 0.78]] },
      benches: [
        bench("front", "Design e front-end", "Front-end", "design", "done", 6, 6, { agents: [], files: ["app/treino.tsx"], diagrams: [] }),
        bench("api", "API", "API", "api", "done", 4, 4, { agents: [], files: ["api/treinos.ts"], diagrams: [] })
      ],
      steps: [{ n: "Escopo", s: "done" }, { n: "Front-end", s: "done", b: "front" }, { n: "API", s: "done", b: "api" }, { n: "Entrega", s: "done" }],
      tree: [{ name: "app", type: "dir", children: [{ name: "treino.tsx", type: "file" }] }, { name: "api", type: "dir", children: [{ name: "treinos.ts", type: "file" }] }, { name: "README.md", type: "file" }],
      messages: [{ from: "ai", t: "Projeto entregue. Posso ajustar qualquer parte se você quiser." }] }
  ];

  /* ───────── etapas derivadas das bancadas ─────────
     A lista de etapas do projeto (Escopo, uma por bancada, Integração, Entrega) não é guardada à mão: o estado de cada etapa de
     bancada vem do estado da própria bancada (concluída = feita; andando ou esperando você = em andamento; não iniciada = a fazer).
     Assim a aba Resumo e a bancada nunca se contradizem, mesmo depois de responder uma pergunta pendente. */
  const BENCH_TO_STEP = { done: "done", running: "now", waiting: "now", idle: "todo" };
  function stepsOf(p, spec) {
    const bs = p.benches || [], started = bs.some((b) => b.state !== "idle"), allDone = bs.length > 0 && bs.every((b) => b.state === "done");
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
  projects.forEach(trackSteps);

  /* ───────── bancadas por tipo: a mesma lista que o passo 1 do "Novo projeto" anuncia (ProjectArt.META) ───────── */
  const slug = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const FALLBACK_SET = { web: [["Front-end", "layout"], ["Banco de dados", "database"], ["API", "api"]], mobile: [["Interface", "layout"], ["API", "api"], ["Publicação", "cloud"]], hardware: [["Esquemático", "file"], ["Firmware", "code"], ["Placa", "server"]] };
  function benchSet(kind) {
    const m = g.ProjectArt && g.ProjectArt.META && g.ProjectArt.META[kind];
    return ((m && m.elements) || FALLBACK_SET[kind] || FALLBACK_SET.web).map((e) => ({ id: slug(e[0]), name: e[0], icon: e[1] }));
  }
  const KIND_TXT = { web: "um aplicativo web", mobile: "um aplicativo de celular", hardware: "um projeto de hardware" };
  const clip = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; };
  const listPt = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " e " + a[a.length - 1] : a[0] || "");
  /** primeira mensagem do orquestrador num projeto novo: cita o que foi informado e pergunta por onde começar */
  function kickoff(p) {
    const sum = p.summary ? " Li o seu resumo: “" + clip(p.summary, 160) + "”." : " Você não escreveu um resumo, então começo só pelo tipo e pelo nome.";
    return { from: "ai", t: "Criei o projeto " + p.name + ", " + (KIND_TXT[p.kind] || "um projeto") + ", com as bancadas " + listPt(p.benches.map((b) => b.name)) + "." + sum + " Antes de montar o plano, me diga por onde começamos.",
      ask: { q: "Por onde você quer começar?", opts: ["Desenhar a arquitetura", "Mapear o fluxo de uso", "Montar o plano de execução"], runs: ["arquitetura", "fluxo", "plano"], picked: null, bench: p.benches[0] && p.benches[0].id, menu: true } };
  }

  /* ───────── contexto e custo (mock) ─────────
     O contexto é uma fração de 200 mil tokens dividida em quatro partes (sistema, conversa, arquivos, ferramentas) e o custo
     é somado por bancada e pelo chat. Mensagens, respostas, decisões e diagramas do projeto somam de verdade; a tela só lê. */
  const r4 = (n) => Math.round(n * 10000) / 10000;
  function usageOf(p) {
    if (!p._ctx) { const c = p.ctx || 0, a = +(c * 0.22).toFixed(1), b = +(c * 0.4).toFixed(1), d = +(c * 0.22).toFixed(1); p._ctx = [a, b, d, +(c - a - b - d).toFixed(1)]; }
    return p._ctx;
  }
  function addCost(p, label, v) {
    const c = p.cost, part = c.parts.find((x) => x[0] === label) || c.parts[c.parts.push([label, 0]) - 1];
    part[1] = r4(part[1] + v); c.total = r4(c.parts.reduce((a, x) => a + x[1], 0));
  }
  /** ev: { type: "me"|"ai"|"decision"|"diagram"|"reset", chars?, bench? } */
  function account(pr, ev) {
    const p = typeof pr === "string" ? store.get(pr) : pr; if (!p || !ev) return;
    const u = usageOf(p), n = ev.chars || 0;
    if (ev.type === "me") { u[1] += 0.35 + n / 900; addCost(p, "Chat", 0.004 + n * 0.00004); }
    else if (ev.type === "ai") { u[1] += 0.3 + n / 700; addCost(p, "Chat", 0.012 + n * 0.00006 + (p.ctx || 0) * 0.0002); }
    else if (ev.type === "decision") { u[1] += 0.2; }
    else if (ev.type === "diagram") { u[3] += 1.1; u[1] += 0.2; addCost(p, ev.bench || "Chat", 0.035); }
    else if (ev.type === "reset") { u[1] = Math.min(u[1], 1); }
    const sum = () => u.reduce((a, b) => a + b, 0);
    if (sum() > 100) u[1] = Math.max(0, u[1] - (sum() - 100));   // nunca passa dos 100%: o excesso sai da conversa
    p.ctx = Math.round(sum() * 10) / 10;
    emit("usage", p.id);
  }

  /* O Rascunho (whiteboard solto, tela #/rascunho) NÃO é um projeto: fica num objeto à parte, nunca entra em `projects` (nem na grade, na busca, nas contagens
     ou no uso) e `get()` nunca o devolve. Quem precisa do quadro dele recebe este objeto de forma explícita (BoardApp.mount({ holder })).
     O conteúdo vem de e vai para o disco por draft-store.js (ArmesDraft). */
  const draft = { id: "__rascunho", name: "Rascunho", draft: true, benches: [], board: null };

  const store = {
    projects, on, off, emit, uid, account, usageOf, benchSet, trackSteps, draft,
    /** protótipo: os projetos de exemplo só vivem na memória da janela e somem ao recarregar; a exceção é o Rascunho (draft), guardado no computador */
    demo: true,
    isCreatedId(id) { return /^p-\d+$/.test(String(id)); },
    current: null,
    get(id) { return projects.find((p) => p.id === id) || null; },
    setCurrent(id) { store.current = id; emit("current", id); },
    /** cria projeto (novo projeto): nasce rascunho, sem agente rodando, com as bancadas que o tipo anuncia e a primeira pergunta do orquestrador */
    create({ name, kind, summary }) {
      const set = benchSet(kind);
      const p = { id: uid("p"), name, kind, status: "draft", summary: summary || "", createdAt: "agora", ctx: 3, cost: { total: 0.01, parts: [["Chat", 0.01]] },
        benches: set.map((b) => bench(b.id, b.name, b.name, b.icon, "idle", 0, 4)),
        steps: [{ n: "Escopo", s: "now" }].concat(set.map((b) => ({ n: b.name, s: "todo", b: b.id })), [{ n: "Entrega", s: "todo" }]),
        tree: [{ name: "README.md", type: "file" }], messages: [] };
      trackSteps(p); p.messages.push(kickoff(p)); usageOf(p);
      projects.unshift(p); emit("projects", p); return p;
    },
    /** a IA apresenta um diagrama: vira aba na visão de chat e peça no whiteboard */
    addDiagram(projectId, benchId, d) {
      const p = store.get(projectId), b = p && (p.benches.find((x) => x.id === benchId) || p.benches[0]); if (!b) return null;
      const dg = Object.assign({ id: uid("d"), kind: "architecture", title: "Diagrama" }, d); b.diagrams.push(dg);
      account(p, { type: "diagram", bench: b.name });
      emit("diagram", { projectId, benchId: b.id, diagram: dg }); return dg;
    },
    allDiagrams(projectId) { const p = store.get(projectId); return p ? p.benches.flatMap((b) => b.diagrams.map((d) => Object.assign({ benchId: b.id, benchName: b.name }, d))) : []; },
    prefs: { theme: "auto" }
  };
  g.AppData = store;
})(window);
