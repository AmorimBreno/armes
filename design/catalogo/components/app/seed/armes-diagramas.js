/* Armes: diagramas do projeto "Armes" (o próprio harness), como dados declarativos para o app.
   Cada item é { id, title, kind, data } e data está no formato JSON do kit de diagramas
   (components/diagrams/diagram-kit.js), pronto para DiagramEmbed.mount.
   Fontes: src/server/server.ts, src/core/{session,guard,store,llm,types}.ts, src/commander/{router,rules,cascade}.ts,
   src/providers/{chain,index,resolve}.ts, electron/main.ts, ui/src/state.ts, armes.config.yaml, workflows/*.yaml,
   bench/routing/RESULTADOS.md, DIVISAO-CONTAS.md (seção 4, propostas), docs/ui/*, desktop/README.md e o git log.
   Convenção: o que ainda não existe no núcleo leva "proposto" no rótulo ou no sub e aresta tracejada. */
(function (g) {
  const S = (g.ArmesSeed = g.ArmesSeed || {});
  const mk = (id, title, kind, body) => ({ id, title, kind, data: Object.assign({ id, kind, title }, body) });

  /* 1. Camadas do aplicativo ------------------------------------------------------------------ */
  const camadas = mk("d-armes-camadas", "Camadas do aplicativo", "architecture", {
    nodes: [
      { id: "shell", type: "client", label: "Casca Electron", sub: "electron/main.ts", accent: "blue",
        desc: "Abre a janela e sobe o servidor no mesmo processo, em 127.0.0.1 com porta livre. O banco armes.db fica na pasta de dados do usuário." },
      { id: "ui", type: "client", label: "Interface", sub: "React, ui/src", accent: "blue",
        desc: "A tela atual do Armes: chat, plano, agentes e custo. Só fala com o núcleo por HTTP e SSE e monta o estado aplicando os eventos (ui/src/state.ts)." },
      { id: "proto", type: "client", label: "Protótipo do design", sub: "mock, não ligado", accent: "blue",
        desc: "A interface nova, desenhada no catálogo e empacotada em desktop/ como app Electron. Roda com dados de demonstração e ainda não está ligada ao núcleo." },
      { id: "api", type: "api", label: "Servidor HTTP", sub: "src/server/server.ts", accent: "violet",
        desc: "Recebe os comandos por POST, entrega os eventos por SSE e serve os arquivos da tela. Escuta em 127.0.0.1 (porta 4317 por padrão) e só aceita a própria origem ou o Vite em desenvolvimento.",
        detail: { title: "Rotas do servidor", lines: ["POST /api/message", "POST /api/new", "POST /api/decision", "POST /api/stop", "GET /api/info, /events"], side: "br" } },
      { id: "sess", type: "service", label: "Sessão e Commander", sub: "src/core/session.ts", accent: "violet",
        desc: "Um chat com o Commander mais a execução atual do workflow. Decide se a mensagem é conversa ou tarefa, conduz plano, aprovação e implementação e resume o resultado com os custos reais." },
      { id: "guard", type: "service", icon: "lock", label: "Regras de parada", sub: "src/core/guard.ts", accent: "violet",
        desc: "Confere antes de cada passo: 8 chamadas ao modelo, US$ 0,50, 300 s de tempo ativo ou 3 saídas idênticas seguidas (valores de armes.config.yaml). A espera pela aprovação do plano não conta no tempo.",
        detail: { title: "stop em armes.config.yaml", lines: ["maxIterations: 8", "maxUsd: 0.50", "maxSeconds: 300", "repeatWindow: 3"], side: "tl" } },
      { id: "casc", type: "service", icon: "retry", label: "Cascata", sub: "commander/cascade.ts", accent: "violet",
        desc: "Começa no nível leve, pede a um juiz que avalie e sobe de nível quando reprova, repassando o que falhou. É a única cascata do Armes: serve ao app e aos benchmarks, e no app só roda em workflows com cascade." },
      { id: "db", type: "db", label: "Log de eventos", sub: "SQLite, node:sqlite", accent: "green",
        desc: "Guarda runs, steps e events (seq, ts, tipo e conteúdo). Só os deltas de texto ficam de fora. Ao reabrir, a tela relê o histórico e recover() devolve os botões a um plano que esperava aprovação." },
      { id: "prov", type: "model", label: "Cadeia de provedores", sub: "core/llm.ts, providers", accent: "orange",
        desc: "Resolve o modelo de cada nível (light, medium, heavy) no perfil ativo e repete a chamada com espera crescente em erro transitório ou 429. O fallback entre perfis existe, mas vem vazio por padrão." },
      { id: "ext", type: "external", label: "Provedor de modelo", sub: "OpenRouter, Anthropic", accent: "orange",
        desc: "A API do modelo ou um CLI local (perfis openrouter, anthropic, openai-compatible, ollama e claude-cli). A chave vem só de variável de ambiente; sem ela o app roda em modo demo, com provedor falso." }
    ],
    edges: [
      { from: "shell", to: "ui", label: "abre a janela" },
      { from: "shell", to: "api", label: "sobe o núcleo" },
      { from: "ui", to: "api", label: "HTTP + SSE", flow: true },
      { from: "proto", to: "api", label: "ligar (proposto)", dashed: true },
      { from: "api", to: "sess", label: "chama" },
      { from: "sess", to: "guard", label: "confere limites" },
      { from: "sess", to: "casc", label: "implementa" },
      { from: "sess", to: "db", label: "grava eventos", flow: true },
      { from: "sess", to: "prov", label: "pede o modelo", flow: true },
      { from: "prov", to: "ext", label: "chama a API", flow: true }
    ]
  });

  /* 2. Núcleo: HTTP, SSE e log de eventos ------------------------------------------------------ */
  const nucleo = mk("d-armes-nucleo", "Núcleo: HTTP, SSE e log de eventos", "architecture", {
    nodes: [
      { id: "ui", type: "client", label: "Interface", sub: "fetch e EventSource", accent: "blue",
        desc: "Manda os comandos com fetch (POST) e escuta os eventos com EventSource em /events. O servidor entende ?after=<seq> e o cabeçalho Last-Event-ID para retomar do ponto certo." },
      { id: "cmd", type: "api", label: "Rotas de comando", sub: "/api/*", accent: "violet",
        desc: "message (202; o Commander decide se é conversa ou tarefa), new (409 se há execução em andamento), decision (approve, revise ou reject; 409 se nada espera) e stop. Exigem JSON (415) e aceitam corpo de até cerca de 1 MB; GET /api/info devolve modo, workflow, níveis e regras de parada.",
        detail: { title: "POST /api/decision", lines: ["{ \"kind\": \"revise\",", "  \"feedback\": \"...\" }", "200 { \"ok\": true }"], hl: [0, 1], side: "tl" } },
      { id: "queue", type: "queue", label: "Fila de mensagens", sub: "proposto", accent: "yellow",
        desc: "Hoje, uma mensagem enviada durante uma execução recebe 'Ainda estou trabalhando' (ou o lembrete do plano esperando). O contrato 4.5 propõe enfileirá-la, com queued: true na resposta; isso ainda não existe no núcleo.",
        detail: { title: "POST /api/message (proposto)", lines: ["202 { \"ok\": true,", "      \"queued\": true }"], hl: [1], side: "br" } },
      { id: "sess", type: "service", label: "Sessão", sub: "emit e subscribe", accent: "violet",
        desc: "Todo estado novo passa por emit(): grava no log (menos os deltas de texto) e entrega a quem está inscrito, que são as conexões SSE abertas. history(after) lê o log para quem chega depois." },
      { id: "db", type: "db", label: "Log de eventos", sub: "tabela events", accent: "green",
        desc: "Uma linha por evento: seq (a ordem), ts, run_id, tipo e conteúdo em JSON. Junto ficam as tabelas runs e steps. É a fonte para reabrir o app sem perder o plano nem o custo já pago." },
      { id: "sse", type: "api", label: "Fluxo de eventos", sub: "GET /events", accent: "violet",
        desc: "Primeiro reenvia o histórico guardado depois do seq pedido, depois empurra cada evento novo ao vivo. Manda um sinal de vida (ping) a cada 15 s.",
        detail: { title: "GET /events?after=128", lines: ["id: 129", "data: {\"type\":\"agent\", ...}", ": ping"], hl: [0], side: "tl" } },
      { id: "red", type: "client", label: "Estado da tela", sub: "ui/src/state.ts", accent: "blue",
        desc: "O reducer da tela aplica cada evento ao estado: message, delta, run, agent, approval, chat e conversation. Deltas só acrescentam texto; o resto vem do log." },
      { id: "llm", type: "model", label: "Llm", sub: "demo ou ao vivo", accent: "orange",
        desc: "Interface única de chamada de modelo (core/llm.ts). ARMES_MODE escolhe o modo; sem ele, entra em ao vivo só se o perfil exige chave e ela está no ambiente. No modo demo usa um provedor falso, sem rede." },
      { id: "ext", type: "external", label: "Provedor de modelo", sub: "API externa", accent: "orange",
        desc: "A API do modelo de linguagem. Cada chamada volta com tokens e custo, e o custo estimado sai marcado com ~ na tela." }
    ],
    edges: [
      { from: "ui", to: "cmd", label: "POST (JSON)", flow: true },
      { from: "cmd", to: "queue", label: "enfileirar (proposto)", dashed: true },
      { from: "queue", to: "sess", label: "entrega depois", dashed: true },
      { from: "cmd", to: "sess", label: "send, decide, stop", mono: true },
      { from: "sess", to: "db", label: "grava (sem delta)", flow: true },
      { from: "sess", to: "sse", label: "eventos ao vivo", flow: true },
      { from: "db", to: "sse", label: "histórico (?after)" },
      { from: "sse", to: "red", label: "id e data", mono: true, flow: true },
      { from: "sess", to: "llm", label: "run()", mono: true },
      { from: "llm", to: "ext", label: "chama o modelo", flow: true }
    ]
  });

  /* 3. Fluxo de uso: do projeto novo ao harness rodando ---------------------------------------- */
  const fluxoUso = mk("d-armes-fluxo-uso", "Fluxo de uso: do projeto novo ao harness rodando", "flow", {
    nodes: [
      { id: "home", label: "Todos os projetos", sub: "#/",
        desc: "Grade com um cartão por projeto. É daqui que se abre um projeto ou se cria um novo. Tela do protótipo, com dados de demonstração.",
        screen: { blocks: [{ k: "title" }, { k: "tiles", n: 4, id: "tiles" }, { k: "button", id: "btn-new" }] } },
      { id: "novo", label: "Novo projeto", sub: "#/new, 4 passos",
        desc: "Quatro passos: o tipo (com uma ilustração para cada), o nome (até 60 caracteres), o resumo opcional (até 600) com as bancadas, que são modos de trabalho e podem ficar desligadas, e a chegada do chat global, cuja fala é mock.",
        screen: { blocks: [{ k: "progress" }, { k: "title" }, { k: "cards", n: 3 }, { k: "button", id: "btn-create" }] } },
      { id: "chat", label: "Visão de chat", sub: "#/p/<id>/chat",
        desc: "Três colunas: o chat global docado à esquerda e, no meio, abas com o Resumo (etapas e bancadas) e uma aba por diagrama apresentado.",
        screen: { blocks: [{ k: "tabs" }, { k: "list", n: 3 }, { k: "progress" }, { k: "bubbles", id: "bubbles" }] } },
      { id: "pergunta", label: "Pergunta em cartão", sub: "proposto",
        desc: "Uma pergunta por vez, com opções clicáveis, 'outro' e pular, e o chat livre ao lado. O núcleo ainda não tem eventos de pergunta e resposta; no protótipo, o chat global mock pergunta com opções e Confirmar.",
        screen: { blocks: [{ k: "progress" }, { k: "title" }, { k: "chips", n: 3 }, { k: "button", id: "btn-confirm" }] } },
      { id: "diag", label: "Diagrama em aba", sub: "proposto",
        desc: "Quando a IA apresenta um diagrama, nasce uma aba nova ao lado do Resumo: arquitetura em cubos, fluxo de telas ou grafo de execução. O evento diagram é proposto.",
        screen: { blocks: [{ k: "tabs" }, { k: "graph" }, { k: "text" }] } },
      { id: "plano", label: "Plano e aprovação", sub: "POST /api/decision",
        desc: "O Planner monta o plano e a execução espera. Aprovar, pedir ajustes ou recusar (approve, revise, reject) já existe no núcleo; as fases do plano são proposta do catálogo.",
        screen: { blocks: [{ k: "title" }, { k: "list", n: 3 }, { k: "button", id: "btn-ok" }, { k: "button", soft: true, id: "btn-adjust" }] } },
      { id: "exec", label: "Agentes trabalhando", sub: "eventos agent e run",
        desc: "Cada agente aparece como personagem enquanto roda e some quando termina, com custo e tempo. Os eventos agent e run já existem no núcleo; os personagens são do protótipo.",
        screen: { blocks: [{ k: "list", n: 4 }, { k: "progress" }, { k: "button", soft: true, id: "btn-stop" }] } },
      { id: "quadro", label: "Whiteboard", sub: "#/p/<id>/board",
        desc: "O canvas do projeto, com pastas, referências, desenhos e os diagramas como peças. O chat vira uma coluna flutuante à esquerda. A persistência do quadro é proposta.",
        screen: { blocks: [{ k: "toolbar" }, { k: "canvas" }, { k: "button", soft: true, id: "btn-chat" }] } }
    ],
    edges: [
      { from: "home", to: "novo", label: "Novo projeto", gesture: "tap", fromHot: "btn-new", main: true },
      { from: "novo", to: "chat", label: "Criar projeto", gesture: "tap", fromHot: "btn-create", main: true },
      { from: "chat", to: "pergunta", label: "Descrever o projeto", gesture: "type", fromHot: "bubbles", main: true },
      { from: "pergunta", to: "diag", label: "Responder", gesture: "tap", fromHot: "btn-confirm", main: true },
      { from: "diag", to: "plano", label: "Pedir o trabalho", gesture: "type", main: true },
      { from: "plano", to: "exec", label: "Aprovar o plano", gesture: "tap", fromHot: "btn-ok", main: true },
      { from: "exec", to: "quadro", label: "Abrir o whiteboard", gesture: "tap" },
      { from: "quadro", to: "chat", label: "Voltar ao chat", gesture: "tap", fromHot: "btn-chat" }
    ],
    groups: [
      { id: "real", label: "Já existe no núcleo", members: ["plano", "exec"] }
    ]
  });

  /* 4. Fluxo do chat e dos agentes, em duas partes (cada uma cabe legível na aba) ---------------- */
  const fluxoChat1 = mk("d-armes-fluxo-chat-1", "Fluxo do chat e dos agentes (parte 1: conversa e plano)", "flow", {
    nodes: [
      { id: "msg", label: "Sua mensagem", sub: "POST /api/message",
        desc: "O texto vai por POST e a resposta já volta com 202. Tudo o que acontece depois chega pelo SSE como eventos: o chat não espera a resposta do POST.",
        screen: { blocks: [{ k: "bubbles" }, { k: "text", id: "campo" }, { k: "button", id: "btn-send" }] } },
      { id: "cmd", label: "Commander decide", sub: "TAREFA: ou conversa",
        desc: "O Commander (nível medium) responde em streaming. Se a resposta começa com 'TAREFA:' é trabalho e abre o workflow; qualquer outra coisa é conversa e termina ali.",
        screen: { blocks: [{ k: "bubbles" }, { k: "chips", n: 2 }] } },
      { id: "fala", label: "Conversa", sub: "message e delta",
        desc: "A resposta aparece aos poucos (delta) e fecha como mensagem. O custo entra no total do chat (evento chat) e o Commander lembra só das últimas 8 mensagens.",
        screen: { blocks: [{ k: "bubbles" }, { k: "text" }] } },
      { id: "ocupado", label: "Chat ocupado", sub: "fila: proposto",
        desc: "Mensagem enviada durante uma execução não entra: o Commander responde 'Ainda estou trabalhando' (ou lembra do plano esperando). A fila, com queued: true, é proposta no contrato 4.5.",
        screen: { blocks: [{ k: "bubbles" }, { k: "text" }] } },
      { id: "plan", label: "Planner", sub: "tier heavy",
        desc: "Agente pesado que escreve o plano, com o texto em streaming no card do agente. Usa o modelo do nível heavy do perfil ativo.",
        screen: { blocks: [{ k: "title" }, { k: "text" }, { k: "list", n: 3 }] } },
      { id: "aprova", label: "Aprovação do plano", sub: "aprovar: parte 2",
        desc: "Status waiting_approval: a execução pausa e a espera não conta nas regras de parada. Aprovar leva à parte 2, pedir ajustes volta ao Planner com o seu texto e recusar encerra; se o app fechar aqui, recover() devolve os botões ao reabrir.",
        screen: { blocks: [{ k: "title" }, { k: "list", n: 3 }, { k: "button", id: "btn-ok" }, { k: "button", soft: true, id: "btn-adjust" }] } }
    ],
    edges: [
      { from: "msg", to: "cmd", label: "Enviar", gesture: "type", fromHot: "btn-send", main: true },
      { from: "msg", to: "ocupado", label: "Se há execução" },
      { from: "cmd", to: "fala", label: "É conversa" },
      { from: "cmd", to: "plan", label: "É tarefa", main: true },
      { from: "plan", to: "aprova", label: "Plano pronto", main: true },
      { from: "aprova", to: "plan", label: "Pedir ajustes", gesture: "type", fromHot: "btn-adjust" }
    ]
  });

  const fluxoChat2 = mk("d-armes-fluxo-chat-2", "Fluxo do chat e dos agentes (parte 2: implementar e verificar)", "flow", {
    nodes: [
      { id: "aprovado", label: "Plano aprovado", sub: "POST /api/decision",
        desc: "Chega da parte 1: o botão Aprovar manda approve e a execução sai da espera. O texto do plano entra no prompt do Implementer ({{steps.plan.output}} no workflow).",
        screen: { blocks: [{ k: "title" }, { k: "list", n: 3 }, { k: "button", id: "btn-ok" }] } },
      { id: "impl", label: "Implementer", sub: "tier light",
        desc: "Agente leve que segue o plano aprovado e entrega o código em blocos. No workflow com cascata, cada tentativa vira um agente novo (Implementer, Implementer #2, e assim por diante).",
        screen: { blocks: [{ k: "title" }, { k: "list", n: 2 }, { k: "progress" }, { k: "button", soft: true, id: "btn-stop" }] } },
      { id: "juiz", label: "Verificador", sub: "juiz, tier medium",
        desc: "Um juiz lê o código e aprova ou reprova; resposta ilegível reprova (falha segura). Se reprovar, o nível seguinte recebe o que foi tentado e por que falhou. Só existe nos workflows com cascata.",
        screen: { blocks: [{ k: "title" }, { k: "progress" }, { k: "chips", n: 2 }] } },
      { id: "resumo", label: "Resumo final", sub: "done, com custos reais",
        desc: "A execução fecha como done e o Commander resume em até 6 linhas, citando modelo, tokens e custo de cada agente e o total, a partir dos dados reais. Custo estimado sai com ~.",
        screen: { blocks: [{ k: "bubbles" }, { k: "text" }] } },
      { id: "para", label: "Parar", sub: "POST /api/stop",
        desc: "Interrompe a chamada em curso e recusa o plano pendente; o Commander informa o custo até aqui. O mesmo encerramento sai das regras de parada: 8 chamadas, US$ 0,50, 300 s ou 3 saídas iguais.",
        screen: { blocks: [{ k: "title" }, { k: "text" }, { k: "button", id: "btn-stop" }] } },
      { id: "final", label: "Parada ou erro", sub: "status do evento run",
        desc: "Sem concluir, a execução fecha com um status no evento run: stopped (regra de parada ou cascata sem nível), interrupted (Parar), rejected (plano recusado) ou error. O Commander avisa o motivo no chat.",
        screen: { blocks: [{ k: "title" }, { k: "list", n: 3 }] } }
    ],
    edges: [
      { from: "aprovado", to: "impl", label: "Implementar", main: true },
      { from: "impl", to: "juiz", label: "Código pronto", main: true },
      { from: "juiz", to: "impl", label: "Reprovou, sobe nível" },
      { from: "juiz", to: "resumo", label: "Aprovou", main: true },
      { from: "impl", to: "para", label: "Parar", gesture: "tap", fromHot: "btn-stop" },
      { from: "juiz", to: "final", label: "sem nível ou limite" },
      { from: "para", to: "final", label: "interrompida" }
    ]
  });

  /* 5. Execução do harness: plano, cascata e verificação --------------------------------------- */
  const execucao = mk("d-armes-execucao", "Execução do harness: plano, cascata e verificação", "graph", {
    nodes: [
      { id: "g-plano", type: "task", label: "Planejar", status: "pending", tier: "heavy",
        desc: "Passo plan do workflow: o Planner, em nível heavy, escreve o plano. Real (workflows/plan-implement-cascade.yaml)." },
      { id: "g-aprova", type: "approval", label: "Aprovar o plano", status: "pending",
        desc: "Passo approve: a execução espera a decisão (approve, revise ou reject) e a espera não conta nas regras de parada. Real; 'ajustar' volta ao plan." },
      { id: "g-impl", type: "task", label: "Implementar", status: "pending", tier: "light",
        desc: "Passo implement: o Implementer começa no nível light, com cascade light, medium e heavy. É o caminho real de hoje, um agente por vez." },
      { id: "g-dividir", type: "parallel", label: "Dividir (proposto)", status: "pending",
        desc: "Proposto: repartir a implementação entre subagentes. O núcleo ainda é sequencial; subagentes e paralelismo dependem de T9 e T10 (DIVISAO-CONTAS.md, 4.3 e 4.4)." },
      { id: "g-parte-a", type: "task", label: "Parte A (proposto)", status: "pending", tier: "light",
        desc: "Proposto: um dos ramos paralelos, em nível light, como na topologia de docs/diagramas/camadas.svg." },
      { id: "g-parte-b", type: "task", label: "Parte B (proposto)", status: "pending", tier: "light",
        desc: "Proposto: o outro ramo paralelo, em nível light. Cada ramo teria seu próprio orçamento (budgetUsd, contrato 4.4)." },
      { id: "g-reunir", type: "join", label: "Reunir (proposto)", status: "pending",
        desc: "Proposto: junta os resultados dos ramos antes de verificar. Não existe no núcleo hoje." },
      { id: "g-juiz", type: "route", label: "Verificador aprova?", status: "pending", tier: "medium",
        desc: "Dentro do passo implement com cascata, um agente Verifier (nível medium) julga a tentativa. Resposta ilegível reprova. Real, só nos workflows com cascade." },
      { id: "g-sobe", type: "loop", label: "Subir de nível", status: "pending", tier: "medium",
        desc: "Reprovou: tenta de novo no nível seguinte, repassando o que foi feito e por que falhou. No máximo 3 tentativas (um por nível) e para antes se o mesmo motivo se repetir em 2 tentativas seguidas." },
      { id: "g-resumo", type: "task", label: "Resumir", status: "pending", tier: "medium",
        desc: "O Commander resume a execução com modelo, tokens e custo reais de cada agente. Só roda se a execução terminou bem e ainda há orçamento." },
      { id: "g-fim", type: "end", label: "Concluir", status: "pending",
        desc: "A execução termina como done e o custo total fica registrado." },
      { id: "g-parou", type: "end", label: "Parada ou recusa", status: "pending",
        desc: "Execução encerrada sem concluir: plano recusado, botão Parar ou uma regra de parada (8 chamadas, US$ 0,50, 300 s, 3 saídas iguais, ou cascata sem níveis)." }
    ],
    edges: [
      { from: "g-plano", to: "g-aprova" },
      { from: "g-aprova", to: "g-plano", label: "ajustar" },
      { from: "g-aprova", to: "g-impl", label: "aprovar" },
      { from: "g-aprova", to: "g-parou", label: "recusar" },
      { from: "g-aprova", to: "g-dividir", label: "proposto", dashed: true },
      { from: "g-dividir", to: "g-parte-a", dashed: true },
      { from: "g-dividir", to: "g-parte-b", dashed: true },
      { from: "g-parte-a", to: "g-reunir", dashed: true },
      { from: "g-parte-b", to: "g-reunir", dashed: true },
      { from: "g-reunir", to: "g-juiz", dashed: true },
      { from: "g-impl", to: "g-juiz" },
      { from: "g-juiz", to: "g-resumo", label: "sim" },
      { from: "g-juiz", to: "g-sobe", label: "não" },
      { from: "g-sobe", to: "g-juiz", label: "de novo" },
      { from: "g-sobe", to: "g-parou", label: "sem nível" },
      { from: "g-resumo", to: "g-fim" }
    ]
  });

  /* 6. Roteamento leve-primeiro e cascata, em duas partes (números de bench/routing/RESULTADOS.md) */
  const roteador1 = mk("d-armes-roteador-1", "Roteamento leve-primeiro (parte 1: nível inicial)", "flow", {
    nodes: [
      { id: "tarefa", label: "Tarefa nova", sub: "pedido de trabalho",
        desc: "Ponto de partida: um pedido de trabalho. O benchmark mediu 84 tarefas em 14 classes (82 com rótulo) e depois mais 31 difíceis (bench/routing/RESULTADOS.md).",
        screen: { blocks: [{ k: "title" }, { k: "text" }, { k: "button" }] } },
      { id: "regra", label: "Regra forte heavy?", sub: "rules.ts, corte 0,6",
        desc: "Na política light-first só uma regra FORTE de heavy (arquitetura, planejamento, concorrência, causa raiz, vários módulos) sobe direto. Medido: as regras acertam 13% (11/82) e superestimam 85%; o classificador LLM acerta 6% e tem AUC 0,50, mas custa só ~US$ 0,00006 por chamada (estimado).",
        screen: { blocks: [{ k: "title" }, { k: "chips", n: 3 }, { k: "text" }] } },
      { id: "wf", label: "Nível no workflow", sub: "no app hoje",
        desc: "No app de hoje, a Session não chama o Router: o nível inicial de cada passo vem do campo tier do workflow (plan em heavy, implement em light) e a cascata sobe a partir dele. O Router light-first só roda nos benchmarks e nos testes.",
        screen: { blocks: [{ k: "title" }, { k: "list", n: 3 }] } },
      { id: "heavy", label: "Começa no heavy", sub: "US$ 0,356 por tarefa",
        desc: "Regra forte: pula os níveis baixos. Sempre-heavy custou US$ 0,356 por tarefa e resolveu 81 de 82, mas só 10% das células foram medidas (o resto é estimado); no conjunto difícil, sempre-Opus custou US$ 0,870.",
        screen: { blocks: [{ k: "title" }, { k: "text" }, { k: "button" }] } },
      { id: "light", label: "Começa no light", sub: "73 de 82 (89%)",
        desc: "Padrão para o resto. Haiku 5.5 resolveu 73 de 82 tarefas rotuladas (89%) a US$ 0,012 por tarefa, e 84% das execuções do conjunto difícil (78 de 93). A rodada 1 tem 73 light, 8 medium e 1 heavy, então medium contra heavy não é avaliável.",
        screen: { blocks: [{ k: "title" }, { k: "text" }, { k: "button" }] } },
      { id: "exec", label: "Executar o nível", sub: "segue na parte 2",
        desc: "O agente tenta a tarefa com o modelo do nível atual. Cada tentativa é contabilizada por nível, junto com o custo do verificador; a parte 2 mostra o que acontece depois.",
        screen: { blocks: [{ k: "title" }, { k: "list", n: 2 }, { k: "progress" }] } }
    ],
    edges: [
      { from: "tarefa", to: "regra", label: "Roteador light-first", main: true },
      { from: "regra", to: "heavy", label: "sim" },
      { from: "regra", to: "light", label: "não", main: true },
      { from: "heavy", to: "exec" },
      { from: "light", to: "exec", main: true },
      { from: "wf", to: "exec", label: "tier do passo" }
    ]
  });

  const roteador2 = mk("d-armes-roteador-2", "Roteamento leve-primeiro (parte 2: cascata)", "flow", {
    nodes: [
      { id: "inicio", label: "Nível inicial", sub: "light ou heavy",
        desc: "Vem da parte 1: light por padrão e heavy só se uma regra forte disparou. No app de hoje, o nível inicial de cada passo é o tier do workflow.",
        screen: { blocks: [{ k: "title" }, { k: "chips", n: 2 }, { k: "button" }] } },
      { id: "exec", label: "Executar o nível", sub: "agente do nível",
        desc: "O agente tenta a tarefa com o modelo do nível atual. Cada tentativa é contabilizada por nível, junto com o custo do verificador.",
        screen: { blocks: [{ k: "title" }, { k: "list", n: 2 }, { k: "progress" }] } },
      { id: "verif", label: "Verificador", sub: "testes ou juiz",
        desc: "Decide se a tentativa passou: no benchmark são os testes da tarefa, no app um juiz LLM de nível medium. Ameaças à validade: tarefas pequenas escritas por Claude, e alguns verificadores foram corrigidos depois de ver falhas.",
        screen: { blocks: [{ k: "title" }, { k: "progress" }, { k: "chips", n: 2 }] } },
      { id: "sobe", label: "Subir um nível", sub: "light, medium, heavy",
        desc: "Reprovou: o nível seguinte recebe um resumo do que foi tentado e o motivo da falha. Na rodada 1, a cascata a partir do light fez em média 1,12 tentativa por tarefa.",
        screen: { blocks: [{ k: "title" }, { k: "list", n: 3 }] } },
      { id: "entrega", label: "Entregar", sub: "US$ 0,042 por tarefa",
        desc: "Light com cascata resolveu 82 de 82 por US$ 0,042 por tarefa, 100% medido; o roteado custou US$ 0,245 (81/82, 18% medido) e sempre-light sem cascata 73/82 a US$ 0,012. No conjunto difícil a cascata resolveu 100% a US$ 0,065, contra US$ 0,870 de sempre-Opus.",
        screen: { blocks: [{ k: "title" }, { k: "text" }, { k: "button" }] } },
      { id: "para", label: "Parar a cascata", sub: "5 desfechos",
        desc: "runCascade devolve passed, exhausted (sem mais níveis), repetition (mesmo motivo em 2 reprovações seguidas), budget (teto de US$) ou attempts (teto de tentativas, um por nível no app); os dois tetos valem antes de cada tentativa. A cascata só deixa de compensar se o Haiku falhar mais de ~89% (contra Sonnet) ou ~97% (contra Opus); observado: 7% das tarefas do conjunto difícil.",
        screen: { blocks: [{ k: "title" }, { k: "text" }, { k: "chips", n: 3 }] } }
    ],
    edges: [
      { from: "inicio", to: "exec", main: true },
      { from: "exec", to: "verif", label: "tentativa", main: true },
      { from: "verif", to: "entrega", label: "passou", main: true },
      { from: "verif", to: "sobe", label: "reprovou" },
      { from: "sobe", to: "exec", label: "repassa o que falhou" },
      { from: "exec", to: "para", label: "teto antes de tentar" }
    ]
  });

  /* 7. Pipeline de design do front-end --------------------------------------------------------- */
  const design = mk("d-armes-design", "Pipeline de design do front-end", "flow", {
    nodes: [
      { id: "refs", label: "Referências", sub: "22 imagens",
        desc: "Imagens que o Breno indicou (blobs, whiteboard, cubos de arquitetura, grafo, pills, gestos), numeradas de 01 a 22 em docs/ui/referencias.",
        screen: { blocks: [{ k: "tiles", n: 4 }, { k: "text" }] } },
      { id: "visao", label: "Perguntas e visão", sub: "docs/ui/*.md",
        desc: "PERGUNTAS.md reúne 10 perguntas abertas com sugestão padrão; as respostas de 2026-12-03 viram decisões (bancada é um modo, tema claro, cartões, blobs com olhos, mockup em HTML). VISAO-BRENO.md guarda o que ele quer e ANTI-SLOP.md as marcas de interface feita por IA a evitar, com os conflitos resolvidos no commit 2dac3c0.",
        screen: { blocks: [{ k: "title" }, { k: "list", n: 3 }, { k: "chips", n: 2 }] } },
      { id: "mock", label: "Mockups em HTML", sub: "ui/mockups",
        desc: "Catálogo clicável de componentes, com tokens, animações de verdade e composição em camadas (botão, card, tela): chrome, board, agentes, harness e diagramas, em 30 páginas.",
        screen: { blocks: [{ k: "toolbar" }, { k: "cards", n: 3 }, { k: "button" }] } },
      { id: "revisa", label: "Revisão do Breno", sub: "uma rodada por vez",
        desc: "O Breno olha o catálogo e pede ajustes; cada rodada vira commit (fac2a25 com as referências 17 a 19, 381c0c1 com os tipos de projeto, 18058ef com a segunda revisão).",
        screen: { blocks: [{ k: "title" }, { k: "list", n: 2 }, { k: "button", id: "btn-ok" }] } },
      { id: "proto", label: "Protótipo do app", sub: "design/catalogo",
        desc: "A mesma coleção em design/catalogo, com o app completo montado (components/app): chat global, visão de chat, whiteboard e projetos. Commit 16712fa, de 2026-12-06, com dados de demonstração.",
        screen: { blocks: [{ k: "tabs" }, { k: "canvas" }, { k: "button", soft: true }] } },
      { id: "casca", label: "Casca Electron", sub: "desktop/",
        desc: "Empacota o protótipo como app: protocolo armes://app/, fontes locais para abrir sem internet e janela que lembra tamanho e posição. Commit a95149d.",
        screen: { blocks: [{ k: "title" }, { k: "hero" }, { k: "button" }] } },
      { id: "testes", label: "Testes e medição", sub: "smoke, perf, ab",
        desc: "smoke passa por todas as telas e acusa erro de console e texto sobreposto ou cortado; perf mede RAM, CPU e quadros perdidos; ab compara pixel a pixel com o original. Rodam pelo PowerShell, porque no Bash a GPU fica desligada.",
        screen: { blocks: [{ k: "title" }, { k: "list", n: 3 }, { k: "progress" }] } },
      { id: "nucleo", label: "Ligar ao núcleo", sub: "proposto",
        desc: "Falta trocar os dados mock por eventos reais. O que o núcleo ainda não tem (projetos, perguntas, fases, diagramas, eventos de grafo) está marcado como proposto em 'O que dispara', nas páginas do catálogo.",
        screen: { blocks: [{ k: "title" }, { k: "graph" }, { k: "text" }] } }
    ],
    edges: [
      { from: "refs", to: "visao", label: "Perguntar e responder", gesture: "type", main: true },
      { from: "visao", to: "mock", label: "Montar o catálogo", main: true },
      { from: "mock", to: "revisa", label: "Mostrar ao Breno", gesture: "tap", main: true },
      { from: "revisa", to: "mock", label: "Pedir ajustes", gesture: "type" },
      { from: "revisa", to: "proto", label: "Aprovar", gesture: "tap", fromHot: "btn-ok", main: true },
      { from: "proto", to: "casca", label: "Empacotar", main: true },
      { from: "casca", to: "testes", label: "Rodar no PowerShell", gesture: "type", main: true },
      { from: "testes", to: "nucleo", label: "Ligar (proposto)", dashed: true, main: true }
    ],
    groups: [
      { id: "ideia", label: "Entender o que ele quer", members: ["refs", "visao"] },
      { id: "app", label: "Virar aplicativo", members: ["proto", "casca", "testes"] }
    ]
  });

  S.diagramas = [camadas, nucleo, fluxoUso, fluxoChat1, fluxoChat2, execucao, roteador1, roteador2, design];
})(window);
