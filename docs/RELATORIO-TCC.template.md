# Armes: economia e eficiência em harnesses de agentes de programação — relatório experimental

*Rodada noturna de 2026-12-03. Gerado a partir de `bench/resultados.json` por `bench/build-docs.mjs`; não edite as tabelas à mão.*

## Resumo

Construímos um laboratório reproduzível (`bench/`) com três tarefas de programação de dificuldade crescente (básica, média, difícil), cada uma com testes ocultos que dão nota objetiva, e medimos duas coisas. Primeiro, **o que três modelos Claude (Opus 5.5, Sonnet 5.5, Haiku 5.5) gastam e entregam** na mesma tarefa, com tokens lidos das transcrições reais. Segundo, **o efeito de sete camadas de economia e eficiência do Armes** (prefixo estável com cache, truncamento e poda, compactação, carregamento sob demanda, subagentes, roteamento por tier e regras de parada), por ablação, em um simulador determinístico com tokens estimados.

Resultados principais, com a origem de cada número marcada:

1. **[real]** Os três modelos acertaram 100% dos testes ocultos nas três tarefas. O custo, não a qualidade, separou os modelos: Opus custou 24x a 30x o Haiku e 2,3x a 2,4x o Sonnet na mesma tarefa. Com tarefas que todos resolvem, o teto de qualidade não discrimina; a conclusão válida é "para estas tarefas, o tier mais barato bastou", não "Haiku é tão bom quanto Opus".
2. **[real]** Em subagentes Claude Code de poucos turnos, 29% a 73% do custo foi **escrita de cache do prefixo inicial** (31 mil a 76 mil tokens por execução). O prefixo grande é o maior custo fixo, e é onde um harness enxuto mais economiza (inferência a partir das medições, não ablação medida).
3. **[simulado]** Prefixo estável com cache cortou o custo em 78% a 85% sobre um harness ingênuo sem cache. Ligar o cache com um bloco dinâmico no início do prompt cortou só 43% a 67%.
4. **[simulado]** Carregar ferramentas e skills sob demanda deu mais 6% a 35% de economia sobre o cache (27% a 45% com prefixo grande), e um subagente leve de exploração deu mais 40% no cenário de exploração de código.
5. **[simulado]** Poda e compactação **aumentaram** o custo em sessões curtas com cache ligado (+9% a +86% sobre o cache sozinho), porque quebram o prefixo; só reduziram o pico de contexto. Elas servem para o limite da janela, não para o custo.
6. **[simulado]** O detector de "mesma falha repetida" parou uma sessão presa no turno 7 de 30 (−68% de custo) e **não interrompeu nenhuma sessão saudável**; limites fixos de turnos cortaram sessões saudáveis.
7. **[real, rótulos do autor]** Um classificador LLM pequeno (Haiku) acertou 95,6% do tier em 45 pedidos inéditos; as regras desenhadas à mão acertaram 100% do conjunto em que foram desenhadas e só 68,9% nos pedidos inéditos (11 sub-roteados).
8. **Pendente**: Pi básico e Armes com modelo real não foram medidos porque esta sessão não tinha chave de provedor. O runner está pronto (`bench/run-live.ts`).

## 1. Objetivos e perguntas de pesquisa

- P1. Quanto custa, e com que qualidade, cada nível de modelo em tarefas de programação de três dificuldades?
- P2. Quanto cada camada de economia do Armes reduz o custo e o que ela arrisca (qualidade, recall, tempo)?
- P3. Um classificador de dificuldade e uma cascata com verificação são confiáveis o bastante para o Commander escolher o modelo?
- P4. Regras de parada evitam desperdício sem interromper trabalho saudável?

## 2. Fundamentação

O desenho do Armes e a literatura consultada estão em [IMPLEMENTACAO.md](IMPLEMENTACAO.md). Os pontos que guiaram os experimentos: o cache de prompt domina o custo de agentes (Manus: razão média de 100 tokens de entrada para 1 de saída); a limpeza de resultados de ferramentas é "a forma mais leve de compactação" (Anthropic) e a máscara de observações iguala o resumo por LLM no SWE-agent (Lindenbauer et al.); cascatas e roteadores reduzem custo mantendo qualidade quando o verificador é bom (FrugalGPT, RouteLLM).

## 3. Metodologia

### 3.1 Ambiente

- Contêiner Linux na nuvem, Node 22.23, Python 3.13, sem GPU, sem chave de provedor de modelos (nenhuma de OpenRouter, Anthropic, OpenAI, Google). Os modelos reais foram acessados **somente** pelos subagentes da ferramenta Agent do Claude Code.
- Repositório `AmorimBreno/armes`, ramo `lab/overnight`. Pi 1.2.0 e a chave do Breno estão no computador dele, não aqui.
- Preços: tabela oficial da Anthropic consultada em 2026-12-03 (`bench/lib/pricing.json`).

### 3.2 Tarefas e verificadores

| Tarefa | O que é | Verificações ocultas | Features |
|---|---|---|---|
| básica (`textkit`) | biblioteca de texto (slug, frequência de palavras, quebra de linha, conversão de caixa, durações) e CLI | 45 | 6 |
| média (`taskboard`) | API HTTP com autenticação, CRUD, filtros, paginação, máquina de estados, estatísticas e persistência em arquivo, em vários módulos | 56 | 9 |
| difícil (`cronkit`) | interpretador de expressões cron de 5 campos com `nextRun` (UTC, regras de dia do mês × dia da semana, anos bissextos) | 42 | 4 |

Cada tarefa tem `TASK.md` (especificação em português), modelo inicial (`template/`), solução de referência (`reference/`) e verificador (`hidden/verify.mjs`). Os verificadores foram validados contra a solução de referência (100%) e contra uma pasta vazia (0%). A nota é `100 × verificações aprovadas / total`; também registramos as features que passam por inteiro, as linhas de código, erros de sintaxe e se os testes visíveis passam. Os testes ocultos ficam fora da pasta de trabalho dos agentes, mas dentro do mesmo sistema de arquivos (ver ameaças).

**Correções do verificador depois de ver resultados** (por transparência): (1) um teste da tarefa média exigia erro 400 para `priority=9`, e a especificação dizia só "inteiro"; o teste passou a usar `priority=abc`. (2) o teste `sort createdAt` dependia de timestamps de milissegundos distintos e era instável; foi acrescentado um intervalo de 4 ms. (3) na tarefa difícil, dois testes dependiam de uma leitura ambígua da especificação sobre campos `*/n`; foram removidos (o agente Opus tinha seguido a frase literal da especificação e perdeu 2 verificações por isso). As notas das linhas de base foram recalculadas com o verificador corrigido; os agentes não foram executados de novo e não souberam das correções.

### 3.3 Linhas de base com modelos reais

Cada modelo (opus, sonnet, haiku) recebeu a mesma tarefa em uma pasta isolada, com o mesmo prompt, por um subagente do Claude Code (uma execução por célula). O uso (entrada, saída, cache lido, cache escrito) foi somado das transcrições dos subagentes (`bench/lib/transcript-usage.mjs`), por mensagem do modelo; o custo usa a tabela oficial; o tempo é o `duration_ms` informado pela ferramenta Agent. Limitações: o subagente carrega o prompt de sistema e as ferramentas do Claude Code (prefixo de 50 a 76 mil tokens), que não são os do Armes; uma execução por célula não permite estimar variância.

### 3.4 Simulador de camadas

O simulador (`src/agent/session.ts`) executa roteiros determinísticos de agente com **ferramentas reais** (ler, escrever, editar, listar, rodar comandos) em um espaço de trabalho real, de modo que os resultados de ferramentas (e seu tamanho) são reais. O "modelo" é o roteiro: ele diz qual ferramenta chamar em cada passo. Os tokens são **estimados** (3,5 caracteres por token); o cache é simulado por prefixo comum de segmentos entre pedidos consecutivos; o preço usa a tabela oficial do Sonnet 5.5 (também em Opus e Haiku nos JSON).

Cenários: `basic` e `medium` reproduzem a construção das tarefas com os arquivos de referência (incluindo um erro proposital que é corrigido); `codebase` explora o núcleo do próprio Armes (13 leituras e buscas) e faz uma edição pequena; `stuck` repete a mesma falha de teste 14 vezes.

O prefixo (ferramentas, prompt, skills) é **sintético**: 24 ferramentas, 8 skills e um prompt base, ~17,7 mil tokens (escala 1; ~4,3 mil quando carregado sob demanda) e ~43 mil (escala 4, comparável aos prefixos medidos nos subagentes). Cada camada é uma opção ligável (`Layers`) e há variantes de ablação: baseline ingênuo (V0), cada camada isolada sobre o prefixo estável (V1 a V10), todas juntas (V11) e todas menos uma (L-a a L-f).

**Recall**: cada passo declara fatos da especificação que precisa ter no contexto (frases que só existem em `TASK.md`, verificado por código). Se o fato não está no contexto (podado, truncado ou resumido), o agente simulado relê a fonte, o que custa um turno e conta como "falha de recall". Essa é a nossa medida de risco de qualidade **na simulação**; ela não mede qualidade do código gerado.

### 3.5 Roteamento e parada

Roteamento: três conjuntos de pedidos rotulados por tier. `dev` (36) foi usado para desenhar as regras; `test` (20) foi escrito pelo autor das regras e, portanto, **contaminado** (o vocabulário das regras foi escolhido conhecendo-o; não conta como validação); `heldout` (45) foi gerado por um subagente Sonnet sem acesso às regras, com 15 pedidos por tier. O classificador LLM é um subagente Haiku que rotulou todos os 101 pedidos sem ver os rótulos de referência. Os rótulos de referência são julgamentos humanos/de modelo e subjetivos.

## 4. Resultados

### 4.1 Linhas de base reais (P1)

{{baselineTable}}

Razão de custo entre modelos (mesma tarefa, mesma nota):

{{baselineRatios}}

Composição do custo (fração do total):

{{costBreakdown}}

Observações:
- Todos acertaram 100% nas três tarefas, então não há diferença de qualidade mensurável nesta bateria. Para separar os modelos pela qualidade, as tarefas precisam ser mais difíceis (ver melhorias).
- O Haiku usou mais tokens de saída (de 2,6x a 4,5x o Sonnet) e escreveu mais código (192 a 401 linhas contra 105 a 302), mas ainda assim custou de 11x a 13x menos que o Sonnet.
- O Sonnet foi o mais rápido e o mais enxuto em tokens de saída em todas as tarefas; o Opus gastou de 1,3x a 1,7x mais saída que o Sonnet e não ganhou nota.
- A escrita de cache do prefixo inicial domina o custo dos modelos grandes. Esse é custo fixo do harness (prompt de sistema e ferramentas do Claude Code), não do trabalho.

### 4.2 Ablação das camadas de contexto (P2, simulado)

Custo em preço Sonnet 5.5, prefixo sintético de ~17,7 mil tokens (escala 1). A porcentagem é relativa ao baseline ingênuo V0 (sem cache, bloco dinâmico no início do prompt):

{{summaryAblation1}}

Mesma grade com o prefixo de ~43 mil tokens (escala 4), que se aproxima do prefixo medido nos subagentes reais:

{{summaryAblation4}}

Ablação "todas menos uma" (escala 1; quanto sobe o custo ao remover uma camada da pilha completa):

{{leaveOneOut1}}

Escala 4:

{{leaveOneOut4}}

Tabelas completas por cenário (tokens, pico de contexto, falhas de recall, sobrecarga em ms) estão em [bench/RESULTADOS.md](../bench/RESULTADOS.md).

Leitura por camada:

- **(a) Prefixo estável e cache.** A maior economia e a de menor risco: −78% a −85% (escala 1) e −81% a −87% (escala 4). O contra-exemplo V1 (cache ligado com relógio no início do prompt) economiza bem menos (−43% a −67%) porque cobra escrita de cache sobre quase tudo a cada turno. Remover (a) da pilha completa multiplica o custo por 3,3x a 4,9x.
- **(b) Truncamento e poda.** O truncamento só age quando há saída grande de comando (no cenário `codebase`: −7% sobre V2); nos cenários curtos nenhuma saída passou de 3 mil caracteres. A **poda aumenta o custo** (V4: +26% a +72% sobre V2; V5, em lote: +9% a +62%) e gera 1 a 3 falhas de recall quando a especificação não é fixada. Fixar a especificação elimina as falhas nos cenários básico e médio. A poda em lote (V5) custa menos que a poda por turno (V4) em todos os cenários, como previsto pelo efeito sobre o cache.
- **(c) Compactação.** Nos cenários curtos nem dispara com gatilho de 9 mil tokens. No `codebase` dispara 8 vezes sem histerese (V7: +86% sobre V2) e 2 vezes com intervalo mínimo de 8 turnos (V7b: +16%). Conclusão: compactação é para a janela, não para o custo, e precisa de histerese.
- **(d) Sob demanda.** Reduz o prefixo e, portanto, cada leitura de cache: −6% a −35% (escala 1) e −27% a −45% (escala 4) sobre V2, ao custo de um a dois turnos extras para carregar skills. É a segunda técnica de melhor retorno.
- **(f) Subagente de exploração.** No cenário `codebase`, com subagente leve: −40% sobre V2 (com uma falha de recall que obriga o pai a reler um arquivo); com o mesmo modelo no subagente o custo ficou igual ao de V2, o ganho de isolamento foi anulado pelo custo do subagente. Em `basic` e `medium` não há fase de exploração e a camada não age.
- **Todas juntas (V11).** −84% a −96% sobre o baseline ingênuo; sobre apenas o cache (V2), −35% (basic), −5% (medium) e −71% (codebase).
- **Sobrecarga das camadas.** Entre 1 e 8 ms por sessão no simulador; irrelevante frente à latência de um modelo.

Qualidade na simulação: o resultado final dos roteiros `basic` e `medium` passou 100% do verificador nas variantes V0 e V11 (as ferramentas e o agente simulado funcionam de ponta a ponta), mas isso só prova que a infraestrutura funciona; a qualidade que depende do modelo não é medida aqui.

### 4.3 Regras de parada (P4, simulado)

{{stopTable}}

O detector de repetição (G3) e a combinação (G4) param o cenário preso no turno 7 de 30 (custo US$ 0,023 contra US$ 0,070 sem regra, −68%) e **não interrompem nenhum dos três cenários saudáveis**. O limite fixo de 12 turnos (G1) corta os cenários `medium` e `codebase` antes do fim; o orçamento fixo de US$ 0,05 (G2) corta os três cenários saudáveis. Limites cegos servem de rede de segurança, não de regra principal.

### 4.4 Roteamento por tier e cascata (P3)

{{routingTable}}

- As regras acertaram o conjunto em que foram desenhadas e falharam em pedidos inéditos: 68,9% de acerto e 11 de 45 sub-roteados (tarefa difícil enviada ao tier mais barato), o erro mais caro porque a cascata só se recupera se o verificador pegar a falha.
- O classificador LLM pequeno acertou 95,6% nos inéditos (1 sub-roteado, 1 super-roteado). A chamada de classificação do experimento custou cerca de US$ 0,014 em preço Haiku para 101 pedidos (inclui o prefixo do Claude Code do subagente). Os rótulos de referência dos inéditos foram escritos por outro modelo Claude, então há correlação entre rotulador e classificador (ameaça à validade).

Cascata calculada sobre as linhas de base **reais** (haiku → sonnet → opus, escalando quando o verificador reprova):

{{cascadeTable}}

Como o Haiku acertou 100% nas três tarefas, a cascata nunca escalou e custou o mesmo que "sempre Haiku", 96% a 97% menos que "sempre Opus". O teste decisivo da cascata (quanto custa errar no tier barato e ter de refazer) exige tarefas em que o Haiku falhe; não há dado aqui.

## 5. Discussão

1. **O custo de um agente é, antes de tudo, entrada repetida.** Nas linhas de base reais, escrita e leitura de cache somaram de 46% a 81% do custo; no simulador, só a ordem do prompt e o cache explicam de 78% a 87% da economia. A primeira prioridade de engenharia é a montagem estável do prefixo e um prefixo pequeno.
2. **Camadas que reduzem tokens não reduzem necessariamente dinheiro.** Poda e compactação diminuíram o pico de contexto (até 32% no cenário de código) e aumentaram o custo, porque editar o histórico quebra o cache. Elas continuam necessárias quando o contexto se aproxima do limite da janela ou quando o modelo degrada com contexto longo ("context rot"), por isso a decisão de projeto é **ativá-las por pressão de contexto** (por exemplo, acima de 60% da janela), não sempre.
3. **Carregamento sob demanda e subagentes aliados ao tier leve entregam o segundo maior ganho**, mas ambos têm modo de falha próprio: o turno extra para carregar uma skill e a releitura quando o resumo do subagente omite um detalhe.
4. **Classificar por regras não generaliza; um LLM pequeno generaliza muito melhor e custa centavos.** Para o Commander: regras como atalho para os casos óbvios e LLM pequeno para o resto, com cascata e verificação como rede de segurança.
5. **Para estas tarefas o tier mais barato bastou**, e o custo de errar o roteamento (sub-rotear) só é pago se o verificador não pegar. Isso aponta para investir em verificadores mais fortes que os testes visíveis.
6. **Regras de parada específicas valem mais que limites cegos.** O detector de repetição economiza 68% na sessão presa sem falso positivo.

## 6. Ameaças à validade

- **Uma execução por célula** nas linhas de base reais: sem variância; as razões de custo são ordens de grandeza.
- **Teto de qualidade**: 100% em todas as células; a bateria não discrimina qualidade entre os modelos.
- **Simulador**: tokens estimados por caracteres, não por tokenizador; o modelo é um roteiro (não decide, não erra, não se perde); o prefixo é sintético; o resumo da compactação e do subagente é extrativo e não escrito por um LLM; o cache é um modelo de prefixo comum sem TTL. Os ganhos devem ser lidos como cálculo de economia sob essas premissas, não como medição com modelo real.
- **Recall simulado** mede se um fato estava no contexto, não se o modelo o usaria.
- **Linhas de base com prefixo do Claude Code**: 31 a 76 mil tokens de prefixo, diferentes do Armes; comparações de custo absoluto com o Armes exigem o runner real.
- **Isolamento dos agentes**: os testes ocultos e as soluções de referência estão no mesmo sistema de arquivos, e a instrução de não ler fora da pasta foi seguida por confiança; não há evidência de violação nas transcrições lidas (nenhuma leitura fora da pasta foi procurada sistematicamente).
- **Verificadores corrigidos depois dos resultados** (ver 3.2), por ambiguidade da especificação e um teste instável.
- **Rótulos de roteamento subjetivos**; conjunto `test` contaminado (descartado); conjunto inédito pequeno (45).
- **Tempo** medido pela ferramenta Agent inclui latência de inicialização; não é comparável entre cenários simulados.
- **Preços**: Haiku 5.5 vale até 100 mil tokens de prompt; nenhum pedido passou disso.

## 7. Melhorias e próximos passos

1. **Rodar o runner real** (`bench/run-live.ts`) com a chave do OpenRouter: Pi básico, Armes sem camadas e Armes com camadas, nos três níveis, 3 repetições por célula. Isso transforma os números simulados em medidos.
2. **Tarefas mais difíceis** (multiarquivo, base de código existente com bug, especificação com armadilhas) para separar os modelos por qualidade e testar a cascata de verdade.
3. **Prefixo enxuto como meta explícita**: orçamento de tokens do prefixo por bancada, medido em cada versão (o maior custo fixo observado).
4. **Poda e compactação acionadas por pressão de contexto**, com resumo escrito por um modelo leve e poda aprendida (AgentDiet, SWE-Pruner) como alternativa.
5. **Classificador de tier**: regras só para casos óbvios, LLM pequeno para o resto, calibrar com mais rótulos de pessoas; medir a taxa de sub-roteamento por tier.
6. **Motor de grafo com paralelismo e junção** e verificador em camadas (testes visíveis, testes gerados, juiz LLM).
7. **Estimativa de tokens real** por tokenizador de cada provedor no lugar de caracteres por token.
8. **Melhoria de prompt medida**: teste A/B de variações de prompt com o verificador como função de avaliação.

## 8. Como reproduzir

```bash
npm ci
node bench/verify.mjs basic|medium|hard <pasta>        # nota objetiva
npx tsx bench/experiments/ablation.ts                  # ablação (SCALE=4 para prefixo grande)
npx tsx bench/experiments/stop-rules.ts                # regras de parada
npx tsx bench/experiments/routing.ts                   # roteamento
npx tsx bench/experiments/cascade.ts                   # cascata sobre as linhas de base
node bench/report.mjs && node bench/build-docs.mjs     # resultados.json, gráficos e documentos
# com modelo real (pendente):
OPENROUTER_API_KEY=... npx tsx bench/run-live.ts medium anthropic/claude-sonnet-5.5 --config armes
```

As execuções dos subagentes Claude (linhas de base) não são reproduzíveis por script, porque dependem da ferramenta Agent do Claude Code; `bench/collect-baselines.mjs` registra os identificadores usados nesta rodada.
