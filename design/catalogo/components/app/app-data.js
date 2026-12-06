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
        bench("api", "API", "API", "api", "waiting", 1, 5, { agents: [{ id: "a4", color: "violet", state: "waiting", task: "Aguardando sua resposta" }], decisions: [], files: ["api/pedidos.ts"], diagrams: [{ id: "d-loja-fluxo", title: "Fluxo de compra", kind: "flow" }] })
      ],
      steps: [{ n: "Escopo", s: "done" }, { n: "Front-end", s: "now", b: "front" }, { n: "Banco de dados", s: "done", b: "db" }, { n: "API", s: "todo", b: "api" }, { n: "Integração", s: "todo" }, { n: "Entrega", s: "todo" }],
      tree: [{ name: "src", type: "dir", children: [{ name: "pages", type: "dir", children: [{ name: "catalogo.tsx", type: "file" }, { name: "carrinho.tsx", type: "file" }] }, { name: "components", type: "dir", children: [{ name: "Produto.tsx", type: "file" }, { name: "Header.tsx", type: "file" }] }, { name: "styles", type: "dir", children: [{ name: "tokens.css", type: "file" }] }] }, { name: "api", type: "dir", children: [{ name: "pedidos.ts", type: "file" }] }, { name: "db", type: "dir", children: [{ name: "schema.sql", type: "file" }, { name: "seed.sql", type: "file" }] }, { name: "README.md", type: "file" }],
      messages: [{ from: "ai", t: "Oi! Já montei o catálogo e o banco. Falta a API de pedidos: preciso de uma decisão sua." }] },
    { id: "estufa", name: "Sensor de estufa", kind: "hardware", status: "waiting", summary: "Placa que mede temperatura e umidade e avisa quando passa do limite.", createdAt: "há 1 semana",
      ctx: 38, cost: { total: 1.12, parts: [["Esquemático", 0.52], ["Firmware", 0.2], ["Chat", 0.4]] },
      benches: [
        bench("schem", "Esquemático", "Esquemático", "file", "waiting", 2, 5, { agents: [{ id: "b1", color: "brown", state: "waiting", task: "Aguardando você" }], decisions: [], files: ["hw/esquematico.kicad", "hw/bom.csv"], diagrams: [{ id: "d-est-graph", title: "Plano do esquemático", kind: "graph" }] }),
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

  const store = {
    projects, on, off, emit, uid,
    current: null,
    get(id) { return projects.find((p) => p.id === id) || null; },
    setCurrent(id) { store.current = id; emit("current", id); },
    /** cria projeto (novo projeto) com bancadas padrão por tipo */
    create({ name, kind, summary }) {
      const set = kind === "hardware" ? [["schem", "Esquemático", "Esquemático", "file"], ["firmware", "Firmware", "Firmware", "firmware"]] : kind === "mobile" ? [["front", "Design e front-end", "Front-end", "design"], ["api", "API", "API", "api"]] : [["front", "Design e front-end", "Front-end", "design"], ["db", "Banco de dados", "Banco de dados", "db"], ["api", "API", "API", "api"]];
      const p = { id: uid("p"), name, kind, status: "running", summary: summary || "", createdAt: "agora", ctx: 3, cost: { total: 0.02, parts: [["Chat", 0.02]] },
        benches: set.map((b, i) => bench(b[0], b[1], b[2], b[3], i === 0 ? "running" : "idle", 0, 4, { agents: i === 0 ? [{ id: uid("ag"), color: "blue", state: "thinking", task: "Planejando" }] : [] })),
        steps: [{ n: "Escopo", s: "now" }].concat(set.map((b) => ({ n: b[1], s: "todo", b: b[0] })), [{ n: "Entrega", s: "todo" }]),
        tree: [{ name: "README.md", type: "file" }], messages: [{ from: "ai", t: "Projeto criado. Me conte o que você quer construir e eu monto o plano." }] };
      projects.unshift(p); emit("projects", p); return p;
    },
    /** a IA apresenta um diagrama: vira aba na visão de chat e peça no whiteboard */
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
