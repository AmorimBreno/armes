# Dimensão: verificação, revisão, gates de qualidade e anti-slop (código, interface e texto)

- Armes conferido em `C:/Users/breno/Projects/armes`, branch `main`, commit `1405cec` (somente leitura).
- Repositórios de terceiros lidos (sem executar nada) em `scratchpad/repos/{superpowers,ECC,claude-mem,andrej-karpathy-skills,graphify}`.
- Insumos: `00-indice-resumos.md`, `inconsistencias-armes.md` (ids INC-NN), `ecc-skills-verificacao.md`, `ecc-skills-frontend-qualidade.md`, `ecc-commands-hooks-rules.md`, `superpowers-skills.md`, `superpowers-evolucao.md`, `karpathy-skills.md`, `armes-nucleo.md`, `armes-prompts.md`, `graphify-codigo.md`, `claudemem-recuperacao.md`.
- Convenções: "inferência" marca o que deduzi sem conferir na execução; números de custo marcados como "estimativa" ainda não foram medidos e devem ser medidos (VERI-20) antes de virar texto para o usuário.

---

## 1. Como o Armes trata esta dimensão hoje

**Resumo em uma frase:** o Armes tem as peças certas de verificação (funil barato-antes-de-caro, juiz que falha fechado, hashes de protegidos, heurística de trapaça, snapshots git com diff), mas elas estão quase todas só no bench; no app, a garantia de entrega depende de três portas que **falham abertas** e de um juiz LLM de design usado como porteiro.

### 1.1 O que roda de fato no app

| Porta | Onde | Como se comporta | Problema |
|---|---|---|---|
| "Testar antes de parar" (`verifyBeforeStop`) | `src/agent/loop.ts:283-305`, `:335` | Cutuca o agente se ele gravou e não rodou bash depois | Qualquer `bash` zera `dirty` (até `ls`); recusa de permissão e `[exit null]` não contam como falha; o regex `error(\[E\d+\])?:` casa texto comum (INC-07). Desligada para quem não é implementador nas fases (`manager.ts:2604`) |
| `check` do nó (comando do workflow) | `src/core/session.ts:1187-1198` (`runCheck`) | Roda o comando e devolve o erro ao agente | Esgotadas as tentativas devolve `null` (`:1190`) e o nó termina `ok`: aprova em silêncio (INC-04). E nenhuma bancada liga um `check`: a técnica `verificar-antes-de-parar` não tem `comando` (`tecnicas/verificar-antes-de-parar/tecnica.yaml`; conversão em `src/projects/bancada-config.ts:114-121`) (INC-03) |
| Verificador de design (outro provedor) | `src/projects/fases.ts:147-184`, prompt em `bancadas/front-end/bancada.yaml:157-175` | Lê o parecer em texto livre pelo regex de `VEREDITO` | `lerParecer` (`fases.ts:129-133`) aprova quando não há a linha e não há itens "- " (parecer vazio ou em prosa aprova) (INC-05); notas `N/5` e a regra "nenhuma nota abaixo de 4" (`bancada.yaml:175`) não são conferidas em código; rodadas esgotadas marcam a tarefa "feita" (`fases.ts:175-178`) e o cartão diz "Tarefas concluídas" (`fases.ts:186-189`) (INC-06) |

**Achado novo desta análise (conferido):** a mensagem de chat do verificador usa um segundo regex, independente de `lerParecer` (`src/projects/manager.ts:1804`). Com um parecer sem `VEREDITO` e sem itens, `lerParecer` aprova e a tarefa segue, mas o chat diz que o verificador "ainda vê problemas, mas as rodadas de correção acabaram". O usuário lê "reprovado" e o sistema registra "aprovado": dois vereditos para o mesmo texto.

### 1.2 O que existe e não roda no app

- Funil `runFunnel` (protegidos → sintaxe → testes → trapaça → juiz), `runVerifiers` (barato→caro), `snapshotHashes`/`violations`, `detectCheating`, juiz `runJudge` que **reprova resposta ilegível** (`src/core/loop/funnel.ts:41-73`, `verifier.ts:21-33`, `protect.ts`, `cheat.ts`, `judge.ts:37-43`): só o bench chama (INC-40).
- `diffSnapshot` (`src/workbench/git-snapshot.ts:339-369`) devolve lista de arquivos e patch; só os testes chamam. `onBenchEnd` já tem o snapshot de antes e só usa `sameTree` (`manager.ts:1963-1972`).
- Agentes `verificador` e `revisor` das bancadas finas (ex.: `bancadas/api/bancada.yaml:32-45`) e o `revisor` da front-end (`bancada.yaml:176-180`) nunca rodam: `benchWorkflow` gera um nó único com o principal (`manager.ts:2601-2637`) (INC-02). O cartão `08-code-review-anti-slop` (a única lista de slop de **código**) só está nesses revisores mortos, e o corpo dos cartões nem chega ao agente (INC-08).
- O desenho `docs/DESENHO-VERIFICADORES.md` (contrato, `gate`, `onFail`) não tem código (INC-03).

### 1.3 O que o bench já ensinou (e que esta dimensão precisa respeitar)

- Juiz LLM que só lê texto: 2,1% de falsos aceites e **58% de falsos rejeites** (`bench/hard/FUNIL.md:24`); juiz da mesma família aprovou 15/15 (`src/core/loop/judge.ts:1-5`).
- v19 (verificador independente no fim, "mesmo Haiku", `docs/ARQUITETURA-REVISAO.md:199`) custou o dobro e não discriminou: apontou divergência em 23 de 40, e essas passaram 18/23 contra 13/16 das não apontadas (`README.md:120`).
- Regras na descrição da ferramenta renderam +13 pontos; prosa no prompt geral ficou no ruído; o maior ganho foi corrigir o **ambiente** (v17).

### 1.4 Anti-slop hoje

- **Interface:** lista boa de 18 itens de slop visual e critérios de "bom design" (`bancadas/front-end/guias/design-verificacao.md:6-24`), mas aplicada só por um juiz LLM com captura; nada é medido no DOM. O verificador cobra "caráter" até no mockup neutro do layout (INC-24) e roda no modelo mais caro de outro fabricante (`manager.ts:1736`, heavy primeiro) (INC-25).
- **Código:** nenhuma checagem executa. As proibições do cartão 08 (stub disfarçado, `catch {}` mudo, `as any`, promessa solta) só existem em prosa para um revisor que não roda.
- **Texto:** só os itens 9, 10 e 18 do guia visual (título de marketing vazio, lorem, rótulo genérico). Nada confere microcopy no código, documentos (`plano/*.md`) ou mensagens do agente; o chat tem frases fixas repetidas como "Entendi como uma tarefa" (INC-28).

---

## 2. Melhores práticas dos repositórios, comparadas

### 2.1 Tabela de técnicas

| Técnica | Repositório e fonte | Força real (mecanismo) | Evidência de efeito | Encaixe no Armes |
|---|---|---|---|---|
| Revisor de tarefa com **dois vereditos** (conformidade ao spec e qualidade) sobre um **pacote de diff** lido uma vez; não confia no relatório do autor; canal "não dá para verificar pelo diff" | superpowers `skills/subagent-driven-development/task-reviewer-prompt.md`; `scripts/review-package` | Alta: escopo fixo, entrada é artefato, saída com `arquivo:linha` | Um revisor em vez de dois: −27% dólares, −37% tokens; pacote como arquivo levou o revisor final de 33 para 6 turnos (`superpowers-evolucao.md:125-127`) | Alto. No Armes o "controlador" é código, então o pacote pode ir direto no pedido do revisor (sem o turno extra de leitura) |
| **Re-revisão com escopo**: só os achados anteriores + diff da correção, ADDRESSED/NOT por item; o que está fora do diff não reabre o laço | superpowers `re-review-prompt.md` | Alta: corta o "churn" de achados novos a cada rodada | Laços de revisão causados por ambiguidade são a maior variância de custo (`superpowers-evolucao.md:56`) | Alto; pré-requisito: pacote de diff por rodada |
| **Piso de tier** para revisor ("turno vence preço"); revisor barato advoga pelo defeito | superpowers `SKILL.md:144-175` ("Model Selection"); campanha L3 | Alta (medida) | Haiku pegou 0 de 10 defeitos plantados na severidade certa (`superpowers-evolucao.md:134`) | Alto. Inferência: explica parte do fracasso da v19 (Haiku) |
| **Pre-Report Gate**: linha exata, modo de falha concreto, contexto lido, severidade defensável; HIGH exige prova; **zero achados é válido**; lista de falsos positivos | ECC `agents/code-reviewer.md:39-76` | Média em prosa; alta quando vira esquema | Não medido pelo ECC | Alto, mas como **campos obrigatórios de ferramenta**, não como texto |
| **Esquema de achados com `proof` obrigatório para HIGH/CRITICAL**, validado na camada de ferramenta; **fail-closed** quando uma dimensão não roda; cético só refuta com confiança ≥ 0,8 | ECC `workflows/orch-review.workflow.js:62-95, 198-216, 263-280` | Alta: regra em código | Não medido | Alto (esquema e fail-closed); o cético adversarial só para achados bloqueantes e medido antes |
| **Gatilho determinístico de segurança** por regex no diff e nos caminhos | ECC `orch-review.workflow.js:58-61, 182-189` | Alta, custo zero | Não medido | Alto: olha o artefato pronto, não é "classificar antes" (AUC 0,50) |
| **Ausência de evidência não é aprovação** (INCONCLUSIVE sem baseline; NOT RUN ≠ zero achados) | ECC `skills/browser-qa/SKILL.md:54-55`; `skills/verification-loop/SKILL.md:86-131` | Alta | — | Alto: corrige diretamente INC-04/05/06 |
| **Veredito = código de saída; sem comando = lacuna (MISSING)**; aresta não verificada bloqueia o verde | ECC `skills/module-regression/SKILL.md:46, 76` | Alta | — | Alto para verificação entre bancadas |
| **Deriva de escopo**: impacto planejado × diff real | ECC `skills/change-impact/SKILL.md:30, 81` | Média (é skill em prosa), mas a comparação é mecanizável | — | Alto como checagem determinística sobre `diffSnapshot` |
| **Passada De-Sloppify separada** em vez de proibições no implementador | ECC `skills/autonomous-loops/SKILL.md:324-380` | Média | Não medido; a justificativa (instrução negativa piora) bate com a doutrina medida do superpowers e com a lição do Armes | Médio: só no nível Forte e depois de medir |
| **Testes e build antes de qualquer revisão de IA** | ECC `skills/ai-regression-testing` (resumo em `ecc-skills-verificacao.md`) | Alta | — | Alto: é o funil que o Armes já tem no bench |
| **Proteção contra afrouxar config e testes** | ECC Plankton e `test-collaboration` (`ecc-skills-verificacao.md`, T[media]) | Alta (hash/diff) | — | Alto: `protect.ts` + `cheat.ts` existentes |
| Auditoria de UI **medida no DOM** e portão duro para o mensurável | ECC `taste-distillation`, `accessibility`, `make-interfaces-feel-better` (`ecc-skills-frontend-qualidade.md` §8.1-8.2) | Alta | Proibição só no prompt foi violada em ~1 de 3 execuções (citado em §8.2) | Alto: o Electron já tem a janela escondida de captura |
| **Separar quem junta evidência de quem dá a nota**; nota pela **pior instância**; veredito por regra; achado sem citação é rejeitado | claude-mem `plugin/skills/design-is/SKILL.md:20, 37, 129-138` | Média-alta | Não medido | Alto para o verificador de design: a nota vira dado e o veredito é calculado em código |
| Depois de cada fase: verificação, grep de antipadrões do plano, qualidade; commit só se verificado | claude-mem `openclaw/skills/do/SKILL.md` (resumo em `claudemem-recuperacao.md:178`) | Média | — | Médio: confirma o desenho "funil por fase" |
| Simplicidade e mudança cirúrgica (P2, P3), critério verificável (P4) | karpathy `CLAUDE.md:7-61`; `EXAMPLES.md` | **Fraca** no repositório (autodisciplina, sem verificador); vira forte se o diff for checado | Nenhuma medição | Alto como **conteúdo** de checagens de diff (escopo, órfãos, dependência nova) e como categoria "Extra" do revisor |
| `callers`/`affected` com local do uso; cruza com `rg` porque o grafo sub-reporta | graphify `terse.py:466-530`, `affected.py:505` (`graphify-codigo.md:31-103`) | Alta como dado | O próprio autor não confia só no grafo | Médio: alimenta o "risco nomeado" do revisor e a detecção de exportação órfã (decisão 1: mapa nativo em TS) |
| Marca de evidência `unverified` para nó sem âncora no texto | graphify `llm.py:790` | Alta e barata | — | Médio: mesma ideia da "prova literal" no parecer (VERI-02) |

### 2.2 Qual serve melhor ao Armes e por quê

1. **Superpowers dá a estrutura do laço** (revisor de tarefa com dois vereditos, pacote de diff, re-revisão com escopo, piso de tier, teto com decisão registrada). É o único com **medição causal** de custo e qualidade (defeitos plantados com N=5, A/B cego, faixas de variância), e as lições dele batem com as do Armes: descrição de ferramenta vence prosa, revisor barato não discrimina, quebrar cache custa caro (`superpowers-evolucao.md:181`).
2. **ECC dá a semântica de fail-closed e os gatilhos determinísticos** (esquema com prova, NOT RUN ≠ zero, MISSING, regex de segurança, De-Sloppify, change-impact). Quase nada disso o ECC mediu; o valor está no **mecanismo em código** (`orch-review.workflow.js`), que é o tipo de mudança que o Armes mediu como eficaz.
3. **karpathy dá o conteúdo de simplicidade**, mas como prosa ele é fraco. No Armes vale só traduzido para checagens de diff e para a categoria "Extra" do revisor.
4. **claude-mem contribui com a disciplina de rubrica** do `design-is` (evidência separada da nota, pior instância, veredito por regra), que conserta o juiz de design do Armes melhor do que o GAN do ECC (que é do mesmo provedor e premia originalidade).
5. **graphify contribui com dados de impacto**, úteis depois que o mapa nativo em TS existir; não é verificação por si.

O que **não** se transfere direto: o superpowers mantém revisor por tarefa e revisor final porque roda Opus como revisor final e tarefas com plano detalhado. A v19 do Armes mediu outra coisa: verificador genérico, barato e da mesma família, sem critério escrito. Por isso a proposta abaixo põe o revisor LLM **atrás do funil**, com **critério e pacote de diff**, **piso de tier**, **outro provedor**, e **só no nível que o usuário escolher**.

---

## 3. Propostas de mudança

### 3.0 Os três níveis de verificação (decisão 2): definição precisa

Unidade de custo: **U = custo do autor numa tarefa de implementação** (o que se paga hoje sem verificador). Todos os custos relativos abaixo são **estimativa** a medir com VERI-20 antes de aparecer no cartão como número.

#### O que NUNCA muda entre níveis (invariantes)

1. **Funil determinístico G0** roda sempre, antes de qualquer LLM, e **falha fechado**: arquivos protegidos intactos, build/tipos/lint quando existirem, testes do projeto, classificador único de resultado de comando (VERI-01, VERI-03).
2. **Detectores baratos** de slop de código, de interface e de texto, de deriva de escopo e de simplicidade rodam sempre sobre o diff; os achados "duros" bloqueiam em qualquer nível (VERI-09, VERI-10, VERI-11, VERI-17, VERI-18).
3. **Fail-closed**: sem evidência é `inconclusivo`, nunca `aprovado`; rodadas esgotadas viram "entregue com pendências", nunca "feita" em silêncio; o chefe só segue sozinho com veredito `pass` (VERI-01, VERI-06).
4. **Cartão de aprovação humana** por fase com a evidência (funil, achados, pendências, suposições visíveis) e a promoção sempre humana.
5. **Gatilho de segurança** por regex é calculado sempre; o nível só muda o que ele dispara (VERI-08).
6. O **prompt do autor não muda** com o nível (o nível só muda quais passos rodam depois). Isso preserva o prefixo cacheável: a lição medida de que mudar o contexto a cada turno quebra o cache (2,8x) vale aqui.
7. Todo parecer LLM sai por `relatar_parecer` com esquema (VERI-02), e toda execução registra o nível e o custo da verificação separado (VERI-20).

#### Tabela dos níveis

| Item | Econômica | Equilibrada (recomendada) | Forte |
|---|---|---|---|
| Funil G0 (protegidos, build, tipos, lint, testes) | sim; até 2 devoluções ao autor | sim; até 3 devoluções | sim; até 3 devoluções |
| Detectores (slop código/UI/texto, escopo, simplicidade) | sim; duros bloqueiam, avisos só no cartão | sim; duros bloqueiam, avisos devolvem 1 vez ao autor (justificar ou desfazer) | igual à Equilibrada |
| Auditoria de UI medida (contraste, overflow, console, axe, tokens) | sim (é grátis) | sim | sim + clique exploratório nos controles (VERI-11) e linha de base visual (VERI-12) |
| Revisor LLM de código (dois vereditos, VERI-05) | não | **1 por fase**, sobre o diff acumulado da fase | **1 por tarefa**, sobre o diff da tarefa |
| Verificador de design com captura (front-end) | não (só a auditoria medida) | 1 por fase visual (`verificar: true`) | 1 por tarefa nas fases visuais |
| Outro provedor no revisor/verificador | — | preferir (se o catálogo tiver; senão mesmo provedor com aviso no cartão) | exigir (sem catálogo: cartão "rodar sem outro provedor / configurar"), nunca parar mudo |
| Piso de tier do revisor | — | medium | medium por tarefa; heavy na revisão de fim de fase e na revisão final |
| Rodadas de correção pedidas por LLM | 0 | 1 (só achados grave/importante) | 2 (`MAX_RODADAS`); na última, o autor sobe um tier |
| Re-verificação | — | com escopo (VERI-06) | com escopo (VERI-06) |
| Segurança (gatilho casou) | cartão: "a mudança tocou auth/SQL/exec; quer revisão de segurança desta vez?" (uma pergunta, opt-in) | seção de segurança **dentro** da mesma chamada do revisor (sem chamada extra), com cartões 02/04 | passada de segurança separada, outro provedor, prova obrigatória |
| De-Sloppify (VERI-16) | não | não | sim, 1 por fase, **só depois de medido** |
| Verificação entre bancadas (VERI-14) | sim (determinística) | sim | sim |
| Revisão final do produto (VERI-15) | só a parte determinística | só a parte determinística | determinística + 1 passada de conformidade aos itens do plano (heavy, outro provedor), sem nota genérica |
| Custo relativo (estimativa) | 1,05 a 1,2 U | 1,2 a 1,5 U | 1,8 a 2,5 U |

Justificativa das escolhas: a Econômica usa só o que custa zero token, que é onde o bench mostrou que código pega o erro grosseiro barato. A Equilibrada paga um revisor por fase porque o custo fixo por despacho domina (superpowers v6.0.0) e porque a revisão por fase pega erros de continuidade entre tarefas. A Forte se aproxima do desenho do superpowers, mas sem revisor barato e sem juiz genérico no fim (lição v19).

#### Onde e quando a pergunta é feita

- **Gate em código**, não em prosa: em `ProjectManager.startBench` (`src/projects/manager.ts:2209`), se o projeto não tem nível e a bancada vai rodar trabalho executável, o app abre um cartão novo `kind: "verificacao"` (novo valor em `Ask.kind`, `src/projects/store.ts:50`) **antes** da primeira execução: três opções, "Equilibrada" como recomendada, uma linha por opção dizendo o que roda e o custo relativo (com "estimativa" até haver medida). O chefe escreve a frase de contexto; o cartão garante que a pergunta acontece mesmo que o chefe esqueça.
- Guardar em `ProjectRow.extras.verificacao` (o campo `extras` JSON já existe, `store.ts:260-262`, sem migração) e, por bancada, `BenchRow.verificacao` (sobrepõe o do projeto).
- **Pode mudar por bancada e a qualquer momento**: seletor no cartão da bancada, ou no chat ("use forte na API"); o chefe emite o campo `verificacao` no bloco `bancada` (validado em `src/projects/orquestracao.ts`). Vale a partir do **próximo passo**, nunca no meio de uma execução.
- O chat global mostra o nível de cada projeto no resumo que consulta dos chefes.

---

### VERI-01. Veredito em três estados no núcleo e classificador único de resultado de comando

- **Problema:** três aprovações silenciosas e uma porta furada. `runCheck` devolve `null` quando acabam as tentativas (`src/core/session.ts:1190`), o manager marca etapas feitas, avisa o chefe e grava sucesso (`manager.ts:2027-2029`, `:1424`) (INC-04). Em `loop.ts:335` qualquer bash zera `dirty` e recusa/`[exit null]` não contam como falha (INC-07). `concluir_fase`/`perguntar` encerram sem passar pela regra de parada (`loop.ts:347-348`) (INC-20). O chat e o estado divergem sobre o mesmo parecer (`manager.ts:1804` × `fases.ts:129-133`, achado novo).
- **Mudança:**
  - `runCheck` passa a devolver `{ veredito: "pass" | "fail" | "inconclusive", tentativas, saida }` e grava o veredito na execução (RunInfo). Esgotado com falha → `fail`, a execução termina com motivo estruturado `stopKind: "check-fail"` e abre cartão "aceitar assim / corrigir / parar"; `avisarChefe` (`manager.ts:1130`) só com `pass`.
  - Um classificador único `classificarComando(nome, args, saida) → { ehVerificacao, passou }` em `src/agent/loop.ts`, reusando `testPassed` (`loop.ts:158-160`), aplicado a `bash` e `rodar_comando`: recusa e tempo esgotado são falha; só comando reconhecido como verificação (o `TEST_CMD` ou os comandos do funil declarados em VERI-03) zera `dirty`.
  - Em agente que grava, a ferramenta que pede `encerrar` passa pela regra de parada antes de encerrar (ou o implementador nas tarefas não recebe `concluir_fase`).
  - A mensagem de chat do verificador (`manager.ts:1804`) passa a usar o mesmo resultado de `lerParecer`/`relatar_parecer` (uma fonte só).
- **Origem:** ECC `verification-loop` (NOT RUN ≠ zero) e `orch-review.workflow.js:280` (aprova só se tudo rodou); superpowers `task-done` (conclusão só com código de saída 0, `superpowers-skills.md` T[alta] "Contrato de conclusão").
- **Tipo:** correcao. **Impacto:** alto. **Esforço:** P.
- **Custo/tokens:** zero de modelo; algumas devoluções a mais ao autor quando hoje ele "passava" em silêncio (é o custo de corrigir de verdade).
- **Medir:** replay barato das execuções gravadas (eventos SQLite) contando quantas terminariam `fail`/`inconclusive`; no app, taxa de bancadas "Concluído" que depois recebem "Pedir ajuste" (M2 de VERI-20). Testes unitários: `ls` não zera `dirty`; `npm test` negado não libera; `0 failed` não é falha.
- **Depende de:** INC-04, INC-07, INC-20.

### VERI-02. Ferramenta `relatar_parecer` com esquema validado em código (substitui o regex de VEREDITO)

- **Problema:** o parecer é texto livre lido por regex que aprova por omissão (`fases.ts:129-133`) (INC-05); notas e "SLOP" do formato (`bancada.yaml:169-175`) não são conferidas; o juiz do núcleo faz o contrário (`judge.ts:37-43`). Revisores LLM fabricam achados vagos e inflam severidade (motivo dos 58% de falsos rejeites).
- **Mudança:** ferramenta nova (ao lado de `ferramentasDaFase`, `src/projects/fases.ts:353`) dada só a agentes de papel verificador/revisor, que encerra a execução:
  - `veredito_spec`: `conforme | nao_conforme | inconclusivo`; `veredito_qualidade`: `aprovado | corrigir | inconclusivo`.
  - `achados[]`: `severidade` (`grave | importante | menor`), `categoria` (`faltando | extra | mal-entendido | qualidade | seguranca | slop | teste | design | texto`), `onde` (`arquivo:linha`, ou `tela/parte` no design), `falha` (entrada ou estado → desfecho), `prova` (obrigatória para `grave`), `correcao`, `criterio` opcional (id do critério da tarefa).
  - `nao_verificavel[]`: item, por quê, o que o usuário ou o chefe deve conferir (o canal "⚠️" do superpowers).
  - Na rodada ≥ 1: `itens_anteriores[]` com `resolvido | nao_resolvido | regrediu` e `fora_do_escopo[]` (VERI-06).
  - Design: `modo` (`captura | codigo`) e `notas` com as chaves dos critérios **da fase** (VERI-13).
  - **Validação em código** (erro devolvido ao agente, que corrige; é o mecanismo que já existe em `definir_tarefas`): `onde` precisa citar arquivo do pacote de diff ou da bancada e linha dentro do arquivo; `prova` de achado `grave` precisa ser **trecho literal do pacote** ou id de uma medida da auditoria de UI (âncora de evidência, como o `unverified` do graphify); `aprovado` com algum `grave`/`importante` é contradição e é recusado; nota < 4 ou slop marcado força `corrigir`; `modo: codigo` com captura disponível é recusado; zero achados com `aprovado` é válido.
  - Sem chamada da ferramenta (o agente só escreveu texto): `inconclusivo`, um novo passo curto pedindo o formato; se repetir, cartão "parecer ilegível" (nunca aprovado).
  - As regras (as 4 perguntas do Pre-Report Gate, "zero achados é válido", "não confie no relatório do autor", lista curta de falsos positivos típicos) vão **na descrição da ferramenta**, onde o Armes mediu ganho; o prompt do verificador em `bancada.yaml:168-175` encolhe.
- **Origem:** ECC `orch-review.workflow.js:62-95` (esquema com `proof` exigido por `if/then`) e `agents/code-reviewer.md:39-76`; superpowers `task-reviewer-prompt.md` (dois vereditos, ⚠️, severidade calibrada); claude-mem `design-is` (achado sem citação é rejeitado).
- **Tipo:** ferramenta. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** descrição da ferramenta fixa no prefixo do verificador (cacheável, ~400 tokens); saída JSON tende a ser menor que o parecer em prosa; uma chamada a mais só quando o agente erra o formato.
- **Medir:** no banco rotulado de VERI-13: falsos rejeites (FR) e defeitos pegos (recall) do formato antigo × novo, N=5 por configuração; no app, proporção de pareceres `inconclusivo` e de achados recusados pela validação.
- **Depende de:** VERI-01, VERI-04 (para validar `onde`/`prova` contra o pacote), INC-05.

### VERI-03. Funil determinístico G0 ligado nas bancadas (o funil do bench vira padrão do app)

- **Problema:** nenhuma bancada tem verificação executável (INC-03); `runFunnel`, `snapshotHashes`, `violations` e `detectCheating` só rodam no bench (INC-40); implementadores gravam em `test/**` e podem afrouxar testes.
- **Mudança:**
  - Bloco opcional `verificacao:` em `bancadas/<id>/bancada.yaml` (lido em `src/workbench/bancada.ts`): `build`, `tipos`, `lint`, `testes` (comandos) e `protegidos` (globs). Sem bloco, **autodetecção** a partir de `package.json` do projeto (`scripts.typecheck|build|lint|test`, `tsconfig.json`), registrada no cartão como suposição visível ("usei `npm test` como verificação").
  - `benchWorkflow` (`manager.ts:2601`) converte o funil em `check` do nó do implementador; nas fases, `depoisDoPasso` (`fases.ts:147`) passa a ser autor → **G0** → verificador LLM: entrega que não compila volta ao autor **sem pagar o verificador**.
  - Protegidos por padrão: `tsconfig*.json`, configs de lint/formatador/teste, `scripts.test` do `package.json`, e o próprio `plano/**` para o implementador (ele marca tarefa pela ferramenta, não editando o plano; ver VERI-19). Para testes, em vez de hash (que proibiria escrever testes, conflito de INC-31): diff de `test/**` não pode **reduzir** o número de casos (`it(`/`test(`), nem acrescentar `.skip/.only/.todo` (`cheat.ts:47`), nem apagar arquivo de teste existente sem justificativa registrada.
  - Usar `runVerifiers` (`src/core/loop/verifier.ts:21`) como motor: cada estágio com `cost: "free" | "cheap"` e o LLM como `expensive`, cortado pelo nível (VERI-07).
- **Origem:** Armes `src/core/loop/funnel.ts`; ECC `ai-regression-testing` (testes antes da IA) e Plankton (config protegida); superpowers "verde é a suíte do projeto" (11 de 12 sondas rodavam só o próprio arquivo, `superpowers-skills.md` T[alta] "Gate determinístico de conclusão").
- **Tipo:** nucleo. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** zero de modelo; tempo local (segundos a um minuto por tarefa); devoluções ao autor quando falha.
- **Medir:** no bench, v17 × v17+G0 com taxa de acerto e custo por tarefa resolvida; no app, falhas de G0 por fase e quantos verificadores LLM deixaram de ser pagos porque G0 reprovou antes.
- **Depende de:** VERI-01, INC-03, INC-31, INC-40.

### VERI-04. Pacote de revisão a partir dos snapshots (diff por tarefa, por fase e por rodada)

- **Problema:** o verificador hoje recebe o resumo do autor e a lista dos últimos 40 arquivos da bancada (`fases.ts:278-282`); relê tudo a cada rodada. `diffSnapshot` existe e não é usado (`git-snapshot.ts:339`). `.armes/` é proibido ao agente até para leitura (`src/agent/permissions.ts:359-364`), então o pacote não pode morar lá.
- **Mudança:** função pura `pacoteDeRevisao(dir, antes, depois?)` em `src/workbench/git-snapshot.ts` (ou `src/core/loop/pacote.ts`) que monta: lista de arquivos com status, `--stat`, diff com contexto (`-U10`), resultado do G0 (comandos, códigos de saída, últimas linhas), achados dos detectores e o relatório de escopo (VERI-09). Teto de tamanho (ex.: 40 mil caracteres) com corte por arquivo e aviso; o excedente vai para `.scratch/revisao/<passo>.diff` (já excluído dos snapshots, `git-snapshot.ts:42`). Como o "controlador" do Armes é código, o pacote entra **direto no pedido** do revisor (`pedidoDoPasso`, `fases.ts:273`), poupando o turno de leitura. Guardar o id do snapshot no início de cada tarefa e de cada rodada em `Passo` (`fases.ts:37`) para ter `antes` por escopo.
- **Origem:** superpowers `skills/subagent-driven-development/scripts/review-package` (guardas: base ancestral, faixa não vazia) e `references/final-review.md:15-32`.
- **Tipo:** nucleo. **Impacto:** alto. **Esforço:** P.
- **Custo/tokens:** reduz: o revisor lê o que mudou em vez de explorar a pasta (superpowers: 33 para 6 turnos na revisão final). Corrige de passagem o risco de leitura sem teto (INC-39) no caminho do verificador.
- **Medir:** turnos e tokens de entrada do verificador por passo, antes × depois; proporção de achados com `onde` válido.
- **Depende de:** INC-39 (teto de leitura), INC-58 (`.scratch/` no `.gitignore`).

### VERI-05. Revisor de tarefa com dois vereditos (liga os agentes revisor/verificador declarados)

- **Problema:** API, banco e firmware entregam sem revisão independente; os agentes existem no YAML e nunca rodam (INC-02); o verificador somente leitura recebe `propor_*` (INC-61).
- **Mudança:**
  - Bancadas sem fases: `benchWorkflow` ganha um segundo nó `revisar` depois de `executar`, que roda o agente de papel `revisor` (ou `verificador`) **só se a política do nível pedir** (VERI-07), com a entrada fixa: brief da tarefa (pedido literal do usuário, critério, restrições), pacote de diff (VERI-04) e evidência do G0. Saída por `relatar_parecer`. Corrigir: volta ao nó `executar` com os achados grave/importante (VERI-06).
  - Bancadas com fases: nas fases de implementação de código, o passo `verificar` usa o revisor de dois vereditos; o verificador de design fica para as fases visuais (e recebe o mesmo pacote).
  - Na API, o verificador continua escrevendo testes próprios em `.scratch/` contra o contrato (`api/bancada.yaml:36-40`), mas só no nível Forte (é o "fuzz gerado verifica melhor mas custa caro" do bench).
  - Sessão do revisor sem ferramentas de gravar e sem `propor_*` (`ferramentasDaBancada(..., { propor: a.principal })`, `manager.ts:1004`).
  - Agentes que continuarem sem rodar em nenhum nível saem da UI ou ganham o rótulo "não executado" (INC-02, etapa 1).
- **Origem:** superpowers `task-reviewer-prompt.md` (Missing/Extra/Misunderstood + qualidade; não confia no relatório; não roda a suíte de novo; só sai do diff por um risco nomeado); ECC `code-reviewer.md`.
- **Tipo:** fase-bancada. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** estimativa de 0,2 a 0,4 U por revisão no tier medium com pacote; Equilibrada paga 1 por fase, Forte 1 por tarefa.
- **Medir:** bench de defeitos plantados (VERI-13) com N=5: recall e FR por tier e por provedor; no app, M2 (ajustes do usuário depois de aprovado) por nível.
- **Depende de:** VERI-02, VERI-04, VERI-07, INC-02, INC-08 (corpo dos cartões 02/04/08 precisa chegar ao revisor), INC-61.

### VERI-06. Laço de correção convergente com re-verificação de escopo e "entregue com pendências"

- **Problema:** a tarefa reprovada nas 2 rodadas é marcada feita e escondida (`fases.ts:175-178`, `186-189`) (INC-06); o verificador relê tudo em cada rodada e pode abrir itens novos indefinidamente; o autor na correção não recebe o parecer anterior estruturado nem o que regrediu.
- **Mudança:**
  - `TarefaFase` (`fases.ts:25`) ganha `estado: "aberta" | "aprovada" | "aceita-com-pendencias" | "reprovada"`, `achados` (os do último parecer) e `evidencia`.
  - Só `grave`/`importante` disparam rodada; `menor` vai direto para "pendências" no plano e no cartão.
  - Rodada ≥ 1: o verificador recebe a lista de achados anteriores e o **pacote do diff da correção** (snapshot do fim da rodada anterior → agora) e responde item por item; problema fora do diff da correção vira `fora_do_escopo` e não reabre o laço.
  - No teto (`MAX_RODADAS` do nível): a tarefa fica `reprovada` ou `aceita-com-pendencias`, a bancada **para num cartão daquela tarefa** (aceitar assim / pedir ajuste / pular) e o checkpoint da fase lista as reprovadas com os achados. Na Forte, a última rodada sobe o tier do autor.
  - `resumoDasTarefas` passa a separar aprovadas, aceitas com pendências e reprovadas.
- **Origem:** superpowers `re-review-prompt.md` e o laço de rodadas do SDD (`superpowers-evolucao.md:31`); ECC `gan-evaluator` (o que melhorou/regrediu, `ecc-skills-frontend-qualidade.md` §8.5).
- **Tipo:** fase-bancada. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** reduz o custo por rodada (re-verificação lê só o diff da correção) e o número de rodadas (menor não dispara).
- **Medir:** rodadas por tarefa, itens novos por rodada que não estavam no parecer anterior ("churn"), fração de correções que regridem, custo por fase.
- **Depende de:** VERI-02, VERI-04, INC-06.

### VERI-07. Política de verificação por nível, com a pergunta em gate de código

- **Problema:** não existe nível de verificação (grep vazio por "equilibrad" em `src/`); o verificador de design escolhe sozinho o modelo heavy de outro fabricante (`manager.ts:1735-1749`) e roda em toda tarefa de 4 fases e em 2 fases de descoberta (`front-end/bancada.yaml:41, 48, 72, 79, 86, 93`), sem o usuário saber o custo (INC-25); o planejador é sempre heavy (INC-41).
- **Mudança:**
  - Módulo puro novo `src/projects/verificacao.ts` com `type Nivel = "forte" | "equilibrada" | "economica"` e `politicaDe(nivel, def, fase?) → { funilTentativas, detectores: "informar" | "devolver", revisorCodigo: "nenhum" | "fase" | "tarefa", verificadorDesign: "nenhum" | "fase" | "tarefa", outroProvedor: "nao" | "preferir" | "exigir", pisoTier, maxRodadas, seguranca: "perguntar" | "secao" | "passada", desloppify, revisaoFinal: "deterministica" | "completa", uiExploratoria, linhaDeBase }`, exatamente a tabela de 3.0. Testes unitários da tabela.
  - `depoisDoPasso` (`fases.ts:147`) e `benchWorkflow` (`manager.ts:2601`) consultam a política; `MAX_RODADAS` deixa de ser constante global.
  - `checarOutroProvedor` (`manager.ts:1730`) respeita `pisoTier` (medium por padrão, heavy só onde a política pede) em vez de pegar o mais forte; em `exigir` sem catálogo, cartão com opções em vez de parar.
  - Pergunta: cartão `kind: "verificacao"` no `startBench` (`manager.ts:2209`) quando o nível não está definido; guarda em `ProjectRow.extras.verificacao` e `BenchRow.verificacao`; campo `verificacao` aceito no bloco `bancada` do chefe (`orquestracao.ts`); seletor na UI da bancada.
  - O nível não entra no system do autor (cache preservado).
- **Origem:** decisão 2 do dono; superpowers "Model Selection" (piso de tier); ECC `orch-pipeline` (profundidade por faixa, `ecc-skills-planejamento.md` T[media]).
- **Tipo:** workflow. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** é o mecanismo que dá ao usuário o controle do custo. Inferência: a front-end de hoje equivale a uma "Forte" com verificador heavy e falhando aberto; com o padrão Equilibrada o custo dela deve cair.
- **Medir:** distribuição de níveis escolhidos, custo e M2 por nível (VERI-20); trocas de nível no meio do projeto (sinal de que a recomendação inicial errou).
- **Depende de:** VERI-01, VERI-05, INC-25, INC-41.

### VERI-08. Gatilho determinístico de revisão de segurança por regex no diff

- **Problema:** o cartão `04-api-security-owasp` só está em agentes que não rodam (INC-02); nada sinaliza quando uma mudança toca autenticação, SQL, `exec` ou segredos.
- **Mudança:** função `tocouSeguranca(pacote)` em `src/core/loop/` com o regex do ECC adaptado (auth, token, session, cookie, jwt, sql, query, exec, eval, crypto, `fs.`, fetch, subprocess) aplicado às **linhas adicionadas** e aos caminhos do diff, mais detector de segredo (chaves com formato conhecido, `.env` no diff). Segredo no diff é achado **duro** em todos os níveis. O resto dispara conforme o nível: Econômica pergunta uma vez (opt-in), Equilibrada acrescenta a seção de segurança ao revisor (mesma chamada, com cartões 02 e 04), Forte roda uma passada separada de outro provedor com prova obrigatória. O texto do diff entra no pedido marcado como dado não confiável (o ECC faz isso em `orch-review.workflow.js:121`).
- **Origem:** ECC `workflows/orch-review.workflow.js:58-61, 182-189`.
- **Tipo:** nucleo. **Impacto:** médio-alto. **Esforço:** P.
- **Custo/tokens:** zero quando não casa; na Equilibrada, alguns tokens a mais na mesma chamada.
- **Medir:** taxa de disparo por bancada (alta demais = regex frouxo), achados de segurança confirmados pelo usuário por disparo, falsos positivos.
- **Depende de:** VERI-04, VERI-05, INC-08.

### VERI-09. Deriva de escopo determinística (planejado × diff real)

- **Problema:** `arquivos` da tarefa é opcional e só informativo (`fases.ts:30, 420`); nada confere se a tarefa mexeu fora do foco, trouxe dependência nova ou reformatou arquivos vizinhos. O "foco" só existe em prosa (`fases.ts:300`).
- **Mudança:** função pura `escopoDoDiff(pacote, tarefa, gravarEm, pkgAntes, pkgDepois)` em `src/core/loop/escopo.ts`: (1) arquivos fora de `tarefa.arquivos ∪ plano/**`; (2) dependências novas em `package.json` e mudança de lockfile; (3) hunks só de formatação (somem com espaço ignorado; normalizar CRLF/BOM no Windows e desligar quando houver formatador configurado); (4) comentários apagados em hunk que não muda código; (5) testes apagados; (6) tamanho do diff contra a mediana da fase (só sinal). `arquivos` passa a ser obrigatório em `definir_tarefas` nas fases de implementação (pode ser glob). Resultado no pacote, no cartão e, na Equilibrada/Forte, devolução **uma vez** ao autor pelo gancho `review` do laço (`loop.ts:296`): desfazer ou justificar numa linha (a justificativa vai para o cartão).
- **Origem:** ECC `skills/change-impact/SKILL.md:30, 81`; karpathy P3 "mudança cirúrgica" (`CLAUDE.md`), forma concreta em `karpathy-skills.md` §8.2 A.
- **Tipo:** nucleo. **Impacto:** médio-alto. **Esforço:** P.
- **Custo/tokens:** um `git diff` local; zero token, salvo a devolução quando há violação.
- **Medir:** arquivos fora do foco por tarefa; restaurações de snapshot e "Pedir ajuste" por fase, antes × depois; tarefas brownfield no bench (inferência: o bench atual tem tarefas do zero).
- **Depende de:** VERI-04.

### VERI-10. Detectores baratos de slop de código (regex sobre as linhas adicionadas) e regras nas descrições de gravar/editar

- **Problema:** a lista de slop de código só existe em prosa no cartão 08 (`bancadas/ecc/skills/08-code-review-anti-slop.md`, "Proibições"), entregue a ninguém (INC-02, INC-08).
- **Mudança:**
  - Módulo `src/core/loop/slop.ts`, só sobre linhas **adicionadas** pelo diff (o que já existia só é mencionado, coerente com P3 do karpathy): duros = `catch {}` ou `catch` que só devolve `null`/`[]`/`false`, `as any`/`as unknown as`, `@ts-ignore`/`@ts-expect-error` em `src/`, `.skip/.only` em teste, segredo; avisos = `TODO`/`FIXME`/`XXX`/"not implemented" novos, `console.log` em `src/`, bloco de código comentado (≥ 3 linhas), handler vazio (`=> {}` em `onClick`/`onSubmit`/`onChange`), `href="#"`, rota que devolve literal fixo (`return []`, `{ ok: true }`) sem acesso a dados (heurística, só aviso), promessa sem `await` em chamada a função `async` conhecida (aviso; mais preciso com o mapa de código).
  - Como variante medida (técnica `tool-perfil` nova, não padrão): as 4 proibições do cartão 08 numa frase cada nas descrições de `write_file`/`edit_file` (`src/agent/profile.ts:40-46`), o canal que mediu +13.
- **Origem:** ECC `skills/autonomous-loops/SKILL.md:324-380` (lista do De-Sloppify); cartão 08 do Armes (curado do ECC).
- **Tipo:** nucleo. **Impacto:** médio-alto. **Esforço:** P.
- **Custo/tokens:** zero (detector); ~60 palavras fixas no prefixo se a variante de descrição for promovida.
- **Medir:** detecções por tarefa e por modelo; no banco de VERI-13, recall dos detectores sobre slop plantado; variante de descrição contra v17 no bench (acerto, custo, detecções por diff).
- **Depende de:** VERI-04.

### VERI-11. Auditoria de UI medida na janela de captura (contraste, overflow, console, axe, tokens) com portão duro

- **Problema:** o verificador de design julga pela imagem; nada é medido. Capturas só no tamanho da plataforma (`src/projects/imagens.ts:186, 193`): no web, layout quebrado em 375 px pode passar na fase de detalhes. "Nenhum valor fora dos tokens" (`design-verificacao.md`) é cobrado sem checagem.
- **Mudança:**
  - Em `desktop/src/captura.cjs` (que já usa `executeJavaScript`, `:108-114`), depois do carregamento e por tamanho: escutar `console-message` de nível erro, `did-fail-load` e rejeições não tratadas; injetar um script de auditoria que devolve JSON com contraste abaixo de AA (cor computada e fundo efetivo), elementos que transbordam a viewport e texto cortado, alvos interativos pequenos, `input` sem rótulo, `img` sem `alt`, botão só de ícone sem nome, `tabindex` positivo, número de famílias/tamanhos/pesos de fonte, cores, raios e sombras distintos e quantos valores fogem das CSS vars do design system, `transition: all`, botões primários por tela, `href="#"`, lorem/placeholder visível.
  - **axe-core injetado** na mesma janela como dependência do próprio Armes (não é conteúdo dos repositórios clonados; licença MPL-2.0, conferir antes de empacotar), em vez de Playwright: a janela do Electron já existe, funciona sem rede e não baixa navegador. Playwright só entra se o **projeto do usuário** tiver testes e2e, e aí roda pelo G0 (`npm test`).
  - `capturar_tela` devolve as imagens e um bloco "Medidas" curto (300 a 800 tokens), com as regras de leitura **na descrição da ferramenta**.
  - Portão duro em código (`fases.ts`): contraste abaixo de AA em texto, overflow horizontal na viewport-alvo, `input` sem rótulo, erro de console, mais de 2 famílias de fonte → `corrigir` com a medida exata, mesmo que o LLM aprove. Na fase de detalhes do web, captura obrigatória também em celular quando o plano pede responsivo.
  - Forte: "clique exploratório" (cada controle visível é clicado na janela escondida; clique que não muda DOM, rota ou estado vira aviso de controle morto). Inferência: detectar handler direto pelo DOM não funciona com React (o ouvinte fica na raiz), por isso o clique.
- **Origem:** ECC `taste-distillation`, `accessibility`, `make-interfaces-feel-better`, `browser-qa` (`ecc-skills-frontend-qualidade.md` §8.1, §8.2, §8.25); ECC `ui-check` com clique que precisa mudar algo (`ecc-skills-verificacao.md` T[media] "Auditoria de caminho de clique").
- **Tipo:** ferramenta. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** zero de modelo; ~500 tokens de medidas por captura (substitui parte do que o LLM teria de inferir olhando a imagem).
- **Medir:** banco de 20 a 30 artefatos com defeitos plantados (contraste 3:1, overflow em 375 px, `transition: all`, 3 fontes, 2 primários), com e sem medidas: recall, FR, rodadas por fase; testes unitários do script de auditoria (as medidas precisam de teste próprio para não virar fonte de erro).
- **Depende de:** VERI-02.

### VERI-12. Linha de base visual entre fases (continuidade) com INCONCLUSIVO sem base

- **Problema:** o guia diz que `animacoes-ui` e `elementos` não mudam o layout aprovado (`bancada.yaml:80-86`); nada confere. Regressão visual entre fases só aparece para o usuário.
- **Mudança:** ao aprovar uma fase, as capturas e as caixas dos elementos principais (vindas da auditoria de VERI-11) viram a linha de base por tela e tamanho (manifesto com hash em `capturas/`). Na fase seguinte, captura com animações desligadas (emular `prefers-reduced-motion`, pausar transições) e diferença de caixas contra a base: deslocamento acima de alguns pixels numa fase que "não mexe em layout" vira achado com o elemento e o delta. Sem linha de base: `inconclusivo`, nunca "ok".
- **Origem:** ECC `skills/browser-qa/SKILL.md:54-55` (sem baseline é INCONCLUSIVE); `ecc-skills-frontend-qualidade.md` §8.4.
- **Tipo:** ferramenta. **Impacto:** médio. **Esforço:** M.
- **Custo/tokens:** zero de modelo; só um resumo de diferenças.
- **Medir:** regressões de layout pegas antes do usuário; M2 nas fases de animação e detalhes.
- **Depende de:** VERI-11.

### VERI-13. Calibração dos verificadores: banco rotulado, critérios por fase e veredito calculado em código

- **Problema:** nada mede se o verificador de design discrimina (INC-25); ele cobra "caráter" no layout neutro e não recebe os guias da fase (INC-24, `manager.ts:1772-1774`); o veredito é a opinião do LLM, não uma regra sobre as notas.
- **Mudança:**
  - `bench/verificadores/` com dois conjuntos: **design** (artefatos limpos e os mesmos com N defeitos de slop plantados) e **código** (diffs limpos e com defeitos plantados: `catch` mudo, requisito faltando, recurso extra, teste sem asserção, BOLA). Rótulo humano por item. Cada configuração (tier, provedor, versão do prompt/descrição, com ou sem medidas de VERI-11) roda N=5; métricas: recall por classe, **FR nos limpos**, custo. Promoção humana só com FR e recall dentro de limites que o dono fixa.
  - Produção como fonte de rótulo: tabela `pareceres` em `src/core/store.ts` (achados, veredito, modelo, custo) mais a decisão final do usuário no cartão (aprovou sem ajuste / pediu ajuste depois de o verificador aprovar = falso aceite provável).
  - `criterios` por fase no YAML (`FaseDef`, `src/workbench/bancada.ts:74`): no layout, estrutura, fluxo, estados e fidelidade, sem "caráter" nem tipografia; o verificador recebe **todos** os guias da fase (corrige o filtro `/verifica/` em `manager.ts:1774`).
  - Rubrica estilo `design-is`: nota 1-5 por critério **com evidência** (medida ou região da captura), nota pela **pior instância**, empate vai para a menor, e o **veredito calculado em código** a partir das notas e achados (não pelo LLM).
- **Origem:** superpowers (defeito plantado, N=5, pré-registro; `superpowers-evolucao.md:13, 160`); claude-mem `plugin/skills/design-is/SKILL.md:20-138`; Armes `bench/hard/FUNIL.md` (a métrica de FR que já explodiu em 58%).
- **Tipo:** medicao. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** custo de rodar o bench (precisa do ok do dono; referência: v19 ≈ US$ 0,117 por execução, `HANDOFF-ANTIGRAVITY.md:45`); em produção, só gravação.
- **Medir:** é o próprio instrumento: FR e recall por configuração; concordância verificador × usuário em produção.
- **Depende de:** VERI-02, INC-24, INC-25, INC-43.

### VERI-14. Verificação entre bancadas por contrato (rotas usadas × contrato, modelos × migrações, plano × entregue)

- **Problema:** bancadas em silos (INC-11); o front implementa antes do contrato e o prompt diz "não invente rotas" sem nada que confira (`front-end/bancada.yaml:154`, INC-10); a bancada fina marca todas as etapas feitas sem reler o plano (INC-34).
- **Mudança:** módulo `src/projects/contratos.ts`, rodado no fim de cada bancada e ao "concluir projeto":
  - **Rotas:** chamadas do front (`fetch`/`axios`/cliente gerado; literais e template strings normalizados para `/recurso/{param}`) ⊆ caminhos do `openapi/**` da API (YAML/JSON). Sem contrato: **lacuna "contrato ausente"**, nunca ok (MISSING do ECC).
  - **Dados:** tabelas e colunas usadas no código da API (ex.: `pgTable("...")` do Drizzle) × migrações da bancada de banco (`CREATE TABLE`, `ALTER TABLE`).
  - **Plano × entregue:** cada tarefa `aprovada` tem diff que toca os `arquivos` declarados; cada tela da seção "Telas" do plano tem arquivo ou rota correspondente (heurística, aviso); pendências e suposições abertas listadas.
  - Resultado: cartão "integração" no chat do projeto e item no resumo do chefe (para ele não encadear a próxima bancada às cegas, INC-12).
- **Origem:** ECC `skills/module-regression/SKILL.md:46, 76`, `api-design` contrato primeiro, `test-collaboration` (um contrato alimenta consumidor e provedor) (`ecc-skills-frontend-qualidade.md` §8.26).
- **Tipo:** nucleo. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** zero de modelo.
- **Medir:** divergências encontradas por projeto; correções pedidas pelo usuário que envolvem integração (rota inexistente, campo errado), antes × depois.
- **Depende de:** INC-10, INC-11, INC-12, INC-34; mapa de código nativo (decisão 1) melhora a extração, mas não é pré-requisito.

### VERI-15. Revisão final do produto escopada (sem juiz genérico no fim)

- **Problema:** não há revisão final; a tentação é repetir a v19 (verificador genérico no fim), que dobrou o custo sem discriminar (`README.md:120`).
- **Mudança:** "auditoria de entrega" ao concluir a bancada ou o projeto:
  - Parte determinística (todos os níveis): G0 completo na árvore toda, detectores (VERI-10, VERI-17) sobre o diff desde o primeiro snapshot da bancada, VERI-14, lista de tarefas reprovadas/aceitas com pendência e suposições ainda abertas.
  - Parte LLM (só Forte): **uma** passada heavy de outro provedor, sobre o pacote do diff total, que responde **só conformidade** aos itens do plano (critérios das tarefas e um "Foco de revisão" de até 5 itens que nenhum teste cobre), com o canal `nao_verificavel` e a categoria "recusado julgar"; proibido dar nota geral de qualidade. Achados vão para **um** passo de correção, depois cartão.
- **Origem:** superpowers `references/final-review.md:6-54` (pacote da revisão final, revisor no modelo mais capaz, um corretor só); Review Focus do plano (`superpowers-skills.md` T[alta] "Plano como contrato").
- **Tipo:** workflow. **Impacto:** médio-alto. **Esforço:** M.
- **Custo/tokens:** Econômica e Equilibrada: zero de modelo. Forte: estimativa de 0,3 a 0,6 U por bancada (uma vez, não por tarefa).
- **Medir:** achados confirmados pelo usuário por revisão final; comparar com a v19 no mesmo formato de discriminação (achados apontados × defeitos reais).
- **Depende de:** VERI-02, VERI-04, VERI-14; campos de critério/Foco de revisão no plano (dimensão de planejamento).

### VERI-16. Passada De-Sloppify separada (só no Forte e depois de medida)

- **Problema:** a forma de tirar slop no Armes seria pôr proibições no prompt do implementador, que o bench mostrou não funcionar e que o ECC e o superpowers apontam como contraproducente (instrução negativa deixa o modelo hesitante com tudo).
- **Mudança:** passo `limpar` depois do G0 no fim de cada fase (nó YAML ou passo em `fases.ts`), agente de papel implementador em tier medium, recebendo **a lista determinística** de achados de VERI-10/VERI-17 e o pacote; a tarefa dele está na descrição de uma ferramenta própria: remover só o que a lista aponta (teste que testa o tipo, checagem redundante, defesa de estado impossível, log, código comentado), rodar o G0 e terminar. Guardas em código: o diff da limpeza só pode tocar linhas apontadas ± contexto (VERI-09) e o G0 precisa continuar verde; senão a limpeza é descartada (restaura o snapshot do início do passo).
- **Origem:** ECC `skills/autonomous-loops/SKILL.md:324-380`.
- **Tipo:** fase-bancada. **Impacto:** médio. **Esforço:** M.
- **Custo/tokens:** estimativa de 0,15 a 0,3 U por fase, só no Forte.
- **Medir:** no bench de VERI-13 (código), slop restante depois da limpeza e regressões introduzidas; liga por padrão no Forte só se reduzir slop sem regressão.
- **Depende de:** VERI-03, VERI-09, VERI-10.

### VERI-17. Anti-slop de texto: microcopy, documentos e mensagens do agente

- **Problema:** o texto não tem checagem: microcopy genérico no código, decisões com hesitação no plano, frases repetidas no chat (INC-28), números inventados em resumos e opções de pergunta (risco apontado em `karpathy-skills.md` §9, item 8).
- **Mudança:** módulo `src/core/loop/texto.ts` com listas pequenas, versionadas como técnica (`tecnicas/anti-slop-texto/`):
  - **Microcopy na UI** (nós de texto JSX, `aria-label`, `placeholder`, `title` nas linhas adicionadas): marketing vazio em português e inglês ("Revolucione…", "experiência incrível", "Unlock the power"), rótulo genérico ("Clique aqui", "Enviar" sozinho, "Submit"), placeholder (lorem, "John Doe", "Item 1"), emoji no lugar de ícone, número redondo de vitrine. Vai para os detectores (aviso; placeholder visível é duro na fase de detalhes).
  - **Documentos** (`plano/*.md`): hesitação na seção Decisões ("talvez", "poderia", "considerar", "a princípio") e seção sem dono marcada como decidida; a decisão hesitante vira pendência ou pergunta (`ecc-skills-frontend-qualidade.md` §8.23).
  - **Mensagens do agente** (`concluir_fase.resumo`, `perguntar.pergunta`/opções, resumo final): validação na própria ferramenta com aviso no resultado (não bloqueia, não muda o prefixo): frase de preenchimento ("Entendi como uma tarefa", "Ótima pergunta", "Como um modelo de IA"), número sem origem nas opções da pergunta ("só cite número medido"), resumo acima do limite. Trocar a frase fixa do chat de INC-28 por estado estruturado.
- **Origem:** ECC `skills/brand-voice/SKILL.md:68-80` (lista de banimentos) e `content-engine`; itens 9, 10 e 18 de `design-verificacao.md`; karpathy exemplo 2 (tradeoffs sem números inventados).
- **Tipo:** nucleo. **Impacto:** médio. **Esforço:** P.
- **Custo/tokens:** zero de modelo; algumas linhas de aviso no resultado da ferramenta quando casa.
- **Medir:** ocorrências por fase e por modelo; avaliação humana cega de 20 telas antes × depois (microcopy); queda das frases fixas no chat.
- **Depende de:** VERI-10 (mesma infraestrutura de detectores), INC-28.

### VERI-18. Simplicidade verificável (karpathy P2/P3 como checagens de diff)

- **Problema:** simplicidade existe só como frase em prompts (`front-end/bancada.yaml:138-139, 153`) e no cartão 08; nenhuma checagem objetiva de exportação órfã, abstração de uso único ou dependência não pedida.
- **Mudança:** em `src/core/loop/escopo.ts` (com VERI-09): (1) símbolos não usados **criados pelo diff** (rodar `tsc --noEmit --noUnusedLocals --noUnusedParameters` ou ESLint só nos arquivos do diff, reportar só linhas adicionadas); (2) exportação nova sem nenhuma referência e função/classe nova usada uma única vez com camada só de repasse (pelo mapa de código nativo da decisão 1, cruzando com busca textual, como o graphify faz com `rg`); (3) dependência nova não citada na tarefa; (4) arquivo novo fora do declarado. Resultado como categoria `extra` no pacote; o revisor recebe isso como fato e decide se é achado (simplicidade nunca reprova sozinha pelo LLM). Regra explícita: validação na fronteira (entrada do usuário, rede, banco) nunca conta como "defesa de estado impossível".
- **Origem:** karpathy `CLAUDE.md` P2 e P3 (`karpathy-skills.md` §8.2 A e E); superpowers categoria "Extra: over-engineering" no revisor (`task-reviewer-prompt.md`); graphify `terse.py:466-530`.
- **Tipo:** tecnica. **Impacto:** médio. **Esforço:** M (P sem o mapa; M com ele).
- **Custo/tokens:** zero de modelo; segundos de `tsc` local.
- **Medir:** órfãos criados por tarefa; tarefas do bench derivadas dos exemplos 3 a 6 do karpathy (diff que não pode criar classe, não pode tocar linhas X) com oráculo determinístico.
- **Depende de:** VERI-09; mapa de código nativo (decisão 1) para o item 2.

### VERI-19. Conclusão de tarefa só com critério e evidência capturada pelos eventos

- **Problema:** `TarefaFase` não tem critério de sucesso nem evidência (`fases.ts:25-34`); o esquema de `definir_tarefas` exige só título e foco (`fases.ts:422`); "feita" é marcada pelo fluxo, não por prova; o implementador marca a tarefa editando o plano (`front-end/bancada.yaml:156`), o que mistura memória e estado.
- **Mudança:** `definir_tarefas` ganha `criterio` obrigatório (observável; o validador recusa vagos como "funcionar", "ficar bom") e `comando` opcional (vira estágio do G0 só daquela tarefa). Nova ferramenta `concluir_tarefa` para o implementador: roda o G0 + `comando` e só registra a tarefa como pronta para revisão com saída 0 **depois da última edição**; a evidência (comando, código de saída, últimas linhas, horário) é preenchida pelo `ProjectManager` a partir dos eventos de ferramenta (`src/core/tool-events.ts`), nunca do texto do agente. Cartão mostra "sem evidência executável" quando for o caso. As tarefas com critério aparecem no cartão da fase Resumo para o usuário pegar critério fraco antes da implementação.
- **Origem:** superpowers `task-done` e contrato de conclusão (`superpowers-skills.md` T[alta]); ECC evidência RED/GREEN e "não inventar PASS" (`ecc-skills-verificacao.md` T[alta]); karpathy P4 (`karpathy-skills.md` §8.2 B).
- **Tipo:** ferramenta. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** alguns tokens por tarefa; comandos locais; zero chamada extra de modelo.
- **Medir:** porcentagem de tarefas com `comando`; rodadas do verificador por tarefa; tarefas aprovadas pelo verificador que depois o G0 reprova (deve ir a zero).
- **Depende de:** VERI-01, VERI-03; dimensão de planejamento (formato do plano).

### VERI-20. Medição da verificação por nível (o que prova que os níveis valem o que custam)

- **Problema:** a métrica de sucesso é só "terminou" (`manager.ts:1424`, INC-17); a técnica de verificação é contada como usada sem rodar (`src/ajustes/index.ts:246`, INC-19); nenhuma medição do app desde 08/12 (INC-43).
- **Mudança:** `registrar` (`manager.ts:1417`) passa a gravar: `nivel`, veredito do G0 por estágio, número de achados por severidade e por origem (detector, revisor, design), rodadas, `inconclusivos`, custo da verificação separado do custo do autor, e o rótulo posterior do usuário (M2: "Pedir ajuste" depois de verificado; restauração de snapshot depois de aprovado). Corrigir a terceira cláusula de `tecnicasDaExecucao` (`ajustes/index.ts:246`) para contar só o que rodou. Painel: custo por tarefa aprovada e M2 por nível; mostrar "não medido" quando faltar amostra. Os números do cartão da pergunta de nível (VERI-07) passam a vir daqui quando houver amostra.
- **Origem:** superpowers (custo por componente, faixas de variância, `superpowers-evolucao.md:56, 127`); ECC custo por sucesso e "unmeasured" (`ecc-skills-contexto-economia.md` T[media]).
- **Tipo:** medicao. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** zero.
- **Medir:** é o instrumento; critério de sucesso dos níveis: Equilibrada com M2 menor que Econômica por custo extra aceitável; Forte só se reduzir M2 de forma visível em relação à Equilibrada (senão rebaixar o que ela faz a mais).
- **Depende de:** INC-17, INC-19, INC-43.

### 3.1 Ordem sugerida

1. **Sem custo de modelo, corrige bugs de confiança:** VERI-01, VERI-04, VERI-09, VERI-10, VERI-17, VERI-08 (só o cálculo), VERI-20.
2. **Estrutura dos pareceres e níveis:** VERI-02, VERI-03, VERI-07 (com a pergunta), VERI-06, VERI-19.
3. **Interface:** VERI-11, depois VERI-12.
4. **Medir antes de ligar o LLM por padrão:** VERI-13 (banco rotulado), depois VERI-05 e VERI-15 nos níveis que a medida justificar.
5. **Por último e condicional:** VERI-16, VERI-18 (item do mapa), VERI-14 completo (depende da dimensão de contratos).

---

## 4. O que NÃO trazer, e por quê

| Não trazer | Por quê |
|---|---|
| Juiz LLM genérico no fim ("está correto?") como porteiro | v19: o dobro do custo sem discriminar (`README.md:120`); juiz de texto reprovou 58% das certas (`bench/hard/FUNIL.md:24`). A revisão final de VERI-15 é escopada a itens do plano e só no Forte |
| Revisor ou verificador no tier light | superpowers: Haiku pegou 0/10 e elogiou defeitos (`superpowers-evolucao.md:134`) |
| Revisor da mesma família do autor como única opinião | Juiz da mesma família aprovou 15/15 (`judge.ts:1-5`); por isso "preferir/exigir outro provedor" |
| Proibições anti-slop no prompt do implementador | Prosa no prompt geral ficou no ruído (4 tentativas); ECC e superpowers mostram efeito colateral de instrução negativa. Slop é pego por detector, descrição de ferramenta medida ou passada separada |
| Várias dimensões de revisão paralelas e o cético adversarial em todo achado (orch-review completo) | Custo multiplicado; o próprio ECC não mediu. No Armes: um revisor com seções; refutação adversarial no máximo para achado grave, e só depois de VERI-13 |
| GAN de 15 iterações e rubrica que premia originalidade (ECC `gan-style-harness`) | ~20x o custo declarado pelo próprio ECC; mesmo provedor; empurra para "impressionar" em vez de acertar o produto |
| `santa` (revisão em toda entrega) e `agent-evaluator` como juiz (ECC) | 2 a 3x por ciclo, sem medida; contraria economia |
| Rodar `check-evidence.js`, `verify.py`, hooks ou scripts dos repositórios | Política de execução zero para conteúdo importado; reimplementar em TS o que valer |
| Playwright como dependência do Armes para checar UI | Baixa navegador, precisa de rede; a janela escondida do Electron já renderiza. axe-core injetado cobre a parte de acessibilidade |
| Teste escrito pelo autor como prova de conclusão | Disciplina, não prova (0 de 8 no `DESENHO-VERIFICADORES.md:20`); a prova é G0 com protegidos, o revisor independente ou o humano |
| Mostrar orçamento ou nível de verificação no contexto a cada turno | v10: 2,8x o custo por quebrar o cache; o nível muda o fluxo, não o prompt |
| Classificar a dificuldade antes para escolher o nível sozinho | AUC 0,50 medida; quem escolhe é o usuário, com recomendação |
| "Se estiver em dúvida, pergunte" do karpathy como regra de verificação | Contraria a decisão 3; dúvida técnica vira suposição visível, e o nível Forte apenas revisa as suposições |

---

## 5. Riscos e perguntas em aberto

### 5.1 Riscos

1. **Detector barulhento vira custo e irritação.** Regex de slop e de segurança com falsos positivos gera devoluções inúteis. Mitigação: só linhas adicionadas, "duro" só para o inequívoco, avisos não bloqueiam na Econômica, taxa de disparo em VERI-20 e lista versionada como técnica.
2. **Fail-closed aumenta paradas.** Corrigir as aprovações silenciosas vai fazer o usuário ver mais cartões "não passou". É o comportamento correto, mas precisa de texto claro e de opção "aceitar assim" registrada.
3. **Autodetecção de comandos errada.** `npm test` que não existe ou que roda watch mode trava o G0. Mitigação: tempo máximo, detectar `--watch`, registrar como suposição visível, deixar o usuário corrigir no cartão.
4. **Prova literal pode ser burlada.** O verificador pode copiar um trecho real e inventar o efeito. A validação garante só a âncora, não a verdade; por isso FR e recall são medidos (VERI-13).
5. **Pior instância e portão duro podem endurecer demais o design.** Mais rodadas no começo. Mitigação: critérios por fase (sem "caráter" no layout) e limite de rodadas do nível.
6. **Outro provedor indisponível.** Sem chave do OpenRouter, a Forte não tem outro fabricante. Mitigação: cartão com escolha, nunca parada muda.
7. **Escopo do diff no Windows.** CRLF, BOM e formatador do projeto geram "deriva de estilo" falsa; normalizar antes de comparar.
8. **Não aditividade.** Detector + descrição + revisor + De-Sloppify podem pedir a mesma correção várias vezes. Cada peça entra como técnica separada, medida sozinha e depois em conjunto.
9. **Clique exploratório com efeito colateral.** Clicar em "Excluir" na janela escondida pode chamar a API local do projeto. Restringir a artefatos e páginas sem backend, ou com rede bloqueada na partição de captura (inferência: a partição já limita a rede a https, `imagens.ts:180`).

### 5.2 Perguntas para o dono

1. **Nível padrão recomendado no cartão:** Equilibrada, como proposto? E a pergunta deve sair na primeira bancada de **cada** projeto ou o app lembra a última escolha como padrão para projetos novos?
2. **Limites de promoção dos verificadores (VERI-13):** qual FR máximo e qual recall mínimo você aceita para ligar um verificador LLM por padrão? Sugestão para discutir: FR ≤ 15% e recall ≥ 70% no banco rotulado.
3. **Orçamento para o bench de calibração:** o banco rotulado com N=5 por configuração custa algumas dezenas de dólares (estimativa). Autoriza, e com qual teto?
4. **Na Econômica, a pergunta de segurança por gatilho** (opt-in a cada diff que toca auth/SQL) é aceitável, ou prefere que a Econômica nunca pergunte e só registre no cartão?
5. **Exigir outro provedor na Forte:** sem catálogo de outro fabricante, prefere rodar no mesmo provedor com aviso ou bloquear até configurar?
6. **axe-core como dependência do app** (MPL-2.0): pode empacotar? Senão, a auditoria fica só com as medidas próprias.
7. **Bancadas de documento** (publicação, esquemático, placa): a verificação delas deve ser só determinística (completude de seções, VERI-17) em todos os níveis, ou a Forte também paga um revisor LLM ali?
8. **Quem conserta na revisão final da Forte:** o autor original da bancada, ou um "corretor único" novo (como o superpowers), sabendo que o corretor novo custa um contexto inteiro a mais?
