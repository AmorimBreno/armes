# Armes: documento de implementação

> **Histórico (26/12/2026).** O fluxo de bancadas, o Commander e o grafo de workflows saíram do app (etapa E7). O que este documento diz deles não vale mais; o chat atual está em [API.md](API.md) e [PLANO-VERSAO-SIMPLES.md](PLANO-VERSAO-SIMPLES.md).

Este documento explica como o Armes funciona, do geral ao detalhe. A leitura é em camadas: as seções 1 e 2 dão a visão geral, a 3 detalha as três camadas de engenharia, a 4 a 7 entram nos algoritmos (economia de tokens e contexto, roteamento de modelos, skills, MCP e melhoria de prompt), e a 8 mostra o que já está implementado e o que falta. Os números de desempenho estão no [relatório](RELATORIO-TCC.md); aqui o foco é o desenho e o porquê de cada escolha.

> Convenção de honestidade: afirmações sobre técnicas externas citam a fonte lida em 2026-12-03. Tudo que é número do Armes vem de `bench/resultados.json`, com a marca "real" (modelo de verdade) ou "simulado" (tokens estimados por um modelo roteirizado).

## 1. Visão geral

O Armes é um harness de agentes de programação com liberdade total de modelo. Três ideias o definem:

1. **Três camadas de engenharia** (modelo do Breno): o *harness* é o ambiente, o *grafo* é a topologia do trabalho e o *loop* é o ciclo de feedback dentro de cada tarefa. O harness é a camada externa; o grafo vive dentro dele e os loops vivem dentro do grafo; o estado volta para cima.
2. **Commander**: o agente orquestrador que escolhe o modelo de cada papel por nível de dificuldade (*tiers* `heavy`, `medium`, `light`), em vez de usar sempre o modelo mais caro.
3. **Economia como disciplina**: cada token é medido, e cada técnica de economia tem de provar o ganho por ablação (liga/desliga) antes de virar padrão.

![As três camadas](diagramas/camadas.svg)

O que cada camada resolve, e como falha:

| Camada | Pergunta que responde | Falhas típicas |
|---|---|---|
| Harness | Com que ambiente o modelo trabalha? | ferramentas ou permissões faltando, memória ruim, contexto perdido, estado inconsistente |
| Loop | Como o agente melhora e sabe que terminou? | repete o erro, deriva do objetivo, avaliação fraca |
| Grafo | Em que ordem e com que paralelismo o trabalho acontece? | ordem errada, junções quebradas, paralelização ruim |

## 2. Arquitetura de execução

```mermaid
flowchart LR
  U[Usuário / UI Electron] -->|HTTP + SSE| S[Servidor local TS]
  S --> CMD[Commander]
  CMD -->|classifica| R[Router de tiers]
  CMD --> G[Motor de grafo<br/>workflow.yaml]
  G --> A1[Agente: Planner<br/>heavy]
  G --> A2[Agente: Implementer<br/>light]
  A1 & A2 --> L[Loop do agente]
  L --> CTX[Gerente de contexto<br/>prefixo estável, poda, compactação]
  CTX --> P[Provedor: OpenRouter / Anthropic / OpenAI / Ollama]
  L --> T[Tools reais + MCP]
  L --> V[Verificador<br/>testes, juiz]
  G --> LOG[(Log SQLite + eventos)]
  G --> ST[Parada e orçamento]
```

Componentes e onde estão no código:

| Componente | Arquivo | Estado |
|---|---|---|
| Servidor, sessões, eventos, UI | `src/server`, `src/core/session.ts`, `ui/`, `electron/` | implementado (protótipo) |
| Workflow de 2 fases com aprovação humana | `workflows/plan-and-implement.yaml`, `src/core/session.ts` | implementado |
| Provedor único (OpenRouter via pi-ai) | `src/core/llm.ts` | implementado |
| Loop de agente com ferramentas reais | `src/agent/live.ts` | implementado, **sem medição com modelo real** (falta chave) |
| Simulador de sessão (camadas a a g) | `src/agent/session.ts` | implementado e medido (simulado) |
| Roteador por regras e cascata | `src/agent/router.ts` | implementado e medido |
| Classificador LLM de tiers | prompt no relatório | medido com Haiku (real) |
| Motor de grafo com paralelismo e junção | design aqui | **não implementado** |
| Perfis de provedor (Ollama, APIs diretas) | design aqui | **não implementado** |

### 2.1 Um turno do agente, passo a passo

```mermaid
sequenceDiagram
  participant L as Loop
  participant C as Gerente de contexto
  participant M as Modelo (tier)
  participant T as Ferramenta
  L->>C: monta o pedido
  Note over C: [ferramentas][sistema][skills índice]<br/>[histórico append-only]<br/>[bloco dinâmico no fim]
  C->>M: pedido (prefixo idêntico ao do turno anterior)
  M-->>L: texto + chamada de ferramenta + uso (tokens, cache)
  L->>T: executa (permissão, limite de tempo)
  T-->>L: resultado
  L->>C: trunca saída grande; fixa spec; poda/compacta se passar do gatilho
  L->>L: verifica regras de parada (turnos, US$, mesma falha)
```

## 3. As três camadas em detalhe

### 3.1 Harness Engineering (o ambiente)

O harness decide **o que o modelo enxerga e pode fazer**. Zonas de contexto, em ordem de estabilidade (da mais estável para a mais volátil), que é também a ordem do pedido enviado ao provedor:

1. **Definições de ferramentas** (JSON schema), fixas durante a sessão.
2. **Prompt de sistema**: papel, regras, estilo. Fixo.
3. **Índice de skills**: nome e descrição de cada skill (nível 1 da divulgação progressiva, seção 6).
4. **Histórico**: mensagens e resultados, *append-only* (só acrescenta; alterações são raras e em lote).
5. **Bloco dinâmico**: hora, estado do repositório, lista de tarefas. Vai no fim, nunca no início.

Dois princípios vêm direto da literatura de produção: o Manus chama a taxa de acerto do KV-cache de "a métrica mais importante" de um agente em produção, aconselha prefixo estável (nada de timestamp por segundo no prompt de sistema), contexto *append-only* e serialização determinística, e cita uma razão média de 100 tokens de entrada para 1 de saída ([Manus, 2025](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)). A Anthropic enquadra o contexto como recurso finito com "orçamento de atenção" e recomenda "o menor conjunto possível de tokens de alto sinal" ([Anthropic, 2025](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)).

Outros itens do harness:

- **Tools**: poucas, com pouca sobreposição. A Anthropic chama conjuntos inchados de ferramentas de falha comum: se um humano não sabe dizer qual ferramenta usar, o agente também não saberá. O conjunto central do Armes tem seis (`read_file`, `write_file`, `edit_file`, `list_dir`, `bash`, `grep`); o resto fica atrás de um índice (seção 4.5).
- **Permissões e sandbox**: cada ferramenta roda dentro de um espaço de trabalho isolado, com limite de tempo (`src/agent/tools.ts`: caminhos fora da pasta são recusados; `bash` tem timeout de 25 s).
- **Verificador**: testes visíveis, juiz LLM ou checagem determinística. O verificador é a única fonte de verdade sobre "terminou". No laboratório, `bench/verify.mjs` dá a nota objetiva.
- **Memória**: arquivos que o agente escreve e relê (lista de tarefas, notas), em vez de depender só da janela de contexto. O Manus chama o sistema de arquivos de "contexto definitivo", desde que a compressão seja restaurável (descarta o conteúdo de uma página, mantém a URL).

### 3.2 Loop Engineering (o ciclo de feedback)

Cada tarefa do grafo roda um loop **reunir → agir → verificar**. O loop precisa de:

- **Objetivo e critérios de sucesso** explícitos (o verificador decide, não o modelo).
- **Regras de parada**, em camadas, porque cada uma falha de um jeito diferente:

| Regra | Pega | Falha quando |
|---|---|---|
| Máximo de iterações | laço infinito | para execuções saudáveis longas (falso positivo) |
| Orçamento (tokens, US$, tempo) | custo descontrolado | idem; só serve de rede de segurança |
| Mesma falha repetida N vezes | agente preso | não pega deriva com falhas diferentes |
| Sem progresso (verificador não melhora) | deriva | exige métrica de progresso |
| Checagem de conclusão (verificador passa) | fim correto | verificador fraco |

Resultado medido (seção 5 do relatório): em uma sessão presa na mesma falha, o detector de repetição parou no turno 7 de 30 e **não parou nenhuma sessão saudável**; o limite fixo de 12 turnos também cortou sessões saudáveis. Daí a regra de projeto: o detector de repetição é a regra principal, e limites fixos são só rede de segurança.

- **Ao parar, escalar**: se o loop parou por falta de progresso no tier `light`, o Commander sobe para `medium` (cascata, seção 5.3) com o resumo do que foi tentado.

### 3.3 Graph Engineering (a topologia)

O grafo descreve a ordem do trabalho em um `workflow.yaml`, com cinco tipos de nó: **tarefa** (roda um loop com um tier), **decisão** (ramifica por condição ou por juiz), **paralelo** (ramos independentes), **aprovação** (pausa para o humano) e **junção** (espera os ramos e combina). O estado do grafo é um objeto serializável gravado em log (SQLite), o que permite retomar, repetir e auditar.

```mermaid
flowchart TD
  I([Início]) --> P[Planejar · heavy]
  P --> AP{Aprovar plano?}
  AP -- ajustes --> P
  AP -- sim --> PAR{{Paralelo}}
  PAR --> A[Implementar módulo A · light]
  PAR --> B[Implementar módulo B · light]
  A --> J[Junção: integrar]
  B --> J
  J --> V{Verificador passa?}
  V -- não, 1ª vez --> J2[Corrigir · medium]
  J2 --> V
  V -- sim --> F([Fim])
```

Falhas de grafo que o desenho evita: ordem errada (dependências explícitas entre nós), junção quebrada (a junção só dispara quando todos os ramos terminaram ou falharam, com política declarada) e paralelização ruim (só se paraleliza o que não toca os mesmos arquivos; o relatório de pesquisa do projeto e a Anthropic notam que multiagente custa muito mais tokens, então é usado onde o ganho é paralelismo real).

**Estado atual**: o motor de grafo do protótipo executa a sequência `planejar → aprovar → implementar` com possibilidade de revisão. Ramos paralelos, junção e decisão por condição são design deste documento, ainda não código.

## 4. Economia de tokens e de contexto: algoritmos

Princípio: **em um agente, quase todo o custo é entrada repetida**. Em sessões de dezenas de turnos o histórico é reenviado a cada turno. Por isso as técnicas se dividem em: (i) fazer a entrada repetida custar menos (cache), (ii) enviar menos (poda, truncamento, carregamento sob demanda, subagentes) e (iii) parar de gastar quando não há progresso.

Preços usados (tabela oficial da Anthropic, 2026-12-03): Opus 5.5 US$ 4/20 por milhão de tokens (entrada/saída), Sonnet 5.5 US$ 2/10, Haiku 5.5 US$ 0,10/0,50; leitura de cache custa 0,05x a entrada (Opus e Sonnet 5.5) ou 0,1x (Haiku 5.5), e a escrita de 5 minutos custa 1,25x ([fonte](https://platform.claude.com/docs/en/about-claude/pricing.md)).

### 4.1 (a) Montagem estável do prompt e contabilidade de cache

**Algoritmo.** O pedido é montado como `[ferramentas][sistema][skills][histórico][bloco dinâmico]`. O provedor reutiliza o maior prefixo idêntico ao pedido anterior. O Armes mantém a lista de segmentos do pedido anterior, calcula o prefixo comum e contabiliza `cacheRead` (prefixo comum), `cacheWrite` (novo conteúdo estável) e `input` (cauda efêmera). Regras: nada que mude por turno antes do fim; serialização determinística; histórico só cresce.

**Característica.** É a técnica de maior retorno e menor risco. O contra-exemplo importa: ligar o cache mas deixar um relógio no prompt de sistema quebra o prefixo todo turno e **cobra escrita de cache (1,25x) sobre quase tudo**, o que é pior que ficar sem cache em alguns casos.

### 4.2 (b) Truncamento e poda de resultados de ferramentas

- **Truncamento inteligente**: saída de comando acima de N caracteres vira *cabeça 45% + marcador com a contagem omitida + cauda 45%*. A cauda importa porque erros e o código de saída ficam no fim. Leituras de arquivo não são truncadas (o agente pediu o arquivo).
- **Poda (observation masking)**: resultados de ferramentas mais velhos que K turnos viram um marcador `[resultado omitido: ~N tokens; reexecute se precisar]`. A Anthropic chama isso de "limpeza de resultado de ferramenta", uma das formas mais seguras de compactação. O estudo da JetBrains/TUM ([Lindenbauer et al., 2025](https://arxiv.org/abs/2508.21433)) mostrou, no SWE-agent sobre SWE-bench Verified, que mascarar observações corta o custo por instância em cerca de metade e iguala o resumo por LLM em taxa de resolução (Qwen3-Coder 480B: −52,7% de custo e +2,6 pontos de resolução). O mesmo trabalho achou queda significativa de resolução em uma configuração (Gemini 2.5 Flash com raciocínio), então o efeito depende do modelo.
- **Fixar a especificação** (*pin*): resultados que são a fonte da verdade (TASK.md, README, SPEC) nunca são podados nem truncados. Sem isso, o agente esquece requisitos e precisa reler.
- **Poda em lote versus por turno**: podar um resultado antigo muda o prefixo e invalida o cache dali em diante. Poda por turno reescreve o cache todo turno. Poda em lote (só quando o histórico passa de um limiar, tudo de uma vez) reduz essas quebras. Ver resultados: a poda custa dinheiro em sessões curtas e só compensa perto do limite da janela.

### 4.3 (c) Compactação de contexto com gatilho por orçamento

**Algoritmo.** Quando os tokens do histórico passam de um gatilho, as mensagens antigas (exceto a tarefa inicial e as `keepRecent` mais recentes) viram um resumo: uma linha por chamada de ferramenta e a primeira linha útil de cada resultado, mais os resultados fixados. O resumo real seria escrito por um modelo leve; o custo dessa chamada entra na conta (entrada = trecho descartado; saída = resumo). **Histerese**: intervalo mínimo entre compactações, para não recompactar todo turno quando o contexto fica logo acima do gatilho.

**Característica.** Resolve o limite de janela, não o custo: cada compactação quebra o cache e custa uma chamada. A Anthropic descreve o Claude Code mantendo decisões de arquitetura, bugs abertos e detalhes de implementação e descartando saídas redundantes, e aconselha maximizar a revocação primeiro e depois a precisão. LLMLingua comprime prompts até 20x com perda mínima segundo o projeto da Microsoft, e o LLMLingua-2 é 3x a 6x mais rápido, mas é compressão de prompt de entrada de uma vez, não de trajetória de agente. O AgentDiet reporta redução de 39,9% a 59,7% nos tokens de entrada e de 21,1% a 35,9% no custo final mantendo o desempenho ([arXiv 2509.23586](https://arxiv.org/html/2509.23586v1)); o SWE-Pruner reporta 23% a 54% menos tokens com qualidade preservada ([arXiv 2601.16746](https://arxiv.org/pdf/2601.16746)). Esses dois são os candidatos a uma versão aprendida desta camada.

### 4.4 (d) Carregamento sob demanda de ferramentas e skills

**Algoritmo.** Só as ferramentas centrais e o índice (nome + descrição de uma linha) de skills e ferramentas extras entram no prefixo. Quando o plano exige uma skill, uma chamada `load_skill` traz o corpo como resultado de ferramenta. Isso segue a divulgação progressiva das Agent Skills: nível 1 (nome e descrição no prompt), nível 2 (corpo do SKILL.md quando relevante), nível 3 (arquivos ligados só quando necessários) ([Anthropic, skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills)).

**Característica.** Reduz o prefixo (e portanto cada leitura de cache) a custo de um turno extra quando a skill é usada. Cuidado do Manus: adicionar ou remover ferramentas no meio da sessão invalida o cache; por isso o índice é fixo e o corpo entra como mensagem nova (append-only), nunca alterando o prefixo.

### 4.5 (f) Subagentes de contexto isolado

**Algoritmo.** Fases de exploração (listar, ler muitos arquivos, buscar) rodam em um subagente com contexto próprio e pequeno. Ao fim ele devolve um resumo; o agente principal só vê o resumo. No protótipo, o resumo é extrativo (assinaturas e contagem de linhas por arquivo). A Anthropic descreve subagentes que usam "dezenas de milhares de tokens ou mais" e devolvem resumos de 1.000 a 2.000 tokens.

**Característica.** Ganha quando a exploração é grande e a tarefa de edição é pequena; perde quando o resumo não contém o detalhe necessário e o pai precisa reler (medido: uma releitura em todos os casos do cenário de código). Subagente em modelo leve soma o ganho de preço; no mesmo modelo, o ganho de isolamento foi anulado pelo custo do próprio subagente.

### 4.5.1 Outras técnicas pesquisadas (não implementadas)

| Técnica | Ideia | Característica |
|---|---|---|
| Mapa do repositório (Aider) | esqueleto de símbolos por tree-sitter + ranqueamento | ótimo para localizar; custo fixo de indexação |
| Compressão de prompt (LLMLingua) | remove tokens de baixa informação | até 20x em prompts longos; pode perder detalhes exatos de código |
| Poda aprendida de trajetória (AgentDiet, SWE-Pruner) | modelo pequeno decide o que cortar | 21% a 36% de custo (AgentDiet); exige treino ou um segundo modelo |
| Anotação estruturada (todo.md, NOTES.md) | o agente reescreve o plano no fim do contexto | combate o "perdido no meio"; custo baixo |
| Manter erros no contexto (Manus) | não esconder stack traces | evita repetir o erro; aumenta contexto |
| Cache semântico de respostas (FrugalGPT) | reusa respostas de consultas parecidas | só serve para tarefas repetitivas; risco de resposta velha |
| Lotes (Batch API, −50%) | processamento assíncrono | só para trabalho não interativo (ex.: rodada noturna) |

## 5. Categorização de tarefas e roteamento de modelos

### 5.1 Níveis (tiers)

| Tier | Para que | Exemplos de pedido |
|---|---|---|
| `light` | edição mecânica, formatação, boilerplate | renomear variável, gerar `.gitignore`, trocar aspas |
| `medium` | funcionalidade ou correção bem delimitada | endpoint com validação, testes de integração, refatoração local |
| `heavy` | arquitetura, diagnóstico difícil, trade-offs, segurança, concorrência | desenho multi-tenant, vazamento de memória intermitente, plano de migração |

Os níveis são configuráveis (`armes.config.yaml`); a escada pode ter mais degraus.

### 5.2 Classificação

Duas fases, de acordo com o custo:

1. **Regras (custo zero)**: pontuação por sinais lexicais de dificuldade (arquitetura, diagnóstico, concorrência, segurança), de mecanicidade (renomear, formatar) e de tamanho do pedido (`src/agent/router.ts`).
2. **LLM pequeno**: um modelo barato lê o pedido e devolve o tier. Útil quando as regras falham em vocabulário fora do esperado.

Literatura: o RouteLLM treina roteadores sobre dados de preferência humana para decidir entre um modelo forte e um fraco e reporta redução de custo de mais de 2x sem perder qualidade em benchmarks públicos ([arXiv 2406.18665](https://arxiv.org/html/2406.18665v4)); o FrugalGPT combina adaptação de prompt, aproximação (cache e ajuste fino) e **cascata de LLMs** com um verificador, e reporta igualar o melhor modelo com até 98% menos custo em três benchmarks ([arXiv 2305.05176](https://arxiv.org/pdf/2305.05176)).

### 5.3 Cascata com verificação

```mermaid
flowchart LR
  T[Tarefa] --> C{Classificador}
  C -->|light| L[Tenta light]
  C -->|medium| M[Tenta medium]
  C -->|heavy| H[Tenta heavy]
  L --> V1{Verificador}
  V1 -- passa --> OK([Entrega])
  V1 -- falha --> M
  M --> V2{Verificador}
  V2 -- passa --> OK
  V2 -- falha --> H
  H --> OK
```

A cascata paga o custo das tentativas fracassadas, então só compensa se o verificador for confiável e se o tier barato acertar com frequência. O ponto fraco: o verificador **visível** (testes que o agente também roda) é mais fraco que o oculto. O relatório mede isso.

## 6. Skills, MCP e melhoria de prompt

- **Skills** (Agent Skills): pastas com `SKILL.md` (frontmatter `name` e `description`) e arquivos de apoio; só nome e descrição ficam no prefixo. Uma skill boa tem descrição que diz *quando* usar. O Armes mantém um catálogo local e carrega o corpo sob demanda (4.4).
- **MCP**: servidores de ferramentas e dados externos. Cada servidor inflama o prefixo com definições; a solução é a mesma da divulgação progressiva: um índice curto e busca de ferramenta sob demanda (a busca de ferramentas da Anthropic faz carregamento adiado das definições). Regra de projeto: nenhuma definição MCP entra no prefixo sem aparecer no índice; MCPs de bancada (design, hardware) só ligam na bancada correspondente.
- **Melhoria de prompt**: (i) começar mínimo e testado no melhor modelo, acrescentar exemplos conforme falhas observadas (recomendação da Anthropic); (ii) manter o prompt na "altitude certa", sem excesso de regras frágeis nem vago demais; (iii) variar levemente exemplos e formatos para evitar que o agente imite um padrão repetido (Manus); (iv) recitar o plano (todo) no fim do contexto; (v) para otimização automática, métodos como DSPy e TextGrad são o próximo passo, a testar com o verificador do `bench/` como função de avaliação. **Não medido ainda**: o efeito de reescrever prompts (nenhum experimento com modelo real de prompt A/B foi feito nesta rodada).

## 7. Bancadas de trabalho

Harnesses menores, cada um com skills, tools, MCPs e interface próprios: **web/front-end** (design system, fluxo guiado, mockups, desenvolvimento por tiers), **apps mobile** (design, fluxo, dispositivo por cabo, Android Studio em servidor) e **hardware** (biblioteca de componentes 2D/3D e diagrama de conexões). A bancada é só uma configuração do harness (conjunto de skills, MCPs, workflow e verificador), então tudo nas seções 3 a 6 vale para todas.

## 8. O que está implementado

| Camada ou técnica | Código | Medição |
|---|---|---|
| (a) prefixo estável + contabilidade de cache | `src/agent/session.ts`, `src/agent/live.ts` | simulada |
| (b) truncamento, poda por turno/lote, fixar spec | idem | simulada |
| (c) compactação com histerese | `src/agent/session.ts` | simulada (só dispara em sessões longas) |
| (d) skills e ferramentas sob demanda | `src/agent/session.ts` | simulada |
| (e) roteador por regras e cascata | `src/agent/router.ts` | regras e LLM real (Haiku) medidos em rótulos; cascata calculada sobre baselines reais |
| (f) subagente de exploração | `src/agent/session.ts` | simulada |
| (g) regras de parada | `src/agent/session.ts`, `src/agent/live.ts` | simulada (cenário preso) |
| Runner com modelo real | `bench/run-live.ts` | **pendente** (precisa de chave) |

Veja também `bench/README.md` (como reproduzir) e `bench/RESULTADOS.md` (diário dos resultados).
