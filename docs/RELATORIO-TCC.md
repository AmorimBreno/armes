# Armes: economia e eficiência em harnesses de agentes de programação — relatório experimental

*Rodada noturna de 2026-12-03. Gerado a partir de `bench/resultados.json` por `bench/build-docs.mjs`; não edite as tabelas à mão.*

## Resumo

Construímos um laboratório reproduzível (`bench/`) com sete tarefas de programação (três da rodada 1: básica, média, difícil; quatro da rodada 2: motor de regex com 275 testes diferenciais contra o `RegExp` nativo, fila de jobs com 5 bugs sutis de concorrência e estado, funcionalidade em base multiarquivo com cupons/estoque/imposto em aritmética exata, e um requisito ambíguo em que o certo é perguntar), cada uma com testes ocultos que dão nota objetiva, e medimos duas coisas. Primeiro, **o que três modelos Claude (Opus 5.5, Sonnet 5.5, Haiku 5.5) gastam e entregam** na mesma tarefa, com tokens lidos das transcrições reais. Segundo, **o efeito de sete camadas de economia e eficiência do Armes** (prefixo estável com cache, truncamento e poda, compactação, carregamento sob demanda, subagentes, roteamento por tier e regras de parada), por ablação, em um simulador determinístico com tokens estimados.

Resultados principais, com a origem de cada número marcada:

1. **[real, 80 execuções, n=5 para Haiku e Sonnet nas tarefas principais]** Nas sete tarefas, incluindo as quatro mais difíceis da rodada 2, **o Haiku acertou 100% dos testes ocultos em 34 de 35 execuções** (a exceção: 97,6% na tarefa difícil, por um atalho `@MIDNIGHT` em maiúsculas); Sonnet e Opus acertaram 100% em todas. O custo separou os modelos: Opus custou de 19x a 30x o Haiku e de 1,6x a 3,2x o Sonnet. **Não encontramos o ponto em que o tier barato deixa de bastar**: a conclusão válida é "para estas sete tarefas, o tier mais barato bastou", não "Haiku é tão bom quanto Opus".
1b. **[real, calculado sobre as amostras]** A cascata barato-primeiro (Haiku, depois Sonnet, depois Opus quando o verificador reprova) custou de 87% a 97% menos que "sempre Opus" em todas as tarefas. Com verificador oculto (perfeito) a única escalada aconteceu na execução com 97,6% (economia de 87% nessa tarefa); com o verificador visível realista a falha passou sem ser detectada (economia de 96%, nota entregue 99,5). O risco de qualidade da cascata está no verificador, não no modelo.
1c. **[real]** No requisito ambíguo, os 9 agentes (Haiku ×5, Sonnet ×3, Opus ×1) perguntaram em vez de adivinhar, com custo de US$ 0,004 (Haiku) a US$ 0,133 (Opus). Perguntar é barato; o erro a medir seria adivinhar errado, que não ocorreu.
2. **[real]** Em subagentes Claude Code de poucos turnos, 29% a 73% do custo foi **escrita de cache do prefixo inicial** (31 mil a 76 mil tokens por execução). O prefixo grande é o maior custo fixo, e é onde um harness enxuto mais economiza (inferência a partir das medições, não ablação medida).
3. **[simulado]** Prefixo estável com cache cortou o custo em 78% a 85% sobre um harness ingênuo sem cache. Ligar o cache com um bloco dinâmico no início do prompt cortou só 43% a 67%.
4. **[simulado]** Carregar ferramentas e skills sob demanda deu mais 6% a 35% de economia sobre o cache (27% a 45% com prefixo grande), e um subagente leve de exploração deu mais 40% no cenário de exploração de código.
5. **[simulado]** Poda e compactação **aumentaram** o custo em sessões curtas com cache ligado (+9% a +86% sobre o cache sozinho), porque quebram o prefixo; só reduziram o pico de contexto. Elas servem para o limite da janela, não para o custo.
6. **[simulado]** O detector de "mesma falha repetida" parou uma sessão presa no turno 7 de 30 (−68% de custo) e **não interrompeu nenhuma sessão saudável**; limites fixos de turnos cortaram sessões saudáveis.
7. **[real, rótulos do autor]** Um classificador LLM pequeno (Haiku) acertou 95,6% do tier em 45 pedidos inéditos; as regras desenhadas à mão acertaram 100% do conjunto em que foram desenhadas e só 68,9% nos pedidos inéditos (11 sub-roteados).
8. **Pendente**: Pi básico e Armes (camadas ligadas) com modelo real via OpenRouter não foram medidos porque a nuvem não tem a chave. O runner de um comando está pronto e **testado com provedor falso** (`node bench/run-all.mjs`, com teto de gasto `--budget-usd`); falta rodar no computador do Breno.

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

Cada modelo (opus, sonnet, haiku) recebeu a mesma tarefa em uma pasta isolada, com o mesmo prompt, por um subagente do Claude Code. A rodada 1 fez uma execução por célula; a rodada 2 repetiu: Haiku ×5 em todas as 7 tarefas, Sonnet ×5 em 6 tarefas e ×3 em `ambig`, Opus ×3 em `orders` e `queue`, ×2 em `rx`, ×1 nas demais (o Opus foi limitado pelo orçamento: é de 19x a 30x mais caro que o Haiku). O IC95% usa a t de Student; com n=1 não há intervalo, e com n=2 ou 3 o IC é muito largo (leia como ordem de grandeza). O uso (entrada, saída, cache lido, cache escrito) foi somado das transcrições dos subagentes (`bench/lib/transcript-usage.mjs`), por mensagem do modelo; o custo usa a tabela oficial; o tempo é o `duration_ms` informado pela ferramenta Agent. Limitações: o subagente carrega o prompt de sistema e as ferramentas do Claude Code (prefixo de 50 a 76 mil tokens), que não são os do Armes.

### 3.4 Simulador de camadas

O simulador (`src/agent/session.ts`) executa roteiros determinísticos de agente com **ferramentas reais** (ler, escrever, editar, listar, rodar comandos) em um espaço de trabalho real, de modo que os resultados de ferramentas (e seu tamanho) são reais. O "modelo" é o roteiro: ele diz qual ferramenta chamar em cada passo. Os tokens são **estimados** (3,5 caracteres por token); o cache é simulado por prefixo comum de segmentos entre pedidos consecutivos; o preço usa a tabela oficial do Sonnet 5.5 (também em Opus e Haiku nos JSON).

Cenários: `basic` e `medium` reproduzem a construção das tarefas com os arquivos de referência (incluindo um erro proposital que é corrigido); `codebase` explora o núcleo do próprio Armes (13 leituras e buscas) e faz uma edição pequena; `stuck` repete a mesma falha de teste 14 vezes.

O prefixo (ferramentas, prompt, skills) é **sintético**: 24 ferramentas, 8 skills e um prompt base, ~17,7 mil tokens (escala 1; ~4,3 mil quando carregado sob demanda) e ~43 mil (escala 4, comparável aos prefixos medidos nos subagentes). Cada camada é uma opção ligável (`Layers`) e há variantes de ablação: baseline ingênuo (V0), cada camada isolada sobre o prefixo estável (V1 a V10), todas juntas (V11) e todas menos uma (L-a a L-f).

**Recall**: cada passo declara fatos da especificação que precisa ter no contexto (frases que só existem em `TASK.md`, verificado por código). Se o fato não está no contexto (podado, truncado ou resumido), o agente simulado relê a fonte, o que custa um turno e conta como "falha de recall". Essa é a nossa medida de risco de qualidade **na simulação**; ela não mede qualidade do código gerado.

### 3.5 Roteamento e parada

Roteamento: três conjuntos de pedidos rotulados por tier. `dev` (36) foi usado para desenhar as regras; `test` (20) foi escrito pelo autor das regras e, portanto, **contaminado** (o vocabulário das regras foi escolhido conhecendo-o; não conta como validação); `heldout` (45) foi gerado por um subagente Sonnet sem acesso às regras, com 15 pedidos por tier. O classificador LLM é um subagente Haiku que rotulou todos os 101 pedidos sem ver os rótulos de referência. Os rótulos de referência são julgamentos humanos/de modelo e subjetivos.

## 4. Resultados

### 4.1 Linhas de base reais (P1)

| Tarefa | Modelo | n | Custo US$ média ± dp | IC95% custo | Nota média ± dp | % com 100% nos ocultos | Tempo médio (s) | Turnos |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ambig | haiku | 5 | 0.004 ± 0.000 | [0.004; 0.005] | 100.0 ± 0.0 | 100% | 10 | 4.0 |
| ambig | sonnet | 3 | 0.055 ± 0.004 | [0.045; 0.065] | 100.0 ± 0.0 | 100% | 8 | 3.3 |
| ambig | opus | 1 | 0.133 ± 0.000 | [–; –] | 100.0 ± 0.0 | 100% | 13 | 4.0 |
| basic | haiku | 5 | 0.018 ± 0.001 | [0.017; 0.020] | 100.0 ± 0.0 | 100% | 84 | 7.6 |
| basic | sonnet | 5 | 0.189 ± 0.010 | [0.176; 0.201] | 100.0 ± 0.0 | 100% | 30 | 4.0 |
| basic | opus | 1 | 0.491 ± 0.000 | [–; –] | 100.0 ± 0.0 | 100% | 52 | 6.0 |
| hard | haiku | 5 | 0.017 ± 0.003 | [0.014; 0.020] | 99.5 ± 1.1 | 80% | 67 | 5.4 |
| hard | sonnet | 5 | 0.176 ± 0.005 | [0.169; 0.183] | 100.0 ± 0.0 | 100% | 29 | 4.0 |
| hard | opus | 1 | 0.402 ± 0.000 | [–; –] | 100.0 ± 0.0 | 100% | 47 | 4.0 |
| medium | haiku | 5 | 0.030 ± 0.005 | [0.024; 0.036] | 100.0 ± 0.0 | 100% | 133 | 11.8 |
| medium | sonnet | 5 | 0.248 ± 0.042 | [0.196; 0.300] | 100.0 ± 0.0 | 100% | 50 | 4.8 |
| medium | opus | 1 | 0.591 ± 0.000 | [–; –] | 100.0 ± 0.0 | 100% | 77 | 6.0 |
| orders | haiku | 5 | 0.017 ± 0.003 | [0.013; 0.020] | 100.0 ± 0.0 | 100% | 91 | 7.2 |
| orders | sonnet | 5 | 0.182 ± 0.002 | [0.179; 0.185] | 100.0 ± 0.0 | 100% | 27 | 4.0 |
| orders | opus | 3 | 0.317 ± 0.073 | [0.136; 0.497] | 100.0 ± 0.0 | 100% | 45 | 4.3 |
| queue | haiku | 5 | 0.012 ± 0.002 | [0.010; 0.015] | 100.0 ± 0.0 | 100% | 45 | 7.4 |
| queue | sonnet | 5 | 0.149 ± 0.001 | [0.147; 0.150] | 100.0 ± 0.0 | 100% | 14 | 4.0 |
| queue | opus | 3 | 0.231 ± 0.082 | [0.028; 0.434] | 100.0 ± 0.0 | 100% | 23 | 4.0 |
| rx | haiku | 5 | 0.032 ± 0.005 | [0.026; 0.038] | 100.0 ± 0.0 | 100% | 186 | 10.4 |
| rx | sonnet | 5 | 0.273 ± 0.022 | [0.246; 0.300] | 100.0 ± 0.0 | 100% | 78 | 6.0 |
| rx | opus | 2 | 0.873 ± 0.254 | [-1.412; 3.158] | 100.0 ± 0.0 | 100% | 307 | 11.0 |

Razão de custo entre modelos (mesma tarefa, mesma nota):

| Tarefa | Opus / Haiku | Sonnet / Haiku | Opus / Sonnet |
| --- | --- | --- | --- |
| ambig | 30x | 13x | 2.4x |
| basic | 27x | 10x | 2.6x |
| hard | 24x | 10x | 2.3x |
| medium | 20x | 8x | 2.4x |
| orders | 19x | 11x | 1.7x |
| queue | 19x | 12x | 1.6x |
| rx | 28x | 9x | 3.2x |

Composição do custo (fração do total):

| Tarefa | Modelo | Escrita de cache | Leitura de cache | Saída | Entrada direta | Total médio (US$) |
| --- | --- | --- | --- | --- | --- | --- |
| ambig | haiku | 44% | 38% | 18% | 0% | 0.004 |
| ambig | opus | 55% | 25% | 20% | 0% | 0.133 |
| ambig | sonnet | 63% | 24% | 12% | 0% | 0.055 |
| basic | haiku | 43% | 20% | 37% | 0% | 0.018 |
| basic | opus | 63% | 11% | 26% | 0% | 0.491 |
| basic | sonnet | 70% | 7% | 22% | 0% | 0.189 |
| hard | haiku | 42% | 13% | 45% | 0% | 0.017 |
| hard | opus | 65% | 7% | 27% | 0% | 0.402 |
| hard | sonnet | 72% | 8% | 21% | 0% | 0.176 |
| medium | haiku | 33% | 23% | 44% | 0% | 0.030 |
| medium | opus | 56% | 10% | 34% | 0% | 0.591 |
| medium | sonnet | 59% | 8% | 34% | 0% | 0.248 |
| orders | haiku | 26% | 23% | 51% | 0% | 0.017 |
| orders | opus | 52% | 11% | 37% | 0% | 0.317 |
| orders | sonnet | 72% | 8% | 21% | 0% | 0.182 |
| queue | haiku | 30% | 29% | 41% | 0% | 0.012 |
| queue | opus | 64% | 14% | 22% | 0% | 0.231 |
| queue | sonnet | 83% | 9% | 8% | 0% | 0.149 |
| rx | haiku | 21% | 22% | 57% | 0% | 0.032 |
| rx | opus | 32% | 14% | 54% | 0% | 0.873 |
| rx | sonnet | 53% | 9% | 38% | 0% | 0.273 |

Observações:
- A qualidade praticamente não separou os modelos: Sonnet e Opus 100% em todas as execuções; Haiku 100% em 34 de 35, com um 97,6%. As tarefas mais difíceis da rodada 2 (`rx`, `queue`, `orders`) não derrubaram o Haiku; o custo dele foi de US$ 0,012 a US$ 0,032 por execução, contra US$ 0,149 a US$ 0,273 do Sonnet e US$ 0,23 a US$ 0,87 do Opus (médias).
- Os desvios-padrão de custo são pequenos para Haiku e Sonnet (coeficiente de variação de 1% a 17%), então as razões entre modelos são estáveis; no Opus, com n de 1 a 3, o IC é largo.
- Sonnet e Opus resolveram quase tudo em 3 a 6 chamadas (escrevem o módulo inteiro de uma vez), enquanto o Haiku iterou mais (5 a 12 turnos) e levou mais tempo de relógio (45 a 186 s contra 14 a 78 s do Sonnet), embora custe menos.
- O Haiku usou mais tokens de saída (de 2,6x a 4,5x o Sonnet) e escreveu mais código (192 a 401 linhas contra 105 a 302), mas ainda assim custou de 11x a 13x menos que o Sonnet.
- O Sonnet foi o mais rápido e o mais enxuto em tokens de saída em todas as tarefas; o Opus gastou de 1,3x a 1,7x mais saída que o Sonnet e não ganhou nota.
- A escrita de cache do prefixo inicial domina o custo dos modelos grandes. Esse é custo fixo do harness (prompt de sistema e ferramentas do Claude Code), não do trabalho.

### 4.2 Ablação das camadas de contexto (P2, simulado)

Custo em preço Sonnet 5.5, prefixo sintético de ~17,7 mil tokens (escala 1). A porcentagem é relativa ao baseline ingênuo V0 (sem cache, bloco dinâmico no início do prompt):

| Variante | basic: US$ (vs V0) | medium: US$ (vs V0) | codebase: US$ (vs V0) |
| --- | --- | --- | --- |
| V0 baseline | 0.471 | 0.888 | 1.073 |
| V1 | 0.157 (-67%) | 0.334 (-62%) | 0.617 (-43%) |
| V2 | 0.103 (-78%) | 0.148 (-83%) | 0.156 (-85%) |
| V3 | 0.103 (-78%) | 0.148 (-83%) | 0.145 (-86%) |
| V4 | 0.130 (-72%) | 0.221 (-75%) | 0.269 (-75%) |
| V5 | 0.103 (-78%) | 0.163 (-82%) | 0.253 (-76%) |
| V6 | 0.103 (-78%) | 0.165 (-81%) | 0.224 (-79%) |
| V7 | 0.103 (-78%) | 0.148 (-83%) | 0.291 (-73%) |
| V7b | 0.103 (-78%) | 0.148 (-83%) | 0.182 (-83%) |
| V8 | 0.067 (-86%) | 0.127 (-86%) | 0.147 (-86%) |
| V9 | 0.103 (-78%) | 0.148 (-83%) | 0.093 (-91%) |
| V10 | 0.103 (-78%) | 0.148 (-83%) | 0.156 (-85%) |
| V11 | 0.067 (-86%) | 0.140 (-84%) | 0.046 (-96%) |

Mesma grade com o prefixo de ~43 mil tokens (escala 4), que se aproxima do prefixo medido nos subagentes reais:

| Variante | basic: US$ (vs V0) | medium: US$ (vs V0) | codebase: US$ (vs V0) |
| --- | --- | --- | --- |
| V0 baseline | 1.037 | 1.867 | 2.000 |
| V1 | 0.247 (-76%) | 0.445 (-76%) | 0.725 (-64%) |
| V2 | 0.193 (-81%) | 0.259 (-86%) | 0.264 (-87%) |
| V3 | 0.193 (-81%) | 0.259 (-86%) | 0.254 (-87%) |
| V4 | 0.222 (-79%) | 0.339 (-82%) | 0.383 (-81%) |
| V5 | 0.193 (-81%) | 0.273 (-85%) | 0.366 (-82%) |
| V6 | 0.193 (-81%) | 0.279 (-85%) | 0.337 (-83%) |
| V7 | 0.193 (-81%) | 0.259 (-86%) | 0.404 (-80%) |
| V7b | 0.193 (-81%) | 0.259 (-86%) | 0.292 (-85%) |
| V8 | 0.106 (-90%) | 0.175 (-91%) | 0.194 (-90%) |
| V9 | 0.193 (-81%) | 0.259 (-86%) | 0.180 (-91%) |
| V10 | 0.193 (-81%) | 0.259 (-86%) | 0.280 (-86%) |
| V11 | 0.106 (-90%) | 0.189 (-90%) | 0.085 (-96%) |

Ablação "todas menos uma" (escala 1; quanto sobe o custo ao remover uma camada da pilha completa):

| Removida | basic: US$ (Δ vs todas) | medium: US$ (Δ vs todas) | codebase: US$ (Δ vs todas) |
| --- | --- | --- | --- |
| nenhuma (V11 todas) | 0.067 | 0.140 | 0.046 |
| (a) prefixo+cache | 0.220 (230%) | 0.477 (240%) | 0.187 (308%) |
| (b) truncar+podar | 0.067 (0%) | 0.132 (-6%) | 0.067 (46%) |
| (c) compactar | 0.067 (0%) | 0.140 (0%) | 0.046 (-0%) |
| (d) sob demanda | 0.103 (54%) | 0.163 (16%) | 0.082 (79%) |
| (f) subagente | 0.067 (0%) | 0.140 (-0%) | 0.163 (257%) |

Escala 4:

| Removida | basic: US$ (Δ vs todas) | medium: US$ (Δ vs todas) | codebase: US$ (Δ vs todas) |
| --- | --- | --- | --- |
| nenhuma (V11 todas) | 0.106 | 0.189 | 0.085 |
| (a) prefixo+cache | 0.479 (354%) | 0.930 (392%) | 0.405 (377%) |
| (b) truncar+podar | 0.106 (0%) | 0.180 (-5%) | 0.107 (26%) |
| (c) compactar | 0.106 (0%) | 0.189 (0%) | 0.085 (0%) |
| (d) sob demanda | 0.193 (83%) | 0.273 (45%) | 0.170 (100%) |
| (f) subagente | 0.106 (0%) | 0.189 (-0%) | 0.211 (148%) |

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

| Cenário | Config | Turnos | Parou por | Custo (US$) |
| --- | --- | --- | --- | --- |
| medium | G1 só limite de turnos (12) | 12 | maxTurns | 0.0940 |
| medium | G2 só orçamento (US$ 0,05) | 9 | orçamento | 0.0542 |
| medium | G3 detector de repetição (3 falhas idênticas) | 21 | concluiu | 0.1267 |
| medium | G4 combinadas (turnos 40, US$ 0,30, repetição 3) | 21 | concluiu | 0.1267 |
| basic | G1 só limite de turnos (12) | 12 | concluiu | 0.0667 |
| basic | G2 só orçamento (US$ 0,05) | 9 | orçamento | 0.0575 |
| basic | G3 detector de repetição (3 falhas idênticas) | 12 | concluiu | 0.0667 |
| basic | G4 combinadas (turnos 40, US$ 0,30, repetição 3) | 12 | concluiu | 0.0667 |
| codebase | G1 só limite de turnos (12) | 13 | maxTurns | 0.1138 |
| codebase | G2 só orçamento (US$ 0,05) | 8 | orçamento | 0.0503 |
| codebase | G3 detector de repetição (3 falhas idênticas) | 19 | concluiu | 0.1472 |
| codebase | G4 combinadas (turnos 40, US$ 0,30, repetição 3) | 19 | concluiu | 0.1472 |
| stuck | G0 sem regras de parada | 30 | concluiu | 0.0703 |
| stuck | G1 só limite de turnos (12) | 12 | maxTurns | 0.0324 |
| stuck | G2 só orçamento (US$ 0,05) | 22 | orçamento | 0.0525 |
| stuck | G3 detector de repetição (3 falhas idênticas) | 7 | sem progresso (mesma falha repetida) | 0.0227 |
| stuck | G4 combinadas (turnos 40, US$ 0,30, repetição 3) | 7 | sem progresso (mesma falha repetida) | 0.0227 |

O detector de repetição (G3) e a combinação (G4) param o cenário preso no turno 7 de 30 (custo US$ 0,023 contra US$ 0,070 sem regra, −68%) e **não interrompem nenhum dos três cenários saudáveis**. O limite fixo de 12 turnos (G1) corta os cenários `medium` e `codebase` antes do fim; o orçamento fixo de US$ 0,05 (G2) corta os três cenários saudáveis. Limites cegos servem de rede de segurança, não de regra principal.

### 4.4 Roteamento por tier e cascata (P3)

| Classificador | Conjunto | N | Acurácia | Sub-roteados (risco) | Super-roteados (custo) |
| --- | --- | --- | --- | --- | --- |
| Regras (Commander v1) | dev | 36 | 97.2% | 0 | 1 |
| Regras (Commander v1) | test | 20 | 100.0% | 0 | 0 |
| Regras (Commander v1) | heldout | 45 | 68.9% | 11 | 3 |
| LLM pequeno (Haiku, real) | dev | 36 | 100.0% | 0 | 0 |
| LLM pequeno (Haiku, real) | test | 20 | 100.0% | 0 | 0 |
| LLM pequeno (Haiku, real) | heldout | 45 | 95.6% | 1 | 1 |
| Sempre medium | dev | 36 | 33.3% | 12 | 12 |
| Sempre medium | test | 20 | 35.0% | 7 | 6 |
| Sempre medium | heldout | 45 | 33.3% | 15 | 15 |

- As regras acertaram o conjunto em que foram desenhadas e falharam em pedidos inéditos: 68,9% de acerto e 11 de 45 sub-roteados (tarefa difícil enviada ao tier mais barato), o erro mais caro porque a cascata só se recupera se o verificador pegar a falha.
- O classificador LLM pequeno acertou 95,6% nos inéditos (1 sub-roteado, 1 super-roteado). A chamada de classificação do experimento custou cerca de US$ 0,014 em preço Haiku para 101 pedidos (inclui o prefixo do Claude Code do subagente). Os rótulos de referência dos inéditos foram escritos por outro modelo Claude, então há correlação entre rotulador e classificador (ameaça à validade).

Cascata calculada sobre as linhas de base **reais** (haiku → sonnet → opus, escalando quando o verificador reprova):

| Tarefa | Sempre Opus | Sempre Sonnet | Sempre Haiku | Cascata, verificador oculto | Economia vs Opus | Cascata, verificador visível | Economia vs Opus | Nota entregue (visível) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ambig | 0.133 | 0.055 | 0.004 | 0.0044 | 97% | 0.0044 | 97% | 100.0 |
| basic | 0.491 | 0.189 | 0.018 | 0.0184 | 96% | 0.0184 | 96% | 100.0 |
| hard | 0.402 | 0.176 | 0.017 | 0.0521 | 87% | 0.0170 | 96% | 99.5 |
| medium | 0.591 | 0.248 | 0.030 | 0.0300 | 95% | 0.0300 | 95% | 100.0 |
| orders | 0.317 | 0.182 | 0.017 | 0.0166 | 95% | 0.0166 | 95% | 100.0 |
| queue | 0.231 | 0.149 | 0.012 | 0.0124 | 95% | 0.0124 | 95% | 100.0 |
| rx | 0.873 | 0.273 | 0.032 | 0.0317 | 96% | 0.0317 | 96% | 100.0 |

A tabela acima é o **custo esperado** `c_Haiku + P(rejeita Haiku) × (c_Sonnet + P(rejeita Sonnet) × c_Opus)`, com probabilidades e custos vindos das execuções reais (medido, não simulado); a verificação é suposta de custo zero. O Haiku só foi reprovado em uma execução de 35, então a cascata quase nunca escala e custa o mesmo que "sempre Haiku": de 87% a 97% menos que "sempre Opus". Dois limites: (1) a estimativa de P(falha) do Haiku é de 1/35 com IC largo; a economia real depende de tarefas em que o Haiku falhe mais, que não encontramos; (2) com o verificador visível, a execução de 97,6% não foi detectada, e a nota entregue na tarefa `hard` ficou em 99,5 em média. O ganho vem do preço (Opus 19x a 30x o Haiku) e do verificador que decide a escalada, não de roteamento sofisticado.

## 5. Discussão

1. **O custo de um agente é, antes de tudo, entrada repetida.** Nas linhas de base reais, escrita e leitura de cache somaram de 46% a 81% do custo; no simulador, só a ordem do prompt e o cache explicam de 78% a 87% da economia. A primeira prioridade de engenharia é a montagem estável do prefixo e um prefixo pequeno.
2. **Camadas que reduzem tokens não reduzem necessariamente dinheiro.** Poda e compactação diminuíram o pico de contexto (até 32% no cenário de código) e aumentaram o custo, porque editar o histórico quebra o cache. Elas continuam necessárias quando o contexto se aproxima do limite da janela ou quando o modelo degrada com contexto longo ("context rot"), por isso a decisão de projeto é **ativá-las por pressão de contexto** (por exemplo, acima de 60% da janela), não sempre.
3. **Carregamento sob demanda e subagentes aliados ao tier leve entregam o segundo maior ganho**, mas ambos têm modo de falha próprio: o turno extra para carregar uma skill e a releitura quando o resumo do subagente omite um detalhe.
4. **Classificar por regras não generaliza; um LLM pequeno generaliza muito melhor e custa centavos.** Para o Commander: regras como atalho para os casos óbvios e LLM pequeno para o resto, com cascata e verificação como rede de segurança.
5. **Para estas tarefas o tier mais barato bastou**, e o custo de errar o roteamento (sub-rotear) só é pago se o verificador não pegar. Isso aponta para investir em verificadores mais fortes que os testes visíveis.
6. **Regras de parada específicas valem mais que limites cegos.** O detector de repetição economiza 68% na sessão presa sem falso positivo.

## 6. Ameaças à validade

- **Amostras pequenas no Opus** (n=1 a 3) por custo; Haiku e Sonnet com n=5 (exceto `ambig` com Sonnet n=3). Os ICs do Opus são muito largos.
- **Teto de qualidade**: 100% em quase todas as células; a bateria, mesmo com as quatro tarefas novas, não achou o limite do Haiku. Os resultados de economia da cascata valem para tarefas que o tier barato resolve; para tarefas mais difíceis que estas, não há dado.
- **Tarefas escritas por nós**, com verificadores nossos: o Haiku pode ter se saído bem porque as especificações são completas e os testes ocultos seguem a especificação.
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
2. **Tarefas ainda mais difíceis** (base real grande com histórico, requisito que muda no meio, bugs que só aparecem sob carga) para achar onde o Haiku falha, e medir a cascata com falha real. As quatro tarefas da rodada 2 não bastaram.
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
# um comando, modelo real via OpenRouter, com teto de gasto (rodar no PC; pendente de execução):
export OPENROUTER_API_KEY=...   # chave nova, com limite de crédito no OpenRouter
node bench/run-all.mjs --budget-usd 3
# testar sem chave e sem custo: node bench/run-all.mjs --faux
node bench/collect-baselines.mjs && node bench/stats.mjs   # baselines Claude: coleta + média, desvio, IC95%, cascata
```

As execuções dos subagentes Claude (linhas de base) não são reproduzíveis por script, porque dependem da ferramenta Agent do Claude Code; `bench/collect-baselines.mjs` registra os identificadores usados nesta rodada.
