# HANDOFF v2: Armes (replanejamento de 2026-12-03)

Substitui o `HANDOFF.md` anterior (PR #7). O estado de T0 a T6 está em `HANDOFF-PROGRESSO.md`. Este arquivo é o plano de T7 em diante, com a nova direção do Breno. Quem executa (outra conta, nuvem ou PC) lê este arquivo inteiro e segue as regras da seção 2.

## 0. Nova direção (decisão do Breno, 2026-12-03)

1. **Bancadas ficam para o final** (web, mobile, hardware, brainstorming). Antes: toda a infraestrutura multiagente e todas as técnicas de redução de custo e aumento de qualidade.
2. **A comparação principal é com o Claude Code** (referência e meta). Igualar já é ótimo; o ideal é superar, com fluxo melhor e menos repetições do usuário. O **Pi básico** continua como segundo braço (o "puro").
3. **Qualidade de entrega conta tanto quanto custo**: design bom, todas as features funcionando, nada de botão que não faz nada, tela repetida ou "AI slop".
4. **A interface será exatamente como o Breno quer**, com vários fluxos e telas específicos para o jeito dele de pensar. Isso vira trabalho de design (entrevista, mockups, aprovação) antes de código.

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

- `claude -p "<tarefa>" --model haiku|sonnet|opus --output-format json` devolve custo (`total_cost_usd`), `duration_ms`, `num_turns` e `usage` **[M: confirmar nomes dos campos na versão instalada]**. Usar `--max-budget-usd` e as flags de permissão para rodar sem prompt dentro de um diretório descartável e sem rede além do necessário **[M: confirmar flags]**.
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

## 5. Lista de tarefas

Ordem de valor: infraestrutura e técnicas (Fase A) e a suíte de comparação (Fase B) andam juntas, porque a comparação diz quais técnicas valem. A entrevista de interface (T19) depende do Breno e **deve começar cedo**. Bancadas por último.

### Fase A: infraestrutura multiagente e técnicas de custo/qualidade

**T7. Fechar T3: cascata única de ponta a ponta.** Ligar `runCascade` ao workflow de 2 fases (`src/core/session.ts`) e reproduzir o número do #6 (`bench/hard/analyze.mjs`). Pronto quando: uma só implementação no workflow e no bench; testes de parada por orçamento/repetição. Medir: mesmo número de acertos/custo do #6 (±ruído).

**T8. Verificador v2 (ataca os 58% de falsos rejeites).** (1) testes escritos pelo próprio agente a partir da especificação antes de implementar; (2) fuzz diferencial com oráculo local quando existir (p. ex. `node:sqlite`); (3) juiz de outra família só como desempate, não como porteiro; (4) calibrar limiar por custo do erro (falso aceite vs falso rejeite). Meta: falsos aceites <3% **e** falsos rejeites <25%, verificador <30% do custo do executor. Medir nas 9 tarefas de `bench/hard` + as novas de T14.

**T9. Motor de grafo e validador.** `src/core/graph/` com nós `task, route, parallel, join, loop, approval, subflow, end`, checkpoint SQLite, retomada. Validador recusa ciclo sem limite, join incompleto, rota sem `else`, chave escrita por dois ramos (≥15 casos de teste). Pronto quando: o workflow de 2 fases roda no motor novo com 1 aprovação e 1 ramo paralelo em modo demo.

**T10. Subagentes e paralelismo.** Nós `parallel/join` com subagentes de contexto isolado que devolvem resumo, política de junção (todos ou melhor), orçamento por ramo, falha de um ramo tratada. Medir: tempo e custo contra execução sequencial; releituras do pai após o resumo (o resumo bastou?).

**T11. Catálogo de técnicas de custo e qualidade, cada uma com ablação.** Lista fechada para medir liga/desliga contra a mesma tarefa e o mesmo modelo: prefixo estável (feito), cascata (feito), truncamento e poda de saídas de ferramenta, compactação em lote perto do limite, skills progressivas, `codemode`, contexto isolado por subagente, reinjeção de objetivo + `PROGRESS.md`, adaptadores de prompt por família de modelo, roteamento de modelo por papel (planejar, implementar, revisar). Resultado: tabela "técnica × economia × efeito em qualidade × quando ligar". Técnica sem ganho medido fica desligada por padrão.

**T12. Provedores e modelo por papel.** Perfis em `armes.config.yaml` (OpenRouter, Anthropic direto, OpenAI-compatível, Ollama), fallback entre provedores, custo por tabela do provedor. É também pré-requisito para a comparação justa com o Claude Code (T15): permite rodar o Armes com a API da Anthropic e controlar `cache_control`.

**T13. Paridade de recursos com o Claude Code.** Levantar a lista de recursos do Claude Code (modo plano, `CLAUDE.md`/`AGENTS.md`, comandos de barra, hooks, MCP, checkpoints/rewind, tarefas em segundo plano, lista de tarefas, permissões, subagentes, retomada de sessão, interrupção) e marcar o que o Armes tem, não tem e não quer ter. Fontes: documentação oficial lida, não memória. Saída: `docs/PARIDADE.md` com a tabela e as lacunas viradas em itens. Recurso que o Breno não usa não entra.

**T14. Tarefas mais difíceis e com mais poder** (alimenta a comparação). ≥10 tarefas novas com testes ocultos validados como viáveis (solução de referência passa) e não triviais (Haiku <70%): `heavy` reais, bug em codebase de 2 a 5 mil linhas, ambiguidade que exige perguntar, refatoração com testes imutáveis. Mais ≥4 briefings de produto (família B) com testes de aceite escondidos.

**T15. Fechar T5: permissões completas.** Diálogo `ask` na UI, pausa e retomada do grafo, teste em Linux, ≥30 casos adversariais automatizados (esperado 100% barrados). Documentar no `docs/PERMISSOES.md` que não é sandbox de SO; avaliar sandbox de SO (WSL/contêiner) como item futuro.

**T16. Núcleo de eventos para a UI.** Log de eventos por sessão (vocabulário compatível com ACP), HTTP+SSE, comandos por POST, interrupção, retomada de sessão. Pré-requisito da UI real.

**T17. Revisão de código e dívida técnica** dos PRs #3 a #5 e do que veio depois: duplicação entre `src/agent/` e `src/core/`, preços fixos no código, tratamento de erro de API, testes que passam por acaso. Lista dos achados não corrigidos.

### Fase B: comparação com Claude Code e Pi

**T18. Suíte de comparação.** `bench/vs-claude-code/`: runner único que roda um braço em pasta limpa e grava o mesmo formato de resultado (sucesso, custo, tempo, turnos, intervenções); adaptador `claude -p`; adaptador Pi; adaptador Armes; **usuário simulado** (4.4); coletor de checklist automático (4.5-1) com o rastreio de botões mortos e telas redundantes. Pronto quando: roda uma tarefa em cada braço com provedor falso e com Haiku real.

**T22. Rodada de comparação 1: código (família A).** CC-haiku/sonnet/opus × Armes-1 × Armes-cascata (e Pi no PC), ≥3 réplicas, com IC e análise de poder. Relatório `bench/vs-claude-code/RESULTADOS.md` com o que é real/simulado/estimado e o que ficou pendente do PC.

**T23. Rodada 2: entrega de produto (família B) e sessões longas (família C).** Com usuário simulado, checklist automático, juiz de outra família e a amostra cega do Breno. Mede intervenções, botões mortos, telas redundantes, features que passam.

**T24. Iteração guiada pela comparação.** Cada lacuna contra o Claude Code vira um item com hipótese, mudança e nova medição. Critério para propor merge na `main`: Armes-cascata ≥ CC no mesmo nível de qualidade e custo menor, ou Armes ≥ CC em intervenções e qualidade de entrega.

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
2. Depois: **T18** (suíte de comparação) + **T22** (primeira rodada contra o Claude Code), já que ela decide o que priorizar em T11 e T24.
3. **T9, T10, T12, T13, T16** (infraestrutura multiagente) conforme a rodada 1 mostrar lacunas.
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
