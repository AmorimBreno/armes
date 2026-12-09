/* Armes · projeto "Armes" (o próprio harness), montado a partir dos quatro pedaços de dados (estrutura, arquivos, diagramas, estudos).
   Só o importador opcional (tools/seed-armes/importar.ts) roda este arquivo, numa caixa isolada (vm) com um AppData mínimo
   ({ projects: [] }); o app não carrega nada daqui. Monta o quadro (whiteboard) já com as anotações dos estudos, os diagramas e a
   pasta de referências. As fotos apontam para `armes-asset:<id do projeto>/referencias/<arquivo>`: o importador grava as imagens na
   pasta do projeto e o app troca esse endereço pela rota GET /api/projects/:id/asset do núcleo. */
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
  const ref = (name) => "armes-asset:" + (g.ARMES_SEED_PID || "p-armes") + "/referencias/" + name;
  const IMG = A.images || {};
  const imgAlt = (name) => (IMG["referencias/" + name] && IMG["referencias/" + name].alt) || name;
  /* legenda curta e acentuada de cada referência (a que aparece no leque da pasta); sem mapa, usa a primeira oração da descrição */
  const TITULOS = { "01": "Barra com aba que cresce", "02": "Pasta de vidro com fotos", "03": "Hero de estúdio de design", "04": "Pastas de diário de viagem", "05": "Whiteboard com imagens", "06": "Whiteboard numa janela macOS", "07": "Canvas com a pasta aberta", "08": "Arquitetura em cubos", "09": "Fluxo de agentes", "10": "Wireframe do fluxo de UX", "11": "Grafo de automação", "12": "Criatura pixelada em poses", "13": "Blobs com olhos", "14": "Mascote robô laranja", "15": "Mesma forma, nove olhares", "16": "Overlay flutuante com blur", "17": "Barra de ferramentas escura", "18": "Pills de estado", "19": "Cartão de ícones preenchidos", "20": "Ilustrações minimalistas", "21": "Ícones de gestos", "22": "Print da arquitetura" };
  const shortTitle = (name) => TITULOS[name.slice(0, 2)] || imgAlt(name).split(/[,.;:(]/)[0].trim().slice(0, 40);
  /* proporção original da imagem (largura ÷ altura, tirada do w/h do próprio seed): o cartão já nasce com a forma certa, sem medir a imagem ao abrir o quadro */
  const ratioOf = (name) => { const m = IMG["referencias/" + name]; return m && m.w > 0 && m.h > 0 ? { ratio: Math.round(m.w / m.h * 10000) / 10000 } : {}; };
  const photo = (name, x, y, w, titled) => item("photo", Object.assign({ src: ref(name), alt: imgAlt(name) }, ratioOf(name), titled ? { title: shortTitle(name) } : {}), x, y, w || 170);
  const refNames = Object.keys(IMG).map((p) => p.replace(/^referencias\//, "")).sort();

  /* Markdown do repositório -> blocos do editor de páginas (h1-h3, p, ul, ol, todo, quote, divider, code; tabela vira `code` lang "tabela").
     `cap` limita o número de blocos (o resto vira um aviso apontando para o arquivo inteiro na árvore). */
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const inl1 = (t) => String(t).split("`").map((seg, i) => {
    if (i % 2) return "<code>" + esc(seg) + "</code>";
    return esc(seg).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, "$1<i>$2</i>")
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (m0, txt, url) => '<a href="' + url.replace(/"/g, "%22") + '">' + txt + "</a>");
  }).join("");
  /* linha inteira em itálico (*texto com `código` dentro*): o itálico atravessa os trechos de código, então trata antes */
  const inl = (t) => { const m = String(t).match(/^\*([^*\s](?:[^*]*[^*\s])?)\*$/); return m ? "<i>" + inl1(m[1]) + "</i>" : inl1(t); };
  const cells = (ln) => ln.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim().replace(/\*\*|`/g, ""));
  function mdToBlocks(md, cap, rest) {
    const L = String(md).replace(/\r/g, "").split("\n"), out = [];
    const push = (type, html, x) => out.push(Object.assign({ id: "b" + (out.length + 1), type, html }, x || {}));
    let i = 0, para = [];
    const flush = () => { if (para.length) { push("p", inl(para.join(" "))); para = []; } };
    while (i < L.length) {
      const ln = L[i], t = ln.trim();
      let m;
      if (/^```/.test(t)) {
        const lang = t.slice(3).trim() || "txt", buf = []; i++;
        while (i < L.length && !/^```/.test(L[i].trim())) buf.push(L[i++]);
        i++; flush(); push("code", esc(buf.join("\n")), { lang }); continue;
      }
      if (/^\|/.test(t)) {
        flush(); const rows = [];
        while (i < L.length && /^\|/.test(L[i].trim())) { const r = L[i++]; if (!/^\|[\s:|-]+\|?$/.test(r.trim())) rows.push(cells(r)); }
        const nc = Math.max.apply(null, rows.map((r) => r.length)), w = [];
        for (let c = 0; c < nc; c++) w[c] = Math.max.apply(null, rows.map((r) => (r[c] || "").length));
        const fmt = (r) => r.map((v, c) => (c === nc - 1 ? v : (v || "").padEnd(w[c]))).join("  ").trimEnd();
        const lines = rows.map(fmt); if (lines.length > 1) lines.splice(1, 0, w.map((n) => "-".repeat(n)).join("  "));
        push("code", esc(lines.join("\n")), { lang: "tabela" }); continue;
      }
      if (!t) { flush(); i++; continue; }
      /* comentário HTML de uma linha: o aviso "(arquivo continua)" que o seed põe ao truncar vira um aviso do próprio cartão; qualquer outro é ignorado */
      if ((m = t.match(/^<!--\s*(.*?)\s*-->$/))) { flush(); if (/continua/i.test(m[1])) push("callout", "<b>Trecho.</b> O arquivo continua: a versão completa está na árvore de arquivos do projeto.", { color: "bg-blue" }); i++; continue; }
      if ((m = t.match(/^(#{1,6})\s+(.*)$/))) { flush(); push(m[1].length === 1 ? "h1" : m[1].length === 2 ? "h2" : "h3", inl(m[2])); i++; continue; }
      if (/^-{3,}$/.test(t)) { flush(); push("divider", ""); i++; continue; }
      if ((m = t.match(/^>\s?(.*)$/))) { flush(); push("quote", inl(m[1])); i++; continue; }
      if ((m = t.match(/^[-*]\s+\[([ xX])\]\s+(.*)$/))) { flush(); push("todo", inl(m[2]), { checked: m[1] !== " " }); i++; continue; }
      if ((m = t.match(/^[-*]\s+(.*)$/))) { flush(); push("ul", inl(m[1])); i++; continue; }
      if ((m = t.match(/^\d+[.)]\s+(.*)$/))) { flush(); push("ol", inl(m[1])); i++; continue; }
      if ((m = t.match(/^!\[([^\]]*)\]\(([^)]+)\)$/))) { flush(); push("p", "<i>Gráfico: " + esc(m[1] || m[2]) + (m[1] && m[1] !== m[2] ? " (" + esc(m[2]) + ")" : "") + "</i>"); i++; continue; }
      para.push(t); i++;
    }
    flush();
    if (cap && out.length > cap) {
      const keep = out.slice(0, cap); keep.push({ id: "b" + (cap + 1), type: "callout", color: "bg-blue", html: "<b>Trecho.</b> " + inl(rest || "O arquivo completo está na árvore de arquivos do projeto.") });
      return keep;
    }
    return out;
  }
  const mdPage = (path, title, x, y, cap) => {
    const md = (A.content || {})[path]; if (!md) return null;
    return item("page", { title, doc: { blocks: mdToBlocks(md, cap, "O relatório inteiro (" + Math.round(md.length / 1000) + " mil caracteres) está em `" + path + "`, na árvore de arquivos do projeto.") } }, x, y, 240);
  };

  function board() {
    n = 0;
    const items = [];
    /* bloco 1: o projeto em uma olhada */
    items.push(item("note", { color: "yellow", title: "Em aberto", lines: [{ t: "Chave da rodada final" }, { t: "App ligado ao núcleo (T21)" }, { t: "2ª revisão do design" }, { t: "Bancadas (depois da fase C)" }, { t: "Catálogo de componentes", done: true }] }, 0, 20, 230, { rot: -2 }));
    items.push(item("doc", { title: "O que é o Armes", sub: "Harness de agentes multimodelo", lines: ["O [[Commander]] começa no modelo barato e só escala quando o verificador reprova.", "Cada técnica de economia precisa provar o ganho por ablação.", "Núcleo em TypeScript, app em Electron e um laboratório em bench/ que mede tudo."], footer: "Visão geral", tag: "1 pág" }, 280, 0, 210, { rot: 1 }));
    items.push(item("note", { color: "green", title: "Já decidido", lines: [{ t: "Roteador leve-primeiro", done: true }, { t: "Cache com prefixo estável", done: true }, { t: "Workflow em duas fases", done: true }, { t: "App de desktop em Electron", done: true }] }, 20, 330, 230, { rot: 1.4 }));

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

    /* os três documentos do laboratório, como páginas com o texto real dos arquivos: ao lado da grade dos estudos (4 colunas, até x 1130), na altura da 1ª fileira,
       para ficarem à vista no enquadramento inicial (embaixo ficariam sob a barra de ferramentas) */
    [["bench/RESULTADOS.md", "Resultados dos benchmarks", 0, 0], ["bench/hard/FUNIL.md", "Funil das tarefas difíceis", 1, 0], ["docs/RELATORIO-TCC.md", "Relatório do TCC", 2, 220]].forEach((d) => {
      const pg = mdPage(d[0], d[1], 1170 + d[2] * 290, 800, d[3]); if (pg) items.push(pg);
    });

    /* bloco 4: referências visuais soltas (as outras ficam na pasta) */
    const loose = ["05-whiteboard-geral.png", "08-arquitetura-cubos.png", "09-fluxo-agentes.png", "13-personagens-blobs-olhos.png"].filter((x) => refNames.includes(x));
    loose.forEach((nm, i) => items.push(photo(nm, 1640 + (i % 2) * 210, 20 + Math.floor(i / 2) * 135, 190)));

    /* pasta com todas as referências */
    const folders = [];
    if (refNames.length) {
      folders.push({ id: "pst-01", codigo: "PST-01", titulo: "Referências visuais", sw: 176, bx: 1680, by: 340, ox: 0, oy: 0, capa: 2, tint: "blue", items: refNames.map((nm) => photo(nm, 0, 0, 170, true)) });
    }
    /* enquadramento inicial: pan é o ponto do mundo no canto da tela, então a origem fica a 440 px da esquerda e 72 px do topo,
       abaixo da barra e à direita do chat flutuante, que abre junto com o whiteboard; os títulos da fileira dos estudos
       ficam acima do controle de zoom também em janelas de 680 px de altura */
    return { v: 1, seeded: true, n: { idN: n + 10, folderN: folders.length, objN: 0, cnt: { doc: 3, note: 3, photo: 8, text: 0, copy: 0 } }, pan: { x: -800, y: -130 }, z: 0.55, items, folders, objs: [] };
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
