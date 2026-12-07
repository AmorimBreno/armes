/* Armes · seed: estrutura do projeto "Armes" (o próprio harness) como exemplo real.
   Fatos, números e datas vêm do repositório (README, HANDOFF*, DIVISAO-CONTAS, docs/, bench/). Nada inventado:
   o que o repositório não registra ficou de fora. Formato: o de app-data.js (projeto, bancadas, etapas, mensagens).
   Mensagens: from "me" (Breno) ou "ai" (orquestrador), como global-chat.js lê. Diagramas: ids combinados com o seed de diagramas. */
(function (g) {
  const S = (g.ArmesSeed = g.ArmesSeed || {});
  const P = "armes";

  /* etapas de uma bancada: as primeiras `done` estão feitas, o resto falta */
  const etapas = (done, nomes) => nomes.map((t, i) => ({ t, done: i < done }));
  const bancada = (id, name, short, icon, state, done, nomes, extra) => Object.assign({
    id, name, short, icon, state, progress: { done, total: nomes.length },
    steps: etapas(done, nomes), agents: [], decisions: [], files: [], diagrams: []
  }, extra);
  const d = (id, title, kind, ai) => (ai ? { id, title, kind, ai: true } : { id, title, kind });
  const ref = (id, benchId) => ({ id, benchId, projectId: P });

  const benches = [
    bancada("nucleo", "Núcleo e API", "Núcleo", "server", "done", 8, [
      "Protótipo: núcleo, Commander e workflow de 2 fases",
      "Servidor HTTP com eventos por SSE",
      "Log SQLite em WAL e reconstrução pelo log",
      "Reabrir o app sem refazer o plano",
      "Sessões, retomada e fila de mensagens (T16)",
      "Ferramentas no app: nó task com tools (L1)",
      "Permissão ask pela API (/api/permission)",
      "Contrato do núcleo para a UI (docs/NUCLEO.md)"
    ], {
      decisions: [
        { q: "Onde roda o núcleo?", a: "Dentro do processo principal do Electron, por HTTP em 127.0.0.1" },
        { q: "Como a tela recebe os eventos?", a: "SSE para eventos e POST para comandos, sem IPC nem preload" },
        { q: "Qual banco de dados?", a: "node:sqlite em WAL, para não recompilar módulo nativo no Electron" },
        { q: "Que versão do Electron?", a: "Fixada em 45.3.1: a 45.6.0 é bloqueada pelo Smart App Control" },
        { q: "Como o contrato muda?", a: "Só de forma aditiva dentro do mesmo protocol (hoje 1)" }
      ],
      files: ["src/server/server.ts", "src/server/main.ts", "src/core/session.ts", "src/core/types.ts", "src/core/llm.ts", "src/cli.ts", "test/session.test.ts", "workflows/plan-and-implement.yaml", "DIVISAO-CONTAS.md", "README.md"],
      diagrams: [d("d-armes-camadas", "Camadas do aplicativo", "architecture", true), d("d-armes-nucleo", "Núcleo: HTTP, SSE e log de eventos", "architecture")]
    }),

    bancada("harness", "Harness engineering", "Harness", "bench", "running", 7, [
      "Cache com prefixo estável (T1)",
      "Roteador leve-primeiro (T2)",
      "Cascata única runCascade (T3, T7)",
      "Regras de parada e detector de repetição",
      "Funil de verificação (T4)",
      "Verificador v2 com fuzz gerado (T8)",
      "Motor de grafo e validador (T9)",
      "Subagentes e junção (T10)",
      "Ablação de cada técnica (T11)",
      "Memória do projeto: CLAUDE.md (L2)"
    ], {
      agents: [
        { id: "ar-h1", color: "orange", state: "working", task: "Subagentes e junção (runMulti)" },
        { id: "ar-h2", color: "blue", state: "thinking", task: "Planejando a ablação (T11)" }
      ],
      decisions: [
        { q: "Em que nível o Commander começa?", a: "No mais barato (light-first); só arquitetura e planejamento pulam para o pesado" },
        { q: "Por que não usar o classificador?", a: "A AUC dele entre fáceis e difíceis é 0,50: não separa" },
        { q: "Onde vai o bloco dinâmico do prompt?", a: "Dentro do histórico, no fim, para o prefixo se repetir e o cache ler" },
        { q: "Qual regra de parada manda?", a: "O detector de repetição; limites fixos só como rede de segurança" },
        { q: "A cascata com verificador é o padrão?", a: "Não: opt-in em plan-implement-cascade.yaml, porque o juiz de texto reprovava soluções corretas" },
        { q: "Motor de grafo próprio ou biblioteca?", a: "Próprio: YAML mais SQLite, 8 tipos de nó e ciclos sempre limitados" }
      ],
      files: ["src/commander/router.ts", "src/commander/cascade.ts", "src/commander/rules.ts", "src/agent/session.ts", "src/core/guard.ts", "src/core/loop/verifier.ts", "src/core/loop/funnel.ts", "src/core/loop/detectors.ts", "workflows/plan-implement-cascade.yaml", "armes.config.yaml", "docs/IMPLEMENTACAO.md", "test/cascade-step.test.ts"],
      diagrams: [d("d-armes-execucao", "Execução do harness: plano, cascata e verificação", "graph", true), d("d-armes-roteador-1", "Roteamento leve-primeiro (parte 1: nível inicial)", "flow"), d("d-armes-roteador-2", "Roteamento leve-primeiro (parte 2: cascata)", "flow")]
    }),

    bancada("provedores", "Provedores e permissões", "Segurança", "lock", "done", 8, [
      "Interface estreita de provedor (generate)",
      "Perfis: OpenRouter, Anthropic, OpenAI-compatível, Ollama e claude-cli",
      "Papel para modelo e fallback entre provedores",
      "Tabela de preços (pricing.yaml)",
      "Permissões allow, ask e deny por ferramenta (T5)",
      "Análise do bash e guarda de caminhos com realpath",
      "134 casos adversariais e 58 legítimos (T15)",
      "Protocolo ask com timeout que nega"
    ], {
      decisions: [
        { q: "Onde ficam as chaves de API?", a: "Só no ambiente: a config guarda o nome da variável e recusa campos com cara de chave" },
        { q: "Trocar de provedor no meio da medição?", a: "Fallback desligado por padrão: muda modelo e custo sem aviso" },
        { q: "As permissões são um sandbox?", a: "Não: é política estática, não isola o sistema operacional" },
        { q: "O que acontece se ninguém responde ao ask?", a: "Nega depois de 5 minutos" },
        { q: "Rede dentro do bash do agente?", a: "Desligada por padrão" }
      ],
      files: ["src/providers/chain.ts", "src/providers/index.ts", "src/providers/resolve.ts", "src/providers/pricing.yaml", "src/core/config.ts", "src/agent/permissions.ts", "src/agent/tools.ts", "test/permissions.test.ts", "docs/PERMISSOES.md", "docs/PROVEDORES.md"]
    }),

    bancada("estudos", "Estudos e benchmarks", "Estudos", "search", "waiting", 7, [
      "Linhas de base reais: Haiku, Sonnet e Opus",
      "Ablação das camadas de contexto (simulada)",
      "Medição do roteador: 115 tarefas",
      "Tarefas difíceis: 96 execuções reais",
      "Verificador, loops e parada: 14 tarefas",
      "Tarefas para multiagente m1 a m6 (T14)",
      "Relatório do TCC",
      "Comparação com o Claude Code: rodadas 1 a 3 (T18)",
      "Rodada final no PC: Pi e réplicas",
      "Resumo final de 1 página"
    ], {
      agents: [
        { id: "ar-e1", color: "brown", state: "working", task: "Consolidando as rodadas 1 a 3" },
        { id: "ar-e2", color: "violet", state: "waiting", task: "Aguardando sua resposta" }
      ],
      decisions: [
        { q: "Como contar o custo do Claude Code?", a: "Equivalente em API: a assinatura não cobra por token" },
        { q: "Erro de API conta como falha do modelo?", a: "Não: repete a execução e não conta" },
        { q: "E verificador corrigido depois do resultado?", a: "Declarado pós-hoc no relatório" },
        { q: "Como medir o multiagente?", a: "Toda tarefa em agente único e em multiagente, com o mesmo modelo e orçamento" },
        { q: "Primeiro benchmark da indústria?", a: "Aider polyglot, 30 exercícios com semente fixa" }
      ],
      files: ["bench/README.md", "bench/RESULTADOS.md", "bench/hard/RESULTADOS.md", "bench/hard/FUNIL.md", "bench/hard/funnel-eval.ts", "bench/loop/RESULTADOS.md", "bench/routing/RESULTADOS.md", "bench/experiments/ablation.ts", "HANDOFF.md", "HANDOFF-PROGRESSO.md"]
    }),

    bancada("interface", "Interface desktop", "Interface", "monitor", "running", 7, [
      "Tela Electron do protótipo (chat do Commander)",
      "Atalho de um clique no Windows (Armes.vbs)",
      "Casca Electron do design novo (protocolo armes://)",
      "Protótipo do app: chat, whiteboard e projetos",
      "Correções de qualidade das 6 áreas do app",
      "Ferramentas de teste e medição (smoke, perf, A/B)",
      "Fontes locais para abrir sem internet",
      "Ligar o app ao núcleo real (T21)",
      "Diálogo de permissão (ask) na UI",
      "Teste de interface: zero botão morto"
    ], {
      agents: [
        { id: "ar-i1", color: "orange", state: "working", task: "Ligando o chat aos eventos do núcleo" },
        { id: "ar-i2", color: "green", state: "working", task: "Rodando o smoke de todas as telas" }
      ],
      decisions: [
        { q: "Quantos chats com a IA?", a: "Um só, o chat global; o chefe do projeto saiu" },
        { q: "Que telas o app atende?", a: "Só desktop: 1920x1080 e 2560x1440, sem mobile" },
        { q: "Como o app abre?", a: "Por atalho de um clique, sem terminal" },
        { q: "De onde vêm as fontes?", a: "Locais (Geist, Geist Mono e Instrument Sans)" },
        { q: "Os dados do app já são reais?", a: "Ainda não: são de demonstração até o T21" }
      ],
      files: ["electron/main.ts", "ui/src/App.tsx", "ui/src/state.ts", "ui/src/main.tsx", "ui/index.html", "ui/vite.config.ts", "scripts/launch.mjs", "package.json"],
      diagrams: [d("d-armes-fluxo-uso", "Fluxo de uso: do projeto novo ao harness rodando", "flow", true), d("d-armes-fluxo-chat-1", "Fluxo do chat e dos agentes (parte 1: conversa e plano)", "flow"), d("d-armes-fluxo-chat-2", "Fluxo do chat e dos agentes (parte 2: implementar e verificar)", "flow")]
    }),

    bancada("design", "Design e front-end", "Design", "design", "running", 7, [
      "Entrevista e visão do Breno (T19)",
      "22 referências visuais",
      "Regras anti-slop e conflitos decididos",
      "Catálogo de componentes interativo (T20)",
      "Tipos de projeto com ilustração própria",
      "Tokens de pills e central de ferramentas",
      "Protótipo do app: chat, whiteboard e projetos",
      "Segunda revisão do Breno: sidebar, ferramentas e diagramas",
      "Aprovar cada tela antes do código de produção"
    ], {
      agents: [
        { id: "ar-d1", color: "orange", state: "working", task: "Ícones de pasta, imagem, arquivo e link" }
      ],
      decisions: [
        { q: "Qual o tema padrão?", a: "Claro quase branco, com o escuro completo como opção" },
        { q: "O que é uma bancada?", a: "Um modo: um harness menor dentro do app, não outro projeto" },
        { q: "Como mostrar o estado de um agente?", a: "Sem ponto colorido: texto, ícone ou o próprio personagem" },
        { q: "Como são os ícones?", a: "Sempre preenchidos e arredondados" },
        { q: "Como são os agentes na tela?", a: "Blobs de cores diferentes, expressão pelos olhos, um por agente em execução" },
        { q: "Ferramenta de mockup?", a: "HTML clicável em catálogo, não Figma" }
      ],
      files: ["docs/ui/VISAO-BRENO.md", "docs/ui/PERGUNTAS.md", "docs/ui/ANTI-SLOP.md", "docs/ui/BRIEF-CATALOGO.md", "referencias/LEIAME.md", "ui/mockups/index.html", "ui/mockups/_shared/tokens.css", "ui/src/styles.css"],
      diagrams: [d("d-armes-design", "Pipeline de design do front-end", "flow")]
    }),

    bancada("bancadas", "Bancadas de projeto", "Bancadas", "project", "idle", 0, [
      "Cliente MCP (L7), pré-requisito",
      "Bancada web e front-end (T25)",
      "Bancada de brainstorming e arquitetura (T26)",
      "Bancadas mobile e hardware (T27)"
    ], {
      decisions: [
        { q: "O que é uma bancada, no código?", a: "Só configuração do harness: skills, MCPs, workflow e verificador" },
        { q: "Quando as bancadas começam?", a: "Só depois de infraestrutura, comparação e interface medidas" }
      ]
    })
  ];

  S.estrutura = {
    id: P,
    name: "Armes",
    kind: "web",
    status: "running",
    summary: "Harness de agentes multimodelo: o Commander começa no modelo barato e só escala quando o verificador reprova, e cada técnica de economia precisa provar o ganho por ablação. Núcleo em TypeScript, app em Electron e um laboratório em bench/ que mede tudo.",
    createdAt: "há 5 dias",
    ctx: 68,
    cost: { total: 58.9, parts: [["Estudos e benchmarks", 54.97], ["Harness engineering", 3.93]] },
    benches,
    steps: [
      { n: "Escopo", s: "done" },
      { n: "Núcleo", s: "done", b: "nucleo" },
      { n: "Harness engineering", s: "now", b: "harness" },
      { n: "Estudos", s: "now", b: "estudos" },
      { n: "Design", s: "now", b: "design" },
      { n: "Interface", s: "now", b: "interface" },
      { n: "Bancadas", s: "todo", b: "bancadas" },
      { n: "Entrega", s: "todo" }
    ],
    messages: [
      { from: "ai", t: "Antes de montar o plano da primeira versão, preciso de uma decisão.", ask: { q: "O plano passa por você antes de implementar?", opts: ["Sim, aprovo antes de implementar", "Não, implementa direto"], picked: "Sim, aprovo antes de implementar", bench: "nucleo" } },
      { from: "ai", t: "Anotado. Primeira versão entre 2 e 3 de dezembro: núcleo em TypeScript, Commander com níveis heavy, medium e light, workflow de duas fases (planejar, aprovar, implementar), CLI e tela Electron. Sem chave, roda em modo demonstração: as respostas são simuladas, mas regras de parada, custo e log SQLite são reais." },
      { from: "me", t: "Antes de otimizar, meça onde o dinheiro vai." },
      { from: "ai", t: "Montei o laboratório em bench/: tarefas com testes ocultos e linhas de base reais com Haiku, Sonnet e Opus. Nas 7 tarefas medidas o Opus custa de 19 a 30 vezes o Haiku, e todos passam 100% dos testes ocultos, menos o Haiku na tarefa hard (4 de 5 execuções)." },
      { from: "me", t: "E o cache? Nas execuções reais o cacheRead está zerado." },
      { from: "ai", t: "No simulador (simulado, não real) o prefixo estável com cache corta 78% do custo no cenário basic. Nas reais o cacheRead era zero mesmo: o pi-ai marca o cache no system, na última ferramenta e na última mensagem, e o bloco dinâmico (hora, turno) ia como mensagem avulsa, então o ponto de cache caía num trecho que nunca se repetia. Passei o bloco para dentro do histórico. Em 3 sessões reais com Haiku 4.5, de 85% a 89% do que o agente leu veio do cache, a US$ 0,70 no total. Não tenho o braço antigo com o mesmo teto, então não é uma comparação controlada." },
      { from: "me", t: "E o roteador? O classificador de dificuldade presta?" },
      { from: "ai", t: "Não presta. Medi 84 tarefas e depois 115, e a AUC dele entre fáceis e difíceis ficou em 0,50. Como o Haiku resolve 89% das tarefas, o padrão virou leve-primeiro: começa no Haiku e escala só quando o verificador reprova. Nas 29 tarefas difíceis com solução, a cascata acerta 100% a US$ 0,065 por tarefa e o Opus direto acerta 98,9% a US$ 0,870. Parte das células é estimada por monotonicidade, então o 100% depende disso.", diagram: ref("d-armes-roteador-1", "harness") },
      { from: "me", t: "A cascata só vale se o verificador for bom. Quanto isso custa?" },
      { from: "ai", t: "Medi com 96 execuções reais (US$ 26,62). Só com os testes visíveis a cascata nunca escala e aceita 11% de soluções erradas. Com um oráculo, Haiku, Sonnet e Opus chegam a 100% por US$ 0,142 por tarefa, 76% abaixo do Opus direto (US$ 0,589). O melhor funil de verificação que montei (T4) ficou com 2,1% de falsos aceites, mas reprovou 58% das soluções corretas. Meta não atingida." },
      { from: "me", t: "Resolve isso. Falso rejeite de 58% não dá." },
      { from: "ai", t: "Troquei o juiz por um fuzzer gerado uma vez por tarefa, só a partir da especificação (T8). Com o gerador Sonnet: 2,1% de falsos aceites e 9,1% de falsos rejeites. Mas gerar o fuzzer custa US$ 0,25 por tarefa e a cascata inteira sai a US$ 0,685, mais cara que o Opus direto (US$ 0,589). Minha proposta é gerar fuzz só sob risco: Haiku já falhou ou existe um oráculo local." },
      { from: "me", t: "Mostra as camadas do aplicativo." },
      { from: "ai", t: "Aqui estão as camadas, do app ao provedor.", diagram: ref("d-armes-camadas", "nucleo") },
      { from: "me", t: "O app ainda só devolve texto. Quando ele edita arquivo de verdade?" },
      { from: "ai", t: "Já edita, no núcleo. Em 4 e 6 de dezembro entraram o motor de grafo próprio (8 tipos de nó, validador estático com 24 testes), o nó task com ferramentas e a permissão ask de ponta a ponta pela API, mais sessões, fila de mensagens e o Parar que mata o bash. São 482 testes, todos com provedor falso: falta rodar com modelo real no seu PC.", diagram: ref("d-armes-execucao", "harness") },
      { from: "me", t: "Onde o Armes ainda perde para o Claude Code?" },
      { from: "ai", t: "Perde. Em 30 exercícios do Aider polyglot e nas 9 tarefas difíceis, o Claude Code faz 100%. O melhor Armes fica entre 75% e 94% no polyglot, e nas difíceis acerta mas custa de 5 a 10 vezes mais. Achei três causas: o agente parava sem rodar os testes, o histórico ia em um bloco só e estragava o cache, e a memória do projeto contaminava os dois lados. Corrigi as duas primeiras (verifyBeforeStop e um bloco por mensagem) e desliguei a memória automática da CLI nos dois. Gastei US$ 27,95 de US$ 40 do teto, e o limite da conta cortou parte das rodadas." },
      { from: "me", t: "Agora a interface, na conta B. Premium, minimalista, preto, branco e cinza, elementos flutuantes, whiteboard por projeto e agentes como personagens." },
      { from: "ai", t: "Registrei a visão em docs/ui/VISAO-BRENO.md com 22 referências e montei um catálogo de componentes em HTML, 27 páginas na primeira versão, cada uma com estados e movimento. As regras anti-slop ficaram em ANTI-SLOP.md, inclusive a sua: sem ponto colorido ao lado de status. Na segunda revisão, em 4 de dezembro, você pediu a animação da sidebar da primeira versão, sem a rotação, e ícones diferentes para pasta, imagem, arquivo e link. Isso está em andamento.", diagram: ref("d-armes-design", "design") },
      { from: "ai", t: "Em 6 de dezembro o catálogo virou um protótipo do app completo, com visão de chat, whiteboard, chat global e projetos, e ganhou uma casca Electron que abre o design pelo protocolo armes://, com fontes locais para abrir sem internet. Os dados ainda são de demonstração.", diagram: ref("d-armes-fluxo-uso", "interface") },
      { from: "me", t: "Quero o app ligado ao núcleo de verdade, sem dado de mentira. E a rodada final contra o Claude Code, quando sai?" },
      { from: "ai", t: "O app no núcleo real (T21) está na bancada Interface desktop: chat e agentes nos eventos do núcleo, diálogo de permissão e teste sem botão morto. A rodada final depende de uma decisão sua. O Pi só roda pela OpenRouter, e com a chave da Anthropic dá para controlar o cache. Só pela CLI do Claude, a comparação de cache e custo fica mais fraca.", ask: { q: "Qual chave usar na rodada final contra o Claude Code?", opts: ["Anthropic direto", "OpenRouter", "Só a CLI do Claude"], picked: null, bench: "estudos", pending: true } }
    ]
  };
})(window);
