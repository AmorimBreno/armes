# HANDOFF: Armes (para um Claude de outra conta executar sozinho)

Você é um Claude Code rodando em outra conta do Breno, sem acesso ao projeto onde o Armes nasceu. Este arquivo é o único contexto que você tem. Leia tudo, depois execute as tarefas da seção 6 **em ordem**, abrindo um PR por tarefa. O Breno não estará disponível por vários dias: decida sozinho no que for reversível, registre a decisão no PR e siga em frente.

Objetivo da conta: gastar o limite de uso que reseta só em **10 de dezembro de 2026**. Então use o tempo todo, mas com medição honesta (seção 4). Não encha o PR de coisa não medida só para gastar.

---

## 1. O que é o Armes

Um harness próprio, estilo Claude Code, para desenvolver, projetar, arquitetar e fazer brainstorming **gastando menos e criando mais**. O nome é **Armes** (harness + army). O **Commander** é o agente orquestrador/distribuidor: classifica o pedido, escolhe o modelo de cada agente por nível de dificuldade (`light`, `medium`, `heavy`; pode ter mais degraus) e aplica regras de parada e orçamento.

Princípios do Breno:
- **Liberdade total de modelo**: hoje OpenRouter; quer também outros provedores (Anthropic direto, OpenAI, Ollama) e misturar modelos por papel.
- **Multiagente por dificuldade** (forte, médio, barato).
- **Muitas técnicas de economia de tokens e contexto**, cada uma provada por ablação (liga/desliga) antes de virar padrão.
- **Interface**: NÃO é TUI. App moderno e bonito (Electron + React). **Electron fixado em 45.3.1, sem `^`** (a 45.6.0 é bloqueada pelo Smart App Control do Windows 11). Não mexa nisso sem testar no Windows.

### As três camadas de engenharia (modelo do Breno)
1. **Harness Engineering**: o ambiente (contexto, prompt, LLM, tools, subagentes, verificador, permissões).
2. **Loop Engineering**: critérios de sucesso, ciclo reunir → agir → verificar, regras de parada.
3. **Graph Engineering**: topologia do trabalho (início, tarefa, decisão, ramos, paralelo, aprovação, junção, fim).

O harness é a camada externa; o grafo vive dentro dele; os loops dentro do grafo; o estado volta para cima.

### Bancadas de trabalho
Harnesses menores e especializados (skills, tools, MCPs, interface própria), cada um é só uma configuração do harness (skills + MCPs + workflow + verificador):
- **web/front-end**: fluxo guiado (ideia → vibe → referências → design system → fluxo → telas mockadas → stack → desenvolvimento multiagente);
- **apps mobile**; **hardware** (componentes 2D/3D, diagrama de conexões); **brainstorming e arquitetura** (7 fases com aprovação humana, ver seção 5).

### Decisões já tomadas (não reabrir sem medição nova)
- **Estender o Pi como biblioteca** (`@earendil-works/pi-ai`, fixado em 1.7.0; pi-agent-core e SDK/RPC do coding-agent quando precisar), não forkar. Plano B: opencode. A API do Pi quebra sem compatibilidade: fixe a versão e mantenha uma camada fina de adaptação.
- **Camada própria de provedores** com OpenRouter como primeiro.
- **Núcleo TypeScript local**, entregue à UI por HTTP + SSE (comandos por POST).
- **Motor de grafo próprio**: `workflow.yaml` + SQLite, tipos de nó fechados (`task`, `route`, `parallel`, `join`, `loop`, `approval`, `subflow`, `end`), ciclos sempre com limite, validador estático (ciclo sem limite, join incompleto, rota sem else, chave escrita por dois ramos). Não adotar Temporal/LangGraph.
- **Interface**: Electron + React + TS; chat com assistant-ui; layout dockview; artefatos em iframe sandbox. (Recomendação da pesquisa, o Breno ainda não confirmou os detalhes.)
- Skills no formato Agent Skills; camada de adaptadores de prompt por família de modelo.

---

## 2. Regras de trabalho (obrigatórias)

1. **Português do Brasil** em tudo que o Breno lê: PRs, docs, comentários de relatório. Código e nomes de identificadores podem seguir o padrão do repo.
2. **Nunca exponha chaves.** Não grave, não imprima, não faça commit de nenhuma chave ou token (`.env` está no `.gitignore`). Não coloque dados pessoais do Breno em requisições a serviços externos.
3. **A nuvem não tem `OPENROUTER_API_KEY`.** Tudo que precisa do OpenRouter é pedido ao Breno rodar no PC dele (ele tem Pi 1.2.0 e a chave no projeto APRNDR). Você deve entregar o comando pronto, com teto de gasto (`--budget-usd`), e marcar o resultado como **pendente**. Para medir com modelos reais na sua conta, use o próprio Claude (Haiku/Sonnet/Opus) via `claude -p` ou subagentes, como o PR #6 fez; informe sempre o custo real.
4. **O proxy da nuvem bloqueia vários domínios**: arxiv, aider.chat, OpenAI, Google, DeepSeek, OpenRouter, Hugging Face, API do GitHub fora do `gh api` do repo. Acessível: `git clone` de repositórios públicos e `platform.claude.com/docs/en/...md`. Afirmação tirada de fonte que você não conseguiu ler fica marcada **[M]** (de memória, não verificada).
5. **Honestidade de medição**: toda tabela diz o que é *real* (modelo de verdade), *simulado* e *estimado*. Registre ameaças à validade. Erros de API (limite de uso) são repetidos, nunca contados como falha do modelo. Não pule nem desligue teste para ficar verde. Verificadores corrigidos depois de ver os resultados devem ser declarados como pós-hoc.
6. **Git**: um PR por tarefa, branch `claude/<tarefa>` a partir de uma base atualizada (seção 3), sem push na `main` e sem merge: o Breno revisa. Corpo do PR em português: o que mudou, resultado medido, como reproduzir, limites.
7. **Reversível = decida e avise. Irreversível = pare e deixe pergunta no PR**: apagar dados do Breno, publicar fora do repo, gastar dinheiro de API paga sem teto.
8. Pesquisa/doc: se a tarefa for só documento, escreva em `docs/` ou `bench/<tema>/RESULTADOS.md` e linke no PR.
9. Rodar testes: `npm test` (núcleo, modo demo, sem rede). No Node 22, `node --test test/` falha; use `node --test test/*.test.js` quando o diretório for de bench. Para falhas, reexecute só o que falhou.
10. Não use subagentes para coisa pequena; use quando a tarefa de medição pedir execução paralela de muitos runs.

---

## 3. Estado atual do repositório

Repositório: `AmorimBreno/armes`. Na `main` só estão os PRs **#1** (protótipo: núcleo TS, Commander, workflow de 2 fases planejar → aprovar → implementar, CLI, tela Electron) e **#2** (correções + atalho `Criar-atalho.cmd`). Todo o trabalho da "rodada noturna" está em **PRs abertos, sem merge**:

| PR | Branch | O que tem |
|---|---|---|
| #3 | `claude/project-thread-mej95b` (e a branch irmã `lab/overnight`, que traz a rodada 2: tarefas difíceis `rx`/`queue`/`orders`, 80 execuções reais, estatística, `bench/run-all.mjs`) | Simulador de sessão e camadas de economia em `src/agent/` (`session.ts`, `live.ts`, `prefix.ts`, `router.ts`, `tools.ts`, `pricing.ts`), benchmark `bench/`, `docs/IMPLEMENTACAO.md`, `docs/RELATORIO-TCC.md` |
| #4 | `lab/routing` | Roteador do Commander em `src/commander/` (regras, TF-IDF kNN, classificador LLM v1/v2, cascata) e `bench/routing/` com 115 tarefas |
| #5 | `claude/project-thread-nvem21` | Camada de loop em `src/core/loop/` (detector de repetição, sem progresso, erro recorrente, hashes de arquivos protegidos, heurística anti-trapaça, reinjeção de objetivo + `PROGRESS.md`, funil de verificação) com 13 testes; `bench/loop/` |
| #6 | `claude/project-thread-vum0ne` | `bench/hard/`: 9 tarefas difíceis com testes ocultos e agentes Claude reais |

**Atenção, primeira coisa a fazer (Tarefa 0):** as branches de #3/`lab/overnight` divergiram (têm ancestral comum `6ede075`; `claude/project-thread-mej95b` tem 2 commits a mais de correção do Windows, `lab/overnight` tem 12 commits de rodada 2). Os PRs #3, #4 e #5 mexem em arquivos diferentes de `src/` e provavelmente se integram sem conflito grave, mas confira.

Para os documentos de pesquisa (os mesmos relatórios do projeto): `docs/IMPLEMENTACAO.md` (design, do geral ao detalhe), `docs/RELATORIO-TCC.md` e `bench/RESULTADOS.md` na branch do #3; `bench/routing/RESULTADOS.md` (#4); `bench/loop/RESULTADOS.md` (#5); `bench/hard/RESULTADOS.md` (#6). Leia ao menos o `IMPLEMENTACAO.md` antes da Tarefa 1.

---

## 4. O que já foi medido (e o que NÃO foi)

Tudo abaixo vem dos PRs acima. Confira o número na fonte antes de citar.

1. **Cascata barato-primeiro** (Haiku → Sonnet → Opus, escalando quando o verificador falha) economiza **87% a 97% contra sempre-Opus** (80 execuções reais, 7 tarefas, rodada 2; Haiku passou ~84% sozinho nas tarefas difíceis do #4). É o resultado mais forte do projeto: o valor vem da cascata, não do roteador.
2. **O classificador de dificuldade não discrimina**: AUC de p_light = **0,50** (v2 com probabilidades reduziu o viés, 6% → 29% de acurácia, mas sem poder de discriminação); classificadores acertam só 6 a 13% e superestimam dificuldade. Conclusão: **o Commander deve começar no tier leve e escalar quando o verificador falha**, não tentar adivinhar.
3. **Problema aberto: o roteador do PR #4 começa em `medium`**, o que contradiz a decisão acima (há um desempate "nível mais alto" no prompt). Tarefa 2 corrige isso.
4. **Cache de prompt**: na simulação, prefixo estável + cache corta **78% a 87%** do custo (contra baseline sem cache). Poda e compactação **por turno pioram** (quebram o cache); em lote só compensam perto do limite da janela. **Mas na execução real o cache nunca foi lido** (campo `cacheRead` zerado nas medições reais, informação repassada pela sessão que coordenou o projeto: confirme na Tarefa 1 antes de agir). Os 78-87% são, portanto, simulados e **não estão validados**. Hipóteses a testar: `cacheRetention` não chega ao provedor, prefixo abaixo do mínimo cacheável, bloco dinâmico mudando o prefixo, OpenRouter não repassando `cache_control` ao modelo.
5. **Verificação**: hash de arquivos protegidos pegou **2/2** adulterações de teste; detector de repetição parou sessão presa no turno 7 de 30 sem parar nenhuma saudável; juiz LLM da mesma família só deu 15/15 aprovações (não discrimina: precisa de outra família). Verificador **visível** (os testes que o agente vê) deixa passar: na cascata com só testes visíveis ela **nunca escala** (89% de acerto, 11% falsos aceites). Com verificador forte (oráculo) H→S→O dá **100% por US$ 0,14/tarefa, 76% mais barato que Opus direto** (PR #6, 96 execuções válidas, US$ 26,62; Opus direto 32/32; Haiku e Sonnet 88%).
6. **Só 3 das 9 tarefas difíceis separam os modelos** (mini SQL com semântica SQLite, resolvedor semver, regex); as outras são teto. Efeito teto também no #5: 42/42 primeiras tentativas passaram, então as camadas de loop não se diferenciam em sucesso.
7. **Pi básico vs Armes com modelo real (Haiku)**: ainda **pendente**, sem número. O runner existe (`bench/run-all.mjs --budget-usd 3`, testado só com provedor falso `--faux`) e precisa da chave do OpenRouter, que só o Breno tem. Comando para ele rodar: `export OPENROUTER_API_KEY=...; node bench/run-all.mjs --budget-usd 3`. Alternativa na sua conta: repetir o desenho com `claude -p --model haiku` nos dois braços (agente nu vs. agente com camadas do Armes) e reportar como medição "real, via Claude CLI".
8. **Riscos conhecidos da revisão** (revisão de código dos PRs #3 a #5 ainda é tarefa pendente; o que já se sabe):
   - cache real não validado (item 4);
   - custo do #5 é só faixa estimada (a ferramenta de subagentes só dá tokens totais; ~46k tokens/chamada de overhead fixo);
   - verificadores `hh-05/10/13` do #4 foram corrigidos pós-hoc; Opus só amostrado em 4 tarefas hh; não há exemplos `heavy` reais (0 de 31);
   - subagentes sem executar código no #5 (por isso o teto);
   - sandbox/permissões: `src/agent/tools.ts` só recusa caminhos fora da pasta e limita `bash` a 25 s; não é sandbox de verdade;
   - erros do #6 por limite de uso foram separados em `invalid-runs.jsonl` e repetidos.

---

## 5. Pesquisa já feita que alimenta as tarefas

- **Grafo / workflow.yaml**: topologia declarativa em YAML com lógica de nó imperativa; checkpoint em disco; paralelismo só com ramos independentes (fontes: Anthropic, LangGraph, Mastra, ADK).
- **Bancada de brainstorming**: 7 fases (descoberta, escopo, domínio, arquitetura com divergência em 3 famílias de modelo, crítica, spec EARS, tarefas) com aprovação humana; artefatos validados por esquema; Mermaid como diagrama padrão, React Flow para o fluxo do app; juiz de outra família com rubrica de 8 critérios. Trate rubrica e limiares como hipóteses.
- **Pi 1.7.0** (MIT): já tem modelos virtuais com roteador, compactação iterativa, aquecedor de cache, skills progressivas, MCP, sessões JSONL, RPC. **Falta**: subagentes, permissões/sandbox, orçamento e regras de parada no loop, HTTP/SSE. Não verificado: build/testes do Pi, `cache_control` via OpenRouter, empacotamento no Electron.
- **UI**: Electron + React + TS, núcleo com log de eventos por sessão, modelo de eventos no vocabulário do ACP.
- **Skills e prompts por família**: importar `superpowers`, `frontend-design`, `skill-creator`; trechos de prompt só entram se um braço de controle mostrar a falha; evals pequenos servem para veto, não para provar ganho de 5 pontos.

---

## 6. Lista de tarefas, em ordem de execução

Convenção: **Objetivo / Arquivos / Pronto quando / Como medir**. Faça uma por vez. Se travar mais de ~1 hora num bloqueio externo (chave, domínio bloqueado), entregue o que dá, marque o resto como pendente no PR e passe para a próxima.

### T0. Integrar a base (pré-requisito)
- **Objetivo**: ter uma branch única `integracao` com #3 (incluindo `lab/overnight`), #4 e #5 (e a pasta `bench/hard` do #6) que compila e passa nos testes.
- **Arquivos**: `src/agent/`, `src/commander/`, `src/core/loop/`, `bench/`, `package.json`, `test/`.
- **Pronto quando**: `npm install && npm run typecheck && npm test` verdes na branch integrada; PR "Integra rodada noturna" baseado na `main` (se os PRs originais forem mergeados antes, rebase). Conflitos resolvidos sem apagar resultados de bench.
- **Como medir**: saída dos três comandos no corpo do PR. Todas as tarefas seguintes saem desta branch.

### T1. Corrigir o cache (alto retorno, é o maior ganho teórico: 78-87%)
- **Objetivo**: diagnosticar por que `cacheRead` é zero em execução real e fazer o Armes ler cache de verdade.
- **Arquivos**: `src/agent/live.ts` (`cacheRetention: "short"`), `src/agent/prefix.ts`, `src/core/llm.ts`, `bench/lib/transcript-usage.mjs`.
- **Pronto quando**: (a) causa raiz documentada; (b) teste automático que monta dois pedidos seguidos e prova que o prefixo é byte-idêntico (serialização determinística, bloco dinâmico no fim); (c) medição real em ≥3 sessões de ≥10 turnos mostrando `cacheRead > 0` e a fração de entrada lida do cache. Se o provedor via OpenRouter não repassa `cache_control`, documente e implemente o caminho alternativo (provedor Anthropic direto no `src/core/llm.ts`) com a chave opcional.
- **Como medir**: usar a API do Anthropic na sua conta (Haiku, barato) com o mesmo prefixo repetido; comparar custo com e sem cache. Reporte `cacheRead / (cacheRead + input + cacheWrite)` e US$ por sessão. Se só der para medir via CLI do Claude, diga isso e marque o OpenRouter como pendente.

### T2. Roteador leve-primeiro
- **Objetivo**: o Commander começa no tier `light` por padrão e escala quando o verificador falha; remover o desempate "nível mais alto" do prompt do classificador; manter o classificador só como sinal opcional (por exemplo para forçar `heavy` em arquitetura).
- **Arquivos**: `src/commander/router.ts`, `src/commander/llm-classifier.ts`, `src/commander/rules.ts`, `armes.config.yaml`, testes.
- **Pronto quando**: teste prova que, sem sinal forte, o nível inicial é `light`; config permite escolher a política (`light-first` padrão, `classify`, `fixed`).
- **Como medir**: reexecutar `bench/routing/evaluate2.ts` com a nova política nas 115 tarefas já gravadas (sem custo novo de API quando os resultados por tier já existem) e comparar custo por tarefa e taxa de sucesso com o roteado e com sempre-Opus. Meta: manter sucesso ≥ o do roteado atual com custo ≤ US$ 0,07/tarefa nas hh (valor medido da cascata).

### T3. Unificar as cascatas
- **Objetivo**: hoje há lógica de cascata em `src/commander/cascade.ts` e escalonamento por parada em `src/core/loop/` e `src/agent/`. Unificar numa só API: `runCascade(task, tiers, verifier, stopRules)`, com o resumo do que foi tentado passado ao tier seguinte e custo acumulado por tier.
- **Arquivos**: `src/commander/cascade.ts`, `src/core/loop/funnel.ts`, `src/agent/router.ts`, `src/core/session.ts`, testes.
- **Pronto quando**: uma única implementação usada pelo workflow de 2 fases e pelo bench; testes cobrem: passa no 1º tier, escala 1 vez, escala até o fim, parada por orçamento, parada por repetição.
- **Como medir**: reproduzir o resultado da cascata do #6 (analyze.mjs) pela nova API e confirmar o mesmo número de acertos/custo (±ruído).

### T4. Verificador real (o gargalo do projeto)
- **Objetivo**: substituir "testes visíveis" por um funil de verificação forte e barato: (1) testes que o **próprio agente escreve** a partir da especificação, antes de implementar; (2) execução dos testes visíveis + dos gerados; (3) revisão por modelo de **outra família** (juiz diferente do executor); (4) hash de arquivos protegidos; (5) fuzz diferencial quando existir oráculo local (por exemplo `node:sqlite` para a tarefa de SQL).
- **Arquivos**: `src/core/loop/funnel.ts`, `src/core/loop/protect.ts`, `src/core/loop/cheat.ts`, novo `src/core/loop/judge.ts`, `bench/hard/`.
- **Pronto quando**: interface `Verifier` com níveis de custo; configuração escolhe o funil; cascata do T3 usa o funil.
- **Como medir**: nas 9 tarefas do `bench/hard` (3 réplicas por modelo, reaproveite `data/runs.jsonl` quando possível), medir **falsos aceites** e **falsos rejeites** do funil contra os testes ocultos, e o custo extra do verificador. Meta: falsos aceites < 3% (hoje 11% com só visíveis), custo do verificador < 30% do custo do executor. Reporte também a cascata completa com esse verificador: acerto e US$/tarefa vs Opus direto (referência: 100% por US$ 0,14 com oráculo).

### T5. Sandbox e permissões
- **Objetivo**: ferramentas do agente rodando com permissões declaradas: por ferramenta `allow | ask | deny`, lista de comandos `bash` permitidos/negados, escrita limitada à pasta de trabalho, rede desligada por padrão no `bash`, limite de tempo e de saída, e registro de cada chamada no log SQLite. No Windows (alvo do Breno) e no Linux.
- **Arquivos**: `src/agent/tools.ts`, `src/core/guard.ts`, `armes.config.yaml`, UI (diálogo de aprovação), testes.
- **Pronto quando**: testes de escape (caminho com `..`, link simbólico, comando proibido, tempo estourado, `cd` para fora) todos barrados; política padrão documentada em `docs/PERMISSOES.md`; chamada `ask` pausa o grafo e aparece na UI.
- **Como medir**: bateria de ≥30 casos adversariais automatizados (esperado: 100% barrados) e overhead por chamada (ms).

### T6. Windows no bench
- **Objetivo**: o bench rodar de ponta a ponta no Windows do Breno: caminhos, quebra de linha, `bash` inexistente (usar `cmd`/PowerShell ou shell embutido), `prepare-run.sh` equivalente em Node, `bench/run-all.mjs` sem dependência de Unix.
- **Arquivos**: `bench/*.mjs`, `bench/prepare-run.sh` (trocar por `.mjs`), `src/agent/tools.ts` (já houve correção de caminho fora do workspace no Windows na branch `claude/project-thread-mej95b`), `.gitattributes`, `scripts/`.
- **Pronto quando**: CI no GitHub Actions com `windows-latest` roda `npm ci`, `typecheck`, `npm test` e o bench no modo `--faux`; README com instruções.
- **Como medir**: job verde no Actions (link no PR). Se não puder abrir Actions, deixe o workflow pronto e declare como não executado.

### T7. Tarefas mais difíceis e medição com mais poder
- **Objetivo**: hoje quase tudo bate no teto. Criar tarefas que realmente separam Haiku/Sonnet/Opus e que incluam trabalho multiarquivo e de repositório existente: (a) tarefas `heavy` reais (0 hoje), (b) correção de bug em codebase de ~2-5k linhas, (c) tarefas ambíguas que exigem perguntar, (d) refatoração com testes que não podem mudar.
- **Arquivos**: `bench/hard/tasks/`, `bench/hard/validate.mjs`, `bench/hard/run.mjs`.
- **Pronto quando**: ≥10 tarefas novas com testes ocultos **validados como viáveis** (solução de referência passa) e **não triviais** (Haiku passa < 70%); rótulo de dificuldade vem do resultado medido, não de opinião.
- **Como medir**: ≥3 réplicas por modelo, intervalos de confiança (use `scripts/eval_power.py` para calcular poder), custo real. Tarefas em que todos passam 100% são marcadas "teto" e ficam fora das conclusões.

### T8. Pi básico vs Armes (Haiku), a medição central do TCC
- **Objetivo**: comparar **agente nu** (equivalente ao Pi básico: prompt padrão, sem camadas) contra **Armes com camadas** (prefixo estável, truncamento, cascata leve-primeiro, verificador do T4, parada por repetição) com o mesmo modelo (Haiku) nas tarefas do T7.
- **Arquivos**: `bench/run-all.mjs`, `bench/run-live.ts`, relatório em `bench/pi-vs-armes/RESULTADOS.md`.
- **Pronto quando**: tabela com sucesso, tokens, custo, turnos e tempo por braço, 3+ réplicas, e a lista exata do que ficou pendente do OpenRouter.
- **Como medir**: via `claude -p --model haiku` nos dois braços (real, sua conta). Deixe também o comando para o Breno repetir pelo OpenRouter com `--budget-usd 3`.

### T9. Primeira bancada: web / front-end
- **Objetivo**: implementar a bancada web como configuração do harness: workflow guiado `ideia → vibe → referências → design system → fluxo → telas mockadas → stack → desenvolvimento multiagente`, com aprovação humana entre fases, artefato de cada fase validado por esquema, e preview em iframe sandbox na UI.
- **Arquivos**: `workflows/web.yaml`, `src/core/graph/` (motor de grafo: nós `task`, `approval`, `parallel`, `join`, validador estático), `ui/` (painel da bancada), `skills/web/` (importar `frontend-design` e afins em formato Agent Skills), testes.
- **Pronto quando**: o motor de grafo executa o workflow web em modo demo (provedor falso) de ponta a ponta com 1 aprovação e 1 ramo paralelo; validador recusa YAML inválido (ciclo sem limite, join incompleto, chave escrita por dois ramos); screenshot da UI no PR.
- **Como medir**: testes do validador (≥15 casos); execução com Haiku real via Claude CLI gerando um site pequeno de ponta a ponta, anotando tokens, custo e se o resultado abre; checar com Playwright (pré-instalado) que a página renderiza sem erro de console.

### T10. Subagentes e paralelismo no motor de grafo
- **Objetivo**: nó `parallel`/`join` com subagentes de contexto isolado que devolvem resumo (o Pi não tem subagentes), política de junção declarada (todos ou melhor), orçamento por ramo.
- **Arquivos**: `src/core/graph/`, `src/agent/session.ts`, testes.
- **Pronto quando**: 2 ramos independentes rodam em paralelo sem tocar os mesmos arquivos (validador checa) e a junção integra; teste de falha de um ramo.
- **Como medir**: tempo e custo vs execução sequencial na mesma tarefa; relate se o resumo do subagente bastou (releituras pelo pai).

### T11. Provedores além do OpenRouter
- **Objetivo**: perfis de provedor em `armes.config.yaml`: OpenRouter, Anthropic direto, OpenAI-compatível, Ollama local; modelo por papel; custo por provedor.
- **Arquivos**: `src/core/llm.ts`, `src/core/config.ts`, `src/agent/pricing.ts`, testes com provedor falso.
- **Pronto quando**: trocar o provedor de um tier é só editar o YAML; falha de provedor cai para o próximo da lista; custo calculado por tabela do provedor.
- **Como medir**: testes de contrato com provedor falso; uma chamada real pelo provedor Anthropic na sua conta, se houver chave de API (senão, pendente).

### T12. Bancada de brainstorming e arquitetura
- **Objetivo**: workflow de 7 fases (seção 5) como segunda bancada, com juiz de outra família e artefatos validados por esquema (Mermaid renderizado).
- **Arquivos**: `workflows/brainstorm.yaml`, `skills/brainstorm/`, `src/core/graph/`, UI.
- **Pronto quando**: roda fim a fim em modo demo; os artefatos (spec EARS, diagrama Mermaid, lista de tarefas) validam no esquema.
- **Como medir**: comparação cega pequena (você mesmo como juiz com a rubrica de 8 critérios, declarando o viés) entre saída da bancada e um prompt único no mesmo modelo.

### T13. Revisão de código dos PRs #3 a #5 e dívida técnica
- **Objetivo**: revisar o que foi escrito de madrugada: duplicação entre `src/agent/` e `src/core/`, preços hardcoded, tratamento de erro de API, testes que passam por acaso.
- **Pronto quando**: PR com correções pequenas e uma lista dos achados que não foram corrigidos.
- **Como medir**: cobertura de testes antes/depois; nº de achados corrigidos.

### T14. Bancadas de hardware e mobile (só pesquisa + esqueleto)
- **Objetivo**: relatório curto de viabilidade e esqueleto de workflow para hardware (componentes 2D/3D, diagrama de conexões) e mobile. Skills de hardware ainda não foram pesquisadas.
- **Pronto quando**: `docs/bancadas/hardware.md` e `mobile.md` com fontes lidas (marque [M] o resto) e um `workflow.yaml` mínimo validável.

### Tarefas contínuas (entre as outras)
- Atualizar `docs/IMPLEMENTACAO.md` a cada tarefa concluída (tabela da seção 8) e o `README.md`.
- Manter o relatório final (`docs/RELATORIO-TCC.md`) coerente: números reais marcados "real", simulados marcados "simulado".
- Ao terminar T1 a T4, fazer um **resumo executivo de 1 página** para o Breno em `docs/RESUMO-FINAL.md`: o que melhorou, quanto custou, o que ficou pendente do OpenRouter, com os comandos para ele rodar no PC.

---

## 7. Como gastar o limite com sabedoria

- Ordem de valor: T1 → T2 → T3 → T4 (economia e confiabilidade, ligadas) → T7/T8 (provas) → T5/T6 (segurança e Windows) → T9 em diante (produto).
- Medições com agentes reais custam: o PR #6 gastou US$ 26,62 em 96 execuções (Opus ≈ US$ 0,59/tarefa, Sonnet 0,13, Haiku 0,04). Prefira Haiku e Sonnet nos experimentos e use Opus só para o braço de referência e para tarefas difíceis.
- Use trabalho paralelo (subagentes) para repetir runs e para as tarefas independentes (T5, T6, T11, T13), mas lembre que subagentes têm ~46k tokens de overhead fixo por chamada.
- Se o limite da conta acabar no meio de uma tarefa: faça commit do trabalho em andamento numa branch, deixe `HANDOFF-PROGRESSO.md` com o estado exato e pare. Quando a conta resetar, continue dali.

## 8. Relatório de progresso

Mantenha um arquivo `HANDOFF-PROGRESSO.md` (crie na primeira tarefa) com uma linha por tarefa: estado (`não iniciada | em andamento | PR aberto | bloqueada`), link do PR, resultado principal em uma frase, o que depende do Breno. Ele é a primeira coisa que o Breno vai ler quando voltar.

## 9. Pendências que só o Breno pode fazer

- Rodar no PC: `export OPENROUTER_API_KEY=...; node bench/run-all.mjs --budget-usd 3` (Pi básico e Armes com modelo real via OpenRouter).
- Revisar e mergear os PRs.
- Confirmar a stack da UI (assistant-ui, dockview, etc.) e a escolha de provedores adicionais.
- Testar no Windows com Smart App Control ligado antes de qualquer atualização do Electron.
