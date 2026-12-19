# Auditoria de todos os prompts do Armes

Escopo: todo texto que chega a um modelo no Armes (system, mensagem do usuário montada pelo app, descrições de ferramentas, empurrões injetados pelo laço, guias, modelos de plano e cartões de skill). Código lido em `C:/Users/breno/Projects/armes`, commit `1405cec`. Nenhum arquivo do Armes foi alterado. Inferências estão marcadas como **(inferência)**. Tokens estimados como caracteres / 3,6 (português). Linhas de `src/projects/orquestracao.ts` são as do próprio arquivo (`avisoDeFim` na 95, `BANCADA_HELP` de 100 a 114).

---

## 1. Como os prompts funcionam de ponta a ponta

### 1.1 Chat do projeto (chefe)

- `ProjectManager.chat()` (`src/projects/manager.ts:965-978`) cria uma `Session` do núcleo com `persona.system = systemDoChefe(r)` (`src/projects/chefe.ts:16-28`) e `context = contextText(pid)` (`manager.ts:1053-1067`). As ferramentas `propor_*` entram como `extraTools`, mas só os nós com ferramentas do workflow do chat (Planner/Implementer) as recebem; o chefe em si responde sem ferramentas (comentário em `orquestracao.ts:1-10`).
- A cada mensagem, `Session.handle()` (`src/core/session.ts:700-750`) faz UMA chamada ao modelo: `system` = `systemDoChefe` (ou `ROUTER_SYSTEM`, `session.ts:153-156`, na sessão principal fora de projetos); `prompt` = contexto + "Conversa recente" (as 8 últimas falas, cortadas em 600 caracteres, `session.ts:354-357`) + "Mensagem do usuário". Não é uma conversa multi-turno: a cada turno o histórico é reconstruído como texto dentro de uma única mensagem.
- `contextText` monta, nesta ordem: cabeçalho dinâmico (projeto, bancadas e estado, ids, foco, "Pergunta aberta" ou "Aprovação aberta", resumo de estado com custo, 8 últimas decisões, resumo do projeto; cortado em 2400 caracteres) e DEPOIS os textos fixos `BANCADA_HELP`, `DIAGRAM_HELP` (`src/projects/diagrams.ts:177-181`), uma frase "diagrama não é TAREFA", `ARTEFATO_HELP_BLOCO` (`src/projects/artefatos.ts:397-401`) e uma frase "artefato não é TAREFA".
- Roteamento da resposta: se começa com `TAREFA:` (`session.ts:709-716, 736-738`), `execute(text)` roda `workflows/plan-and-build.yaml` (Planner heavy só-leitura, 6 turnos; aprovação; Implementer light, 12 turnos) e, no fim, `summarize()` (`session.ts:1387-1430`) faz mais uma chamada para resumir modelos e custos. Senão é conversa: `extrairBancadas` (`orquestracao.ts:26-73`) tira os blocos ```` ```bancada ````, `lerPedidosDeBancada` (`manager.ts:1108-1124`) valida os ids e `iniciarPedidos` (`manager.ts:1149-1177`) repassa aprovação de fase, resposta de pergunta ou inicia a bancada.
- Quando termina uma bancada que o chefe iniciou, `avisarChefe` (`manager.ts:1130-1146`) envia `avisoDeFim(...)` como se fosse mensagem do usuário (até 6 seguidas, `MAX_AVISOS_SEGUIDOS`). O `detalhe` só diz "todas as fases aprovadas" (`manager.ts:1875`) ou "terminou sem gravar arquivos" (`manager.ts:2029`).

### 1.2 Chat global

- `GlobalChat.responderLive` (`src/projects/global.ts:399-436`): `system` = `systemLive(tools)` (`global.ts:388-397`, identidade, lista das ferramentas em texto, protocolo `FERRAMENTA: nome {json}`, roteiro para propor bancada, `ARTEFATO_HELP_BLOCO`); `prompt` = lista de projetos + 8 falas + mensagem; até 4 rodadas, cada resultado de ferramenta é concatenado no prompt.
- `consultar_chefe` (`global.ts:231-257`) chama o modelo com `systemDoChefe` + uma linha ("quem pergunta é o chat global... não abra tarefa") e `prompt` = o mesmo `contextText` do chefe (com `BANCADA_HELP`) + a pergunta. `repassar_ao_chefe` envia ao chefe com o prefixo "Do chat global:" (`global.ts:332`), que `systemDoChefe` manda tratar como pedido do usuário.

### 1.3 Bancadas sem fases (api, banco-de-dados, publicacao, esquematico, firmware, placa)

- `benchSession` (`manager.ts:988-1007`) roda SEMPRE o agente principal (`def.agentes.find(principal)`), salvo quando um passo de fases indica outro agente. Workflow de um nó (`benchWorkflow`, `manager.ts:2596-2637`): `system` = `promptDoAgente` (`src/workbench/bancada.ts:352-386`: prompt do YAML + índice de skills "nome: título" + skills do usuário inteiras até 12 mil caracteres) + regra do verificador-técnica (se ligada) + `DIAGRAM_HELP` + `ARTEFATO_HELP_FERRAMENTA` (se grava). O núcleo acrescenta `toolNote` (`session.ts:1457-1463`) e `<ambiente>` (`src/agent/profile.ts:90-96`) em `session.ts:1071`.
- Pedido (`{{task}}`) = `benchTask` (`manager.ts:2648-2662`): arquivo de plano (`<primeiro gravarEm de pasta>/PLANO-<id>.md`, ex. `src/PLANO-api.md`), projeto, resumo, etapas, decisões (do projeto e DESTA bancada), pedido do chefe, caminhos permitidos.
- Ferramentas: as 5 do perfil v17 com descrições ricas (`profile.ts:40-67`), `rodar_comando`/`mcp_*` se ligados, `propor_skill/agente/comando/mcp` (`src/projects/bancada-config.ts:209-260`) e `apresentar_artefato` (`artefatos.ts:621-630`). Não há `perguntar` nem `concluir_fase`.
- Laço: `runAgentLoop` (`src/agent/loop.ts`), com `verifyBeforeStop = 4` sempre que o nó grava (`session.ts:1092`), injetando mensagens de usuário fixas (`loop.ts:286-296`).

### 1.4 Bancada front-end (descoberta em fases)

- Cada passo é uma execução: o autor da fase (designer, infra-front ou implementador) ou o verificador (`src/projects/fases.ts`). O `system` é o do agente do passo (`benchWorkflow(def, ajuste, a.id)`), e o pedido é `pedidoDoPasso` (`fases.ts:262-314`), montado por `pedidoDaFase` (`manager.ts:1760-1792`): cabeçalho, plataforma (`fases.ts:253-259`), lista de fases, plano (ou "crie a partir do modelo"), objetivo/entrega da fase, tarefa e foco, continuação, parecer da correção, decisões (até 40), resposta do usuário, "como terminar", texto INTEIRO dos guias da fase e o modelo do plano (quando o plano não existe ou na fase resumo).
- O verificador recebe um pedido próprio (`fases.ts:276-291`): entrega, resumo do autor, artefatos, arquivos, instrução de captura, decisões e SÓ os guias que casam com `/verifica/` mais `guias/design-verificacao.md` fixo (`manager.ts:1772-1775`). Responde com `VEREDITO/NOTAS/CORRIGIR/SLOP`, lido por `lerParecer` (`fases.ts:129-134`); "corrigir" volta ao autor até 2 rodadas (`MAX_RODADAS`).
- Ferramentas extras: `perguntar`, `concluir_fase` (encerram a execução), `definir_tarefas` (só para quem é autor de fase de descoberta) (`fases.ts:354-453`), `ver_imagem` e `capturar_tela` (`src/projects/imagens.ts:88-190`). O verificador é forçado a ser de outro fabricante (`checarOutroProvedor`, `manager.ts:1729-1757`).

### 1.5 Outros textos que vão a modelo

- Resumo de execução: `session.ts:1411-1415` (system curto + dados reais + saídas do estado), ao fim de TODA execução concluída (`session.ts:865`), inclusive cada passo de bancada.
- Juiz (`src/core/loop/judge.ts`): só no nó com cascata (`session.ts:1288-1360`, `workflows/plan-implement-cascade.yaml`, não é o padrão).
- Verificador v19 (`src/agent/live.ts:49`), `requireOwnCheck` (`loop.ts:293-296`), classificador (`src/commander/llm-classifier.ts`), subtarefas (`src/commander/multi.ts:98-99`), Ralph loop (`src/core/loop/goal.ts`), prefixo sintético (`src/agent/prefix.ts`, `src/agent/session.ts`): só bench/simulador; o app não usa.

---

## 2. Tabela de todos os prompts

Estável = idêntico entre turnos/execuções do mesmo agente (bom para cache). Volátil = muda a cada turno ou execução.

| # | Prompt | Onde | Agente | ~Tokens | Posição | Estabilidade |
|---|---|---|---|---|---|---|
| 1 | `systemDoChefe` | `src/projects/chefe.ts:16-28` | Chefe do projeto | ~300 (+ até ~1100 das instruções do usuário) | system | Estável (muda só com nome do projeto/instruções) |
| 2 | Cabeçalho de estado do chefe (projeto, bancadas, ids, foco, pergunta/aprovação aberta, resumo, decisões) | `manager.ts:1053-1065`, `chefe.ts:60-73`, `manager.ts:1072-1093, 1096-1105` | Chefe | até ~650 | início do prompt | Volátil (custo, estado, decisões) |
| 3 | `BANCADA_HELP` | `orquestracao.ts:100-114` | Chefe | ~700 | prompt, DEPOIS do estado | Texto fixo, mas não cacheável pela posição |
| 4 | `DIAGRAM_HELP` (+ frase "não é TAREFA") | `diagrams.ts:177-181`, `manager.ts:1066` | Chefe; também system de toda bancada | ~550 | prompt (chefe) / system (bancada) | Fixo; só cacheia nas bancadas |
| 5 | `ARTEFATO_HELP_BLOCO` (+ frase) | `artefatos.ts:397-401` | Chefe, chat global | ~200 + lista de libs | prompt (chefe) / system (global) | Fixo |
| 6 | "Conversa recente" (8 falas × 600 caracteres) | `session.ts:354-357, 702` | Chefe, Commander | até ~1300 | prompt | Volátil |
| 7 | Nota de imagens coladas | `session.ts:704` | Chefe | ~60 | prompt | Volátil |
| 8 | `avisoDeFim` | `orquestracao.ts:95-97` | Chefe (mensagem automática) | ~70 | mensagem do usuário | Volátil |
| 9 | Prefixo "Do chat global:" | `global.ts:332`, `chefe.ts:23` | Chefe | ~5 | mensagem do usuário | — |
| 10 | `ROUTER_SYSTEM` | `session.ts:153-156` | Commander da sessão principal | ~170 | system | Estável |
| 11 | Resumo da execução | `session.ts:1411-1415` (dados em 1401-1405) | Commander/Chefe; também sessões de bancada | ~50 system + 300-2000 prompt | system+prompt | Volátil; uma chamada extra por execução |
| 12 | `systemLive` | `global.ts:388-397` | Chat global | ~900-1300 (com `propor_*` em JSON) | system | Estável enquanto as ferramentas não mudam |
| 13 | Prompt do chat global (projetos + conversa + resultados de ferramenta) | `global.ts:409, 433` | Chat global | 300-6000+ | prompt | Volátil, cresce por rodada |
| 14 | Consulta do chefe pelo global | `global.ts:246-247` | Chefe (consulta) | ~2500 | system + prompt | Volátil |
| 15 | Descrições das ferramentas do global (em texto) | `global.ts:182-216` | Chat global | ~250 | dentro do system | Estável |
| 16 | `promptDoAgente` — prompt do YAML | `bancadas/*/bancada.yaml` | Agentes de bancada | designer ~600; infra-front ~200; implementador FE ~230; verificador-design ~370; revisor FE ~60; bancadas finas 60-160 por agente | system | Estável |
| 17 | Índice de skills ("peça o conteúdo pelo nome") | `bancada.ts:358-369` | Agentes de bancada | ~20 por skill | system | Estável |
| 18 | Skills do usuário inteiras | `bancada.ts:371-384` | Agentes de bancada | até ~3300 | system | Estável |
| 19 | Regra do verificador-técnica | `manager.ts:2602` | Agente da bancada (se ligada) | ~40 | system | Estável |
| 20 | `ARTEFATO_HELP_FERRAMENTA` | `artefatos.ts:404` | Agentes que gravam | ~170 + libs | system | Estável |
| 21 | `toolNote` | `session.ts:1457-1463` | Todo nó com ferramentas | ~170 | system | Estável |
| 22 | `<ambiente>` | `profile.ts:90-96` | Todo nó com ferramentas | ~30 | system (fim) | Estável no dia |
| 23 | Descrições das 5 ferramentas (RICH/PARITY) | `profile.ts:32-67` | Todo nó com ferramentas | ~250 + esquemas | tools | Estável |
| 24 | `rodar_comando`, `mcp_*` | `bancada-config.ts:162-201` | Agentes de bancada | variável | tools | Estável |
| 25 | `propor_skill/agente/comando/mcp` (+`propor_bancada` no global) | `bancada-config.ts:209-260` | Planner/Implementer do chat, TODO agente de bancada, global | ~600 | tools | Estável |
| 26 | `apresentar_artefato` | `artefatos.ts:621-630` | Todo agente de bancada | ~120 | tools | Estável |
| 27 | `benchTask` | `manager.ts:2648-2662` | Principal das bancadas sem fases | 150-500 | prompt | Volátil |
| 28 | `pedidoDoPasso` (autor) | `fases.ts:292-313` | designer, infra-front, implementador FE | 1500-4500 (guias inteiros + modelo do plano) | prompt | Volátil por passo |
| 29 | `pedidoDoPasso` (verificador) | `fases.ts:276-291` | verificador-design | ~2000 (guia de design inteiro) | prompt | Volátil por passo |
| 30 | `plataformaDoProjeto` | `fases.ts:253-259` | Passos de fase | ~60 | prompt | Estável por projeto |
| 31 | `perguntar`, `concluir_fase`, `definir_tarefas` | `fases.ts:354-453` | Autores de fase (não o verificador) | ~550 | tools | Estável |
| 32 | `ver_imagem`, `capturar_tela` | `imagens.ts:88-190` | Todos os agentes da bancada com fases | ~250 | tools | Estável |
| 33 | Guias `design-verificacao.md`, `implementacao.md`, `animacao.md`, `infra.md` | `bancadas/front-end/guias/` | designer, infra-front, implementador, verificador | 1400 / 700 / 880 / 870 | dentro do pedido | Fixo, mas repago a cada passo (fica depois de texto volátil) |
| 34 | `modelo-plano.md` | `bancadas/front-end/modelo-plano.md` | Autor da fase (plano ausente ou fase resumo) | ~850 | pedido | Fixo |
| 35 | Cartões ECC `01..10` | `bancadas/ecc/skills/*.md` | — | ~800 cada, mas só o título chega ao modelo | — | — |
| 36 | Empurrões de verificação | `loop.ts:286-290` | Todo nó que grava | ~50 cada | mensagem do usuário injetada | Fixo |
| 37 | `requireOwnCheck` | `loop.ts:293-296` | Só bench | ~90 | mensagem injetada | Fixo |
| 38 | Planner / Implementer (`plan-and-build`) | `workflows/plan-and-build.yaml:21-27, 44-52` | TAREFA do chat | ~70 / ~60 system; prompt = tarefa (+ plano) | system + prompt | Estável / volátil |
| 39 | Planner / Implementer (`plan-and-implement`, `plan-implement-cascade`, `demo-parallel`) | `workflows/*.yaml` | Não padrão | ~60 cada | — | — |
| 40 | `JUDGE_SYSTEM`, `JUDGE_SYSTEM_V2` | `src/core/loop/judge.ts:8-19` | Verifier da cascata | ~140 | system | Estável |
| 41 | Feedback da cascata | `src/commander/cascade.ts:56` | Implementer (cascata) | variável | prompt | Volátil |
| 42 | `VERIFIER_SYSTEM` (v19) | `src/agent/live.ts:49` | Só bench | ~160 | system | Estável |
| 43 | `CLASSIFIER_SYSTEM`, `_V2` | `src/commander/llm-classifier.ts:3-9, 44-49` | Só bench/routing | ~250 | system | Estável |
| 44 | Contexto de subtarefa | `src/commander/multi.ts:98-99` | Só bench | variável | prompt | Volátil |
| 45 | Ralph loop | `src/core/loop/goal.ts:95-107` | Só bench (`bench/loop/orch.ts`) | variável | prompt | Volátil |
| 46 | Prefixo sintético | `src/agent/prefix.ts:28`, `src/agent/session.ts:48` | Só simulador | sintético | — | — |
| 47 | `<memoria_projeto>` (AGENTS.md/CLAUDE.md) | `src/workbench/project-context.ts:186-261` | Ninguém (função nunca chamada) | — | — | — |

Ordem de grandeza por turno (inferência a partir dos tamanhos acima): o chefe manda ~4-5 mil tokens por mensagem, dos quais só ~300 (o system) ficam em posição cacheável; um agente de bancada fina tem ~1,5-2 mil tokens de system+ferramentas estáveis; um passo da front-end tem ~2,5-3,5 mil de system+ferramentas estáveis mais 1,5-4,5 mil de pedido por passo.

---

## 3. Pontos fortes (preservar)

1. **Regras dentro das ferramentas onde mais importa.** `perguntar` (`fases.ts:358-374`) diz na descrição que é a última coisa da execução, que antes é preciso avançar e registrar, e o código encerra a execução (`encerrar: true`), valida 1 pergunta, opções, recomendada (`validarPergunta`, `fases.ts:337-348`). É exatamente o padrão que o bench mostrou funcionar (+13 pontos): regra na descrição da ferramenta e garantida pelo código.
2. **System das bancadas estável e com o dinâmico no fim.** `promptDoAgente` + helps + `toolNote` + `<ambiente>` (`session.ts:1071`) não mudam entre turnos; a ordem canônica das ferramentas é preservada para o cache (`profile.ts:69-87`). Coerente com a lição de não quebrar o cache.
3. **Verificador de design de outro fabricante com formato fechado.** O prompt do `verificador-design` (`bancadas/front-end/bancada.yaml:161-175`) tem formato de saída, notas por critério, limite de 8 correções e regra de aprovação objetiva; o código garante o outro fabricante (`manager.ts:1729-1757`) e limita as rodadas (`fases.ts:172`).
4. **Lista de AI slop concreta e verificável** (`guias/design-verificacao.md`, 18 itens observáveis) e critérios de "bom design" e "qualidade" separados, com escala de notas definida.
5. **Plano como memória entre execuções** com modelo explícito (`modelo-plano.md`), seções com estado e a regra "o que não foi conversado fica a definir" (anti-invenção).
6. **Guias de fase muito bons como engenharia**: uma intenção por tarefa, "foco diz o que fazer e o que NÃO fazer", ordem de dependência (tokens antes de componentes), três níveis de animação com números, três níveis de infraestrutura e segurança mínima por tipo de app (`guias/implementacao.md`, `animacao.md`, `infra.md`).
7. **Chefe com protocolo simples e validado.** O bloco `bancada` é JSON com limites (3 por resposta, 2000 caracteres, 4 KB), erros visíveis ao usuário (`orquestracao.ts:26-73`, `manager.ts:1108-1124`) e teto de autonomia (`MAX_AVISOS_SEGUIDOS`).
8. **Juiz com falha segura e versão pós-hoc documentada** (`judge.ts:13-19, 38-43`) e decisão consciente de não usar juiz nem classificador no caminho padrão (cascata não é padrão; classificador só no bench), em linha com as medições (juiz reprovou 58% das certas; AUC 0,50).
9. **Higiene de conteúdo importado**: skills do usuário e cartões passam pelo sanitizador; propostas de skill/agente/comando/MCP ficam pendentes até aprovação, e a resposta da ferramenta avisa "não conte com ela nesta execução" (`bancada-config.ts:219`), evitando que o agente presuma algo que não existe.
10. **Continuação explícita** quando um passo bate no limite de turnos (`fases.ts:301-303`): "não recomece do zero", reaproveitando o que já foi gravado.

---

## 4. Inconsistências encontradas (todas conferidas no código)

### P1. O repasse de aprovação e de resposta pelo chefe perde os campos `aprovar` e `resposta` (bug provável, ALTA)
- **Descrição.** `BANCADA_HELP` manda o chefe repassar a aprovação de fase com `"aprovar": true` e a resposta a uma pergunta com `"resposta"` (`orquestracao.ts:108, 110`). `extrairBancadas` lê os dois campos (`orquestracao.ts:64`), mas `lerPedidosDeBancada` recria o pedido só com `bench` e `pedido`: `else ok.push({ bench: b.id, pedido: p.pedido });` (`manager.ts:1117`). Em `iniciarPedidos`, `p.aprovar` é sempre indefinido (`manager.ts:1156-1158`).
- **Efeito.** Usuário diz "aprovado, pode seguir" ao chefe. O chefe emite `{"aprovar":true,"pedido":"pode seguir"}`. O código trata como "Pedir ajuste" com o texto "pode seguir" e o designer refaz a fase (execução cara desperdiçada; a fase nunca avança pelo chat). Sem comentário, o pedido vazio dá erro "diga o ajuste no pedido, ou aprove a fase". Para perguntas, a opção normalizada pelo chefe se perde e sobra só a busca por palavra inteira no texto livre (`opcoesDaResposta`, `manager.ts:2672-2680`): "a recomendada" ou "a segunda" não casam.
- **Por que os testes não pegam.** `test/descoberta-fases.test.ts:209, 216, 491, 495` chamam `iniciarPedidos(extrairBancadas(...).pedidos)` direto, pulando `lerPedidosDeBancada`; a asserção de `aprovar` testa só o parser.
- **Correção.** Em `manager.ts:1117`, propagar `...p` (ou `aprovar`/`resposta`) e acrescentar um teste que passe pelo caminho real (`onEvent` → `lerPedidosDeBancada`).

### P2. "Peça o conteúdo pelo nome": não existe ferramenta para isso; o conteúdo dos cartões ECC nunca chega ao modelo (prompt-vs-código, ALTA)
- **Descrição.** `promptDoAgente` escreve "Skills desta bancada (peça o conteúdo pelo nome quando precisar)" seguido só de `nome: título` (`src/workbench/bancada.ts:369`). `SkillLoader.load()` existe (`src/workbench/loader.ts:150-174`) mas só é chamado em testes (`test/workbench-loader.test.ts`); nenhum código do app oferece uma ferramenta de leitura de skill. `read_file` é confinado à pasta do projeto (`src/agent/tools.ts:187`, `resolveInside`), e os cartões estão em `bancadas/ecc/skills/`, fora dela.
- **Efeito.** As ~29 mil caracteres de conhecimento curado (contrato, BOLA, migrações seguras, anti-slop, limites de recurso) não influenciam nenhuma execução; o agente vê títulos como "TDD e Verificação de Contrato HTTP In-Process" e uma instrução que não consegue cumprir (pode gastar turnos tentando). `docs/IMPLEMENTACAO.md:231, 246` e `docs/PARIDADE.md:32` já admitem que "sob demanda" é só simulado, mas o prompt real fala como se existisse.
- **Correção.** Ou (a) injetar o corpo dos cartões do agente no system (estável, cacheável; ~800 tokens cada, 2-4 por agente), ou (b) criar a ferramenta `ler_skill` com o `load()` existente (enum dos nomes, orçamento já implementado). Medir as duas no bench; enquanto isso, trocar o texto do índice para não prometer o que não há.

### P3. O verificador de design cobra "qualidade e caráter" em fases que, por definição, são mockup neutro; os guias da fase não chegam a ele (prompt contraditório, ALTA)
- **Descrição.** A fase `layout` manda montar telas com "caixas neutras", "nada de estilo final" (`bancadas/front-end/bancada.yaml:70`; `guias/implementacao.md`, seção layout: sem sombras, sem gradientes, uma fonte). O verificador é ligado nela (`verificar: true`, `bancada.yaml:72`), e seu prompt diz que correto mas genérico "não passa" e só aprova sem nota abaixo de 4, incluindo "qualidade e caráter" (`bancada.yaml:167-175`; `guias/design-verificacao.md`, seção de notas: 3 = "correto mas genérico"). Além disso, `pedidoDaFase` entrega ao verificador só os guias que casam com `/verifica/` mais o de design fixo (`manager.ts:1774`): na fase layout ele NÃO recebe `implementacao.md` (o que a fase faz e não faz); nas fases `animacoes` e `animacoes-ui` NÃO recebe `animacao.md` (só transform/opacity, movimento reduzido ≤120 ms, orçamento de elementos).
- **Efeito (inferência pelo fluxo).** Mockups corretos tendem a ser reprovados por "genéricos", gerando até 2 rodadas de correção que empurram o implementador a estilizar antes da hora (violando a fase) ou a ignorar o parecer; e as regras de animação, que são as mais verificáveis, não são cobradas.
- **Correção.** Passar ao verificador os guias da própria fase (todos), mais um bloco "critérios desta fase" (ex.: no layout, notas de qualidade/caráter e tipografia não se aplicam; cobrar estrutura, fluxo, estados e fidelidade ao diagrama). Melhor ainda: um campo `criterios` por fase no YAML, renderizado no pedido do verificador.

### P4. Verificadores e revisores das bancadas finas nunca rodam; o anti-slop de código só está nos revisores (config morta + lacuna, ALTA)
- **Descrição.** Fora das fases, `benchSession` usa sempre o principal (`manager.ts:991`). Os agentes `verificador` (api, firmware) e `revisor` (api, banco-de-dados, publicacao, esquematico, placa e o da front-end) estão definidos com prompts e skills (`bancadas/api/bancada.yaml:32-45` etc.), mas nenhum caminho os executa (o verificador da front-end é chamado pelas fases; o revisor da front-end não aparece em fase nenhuma). O cartão `08-code-review-anti-slop` só é atribuído a revisores (`api` linha 43, `front-end` linha 178): nenhum agente que roda de fato o recebe, nem pelo título.
- **Doc.** `docs/BANCADAS.md:41` diz que o verificador "entra onde há contrato" (API, Firmware), dando a entender que roda.
- **Efeito.** As bancadas de API, banco e firmware entregam com uma única verificação: os empurrões do próprio autor (`loop.ts:286-290`). Para o objetivo do dono (verificadores que corrigem e removem slop), isso é o maior buraco fora da front-end.
- **Correção.** Ou tirar esses agentes do YAML (honestidade), ou ligá-los com um passo barato e determinístico primeiro (comando de teste/lint como `check` do nó, já suportado em `session.ts:1101`) e o revisor LLM só depois de medir. Levar as proibições do cartão 08 (stub disfarçado, `catch {}` mudo, `as any`, promessa flutuante) para a descrição de `write_file`/`edit_file` dos implementadores, que é onde o bench mostrou efeito.

### P5. `TAREFA:` descarta o resumo e o contexto: o Planner recebe só a última frase do usuário (lacuna de fluxo, MÉDIA)
- **Descrição.** O chefe é instruído a responder "TAREFA:" com um resumo de uma linha (`chefe.ts:20`), mas `handle()` chama `this.execute(text)` com a mensagem crua do usuário (`session.ts:737`); o resumo é jogado fora. O Planner (`plan-and-build.yaml:21-27`) recebe `Tarefa: {{task}}` sem conversa, decisões, plano da front-end nem estado das bancadas.
- **Efeito.** "Pode fazer isso que falamos" vira uma tarefa sem conteúdo; o Planner gasta turnos lendo a pasta para adivinhar. Erro de continuidade direto.
- **Correção.** Passar ao `execute` o resumo do TAREFA mais um bloco de contexto (decisões, plano relevante, últimas falas). O Planner deveria também produzir critérios de aceite e "como verificar" (hoje: objetivo, decisões, passos, riscos).

### P6. Os textos fixos do chefe ficam em posição não cacheável (prompt-vs-código/economia, MÉDIA)
- **Descrição.** `BANCADA_HELP`, `DIAGRAM_HELP` e `ARTEFATO_HELP_BLOCO` (~1450 tokens fixos) vão no `prompt`, DEPOIS do cabeçalho de estado, que muda a cada mensagem (custo, decisões, pendências) (`manager.ts:1066`; `session.ts:723-724`). O único trecho estável é o system (~300 tokens). **(inferência)** Isso fica abaixo do mínimo cacheável dos modelos Anthropic de nível médio/alto (1024 tokens), então provavelmente nada do chefe é cacheado.
- **Efeito.** O chefe é o agente mais chamado (cada mensagem e cada aviso automático) e paga todo o prefixo cheio a cada vez. Contraria a lição medida de estabilidade de prefixo.
- **Correção.** Mover os três helps para o system do chefe (fica ~1750 tokens estáveis), deixando no prompt só estado + conversa + mensagem. Medir no bench de custo como as outras mudanças de cache.

### P7. `write_file` proíbe gravar "nos arquivos de teste visíveis", enquanto implementadores e skills mandam escrever testes (prompt contraditório, MÉDIA)
- **Descrição.** A descrição rica de `write_file` (`src/agent/profile.ts:42`) vem do bench (onde os testes visíveis são do avaliador) e vale para o app inteiro (técnica `ferramentas-ricas`, escopo bancada e chat). O implementador da front-end deve escrever testes dos componentes (`bancada.yaml:155`), o da API só encerra "com os testes passando" e grava em `test/**` (`api/bancada.yaml:29-31`), e o cartão 05 manda cobrir casos de borda.
- **Efeito.** Instrução de ferramenta (o canal que o bench provou ter peso) contradiz o prompt do agente; risco de o agente não criar testes, ou de criar fora de `test/` (onde `gravarEm` recusa).
- **Correção.** Separar o perfil de ferramentas do bench do perfil do app (uma técnica `tool-perfil` própria para bancadas, sem essa frase) ou trocar por "não afrouxe nem apague testes existentes para fazê-los passar" (regra do cartão 05, útil nos dois mundos).

### P8. Bancadas finas não conseguem perguntar, e o chefe segue sem saber o que a bancada entregou (lacuna de fluxo, MÉDIA)
- **Descrição.** `perguntar`/`concluir_fase` só entram quando a bancada tem fases (`manager.ts:1001`). Uma bancada fina que precisa de decisão só pode escrever a dúvida no texto final; a execução termina como `done`, `avisarChefe` manda o aviso com `detalhe` vazio (`manager.ts:2029`) e o chefe, cujo histórico só tem as falas da sessão dele (`session.ts:354-357`), não vê a saída da bancada. `BANCADA_HELP` manda seguir para a próxima bancada (`orquestracao.ts:113`).
- **Efeito.** Dúvidas de API/banco/firmware viram suposições silenciosas, ou se perdem no chat enquanto o chefe já iniciou a próxima bancada. Vai contra "tirar todas as dúvidas".
- **Correção.** Dar `perguntar` a todo agente principal (o mecanismo de esperar já existe); incluir no `avisoDeFim` um resumo curto da saída final e das pendências da bancada (já há `live.saidas`), e instruir o chefe a não avançar com pendência aberta.

### P9. A métrica de técnicas registra "verificar-antes-de-parar" como usada sem aplicá-la (bug provável em medição, MÉDIA)
- **Descrição.** `tecnicasDaBancada` só aplica o verificador-técnica quando a bancada o liga (`primeiro("verificador", false)`, `src/ajustes/index.ts:272`); nenhuma bancada liga. Mas `tecnicasDaExecucao`, usada para gravar a medição (`manager.ts:1427`), marca verificador como ligado quando a bancada não liga nenhum do tipo (terceira condição em `ajustes/index.ts:246`), contrariando o próprio comentário (`ajustes/index.ts:235-237`).
- **Efeito.** Cada execução de bancada fica registrada como tendo usado uma técnica que não entrou no prompt nem virou `check`. Para um projeto cujo diferencial é "medir tudo", isso contamina a comparação de técnicas.
- **Correção.** Remover a terceira condição (ou passar a aplicar o verificador por padrão, mas de forma consistente nos dois lugares) e cobrir com teste.

### P10. Empurrão "rode os testes" em bancadas que não produzem código (prompt-vs-código, MÉDIA)
- **Descrição.** `verifyBeforeStop` é zerado só em bancadas com fases e papel diferente de implementador (`manager.ts:2601`). Esquemático, placa e publicação gravam documentos (`hw/esquematico/**`, `hw/placa/**`, `publicacao/**`) e recebem, a cada fim com arquivo gravado depois do último comando, "rode os testes (ou o comando de verificação do projeto)" (`loop.ts:289`), até 4 vezes.
- **Efeito (inferência).** Turnos gastos com comandos sem sentido ou repetição até esgotar os empurrões.
- **Correção.** Campo no YAML (ex.: `verificacao: testes | documento | nenhuma`) que escolhe o empurrão; para documento, trocar por uma checagem de completude contra as etapas.

### P11. `lerParecer` aprova por omissão (bug provável, MÉDIA)
- **Descrição.** Sem linha `VEREDITO`, conta como aprovado se não houver item começando com "- " (`fases.ts:132`). Um parecer vazio, cortado ou só em prosa ("não consegui capturar a tela") aprova a entrega. O juiz do núcleo faz o contrário: resposta ilegível reprova (`judge.ts:38-42`).
- **Correção.** Sem `VEREDITO` legível: pedir uma vez o formato (barato) e, se persistir, mostrar o cartão com aviso "verificador não deu veredito" em vez de aprovar.

### P12. Decisões e planos ficam em silos por bancada (lacuna de fluxo/duplicação, MÉDIA)
- **Descrição.** Respostas da descoberta vão para `b.decisions` da front-end (`manager.ts:1854`); `benchTask` das outras bancadas usa só `r.decisions` + as próprias (`manager.ts:2649`). O plano da front-end fica em `plano/front-end.md` (`bancada.yaml:15`), o das finas em `<pasta>/PLANO-<id>.md` (`manager.ts:2640-2645`, ex. `src/PLANO-api.md`, dentro do código-fonte). Nenhum prompt das bancadas finas manda ler o plano da front-end, embora a seção "Infraestrutura" dele liste exatamente o que API e banco precisam (`modelo-plano.md`, seção 5; `guias/infra.md`).
- **Efeito.** A API pode decidir contas, armazenamento ou papéis diferentes do que o usuário já decidiu na infra; o único canal é o `pedido` do chefe (2000 caracteres), sem instrução de levar as decisões.
- **Correção.** Um arquivo de decisões do projeto (ou incluir decisões de todas as bancadas em `benchTask`), planos numa pasta única (`plano/<bancada>.md`) e uma linha em `benchTask` listando os planos das outras bancadas para ler.

### P13. Resumo por LLM ao fim de toda execução, inclusive cada passo de bancada (economia, MÉDIA)
- **Descrição.** `summarize()` roda sempre que a execução termina bem (`session.ts:865`), com uma chamada de nível medium para reescrever dados que já estão estruturados (modelos, tokens, custo) e as saídas do estado (`session.ts:1394-1415`). Nas sessões de bancada a persona é "Commander" e cada passo de fase é uma execução: designer, verificador, cada tarefa e cada correção geram um resumo extra.
- **Efeito (inferência).** Dezenas de chamadas medium por projeto que não mudam o resultado, mais um ponto de alucinação sobre custo (o prompt precisa pedir "não invente").
- **Correção.** Resumo determinístico (template) para bancadas e passos; LLM só para o TAREFA do chat, se o dono quiser.

### P14. Prompts dizem "não grave fora de X" com listas diferentes do `gravarEm` (prompt-vs-config, BAIXA)
- Front-end: o prompt do implementador lista `src/, app/, public/, test/ e plano/` (`bancada.yaml:156`), o `gravarEm` inclui também `index.html` e `package.json` (`bancada.yaml:148`), e `benchWorkflow` soma `artefatos/**` (`manager.ts:2629`). API: prompt cita `src/, test/ e openapi/` (`api/bancada.yaml:31`), `gravarEm` tem `package.json`. Banco: idem com `package.json`.
- **Correção.** Não repetir caminhos em prosa: o `benchTask`/`pedidoDoPasso` já anexa "Grave só nos caminhos permitidos" a partir do `gravarEm` (`manager.ts:2658`, `fases.ts:310`), e o `writePaths` impõe. Tirar as listas dos prompts.

### P15. O motor de fases, que deveria ser genérico, carrega texto da front-end (acoplamento, BAIXA)
- `definir_tarefas` cita "layout, elementos, animacoes-ui, detalhes" na descrição (`fases.ts:406`); o pedido do verificador manda ler "design system aprovado, nível de animação, fluxo" (`fases.ts:280`); a correção fala em "verificador de design" (`fases.ts:304`); a fase `resumo` é reconhecida pelo id (`fases.ts:294, 309`); o guia de verificação é fixo por nome (`manager.ts:1774`).
- **Efeito.** Ligar fases em API/banco (o caminho natural para igualar as bancadas) produziria prompts errados.
- **Correção.** Mover esses textos para o YAML (por fase: `criterios`, `leiaNoPlano`, `nomeDoVerificador`, `registraTarefas: true`).

### P16. Documentação desatualizada sobre agentes e ferramentas das bancadas (doc-vs-código, BAIXA)
- `docs/BANCADAS.md:33` descreve a front-end com "implementador (principal), revisor"; o YAML tem designer, infra-front, implementador, verificador-design e revisor. `docs/BANCADAS.md:41` sugere que o verificador roda em API/Firmware (ver P4). `docs/API.md:332` diz que o agente principal tem `propor_*`, mas `benchSession` dá `propor_*` a qualquer agente da bancada, inclusive ao verificador somente-leitura (`manager.ts:1004` chama `ferramentasDaBancada` sem `{ propor: false }`).

### P17. Responsivo para celular vs. "não faça versão de celular" no web (prompt contraditório, BAIXA)
- A fase `detalhes` pede responsivo "celular, tablet, desktop" (`guias/implementacao.md`, seção detalhes), enquanto `plataformaDoProjeto` para web manda não fazer versão, amostra nem captura de celular sem pedido (`fases.ts:254-255`). O verificador também só captura desktop.
- **Correção.** Decidir a regra (pergunta ao dono) e escrever uma só, inclusive no `capturar_tela` (tamanhos a capturar por fase).

### P18. Número de opções da pergunta difere entre os textos (duplicação, BAIXA)
- Designer e "como terminar": 2 a 4 opções (`bancada.yaml:112`, `fases.ts:294`); ferramenta: 1 a 6 (`fases.ts:342, 366`). Como a ferramenta é o canal que vale, alinhar o validador (mínimo 2, salvo pergunta aberta com atalhos) e tirar o número da prosa.

### P19. Consulta do chat global inclui `BANCADA_HELP`, mas o bloco não é processado (prompt-vs-código, BAIXA)
- `consultarChefe` usa o `contextText` inteiro (`global.ts:247`), que ensina o chefe a iniciar bancadas, e diz em seguida "não abra tarefa" (`global.ts:246`). Um bloco ```` ```bancada ```` na resposta é devolvido cru ao chat global (`global.ts:251`).
- **Correção.** Contexto de consulta sem os helps de ação (só estado).

### P20. Identidade dupla no system do chat global (prompt contraditório, BAIXA)
- Começa "Você é o chat global do Armes... não é o chefe" (`global.ts:390`) e, no parágrafo de bancadas, "Você é o Armes" (`global.ts:395`). Trocar por uma identidade só.

### P21. Memória do projeto implementada e nunca usada (config morta, BAIXA)
- `loadProjectContext` (`src/workbench/project-context.ts:186-261`) carrega AGENTS.md/CLAUDE.md com inclusões seguras e foi feito para o prefixo estável, mas não é chamado por nenhum código. É a lacuna "memória do projeto" de `docs/PARIDADE.md`, já 80% pronta.

### P22. Cartões atribuídos a agentes para os quais não servem (BAIXA)
- O implementador de interface recebe `05-tdd-contract-verification`, que é sobre testes HTTP com `fastify.inject()` e Postgres (`bancada.yaml:147`; `ecc/skills/05-...md`); o firmware também. Os cartões 01/03/05 fixam uma stack (Fastify, Drizzle, Postgres) que nenhuma etapa decide com o usuário. Hoje é inofensivo porque só o título chega (P2); deixa de ser quando o conteúdo passar a chegar.

### P23. O chefe só enxerga um cartão aberto por vez (BAIXA)
- `aprovacaoParaOChefe` devolve a pergunta mais recente OU o cartão de fase (`manager.ts:1072-1093`), nunca os dois nem cartões de bancadas diferentes. Com duas bancadas esperando, o chefe pode repassar a resposta para a errada.

### P24. Ordem front-end → API conflita com "não invente rotas" (lacuna de fluxo, BAIXA)
- O implementador da front-end deve ligar telas "pelo contrato que já existir (não invente rotas)" (`bancada.yaml:154`), mas a orientação do chefe põe o plano do front antes (`orquestracao.ts:112`) e a bancada front-end vai da descoberta à implementação inteira antes de avisar o chefe (`manager.ts:1875`). Com infra nível 2/3, a implementação acontece sem contrato.
- **Correção.** Ponto de parada entre "Resumo e tarefas" e "Layout" quando a infra pede API (o chefe roda a API até o contrato), ou contrato mínimo como entrega da fase infra.

### P25. Duas fontes de verdade para tarefas feitas e estado das seções (duplicação, BAIXA)
- O código marca tarefas feitas em `EstadoFases.tarefas` (`fases.ts:182-184, 208`); o guia manda marcar `- [x]` no plano (`guias/implementacao.md`, "Ao terminar cada tarefa"); o modelo pede marcar seções como `aprovada` (`modelo-plano.md:3-5`), mas nenhum pedido diz ao agente que a fase anterior foi aprovada e precisa ser marcada (só aparece "(aprovada)" na lista de fases). O plano, que é "a memória", pode divergir do estado real.
- **Correção.** O Armes atualiza as marcas do plano (é texto determinístico), ou o pedido do passo inclui "marque a seção X como aprovada" na primeira linha.

---

## 5. Regras importantes que hoje só estão em prosa (e onde poderiam virar ferramenta ou código)

| Regra | Onde está | Proposta (lição do bench: ferramenta/código > prosa) |
|---|---|---|
| Revisar o artefato com `capturar_tela` antes de apresentar (pelo menos uma rodada) | `bancada.yaml:124-130` | `apresentar_artefato` recusa se não houve captura desse artefato depois da última gravação; a descrição diz isso |
| Ler o plano no começo de cada execução | `bancada.yaml:116-117`, `fases.ts:298` | Injetar o plano no pedido (é pequeno e economiza um turno) ou checar no código que houve `read_file` do plano antes de gravar |
| Marcar tarefa/seção no plano | `guias/implementacao.md`, `modelo-plano.md` | O Armes marca (P25) |
| Não antecipar a fase seguinte | `bancada.yaml:152-153`, guias | Já parcialmente pelo `foco` da tarefa; cobrar no verificador com os guias da fase (P3) |
| Anti-slop de código (stubs, catch mudo, `as any`) | Cartão 08, só para revisores que não rodam | Frases curtas na descrição de `write_file`/`edit_file` do perfil de bancada; checagem barata por grep como `check` |
| Só encerrar com testes passando | Prompts dos implementadores | Já coberto pelo empurrão do laço (`loop.ts:286-290`); o `check` com comando de teste da bancada tornaria determinístico |
| Uma pergunta por vez, com recomendação | Designer (prosa) + `perguntar` (ferramenta) | Já bem feito; levar `perguntar` às bancadas finas (P8) |
| Não gravar fora de X | Prompts | Já imposto por `writePaths`; remover da prosa (P14) |
| Chefe: não avançar com pendência aberta | Não existe | Bloquear no código o início de nova bancada enquanto a anterior tem pendência sem resposta, com mensagem de erro clara |

---

## 6. Lacunas em relação ao objetivo do dono

1. **Não há descoberta de produto no nível do projeto.** Só a front-end pergunta. O chefe não tem instrução para esclarecer visão, escopo, não-objetivos e critérios de sucesso antes de abrir bancadas; para pedidos fora da front-end ele vai direto ao bloco `bancada` ou ao TAREFA.
2. **Desigualdade forte entre bancadas.** Front-end: ~12 mil caracteres de YAML, 4 guias, modelo de plano, verificador, fases, perguntas. As outras: 1,2-2 mil caracteres, prompt de 2-4 linhas, sem perguntar, sem plano estruturado, sem critérios de aceite, sem verificador em execução, skills que não chegam ao modelo (P2, P4, P8).
3. **Critérios de aceite inexistentes fora da front-end.** O Planner do TAREFA não produz "como verificar"; `benchTask` passa etapas, não critérios; as etapas das bancadas finas são verbos ("Revisar segurança e erros") sem definição de pronto.
4. **Anti-slop só visual.** Nenhum texto de anti-slop chega a quem escreve código, documento de hardware ou textos de loja; o único guia de slop é de design. Também não há anti-slop de texto (microcopy, documentação) fora da front-end.
5. **Continuidade entre bancadas e execuções é frágil.** Decisões em silos (P12), planos em lugares diferentes, chefe sem saber o que a bancada entregou (P8), TAREFA sem contexto (P5), memória de projeto não ligada (P21), histórico do chefe limitado a 8 falas de 600 caracteres e sem as mensagens das bancadas.
6. **Nenhum verificador de consistência entre artefatos.** Ninguém confere plano × código × decisões (ex.: o código usa um token fora do design system, a API não implementa o nível de infra escolhido). O verificador de design olha telas, não continuidade.
7. **Verificação independente fora da front-end é zero** (P4) e, dentro dela, o verificador pode aprovar por omissão (P11) e é cobrado com critérios errados em fases de estrutura (P3).
8. **Economia: o chefe não cacheia** (P6), há um resumo LLM por execução (P13), os guias (até ~1,4 mil tokens cada) são repagos a cada passo porque ficam no pedido depois de texto volátil **(inferência sobre o efeito no cache entre execuções)**, e todo agente de bancada carrega `propor_*` (~600 tokens) e `DIAGRAM_HELP` (~550) mesmo quando não precisa (o verificador, por exemplo).
9. **Prompts não são técnicas medidas.** O perfil de agente e as ferramentas são versionados e medidos (`tecnicas/`), mas `systemDoChefe`, `BANCADA_HELP`, prompts de bancada, guias e pedidos de fase não têm versão nem métrica; e a métrica que existe conta técnica não aplicada (P9).
10. **Regras de qualidade ainda dependem de prosa** em pontos onde o bench mostrou que prosa não muda comportamento (seção 5).
11. **Fluxo de engenharia incompleto para apps com backend:** falta o contrato da API como ponto de sincronização entre front e back (P24), e não há etapa de integração/teste ponta a ponta depois das bancadas.

---

## 7. Perguntas em aberto (só o dono pode responder)

1. As bancadas finas devem ganhar descoberta em fases (genérica, com perguntas e plano) ou basta dar `perguntar` e critérios de aceite ao principal?
2. Os verificadores/revisores das bancadas finas devem rodar sempre (o v19 dobrou o custo sem discriminar no bench) ou só um `check` determinístico (testes/lint) por padrão, com revisor LLM opcional?
3. A stack (Fastify, Drizzle, Postgres dos cartões) deve ser imposta pelo Armes ou decidida com o usuário numa fase?
4. Em apps com servidor, o contrato da API deve vir antes da implementação da front-end (parada entre "Resumo e tarefas" e "Layout")?
5. O chefe deve conduzir uma descoberta de produto (visão, para quem, o que não é, critério de sucesso) antes de iniciar qualquer bancada?
6. Skills: injetar o corpo inteiro no system (custo fixo cacheável) ou criar `ler_skill` (turno extra sob demanda)? Aceita medir as duas?
7. Projeto web deve ser responsivo para celular por padrão?
8. O resumo final de cada execução pode virar texto determinístico (sem LLM)?
9. Quer que os prompts (chefe, BANCADA_HELP, bancadas, guias) virem técnicas versionadas e medidas como o perfil v17?
10. O chefe deve seguir sozinho entre bancadas (hoje até 6 avisos) ou pedir confirmação ao usuário entre uma bancada e outra?
