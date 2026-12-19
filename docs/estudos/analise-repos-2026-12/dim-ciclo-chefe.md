# Dimensão: ciclo de vida do projeto, orquestração pelo chefe e acompanhamento pelo usuário

> Escopo: o caminho inteiro de um projeto no Armes (produto → arquitetura e contratos → bancadas em ordem de dependência → integração → revisão final → entrega), o chefe como orquestrador, a triagem dos pedidos, a autonomia, onde e como o usuário é consultado (nível de verificação, suposições visíveis), falhas e retomadas, visibilidade, restauração de snapshot, finalização e chat global.
> Fontes: código do Armes em `C:/Users/breno/Projects/armes` (conferido nesta análise, commit `1405cec`), relatórios em `scratchpad/analysis/` e os repositórios clonados em `scratchpad/repos/` (lidos, nada executado). Inferências estão marcadas.

---

## 1. Como o Armes trata esta dimensão hoje

### 1.1 Não existe ciclo de vida do projeto, só uma lista de bancadas

- O projeto nasce com nome, tipo e um resumo opcional. As bancadas vêm fixas por tipo: web = Front-end, Banco de dados, API (`src/projects/manager.ts:87`). A primeira fala do chefe é um texto fixo com um menu de 4 opções: descoberta do front, arquitetura, fluxo e plano de execução (`manager.ts:557-576`). Não há etapa de produto, especificação ou critérios de aceite.
- As "etapas do projeto" que a tela e o chefe mostram são derivadas do estado. Escopo vira feito quando qualquer coisa começa. Integração e Entrega dependem só de todas as bancadas estarem `done` (`manager.ts:834-845`). Nenhum agente roda nessas etapas (INC-33).
- "Projeto concluído" é o mesmo que todas as bancadas `done` (`manager.ts:829`). Não há gate de build, testes, contrato ou critérios de aceite. Também não há definição de "entrega" nem passo de finalização.
- A única descoberta estruturada está dentro da bancada Front-end. Ela começa por Referências, que é design, e não por produto (`bancadas/front-end/bancada.yaml:28-37`). O plano dela tem uma seção "Visão" (`bancadas/front-end/modelo-plano.md:7-10`) que nenhuma fase tem como objetivo preencher.

### 1.2 O chefe orquestra por texto, sem ferramentas e com contexto frágil

- Cada mensagem é uma única chamada sem ferramentas (`src/core/session.ts:700-751`). O system é `systemDoChefe` (`src/projects/chefe.ts:16-28`). O prompt junta contexto, as 8 últimas falas cortadas em 600 caracteres (`session.ts:354-357`) e a mensagem.
- O chefe age escrevendo blocos ` ```bancada {bench, pedido, aprovar?, resposta?}``` ` (`src/projects/orquestracao.ts:26-73`). O comentário do arquivo justifica o formato: o chefe não tem ferramentas e o bloco serve ao modo demo (`orquestracao.ts:1-4`). As regras de quando responder, ajustar, aprovar ou repassar uma resposta estão em prosa no `BANCADA_HELP` (`orquestracao.ts:100-114`). É o formato que o bench mediu como sem efeito.
- **Bug aberto (INC-01, conferido agora):** `lerPedidosDeBancada` refaz o pedido só com `bench` e `pedido` (`manager.ts:1117`) e joga fora o `aprovar` e a `resposta` que `extrairBancadas` leu (`orquestracao.ts:63-64`). Em `iniciarPedidos`, "pode seguir" vira "Pedir ajuste" (`manager.ts:1156-1158`). O commit `f70d14b` acrescentou `resposta`, mas o teste chama `iniciarPedidos` direto e pula a camada que perde o campo (INC-42).
- O contexto (`contextText`, `manager.ts:1053-1067`) corta 2400 caracteres **pelo fim**. O resumo do projeto e as decisões são o que sai primeiro (INC-15). Os textos fixos (`BANCADA_HELP`, `DIAGRAM_HELP`, `ARTEFATO_HELP_BLOCO`) vêm depois do estado variável, o que deixa o prefixo não cacheável (INC-37). As decisões são as 8 últimas, misturadas com aprovações de fase (`manager.ts:1058`, `1853-1854`; INC-36). Só um cartão aberto aparece por vez (`aprovacaoParaOChefe`, `manager.ts:1073-1093`; INC-55).
- A conversa do chefe fica só em memória. `recover()` não a restaura, e a sessão é refeita a cada mudança de ajuste (`manager.ts:965-977`, `session.ts:537-553`; INC-14).

### 1.3 Triagem: uma porta genérica

- Quando nenhuma bancada cobre o pedido, o chefe responde `TAREFA:` e cai em Planner (heavy, 6 turnos, só leitura) → Aprovar/Rejeitar → Implementer (light, 12 turnos) (`workflows/plan-and-build.yaml:18-48`). O resumo da linha TAREFA é descartado: `execute(text)` recebe a mensagem crua (`session.ts:736-737`; INC-26). O chat usa `maxIterations: 8` (`armes.config.yaml:95`), menos que os 6 + 12 turnos do workflow (INC-13). O cartão não tem "Ajustar" (INC-27). Não há snapshot nem `gravarEm`. Não há tipo (defeito, ajuste, feature, refatoração) nem porte.

### 1.4 Encadeamento, autonomia, falhas

- Quando uma bancada iniciada pelo chefe termina `done`, o chefe recebe um aviso como se fosse fala do usuário. O aviso traz o nome da bancada e uma frase (`avisoDeFim`, `orquestracao.ts:95-97`; `avisarChefe`, `manager.ts:1130-1146`). O chefe não lê o plano, os arquivos nem a saída da bancada (INC-12). O aviso sai mesmo quando a bancada "terminou sem gravar arquivos" (`manager.ts:2029`).
- A autonomia é um contador fixo: até 6 avisos seguidos sem o usuário falar (`MAX_AVISOS_SEGUIDOS`, `orquestracao.ts:92`). O contador volta a zero quando o usuário manda mensagem ou responde um cartão (`manager.ts:1843`, `2080`).
- A ordem é prosa ("respeite a ordem natural", `orquestracao.ts:112`). Nada no código impõe dependência. O front vai da descoberta à implementação inteira antes de Banco e API existirem (INC-10). A infraestrutura escolhida não muda as bancadas: o guia diz que o nível local não tem bancada extra (`bancadas/front-end/guias/infra.md:9`), mas o projeto web nasce com API e Banco e só fica concluído com todas `done` (INC-22).
- Paradas: só o limite de turnos tem retomada automática, uma vez, detectado por regex (`fases.ts:62`, `manager.ts:1995-2009`). Tempo, US$, repetição ou erro levam a bancada para `idle` sem aviso ao chefe (`manager.ts:2017`, `1134`; INC-21). Os motivos são strings (`src/core/guard.ts:58-73`).
- Paralelismo: o chefe pode iniciar até 3 bancadas por resposta (`orquestracao.ts:11`). Os `gravarEm` de front, API e banco se sobrepõem (`src/**`, `test/**`, `package.json`), e `startBench` só confere a própria bancada (`manager.ts:2217-2219`; INC-35).
- Restaurar um snapshot volta a pasta inteira, mas não volta `b.fase`, as decisões nem o estado das outras bancadas (`restoreBench`, `manager.ts:2315-2365`; INC-23).

### 1.5 Visibilidade e chat global

- O que o usuário vê: cartões (pergunta, fase, aprovação do plano), mensagens de sistema e o resumo de estado derivado sem LLM (`resumo`, `manager.ts:2397-2434`; `textoDoResumo`, `chefe.ts:60-73`). Isso é bom. Faltam três coisas: o que cada bancada entregou e deixou pendente, as decisões que o agente tomou sozinho (não existe o conceito de suposição em `src/`, `bancadas/` ou `workflows/`) e o motivo de uma parada com o próximo passo.
- Cada passo de bancada paga um resumo por LLM e solta duas mensagens de sistema ("Entendi como uma tarefa…") (`session.ts:810`, `865`; INC-28).
- O chat global consulta o chefe com o `contextText` inteiro, inclusive o `BANCADA_HELP` (`src/projects/global.ts:240-247`; INC-53). O repasse ao chefe exige confirmação do usuário (`global.ts:263-277`), o que é bom.
- Nada do nível de verificação forte/equilibrada/econômica (decisão de 16/12) existe no código. A busca por "equilibrad" e "econômic" em `src/` não encontrou nada.

### 1.6 O que preservar

O resumo de estado sem LLM, os cartões que sobrevivem ao fechar o app, o "pergunta e encerra" (`encerrar`), os snapshots antes e depois com backup ao restaurar, o repasse do chat global com confirmação, os limites e erros visíveis do bloco `bancada` e a descoberta em fases com uma intenção por execução.

---

## 2. Melhores práticas dos repositórios para esta dimensão

| Tema | superpowers | ECC | claude-mem | karpathy-skills | graphify |
|---|---|---|---|---|---|
| Ciclo de vida | brainstorming (porquê → abordagens → doc de design aprovado) → writing-plans → SDD (implementador novo por tarefa + revisão) → revisão final do ramo → finishing (`skills/brainstorming/SKILL.md:22-40`; `skills/subagent-driven-development/references/final-review.md`) | `/plan-prd` (FRAME/GROUND/DECIDE) → `/plan` → orch-* (classificar porte → pesquisar → planejar → **portão 1** → TDD → revisão → **portão 2** commit) (`skills/orch-pipeline/SKILL.md`) | Sem ciclo de produto. Continuidade por memória, `work_state` e `handoff` | Pensar antes de codar, critério de sucesso verificável, objetivo dirigido | Mapa do código. Não trata o ciclo |
| Triagem e porte | Triagem por "o que você realmente sabe": faça direto, construa com defaults ditos, mostre a mudança inteira e peça um sim, ou abra a conversa (`brainstorming/SKILL.md:20-46`). Medido: a regra absoluta empurrava tarefas pequenas para a cerimônia completa. Ficou a catraca em que o artefato escala e a aprovação não (relatório superpowers-evolucao §3.5) | Porte por 3 sinais (arquivos, contrato novo, ambiguidade), pega o maior, **dito em uma linha para o usuário corrigir**. Contrato ou API pública é no mínimo `standard`. 5 operações com "primeiro movimento" próprio (`orch-pipeline/SKILL.md`, Step 0 e tabela) | Juiz calibrado com faixas: junta sozinho com ≥ 0,8, sugere ao dono entre 0,5 e 0,8, trata como novo abaixo de 0,5 (`src/services/work-view/request-judge.mjs:29-38`) | "Declare as suposições; se houver dúvida, pergunte" | — |
| Quando perguntar e quando seguir | Na execução, **decisões, não paradas**: o agente decide e registra `Ruling: decisão — porquê — custo se errado`. Só 4 coisas param: ação irreversível, de segurança, efeito externo e plano impossível (`subagent-driven-development/SKILL.md:19-30`) | 2 portões humanos; entre eles tudo flui. O operator-approval-loop **não pergunta de novo o que o ledger já tem** (baseline gate) e ignora aprovação dada a uma versão velha (hash e época) (`skills/operator-approval-loop/SKILL.md`, Filing e Deciding) | Faixa de incerteza vai ao dono, nunca a um limiar automático sem calibração | Expor interpretações e tradeoffs | — |
| Estado e handoff | Ledger por plano (`progress.md`), que é o mapa de recuperação. Ao retomar, tarefa com linha "complete" não roda de novo (`references/resuming.md`). Pre-flight scan de conflitos entre tarefas antes da tarefa 1 (`references/preflight.md`) | `/save-session` com seções fixas: funcionou com evidência, não funcionou e por quê, decisões para não relitigar, próximo passo exato. `/resume-session` não começa a trabalhar sozinho. "O pipeline não guarda estado escondido; os documentos são a passagem" (`orch-pipeline/SKILL.md`, Handoff artifacts) | `handoff` com 8 seções, sendo **o que foi tentado e por que falhou** a mais importante (`plugin/skills/handoff/SKILL.md`). `work_state` é a lista canônica do que está aberto. `progress-states` tem uma definição única (shipped, in-progress, stalled, abandoned, unknown) usada por todos os leitores (`src/services/work-view/progress-states.mjs`) | — | — |
| Autonomia e escalada | Execução contínua dentro do plano. Teto de 5 rodadas no laço de correção, com decisão registrada no teto | loop-operator: escala sem progresso em 2 checkpoints, com a mesma falha repetida, com custo fora da janela ou com conflito travando a fila. Retoma só depois de verificação (`agents/loop-operator.md`) | Contrato de gasto sem replay: falha de cota não reprocessa backlog | — | — |
| Fechamento | Revisão final com pacote de diff, uma única onda de correção e uma re-revisão escopada. A mensagem final lista **todas** as decisões ("Rulings I made") e os minors adiados. finishing: suíte verde na árvore atual, menu fixo (merge, PR, manter), descartar só com a palavra digitada, nunca apagar arquivo não commitado sem resposta (`skills/finishing-a-development-branch/SKILL.md`) | Portão 2: diff, mensagens propostas e bloqueadores antes do commit. orch-build-mvp: **fatias verticais finas**, com o primeiro caminho ponta a ponta antes de ampliar (`skills/orch-build-mvp/SKILL.md`) | — | — | — |
| Visibilidade | Narração mínima; o ledger e os resultados das ferramentas são o registro | chief-of-staff: triagem determinística por regras antes do LLM, fila de pendências velhas e atrasadas, "hooks sobre prompts" para checklists obrigatórios (`agents/chief-of-staff.md`, Key Design Principles) | My Work: um cartão por pedido humano, com progresso, motivo e evidência | — | — |

### Qual serve melhor ao Armes, e por quê

1. **Esqueleto do ciclo: ECC (plan-prd + orch-pipeline), com os portões trocados por artefatos aprovados.** O Armes já tem cartões de aprovação. Falta a sequência com pré-condições. O porte declarado em uma linha casa com a lição de que classificar dificuldade **antes** não discrimina (AUC 0,50): o porte aqui sai **depois** de entender, decide só a cerimônia e não o modelo, e o usuário pode corrigir.
2. **Execução e acompanhamento: superpowers (decisões, não paradas, com lista exaustiva no fim).** Isso implementa direto a DECISÃO 3. Pergunta-se o que muda o produto. O resto vira suposição registrada com "custo se errado", entregue ao usuário de forma exaustiva no cartão de fim de bancada e no fechamento.
3. **Passagem entre bancadas: claude-mem `handoff` + ECC `save-session`.** É o formato certo para o relatório de entrega que falta entre bancadas (INC-12), com evidência e com "o que falhou e por quê".
4. **Autonomia: ECC loop-operator.** Troca o contador fixo de 6 por condições observáveis de progresso.
5. **Aprovações: ECC operator-approval-loop, só a parte de hash e época** (aprovação presa à versão mostrada) e a regra de não perguntar o que o registro já tem. O ledger de claims e dispatch é excessivo para o Armes.
6. **Fechamento: superpowers finishing + final-review**, adaptados. A pasta do projeto do Armes pode não ser um repositório git, porque o snapshot usa um repositório sombra em `.armes/snapshots.git` (`src/workbench/git-snapshot.ts:1-23`). Por isso o menu vira "gerar versão / publicar / manter".
7. **karpathy-skills** reforça a suposição visível, mas é prosa. No Armes ela tem de virar campo de ferramenta. **graphify** entra pouco aqui: o mapa do código (decisão 1, reimplementado em TS) pode alimentar a checagem de integração (rotas chamadas x rotas existentes) e a deriva de escopo, mas isso é de outra dimensão.

---

## 3. Propostas de mudança

Convenções: impacto alto/médio/baixo; esforço P (até 1 dia), M (2 a 4 dias), G (1 semana ou mais). "Custo" é o efeito estimado em tokens/US$ (inferência quando não há medição). Toda proposta que mexe em prompt, descrição de ferramenta ou técnica passa pelo bench antes de virar padrão, e a promoção é humana.

### Onda 0: correções baratas que destravam o resto

#### CHEF-01. Repasse do chefe com tipo único validado (corrige INC-01, INC-57)
- **Problema:** `manager.ts:1117` descarta `aprovar` e `resposta`. "Pode seguir" dito ao chefe refaz a fase aprovada, uma execução paga desperdiçada. Bloco duplicado some sem aviso (`orquestracao.ts:62`). Os testes pulam a camada que falha (`test/descoberta-fases.test.ts:209, 491`).
- **Mudança:** em `lerPedidosDeBancada`, `ok.push({ ...p, bench: b.id })`. `PedidoDeBancada` validado num só lugar (`extrairBancadas` devolve o objeto final; o manager só resolve o id). Duplicado vai para `erros`. O chefe do demo (`demoBancadaReply`, `src/core/demo.ts:60`) passa a ler "Aprovação aberta" e "Pergunta aberta" no contexto e a emitir `aprovar:true` e `resposta`. Teste pela porta pública: `m.send(pid, "pode seguir")` até o cartão da fase seguinte.
- **Origem:** ECC operator-approval-loop (entrada limpa e recusada, nunca truncada em silêncio).
- **Tipo:** correcao. **Impacto:** alto. **Esforço:** P.
- **Custo:** reduz. Evita uma execução de fase refeita por aprovação perdida (inferência: uma fase do designer custa de alguns centavos a dezenas de centavos).
- **Medir:** teste de regressão ponta a ponta no demo; contar fases reabertas por "ajuste" com texto de aprovação ("pode seguir", "aprovado") nos eventos.
- **Depende de:** INC-01, INC-57.

#### CHEF-12. Toda parada antes da entrega com motivo estruturado, cartão e aviso (corrige INC-21)
- **Problema:** só o limite de turnos tem retomada, detectado por regex (`fases.ts:62`). Tempo, US$, repetição e erro deixam a bancada "Parado", sem próximo passo e sem aviso ao chefe (`manager.ts:1134`, `2017`). Os motivos são strings (`guard.ts:58-73`).
- **Mudança:** (1) `StopGuard.check`/`repeated` passam a devolver `{ kind: "maxTurns" | "iterations" | "time" | "usd" | "repeat" | "error" | "user", msg }`, e `RunInfo.stopKind` é gravado em `b.lastRun`. (2) `onBenchEnd` trata do mesmo jeito bancadas com e sem fases: nota de continuação (como `passo.interrompido` já faz) e um cartão "Continuar de onde parou / Ajustar o pedido / Parar aqui" com motivo, custo da execução e arquivos gravados. (3) Retomada automática uma vez para `maxTurns` e `time`. **Nunca** automática para `usd` (é teto do usuário) nem para `repeat` (sem progresso pede outra ação, regra do loop-operator). (4) `avisarChefe` passa a valer também para paradas, com o motivo no aviso, e para bancadas iniciadas pelo usuário, só para registro (sem encadear).
- **Origem:** ECC `agents/loop-operator.md` (condições de escalada; retomar só depois de verificar); claude-mem, contrato de gasto sem replay.
- **Tipo:** nucleo. **Impacto:** alto. **Esforço:** M.
- **Custo:** neutro ou menor. A retomada automática já existe para turnos; o cartão evita parada morta e reinício do zero.
- **Medir:** % de execuções paradas que voltam a andar em até 1 interação do usuário; tempo parado; execuções reiniciadas do zero contra continuadas. Teste com `scriptDriver` simulando cada `kind`.
- **Depende de:** INC-21.

#### CHEF-17. Restaurar snapshot volta também o estado do projeto, sem perder a descoberta (corrige INC-23)
- **Problema:** `restoreBench` (`manager.ts:2315-2365`) volta a pasta inteira e só zera as etapas da bancada restaurada. `b.fase` continua "aprovada" com `plano/front-end.md` apagado, e as outras bancadas continuam `done` com arquivos revertidos.
- **Mudança:** (1) Em `startBench` e `onBenchEnd`, junto de `createSnapshot`, gravar `.armes/estado/<snapId>.json` com `b.fase`, `b.steps` e o `state` de **todas** as bancadas, mais a versão do registro de decisões (CHEF-07). (2) `restoreBench` restaura esse estado para todas as bancadas afetadas e lista no chat quais mudaram ("API volta a não concluída"). (3) **As decisões e respostas do usuário não são revertidas por padrão.** São fatos da conversa, não arquivos. O que foi registrado depois do snapshot aparece num cartão "Manter estas decisões? (recomendado) / Desfazer também". Suposições do agente posteriores ao snapshot ficam `desfeitas`.
- **Origem:** superpowers finishing ("arquivo nunca commitado não é seu para apagar": o padrão preserva o que o usuário disse); ECC `/checkpoint` (estado junto do commit).
- **Tipo:** correcao. **Impacto:** médio. **Esforço:** M.
- **Custo:** zero de modelo.
- **Medir:** teste: restaurar antes do design system deixa a fase "design-system" como não aprovada, o passo seguinte lê o plano existente e as outras bancadas voltam ao estado do snapshot.
- **Depende de:** INC-23, CHEF-07.

#### CHEF-20. Chat global consulta o estado, não as instruções de orquestração (corrige INC-53)
- **Problema:** `consultarChefe` manda ao modelo o `contextText` com `BANCADA_HELP`, que ensina a iniciar bancadas, e depois pede para não abrir tarefa (`global.ts:240-247`). Um bloco `bancada` volta cru. O system global tem identidade dupla (`global.ts:390-395`).
- **Mudança:** `contextoDoChefe` ganha um modo `consulta` com estado e registro (CHEF-07/CHEF-16), sem os textos de orquestração. Perguntas de estado continuam sem LLM (a regex de `global.ts:238-239` já faz isso). Acrescentar uma ferramenta `o_que_espera_por_mim` que lista, entre todos os projetos, cartões abertos, suposições não revisadas e paradas, derivada sem LLM. A identidade do system global fica uma só.
- **Origem:** ECC chief-of-staff (fila de pendências velhas; lógica determinística em script); ECC, contrato de conclusão da delegação (a resposta só sai depois de coletar).
- **Tipo:** correcao. **Impacto:** baixo. **Esforço:** P.
- **Custo:** reduz. Cerca de 700 tokens a menos por consulta, e a lista de pendências sai sem modelo.
- **Medir:** tokens por consulta; teste de que a consulta nunca devolve bloco `bancada`.
- **Depende de:** INC-53, CHEF-16.

### Onda 1: protocolo do chefe, medição e memória de passagem

#### CHEF-03. Eval do roteamento do chefe com modelo real (corrige INC-42)
- **Problema:** a orquestração só é testada contra um chefe de regex (`demo.ts:60-85`). Não existe medida de acerto de "pergunta x ajuste x aprovação x resposta x TAREFA" com o modelo que o app usa. Três bugs de repasse saíram de uso real (`2dac82f`, `f70d14b`, INC-01).
- **Mudança:** `bench/chefe/` com cerca de 40 casos em YAML. Cada caso traz o contexto montado pelo `contextText` real (fixtures de projeto), a conversa e a mensagem. A ação esperada vem como JSON (`{acao, bench, aprovar?, resposta?}` ou `responder` ou `tarefa`). Famílias de casos: dúvida sobre a entrega ("por que esse azul?"), ajuste, aprovação implícita ("ficou ótimo, bora"), resposta por posição ("a recomendada", "a segunda"), dois cartões abertos, aviso de fim com pendência, aviso "sem alterações", pedido coberto por bancada, pedido de TAREFA, mensagem "Do chat global:", pedido que contradiz uma decisão ativa. Grader determinístico sobre a ação extraída. 5 repetições por caso, variância reportada. Rodar com o modelo light e o medium do app.
- **Origem:** superpowers, micro-teste com controle e variância como métrica; ECC GateGuard (pré-registro, classes de falha).
- **Tipo:** medicao. **Impacto:** alto. **Esforço:** M.
- **Custo:** uma chamada curta por amostra. Estimativa: centavos por rodada completa no light (inferência).
- **Medir:** acurácia por família, falsos "aprovar" (o mais caro), falsos "ajuste", custo por caso. É o experimento base de CHEF-02.
- **Depende de:** INC-42, CHEF-01.

#### CHEF-02. Chefe com ferramentas de esquema fixo (regras na descrição), bloco de texto como reserva
- **Problema:** protocolo em texto livre com três campos opcionais e três camadas que precisam concordar (relatório armes-historia-testes, família A). As regras estão em prosa (`orquestracao.ts:100-114`), o formato que não ajudou no bench. O chefe não pergunta de forma estruturada: pergunta em texto livre e a resposta não vira cartão.
- **Mudança:** em `Session.handle` (`session.ts:700-751`), quando `persona.ferramentas` existir, a chamada vira um laço curto (até 3 turnos) só com estas ferramentas, sem nenhuma de arquivo:
  - `acionar_bancada({ acao: "iniciar"|"ajustar"|"aprovar"|"responder"|"retomar", bench, pedido, fala_do_usuario, resposta? })`. `fala_do_usuario` é obrigatório em `ajustar` e `responder` (o texto literal vai junto da reescrita, porque paráfrase derruba regras; superpowers task-brief). `resposta` precisa ser uma das opções do cartão aberto, e a validação devolve as opções em caso de erro. `aprovar` só é aceito com cartão de fase aberto naquela bancada, e o hash do artefato mostrado é conferido (ECC hash e época).
  - `perguntar_usuario({ pergunta, opcoes, recomendada, muda_o_que })` cria um cartão do chefe. A descrição carrega a regra da DECISÃO 3: só o que muda o produto; o resto vai para `registrar_suposicao`.
  - `registrar_suposicao` (ver CHEF-07), `abrir_tarefa` (ver CHEF-15) e `ler_entrega({ bench })`, que devolve o relatório estruturado de CHEF-08 sem ler arquivos.
  - As regras do `BANCADA_HELP` vão para as descrições destas ferramentas, no system estável, onde o bench mediu +13 pontos.
  - **Modo demo:** `demoBancadaReply` devolve `fauxToolCall` (o demo já tem `fauxToolCall` e `demoToolTurn`, `demo.ts:292-315`). **Reserva:** o parser de bloco continua para provedores sem chamada de ferramenta (inferência a conferir: `claude -p` e alguns modelos locais).
- **Origem:** ECC chief-of-staff ("hooks sobre prompts"; checklist imposto na ferramenta); relatório ecc-skills-planejamento §3.3 (roteamento que falha fechado); lição medida do Armes (regras na descrição).
- **Tipo:** chefe. **Impacto:** alto. **Esforço:** M.
- **Custo:** o system cresce cerca de 1,2 a 1,8 mil tokens estáveis e cacheáveis. Uma chamada de ferramenta acrescenta um turno curto quando há ação (inferência: menos de 1 centavo por ação com o modelo médio). O ganho vem de menos execuções erradas de bancada.
- **Medir:** A/B no `bench/chefe` (CHEF-03), bloco contra ferramentas. Promover só se a acurácia subir sem custo por mensagem acima de 1,3x. Contar no app as ações recusadas pela validação.
- **Depende de:** CHEF-03, CHEF-01, CHEF-14.

#### CHEF-08. Relatório de entrega estruturado por bancada (handoff), que governa o encadeamento (corrige INC-12, INC-34)
- **Problema:** o chefe encadeia a próxima bancada sabendo só um nome e uma frase (`orquestracao.ts:95-97`). Bancada "sem alterações" encadeia do mesmo jeito (`manager.ts:2029`). Bancada fina marca todas as etapas como feitas (`manager.ts:2027`). Dúvidas no texto final se perdem.
- **Mudança:** ferramenta `concluir_bancada` para o agente principal das bancadas finas e para o último passo das com fases. Campos obrigatórios: `feito[]` (cada item com `evidencia`: comando + código de saída, conferidos pelo núcleo nos eventos de ferramenta, `src/core/tool-events.ts`; sem evidência executada, o item cai em `nao_verificado`), `arquivos[]`, `produz[]` e `consome[]` (contratos, ver CHEF-09), `pendencias[]` (com `bloqueia: boolean`), `suposicoes[]` (vão para o registro de CHEF-07), `tentativas_que_falharam[]` (o quê e por quê) e `proximo_passo`. O núcleo grava `plano/entregas/<bancada>.md` (derivado, no formato handoff) e `b.entrega` (JSON). Regras de encadeamento em código: com `pendencias.bloqueia`, `semAlteracoes` ou `nao_verificado` não vazio, **não encadeia** e abre cartão ao usuário ("Seguir mesmo assim / Pedir correção / Parar"). Sem isso, o aviso ao chefe leva o relatório resumido (até 600 caracteres) e `benchTask` da bancada seguinte inclui os relatórios das bancadas de que ela depende. Bancada fina sem `concluir_bancada` não fica `done`: vai a um cartão "terminou sem relatório". As etapas são marcadas pelos itens de `feito`, não todas de uma vez.
- **Origem:** claude-mem `plugin/skills/handoff/SKILL.md` (8 seções, a das tentativas falhas é a principal); ECC `/save-session` (sem evidência vai para "não testado"); superpowers SDD ledger.
- **Tipo:** ferramenta. **Impacto:** alto. **Esforço:** M.
- **Custo:** algumas centenas de tokens por fim de bancada e zero chamadas extras. Substitui o resumo por LLM de cada passo (CHEF-16).
- **Medir:** pendências perdidas (dúvida escrita no texto final sem cartão), bancadas encadeadas depois de "sem alterações" (meta: zero), retrabalho em bancada seguinte por contrato ignorado. No bench de projeto (família B, CHEF-04), comparar com e sem relatório.
- **Depende de:** INC-12, INC-34, CHEF-07, CHEF-09.

#### CHEF-07. Registro único de decisões e suposições, com estado, visível ao usuário (DECISÃO 3; corrige INC-36, INC-15 em parte, INC-11 em parte)
- **Problema:** decisões são uma janela móvel (8 no chefe, `manager.ts:1058`; 40 no passo) misturada com aprovações de fase (`manager.ts:1853-1854`), espalhada por bancada (`b.decisions`) e invisível entre bancadas (INC-11). Suposições não existem. O que o agente decide sozinho some.
- **Mudança:** tabela `registro` no `store.ts` com `{ id, projeto, tipo: "decisao" | "suposicao" | "aprovacao", tema, texto, porque, custo_se_errado, reversivel, origem: "usuario" | "agente:<bancada>/<papel>" | "chefe", status: "ativa" | "substituida" | "contestada" | "revisada" | "desfeita", substitui?, at, hashArtefato? }`. Fontes: respostas a `perguntar` (decisão do usuário), `registrar_suposicao` (ferramenta para todo agente principal e para o chefe, com os campos obrigatórios `texto`, `porque` e `custo_se_errado`) e `concluir_bancada.suposicoes`. Aprovações de fase vão para `tipo: aprovacao` e não ocupam espaço de decisão. **Como chega ao usuário:** (a) o cartão de fim de fase ou de bancada mostra a lista **exaustiva** "Decisões que tomei por você" com custo se errado e um botão "Revisar" por item. Revisar abre "Manter / Mudar", e "Mudar" vira ajuste roteado para a bancada dona. (b) Um painel "Decisões e suposições" por projeto (CHEF-16). (c) O chefe e o chat global veem a contagem de suposições não revisadas. (d) O gate de entrega (CHEF-19) lista as que ficaram sem revisão e oferece "aceitar todas". A descrição de `registrar_suposicao` carrega a regra: se muda o que o usuário vê ou faz no produto, use `perguntar`; se é técnica menor, decida, registre e siga. Decisões ativas entram inteiras, em ordem estável, no prefixo dos agentes (por tema, com teto), e não como "as últimas N". Quando o usuário contradiz uma decisão ativa, a validação de `acionar_bancada` (CHEF-02) pede confirmação ("isto substitui X?").
- **Origem:** superpowers SDD ("Rulings, not stalls"; lista exaustiva no fim, `references/final-review.md`); ECC registro de decisões com status e operator-approval (não perguntar o que o ledger já tem); karpathy P1 (declarar suposições).
- **Tipo:** nucleo. **Impacto:** alto. **Esforço:** M.
- **Custo:** aumenta pouco o prefixo (decisões ativas), mas em posição estável. Reduz perguntas repetidas e retrabalho por contradição.
- **Medir:** perguntas que repetem uma decisão ativa (meta: zero); suposições revisadas e mudadas pelo usuário (taxa de suposição errada, o sinal para mover a fronteira pergunta/suposição); correções do usuário por projeto. Teste: decisão da infraestrutura chega ao pedido da API.
- **Depende de:** INC-36, INC-11, INC-15, INC-09 (dar `perguntar`/`registrar_suposicao` às bancadas finas).

#### CHEF-13. Autonomia por progresso observável, não por contagem fixa
- **Problema:** o chefe segue sozinho até 6 avisos (`orquestracao.ts:92`), tenha havido progresso ou não, e para no 7º mesmo com tudo verde.
- **Mudança:** substituir `MAX_AVISOS_SEGUIDOS` por uma regra em `avisarChefe`. Segue sozinho se a última entrega tem relatório (CHEF-08) sem pendência bloqueante, os gates da bancada passaram e a próxima bancada está "pronta" pelo grafo (CHEF-09). Para e abre cartão quando: (a) duas execuções seguidas sem progresso (sem arquivos ou com o mesmo item falhando; loop-operator); (b) parada `usd` ou `repeat` (CHEF-12); (c) alguma das 4 paradas do superpowers (destrutiva, segurança, efeito externo, plano impossível); (d) a próxima etapa do ciclo exige artefato aprovado pelo usuário (CHEF-04). Fica um teto alto de segurança (sugestão: 12) só contra laço. A mensagem "Sigo para X porque Y; Pausar" fica visível com um botão de pausa.
- **Origem:** ECC `agents/loop-operator.md`; superpowers SDD (as 4 paradas; execução contínua dentro do plano).
- **Tipo:** chefe. **Impacto:** médio. **Esforço:** P.
- **Custo:** neutro. Evita avisos e execuções inúteis e não para à toa um projeto saudável.
- **Medir:** paradas do chefe por motivo; execuções encadeadas depois de entrega sem progresso (meta: zero); interações do usuário só para "continuar" (meta: cair).
- **Depende de:** CHEF-08, CHEF-09, CHEF-12.

### Onda 2: o ciclo de vida explícito

#### CHEF-04. Ciclo de vida do projeto como máquina de estados em código (corrige INC-33)
- **Problema:** as etapas Escopo, Integração e Entrega são rótulos (`manager.ts:834-845`). "Concluído" é todas `done` (`manager.ts:829`). A ordem é prosa.
- **Mudança:** `ProjectRow.ciclo = { etapa, entradas: Record<etapa, { ok: boolean; faltas: string[] }> }` com as etapas **Produto → Arquitetura e contratos → Construção → Integração → Revisão final → Entrega**. Cada transição tem uma pré-condição conferida por código (`src/projects/ciclo.ts`, função pura `avaliarCiclo(projeto, bancadas, registro)`):
  - Produto → Arquitetura: `plano/produto.md` aprovado (hash) com critérios de aceite e nível de verificação escolhido (CHEF-05, CHEF-06).
  - Arquitetura → Construção: bancadas necessárias definidas (CHEF-10) e contratos que outras bancadas consomem aprovados (CHEF-09).
  - Construção → Integração: toda bancada necessária com relatório sem pendência bloqueante (CHEF-08).
  - Integração → Revisão final: checagens cruzadas verdes (CHEF-18).
  - Revisão final → Entrega: gate de entrega (CHEF-19).
  - `steps()` passa a mostrar o ciclo real. O chefe recebe "Etapa: X; para avançar falta: …" derivado (sem LLM). `startBench` recusa, com mensagem legível, uma bancada de construção antes da etapa certa. O usuário pode pular com "Seguir mesmo assim", registrado como decisão.
  - **Projeto existente (brownfield):** o ciclo começa em Arquitetura com um "levantamento do que existe" no lugar de Produto (ligação com a memória e o mapa da decisão 1, que são outra dimensão).
  - Mudança pequena depois da entrega não reabre o ciclo: vai pela triagem (CHEF-15).
- **Origem:** ECC `skills/orch-pipeline/SKILL.md` (fases e 2 portões, "tudo entre os portões flui"); superpowers (brainstorm → doc aprovado → plano → execução → revisão final → finishing); ECC plan-prd.
- **Tipo:** nucleo. **Impacto:** alto. **Esforço:** G.
- **Custo:** zero de modelo no motor. As etapas novas (produto, integração, revisão) têm custo próprio, descrito nelas.
- **Medir:** bench de projeto com usuário simulado (família B, proposta em `bench/RODADAS.md:55` e nunca feita): 3 a 5 apps pequenos com briefing oculto, usuário simulado barato que só responde o que for perguntado, pós-checagens determinísticas. Métricas: correções do usuário por projeto, execuções refeitas, custo total até a entrega, % que passa o gate de entrega. Comparar o fluxo atual com o ciclo.
- **Depende de:** CHEF-05, CHEF-06, CHEF-08, CHEF-09, CHEF-10, CHEF-18, CHEF-19, INC-33.

#### CHEF-05. Etapa Produto como bancada reutilizável "produto" com fases, iniciada pelo chefe (DECISÃO 3)
- **Problema:** não há especificação de produto; a descoberta começa por referências de design (`front-end/bancada.yaml:28-37`); a "Visão" do plano do front não tem dono; critérios de aceite não existem como artefato (relatório armes-docs, lacunas).
- **Mudança:** `bancadas/produto/bancada.yaml` com fases (reusa `src/projects/fases.ts`). (1) **Enquadrar:** quem usa, a dor e o que o usuário quer fazer ao abrir o app, com uma pergunta por vez, opções e recomendação. A primeira pergunta pode ser aberta, o "porquê", e `opcoes` deixa de ser obrigatória nesse caso, alinhado com a proposta do relatório superpowers-skills. (2) **Escopo v1 e fora de escopo.** (3) **Critérios de aceite observáveis** (AC-NNN: cenário, ação, resultado observável, efeito proibido, como verificar), validados por esquema na ferramenta `definir_criterios`. (4) **Contratos externos** que só o usuário conhece (fuso, moeda, formatos, quem pode ver o quê; ECC GateGuard). Gera `plano/produto.md` com "Suposições" separadas de "Decisões". O chefe a inicia em todo projeto novo (regra em código no ciclo, não em prosa). A fase Referências do front passa a ler o produto e não pergunta de novo. Decisões técnicas menores viram suposição (CHEF-07). É uma bancada nova e não uma fase no chefe porque a bancada é definição reutilizável, tem cartões e verificação próprios e o chefe continua barato.
- **Origem:** ECC `/plan-prd` (FRAME/GROUND/DECIDE; lacuna vira "a validar", nunca requisito inventado) e capability contract; superpowers brainstorming (porquê antes da abordagem; não perguntar o já respondido).
- **Tipo:** nova-bancada. **Impacto:** alto. **Esforço:** M.
- **Custo:** de 4 a 8 perguntas e 2 a 3 execuções curtas do modelo médio (inferência: dezenas de centavos). Deve se pagar em menos ajustes de fase e de integração.
- **Medir:** no bench de projeto: fato decisivo obtido (sim/não), perguntas de enchimento, perguntas repetidas depois (meta: zero), ajustes de fase pedidos pelo usuário no front.
- **Depende de:** CHEF-04, CHEF-07; dimensão de descoberta (formato das perguntas).

#### CHEF-06. Onde e como o chefe pergunta o nível de verificação (DECISÃO 2)
- **Problema:** a decisão existe e não há código. Sem um ponto fixo, a pergunta pode nunca ser feita ou ser feita fora de hora.
- **Mudança:**
  - **Quando:** uma vez por projeto, **no fim da etapa Produto**, antes da primeira bancada de construção. Nesse ponto já se sabe o que pesa no risco (contas, pagamentos, dados de terceiros, muitos usuários) e ainda não se gastou com construção. O cartão é **criado por código** em nome do chefe (`ask.kind: "verificacao"`), não depende de o LLM lembrar e não custa chamada. A transição Arquitetura → Construção (CHEF-04) exige `projeto.verificacao.nivel`.
  - **Recomendação calculada por regra** (sem LLM): Forte se o produto tem contas, pagamento, dados pessoais de terceiros ou infraestrutura nível 2 ou 3 com autorização por objeto; Econômica se o usuário declarou protótipo ou spike e a infra é local; Equilibrada nos outros casos. O cartão mostra uma linha do que muda em cada nível e o custo médio medido por nível nos projetos dele, ou "ainda não medido" sem amostras (sem inventar número).
  - **Por bancada:** pode. Override em `BenchRow.verificacao`, mudado pelo chat (ferramenta `ajustar_verificacao({ bench?, nivel })` do chefe) ou pela tela da bancada. O chefe não pergunta de novo por bancada, para evitar fadiga. Quando uma bancada em Econômica toca um gatilho de segurança detectado por regex no diff do snapshot, o relatório de entrega mostra "sugiro Forte para esta bancada" com um botão.
  - **O que roda em cada nível, no ciclo** (a dimensão de verificação detalha os verificadores; aqui fica o encaixe no ciclo):

    | Etapa | Econômica | Equilibrada (padrão recomendado) | Forte |
    |---|---|---|---|
    | Produto e contratos | Cartão de aprovação dos artefatos | Idem + checagem de construtor no plano (só leitura, uma rodada de perguntas, superpowers builder check) | Idem + revisão do plano por modelo de outro provedor |
    | Por tarefa de construção | Só gates determinísticos: build/tsc, testes da tarefa, `check`, escopo do diff, regex de slop | Determinísticos + verificador LLM de outro provedor nas fases com `verificar`, até 2 rodadas com re-verificação escopada | Determinísticos + verificador em toda tarefa, inclusive bancadas finas (testes próprios em `.scratch/`) e revisor nas tarefas de julgamento, até 3 rodadas |
    | Fim de bancada | Relatório (CHEF-08) | Relatório + revisor de código uma vez sobre o diff da bancada; security review só com gatilho de regex | Idem, com security review sempre que houver contrato de API ou auth |
    | Integração | Checagens cruzadas determinísticas (CHEF-18) | Idem + smoke e2e do fluxo principal | Idem + e2e de todos os AC com teste |
    | Revisão final | Checklist determinístico | Revisor de outro provedor sobre o pacote de diff do projeto, uma onda de correção | Idem + QA contra todos os AC por modelo forte; **marcado "a medir"** (a v19 dobrou o custo e não discriminou) |
    | Cartões intermediários | Só nas fases de descoberta | Por fase (como hoje) | Por fase + checkpoint por tarefa de julgamento |

    Os pisos de modelo vêm do relatório superpowers-evolucao (revisor nunca no light) e valem nos três níveis. O nível escolhe *quantas* verificações, nunca um modelo barato demais para julgar.
- **Origem:** superpowers, catraca de porte (o artefato escala, a aprovação não); ECC orch-pipeline (porte declarado e corrigível); decisão do dono de 16/12.
- **Tipo:** chefe. **Impacto:** alto. **Esforço:** M.
- **Custo:** a pergunta não custa nada; o efeito é o do nível escolhido.
- **Medir:** custo por projeto entregue e defeitos achados depois da entrega, por nível. Taxa de troca de nível pelo usuário (se muitos trocam, a recomendação está errada). Discriminação de cada verificador ligado em Equilibrada (só fica no padrão o que discriminar no bench).
- **Depende de:** CHEF-04, CHEF-05; dimensão de verificação (o que cada verificador faz).

#### CHEF-10. Infraestrutura decide as bancadas do projeto (corrige INC-22)
- **Problema:** nível local diz "sem bancada extra" (`guias/infra.md:9`), mas API e Banco nascem sempre e travam a conclusão (`manager.ts:87`, `829`). App mobile que precisa de banco não ganha a bancada.
- **Mudança:** a fase Infraestrutura termina com a ferramenta `definir_infraestrutura({ nivel, bancadas_necessarias[], motivo })`, validada contra a biblioteca. O manager aplica: bancadas do projeto fora da lista vão para o estado novo `nao_se_aplica`, que conta como concluída e aparece riscada com "Reativar". As que faltam viram cartão "Adicionar a bancada Banco de dados?" (`addBench` já existe, `manager.ts:2461`). O registro guarda a decisão (CHEF-07). `status()` e o ciclo ignoram `nao_se_aplica`.
- **Origem:** ECC orch-pipeline (o porte decide quais fases rodam); relatório armes-fluxo I-08.
- **Tipo:** fase-bancada. **Impacto:** médio. **Esforço:** M.
- **Custo:** reduz. Não roda API e Banco num app local (inferência: de várias execuções de bancada fina para zero).
- **Medir:** projetos locais que rodam API ou Banco (meta: zero); projetos que nunca chegam a "concluído" (meta: zero).
- **Depende de:** INC-22, CHEF-07.

#### CHEF-09. Grafo de dependências entre bancadas: contrato primeiro, ordem calculada (corrige INC-10, INC-11 em parte)
- **Problema:** o front implementa antes de existir contrato (`manager.ts:87`; `front-end/bancada.yaml:154`). A ordem é prosa (`orquestracao.ts:112`). Bancadas não leem o plano das outras (INC-11).
- **Mudança:** `bancada.yaml` ganha `produz: [{ id: contrato-api, arquivo: openapi/**, fase?: contrato }]` e `consome: [{ id: contrato-api, antesDe: layout, quando: "infra.nivel >= 2" }]`. API e Banco ganham uma **fase curta de contrato** (OpenAPI e esquema) com cartão de aprovação antes da implementação delas, o que também dá a essas bancadas um ponto para perguntar (INC-09). O manager calcula a ordem topológica (`src/projects/ciclo.ts`, `proximasProntas()`). `prepararPasso` segura a fase `layout` do front quando um contrato consumido ainda não foi aprovado e mostra "esperando o contrato da API" no lugar de deixar o agente inventar rotas. O chefe recebe "Prontas para iniciar: X, Y (motivo)" e "Esperando: Z (falta contrato-api)", derivados. `benchTask` e `pedidoDoPasso` listam os artefatos consumidos e onde estão (o arquivo, não o conteúdo colado). Ordem resultante para web nível 2: Produto → descoberta do front (até o fluxo e a infra) → contrato de Banco e API (aprovados) → implementação do front e da API, que podem rodar em paralelo se os escopos forem disjuntos (CHEF-11) → integração.
- **Origem:** ECC contrato primeiro entre consumidor e provedor (relatório ecc-skills-planejamento §3.2); superpowers Interfaces consome/produz por tarefa e pre-flight de conflitos (`references/preflight.md`).
- **Tipo:** workflow. **Impacto:** alto. **Esforço:** G.
- **Custo:** a fase de contrato custa uma ou duas execuções curtas; evita reescrever telas e rotas (inferência).
- **Medir:** no bench de projeto: rotas chamadas pelo front que não existem no contrato (meta: zero na integração); execuções refeitas por contrato divergente; uma checagem determinística na integração (CHEF-18).
- **Depende de:** INC-10, INC-11, INC-09, CHEF-04, CHEF-10.

#### CHEF-15. Triagem no chefe: tipo e porte declarados depois de entender, com caminho certo para cada um (corrige INC-13, INC-26, INC-27)
- **Problema:** um único caminho genérico TAREFA (Planner heavy, Implementer light). Teto de 8 chamadas (`armes.config.yaml:95`). Sem contexto do projeto (`session.ts:736-737`), sem snapshot, sem `gravarEm` e sem "Ajustar". Pedido pequeno paga a cerimônia inteira; pedido de defeito não começa reproduzindo o bug.
- **Mudança:** ferramenta do chefe `abrir_tarefa({ tipo: "feature"|"ajuste"|"defeito"|"refatoracao", porte: "mudanca_direta"|"plano_curto"|"bancada", porque_do_porte, resumo, criterios[], fala_do_usuario })`. O chefe diz o porte em uma linha e o usuário pode trocar (ECC). Catraca: o porte só sobe durante a execução, nunca desce. Na dúvida, o mais pesado (superpowers). Caminhos:
  - **mudanca_direta:** o agente mostra o diff inteiro num cartão "Aplicar / Ajustar" e só grava com o sim (superpowers: mostrar a mudança é o design). Snapshot antes.
  - **plano_curto:** `plan-and-build` com o resumo, as decisões ativas e os artefatos relevantes no `{{task}}`; limites próprios (como `limitesDaBancada`); snapshot antes; `gravarEm` herdado da bancada dona dos arquivos; cartão com "Ajustar" (o núcleo já aceita `revise`, `session.ts:927-934`); Planner com seção "Suposições" e "Como verificar"; Implementer sobe para medium quando o plano é prosa.
  - **bancada:** vira `acionar_bancada`.
  - Por tipo, primeiro movimento (técnica `fluxo` versionada em `tecnicas/`): `defeito` começa com um teste que reproduz a falha e falha antes da correção (conferido pelos eventos); `ajuste` atualiza os testes da especificação antes; `refatoracao` exige verde antes e depois.
- **Origem:** superpowers brainstorming (triagem por "o que você realmente sabe"); ECC orch-pipeline (porte por 3 sinais, dito em uma linha; primeiro movimento por operação); relatório superpowers-evolucao (catraca, aprovação nunca escala).
- **Tipo:** workflow. **Impacto:** alto. **Esforço:** M.
- **Custo:** reduz nos pedidos pequenos (mudança direta não roda Planner heavy) e evita TAREFA interrompida no meio (INC-13).
- **Medir:** custo por pedido de porte pequeno, antes e depois; TAREFAs que param por limite (meta: zero); trocas de porte pelo usuário (calibração); em defeitos, % com teste vermelho antes da correção.
- **Depende de:** CHEF-02, INC-13, INC-26, INC-27.

#### CHEF-14. Contexto do chefe estável, por seções, sem perder conversa nem decisões (corrige INC-14, INC-15, INC-37, INC-55)
- **Problema:** corte de 2400 caracteres pelo fim; textos fixos depois do estado; 8 falas em memória que somem ao recriar a sessão; avisos ocupando a janela; um cartão aberto por vez.
- **Mudança:** (1) Textos fixos para o system do chefe, ou para as descrições das ferramentas (CHEF-02), deixando o prefixo estável e cacheável. (2) Estado com orçamento por seção e ordem fixa, montado sem LLM: produto (resumo de `plano/produto.md`, até 600), etapa do ciclo e faltas, decisões ativas por tema (todas, com teto e as mais antigas resumidas por tema, nunca cortadas pelo fim), **todos** os cartões abertos com o id da bancada, até 3 relatórios de entrega recentes (até 400 cada), paradas com motivo e custo. (3) `Session` restaura as últimas falas da tabela de mensagens ao nascer (a lógica de `resumeSession` já existe, `session.ts:537-553`). Avisos automáticos ficam como mensagens de sistema e não contam na janela da conversa.
- **Origem:** superpowers, disciplina de cache (a primeira mensagem não muda; artefato vai como arquivo); ECC registro de decisões; lição medida do Armes (prefixo estável).
- **Tipo:** chefe. **Impacto:** alto. **Esforço:** M.
- **Custo:** reduz. O chefe é o agente mais chamado, e cerca de 1,4 mil tokens fixos passam a cachear (inferência a medir; o system atual fica abaixo do mínimo cacheável dos modelos Anthropic).
- **Medir:** taxa de cache em tokens por mensagem do chefe; custo por mensagem; casos de `bench/chefe` com projeto longo (pedido original fora da janela; troca de modelo no meio).
- **Depende de:** INC-14, INC-15, INC-37, INC-55, CHEF-07.

### Onda 3: fechar o ciclo e dar visibilidade

#### CHEF-18. Integração e revisão final como etapas reais (corrige INC-33)
- **Problema:** nada verifica front x API x banco juntos. A "Integração" é um rótulo.
- **Mudança:**
  - **Integração** (sem LLM quando possível): (a) rotas que o front chama, extraídas por busca estática (fetch/axios) ou pelo mapa do código da decisão 1, contra as rotas do OpenAPI; (b) migrações aplicam do zero; (c) `build` e `test` na raiz rodados agora; (d) smoke do fluxo principal de `produto.md` com `capturar_tela` ou Playwright (sem erro de console e com navegação funcionando). Cada falha vira item roteado pelo chefe para a bancada **dona do arquivo**, pelo `gravarEm` e pelo `produz`, com um pedido literal da falha.
  - **Revisão final** (conforme o nível, CHEF-06): pacote de diff do projeto desde o snapshot "início da construção" (`diffSnapshot`, `git-snapshot.ts:339`) gravado em arquivo; revisor de outro provedor com piso medium; achados com arquivo:linha e cenário de falha; **uma** onda de correção com a lista inteira e **uma** re-revisão escopada, sem segunda onda. O que sobra vai para a lista do gate de entrega.
- **Origem:** superpowers `references/final-review.md` (pacote, uma onda, re-revisão escopada; uma onda de correção por achado custou mais que todas as tarefas); ECC module-regression e verification-loop (sem comando é lacuna, não aprovação); ECC orch-build-mvp (o primeiro caminho ponta a ponta prova a integração).
- **Tipo:** workflow. **Impacto:** alto. **Esforço:** G.
- **Custo:** a integração determinística custa execução de comandos e quase nada de modelo. A revisão final é o item caro: em Equilibrada, uma chamada de revisor e no máximo uma onda; em Forte, a mais, e só fica no padrão depois de medida (lição v19).
- **Medir:** defeitos de integração achados aqui contra os achados pelo usuário depois; falsos positivos do revisor (achado sem arquivo:linha válido); custo da etapa por nível.
- **Depende de:** CHEF-04, CHEF-09, CHEF-06, INC-33; dimensão de verificação (formato do parecer).

#### CHEF-19. "Projeto concluído" e "entrega" definidos por gate, mais finalização segura
- **Problema:** concluído = todas `done` (`manager.ts:829`); não existe entrega nem finalização; nada garante que o app roda, que os AC foram cumpridos ou que o usuário viu as decisões tomadas por ele.
- **Mudança:** dois estados distintos. **Concluído** é o fim da construção com integração verde. **Entregue** é o gate passado e a escolha do usuário feita. Gate de entrega para web, em código (`src/projects/entrega.ts`), sempre **rodado na árvore atual**:
  1. toda bancada necessária com relatório sem pendência bloqueante;
  2. cada AC de `produto.md` com evidência (teste ou comando com saída 0, ou "manual" confirmado pelo usuário no cartão);
  3. `install`, `build`, `test` e `lint` com saída 0 agora;
  4. o app sobe e o smoke do fluxo principal passa;
  5. `README` com "como rodar" e `.env.example` sem segredo (regex de chaves);
  6. nenhuma checagem determinística de slop (lorem, `href="#"`, handler vazio, TODO);
  7. lista exaustiva "Decisões que tomei por você" e suposições não revisadas, com "aceitar todas" ou revisar.
  - Item que falha vira cartão com a correção roteada.
  - Menu fixo de finalização: **"Gerar versão"** (commit num git real do projeto: `git init` se não houver, mensagem proposta e mostrada, tag `v1`; nunca toca o repositório sombra), **"Publicar"** (só se a bancada Publicação existir no projeto) ou **"Manter como está"**.
  - Nada é apagado: limpeza de `.scratch/`, artefatos e referências só com resposta explícita; sem resposta, fica. Descartar trabalho só com a palavra digitada.
- **Origem:** superpowers `skills/finishing-a-development-branch/SKILL.md` (suíte verde na árvore atual; menu fixo; arquivo não commitado não é seu para apagar) e `references/final-review.md` (lista exaustiva); ECC portão 2 (diff e mensagens propostas antes do commit).
- **Tipo:** workflow. **Impacto:** alto. **Esforço:** M.
- **Custo:** quase todo determinístico; uma mensagem de commit pode ser montada por template.
- **Medir:** % de projetos "concluídos" que passam o gate na primeira tentativa; itens que reprovam por categoria; no bench de projeto, defeitos encontrados pelo usuário simulado depois da entrega.
- **Depende de:** CHEF-04, CHEF-05, CHEF-07, CHEF-08, CHEF-18.

#### CHEF-11. Bancadas em paralelo só com escopos disjuntos (corrige INC-35)
- **Problema:** `gravarEm` sobrepostos e até 3 bancadas por resposta, sem trava (`orquestracao.ts:11`, `manager.ts:2217-2219`). Snapshot e restauração valem para a pasta inteira.
- **Mudança:** (1) `startBench` calcula a interseção de globs entre o `gravarEm` da bancada e o das bancadas `running` do mesmo projeto. Com sobreposição, a nova entra numa fila ("começa quando a API terminar") em vez de falhar ou correr junto. (2) Layout de pastas por bancada nos projetos web novos (`web/`, `api/`, `db/` com `package.json` próprio ou workspace) para que front e API possam correr em paralelo depois do contrato (CHEF-09). (3) `package.json` da raiz fica com uma bancada dona; as outras pedem mudança pelo relatório.
- **Origem:** superpowers `dispatching-parallel-agents` (paralelo só para domínios independentes); ECC orch-pipeline (fila de merge, citada como escalada).
- **Tipo:** nucleo. **Impacto:** médio. **Esforço:** M.
- **Custo:** neutro; evita sobrescrita e execução refeita.
- **Medir:** teste: duas bancadas com escopo sobreposto não rodam juntas; no bench de projeto, tempo total com paralelo permitido contra serial.
- **Depende de:** INC-35, CHEF-09.

#### CHEF-16. Painel "Andamento do projeto" derivado, e fim do resumo por LLM em cada passo (corrige INC-28)
- **Problema:** o usuário não vê o que cada bancada entregou, o que ficou pendente, as decisões do agente e por que algo parou. Cada passo paga um resumo por LLM e solta duas mensagens de sistema (`session.ts:810`, `865`).
- **Mudança:** (1) Sessões de bancada com `semResumo: true`; a mensagem de fim sai de um template sobre o relatório (CHEF-08) e o `RunInfo` (motivo, custo, arquivos). (2) Painel por projeto (`resumo()` ganha campos e a UI um painel): etapa do ciclo com faltas; por bancada, estado com definição única (`rodando | esperando você | parada: <motivo> | concluída | não se aplica`, nos moldes de `progress-states` do claude-mem), último relatório e pendências; cartões abertos; "Decisões e suposições" com filtro "não revisadas"; custo por etapa e por nível de verificação; ações ("Continuar", "Pausar o chefe", "Revisar"). (3) O chefe e o chat global leem a mesma estrutura (CHEF-20).
- **Origem:** claude-mem work-view (um cartão por pedido, estados com uma definição só; `src/services/work-view/progress-states.mjs`); ECC chief-of-staff (briefing com fila de pendências velhas).
- **Tipo:** ui. **Impacto:** médio. **Esforço:** M.
- **Custo:** reduz. Uma chamada medium a menos por passo de bancada (na front-end são dezenas de passos por projeto; inferência).
- **Medir:** chamadas e US$ por projeto antes e depois; perguntas do usuário ao chefe do tipo "o que está acontecendo?" (devem cair).
- **Depende de:** INC-28, CHEF-07, CHEF-08, CHEF-12.

### Ordem sugerida

1. **Onda 0** (dias): CHEF-01, CHEF-12, CHEF-17, CHEF-20. São correções com teste e não dependem de medição.
2. **Onda 1**: CHEF-03 (medir) → CHEF-14 → CHEF-02 (promover só se o A/B mostrar ganho) → CHEF-07 → CHEF-08 → CHEF-13.
3. **Onda 2**: CHEF-05 e CHEF-06 → CHEF-10 → CHEF-09 → CHEF-04 (o motor do ciclo liga as peças) → CHEF-15.
4. **Onda 3**: CHEF-18 → CHEF-19 → CHEF-11 → CHEF-16. O bench de projeto com usuário simulado (descrito em CHEF-04) começa na Onda 1, sem esperar o ciclo completo: ele é o juiz das ondas 2 e 3.

---

## 4. O que NÃO trazer

- **chief-of-staff do ECC como agente.** É triagem de e-mail, Slack e LINE com rascunhos de resposta. Só servem os princípios: lógica determinística em script, checklist imposto pela ferramenta e fila de pendências velhas.
- **operator-approval-loop inteiro** (claims, dispatch, receipts, auto-TTL). O Armes não envia nada a terceiros; basta a aprovação presa ao hash do artefato mostrado e a regra de não perguntar o que o registro já tem. **Auto-aprovação por prazo, em especial, não:** contraria "promoção sempre humana".
- **"Continuous execution" do superpowers ao pé da letra** (não parar entre tarefas). O dono quer ser guiado. Fica a versão do Armes: sem parada durante a implementação de uma fase (decisões viram suposições), com cartão nos pontos que mudam o produto e no fim de fase e de bancada.
- **Worktrees, merge e PR do finishing do superpowers.** A pasta do projeto do Armes não é necessariamente um repositório git, e o snapshot usa um repositório sombra. Adaptado para "Gerar versão / Publicar / Manter".
- **Laço GAN do orch-build-mvp** (até 15 iterações, nota 7,0). O próprio ECC estima cerca de 20x o custo, e o Armes mediu que verificador final caro não discriminou (v19).
- **Juízes calibrados do claude-mem para decidir sozinho.** O limiar automático exige rótulos humanos (97 pares) que o Armes não tem. Ficam as três faixas como ideia para o roteamento (decide, sugere, pergunta) só depois de rótulos de CHEF-03.
- **Classificar dificuldade ou porte antes de entender o pedido.** AUC 0,50 medido. O porte de CHEF-15 sai depois de entender, decide só a cerimônia e pode ser corrigido pelo usuário.
- **Dar ao chefe ferramentas de leitura de arquivos.** Encareceria o agente mais chamado e o transformaria em executor. Ele lê relatórios estruturados (`ler_entrega`), não código.
- **Verificador independente sempre ligado no fim** e **orçamento no contexto a cada turno**: medidos como caros e sem ganho (v19; 2,8x o custo). A revisão final em Forte fica marcada "a medir".
- **Regras de orquestração em prosa no prompt geral** (o caminho atual do `BANCADA_HELP`): 4 tentativas no ruído. Vão para descrições de ferramentas ou para gates em código.
- **Prompt Defense Baseline e regra de 80% de cobertura do ECC.** Fora desta dimensão; o primeiro é prosa sem medição e o segundo é métrica de vaidade para apps pequenos.
- **Observer em segundo plano e servidor de memória externo** (claude-mem com Bun/Chroma). Decisão 1 do dono: reimplementar em TS o essencial.

---

## 5. Riscos e perguntas em aberto para o dono

### Riscos
1. **Chefe com ferramentas em provedores sem tool calling.** Inferência a conferir: o caminho `claude -p` e alguns modelos locais podem não suportar chamadas de ferramenta no formato do pi-ai. Mitigação: manter o bloco de texto como reserva e escolher o protocolo pela capacidade do modelo.
2. **Mais etapas = mais cerimônia.** Produto, contrato, integração e gate podem cansar em apps pequenos. Mitigação: o porte (CHEF-15) e o nível Econômica encurtam o ciclo; medir no bench de projeto se o total de interações do usuário cai, e não só a qualidade.
3. **A ordem contratual muda a experiência atual do front.** A descoberta do front passa a parar antes do layout, esperando o contrato. Pode parecer lentidão se não estiver bem visível ("esperando o contrato da API").
4. **Suposições demais viram ruído.** Se cada agente registrar dezenas, a lista exaustiva perde valor. Mitigação: teto por execução na ferramenta, agrupamento por tema e medir a taxa de suposições mudadas pelo usuário.
5. **Custo de medição.** CHEF-03 é barato. O bench de projeto com usuário simulado custa de alguns dólares por rodada (inferência). É o único jeito de medir "menos correções ao longo do caminho".
6. **Paralelismo e snapshot da pasta inteira.** Restaurar com duas bancadas rodando continua proibido (`manager.ts:2324`). Com mais paralelo, a restauração fica menos disponível. O layout por pastas (CHEF-11) ajuda, mas o snapshot continua global.

### Perguntas para o Breno
1. **Nível de verificação:** concorda com a pergunta única no fim da etapa Produto, com override por bancada pelo chat ou pela tela e sem nova pergunta por bancada? O padrão recomendado deve ser Equilibrada?
2. **Etapa Produto:** prefere uma bancada nova "produto" (reutilizável, com fases e cartões) ou que o próprio chefe conduza essa conversa?
3. **Ordem web:** aceita parar o front antes do layout até o contrato da API e do banco ser aprovado? Ou prefere uma **fatia vertical** primeiro (um fluxo ponta a ponta com front + API + banco), como o orch-build-mvp sugere?
4. **Infra local:** quando a infraestrutura for "Local", API e Banco devem ir para "não se aplica" sozinhos (com Reativar), ou o chefe deve perguntar?
5. **Entrega:** "Gerar versão" pode criar um git real na pasta do projeto (`git init` + commit + tag) quando não houver um? Ou a entrega deve ser só zip ou pasta?
6. **Autonomia:** quer manter um teto rígido de avisos seguidos (sugestão: 12) além das condições de progresso? Ou só as condições?
7. **Restauração:** as decisões e respostas suas, dadas depois do snapshot, devem ser mantidas por padrão ao restaurar (proposta) ou revertidas junto com os arquivos?
8. **Paralelo:** aceita mudar o layout dos projetos web novos para pastas por bancada (`web/`, `api/`, `db/`) para permitir front e API em paralelo?
