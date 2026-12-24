# Como outros agentes de código expõem níveis e orquestração

Pesquisa feita em 2026-12-24. Somente leitura no repositório; nenhum modelo pago foi chamado.

## 0. O essencial

1. A maioria separa dois eixos: **quanto o modelo pensa** (esforço) e **quantos agentes trabalham** (orquestração). No Claude Code o ultracode é uma chave à parte, não um sexto nível de esforço. No Codex o nível mais alto (Ultra) é o que liga a delegação proativa. (URLs em 2.1 e 2.2.)
2. Níveis que escondem o modelo têm um risco conhecido: o Amp lançou um "dial" low/medium/high/ultra em julho de 2026 e o retirou em novembro, trocando por seletor de modelo + esforço. Motivo declarado: o modelo passou a decidir quem paga. https://ampcode.com/news/bye-bye-dial
3. Os dois padrões com medição favorável em código: **revisor com contexto limpo** e **líder forte + trabalhador barato, com um só escritor**. https://cognition.com/blog/multi-agents-working , https://cognition.com/blog/devin-fusion
4. Em comparações controladas, um agente único bem ajustado empata ou vence sistemas multiagente, em geral a custo menor. https://arxiv.org/html/2612.28759v1 . A exceção medida pelo fornecedor é o par líder + executor do item 3.
5. Forçar delegação piora o resultado; disponibilizar subagentes não garante uso. https://cognition.com/blog/making-fable-cheaper-than-opus , https://arxiv.org/html/2612.28759v1
6. Sinal de preço que os produtos mostram: rótulos relativos (mais barato / bem mais caro), multiplicador de tokens, ou aviso de execução grande. Quase nenhum promete valor em dólar por nível.

## 1. Como ler

Marcas usadas:

- **[DOC]** documentação ou anúncio oficial.
- **[MEDIDO]** número publicado pelo fornecedor ou por artigo; não reproduzi nenhum.
- **[OPINIÃO]** posição de quem escreveu.
- **[BUSCA]** só vi no resumo da busca; não abri a fonte primária. Confiança baixa.
- **[INF]** inferência minha.

Limitações: a maior parte das páginas foi lida por meio da extração que a ferramenta de busca de páginas devolve (um modelo pequeno resume a página), não o HTML cru. Poucas vieram em texto integral (workflows, custos, effort e preços da Anthropic). Vários domínios redirecionaram: cognition.ai para cognition.com, factory.ai para factory.com, developers.openai.com/codex para learn.chatgpt.com, e a documentação do Cursor (cursor.com/docs) para docs.grok.com.

Instruções em páginas: as páginas de code.claude.com trazem no cabeçalho um bloco dirigido a agentes (pede para usar uma API de busca do site). Ignorei. Não vi outra tentativa de instrução.

## 2. Ferramenta por ferramenta

### 2.1 Claude Code (Anthropic)

**O que o usuário escolhe.** Modelo (`/model`), esforço (`/effort`: low, medium, high, xhigh, max) e a chave ultracode. [DOC] https://code.claude.com/docs/en/model-config

**O que muda por baixo.**
- Padrão `medium` em Opus 5.5+, Sonnet 5.5+, Haiku 5.5 e Fable 5.2; `max` vale só para a sessão; o mesmo nome de nível não equivale entre modelos. [DOC] idem
- Ultracode é uma configuração, não um nível: o Claude passa a escrever e rodar um workflow (script que orquestra subagentes) em cada tarefa substancial. `--effort ultracode` liga em xhigh, mas dá para combinar com outro esforço. [DOC] idem
- Workflows: até 16 agentes simultâneos por padrão, 1.000 chamadas de agente por execução; sem entrada do usuário no meio; retomáveis. [DOC] https://code.claude.com/docs/en/workflows
- Guia de tamanho (conselho, não teto): small < 5 agentes, medium < 10 (padrão), large < 50. [DOC] idem
- Modelo dos agentes: o que o script ou a definição pedir; senão o da sessão. [DOC] idem
- Subagentes: modelo e esforço por definição; concorrência 64 (32 com pouca memória); profundidade 3; ultracode é isento do limite de concorrência. [DOC] https://code.claude.com/docs/en/sub-agents
- `opusplan`: Opus no plano, Sonnet na execução. [DOC] https://code.claude.com/docs/en/model-config

**Sinais de preço.**
- Aviso "Large workflow" acima de 25 agentes ou 1,5 milhão de tokens projetados; não pausa nada; some com ultracode ligado. [DOC] https://code.claude.com/docs/en/workflows
- Agent teams gastam cerca de 7x os tokens de uma sessão comum quando os colegas rodam em modo de plano. Recomenda Sonnet para colegas e `model: haiku` para subagentes simples. [DOC] https://code.claude.com/docs/en/costs
- Média corporativa de cerca de US$ 13 por desenvolvedor por dia ativo. [MEDIDO] idem

### 2.2 OpenAI Codex

**O que o usuário escolhe.** Modelo (Astra, Sol, Terra, Luna) e esforço: Light/low, Medium, High, Extra High, Max, Ultra. [DOC] https://learn.chatgpt.com/docs/models

**O que muda por baixo.**
- Ultra usa subagentes em paralelo em partes separáveis da tarefa; a própria doc diz que a maioria das tarefas não precisa de Max nem Ultra. Luna tem Max e não tem Ultra. [DOC] idem
- Fora do Ultra, o Codex delega quando o usuário pede ou quando instruções do projeto/skill pedem. [DOC] https://learn.chatgpt.com/docs/agent-configuration/subagents
- Subagentes herdam modelo e esforço (`agents.default_subagent_model`, `agents.default_subagent_reasoning_effort`); teto `agents.max_concurrent_threads_per_session`; embutidos `default`, `worker`, `explorer`. [DOC] idem
- Orientação: Luna para trabalho estreito e de alto volume; esforço high para revisores. [DOC] idem

**Sinais de preço.** Créditos por 1M tokens (entrada / cache / saída): Astra 6.3: 200/10/1000; Sol 6.2: 50/2,5/250; Terra 6.1: 25/1,25/125; Luna 6: 2,5/0,25/12,5. Modo Fast 2x. Subagentes somam tokens à mesma tarifa. [DOC] https://help.openai.com/en/articles/20001106-codex-rate-card

### 2.3 Amp

**Linha do tempo.** [DOC] https://ampcode.com/chronicle
- Modos nomeados smart/deep/rush/large (cada nome escondia modelo, prompt e esforço).
- 2026-07-09: "Dial" low/medium/high/ultra, pergunta única: quão difícil é a tarefa. https://ampcode.com/news/the-dial
- 2026-09: dial personalizável; Amp grátis com computação e chaves próprias.
- 2026-11-12: dial removido, entra seletor de modelo. https://ampcode.com/news/bye-bye-dial

**O dial de julho** (modelo / segundo parecer "Oracle"): low = GLM-5.2 / GPT-5.6 Sol; medium = Sol medium / Sol high; high = Sol xhigh / Fable 5; ultra = Fable 5 / Sol. Migrar de um nível para outro trocava modelo, prompt, esforço e o consultor. Conselho: começar em medium, baixar quando a tarefa é clara, subir quando errar custa mais que esperar. [DOC] https://ampcode.com/news/the-dial

**Hoje.** Seletor com padrão "Staff Pick", até 8 modelos favoritos, esforço por modelo, selo mostrando quem paga; trocar de modelo no meio perde o cache do prompt; subagentes Task e Read Thread rodam modelos Claude por padrão. [DOC] https://ampcode.com/docs/the-dial

**Por que saiu.** Com assinaturas e chaves próprias, o modelo passou a definir a cobrança, e o dial acumulou ajustes para cobrir as combinações. [DOC] https://ampcode.com/news/bye-bye-dial

### 2.4 Cursor

**O que o usuário escolhe.** Modelo, ou Auto com três objetivos: Intelligence, Balance, Cost. [DOC] https://cursor.com/changelog/router (2026-07-22; disponibilidade declarada: Teams e Enterprise)

**O que muda por baixo.** Um classificador estima a complexidade de cada turno; turnos simples vão ao modelo barato e os demais a um roteador com orçamento médio por turno conforme o modo. [DOC] https://cursor.com/blog/how-cursor-router-works

**Medições do fornecedor.** Intelligence acima da satisfação do Fable com 68% menos custo; Balance acima do Opus 4.8 com 41% menos; custo medido em tráfego real inclui perda de cache por troca de modelo. [MEDIDO] idem

**Subagentes.** Embutidos Explore e Browser; frontmatter com `model` (padrão inherit, aceita `[effort=high]`), `readonly`, `is_background`; um subagente pode criar outro, que já não cria mais nenhum; cinco em paralelo custam cerca de cinco vezes um agente; recomendam começar com 2 ou 3 focados e um verificador independente. [DOC] https://docs.grok.com/build/agents-window/subagents

**`/multitask`** (abril de 2026) dispara subagentes assíncronos. [BUSCA] https://cursor.com/changelog/04-24-26

**Enxame planejador/trabalhador** (2026-07-20): reconstruir o SQLite em Rust. Planejador Opus 4.8 + trabalhadores Composer 2.5 custou US$ 1.339; GPT-5.5 em todos os papéis, US$ 10.565; qualidade parecida. Trabalhadores consumiram pelo menos 69% dos tokens; no par Opus/Composer o planejador ficou com cerca de dois terços do custo. Ressalva dos autores: uma só tarefa. [MEDIDO] https://cursor.com/blog/agent-swarm-model-economics

### 2.5 Devin (Cognition)

**O que o usuário escolhe.** Um "agente": Lite (mais barato, tarefas bem delimitadas), Normal (padrão), Ultra (mais capaz, bem mais caro), Fusion (fronteira + modelo econômico), SWE-2 e SWE-2.1 (com esforço próprio). Admin decide quais aparecem. [DOC] https://docs.devin.ai/get-started/first-run.md

**Fusion por baixo.** Dois agentes persistentes, cada um com contexto e cache: o principal (fronteira) planeja, decide e revisa; o "sidekick" (barato) executa. Classificadores trocam de modelo na hora da compactação, quando o cache já se perderia. [DOC] https://cognition.com/blog/devin-fusion (2026-06-29, dados atualizados em 08-07)

**Medições do fornecedor.** São duas variantes do benchmark; não comparar notas entre os blocos.

| Conjunto | Configuração | Nota | US$ por tarefa |
|---|---|---|---|
| FrontierCode 1.1 Extended | Fusion | 63,1 | 1,35 |
| FrontierCode 1.1 Extended | Opus 5 medium | 63,6 | 3,51 |
| FrontierCode 1.1 Extended | Fable 5 xhigh | 64,9 | 10,53 |
| FrontierCode 1.1 | Fable 5 low | 60,8 | 4,03 |
| FrontierCode 1.1 | Fable 5 low + sidekick | 60,7 | 1,86 |
| FrontierCode 1.1 | Opus 4.8 medium | 55,4 | 3,06 |
| FrontierCode 1.1 | Opus 4.8 medium + sidekick | 54,6 | 2,04 |

[MEDIDO] https://cognition.com/blog/devin-fusion , https://cognition.com/blog/making-fable-cheaper-than-opus

Aprendizados do mesmo fornecedor: delegar julgamento sai pela culatra; forçar mais delegação tende a piorar; o pedido de entrega precisa trazer restrições, casos de borda e critério de pronto; delegação ajuda pouco em tarefa curta e depuração em série. [OPINIÃO apoiada em medição] idem

### 2.6 Factory (Droid)

**Missions** (orquestrador, trabalhadores, validadores; modelo e esforço configuráveis por papel). [DOC] https://docs.factory.com/docs/missions/reference
- Contrato de validação (lista de comportamentos verificáveis) escrito antes do código; um trabalhador novo por funcionalidade, em série; ao fim de cada marco, validadores de escrutínio (código) e de teste como usuário, que apontam mas não corrigem. [DOC] https://factory.com/news/missions-architecture (2026-04-10)
- Numa missão de 16,5 h: 185 execuções; 778,5M tokens, sendo orquestração cerca de 4%, implementação 62%, validação 34%; 21 das 61 funcionalidades implementadas foram correções; marcos fecharam em 2 a 4 rodadas. [MEDIDO] idem
- Hoje está **descontinuado** em favor de "workstreams". [DOC] https://docs.factory.com/cli/features/missions

**Workstreams.** Orquestrador divide o objetivo em áreas, um agente por área, em paralelo, com pasta compartilhada e PRs; a doc avisa que gasta mais que uma sessão única. Não explica por que substituiu Missions. [DOC] https://docs.factory.com/docs/workstreams/overview

**Factory Router / Auto Model.** Roteia por tarefa; anuncia 63% de economia contra preço de modelo de fronteira. [MEDIDO, sem método na página] https://docs.factory.com/model-independence/factory-router

### 2.7 Gemini CLI e Antigravity CLI (Google)

- Para planos individuais o Gemini CLI parou de atender em 2026-06-18, substituído pelo Antigravity CLI, com subagentes e trabalho em segundo plano. [DOC] https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/
- Antigravity: opção "Orchestrator" no seletor = planejador maior + executor mais rápido (planejador explora, planeja e revisa; executor edita e testa); subagentes em paralelo com contexto limpo; `/boost` e `/teamwork` só em planos pagos. A página não detalha o que `/boost` muda. [DOC] https://antigravity.google/docs/features/?tab=cli
- Gemini CLI (empresas e chave paga): subagentes com `model: inherit`, `max_turns` 30, limite de 10 min, sem recursão. [DOC] https://geminicli.com/docs/core/subagents/

### 2.8 OpenCode

Agentes primários Build e Plan; subagentes General e Explore. Cada agente tem modelo (com sufixo de variante, por exemplo `#high`), teto de passos `steps` e permissão de quais subagentes pode chamar. Não há nível global nem orientação de custo. [DOC] https://opencode.ai/docs/agents/

### 2.9 Kilo, Roo, Cline

- **Kilo:** o modo Orchestrator está descontinuado; Code, Plan e Debug delegam sozinhos a `general`/`explore`. A página não dá o motivo explícito. [DOC] https://kilo.ai/docs/code-with-ai/agents/orchestrator-mode
- **Roo Code:** encerrou extensão, Cloud e Router em 2026-05-15. [BUSCA] https://roocode.com/blog/sunsetting-roo-code-extension-cloud-and-router (a URL hoje redireciona para roomote.dev)
- **Cline:** Plan (não edita) e Act, com opção de modelos diferentes (forte no plano, rápido na execução). [DOC] https://docs.cline.bot/core-workflows/plan-and-act.md . Subagentes só na CLI e no Desktop; custo somado ao total da sessão, sem detalhar. [DOC] https://docs.cline.bot/features/subagents.md

### 2.10 GitHub Copilot CLI e Replit

- **Copilot "Rubber Duck":** revisor de outra família de modelo, chamado depois do plano, depois de implementação complexa, antes de rodar testes, quando o agente trava ou a pedido. Sonnet + revisor cobriu 74,7% da diferença entre Sonnet e Opus no SWE-Bench Pro. [MEDIDO] https://blog.github.com/ai-and-ml/github-copilot/github-copilot-cli-combines-model-families-for-a-second-opinion/ (2026-04-06)
- **Replit:** Free (roteamento automático), Auto, Power (menos créditos) e Max (modelos mais capazes e esforço maior). Economy foi extinto. A página não diz se teste ou revisão mudam. [DOC] https://docs.replit.com/references/agent/agent-modes.md

## 3. Quadro resumido

| Produto | Seletor | Nível alto liga agentes? | Verificação muda com o nível? | Sinal de preço |
|---|---|---|---|---|
| Claude Code | esforço + chave ultracode | sim (ultracode) | o workflow pode revisar entre agentes | aviso de execução grande |
| Codex | modelo + esforço | sim (Ultra) | não documentado | créditos por token |
| Amp (hoje) | modelo + esforço | não | não | quem paga cada modelo |
| Cursor | modelo ou Auto (3 objetivos) | não | não | tarifa do modelo roteado |
| Devin | agente nomeado | Fusion: 2 agentes | líder revisa | mais barato / bem mais caro |
| Factory | sessão, workstream, Auto | workstream (ação explícita) | Missions: validadores por marco | gasta mais que sessão única |
| Antigravity | modelo ou Orchestrator, /teamwork | sim | planejador revisa | exige plano pago |

Não encontrei nenhum produto em que o usuário escolha um único nível que fixe ao mesmo tempo especialistas por papel, modelos, paralelismo e verificação. O dial do Amp foi o mais próximo e saiu. [INF]

## 4. Argumentos contra multiagente e o que recomendam no lugar

### 4.1 Cognition, 2025: "Don't Build Multi-Agents"
Agentes em paralelo trabalham com suposições diferentes e tomam decisões implícitas que conflitam. Recomenda um agente único linear com contexto contínuo e, para tarefas longas, compactação. [OPINIÃO] https://cognition.com/blog/dont-build-multi-agents (2025-06-12)

### 4.2 Cognition, 2026: revisão da posição
O alerta continua valendo para vários escritores em paralelo. Funciona: vários agentes dando inteligência e **um só escrevendo**. https://cognition.com/blog/multi-agents-working (2026-04-22)
- Revisor sem contexto prévio: cerca de 2 bugs por PR, 58% graves. [MEDIDO] O agente autor filtra os achados com o que o usuário pediu, para não entrar em laço nem sair do escopo.
- "Amigo esperto" (modelo pequeno consulta um grande): o teto de qualidade fica no modelo principal; funciona bem entre dois modelos fortes.
- Gerente com filhos: map-reduce com gerente; enxames sem estrutura são em grande parte distração. [OPINIÃO]

### 4.3 Anthropic
- Começar com um agente; multiagente usa 3 a 10x mais tokens. Vale em três casos: proteger contexto, paralelizar (ganho é cobertura, não velocidade) e especializar (ferramentas demais ou instruções que conflitam). Dividir por contexto, não por papel (quem implementa escreve os testes). Verificador separado funciona, mas tende a declarar vitória cedo sem critérios explícitos. [DOC/OPINIÃO] https://claude.com/blog/building-multi-agent-systems-when-and-how-to-use-them (2026-01-23)
- Sistema de pesquisa: +90,2% sobre agente único em avaliação interna de pesquisa, com cerca de 15x os tokens de um chat; código tem menos partes paralelizáveis. [MEDIDO] https://www.anthropic.com/engineering/multi-agent-research-system
- Alternativa barata, o conselheiro: executor Sonnet consulta Opus; +2,7 pontos no SWE-bench Multilingual com 11,9% menos custo por tarefa; `max_uses` limita. [MEDIDO] https://claude.com/blog/the-advisor-strategy (2026-04-09)

### 4.4 Artigos
- Luyten et al. (Cambridge e Google, 2026-12-17) https://arxiv.org/html/2612.28759v1 [MEDIDO]
  - SWE-bench Lite, Sonnet 5: único 74,3% vs multi 72,7% (diferença -1,7, IC 95% [-5,8; +1,4]).
  - Claude Code com subagentes disponíveis: **0 de 300 execuções criaram subagente**; 73,3% a US$ 0,43 vs 73,7% a US$ 0,33 do agente único deles.
  - Coordenador Sonnet 5 + trabalhadores Haiku 4.5 (BrowseComp-Plus, não é código): 66,8% a US$ 1,51, abaixo do Sonnet 5 único com 79,6% a US$ 1,25. Os autores não generalizam.
  - Multi ajuda sobretudo com modelos mais fracos; paralelismo reduz a cauda de latência. Recomendação: otimizar o agente único e só então somar agentes, com comparação controlada.
- Kim et al. (v3, 2026-04-08) https://arxiv.org/abs/2512.08296 [MEDIDO]: 260 configurações; de +80,8% (raciocínio financeiro decomponível) a -70% (planejamento sequencial) contra o agente único.
- Fu et al. (v2, 2026-10-09) https://arxiv.org/abs/2606.05670 [MEDIDO]: com GPT-4.1, só 1 de 6 fluxos multiagente superou o agente único; os outros ficaram 1,71 a 8,76 pontos abaixo.
- Han Li et al. (2026-10-07) https://arxiv.org/abs/2610.10263: 13 modos de falha específicos de concorrência em Codex, Claude Code e Kimi Code (o resumo não dá tamanho de efeito).

### 4.5 Medição interna já registrada no Armes
Nas 6 tarefas "multi", o agente único passa 6 de 6, então multiagente só pode empatar em acerto e perder em custo (`docs/ARQUITETURA-REVISAO.md:85`; não reexecutei).

## 5. Padrões que se repetem [INF]

1. Explorar em paralelo é seguro; escrever em paralelo só com partes realmente disjuntas.
2. O ganho mais consistente vem da verificação independente, não de mais implementadores.
3. Economia vem de baratear quem executa, mantendo forte quem decide. Trabalhador fraco em tarefa com julgamento perde.
4. "Orquestrador" como modo que o usuário liga está sumindo como modo próprio (Kilo) e virando capacidade do agente principal, ou ação explícita para trabalho grande (workstreams, ultracode, teamwork).
5. Se o nível pesado deve mesmo dividir trabalho ou revisar, isso precisa ser imposto pelo código, não só sugerido no prompt (0/300 acima).

## 6. Implicações para os 5 níveis + ultracode [INF, nada medido no Armes]

### 6.1 Estado atual relevante
- Esforço aceito no chat: minimal, low, medium, high; não há xhigh nem max (`src/conversa/conversa.ts:57`).
- Modelo e esforço escolhidos no chat só chegam ao chefe (`src/conversa/projeto.ts:81`).
- Tetos fixos por mensagem: 8 delegações, US$ 3 em especialistas, 60 turnos (`src/conversa/conversa.ts:121-128`).
- Especialistas usam leve/medio/pesado; `verificador-design` usa `openai/o3` (`agentes/verificador-design.md:4`). Não vi pesquisador web na pasta `agentes/`.
- Apelidos ainda apontam para Opus/Sonnet 5.5 (`src/agent/claude-cli.ts:13`); a linha atual é 5.6 (seção 7).

### 6.2 Proposta de partida

| Nível | Estratégia | Agentes | Chefe | Paralelo | Verificação | Tetos | Custo relativo (chute) |
|---|---|---|---|---|---|---|---|
| Baixo | chefe faz tudo | nenhum | Sonnet 5.6 low | nenhum | testes/tipos do projeto | 0 delegações | 1x |
| Médio (padrão) | chefe faz; delega só leitura | explorador (Haiku 5.5) | Opus 5.6 medium (testar Sonnet 5.6 high) | 2 leitores | testes | poucas delegações | 1,5 a 2,5x |
| Alto | chefe escreve; olhos novos no fim | + revisor limpo; verificador de design se houver tela | Opus 5.6 high | 3 leitores | 1 rodada de revisão obrigatória em diff não trivial | cerca de 6 | 2 a 3x |
| Extra | líder forte, um escritor barato | explorador, implementador (Sonnet 5.6), revisor, verificador | Opus 5.6 xhigh | 3 a 4 leitores, escrita em série | pedido com critério de pronto; até 2 rodadas | cerca de 10 | 2 a 4x |
| Máximo | contrato de aceite, depois marcos com validação | todos, sob demanda (inclusive produto, hardware, firmware) | Opus 5.6 xhigh/max | 5 leitores; escritores paralelos só em arquivos disjuntos | revisão + teste como usuário por marco | teto em US$ obrigatório | 4 a 10x |
| Ultracode (chave) | roteiro de orquestração em código | o que o roteiro pedir | esforço do nível (padrão xhigh) | teto duro de simultâneos | verificação cruzada no roteiro | confirmação e estimativa antes | 10x ou mais possível |

Os multiplicadores se apoiam apenas em referências externas: 3 a 10x para multiagente (Anthropic), cerca de 7x para agent teams, validação com cerca de um terço dos tokens (Factory), e Opus custando o dobro do Sonnet por token. Precisam ser medidos.

### 6.3 Regras de desenho
1. O nível define um **envelope** (o que pode), não uma obrigação de delegar. Exceção: a revisão dos níveis altos, imposta pelo código.
2. Mostrar sob cada nível o que ele liga (modelo, esforço, agentes, teto) e permitir sobrepor o modelo. Lição do Amp.
3. Trocar de modelo no meio da conversa perde o cache; trocar o esforço de topo pode invalidá-lo (há esforço por mensagem, em beta, que preserva). https://platform.claude.com/docs/en/build-with-claude/effort . Então o nível deve mudar agentes e esforço com cuidado, e o modelo do chefe de preferência só em conversa nova.
4. Delegação proativa só nos níveis altos, como faz o Codex.
5. Antes de fixar os níveis, comparar no `bench` cada nível contra o chefe sozinho com o mesmo orçamento; medir custo por tarefa concluída.
6. Testar o conselheiro (advisor) como opção dos níveis Baixo/Médio e um revisor de outra família no Alto ou acima.

## 7. Preços de referência Anthropic (US$ por 1M tokens)

| Modelo | Entrada | Escrita de cache 5 min | Leitura de cache | Saída |
|---|---|---|---|---|
| Opus 5.6 | 4 | 5 | 0,20 | 20 |
| Sonnet 5.6 | 2 | 2,50 | 0,10 | 10 |
| Haiku 5.5 (prompt até 100k) | 0,10 | 0,125 | 0,01 | 0,50 |
| Haiku 5.5 (acima de 100k) | 0,50 | 0,625 | 0,05 | 2,50 |

[DOC] https://platform.claude.com/docs/en/about-claude/pricing

Exemplo ilustrativo [INF], tarefa com 450k lidos do cache, 50k escritos e 20k de saída: Opus cerca de US$ 0,74; Sonnet US$ 0,37; Haiku US$ 0,02 (se cada prompt ficar abaixo de 100k).

Esforço [DOC] https://platform.claude.com/docs/en/build-with-claude/effort : afeta texto, chamadas de ferramenta e raciocínio; `medium` é o padrão em Opus 5.6, Sonnet 5.6 e Haiku 5.5, todos com low a max; em Sonnet 5.6 `max` pode gastar muito mais sem ganho.

## 8. O que não encontrei

- Medição pública comparando os níveis de um mesmo produto (low contra ultra, por exemplo) em qualidade e custo de código.
- Multiplicador de tokens típico do Codex Ultra ou do ultracode.
- O que `/boost` e `/teamwork` do Antigravity fazem por dentro.
- Por que a Factory trocou Missions por workstreams.
- Preço em dólar por agente do Devin.
- Estudo com os modelos atuais (Opus 5.6, Sonnet 5.6, Haiku 5.5) em multiagente de código.
- Níveis predefinidos equivalentes em Windsurf, Augment ou Warp (uma busca só, sem resultado).
