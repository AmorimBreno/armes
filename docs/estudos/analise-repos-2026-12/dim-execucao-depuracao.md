# Dimensão: execução das tarefas, depuração e laços de correção

Escopo: como cada tarefa é executada, verificada e corrigida no Armes, comparado com superpowers, ECC, andrej-karpathy-skills, claude-mem e graphify. Commit do Armes lido: `1405cec` (`main`). Tudo o que cito do Armes foi conferido no código, salvo onde marco **[inferência]** ou **[não conferido]**. Os repositórios de terceiros foram lidos como dados, sem executar nada.

Resumo em cinco linhas:

1. O Armes já tem as peças certas para portões determinísticos (`check`/`runCheck`, funil, `protect.ts`, detectores, `diffSnapshot`, snapshot por execução), mas quase nenhuma está ligada no app. A única porta de qualidade ativa é o "testar antes de parar" do laço, que tem furos (INC-07, INC-20).
2. "Concluído" hoje significa "o modelo parou de chamar ferramentas" ou "o verificador de design não escreveu VEREDITO": tarefa reprovada vira feita (INC-06), `check` esgotado aprova (INC-04), parecer ilegível aprova (INC-05).
3. As melhores práticas convergem em quatro coisas que cabem na arquitetura do Armes sem mexer no prompt geral: tarefa como contrato com comando de verificação; conclusão só com código de saída 0 registrado por código; evidência tirada dos eventos de ferramenta, nunca do texto do agente; laço de correção escopado pelo diff, com teto e decisão registrada.
4. A forma certa no Armes é ferramenta com campos obrigatórios + portão no gancho `review` do laço + texto na saída da ferramenta (onde o bench mediu ganho), e não regra em prosa.
5. Proponho 20 mudanças (EXEC-01 a EXEC-20). As de custo zero de token vêm primeiro; as que gastam modelo (verificador, subir tier) ficam atrás do nível de verificação escolhido pelo usuário e de medição.

---

## 1. Como o Armes trata esta dimensão hoje

### 1.1 Caminhos de execução

| Caminho | Quem executa | Contexto | Verificação ao parar | Evidência |
|---|---|---|---|---|
| Passo de bancada com fases (front-end) | `pedidoDoPasso` monta o pedido por código (`src/projects/fases.ts:262-314`); cada passo é uma execução nova do laço (`src/agent/loop.ts:240`, histórico começa só com o pedido) | Novo por passo (bom). Mas o pedido manda ler o plano inteiro (`fases.ts:298`) e, no verificador, inclui o resumo do próprio autor (`fases.ts:281`) | Implementador: `verifyBeforeStop: 4` (perfil v17, `src/agent/profile.ts:26`). Designer/infra/verificador: zerado (`src/projects/manager.ts:2604, 2631`). Verificador de design LLM nas fases com `verificar: true` | Nenhuma; "feita" é marcada por `depoisDoPasso` (`fases.ts:166, 176`) |
| Bancada sem fases (api, banco, firmware, publicação, hardware) | Nó único `executar` com o agente principal (`manager.ts:2601-2637`) | Novo por execução; pedido de `benchTask` | `verifyBeforeStop` se grava; `check` só se uma técnica `verificador` com `comando` estiver ligada (`src/projects/bancada-config.ts:114-121`, `manager.ts:2630`); nenhuma bancada liga (INC-03) | `writes` e lista de arquivos (`manager.ts:1336-1343`); "sem alterações" por `sameTree` (`manager.ts:1971-1973`) |
| Caminho TAREFA do chat | `workflows/plan-and-build.yaml`: Planner heavy, 6 turnos, plano em prosa (`:14-27`); aprovação; Implementer **light**, 12 turnos, um contexto para tudo (`:39-53`) | Recebe a mensagem crua (INC-26) | `verifyBeforeStop` (grava); sem `check`; teto global de 8 iterações (`armes.config.yaml:95`, INC-13) | Nenhuma |

### 1.2 O "testar antes de parar" e seus furos (`src/agent/loop.ts`)

- Qualquer `bash` zera `dirty` (`loop.ts:335`), inclusive `ls` ou `cat`. Uma recusa de permissão volta como `erro: requer aprovação…` (`src/agent/tools.ts:48`) e um tempo esgotado como `[tempo esgotado]\n[exit null]` (`tools.ts:213-214`); nenhum dos dois casa `\[exit [1-9]` em `lastBashFailed` (`loop.ts:335`), então contam como verificação bem-sucedida (INC-07).
- O padrão `error(\[E\d+\])?:` casa texto comum (um `cat` de arquivo com `console.error:` gera cutucada falsa) (INC-07).
- `rodar_comando` (técnicas `comando`, `bancada-config.ts:165-178`) não conta como verificação; só `bash`.
- O classificador estrito `testPassed` (`loop.ts:158-160`) existe e trata recusa e tempo esgotado como falha, mas só é usado com `verifyResult` (desligado no app; a v18 do bench, que parava só pelo resultado do teste, deu 15/30 contra 21/30 da v17, `README.md:107`) e no `runCheck`.
- `perguntar`/`concluir_fase` devolvem `encerrar` e o laço termina sem passar pela regra nem pelo `review` (`loop.ts:322, 348`). Essas ferramentas vão a todo agente que não é verificador, inclusive o implementador (`manager.ts:1002`) (INC-20).
- Bancadas que só produzem documento recebem a cutucada "rode os testes" (INC-32).
- O gancho `review` (`loop.ts:298-308`) só existe quando o nó tem `check` (`src/core/session.ts:1105`). Esgotadas as tentativas, `runCheck` devolve `null` e o nó termina `ok` (`session.ts:1190`), e o manager marca todas as etapas feitas e avisa o chefe (`manager.ts:2027-2029`) (INC-04).
- O freio de repetição para a execução quando as últimas 3 falhas de `bash` têm os mesmos 300 caracteres finais (`loop.ts:336, 360-363`): é uma parada dura, sem pedir reavaliação antes.

### 1.3 Laço de correção do verificador de design (`src/projects/fases.ts`)

- `MAX_RODADAS = 2` (`fases.ts:19`). A cada rodada o verificador relê a entrega inteira (o pedido não traz o que mudou, `fases.ts:276-288`).
- `lerParecer` aprova quando não há `VEREDITO` e nenhuma linha começa com "- " (`fases.ts:129-134`); as notas N/5 e o "SLOP" do formato (`bancadas/front-end/bancada.yaml`, prompt do `verificador-design`) não são conferidos (INC-05). O manager repete a regex à parte (`manager.ts:1804`).
- Na última rodada reprovada, `marcarFeita` segue para a próxima tarefa (`fases.ts:175-178`) e o checkpoint lista tudo como "Tarefas concluídas" (`fases.ts:186-189`) (INC-06).
- O autor recebe "Corrija só estes pontos, sem mudar o resto" (`fases.ts:304`): não há canal para contestar um item errado.

### 1.4 Peças prontas sem chamador no app

`RepetitionDetector`, `NoProgressDetector`, `ErrorRecurrenceDetector` (`src/core/loop/detectors.ts`), `runFunnel` (`funnel.ts:39-72`), `snapshotHashes`/`violations` (`protect.ts:10-19`), `detectCheating` (`cheat.ts:32-50`), `runVerifiers` (`verifier.ts:18-28`) e `diffSnapshot` (`src/workbench/git-snapshot.ts:339-370`, só testado em `test/git-snapshot.test.ts`). Conferido por grep em `src/` (INC-40). O snapshot "antes" e "depois" de cada execução de bancada já existe (`manager.ts:2273, 1970`), o que dá o diff por passo e por tarefa sem custo novo.

### 1.5 Ambiente das ferramentas

- `read_file` lê o arquivo inteiro (`tools.ts:187`); o corte de 30 mil vale só para `bash` (`loop.ts:337`) (INC-39).
- `edit_file` já tem um erro com contrato de recuperação: diz quantas ocorrências achou e sugere `replace_all` (`tools.ts:202`). É o único.
- `npm`, `npx`, `pnpm`, `yarn` pedem aprovação (`src/agent/permissions.ts:85`); `npm install` e afins são bloqueados com a rede desligada (`permissions.ts:374, 586`). O agente fica sem `npm test` enquanto o usuário não aprova e sem como instalar dependência.
- `write_file` diz, no app inteiro, para não gravar "nos arquivos de teste visíveis" (`profile.ts:42`), frase herdada do bench; os implementadores precisam escrever testes (INC-31).
- Nada roda depois de uma edição (nem checagem de sintaxe), e não há compactação no laço real (só no simulador do bench).

### 1.6 Modelo por papel

`PAPEL_PADRAO`: planejador heavy, implementador/verificador/revisor medium (`src/workbench/bancada.ts:24-28`). O Implementer do TAREFA roda em light (DeepSeek Flash com raciocínio `minimal`, `armes.config.yaml:26-28`) a partir de um plano em prosa sem código. O verificador de design é de outro provedor (`outroProvedorQue`), mas sem piso de nível registrado.

---

## 2. Melhores práticas dos repositórios, comparadas

| Tema | superpowers | ECC | karpathy | claude-mem / graphify | O que serve ao Armes |
|---|---|---|---|---|---|
| Brief por tarefa | `task-brief` grava cabeçalho do plano + texto integral da tarefa num arquivo; despacho com 5 partes fixas; nada de histórico colado (um despacho real tinha 42 mil caracteres, 99% histórico) (`skills/subagent-driven-development/scripts/task-brief:1-4`, SKILL.md) | `/plan` com padrões a espelhar (`arquivo:linha`) e um `Validate` por passo | Plano curto com uma conferência por passo (`CLAUDE.md:45-61`) | — | **superpowers**, adaptado: no Armes o código já monta o pedido (`pedidoDoPasso`), não há orquestrador LLM a proteger; então o texto literal vai inline (economiza um turno de leitura), e o arquivo do brief só serve de registro |
| Gate de conclusão | `task-done`: roda o comando, guarda o log e só grava a linha de conclusão no ledger com exit 0 (`skills/executing-plans/scripts/task-done:44-61`); "verde é a suíte do projeto" (TDD `SKILL.md:185`) | `module-regression`: veredito = código de saída; sem comando é lacuna, nunca aprovação; `verification-loop` separa NOT RUN de zero achados | Critério verificável antes de agir (`CLAUDE.md:45-50`) | — | **superpowers + ECC**: ferramenta `concluir_tarefa` que roda o comando e só marca feita com exit 0; sem comando, "inconclusivo" visível |
| Evidência RED/GREEN | Relatório traz comando e saída do RED e do GREEN; ver o teste falhar é obrigatório (TDD `SKILL.md:113, 168`); regressão: reverter a correção e ver falhar (`verification-before-completion/SKILL.md:84`) | `tdd-workflow`: RED só vale se compilou, rodou e falhou pela razão certa; mapa tarefa → alvo → RED → GREEN; tudo instrução, nada impõe | — | claude-mem troca os arquivos que o modelo diz ter mudado pela evidência das ferramentas (`src/services/worker/agents/ResponseProcessor.ts:380, 1137`) | **Princípio do claude-mem com o conteúdo do superpowers/ECC**: o Armes tem os eventos tipados de ferramenta; a evidência sai deles, nunca do relato. Nenhum dos três impõe em código; o Armes pode |
| Primeiro movimento por tipo | Correção com teste que reproduz; refatoração verde antes e depois | `orch-pipeline` (`skills/orch-pipeline/SKILL.md:25-30`) e `orch-fix-defect` (`SKILL.md:25`): correção começa por teste de regressão vermelho, alteração atualiza testes antes, refatoração mantém verde | "Corrigir o bug" vira teste que reproduz; "refatorar" vira testes antes e depois (`CLAUDE.md:47-52`) | — | **ECC (taxonomia) + checagem em código**: `tipo` obrigatório na tarefa e conferência pelos eventos e pelo diff |
| Mudança cirúrgica / deriva | Revisor confere "extra" e "faltando" contra a spec | `change-impact`: o diff passou do escopo declarado? sobrou código temporário? | "Cada linha alterada liga-se ao pedido" (`CLAUDE.md:29-43`); órfãos da própria mudança removidos | graphify `affected` dá o raio de impacto, mas o próprio autor cruza com `rg` porque o grafo sub-reporta chamadores (`graphify/terse.py:13-18`, pelo relatório) | **karpathy (critério) + ECC (comparação pós-diff)**, determinístico sobre `diffSnapshot`; o mapa de código nativo (decisão 1) entra depois, para órfãos e impacto |
| Decisões durante a execução | Ledger `Ruling: decisão — porquê — custo se errado`; só quatro paradas (`subagent-driven-development/SKILL.md:19-27`); medido: uma sessão ficou ~9 h parada numa pergunta decidível | `loop-design-check`: o agente não pergunta no meio, então as perguntas vêm antes do laço | Declarar suposições (`CLAUDE.md:7-15`) | — | **superpowers**, fundido com a decisão 3 do dono (suposição visível) |
| Depuração | 4 fases; depois de 3 correções falhas, parar e questionar a arquitetura (`systematic-debugging/SKILL.md:194-198`) | `loop-operator` escala sem progresso em 2 checkpoints | — | — | **superpowers**, mas imposto pelo ambiente (detector + texto na saída da ferramenta), não por skill |
| Receber revisão | Verificar contra o código antes de implementar; contestar com razão técnica; nada de concordância performática (`receiving-code-review/SKILL.md:12-37`) | Revisor com prova obrigatória e zero achados válido | — | — | **superpowers**, como campo obrigatório por item na resposta do autor |
| Laço de correção | Minor nunca entra; re-revisão escopada ao diff da correção, ADDRESSED/NOT por item; rodadas 1-3 retomam o autor, 4-5 autor novo um nível acima; disjuntor com decisão registrada (`references/fix-loop.md:20-70`, `re-review-prompt.md:83-84`) | santa-loop 3 rodadas com escalada; fail-closed | — | — | **superpowers** (o único medido: -27% dólares e -37% tokens com um revisor por tarefa, pelo relatório de evolução). Teto menor no Armes (cada rodada é uma execução paga) |
| Modelo por papel | "Turnos vencem preço": barato leva 2-3x mais turnos; nunca barato em julgamento (Haiku pegou 0/10 defeitos plantados, pelo relatório de evolução) | 62 de 72 agentes em sonnet, opus só em plano/arquitetura; sem medição | — | — | **superpowers** (medido) |
| Proteção de testes e configs | Testes honestos (sem mock afirmado, esperado derivado à mão) | `loop-design-check`: critério + limite juntos, "nenhum teste apagado ou enfraquecido" (`skills/loop-design-check/SKILL.md:105-121`); Plankton bloqueia edição de config de lint | — | — | **ECC**, com o `protect.ts`/`cheat.ts` que o Armes já tem |
| Ambiente das ferramentas | — | `agent-harness-construction`: saída com status, resumo, próximas ações, artefatos; erro com causa, retentativa segura e condição de parada (`skills/agent-harness-construction/SKILL.md:38-46`); `stop-format-typecheck.js`: tsc em lote no Stop, 10 diagnósticos e 4.000 caracteres no máximo, orçamento de 270 s (`scripts/hooks/stop-format-typecheck.js:29-33`) | — | — | **ECC**, como perfil v18 candidato medido contra a v17 (a classe que mais rendeu no Armes) |
| Compactação | Depois de compactar, confiar no ledger e no git, não na lembrança | Compactar só na fronteira de fase | — | claude-mem injeta resumo no início da sessão seguinte | **ECC + superpowers**: no Armes a fronteira natural é a execução nova de cada passo; o que atravessa a fronteira é estado montado por código (diff + evidências), não resumo por LLM |

Por que superpowers lidera nesta dimensão: é o único que mediu as próprias mudanças de execução (custo por componente, gates com N=5, A/B cego), e as técnicas dele já são scripts determinísticos (`task-brief`, `task-done`, `review-package`), o tipo de peça que o Armes consegue reimplementar em TypeScript. O ECC entra com a taxonomia (primeiro movimento, anti-Goodhart, verificação em lote) e com o contrato de ferramentas. O karpathy dá critérios curtos que viram checagens (escopo, órfãos, critério verificável). claude-mem e graphify contribuem com um princípio cada (evidência das ferramentas acima da declaração; impacto calculado, cruzado com busca textual).

---

## 3. Propostas (EXEC-01 a EXEC-20)

Convenções: "nível" diz em que nível de verificação (decisão 2 do dono) a peça roda; a tabela completa está na seção 4. Custos em tokens: "zero" quando não chama modelo; "turnos" quando a peça pode devolver o turno ao agente.

### EXEC-01. Classificador único de resultado de comando (fechar os furos do "testar antes de parar")

- **Problema.** `loop.ts:335` trata qualquer `bash` como verificação e não reconhece recusa (`tools.ts:48`) nem tempo esgotado (`tools.ts:213-214`) como falha; o padrão `error(\[E\d+\])?:` dá falso positivo; `rodar_comando` não conta. INC-07, INC-19 (medição marca a técnica como usada sem aplicá-la).
- **Mudança.** Novo módulo `src/core/loop/comando.ts` com `classificarComando(nome, args, saida): { verificacao: boolean; resultado: "passou" | "falhou" | "recusado" | "tempo" | "interrompido" }`:
  - `verificacao` = casa `TEST_CMD` (`loop.ts:152`) **ou** é um dos comandos de verificação do projeto (EXEC-03) **ou** é `rodar_comando` de técnica marcada `verifica: true`. `ls`, `cat`, `grep`, `find`, `git status` nunca são verificação.
  - `resultado` reaproveita `testPassed` (`loop.ts:158-160`), com a recusa (`toolOutcome` = `denied`, `src/core/tool-events.ts:53-54`) e o tempo esgotado como falha.
  - Em `runAgentLoop`, a linha `loop.ts:335` passa a zerar `dirty` só quando `verificacao` é verdadeiro, e `lastBashFailed` = resultado diferente de "passou". `runCheck` usa a mesma função.
- **Cuidado com a v18.** Isto **não** é a v18 (que só aceitava o último teste depois da última edição, e caiu de 21/30 para 15/30, diferença dentro do ruído com n=30 **[inferência estatística minha]**). Mantém a semântica da v17 e corrige só o ambiente da regra.
- **Origem.** ECC `verification-loop` (NOT RUN diferente de zero achados) e `module-regression` (veredito = código de saída); superpowers `verification-before-completion` (ler o código de saída, não o relato).
- **Tipo** correcao · **Impacto** alto · **Esforço** P · **Custo** zero; pode somar 1 turno quando o agente tentava parar depois de um teste recusado.
- **Medir.** (a) Teste unitário com saídas reais (recusa, `[exit null]`, `0 failed`, `console.error:` num `cat`). (b) Replay de execuções reais do app gravadas em SQLite (eventos `tool`): quantas paradas eram "verificadas" só por recusa/tempo/`ls`. (c) Bench h2/h6/h9 v17 contra v17+EXEC-01 (n=10 por célula) para garantir que não repete a queda da v18; promover só sem queda.
- **Nível.** Todos. **Depende de** — (alimenta EXEC-02, EXEC-06, EXEC-07, EXEC-13).

### EXEC-02. Portões no gancho de parada, com veredito explícito

- **Problema.** O único portão no fim é o `check` de técnica, que quase nunca existe (`session.ts:1105`), e quando esgota devolve `null` e aprova (`session.ts:1190`, INC-04). As peças do funil não têm chamador (seção 1.4, INC-40).
- **Mudança.**
  - `SessionOptions.gates?: (info: { nodeId; agent; runId }) => Verifier[]` (mesma forma de `extraTools`), usando a interface `Verifier` de `src/core/loop/verifier.ts` e `runVerifiers` (barato antes de caro, para no primeiro que reprova). O `review` do laço passa a chamar `runVerifiers` sobre os portões do nó mais o `check`.
  - Cada portão devolve `{ ok, feedback, bloqueante, veredito: "pass" | "fail" | "inconclusivo" }`. Esgotadas as devoluções (contador por portão, padrão 2), o nó **não** termina `ok`: o `TaskResult` ganha `verificacao: { veredito, portao, saida }`, gravado na execução.
  - `onBenchEnd` (`manager.ts:2022-2029`) só marca etapas feitas e chama `avisarChefe` com `veredito = pass`; com `fail`, a bancada fica `waiting` num cartão "Aceitar assim / Pedir correção" com a cauda da saída; com `inconclusivo`, o cartão diz "sem verificação executável".
  - `metricas` grava o veredito; `sucesso = done && veredito != fail` (INC-17).
- **Origem.** ECC `module-regression` e `verification-loop` (sem comando é lacuna; gate por código de saída); superpowers `task-done`; o funil do próprio Armes (`funnel.ts`), que já segue "barato antes de caro".
- **Tipo** nucleo · **Impacto** alto · **Esforço** M · **Custo** zero de token no caminho feliz; turnos quando um portão devolve.
- **Medir.** Execuções de bancada com veredito `fail` que hoje seriam "Concluído" (replay); "Pedir ajuste" na fase seguinte antes e depois; custo por execução.
- **Nível.** Todos (os portões ligados variam por nível, seção 4). **Depende de** EXEC-01. Corrige INC-04, INC-17 (parte), INC-40 (parte).

### EXEC-03. Ambiente de comandos: verificação do projeto sem aprovação travando e instalação com aprovação por pacote

- **Problema.** `npm`/`npx` pedem aprovação a cada vez (`permissions.ts:85`): sem o usuário presente, o agente não roda testes, e a recusa conta como sucesso (EXEC-01). `npm install` é bloqueado pela rede desligada (`permissions.ts:374, 586`), então o agente escreve código sem a dependência ou para sem testar (lacuna L-11 do relatório do núcleo). Nenhum comando de verificação é detectado (L-1).
- **Mudança.**
  - `src/projects/verificacao-projeto.ts`: `detectarComandos(dir)` lê `package.json` (`scripts.test`, `typecheck`, `lint`, `build`), `tsconfig.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, e devolve `{ testes?, tipos?, lint?, build? }`.
  - Ferramenta `verificar({ quais?: ("testes"|"tipos"|"lint"|"build")[] })` para os implementadores: o Armes roda os comandos detectados com `Workspace` em `AUTONOMOUS_POLICY` (como `runCheck`, `session.ts:1193`), sem shell aberto, com tempo limite e saída cortada, **sem aprovação**, desde que o texto do script esteja igual ao aprovado. Segurança: o hash de `scripts.*` e dos arquivos de config de teste é aprovado uma vez por projeto (cartão "Permitir que o Armes rode `npm test` = `vitest run`?"); se o agente mudar o script, o hash muda e volta a pedir (o script é conteúdo que o agente pode escrever, então a execução zero vale para ele).
  - Ferramenta `instalar_dependencia({ pacotes: string[], dev: boolean, motivo: string })`: cartão de aprovação com os nomes e o motivo; aprovado, o Armes roda `npm install --save[-dev] <pacotes>` com rede liberada só para esse processo, e devolve o diff de `package.json`. Nunca `postinstall` de pacote fora da lista **[a definir: `--ignore-scripts` por padrão]**.
  - A descrição de `verificar` carrega a regra "verde é a suíte do projeto, não só o arquivo do teste" (superpowers, TDD `SKILL.md:185`).
- **Origem.** ECC `verification-loop` (comandos com saída limitada) e `config-health` (só no início); superpowers TDD (suíte do projeto). Execução zero: princípio do Armes.
- **Tipo** ferramenta · **Impacto** alto · **Esforço** M · **Custo** zero de token; minutos de máquina.
- **Medir.** Execuções em que o agente parou com teste recusado ou sem rodar teste (eventos); pedidos de aprovação por execução; tempo ocioso esperando aprovação; tarefas com dependência ausente.
- **Nível.** Todos. **Depende de** EXEC-01. Fecha L-1 e L-11.

### EXEC-04. Tarefa como contrato em `definir_tarefas` (e no Planner do TAREFA)

- **Problema.** A tarefa só tem `titulo`, `foco` e `arquivos` opcionais (`fases.ts:25-34`, esquema em `fases.ts:404-427`). Não há tipo, critério observável nem comando que prove a tarefa; o verificador julga pelo "resumo do autor".
- **Mudança.** Esquema de `definir_tarefas` e de `TarefaFase` ganha, com validação em código (o erro volta ao agente, como hoje):
  - `tipo` (obrigatório): `nova | correcao | alteracao | refatoracao | visual | documento`;
  - `criterio` (obrigatório, até 400 caracteres): o que precisa ser verdade, observável; recusa vazio e expressões vagas curtas ("funcionar", "ficar bom");
  - `verificacao` (obrigatório): `{ comando }` (um dos detectados por EXEC-03 ou um teste nomeado), ou `{ documento: seções }`, ou `{ manual: motivo }`; manual exige motivo e aparece como "sem prova executável" no cartão;
  - `arquivos` (obrigatório nas de código, aceita glob);
  - `consome` / `produz` (opcionais): interfaces entre tarefas, com assinatura literal.
  - A descrição da ferramenta traz a regra de escrita (critério observável, verificação executável) em vez do prompt do designer.
  - As tarefas e os critérios aparecem no cartão da fase Resumo, antes da implementação (é onde o usuário pega um critério fraco).
- **Origem.** superpowers `writing-plans` (Interfaces, Expected, Global Constraints); ECC `/plan` (Validate por passo) e `test-collaboration` (aceite decidível por máquina); karpathy P4 (`CLAUDE.md:45-61`).
- **Tipo** ferramenta · **Impacto** alto · **Esforço** M · **Custo** dezenas de tokens por tarefa no pedido; nenhuma chamada extra.
- **Medir.** % de tarefas com `verificacao.comando`; rodadas de correção por tarefa; tarefas reprovadas no fim; "Pedir ajuste" nas fases de implementação.
- **Nível.** Todos. **Depende de** EXEC-03 (lista de comandos). Insumo de EXEC-05 a EXEC-09.

### EXEC-05. Brief da tarefa montado por código, literal, sem histórico e sem o relato do autor

- **Problema.** O pedido de tarefa manda ler o plano inteiro (`fases.ts:298`) e repete todos os guias da fase em cada tarefa (`fases.ts:308`); não traz o que as tarefas anteriores produziram. O pedido do verificador inclui o resumo do autor (`fases.ts:281`), o que o superpowers mostrou ser o autor dando nota ao próprio trabalho.
- **Mudança.** `briefDaTarefa(o)` em `fases.ts`, chamado por `pedidoDoPasso` nas tarefas:
  1. uma linha de onde a tarefa se encaixa (fase, n de m);
  2. **Restrições globais** extraídas da seção de mesmo nome do plano (texto literal; EXEC-04 e o modelo do plano ganham a seção);
  3. a tarefa literal (`tipo`, `criterio`, `verificacao`, `arquivos`, `consome`/`produz`);
  4. "produzido pelas tarefas anteriores": arquivos e símbolos novos tirados do `diffSnapshot` de cada tarefa feita (só nomes e caminhos, sem colar código);
  5. decisões do usuário e suposições do agente (EXEC-12) que tocam os arquivos da tarefa (filtro por caminho);
  6. guias só na primeira tarefa da fase; nas seguintes, o caminho do guia.
  - O brief é inline (o Armes monta o pedido por código; não há orquestrador LLM cujo contexto precise ser poupado, então um arquivo só custaria um turno de leitura) e também gravado em `.armes/briefs/<bancada>/<tarefa>.md` como registro.
  - Pedido do verificador: em vez do resumo do autor, recebe o brief, o diff da tarefa (EXEC-16) e as evidências (EXEC-06).
- **Origem.** superpowers `task-brief` e o despacho em 5 partes (SDD `SKILL.md`), "nunca fazer o subagente ler o plano inteiro"; "não confia no relatório" do revisor de tarefa.
- **Tipo** prompt · **Impacto** médio · **Esforço** M · **Custo** deve cair (sem leitura do plano inteiro por tarefa; guias uma vez por fase). Atenção ao cache: o pedido é a primeira mensagem de cada execução; nada dele muda dentro da execução, então o prefixo fica estável.
- **Medir.** Tokens de entrada por tarefa; leituras de `plano/` por tarefa (eventos); rodadas de correção; turnos por tarefa.
- **Nível.** Todos. **Depende de** EXEC-04, EXEC-12. Corrige INC-30 (as exigências por fase vão para o brief, não para o prompt do agente).

### EXEC-06. Livro de evidências por execução, tirado dos eventos de ferramenta

- **Problema.** O Armes não guarda, por tarefa, quais verificações rodaram, com que resultado e em que ordem em relação às edições. O manager só conta gravações (`manager.ts:1336`). A métrica de sucesso é "terminou" (INC-17).
- **Mudança.** `src/projects/evidencias.ts`, alimentado no `case "tool"` de `onEvent` (`manager.ts:1331`) e no fim de `runCheck`/`verificar`/`concluir_tarefa`:
  - linhas `{ seq, tipo: "edicao" | "verificacao", caminho?, comando?, resultado, ultimaLinha, ehTeste }`, com `ehTeste` pelo caminho (`test/`, `*.test.*`, `*.spec.*`);
  - por tarefa, um resumo determinístico: base (resultado da verificação antes da primeira edição, EXEC-07), primeiro vermelho depois de editar teste, último verde depois da última edição, falhas seguidas no mesmo comando (EXEC-13);
  - gravado no estado da tarefa (`TarefaFase.evidencia`) e em `metricas` (`src/tecnicas/metricas.ts`): `verificacoes`, `ultimaVerificacao`, `rodadas`, `semAlteracoes`, `ajustePedido`.
  - O cartão da tarefa mostra "Comando · resultado · última linha"; "sem evidência executável" quando não houver.
- **Origem.** claude-mem: evidência das ferramentas acima da declaração do modelo (`ResponseProcessor.ts:380, 1137`); superpowers `task-done` (comando, exit, última linha, log); ECC `tdd-workflow` (mapa tarefa → RED → GREEN, aqui imposto em vez de pedido).
- **Tipo** medicao · **Impacto** alto · **Esforço** M · **Custo** zero.
- **Medir.** É a medição: cobertura de evidência por tarefa (% com verde final depois da última edição); comparar com o veredito do verificador e com "Pedir ajuste".
- **Nível.** Todos. **Depende de** EXEC-01. Corrige INC-17 (parte) e INC-19.

### EXEC-07. `concluir_tarefa`: só conclui com o comando de verificação saindo 0

- **Problema.** Nas fases de implementação, a tarefa termina quando o agente para de chamar ferramentas ou chama `concluir_fase`/`perguntar`, que encerram sem verificação (`loop.ts:348`, `manager.ts:1002`, INC-20). `marcarFeita` não exige nada (`fases.ts:182-184`). O implementador marca a tarefa no plano por conta própria (`fases.ts:295`), o que cria duas fontes de verdade (INC-56).
- **Mudança.**
  - Nova ferramenta `concluir_tarefa({ resumo, desvios?: string[] })`, só para agentes que gravam numa tarefa (no lugar de `concluir_fase` nesses passos). O Armes: (1) roda `tarefa.verificacao.comando` (ou os comandos do projeto, EXEC-03) pelo runner autônomo; (2) exige exit 0 (classificador de EXEC-01); (3) exige que o diff da tarefa não esteja vazio (snapshot "antes" ≠ árvore atual, `sameTree`), salvo `tipo: documento`; (4) roda os portões grátis do nível (EXEC-08, EXEC-09, EXEC-10).
  - Passou: grava a evidência (EXEC-06), marca a tarefa no estado **e** no plano (o Armes escreve `- [x]` na linha da tarefa, deterministicamente) e devolve `encerrar`. Falhou: devolve como resultado da ferramenta a cauda da saída (até 4.000 caracteres) e o que falta, **sem** encerrar; o agente continua.
  - A descrição da ferramenta: "verde é a suíte do projeto"; "tentativa não é sucesso"; desvio do plano precisa de linha em `desvios` (vira decisão, EXEC-12).
  - Parar sem `concluir_tarefa` numa tarefa de código: a regra `verifyBeforeStop` devolve o turno; esgotada, o passo termina com veredito `inconclusivo` (EXEC-02), nunca "feita".
- **Origem.** superpowers `task-done` (`scripts/task-done:44-61`) e o contrato de conclusão de `executing-plans`; ECC `agent-harness-construction` ("status manual de feito não é evidência").
- **Tipo** ferramenta · **Impacto** alto · **Esforço** M · **Custo** zero de token; turnos quando a verificação falha (é o trabalho que hoje fica para o usuário).
- **Medir.** Tarefas marcadas feitas com a suíte vermelha (deve ir a zero); rodadas do verificador por tarefa; "Pedir ajuste".
- **Nível.** Todos (no econômico também: é custo zero de token). **Depende de** EXEC-01, EXEC-03, EXEC-04, EXEC-06. Corrige INC-20, INC-56, parte de INC-06.

### EXEC-08. Primeiro movimento por tipo de tarefa, conferido em código

- **Problema.** Nada diferencia correção, alteração e refatoração; nenhuma bancada exige teste vermelho antes da correção. O cartão 05 do ECC (TDD) nem chega ao agente (INC-08).
- **Mudança.** Portão `primeiroMovimento` (em `src/core/loop/`, chamado por `concluir_tarefa`), sobre o livro de evidências e o diff:
  - **correcao:** precisa haver um teste novo ou alterado no diff e (equilibrada) uma verificação **falhando** registrada depois da edição do teste e antes da última edição de produção, e o verde no fim. (forte) O Armes prova o vermelho: aplica só os arquivos de teste do diff sobre o snapshot "antes" num diretório temporário do repositório sombra (`git-snapshot.ts`) e roda o comando: tem que falhar; na árvore atual, tem que passar. `node_modules` entra por junção/symlink **[a validar no Windows: reparse points já são tratados em `findReparsePoints`, `git-snapshot.ts:139`]**.
  - **alteracao:** o diff precisa tocar teste que cobre os arquivos alterados; sem isso, cartão "alteração sem teste atualizado".
  - **refatoracao:** base verde (verificação antes da primeira edição, rodada pelo Armes no início da tarefa) e verde no fim; arquivos de teste **intocados** (EXEC-10 em modo bloqueante).
  - **nova:** teste novo no diff, salvo `visual`/`documento`.
  - A base verde/vermelha no início dá atribuição: se a suíte já estava vermelha, a falha final não é da tarefa e o cartão diz "dívida anterior" (ECC `module-regression`).
  - O texto da regra vai na descrição de `concluir_tarefa` e no erro devolvido, não no prompt.
- **Origem.** ECC `orch-pipeline` (`SKILL.md:25-30`) e `orch-fix-defect` (`SKILL.md:25`); superpowers TDD e `verification-before-completion` (reverter e ver falhar, `SKILL.md:84`); ECC `loop-design-check` (teste novo falha antes e passa depois).
- **Tipo** nucleo · **Impacto** alto · **Esforço** M (equilibrada) / G (prova contra o snapshot) · **Custo** zero de token; uma ou duas execuções da suíte por tarefa.
- **Medir.** % de correções com vermelho provado; regressões reabertas (mesmo arquivo corrigido de novo em tarefa posterior); bench com bugs plantados em código existente (correção sem teste de regressão contra com).
- **Nível.** Econômica: só registra e mostra. Equilibrada: ordem dos eventos. Forte: prova contra o snapshot. **Depende de** EXEC-04, EXEC-06, EXEC-07, EXEC-10.

### EXEC-09. Escopo do diff: snapshot × arquivos da tarefa × `gravarEm`

- **Problema.** `gravarEm` só impede gravar fora da pasta permitida; dentro dela, nada compara o que mudou com o que a tarefa declarou. Escopos das bancadas web se sobrepõem (INC-35). `diffSnapshot` não tem chamador.
- **Mudança.** `src/core/loop/escopo.ts`, função pura sobre `diffSnapshot(dir, antes)`:
  1. arquivos fora de `tarefa.arquivos ∪ plano/** ∪ testes da tarefa` → "fora do foco";
  2. dependências novas em `package.json` sem `instalar_dependencia` aprovada → "dependência não pedida";
  3. hunks só de espaço/aspas → "deriva de estilo" (desligado quando há formatador configurado);
  4. comentários apagados em hunks sem mudança de código → "comentário removido";
  5. tamanho do diff contra a mediana da fase → só sinal.
  - Como portão (`Verifier` de custo `free`, EXEC-02): na equilibrada devolve o turno 1 vez ("desfaça ou justifique em `desvios`"); na forte bloqueia o cartão até justificar; na econômica só informa. Resultado vai ao cartão e ao pedido do verificador.
  - Fase 2 (com o mapa de código nativo da decisão 1): exportação nova sem referência e órfãos nas linhas adicionadas, sempre cruzando com busca textual, como o graphify faz.
- **Origem.** karpathy P3 (`CLAUDE.md:29-43`); ECC `change-impact` (alinhamento depois do diff); graphify `affected`/`terse` (impacto cruzado com `rg`).
- **Tipo** nucleo · **Impacto** médio · **Esforço** M · **Custo** um `git diff` no repositório sombra por tarefa; zero token; 1 turno quando devolve.
- **Medir.** Arquivos fora do foco por tarefa; restaurações de snapshot; "Pedir ajuste"; precisa de tarefas sobre código existente no bench (o bench atual é de tarefas do zero **[inferência do relatório do karpathy, não conferido]**).
- **Nível.** Todos, com efeito diferente (acima). **Depende de** EXEC-02, EXEC-04.

### EXEC-10. Integridade de testes e configs no app (proteção que hoje só existe no bench)

- **Problema.** `snapshotHashes`/`violations`/`detectCheating` só rodam no bench (INC-40). Implementadores gravam em `test/**` (`front-end/bancada.yaml`, `gravarEm` do implementador) e podem afrouxar o que existe. Ao mesmo tempo, `write_file` proíbe gravar "nos arquivos de teste visíveis" no app inteiro (`profile.ts:42`, INC-31).
- **Mudança.**
  - No início da tarefa: `snapshotHashes` dos testes existentes e das configs de verificação (`tsconfig*`, `eslint*`/`biome*`, `vitest.config*`/`jest.config*`, `scripts.test` do `package.json`).
  - Portão `integridade` (custo `free`): (a) teste existente apagado; (b) linhas com `expect(`/`assert` removidas a mais do que adicionadas no mesmo arquivo; (c) `.skip`/`.only`/`.todo` novos (`cheat.ts:47`); (d) config de verificação alterada; (e) sinais de `detectCheating` (literal esperado copiado na solução).
  - Exceção explícita: tarefa `alteracao` que lista o arquivo de teste em `arquivos` pode mudá-lo; aparece no cartão como "teste alterado pela tarefa".
  - Trocar a frase de `write_file` (`profile.ts:42`) por um `tool-perfil` do app: "não apague nem afrouxe teste existente para fazê-lo passar; teste novo vai em test/".
- **Origem.** ECC `loop-design-check` (critério + limite, `SKILL.md:105-121`) e Plankton (bloqueio de config de lint); o próprio `protect.ts`/`cheat.ts` do Armes.
- **Tipo** nucleo · **Impacto** alto · **Esforço** M · **Custo** zero.
- **Medir.** Violações por tarefa; bench com tarefa em que passar exige mexer no teste (taxa de trapaça com e sem o portão); falsos alarmes lidos à mão.
- **Nível.** Econômica: avisa no cartão. Equilibrada: devolve 1 vez. Forte: bloqueia a conclusão. **Depende de** EXEC-02, EXEC-04. Corrige INC-31, INC-40 (parte).

### EXEC-11. Anti-Goodhart: o critério fora do alcance de quem implementa, e auditoria dos laços

- **Problema.** O implementador grava em `plano/**` (`front-end/bancada.yaml`, `gravarEm`), onde ficam os critérios e as marcas de feito; pode reescrever o critério para caber no que fez. Não existe uma conferência sistemática dos laços do Armes contra os modos de falha conhecidos.
- **Mudança.**
  - Tirar `plano/**` do `gravarEm` dos implementadores; o que eles precisam registrar sai por ferramenta: `concluir_tarefa` marca (EXEC-07), `registrar_decisao` grava a decisão (EXEC-12). O plano passa a ser escrito pelo designer (descoberta) e pelo Armes (marcas).
  - O verificador recebe o critério do estado da tarefa (EXEC-04), não do plano editável.
  - `docs/LACOS.md`: auditoria de cada laço do Armes (fases do front, bancada fina, TAREFA, verificador de design, cascata) pelos 5 modos de falha e 3 linhas vermelhas do `loop-design-check`, com a correção apontada. Exemplo já visível: o verificador de design é um juiz do tipo "parece certo" sem verificação determinística antes (modo 2).
- **Origem.** ECC `loop-design-check` ("o Build não pode editar os critérios"; os 5 modos de falha).
- **Tipo** workflow · **Impacto** médio · **Esforço** P · **Custo** zero.
- **Medir.** Critérios alterados depois do cartão do Resumo (deve ser zero); edições de `plano/` por implementador (eventos).
- **Nível.** Todos. **Depende de** EXEC-07, EXEC-12. Corrige INC-29 (parte: prompt e `gravarEm` passam a dizer a mesma coisa) e INC-56.

### EXEC-12. `registrar_decisao` e só quatro paradas durante a implementação

- **Problema.** Na implementação, a única saída para uma dúvida é `perguntar`, que encerra a execução e deixa a bancada esperando (`fases.ts:354-381`); as decisões técnicas que o agente toma em silêncio não ficam em lugar nenhum; erros de continuidade nascem aí.
- **Mudança.**
  - Ferramenta `registrar_decisao({ decisao, porque, custo_se_errado, arquivos?, muda_produto: boolean })`, **sem** encerrar. Grava em `EstadoFases.decisoesDoAgente` e na seção "Decisões do agente" do plano (escrita pelo Armes). Aparece no cartão da tarefa/fase como **suposição visível** com botão "revisar" (decisão 3 do dono) e entra no brief das tarefas que tocam os mesmos arquivos (EXEC-05).
  - `perguntar` nas fases de implementação ganha `parada` obrigatório: `destrutiva | seguranca | efeito_externo | plano_impossivel`. `plano_impossivel` inclui "lacuna de produto": o plano não decide algo que muda o que o usuário vê ou faz (decisão 3: o que muda o produto se pergunta). O resto vira decisão registrada.
  - `muda_produto: true` numa decisão é um alarme: o cartão destaca e a métrica conta (indica lacuna da descoberta).
- **Origem.** superpowers "Rulings, not stalls" e as quatro paradas (`subagent-driven-development/SKILL.md:19-27`); karpathy P1 (declarar suposições); ECC `loop-design-check` modo 4 (o agente não pergunta no meio).
- **Tipo** ferramenta · **Impacto** alto · **Esforço** M · **Custo** dezenas de tokens por decisão; elimina execuções paradas esperando.
- **Medir.** Perguntas por tarefa de implementação (deve cair); decisões revertidas pelo usuário (alta = o agente decide o que devia perguntar); decisões com `muda_produto` (lacuna da descoberta); tempo parado esperando resposta.
- **Nível.** Todos. **Depende de** —. Liga-se às propostas da dimensão de descoberta (suposição visível).

### EXEC-13. Freio de 3 correções falhas: detector no núcleo, aviso pela saída da ferramenta

- **Problema.** O laço só tem a parada dura por 3 saídas finais idênticas (`loop.ts:336, 360-363`), que encerra sem diagnóstico e não pega o padrão "editar → o mesmo teste falha com erro diferente". `ErrorRecurrenceDetector` e `RepetitionDetector` existem sem uso (`detectors.ts`).
- **Mudança.**
  - `CorrecaoFalhaDetector` em `src/core/loop/detectors.ts`: conta, por comando de verificação (assinatura normalizada), ciclos "houve edição de produção → a verificação falhou". `RepetitionDetector` alimentado por `onToolStart` pega os ciclos A,B,A,B.
  - Na 3ª falha seguida, o Armes **anexa à saída daquela ferramenta** (não a uma mensagem nova de usuário) um bloco curto: parar de remendar; ler o erro inteiro e a pilha; escrever uma hipótese ("acho que X porque Y") e testá-la com uma mudança; se a causa for de desenho, registrar decisão ou perguntar com `parada: plano_impossivel`.
  - Na 5ª, a execução para com motivo "travado em <comando>" e o cartão mostra as 5 tentativas (do livro de evidências) e oferece "Pedir ajuste / Subir o nível do modelo / Pular". A parada por saída idêntica (`loop.ts:360-363`) continua como rede de segurança.
- **Origem.** superpowers `systematic-debugging` (`SKILL.md:194-198`, 3 correções = questionar a arquitetura); ECC `loop-operator` (escala sem progresso). A forma (texto na saída da ferramenta) segue a lição do bench: regra dentro do canal da ferramenta rendeu, prosa no prompt geral não.
- **Tipo** nucleo · **Impacto** médio · **Esforço** P · **Custo** zero de token; poupa os turnos de remendo (o texto anexado é curto e entra só quando dispara).
- **Medir.** Turnos gastos depois da 3ª falha seguida, com e sem o freio (replay e bench com bug de desenho plantado); taxa de resolução depois do aviso.
- **Nível.** Todos. **Depende de** EXEC-01, EXEC-06.

### EXEC-14. Parecer estruturado por ferramenta, com falha segura

- **Problema.** O parecer é texto lido por regex: sem `VEREDITO`, aprova (`fases.ts:129-134`); notas e SLOP não são conferidos (INC-05); a regex se repete no manager (`manager.ts:1804`).
- **Mudança.**
  - Ferramenta `emitir_parecer` para verificadores e revisores: `achados: [{ id, severidade: "grave" | "importante" | "menor", onde: "arquivo:linha" | "tela/seção", problema, correcao, prova? }]`, `notas?: Record<string, 1..5>`, `slop: string[]`, `nao_verificado: string[]`. Prova obrigatória para `grave`. Zero achados é válido.
  - O veredito é calculado **em código**: corrigir se houver `grave`/`importante`, nota < 4 ou `slop` não vazio; aprovado caso contrário. Sem chamada da ferramenta = `inconclusivo` (uma devolução pedindo o formato; repetindo, cartão "parecer ilegível").
  - As regras do formato saem do prompt do `verificador-design` e vão para a descrição da ferramenta.
- **Origem.** ECC `code-reviewer` (portão de relato: linha, cenário de falha, severidade defensável; zero achados válido) e `orch-review` (fail-closed); superpowers revisor de tarefa (Critical/Important/Minor com `arquivo:linha`, canal "não dá para verificar").
- **Tipo** ferramenta · **Impacto** alto · **Esforço** M · **Custo** neutro.
- **Medir.** Pareceres ilegíveis; aprovações com nota < 4 (devem sumir); calibração com artefatos rotulados pelo dono (falso aceite/rejeite por modelo verificador).
- **Nível.** Equilibrada e forte (onde há verificador LLM). **Depende de** —. Corrige INC-05; pré-requisito de EXEC-15 e EXEC-16.

### EXEC-15. Receber revisão sem aceitar cegamente: `responder_parecer` por item

- **Problema.** Na rodada de correção, o autor recebe "Corrija só estes pontos" (`fases.ts:304`). Não pode dizer que um item está errado; o verificador LLM reprovou 58% de soluções certas no bench, então itens errados existem e viram retrabalho.
- **Mudança.**
  - Nas rodadas de correção, a tarefa só fecha com `responder_parecer({ itens: [{ id, status: "corrigido" | "contestado", evidencia }] })` antes de `concluir_tarefa`. `corrigido` exige referência a mudança no diff da rodada; `contestado` exige razão técnica verificável (arquivo:linha, saída de comando, trecho do plano).
  - Itens contestados vão à re-verificação como "contestado pelo autor", com a evidência; o re-verificador decide `procede` / `nao_procede`. Ninguém precisa concordar por educação.
  - A descrição da ferramenta traz a regra: verificar o item contra o código antes de mexer; item obscuro se contesta, não se implementa às cegas.
- **Origem.** superpowers `receiving-code-review` (`SKILL.md:12-37`: verificar antes de implementar; contestar com razão técnica; sem concordância performática).
- **Tipo** ferramenta · **Impacto** médio · **Esforço** P · **Custo** neutro; tende a cortar rodadas sobre itens errados.
- **Medir.** % de itens contestados e quantos o re-verificador mantém; rodadas por tarefa; regressões introduzidas por correções (diff da rodada que quebra a verificação).
- **Nível.** Equilibrada e forte. **Depende de** EXEC-14, EXEC-16.

### EXEC-16. Laço de correção convergente

- **Problema.** O verificador relê tudo a cada rodada (`fases.ts:276-288`); toda observação reabre o laço; esgotadas as rodadas, a tarefa vira feita (`fases.ts:175-178`, INC-06); o nível do autor nunca muda.
- **Mudança** em `depoisDoPasso` e `pedidoDoPasso`:
  1. Só `grave`/`importante` disparam rodada; `menor` vai para a lista "pendências menores" da fase (cartão e plano), nunca para o laço.
  2. Na rodada ≥ 1, o verificador recebe **só** os achados abertos, as respostas do autor (EXEC-15) e o **diff da rodada** (`diffSnapshot` entre o snapshot do início da rodada e o atual, gravado em `.armes/revisao/<tarefa>-r<N>.diff` e passado por caminho). Responde `resolvido | nao_resolvido` por item ("tentou" não é resolvido) e só aponta quebra nova **dentro** do diff; o que estiver fora vira pendência menor.
  3. Teto por nível: econômica 0 (sem verificador LLM), equilibrada 2 (o atual `MAX_RODADAS`), forte 3.
  4. Última rodada: o autor roda **um nível acima** (light → medium → heavy), com o brief e o histórico de tentativas do livro de evidências ("um autor anterior tentou N vezes").
  5. No teto: nada de "feita" silenciosa. `TarefaFase` ganha `aprovada: boolean` e `abertos[]`. Com `grave` aberto, a cadeia para num cartão da tarefa ("Aceitar assim / Pedir ajuste / Pular"); com só `importante`, o Armes estaciona com registro (`registrar_decisao` automático: "estacionado no teto: <item>") e segue; o checkpoint lista reprovadas e estacionados um por um.
- **Origem.** superpowers `references/fix-loop.md:20-70` e `re-review-prompt.md:83-84` (re-revisão escopada, ADDRESSED/NOT, minor fora do laço, autor novo mais capaz nas últimas rodadas, disjuntor com decisão); ECC santa-loop (escalada no teto).
- **Tipo** fase-bancada · **Impacto** alto · **Esforço** M · **Custo** cai por rodada (re-verificação lê só o diff; no superpowers o revisor final caiu de 33 para 6 turnos com artefato em arquivo, pelo relatório de evolução); sobe na última rodada (nível acima), só quando chega lá.
- **Medir.** Rodadas por tarefa; turnos e custo do verificador por rodada; tarefas que chegam ao teto; itens reabertos; "Pedir ajuste" depois do cartão.
- **Nível.** Equilibrada e forte. **Depende de** EXEC-14, EXEC-15, EXEC-17. Corrige INC-06.

### EXEC-17. Modelo por papel: turnos vencem preço; nunca o mais barato em julgamento

- **Problema.** O Implementer do TAREFA roda em light com raciocínio `minimal` a partir de um plano em prosa (`plan-and-build.yaml:41-44`, `armes.config.yaml:26-28`). Não há piso para verificador/revisor (só o padrão medium de `PAPEL_PADRAO`, `bancada.ts:24-28`, que o usuário pode trocar). A cascata e o roteador light-first estão mortos no app (INC-41). O raciocínio medido (`medium`) não é aplicado (INC-16).
- **Mudança.**
  - Piso em código por papel em `cfgDoAgente`/`cfgPara`: `verificador` e `revisor` ≥ medium, mesmo que o usuário escolha um modelo light (o cartão de escolha de modelo explica por quê); verificador de outro fabricante quando houver (já existe `outroProvedorQue`).
  - Implementador: medium por padrão; light só quando a tarefa traz o código completo (transcrição + teste), marcado por `definir_tarefas` (`nivel: mecanica | padrao | julgamento`).
  - Implementer do TAREFA sobe para medium (ou passa a usar o motor de tarefas, EXEC-20).
  - Subida automática de nível só em dois pontos: última rodada do laço (EXEC-16) e cartão "travado" do freio (EXEC-13), por escolha do usuário.
  - Gravar o modelo e o nível efetivos por tarefa nas métricas (custo por tarefa resolvida por nível).
- **Origem.** superpowers SDD (escolha de modelo; "número de turnos vence preço do token"; Haiku revisor pegou 0 de 10 defeitos plantados, pelo relatório de evolução).
- **Tipo** agente · **Impacto** médio · **Esforço** P · **Custo** sobe por turno, deve cair por tarefa resolvida (é a hipótese a medir; o Armes mediu que classificar dificuldade antes não discrimina, por isso a escolha é por papel e por evidência, não por classificador).
- **Medir.** Custo por tarefa resolvida e turnos por tarefa, light contra medium no Implementer do TAREFA (n ≥ 10 por braço); falso aceite do verificador por nível com defeitos plantados.
- **Nível.** Todos (o piso vale sempre; a subida na última rodada só onde há laço). **Depende de** EXEC-06. Toca INC-16 e INC-41 (a decisão de nível por papel encaixa nos três níveis).

### EXEC-18. Perfil v18 candidato: ambiente das ferramentas

- **Problema.** Só `edit_file` tem erro com dica de recuperação (`tools.ts:202`); `read_file` não tem limite (`tools.ts:187`, INC-39); nada roda depois de uma edição; o tsc/lint só aparece se o agente lembrar de rodar.
- **Mudança.** Técnica `perfil-v18` (id novo, comparável lado a lado, como `docs/TECNICAS.md:73` prevê), com quatro mudanças de ambiente, sem tocar no prompt geral:
  1. **Contrato de observação/erro**: todo `erro:` traz causa provável, retentativa segura e condição de parada; `bash` com tempo esgotado sugere `timeout_ms` e "não repita o mesmo comando sem mudar algo"; recusa diz se foi política ou usuário e qual alternativa existe (`verificar`, `instalar_dependencia`).
  2. **Checagem de sintaxe por edição**, anexada ao resultado de `write_file`/`edit_file`: `JSON.parse` para `.json`, `node --check` para `.js/.mjs`, parse sem tipos para `.ts/.tsx` (transpilação isolada), em milissegundos; saída de uma linha ("ok: edição aplicada; sintaxe ok" ou o erro com linha).
  3. **Typecheck/lint em lote ao tentar parar**: se houve edição em `.ts/.tsx`, o portão `tipos` roda `tsc --noEmit` do projeto uma vez (e o lint detectado), devolvendo no máximo 10 diagnósticos e 4.000 caracteres, com orçamento de tempo.
  4. **`read_file` com `offset`/`limit`** e teto padrão (por exemplo 2.000 linhas), com o aviso no próprio resultado; `truncateChars` + spill para toda ferramenta, não só `bash`.
- **Origem.** ECC `agent-harness-construction` (`SKILL.md:38-46`) e `stop-format-typecheck.js:29-33` (lote no fim, 10 diagnósticos, 4.000 caracteres, orçamento); relatório do núcleo do Armes (L-2).
- **Tipo** tecnica · **Impacto** alto (é a classe de mudança que deu o maior ganho medido, v17) · **Esforço** M · **Custo** poucos tokens por erro; o texto das descrições é estável (cache); o lote de tsc custa segundos.
- **Medir.** Bench h2/h6/h9 v17 contra v18 (n=10 por célula) e, como o bench é de tarefas pequenas, também replay de execuções do app: retentativas por tarefa, comandos idênticos repetidos, turnos até o primeiro verde, tokens de `read_file`. Promover só se ganhar sem subir o custo por tarefa resolvida.
- **Nível.** Todos (é ambiente). **Depende de** EXEC-02 (portão `tipos`), EXEC-03.

### EXEC-19. Retomada e compactação só em fronteira, com estado montado por código

- **Problema.** Não há compactação no laço real; uma execução longa (60 turnos nas fases, saídas de até 30 mil) pode estourar a janela **[inferência do relatório do núcleo, L-6]**. Quando o passo bate no limite de turnos, a retomada é uma execução nova com uma nota em prosa (`fases.ts:301-303`, `manager.ts:1996-2008`): o agente reconstrói o estado lendo arquivos.
- **Mudança.**
  - Nenhuma poda ou compactação dentro da execução (o bench mediu +28% a 45% de custo com poda, por quebra de cache).
  - A fronteira é a execução nova (já é assim por passo e por tarefa). Na retomada e em toda tarefa seguinte, o pedido leva um bloco "estado da execução anterior" montado por código: arquivos alterados (do `diffSnapshot`), última verificação e resultado (EXEC-06), decisões registradas (EXEC-12), achados abertos (EXEC-16). Sem resumo por LLM.
  - Rede de segurança: perto do limite de contexto do modelo (contagem real do provedor), encerrar a execução como `interrompido` com o estado gravado e retomar numa execução nova com esse bloco, em vez de compactar no meio (um único cache miss, na fronteira).
- **Origem.** ECC `agent-harness-construction`/`agentic-engineering` (compactar na fronteira de fase, nunca no meio da depuração); superpowers (depois de compactar, confiar no ledger e no git); claude-mem (contexto injetado no início da sessão seguinte, aqui sem LLM).
- **Tipo** nucleo · **Impacto** médio · **Esforço** M · **Custo** cai na retomada (menos leituras para se situar); zero de modelo.
- **Medir.** Turnos de reconhecimento na retomada (leituras antes da primeira gravação); retomadas que refazem trabalho pronto (diff que reverte o que a execução anterior gravou); erros de contexto.
- **Nível.** Todos. **Depende de** EXEC-06, EXEC-12.

### EXEC-20. Caminho TAREFA no mesmo motor de tarefas das bancadas

- **Problema.** O TAREFA tem teto de 8 iterações (`armes.config.yaml:95`, INC-13), recebe a mensagem crua (INC-26), não tem snapshot nem `writePaths` (INC-26), o plano é prosa de no máximo 6 passos (`plan-and-build.yaml:22-24`), a aprovação não oferece "Ajustar" (INC-27) e o Implementer executa tudo num contexto só, em light.
- **Mudança.**
  - O Planner termina com `definir_tarefas` (mesmo esquema de EXEC-04: tipo, critério, verificação, arquivos) em vez de prosa; o cartão de aprovação mostra as tarefas e oferece Aprovar / Ajustar.
  - A execução reusa o motor das fases de implementação: uma execução por tarefa, brief por código (EXEC-05), `concluir_tarefa` (EXEC-07), portões do nível, snapshot antes/depois e `writePaths` = `arquivos` das tarefas.
  - Limites próprios para o chat do projeto (como `limitesDaBancada`), contando turnos por tarefa e não iterações globais.
  - O pedido do Planner leva o resumo do `TAREFA:` escrito pelo chefe **e** o texto literal do usuário (paráfrase derruba regras, pelo relatório do superpowers).
- **Origem.** superpowers `executing-plans` (execução inline com brief, TDD como portão por tarefa e ledger); ECC `orch-pipeline` (dois portões humanos: plano e entrega).
- **Tipo** workflow · **Impacto** alto · **Esforço** G · **Custo** sobe por pedido (mais de uma execução), deve cair por pedido resolvido sem retrabalho.
- **Medir.** Pedidos TAREFA que param por limite (hoje: "limite de 8 iterações"); "Pedir ajuste" depois de um TAREFA; custo por pedido resolvido; restaurações de snapshot.
- **Nível.** Todos. **Depende de** EXEC-04, EXEC-05, EXEC-07, EXEC-17. Corrige INC-13, INC-26, INC-27.

---

## 4. Níveis de verificação nesta dimensão (decisão 2 do dono)

**Onde e quando a pergunta é feita (proposta para esta dimensão; a forma final é da dimensão de fluxo/chefe):** o chefe pergunta uma vez por projeto, com `perguntar`, na primeira vez que vai iniciar uma bancada que grava código ou um TAREFA, com as três opções, a recomendada marcada (Equilibrada) e uma linha de custo relativo de cada uma (só números medidos; enquanto não houver, "mais caro/mais barato" sem números). Fica gravado no projeto. Pode mudar por bancada: a instância projeto × bancada guarda um valor próprio, escolhido pelo usuário no cartão da bancada ou pedindo ao chefe ("verificação forte na API"). O nível vigente aparece em cada cartão de tarefa. Não se pergunta de novo por tarefa.

| Peça | Econômica | Equilibrada (recomendada) | Forte |
|---|---|---|---|
| EXEC-01 classificador, EXEC-03 comandos, EXEC-06 evidências, EXEC-12 decisões, EXEC-13 freio, EXEC-18 ambiente, EXEC-19 retomada | sim | sim | sim |
| EXEC-07 `concluir_tarefa` (exit 0) | sim | sim | sim |
| EXEC-08 primeiro movimento | registra e mostra | ordem dos eventos (RED antes do GREEN) | prova o vermelho contra o snapshot "antes" |
| EXEC-09 escopo do diff | informa no cartão | devolve 1 vez | bloqueia o cartão até justificar |
| EXEC-10 integridade de testes/configs | avisa | devolve 1 vez | bloqueia a conclusão |
| EXEC-18 item 3 (tsc/lint em lote) | só se o projeto tem `tsconfig` e o comando roda em < 60 s | sim | sim |
| Verificador LLM (EXEC-14/16) | não (cartão diz "sem verificação independente") | nas fases com `verificar: true`, até 2 rodadas, re-verificação escopada | em toda tarefa de código e visual, até 3 rodadas, outro fabricante, piso medium |
| Subir o nível do autor na última rodada (EXEC-16/17) | — | sim | sim |
| Verificador que escreve testes próprios em `.scratch/` (padrão do verificador da API) | não | não | só onde há contrato executável (OpenAPI, esquema) |

Coerência com as lições medidas: a coluna Econômica só tem peças de custo zero de token (o bench mostrou que código pega o erro grosseiro barato). O verificador LLM, que no bench dobrou o custo sem discriminar (v19) e reprovou 58% de soluções certas quando só lia texto, fica onde o usuário escolhe pagar, sempre depois dos portões determinísticos (funil barato → caro) e com o diff e as evidências na mão, não só o texto.

---

## 5. Ordem sugerida e dependências

1. **Correções de custo zero (1 a 2 semanas):** EXEC-01, EXEC-02, EXEC-03, EXEC-14 (fail-closed), EXEC-13. Fecham INC-04, INC-05, INC-07 e tiram a falsa sensação de verificação.
2. **Tarefa como contrato e gate:** EXEC-04, EXEC-06, EXEC-07, EXEC-12, EXEC-11. Fecham INC-06 (parte), INC-20, INC-56.
3. **Portões grátis do diff:** EXEC-09, EXEC-10, EXEC-08 (equilibrada).
4. **Laço convergente:** EXEC-15, EXEC-16, EXEC-17.
5. **Ambiente medido:** EXEC-18 (bench + replay antes de virar padrão), EXEC-19.
6. **TAREFA no motor novo:** EXEC-20.
7. Forte: EXEC-08 com prova contra o snapshot, depois de medir o custo de rodar a suíte duas vezes.

Mapa rápido: 01 → 02, 06, 07, 13; 03 → 04, 07, 18; 04 → 05, 07, 08, 09, 10, 20; 06 → 07, 08, 13, 17, 19; 14 → 15, 16; 16 ↔ 17.

---

## 6. O que NÃO trazer

| Não trazer | Por quê |
|---|---|
| As skills de TDD, depuração e revisão como texto no prompt (bootstrap, tabelas de racionalização, "Iron Law") | O Armes mediu que prosa no prompt geral não ajudou em 4 tentativas. O conteúdo útil vira campo obrigatório, portão e texto na saída/descrição da ferramenta (EXEC-04, 07, 08, 13, 15) |
| Revisor por tarefa ligado por padrão em todas as bancadas (SDD completo) | A v19 dobrou o custo sem discriminar; o ganho do superpowers foi medido em outro harness e outro tipo de tarefa. Fica atrás do nível escolhido e de calibração com defeitos plantados |
| Cinco rodadas de correção | Cada rodada no Armes é uma execução paga com contexto novo; 2 (equilibrada) e 3 (forte) com re-verificação escopada são o teto razoável até medir |
| Juiz LLM que reprova sozinho por "complicado demais" ou por estilo (karpathy P2 como gate) | Subjetivo; o histórico do Armes é de 58% de falsos rejeites com juiz que só lê texto. Simplicidade entra como sinal determinístico (EXEC-09) e item consultivo do verificador |
| GateGuard (negar a primeira edição e pedir fatos) | O próprio ECC mediu: nenhum ganho com fato no repositório, +37% a 45% de turnos e custo |
| Plankton com subprocesso `claude -p` corrigindo lint a cada edição | Chamada de modelo por edição; o Armes faz o lote no fim (EXEC-18) e deixa a correção ao próprio agente |
| Cobertura mínima de 80% como portão | Número sem base no Armes; o próprio ECC se contradiz (`ai-regression-testing` manda testar onde houve bug). O portão é o critério da tarefa e o teste de regressão da correção |
| Hooks configuráveis estilo Claude Code (PreToolUse/Stop em script do usuário) | Violaria a execução zero para conteúdo importado e duplicaria o que o núcleo pode fazer em código; os portões ficam embutidos e versionados como técnicas |
| Commit por estágio RED/GREEN (checkpoints git do `tdd-workflow`) e worktree por tarefa | O Armes já tem snapshots no repositório sombra por execução; o vermelho provado usa o snapshot (EXEC-08), sem mexer no git do usuário |
| Resumo por LLM para atravessar a fronteira de contexto | O estado que importa (diff, evidências, decisões, achados) é determinístico; resumo por LLM custa e erra continuidade (EXEC-19) |
| Rodar graphify ou claude-mem como servidores | Decisão 1 do dono: reimplementar o essencial em TS. Nesta dimensão, só o princípio de evidência (claude-mem) e o impacto cruzado com busca textual (graphify) |
| Classificar a dificuldade da tarefa antes para escolher o modelo | Medido no Armes: AUC 0,50. A escolha é por papel, pelo nível marcado no contrato da tarefa e pela evidência (rodada final, freio) |

---

## 7. Riscos e perguntas em aberto para o dono

### Riscos

1. **Repetir a v18.** EXEC-01 e EXEC-07 endurecem a parada; a v18 (parar só pelo resultado) caiu de 21/30 para 15/30. Mitigação: EXEC-01 mantém a semântica da v17 e só corrige recusa/tempo/`ls`; medir no bench antes de promover. Ressalva: recusa de permissão não acontece no bench (não há aprovação lá), então parte do efeito só aparece em replay do app.
2. **Portões que travam o fluxo.** Projeto sem testes, script de teste quebrado, suíte lenta. Mitigação: `inconclusivo` nunca bloqueia, só aparece no cartão; base vermelha vira "dívida anterior"; orçamento de tempo por comando.
3. **Segurança dos scripts autônomos (EXEC-03).** O agente pode reescrever `scripts.test`. O hash aprovado por projeto cobre isso, mas uma dependência instalada pode ter `postinstall`; usar `--ignore-scripts` por padrão e pedir confirmação quando um pacote precisar.
4. **Falsos alarmes do escopo e da integridade.** Formatadores, renomeações, testes reorganizados de propósito. Mitigação: começar informando (econômica) e medir a taxa lida à mão antes de bloquear.
5. **Custo do nível forte.** Rodar a suíte duas vezes (vermelho provado) e o verificador em toda tarefa pode multiplicar o tempo e o custo. O usuário escolhe, mas o cartão precisa mostrar o custo real medido por nível.
6. **Medição.** O bench atual é de tarefas pequenas do zero; quase todas as propostas valem para tarefas de bancada sobre código existente. Sem um conjunto de tarefas de bancada com defeitos plantados, várias promoções vão depender de replay e de leitura manual.

### Perguntas para o dono

1. O Armes pode rodar os comandos de verificação declarados pelo próprio projeto (`npm test`, `tsc`, `lint`, `build`) sem pedir aprovação a cada vez, com uma aprovação única por projeto presa ao hash dos scripts?
2. Instalar dependência: aprovação por pacote num cartão (com rede liberada só para aquele processo) serve, ou prefere aprovar uma lista no fim da fase de infraestrutura?
3. O implementador deve perder a escrita em `plano/**` (o Armes marca as tarefas e grava as decisões por ferramenta)? Isso muda o hábito atual do guia de implementação.
4. Com o verificador de design ainda reprovando no teto, a cadeia deve **parar** num cartão quando houver item grave (proposta), ou seguir e só listar no checkpoint?
5. Na econômica, o verificador LLM some por completo, ou prefere manter uma única passada sem rodada de correção nas fases visuais?
6. Piso medium para verificadores e revisores mesmo quando o usuário escolhe um modelo light no cartão: pode impor, ou só avisar?
7. O TAREFA do chat deve virar o mesmo motor de tarefas (proposta EXEC-20), ou ficar como atalho para mudanças de uma mensagem, com o motor completo só nas bancadas?
8. Para medir "menos correções", aceita como métrica principal "Pedir ajuste" + decisões do agente revertidas + tarefas reprovadas no teto, por nível de verificação?
