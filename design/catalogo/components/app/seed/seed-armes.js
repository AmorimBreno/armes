/* Armes · projeto "Armes" (o próprio harness) como exemplo real dentro do app.
   Junta os quatro pedaços de dados (estrutura, arquivos, diagramas, estudos) num projeto do AppData
   e monta o quadro (whiteboard) já com as anotações dos estudos, os diagramas e a pasta de referências.
   Carregado DEPOIS de app-data.js. Se faltar algum pedaço, o que existir é usado e o resto é ignorado. */
(function (g) {
  "use strict";
  const AD = g.AppData, S = g.ArmesSeed;
  if (!AD || !S || !S.estrutura) return;
  const E = S.estrutura, A = S.arquivos || { tree: [], content: {}, images: {} }, DG = S.diagramas || [], ST = S.estudos || [];
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /* diagramas: a bancada guarda {id,title,kind}; aqui entram também os dados (data) do kit */
  const dgById = {}; DG.forEach((d) => { dgById[d.id] = d; });
  const benches = clone(E.benches).map((b) => {
    b.diagrams = (b.diagrams || []).map((d) => Object.assign({}, d, dgById[d.id] ? { data: clone(dgById[d.id].data), title: dgById[d.id].title || d.title, kind: dgById[d.id].kind || d.kind } : {}));
    return b;
  });

  /* ───────── quadro ───────── */
  let n = 0; const id = () => "it-" + ++n;
  const RO = [-1.5, 1, -0.8, 1.6, -1.1, 0.7];
  const item = (kind, spec, x, y, w, extra) => Object.assign({ id: id(), kind, spec, w, x, y, rot: RO[n % RO.length], packed: false, color: null, fmt: null, corner: null }, extra || {});
  const ref = (name) => "../../assets/armes/referencias/" + name;
  const IMG = A.images || {};
  const imgAlt = (name) => (IMG["referencias/" + name] && IMG["referencias/" + name].alt) || name;
  /* legenda curta e acentuada de cada referência (a que aparece no leque da pasta); sem mapa, usa a primeira oração da descrição */
  const TITULOS = { "01": "Barra com aba que cresce", "02": "Pasta de vidro com fotos", "03": "Hero de estúdio de design", "04": "Pastas de diário de viagem", "05": "Whiteboard com imagens", "06": "Whiteboard numa janela macOS", "07": "Canvas com a pasta aberta", "08": "Arquitetura em cubos", "09": "Fluxo de agentes", "10": "Wireframe do fluxo de UX", "11": "Grafo de automação", "12": "Criatura pixelada em poses", "13": "Blobs com olhos", "14": "Mascote robô laranja", "15": "Mesma forma, nove olhares", "16": "Overlay flutuante com blur", "17": "Barra de ferramentas escura", "18": "Pills de estado", "19": "Cartão de ícones preenchidos", "20": "Ilustrações minimalistas", "21": "Ícones de gestos", "22": "Print da arquitetura" };
  const shortTitle = (name) => TITULOS[name.slice(0, 2)] || imgAlt(name).split(/[,.;:(]/)[0].trim().slice(0, 40);
  const photo = (name, x, y, w, titled) => item("photo", Object.assign({ src: ref(name), alt: imgAlt(name) }, titled ? { title: shortTitle(name) } : {}), x, y, w || 170);
  const refNames = Object.keys(IMG).map((p) => p.replace(/^referencias\//, "")).sort();

  function board() {
    n = 0;
    const items = [];
    /* bloco 1: o projeto em uma olhada */
    items.push(item("note", { color: "yellow", title: "Em aberto", lines: [{ t: "Chave da rodada final" }, { t: "App ligado ao núcleo (T21)" }, { t: "2ª revisão do design" }, { t: "Bancadas (depois da fase C)" }, { t: "Catálogo de componentes", done: true }] }, 0, 20, 230, { rot: -2 }));
    items.push(item("doc", { title: "O que é o Armes", sub: "Harness de agentes multimodelo", lines: ["O [[Commander]] começa no modelo barato e só escala quando o verificador reprova.", "Cada técnica de economia precisa provar o ganho por ablação.", "Núcleo em TypeScript, app em Electron e um laboratório em bench/ que mede tudo."], footer: "Visão geral", tag: "1 pág" }, 280, 0, 210, { rot: 1 }));
    items.push(item("note", { color: "green", title: "Já decidido", lines: [{ t: "Roteador leve-primeiro", done: true }, { t: "Cache com prefixo estável", done: true }, { t: "Workflow em duas fases", done: true }, { t: "App de desktop em Electron", done: true }] }, 20, 330, 230, { rot: 1.4 }));
    items.push(item("copy", { label: "Resultados dos benchmarks", sub: "bench/RESULTADOS.md" }, 300, 300, 190, { rot: -1 }));
    items.push(item("copy", { label: "Funil das tarefas difíceis", sub: "bench/hard/FUNIL.md" }, 300, 385, 190, { rot: 0.8 }));
    items.push(item("copy", { label: "Relatório do TCC", sub: "docs/RELATORIO-TCC.md" }, 300, 470, 190, { rot: -0.6 }));

    /* bloco 2: diagramas (peças ao vivo; duplo clique abre o modal interativo) */
    const cols = [560, 900, 1240];
    DG.forEach((d, i) => {
      const b = benches.find((x) => (x.diagrams || []).some((y) => y.id === d.id));
      items.push(item("diagram", { diagramId: d.id, title: d.title, kind: d.kind, benchId: b ? b.id : undefined, diagram: { id: d.id, title: d.title, kind: d.kind, data: clone(d.data) } }, cols[i % 3], 10 + Math.floor(i / 3) * 250, 320, { rot: 0 }));
    });

    /* bloco 3: anotações dos estudos (cada uma é uma página do editor, com os números reais) */
    ST.forEach((s, i) => {
      items.push(item("page", { title: s.title, doc: clone(s.doc) }, 20 + (i % 4) * 290, 800 + Math.floor(i / 4) * 330, 240));
    });

    /* bloco 4: referências visuais soltas (as outras ficam na pasta) */
    const loose = ["05-whiteboard-geral.png", "08-arquitetura-cubos.png", "09-fluxo-agentes.png", "13-personagens-blobs-olhos.png"].filter((x) => refNames.includes(x));
    loose.forEach((nm, i) => items.push(photo(nm, 1640 + (i % 2) * 210, 20 + Math.floor(i / 2) * 200, 190)));

    /* pasta com todas as referências */
    const folders = [];
    if (refNames.length) {
      folders.push({ id: "pst-01", codigo: "PST-01", titulo: "Referências visuais", sw: 176, bx: 1680, by: 470, ox: 0, oy: 0, capa: 2, tint: "blue", items: refNames.map((nm) => photo(nm, 0, 0, 170, true)) });
    }
    /* enquadramento inicial: pan é o ponto do mundo no canto da tela, então a origem fica a 440 px da esquerda e 72 px do topo,
       abaixo da barra e à direita do chat flutuante, que abre junto com o whiteboard; os títulos da fileira dos estudos
       ficam acima do controle de zoom também em janelas de 680 px de altura */
    return { v: 1, seeded: true, n: { idN: n + 10, folderN: folders.length, objN: 0, cnt: { doc: 3, note: 3, photo: 8, text: 0, copy: 3 } }, pan: { x: -800, y: -130 }, z: 0.55, items, folders, objs: [] };
  }

  const project = Object.assign({}, clone(E), {
    benches, tree: clone(A.tree), arquivos: A, board: board(),
  });
  project.messages = clone(E.messages);
  /* a pergunta pendente da bancada Estudos vive na própria mensagem (ask.pending); aqui só diz o que a bancada faz ao ser respondida */
  const est = benches.find((b) => b.id === "estudos");
  if (est && !est.pending) est.pending = { work: "Rodando a rodada final de comparação" };
  /* as etapas (Escopo, uma por bancada, Entrega) passam a seguir o estado de cada bancada */
  if (AD.trackSteps) AD.trackSteps(project);

  /* o Armes é o primeiro da lista; se já existir (recarga do script), troca */
  const at = AD.projects.findIndex((p) => p.id === project.id);
  if (at >= 0) AD.projects.splice(at, 1);
  AD.projects.unshift(project);
})(window);
