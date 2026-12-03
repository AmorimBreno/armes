# HANDOFF v2.1: Armes (replanejamento de 2026-12-03, divisão entre contas atualizada às 18:40 UTC)

**Se você é a OUTRA conta, comece pela seção 9 (divisão do trabalho).** Substitui o `HANDOFF.md` anterior (PR #7). O estado de T0 a T6 está em `HANDOFF-PROGRESSO.md`. Este arquivo é o plano de T7 em diante, com a nova direção do Breno. Quem executa (outra conta, nuvem ou PC) lê este arquivo inteiro e segue as regras da seção 2.

## 0. Nova direção (decisão do Breno, 2026-12-03)

1. **Bancadas ficam para o final** (web, mobile, hardware, brainstorming). Antes: toda a infraestrutura multiagente e todas as técnicas de redução de custo e aumento de qualidade.
2. **A comparação principal é com o Claude Code** (referência e meta). Igualar já é ótimo; o ideal é superar, com fluxo melhor e menos repetições do usuário. O **Pi básico** continua como segundo braço (o "puro").
3. **Qualidade de entrega conta tanto quanto custo**: design bom, todas as features funcionando, nada de botão que não faz nada, tela repetida ou "AI slop".
4. **Todo teste roda em duas configurações, agente único e multiagente**, com as mesmas tarefas, para achar onde o multiagente perde (seção 4.6). Além das tarefas próprias, rodar **benchmarks padronizados da indústria** num subconjunto pequeno e barato (seção 4.7).
5. **A interface será exatamente como o Breno quer**, com vários fluxos e telas específicos para o jeito dele de pensar. Isso vira trabalho de design (entrevista, mockups, aprovação) antes de código.

## 1. O que é o Armes (resumo)

Harness próprio, estilo Claude Code, para desenvolver, projetar, arquitetar e fazer brainstorming gastando menos e criando mais. **Commander** é o agente orquestrador: escolhe o nível do modelo (`light`, `medium`, `heavy`, podendo ter mais degraus), aplica regras de parada e orçamento. Três camadas: Harness Engineering (ambiente), Loop Engineering (critérios, reunir-agir-verificar, parada), Graph Engineering (topologia do trabalho). O harness é a camada externa, o grafo vive dentro, os loops dentro do grafo.

Decisões que continuam valendo: estender o Pi 1.7.0 como biblioteca (fixar versão, camada fina de adaptação; plano B opencode); camada própria de provedores, OpenRouter primeiro; núcleo TS local entregue à UI por HTTP+SSE; motor de grafo próprio (`workflow.yaml` + SQLite, nós `task, route, parallel, join, loop, approval, subflow, end`, ciclos sempre limitados, validador estático); Electron + React + TS, **Electron fixado em 45.3.1 sem `^`** (a 45.6.0 é bloqueada pelo Smart App Control do Windows).

## 2. Regras de trabalho

1. Português do Brasil em tudo que o Breno lê.
2. **Branch**: todo o trabalho vai por **commit direto na `base-harness`**, sem PR. **Nunca push na `main`.** Só mesclar na `main` depois de tudo testado, com economia, eficiência e qualidade medidas, e com o ok do Breno.
3. Nunca exponha chaves; `.env` fica no `.gitignore`. Não coloque dados pessoais do Breno em requisições externas.
4. A nuvem **não tem** `OPENROUTER_API_KEY` e o proxy bloqueia arxiv, aider.chat, OpenAI, Google, OpenRouter, Hugging Face. Acessível: agentes Claude via CLI (`claude -p`, subagentes), `git clone` público, `platform.claude.com/docs/en/*.md`. O que precisa de chave vira comando pronto para o Breno rodar no PC, com `--budget-usd`, marcado **pendente**. Afirmação de fonte não lida: **[M]**.
5. **Honestidade de medição**: cada tabela diz o que é *real*, *simulado* ou *estimado*; ameaças à validade sempre listadas; erro de API não conta como falha do modelo (repete); nunca pular ou desligar teste; verificador corrigido depois de ver resultado é declarado **pós-hoc**; número de réplicas e intervalo de confiança em toda comparação.
6. Reversível: decida e avise. Irreversível (apagar dados do Breno, gastar API paga sem teto, publicar fora do repo, merge na `main`): pare e pergunte.
7. Testes: `npm run typecheck && npm test`. Em falha, reexecute só o que falhou. Subagentes só para repetição paralela de runs ou tarefas realmente independentes (~46k tokens de overhead fixo por chamada).
8. Cada tarefa termina com: commit na `base-harness`, linha atualizada em `HANDOFF-PROGRESSO.md`, números reais no `docs/IMPLEMENTACAO.md` ou em `bench/<tema>/RESULTADOS.md`.

## 3. Estado de T0 a T6 (feito; detalhes em `HANDOFF-PROGRESSO.md`)

| | Estado | Resultado | Falta (vira tarefa abaixo) |
|---|---|---|---|
| T0 base integrada | feito | #3, #4, #5 integrados, 146/146 testes | |
| T1 cache | feito, real | `cacheRead` de 0 para 85% a 89% (Haiku 4.5, 3 sessões); causa: bloco dinâmico como última mensagem | braço "antes" controlado; mais modelos/tarefas |
| T2 roteador leve-primeiro | feito, simulado sobre dados reais | `light-first` padrão; hh 100% a US$ 0,065/tarefa | validar com tarefas heavy reais |
| T3 cascata única | em parte | `runCascade` em `src/commander/cascade.ts` | ligar ao workflow de 2 fases; reproduzir número do #6 |
| T4 verificador forte | feito, **meta não atingida** | 2,1% falsos aceites, **58% falsos rejeites**; cascata 94% a US$ 0,31 (oráculo: 100% a US$ 0,14) | principal gargalo de qualidade/custo |
| T5 permissões | em parte | allow/ask/deny, 18 legítimos ok, adversariais barrados, 0,18 ms | diálogo `ask` na UI, pausa do grafo, teste Linux; **não é sandbox de SO** |
| T6 Windows | feito, CI não executado | bench sem Unix; `windows.yml` | rodar o Actions |

Resultados medidos que guiam o resto: cascata barato-primeiro economiza 87% a 97% contra sempre-Opus; classificador de dificuldade não discrimina (AUC 0,50), então o Commander começa no leve; benchmark real no PC com Haiku: **Pi básico 93,4 vs Armes 89,3** (o Armes ainda perde; esse é o ponto de partida honesto); só 3 das 9 tarefas difíceis separam os modelos (o resto é teto).

## 4. Desenho da comparação com o Claude Code (e com o Pi básico)

### 4.1 Braços

| Braço | O que é |
|---|---|
| **CC-haiku / CC-sonnet / CC-opus** | Claude Code real via `claude -p`, configuração padrão, mesmo `CLAUDE.md` mínimo que o Armes recebe como contexto de projeto |
| **Pi** | Pi básico, prompt padrão, sem camadas (modelo: Haiku; só roda no PC com chave OpenRouter) |
| **Armes-1** | Armes com camadas, um único modelo fixo (isola o ganho das camadas contra o mesmo modelo no CC) |
| **Armes-cascata** | Armes com Commander leve-primeiro e verificador (o produto completo) |

Comparações que importam: CC-X contra Armes-1 com o mesmo X (as camadas ajudam?); CC-opus contra Armes-cascata (mesma qualidade por menos?); Pi contra Armes-1 (já medido em parte).

### 4.2 Tarefas (mesmas para todos os braços)

Três famílias, todas com **critérios de aceite escondidos** do agente:
- **A. Código com teste oculto** (`bench/hard`, mais as tarefas novas de T14): mede sucesso e custo. Inclui `heavy` reais, bug em codebase de 2 a 5 mil linhas, refatoração com testes imutáveis, tarefa ambígua que exige perguntar. Rótulo de dificuldade vem do resultado medido, não de opinião; tarefa em que todos passam 100% é marcada "teto" e sai das conclusões.
- **B. Entrega de produto de ponta a ponta** (3 a 6 briefings curtos de apps/sites pequenos, escritos como o Breno escreveria, p. ex. "painel de finanças pessoais com 4 telas"). Mede o fluxo e a qualidade de entrega (4.4 e 4.5).
- **C. Sessão longa multi-turno** (tarefa que dura 30+ turnos ou passa de uma janela de contexto): mede deriva, retomada e custo acumulado.

### 4.3 Como rodar o Claude Code de forma justa

- `claude -p "<tarefa>" --model haiku|sonnet|opus --output-format json` devolve custo (`total_cost_usd`, inclui subagentes), `duration_ms`, `num_turns`, `usage` (só o agente principal) e `modelUsage` (por modelo, inclui subagentes) **(confirmado na CLI 2.1.335; detalhes em `docs/PARIDADE.md` seção 3)**. Rodar sem prompt num diretório descartável com `--permission-mode acceptEdits --allowedTools "Bash"` (ou `bypassPermissions` só em contêiner), `--max-budget-usd` (estimativa no cliente, conta subagentes, pode passar do teto) e `--max-turns`; não usar `--bare` (pula o `CLAUDE.md`), isolar a configuração com `CLAUDE_CONFIG_DIR` vazio e `--strict-mcp-config`. O apelido `haiku` resolve para `claude-haiku-5-5`: fixar o ID completo.
- Cada run em pasta limpa, cópia idêntica do repositório inicial, mesmo `package.json`/ferramentas instaladas.
- Custo do CC é "equivalente em API" (assinatura não cobra por token); declarar isso. Cache do CC é próprio e não se desliga; é parte do que se compara.
- **Ameaça à validade a declarar**: na nuvem o Armes só alcança modelos Claude via CLI, não via OpenRouter, e a CLI não deixa o Armes controlar `cache_control`. Para a medição final, rodar no PC do Breno com chave da Anthropic ou OpenRouter (ver decisões, seção 8).
- Mesmo modelo, mesmo orçamento máximo, mesmo tempo limite por tarefa; ordem dos braços aleatorizada; ≥3 réplicas (≥5 nas tarefas que separam os braços); IC por bootstrap; usar `pesquisa/eval_power.py` para dizer de antemão quantas réplicas bastam.

### 4.4 Métricas

| Eixo | Métrica | Como |
|---|---|---|
| Sucesso | passa nos aceites ocultos (A); % de features do briefing que passam nos testes de aceite (B) | teste automático / Playwright |
| Custo | US$ por tarefa (real, com cache), tokens in/out/cache, US$ por tarefa **bem-sucedida** | transcrição / JSON da CLI |
| Tempo | relógio total, tempo até primeiro resultado utilizável | medido |
| **Intervenções do usuário** | nº de turnos do usuário além do primeiro pedido; nº de correções ("isso não funciona", "faça de novo", repetir informação já dada); nº de aprovações exigidas | **usuário simulado** (abaixo) |
| Qualidade de entrega | itens 4.5 | automático + juiz + humano |
| Robustez | falhas do harness (travou, loop, estourou orçamento, perdeu estado) | log |

**Usuário simulado**: um modelo (outra família do executor) com um briefing fixo e um "caderno de preferências" do Breno (estilo de design, o que ele odeia). Só responde quando o agente pergunta ou entrega; segue regras fixas (aprova se os critérios do caderno forem cumpridos, senão pede correção em uma frase). Contam-se turnos de correção e informações repetidas (um segundo juiz marca "o usuário repetiu algo que já tinha dito"). Calibrar com 3 a 5 sessões reais do Breno nos dois braços (ele conduz de verdade, às cegas quanto ao braço) e comparar a contagem.

### 4.5 Qualidade de entrega: como medir "sem slop"

Quatro camadas, da mais barata à mais cara; relatar todas, não só a que favorece alguém.

1. **Checklist automático (determinístico), para apps web**, via Playwright (já instalado na nuvem):
   - build e execução sem erro; **zero erros de console e de rede inesperados**;
   - **rastreio de interatividade**: percorrer todos os elementos clicáveis e formulários; cada um deve produzir efeito observável (mudança de DOM, rota, requisição ou estado). Elemento sem efeito = "botão morto"; também checagem estática de handlers vazios (`onClick={() => {}}`, `TODO`, `href="#"`);
   - **telas redundantes**: coletar texto e captura de cada rota; marcar pares com similaridade acima de um limiar (hipótese inicial: texto >85% igual ou imagem quase idêntica) sem diferença de função;
   - cobertura do briefing: cada feature pedida tem um teste de aceite escondido; relatar % que passam;
   - acessibilidade (axe), responsividade em 3 larguras, contraste, estados vazio/erro/carregando existentes;
   - **lista de "marcas de slop"** (hipótese, validar com o Breno): texto de exemplo ("lorem ipsum", "Welcome to…"), emoji no lugar de ícone, gradiente roxo/índigo genérico sobre branco, grade de cards idênticos, números inventados sem fonte, componentes de biblioteca sem nenhum ajuste, fonte única padrão. Cada marca é uma regra com exemplo; o Breno aprova ou remove regras.
2. **Juiz de modelo de outra família** (diferente do executor e do usuário simulado), com **capturas de tela** e a rubrica de 8 critérios (hierarquia visual, consistência, espaçamento, tipografia, cor, originalidade, clareza do fluxo, ausência de elementos vazios). Comparação **par a par às cegas, com posições trocadas**; relatar concordância do juiz consigo mesmo (troca de posição).
3. **Juiz humano (Breno), amostra pequena**: 10 a 15 pares às cegas por rodada, 1 minuto cada. Serve para **calibrar** (concordância juiz-modelo × Breno). Se a concordância for baixa, o juiz de modelo não entra nas conclusões.
4. **Teste de interface do próprio Armes** (para a UI do app, não para o que ele gera): Playwright/Electron com as mesmas regras de 1 (nenhum botão morto, nenhuma tela duplicada) rodando no CI a cada commit de UI; capturas de tela guardadas em `ui/__screens__/` para revisão visual.

Nenhum desses substitui o gosto do Breno; o plano usa as camadas 1 e 4 como porteiro (barato, sempre ligado) e as camadas 2 e 3 como medida de preferência.

### 4.6 Agente único contra multiagente (diagnóstico do orquestrador)

**Regra**: toda tarefa de toda rodada (famílias A, B e C, e os benchmarks da indústria) roda em **duas configurações do mesmo Armes e do mesmo modelo-base**: `single` (um agente, sem subagentes) e `multi` (Commander dividindo em subagentes, com junção). Mesmos orçamento, tempo limite e verificador. O Claude Code entra nas duas formas quando possível (`single` = sessão normal; `multi` = deixando-o usar subagentes/Task livremente, com a contagem de subagentes registrada pelo campo `subagent_stats` do JSON (`spawned`, `completed`, `failed`, `max_depth`, `by_type`), confirmado na CLI 2.1.335 mas ausente da documentação; `single` = `--disallowedTools "Agent"`; ver `docs/PARIDADE.md` seção 3). Assim se responde: o multiagente compensa, em qual tipo de tarefa, e onde está o problema.

**Hipóteses de falha a testar separadamente** (cada uma é um experimento com uma variável só):
| Suspeita | Medida de diagnóstico | Ablação |
|---|---|---|
| Divisão ruim (muito ou pouco) | nº de subtarefas por tarefa; tamanho e sobreposição entre subtarefas; % de subtarefas que o juiz considera independentes e bem definidas | forçar `n_subagentes` = 1, 2, 3, 5; orquestrador com divisão proibida (= single); divisão feita à mão como controle |
| Contexto dos agentes gasta demais | tokens de entrada por subagente; fração do contexto do pai copiada para o filho; tokens repetidos entre agentes | contexto mínimo (só a subtarefa) × resumo do pai × contexto completo |
| Custo do orquestrador | tokens de coordenação (planejar, delegar, ler resumos, juntar) ÷ tokens totais | orquestrador em modelo barato × forte |
| Junção com problema | conflitos de arquivo/edição; testes que quebram só depois da junção; retrabalho do pai após ler resumo; nº de releituras de arquivos que o filho já leu | junção "todos" × "melhor"; resumo curto × com diff; revisor antes de juntar |
| Retrabalho | nº de subtarefas refeitas; tokens gastos em subtarefa descartada | limite de retentativas por ramo |
| Paralelismo não paga | tempo de relógio single × multi; fração do tempo com ≥2 agentes ativos | ramos sequenciais × paralelos |

**Métricas de diagnóstico registradas por sessão multi** (no mesmo log de eventos): tokens e US$ por agente e por papel (orquestrador, executor, revisor, junção); tokens de coordenação; nº, tamanho e dependência das subtarefas; taxa de sucesso por subtarefa; retrabalho; conflitos na junção; releituras; tempo ativo por agente. Relatório padrão: tabela single × multi por tarefa e por família, **US$ por tarefa bem-sucedida**, e um gráfico "onde foi o dinheiro" (executores × coordenação × junção × retrabalho).

**Experimentos de ablação repetidos**: cada linha da tabela acima roda ≥3 réplicas por tarefa, sempre contra o `single` como linha de base, com IC. Resultado esperado de cada experimento: "mantém / ajusta / desliga". Multiagente só fica ligado por padrão onde o ganho medido (sucesso ou US$ por sucesso) supera o `single` com IC que não cruza zero. Cuidado conhecido: com tarefas pequenas o multi tende a perder (overhead fixo de ~46k tokens por subagente no Claude via CLI); por isso incluir tarefas grandes e decomponíveis em T14.

### 4.7 Benchmarks padronizados da indústria (levantamento de 2026-12-03)

Verificado **nesta nuvem** (clone, `pip download`, `curl`; o proxy libera `raw.githubusercontent.com`, `git clone` de GitHub e PyPI, e bloqueia Hugging Face e Docker Hub com login, e o daemon do Docker não está ativo aqui):

| Benchmark | Rodável na nuvem? | Rodável no PC do Breno? | Custo / tamanho | Observação |
|---|---|---|---|---|
| **Aider polyglot** | **Sim, verificado**: `git clone Aider-AI/polyglot-benchmark` funciona; são **225 exercícios** (C++ 26, Go 39, Java 47, JS 49, Python 34, Rust 30) com teste de cada um; todas as toolchains (python, node, go, rust, java, g++, cmake) estão instaladas aqui | sim | muito barato: tarefas pequenas, sem Docker | **Melhor ponto de partida.** Mede edição de código multi-linguagem com teste. Usa exercícios do Exercism, então há risco de contaminação no treino dos modelos (reportar). O harness oficial do Aider fica em outro repositório (aider.chat bloqueado: escrever um runner próprio de ~100 linhas que copia o exercício, entrega a instrução e roda o teste) |
| **Terminal-Bench** (0.1.x core ~100 tarefas; `original-tasks` com 241 diretórios; 2.0 via `harbor`) | **Parcial**: as tarefas e o pacote (`pip install terminal-bench`, v0.2.18) baixam, mas cada tarefa roda num contêiner Docker e **não há daemon de Docker na nuvem** | sim, com Docker Desktop | custo médio-alto por tarefa (tarefas longas de terminal, vários minutos); cada tarefa tem imagem própria | Bom para comparar com o Claude Code, que tem resultado publicado no placar **[M]**. Precisa de adaptador para o Armes (`tb run` aceita agente customizado **[M]**) |
| **SWE-bench Verified / Lite** (500 / 300 problemas) | **Não**: dataset no Hugging Face (bloqueado), imagens no Docker Hub, sem daemon | sim, em x86_64 com **~120 GB livres, 16 GB de RAM e 8 núcleos** (README do SWE-bench) | caro: patches grandes por problema; o README mostra `swebench eval verified` e um agente de referência `swebench infer` (mini-SWE-agent) | Referência mais conhecida. Só vale rodar subconjunto (ex.: 30 do Lite estratificados por repositório) e só depois que o Armes estiver estável |
| **LiveCodeBench** | **Não**: dados no Hugging Face (bloqueado); o repositório de código baixa | sim (precisa baixar o dataset) | barato por problema (geração de função com testes de entrada/saída), mas sem edição de repositório | Mede geração de algoritmos, longe do trabalho do Armes; baixa prioridade. Tem filtro por data de lançamento contra contaminação |
| **BigCodeBench** | **Parcial**: pacote `bigcodebench` baixa do PyPI (verificado: `bigcodebench-0.2.5`); o dataset vem do Hugging Face (bloqueado) **[M]** | sim | barato; execução isolada em contêiner no modo oficial **[M]** | Chamada de bibliotecas (1140 tarefas **[M]**), geração de função isolada; baixa prioridade |
| Outros a avaliar depois **[M, não verificados]**: HumanEval/MBPP (saturados, só rodar como teste de sanidade), SWE-bench Multilingual/Pro, Multi-SWE, tau-bench (agente com ferramentas e usuário simulado, útil para medir "intervenções"), Commit0 | | | | |

**Subconjunto inicial recomendado (barato e rodável já)**:
1. **Aider polyglot, 30 exercícios** estratificados (6 por linguagem em Python, JS, Go, Rust, Java, mais 0 a 2 em C++), semente fixa e lista salva em `bench/industria/polyglot-30.json`; depois ampliar para os 225 se os custos permitirem. Haiku custa centavos por exercício; estimar antes com 3 exercícios.
2. **Terminal-Bench, 15 tarefas** do core estratificadas por categoria, **no PC** (Docker), como segunda etapa.
3. **SWE-bench Lite, 20 a 30 problemas**, **no PC**, só depois da etapa 2 e se o orçamento deixar. O CC publica resultados no SWE-bench Verified **[M]**: comparar com o número publicado só como contexto, nunca como medida própria.

Regras: sempre `single` e `multi` (4.6) e os braços CC/Pi/Armes (4.1); relatar contaminação possível (Exercism, SWE-bench são públicos); resultados oficiais de placar só valem se o protocolo for seguido à risca, senão chamar de "subconjunto próprio inspirado em X". Pass@1 com testes oficiais, `n` réplicas, IC; custo real.

## 5. Lista de tarefas

Ordem de valor: infraestrutura e técnicas (Fase A) e a suíte de comparação (Fase B) andam juntas, porque a comparação diz quais técnicas valem. A entrevista de interface (T19) depende do Breno e **deve começar cedo**. Bancadas por último.

### Fase A: infraestrutura multiagente e técnicas de custo/qualidade

**T7. Fechar T3: cascata única de ponta a ponta.** Ligar `runCascade` ao workflow de 2 fases (`src/core/session.ts`) e reproduzir o número do #6 (`bench/hard/analyze.mjs`). Pronto quando: uma só implementação no workflow e no bench; testes de parada por orçamento/repetição. Medir: mesmo número de acertos/custo do #6 (±ruído).

**T8. Verificador v2 (ataca os 58% de falsos rejeites).** (1) testes escritos pelo próprio agente a partir da especificação antes de implementar; (2) fuzz diferencial com oráculo local quando existir (p. ex. `node:sqlite`); (3) juiz de outra família só como desempate, não como porteiro; (4) calibrar limiar por custo do erro (falso aceite vs falso rejeite). Meta: falsos aceites <3% **e** falsos rejeites <25%, verificador <30% do custo do executor. Medir nas 9 tarefas de `bench/hard` + as novas de T14.

**T9. Motor de grafo e validador.** `src/core/graph/` com nós `task, route, parallel, join, loop, approval, subflow, end`, checkpoint SQLite, retomada. Validador recusa ciclo sem limite, join incompleto, rota sem `else`, chave escrita por dois ramos (≥15 casos de teste). Pronto quando: o workflow de 2 fases roda no motor novo com 1 aprovação e 1 ramo paralelo em modo demo.

**T10. Subagentes e paralelismo.** Nós `parallel/join` com subagentes de contexto isolado que devolvem resumo, política de junção (todos ou melhor), orçamento por ramo, falha de um ramo tratada. Medir com o protocolo da seção 4.6: tempo, custo e US$ por sucesso contra `single`; métricas de diagnóstico por agente (tokens de coordenação, subtarefas, retrabalho, conflitos na junção, releituras do pai). Cada hipótese da tabela de 4.6 vira um experimento de ablação repetido.

**T11. Catálogo de técnicas de custo e qualidade, cada uma com ablação.** Lista fechada para medir liga/desliga contra a mesma tarefa e o mesmo modelo: prefixo estável (feito), cascata (feito), truncamento e poda de saídas de ferramenta, compactação em lote perto do limite, skills progressivas, `codemode`, contexto isolado por subagente, reinjeção de objetivo + `PROGRESS.md`, adaptadores de prompt por família de modelo, roteamento de modelo por papel (planejar, implementar, revisar). Resultado: tabela "técnica × economia × efeito em qualidade × quando ligar". Técnica sem ganho medido fica desligada por padrão.

**T12. Provedores e modelo por papel.** Perfis em `armes.config.yaml` (OpenRouter, Anthropic direto, OpenAI-compatível, Ollama), fallback entre provedores, custo por tabela do provedor. É também pré-requisito para a comparação justa com o Claude Code (T15): permite rodar o Armes com a API da Anthropic e controlar `cache_control`.

**T13. Paridade de recursos com o Claude Code.** Levantar a lista de recursos do Claude Code (modo plano, `CLAUDE.md`/`AGENTS.md`, comandos de barra, hooks, MCP, checkpoints/rewind, tarefas em segundo plano, lista de tarefas, permissões, subagentes, retomada de sessão, interrupção) e marcar o que o Armes tem, não tem e não quer ter. Fontes: documentação oficial lida, não memória. Saída: `docs/PARIDADE.md` com a tabela e as lacunas viradas em itens. Recurso que o Breno não usa não entra.

**T14. Tarefas mais difíceis e com mais poder** (alimenta a comparação). ≥10 tarefas novas com testes ocultos validados como viáveis (solução de referência passa) e não triviais (Haiku <70%): `heavy` reais, bug em codebase de 2 a 5 mil linhas, ambiguidade que exige perguntar, refatoração com testes imutáveis. Mais ≥4 briefings de produto (família B) com testes de aceite escondidos.

**T15. Fechar T5: permissões completas.** Diálogo `ask` na UI, pausa e retomada do grafo, teste em Linux, ≥30 casos adversariais automatizados (esperado 100% barrados). Documentar no `docs/PERMISSOES.md` que não é sandbox de SO; avaliar sandbox de SO (WSL/contêiner) como item futuro.

**T16. Núcleo de eventos para a UI.** Log de eventos por sessão (vocabulário compatível com ACP), HTTP+SSE, comandos por POST, interrupção, retomada de sessão. Pré-requisito da UI real.

**T17. Revisão de código e dívida técnica** dos PRs #3 a #5 e do que veio depois: duplicação entre `src/agent/` e `src/core/`, preços fixos no código, tratamento de erro de API, testes que passam por acaso. Lista dos achados não corrigidos.

### Fase B: comparação com Claude Code e Pi

**T18. Suíte de comparação.** `bench/vs-claude-code/`: runner único que roda um braço em pasta limpa e grava o mesmo formato de resultado (sucesso, custo, tempo, turnos, intervenções); adaptador `claude -p`; adaptador Pi; adaptador Armes; **flag `--mode single|multi`** em todos os adaptadores e coletor das métricas de diagnóstico de 4.6; **usuário simulado** (4.4); coletor de checklist automático (4.5-1) com o rastreio de botões mortos e telas redundantes. Pronto quando: roda uma tarefa em cada braço com provedor falso e com Haiku real.

**T22. Rodada de comparação 1: código (família A).** CC-haiku/sonnet/opus × Armes-1 × Armes-cascata (e Pi no PC), cada um em `single` e `multi`, ≥3 réplicas, com IC e análise de poder. Relatório `bench/vs-claude-code/RESULTADOS.md` com o que é real/simulado/estimado e o que ficou pendente do PC.

**T23. Rodada 2: entrega de produto (família B) e sessões longas (família C).** Com usuário simulado, checklist automático, juiz de outra família e a amostra cega do Breno. Mede intervenções, botões mortos, telas redundantes, features que passam.

**T24. Iteração guiada pela comparação.** Cada lacuna contra o Claude Code vira um item com hipótese, mudança e nova medição. Critério para propor merge na `main`: Armes-cascata ≥ CC no mesmo nível de qualidade e custo menor, ou Armes ≥ CC em intervenções e qualidade de entrega.

**T28. Benchmarks padronizados (seção 4.7).** (a) Runner próprio do Aider polyglot em `bench/industria/polyglot/` (clone do repositório, cópia do exercício, instrução, teste oficial; roda na nuvem), lista fixa de 30 exercícios e estimativa de custo com 3 exercícios antes da rodada; (b) braços CC, Pi e Armes em `single` e `multi`; (c) adaptador do Armes para Terminal-Bench (`tb run` com agente customizado **[M]**) e script para o Breno rodar 15 tarefas no PC com Docker; (d) depois, 20 a 30 problemas do SWE-bench Lite no PC. Pronto quando: tabela pass@1, US$ e tempo por braço e modo, com IC e aviso de contaminação. **Entra logo depois de T18**, junto de T22.

### Fase C: interface (o app como o Breno pensa)

**T19. Entrevista de fluxos e telas com o Breno.** Roteiro curto (10 a 15 perguntas, uma rodada de 20 minutos): como ele começa uma ideia; como decide e aprova; o que quer ver durante o trabalho do agente (plano, grafo, custo, diff, preview); como pensa em níveis de modelo; como revisa; o que odeia em ferramentas atuais; exemplos de apps/telas que ama e que detesta. Saída: `docs/ui/DESCOBERTA.md` com os fluxos em linguagem dele. **Bloqueia T20; começar já.**

**T20. Mapa de telas e fluxos + mockups.** Inventário de telas, cada uma com **uma função única** (regra anti-tela-repetida) e a lista de ações de cada botão (regra anti-botão-morto: todo botão do mockup nomeia o evento do núcleo que ele dispara). Mockups clicáveis (HTML ou Figma, o Breno escolhe), com pelo menos: nova ideia/brainstorm, plano e aprovação, execução (grafo e agentes ao vivo), custo e orçamento, revisão de diff, comparação de modelos, memória/contexto, configurações. Entrega: o Breno aprova ou corrige cada tela antes de qualquer código.

**T21. Implementar a UI aprovada.** Casca (layout dockview), chat (assistant-ui), tela de grafo (React Flow), diff, terminal, preview em iframe sandbox, tela de custo; tudo ligado ao núcleo de T16 (sem dado de mentira). Pronto quando: o teste de interface de 4.5-4 passa (zero botão morto, zero tela duplicada) e as capturas estão em `ui/__screens__/`.

### Fase D: bancadas (só depois que A, B e C estiverem medidas)

**T25. Bancada web/front-end** (`ideia → vibe → referências → design system → fluxo → telas mockadas → stack → desenvolvimento multiagente`, aprovação entre fases). **T26. Bancada de brainstorming e arquitetura** (7 fases com juiz de outra família). **T27. Bancadas mobile e hardware** (pesquisa e esqueleto). Cada uma é só configuração do harness (skills + MCPs + workflow + verificador) e se mede com o mesmo método da Fase B.

### Tarefas contínuas
- Atualizar `HANDOFF-PROGRESSO.md`, `docs/IMPLEMENTACAO.md`, `README.md` e `docs/RELATORIO-TCC.md` (números reais marcados "real").
- Ao fim de T8, T22 e T23: resumo executivo de 1 página em `docs/RESUMO-FINAL.md` com o que melhorou, quanto custou e os comandos pendentes para o PC.

## 6. Ordem sugerida

1. Agora, em paralelo: **T19** (entrevista, depende do Breno), **T7** e **T8** (economia e verificador), **T14** (tarefas).
2. Depois: **T18** (suíte de comparação) + **T28** (polyglot, barato e rodável na nuvem) + **T22** (primeira rodada contra o Claude Code), sempre em `single` e `multi`, já que ela decide o que priorizar em T11 e T24.
3. **T9, T10, T12, T13, T16** (infraestrutura multiagente; T10 já nasce com o diagnóstico de 4.6) conforme a rodada 1 mostrar lacunas.
4. **T20 → T21** (UI) assim que a entrevista fechar.
5. **T23, T24**, depois a Fase D.

## 7. Custos e limites

PR #6 gastou US$ 26,62 em 96 execuções (Opus ≈ US$ 0,59/tarefa, Sonnet 0,13, Haiku 0,04). Na comparação, o braço CC-opus é o mais caro: usar poucas réplicas no Opus, mais em Haiku/Sonnet, e só rodar Opus nas tarefas que separam os braços. A segunda conta do Breno tem limite que reseta em **10 de dezembro de 2026**; gastar o máximo com medição honesta, não com volume. Se o limite acabar no meio: commit na `base-harness`, estado exato em `HANDOFF-PROGRESSO.md`, parar.

## 8. Decisões que dependem do Breno

1. **Chave de API para a comparação justa**: permitir `ANTHROPIC_API_KEY` (ou OpenRouter) no PC para rodar Armes e Pi contra o Claude Code no mesmo modelo, com controle de cache? Sem isso, na nuvem o Armes só fala com Claude via CLI e a comparação de cache/custo fica enfraquecida.
2. **Quem é o juiz de outra família** (modelo e onde roda): precisa de chave de outra família (OpenAI, Google, etc.) que a nuvem não alcança, ou aceitar Sonnet julgando Haiku/Opus com a ressalva de mesma família.
3. **Amostra cega do Breno**: topa julgar 10 a 15 pares por rodada (1 min cada) e conduzir 3 a 5 sessões reais às cegas? É a calibração que dá valor às notas de design.
4. **Marcas de "AI slop"**: aprovar ou cortar a lista inicial da seção 4.5 e acrescentar as que ele mais odeia (T19 coleta isso).
5. **Ferramenta de mockup**: HTML clicável, Figma ou outra para T20.
6. **Briefings da família B**: ele escreve 3 a 6 pedidos de app como pediria de verdade? Os criados por mim seriam menos fiéis ao jeito dele.
7. **Critério de merge na `main`** (T24): confirmar a regra proposta ou ajustar.
8. **Recursos do Claude Code que ele não quer** no Armes (para T13 não encher o escopo).
9. **Benchmarks da indústria**: aprovar começar pelo Aider polyglot (30 exercícios, roda na nuvem)? Terminal-Bench e SWE-bench Lite exigem rodar no PC com Docker (SWE-bench: ~120 GB livres, 16 GB de RAM): o PC dele tem isso e ele topa?
10. **Orçamento de ablação multiagente**: cada hipótese de 4.6 custa várias réplicas; definir teto total em US$ para a fase de diagnóstico (sugestão inicial: priorizar divisão, contexto dos agentes e junção, que são as suspeitas dele).

## 9. Divisão entre as duas contas (atualizada 2026-12-03, 18:40 UTC)

Duas contas do Breno trabalham no mesmo repositório. Para não haver conflito: **cada conta é dona de pastas diferentes**, trabalha em **branch própria derivada da `base-harness`** e integra por `git merge`/`rebase` na `base-harness` só quando a tarefa fecha (commit direto na `base-harness` continua valendo; nunca `main`). Antes de integrar: `git fetch origin base-harness && git rebase origin/base-harness`, `npm run typecheck && npm test`, e só então `git push origin <sua-branch>:base-harness`. Se o push for rejeitado, refaça o rebase; nunca force-push na `base-harness`.

### 9.1 Estado em 18:40 UTC (commits na `base-harness`, topo `4e89bfc`)

| Tarefa | Estado | Evidência |
|---|---|---|
| T7 cascata única no workflow | **feito** | `b57dac4`, 5 testes novos, números do #6 reproduzidos |
| T13 paridade com o Claude Code | **feito** | `docs/PARIDADE.md` (fatos da CLI `claude -p`, lacunas viradas em itens) |
| T18 suíte de comparação | **em andamento** (conta A, fase B) | `8ee1fed`: runner `bench/vs-claude-code/run.mjs`, adaptador via CLI, `bench/industria/polyglot-30.json` validado. Falta: `--mode single|multi` completo, usuário simulado, checklist 4.5, adaptador Pi |
| T28 polyglot | **em andamento** (conta A, fase B) | lista dos 30 exercícios pronta; falta o runner e a estimativa de custo |
| T8, T9, T10, T11, T12, T16 | **em andamento / não começado** (conta A, fase A) | thread "Construir infraestrutura multiagente do Armes (fase A)" ativa; ver `HANDOFF-PROGRESSO.md` |
| T14, T15, T17, T19 e preparos de T20 a T28 | **livres** | são o que a outra conta pega |

### 9.2 Conta A (a que já está rodando as threads de fase A e B)

Dona de: `src/core/` (inclui o motor de grafo de T9, `session.ts`), `src/commander/`, `src/server/` (T16), `bench/vs-claude-code/`, `bench/industria/`, `bench/hard/` (verificador de T8), `armes.config.yaml` e provedores (T12), `docs/IMPLEMENTACAO.md`.
Faz, nesta ordem: T8, T9, T10 (com o diagnóstico 4.6), T12, T16; e na fase B, T18 → T28 (polyglot) → T22 (rodada 1). T11 é dividida (ver 9.3).

### 9.3 Conta B (a outra conta): itens independentes, sem tocar nas pastas da conta A

Branch sugerida: `conta-b/<tarefa>` a partir de `base-harness`. Ordem de pegar (do que mais destrava para o que menos):

1. **T14: tarefas novas e difíceis.** Só cria arquivos novos em `bench/hard-v2/tasks/` (não editar `bench/hard`). Pronto quando: ≥10 tarefas com testes ocultos, solução de referência passando e Haiku <70% em ≥3 réplicas; mais ≥4 briefings de produto (família B) com testes de aceite escondidos em `bench/produto/`. Medir: tabela de dificuldade por tarefa (Haiku/Sonnet/Opus) em `bench/hard-v2/RESULTADOS.md`; tarefa com 100% em todos é "teto" e sai. Conta A consome essas tarefas em T8/T22, então publique cada lote na `base-harness` assim que validado.
2. **T19: roteiro da entrevista com o Breno** e **T20: mapa de telas**. Só texto em `docs/ui/`: `ROTEIRO-ENTREVISTA.md` (10 a 15 perguntas, 20 min), depois `DESCOBERTA.md` com as respostas dele, depois `MAPA-DE-TELAS.md` (uma função por tela; todo botão nomeia o evento do núcleo que dispara). Mockups clicáveis em `ui/mockups/` só depois que o Breno responder; ele aprova tela a tela antes de qualquer código. Pronto quando: Breno aprovou cada tela.
3. **T17: revisão de código e dívida técnica** (somente leitura + relatório `docs/REVISAO.md`; correções pequenas em `src/agent/` são da conta B, em `src/core/` e `src/commander/` vira item para a conta A). Pronto quando: lista de achados com arquivo:linha, gravidade e dono.
4. **T15: permissões completas** (`src/agent/permissions.ts`, `docs/PERMISSOES.md`, `test/permissions*.test.ts`): ≥30 casos adversariais automatizados 100% barrados, teste em Linux, ponto de extensão `onAsk` documentado para a UI. Medir: relatório de casos barrados/permitidos e latência por chamada.
5. **T11, parte de ablações de técnicas de contexto** que não mexem no núcleo: poda/truncamento de saídas de ferramenta, compactação em lote, skills progressivas, reinjeção de objetivo + `PROGRESS.md` (código em `src/agent/`, medições em `bench/tecnicas/`). Cada técnica liga/desliga na mesma tarefa e no mesmo modelo, ≥3 réplicas, IC; tabela "técnica × economia × efeito em qualidade × quando ligar". As partes que dependem do motor de grafo (contexto isolado por subagente, roteamento por papel) ficam com a conta A.
6. **T28 (c) e (d): scripts para o PC** (Terminal-Bench e SWE-bench Lite): só adaptadores e comandos prontos em `bench/industria/terminal-bench/` e `bench/industria/swebench/`, marcados **pendente (precisa de Docker no PC)**; não rodar na nuvem.
7. **Fase D (T25 a T27)**: só pesquisa e esqueleto, e só depois de A, B e C medidas. Não começar antes.

### 9.4 Regras de convivência

- Arquivos compartilhados: `HANDOFF-PROGRESSO.md` (cada conta escreve **na própria seção**, "Registro da conta A" e "Registro da conta B", para não dar conflito de merge), `package.json` (só adicionar dependência com aviso na seção da própria conta), `README.md` (só a conta A edita).
- Ao terminar uma tarefa: commit na sua branch, rebase, testes, push na `base-harness`, linha na sua seção do `HANDOFF-PROGRESSO.md` com resultado real e o que falta.
- Dúvida de escopo ou de decisão do Breno (seção 8): registre em "Perguntas para o Breno" no `HANDOFF-PROGRESSO.md` e continue em outro item; não bloqueie.
- Limite: a conta com reset em 10/12 gasta o máximo possível em medição honesta (seção 7). Se qualquer conta chegar ao limite: commit, estado exato no progresso, parar.
