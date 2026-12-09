/* Armes · dados de exemplo SÓ das páginas de estudo do catálogo (project-chat.html, board/board-flow.html).
   O app (app.html) não carrega este arquivo e não tem projetos de exemplo: lá a lista vem do núcleo.
   Carregado DEPOIS de app-data.js: põe três projetos fictícios em AppData.projects para os componentes terem o que mostrar. */
(function (g) {
  const AD = g.AppData; if (!AD) return;
  const STEP_T = ["Levantar requisitos", "Desenhar a estrutura", "Implementar o núcleo", "Ligar as partes", "Testar o caminho feliz", "Revisar e ajustar"];
  const bench = (id, name, short, icon, state, done, total, extra) => Object.assign({
    id, name, short, icon, state, progress: { done, total },
    steps: Array.from({ length: total }, (_, i) => ({ t: STEP_T[i % 6], done: i < done })),
    agents: [], decisions: [], files: [], diagrams: []
  }, extra || {});
  const list = [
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
  list.forEach((p) => { AD.trackSteps(p); AD.projects.push(p); });
})(window);
