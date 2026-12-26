/* Armes · dados de exemplo SÓ das páginas de estudo do catálogo (project-chat.html, board/board-flow.html).
   O app (app.html) não carrega este arquivo e não tem projetos de exemplo: lá a lista vem do núcleo.
   Carregado DEPOIS de app-data.js: põe três projetos fictícios em AppData.projects para os componentes terem o que mostrar. */
(function (g) {
  const AD = g.AppData; if (!AD) return;
  const list = [
    { id: "loja", name: "Loja da Ana", kind: "web", status: "running", summary: "Loja online de cerâmica artesanal, com catálogo, carrinho e pagamento por Pix.", createdAt: "há 3 dias",
      ctx: 62, cost: { total: 2.35, parts: [["Chat", 2.35]] },
      diagrams: [{ id: "d-loja-arq", title: "Arquitetura da loja", kind: "architecture" }, { id: "d-loja-fluxo", title: "Fluxo de compra", kind: "flow" }],
      tree: [{ name: "src", type: "dir", children: [{ name: "pages", type: "dir", children: [{ name: "catalogo.tsx", type: "file" }, { name: "carrinho.tsx", type: "file" }] }, { name: "components", type: "dir", children: [{ name: "Produto.tsx", type: "file" }, { name: "Header.tsx", type: "file" }] }, { name: "styles", type: "dir", children: [{ name: "tokens.css", type: "file" }] }] }, { name: "api", type: "dir", children: [{ name: "pedidos.ts", type: "file" }] }, { name: "db", type: "dir", children: [{ name: "schema.sql", type: "file" }, { name: "seed.sql", type: "file" }] }, { name: "README.md", type: "file" }],
      messages: [{ from: "ai", t: "Já montei o catálogo e o banco. Falta a API de pedidos: preciso de uma decisão sua.", ask: { q: "Como o cliente vai pagar o pedido?", opts: ["Pix", "Cartão", "Pix e cartão"], picked: null, pending: true } }] },
    { id: "estufa", name: "Sensor de estufa", kind: "hardware", status: "waiting", summary: "Placa que mede temperatura e umidade e avisa quando passa do limite.", createdAt: "há 1 semana",
      ctx: 38, cost: { total: 1.12, parts: [["Chat", 1.12]] },
      diagrams: [{ id: "d-est-graph", title: "Plano do esquemático", kind: "graph" }],
      tree: [{ name: "hw", type: "dir", children: [{ name: "esquematico.kicad", type: "file" }, { name: "bom.csv", type: "file" }] }, { name: "fw", type: "dir", children: [{ name: "main.c", type: "file" }] }, { name: "README.md", type: "file" }],
      messages: [{ from: "ai", t: "O esquemático está quase pronto.", ask: { q: "Qual sensor de umidade você prefere?", opts: ["SHT31", "DHT22", "BME280"], picked: null, pending: true } }] },
    { id: "diario", name: "Diário de treino", kind: "mobile", status: "done", summary: "App de celular para registrar treinos e ver a evolução.", createdAt: "há 2 semanas",
      ctx: 21, cost: { total: 3.08, parts: [["Chat", 3.08]] },
      diagrams: [],
      tree: [{ name: "app", type: "dir", children: [{ name: "treino.tsx", type: "file" }] }, { name: "api", type: "dir", children: [{ name: "treinos.ts", type: "file" }] }, { name: "README.md", type: "file" }],
      messages: [{ from: "ai", t: "Projeto entregue. Posso ajustar qualquer parte se você quiser." }] }
  ];
  list.forEach((p) => AD.projects.push(p));
})(window);
