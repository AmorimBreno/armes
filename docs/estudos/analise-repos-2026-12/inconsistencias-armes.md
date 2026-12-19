# Inconsistências do Armes: consolidadas e conferidas no código

- Repositório: `C:/Users/breno/Projects/armes`, branch `main`, commit **`1405cec`** (árvore limpa, só `bench/runs/live*` não rastreados, de 03/12).
- Fontes: os cinco relatórios em `scratchpad/analysis/` (`armes-fluxo.md` = **FX**, `armes-prompts.md` = **PR**, `armes-nucleo.md` = **NU**, `armes-docs.md` = **DC**, `armes-historia-testes.md` = **HT**). Cerca de 130 apontamentos originais viraram **64 inconsistências** (mesma causa = mesma inconsistência).
- Método: cada uma foi conferida lendo o arquivo e a linha no commit acima (Read/Grep/sed). Os números de linha dos relatórios batem com o código atual, com desvio de 1 a 5 linhas em alguns casos; abaixo vai a linha atual. Uma checagem externa só de leitura: `gh run list` (CI do Windows), para fechar HT I15.
- Status: **confirmada**, **parcial** (vale em parte; tratada como confirmada, com o que vale descrito) ou **refutada** (lista no fim).
- Severidade pelo efeito no objetivo do dono: guiar o desenvolvimento com menos correções, tirar dúvidas, verificar de verdade e gastar pouco medindo tudo.
- Esforço: P (até 1 dia), M (2 a 4 dias), G (1 semana ou mais).

---

## 1. Tabela-resumo

| ID | Título | Sev. | Tipo | Status | Esf. |
|---|---|---|---|---|---|
| INC-01 | Repasse do chefe descarta `aprovar` e `resposta` | alta | bug | confirmada | P |
| INC-02 | Verificador e revisor das bancadas nunca rodam; anti-slop e OWASP não chegam a quem roda | alta | config-morta | confirmada | M |
| INC-03 | Nenhuma bancada tem verificação executável; a técnica "verificar antes de parar" é só prosa | alta | lacuna-de-fluxo | confirmada | M |
| INC-04 | `check` esgotado aprova em silêncio e alimenta o chefe e a métrica como sucesso | alta | bug | confirmada | P |
| INC-05 | Parecer do verificador de design sem veredito (ou vazio) conta como aprovado | alta | bug | confirmada | P |
| INC-06 | Tarefa reprovada nas 2 rodadas é marcada feita e o cartão esconde | alta | lacuna-de-fluxo | confirmada | P |
| INC-07 | A regra "testar antes de parar" aceita qualquer bash e trata recusa/tempo esgotado como sucesso | alta | bug | confirmada | P |
| INC-08 | Corpo das skills ECC nunca chega ao agente; o prompt promete "peça pelo nome" sem ferramenta | alta | prompt-contraditorio | confirmada | P |
| INC-09 | Bancadas finas e o Planner da TAREFA não podem perguntar ao usuário | alta | lacuna-de-fluxo | confirmada | M |
| INC-10 | O front implementa antes de existir contrato de API/banco | alta | lacuna-de-fluxo | confirmada | G |
| INC-11 | Bancadas não leem planos nem decisões das outras (silos) | alta | lacuna-de-fluxo | confirmada | M |
| INC-12 | O chefe encadeia a próxima bancada sem saber o que a anterior entregou | alta | lacuna-de-fluxo | confirmada | M |
| INC-13 | Caminho TAREFA do projeto tem teto de 8 chamadas (Planner 6 + Implementer 12) | alta | bug | confirmada | P |
| INC-14 | Conversa do chefe: 8 falas de 600 caracteres, só em memória, tomada pelos avisos | alta | bug | confirmada | M |
| INC-15 | O contexto do chefe corta primeiro o resumo do projeto e as decisões | alta | bug | confirmada | P |
| INC-16 | Raciocínio "medium" medido não vale no app; perfil medido com Haiku, app usa DeepSeek Flash | alta | medicao | confirmada | M |
| INC-17 | Métrica de sucesso das técnicas é só "terminou" | alta | medicao | confirmada | M |
| INC-18 | Memória do projeto (`AGENTS.md`/`CLAUDE.md`) implementada e nunca chamada | media | config-morta | confirmada | M |
| INC-19 | Medição marca "verificar-antes-de-parar" como usada sem aplicá-la | media | medicao | confirmada | P |
| INC-20 | `concluir_fase`/`perguntar` encerram antes do "testar antes de parar" e do `check` | media | bug | confirmada | P |
| INC-21 | Orquestração para em silêncio quando a bancada para por tempo/US$/erro ou foi iniciada pelo usuário | media | lacuna-de-fluxo | confirmada | M |
| INC-22 | A infraestrutura escolhida não muda as bancadas; projeto pode nunca concluir | media | lacuna-de-fluxo | confirmada | M |
| INC-23 | Restaurar snapshot não volta o estado da descoberta nem das outras bancadas | media | bug | confirmada | M |
| INC-24 | Verificador de design cobra "caráter" no mockup neutro e não recebe os guias da fase | media | prompt-contraditorio | confirmada | P |
| INC-25 | Verificador de design: juiz LLM no modelo mais caro, sem medir discriminação | media | medicao | confirmada | M |
| INC-26 | Caminho TAREFA sem contexto do projeto, sem snapshot e sem escopo de escrita | media | lacuna-de-fluxo | confirmada | M |
| INC-27 | Aprovação do plano na TAREFA não oferece "Ajustar" | media | lacuna-de-fluxo | confirmada | P |
| INC-28 | Resumo por LLM e frase "Entendi como uma tarefa" em cada passo de bancada | media | duplicacao | confirmada | P |
| INC-29 | Prompts proíbem caminhos que o `gravarEm` permite | media | prompt-contraditorio | confirmada | P |
| INC-30 | Implementador do front: "só a tarefa da vez" x "toda tela com tudo e testes" | media | prompt-contraditorio | confirmada | P |
| INC-31 | `write_file` proíbe gravar "nos arquivos de teste visíveis" no app inteiro | media | prompt-contraditorio | confirmada | P |
| INC-32 | Empurrão "rode os testes" em bancadas que só produzem documentos | media | prompt-contraditorio | confirmada | P |
| INC-33 | Etapas "Escopo", "Integração" e "Entrega" são rótulos | media | lacuna-de-fluxo | confirmada | G |
| INC-34 | Bancada fina concluída marca todas as etapas como feitas e não relê o plano | media | bug | confirmada | P |
| INC-35 | Escopos de escrita das bancadas web se sobrepõem e nada impede execução em paralelo | media | lacuna-de-fluxo | confirmada | M |
| INC-36 | Decisões de produto são empurradas para fora pelas aprovações de fase | media | bug | confirmada | P |
| INC-37 | Textos fixos do chefe ficam depois do estado dinâmico (prefixo não cacheável) | media | bug | confirmada | P |
| INC-38 | Afinidade de sessão (`sessionId`) só no bench | media | bug | confirmada | P |
| INC-39 | `read_file` (e MCP) sem limite de tamanho | media | bug | confirmada | P |
| INC-40 | Detectores, funil, proteção de testes e anti-trapaça só no bench | media | config-morta | confirmada | M |
| INC-41 | Roteador light-first, cascata e `routing:` mortos no app; planejador sempre heavy | media | config-morta | confirmada | P |
| INC-42 | Orquestração do chefe só testada com um chefe de regex; testes pulam o parser | media | medicao | confirmada | M |
| INC-43 | Nenhuma medição do app desde 08/12 (roteiro invertido) | media | medicao | confirmada | M |
| INC-44 | `README.md` descreve interface e estado antigos | media | doc-desatualizada | confirmada | P |
| INC-45 | `docs/PARIDADE.md` desatualizado | media | doc-desatualizada | parcial | P |
| INC-46 | Handoffs e memória: regra de git e modelo de duas contas que não valem mais | media | doc-desatualizada | confirmada | P |
| INC-47 | Motor de fases genérico carrega texto da front-end | baixa | lacuna-de-fluxo | confirmada | M |
| INC-48 | Regras contraditórias do chefe para "arquitetura" e "plano" | baixa | prompt-contraditorio | confirmada | P |
| INC-49 | Dois cálculos de arquivo de plano | baixa | duplicacao | confirmada | P |
| INC-50 | Campo `workflow` da bancada aceito e ignorado | baixa | config-morta | confirmada | P |
| INC-51 | Responsivo "celular, tablet, desktop" x "não faça versão de celular" | baixa | prompt-contraditorio | confirmada | P |
| INC-52 | Número de opções da pergunta difere entre textos | baixa | duplicacao | confirmada | P |
| INC-53 | Consulta do chat global leva `BANCADA_HELP`; identidade dupla no system global | baixa | prompt-contraditorio | confirmada | P |
| INC-54 | Cartões ECC atribuídos a agentes errados e com stack fixa | baixa | config-morta | confirmada | P |
| INC-55 | O chefe só enxerga um cartão aberto por vez | baixa | lacuna-de-fluxo | confirmada | P |
| INC-56 | Duas fontes de verdade para tarefas feitas e seções aprovadas | baixa | duplicacao | confirmada | P |
| INC-57 | Bloco `bancada` duplicado some sem aviso | baixa | bug | confirmada | P |
| INC-58 | `.scratch/` não vai para o `.gitignore` | baixa | bug | confirmada | P |
| INC-59 | Release confere menos tipos que a CI | baixa | bug | confirmada | P |
| INC-60 | Lista de bloqueio do ECC duplicada | baixa | duplicacao | confirmada | P |
| INC-61 | Verificador somente leitura recebe `propor_*` | baixa | bug | confirmada | P |
| INC-62 | `docs/BANCADAS.md` e `docs/API.md` desatualizados (elenco, cartões, verificador) | baixa | doc-desatualizada | confirmada | P |
| INC-63 | `NUCLEO.md`, `PERMISSOES.md`, `IMPLEMENTACAO.md` e comentários com números velhos | baixa | doc-desatualizada | confirmada | P |
| INC-64 | Docs de recomendação superados e índices velhos (`ARQUITETURA-REVISAO`, `ESTUDOS-ANALISE`, `CLAUDE-CODE-POR-DENTRO`, `docs/README`, `bench/README`) | baixa | doc-desatualizada | confirmada | P |

---

## 2. Detalhe das confirmadas

### Alta

#### INC-01. Repasse do chefe descarta `aprovar` e `resposta`
- **Origem**: FX I-01 = PR P1 = HT I1.
- **Evidência**: `src/projects/manager.ts:1117` reconstrói o pedido só com `bench` e `pedido` (`ok.push({ bench: b.id, pedido: p.pedido })`), embora `extrairBancadas` leia os dois campos (`src/projects/orquestracao.ts:63-64`). `iniciarPedidos` depende deles (`manager.ts:1156-1158`, `1164`). O `BANCADA_HELP` manda o chefe usar `aprovar:true` e `resposta` (`orquestracao.ts:108, 110`). Os testes chamam `iniciarPedidos` direto (`test/descoberta-fases.test.ts:209, 491`), pulando `lerPedidosDeBancada`.
- **Efeito**: o usuário diz "pode seguir" ao chefe; o chefe emite `aprovar:true` com comentário; o código trata como "Pedir ajuste" e o designer refaz a fase aprovada (execução paga desperdiçada, a fase não avança pelo chat). Sem comentário, dá erro "diga o ajuste no pedido". A opção normalizada da pergunta some e sobra o casamento de palavras de `opcoesDaResposta` (`manager.ts:2669`), que falha com "a recomendada".
- **Correção**: em `lerPedidosDeBancada`, `ok.push({ ...p, bench: b.id })`. Teste pela porta pública: chefe de demo (`src/core/demo.ts`, `demoBancadaReply`) emitindo `aprovar:true` quando houver "Aprovação aberta", e `m.send(pid, "pode seguir")` até o cartão da fase seguinte.

#### INC-02. Verificador e revisor das bancadas nunca rodam; anti-slop e OWASP não chegam a quem roda
- **Origem**: FX I-02 = FX I-17 = PR P4 = NU I-3 = DC I-06 = HT I4.
- **Evidência**: `benchWorkflow` gera um nó único com o principal (`manager.ts:2601-2637`); `benchSession` usa o principal fora das fases (`manager.ts:991`). Agentes declarados e nunca executados: `verificador` e `revisor` da API (`bancadas/api/bancada.yaml:32-45`), `verificador` do firmware, `revisor` de banco, publicação, esquemático, placa e o `revisor` da front-end (nenhuma fase o usa). O comentário de `AgenteDef.principal` diz que os outros são chamados "pelo workflow" (`src/workbench/bancada.ts:35`), o que não existe. O cartão `08-code-review-anti-slop` só está nos revisores (`api/bancada.yaml:43`, `front-end/bancada.yaml:178`); `04-api-security-owasp` só no verificador/revisor da API; `09-madr-evolutionary-arch` não está em bancada nenhuma.
- **Efeito**: API, banco e firmware entregam sem nenhuma revisão independente; o "removedor de AI slop" de código, que é parte central do objetivo, não executa em lugar nenhum. A interface e a doc prometem algo que não roda.
- **Correção**: decisão em duas etapas. (1) Já: tirar os agentes não executados da UI ou rotulá-los "não executado", e levar as proibições do cartão 08 (stub disfarçado, `catch {}` mudo, `as any`, promessa solta) para as descrições de `write_file`/`edit_file` dos implementadores (canal que mediu +13 pontos). (2) Depois de medir: segundo nó em `benchWorkflow` com porta determinística primeiro (`check` com testes/lint) e o verificador LLM só quando houver contrato, no máximo 1 rodada. Respeitar a lição da v19: verificador genérico no fim dobrou o custo sem discriminar.

#### INC-03. Nenhuma bancada tem verificação executável; a técnica "verificar antes de parar" é só prosa
- **Origem**: NU I-4 (primeira parte) = DC I-07 = DC I-19.
- **Evidência**: nenhum `bancadas/*/bancada.yaml` tem `tecnicas:` (grep vazio). `tecnicas/verificar-antes-de-parar/tecnica.yaml` só tem `regra` e `maxTentativas`, sem `comando`; sem comando não vira `check` (`src/projects/bancada-config.ts:114-121`). Mesmo a `regra` só entra se a técnica estiver ligada (`src/ajustes/index.ts:272`, `primeiro("verificador", false)`). O desenho de `docs/DESENHO-VERIFICADORES.md` (contrato, `gate`, `onFail`) não tem código: o único `onFailure` é de `parallel` (`src/core/graph/types.ts:100`); o padrão da cascata segue `verify: "judge"` (`src/core/session.ts:1288`).
- **Efeito**: a qualidade de toda bancada depende do "testar antes de parar" (furado, INC-07) e, no front, de um juiz LLM. Nenhum build, teste ou lint obrigatório antes de dizer "concluído".
- **Correção**: contrato padrão por bancada no YAML (`verificacao: { comando, arquivosImutaveis: [test/] }`) convertido em `check` por `benchWorkflow`; build + testes na front-end, `tsc` + testes na API; documento: checagem de completude. Implementar os passos 1 a 4 do `DESENHO-VERIFICADORES.md` §4 (custo de API zero).

#### INC-04. `check` esgotado aprova em silêncio e alimenta o chefe e a métrica como sucesso
- **Origem**: DC I-01.
- **Evidência**: `runCheck` devolve `null` quando acabam as tentativas (`src/core/session.ts:1190`, `if (n >= max) return null;`), e o nó termina `ok`. O manager marca todas as etapas feitas (`manager.ts:2027`), avisa o chefe para seguir (`:2029`) e grava `sucesso: run.status === "done"` (`:1424`).
- **Efeito**: uma bancada com testes falhando aparece "Concluído", o chefe inicia a próxima e a medição conta acerto. É o "erro que segue adiante".
- **Correção**: `runCheck` devolver um veredito (`pass|fail|inconclusive`) gravado na execução; com `fail`, terminar como `failed` ou abrir um cartão ("aceitar assim / corrigir"); `avisarChefe` só em `pass`; métrica usa o veredito.

#### INC-05. Parecer do verificador de design sem veredito (ou vazio) conta como aprovado
- **Origem**: FX I-26 = PR P11 = HT I2 = DC I-30.
- **Evidência**: `src/projects/fases.ts:129-133`: sem a linha `VEREDITO`, aprova se não houver linha começando por "- ". As notas `N/5` e a regra "nenhuma nota abaixo de 4" do prompt (`front-end/bancada.yaml:171-175`) não são conferidas no código. O juiz do núcleo faz o contrário (ilegível reprova; `test/verifier.test.ts:12`).
- **Efeito**: parecer cortado, vazio ou em prosa ("o contraste está fraco") aprova a entrega.
- **Correção**: em `lerParecer`, sem veredito legível = `corrigir` com um pedido de formato; se repetir, cartão marcado "parecer ilegível". Conferir no código: nota < 4 ou `SLOP` diferente de "nenhum" = corrigir. Testes com `""` e prosa.

#### INC-06. Tarefa reprovada nas 2 rodadas é marcada feita e o cartão esconde
- **Origem**: HT I3 = DC I-31.
- **Evidência**: `fases.ts:175-178` chama `marcarFeita` e segue para a próxima tarefa mesmo com veredito "corrigir" na última rodada; `resumoDasTarefas` (`fases.ts:186-189`) lista todas como "Tarefas concluídas"; `e.parecer` é sobrescrito pela última tarefa.
- **Efeito**: a tarefa seguinte parte de uma base reprovada e o usuário não vê no checkpoint quais falharam.
- **Correção**: guardar `aprovada: boolean` e o parecer por tarefa; com reprovação final, parar num cartão daquela tarefa (aceitar assim / pedir ajuste / pular); no checkpoint, listar reprovadas com o parecer.

#### INC-07. A regra "testar antes de parar" aceita qualquer bash e trata recusa/tempo esgotado como sucesso
- **Origem**: NU I-7 = DC I-08.
- **Evidência**: `src/agent/loop.ts:335`: qualquer `bash` zera `dirty` (inclusive `ls`); `lastBashFailed` só olha `[exit 1-9]` e padrões de texto: `[exit null]` (tempo esgotado) e a recusa de permissão não contam como falha; o padrão `error(\[E\d+\])?:` casa com texto comum e `\d+ failed` casa "0 failed". Saídas de `rodar_comando` não contam como verificação. `testPassed` (mais estrito) só é usado com `verifyResult` e no `runCheck`.
- **Efeito**: um `npm test` negado ou expirado libera o encerramento; um `cat` de arquivo com `console.error:` gera cutucada falsa. É a principal porta de qualidade ligada no app.
- **Correção**: um classificador único de resultado de comando (reusar `testPassed`) aplicado a `bash` e `rodar_comando`; recusa e `[exit null]` contam como falha; só zerar `dirty` com comando reconhecido como verificação. Não é a v18 (parar só pelo teste); é corrigir o ambiente da regra, a classe de mudança que mais rendeu. Medir com replay barato.

#### INC-08. Corpo das skills ECC nunca chega ao agente; o prompt promete "peça pelo nome" sem ferramenta
- **Origem**: PR P2 = NU I-2 = DC I-02.
- **Evidência**: `src/workbench/bancada.ts:369` escreve o índice com a instrução de pedir o conteúdo pelo nome. Não há `ler_skill` no app (só no simulador, `src/agent/session.ts:143-146`); nenhum `.load(` em `src/`; `read_file` é confinado à pasta do projeto e os cartões ficam em `bancadas/ecc/skills/`. As skills do usuário entram inteiras (orçamento `MAX_USER_SKILLS_CHARS`).
- **Efeito**: os 10 cartões curados (contrato, BOLA, migrações, anti-slop) são 10 linhas de título; o agente recebe uma instrução impossível e pode gastar turnos tentando.
- **Correção**: imediata, trocar o texto do índice para não prometer. Depois medir duas opções: (a) ferramenta `ler_skill(nome)` com `SkillLoader.load()` existente (`src/workbench/loader.ts:150`), resultado como `toolResult` (não mexe no prefixo); (b) corpo dos 2 a 4 cartões do agente no `system` (estável, cacheável).

#### INC-09. Bancadas finas e o Planner da TAREFA não podem perguntar ao usuário
- **Origem**: FX I-03 = PR P8 (primeira parte) = DC I-21 = NU L-7.
- **Evidência**: `manager.ts:1002`: `perguntar`/`concluir_fase` só com `temFases(def)`; o grafo da bancada não tem nó `approval` (`manager.ts:2617-2634`); o Planner de `workflows/plan-and-build.yaml` só tem ferramentas de leitura.
- **Efeito**: API, banco, esquemático (tensões, fonte), firmware, placa e publicação decidem tudo sozinhos; dúvidas viram suposições invisíveis. Contraria "tirar todas as dúvidas" e a decisão de 16/12 (perguntas só do que muda o produto).
- **Correção**: dar `perguntar` a todo agente principal e ao Planner (o mecanismo de espera já existe em `ferramentasDaFase`); registrar como "Suposições" no plano o que o agente decidiu sem perguntar; uma fase mínima "Contrato e decisões" com cartão antes de implementar.

#### INC-10. O front implementa antes de existir contrato de API/banco
- **Origem**: FX I-04 = PR P24 = HT I10 (primeira parte).
- **Evidência**: ordem web Front-end, Banco, API (`manager.ts:88`); a front-end vai da descoberta à implementação inteira antes de avisar o chefe (`manager.ts:1868-1876`); o implementador deve ligar telas "pelo contrato que já existir" (`front-end/bancada.yaml:154`); `BANCADA_HELP` põe o front antes (`orquestracao.ts:112`).
- **Efeito** (inferência pelo fluxo): o front inventa rotas ou mocks, a API depois define outro contrato, e ninguém verifica a integração (INC-33).
- **Correção**: separar "descoberta + contrato" de "implementação": a fase de infraestrutura (ou uma fase nova) gera `plano/contrato-api.md` ou OpenAPI; a API implementa contra ele e o front consome; ponto de parada entre "Resumo e tarefas" e "Layout" quando a infra pede servidor.

#### INC-11. Bancadas não leem planos nem decisões das outras (silos)
- **Origem**: PR P12 = DC I-23 = HT I10 (segunda parte).
- **Evidência**: `benchTask` (`manager.ts:2647-2662`) usa só `r.decisions` + `b.decisions` da própria bancada e não cita outros planos; as decisões da descoberta ficam em `b.decisions` da front-end (`manager.ts:1854`); planos espalhados (`plano/front-end.md` x `src/PLANO-api.md`, `planFileOf`, `manager.ts:2640-2644`); os prompts de API e banco não citam o plano do front.
- **Efeito**: a API pode decidir contas, papéis ou armazenamento diferentes do que o usuário já escolheu na infraestrutura. Erro de continuidade estrutural.
- **Correção**: decisões de projeto num lugar só (ou `benchTask` com as decisões de todas as bancadas), planos em `plano/<bancada>.md`, e uma linha em `benchTask` listando os planos e contratos existentes para ler primeiro.

#### INC-12. O chefe encadeia a próxima bancada sem saber o que a anterior entregou
- **Origem**: FX I-07 = PR P8 (segunda parte) = HT I11.
- **Evidência**: `avisoDeFim` leva nome e uma frase (`orquestracao.ts:95-97`); o chefe não tem ferramentas para ler o plano; `onBenchEnd` avisa o chefe mesmo quando a bancada terminou sem gravar nada (`manager.ts:2029`, detalhe "terminou sem gravar arquivos"), e o `BANCADA_HELP` manda seguir para a próxima (`orquestracao.ts:113`).
- **Efeito**: o pedido para a próxima bancada é escrito às cegas; pendências e dúvidas deixadas no texto final se perdem; uma bancada vazia não interrompe a cadeia.
- **Correção**: "relatório de entrega" estruturado por bancada (feito, arquivos, contratos, pendências, suposições) gravado e injetado no aviso e no pedido seguinte; "concluída sem alterações" ou com pendência aberta não encadeia: abre cartão ao usuário.

#### INC-13. Caminho TAREFA do projeto tem teto de 8 chamadas (Planner 6 + Implementer 12)
- **Origem**: FX I-11 = NU I-1 = DC I-32.
- **Evidência**: `armes.config.yaml:95` (`maxIterations: 8`); o chat do projeto usa a config sem `limitesDaBancada` (`manager.ts:970-973`), enquanto as bancadas usam (`manager.ts:997-998`); cada turno de ferramenta passa por `guard.record` (`session.ts:1222`) e `guardCheck(1)` (`session.ts:1107`); `plan-and-build.yaml:20, 44` dá 6 + 12 turnos; o próprio arquivo diz "~6 no demo". `cfgPara` só troca `maxUsd` (`ajustes/index.ts:176`).
- **Efeito** (inferência sobre frequência): uma TAREFA real para no meio da implementação com "limite de 8 iterações" e pula o resumo.
- **Correção**: limites próprios para o chat do projeto (como `stop.bancada`), ou o `StopGuard` contar só passos e deixar turnos ao `maxTurns`; teste no modo demo com roteiro de 10+ turnos.

#### INC-14. Conversa do chefe: 8 falas de 600 caracteres, só em memória, tomada pelos avisos
- **Origem**: FX I-06 = NU I-14 = DC I-10 (primeira parte).
- **Evidência**: `session.ts:354-357` (`clip(text, 600)`, máximo 8); a sessão fixa nasce com `convo` vazio e `recover()` não o restaura (só `resumeSession` faz, `session.ts:537-553`); a sessão é refeita ao mudar qualquer ajuste (`manager.ts:326`, `refreshSessions` em `:426-438`) e ao renomear; cada aviso automático entra como fala do usuário (`avisarChefe` → `send` → `remember`, `session.ts:705`).
- **Efeito**: depois de 3 ou 4 bancadas encadeadas, o pedido original sai da janela; depois de trocar o modelo nas Configurações, o chefe esquece a conversa. O chefe é quem redige os pedidos das bancadas.
- **Correção**: restaurar as últimas falas da tabela de mensagens ao criar a sessão (mesma lógica de `resumeSession`); não contar avisos na janela; requisitos e decisões do usuário num registro persistente (INC-18).

#### INC-15. O contexto do chefe corta primeiro o resumo do projeto e as decisões
- **Origem**: FX I-05.
- **Evidência**: `manager.ts:1065-1066`: `clip(head + rest, 2400)` com `rest` = aprovação aberta (entrega até 600 + modelos), estado, decisões e, por último, o resumo do projeto; `clip` corta o fim (`manager.ts:115`); decisões podem ter até 2000 caracteres (`manager.ts:1854`).
- **Efeito**: com uma aprovação aberta e decisões longas, o chefe deixa de ver o que o usuário escreveu sobre o app.
- **Correção**: orçamento por seção, com resumo do projeto e decisões-chave fixos no topo e a entrega da fase por último; ou um "documento de produto" curto e estável no system.

#### INC-16. Raciocínio "medium" medido não vale no app; perfil medido com Haiku, app usa DeepSeek Flash
- **Origem**: NU I-5 = NU I-16 = DC I-03 = DC I-04.
- **Evidência**: `AGENT_PROFILE_V17.defaultReasoning: "medium"` (`src/agent/profile.ts:28`) não é lido (grep só acha a declaração, o registro `src/tecnicas/registry.ts:148` e o teste); o raciocínio vem do nível (`src/core/llm.ts:215-220`): medium = `low`, light = `minimal` (`armes.config.yaml:25, 28`). `docs/TECNICAS.md:50` admite "é ignorado", mas `test/profile.test.ts:13` afirma que bate com o bench (falsa segurança). Outras divergências: `maxTurns` 30 no app (12 no Implementer, `plan-and-build.yaml:44`) x 80 no bench; `requireWrite: false` (`session.ts:1092`); o `light` do app é `deepseek/deepseek-v4.1-flash` (`armes.config.yaml:27`), enquanto o README diz que os números são com Haiku 5.5.
- **Efeito**: o "padrão medido" que o app anuncia não é o que roda; o ganho de +17 pontos do raciocínio medium não está no produto, e nada mediu o app com o modelo light real.
- **Correção**: aplicar `prof.defaultReasoning` (ou o máximo entre nível e perfil) nos nós com ferramentas em `agentDriver`, ou remover o parâmetro do perfil e da técnica `perfil-v17`; ampliar `test/profile.test.ts` (turnos, `requireWrite`); medir o app com o modelo light configurado antes de chamar o perfil de medido.

#### INC-17. Métrica de sucesso das técnicas é só "terminou"
- **Origem**: NU I-8 = DC I-28 (e parte de DC I-01).
- **Evidência**: `manager.ts:1424` (`sucesso: run.status === "done"`). Não entram veredito do `check`, rodadas e veredito do verificador, `semAlteracoes`, nem "Pedir ajuste" do usuário. O `HANDOFF.md` §4.4 elegeu intervenção do usuário como métrica central.
- **Efeito**: o ciclo "medir e promover" de `docs/TECNICAS.md` compara taxa de conclusão, não qualidade nem retrabalho, que é exatamente o "menos correções" do objetivo.
- **Correção**: gravar por execução: resultado da última verificação, veredito e rodadas do verificador, `semAlteracoes`, ajuste pedido na fase seguinte e mensagens de correção do usuário; `sucesso = done && veredito != fail`.

### Média

#### INC-18. Memória do projeto (`AGENTS.md`/`CLAUDE.md`) implementada e nunca chamada
- **Origem**: FX I-23 = PR P21 = NU I-9 = DC I-09 = HT I9.
- **Evidência**: `loadProjectContext` (`src/workbench/project-context.ts:186`) tem teste (`test/project-context.test.ts`) e nenhum chamador em `src/`.
- **Efeito**: nenhum agente nem o chefe recebe convenções do projeto; a continuidade fica nas janelas curtas (INC-14) e nos planos por bancada.
- **Correção**: anexar o bloco ao system do `toolTask` e do chefe (prefixo estável; `test/cache-prefix.test.ts` cobre o cache); fazer a descoberta gravar um `AGENTS.md` do projeto, alinhado à decisão de 16/12 (memória nativa em TS).

#### INC-19. Medição marca "verificar-antes-de-parar" como usada sem aplicá-la
- **Origem**: FX I-25 = PR P9 = NU I-4 (segunda parte).
- **Evidência**: `src/ajustes/index.ts:246`, terceira cláusula do `||`, conta o verificador ativo quando a bancada não liga nenhum; a aplicação real exige estar ligado (`index.ts:272`). O comentário em `:235-237` diz o contrário. O perfil v17 também é atribuído a passos onde `verifyBeforeStop` foi zerado (`manager.ts:2604, 2631`).
- **Efeito**: toda execução de bancada fica registrada com uma técnica que não entrou; a comparação por versão fica contaminada.
- **Correção**: medir a partir do `usadas` efetivo da sessão (`benchSession` já o guarda) e do perfil efetivo do nó; remover a terceira cláusula; teste.

#### INC-20. `concluir_fase`/`perguntar` encerram antes do "testar antes de parar" e do `check`
- **Origem**: FX I-09.
- **Evidência**: as ferramentas de fase vão para todo agente não verificador, inclusive o implementador (`manager.ts:1002`); `encerrar` termina o laço (`loop.ts:347-348`) sem passar pela checagem de `verifyBeforeStop` nem pelo `review` (`loop.ts:283-305`).
- **Efeito**: numa tarefa de implementação, perguntar ou concluir encerra sem rodar testes, e nenhum agente os roda depois (o verificador de design só lê).
- **Correção**: aplicar a regra de parada quando a ferramenta pede `encerrar` em agente que grava, ou não oferecer `concluir_fase` ao implementador nas tarefas.

#### INC-21. Orquestração para em silêncio quando a bancada para por tempo/US$/erro ou foi iniciada pelo usuário
- **Origem**: FX I-29 = HT I12.
- **Evidência**: `avisarChefe` exige `state === "done"` e `peloChefe` (`manager.ts:1134`); `startBench` sem `peloChefe` apaga a marca (`manager.ts:2244-2247`); a retomada automática só vale para limite de turnos (`fases.ts:61`, regex; `manager.ts:1998`); outros motivos caem em `parar` → `idle` (`manager.ts:2017`).
- **Efeito**: o usuário vê "Parado" sem próximo passo; o designer que bate nos 1.800 s fica parado (inferência sobre frequência).
- **Correção**: avisar o chefe em todo fim com motivo estruturado (`stopKind: maxTurns | time | usd | repeat | error`) e um cartão "continuar / ajustar / parar"; trocar o regex por esse código.

#### INC-22. A infraestrutura escolhida não muda as bancadas; projeto pode nunca concluir
- **Origem**: FX I-08 = HT I10 (terceira parte).
- **Evidência**: o guia diz "Bancadas extras: nenhuma" no nível local (`bancadas/front-end/guias/infra.md:9`), mas o projeto web sempre nasce com API e Banco (`manager.ts:88`); o chefe vê só 8 decisões (`manager.ts:1058`) e não lê o plano; `lerPedidosDeBancada` recusa id fora do projeto (`manager.ts:1115-1116`); o projeto só fica "concluído" com todas as bancadas `done` (`manager.ts:829`).
- **Efeito** (inferência): app local recebe API e banco desnecessários, ou o projeto fica eternamente "em andamento"; app mobile que precisa de banco não ganha a bancada.
- **Correção**: a fase de infraestrutura grava uma decisão estruturada `bancadasNecessarias` que o manager aplica (marca as outras "não se aplica" ou propõe anexar).

#### INC-23. Restaurar snapshot não volta o estado da descoberta nem das outras bancadas
- **Origem**: FX I-10.
- **Evidência**: `restoreBench` (`manager.ts:2315-2360`) recalcula `files`, zera etapas e marca `restaurado` só na bancada restaurada; `b.fase` (aprovadas, tarefas, passo), `b.decisions` e o estado `done` das outras bancadas ficam como estavam, embora o snapshot valha para a pasta inteira.
- **Efeito**: restaurar a front-end para antes do design system apaga `plano/front-end.md`, mas as fases seguem "aprovadas"; o passo seguinte recebe "O plano ainda não existe" (`fases.ts:298`). Outras bancadas seguem "concluídas" com arquivos revertidos.
- **Correção**: guardar `b.fase` e decisões junto do snapshot e restaurá-los; avisar quais bancadas foram afetadas e voltá-las a "não concluída".

#### INC-24. Verificador de design cobra "caráter" no mockup neutro e não recebe os guias da fase
- **Origem**: PR P3.
- **Evidência**: a fase `layout` pede caixas neutras, sem estilo final (`front-end/bancada.yaml:70`) e tem `verificar: true` (`:72`); o verificador diz que correto mas genérico não passa (`:167-168`) e dá nota de "qualidade e caráter" (`:171`). `pedidoDaFase` só passa ao verificador guias que casam `/verifica/` + o de design (`manager.ts:1774`): no layout ele não recebe `implementacao.md`; em animações não recebe `animacao.md`.
- **Efeito** (inferência pelo fluxo): mockups corretos tendem a ser reprovados por genéricos, gerando até 2 rodadas que empurram estilização antes da hora; as regras de animação, as mais verificáveis, não são cobradas.
- **Correção**: passar ao verificador todos os guias da fase e um campo `criterios` por fase no YAML (no layout: estrutura, fluxo, estados e fidelidade; sem notas de caráter e tipografia).

#### INC-25. Verificador de design: juiz LLM no modelo mais caro, sem medir discriminação
- **Origem**: FX I-30 = DC I-20 = HT I5 (parte de custo).
- **Evidência**: `checarOutroProvedor` ordena por `nivelSugerido` com heavy primeiro e pega o primeiro (`manager.ts:1735-1749`); roda até 3 vezes por entrega em 6 fases e em cada tarefa. Nada registra concordância com o usuário; o `HANDOFF.md` §4.5 previa calibrar com 10 a 15 pares cegos.
- **Efeito**: custo alto e não medido; risco de falsos rejeites como o juiz de texto do bench (58% das soluções certas reprovadas), embora este use capturas (diferença real, não medida).
- **Correção**: nível médio por padrão com escolha do usuário (encaixa na decisão "forte / equilibrada / econômica"); registrar cada parecer e a decisão final do usuário; complementar com checagens determinísticas baratas (build, console sem erro, contraste, botões sem handler).

#### INC-26. Caminho TAREFA sem contexto do projeto, sem snapshot e sem escopo de escrita
- **Origem**: FX I-13 = PR P5.
- **Evidência**: `handle` chama `execute(text)` com a mensagem crua e descarta o resumo da linha "TAREFA:" (`session.ts:736-737`); o Planner recebe só `Tarefa: {{task}}` (`plan-and-build.yaml:25-27`); snapshots só existem em `startBench`/`restoreBench`/`onBenchEnd` (`manager.ts:1970, 2273, 2330`); o Implementer não tem `writePaths`.
- **Efeito**: "faz aquilo que falamos" vira tarefa sem conteúdo; uma TAREFA que estraga arquivos não tem ponto de restauração.
- **Correção**: passar ao `execute` o resumo do TAREFA + contexto (decisões, planos relevantes, últimas falas); snapshot antes de qualquer execução que grava; Planner produzir critérios de aceite e "como verificar".

#### INC-27. Aprovação do plano na TAREFA não oferece "Ajustar"
- **Origem**: FX I-12.
- **Evidência**: cartão com `["Aprovar", "Rejeitar"]` (`manager.ts:1298`); `decide` mapeia só aprovar/rejeitar (`manager.ts:2173`); o workflow tem `revise: plan` e `maxRevisions: 5` (`plan-and-build.yaml:34-35`) e o núcleo aceita `revise` (`session.ts:927-934`); o ramo "Ajustar" (`manager.ts:1303`) é inalcançável.
- **Correção**: terceira opção com texto livre enviando `{ kind: "revise", feedback }`.

#### INC-28. Resumo por LLM e frase "Entendi como uma tarefa" em cada passo de bancada
- **Origem**: FX I-14 = PR P13.
- **Evidência**: `execute` sempre diz a frase inicial (`session.ts:810`) e, em `done`, chama `summarize` no nível medium (`session.ts:865, 1387-1426`), também nas sessões de bancada, que não têm `persona` e se chamam "Commander" (`session.ts:237-239`); o manager grava essas mensagens no chat com a marca da bancada (`manager.ts:1270-1279`, sem filtro).
- **Efeito**: na front-end, cada pergunta, entrega, parecer e tarefa gera uma chamada paga a mais e duas mensagens de sistema; mistura "Commander" com "Chefe do projeto".
- **Correção**: opção de sessão `semResumo` para bancadas (o manager já monta cartões e resumo sem modelo); resumo determinístico por template.

#### INC-29. Prompts proíbem caminhos que o `gravarEm` permite
- **Origem**: FX I-15 = PR P14 = DC I-24.
- **Evidência**: API "Não grave fora de src/, test/ e openapi/" x `package.json` (`api/bancada.yaml:29-31`); Banco "Grave só em db/, src/db/ e test/" x `package.json` (`banco-de-dados/bancada.yaml:25, 28`); front-end lista 5 pastas x `index.html`, `package.json` (`front-end/bancada.yaml:148, 156`), e o núcleo soma `artefatos/**` (`manager.ts:2629`). `benchTask`/`pedidoDoPasso` já anexam a lista certa (`manager.ts:2659`, `fases.ts:310`).
- **Efeito**: duas regras opostas; um app Vite precisa de `index.html` e dependências.
- **Correção**: tirar as listas de pastas dos prompts dos YAMLs; deixar só a frase gerada do `gravarEm`.

#### INC-30. Implementador do front: "só a tarefa da vez" x "toda tela com tudo e testes"
- **Origem**: FX I-16.
- **Evidência**: `front-end/bancada.yaml:152-155` manda não antecipar a fase seguinte e, ao mesmo tempo, exige estados, teclado, rótulos e testes passando em toda tarefa; o guia deixa isso para "Detalhes" (`guias/implementacao.md:13-16, 33`).
- **Correção**: mover as exigências por fase para o `objetivo` da fase e deixar o prompt do agente neutro.

#### INC-31. `write_file` proíbe gravar "nos arquivos de teste visíveis" no app inteiro
- **Origem**: PR P7.
- **Evidência**: `src/agent/profile.ts:42` (frase herdada do bench, onde os testes visíveis são do avaliador), valendo para bancadas e chat; os implementadores devem escrever testes (`front-end/bancada.yaml:155`, `api/bancada.yaml:29-31`).
- **Efeito**: regra no canal de maior peso medido contradiz o prompt; risco de não criar testes ou criá-los fora de `test/`, onde o `gravarEm` recusa.
- **Correção**: trocar por "não afrouxe nem apague testes existentes para fazê-los passar" ou um `tool-perfil` próprio do app.

#### INC-32. Empurrão "rode os testes" em bancadas que só produzem documentos
- **Origem**: PR P10.
- **Evidência**: `verifyBeforeStop` só é zerado em bancadas com fases e papel diferente de implementador (`manager.ts:2604`); esquemático, placa e publicação gravam documentos (`hw/**`, `publicacao/**`) e recebem até 4 cutucadas de testes (`loop.ts:289`).
- **Correção**: campo `verificacao: testes | documento | nenhuma` no YAML que escolhe o empurrão; para documento, checagem de completude contra as etapas.

#### INC-33. Etapas "Escopo", "Integração" e "Entrega" são rótulos
- **Origem**: FX I-18 = DC I-33.
- **Evidência**: `manager.ts:833-842`: "Escopo" vira feito quando qualquer coisa começa; "Integração" e "Entrega" dependem do mesmo `allDone`/`done`. Nenhum agente roda nelas; o chefe e o chat global leem como estado real.
- **Correção**: transformar em fases reais (especificação aprovada; verificação cruzada entre bancadas e teste de integração; checklist de entrega com teste de ponta a ponta) ou tirá-las da tela.

#### INC-34. Bancada fina concluída marca todas as etapas como feitas e não relê o plano
- **Origem**: FX I-19 = DC I-22.
- **Evidência**: `manager.ts:2027` marca tudo feito; `benchTask` manda registrar o plano, não lê-lo antes (`manager.ts:2651`). `docs/API.md:387` admite.
- **Correção**: etapas marcadas por ferramenta (como `definir_tarefas`) ou pelo veredito; `benchTask` mandar ler o plano primeiro, como `pedidoDoPasso` faz.

#### INC-35. Escopos de escrita das bancadas web se sobrepõem e nada impede execução em paralelo
- **Origem**: FX I-20.
- **Evidência**: front `src/**, test/**, package.json`; API `src/**, test/**, package.json`; banco `src/db/**, test/**, package.json`; o chefe pode iniciar até 3 bancadas por resposta (`orquestracao.ts:11`); `startBench` só confere o estado da própria bancada (`manager.ts:2217-2219`); o plano da API cai em `src/PLANO-api.md`.
- **Correção**: pastas por bancada (`web/`, `api/`, `db/`) ou trava de escrita por caminho entre sessões do mesmo projeto; recusar início em paralelo de bancadas com escopos sobrepostos.

#### INC-36. Decisões de produto são empurradas para fora pelas aprovações de fase
- **Origem**: FX I-27.
- **Evidência**: toda resposta a cartão vira decisão, inclusive "Aprovar e seguir" (`manager.ts:1853-1854`); o chefe vê as 8 últimas (`:1058`).
- **Correção**: separar `aprovacoes` de `decisoes`; decisões com chave (tema) que substituem em vez de acumular.

#### INC-37. Textos fixos do chefe ficam depois do estado dinâmico (prefixo não cacheável)
- **Origem**: PR P6 = DC I-10 (segunda parte) = NU I-14 (parte de cache).
- **Evidência**: `BANCADA_HELP`, `DIAGRAM_HELP` e `ARTEFATO_HELP_BLOCO` vão no `prompt`, depois do cabeçalho com custo e decisões (`manager.ts:1066`; `session.ts:723-724`); o system do chefe é curto (`chefe.ts:15-27`). Efeito no cache é inferência (system abaixo do mínimo cacheável dos modelos Anthropic).
- **Efeito**: o agente mais chamado paga o prefixo cheio a cada mensagem e aviso, contra a lição medida de prefixo estável.
- **Correção**: mover os três textos para o system do chefe; deixar no prompt só estado + conversa + mensagem; medir no bench de custo.

#### INC-38. Afinidade de sessão (`sessionId`) só no bench
- **Origem**: NU I-6.
- **Evidência**: `src/agent/live.ts:67` passa `sessionId`; `PiProvider.options()` não (`src/providers/pi.ts:153-176`); no app só o `fauxDriver` do demo usa (`src/core/agent-driver.ts:50, 63`).
- **Efeito** (inferência sobre o roteamento do OpenRouter): turnos seguidos podem ir a provedores diferentes e perder cache.
- **Correção**: id por agente/execução em `toolTask`, levado no `TurnRequest` até `options()`; medir `cacheRead/(cacheRead+cacheWrite)` antes e depois.

#### INC-39. `read_file` (e MCP) sem limite de tamanho
- **Origem**: NU I-13.
- **Evidência**: `src/agent/tools.ts:187` lê o arquivo inteiro; o corte de 30 mil só vale para `bash` (`loop.ts:337`); `clipOutput` corta só o evento da UI (`src/core/tool-events.ts:46`). MCP: não conferido linha a linha (inferência pelo mesmo laço).
- **Efeito**: um `package-lock.json` vai inteiro para o histórico e é pago em todo turno seguinte.
- **Correção**: `read_file` com `offset`/`limit` e teto padrão, com o aviso no próprio resultado; `truncateChars` + spill para toda ferramenta.

#### INC-40. Detectores, funil, proteção de testes e anti-trapaça só no bench
- **Origem**: NU I-12.
- **Evidência**: `RepetitionDetector`, `NoProgressDetector`, `runFunnel`, `runVerifiers`, `snapshotHashes`, `detectCheating`, `buildIterationPrompt` sem chamador em `src/` fora de `src/core/loop/`. No app há só o hash do turno inteiro (`guard.ts:66-77`) e a falha repetida do bash (`loop.ts:357-366`).
- **Efeito**: ciclos A,B,A,B não são pegos; implementadores gravam em `test/**` e podem afrouxar testes.
- **Correção**: `snapshotHashes` dos testes no começo de uma tarefa e `violations` no `review` (custo zero); `RepetitionDetector` alimentado por `onToolStart`; `detectCheating` como aviso no cartão.

#### INC-41. Roteador light-first, cascata e `routing:` mortos no app; planejador sempre heavy
- **Origem**: NU I-11 = DC I-05 = NU I-10 (item de config).
- **Evidência**: `armes.config.yaml:31, 106-109` descreve o roteador light-first; nenhum código lê `routing` (grep em `src/` fora de `commander/` vazio); `Router`/`llmClassify` sem chamador no app; `cascade` com `tools` é recusado (`src/core/graph/validate.ts:400`); `PAPEL_PADRAO.planejador` = heavy (`src/workbench/bancada.ts:24`), então designer e infra-front rodam em Opus com raciocínio high.
- **Efeito**: a config sugere economia que o app não faz; a descoberta roda no modelo mais caro sem escolha explícita.
- **Correção**: remover o bloco `routing` e o comentário, ou ligar; decidir com o dono o nível de cada papel (encaixa no modo forte/equilibrado/econômico); mover `src/commander/` para "biblioteca do bench" se ficar sem uso.

#### INC-42. Orquestração do chefe só testada com um chefe de regex; testes pulam o parser
- **Origem**: HT I13.
- **Evidência**: `orquestracao.ts:1-4` (bloco em texto porque "serve ao modo demo"); `demoBancadaReply` (`src/core/demo.ts:60`) decide por regex; os testes de aprovação e resposta chamam métodos privados (`test/descoberta-fases.test.ts:209, 491`). As regras de quando repassar ficam em prosa no contexto (`orquestracao.ts:100-114`), formato que o bench mediu como sem efeito.
- **Efeito**: o bug INC-01 passou por isso; não há medida de acerto do roteamento do chefe com modelo real.
- **Correção**: eval de roteamento do chefe com modelo barato (casos: pergunta, ajuste, aprovação, resposta, aviso); se a acurácia for baixa, ferramenta `bancada({bench, acao, ...})` com regras na descrição.

#### INC-43. Nenhuma medição do app desde 08/12 (roteiro invertido)
- **Origem**: DC I-25.
- **Evidência**: `git log --since=2026-12-09 -- bench` vazio; os únicos `bench/runs/live*` não rastreados são de 03/12; `README.md:140` põe "portar a v17 e medir de novo" como item 1; desde então foram feitos chefe, fases, verificador de design e o app.
- **Efeito**: os números do README não valem para o Armes que o dono usa; mudanças de fluxo entram sem régua.
- **Correção**: bateria mínima do app (uma TAREFA e uma bancada, modelo light real) antes de mais funcionalidade de fluxo; nível 0 determinístico na CI (contrato do fluxo, US$ 0), conforme proposta de HT §7.

#### INC-44. `README.md` descreve interface e estado antigos
- **Origem**: NU I-10 (README) = DC I-11.
- **Evidência**: `README.md:29` cita `electron/` + `ui/` "em paralelo" (não existe pasta `electron/`; o app é `desktop/` + `design/catalogo`); a linha do tempo para em 08/12 (`:31-39`); `:45` diz que `toolTask` não usa a v17 (falso: `session.ts:1083-1092` usa perfil, corte 30 mil, verificação); `:49` "todos os números com Haiku 5.5" sem dizer que o app usa outro light; "Próximos passos" (`:138-147`) não registra o que foi feito.
- **Correção**: reescrever em torno do produto atual (projeto, chefe, bancadas, verificação), mantendo a seção de técnicas medidas e acrescentando as divergências bench x app (INC-16).

#### INC-45. `docs/PARIDADE.md` desatualizado (parcial)
- **Origem**: FX I-22 (parte) = HT I8 = DC I-12 = NU I-9 (parte doc).
- **Evidência**: há uma nota de 06/12 no topo dizendo que L1 foi feito (linha 13), o que **refuta** a parte "o doc diz que o app não executa ferramentas" como afirmação vigente. Continua errado na tabela: memória "NÃO TEM, grep vazio" (o código existe, não ligado); MCP "NÃO TEM" (há `src/tecnicas/mcp.ts`); skills "só sintético" (há loader, ECC e skills do usuário); checkpoints "NÃO TEM" (há `git-snapshot.ts` com restaurar); permissões "não ligado ao app" e "sem troca em tempo de execução" (há `policyForMode`, 4 modos); a linha 11 diz que o Armes "TEM" light-first e cascata (mortos no app, INC-41).
- **Correção**: refazer a tabela com coluna "estado em dezembro" e deixar como lacunas só hooks, compactação no laço real, memória ligada, subagentes, tarefas em segundo plano.

#### INC-46. Handoffs e memória: regra de git e modelo de duas contas que não valem mais
- **Origem**: DC I-15 = DC I-16 = DC I-17.
- **Evidência**: `HANDOFF.md:22` e `HANDOFF-PROGRESSO.md:3` mandam commit direto na `base-harness` e nunca na `main`; na prática o trabalho vai para a `main` (`main` = `origin/main`, 0/0) e `origin/base-harness` parou em `52ae2f7` (08/12). A memória `armes-fluxo-git-resiliencia.md` repete a regra antiga. `HANDOFF-ANTIGRAVITY.md:7-23` diz que nada é importado e que faltam `writePaths`, `loader.ts`, `git-snapshot.ts` (todos existem em `src/workbench/`); o que falta de fato é `src/workbench/verificadores/`. `HANDOFF-PROGRESSO.md` aponta "HANDOFF.md (v2)" e a UI `ui/`; `DIVISAO-CONTAS.md` descreve duas contas.
- **Efeito**: um agente que siga os handoffs ou a memória comete na branch errada ou refaz trabalho pronto.
- **Correção**: pergunta ao dono sobre a regra de git vigente; depois atualizar a memória e congelar os handoffs como históricos (`docs/historico/`) com um único `ROTEIRO.md` vivo.

### Baixa

#### INC-47. Motor de fases genérico carrega texto da front-end
- **Origem**: PR P15.
- **Evidência**: `definir_tarefas` cita as fases do front na descrição (`fases.ts:406`); o pedido do verificador manda ler design system e animação (`fases.ts:280`); a correção fala em "verificador de design" (`fases.ts:304`); a fase `resumo` é reconhecida pelo id (`fases.ts:294, 309`); o guia de verificação é fixo por nome (`manager.ts:1774`).
- **Efeito**: ligar fases em API ou banco (caminho natural para INC-09) produziria prompts errados.
- **Correção**: mover esses textos para o YAML por fase (`criterios`, `leiaNoPlano`, `nomeDoVerificador`, `registraTarefas`).

#### INC-48. Regras contraditórias do chefe para "arquitetura" e "plano"
- **Origem**: FX I-28.
- **Evidência**: o menu manda "Desenhe a arquitetura do projeto" (`manager.ts:561`); o system manda "planejar ou projetar" para a bancada (`chefe.ts:20`); o contexto diz que desenhar arquitetura é bloco diagrama (`manager.ts:1066`); o `BANCADA_HELP` manda iniciar a descoberta do front para "construir, planejar ou desenhar o app" (`orquestracao.ts:111`).
- **Efeito** (inferência): a mesma opção pode virar um diagrama sem leitura do código ou o início da descoberta; o diagrama não vai a nenhuma bancada.
- **Correção**: uma regra só, e o diagrama aprovado entrar no `benchTask`.

#### INC-49. Dois cálculos de arquivo de plano
- **Origem**: FX I-21 = HT I7.
- **Evidência**: `planFileOf` (`manager.ts:2640-2644`) x `planoDe` com `PLANO-<id>.md` na raiz (`fases.ts:248-250`); o comentário em `src/workbench/bancada.ts:99` diz que o padrão é `planFileOf`.
- **Correção**: uma função e uma pasta (`plano/<bancada>.md`) para todas.

#### INC-50. Campo `workflow` da bancada aceito e ignorado
- **Origem**: FX I-24 (e parte de NU I-3).
- **Evidência**: validado e guardado (`src/workbench/bancada.ts:256-257, 319`), nunca lido (grep `def.workflow` vazio).
- **Correção**: recusar o campo até existir, ou implementá-lo (lugar natural para o nó de verificação de INC-02).

#### INC-51. Responsivo "celular, tablet, desktop" x "não faça versão de celular"
- **Origem**: PR P17.
- **Evidência**: `bancadas/front-end/guias/implementacao.md:33` e o objetivo da fase `detalhes` pedem responsivo; `plataformaDoProjeto("web")` proíbe versão ou captura de celular sem pedido (`fases.ts:254-255`); o verificador só captura desktop.
- **Correção**: pergunta ao dono; uma regra só, inclusive nos tamanhos que `capturar_tela` usa por fase.

#### INC-52. Número de opções da pergunta difere entre textos
- **Origem**: PR P18.
- **Evidência**: designer e "como terminar": 2 a 4 (`front-end/bancada.yaml:112`, `fases.ts:294`); ferramenta: 1 a 6 (`fases.ts:23, 366`).
- **Correção**: alinhar o validador da ferramenta e tirar o número da prosa.

#### INC-53. Consulta do chat global leva `BANCADA_HELP`; identidade dupla no system global
- **Origem**: PR P19 = PR P20.
- **Evidência**: `consultarChefe` usa `contextText` inteiro (`manager.ts:303-305`; `global.ts:240-247`), que ensina a iniciar bancadas, e diz para não abrir tarefa; um bloco `bancada` volta cru (`global.ts:251`). `systemLive` diz que não é o chefe (`global.ts:390`) e depois "Você é o Armes" (`:395`).
- **Correção**: contexto de consulta só com estado; uma identidade só.

#### INC-54. Cartões ECC atribuídos a agentes errados e com stack fixa
- **Origem**: PR P22.
- **Evidência**: o implementador de interface e o firmware recebem `05-tdd-contract-verification` (`front-end/bancada.yaml:147`; `firmware/bancada.yaml:24, 33`), que trata de `fastify.inject()` (`bancadas/ecc/skills/05-*.md:7`). Hoje inofensivo (só o título chega, INC-08); deixa de ser quando o corpo chegar.
- **Correção**: revisar a atribuição antes de corrigir INC-08; a stack deve sair de decisão do usuário.

#### INC-55. O chefe só enxerga um cartão aberto por vez
- **Origem**: PR P23.
- **Evidência**: `aprovacaoParaOChefe` devolve a pergunta mais recente ou o cartão de fase (`manager.ts:1072-1093`).
- **Efeito**: com duas bancadas esperando, a resposta pode ir para a errada.
- **Correção**: listar todos os cartões abertos com o id da bancada.

#### INC-56. Duas fontes de verdade para tarefas feitas e seções aprovadas
- **Origem**: PR P25.
- **Evidência**: o código marca `EstadoFases.tarefas` (`fases.ts:182-184, 208`); o guia manda marcar `- [x]` no plano; `modelo-plano.md:3-5` pede seções "aprovada", mas nenhum pedido manda marcar a fase anterior.
- **Correção**: o Armes atualizar as marcas do plano deterministicamente, ou o pedido incluir "marque a seção X como aprovada".

#### INC-57. Bloco `bancada` duplicado some sem aviso
- **Origem**: HT I16.
- **Evidência**: `orquestracao.ts:62` devolve `""` sem `erros.push`.
- **Correção**: registrar em `erros`.

#### INC-58. `.scratch/` não vai para o `.gitignore`
- **Origem**: NU I-15.
- **Evidência**: spill em `.scratch/` (`profile.ts:98-104`); `ensureGitignore` só acrescenta `.armes/` (`manager.ts:2585-2596`).
- **Correção**: acrescentar `.scratch/` e limpar `saida-N.txt` no fim.

#### INC-59. Release confere menos tipos que a CI
- **Origem**: HT I14.
- **Evidência**: `.github/workflows/release.yml:47` (`npx tsc --noEmit`) x `windows.yml:17` (`npm run typecheck`, que inclui `ui/tsconfig.json`, `package.json:21`).
- **Correção**: usar `npm run typecheck` no release (ou, se `ui/` não é mais produto, tirá-lo do typecheck e ajustar os dois).

#### INC-60. Lista de bloqueio do ECC duplicada
- **Origem**: DC I-36.
- **Evidência**: `scripts/import-ecc.mjs:21` e `src/workbench/ecc-sanitizer.ts:15` mantêm cada um a sua `ECC_BLOCKLIST` (hoje iguais, segundo DC; não refiz o diff).
- **Correção**: o script importar a lista do módulo compilado, ou um JSON único; teste de igualdade.

#### INC-61. Verificador somente leitura recebe `propor_*`
- **Origem**: PR P16 (parte de código).
- **Evidência**: `benchSession` chama `ferramentasDaBancada(pid, bid, def, dir)` sem `{ propor: false }` para qualquer agente (`manager.ts:1004`; assinatura em `bancada-config.ts:128`); `docs/API.md:332` diz que só o principal tem.
- **Correção**: passar `propor: a.principal`.

#### INC-62. `docs/BANCADAS.md` e `docs/API.md` desatualizados
- **Origem**: FX I-22 = PR P16 = HT I5 = HT I6 = DC I-18 = NU I-10 (BANCADAS).
- **Evidência**: `docs/BANCADAS.md:33` lista a front-end como "implementador (principal), revisor" com `gravarEm` sem `plano/**` (o YAML tem designer, infra-front, implementador, verificador-design, revisor); `:41` diz que o verificador entra em API e Firmware (não roda, INC-02); `:54` cita o botão "Pular para a implementação" (o cartão só tem aprovar/ajustar, `fases.ts:217`); `:56` diz que a bancada para num cartão de escolha de modelo (o código escolhe sozinho, `manager.ts:1749-1756`). `docs/API.md:332` (propostas, INC-61). Comentário falso em `manager.ts:172` ("o mesmo da config"): a config aponta `plan-and-implement.yaml` (`armes.config.yaml:111`) e os projetos usam `plan-and-build.yaml` (`server.ts:174`).
- **Correção**: gerar a tabela de bancadas a partir dos YAMLs (script), corrigir os três parágrafos e o comentário.

#### INC-63. `NUCLEO.md`, `PERMISSOES.md`, `IMPLEMENTACAO.md` e comentários com números velhos
- **Origem**: NU I-10 = DC I-13 = DC I-14 = DC I-35 (parte).
- **Evidência**: `docs/NUCLEO.md:92` e `src/core/graph/types.ts:65` ("padrão 12" turnos; real 30, `profile.ts:29`); `NUCLEO.md:138` (corte 12.000; real 30.000); `docs/PERMISSOES.md:25` e `docs/IMPLEMENTACAO.md:93` (bash 25 s; real 120 s, `permissions.ts:88`); `IMPLEMENTACAO.md:55-56` (grafo e perfis de provedor "não implementado"); `:92` (seis ferramentas com `grep`; são cinco).
- **Correção**: corrigir e apontar `src/agent/profile.ts` como fonte única; marcar `IMPLEMENTACAO.md` como retrato de 03/12.

#### INC-64. Docs de recomendação superados e índices velhos
- **Origem**: DC I-26 = DC I-34 = DC I-35 = DC I-29 = HT I15.
- **Evidência**: `docs/ARQUITETURA-REVISAO.md:26, 196` recomenda verificador independente no fim (Fase 2), medido depois como sem ganho (v19); `docs/ESTUDOS-ANALISE.md:17` põe descrições de ferramenta na mesma conta de "prosa que não soma" (contra os +13 pontos medidos); `docs/CLAUDE-CODE-POR-DENTRO.md:50` recomenda orçamento por turno (v10: 2,8x o custo) e o texto de oráculo classificado depois como sobreajuste. `docs/README.md` cita 11 arquivos dos 27 de `docs/` e aponta `ui/` com documentos inexistentes; `bench/README.md:18` diz que a CI do Windows nunca rodou, mas `gh run list` mostra execuções com sucesso em 14 e 15/12.
- **Correção**: carimbo "superado por" no topo de cada doc de recomendação, com o resultado medido; índice gerado; corrigir a linha da CI.

---

## 3. Refutadas (ou partes refutadas)

1. **DC I-27 ("textos de ferramenta e detector de verificação própria ainda falam em `/tmp`")**: refutada no caminho padrão do app. O perfil padrão tem `parity: true` (`src/agent/profile.ts:23`; `tecnicas/perfil-v17/tecnica.yaml:14`), e `parityTools` troca "em /tmp" por ".scratch/" na descrição do bash (`profile.ts:61`). O `ownCheck` com `\/tmp\/` (`loop.ts:334`) e a cutucada com "/tmp" só agem com `requireOwnCheck`, que o app não usa (só `src/agent/live.ts:31, 113`, bench). Resta só um risco teórico se alguém criar um perfil sem paridade.
2. **Parte de FX I-22 / HT I8 / DC I-12 ("`docs/PARIDADE.md` diz que o app não executa ferramentas")**: refutada como afirmação vigente: a linha 13 tem uma atualização de 06/12 dizendo que L1 foi feito. O resto da tabela segue errado (INC-45).
3. **Parte de FX I-22 ("tirar `OPC_PULAR` e `modeloPara` como código morto")**: refutada como defeito. Os dois são mantidos de propósito para cartões antigos ainda respondíveis: `fases.ts:216` diz que `OPC_PULAR` continua aceito em cartões antigos, e `manager.ts:1634` filtra cartões com `modeloPara`. A doc é que está errada (INC-62).
4. **HT I15 marcada como "não conferida" pelo analista**: agora confirmada (INC-64) pelas execuções verdes da CI no GitHub; não é refutação, só fechamento da dúvida.

Nenhuma outra inconsistência dos cinco relatórios foi refutada: todas as demais batem com o código em `1405cec`, com as ressalvas de inferência marcadas em cada item (efeitos sobre frequência, cache e roteamento do OpenRouter não foram medidos aqui).
