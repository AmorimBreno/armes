# Orientação publicada pela Anthropic sobre arquitetura agêntica (base para os níveis do Armes)

Data da coleta: 2026-12-24. Só leitura. Nenhuma chamada paga a modelo foi feita como experimento ou benchmark.

## 0. Como ler

- **[M]** medição publicada pela Anthropic (todas são do próprio fornecedor, sem replicação independente lida aqui).
- **[R]** recomendação ou opinião da Anthropic.
- **[I]** inferência minha. Não é orientação da Anthropic.
- Chaves como [BEA] apontam para as URLs na seção 12.
- Confiabilidade da leitura: páginas de docs vieram em markdown bruto. Posts de `anthropic.com`, `claude.com` e `model-config`/`sub-agents` vieram resumidos pelo modelo intermediário da ferramenta de busca; reconferir o número na URL antes de citar fora do projeto.
- Sobre instruções dentro de páginas: várias páginas de `code.claude.com` trazem um cabeçalho dirigido a agentes pedindo para usar uma API de busca do site. Não segui.

## 1. O que decide o desenho

1. [R] Começar pelo mais simples e só adicionar agentes quando houver ganho demonstrado [BEA][MAS].
2. [R] Antes de um segundo modelo, varrer o effort do modelo atual; depois precificar o modelo mais forte em effort baixo [COST].
3. [M] Delegar a subagentes mais baratos só saiu na frente em dois casos: trabalho maior que uma janela de contexto, e trabalho rotineiro com cauda longa de custo (este em modelos anteriores). Em cadeia dependente ou tarefa que cabe no contexto, o orquestrador sozinho em effort menor ganhou em todos os casos medidos [COST].
4. [R] Código é menos paralelizável que pesquisa; agentes ainda coordenam mal em tempo real [MARS].
5. [R] Dividir por contexto, não por tipo de trabalho: quem implementa a feature também escreve os testes [MAS].
6. [R] Revisor em contexto limpo ajuda porque não viu o raciocínio; repassar a mesma tarefa a um subagente não melhora a resposta [BP].
7. [R] Avaliador separado vale o custo quando a tarefa está além do que o modelo faz bem sozinho [HD].
8. [R] Tetos determinísticos (profundidade, concorrência, gasto) além da instrução no prompt [SDK][OP5].
9. [R] `ultracode` no Claude Code não é um nível de effort: é um modo de orquestração ligado sobre qualquer effort [WF][MC].

## 2. Padrões base ([BEA], 2024-12-19)

| Padrão | Quando usar [R] | Uso possível no seletor [I] |
|---|---|---|
| Encadeamento | subtarefas fixas, com checagem programática entre elas | plano, implementação, checagem |
| Roteamento | categorias distintas e classificação confiável; fácil para modelo pequeno, difícil para maior | Chefe escolhe especialista ou nível |
| Paralelização: seções | partes independentes, ou cada aspecto pede atenção própria | exploradores; revisores por lente |
| Paralelização: votação | mesma tarefa várias vezes para ganhar confiança | verificação de achados no topo |
| Orquestrador-trabalhadores | subtarefas imprevisíveis (ex.: vários arquivos) | níveis altos |
| Avaliador-otimizador | critério claro e a crítica melhora o resultado | revisor, verificador de design |
| Agente autônomo | passos imprevisíveis; exige "verdade do ambiente" e condição de parada | todos os níveis |

[R] Ferramentas merecem tanto esforço de engenharia quanto o prompt; no agente SWE-bench deles, ajustar ferramentas tomou mais tempo que o prompt [BEA].

## 3. Multiagente: quando ajuda e quando atrapalha

### 3.1 Sistema de pesquisa ([MARS], 2025-06-13)

- [M] Líder Opus 4 com subagentes Sonnet 4 superou Opus 4 sozinho em 90,2% num eval interno de pesquisa.
- [M] Agente usa cerca de 4x os tokens de um chat; multiagente cerca de 15x.
- [M] No BrowseComp, três fatores explicam 95% da variância; só o uso de tokens, 80%.
- [M] 3 a 5 subagentes em paralelo, cada um com 3+ ferramentas em paralelo, reduziram o tempo em até 90%.
- [R] Escala por complexidade: fato simples = 1 agente e 3-10 chamadas; comparação = 2-4 subagentes com 10-15 chamadas; pesquisa complexa = 10+.
- [R] Ajuda: busca em largura, mais de uma janela de contexto, muitas ferramentas, tarefa de alto valor. Atrapalha: contexto que todos precisam compartilhar, muitas dependências, maioria das tarefas de código.
- [R] Lições de prompt: cada delegação leva objetivo, formato de saída, ferramentas/fontes e limites; regras explícitas de esforço (no início havia 50 subagentes para pergunta simples); subagente grava artefato em arquivo e devolve referência.
- [M] Um agente que reescreveu descrições de ferramentas reduziu o tempo de tarefa em 40%.

### 3.2 Guia de janeiro de 2026 ([MAS], 2026-01-23)

- [M/R] Multiagente costuma gastar 3 a 10x mais tokens para a mesma tarefa.
- [R] Só três motivos: proteger contexto (subtarefa gera mais de 1.000 tokens, quase tudo irrelevante), paralelizar (ganha abrangência, não necessariamente tempo), especializar (20+ ferramentas ou domínios que se atrapalham).
- [R] Divisão por tipo de trabalho (um escreve, outro testa, outro revisa) costuma ser contraproducente. Fronteiras boas: pesquisas independentes, componentes com interface limpa, verificação de caixa-preta.
- [R] Subagente verificador: recebe artefato, critérios e ferramentas, não o histórico. Risco: declarar vitória cedo; mitigar com critérios concretos, testes negativos e exigir a suíte completa.

### 3.3 Padrões de coordenação ([COORD], 2026-04-10)

- [R] Cinco padrões: gerador-verificador, orquestrador-subagente, times, barramento de mensagens, estado compartilhado. Começar por orquestrador-subagente.
- [R] Gerador-verificador sem critério concreto carimba tudo; precisa de máximo de iterações e saída para humano. Sem números de desempenho no artigo.

### 3.4 Pesquisa do Red Team ([RED], 2026-08-13)

- [M] Enxames de código (10 a 80 agentes, 12 h): taxa de merge caiu com mais agentes, forte em Sonnet 4.6 e Opus 4.6. Modelos melhores mantiveram merges em parte evitando código compartilhado.
- [M] Erros correlacionados: 18 de 30 agentes criaram o mesmo nome de branch.
- [M] Busca de vulnerabilidades com 45 agentes: enxame com coordenação 266 achados (27M tokens) contra 21 de agentes independentes (6,5M); restrito aos diretórios centrais, ficaram parecidos por token.

## 4. Contexto e harness de longa duração

### 4.1 Engenharia de contexto ([CTX], 2025-09-29)

- [R] O recall cai conforme o contexto cresce; tratar contexto como orçamento finito.
- [R] Técnicas: compactação (conversa longa), notas persistentes (desenvolvimento com marcos), subagentes (pesquisa e análise paralela).
- [R] Subagente pode gastar dezenas de milhares de tokens e deve devolver resumo de 1.000 a 2.000 tokens.
- [R] Poucas ferramentas sem sobreposição; recuperação "na hora" (caminhos e buscas) em vez de carregar tudo.

### 4.2 Harness de várias sessões ([EH], 2025-11-26)

- [R] Agente inicializador (script de start, arquivo de progresso, commit inicial, lista de features em JSON, todas "não passa") e agente de código que faz uma feature por sessão, testa de ponta a ponta no navegador e commita.
- [M] No exemplo, mais de 200 features. Testes unitários e curl não bastaram; automação de navegador melhorou muito.
- [R] O artigo deixa em aberto se multiagente supera um agente geral.

### 4.3 Planejador, gerador, avaliador ([HD], 2026-03-24)

- [R] Autoavaliação é leniente; é mais fácil calibrar um avaliador cético separado. De fábrica o Claude foi um QA fraco; o prompt do avaliador precisou de várias rodadas lendo logs.
- [R] Planejador transforma 1-4 frases em especificação sem ditar detalhe técnico. Antes de codar, gerador e avaliador combinam o que é "pronto". Cada critério tem limite mínimo.
- [M] Custos:

| Configuração | Tempo | Custo |
|---|---|---|
| Solo (Opus 4.5) | 20 min | US$ 9 |
| Harness completo (Opus 4.5) | 6 h | US$ 200 (cerca de 22x) |
| Harness simplificado (Opus 4.6), total | 3 h 50 | US$ 124,70 |
| - planejador | 4,7 min | US$ 0,46 |
| - construção (3 rodadas) | cerca de 3 h 20 | US$ 113,85 |
| - QA (3 rodadas) | cerca de 25 min | US$ 10,39 |

- [R] Com Opus 4.6 removeram sprints, mantiveram o planejador (sem ele o gerador subdimensiona) e passaram o avaliador para o fim. Rever o harness a cada modelo novo e tirar o que não é mais necessário.

### 4.4 16 Claudes em paralelo ([CC], 2026-02-05)

- [M] Opus 4.6, cerca de 2.000 sessões em 2 semanas, 2 bi tokens de entrada e 140 M de saída, pouco menos de US$ 20.000, compilador de cerca de 100 mil linhas.
- [M] Sem orquestrador: trava por arquivo em `current_tasks/` e sincronização por git; conflitos frequentes.
- [M] O paralelismo parou de ajudar quando a tarefa virou um bloco único (compilar o kernel): todos corrigiam o mesmo bug e se sobrescreviam. Saída: usar o GCC como oráculo para fatiar o problema.
- [R] O verificador precisa ser quase perfeito; saída de teste curta e filtrável.

### 4.5 Estado entre janelas ([PBP])

- [R] Estado estruturado em JSON, notas livres em texto, git como checkpoint, testes escritos antes, começar janela nova lendo os arquivos pode ser melhor que compactar.

## 5. Revisão de código multiagente

- [M] Code Review gerenciado ([CRB], 2026-03-09): achadores em paralelo, verificação para filtrar falso positivo, ranking por gravidade. Cerca de 20 min e US$ 15-25 por revisão. PRs com comentário substantivo foram de 16% para 54%. PR com mais de 1.000 linhas: 84% com achado, média 7,5. PR com menos de 50 linhas: 31%, média 0,5. Menos de 1% dos achados marcados como errados.
- [R] A profundidade escala com o tamanho do PR [CRB]. O serviço tem três níveis: Quick, Standard (padrão) e Deep; ele lê o diff, não compila nem executa [CRD].
- [R] `/code-review` local: `low` reporta só o mais confiável; `medium` a `max` ampliam cobertura; `ultra` vai para a nuvem [CRL].
- [M/R] Ultrareview: frota de revisores em que cada achado é reproduzido e verificado de forma independente; 5 a 15 min; US$ 5-25; limite de 500 arquivos / 8.000 linhas [UR].
- [R] Ressalvas: revisor instruído a achar problema sempre acha algum; corrigir tudo leva a excesso de engenharia. Limitar a correção e requisitos [BP]. No Opus 5, instruções de "verifique" e "use um subagente para verificar" causam verificação em excesso; remover. E pedir "só o grave" reduz o que ele reporta: pedir tudo e filtrar depois [OP5].

## 6. Modelos, effort e custo

### 6.1 Preços por milhão de tokens ([PRICE])

| Modelo | Entrada | Saída | Leitura de cache | Escrita 5 min |
|---|---|---|---|---|
| Opus 5.6 | US$ 4 | US$ 20 | US$ 0,20 | US$ 5 |
| Sonnet 5.6 | US$ 2 | US$ 10 | US$ 0,10 | US$ 2,50 |
| Haiku 5.5, prompt até 100k | US$ 0,10 | US$ 0,50 | US$ 0,01 | US$ 0,125 |
| Haiku 5.5, prompt acima de 100k | US$ 0,50 | US$ 2,50 | US$ 0,05 | US$ 0,625 |

Batch: 50% de desconto.

### 6.2 Um modelo, variando effort [M] [COST], subconjunto do SWE-bench Pro, Opus 5.5

| Effort | Resolvidas | Custo/tarefa | Relativo ao medium [I] |
|---|---|---|---|
| low | 87,4% | US$ 0,11 | 0,5x |
| medium (padrão) | 92,8% | US$ 0,21 | 1x |
| high | 95,3% | US$ 0,29 | 1,4x |
| xhigh (uma só rodada) | 96,7% | US$ 0,74 | 3,5x |

- [M] Sonnet 5.5 em medium: cerca de 7 pontos abaixo de high por cerca de 59% do custo; no benchmark interno de código, 62,7% contra 77,8% [COST].
- [M] Opus 5.5 em low na busca de defeitos: 34 pontos abaixo de medium, a cerca de 1/5 do custo. O peso do effort depende muito da tarefa [COST].

### 6.3 Orquestrador + subagentes [M] [COST], busca de defeitos (maior que uma janela; 10 rodadas)

| Configuração | F1 médio | US$/rodada |
|---|---|---|
| Haiku 5.5 sozinho | 0,577 | 25 |
| Sonnet 5.5 sozinho | 0,760 | 103 |
| Opus 5.5 sozinho, medium | 0,827 | 200 |
| Opus 5.5 sozinho, high | 0,850 | 236 |
| Opus 5.5 + subagentes Sonnet 5.5 | 0,831 | 139 |
| Opus 5.5 + subagentes Haiku 5.5 | 0,677 | 47 |

### 6.4 Subagentes Haiku em código [M] [COST], 134 tarefas, Managed Agents, outubro de 2026

| Configuração | Aprovadas | US$/tentativa | US$/aprovada |
|---|---|---|---|
| Opus 5.5 medium sozinho | 72,1% | 4,78 | 6,63 |
| + subagente Haiku 5.5, sem prompt extra | 68,8% | 3,35 | 4,86 |
| + subagente Haiku 5.5, prompt de 113 palavras | 67,9% | 3,27 | 4,81 |
| Opus 5.5 low sozinho | 63,0% | 1,84 | 2,92 |

A economia veio com perda de aprovação, em cima da reta entre `low` e `medium`: misturar effort daria o mesmo, sem subagente. Parte da perda vem de tentativas anuladas por regras de segurança do próprio eval.

### 6.5 Outros números

- [M] BrowseComp, 10 problemas rotineiros: orquestrador Fable 5 com um Sonnet 5 custou US$ 6,45 contra US$ 11,99; no conjunto difícil, o modelo sozinho empatou por 22-30% menos [COST].
- [M] Orientador (advisor): Sonnet com orientador Opus, +2,7 pontos no SWE-bench Multilingual e 11,9% mais barato; Haiku com orientador Opus, 85% mais barato que Sonnet, mas 29% abaixo em nota (modelos de abril de 2026) [ADV]. Em medições posteriores o ganho ficou perto do ruído [COST]. No Claude Code o advisor está descontinuado e desliga em 2027-01-05; a recomendação é um único modelo forte [ADVCC].
- [M] Opus 5.6 / Sonnet 5.6 ([L56], 2026-12-21): no FrontierCode, Opus 5.6 medium 56% (Opus 5.5 medium 31%); Sonnet 5.6 medium 47% a US$ 0,59 por execução, low 42% a US$ 0,48. Não publica número de multiagente.
- [R] Haiku 5.5 ([LH], 2026-10-07): bom como subagente para tarefa estreita e de alto volume; para código agêntico complexo, Sonnet e Opus são melhores.
- [M] Média no Claude Code empresarial: US$ 13 por desenvolvedor por dia ativo; 90% abaixo de US$ 30 [CCOST].

## 7. Claude Code como referência para o seletor

### 7.1 Effort ([EFF], [MC])

| Nível | Uso indicado [R] |
|---|---|
| low | trocas rápidas, mudança pequena, subagentes |
| medium | trabalho do dia a dia com escopo claro; padrão em Opus 5.5/5.6, Sonnet 5.6, Haiku 5.5 |
| high | verificação importa, bug em base existente |
| xhigh | tarefa longa (mais de 30 min), orçamento em milhões de tokens |
| max | problema difícil; pode ter retorno decrescente e pensar demais; testar antes |

- [R] Opus 5.6 e Sonnet 5.6: começar em medium; o mesmo nome de nível não significa a mesma quantidade entre modelos. No Sonnet 5.6, `max` pode gastar muito sem ganho [EFF][SN56].
- [R] Mudar o effort no topo da requisição invalida o cache; há mudança por mensagem (beta) que preserva [EFF].
- [R] Effort por subagente precisa ser explícito quando o modelo é outro [MC].

### 7.2 Ultracode e workflows ([WF])

- `/effort ultracode` liga a orquestração automática no effort atual; `--effort ultracode` também põe xhigh. Vale para toda tarefa substancial, gasta mais e demora mais.
- Com ultracode ligado, o aviso de workflow grande e o limite de subagentes simultâneos não são aplicados.
- Limites: 16 agentes simultâneos (configurável 1-256), 1.000 chamadas por execução, 4.096 itens por fan-out.
- Orientação de tamanho: small (menos de 5), medium (menos de 10, padrão), large (menos de 50). Aviso acima de 25 agentes ou 1,5 M tokens projetados.
- O plano vive em script; resultados intermediários não enchem o contexto; dá para retomar. Sem entrada do usuário no meio.
- [R] Testar numa fatia pequena antes. Agentes com o mesmo prefixo reaproveitam cache; o runtime segura os demais até 5 s. Cache de subagente dura 5 min por padrão.
- [M] Exemplo do lançamento (2026-05-28): porte do Bun, cerca de 750 mil linhas, 99,8% da suíte passando, 11 dias [DW].

### 7.3 Subagentes, times e tetos

- [SUB] Até 3 níveis de aninhamento; 64 simultâneos (32 com pouca memória). Explore usa o modelo do pai (limitado a Opus quando o pai é Fable); é possível sobrescrever com Haiku.
- [SDK] Exemplo de teto: profundidade 1, 5 simultâneos, US$ 5 por consulta.
- [MAP][WFR] Managed Agents: um nível só, até 20 agentes na lista; workflow com 64 threads simultâneas, 1.000 agentes, 24 h.
- [TEAMS] Times (experimental): começar com 3-5, 5-6 tarefas por membro; evitar mesmo arquivo. [CCOST] cerca de 7x os tokens de uma sessão quando os membros rodam em modo plano.

## 8. Prompt por modelo (afeta os níveis)

- Geral [PBP]: delegar quando há paralelo, contexto isolado ou frentes sem estado compartilhado; fazer direto em tarefa simples, sequencial, um arquivo só.
- Opus 5 [OP5]: delega mais que os anteriores; dar regra ou teto; já se autoverifica.
- Opus 5.5 [OP55]: em execução sem humano, fim de turno só com texto não prova que acabou; manter checklist e no máximo 2-3 continuações. Sinal de tempo decorrido faz times terminarem antes.
- Opus 5.6 [OP56]: pode ser cauteloso demais e demorar em comandos lentos; há textos sugeridos.
- Sonnet 5.6 [SN56]: em low verifica menos; pode pesquisar demais; usar compactação em tarefa longa.
- Haiku 5.5 [HK55]: em low/medium às vezes declara código pronto sem checar; exigir checagem real. Em prompt longo e low, para cedo (medium reduz cerca de metade e mais que dobra a saída).

## 9. [I] Inferências para os níveis do Armes

Tudo nesta seção é proposta minha a partir das fontes; nenhum número de custo aqui foi medido no Armes.

| Nível | Estratégia | Agentes | Modelo / effort | Paralelo | Verificação | Tetos | Custo relativo |
|---|---|---|---|---|---|---|---|
| low | agente único | Chefe | Sonnet 5.6 low (comparar com Opus 5.6 low) | só chamadas de ferramenta | typecheck/teste existente | 0 subagentes | 0,5x ou menos |
| medium | único + explorador sob demanda | Chefe, explorador | Chefe Opus 5.6 medium; explorador Haiku 5.5 (só localizar/resumir) ou Sonnet 5.6 low | até 3 exploradores | checagem que exercita a mudança | 3 subagentes, profundidade 1 | 1x (base) |
| high | único implementa + revisor limpo | + revisor; verificador de design se houver UI | Chefe Opus 5.6 high; revisor Sonnet 5.6 high ou Opus 5.6 medium | exploração em paralelo; escrita serial | 1 revisão + 1 rodada de correção, só correção e requisitos | 6 subagentes | 1,5-2,5x |
| extra (xhigh) | planejar, implementar, avaliar | + produto; hardware/firmware se o domínio pedir; implementadores só em módulos independentes | Chefe Opus 5.6 xhigh; implementador Sonnet 5.6 high; revisor Opus 5.6 medium/high | até 5 | critério de "pronto" definido antes; até 2 rodadas | 10 agentes; teto em US$ | 3-10x |
| max | planejador/gerador/avaliador completo | todos os especialistas | Chefe Opus 5.6 max (provar ganho sobre xhigh); especialistas high | até 8 | revisores por lente + etapa que tenta refutar achados; teste de ponta a ponta | 25 agentes; aviso em 1,5 M tokens | 10x ou mais |
| ultracode | script com fan-out por item; idealmente um botão separado do effort | especialistas + trabalhadores genéricos | Chefe no effort escolhido (xhigh padrão); trabalhadores Sonnet 5.6; Haiku só triagem/extração | 16 no máximo (menos no desktop) | verificação independente por item; repetir até testes passarem ou 2 rodadas sem avanço | 50 agentes padrão, teto rígido; confirmação antes; teto em US$ | imprevisível: rodar piloto |

Regras transversais propostas [I]:

- Tetos em código, não só no prompt.
- O nível define o **máximo** permitido; o Chefe usa menos quando a tarefa é pequena (roteamento por tamanho e acoplamento).
- Escritor único por arquivo; implementadores paralelos só com interfaces definidas e isolamento (worktree).
- Contrato de delegação: objetivo, saída, ferramentas, limites; retorno de até cerca de 2 mil tokens, artefatos em arquivo.
- Revisão disparada pelo harness conforme nível e tamanho do diff, sem frase genérica de "verifique" no prompt do Chefe.
- Manter Haiku abaixo de 100 mil tokens de prompt (o preço quintuplica acima).
- Não construir níveis em cima de advisor.

## 10. Como medir antes de fixar os níveis

- [R] Começar com 20 a 50 tarefas tiradas de falhas reais; várias tentativas por tarefa; corrigir por teste determinístico e rubrica para qualidade [EVAL].
- [M] Configuração de infraestrutura muda nota em até 6 pontos; desconfiar de diferença menor que 3 pontos sem ambiente igual [NOISE].
- [I] Métrica principal: custo por tarefa aprovada e tempo, por nível, em tarefas separadas por tamanho.

## 11. O que não encontrei

- Número de multiagente, subagente ou revisor com Opus 5.6 ou Sonnet 5.6.
- Medição da Anthropic de especialistas por papel (produto, hardware, firmware, designer) contra agente único.
- Tabela "nível de effort para quais agentes" publicada: o Claude Code escala effort e, à parte, liga workflows.
- Comparação de custo entre low/medium/high/xhigh/max para Opus 5.6.
- Número de agentes internos por nível do `/code-review`.
- Post de engenharia posterior a março de 2026 sobre multiagente de código: o índice lista posts de abril a novembro de 2026 sobre outros temas (Managed Agents, auto mode, memória, controle de versão etc.); o de Managed Agents não foi aberto [ENG].
- O guia de custo tem cerca de 200 mil caracteres; li trechos por partes, não a página inteira.

## 12. Fontes

- [BEA] https://www.anthropic.com/engineering/building-effective-agents
- [MARS] https://www.anthropic.com/engineering/multi-agent-research-system
- [CTX] https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- [EH] https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents
- [HD] https://www.anthropic.com/engineering/harness-design-long-running-apps
- [CC] https://www.anthropic.com/engineering/building-c-compiler
- [EVAL] https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents
- [NOISE] https://www.anthropic.com/engineering/infrastructure-noise
- [ENG] https://www.anthropic.com/engineering
- [RED] https://www.anthropic.com/research/multiagent-systems
- [MAS] https://claude.com/blog/building-multi-agent-systems-when-and-how-to-use-them
- [COORD] https://claude.com/blog/multi-agent-coordination-patterns
- [CRB] https://claude.com/blog/code-review
- [ADV] https://claude.com/blog/the-advisor-strategy
- [DW] https://claude.com/resources/articles/introducing-dynamic-workflows-in-claude-code
- [L56] https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6
- [LH] https://www.anthropic.com/claude-haiku-5-5
- [COST] https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence
- [PRICE] https://platform.claude.com/docs/en/about-claude/pricing
- [EFF] https://platform.claude.com/docs/en/build-with-claude/effort
- [PBP] https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices
- [OP5] https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5
- [OP55] https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5
- [OP56] https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6
- [SN56] https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6
- [HK55] https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-haiku-5-5
- [MAP] https://platform.claude.com/docs/en/managed-agents/multiagent-orchestration
- [WFR] https://platform.claude.com/docs/en/managed-agents/workflow-runs
- [WF] https://code.claude.com/docs/en/workflows
- [MC] https://code.claude.com/docs/en/model-config
- [SUB] https://code.claude.com/docs/en/sub-agents
- [SDK] https://code.claude.com/docs/en/agent-sdk/subagents
- [TEAMS] https://code.claude.com/docs/en/agent-teams
- [CCOST] https://code.claude.com/docs/en/costs
- [BP] https://code.claude.com/docs/en/best-practices
- [CRD] https://code.claude.com/docs/en/code-review
- [CRL] https://code.claude.com/docs/en/code-review-local
- [UR] https://code.claude.com/docs/en/ultrareview
- [ADVCC] https://code.claude.com/docs/en/advisor
