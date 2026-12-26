/* Armes: DiagramEmbed. Reaproveita o diagram-kit (components/diagrams) para dois usos:
   - prévia silenciosa "estilo vídeo/gif" (interactive:false): renderizada de verdade, com movimento leve, sem interação;
   - diagrama completo e interativo (interactive:true) e um modal que o mostra em tela grande.
   Quem usa só inclui este arquivo: o kit, o CSS e os scripts de apoio são carregados daqui, sob demanda.
   API: DiagramEmbed.mount(el, diagram, opts) -> { el, viewer, destroy(), setPaused(p), fit() }
        DiagramEmbed.modal(diagram, { onClose, onAsk, onSelect }) -> { close(), el }
        DiagramEmbed.sample(kind) | .kinds | .ready
   diagram = { id, title, kind: 'architecture'|'flow'|'graph', data? } (data = JSON da IA). Sem data nenhuma: exemplo pequeno do TIPO do projeto
   (AppData.get(projectId).kind: web, mobile, hardware) ou, sem projeto, o exemplo do Armes. Com data inválida (sem lista de nós): aviso "não tem dados".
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
      { id: "new", label: "Novo projeto", sub: "/novo", desc: "Escolha do tipo: Aplicativo Web, Mobile ou Hardware. O tipo define as plataformas iniciais.", screen: { blocks: [{ k: "title" }, { k: "cards", n: 3 }, { k: "button", id: "btn-go" }] } },
      { id: "quiz", label: "Questionário", sub: "/projeto/perguntas", desc: "Uma pergunta por vez, em cartões. As respostas definem escopo, vibe e arquitetura.", screen: { blocks: [{ k: "progress" }, { k: "title" }, { k: "text" }, { k: "chips", n: 3 }, { k: "button", id: "btn-next" }] } },
      { id: "arch", label: "Arquitetura", sub: "/projeto/arquitetura", desc: "O diagrama de cubos que a IA desenha. Dá para selecionar uma parte e perguntar sobre ela.", screen: { blocks: [{ k: "title" }, { k: "graph" }, { k: "text" }, { k: "button", id: "btn-ok" }] } },
      { id: "flow", label: "Flow do app", sub: "/projeto/flow", desc: "Esta própria visão: as telas do aplicativo e como o usuário passa de uma para outra.", screen: { blocks: [{ k: "title" }, { k: "hero" }, { k: "list", n: 2 }, { k: "button", id: "btn-ok" }] } },
      { id: "harness", label: "Harness", sub: "/projeto/execucao", desc: "Mostra os agentes trabalhando, quantos já terminaram e em que fase do plano estamos.", screen: { blocks: [{ k: "tabs" }, { k: "list", n: 4 }, { k: "progress" }, { k: "button", soft: true, id: "btn-agentes" }] } }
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
  /* papéis da simulação: no exemplo do Armes o papel é o próprio id; nos exemplos por tipo de projeto cada papel tem um id próprio */
  const SIM_IDS = ["plan", "approve", "par", "api", "ui", "docs", "join", "check", "fix", "end"];
  const IDENT = SIM_IDS.reduce((m, r) => { m[r] = r; return m; }, {});
  const stepsFor = (map) => STEPS.map((s) => s.map(([r, st]) => [(map && map[r]) || r, st]));

  function sample(kind) { const k = KINDS[kind] ? kind : kind === "app-flow" ? "flow" : "architecture"; return clone(SAMPLES[k]); }

  /* ───────── exemplos por tipo de projeto ─────────
     Quando o diagrama NÃO traz `data`, o exemplo fala do tipo do projeto (web, mobile, hardware) em vez do próprio Armes:
     pequeno (5 a 8 nós), nomes em português e o nome do projeto no título. O grafo usa os mesmos papéis do exemplo do Armes
     (plan, approve, par, api, ui, docs, join, check, fix, end), cada um com o seu id, para a simulação continuar valendo. */
  const nd = (id, type, label, sub, desc, extra) => Object.assign({ id, type, label, sub, desc }, extra || {});
  const ed = (from, to, label, extra) => Object.assign({ from, to, label }, extra || {});
  const sc = (id, label, sub, desc, blocks) => ({ id, label, sub, desc, screen: { blocks } });
  const PLAN_EDGES = [["plan", "approve"], ["approve", "par"], ["par", "api"], ["par", "ui"], ["par", "docs"], ["api", "join"], ["ui", "join"], ["docs", "join"], ["join", "check"], ["check", "fix", "não"], ["fix", "check", "de novo"], ["check", "end", "sim"]];
  function planOf(key, name, P) {
    const id = (r) => (P.ids && P.ids[r]) || r, map = SIM_IDS.reduce((m, r) => { m[r] = id(r); return m; }, {});
    const t = (r, type, tier) => Object.assign({ id: id(r), type, label: P.labels[r], status: "pending" }, tier ? { tier, agentId: "ag-" + id(r) } : {});
    return {
      ids: map, agents: P.agents,
      data: {
        id: "graph-" + key, kind: "graph", title: "Plano de execução de " + name, runId: "run-demo-1",
        nodes: [t("plan", "task", "heavy"), t("approve", "approval"), t("par", "parallel"), t("api", "task", "medium"), t("ui", "task", "medium"), t("docs", "task", "light"), t("join", "join"), t("check", "route"), t("fix", "loop", "medium"), t("end", "end")],
        edges: PLAN_EDGES.map(([a, b, l]) => (l ? { from: id(a), to: id(b), label: l } : { from: id(a), to: id(b) }))
      }
    };
  }
  const SHARED_LABELS = { approve: "Aprovar o plano", par: "Dividir o trabalho", join: "Reunir resultados", fix: "Corrigir (até 3x)", end: "Concluir" };
  const PROJECT_SAMPLES = {
    web: {
      architecture: (name) => ({ data: {
        id: "arch-web", kind: "architecture", title: "Arquitetura de " + name,
        nodes: [
          nd("browser", "client", "Navegador", "front-end", "O que a pessoa vê e usa: páginas, formulários e botões. Só fala com a API, nunca direto com o banco."),
          nd("api", "api", "API", "regras do negócio", "Recebe os pedidos do navegador, aplica as regras e responde. É o nó que todo fluxo atravessa.",
            { accent: "violet", detail: { title: "POST /api/pedidos", lines: ["{ \"itens\": [ … ],", "  \"entrega\": \"retirada\" }"], side: "br" } }),
          nd("auth", "service", "Autenticação", "login e sessão", "Confere quem está entrando e guarda a sessão. A API só atende quem passou por aqui."),
          nd("db", "db", "Banco de dados", "dados do projeto", "Guarda o que precisa durar: contas, itens e pedidos. Só a API lê e grava aqui."),
          nd("pay", "external", "Pagamento", "serviço externo", "Serviço que cobra e confirma o pagamento. A API pede a cobrança e espera o aviso de volta."),
          nd("mail", "queue", "Fila de avisos", "e-mail e notificações", "Segura os avisos que saem do site, para um e-mail lento não atrasar a resposta da página.")
        ],
        edges: [ed("browser", "api", "requisição HTTPS", { flow: true }), ed("api", "auth", "confere o login"), ed("api", "db", "lê e grava", { flow: true }), ed("api", "pay", "cobra", { flow: true }), ed("api", "mail", "enfileira avisos")]
      } }),
      flow: (name) => ({ data: {
        id: "flow-web", kind: "flow", title: "Fluxo de telas de " + name,
        nodes: [
          sc("home", "Início", "/", "A primeira tela: apresenta o site e leva para o que a pessoa veio fazer.", [{ k: "title" }, { k: "hero" }, { k: "chips", n: 3 }, { k: "button", id: "btn-start" }]),
          sc("list", "Lista de itens", "/itens", "Os itens em grade, com filtros no topo. Tocar num item abre o detalhe.", [{ k: "title" }, { k: "chips", n: 3 }, { k: "tiles", n: 4, id: "tiles" }]),
          sc("detail", "Detalhe do item", "/itens/:id", "Foto grande, descrição e o botão de adicionar ao carrinho.", [{ k: "hero" }, { k: "title" }, { k: "text" }, { k: "button", id: "btn-add" }]),
          sc("cart", "Carrinho", "/carrinho", "O que a pessoa escolheu até agora, com o total e o botão de finalizar.", [{ k: "title" }, { k: "list", n: 3 }, { k: "progress" }, { k: "button", id: "btn-pay" }]),
          sc("pay", "Pagamento", "/pagamento", "Escolha da forma de pagar e confirmação dos dados.", [{ k: "title" }, { k: "cards", n: 2 }, { k: "text" }, { k: "button", id: "btn-confirm" }]),
          sc("done", "Confirmação", "/pedido", "Mostra que deu certo e para onde ir em seguida.", [{ k: "title" }, { k: "text" }, { k: "list", n: 2 }, { k: "button", soft: true, id: "btn-back" }])
        ],
        edges: [
          ed("home", "list", "Ver os itens", { gesture: "tap", fromHot: "btn-start", main: true }), ed("list", "detail", "Abrir um item", { gesture: "tap", fromHot: "tiles", main: true }),
          ed("detail", "cart", "Adicionar", { gesture: "tap", fromHot: "btn-add", main: true }), ed("cart", "pay", "Finalizar", { gesture: "tap", fromHot: "btn-pay", main: true }),
          ed("pay", "done", "Confirmar", { gesture: "hold", fromHot: "btn-confirm", main: true }), ed("cart", "list", "Continuar vendo", { gesture: "swipe-right" })
        ],
        groups: [{ id: "compra", label: "Compra", members: ["detail", "cart", "pay"] }]
      } }),
      graph: (name) => planOf("web", name, {
        ids: { ui: "front" },
        labels: Object.assign({ plan: "Planejar", api: "Construir a API", ui: "Construir as telas", docs: "Atualizar os docs", check: "Testes passam?" }, SHARED_LABELS),
        agents: {
          plan: { name: "Planejador", role: "plan", cost: 0.082, out: "Plano em 3 frentes: telas, API e documentação. As telas dependem da API; a documentação só muda se o contrato mudar." },
          api: { name: "Construtor de API", role: "implement", cost: 0.041, out: "Criou as rotas e os tipos das respostas. Sem mudança em contratos que já existiam." },
          ui: { name: "Construtor de telas", role: "implement", cost: 0.036, out: "Montou as telas com lista e formulário, e os estados vazio e erro." },
          docs: { name: "Redator", role: "docs", cost: 0.006, out: "Dispensado: nenhum contrato mudou, então não há o que documentar." },
          fix: { name: "Corretor", role: "fix", cost: 0.028, out: "Ajustou o estado vazio da lista e rodou os testes de novo." }
        }
      })
    },
    mobile: {
      architecture: (name) => ({ data: {
        id: "arch-mobile", kind: "architecture", title: "Arquitetura de " + name,
        nodes: [
          nd("store", "external", "Loja de apps", "Google Play e App Store", "Onde o app é publicado e atualizado. Não participa do uso diário, só da entrega."),
          nd("app", "client", "Aplicativo", "no celular", "O app instalado no aparelho. Guarda tudo no próprio celular e só sincroniza quando há rede."),
          nd("local", "db", "Armazenamento local", "no aparelho", "Guarda os registros no celular, para o app funcionar sem internet. O que mudou é enviado à API quando a rede volta."),
          nd("api", "api", "API", "sincronização", "Recebe o que mudou no aparelho, confere e devolve o que mudou nos outros.",
            { accent: "violet", detail: { title: "POST /api/sincronizar", lines: ["{ \"desde\": \"2026-12-01\",", "  \"registros\": [ … ] }"], side: "br" } }),
          nd("db", "db", "Banco de dados", "na nuvem", "A cópia de referência dos dados. Quem troca de celular recupera tudo daqui."),
          nd("push", "queue", "Notificações", "push", "Avisa o aparelho de algo novo, mesmo com o app fechado. Passa pelos serviços do Android e do iOS.")
        ],
        edges: [ed("store", "app", "instala e atualiza"), ed("app", "local", "grava no aparelho", { flow: true }), ed("app", "api", "sincroniza", { flow: true }), ed("api", "db", "grava", { flow: true }), ed("api", "push", "dispara o aviso")]
      } }),
      flow: (name) => ({ data: {
        id: "flow-mobile", kind: "flow", title: "Fluxo de telas de " + name,
        nodes: [
          sc("splash", "Abertura", "/abertura", "A primeira tela do app: logo e uma frase curta. Um toque leva para a entrada.", [{ k: "hero" }, { k: "title" }, { k: "text" }, { k: "button", id: "btn-go" }]),
          sc("login", "Entrar", "/entrar", "Entrar com e-mail ou criar a conta. Dá para pular e usar sem conta.", [{ k: "title" }, { k: "cards", n: 2 }, { k: "text" }, { k: "button", id: "btn-login" }]),
          sc("home", "Início", "/inicio", "O resumo do dia e os últimos registros. O botão grande cria um registro novo.", [{ k: "title" }, { k: "tiles", n: 2, id: "tiles" }, { k: "list", n: 2 }, { k: "button", id: "btn-new" }]),
          sc("new", "Novo registro", "/registro/novo", "Formulário curto, pensado para preencher com uma mão só.", [{ k: "title" }, { k: "cards", n: 2 }, { k: "chips", n: 3 }, { k: "button", id: "btn-save" }]),
          sc("history", "Histórico", "/historico", "Todos os registros em lista, do mais novo para o mais antigo.", [{ k: "title" }, { k: "tabs" }, { k: "list", n: 4 }]),
          sc("settings", "Ajustes", "/ajustes", "Conta, lembretes e tema do app.", [{ k: "title" }, { k: "list", n: 3 }, { k: "button", soft: true, id: "btn-out" }])
        ],
        edges: [
          ed("splash", "login", "Começar", { gesture: "tap", fromHot: "btn-go", main: true }), ed("login", "home", "Entrar", { gesture: "tap", fromHot: "btn-login", main: true }),
          ed("home", "new", "Novo registro", { gesture: "tap", fromHot: "btn-new", main: true }), ed("new", "history", "Salvar", { gesture: "tap", fromHot: "btn-save", main: true }),
          ed("home", "settings", "Abrir ajustes", { gesture: "swipe-left" }), ed("history", "home", "Voltar", { gesture: "swipe-right" })
        ]
      } }),
      graph: (name) => planOf("mobile", name, {
        ids: { ui: "app", docs: "store" },
        labels: Object.assign({ plan: "Planejar", api: "Construir a API", ui: "Construir o app", docs: "Preparar a loja", check: "Testes passam?" }, SHARED_LABELS),
        agents: {
          plan: { name: "Planejador", role: "plan", cost: 0.079, out: "Plano em 3 frentes: telas do app, API e publicação. O app só chama a API quando há rede; o resto funciona sem conexão." },
          api: { name: "Construtor de API", role: "implement", cost: 0.039, out: "Criou as rotas de sincronização e o tipo de cada registro." },
          ui: { name: "Construtor de telas", role: "implement", cost: 0.044, out: "Montou as telas de entrada, início e histórico, com os estados vazio e sem conexão." },
          docs: { name: "Redator", role: "docs", cost: 0.007, out: "Dispensado por enquanto: textos e capturas da loja de apps só entram na entrega." },
          fix: { name: "Corretor", role: "fix", cost: 0.026, out: "Ajustou o estado sem conexão e rodou os testes no emulador de novo." }
        }
      })
    },
    hardware: {
      architecture: (name) => ({ data: {
        id: "arch-hardware", kind: "architecture", title: "Arquitetura de " + name,
        nodes: [
          nd("power", "service", "Alimentação", "bateria e regulador", "Entrega a tensão certa para a placa. Se ela cai, o microcontrolador reinicia antes de enviar a leitura."),
          nd("sensor", "service", "Sensor", "temperatura e umidade", "Mede o ambiente e entrega o valor ao microcontrolador. Só mede quando o microcontrolador pede.", { icon: "eye" }),
          nd("mcu", "service", "Microcontrolador", "firmware", "Roda o firmware: lê o sensor, decide se passou do limite e manda o resultado pelo rádio. Dorme entre as medições para poupar bateria.",
            { icon: "code", accent: "violet", detail: { title: "Leitura enviada", lines: ["{ \"temp\": 24.5,", "  \"umid\": 61 }"], side: "br" } }),
          nd("radio", "service", "Rádio Wi-Fi", "envio das leituras", "Leva a leitura até a internet. É o que mais gasta bateria, então só liga na hora de enviar.", { icon: "link" }),
          nd("cloud", "external", "Servidor", "recebe e guarda", "Recebe as leituras, guarda o histórico e dispara o aviso quando passa do limite."),
          nd("app", "client", "Aplicativo", "no celular", "Mostra as leituras e os alertas, e deixa mudar o limite sem mexer na placa.")
        ],
        edges: [ed("power", "mcu", "alimenta"), ed("sensor", "mcu", "leitura", { flow: true }), ed("mcu", "radio", "envia", { flow: true }), ed("radio", "cloud", "Wi-Fi", { flow: true }), ed("cloud", "app", "avisa", { flow: true })]
      } }),
      flow: (name) => ({ data: {
        id: "flow-hardware", kind: "flow", title: "Fluxo do aplicativo de " + name,
        nodes: [
          sc("pair", "Parear a placa", "/parear", "Liga o app à placa pela primeira vez, lendo o código que ela mostra.", [{ k: "hero" }, { k: "title" }, { k: "text" }, { k: "button", id: "btn-pair" }]),
          sc("panel", "Painel de leituras", "/painel", "As medidas de agora, com o nível da bateria e a força do sinal.", [{ k: "title" }, { k: "tiles", n: 2, id: "tiles" }, { k: "progress" }, { k: "button", soft: true, id: "btn-hist" }]),
          sc("history", "Histórico", "/historico", "Como as medidas variaram ao longo das horas e dos dias.", [{ k: "title" }, { k: "graph" }, { k: "list", n: 3 }]),
          sc("alerts", "Alertas", "/alertas", "Os avisos enviados quando uma medida passou do limite.", [{ k: "title" }, { k: "list", n: 4 }, { k: "button", id: "btn-limit" }]),
          sc("limits", "Limites", "/limites", "Onde se escolhe a partir de qual valor o app deve avisar.", [{ k: "title" }, { k: "cards", n: 2 }, { k: "text" }, { k: "button", id: "btn-save" }])
        ],
        edges: [
          ed("pair", "panel", "Parear", { gesture: "tap", fromHot: "btn-pair", main: true }), ed("panel", "history", "Ver o histórico", { gesture: "tap", fromHot: "btn-hist", main: true }),
          ed("history", "alerts", "Abrir os alertas", { gesture: "swipe-left", main: true }), ed("alerts", "limits", "Mudar o limite", { gesture: "tap", fromHot: "btn-limit", main: true }),
          ed("limits", "panel", "Salvar", { gesture: "tap", fromHot: "btn-save" })
        ]
      } }),
      graph: (name) => planOf("hardware", name, {
        ids: { api: "schem", ui: "firmware" },
        labels: Object.assign({ plan: "Planejar a placa", api: "Desenhar a placa", ui: "Escrever firmware", docs: "Guia de montagem", check: "Medidas conferem?" }, SHARED_LABELS),
        agents: {
          plan: { name: "Planejador", role: "plan", cost: 0.085, out: "Plano em 3 frentes: esquemático, firmware e documentação de montagem. O firmware depende dos pinos que o esquemático escolher." },
          api: { name: "Projetista da placa", role: "implement", cost: 0.052, out: "Ligou o sensor, o microcontrolador e a alimentação, e conferiu os níveis de tensão." },
          ui: { name: "Construtor de firmware", role: "implement", cost: 0.047, out: "Escreveu a leitura do sensor e o envio pelo Wi-Fi, dormindo entre as medições." },
          docs: { name: "Redator", role: "docs", cost: 0.006, out: "Dispensado: a lista de peças não mudou, então não há o que atualizar." },
          fix: { name: "Corretor", role: "fix", cost: 0.031, out: "Ajustou o intervalo de leitura e rodou os testes na bancada de novo." }
        }
      })
    }
  };

  /* ───────── o que o kit pode desenhar ─────────
     Higiene do JSON antes do kit: `nodes` só com objetos de id (texto) único, `edges` só com `from` e `to` que existem,
     grupos só com membros que existem. O resto (rótulo, tipo, status…) o próprio kit já tolera. */
  const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
  const sid = (v) => (typeof v === "string" && v ? v : typeof v === "number" && isFinite(v) ? String(v) : null);
  function tidy(r) {
    const seen = new Set(), nodes = [];
    (Array.isArray(r.nodes) ? r.nodes : []).forEach((n) => { const id = isObj(n) ? sid(n.id) : null; if (id == null || seen.has(id)) return; seen.add(id); nodes.push(n.id === id ? n : Object.assign({}, n, { id })); });
    const edges = [];
    (Array.isArray(r.edges) ? r.edges : []).forEach((e) => { if (!isObj(e)) return; const a = sid(e.from), b = sid(e.to); if (a != null && b != null && seen.has(a) && seen.has(b)) edges.push(e.from === a && e.to === b ? e : Object.assign({}, e, { from: a, to: b })); });
    r.nodes = nodes; r.edges = edges;
    r.groups = (Array.isArray(r.groups) ? r.groups : []).filter(isObj).map((g) => Object.assign({}, g, { members: (Array.isArray(g.members) ? g.members : []).filter((m) => seen.has(m)) })).filter((g) => g.members.length);
    return r;
  }
  const validKind = (k) => !!KINDS[k] || k === "app-flow";
  const EMPTY_MSG = "Este diagrama não tem dados para desenhar.";

  /* projeto de quem está olhando: a rota é a fonte de verdade; depois o que o app declarou */
  function projectIdOf(diagram, opts) {
    const m = /#\/p\/([^/?#]+)/.exec(location.hash || "");
    return (opts && opts.projectId) || (diagram && diagram.projectId) || (m && decodeURIComponent(m[1])) || (global.AppData && global.AppData.current) || null;
  }
  /* moldura padrão das telas do fluxo pelo tipo do projeto: web → navegador; mobile e hardware → celular */
  function deviceFor(diagram, opts) {
    if (opts && opts.device) return opts.device;
    const AD = global.AppData; let p = null;
    try { const pid = projectIdOf(diagram, opts); p = AD && pid && AD.get ? AD.get(pid) : null; } catch (e) { p = null; }
    return p && p.kind === "web" ? "browser" : "phone";
  }
  function projectSample(k, diagram, opts) {
    if (opts && opts.generic) return null;
    const AD = global.AppData; let p = null;
    try { const pid = projectIdOf(diagram, opts); p = AD && pid && AD.get ? AD.get(pid) : null; } catch (e) { p = null; }
    const make = p && PROJECT_SAMPLES[p.kind] && PROJECT_SAMPLES[p.kind][k];
    return make ? make(String(p.name || "o projeto").replace(/\s+/g, " ").trim()) : null;
  }

  /* o JSON que o kit entende: `data` > o próprio diagrama (se já traz nós) > exemplo do tipo do projeto (só sem `data` nenhuma).
     `data` presente mas sem uma lista `nodes` (nula, vazia, texto…) NÃO vira exemplo: devolve { empty: true } e quem chama mostra o aviso.
     Devolve { raw, ids, agents }: ids = papel da simulação -> id do nó; agents = agentes de mentira do grafo. */
  function resolve(diagram, opts) {
    const k = kindOf(diagram), d = isObj(diagram) ? diagram : null;
    let r = null, ex = null;
    if (d && d.data !== undefined) r = isObj(d.data) && Array.isArray(d.data.nodes) ? d.data : null;
    else if (d && Array.isArray(d.nodes)) r = d;
    else if (d && validKind(d.kind)) { ex = projectSample(k, d, opts); r = ex ? ex.data : sample(k); }
    if (!r) return { empty: true };
    try { r = tidy(clone(r)); } catch (e) { return { empty: true }; }
    r.kind = KINDS[k].internal;
    if (r.kind === "app-flow" && !["phone", "browser", "desktop"].includes(r.device)) r.device = deviceFor(diagram, opts);
    return { raw: r, ids: ex && ex.ids || IDENT, agents: ex && ex.agents || AGENTS };
  }

  /* ───────── mount ───────── */
  function mount(host, diagram, opts) {
    opts = Object.assign({ interactive: false, fit: true }, opts || {});
    diagram = isObj(diagram) ? diagram : {};
    const kind = kindOf(diagram), title = typeof diagram.title === "string" && diagram.title ? diagram.title : KINDS[kind].label;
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
      try {
        const src = resolve(diagram, opts);
        if (src.empty || (!opts.interactive && !src.raw.nodes.length)) { inst.empty = true; wait.textContent = EMPTY_MSG; el.appendChild(wait); return; }   /* sem dados: aviso claro, nunca o exemplo de outro projeto */
        opts.interactive ? live(inst, stage, diagram, kind, opts, cleanups, src) : preview(inst, stage, diagram, kind, opts, cleanups, src);
      }
      catch (err) { console.error("[DiagramEmbed]", err); while (cleanups.length) { try { cleanups.pop()(); } catch (e) { /* ok */ } } if (inst.viewer) { try { inst.viewer.destroy(); } catch (e) { /* ok */ } inst.viewer = null; } stage.textContent = ""; wait.textContent = "Não foi possível desenhar este diagrama."; el.appendChild(wait); }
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
  function preview(inst, stage, diagram, kind, opts, cleanups, src) {
    const D = global.ArmesDiagram, still = reduce();
    const raw = src.raw, steps = stepsFor(src.ids);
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
      if (still) { for (let s = 0; s < 6; s++) apply(steps[s]); }
      else tick = () => { if (i >= steps.length + 2) { i = 0; reset(); } else if (i < steps.length) apply(steps[i]); i++; };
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
  function live(inst, stage, diagram, kind, opts, cleanups, src) {
    const D = global.ArmesDiagram, AD = global.AppData, h = D.h;
    const raw = src.raw, internal = KINDS[kind].internal, dId = diagram.id || kind;
    const map = src.ids, steps = stepsFor(map), agents = src.agents, roleOf = (id) => SIM_IDS.find((r) => map[r] === id);
    const simOk = (r) => SIM_IDS.every((role) => r.nodes.some((n) => n.id === map[role]));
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
      /* pedido ao chat: quem escuta (a casca) abre o chat se estiver fechado e põe os itens como contexto; sem ouvinte nada acontece */
      const items = ids.map(refOf);
      if (AD && pid && AD.emit) AD.emit("ask-chat", { projectId: pid, items, source, diagramId: diagram.id || null, diagramTitle: diagram.title || KINDS[kind].label });
      if (opts.onAsk) opts.onAsk(ids, items); else focusComposer();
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
    const describe = () => { if (kind === "graph") return; v.nodes.forEach((b) => { const n = b.n; if (!n || !n.desc) return; b.g.setAttribute("aria-description", n.desc); b.g.querySelectorAll(":scope > title").forEach((t) => t.remove()); }); };   // a descrição aparece no tooltip do kit (data-tip), sem o <title> nativo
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
    const agentOf = (n) => agents[roleOf(n.id)] || (n.agentId ? { name: "Agente de " + n.label.toLowerCase(), role: n.type, cost: 0.03, out: "Trabalho de “" + n.label + "” registrado pelo agente." } : null);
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

      let startRaw = clone(baseRaw), r = startRaw, step = 0, playing = false, timer = null, stopped = null, canSim = !hasStatus && simOk(raw), paused = false;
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
          bStep.disabled = !!w || !!stopped || step >= steps.length; bPlay.disabled = !!w || !!stopped || step >= steps.length;
          bPlay.innerHTML = D.iconSvg(playing ? "pause" : "play") + "<span>" + (playing ? "Pausar" : "Reproduzir") + "</span>"; bStep.innerHTML = D.iconSvg("step") + "<span>Passo</span>"; bReset.innerHTML = D.iconSvg("reset") + "<span>Reiniciar</span>";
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
        if (stopped || step >= steps.length) return halt();
        if (force !== true && waiting()) return;
        steps[step].forEach(([id, s]) => setStatus(id, s)); step++;
        if (step >= steps.length) halt();
        refresh();
      }
      const go = () => { if (timer || paused) return; playing = true; timer = setInterval(() => advance(), 1100); renderSummary(); };
      sim = {
        decide(kindOf) {
          const w = waiting(); if (!w) return;
          if (kindOf === "approve") { advance(true); go(); }
          else if (kindOf === "reject") { setStatus(w.id, "error"); stopped = "Plano rejeitado (POST /api/decision reject, simulado). A execução parou."; halt(); refresh(); }
          else { setStatus(w.id, "pending"); setStatus(map.plan, "running"); step = 1; refresh(); }
        },
        stop() { const n = r.nodes.find((x) => x.status === "running"); if (!n) return; stopped = "Parado por você (POST /api/stop, simulado)."; setStatus(n.id, "error"); halt(); refresh(); },
        /* JSON editado na aba da IA: vira o novo ponto de partida */
        adopt(newRaw) { startRaw = clone(newRaw); canSim = !startRaw.nodes.some((n) => n.status && n.status !== "pending") && simOk(startRaw); begin(false); },
        pause(p) { paused = p; if (p) { clearInterval(timer); timer = null; } else if (playing && !timer) { timer = setInterval(() => advance(), 1100); } }
      };
      /* começa no ponto em que o harness pede a sua decisão: dá para ver o nó esperando, abrir a gaveta e aprovar */
      function begin(animate) {
        halt(); stopped = null; step = 0; r = clone(startRaw);
        if (canSim) { steps[0].concat(steps[1]).forEach(([id, s]) => setStatus(id, s)); step = 2; }
        spec = D.normalize(r, "graph").spec; redraw(spec, animate); v.touched = false; v.fit(false); panel.update(r); renderSummary(); renderDrawer();
      }
      bPlay.addEventListener("click", () => (playing ? halt() : go())); bStep.addEventListener("click", () => { halt(); advance(); }); bReset.addEventListener("click", () => begin(true));
      act.append(bPlay, bStep, bReset);
      r = clone(startRaw);
      if (canSim) { steps[0].concat(steps[1]).forEach(([id, s]) => setStatus(id, s)); step = 2; }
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
    opts = opts || {}; diagram = isObj(diagram) ? diagram : {};
    const kind = kindOf(diagram), title = typeof diagram.title === "string" && diagram.title ? diagram.title : KINDS[kind].label, id = "dge-m" + ++MID;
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
     primeira prévia no chat não pagar isso, o kit monta as três espécies, uma por vez, num canto da tela, atrás do app e com 2% de opacidade
     (aria-hidden, inert, sem ponteiro) quando o app está ocioso, e por fim uma aba interativa de arquitetura em tamanho cheio. Medido: primeira
     prévia de arquitetura 133 ms -> 17 ms; primeira mensagem do chat com diagrama (prévia + aba) 83 ms -> 34 ms no pior quadro. */
  let warmDone; const warmup = new Promise((res) => { warmDone = res; });
  function warm() {
    if (document.hidden) { warmDone(false); return; }
    /* a camada fica ATRÁS da tela (z-index negativo, sob o fundo opaco do app), não por cima: com 2% de opacidade e z-index máximo ela
       aparecia como um fantasma sobre a interface. inert + aria-hidden: os botões do diagrama de aquecimento não recebem Tab nem clique. */
    const host = document.createElement("div"); host.setAttribute("aria-hidden", "true"); host.setAttribute("data-dge-warm", ""); host.inert = true;
    host.style.cssText = "position:fixed;right:4px;bottom:4px;width:200px;height:120px;opacity:.02;pointer-events:none;z-index:-1;overflow:hidden;contain:strict";
    document.body.appendChild(host);
    const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
    (async () => {
      for (const k of ["architecture", "flow", "graph"]) {
        const box = document.createElement("div"); box.style.cssText = "width:100%;height:100%"; host.appendChild(box);
        const inst = mount(box, { id: "dge-warm-" + k, kind: k, title: "" }, { interactive: false, fit: true, generic: true });
        for (let i = 0; i < 40 && !inst.viewer; i++) await frame();
        await frame(); await frame(); await new Promise((r) => setTimeout(r, 120));
        inst.destroy(); box.remove();
      }
      /* a aba interativa é grande (cerca de 950 x 800): a primeira pintura nesse tamanho é a mais cara (100 ms), então ela entra também */
      host.style.width = "951px"; host.style.height = "640px";
      const big = document.createElement("div"); big.style.cssText = "width:100%;height:100%"; host.appendChild(big);
      const live = mount(big, { id: "dge-warm-live", kind: "architecture", title: "" }, { interactive: true, fit: true, generic: true });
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
