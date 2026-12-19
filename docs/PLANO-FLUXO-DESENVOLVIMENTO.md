# Plano do fluxo de desenvolvimento do Armes

- **Estado:** proposta, à espera das decisões do dono (9.2). Nada foi implementado.
- **Versão final, 18/12/2026.** Base: `C:/Users/breno/Projects/armes`, branch `main`, commit `1405cec`. Revisa o `PLANO-MESTRE.md` com quatro lentes adversariais (viabilidade no código, economia, objetivo do dono e fontes/completude: `verif-*.md`). O que mudou por lente, e o que foi mantido apesar do parecer, está no "Registro da verificação", no fim.
- Insumos, todos em [`docs/estudos/analise-repos-2026-12/`](estudos/analise-repos-2026-12/README.md): as seis comparações por dimensão (`dim-*.md`), as 64 inconsistências conferidas (`inconsistencias-armes.md`, ids **INC-NN**) e os relatórios por repositório. O conteúdo de terceiros foi tratado como dado.
- Ids estáveis: **DESC** descoberta, **EXEC** execução, **VERI** verificação, **CONT** continuidade, **ECON** economia e medição, **CHEF** ciclo e chefe, **INC** correções da Onda 0. Itens criados nesta revisão começam em 21 (CHEF-21, ECON-22...) ou usam prefixo novo (**UI** interface, **SEG** segurança do importador, **LIC** licenças). Sufixo `a`/`b`/`c` é o mesmo item entregue em ondas diferentes. Id removido não é reaproveitado.
- Arquivos citados sem pasta: `manager.ts`, `fases.ts`, `orquestracao.ts`, `chefe.ts`, `global.ts`, `store.ts`, `bancada-config.ts`, `diagrams.ts` ficam em `src/projects/`; `session.ts`, `guard.ts`, `tool-events.ts`, `demo.ts` em `src/core/` (existe um `src/agent/session.ts`, do bench, que é outro arquivo); `loop.ts`, `profile.ts`, `tools.ts`, `permissions.ts`, `live.ts` em `src/agent/`; `bancada.ts`, `biblioteca.ts`, `ecc-sanitizer.ts`, `git-snapshot.ts` em `src/workbench/`; `registry.ts` em `src/tecnicas/`; `pi.ts` em `src/providers/`; `<nome>/bancada.yaml` em `bancadas/`.
- Escalas: impacto alto/médio/baixo; esforço **P** (até 1 dia), **M** (2 a 4 dias), **G** (1 a 3 semanas), dias úteis de uma pessoa, a mesma escala das dimensões. **[MEDIR]** = não vira padrão sem passar pelo ledger de promoção (ECON-12). Sem a marca, é correção ou instrumento que entra direto, com teste.
- "Inferência" marca o que não foi conferido em execução. Os defeitos INC-01, INC-04, INC-05 e INC-06 foram executados em 18/12 e confirmados; os outros vêm de leitura do código.

---

## 0. Resumo executivo

### Diagnóstico (6 frases)
1. O Armes já tem as peças certas (cartões que sobrevivem ao fechar o app, uma pergunta por vez, snapshot git por execução, funil barato→caro, eventos tipados de ferramenta), mas no app as portas de qualidade **falham abertas**: `check` esgotado aprova (INC-04), parecer sem veredito pode aprovar (INC-05), tarefa reprovada vira feita (INC-06) e "testar antes de parar" aceita qualquer comando (INC-07, INC-20).
2. Boa parte da verificação declarada não roda: revisores e verificadores das bancadas finas nunca executam (INC-02), nenhuma bancada tem verificação executável (INC-03), o corpo das skills nunca chega ao agente (INC-08) e os detectores e a proteção de testes só existem no bench (INC-40).
3. Não existe ciclo de vida: nada especifica o produto nem define critério de aceite, o front implementa antes do contrato (INC-10), "Integração" e "Entrega" são rótulos (INC-33) e só a Front-end pergunta, e só sobre visual (INC-09).
4. A continuidade depende de uma janela de decisões misturada com aprovações e permissões (INC-36, INC-15), de bancadas em silos (INC-11) e de um chefe com 8 falas voláteis (INC-14) que encadeia às cegas (INC-12) e perde a aprovação do usuário no repasse (INC-01).
5. Nada mede o objetivo do dono: sucesso é "terminou" (INC-17), o app não é medido desde 08/12 (INC-43), ninguém conta quantas vezes o usuário é interrompido, e um teto único de US$ 0,50 por execução corta no meio os passos caros (`armes.config.yaml:96`).
6. Os repositórios estudados convergem no que o bench do Armes já provou: regra em campo obrigatório, gate em código e ambiente de ferramenta; evidência tirada dos eventos e nunca do relato; correção escopada ao diff; juiz LLM só atrás das portas determinísticas e só onde o usuário escolhe pagar.

### Fluxo-alvo
```
PROJETO NOVO ──(código)──► chefe inicia a bancada PRODUTO
E1 PRODUTO   F1 Intenção → F2 Escopo da v1 → F3 Capacidades, critérios de aceite, contratos externos, infraestrutura
             checagem do construtor (1 passada) → perguntas ao usuário, uma por vez, só o que muda o produto
             "Aprovar o produto" (GATE P): ÚNICO cartão de aprovação desta etapa, preso ao hash
             CARTÃO DO NÍVEL (código, sem LLM): Forte | Equilibrada | Econômica, recomendação por regra
E2 ARQUITETURA E CONTRATOS   cada bancada necessária: D1 Contexto e dúvidas (sem cartão) → D2 Contrato e tarefas
             ordem calculada por produz/consome; contrato técnico aprovado por código e hash
             "Aprovar o plano" (GATE A): usuário na Front-end; nas técnicas só se expuser decisão de produto
E3 CONSTRUÇÃO   por tarefa: brief por código → autor → concluir_tarefa (G0 com saída 0)
             → portões grátis (escopo, integridade, slop, segurança) → revisor LLM conforme o nível
             → laço convergente (só o diff da rodada) → aprovada | aceita com pendência | reprovada (no checkpoint)
             fim de bancada: handoff com evidência → PORTÃO DE ENCADEAMENTO → chefe segue
E4 INTEGRAÇÃO   rotas × OpenAPI, modelos × migrações, plano × entregue, build e testes na raiz, smoke
E5 REVISÃO FINAL   determinística em todos os níveis + passada de conformidade só no Forte [MEDIR]
E6 ENTREGA   um cartão só: estado do gate, AC manuais, até 10 suposições de custo alto → Gerar versão | Publicar | Manter
PEDIDO AVULSO ──► chefe declara o caminho: direto | curto | bancada (+ campo "falta"); a catraca só sobe
```
Projeto sobre pasta que já tem código não existe hoje (`create` sempre cria pasta nova, `manager.ts:505-527`); entra na Onda 3 (CHEF-22), se o dono quiser (D29).

### As 10 mudanças de maior impacto
| # | Mudança | Ids | Por quê |
|---|---|---|---|
| 1 | Portas que falham abertas passam a falhar fechadas, com cartão em toda parada | INC-04/05/06/07/20/21, CHEF-21 | Hoje "Concluído" pode ser mentira; tudo o que vem depois herda o erro |
| 2 | Régua honesta, linha de base do app e trava de custo que não corta o trabalho | ECON-01, ECON-03, ECON-17, ECON-20, ECON-22, CHEF-03 | Sem ela nenhuma mudança de fluxo pode ser promovida |
| 3 | Funil determinístico G0 ligado e tarefa concluída só com saída 0 | EXEC-02, EXEC-03, VERI-03, EXEC-06, EXEC-07 | Custo zero de token; pega o erro grosseiro antes de qualquer LLM |
| 4 | `perguntar` só para o que muda o produto, suposições visíveis e registro de decisões com tema | DESC-03, DESC-04, CONT-03, DESC-18, DESC-22 | Decisão 3 do dono; acaba com a janela móvel e com a pergunta repetida |
| 5 | Handoff com evidência validada, estado do projeto no pedido e portão de encadeamento | CONT-04, CONT-05, CONT-02 | O chefe deixa de encadear às cegas |
| 6 | Bancada `produto`: mínima na Onda 1, com AC observáveis e gates na Onda 2 | DESC-01, DESC-06, DESC-07, DESC-08, DESC-10 | Tira as dúvidas que mudam o produto antes de construir |
| 7 | Três níveis de verificação escolhidos pelo usuário: cartão mínimo na Onda 1, política completa na 2 | VERI-07 | Decisão 2 do dono; controle do custo sem afrouxar as portas |
| 8 | Contratos entre bancadas com hash e ordem calculada | CONT-06, CHEF-09, VERI-14 | Acaba com o front inventando rotas |
| 9 | Todas as bancadas perguntam, planejam e trabalham por tarefa | DESC-21, DESC-02, DESC-11, EXEC-05 | Hoje só a Front-end faz isso |
| 10 | Ciclo de vida em código com integração e entrega | CHEF-04, CHEF-18, CHEF-19, CHEF-16 | "Concluído" passa a significar app que sobe, testes verdes e AC cumpridos |

### O que fazer primeiro, e por quê
1. **Onda 0: parar de mentir e de perder respostas.** Nesta ordem: testes que reproduzem os defeitos pela porta pública (ECON-17a), repasse do chefe (INC-01), motor de cartões (CHEF-21) e, sobre ele, paradas e reprovações visíveis (INC-21, INC-04, INC-05, INC-06) e a trava de custo (ECON-22). Qualquer medição feita antes disso mede o defeito.
2. **Régua (início da Onda 1).** ECON-01 (métrica completa, com interações do usuário) e ECON-20 (linha de base com os modelos reais). Sem régua, "medir antes de promover" não existe.
3. **Portas baratas e as formas mínimas das decisões 2 e 3 (resto da Onda 1).** G0, evidências, registro de decisões, suposições visíveis, cartão do nível, Produto mínimo e pedido pequeno direto. É quando o usuário começa a ver o fluxo novo; o ciclo completo (Onda 2) se apoia nisso.

### Decisões do dono que destravam a Onda 0 e a Onda 1
Em ordem; o texto completo, com opções e recomendação, está em 9.2.

**Onda 0:** (1) **D28** trava de segurança por execução no lugar do teto de US$ 0,50; (2) **D1** regra de git vigente; (3) **D16** regra de responsivo no web; (4) **D32** o app pode divergir do perfil medido quando a regra do bench não serve para ele; (5) **D33** licença do Armes e avisos de terceiros.

**Onda 1:** (6) **D3** orçamento de medição; (7) **D2** KPI por projeto, lido com as interações; (8) **D4** briefs e rótulos que só você pode dar; (9) **D27** matriz de aprovações e meta de interações, e **D31** o que entra direto com critério de reversão; (10) **D7** comandos e dependências aprovados uma vez, junto do plano; (11) **D26** para quem é o Armes e em que linguagem falam os cartões; (12) **D14** e **D15** onde sai a pergunta do nível e o que é a Econômica; (13) **D9**, **D10** e **D11** modelo do verificador, do planejador e raciocínio do app; (14) **D22** e **D25** axe-core e `typescript` como dependências; (15) **D6**, **D13**, **D19**, **D20** e **D34** gate de técnica, bancada que não se aplica, restauração, autonomia do chefe e números de animação.

---

## 1. Diagnóstico

### 1.1 Como o fluxo funciona hoje (curto)
- O projeto nasce com nome, tipo e resumo opcional; as bancadas vêm fixas por tipo (web = Front-end, Banco, API; `manager.ts:87-91`). O primeiro cartão é um menu fixo (`manager.ts:557-576`).
- O chefe é uma chamada sem ferramentas por mensagem (`session.ts:700-751`). Age escrevendo um bloco ```` ```bancada ```` em texto (`orquestracao.ts:26-73`) com regras em prosa no `BANCADA_HELP` (`orquestracao.ts:100-114`). Quando nada cobre o pedido, cai em `TAREFA:` (Planner heavy 6 turnos → Aprovar/Rejeitar → Implementer light 12 turnos, `workflows/plan-and-build.yaml`).
- Só a Front-end tem fases: descoberta (`referencias`, `design-system`, `animacoes`, `fluxo`, `infra`, `resumo`) e implementação (`layout`, `elementos`, `animacoes-ui`, `detalhes`) (`bancadas/front-end/bancada.yaml:29-93`), com `perguntar`/`concluir_fase`/`definir_tarefas` e verificador de design de outro provedor (até 2 rodadas, `fases.ts:19`). As outras bancadas rodam um nó único com o agente principal (`benchWorkflow`, `manager.ts:2601-2637`).
- A verificação ativa no app é o "testar antes de parar" do laço (`loop.ts:283-305, 335`) e o verificador de design por regex de `VEREDITO` (`fases.ts:129-133`). A medição grava custo, turnos e `sucesso = status === "done"` (`manager.ts:1424`).

### 1.2 Problemas principais, com evidência
| # | Problema | Evidência (INC) | Efeito no objetivo |
|---|---|---|---|
| P1 | Portas que falham abertas | INC-04 (`session.ts:1190`), INC-05 (`fases.ts:131`), INC-06 (`fases.ts:175-178`), INC-07 (`loop.ts:335`), INC-20 (`loop.ts:347-348`); três leituras diferentes do mesmo parecer (`fases.ts:129-133`, `manager.ts:1671, 1804`), que podem dizer "reprovado" no chat e "aprovado" no estado | Erro segue adiante como sucesso; o chefe encadeia sobre base quebrada |
| P2 | Verificação declarada que não roda | INC-02, INC-03, INC-08, INC-40, INC-19 | O anti-slop de código e a revisão independente não existem no app |
| P3 | Sem especificação, critério de aceite ou suposição; perguntas sem filtro | INC-09, INC-52; nenhuma ocorrência de "suposi" em `src/`; `perguntar` exige opções e deixa a recomendação opcional (`fases.ts:342-346`) | Dúvidas viram decisões silenciosas das bancadas finas |
| P4 | Continuidade frágil | INC-11, INC-12, INC-14, INC-15, INC-18, INC-23, INC-36, INC-49, INC-55 | Erros de continuidade entre bancadas e sessões; usuário repete o que já disse |
| P5 | Sem ordem nem contrato entre bancadas | INC-10, INC-22, INC-33, INC-34, INC-35 | Retrabalho de integração; projeto que nunca conclui |
| P6 | Caminho TAREFA frágil | INC-13 (teto de 8 chamadas), INC-26, INC-27, INC-48 | Tarefa real para no meio; "faz aquilo que falamos" vira tarefa vazia |
| P7 | Custo sem régua | INC-25 (verificador heavy por tarefa), INC-41 (planejador sempre heavy), INC-28 (resumo LLM por passo), INC-37 (prefixo do chefe não cacheável), INC-39 (`read_file` sem teto), INC-38 (sem afinidade de roteamento), INC-16 (perfil medido ≠ o que roda); teto único de US$ 0,50 por execução (`armes.config.yaml:96`), que corta passo heavy no meio | Os maiores centros de custo rodam sem escolha do usuário, e passo pago é jogado fora |
| P8 | Medição e documentação que enganam | INC-17, INC-19, INC-42, INC-43; INC-44, INC-45, INC-46, INC-62, INC-63, INC-64 | Decisões tomadas sobre números que não valem para o app |
| P9 | Textos que se contradizem | INC-24, INC-29, INC-30, INC-31 (no canal de ferramenta, o de maior peso medido), INC-32, INC-47, INC-51, INC-53, INC-54 | Regras opostas, rodadas de correção inúteis |

Causa comum: as peças existem, mas nenhuma camada junta "o que foi decidido, o que foi entregue, como se sabe, o que ficou pendente e quem precisa ler", e as regras moram em prosa, o canal que o bench mediu como sem efeito.

---

## 2. Princípios do novo fluxo

| Princípio | Origem | Consequência prática |
|---|---|---|
| Memória e mapa nativos em TypeScript | Decisão 1 do dono | Registro, handoffs, observações e índice de busca no SQLite do Armes (`src/projects/store.ts`); mapa em `src/mapa/` com a API do compilador TypeScript; nenhum processo graphify ou claude-mem. A continuidade (registro, estado, handoff) entra direto na Onda 1; memória de busca e mapa, na Onda 3, só ligam se ganharem na medição |
| O agente pergunta o nível (Forte, Equilibrada, Econômica) | Decisão 2 | Cartão criado por código; política única em `src/projects/verificacao.ts`; sem teto de custo, só uma trava contra descontrole (ECON-22); trocável por bancada e a qualquer momento |
| Perguntar só o que muda o produto, uma por vez, com opções e recomendação; o resto vira suposição visível | Decisão 3 | `muda` e `tema` obrigatórios em `perguntar`; uma pergunta aberta por projeto (DESC-22); `registrar_suposicao` para todo agente principal; nos cartões, só as de custo alto ou que mudam o produto, com "ver todas" |
| Interromper o usuário custa | Objetivo do dono; commits `2f41a74`, `2dac82f`, `8a50d4a` | Dois botões, ajuste pelo chat, nenhum cartão de processo; interações bloqueantes contadas por projeto, com meta, ao lado do KPI de correções |
| Medir antes de promover; promoção sempre humana | Princípio do projeto | Técnica nova nasce `ativa: false`; ledger com hipótese, efeito mínimo e regra escritos antes (ECON-12); decisão do dono que vira fluxo entra direto, com critério de reversão (6.3) |
| Execução zero para conteúdo importado | Princípio do projeto | Nada dos repositórios roda; importação com varredura que recusa em vez de cortar (SEG-01); proveniência e avisos (LIC-01) |
| Bancada é definição reutilizável fora do projeto | Princípio do projeto | Campo novo vai no `bancada.yaml`, com carregador, editor e versão andando juntos (DESC-21); escolha do projeto fica na instância (`BenchRow`) |
| Cada projeto tem um chefe que inicia as bancadas sozinho | Princípio do projeto | O código calcula o que está pronto e o que bloqueia; o chefe aciona e explica; portão de encadeamento é código |
| O chat global consulta os chefes | Princípio do projeto | Consulta só de estado, sem textos de orquestração; pendências entre projetos derivadas sem LLM (CHEF-20) |
| Prosa no prompt geral não ajudou (4 tentativas); regra na descrição de ferramenta ajudou (+13) | Bench | Regra vira campo obrigatório, validação, gate ou descrição de `perguntar`, `registrar_suposicao`, `concluir_fase`, `concluir_tarefa`, `relatar_parecer`; nunca parágrafo novo no prompt de chefe, bancada ou Planner |
| Corrigir o ambiente foi o maior ganho (v17) | Bench | Classificador de comandos, erro com recuperação, tetos de leitura, sintaxe por edição, comandos de verificação sem pedido a cada vez (INC-07(a), EXEC-03, EXEC-18, ECON-10) |
| O laço é compartilhado com o bench | `src/agent/live.ts`, `src/agent/loop.ts` | O que o bench mediu só vale se o laço não mudar por baixo: opção desligada e teste de que a v17 repete o roteiro. Endurecer a regra de parada já foi tentado (v18: 15/30 contra 21/30) |
| Resultado de ferramenta diz fato, não ordem | graphify `graphify/cli.py:28-32` | "3ª falha seguida de `npm test`" em vez de "pare e repense"; o par fato × ordem é um dos primeiros micro-testes (ECON-13) |
| Verificador genérico no fim dobrou o custo sem discriminar (v19); juiz que só lê texto reprovou 58% das certas | Bench | Juiz LLM só depois do G0, com critério, pacote de diff e prova ancorada, veredito em código, no máximo um por tarefa, medium; o "a mais" do Forte vem de prova executável |
| Fuzz gerado verifica melhor, mas custa caro | Bench | Testes próprios do verificador só no Forte, uma vez por contrato executável |
| Podar histórico (+28% a 45%) e orçamento por turno (2,8x) quebram o cache | Bench | Nada de poda; `<estado_projeto>` montado uma vez por execução; nível e custo nunca entram no prompt; bytes de system e ferramentas idênticos entre tarefas (ECON-15) |
| Classificar dificuldade antes não discrimina (AUC 0,50) | Bench | Nada escolhe modelo ou nível por classificação prévia; a triagem do chefe decide só a cerimônia, depois de entender, e o usuário pode trocar |

---

## 3. Fluxo-alvo

Esta seção descreve o estado ao fim da Onda 2. O que já chega na Onda 1, em versão mínima, está marcado em cada item da seção 5.

### 3(a) Ciclo de vida do projeto

Estado em código: `ProjectRow.ciclo = { etapa, faltas }`, com `etapa ∈ produto | arquitetura | construcao | integracao | revisao | entrega | entregue`, avaliado pela função pura `avaliarCiclo(projeto, bancadas, registro)` em `src/projects/ciclo.ts` (CHEF-04). O chefe recebe "Etapa: X; para avançar falta: ..." derivado, sem LLM. O usuário pode seguir mesmo assim em qualquer gate; isso vira decisão registrada.

| Etapa | Quem conduz | Perguntas (só o que muda o produto) | Artefatos | Gate de saída (código) | Suposições visíveis | Verificação |
|---|---|---|---|---|---|---|
| E0 Criação | tela + chefe (mensagem fixa) | nenhuma além do formulário | projeto em pasta nova | — | — | — |
| E1 Produto | bancada `produto`, medium, iniciada pelo chefe | F1: para quem e para quê, com hipóteses; F2: o que entra na v1; F3: regras de negócio, papéis, retenção, contratos externos que importam | `plano/produto.md` | `exige` da F3 (DESC-08) passa, checagem do construtor triada, **Aprovar o produto** (GATE P) dado sobre o hash mostrado | até 5 no cartão, o resto na aba | cartão do nível logo depois |
| E2 Arquitetura e contratos | cada bancada necessária, na ordem de `produz`/`consome` | D1: só temas do domínio que mudam o produto e que o Produto não respondeu | `plano/<bancada>.md`, contratos de `produz` (`openapi/openapi.yaml`, `db/schema.*`) | todo plano com tarefas e critérios válidos; todo contrato consumido com hash aprovado | no cartão do plano ou na linha do chat | checagem do construtor conforme o nível |
| E3 Construção | bancadas, por tarefa; o chefe encadeia | nenhuma, salvo as 4 paradas (destrutiva, segurança, efeito externo, plano impossível) | código, testes, evidência por tarefa, handoff por bancada | toda bancada necessária com handoff sem pendência bloqueante e G0 verde | no fim de cada bancada | tabela 4.2 |
| E4 Integração | código + bancada dona de cada falha | nenhuma | relatório de integração | checagens cruzadas, build, testes e migrações do zero na raiz, smoke | — | tabela 4.2 |
| E5 Revisão final | código; no Forte, um revisor | nenhuma | pacote de diff desde o início da construção | parte determinística verde; no Forte, uma onda de correção e uma releitura escopada | as ainda abertas | tabela 4.2 |
| E6 Entrega | código + usuário | um cartão só | `README` com "como rodar", `.env.example` sem segredo, versão | gate de entrega (CHEF-19) na árvore atual | até 10 de custo alto, com "ver todas" | igual nos três |

**E0.** O projeto nasce sempre em pasta nova (`manager.ts:505-527`). O chefe publica uma mensagem fixa, sem LLM, e inicia a bancada `produto`. "Pular" vira decisão registrada: as lacunas viram suposição das bancadas e o nível é perguntado no primeiro início que grava. Abrir uma pasta que já tem código é CHEF-22 (Onda 3, D29); com ela vem a F0 Reconhecimento (DESC-15).

**E1.** Três fases de conversa e **um** cartão de aprovação:
- F1 Intenção: o pedido nas palavras do usuário; para quem e em que situação; o que seria fracasso. Cada pergunta traz 2 ou 3 hipóteses e a recomendada. O que o usuário afirma sem base fica em "A validar: <método>".
- F2 Escopo: dentro e fora da v1; 2 ou 3 abordagens com a troca de cada uma. Fechada a F2, a Front-end já pode adiantar a fase `referencias`, para o usuário ver algo cedo; a D1 dela e as fases seguintes esperam "Aprovar o produto".
- F3 Capacidades: uma frase por capacidade; regras, estados, dados e papéis; critérios de aceite (DESC-06); contratos externos (DESC-07); infraestrutura e bancadas necessárias (DESC-16b).
- Checagem do construtor (DESC-10): uma passada de outro agente, que lê o plano como quem vai construir e lista dúvidas. O autor faz a triagem: já respondida, suposição, ou pergunta ao usuário.
- **Aprovar o produto:** o cartão resume em linguagem do usuário, mostra até 7 critérios P0 como frases e prende a aprovação ao hash. F1 e F2 não abrem cartão: o resumo aparece na conversa e o ajuste é pelo chat.
- Seções de `plano/produto.md`: Visão; Público e situação; Anti-objetivos; Escopo v1; Fora de escopo; Capacidades; Regras, estados, dados e papéis; Critérios de aceite; Contratos externos; Infraestrutura e bancadas necessárias; A validar. Decisões, Suposições e Glossário são geradas pelo Armes a partir do registro.

**E2.** Toda bancada roda D1 (Contexto e dúvidas, sem cartão) e D2 (Contrato e tarefas), mais as fases do domínio. Front-end: D1 → `referencias` → `design-system` → `animacoes` → `fluxo` → D2. API: D1 → D2 com OpenAPI. Banco: D1 → D2 com esquema e plano de migração. Publicação, Esquemático, Firmware e Placa: D1 → D2 com seus artefatos. A ordem sai de `produz`/`consome`: num web com servidor, o contrato de Banco e API fica pronto antes da fase `elementos` da Front-end; o `layout` não espera, porque usa caixas neutras. Contrato técnico é aprovado por código e hash (D30); se ele expõe uma decisão de produto ("apagar a conta apaga os pedidos?"), essa decisão vira pergunta.

**E3.** Cada tarefa é uma execução nova com brief montado por código (EXEC-05). Decisão técnica vai para `registrar_suposicao`; `perguntar` só com uma das 4 paradas (DESC-18). A tarefa fecha por `concluir_tarefa` (EXEC-07): G0 e comando da tarefa com saída 0 depois da última edição. Seguem os portões grátis, o juiz do nível e o laço convergente. Resultado: `aprovada | aceita-com-pendencias | reprovada | inconclusiva`. A bancada fecha por `concluir_fase` com handoff (CONT-04) e passa pelo portão de encadeamento (CONT-05).

**E4.** Roda por código quando a última bancada necessária fecha (CHEF-18, VERI-14b). Cada falha vai para a bancada dona do arquivo, com o texto literal da falha.

**E5.** Nos três níveis: G0 na árvore toda, detectores sobre o diff inteiro, pendências e suposições abertas. No Forte, uma passada só de conformidade aos critérios e ao "Foco de revisão" (VERI-15, [MEDIR]).

**E6.** Um cartão: estado do gate, critérios manuais para confirmar em lote, até 10 suposições de custo alto, e a escolha "Gerar versão" / "Publicar" (se houver a bancada) / "Manter como está" (CHEF-19).

**Pedido avulso, em qualquer etapa.** O chefe declara `caminho` e `falta` numa linha visível (CHEF-15):
- `direto`: cabe numa mensagem e nada falta. O Armes aplica com snapshot antes, roda o G0 e mostra o que mudou, com "Manter" / "Desfazer". Nunca pergunta o nível.
- `curto`: plano pequeno com critérios e "Aprovar" / "Pedir ajuste"; na Onda 2, uma tarefa avulsa no motor da bancada dona.
- `bancada`: aciona a bancada dona. Pedido que muda o produto reabre só o delta do Produto (F2 e F3 da mudança).
- A catraca só sobe, por sinal observável. `falta` não vazio proíbe `direto`.

### 3(b) Ciclo de vida genérico de uma bancada (vale para todas)

A **definição** (`bancadas/<id>/bancada.yaml`, reutilizável, fora do projeto) diz agentes por papel com `gravarEm`, `fasesBase`, fases do domínio com `criterios` e `exige`, `tipoEntrega: codigo | documento`, `verificacao`, `produz`/`consome`, `checklist` e `aprovaPlano` (DESC-21). A **instância** (`BenchRow`) guarda só o que é do projeto: estado das fases, nível, handoffs, versões dos artefatos consumidos.

| Passo | O que acontece | Onde |
|---|---|---|
| B1 Pré-condições | `startBench` recusa com mensagem legível se a etapa não permite, se falta artefato obrigatório ou se o `gravarEm` cruza com outra bancada rodando (entra na fila, visível). Nível indefinido abre o cartão do nível | `manager.ts:2209`, `src/projects/ciclo.ts` |
| B2 Ponto de restauração | snapshot "antes" mais o estado de todas as bancadas, registro, handoffs e versões | `git-snapshot.ts`, CHEF-17 |
| B3 Contexto | system estável (papel, índice de skills, ambiente, memória do projeto); ferramentas em ordem fixa; `<estado_projeto>` congelado, em bloco próprio com ponto de cache; por último, o pedido do passo | CONT-02, `session.ts:1071` |
| B4 D1 Contexto e dúvidas | lê o Produto, os contratos consumidos e os planos vizinhos; todo tema do checklist sai com estado (`decidido`, `suposição`, `não se aplica`, `a validar`); pergunta só o que muda o produto | `fases.ts`, DESC-02b |
| B5 D2 Contrato e tarefas | grava o artefato de `produz`; `definir_tarefas` v2; lint determinístico; checagem do construtor conforme o nível; **Aprovar o plano** (GATE A) pelo usuário ou pelo código, conforme `aprovaPlano` | DESC-11, DESC-09 |
| B6 Fases do domínio | por exemplo, as fases visuais da Front-end, cada uma com seus critérios | `bancada.yaml`, `fases.ts:147` |
| B7 Tarefas | brief → autor → `concluir_tarefa` → portões grátis → juiz do nível, com pacote → laço convergente; estado final por tarefa | EXEC-05/07, VERI-03/04/05/06 |
| B8 Fim de fase | tarefas por estado, com a linha "comando · resultado · última linha"; suposições novas; pendências. Bloqueia ou avisa conforme 3(d) | `cartaoDaFase` em `manager.ts` |
| B9 Fechamento | handoff validado por código; G0 completo; hash e versão dos artefatos (consumidores ganham "desatualizada"); métricas; portão de encadeamento; aviso ao chefe | `onBenchEnd` (`manager.ts:1963`), CONT-04/05/06 |

- **Paradas:** toda parada tem `stopKind` e cartão "Continuar de onde parou" / "Parar aqui" (INC-21). Retomada automática uma vez para `maxTurns`, `time` e erro transitório do provedor; nunca para `usd` nem `repeat`.
- **Bancadas de documento:** G0 = completude das seções exigidas e anti-slop de texto; nenhum empurrão de testes.
- **Ambiente incompleto:** sem `git` não há pacote de diff nem restauração; sem a janela do app não há captura. A peça afetada dá `inconclusivo`, dito no cartão, e o resto segue.
- **O que nunca acontece:** perguntar processo; marcar tarefa sem evidência; o autor editar o critério da própria tarefa; encerrar sem passar pela regra de parada; encadear com pendência bloqueante.

### 3(c) O papel do chefe e o que ele sabe a cada momento

O chefe orquestra, explica e repassa. Não lê código, não executa e não escolhe o nível. O que ele sabe: system estável (identidade, protocolo, memória do projeto); estado por seções com orçamento fixo (produto, etapa e faltas, decisões ativas por tema, **todos** os cartões abertos com o id da bancada, até 3 handoffs recentes, paradas com motivo, prontas e esperando); conversa como mensagens, só acréscimo, com recomeço em bloco; entregas numa seção própria, fora da conversa (CHEF-14).

| Momento | O que o chefe sabe | O que faz | O que não faz |
|---|---|---|---|
| Criação | tipo, resumo | mensagem fixa e início do Produto, por código | não abre menu genérico |
| Produto | fase atual, cartão aberto | repassa respostas e aprovações com a fala literal | não pergunta produto por conta própria, não reescreve a pergunta |
| Cartão do nível | recomendação e motivo, prontos | responde dúvida se o usuário perguntar | não escreve o cartão nem escolhe |
| Arquitetura | prontas, esperando (falta contrato-x) | inicia as prontas na ordem calculada | não inicia consumidor sem contrato |
| Construção | handoffs, pendências, suposições | segue sozinho se o portão passou; senão explica o cartão | não encadeia sobre pendência, entrega vazia ou parada |
| Parada | `stopKind`, custo, arquivos | explica se perguntado; o cartão já diz o resto | não retoma sozinho `usd` ou `repeat` |
| Integração e entrega | falhas e bancada dona | roteia com o texto literal | não "conserta" escrevendo código |
| Pedido avulso | decisões ativas, etapa | declara `caminho` e `falta` | não usa `direto` com algo faltando |
| Consulta do chat global | só estado | estado sai do código, sem LLM | não recebe instruções de orquestração |

**Autonomia (CHEF-13):** segue enquanto a última entrega tem handoff sem pendência bloqueante, nenhum portão reprovado e há bancada pronta. Para com duas execuções sem progresso, `usd` ou `repeat`, uma das 4 paradas ou etapa que exige o usuário. A linha "Sigo para X porque Y" fica visível, com "Pausar".

**Protocolo:** o bloco `bancada` ganha `acao`, `fala_do_usuario`, `caminho`, `falta`, `suposicoes` e `verificacao`, validados em `extrairBancadas` (`orquestracao.ts:26-73`). Ferramentas de esquema fixo no chefe só se o A/B do CHEF-03 mostrar ganho (CHEF-02).

### 3(d) O que o usuário vê e decide

Só quatro coisas interrompem o usuário: pergunta de produto, aprovação ou escolha de algo que ele consegue avaliar, uma das 4 paradas da construção, e parada ou portão com problema real. Todo o resto o código resolve, com uma linha no chat e "Desfazer". Todo cartão segue a regra 1 da seção 5.

**Cartões e matriz de aprovações por nível** (proposta; o dono decide em D27):

| Cartão | Quando | Botões (recomendada primeiro) | Econômica | Equilibrada | Forte |
|---|---|---|---|---|---|
| Pergunta | descoberta; na construção, só as 4 paradas | 2 a 4 opções, resposta livre, "o que muda", "por que recomendo" | bloqueia | bloqueia | bloqueia |
| Aprovar o produto | fim do Produto, uma vez | Aprovar e seguir / Pedir ajuste | bloqueia | bloqueia | bloqueia |
| Nível de verificação | depois do Produto, uma vez | Equilibrada / Forte / Econômica | bloqueia | bloqueia | bloqueia |
| Direção visual, design system, animações, fluxo | fases visuais da Front-end | Aprovar e seguir / Pedir ajuste | bloqueia | bloqueia | bloqueia |
| Aprovar o plano da Front-end | fim da D2 | Aprovar e seguir / Pedir ajuste; traz comandos e dependências previstas | bloqueia | bloqueia | bloqueia |
| Plano de API, Banco e outras técnicas | fim da D2 | linha no chat; decisão de produto vira pergunta. No modo que pede permissão, um cartão único com a lista de comandos e dependências | avisa | avisa | avisa |
| F1, F2, Referências, D1 | fim da fase | resumo na conversa, ajuste pelo chat | avisa | avisa | avisa |
| Fim de fase de implementação | com as tarefas por estado | Seguir / Pedir ajuste; havendo reprovada, Pedir ajuste / Aceitar assim | avisa, salvo pendência | avisa, salvo pendência | bloqueia |
| Parada | sem retomada automática | Continuar de onde parou / Parar aqui | bloqueia | bloqueia | bloqueia |
| Conferência não passou | `check` ou G0 esgotado | Pedir correção / Aceitar assim | bloqueia | bloqueia | bloqueia |
| Portão de encadeamento | pendência bloqueante, entrega vazia, artefato faltando | Pedir à bancada que resolva / Seguir mesmo assim | bloqueia | bloqueia | bloqueia |
| Pedido pequeno | caminho `direto`, depois de aplicado | Manter / Desfazer, com o que mudou | avisa | avisa | avisa |
| Plano do pedido curto | caminho `curto` | Aprovar / Pedir ajuste | bloqueia | bloqueia | bloqueia |
| Entrega | gate final, um cartão só | Gerar versão / Publicar / Manter como está | bloqueia | bloqueia | bloqueia |

**Orçamento de interações** (projeto web com servidor, Equilibrada; contagem do parecer de objetivo, inferência):

| Etapa | Hoje | Desenho do mestre | Com esta matriz |
|---|---|---|---|
| Início e Produto | 1 menu | 8 a 21 | 2 cartões + 4 a 12 perguntas |
| Descoberta da Front-end | 6 cartões + 6 a 10 perguntas | 11 a 18 | 5 cartões + 5 a 10 perguntas |
| API e Banco | 0 | 4 a 8 | 0 a 1 cartão + 0 a 2 perguntas |
| Construção | 4 cartões + permissão a cada `npm` | 9 a 21 | 0 a 4 cartões + 0 a 3 exceções |
| Entrega | 0 | 2 a 3 | 1 |
| **Total** | **17 a 21 + permissões** | **34 a 71** | **17 a 40** |

**Meta:** até 30 interações bloqueantes por projeto web típico na Equilibrada, medida em ECON-20 e ECON-19c e revista pelo dono depois da linha de base. O KPI de correções é sempre lido ao lado dela (6.2): comprar menos correções com mais cliques não conta como ganho.

**Painel do projeto** (CHEF-16): etapa e o que falta; estado por bancada (`rodando | esperando você | parada: <motivo> | concluída | não se aplica`); cartões abertos; "Decisões e suposições" com "não revisadas"; custo por etapa; Continuar e Pausar. No chat global, "o que espera por mim" lista cartões, paradas e suposições de custo alto de todos os projetos, sem LLM.

**Glossário de interface** (D26): GATE P = "Aprovar o produto"; GATE A = "Aprovar o plano da Front-end"; G0 = "checagens automáticas"; juiz LLM = "revisor de IA"; AC = "critério de aceite"; handoff = "o que foi entregue"; D1/D2 = "dúvidas" e "plano"; `inconclusivo` = "sem prova"; `stopKind` nunca aparece, só o motivo em frase.

---

## 4. Os três níveis de verificação

Entrega em duas etapas: na Onda 1 (VERI-07a) o nível controla o verificador de design e as devoluções do G0, que já existem; na Onda 2 (VERI-07b) vale a tabela inteira. Uma peça LLM nova só entra quando ela mesma passou na medição; até lá não é prometida no cartão.

### 4.1 O que nunca muda (invariantes nos três níveis)
1. **Funil G0** (VERI-03) roda sempre, antes de qualquer LLM, e falha fechado: arquivos protegidos, build, tipos e lint quando existirem, testes do projeto, classificador único de comandos (INC-07(a)).
2. **Conclusão por evidência:** tarefa só fecha por `concluir_tarefa` com saída 0 depois da última edição (EXEC-07). Sem prova executável, sem `git` ou sem ponte de captura, o resultado é `inconclusivo`, visível, nunca "aprovado". Todo cartão de fim de bancada traz a lista determinística "critérios sem prova executável".
3. **Achados duros bloqueiam em qualquer nível:** segredo no diff; teste existente apagado sem justificativa registrada; `.only`/`.skip`/`.todo` novos; config de verificação (`tsconfig*`, lint, config de teste, `scripts.test`) alterada sem tarefa que a declare; `catch {}` mudo, `as any`/`as unknown as` e `@ts-ignore` em linhas adicionadas de `src/`; quando medidos (VERI-11a): contraste abaixo de AA em texto, overflow horizontal na viewport-alvo, erro de console; texto de exemplo visível na fase de detalhes.
4. **Falha fechada:** rodadas esgotadas viram `aceita-com-pendencias` ou `reprovada`, nunca "feita"; o chefe nunca segue sozinho sobre `fail`. Sobre `inconclusivo` (sem comando, sem `git`, sem captura) ele segue e a linha do chat diz o que ficou sem prova.
5. **Descoberta igual:** perguntas de produto, suposições visíveis, contratos externos, lint do plano e critérios de aceite. O nível controla verificação, não o direito de perguntar.
6. **Continuidade igual:** `<estado_projeto>`, registro de decisões, handoff com evidência validada, checagens cruzadas determinísticas (VERI-14), smoke determinístico e gate de entrega.
7. **O prompt e as ferramentas do autor não mudam com o nível.** O nível só muda quais passos rodam depois; ECON-15 testa que os bytes são iguais.
8. **Revisor nunca em light.** Todo parecer LLM sai por esquema com prova ancorada, e o veredito é calculado em código (VERI-02).
9. **No máximo um juiz LLM por tarefa.** A exceção é a passada de segurança do Forte, só na classe estreita de VERI-08. Três juízes sobre a mesma tarefa repetiriam a v19.
10. **Gatilho de segurança** é calculado sempre (VERI-08); o nível só muda o que ele dispara.

### 4.2 O que roda em cada nível
| Peça | Econômica | Equilibrada (padrão recomendado) | Forte | Porquê |
|---|---|---|---|---|
| Checagem do construtor no Produto (DESC-10) | 1 passada | 1 passada | 1 passada | Roda antes do cartão do nível, então é igual nos três |
| Checagem do construtor no plano da bancada **[MEDIR]** | não | 1 passada, medium | 1 passada, medium, outro fabricante | Ambiguidade do plano é fonte de rodadas; desliga se não render (DESC-10) |
| Prova exigida dos critérios de aceite de código | "revisão humana" aceita e listada | executável para os P0 | executável para todos, ou justificativa como suposição de custo alto | DESC-06 |
| Modelo do planejador da Front-end (nas bancadas finas é medium, DESC-02b) | heavy até medir; medium se o A/B de D10 passar | igual à Econômica | heavy | INC-41; ECON-06 |
| Devoluções do G0 ao autor | até 2 | até 3 | até 3 | Dentro da mesma execução, com cache quente |
| Primeiro movimento por tipo (EXEC-08) | registra e mostra | ordem dos eventos, devolve 1 vez | + prova o vermelho contra o snapshot "antes" **[MEDIR]** | O "a mais" do Forte vem de prova executável, não de mais juízes |
| Escopo do diff (VERI-09) | informa | devolve 1 vez: desfazer ou justificar | não fecha sem justificar | — |
| Integridade de testes, sinais não duros (EXEC-10) | avisa | devolve 1 vez | bloqueia | Os inequívocos são duros nos três (4.1, item 3) |
| Avisos de slop de código e texto (VERI-10, VERI-17) | no cartão | devolve 1 vez | devolve 1 vez | — |
| `tsc` e lint em lote ao parar (EXEC-18) **[MEDIR]** | só com comando abaixo de 60 s | sim | sim | — |
| Auditoria de tela medida (VERI-11a) | sim | sim | + clique exploratório e linha de base visual (VERI-12) | Custo zero de modelo; é a checagem visual da Econômica |
| Juiz LLM em fase com tela: verificador de design, com o checklist de código dentro | não ("sem verificação independente", dito no cartão) | 1 por fase, sobre a entrega final da fase | 1 por tarefa | Um juiz só por unidade (4.1, item 9); D15 decide a Econômica |
| Juiz LLM em fase sem tela e nas bancadas finas: revisor de código (VERI-05) **[MEDIR]** | não | 1 por fase de implementação, sobre o diff acumulado | 1 por tarefa, sobre o diff da tarefa | O custo fixo por despacho domina |
| Tier-alvo do juiz | — | medium | medium; heavy só na passada final | Hoje pega o heavy mais caro (INC-25); VERI-13a confirma |
| Fabricante do juiz | — | outro, quando houver; senão o mesmo, com aviso | igual | Nunca para a bancada por isso (regra do `2f41a74`) |
| Rodadas de correção pedidas por juiz (só grave ou importante) | 0 | 1 | 2; subir o tier do autor na última é **[MEDIR]** | Cada rodada é uma execução paga |
| Segurança, classe estreita casou (VERI-08) | aviso no cartão de fim de bancada, com "Usar Forte nesta bancada" | seção de segurança dentro da mesma chamada do juiz | passada separada, com prova obrigatória | Pergunta de segurança no meio do fluxo não muda o produto (decisão 3) |
| Testes do verificador em `.scratch/` **[MEDIR]** | não | não | uma vez por contrato (OpenAPI, esquema), não por tarefa | "Fuzz verifica melhor e custa caro" |
| Cartão de fase de implementação | aviso, sem bloquear, salvo pendência | aviso, sem bloquear, salvo pendência | bloqueia | Sem isto o nível não muda a carga de aprovação de ninguém |
| Portão de encadeamento (CONT-05) | pendência bloqueante, entrega vazia, parada | + artefato obrigatório ausente ou desatualizado | + suposição que muda o produto ainda não revisada | — |
| Integração (E4) | checagens cruzadas, build, testes, smoke determinístico | + smoke navegado por LLM do fluxo principal | + todos os testes ligados a critérios de aceite | CHEF-18 |
| Revisão final (E5) | determinística | determinística | + 1 passada de conformidade, heavy, outro fabricante, sem nota geral **[MEDIR]** | Lição v19 |
| Verificações do mapa (Onda 3) | imports e exports em uso, como aviso | + afetados entre bancadas | + modo preciso | CONT-19 |
| Guarda do plano (CHEF-17) | avisa | restaura e conta no chat, com "Desfazer" | igual à Equilibrada | — |

Memória e mapa não variam por nível: são contexto, ligados por promoção de técnica. Saíram da tabela do mestre a revisão adversarial do plano (juiz só de texto, a classe que reprovou 58% das certas) e o De-Sloppify separado (ver seção 8).

### 4.3 O que cada nível paga
Custo de modelo por execução é `entrada × preço + leitura de cache × preço + escrita de cache × preço + saída × preço`, com os modelos de `armes.config.yaml:19-28` e os preços de `src/providers/pricing.yaml:18-45`. Em US$ por milhão de tokens, nessa ordem: heavy 4 / 0,2 / 5 / 20; medium 2 / 0,1 / 2,5 / 10; light 0,0507 / 0,001 / 0 / 0,2028. O juiz que o app escolhe hoje com o catálogo padrão é o GPT-5.5: 5 / 0,5 / 0 / 30.

**Estimativa por execução** (inferência do parecer de economia; ECON-20 substitui): autor de tarefa US$ 0,25 a 0,40 (= **U**); verificador de design de hoje 0,45 a 1,00; juiz medium com pacote e até 8 turnos 0,10 a 0,25; planejador heavy 0,45 a 1,00; continuação depois de uma resposta 0,10 a 0,30.

**Execuções pagas por bancada** (contagem minha, inferência). Premissas: Front-end com 4 fases de implementação de 5 tarefas, 2 fases visuais de descoberta com juiz e 10 a 15 execuções de descoberta (perguntas, entregas e ajustes); bancada fina com 6 tarefas numa fase; 30% das unidades julgadas com uma rodada de correção.

| | Hoje | Econômica | Equilibrada | Forte |
|---|---|---|---|---|
| **Front-end:** descoberta | 10 a 15 heavy | 10 a 15 | 10 a 15 | 10 a 15 heavy |
| checagem do construtor | 0 | 0 | 1 medium | 1 medium |
| autor por tarefa | 20 medium | 20 medium | 20 medium | 20 medium |
| juiz | 22 heavy | 0 | 6 medium | 22 medium |
| correções (autor + nova leitura do juiz) | cerca de 12 | 0 | cerca de 4 | cerca de 12 |
| segurança e revisão final | 0 | 0 | 0 | 1 a 3 medium + 1 heavy |
| **Total de execuções** | **64 a 69** | **30 a 35** | **41 a 46** | **67 a 74** |
| **Bancada fina:** descoberta e plano | 0 | 2 a 5 | 2 a 5 | 2 a 5 |
| autor | 1, sem tarefas | 6 | 6 | 6 |
| checagem, juiz e correções | 0 | 0 | 2 a 4 | 11 a 13 |

- **Por tarefa de implementação, em U:** hoje 3 a 4,5 na Front-end; Econômica 1,05 a 1,15; Equilibrada 1,3 a 1,8; Forte 1,9 a 2,8 com um juiz por tarefa (o desenho do mestre, com juízes empilhados, ficaria em 2,5 a 4).
- **Front-end completa hoje:** US$ 25 a 45. As bancadas finas vão custar **mais** que hoje em qualquer nível, porque hoje elas não perguntam, não planejam e não verificam nada.
- O cartão só mostra custo **medido** (média por entrega nos projetos do próprio usuário). Sem amostra, mostra a contagem de conferências pagas e "custo ainda não medido". Nunca um número estimado deste documento.

### 4.4 Quem pergunta e quando
- **Quem:** o código cria o cartão `kind: verificacao`, com a frase pronta a partir da regra que disparou. Custo de modelo zero. O chefe só comenta se o usuário perguntar.
- **Quando:** logo depois de "Aprovar o produto". É o primeiro momento em que o risco é conhecido e nada foi gasto em construção. **Se não houver Produto** (pulado, ou projeto antigo): no primeiro `startBench` (`manager.ts:2209`) que grava código ou no início de um pedido `curto`. O caminho `direto` nunca pergunta: usa o nível do projeto ou, sem nível, só as portas determinísticas, registrado como suposição.
- **Recomendação por regra, sem LLM:** Forte com pagamento, dados pessoais de terceiros ou migração de dados existentes; Econômica quando o usuário disse que é protótipo e a infraestrutura é local de uma pessoa; Equilibrada no resto, inclusive login com papéis, que fica com o gatilho de segurança ligado. A regra é técnica versionada e se calibra pela taxa de troca de nível.
- **Texto:** gerado de `politicaDe(nivel)` cruzado com as técnicas ativas, três linhas em linguagem do usuário e "ver detalhes" recolhido. É o único cartão com três opções, porque a decisão 2 tem três valores. Exemplo, na Onda 1:

> **Quanto conferir neste projeto?**
> **Equilibrada (recomendada: tem login, mas não cobra nem guarda dados sensíveis):** testes e checagens automáticas sempre, e um revisor de IA no fim de cada etapa visual. Cerca de 6 conferências pagas na Front-end.
> **Forte:** um revisor de IA em cada tarefa visual. Cerca de 22.
> **Econômica:** só as checagens automáticas, sem revisor de IA.
> Custo ainda não medido neste computador. Dá para trocar quando quiser, aqui ou pelo chat.

- **Gravação:** `ProjectRow.verificacao = { nivel, at, origem }` e decisão no registro com tema `verificacao`.

### 4.5 Muda por bancada?
Sim, sem perguntar em cada uma. A instância guarda `BenchRow.verificacao` (ausente = herda do projeto). A definição pode declarar `verificacaoRecomendada`, que só recomenda. O cartão volta a aparecer com escopo de bancada **uma vez**, e só quando a recomendação dela, ou a classe estreita de segurança do contrato dela, é mais forte que o nível do projeto (por exemplo, API com autenticação num projeto Econômica). O painel mostra "Verificação: Equilibrada (do projeto)" com "Mudar nesta bancada".

### 4.6 Como mudar no meio do projeto
- Pelo chat ("use forte na API"): o chefe emite o campo `verificacao` no bloco. Ou pelo painel.
- Vale a partir do próximo passo, nunca no meio de uma execução. Registra decisão que substitui a anterior; as métricas gravam o nível por execução (ECON-01).
- Subir de nível não refaz o que já passou: oferece "conferir agora as tarefas aprovadas desta fase", com a faixa de custo medida. Descer não desfaz verificações feitas.

### 4.7 Onde mora a política
- Módulo puro `src/projects/verificacao.ts`: `type Nivel = "forte" | "equilibrada" | "economica"` e `politicaDe(nivel, def, fase?)`, que devolve exatamente a tabela 4.2 (`g0Tentativas`, `primeiroMovimento`, `escopo`, `integridade`, `avisos`, `juiz`, `tierAlvo`, `maxRodadas`, `seguranca`, `builderCheck`, `aceiteExigido`, `cartaoDeFase`, `encadeamento`, `integracao`, `revisaoFinal`, `uiExploratoria`, `linhaDeBase`, `trava`). Teste da tabela inteira.
- Consultado por `depoisDoPasso` (`fases.ts:147`), `checarOutroProvedor` (`manager.ts:1730`), `limitesDaBancada` (`src/core/config.ts:71`), `concluir_tarefa`, `avisarChefe` e `avaliarCiclo`. `MAX_RODADAS` (`fases.ts:19`) deixa de ser constante global. `depoisDoPasso` continua pura e síncrona: a política entra como argumento.
- **Escolha do modelo do juiz**, nesta ordem (ECON-06): o que o usuário fixou; o melhor do tier-alvo no banco VERI-13; o mais barato do tier-alvo de outro fabricante; o mesmo fabricante, com aviso.
- Cada nível também é técnica versionada `tecnicas/verificacao-<nivel>/`: mudar o conteúdo de um nível exige entrada no ledger (ECON-12).

---

## 5. Mudanças por onda

Formato de cada item: problema (evidência) · mudança (arquivos e funções) · origem · impacto / esforço / efeito no custo · como medir · dependências · critério de pronto · padrão (entra direto ou [MEDIR]). "Funde" lista as propostas equivalentes das dimensões; o detalhe completo continua nos `dim-*.md`.

**Regras que valem para todo item desta seção** (não se repetem em cada um):
1. **Cartão** segue o padrão que o dono firmou em `2f41a74`, `2dac82f` e `8a50d4a`: dois botões, a recomendada primeiro; ajuste escrito no chat e repassado pelo chefe, sem campo de texto no cartão de aprovação; frase em linguagem de produto, detalhe técnico recolhido; terceira opção só quando é outra ação. Falha interna do sistema nunca vira cartão.
2. **Protocolo novo** traz junto o modo demo (ECON-23), o tipo no contrato núcleo × telas (CHEF-23) e a leitura tolerante do estado antigo (CONT-21).
3. **`loop.ts` é o mesmo laço que o bench mede** (`src/agent/live.ts`): mudança de comportamento entra como opção desligada, com teste de que `runLive` na v17 repete o mesmo roteiro.
4. **Item "direto" que mexe em prompt, ferramenta ou laço** passa pela guarda de regressão de custo (ECON-02): custo por tarefa antes × depois no mesmo roteiro; acima do limite, reverte.

| Onda | Objetivo | O que o usuário passa a ver | Esforço somado |
|---|---|---|---|
| 0 | Corrigir o que quebra o fluxo atual ou mente ao usuário | Aprovar ou responder pelo chat funciona; "não passou" no lugar de um "Concluído" falso; nenhuma parada muda; pergunta sempre com 2 a 4 opções e a recomendada; o chefe lembra a conversa; some o "Entendi como uma tarefa" nas bancadas | 47 dias (17 P, 10 M) |
| 1 | Régua, portas determinísticas, memória de passagem e as formas mínimas das decisões 2 e 3 | O projeto começa pelo Produto; cartão do nível de verificação; aba "Decisões e suposições"; tema já respondido não volta a ser perguntado; linha de prova nos cartões ("comando · resultado"); painel de andamento; pedido pequeno resolvido direto, com "Desfazer" | 133 dias (15 P, 34 M, 2 G) |
| 2 | Fluxo completo: produto com critérios de aceite, níveis inteiros, contratos, ciclo, entrega | Critérios de aceite para aprovar; toda bancada planeja antes de fazer; as telas esperam o contrato da API; integração e um cartão único de entrega | 113 dias (12 P, 23 M, 4 G) |
| 3 | Capacidades avançadas; memória de busca, mapa e juízes extras só ligam se ganharem na medição | Abrir pasta existente; memória de busca e mapa do código, se ganharem | 58 dias (14 M, 2 G), parte só se a medição mandar construir |

Esforço em dias úteis de uma pessoa, somando P≈1, M≈3 e G≈8 (inferência). Não é prazo: frentes independentes (régua, portas, interface) correm em paralelo, e o ritmo recente do repositório com agentes (cerca de 200 commits entre 02 e 14/12) foi maior que o desta escala. Calibrar com a Onda 0 antes de prometer data para as outras.

### Onda 0: corrigir o que quebra o fluxo atual

#### 0A. Bugs que quebram o fluxo (na ordem de execução)

##### ECON-17a. Testes que falham hoje, pela porta pública
- **Problema:** os testes do repasse chamam o método privado `iniciarPedidos` (`test/descoberta-fases.test.ts:209, 491`), por isso o defeito de INC-01 sobreviveu ao commit que criou `resposta`. `startBench` e `onBenchEnd` fazem snapshot git de verdade a cada passo (`manager.ts:1970, 2273`), importado direto (`manager.ts:23`), sem ponto de injeção.
- **Mudança:** opção `snapshot` no `ProjectManager` (padrão: `git-snapshot.ts`; nos testes, uma versão falsa). `test/fluxo-chefe.test.ts` só com `send`, `decide` e eventos: um teste por defeito de INC-01, 04, 05, 06, 13, 14, 20 e 21, escrito antes da correção e marcado como falha esperada; cada item tira a marca do seu. O do INC-01 já existe e falha pelo motivo certo: `docs/estudos/analise-repos-2026-12/repro-inc-01.test.ts`, a mover para `test/`. Um único teste com git real. O fuzz de sequências é ECON-17b (Onda 1A).
- **Origem:** superpowers `skills/test-driven-development` (ver o teste falhar antes de corrigir).
- **Impacto/Esforço/Custo:** alto · M · zero de modelo.
- **Medir:** testes do fluxo do chefe que usam método privado (meta: zero).
- **Depende:** —. **Pronto quando:** os oito testes existem, falham pelo motivo certo no commit `1405cec` e passam um a um com as correções. **Padrão:** direto.

##### INC-01 (+INC-57, INC-42 em parte; funde CHEF-01). Repasse do chefe preserva `aprovar` e `resposta`
- **Problema:** `lerPedidosDeBancada` refaz o pedido só com `bench` e `pedido` (`manager.ts:1117`), descartando `aprovar` e `resposta` lidos em `orquestracao.ts:63-64`. Executado pela porta pública, com o chefe escrevendo o bloco como o `BANCADA_HELP` manda (`manager.ts:1156-1164`): aprovar com comentário vira "Pedir ajuste" e refaz a fase; aprovar sem comentário dá o erro "diga o ajuste no pedido, ou aprove a fase"; responder com a opção e um detalhe perde a opção, se o pedido não repetir o nome dela; responder só com a opção dá erro, e a pergunta continua aberta. Só o ajuste funciona. O commit `f70d14b` criou `resposta`, mas o repasse a descarta; os 13 testes da descoberta passam assim mesmo, porque os do repasse chamam o método privado. Bloco duplicado some sem aviso (`orquestracao.ts:62`).
- **Mudança:** em `lerPedidosDeBancada`, `ok.push({ ...p, bench: b.id })` (aplicada por fora na reprodução, os quatro casos quebrados passam); `extrairBancadas` devolve o objeto validado e o manager só resolve o id; duplicado vai para `erros`. `demoBancadaReply` (`demo.ts:60-84`) passa a emitir `aprovar: true` quando houver "Aprovação aberta" e `resposta` quando houver "Pergunta aberta". Um teste trava as frases do contexto que o demo lê ("Aprovação aberta", "Pergunta aberta", "Ids das bancadas"), porque CONT-02 e CHEF-14 vão mexer nesse texto.
- **Origem:** ECC `skills/operator-approval-loop` (entrada validada num lugar, recusada em vez de truncada).
- **Impacto/Esforço/Custo:** alto · P · reduz (evita fase refeita com modelo heavy).
- **Medir:** fases reabertas por "ajuste" com texto de aprovação.
- **Depende:** ECON-17a. **Pronto quando:** os cinco casos da reprodução (ajuste, aprovação com e sem comentário, resposta com e sem detalhe) passam por `send`, e os dois testes de método privado saem. **Padrão:** direto.

##### CHEF-21. Motor de cartões pós-execução, com ou sem fases
- **Problema:** depois que a execução termina só sobrevivem cartões de pergunta e de fase: `decidirDescoberta` recusa bancada sem fases (`manager.ts:1848`), o `reconcile` só devolve a bancada a "esperando" quando há `b.fase` e encerra aprovações e permissões (`manager.ts:1178-1206`), e a tela escolhe o desenho pelo `kind` (`design/catalogo/components/app/global-chat.js:281-301`). INC-04, INC-06, INC-21, CONT-05 e VERI-07 precisam de cartão em bancada sem fases.
- **Mudança:** `Ask.kind` (`store.ts:50`) ganha `parada`, `conferencia`, `portao` e `verificacao`; `decide` despacha por uma tabela tipo → função, válida com ou sem fases; `reconcile` reabre todo cartão pós-execução; `kind` que a tela não conhece cai num cartão genérico com as opções. O motor impõe a regra 1 desta seção: recusa cartão sem `recomendada` (exceto permissão) e exige, nos que disparam trabalho pago, a faixa de custo medida ou "ainda não medido".
- **Origem:** padrão de cartões do dono (`2f41a74`, `2dac82f`, `8a50d4a`); ECC `skills/operator-approval-loop`.
- **Impacto/Esforço/Custo:** alto · M · zero.
- **Medir:** cartões encerrados sem resposta por reinício do app (meta: zero nos pós-execução).
- **Depende:** ECON-17a. **Pronto quando:** cada `kind` novo, numa bancada com fases e noutra sem, sobrevive ao reinício do núcleo e aceita resposta; um `kind` inventado aparece como cartão genérico. **Padrão:** direto.

##### INC-21 (funde CHEF-12). Toda parada tem motivo estruturado e cartão
- **Problema:** só o limite de turnos tem retomada, detectada por regex (`fases.ts:61-62`); tempo, US$, repetição e erro levam a `idle` sem aviso (`manager.ts:1134, 2017`); os motivos são strings (`guard.ts:56-78`).
- **Mudança:** `StopGuard.check` e `StopGuard.record` devolvem `{ kind, msg }`; `stopKind` (`maxTurns | iterations | time | usd | repeat | provider | check-fail | error | user`) entra em `RunInfo` (`src/core/types.ts:67-83`), em coluna de `runs` (mesmo mecanismo de `src/core/store.ts:170`) e em `b.lastRun`. `onBenchEnd` trata bancadas com e sem fases igual: cartão "Continuar de onde parou" (recomendada) / "Parar aqui", com motivo, custo e arquivos. Retomada automática uma vez para `maxTurns`, `time` e erro transitório do provedor (429, 5xx); nunca para `usd` nem `repeat`. A parada entra no contexto do chefe sem disparar um turno dele, porque o cartão já explica.
- **Origem:** ECC `agents/loop-operator.md` (escalada sem progresso; retomar só depois de verificar).
- **Impacto/Esforço/Custo:** alto · M · uma execução a mais por retomada automática (contada à parte em ECON-01).
- **Medir:** frequência por `stopKind`; % de paradas que voltam a andar em até uma interação.
- **Depende:** CHEF-21. **Pronto quando:** um teste por `stopKind` mostra o cartão e o valor gravado em `runs`, e nenhuma bancada fica `idle` por parada sem cartão. **Padrão:** direto.

##### ECON-22. Trava de segurança por execução no lugar do teto único de US$ 0,50
- **Problema:** `stop.maxUsd: 0.50` (`armes.config.yaml:96`) vale para cada passo de bancada, porque `limitesDaBancada` só troca chamadas e tempo (`src/core/config.ts:71-77`). Um passo heavy custa perto disso ou mais (estimativa 0,45 a 1,00), então é cortado no meio, a linha de base sai truncada e o teto contradiz a decisão 2, em que quem controla o custo é o nível escolhido.
- **Mudança:** `stop.bancada.maxUsd` por tier do passo, lido por `limitesDaBancada`, e um valor próprio para o chat do projeto. Valores iniciais só contra descontrole: light 0,50, medium 1,50, heavy 3,00 (inferência), trocados por 3× a mediana medida de cada papel quando ECON-20 existir. Estourou: `stopKind: usd` e cartão de parada, sem retomada automática. Limite que o usuário definir em Configurações, por execução ou por projeto, continua mandando (`src/ajustes/index.ts:176`, `manager.ts:1433-1436`).
- **Origem:** parecer de economia; regra de paradas do próprio Armes.
- **Impacto/Esforço/Custo:** alto · P · evita passo pago e jogado fora; aumenta o pior caso por execução, por isso o dono decide (D28).
- **Medir:** passos que param por `usd`, por papel e tier (meta: só descontrole real).
- **Depende:** INC-21, decisão D28. **Pronto quando:** um passo heavy de US$ 0,80 no driver roteirizado termina, um de US$ 3,10 para com cartão, e o limite do usuário vence os dois. **Padrão:** direto, depois de D28.

##### INC-04 (funde VERI-01 e EXEC-02 na forma mínima). `check` esgotado deixa de aprovar
- **Problema:** `runCheck` devolve `null` quando acabam as tentativas (`session.ts:1190`) e o nó termina `ok`; o manager marca as etapas, avisa o chefe e grava sucesso (`manager.ts:2027-2029, 1424`).
- **Mudança:** `runCheck` guarda o veredito (`pass | fail | inconclusive`, tentativas, saída) num mapa por agente da `Session`, como já faz com `checkRuns`, sem mudar a assinatura de `review()`, que o bench usa; no fim do nó ele vai para `RunInfo.verificacao` e para a coluna de `runs`. Com `fail`, `stopKind: "check-fail"` e cartão "Pedir correção" (recomendada) / "Aceitar assim", com o comando e a primeira linha do erro visíveis e o resto recolhido. Com `fail`, `avisarChefe` (`manager.ts:1130`) só dispara depois da decisão do usuário; sem `check`, ou com `inconclusive`, o aviso sai com a marca "sem prova". O teste `test/nucleo-tools.test.ts:433` fixa hoje o defeito (`status: done` com a conferência falhando): o `status` fica, e ele passa a exigir também o veredito `fail`.
- **Origem:** ECC `skills/verification-loop` (não executado é diferente de zero achados), `skills/module-regression` (veredito = código de saída).
- **Impacto/Esforço/Custo:** alto · M · zero de modelo; correções que hoje passam em silêncio aparecem.
- **Medir:** replay dos eventos gravados, contando quantas execuções antigas terminariam `fail`.
- **Depende:** CHEF-21, INC-21. **Pronto quando:** com um `check` que sempre falha, nenhuma execução aparece como "Concluído" nem chega ao chefe como entrega. **Padrão:** direto.

##### INC-05 (+`manager.ts:1671, 1804`; funde VERI-02 e EXEC-14 na forma mínima). Parecer ilegível não aprova
- **Problema:** sem a linha `VEREDITO`, `lerParecer` aprova quando não há itens "- " (`fases.ts:131`). Há três leituras do mesmo texto: `lerParecer`, o cartão da fase (`manager.ts:1671`) e a mensagem no chat (`manager.ts:1804`); elas podem discordar.
- **Mudança:** uma função só, usada nos três lugares, com três resultados: `aprovado`, `corrigir`, `inconclusivo`. O formato é cobrado dentro da mesma execução, pelo gancho `review` do laço (`loop.ts:298-307`): texto final sem veredito recebe uma mensagem e o laço segue, um turno com o contexto em cache. Se falhar de novo, o veredito é `inconclusivo` e aparece no cartão da fase ("o verificador não deu parecer"), sem cartão extra. Nota abaixo de 4 ou "SLOP" junto de `aprovado` vira aviso no cartão; só passa a bloquear quando VERI-13 calibrar o limiar. A troca por ferramenta com esquema é VERI-02 (Onda 2).
- **Origem:** juiz do próprio Armes (`src/core/loop/judge.ts:37-43`, ilegível reprova); ECC `workflows/orch-review.workflow.js` (fail-closed).
- **Impacto/Esforço/Custo:** alto · P · no máximo um turno em cache por parecer fora do formato.
- **Medir:** pareceres ilegíveis por 100; discordâncias entre chat e estado (meta: zero).
- **Depende:** ECON-17a. **Pronto quando:** parecer vazio, prosa sem itens e "aprovado" com nota 3/5 dão o resultado esperado nos três lugares ao mesmo tempo. **Padrão:** direto.

##### INC-06 (funde VERI-06 e EXEC-16 na forma mínima). Tarefa reprovada no teto não vira feita
- **Problema:** `fases.ts:175-178` chama `marcarFeita` mesmo com "corrigir" na última rodada; `resumoDasTarefas` (`fases.ts:186-189`) lista tudo como concluído; `e.parecer` é sobrescrito.
- **Mudança:** `TarefaFase` ganha `estado: aberta | aprovada | aceita-com-pendencias | reprovada` e o parecer por tarefa. Projeto antigo é lido por derivação (`feita: true` → `aprovada`) e `feita` continua gravada até a tela deixar de lê-la. Tarefas independentes seguem; as reprovadas vão juntas para o checkpoint da fase, com "Pedir ajuste" (recomendada) / "Aceitar assim". Só para na hora a tarefa que outra consome (campo de DESC-11; até lá, tudo espera o checkpoint).
- **Origem:** superpowers `skills/subagent-driven-development/references/fix-loop.md` (disjuntor com decisão registrada).
- **Impacto/Esforço/Custo:** alto · M · neutro.
- **Medir:** tarefas reprovadas por fase; quantas terminam "aceitas com pendência".
- **Depende:** INC-05, CHEF-21. **Pronto quando:** com um verificador que reprova sempre, o checkpoint lista a tarefa como reprovada, as independentes terminam, e um estado antigo gravado só com `feita` abre igual. **Padrão:** direto.

##### INC-07 (funde EXEC-01). Classificador único de resultado de comando
- **Problema:** em `loop.ts:335` qualquer `bash` zera `dirty`, até `ls`; recusa (`tools.ts:48`) e tempo esgotado (`[exit null]`, `tools.ts:213-214`) não contam como falha; `error(\[E\d+\])?:` casa texto comum; `rodar_comando` não conta. `TEST_CMD` (`loop.ts:152`) também casa qualquer `node <arquivo>`.
- **Mudança, em duas partes separadas:**
  - **(a) direto:** `src/core/loop/comando.ts` com `classificarComando(nome, args, saida) → { verificacao, resultado: passou | falhou | recusado | tempo | interrompido | cortado }`, função pura que reaproveita `testPassed` (`loop.ts:158-160`) e `toolOutcome` (`tool-events.ts:53-65`). Usada em `runCheck`, nas evidências (EXEC-06), nas métricas e em tudo que o Armes afirma na tela. Não muda quando o agente para.
  - **(b) [MEDIR]:** exigir teste verde para parar é a regra da **v18** (`verifyResult`, `loop.ts:284-285, 324-330`), medida em 15/30 contra 21/30 da v17 (`README.md:107`). Entra só como técnica `perfil-agente` nova, `ativa: false`, no bench h2/h6/h9 (2 braços × 3 tarefas × n=10, cerca de US$ 4). Recusa e tempo esgotado também não entram direto na regra de parada: o agente repetiria o comando recusado e o usuário veria o mesmo pedido de novo. Viram `inconclusivo`, visível no cartão.
- **Origem:** ECC `verification-loop`; superpowers `skills/verification-before-completion` (ler o código de saída, não o relato).
- **Impacto/Esforço/Custo:** alto · P · zero em (a).
- **Medir:** replay do SQLite com a função nova; casos que mudam de "ok" para `recusado` ou `tempo`.
- **Depende:** —. **Pronto quando:** recusa, `[exit null]`, `0 failed` e `console.error:` num `cat` são classificados certo em teste, `runCheck` e a tela usam só esta função, e o teste de roteiro da v17 não muda. **Padrão:** (a) direto; (b) [MEDIR].

##### INC-20. `concluir_fase` não fura a regra de parada
- **Problema:** as ferramentas de fase vão a todo agente não verificador, inclusive o implementador (`manager.ts:1002`); `encerrar` termina o laço sem passar pelo `verifyBeforeStop` nem pelo `review` (`loop.ts:283-305, 347-348`).
- **Mudança:** quando `concluir_fase` pede `encerrar` num agente que gravou (`dirty`), o laço aplica a regra de parada antes. `perguntar` continua encerrando na hora, para não forçar teste em código pela metade (seriam até 4 cutucadas antes de a pergunta sair); com arquivo alterado, a tarefa fica `inconclusiva`. O bench nunca usa `encerrar`, então a v17 não muda.
- **Origem:** superpowers `executing-plans` (conclusão só com verificação).
- **Impacto/Esforço/Custo:** médio · P · zero.
- **Medir:** conclusões de tarefa de código sem nenhum comando rodado.
- **Depende:** INC-07(a). **Pronto quando:** o implementador que grava e chama `concluir_fase` sem rodar nada recebe a cutucada, e quem chama `perguntar` não recebe. **Padrão:** direto.

##### INC-13 + INC-27 + INC-26 (parte). TAREFA sem teto artificial, com ajuste, contexto e snapshot
- **Problema:** o chat do projeto usa `maxIterations: 8` (`armes.config.yaml:95`) contra 6 + 12 turnos do workflow (`workflows/plan-and-build.yaml:20, 44`). O cartão só tem Aprovar/Rejeitar (`manager.ts:1298`), embora o núcleo aceite `revise` (`session.ts:927-934`). `execute(text)` recebe a mensagem crua e descarta o resumo do `TAREFA:` (`session.ts:736-737`). Não há snapshot, porque o TAREFA não passa por `startBench`.
- **Mudança:** limites próprios do chat do projeto em `manager.ts:970-973`: chamadas ≥ 22 (6 + 12 + 4 de folga) e US$ explícito (ECON-22). Cartão "Aprovar" / "Pedir ajuste". Hoje a mensagem mandada com o plano aberto entra na fila e só é lida depois (`session.ts:436-439`); então, depois do clique em "Pedir ajuste", a próxima mensagem do chat vai direto como `{ kind: "revise", feedback }`, com a fala literal. O pedido ao Planner leva o resumo do chefe, a fala literal do usuário e as decisões ativas. Snapshot antes do primeiro nó que grava, por gancho no `onEvent` do chat. O tier do Implementer não muda aqui (ECON-06).
- **Origem:** superpowers (paráfrase derruba regras; aprovação sempre com ajuste); ECC `commands/plan.md` (portão de confirmação).
- **Impacto/Esforço/Custo:** alto · M · evita TAREFA interrompida e refeita.
- **Medir:** TAREFAs paradas por turnos, chamadas, tempo ou US$ (meta: zero fora de descontrole).
- **Depende:** ECON-22. **Pronto quando:** no modo demo, um roteiro de 15 turnos termina; "Pedir ajuste" seguido de uma mensagem refaz o plano com essa fala; e há snapshot restaurável. **Padrão:** direto.

##### INC-14 (parte) + INC-15 + INC-55. O chefe não esquece a conversa nem corta o produto
- **Problema:** conversa de 8 falas de 600 caracteres, só em memória, perdida ao recriar a sessão (`session.ts:354-357, 537-553`; `manager.ts:326, 426-438`); avisos entram como fala do usuário (`session.ts:705`); `clip(head + rest, 2400)` corta o resumo do projeto e as decisões primeiro (`manager.ts:1065-1066`); só um cartão aberto aparece (`manager.ts:1072-1093`).
- **Mudança:** ao criar a sessão do chat, restaurar da tabela de mensagens só as falas do usuário e as respostas do chefe (sem mensagens de bancada, avisos e cartões), em número fixo. Falas do usuário inteiras até 2.000 caracteres. `contextText` com limite por seção: resumo do projeto e decisões nunca são cortados, e o que sai sai inteiro. `aprovacaoParaOChefe` lista todos os cartões abertos com o id da bancada. A reorganização para cache (system fixo) é CHEF-14, atrás do eval CHEF-03.
- **Origem:** claude-mem `src/services/context/ContextBudget.ts:44-73` (teto único com ordem de descarte, item inteiro); o orçamento por seção é desenho do Armes.
- **Impacto/Esforço/Custo:** alto · M · cerca de 1 a 2 mil tokens a mais por mensagem do chefe (US$ 0,002 a 0,004, inferência) até CHEF-14.
- **Medir:** vezes em que o usuário repete algo já dito (ECON-03).
- **Depende:** ECON-17a. **Pronto quando:** trocar o modelo nas Configurações não apaga a conversa, e com 8 decisões longas e duas aprovações abertas o resumo do projeto aparece inteiro. **Padrão:** direto.

##### INC-17 + INC-19 (ECON-01 na forma mínima). Medição deixa de contar "terminou" como sucesso
- **Problema:** `sucesso: run.status === "done"` (`manager.ts:1424`); `verificar-antes-de-parar` é contado como usado sem estar ligado (`src/ajustes/index.ts:246`); `trackAgent` descarta tokens (`manager.ts:1404`).
- **Mudança:** `sucesso = done && veredito ≠ fail && tarefa não reprovada`; atribuição pelas `usadas` efetivas da sessão e pelo perfil efetivo do nó (`manager.ts:2604, 2631`); gravar tokens de entrada, saída, leitura e escrita de cache. O esquema completo é ECON-01.
- **Origem:** ECC `skills/prompt-caching-strategy` (denominadores explícitos); claude-mem `plugin/skills/agent-cost-report` (medido × estimado).
- **Impacto/Esforço/Custo:** alto · P · zero.
- **Medir:** 5 execuções reais contra o painel do provedor.
- **Depende:** INC-04, INC-06. **Pronto quando:** a métrica não conta `fail` nem tarefa reprovada como sucesso e os tokens somam igual aos do laço. **Padrão:** direto.

##### INC-36 (parte; prepara CONT-03). Aprovações e permissões saem da lista de decisões
- **Problema:** toda resposta a cartão vira decisão: "Aprovar e seguir" (`manager.ts:1853-1854`), o plano do TAREFA e até "Permitir" um comando (`manager.ts:2187-2196`). O chefe vê só as 8 últimas (`manager.ts:1058`).
- **Mudança:** respostas de cartão de fase, aprovação e permissão vão para `aprovacoes`; `decisions` recebe só respostas a `perguntar` e decisões ditas pelo usuário. As aprovações continuam visíveis na tela da bancada. O registro com tema e status é CONT-03.
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** itens em `decisions` que não são decisão (meta: zero). **Depende:** —. **Pronto quando:** aprovar 10 fases e permitir 5 comandos não tira nenhuma decisão de produto do contexto do chefe. **Padrão:** direto.

#### 0B. Contradições de texto e promessas falsas

##### INC-31. A descrição de `write_file` deixa de proibir testes no app
- **Problema:** "Não grave nos arquivos de teste visíveis" (`profile.ts:42`), herdado do bench, vale para bancadas e chat, no canal que mediu +13 pontos; os implementadores precisam escrever testes.
- **Mudança:** técnica `tool-perfil` do app que troca só a descrição de `write_file` ("não apague nem afrouxe teste existente para fazê-lo passar; teste novo vai em `test/`"), pelo mecanismo `descricoes` que já existe (`bancada-config.ts:108-119`, `session.ts:1082-1083`), sem tocar `profile.ts`. O nó que grava do TAREFA passa a receber `descricoes` (não conferi se o carregador de workflow aceita o campo no YAML).
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** testes criados por tarefa de implementação, antes e depois. **Depende:** decisão D32 (o app passa a divergir do perfil medido). **Pronto quando:** bancada e TAREFA enviam a descrição nova, o bench envia a antiga e `test/profile.test.ts` continua passando. **Padrão:** direto no app.

##### INC-29 + INC-30 + INC-32 + INC-52. Prompts sem regras opostas, pergunta com forma única
- **Problema:** listas de pastas nos prompts contradizem o `gravarEm` (`api/bancada.yaml:29-31`, `banco-de-dados/bancada.yaml:25, 28`, `front-end/bancada.yaml:148, 156`); o implementador do front recebe "só a tarefa da vez" e "toda tela com tudo e testes" (`front-end/bancada.yaml:152-155`); bancadas de documento recebem "rode os testes" (`manager.ts:2604`, `loop.ts:289`); opções da pergunta: 2 a 4 na prosa, 1 a 6 na ferramenta, recomendação opcional (`fases.ts:23, 294, 342-346, 366`).
- **Mudança:** tirar as listas de pastas dos YAMLs (fica a frase gerada do `gravarEm`, `manager.ts:2659`, `fases.ts:310`); exigências por fase vão para o `objetivo` da fase; o tipo de entrega é derivado do papel e do `gravarEm` do agente principal, e desliga o empurrão de testes nas bancadas de documento (o campo explícito vem com DESC-21); `validarPergunta` exige **2 a 4 opções com `recomendada`**, e a prosa deixa de citar número. É a primeira metade da decisão 3, por porta e não por texto.
- **Origem:** superpowers `skills/writing-skills` (doutrina forma × falha).
- **Impacto/Esforço/Custo:** médio · P · menos tokens fixos. **Medir:** teste de referências (ECON-15). **Depende:** —. **Pronto quando:** pergunta com 1 ou 5 opções, ou sem recomendada, é recusada com o conserto na mensagem, e nenhum prompt cita pasta fora do `gravarEm`. **Padrão:** direto.

##### INC-08 (parte) + INC-54 + INC-02 (etapa 1). O app para de prometer o que não roda
- **Problema:** o índice de skills manda "peça o conteúdo pelo nome" sem ferramenta (`src/workbench/bancada.ts:369`); cartões atribuídos com a stack errada (`front-end/bancada.yaml:147`, `firmware/bancada.yaml:24, 33`); verificador e revisor declarados nunca rodam (`manager.ts:2601-2637`; comentário falso em `bancada.ts:35`). Cartões do ECC com exemplo "CORRETO" que viola o próprio "Evite": o 02 busca por id e decide com `if` (`bancadas/ecc/skills/02-authz-object-level-bola.md:24` × `:36-42`), o 07 chama de "expand" um bloco que faz backfill e `SET NOT NULL` (`07-safe-db-migrations.md:25` × `:33-36`), o 08 proíbe promessa sem `await` que é `void` intencional (`08-code-review-anti-slop.md:13, 18`). O 09 não está ligado a nenhuma bancada.
- **Mudança:** texto do índice sem promessa de leitura; revisar a atribuição dos cartões; corrigir o conteúdo dos cartões 02, 07 e 08; o 05 passa a exigir ver o teste falhar; ligar o 09 a quem decide arquitetura ou tirá-lo do manifesto. Agentes que não executam ficam com o rótulo "não executado" na tela até VERI-05. A entrega do corpo das skills é ECON-07 (Onda 2, [MEDIR]), que sem isto mediria conteúdo errado.
- **Impacto/Esforço/Custo:** médio · M · zero. **Medir:** teste de referências (ECON-15). **Depende:** —. **Pronto quando:** nenhum texto promete ferramenta inexistente, os blocos "CORRETO" de TypeScript compilam num teste e nenhum contradiz o "Evite" do mesmo cartão. **Padrão:** direto.

##### INC-24. Verificador de design com critérios da fase
- **Problema:** a fase `layout` pede caixas neutras (`front-end/bancada.yaml:70`), mas o verificador cobra "caráter" (`:167-171`); ele só recebe guias que casam `/verifica/` (`manager.ts:1774`), ficando sem `implementacao.md` e `animacao.md`.
- **Mudança:** campo `criterios` por fase em `FaseDef`, lido pelo carregador (`src/workbench/bancada.ts:281-309`, onde campo fora da lista some em silêncio); no `layout`: estrutura, fluxo, estados e fidelidade, sem caráter nem tipografia. `pedidoDaFase` passa todos os guias da fase ao verificador. O piso de nota 4 (`0f8e895`) continua nas fases visuais.
- **Origem:** claude-mem `plugin/skills/design-is` (critério explícito por avaliação).
- **Impacto/Esforço/Custo:** médio · P · reduz rodadas inúteis. **Medir:** rodadas por fase de layout, antes e depois. **Depende:** —. **Pronto quando:** o pedido do verificador do layout traz os critérios da fase e não cita caráter. **Padrão:** direto.

##### INC-53 (funde CHEF-20 em parte). Chat global consulta só estado
- **Problema:** `consultarChefe` envia o `contextText` com `BANCADA_HELP` e um bloco `bancada` pode voltar cru (`global.ts:240-251`); identidade dupla no system (`global.ts:390-395`).
- **Mudança:** `contextoDoChefe` em modo `consulta` (estado sem textos de orquestração); identidade única.
- **Impacto/Esforço/Custo:** baixo · P · cerca de 6 mil caracteres a menos por consulta. **Medir:** tokens por consulta. **Depende:** —. **Pronto quando:** a consulta não contém `BANCADA_HELP` e nunca devolve bloco `bancada`. **Padrão:** direto.

##### INC-48 + INC-51 (forma mínima). Uma regra só para "arquitetura" e para "responsivo"
- **Problema:** o menu manda desenhar a arquitetura (`manager.ts:561`), o system manda a bancada "planejar ou projetar" (`chefe.ts:20`), o contexto diz que arquitetura é bloco de diagrama (`manager.ts:1066`) e o `BANCADA_HELP` manda abrir a descoberta do front (`orquestracao.ts:111`). O guia de implementação e a fase `detalhes` pedem responsivo (`bancadas/front-end/guias/implementacao.md:33`), mas `plataformaDoProjeto("web")` proíbe versão de celular sem pedido (`fases.ts:254-255`).
- **Mudança:** arquitetura = bloco de diagrama, e o diagrama aprovado entra no pedido da bancada (`benchTask`); "planejar/construir o app" = descoberta (a bancada `produto` quando existir). Responsivo: a mesma regra nos três textos e nos tamanhos de `capturar_tela`, conforme D16; até a resposta, vale a regra de `fases.ts` e o guia passa a dizer "se o plano pedir".
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** família "arquitetura" no CHEF-03. **Depende:** D16. **Pronto quando:** os textos citados dizem a mesma coisa, conferido por teste de referências. **Padrão:** direto.

##### ECON-05a. Bancadas param de narrar duas vezes
- **Problema:** cada passo de bancada gera "Entendi como uma tarefa" e um resumo LLM no fim (`session.ts:810, 865`; INC-28), embora os cartões já sejam montados pelo manager.
- **Mudança:** sessões de bancada não emitem a frase nem chamam `summarize`; o chat do projeto (TAREFA) continua. O resumo do que andou é ECON-05b (Onda 1), sobre o handoff.
- **Impacto/Esforço/Custo:** médio · P · reduz uma chamada por passo. **Medir:** chamadas por passo de bancada, antes e depois. **Depende:** —. **Pronto quando:** um passo de bancada no driver roteirizado não faz chamada fora do agente. **Padrão:** direto.

#### 0C. Higiene, segurança do importador, licenças e documentação

##### INC-58, INC-59, INC-61, INC-50, INC-41 (configuração). Pequenas correções de fiação
- **Mudança:** `ensureGitignore` acrescenta `.scratch/` (`manager.ts:2585-2596`) e os `.scratch/saida-N.txt` são apagados no fim da execução; a release usa `npm run typecheck` (`.github/workflows/release.yml:47`); `ferramentasDaBancada(..., { propor: a.principal })` (`manager.ts:1004`); o campo `workflow` da bancada é ignorado com aviso e sai de `CAMPOS_BANCADA` (`biblioteca.ts`), em vez de recusado, para não derrubar cópias do usuário que o tenham; remover o bloco `routing:` e o comentário light-first (`armes.config.yaml:31, 106-109`) depois de conferir quem o lê em `src/commander/`, que passa a ser anotado como biblioteca do bench.
- **Impacto/Esforço/Custo:** baixo · P · zero. **Depende:** —. **Pronto quando:** cada ponto tem teste ou checagem na CI, e uma bancada do usuário com `workflow:` carrega com aviso. **Padrão:** direto.

##### SEG-01 (absorve INC-60). Importador e varredura de conteúdo importado
- **Problema:** é a peça que sustenta a execução zero, e tem furos: `--sync-manifest` regrava o cartão em silêncio quando o texto difere (`scripts/import-ecc.mjs:222-225`); `--import` contra o layout atual do ECC pode sobrescrever cartões curados (relatório `ecc-arquitetura-catalogo.md` §3.5.4; não refiz a simulação); limites de 95 e 110 linhas conforme o comando (`import-ecc.mjs:222, 323`; `ecc-sanitizer.ts:236`); o sanitizador **corta** em vez de recusar, e o que se perde é o "Evite" (`ecc-sanitizer.ts:257-258`; `registry.ts:83-84`); a lista de bloqueio do ECC está duplicada (INC-60) e vale para técnica do usuário (`registry.ts:70`).
- **Mudança:** `--sync-manifest` só compara e falha (gravar exige `--write`); `--import` recusa destino que já tem cartões; um só limite de linhas; excesso e linha proibida são recusados com erro; a lista de bloqueio mora num lugar e só vale para a importação do ECC. Varredura nova, em código, antes de aceitar qualquer conteúdo externo: URL chamável fora da lista, formas de baixar e executar, segredo, caminho absoluto de pasta de usuário, link simbólico; exceção só com motivo escrito.
- **Origem:** ECC `scripts/build-pi-core.js:14-30, 255-330` (varredura que falha o build), só o método.
- **Impacto/Esforço/Custo:** médio · M · zero. **Medir:** itens recusados por motivo. **Depende:** —. **Pronto quando:** há um teste por furo (cartão grande, URL executável, arquivo `architect.md` do usuário aceito, sync sem `--write` não grava). **Padrão:** direto.

##### LIC-01. Proveniência, avisos e licença
- **Problema:** não há `LICENSE`, `NOTICE` nem arquivo de avisos de terceiros na raiz, e o `package.json` não tem `license`; `bancadas/ecc/LICENSE` não reproduz o aviso de copyright do ECC. Vários itens daqui adaptam texto ou código de terceiros.
- **Mudança:** `THIRD_PARTY_NOTICES.md` na raiz e no instalador, com commit e aviso de cada fonte: superpowers (MIT, Jesse Vincent, `522986d`), ECC (MIT, Affaan Mustafa, `bf100d5`), claude-mem (Apache-2.0 com `NOTICE`, Alex Newman, `780b749`), graphify (Apache-2.0 com `LICENSE-MIT` e `NOTICE`, Safi Shamsi e contribuidores, `27692dd`). `andrej-karpathy-skills` (`2c60614`) não tem arquivo de licença: só a ideia, nenhum texto. Arquivo adaptado ganha cabeçalho "Adaptado de <repositório>, <caminho>, <commit>"; corrigir `bancadas/ecc/LICENSE`. CONT-02, CONT-17 e ECON-14 declaram, quando forem feitos, se são porte (leva o aviso) ou implementação própria a partir da ideia (recomendada).
- **Impacto/Esforço/Custo:** médio · P · zero. **Depende:** D33 (licença do próprio Armes). **Pronto quando:** um teste na CI falha se um cabeçalho "Adaptado de" não tiver entrada no arquivo de avisos, e o instalador leva o arquivo. **Padrão:** direto.

##### ECON-10 (parte do app). Teto de saída para `read_file` e ferramentas próprias
- **Problema:** `read_file` devolve o arquivo inteiro ao modelo e as ferramentas próprias não têm corte (INC-39); `loop.ts:337` só corta `bash`.
- **Mudança:** no envoltório do app (não em `loop.ts`), corte com a saída completa gravada em `.scratch/` e aviso que diz um fato: quantas linhas foram omitidas e onde estão. `offset/limit` no esquema de `read_file` muda a ferramenta medida e vai para EXEC-18.
- **Origem:** graphify `graphify/cli.py:28-32` (resultado de ferramenta diz fato, não ordem).
- **Impacto/Esforço/Custo:** médio · P · reduz. **Medir:** tokens de entrada por execução que lê arquivo acima de 30 mil caracteres. **Depende:** INC-58. **Pronto quando:** ler um arquivo de 200 mil caracteres não põe mais de 30 mil no contexto, e o resto está em `.scratch/`. **Padrão:** direto.

##### INC-44, INC-45, INC-46, INC-62, INC-63, INC-64 (documentação, só o que engana agentes hoje)
- **Mudança agora:** a regra de git conforme D1, na memória e nos handoffs; carimbo "superado por" nos docs que recomendam o que foi medido como negativo (`ARQUITETURA-REVISAO.md`, `ESTUDOS-ANALISE.md`, `CLAUDE-CODE-POR-DENTRO.md`); corrigir `README.md:45` (diz que o app não usa a v17; usa, `session.ts:1015`), os parágrafos velhos de `docs/BANCADAS.md:41, 54, 56` e os comentários de `manager.ts:172` e `src/core/graph/types.ts:65`. `docs/NEGATIVOS.md` vem com ECON-12.
- **Fica para depois da Onda 2:** reescrever o README em torno do produto, `docs/PARIDADE.md`, índice gerado, tabela de bancadas. Antes disso é retrabalho certo, porque o fluxo inteiro muda.
- **Impacto/Esforço/Custo:** médio · P · zero. **Depende:** D1. **Pronto quando:** nenhum doc sem carimbo recomenda técnica medida como negativa, e as seis linhas citadas estão corretas. **Padrão:** direto.

##### UI-01. Interface da Onda 0
- **Problema:** a tela desenha o cartão pelo `kind` e só conhece os atuais; os itens acima criam estados que ainda não têm desenho.
- **Mudança:** estudo em `design/catalogo/` e depois o app (`global-chat.js`, `chat-view.js`, `global-panel.js` e a cópia em `desktop/renderer/components/app/`, conforme `CONTRATO.md`), na ordem que o dono já usa: cartão de parada, de conferência reprovada, checkpoint com aprovadas e reprovadas, parecer inconclusivo, cartão genérico; "Pedir ajuste" do TAREFA levando o foco para o chat.
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** cartões respondidos sem mensagem de dúvida do usuário. **Depende:** CHEF-21. **Pronto quando:** cada cartão novo tem estudo no catálogo e teste de render com `kind` desconhecido e opções vazias, e a demo roteirizada mostra as seis coisas prometidas na tabela das ondas. **Padrão:** direto.

### Onda 1: fundações e as formas mínimas das decisões 2 e 3

Ordem interna: 1A começa com o fim da Onda 0 (ECON-20 só depois de INC-04, INC-06, INC-17 e ECON-22); VERI-13a é a última da 1A, porque reexecuta o verificador sobre o pacote de VERI-04 (1B). Na 1B, primeiro o motor: EXEC-02 → DESC-21 → DESC-02a → EXEC-03 → VERI-03; depois as peças que penduram nele. Na 1C, CONT-03 vem antes de tudo. A 1D fecha com o que o usuário vê: Produto mínimo, cartão do nível, painel e caminho direto. Três frentes podem correr em paralelo: medição (1A), motor (1B e 1C) e interface (UI-02).

**Caminho mínimo da onda** (76 dos 133 dias), se for preciso entregar as decisões 2 e 3 antes do resto: ECON-01, ECON-20, EXEC-02, DESC-21, DESC-02a, EXEC-03, VERI-03, EXEC-06, VERI-04, VERI-13a, CONT-21, ECON-23, CONT-03, DESC-04, DESC-03, CONT-02, CONT-04, CONT-05, DESC-01a, ECON-06, VERI-07a, CHEF-16a, CHEF-23 e UI-02. As dependências fecham entre si, com uma ressalva: a descrição nova de `perguntar` entra sem o micro-teste de ECON-13 e fica marcada como não medida. O resto da onda pode vir depois sem refazer nada.

#### 1A. Régua de medição

##### ECON-01 (funde VERI-20 e parte de DESC-19). Esquema v2 de métricas por execução
- **Problema:** `src/tecnicas/metricas.ts:12-25, 65-71` guarda custo, sucesso, turnos e status; não há tokens, cache, veredito, rodadas, ajustes, nível nem carga do usuário (INC-17, INC-19). O custo do provedor fica até cerca de 50% acima do da tabela (`README.md:116`); o app grava um e o bench publicou o outro, então hoje app e bench não são comparáveis.
- **Mudança:** `Medicao` ganha, em quatro grupos: **tokens** (`tokensInput`, `tokensOutput`, `cacheLeitura`, `cacheEscrita`, `cacheEscritaPrimeiroTurno`, `imagens`, medido × estimado); **custo** (`custoProvedor`, `custoTabela` sempre calculado, `fonteCusto`, custo da verificação separado do autor); **resultado** (`veredito`, `stopKind`, `rodadasVerificador`, `semAlteracoes`, `ajustesPedidos`, `classeFalha`, `nivelVerificacao`, `gatilho`: tarefa, resposta, ajuste, retomada, verificação, chefe); **usuário** (cartões abertos e respondidos por tipo, espera pela resposta, mensagens do usuário, tempo até o primeiro artefato apresentado). Tabela filha `metricas_agentes`. `resumo()` (`metricas.ts:45`) ganha `custoPorSucesso`, `taxaCacheTokens` e `amostras`; sem amostra mostra "não medido". Colunas por `ALTER TABLE` tolerante (`store.ts:195`).
- **Origem:** ECC `skills/prompt-caching-strategy/SKILL.md:178-180`, `skills/skill-stocktake/SKILL.md:121`; claude-mem `plugin/skills/agent-cost-report/SKILL.md:34-44`.
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** 5 execuções reais conferidas com o painel do provedor. **Depende:** INC-04, INC-17, INC-21. **Pronto quando:** toda execução de bancada, TAREFA e chefe grava os quatro grupos, e as duas fontes de custo aparecem lado a lado. **Padrão:** direto.

##### ECON-03 (funde DESC-19). KPI "menos correções", por projeto, lido com a carga do usuário
- **Problema:** o objetivo do dono não tem métrica; os sinais existem no SQLite e não viram número. Um KPI "por entrega aprovada" cairia só por fatiar o trabalho em mais cartões, que é o que este plano faz.
- **Mudança:** `src/tecnicas/retrabalho.ts`, determinístico. **KPI principal, por projeto e por critério de aceite entregue:** "Pedir ajuste" + mensagens de correção da entrega anterior + fases aprovadas reabertas. Vai sempre ao lado de **interações bloqueantes por projeto**, **tempo até o primeiro artefato** e **custo por pergunta respondida**. Secundários: rodadas do verificador, `check` falho ao encerrar, arquivo de entrega aprovada regravado, recusas de `perguntar` por motivo, % de respostas iguais à recomendada (perto de 100% diz que a pergunta devia ser suposição), % de suposições de custo baixo, suposições revertidas, perguntas na implementação. Correção de erro e mudança de ideia são contadas em separado.
- **Origem:** superpowers (métricas de brainstorming); `HANDOFF.md` §4.4 do Armes (intervenção do usuário como métrica central).
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** precisão e revocação da heurística de correção em 50 mensagens rotuladas pelo dono (D4; meta ≥ 0,8 nas duas antes de usar em promoção). **Depende:** ECON-01, INC-06, INC-36, D2. **Pronto quando:** o relatório por projeto mostra o KPI e as três medidas de carga na mesma tela, e precisão e revocação foram calculadas. **Padrão:** direto (instrumento).

##### ECON-17b. Invariantes do fluxo e fuzz de sequências na CI (US$ 0)
- **Problema:** ECON-17a cobre os defeitos conhecidos; nada procura os desconhecidos.
- **Mudança:** fuzz com snapshot falso e semente fixa sobre `send`, `decide`, parar, reiniciar e restaurar, conferindo depois de cada passo: todo cartão aberto tem bancada `waiting`; nenhuma tarefa feita sem parecer aprovado ou marca; o pedido em `iniciarPedidos` é igual ao de `extrairBancadas`; custo não duplica no reinício; nenhuma execução com `check` reprovado conta como sucesso; nenhuma bancada `idle` por parada sem cartão. Respostas reais do chefe (locais, com consentimento) viram fixtures do parser.
- **Origem:** `armes-historia-testes.md` §7 nível 0; superpowers (gates estáticos na CI).
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** violações achadas por mil sequências. **Depende:** Onda 0A. **Pronto quando:** mil sequências rodam na CI do Windows sem git real e sem violação, e uma violação plantada é pega. **Padrão:** direto.

##### ECON-12. Ledger de promoção com pré-registro e efeito mínimo
- **Problema:** o ciclo de `docs/TECNICAS.md:71-76` não exige hipótese nem regra escrita antes; recomendações superadas voltaram (INC-64). Com n=3 ou 5, só diferença muito grande aparece.
- **Mudança:** `tecnicas/<id>/ledger.yaml` (só acréscimo): hipótese, controle, desenho (pareado ou não), efeito mínimo detectável com a variância suposta e o n calculado, fonte de custo, orçamento em US$, regra de parada sequencial e regra de decisão, tudo antes de rodar; resultado em faixa com n, falhas e timeouts no denominador; decisão e assinatura humana. `PATCH /api/tecnicas/:id` que muda versão padrão ou `ativa` de técnica embutida recusa "promover" sem esses campos. `docs/NEGATIVOS.md` gerado dos ledgers (poda, showBudget, v18, v19, classificar antes, juiz textual).
- **Origem:** ECC `skills/benchmark-optimization-loop`, `skills/eval-harness`; superpowers (pré-registro, negativos registrados).
- **Impacto/Esforço/Custo:** alto · P · zero. **Medir:** promoções com ledger completo (meta: todas). **Depende:** ECON-01, D6. **Pronto quando:** o `PATCH` recusa ledger incompleto em teste, e a CI falha se uma técnica embutida com versão > 1 não tiver entrada "promover". **Padrão:** direto.

##### ECON-15. Higiene contínua: fiação, referências, bytes do prefixo e disparos
- **Problema:** cinco peças prontas e nunca chamadas (INC-08, INC-18, INC-40, INC-41, INC-50) e uma técnica contada sem agir (INC-19) mostram que nada pega "pronto mas desligado". No fluxo novo cada tarefa, resposta e rodada é uma execução nova: o que decide o custo é o prefixo ser idêntico entre elas.
- **Mudança:** `test/fiacao.test.ts` (exports de `src/**` sem importador fora de `test/`, com lista de permitidos e motivo; começa grande por causa de `src/commander/`); teste de referências (skill e guia citados existem, prompt não contradiz `gravarEm`); **bytes idênticos** de `system` e `tools` entre duas tarefas seguidas do mesmo agente e entre os três níveis; teto de tokens do bloco de ferramentas por agente; contador de disparos por técnica.
- **Origem:** ECC `skills/skill-stocktake`, `skills/config-health`; superpowers `tests/skill-size`.
- **Impacto/Esforço/Custo:** médio · M · zero. **Medir:** taxa de cache entre tarefas seguidas (ECON-01). **Depende:** —. **Pronto quando:** os testes rodam na CI e um campo volátil plantado no system derruba o de bytes. **Padrão:** direto.

##### ECON-13. Micro-testes de redação com controle (triagem)
- **Problema:** prompts e descrições mudam sem medição desde 08/12; o bench completo é caro para testar uma frase.
- **Mudança:** `bench/micro/`: variante de texto, cenário real (pedido montado por `pedidoDoPasso` ou `contextText`), braço controle obrigatório, placar por código, amostras gravadas para leitura. Serve para **descartar** (n=5); promover exige confirmação pareada com n ≥ 20 ou conformidade no rastro (ECON-14). Primeiro par registrado: resultado de ferramenta escrito como fato × como ordem. Doutrina em `docs/TECNICAS.md`: omissão → campo obrigatório; forma errada → receita positiva; empate fica com o texto mais curto.
- **Origem:** superpowers `skills/writing-skills/SKILL.md`, `references/testing-skills-with-subagents.md`; graphify `graphify/cli.py:28-32`.
- **Impacto/Esforço/Custo:** médio · M · poucos dólares por pergunta de redação (inferência). **Medir:** variantes descartadas por US$. **Depende:** ECON-12. **Pronto quando:** a descrição nova de `perguntar` (DESC-03) tem resultado registrado no ledger. **Padrão:** direto (instrumento).

##### CHEF-03 (funde a parte "chefe" de ECON-18). Eval do roteamento do chefe com modelo real
- **Problema:** a orquestração só é testada contra um chefe de regex (`demo.ts:60-84`); três bugs de repasse saíram de uso real.
- **Mudança:** `bench/chefe/` com cerca de 40 casos YAML montados das fixtures de ECON-17b: contexto, conversa, mensagem e ação esperada. Famílias: dúvida sobre a entrega, ajuste, aprovação implícita, resposta por posição ("a recomendada"), dois cartões abertos, aviso com pendência, aviso "sem alterações", pedido coberto, TAREFA, "Do chat global:", pedido que contradiz decisão ativa, **triagem** (direto, curto, bancada). Grader determinístico, 5 repetições. Decide pelo braço **medium**, que é o do app (`session.ts:427`); light só como referência.
- **Origem:** superpowers (micro-teste, variância como métrica); ECC GateGuard (pré-registro).
- **Impacto/Esforço/Custo:** alto · M · US$ 2 a 3 por rodada no medium (inferência). **Medir:** acurácia por família; falsos "aprovar" (o erro mais caro). **Depende:** INC-01. **Pronto quando:** a linha de base por família está no ledger. **Padrão:** instrumento; decide CHEF-02, CHEF-14 e CHEF-15.

##### ECON-02. Livro de custo por componente, com guarda de regressão
- **Problema:** não se sabe se o caro é o designer heavy, o verificador heavy, o resumo por passo ou o chefe. Item "direto" também pode encarecer sem ninguém ver.
- **Mudança:** `src/tecnicas/custos.ts` agrega `metricas_agentes` e eventos por projeto, bancada, fase, papel, rodada e gatilho: participação por papel, custo por entrega, rodadas, retomadas, maiores resultados de ferramenta, execuções que gastaram e não entregaram. `GET /api/projects/:id/custos`; o chefe responde "por que custou isso?" citando só esse relatório; os cartões usam a faixa medida daqui. **Guarda:** `npm run custo:comparar` roda o mesmo roteiro antes e depois de cada item "direto" que mexe em prompt, ferramenta ou laço; subiu mais que o limite (proposto: 10%) sem ganho registrado, reverte.
- **Origem:** superpowers `docs/superpowers/specs/2026-06-10-strict-cost-sdd-design.md`; ECC `ecc-tools-cost-audit`.
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** % do custo do projeto atribuído a um papel (meta: 100%). **Depende:** ECON-01. **Pronto quando:** a linha de base produz a tabela de participação e uma regressão plantada de 20% é acusada. **Padrão:** direto.

##### ECON-20. Linha de base do app atual
- **Problema:** nenhuma medição do app desde 08/12 (INC-43); os números do README são do bench com Haiku e o app usa outro light (INC-16).
- **Mudança:** bateria congelada em `bench/app/`: 1 TAREFA, 1 Front-end completa e 1 API, com os modelos do app, versão de modelo e fonte de custo congeladas. Cartões respondidos por **roteiro fixo** ("sempre a recomendada", ajustes pré-escritos), sem LLM. Trava de custo elevada e toda parada por `usd` registrada à parte. Primeiro **n=1** para calibrar, depois as outras 2 repetições, se o orçamento couber. Grava por ECON-01 e produz ECON-02 e ECON-03, inclusive interações e tempo até o primeiro artefato. Guarda os pacotes de verificação para VERI-13a.
- **Origem:** `README.md:140` ("portar a v17 e medir de novo"); superpowers (linha de base antes de cada degrau).
- **Impacto/Esforço/Custo:** alto · M · US$ 30 a 60 por repetição, 90 a 180 com três (inferência; precisa de D3). **Medir:** variância entre repetições. **Depende:** ECON-01, ECON-22, INC-04, INC-06, INC-17, D3. **Pronto quando:** custo, interações e KPI do fluxo atual estão gravados e citados no ledger. **Padrão:** instrumento.

##### ECON-19a. Suíte de intenção (nível 2, primeira parte)
- **Problema:** nada mede "tirar as dúvidas certas"; `tasks/ambig` está saturada.
- **Mudança:** `bench/intencao/`: ticket comum, um fato decisivo só na cabeça do usuário simulado (metade regra de produto, metade contrato externo), oráculo determinístico oculto. O simulador responde só o que foi perguntado e diz "tanto faz" a pergunta de processo; personas com e sem conhecimento técnico. Roda o agente que pergunta, no tier real do app, não a bancada inteira. McNemar pareado, braço placebo, oráculo conferido antes (referência acerta, ingênuo erra).
- **Origem:** ECC `docs/gateguard/question-effectiveness.md` (método e resultado nulo); superpowers (usuário simulado).
- **Impacto/Esforço/Custo:** alto · M · US$ 10 a 50 por bateria no tier real (inferência; n=1 antes). **Medir:** fatos decisivos obtidos por clique do usuário. **Depende:** ECON-12, ECON-17a. **Pronto quando:** há linha de base do `perguntar` atual no ledger. **Padrão:** instrumento. Continuação: ECON-19b (1C), ECON-19c (2C).

##### VERI-13a. Banco de medição do verificador: primeiro, o tier
- **Problema:** o verificador de outro provedor cai no modelo heavy mais caro (`manager.ts:1735-1736` ordena heavy primeiro e o catálogo ordena por preço decrescente, `src/ajustes/config.ts:91`); é provavelmente o maior centro de custo (INC-25), e ninguém sabe se o heavy acha mais que o medium.
- **Mudança:** `bench/verificadores/` reexecuta o verificador sobre pacotes gravados em ECON-20 (replay: o autor não roda de novo). Itens: no mínimo 20 limpos, tirados de entregas aprovadas pelo dono, e defeitos plantados por mutação em código (fantasma, regra trocada, controle morto, contraste baixo, slop, teste afrouxado). Braços: verificador atual heavy × medium; mesmo fabricante × outro. n=1 por item, repetição só nos discordantes. Escala de 1 a 5 mantida, porque o piso 4 é regra do dono (`0f8e895`); cada nota cita a pior instância, e empate fica com a menor.
- **Origem:** claude-mem `plugin/skills/design-is`; superpowers (defeito plantado; revisor barato pegou 0 de 10).
- **Impacto/Esforço/Custo:** alto · M · sem custo de autor; US$ 0,10 a 1,00 por item e braço (inferência). **Medir:** revocação, falso rejeite com limite superior do intervalo, custo por verificação. **Depende:** ECON-20, VERI-04, D4. **Pronto quando:** a tabela tier × fabricante está no ledger e o `tierAlvo` de 4.2 cita esse resultado. **Padrão:** instrumento. Continuação: VERI-13b (2B).

#### 1B. Motor, portas determinísticas e evidência

##### EXEC-02 (completa INC-04; funde VERI-01). Portões no gancho de parada
- **Problema:** o gancho `review` só existe com `check` (`session.ts:1105`); as peças do funil não têm chamador; `VerifierResult` não tem veredito nem "bloqueante", e `runVerifiers` para no primeiro que reprova (`src/core/loop/verifier.ts:8-28`), o que impede aviso.
- **Mudança:** `VerifierResult` ganha `bloqueante` e `veredito`; `runVerifiers` continua depois de reprovação não bloqueante; `SessionOptions.gates?: (info) => Verifier[]` (mesma forma de `extraTools`); o `review` existe quando há portões ou `check`, com contador por portão na `Session`. Esgotadas as devoluções, o `TaskResult` leva `verificacao: { veredito, portao, saida }` e `onBenchEnd` decide etapas, aviso e cartão por ele.
- **Origem:** ECC `module-regression`; superpowers `executing-plans/scripts/task-done`.
- **Impacto/Esforço/Custo:** alto · M · zero no caminho feliz. **Medir:** execuções com `fail` que hoje seriam "Concluído" (replay). **Depende:** INC-07(a), INC-04. **Pronto quando:** dois portões, um de aviso e um bloqueante, rodam no mesmo gancho em teste, e `runLive` na v17 não muda. **Padrão:** direto.

##### DESC-21. Evolução do esquema do `bancada.yaml`
- **Problema:** o plano pede cerca de 15 campos novos e nenhum item cuidava do caminho deles: o carregador ignora chave de topo desconhecida e descarta campo de fase fora da lista (`src/workbench/bancada.ts:281-309`); o editor recusa com 400 ou apaga ao abrir (`biblioteca.ts`, `CAMPOS_BANCADA`, `CAMPOS_AGENTE`); bancada presa a versão arquivada continua com o YAML antigo (`bancada-config.ts:641-644`).
- **Mudança:** num commit só, carregador, lista branca do editor, formulário e documentação dos campos. De topo: `tipoEntrega`, `verificacao`, `fasesBase`, `checklist`, `produz`, `consome`, `aprovaPlano` (`usuario | codigo`), `verificacaoRecomendada`. De fase: `criterios`, `exige`, `checar`, `cartao`, `leiaNoPlano`, `nomeDoVerificador`, `registraTarefas`. Todos opcionais, com padrão igual ao comportamento atual, para que versão arquivada e cópia do usuário continuem valendo. Definição embutida tocada sobe de `versao`.
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** bancadas do usuário que deixam de carregar depois da atualização (meta: zero). **Depende:** —. **Pronto quando:** um teste falha se um campo do carregador faltar no editor, e uma bancada arquivada sem campos novos roda igual. **Padrão:** direto.

##### DESC-02a. Motor de fases genérico, com as bancadas finas dentro dele
- **Problema:** o motor tem texto fixo da Front-end (`fases.ts:280, 294, 304, 406`; `manager.ts:1774`), `plataformaDoProjeto` entra no pedido de toda bancada (`fases.ts:253, 272`) e as bancadas finas rodam num caminho separado, o nó único de `benchWorkflow` (`manager.ts:2601-2637`). G0, handoff, revisor e cartões teriam de ser feitos duas vezes.
- **Mudança:** tirar do motor o que é da Front-end (nome do verificador, seções do plano a ler, fases onde se registram tarefas passam a vir dos campos de DESC-21); bancada fina passa a rodar pelo motor com uma fase `implementacao` herdada de `bancadas/_base/fases.yaml`; tipo de passo novo sem modelo (para o G0) ao lado de `autor` e `verificar`; `plataformaDoProjeto` só em bancada com captura. Sem D1 nem D2 ainda: o usuário não vê fase nova (isso é DESC-02b). Adiantado da Onda 2 porque VERI-03, CONT-04, VERI-05 e DESC-01a se apoiam nele.
- **Impacto/Esforço/Custo:** alto · G · neutro. **Medir:** custo e rodadas por bancada, antes e depois, no roteiro de ECON-20. **Depende:** DESC-21, CHEF-21, ECON-17a. **Pronto quando:** `benchWorkflow` de nó único não tem mais chamador, as sete bancadas passam nos testes de fluxo e um projeto antigo com API parada continua. **Padrão:** direto, com a guarda de ECON-02.

##### EXEC-03. Ambiente de comandos: verificação sem pedido a cada vez e dependências aprovadas com o plano
- **Problema:** `npm`/`npx` pedem aprovação a cada vez (`permissions.ts:85`), a recusa contava como sucesso, `npm install` é bloqueado com a rede desligada (`permissions.ts:374, 586`) e nenhum comando de verificação é detectado.
- **Mudança:** `src/projects/verificacao-projeto.ts` com `detectarComandos(dir)` (scripts do `package.json`, `tsconfig.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`; o `test` padrão do `npm init` conta como "sem teste"). Ferramenta `verificar({ quais? })` roda os comandos detectados num `Workspace` próprio (como `runCheck`, `session.ts:1193`), com tempo limite, corte de saída e detecção de `--watch`. **Respeita o `permissionMode` do projeto** (no `autonomous` não pergunta nada). Nos outros modos, comandos de verificação e dependências previstas são aprovados **uma vez**, no mesmo cartão do plano (bancada técnica, sem cartão de plano para o usuário, usa um único cartão de permissão com a lista inteira); só volta a pedir se o script trocar de executor (vitest, jest, tsc, eslint, `node --test`) ou se o pacote estiver fora da lista no modo `default`. `instalar_dependencia({ pacotes, dev, motivo })` roda com `--ignore-scripts` e rede liberada só para aquele processo. A aprovação guarda o hash dos scripts em coluna de `projects`: é atrito contra mudança silenciosa, não barreira de segurança, porque `node <arquivo>` já roda sem pedido.
- **Origem:** ECC `verification-loop`; superpowers TDD ("verde é a suíte do projeto"); execução zero do Armes.
- **Impacto/Esforço/Custo:** alto · M · zero de token. **Medir:** pedidos de permissão por projeto; paradas com teste recusado. **Depende:** INC-07(a), CHEF-21, D7. **Pronto quando:** depois da aprovação única uma tarefa roda `npm test` sem pedido, trocar `vitest` por um script novo volta a pedir, e no modo `autonomous` não há cartão. **Padrão:** direto.

##### VERI-03 (funde INC-03 e parte de EXEC-03). Funil determinístico G0 em toda bancada de código
- **Problema:** nenhuma bancada tem verificação executável (`tecnicas/verificar-antes-de-parar/tecnica.yaml` sem `comando`; `bancada-config.ts:114-121`); o funil só roda no bench (INC-40).
- **Mudança:** bloco opcional `verificacao: { build, tipos, lint, testes, protegidos }` (DESC-21); sem ele, autodetecção de EXEC-03, dita no cartão ("usei `npm test`"). O G0 é o passo sem modelo de DESC-02a, entre autor e verificador: entrega que não compila volta sem pagar o verificador. Protegidos por padrão: `tsconfig*`, configs de lint, formatador e teste, `scripts.test`. O diff de `test/**` não pode reduzir casos, acrescentar `.skip/.only/.todo` nem apagar arquivo sem justificativa. Motor: `runVerifiers` com `cost: free | cheap | expensive`.
- **Origem:** `src/core/loop/funnel.ts` do próprio Armes; ECC `ai-regression-testing`; superpowers (11 de 12 sondas rodavam só o próprio arquivo).
- **Impacto/Esforço/Custo:** alto · M · zero de modelo; segundos a um minuto por tarefa. **Medir:** falhas de G0 por fase; verificações LLM poupadas. **Depende:** EXEC-02, EXEC-03, DESC-02a. **Pronto quando:** toda bancada de código tem G0 declarado ou detectado, sem `git` ou sem comando o resultado é `inconclusivo`, e a Front-end não chama o verificador sobre build quebrado. **Padrão:** direto no app; o efeito no bench vai ao ledger.

##### EXEC-06 (funde partes de CONT-04 e VERI-19). Livro de evidências por execução
- **Problema:** não se guarda quais verificações rodaram, com que resultado e em que ordem em relação às edições; o manager só conta gravações (`manager.ts:1336`).
- **Mudança:** `src/projects/evidencias.ts`, alimentado no `case "tool"` de `onEvent` (`manager.ts:1331`) e, fora do laço, pelo `runCheck` e por `verificar`: linhas `{ seq, tipo: edicao | verificacao, caminho?, comando?, resultado, ultimaLinha, ehTeste }` classificadas por INC-07(a). Resumo por tarefa: estado antes da primeira edição, primeiro vermelho depois de editar teste, último verde depois da última edição, falhas seguidas no mesmo comando. O cartão mostra uma linha, "comando · resultado · última linha", ou "sem prova executável".
- **Origem:** claude-mem `src/services/worker/agents/ResponseProcessor.ts:380, 1137` (evidência das ferramentas acima da declaração do modelo); superpowers `task-done`.
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** % de tarefas com verde depois da última edição × "Pedir ajuste". **Depende:** INC-07(a). **Pronto quando:** o resumo de uma tarefa gravada sai idêntico refeito só dos eventos. **Padrão:** direto.

##### VERI-04 (funde parte de ECON-08 e de EXEC-05). Pacote de revisão a partir dos snapshots
- **Problema:** o verificador recebe o resumo do autor e os últimos 40 arquivos (`fases.ts:278-282`) e relê tudo a cada rodada, com até 30 turnos (`fases.ts:57`); `diffSnapshot` (`git-snapshot.ts:339`) não tem chamador no app.
- **Mudança:** `pacoteDeRevisao(dir, antes, depois?)`: arquivos com status, `--stat`, diff `-U10`, resultado do G0, achados dos detectores e escopo; teto de 40 mil caracteres com corte por arquivo e aviso, excedente em `.scratch/revisao/`. Entra direto no pedido do revisor; `Passo` guarda o snapshot do início da tarefa e de cada rodada. O resumo do autor sai do pedido. Com pacote, o verificador tem teto de 8 turnos e um limite de imagens por execução (a página inteira pode render 6 partes, `src/projects/imagens.ts:155-187`). Sem `git` não há pacote: cai no pedido atual, nunca em "sem diferenças".
- **Origem:** superpowers `skills/subagent-driven-development/scripts/review-package`; medida de 33 para 6 turnos em `docs/superpowers/specs/2026-06-09-sdd-task-scoped-review-dispatch-design.md:87`.
- **Impacto/Esforço/Custo:** alto · M · reduz. **Medir:** turnos e tokens do verificador por passo, texto e imagem separados. **Depende:** INC-58, EXEC-02. **Pronto quando:** o verificador de design recebe pacote e termina em até 8 turnos no roteiro de ECON-20, sem queda de achados na amostra lida à mão. **Padrão:** direto, com a guarda de ECON-02.

##### EXEC-10 (funde protegidos de VERI-03; corrige INC-40 em parte). Integridade de testes e configs no app
- **Problema:** `snapshotHashes`, `violations` e `detectCheating` só rodam no bench e na forma dele, uma solução e um arquivo de teste (`src/core/loop/protect.ts:10-15`, `cheat.ts:32`).
- **Mudança:** portão `integridade` (free) sobre as **linhas adicionadas e removidas do pacote**: teste apagado, asserções removidas a mais que adicionadas, `.skip/.only/.todo` novos, config de verificação alterada. Duros conforme 4.1; os demais conforme o nível. A exceção é o "Aceitar assim" do cartão, até DESC-11 trazer o tipo `alteracao` que lista o teste.
- **Origem:** ECC `skills/loop-design-check/SKILL.md:105-121`; `protect.ts` e `cheat.ts` do Armes.
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** violações por tarefa; falsos alarmes lidos à mão. **Depende:** EXEC-02, VERI-04. **Pronto quando:** apagar um teste, trocar `expect(x).toBe(1)` por `toBeTruthy` e afrouxar o `tsconfig` são pegos em teste, e um teste novo passa. **Padrão:** direto para os duros; heurísticos só avisam até a taxa de falso alarme ser lida.

##### EXEC-13. Freio de três correções falhas
- **Problema:** o laço só para por 3 saídas finais idênticas (`loop.ts:360-363`); não pega "editar → o mesmo teste falha com erro diferente"; `ErrorRecurrenceDetector` e `RepetitionDetector` existem sem uso.
- **Mudança:** `CorrecaoFalhaDetector` em `src/core/loop/detectors.ts` (ciclos "edição de produção → verificação falhou" por comando normalizado). Na 3ª falha seguida, um **fato** anexado à saída daquela ferramenta: "3ª falha seguida de `<comando>` depois de editar A e B; o mesmo erro nas três: `<linha>`". Na 5ª, para com `stopKind: repeat` e cartão "Pedir ajuste" / "Subir o nível do modelo", com as tentativas e o custo medido da segunda opção.
- **Origem:** superpowers `skills/systematic-debugging/SKILL.md:194-198`; ECC `agents/loop-operator.md`; graphify `graphify/cli.py:28-32`.
- **Impacto/Esforço/Custo:** médio · P · poupa turnos de remendo. **Medir:** turnos depois da 3ª falha, com e sem o freio, em forma de fato e de ordem (replay e bug de desenho plantado). **Depende:** INC-07(a), EXEC-06. **Pronto quando:** existe como técnica `ativa: false` com ledger, e o texto só aparece no resultado da ferramenta. **Padrão:** **[MEDIR]**.

##### VERI-10. Detectores baratos de slop de código
- **Problema:** a lista de slop de código só existe em prosa no cartão 08, entregue a ninguém (INC-02, INC-08).
- **Mudança:** `src/core/loop/slop.ts`, só sobre linhas adicionadas: duros (4.1) e avisos (`TODO`/`FIXME`/"not implemented" novos, `console.log` em `src/`, bloco comentado de 3 ou mais linhas, handler vazio em `onClick`/`onSubmit`/`onChange`, `href="#"`, rota que devolve literal fixo sem acesso a dados, promessa sem `await` e sem `void`). Variante separada, desligada: as regras do cartão 08 nas descrições de `write_file`/`edit_file`, em forma positiva (o que fazer), porque as duas fontes desaconselham proibição.
- **Origem:** ECC `skills/autonomous-loops/SKILL.md:324-380` (só `console.log` e código comentado); cartão 08 do Armes (o resto).
- **Impacto/Esforço/Custo:** médio-alto · P · zero. **Medir:** detecções por tarefa e por modelo; falso alarme lido à mão. **Depende:** VERI-04. **Pronto quando:** cada detector tem um caso que dispara e um parecido que não dispara. **Padrão:** detectores direto; variante de descrição **[MEDIR]**.

##### VERI-09a (funde EXEC-09 e a parte sem mapa de VERI-18). Escopo do diff, a parte que já tem com o que comparar
- **Problema:** nada confere o que mudou além do pedido. `arquivos` da tarefa é opcional e só informativo (`fases.ts:30, 420`), então a comparação com a lista só vale depois de DESC-11.
- **Mudança:** `escopoDoDiff` em `src/core/loop/escopo.ts`: hunks só de formatação (CRLF e BOM normalizados; desligado com formatador configurado), comentários apagados sem mudança de código, testes apagados, dependência nova fora da lista aprovada. Na Onda 2 (VERI-09b) entram arquivos fora do declarado e símbolos não usados.
- **Origem:** karpathy (só a ideia de mudança cirúrgica); ECC `skills/change-impact/SKILL.md:30, 81`.
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** falsos alarmes no Windows. **Depende:** VERI-04, EXEC-03. **Pronto quando:** o relatório entra no pacote e no detalhe do cartão, e reformatar um arquivo inteiro é acusado uma vez só. **Padrão:** informar direto; devolver ou bloquear conforme o nível depois de ler a taxa de falso alarme.

##### VERI-08. Gatilho determinístico de segurança
- **Problema:** o cartão `04-api-security-owasp` só está em agentes que não rodam; nada sinaliza quando a mudança toca autenticação, SQL, `exec` ou segredos.
- **Mudança:** `tocouSeguranca(pacote)` em duas classes: **estreita** (auth, sessão, token, SQL montado à mão, `exec`/`eval`/subprocesso) e **larga** (`fetch`, `fs.`, query), porque a larga aparece em quase toda tarefa web. Detector de segredo à parte, duro em todos os níveis. O efeito por nível está em 4.2; só a classe estreita pode disparar passada própria. O texto do diff entra no pedido marcado como dado não confiável.
- **Origem:** ECC `workflows/orch-review.workflow.js:58-61, 121, 182-189`.
- **Impacto/Esforço/Custo:** médio-alto · P · zero quando não casa. **Medir:** taxa de disparo por classe e por bancada. **Depende:** VERI-04. **Pronto quando:** uma chave de API plantada bloqueia nos três níveis, e a taxa das duas classes sai no relatório de ECON-02. **Padrão:** direto.

##### VERI-11a. Auditoria de tela medida por código
- **Problema:** contraste, overflow, erro de console e texto de exemplo são checados, quando são, por um LLM olhando captura. Na Econômica não haveria nenhuma checagem visual.
- **Mudança:** depois de carregar a página para captura, injetar um script de medida: contraste de texto, overflow horizontal na viewport-alvo, erros e requisições falhas, tamanho de alvos, cores fora das variáveis CSS, reticências e bordas finas, texto de exemplo; axe-core quando houver. Bloco "Medidas" na saída de `capturar_tela` (`src/projects/imagens.ts:138`), com teto de partes por execução. Achado duro conforme 4.1. A captura só existe com o app de desktop (`ARMES_CAPTURA_URL`, `src/projects/imagens.ts:6-7`): sem ponte, `inconclusivo`. axe-core entra no `package.json` do `desktop/`, não no núcleo.
- **Origem:** ECC `skills/browser-qa/SKILL.md:33, 53-61`, `skills/accessibility/SKILL.md:141`, `skills/make-interfaces-feel-better/SKILL.md`.
- **Impacto/Esforço/Custo:** alto · M · zero de modelo; 300 a 800 tokens por captura. **Medir:** achados por tela; divergência com o contraste medido à mão em 10 telas. **Depende:** EXEC-02, D22. **Pronto quando:** páginas de teste com cada defeito são acusadas, a página correta não é, e sem ponte o resultado é `inconclusivo`. **Padrão:** direto. A entrega das medidas ao verificador é VERI-11b (2B, [MEDIR]).

##### VERI-14a. Rotas do front × contrato da API, como aviso
- **Problema:** o front inventa rotas (INC-10) e a divergência só aparece na integração, quando custa rodadas nas duas bancadas.
- **Mudança:** no fim da bancada, extrator por regex das chamadas `fetch`/`axios` do front × caminhos de `openapi/**`; aviso no cartão e no contexto do chefe. Sem OpenAPI, não roda.
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** rotas divergentes por projeto. **Depende:** VERI-04. **Pronto quando:** uma rota inexistente plantada aparece no aviso e `fetch` para domínio externo não. **Padrão:** direto (aviso). O portão completo é VERI-14b (2C).

##### EXEC-18 (funde o resto de ECON-10; corrige INC-39). Perfil de ambiente candidato
- **Problema:** só `edit_file` tem erro com dica de recuperação (`tools.ts:202`); nada roda depois de uma edição; `tsc` e lint só aparecem se o agente lembrar; `read_file` não tem `offset`/`limit` (`tools.ts:187`).
- **Mudança:** técnica `perfil-ambiente` (não "v18": esse nome já é a variante medida como negativa), lado a lado com a v17: erro com causa provável, retentativa segura e condição de parada; recusa que diz se foi política ou usuário e qual a alternativa; checagem de sintaxe por edição anexada ao resultado de gravar (`JSON.parse`, `node --check`, parser do TypeScript para `.ts/.tsx`); `tsc --noEmit` e lint em lote ao tentar parar (até 10 diagnósticos); `read_file` com `offset`/`limit` e teto de 2.000 linhas. O parser exige `typescript` como dependência de produção (`desktop/scripts/stage-core.mjs:45-56` não leva `devDependencies`): decisão D25, antecipada.
- **Origem:** ECC `skills/agent-harness-construction/SKILL.md:41-46`, `scripts/hooks/stop-format-typecheck.js:29-33`.
- **Impacto/Esforço/Custo:** alto (é a classe que deu o maior ganho medido) · M · poucos tokens por erro. **Medir:** bench h2/h6/h9 e `multi`, v17 × perfil-ambiente, n=10 por célula; no app, turnos até o primeiro verde. **Depende:** EXEC-02, EXEC-03, D25. **Pronto quando:** existe como técnica `ativa: false` com ledger preenchido e o bench rodado. **Padrão:** **[MEDIR]**.

##### EXEC-21. Regras locais de CSS e componente nas descrições de gravar da Front-end
- **Problema:** o canal que mediu +13 não leva nenhuma regra de interface; as regras de design estão em guias longos, no fim do pedido.
- **Mudança:** técnica `tool-perfil` da Front-end que acrescenta às descrições de `write_file`/`edit_file` cerca de 200 tokens de regras checáveis em forma positiva: cor e espaço por `var(--...)`, animação só em `transform` e `opacity`, transição com propriedade nomeada e duração pelos tokens do plano (D34), `button` com `type`, campo com rótulo, ação clicável é `button` ou `a`.
- **Origem:** ECC `skills/make-interfaces-feel-better/SKILL.md:107`, `skills/taste-application/SKILL.md:87` (regra local e checável vale mais que regra global; dito ali sobre modelo de imagem, então para código é hipótese).
- **Impacto/Esforço/Custo:** médio · P · cerca de 200 tokens cacheados. **Medir:** violações por tela na auditoria de VERI-11a, com e sem. **Depende:** INC-31, VERI-11a, D32, D34. **Pronto quando:** existe como técnica `ativa: false` com ledger, e o bloco de ferramentas continua idêntico entre tarefas (ECON-15). **Padrão:** **[MEDIR]**.

#### 1C. Estado do projeto, decisões e passagem entre bancadas

##### CONT-03 (funde DESC-05 e CHEF-07; completa INC-36, corrige parte de INC-11 e INC-15). Registro de decisões com tema e status
- **Problema:** decisões são pares `{q, a, at}` sem id nem status (`store.ts:31, 133`), cortadas em tetos diferentes (8 no chefe, `manager.ts:1058`; 8 no resumo, `:2406`; 40 no passo, `:1784`; sem teto na bancada fina, `:2649`) e presas à bancada. Tema livre escolhido pelo agente ("login", "contas", "autenticacao") faria o usuário responder a mesma coisa três vezes.
- **Mudança:** tabela `project_decisions`: `id` (`D-0001`), `tema`, `texto`, `tipo` (`decisao | suposicao | termo | exclusao | restricao`), `origem` (`usuario | agente:<bancada>/<papel> | chefe`), `status` (`ativa | substituida | precisa_confirmar | rejeitada`), `substitui`, `bancada`, `fase`, `fonte`, `porque`, `custoSeErrado`, `mudaProduto`, `at`. **Catálogo único de temas** em `bancadas/_base/temas.yaml`, usado pelo checklist do Produto, pelos checklists das bancadas, por `perguntar` e por `registrar_suposicao`; tema parecido com um existente é recusado com a sugestão. Resposta do usuário no mesmo tema substitui a anterior; resposta livre repassada pelo chefe que bate num tema ativo entra `precisa_confirmar`, sem bloquear a execução, e o cartão mostra o texto da decisão, nunca o id. O Armes reescreve as seções Decisões, Suposições e Glossário dos planos a partir do registro, **entre marcadores fixos**, fora de execução e com snapshot próprio; o diff do autor ignora os marcadores. Aba "Decisões e suposições" na tela.
- **Origem:** ECC `skills/unified-memory/SKILL.md:93, 170`, `skills/context-and-decisions/SKILL.md:43`; superpowers (registro "decisão, porquê, custo se errado").
- **Impacto/Esforço/Custo:** alto · M · cerca de 1.500 tokens com 40 decisões ativas, em posição estável. **Medir:** perguntas com tema já respondido (meta: zero); "usuário repetiu informação" (ECON-03). **Depende:** INC-36, CONT-21. **Pronto quando:** nenhum caminho lê `b.decisions` direto, uma pergunta com tema respondido é recusada com a decisão na mensagem, e responder de novo no mesmo tema substitui a anterior na aba e nos planos. **Padrão:** direto.

##### DESC-04 (funde EXEC-04). `registrar_suposicao`: a decisão técnica vira suposição visível
- **Problema:** é a metade "suposição visível" da decisão 3, e não existe em lugar nenhum de `src/`. Adiantado da Onda 2 porque só depende do registro.
- **Mudança:** ferramenta `registrar_suposicao({ tema, suposicao, alternativas?, motivo, custo_se_errado, muda_produto, onde_vale })` para todo agente principal; `muda_produto: true` é aceita, marcada e **sempre** mostrada (a guarda de que devia ter sido pergunta é o `perguntar`). A descrição diz o que registrar: só o que o usuário poderia querer diferente e aparece no produto ou custa caro desfazer. O chefe, que não tem ferramentas, usa um campo `suposicoes` no bloco `bancada` até CHEF-02. No cartão aparecem até 5, as de custo alto ou que mudam o produto, com "ver todas (N)" na aba; mudar uma é dizer no chat ("troca o fuso para..."), e o chefe repassa à bancada dona.
- **Origem:** superpowers `skills/subagent-driven-development/SKILL.md:19-25` (decidir e registrar em vez de parar); karpathy só para a ideia de declarar a suposição.
- **Impacto/Esforço/Custo:** alto · P · cerca de 100 tokens por registro. **Medir:** % de suposições de custo baixo; suposições que o usuário muda depois (as que deviam ter sido pergunta). **Depende:** CONT-03. **Pronto quando:** uma suposição registrada aparece no cartão, na aba e no plano, e mudá-la pelo chat gera ajuste na bancada dona. **Padrão:** direto.

##### DESC-03. `perguntar` só para o que muda o produto
- **Problema:** é o coração da decisão 3. A Front-end já pergunta hoje, sem filtro: pergunta de processo passa, a recomendação é opcional e nada diz o que a resposta muda (`fases.ts:337-371`). Adiantado da Onda 2; só o **texto** da descrição espera medição.
- **Mudança:** campos `tipo: escolha | intencao | conteudo`, `muda` (o que no produto fica diferente conforme a resposta), `tema` (do catálogo), `opcoes` de 2 a 4 com `recomendada` e `por_que_recomendo`. Recusa em código: `muda` vazio, tema já decidido (a mensagem traz a decisão), sem recomendada. **Intenção** ("para que você quer isso?") também vai com 2 ou 3 hipóteses, a recomendada e resposta livre, porque a decisão 3 pede opções e recomendação; pergunta aberta pura só se o dono quiser (D27). Padrões de pergunta de processo ("onde salvo", "posso seguir") geram aviso e métrica, não recusa, até a taxa de falso positivo ser conhecida; "quer que eu" não entra na lista, porque aparece em pergunta de produto legítima. O cartão mostra "o que muda" e "por que recomendo" em linguagem do usuário. Variante a registrar no ledger: a pergunta **pausa** a execução em vez de encerrá-la, que evitaria reabrir e reler o plano a cada resposta.
- **Origem:** superpowers `skills/brainstorming/SKILL.md:135-142`, `RELEASE-NOTES.md:9, 146` (menos enchimento, medido em outro harness e modelo).
- **Impacto/Esforço/Custo:** alto · M · cada pergunta respondida abre uma execução (US$ 0,10 a 0,30, inferência). **Medir:** fatos decisivos obtidos e perguntas de processo na suíte de intenção (ECON-19a); micro-teste do texto (ECON-13). **Depende:** CONT-03, INC-29, ECON-13 para o texto. **Pronto quando:** os testes de recusa passam, o cartão mostra os dois campos novos, e os cartões antigos sem esses campos ainda abrem. **Padrão:** esquema e validação direto; texto da descrição **[MEDIR]**.

##### CONT-01 (corrige INC-18). Memória do projeto no system, com teto
- **Problema:** `loadProjectContext` (`src/workbench/project-context.ts:186`) está pronto e testado, sem chamador.
- **Mudança:** o manager calcula o bloco uma vez por execução em `startBench` e passa por `SessionOptions.memoriaProjeto`; `toolTask` (`session.ts:1071`) anexa depois do `<ambiente>`; `systemDoChefe` também. Teto de cerca de **mil tokens**, com corte e aviso na tela. Verificadores e revisores não recebem: eles recebem o pacote. O código (não o agente) grava um `AGENTS.md` curto no projeto, que só aponta para `plano/` e para a aba de decisões, sem tocar um que já exista.
- **Origem:** ECC `living-docs-governance` (dono canônico, apontadores).
- **Impacto/Esforço/Custo:** médio · P · até mil tokens cacheados; zero sem `AGENTS.md`. **Medir:** custo por execução com e sem o bloco (ECON-02). **Depende:** —. **Pronto quando:** o bloco é idêntico entre turnos e entre tarefas seguidas, e um `AGENTS.md` de 10 mil caracteres é cortado com aviso. **Padrão:** direto.

##### CONT-02 (funde a parte de estado de EXEC-19; corrige parte de INC-11, INC-15, INC-26). Montador único de `<estado_projeto>`, congelado por execução
- **Problema:** cada caminho monta contexto do seu jeito (`benchTask` `manager.ts:2647-2662`, `pedidoDaFase` `:1760-1793`, `contextText` `:1053-1067`, TAREFA sem nada).
- **Mudança:** `src/projects/estado-projeto.ts` com `montarEstadoProjeto(pid, { bancada?, papel, orcamento })`: seções fixas na ordem de volatilidade (decisões ativas por id → glossário → zona de exclusão → artefatos de passagem com versão → último handoff desta bancada e das que ela consome, com data absoluta e o que mudou desde então). Teto com ordem de descarte: nunca decisão do usuário, nunca item pela metade, e o texto diz o que ficou de fora. Calculado uma vez em `startBench` e enviado como **bloco separado, antes do pedido do passo, com ponto de cache próprio** (gancho `onPayload`, `pi.ts:173`), para que duas tarefas seguidas sem mudança no registro leiam o estado do cache em vez de reescrevê-lo. Os cortes avulsos (`slice(-8)`, `slice(-40)`) somem. Os rótulos que o chefe do demo lê ficam.
- **Origem:** claude-mem `src/services/context/ContextBudget.ts:44-73` (teto único, ordem de descarte, item inteiro; o limite de 10 mil caracteres de lá é de outro harness); ECC `skills/strategic-compact` (o que atravessa a fronteira é estado, não resumo).
- **Impacto/Esforço/Custo:** alto · M · reduz em projetos longos. **Medir:** escrita de cache no primeiro turno por execução, antes e depois. **Depende:** CONT-03, LIC-01 (implementação própria). **Pronto quando:** a mesma entrada dá os mesmos bytes, duas tarefas seguidas sem decisão nova têm estado idêntico com cache lido, e `benchTask`, `pedidoDoPasso` e o Planner usam só o montador. **Padrão:** direto, com a guarda de ECON-02.

##### INC-49 (preparação de CONT-06). Um só caminho de plano
- **Mudança:** `planoDe` vira a única função (`plano/<bancada>.md`); `planFileOf` (`manager.ts:2640-2644`) sai; projetos com `src/PLANO-<id>.md` são migrados (CONT-21). **Impacto/Esforço/Custo:** baixo · P · zero. **Depende:** CONT-21. **Pronto quando:** nenhum plano é escrito fora de `plano/` e um projeto antigo abre com o plano no lugar novo. **Padrão:** direto.

##### CONT-04 (funde CHEF-08; corrige INC-34 e parte de INC-12). Handoff com evidência validada por código
- **Problema:** `concluir_fase` aceita texto livre (`fases.ts:384-399`); bancadas finas não têm ferramenta de conclusão e o manager marca todas as etapas (`manager.ts:2027`).
- **Mudança:** esquema `Handoff` em `src/projects/handoff.ts`, preenchido por **`concluir_fase` estendida**; com DESC-02a todas as bancadas passam por ela, então não é preciso uma segunda ferramenta de conclusão. O agente preenche `resumo`, `entregue[]` com `evidencia { tipo, ref }`, `pendente[]` com `bloqueante`, `naoFuncionou[]` (abordagem e motivo) e `aprendido[]`. O código preenche arquivos (`diffSnapshot`), verificações depois da última escrita (EXEC-06), suposições, artefatos, modelo e custo. Validação com uma chance de correção: evidência de comando tem de casar com um comando desta execução que passou depois da última escrita; arquivo tem de estar no diff; item sem prova vai para `pendente` com a marca "sem evidência". Persistência em `project_handoffs`, com derivado legível em `plano/entregas/<bancada>.md`. Bancada que termina sem relatório ganha **um passo curto** que o pede; faltando de novo, a entrega segue com a linha "sem relatório" no painel, sem cartão para o usuário.
- **Origem:** claude-mem `plugin/skills/handoff/SKILL.md` (a seção de tentativas falhas é a principal); ECC `commands/save-session.md`.
- **Impacto/Esforço/Custo:** alto · M · algumas centenas de tokens por entrega. **Medir:** itens movidos para pendente ("alegou e não fez"); tarefas refeitas depois de retomada. **Depende:** DESC-02a, EXEC-06, INC-20, ECON-23. **Pronto quando:** toda bancada fecha por handoff validado, uma alegação falsa plantada vira pendência, e o demo conclui uma bancada. **Padrão:** direto.

##### CONT-05 (funde as regras de encadeamento de CHEF-08; corrige INC-12 e parte de INC-21). Aviso ao chefe com o handoff e portão de encadeamento
- **Problema:** `avisoDeFim` leva nome e uma frase (`orquestracao.ts:95-97`); bancada vazia ou com pendência encadeia (`manager.ts:2029`, `orquestracao.ts:113`).
- **Mudança:** `avisoDeFim` mantém a primeira frase idêntica (o demo a lê, `demo.ts:68-73`) e acrescenta entregue, pendências bloqueantes primeiro, artefatos e suposições abertas. Portão em `avisarChefe` (`manager.ts:1130`), conforme o nível (4.2; até VERI-07a existir, vale a linha da Equilibrada): com pendência bloqueante, entrega vazia em bancada que devia gravar, artefato obrigatório ausente ou execução que parou antes do fim (`stopKind` preenchido), o chefe não recebe "siga"; o usuário recebe o cartão "Pedir à bancada que resolva" (recomendada) / "Seguir mesmo assim". O pedido da bancada seguinte é completado pelo código com os handoffs que ela consome, sem paráfrase do chefe.
- **Origem:** superpowers (só quatro motivos param; paráfrase derruba regras).
- **Impacto/Esforço/Custo:** alto · P · evita execuções inteiras sobre entrega quebrada. **Medir:** bancadas encadeadas sobre pendência bloqueante (meta: zero). **Depende:** CONT-04, INC-21. **Pronto quando:** há teste para cada condição do portão e o demo encadeia duas bancadas. **Padrão:** direto.

##### CHEF-17 (funde CONT-13; corrige INC-23). Restauração coerente e guarda do plano
- **Problema:** `restoreBench` (`manager.ts:2315-2360`) volta a pasta inteira, mas não `b.fase`, decisões nem o estado das outras bancadas; o plano pode encolher sem ninguém perceber.
- **Mudança:** em `startBench` e `onBenchEnd`, gravar `.armes/estado/<snapId>.json` com `b.fase`, `b.steps`, estado de todas as bancadas, último id do registro e do handoff e versões dos artefatos. `restoreBench` restaura isso, marca handoffs posteriores como `revertido` e lista no chat as bancadas que voltaram. Decisões do usuário são mantidas por padrão (D19). Guarda do plano em `onBenchEnd`: seção aprovada que sumiu ou encolheu mais de metade sem "Pedir ajuste" é restaurada, e em todo nível o chat diz qual seção voltou e de qual versão, com "Desfazer"; na Econômica só avisa.
- **Origem:** graphify (guarda de encolhimento); superpowers `finishing-a-development-branch`.
- **Impacto/Esforço/Custo:** médio · M · zero. **Medir:** seções restauradas por projeto. **Depende:** CONT-03, D19. **Pronto quando:** restaurar antes do design system deixa a fase não aprovada e as outras bancadas no estado do snapshot, e uma seção apagada volta com a linha no chat. **Padrão:** direto.

##### ECON-05b (funde CONT-12 e a parte de resumo de CHEF-16). Resumo determinístico no lugar do resumo por LLM
- **Problema:** depois de ECON-05a, o TAREFA ainda paga um resumo em medium no fim (`session.ts:865, 1387-1426`), e quem volta depois de horas não sabe o que andou.
- **Mudança:** opção de sessão `resumo: "template" | "llm"`; o `template` é montado do handoff e do `RunInfo`. Cartão "desde a sua última mensagem" (sem LLM) quando o usuário volta depois de um intervalo.
- **Origem:** superpowers ("cite, não narre"); claude-mem (`shouldShowSummary`).
- **Impacto/Esforço/Custo:** médio · P · menos uma chamada por TAREFA. **Medir:** participação das chamadas de resumo no custo (ECON-02). **Depende:** CONT-04. **Pronto quando:** o cartão mostra os mesmos campos que o resumo antigo mostrava, e os testes do demo passam no modo `template`. **Padrão:** direto.

##### DESC-16a. Bancada que não se aplica sai sozinha (versão mínima)
- **Problema:** projeto web de uma pessoa nasce com API e Banco e precisa deles para concluir (INC-22, `manager.ts:829`), embora a fase `infra` da Front-end já decida o nível de infraestrutura (`front-end/bancada.yaml:54-56`). Adiantado da Onda 2 porque é provavelmente a maior economia em projeto local.
- **Mudança:** a fase `infra` termina com `definir_infraestrutura({ nivel, por_que, bancadas_necessarias })`; estado novo `nao_se_aplica` em `BenchState` (`store.ts:16`), excluído do cálculo de concluído. Bancada que o usuário escolheu ao criar (`manager.ts:530-532`) só sai se ele confirmar; bancada que falta entra com uma linha no chat ("Adicionei Banco de dados porque você escolheu multiusuário") e "Desfazer", sem cartão de pergunta. As que não se aplicam ficam riscadas com "Reativar".
- **Impacto/Esforço/Custo:** alto · M · reduz (bancadas inteiras a menos). **Medir:** execuções poupadas em projeto local; reativações. **Depende:** CONT-21, D13. **Pronto quando:** um projeto local conclui só com a Front-end, "Reativar" devolve a bancada, e uma bancada escolhida pelo usuário não some sozinha. **Padrão:** direto (exceção à regra 7, D31). A decisão migra para o Produto em DESC-16b.

##### CONT-21. Migrações do estado gravado
- **Problema:** quase todo item desta onda muda algo já gravado em projetos existentes, e nenhum cuidava da leitura do formato antigo.
- **Mudança:** leitura tolerante, como `store.ts:195-201` já faz, para: `TarefaFase.feita` → `estado`; `b.decisions` → `project_decisions` (entra como decisão do usuário, ativa, tema `geral`); fases da Front-end renomeadas ou movidas (`resumo`, `infra`); colunas novas em `projects` (nível, ciclo, hash dos comandos) e em `runs` (veredito, `stopKind`); `src/PLANO-<id>.md` → `plano/`. Projeto começado antes mostra uma mensagem fixa do chefe ao abrir: começou antes do Produto, o que falta vira suposição, quer revisar?
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** projetos antigos que abrem com erro (meta: zero). **Depende:** —. **Pronto quando:** há um projeto gravado em cada formato antigo como fixture, e todos abrem, continuam e concluem. **Padrão:** direto.

##### ECON-23. O modo demo acompanha cada protocolo novo
- **Problema:** o demo lê por regex as frases do contexto e do aviso, e o agente do demo só grava, relê e roda `cat` (`demo.ts:60-84, 101-111, 296-319`). INC-01, CONT-02, CONT-04, CONT-05, CHEF-14, EXEC-07, VERI-02 e o cartão do nível mudam esses textos ou exigem ferramentas de conclusão; sem cuidado, o demo para de encadear ou nunca conclui. É também a base do critério "o que o usuário passa a ver" de cada onda.
- **Mudança:** roteiros de demo em dados (não em regex espalhada) para: aprovar e responder pelo chefe, concluir tarefa com evidência, parecer por esquema, handoff, cartão do nível, parada e retomada. Um teste de ponta a ponta por onda roda o demo do projeto criado à entrega.
- **Impacto/Esforço/Custo:** médio · M · zero. **Medir:** tempo do teste de ponta a ponta. **Depende:** INC-01. **Pronto quando:** o demo conclui um projeto web com três bancadas sem rede, e cada item de protocolo tem a linha do demo no mesmo commit. **Padrão:** direto.

##### ECON-19b. Suíte de continuidade, com roteiro
- **Problema:** "erro de continuidade" é o que o dono mais reclama e não tem medida.
- **Mudança:** `bench/continuidade/`, sem rodar bancadas inteiras: sequências curtas com estado pronto e uma pergunta de controle. Cenários: decisão com valor exato na mensagem 3, necessária na terceira bancada; contrato que muda depois de consumido; tentativa que já falhou e não pode se repetir; caminho removido que o agente tenta recriar; restauração no meio; app fechado entre bancadas; tema respondido com outro nome.
- **Origem:** superpowers (defeito plantado, pós-checagem determinística); claude-mem (o cenário precisa tornar a memória necessária).
- **Impacto/Esforço/Custo:** alto · M · US$ 5 a 20 por rodada (inferência). **Medir:** % de cenários corretos, com n por cenário no ledger. **Depende:** CONT-02, CONT-03, CONT-04, ECON-12. **Pronto quando:** há linha de base do fluxo da Onda 0 e resultado com CONT-02/03/04. **Padrão:** instrumento.

#### 1D. Chefe, custo por papel e as primeiras telas do fluxo novo

##### CHEF-14 (funde CONT-07 e a parte de prefixo de ECON-04; completa INC-14 e corrige INC-37). Contexto do chefe estável, por seções
- **Problema:** textos fixos (`BANCADA_HELP`, `DIAGRAM_HELP`, `ARTEFATO_HELP_BLOCO`) vão no prompt depois do estado dinâmico (`manager.ts:1066`, `session.ts:723-724`); o prompt é remontado a cada mensagem.
- **Mudança:** textos fixos para o `systemDoChefe` em ordem estável, junto com `<memoria_projeto>`; `contextText` usa o montador de CONT-02; histórico como mensagens, só acréscimo, com **recomeço em bloco** ao passar de N mensagens (estado congelado mais as últimas falas), nunca janela deslizante, que quebra o prefixo a cada turno; avisos na seção "Entregas desde a sua última resposta".
- **Origem:** superpowers (estabilidade da primeira mensagem); lição da poda do próprio Armes.
- **Impacto/Esforço/Custo:** médio · M · o ganho em dólar é baixo (cerca de US$ 0,003 por mensagem) e pode ser negativo com o chefe esparso; o valor é de qualidade. **Medir:** acurácia no CHEF-03, antes e depois; taxa de cache por intervalo entre mensagens. **Depende:** CHEF-03, CONT-02. **Pronto quando:** o A/B está no ledger e a acurácia não cai em nenhuma família. **Padrão:** **[MEDIR]**.

##### ECON-04 (corrige INC-38). Afinidade de roteamento
- **Problema:** a chave de afinidade só existe no bench e no demo (`src/agent/live.ts:67`, `src/core/agent-driver.ts:50`); `PiProvider.options()` não a passa (`pi.ts:153-176`).
- **Mudança:** campo `afinidade` por agente e execução (fixo por projeto para o chefe) no `TurnRequest` (`src/providers/types.ts:49-57`) até `options()`; o nome não é `sessionId`, que já existe com outro sentido (`session.ts:78`).
- **Impacto/Esforço/Custo:** médio · P · menos perda de cache por roteamento (inferência sobre o OpenRouter). **Medir:** leitura de cache sobre o total, antes e depois, dentro do mesmo provedor. **Depende:** ECON-01. **Pronto quando:** a taxa foi medida nos dois braços. **Padrão:** **[MEDIR]**.

##### CHEF-13. Autonomia por progresso observável
- **Problema:** o chefe segue sozinho até 6 avisos (`orquestracao.ts:92`), haja progresso ou não, e para no 7º mesmo com tudo verde.
- **Mudança:** regra em `avisarChefe`: segue com handoff sem pendência bloqueante, nenhum portão reprovado e bancada pronta; para com duas execuções sem progresso, `usd` ou `repeat`, uma das 4 paradas ou etapa que exige aprovação do usuário; teto de segurança 12. Linha visível "Sigo para X porque Y", com "Pausar".
- **Origem:** commit `17fe0b5` do dono; ECC `agents/loop-operator.md`.
- **Impacto/Esforço/Custo:** médio · P · neutro. **Medir:** encadeamentos depois de entrega sem progresso (meta: zero); mensagens do usuário só para "continuar". **Depende:** CONT-05, INC-21, D20. **Pronto quando:** `MAX_AVISOS_SEGUIDOS` sai e há teste de seguir, de parar por falta de progresso e de "Pausar". **Padrão:** direto.

##### ECON-06 (funde EXEC-17; trata INC-16 e a decisão pendente de INC-41). Modelo por papel, com tier-alvo
- **Problema:** planejador sempre heavy (`src/workbench/bancada.ts:24`); verificador pega o heavy mais caro de outro fabricante (`manager.ts:1735-1749`, `src/ajustes/config.ts:91`); um simples piso não muda isso. O Implementer do TAREFA roda em light com raciocínio `minimal` sobre plano em prosa; o `defaultReasoning` do perfil não é lido (`profile.ts:28`).
- **Mudança:** cada papel ganha **`tierAlvo`**, não só piso: verificador e revisor em medium, heavy só onde 4.2 disser. Escolha do modelo, nesta ordem: o que o usuário fixou → o melhor do tier-alvo no banco VERI-13 → o mais barato do tier-alvo de outro fabricante → o mesmo fabricante, com aviso no chat; nunca para a bancada por isso (regra do `2f41a74`). Light é recusado para verificador, com explicação (D9). Tier e modelo efetivos vão para as métricas. Três mudanças ficam **[MEDIR]**: planejador em medium (D10), Implementer do TAREFA em medium (39 a 49 vezes o preço por token do light) e raciocínio do perfil aplicado (no Haiku custou +88%, D11).
- **Origem:** superpowers (revisor barato pegou 0 de 10 defeitos; "turnos vencem preço").
- **Impacto/Esforço/Custo:** alto · M · tier-alvo reduz; os três [MEDIR] podem subir. **Medir:** custo por tarefa resolvida, n ≥ 10 por braço; nota do dono no designer heavy × medium. **Depende:** ECON-01, VERI-13a, D9. **Pronto quando:** com o catálogo atual, o verificador escolhido é medium de outro fabricante, um modelo fixado pelo usuário vence a regra, e os três experimentos têm ledger. **Padrão:** tier-alvo direto (com o resultado de VERI-13a); o resto **[MEDIR]**.

##### VERI-07a. Cartão do nível de verificação, versão mínima
- **Problema:** a decisão 2 do dono só chegaria no meio da Onda 2, e o maior custo de hoje, o verificador por tarefa, roda sem escolha do usuário (INC-25).
- **Mudança:** cartão `kind: verificacao` montado por código, sem LLM, no primeiro `startBench` que grava ou logo depois do Produto mínimo. Controla o que já existe: verificador de design (Econômica: nenhum; Equilibrada: um por fase; Forte: por tarefa) e devoluções do G0. O texto sai de `politicaDe(nivel)` cruzado com as técnicas ativas: peça desligada aparece como "ainda não disponível", nunca como promessa. Três linhas em linguagem do usuário, com a contagem de passadas pagas e o custo medido ou "ainda não medido". Gravação em `ProjectRow.verificacao`; trocar pelo chat ou pelo painel.
- **Impacto/Esforço/Custo:** alto · M · reduz na Equilibrada e na Econômica. **Medir:** nível escolhido, trocas de nível, custo por projeto e defeitos que escapam, por nível. **Depende:** CHEF-21, DESC-02a, ECON-06, D14, D15. **Pronto quando:** os três níveis mudam o número de execuções do verificador no roteiro, o cartão não cita peça desligada, e trocar no meio vale no passo seguinte. **Padrão:** direto (decisão 2; exceção à regra 7 de 6.3, D31). A política completa é VERI-07b (2B).

##### DESC-01a. Bancada Produto, versão mínima
- **Problema:** nada especifica o produto (INC-09); o maior ganho visível para o objetivo do dono estava no fim da Onda 2, preso a sete itens, embora o motor já rode fases com perguntas.
- **Mudança:** `bancadas/produto/bancada.yaml` com três fases de descoberta (F1 Intenção, F2 Escopo da v1, F3 Capacidades) e `modelo-plano.md`, sobre o motor de DESC-02a. A infraestrutura continua na fase `infra` da Front-end até DESC-16b, para não ser perguntada duas vezes. F1 e F2 não abrem cartão de aprovação: o resumo aparece na conversa, e o único cartão é o do fim (`cartao: nao` nas duas primeiras). Agente `produto` em medium. Entra primeiro em `BANCADAS_DO_TIPO` (`manager.ts:87-91`); projeto novo começa por ela (mensagem fixa, "Pular" disponível), com checklist próprio por tipo de projeto, porque o do web não serve para hardware. Projeto existente recebe a oferta, não a bancada.
- **Origem:** ECC `commands/plan-prd.md`, `skills/product-capability`; superpowers brainstorming.
- **Impacto/Esforço/Custo:** alto · M · 10 a 16 execuções (perguntas mais entregas), US$ 3 a 10 por projeto em medium (inferência). **Medir:** interações até a primeira tela; correções nas bancadas seguintes; custo por pergunta. **Depende:** DESC-02a, DESC-03, DESC-04, CONT-03. **Pronto quando:** um projeto novo chega ao `plano/produto.md` aprovado com um só cartão de aprovação, "Pular" funciona e a Front-end lê as decisões do Produto sem reperguntar. **Padrão:** direto (exceção à regra 7, D31, com reversão se as interações passarem da meta de D27). Critérios de aceite e gates vêm em DESC-01b.

##### CHEF-16a. Painel mínimo do projeto
- **Problema:** o usuário não vê o que está acontecendo até o fim da Onda 2, embora o dado já exista (`ResumoEstado`, `chefe.ts:30-53`).
- **Mudança:** painel com estado por bancada em definição única (`rodando | esperando você | parada: <motivo> | concluída | não se aplica`), cartões abertos, última entrega e pendências, "Sigo para X porque Y", nível e custo do projeto. Os mesmos rótulos no painel, no contexto do chefe e no chat global (hoje `manager.ts:823-831`, `:1057` e `chefe.ts:56-57` divergem).
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** mensagens do tipo "o que está acontecendo?" ao chefe, antes e depois. **Depende:** INC-21, CONT-05. **Pronto quando:** o painel e o resumo do chefe dizem o mesmo estado em todos os cenários do demo. **Padrão:** direto. A versão completa é CHEF-16b (2C).

##### CHEF-15a. Pedido pequeno resolvido direto
- **Problema:** depois da entrega, quase todo uso é pedido avulso pequeno, e hoje ele vira TAREFA (Planner heavy e aprovação) ou bancada inteira (INC-13, INC-26).
- **Mudança:** campos `caminho: direto | curto | bancada` e `falta: []` no bloco do chefe, validados em `extrairBancadas`: `direto` exige `falta` vazio. Executor definido: agente implementador em medium, ferramentas de gravar, `gravarEm` da bancada dona, teto baixo de turnos. Aplica com snapshot antes, roda o G0 e mostra **o que mudou** (frase, arquivos, captura quando é tela) com "Manter" / "Desfazer"; o diff fica recolhido. A catraca só sobe e por sinal observável (arquivo fora do previsto, G0 vermelho, pergunta de produto), nunca por nova opinião do LLM. `curto` continua sendo o TAREFA da Onda 0.
- **Origem:** superpowers `skills/brainstorming/SKILL.md:22-27` (dispensa a conversa só quando tudo o que importa já está no pedido).
- **Impacto/Esforço/Custo:** alto · M · reduz. **Medir:** custo por pedido pequeno e minutos até o resultado, contra o TAREFA; "foi direto quando faltava algo". **Depende:** CHEF-03 (família triagem acima do limite do ledger), EXEC-03, VERI-03, CONT-05. **Pronto quando:** "troque o título da tela X" fecha sem cartão de plano, "Desfazer" restaura o arquivo, e um pedido com `falta` não vazio não vai por `direto`. **Padrão:** direto depois de CHEF-03 passar; até lá, `curto`.

##### CHEF-23. Contrato de versão entre núcleo e telas
- **Problema:** tipos novos de cartão, evento e estado chegam a três telas (`desktop/renderer/components/app/core-link.js:92`, `global-chat.js:336, 466, 854` e `ui/`), e nada diz o que a tela faz quando não conhece o valor.
- **Mudança:** `GET /api/versao` com a versão do protocolo; a tela que recebe evento, `kind` ou estado desconhecido mostra a forma genérica e registra no console; `RunInfo` e `ArmesEvent` (`src/core/types.ts:63-89`) são a fonte única, e um teste compara com o que as telas tratam.
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** valores desconhecidos registrados por sessão. **Depende:** CHEF-21. **Pronto quando:** a tela antiga contra o núcleo novo mostra cartão genérico em vez de nada, conferido em teste. **Padrão:** direto.

##### UI-02. Interface da Onda 1
- **Problema:** quase tudo que o usuário vai notar nesta onda é tela, e nenhuma existe.
- **Mudança:** estudo no catálogo e depois o app: cartão da pergunta com "o que muda" e "por que recomendo"; cartão do nível; aba "Decisões e suposições" com filtro "não revisadas"; linha de evidência com detalhe recolhido; painel mínimo; cartão "o que mudou" do caminho direto; bancada riscada com "Reativar"; linha "Sigo para X" com "Pausar". Glossário de interface aplicado: "Aprovar o produto", "verificação automática", "o que assumi por você"; GATE P, G0, D1 e `stopKind` nunca aparecem (D26).
- **Impacto/Esforço/Custo:** alto · G · zero. **Medir:** interações bloqueantes por projeto contra a meta de D27; cartões respondidos sem dúvida. **Depende:** CHEF-23 e os itens de cada tela. **Pronto quando:** cada tela tem estudo no catálogo, teste de render e aparece na demo roteirizada da onda, e nenhum termo interno aparece no texto renderizado (busca automática). **Padrão:** direto.

### Onda 2: fluxo completo

Ordem interna: na 2A, `exige` e critérios antes das tarefas (DESC-08 → DESC-06 → DESC-11), depois quem usa a tarefa (EXEC-05, EXEC-07) e só então as descobertas novas (DESC-02b, DESC-01b). Na 2B, o esquema do parecer (VERI-02) vem antes do banco completo (VERI-13b), e nenhum juiz novo liga antes dele. Na 2C, contratos (CONT-06) antes do ciclo (CHEF-04), e o ciclo antes de integração e entrega.

#### 2A. Descoberta, especificação e plano como contrato

##### DESC-18 (funde EXEC-12). Na construção, só quatro paradas
- **Problema:** o implementador pode perguntar no meio da tarefa (`fases.ts:295`), o que encerra a execução e fura a verificação (INC-20).
- **Mudança:** em fase `tipo: implementacao`, `perguntar` exige `parada ∈ destrutiva | seguranca | efeito_externo | plano_impossivel`; sem ela, a recusa aponta `registrar_suposicao`. `plano_impossivel` reabre o plano da bancada em vez de virar conversa solta.
- **Origem:** superpowers `skills/subagent-driven-development/SKILL.md:19-25`.
- **Impacto/Esforço/Custo:** médio · P · menos execuções paradas. **Medir:** perguntas por tarefa de implementação (meta: só as 4). **Depende:** DESC-04. **Pronto quando:** uma pergunta sem `parada` numa fase de implementação é recusada em teste, e `plano_impossivel` devolve a bancada à D2. **Padrão:** direto.

##### DESC-09 (fecha INC-56). Aprovação presa ao hash, marcas escritas pelo Armes
- **Problema:** o cartão não guarda o que foi mostrado, então o autor pode mudar o plano entre mostrar e aprovar. "Rascunho" e "aprovada" são escritos pelo próprio agente no plano.
- **Mudança:** ao abrir o cartão, gravar no `Ask` o sha-256 do plano e dos artefatos da fase. Em `decidirDescoberta` (`manager.ts:1842`), hash diferente reapresenta o cartão com "o plano mudou desde que foi mostrado". O nó `approval` de `src/core/graph/` ganha o mesmo campo. A marca de rascunho ou aprovada passa a ser escrita pelo Armes, entre os marcadores de CONT-03.
- **Origem:** ECC `skills/operator-approval-loop`.
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** cartões reapresentados por mudança de hash. **Depende:** CONT-03. **Pronto quando:** alterar o plano entre abrir e aprovar reapresenta o cartão, e nenhum prompt manda o agente escrever a marca. **Padrão:** direto.

##### DESC-08. Gate de conclusão de fase (`exige`)
- **Problema:** `concluir_fase` só exige `resumo` (`fases.ts:389-395`); nada impede entregar com "a definir".
- **Mudança:** campo `exige` por fase (DESC-21): `secoes` que não podem ficar "a definir", `aceite`, `contratos`, `tarefas: [fases]` (no lugar do `f.id === "resumo"`, `fases.ts:294`), `estados`. O `concluir` do `cbDaFase` (`manager.ts:1575-1581`) lê o plano e devolve em português o que falta. "A definir" só passa com "a validar: <método>". Na fase `detalhes`, `estados` exige os seis de cada tela (carregando, vazio, erro, parcial, sucesso, sem permissão) com gatilho e saída, e "não testado" não vale como "não se aplica".
- **Origem:** ECC `commands/plan-prd.md:23`, `skills/frontend-design-direction/SKILL.md:56-68`.
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** recusas por fase e motivo; seções "a definir" que chegam à implementação (meta: zero). **Depende:** DESC-21, DESC-02a. **Pronto quando:** toda fase de descoberta tem `exige`, e uma tela sem estado de erro não fecha `detalhes`. **Padrão:** direto.

##### DESC-06. Critérios de aceite AC-NNN validados em código
- **Problema:** nenhuma tarefa tem critério (`fases.ts:25-34`); o verificador só tem estética para conferir. O tipo `Criterion` só existe em documento (`docs/DESENHO-VERIFICADORES.md:55-60`).
- **Mudança:** formato no plano: `AC-NNN [P0|P1|P2]`, cenário, ação, esperado observável, não pode, verificação. `src/projects/aceite.ts` com `lerAceites(texto)`, que acusa campo faltando, verbo vago sem evidência ("corretamente", "seguro", "rápido", "funcionar"), id repetido e revisão sem número. Implementar `Criterion` com os tipos `test`, `cmd` e `files`, rodados pelo executor de EXEC-03 (o tipo `judge` fica fora), mais `reconciliacao { fonte, esperado }` para tarefa de dados: comparar com um total ou amostra de fora, porque "os testes passam" é afirmação de quem implementou. O cartão mostra até 7 critérios P0 como frases simples; o formato completo fica no plano. O cartão de fim de bancada lista, por código, os critérios dela que ficaram sem prova executada. Critério mudado depois de aprovado vira `[revisão N]`, e o cartão destaca só a mudança.
- **Origem:** ECC `skills/intent-driven-development/SKILL.md:26-28, 234, 334-398`, `skills/loop-design-check/SKILL.md:56`.
- **Impacto/Esforço/Custo:** alto · M · quase zero. **Medir:** % de critérios com verificação executável; tarefas aprovadas na primeira rodada. **Depende:** DESC-08, EXEC-03. **Pronto quando:** `lerAceites` recusa cada defeito em teste, `test` e `cmd` rodam pelo executor, a F3 e `definir_tarefas` usam a mesma função, e o cartão de fim acusa um critério sem prova. **Padrão:** direto.

##### DESC-07. Contratos externos e o que só o usuário sabe
- **Problema:** nada lembra o agente de fatos que não estão no repositório (moeda, retenção, integrações). A evidência de que perguntar resolve é fraca: na fonte, a pergunta de contrato externo não ajudou (25/48 → 23/48, ECC `docs/gateguard/question-effectiveness.md:493-546`).
- **Mudança:** lista curta em `plano/produto.md` e no checklist de cada bancada, com temas do catálogo (CONT-03) e campo `quem`. **Do usuário** (pode virar pergunta): moeda e fuso visível, retenção e exclusão, papéis, dados pessoais, integrações com terceiros, o que ele chama de pronto. **Técnico** (nasce suposição): formatos de troca, ordenação, idempotência, limites. Uma lista por tipo de projeto: web e mobile, hardware. Tema respondido no Produto não reaparece na bancada. O gate recusa item sem estado.
- **Origem:** ECC `skills/product-capability`; `question-effectiveness.md` (resultado nulo e o modo de falha "gate satisfeito sem perguntar", `:315`).
- **Impacto/Esforço/Custo:** médio · P · 0 a 3 perguntas a mais por projeto. **Medir:** fato decisivo obtido (ECON-19a); itens fechados como suposição que o usuário corrigiu depois. **Depende:** DESC-08, CONT-03. **Pronto quando:** item sem estado é recusado, item técnico nunca abre cartão, e um tema respondido no Produto não é perguntado na API. **Padrão:** lista e gate direto; o efeito é **[MEDIR]**.

##### CONT-11. Glossário do domínio no registro
- **Mudança:** registros `tipo: termo` (`termo`, `definicao`, `evitar`, `exemplo`) criados na descoberta; seção no `<estado_projeto>` e no `plano/produto.md`, gerada; busca dos termos de `evitar` nas linhas adicionadas vira aviso no handoff.
- **Origem:** ECC `skills/context-and-decisions`. **Impacto/Esforço/Custo:** médio · P · dezenas de tokens por termo. **Medir:** avisos de sinônimo aceitos como reais. **Depende:** CONT-03, CONT-04. **Pronto quando:** com "pedido" definido e "ordem" em `evitar`, uma tela nova que escreve "ordem" gera o aviso, e o termo aparece no estado de toda bancada. **Padrão:** direto (aviso).

##### DESC-11 (funde EXEC-04 e a parte de critério de VERI-19). `definir_tarefas` v2: plano como contrato
- **Problema:** tarefa é `titulo`, `foco` e `arquivos` opcional (`fases.ts:416-422`); sem tipo, critério, prova nem interface.
- **Mudança:** campos `tipo` (`nova | correcao | alteracao | refatoracao | visual | documento`), `aceite` (ids de AC), `verificacao` (`comando`, `documento`, `reconciliacao` ou `manual` com motivo), `arquivos` (obrigatório em tarefa de código, glob permitido), `dependencias` (pacotes novos, que alimentam a aprovação única de EXEC-03), `consome`/`produz` (assinaturas literais), `espelhar` (`arquivo:linha` ou "nenhum padrão"). Validação no `run` (`fases.ts:429-450`): `consome` resolvido por tarefa anterior, contrato ou arquivo existente; `espelhar` aponta para linha que existe; todo AC P0 coberto. O modelo-base do plano ganha **Restrições globais** (valores literais) e **Foco de revisão** (até 5 itens que nenhum critério cobre).
- **Origem:** superpowers `writing-plans` (1 rodada de correção contra 2 a 4); ECC `commands/plan.md`.
- **Impacto/Esforço/Custo:** alto · M · centenas de tokens por tarefa; corta releitura. **Medir:** rodadas por tarefa; % de tarefas com comando. **Depende:** DESC-06, EXEC-03. **Pronto quando:** tarefa de código sem `arquivos` ou sem verificação é recusada, AC P0 descoberto impede fechar a D2, e o cartão do plano mostra a cobertura. **Padrão:** direto.

##### EXEC-05. Brief da tarefa montado por código
- **Problema:** o pedido manda "ler o plano antes de tudo" (`fases.ts:298`), o que vira leituras de arquivo em toda tarefa, e põe os guias no fim (`fases.ts:308`), depois da parte variável, onde nunca são lidos do cache entre tarefas.
- **Mudança:** `briefDaTarefa(o)` em `fases.ts`, chamado por `pedidoDoPasso`. Ordem: **guias da fase num bloco fixo, com ponto de cache, antes da parte variável** e presentes em toda tarefa; depois posição (fase, n de m), restrições globais literais, a tarefa literal, o que as tarefas anteriores produziram (nomes e caminhos do `diffSnapshot`, sem colar código) e as decisões que tocam os arquivos dela. "Guias só na primeira tarefa" fica como braço [MEDIR]: economiza cerca de US$ 0,002 por tarefa e pode custar qualidade.
- **Origem:** superpowers `skills/subagent-driven-development/SKILL.md:225-229` (um despacho real tinha 99% de histórico colado).
- **Impacto/Esforço/Custo:** médio · M · deve cair. **Medir:** tokens de entrada e leituras de `plano/` por tarefa; cache lido entre tarefas seguidas. **Depende:** DESC-11, DESC-04, CONT-02. **Pronto quando:** nenhum pedido de tarefa manda ler o plano inteiro, e duas tarefas seguidas da mesma fase têm o prefixo idêntico até o fim dos guias. **Padrão:** direto, com a guarda de ECON-02.

##### EXEC-07 + EXEC-11 (fundem VERI-19; fecham o resto de INC-29). `concluir_tarefa` com saída 0, e o critério fora do alcance de quem implementa
- **Problema:** a tarefa termina quando o agente para ou chama `concluir_fase`; `marcarFeita` não exige nada (`fases.ts:182-184`); o implementador pode gravar em `plano/**` (`front-end/bancada.yaml:148`) e editar o próprio critério.
- **Mudança:** `concluir_tarefa({ resumo, desvios? })`: roda `verificacao` da tarefa ou os comandos do projeto, exige saída 0 pelo classificador, diff não vazio (salvo `documento`) e os portões grátis do nível. Passou: grava a evidência, marca a tarefa no estado e o `- [x]` no plano (o Armes escreve) e encerra. Falhou: devolve a cauda da saída e o que falta, como fato, sem encerrar. Parar sem chamar numa tarefa de código: uma cutucada; depois, `inconclusiva`, nunca feita. `desvios` viram suposições. No mesmo commit, `plano/**` sai do `gravarEm` dos implementadores, e o verificador lê o critério do estado da tarefa. `docs/LACOS.md` audita cada laço do Armes pelos cinco modos de falha da fonte.
- **Origem:** superpowers `skills/executing-plans/scripts/task-done:44-61`; ECC `skills/loop-design-check`.
- **Impacto/Esforço/Custo:** alto · M · zero de token. **Medir:** tarefas marcadas feitas com a suíte vermelha, e edições de `plano/` por implementador (meta: zero nos dois). **Depende:** INC-07(a), EXEC-03, EXEC-06, DESC-11, ECON-23, D12. **Pronto quando:** é o único caminho que deixa uma tarefa de código `aprovada`, escrever em `plano/` como implementador é recusado, e o demo fecha uma tarefa. **Padrão:** direto.

##### VERI-09b. Escopo do diff contra o que a tarefa declarou
- **Mudança:** arquivos alterados fora de `arquivos` viram achado `extra` (devolver ou bloquear conforme 4.2, com a saída "justificar"); símbolos não usados por um `tsconfig` temporário que **estende** o do projeto, porque chamar o `tsc` com lista de arquivos ignora o `tsconfig` e gera falso alarme (inferência).
- **Impacto/Esforço/Custo:** médio · M · zero. **Medir:** falsos alarmes lidos à mão; arquivos extras por tarefa. **Depende:** DESC-11, VERI-09a. **Pronto quando:** um arquivo tocado fora da lista é acusado, `package-lock.json` não é, e um import novo sem uso aparece no pacote. **Padrão:** direto conforme o nível.

##### DESC-02b (corrige INC-09 e o resto de INC-34 e INC-47). D1 e D2 em todas as bancadas
- **Problema:** só a Front-end pergunta e planeja; depois de DESC-02a o motor já serve a todas.
- **Mudança:** `bancadas/_base/descoberta.yaml` com D1 (Contexto e dúvidas) e D2 (Contrato e tarefas), herdado por `fasesBase`. D1 **não abre cartão**: as perguntas são a interação, e o resultado aparece no plano. Checklist por bancada com temas do catálogo e `quem: usuario | tecnico`, sem repetir o que o Produto já respondeu (API: formato de erro, paginação, limites; Banco: retenção, histórico, volume, reversão de migração; Publicação: lojas, identidade; Esquemático: tensões, fonte, conectores, normas; Firmware: tempo real, consumo, atualização; Placa: camadas, fabricante, dimensões). Teto de perguntas por D1. Planejador das bancadas finas em medium. Na Front-end, `resumo` vira D2, com a migração de CONT-21.
- **Origem:** ECC `skills/orch-pipeline`; superpowers (descoberta antes de construir).
- **Impacto/Esforço/Custo:** alto · M · 2 a 5 execuções por bancada fina (perguntas mais entregas), US$ 0,50 a 2 em medium (inferência). **Medir:** execuções e US$ por bancada fina, com as de resposta separadas; divergências na integração. **Depende:** DESC-02a, DESC-03, DESC-04, DESC-08, DESC-11. **Pronto quando:** API e Banco planejam com tarefas e critérios num projeto do demo, sem cartão na D1, e um projeto antigo no meio de `resumo` continua. **Padrão:** direto (exceção à regra 7 de 6.3, D31).

##### DESC-10. Checagem do construtor
- **Problema:** ninguém lê o plano como quem vai construir; as dúvidas aparecem na implementação, onde custam rodadas.
- **Mudança:** passo `checar` no motor (`fases.ts:37-54`), depois do `concluir_fase` das fases com `checar: true` (F3 do Produto, D2 das bancadas). Agente só leitura responde por `listar_duvidas({ duvidas: [{ pergunta, por_que_muda_o_plano, importancia }] })` ou "nada importante", com ferramentas próprias desse papel. O autor faz a triagem. **Ordem fixa:** `concluir_fase` → checagem → triagem → perguntas, uma por vez → **um** cartão. Nunca há pergunta depois de "Aprovar". Uma passada só, sem laço.
- **Origem:** superpowers `skills/brainstorming/builder-check-prompt.md`.
- **Impacto/Esforço/Custo:** alto · M · US$ 0,05 a 0,15 por plano em medium (inferência). **Medir:** dúvidas que viraram pergunta ou mudança no plano; rodadas por tarefa com e sem. **Depende:** DESC-03, DESC-04, DESC-02a. **Pronto quando:** roda no Produto, nenhuma pergunta aparece depois da aprovação, e o ledger tem a regra de desligar: depois de 10 projetos, menos de 1 passada em 3 com mudança no plano. **Padrão:** no Produto direto, com essa regra; nas bancadas **[MEDIR]**.

##### DESC-22. Uma pergunta aberta por projeto, não por bancada
- **Problema:** "uma por vez" vale por execução. O chefe pode iniciar até 3 bancadas numa resposta (`orquestracao.ts:11`), e com D1 em todas o usuário veria três perguntas juntas.
- **Mudança:** fila no manager: uma pergunta aberta por projeto, a que bloqueia mais bancadas primeiro. As outras esperam com "1 de 3", e as bancadas delas seguem no que não depende da resposta. O chefe vê todas, com a marca "na fila".
- **Origem:** decisão 3 do dono; `eaf6937` (a mesma orientação dentro de uma bancada).
- **Impacto/Esforço/Custo:** alto · P · zero. **Medir:** perguntas abertas ao mesmo tempo (meta: 1); espera entre a resposta e a próxima pergunta. **Depende:** CHEF-21, DESC-03. **Pronto quando:** duas bancadas perguntam juntas e só um cartão abre; responder abre o outro; reiniciar o app mantém a fila. **Padrão:** direto.

##### DESC-01b. Produto completo: critérios, contratos e gates
- **Mudança:** sobre a definição mínima da Onda 1 (DESC-01a), a F3 ganha `exige` (DESC-08), critérios de aceite (DESC-06), contratos externos (DESC-07) e a checagem do construtor (DESC-10). "Aprovar o produto" passa a valer sobre o hash. Saída da F3: `pronto | precisa de arquitetura | precisa de produto`. Projeto existente recebe a oferta "Criar a especificação deste projeto".
- **Origem:** ECC `commands/plan-prd.md:23-75`, `skills/intent-driven-development`.
- **Impacto/Esforço/Custo:** alto · M · uma execução medium a mais (a checagem). **Medir:** com e sem a versão completa (ECON-19c): "Pedir ajuste" depois da implementação, perguntas na implementação, custo total. **Depende:** DESC-01a, DESC-06, DESC-07, DESC-08, DESC-09, DESC-10. **Pronto quando:** no demo, um projeto vai do formulário a "Aprovar o produto" com critérios P0 no cartão e, em seguida, ao cartão do nível. **Padrão:** direto, com "Pular" (D31).

##### DESC-16b. Infraestrutura decidida no Produto
- **Mudança:** `definir_infraestrutura` passa da fase `infra` da Front-end para a F3, com o guia em `bancadas/produto/guias/infra.md`; a fase `infra` sai da Front-end (migração de CONT-21: projeto que já passou por ela fica como está).
- **Impacto/Esforço/Custo:** médio · P · reduz uma fase heavy. **Medir:** projetos locais que rodam API ou Banco (meta: zero). **Depende:** DESC-16a, DESC-01b, D13. **Pronto quando:** projeto novo não tem a fase `infra` na Front-end, e a escolha do Produto decide as bancadas com o mesmo estado `nao_se_aplica`. **Padrão:** direto.

#### 2B. Os níveis de verificação e a verificação LLM calibrada

##### VERI-02 (funde EXEC-14; completa INC-05). `relatar_parecer` com esquema e prova ancorada
- **Problema:** o parecer é texto livre lido por regex (`fases.ts:129-133`); revisores LLM fabricam achados vagos e inflam severidade.
- **Mudança:** ferramenta só para verificador e revisor, que encerra a execução: `veredito_spec` e `veredito_qualidade` (`conforme`/`aprovado`, `corrigir`, `inconclusivo`); `achados[]` com severidade (`grave | importante | menor`), categoria, `onde`, `falha`, `prova`, `correcao`, `criterio`; `nao_verificavel[]`; na releitura, `itens_anteriores[]` e `fora_do_escopo[]`. Validação em código, com erro devolvido: `onde` cita arquivo do pacote e linha existente; `prova` de achado grave é trecho literal do pacote ou id de medida; `aprovado` com grave ou importante é recusado; **"não testado" nunca conta como aprovado**; zero achados é resultado válido. As regras de leitura vão na descrição da ferramenta, e o prompt do verificador (`front-end/bancada.yaml:168-175`) encolhe.
- **Origem:** ECC `workflows/orch-review.workflow.js`, `agents/code-reviewer.md`; superpowers `task-reviewer-prompt.md`; claude-mem `plugin/skills/design-is`.
- **Impacto/Esforço/Custo:** alto · M · cerca de 400 tokens fixos cacheados; saída menor que a prosa. **Medir:** falso rejeite e revocação, formato antigo × novo, no banco de VERI-13b. **Depende:** VERI-04, ECON-23. **Pronto quando:** nenhum parecer é lido por regex, um achado que cita linha inexistente volta com erro, e o demo emite um parecer pelo esquema. **Padrão:** esquema e validação direto; texto da descrição **[MEDIR]**.

##### VERI-13b. Banco de verificadores completo
- **Mudança:** sobre o banco de VERI-13a, entram os braços de formato (VERI-02), de medidas (VERI-11b), de checklist (ECON-07) e o conjunto de **código**: diffs limpos e com `catch` mudo, requisito faltando, recurso extra, teste sem asserção, acesso a objeto de outro usuário. Mais itens, não mais repetições: pelo menos 20 limpos distintos. Em produção, tabela `pareceres` (achados, veredito, modelo, custo) cruzada com a decisão do usuário: pediu ajuste logo depois de aprovado é provável falso aceite.
- **Origem:** superpowers (defeito plantado, pré-registro); `bench/hard/FUNIL.md` do Armes.
- **Impacto/Esforço/Custo:** alto · M · US$ 0,10 a 0,25 por item e braço em medium (inferência); orçamento da onda em 6.5. **Medir:** é o instrumento. **Depende:** VERI-02, VERI-13a, D4, D5. **Pronto quando:** cada braço tem falso rejeite com limite superior do intervalo no ledger, e o `PATCH` de promoção de um juiz exige essa entrada. **Padrão:** instrumento.

##### VERI-07b (funde ECON-09, CHEF-06, DESC-14, CONT-20 e a tabela de EXEC §4). Política completa por nível
- **Problema:** a versão da Onda 1 só controla o verificador de design e o G0.
- **Mudança:** a tabela 4.2 inteira em `politicaDe`; `BenchRow.verificacao` e a reabertura por bancada (4.5); ponto principal depois de "Aprovar o produto"; contagem de conferências pagas no cartão, calculada do plano real (tarefas e fases), não de média. Técnicas `verificacao-<nivel>`. Peça LLM entra quando a própria peça foi calibrada.
- **Origem:** ECC `skills/orch-pipeline`; superpowers (modelo por papel).
- **Impacto/Esforço/Custo:** alto · M · 4.3. **Medir:** custo por projeto e KPI por nível; trocas de nível (calibram a recomendação). **Depende:** VERI-07a, VERI-13b, DESC-01b. **Pronto quando:** há teste da tabela inteira, o número de execuções de juiz no driver roteirizado bate com a contagem do cartão nos três níveis, e bytes de system e ferramentas não mudam com o nível. **Padrão:** direto; o conteúdo de cada nível evolui só pelo ledger.

##### VERI-05 (completa INC-02; fecha INC-61). Revisor de código com dois vereditos
- **Problema:** API, Banco e Firmware entregam sem revisão independente; os agentes existem no YAML e não rodam (`manager.ts:2601-2637`).
- **Mudança:** o passo `verificar` do motor usa o revisor nas fases sem tela e nas bancadas finas; nenhum nó novo no `benchWorkflow`. Em fase com tela roda **um juiz só**: o verificador de design, com o checklist de código dentro. Entrada fixa: brief literal, critérios, restrições, pacote (VERI-04), evidência do G0. Até 8 turnos, sem ferramenta de gravar. Testes próprios em `.scratch/` só no Forte, uma vez por contrato **[MEDIR]**.
- **Origem:** superpowers `task-reviewer-prompt.md` (faltando, extra, mal-entendido; não roda a suíte de novo); ECC `agents/code-reviewer.md`.
- **Impacto/Esforço/Custo:** alto · M · US$ 0,10 a 0,25 por revisão (inferência). **Medir:** revocação e falso rejeite no banco; "Pedir ajuste" depois de aprovado, por nível. **Depende:** VERI-02, VERI-04, VERI-07a, VERI-13b. **Pronto quando:** o limite superior do falso rejeite fica abaixo do limite de D5 e, com isso, o revisor liga na Equilibrada; até lá existe como opção desligada. **Padrão:** **[MEDIR]**.

##### VERI-06 (funde EXEC-16 e a parte de releitura de ECON-08; completa INC-06). Laço de correção convergente
- **Problema:** o verificador relê tudo a cada rodada (`fases.ts:276-288`) e qualquer observação reabre o laço.
- **Mudança:** só grave e importante pedem rodada; menor vai para "pendências". Na releitura, o verificador recebe os achados anteriores e o pacote **só do diff da correção** e responde item por item; problema fora desse diff vira `fora_do_escopo` e não reabre. `MAX_RODADAS` vem da política. No teto: `reprovada` ou `aceita-com-pendencias`, no checkpoint (INC-06). Subir o tier do autor na última rodada do Forte é experimento à parte **[MEDIR]**: dobra o preço por token e ninguém mediu se resolve o que duas rodadas não resolveram.
- **Origem:** superpowers `re-review-prompt.md`.
- **Impacto/Esforço/Custo:** alto · M · reduz custo e número de rodadas. **Medir:** rodadas por tarefa; itens novos por rodada; correções que regridem. **Depende:** VERI-02, VERI-04, VERI-07a. **Pronto quando:** a segunda leitura só contém o diff da rodada, e uma observação menor não abre rodada em teste. **Padrão:** direto; subida de tier **[MEDIR]**.

##### EXEC-15. `responder_parecer`: o autor pode contestar com evidência
- **Problema:** na correção o autor recebe "corrija só estes pontos" (`fases.ts:304`) e não pode dizer que um item está errado, embora juiz textual erre muito.
- **Mudança:** na rodada de correção, a tarefa só fecha com `responder_parecer({ itens: [{ id, status: corrigido | contestado, evidencia }] })` antes de `concluir_tarefa`. `corrigido` exige mudança no diff da rodada; `contestado` exige `arquivo:linha`, saída de comando ou trecho do plano. A releitura responde `procede` ou `nao_procede`.
- **Origem:** superpowers `skills/receiving-code-review/SKILL.md`.
- **Impacto/Esforço/Custo:** médio · P · neutro. **Medir:** % contestados e quantos a releitura mantém. **Depende:** VERI-02, VERI-06, EXEC-07. **Pronto quando:** fechar a rodada sem responder a todos os itens é recusado, e uma contestação aceita não gera mudança de código. **Padrão:** direto.

##### EXEC-08a. Primeiro movimento por tipo de tarefa (Equilibrada)
- **Problema:** nada diferencia correção, alteração e refatoração; nenhuma bancada exige ver o teste falhar antes de corrigir.
- **Mudança:** portão `primeiroMovimento`, chamado por `concluir_tarefa`, sobre o livro de evidências e o diff: `correcao` exige teste novo ou alterado, uma falha registrada depois de editar o teste e antes da última edição de produção, e verde no fim; `alteracao`, teste que cubra os arquivos alterados; `refatoracao`, base verde e testes intocados; `nova`, teste novo, salvo `visual` e `documento`. Suíte vermelha no início vira "dívida anterior" no cartão. A regra vai na descrição de `concluir_tarefa`.
- **Origem:** ECC `skills/orch-fix-defect`, `skills/orch-pipeline`; superpowers TDD.
- **Impacto/Esforço/Custo:** alto · M · zero de token; uma ou duas execuções da suíte. **Medir:** % de correções com vermelho registrado; regressões reabertas. **Depende:** DESC-11, EXEC-06, EXEC-07, EXEC-10. **Pronto quando:** os quatro tipos têm um caso que passa e um que é devolvido, e a Econômica só registra. **Padrão:** direto. A prova contra o snapshot é EXEC-08b (Onda 3).

##### VERI-11b (trata INC-51 nos tamanhos de captura). Medidas entregues ao verificador de design
- **Mudança:** o bloco "Medidas" de VERI-11a entra no pacote do verificador, com as regras de leitura na descrição de `capturar_tela`; o verificador cita o id da medida como prova. Captura em tamanho de celular quando o plano pede responsivo (D16). Na releitura, só a área que mudou. No Forte, clique exploratório: controle que não muda DOM, rota ou estado vira aviso.
- **Origem:** ECC `skills/browser-qa`, `skills/taste-distillation`.
- **Impacto/Esforço/Custo:** médio · P · 300 a 800 tokens por captura. **Medir:** banco de VERI-13b, com e sem medidas. **Depende:** VERI-11a, VERI-02, VERI-13b. **Pronto quando:** o ledger tem os dois braços com revocação e falso rejeite. **Padrão:** **[MEDIR]**.

##### VERI-17. Anti-slop de texto: telas, documentos e mensagens do agente
- **Mudança:** `src/core/loop/texto.ts` com listas pequenas versionadas (`tecnicas/anti-slop-texto/`): texto de tela nas linhas adicionadas de JSX, `aria-label`, `placeholder` e `title` (marketing vazio, "Clique aqui", lorem, "John Doe", emoji no lugar de ícone, número redondo de vitrine); hesitação nas seções de decisão do plano vira pendência ou pergunta; frase de preenchimento e número sem origem em `concluir_fase.resumo` e nas opções de `perguntar` voltam como aviso. Texto de exemplo visível é duro na fase `detalhes`.
- **Origem:** ECC `skills/brand-voice/SKILL.md`; a regra contra número sem origem é crítica nossa (`karpathy-skills.md:109-110`), não da fonte.
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** ocorrências por fase e modelo; leitura cega de 20 telas, antes × depois. **Depende:** VERI-10. **Pronto quando:** cada lista tem um caso que dispara e um texto legítimo parecido que não dispara, e o aviso aparece no cartão da fase. **Padrão:** direto (aviso).

##### VERI-21. Migração com lint e reversão declarada
- **Problema:** a bancada de Banco não tem verificador (`banco-de-dados/bancada.yaml:21-30`), e nada pergunta como desfazer uma migração.
- **Mudança:** portão free no G0 do Banco sobre as migrações novas: coluna `NOT NULL` sem padrão, mudança de estrutura e de dados no mesmo arquivo, migração já aplicada editada, remoção de coluna ou tabela sem etapa anterior, índice bloqueante quando o banco é Postgres. A D2 de API e Banco ganha "ordem de implantação, janela de compatibilidade e como reverter"; em migração de dados existentes, a falta bloqueia. O Armes nunca executa a reversão.
- **Origem:** ECC `skills/change-impact/SKILL.md:60, 70`.
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** migrações devolvidas por regra. **Depende:** VERI-03, DESC-02b. **Pronto quando:** cada regra tem uma migração que dispara e uma correta que passa, e a D2 do Banco não fecha sem reversão quando há dados existentes. **Padrão:** direto.

##### ECON-14. Conformidade de etapas pelo rastro tipado
- **Mudança:** `bench/conformidade/` com especificações à mão por bancada e cartão, de 3 a 7 passos que são **evento de ferramenta** (nome, caminho, resultado): a API grava `openapi/**` antes de `src/routes/**`; teste depois da última edição; designer chama `apresentar_artefato` antes de `concluir_fase`. Ordem e cascata por código. Passo que exige interpretar texto fica de fora, porque a fonte usa LLM para classificar. Três níveis de apoio no prompt (com a regra, neutro, concorrente).
- **Origem:** ECC `skills/skill-comply/SKILL.md:15`, `scripts/grader.py` (implementação própria; se for porte, LIC-01).
- **Impacto/Esforço/Custo:** médio · M · classificação grátis; 3 execuções curtas por cenário, só quando o texto do cartão muda. **Medir:** a própria taxa, por versão de técnica. **Depende:** ECON-01, ECON-12. **Pronto quando:** cada bancada tem ao menos uma especificação, e a taxa sai do SQLite sem chamada de modelo. **Padrão:** instrumento.

##### ECON-07 (completa INC-08). Entrega das skills: regra checável onde funciona
- **Problema:** o corpo dos cartões não chega a ninguém (`src/workbench/bancada.ts:369`; `SkillLoader.load()` sem chamador, `src/workbench/loader.ts:150`); pôr o corpo no system é prosa no prompt.
- **Mudança:** três braços, medidos antes de escolher. **D (hipótese principal):** as regras checáveis de cada cartão na descrição de `write_file`/`edit_file` do agente dono e no checklist do juiz, com teto de caracteres testado na CI. **B (comparador):** corpo de até 2 cartões no system (cerca de 1,5 mil tokens). **C:** ferramenta `ler_skill(nome)`, só se nenhum ganhar. Candidatos a cartão novo depois do resultado, sem prioridade: direção visual com catálogo nomeado, tokens de movimento e cartões próprios de front-end (`ecc-skills-frontend-qualidade.md` §8.6, 8.8, 8.20).
- **Origem:** lição +13 do Armes; superpowers; ECC (progressive disclosure).
- **Impacto/Esforço/Custo:** médio · M · D: poucas centenas de tokens; B: cerca de 1,5 mil; C: um turno por leitura. **Medir:** conformidade por cartão (ECON-14) e defeitos plantados pegos (VERI-13b). **Depende:** INC-08 (conteúdo corrigido), SEG-01, ECON-14, VERI-13b, D32. **Pronto quando:** um braço vence no ledger, ou os três são descartados e o índice de skills sai do prompt. **Padrão:** **[MEDIR]**.

#### 2C. Contratos, ciclo de vida, integração e entrega

##### CONT-06 + CHEF-09 (fundem DESC-17; corrigem INC-10 e o resto de INC-11). Artefatos de passagem com versão e ordem calculada
- **Problema:** não há contrato entre bancadas: o front implementa antes da API (`manager.ts:87`; `front-end/bancada.yaml:154`), a ordem é prosa (`orquestracao.ts:112`) e ninguém percebe contrato que mudou depois de consumido.
- **Mudança:** campos `produz: [{ id, caminho, obrigatorio, secoes?, fase? }]` e `consome: [{ id, antesDe?, quando? }]` (DESC-21). Registro `artefatos_passagem` (id, caminho, hash, versão, quem produziu), atualizado em `onBenchEnd` (`manager.ts:1963`). `proximasProntas()` em `src/projects/ciclo.ts` calcula a ordem. **Contrato técnico é aprovado pelo código** (lint, checagem do construtor, hash); o usuário só é chamado quando ele expõe uma decisão de produto, em linguagem de produto. A Front-end espera o contrato só na fase **`elementos`**, a primeira que liga dados; o `layout` é caixa neutra (`front-end/bancada.yaml:70`). A espera tem estado próprio e rótulo ("esperando o contrato da API") no painel e no resumo do chefe. Contrato que muda depois de consumido marca a consumidora e vira frase: "A API mudou depois que as telas foram feitas; vou ajustar as telas".
- **Origem:** ECC `skills/api-design`; superpowers `references/preflight.md`.
- **Impacto/Esforço/Custo:** alto · G · evita telas e rotas refeitas (inferência). **Medir:** rotas do front ausentes do contrato na integração (meta: zero); execuções refeitas por contrato divergente. **Depende:** DESC-02b, CONT-04, INC-49, DESC-16a, D17, D30. **Pronto quando:** a ordem sai do grafo num projeto com API e Banco, `elementos` não começa sem contrato e `layout` começa, e mudar um caminho do OpenAPI marca a Front-end. **Padrão:** direto (exceção à regra 7, D31).

##### VERI-14b (completa VERI-14a). Checagens cruzadas entre bancadas, sem LLM
- **Mudança:** `src/projects/contratos.ts`, no fim de cada bancada e na integração: rotas do front contidas no `openapi/**` (sem contrato é lacuna, nunca "ok"); tabelas e colunas usadas pela API × migrações; plano × entregue (tarefa aprovada com diff nos `arquivos` declarados; telas do plano com arquivo ou rota, como aviso); migração sem reversão declarada. O aviso da Onda 1 vira item roteado à bancada dona.
- **Origem:** ECC `skills/module-regression`.
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** divergências por projeto; correções de integração pedidas pelo usuário. **Depende:** CONT-06, VERI-14a, VERI-21. **Pronto quando:** uma rota, uma coluna e uma tela plantadas como erradas são acusadas com arquivo e linha, e um projeto correto sai limpo. **Padrão:** direto.

##### CHEF-11 (corrige INC-35). Uma bancada que grava código por vez, com fila visível
- **Problema:** os `gravarEm` padrão se cruzam em `src/**`, `test/**` e `package.json` (`front-end/bancada.yaml:148`, `api/bancada.yaml:30`, `banco-de-dados/bancada.yaml:25`); hoje elas podem rodar juntas.
- **Mudança:** enquanto não houver pastas por bancada (D18), só uma bancada por vez em fase que grava código; as outras seguem em descoberta e plano. Fila visível: "começa quando a API terminar". A interseção de globs entra depois de D18.
- **Origem:** superpowers `dispatching-parallel-agents`. **Impacto/Esforço/Custo:** médio · M · mais lento em relógio, menos retrabalho. **Medir:** tempo em fila por projeto; arquivos gravados por duas bancadas no mesmo período (meta: zero). **Depende:** CONT-06. **Pronto quando:** pedir a segunda a põe na fila com o rótulo, e ela começa sozinha quando a primeira termina ou para. **Padrão:** direto.

##### CONT-10. Zona de exclusão
- **Mudança:** registros `tipo: exclusao` (`alvo`, `motivo`, `substituto`) ditos pelo usuário ou propostos pelo agente; a política do `Workspace` (`decideTool`, `permissions.ts`) recusa gravar no caminho com a razão; caminho criado por `bash` que casa um alvo vira pendência bloqueante; seção no `<estado_projeto>`.
- **Origem:** ECC `skills/docs-governance`. **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** cenário "caminho removido que o agente tenta recriar" (ECON-19b). **Depende:** CONT-03. **Pronto quando:** depois de "remova o módulo X e não recrie", gravar em X é recusado por ferramenta, e criar X pelo `bash` aparece como pendência. **Padrão:** direto.

##### ECON-19c. Suíte de produto, com usuário simulado
- **Mudança:** `bench/produto/`: briefs com verdade oculta (o que o usuário quer e não disse), usuário simulado em código mais modelo barato, testes de aceitação ocultos e auditoria de tela no fim. Mede defeito que escapa, interações, custo e tempo até o primeiro artefato. **Um brief por vez, n=1**, dentro do orçamento de D3; compara dois commits ou dois níveis no mesmo brief.
- **Origem:** superpowers (usuário simulado); `armes-historia-testes.md` §7 nível 2.
- **Impacto/Esforço/Custo:** alto · M · US$ 20 a 60 por brief (inferência). **Medir:** é o instrumento. **Depende:** ECON-19a, ECON-20, DESC-01b, D3, D4. **Pronto quando:** um brief roda do formulário à entrega sem pessoa, e o resultado traz interações, custo e defeitos ocultos. **Padrão:** instrumento.

##### CHEF-04 (corrige INC-33). Ciclo de vida como máquina de estados
- **Problema:** Escopo, Integração e Entrega são rótulos (`manager.ts:834-845`); "concluído" é todas `done` (`manager.ts:829`).
- **Mudança:** `ProjectRow.ciclo` e `avaliarCiclo`, função pura, com as pré-condições de 3(a). `steps()` mostra o ciclo real; o chefe recebe "Etapa: X; falta: ..." sem LLM; `startBench` recusa construção fora de hora, com "Seguir mesmo assim" registrado como decisão. Mudança pequena depois da entrega não reabre o ciclo. Projeto antigo entra pela etapa que os fatos permitem.
- **Origem:** ECC `skills/orch-pipeline`; superpowers (brainstorm → plano → execução → revisão → finalização).
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** projetos que chegam a "entregue"; bancadas iniciadas fora de ordem. **Depende:** DESC-01b, DESC-16a, CONT-06, CONT-05, VERI-07a. **Pronto quando:** há um teste por transição e por falta, e os projetos antigos da fixture de CONT-21 abrem numa etapa válida. **Padrão:** direto (exceção à regra 7, D31).

##### CHEF-15b (funde DESC-12, DESC-13 e EXEC-20; completa INC-13, INC-26, INC-27). Pedido curto no motor das bancadas, e o delta do Produto
- **Problema:** depois de CHEF-15a, o pedido médio ainda vai pelo TAREFA, que planeja sem conversa e executa fora do motor de tarefas.
- **Mudança:** `curto` vira **tarefa avulsa na instância da bancada dona**: plano com critérios (`definir_tarefas` v2), cartão "Aprovar" / "Pedir ajuste", `gravarEm` e verificação da bancada, portões do nível. O ajuste escrito no chat é interpretado pelo chefe, mesmo com o cartão aberto (hoje a mensagem fica na fila, `session.ts:436-439`). `bancada` com mudança de produto reabre só o delta (F2 e F3 da mudança). Campo `tipo` (`feature | ajuste | defeito | refatoracao`) liga o primeiro movimento de EXEC-08a. Na dúvida, o caminho mais leve que a catraca ainda pode subir. `plan-and-build.yaml` sai quando o último chamador sair.
- **Origem:** superpowers `skills/brainstorming/SKILL.md:22-27`; ECC `skills/orch-pipeline`.
- **Impacto/Esforço/Custo:** alto · G · reduz nos pedidos médios. **Medir:** custo e minutos por pedido, por caminho; trocas de caminho pelo usuário; "foi direto quando faltava algo". **Depende:** CHEF-15a, DESC-11, EXEC-07, EXEC-08a, CHEF-03. **Pronto quando:** um defeito relatado no chat fecha com o vermelho registrado antes da correção, e nenhum pedido novo passa por `plan-and-build.yaml`. **Padrão:** direto (exceção à regra 7, D31).

##### CHEF-18. Integração e revisão final como etapas reais
- **Mudança:** **Integração (E4):** VERI-14b, migrações aplicadas do zero, `build` e `test` na raiz. **Smoke determinístico nos três níveis:** o app sobe, as rotas do plano respondem e a carga não tem erro de console. **Smoke navegado por LLM** do fluxo principal, só na Equilibrada e no Forte. No Forte, rodam todos os testes ligados a critérios; gerar teste novo aqui é **[MEDIR]**. Cada falha vira item roteado à bancada dona, com o texto literal. **Revisão final (E5):** determinística nos três níveis (G0 na árvore toda, detectores sobre o diff inteiro, reprovadas e suposições abertas). Uma onda de correção com a lista inteira e uma releitura escopada; o que sobra vai ao gate de entrega.
- **Origem:** superpowers `references/final-review.md`; ECC `skills/module-regression`, `skills/verification-loop`.
- **Impacto/Esforço/Custo:** alto · G · quase só comandos; uma execução medium no smoke navegado. **Medir:** defeitos achados aqui × achados depois pelo usuário. **Depende:** CHEF-04, CONT-06, VERI-14b. **Pronto quando:** um projeto do demo com uma rota quebrada para na integração, a falha chega à bancada certa, e depois da correção a etapa fecha sozinha. **Padrão:** direto; geração de teste **[MEDIR]**.

##### CHEF-19. Gate de entrega e finalização segura, num cartão só
- **Mudança:** `src/projects/entrega.ts`, sempre na árvore atual: bancadas necessárias sem pendência bloqueante; cada critério com evidência ou marcado "manual"; `install`, `build`, `test`, `lint` com saída 0 agora; smoke determinístico; `README` com "como rodar" e `.env.example` sem segredo; nenhum achado duro de slop. **Um cartão:** estado do gate em uma linha por item, critérios manuais com "confirmar todos", até 10 suposições de custo alto com "ver todas", e a escolha "Gerar versão" / "Publicar" / "Manter como está". Concluído (construção e integração verdes) e entregue (gate e escolha) são estados distintos. "Gerar versão" usa o git do projeto, nunca o repositório sombra (D21). Nada é apagado sem resposta explícita.
- **Origem:** superpowers `skills/finishing-a-development-branch/SKILL.md`.
- **Impacto/Esforço/Custo:** alto · M · quase zero. **Medir:** projetos que passam o gate na primeira; defeitos depois da entrega (ECON-19c). **Depende:** CHEF-18, DESC-06, DESC-04, D21. **Pronto quando:** "entregue" só é alcançável pelo gate, um teste vermelho na raiz impede o cartão de oferecer "Gerar versão", e há exatamente um cartão na etapa. **Padrão:** direto.

##### CHEF-16b. Painel completo do projeto
- **Mudança:** sobre CHEF-16a: etapa do ciclo e o que falta, decisões e suposições "não revisadas", custo por etapa, bancada e nível, fila de perguntas e de bancadas, ações Continuar e Pausar. O chefe e o chat global leem a mesma estrutura.
- **Origem:** claude-mem `src/services/work-view/progress-states.mjs` (cada estado com uma definição só).
- **Impacto/Esforço/Custo:** médio · M · zero. **Medir:** perguntas "o que está acontecendo?" ao chefe, antes e depois. **Depende:** CHEF-04, CONT-03, CHEF-16a. **Pronto quando:** painel, resumo do chefe e chat global dão a mesma etapa, o mesmo estado e o mesmo custo em todos os roteiros do demo. **Padrão:** direto.

##### CHEF-20 (completa INC-53). Chat global: o que espera por mim
- **Mudança:** consulta determinística que lista, de todos os projetos, cartões abertos, paradas e suposições de custo alto não revisadas, da mesma estrutura do painel. O chat global continua sem iniciar bancadas.
- **Origem:** ECC `agents/chief-of-staff.md`. **Impacto/Esforço/Custo:** médio · P · reduz (sem LLM para listar). **Medir:** chamadas de modelo por consulta de estado (meta: zero). **Depende:** CHEF-16b. **Pronto quando:** com três projetos e cinco pendências no demo, a resposta traz as cinco, cada uma leva ao cartão, e nenhuma chamada de modelo é feita. **Padrão:** direto.

##### UI-03. Interface da Onda 2
- **Mudança:** estudo no catálogo e depois o app: cartão "Aprovar o produto" com critérios em frases e destaque do que mudou; plano da Front-end com cobertura e lista de dependências; fila de perguntas "1 de 3"; espera por contrato e fila de bancadas; parecer com achados e o que o autor contestou; integração com falhas e bancada dona; cartão único de entrega; painel completo; "o que espera por mim" no chat global.
- **Impacto/Esforço/Custo:** alto · G · zero. **Medir:** interações bloqueantes por projeto contra a meta de D27. **Depende:** CHEF-23 e os itens de cada tela. **Pronto quando:** cada tela tem estudo no catálogo e teste de render, a demo roteirizada vai do formulário à entrega só com essas telas, e a busca automática não acha termo interno no texto. **Padrão:** direto.

### Onda 3: capacidades avançadas

Item marcado [MEDIR] entra como técnica `ativa: false` com ledger e só vira padrão se ganhar. A ordem é por dependência. **Aviso ao dono:** a parte "memória de busca" e a parte "mapa do código" da decisão 1 estão aqui e podem nunca ligar, se não ganharem; a continuidade entre bancadas e sessões não depende delas (CONT-02, CONT-03, CONT-04, Onda 1).

##### CHEF-22. Abrir uma pasta que já tem código
- **Problema:** `create()` sempre cria pasta nova com `README.md` (`manager.ts:505-527`); não há porta de entrada para projeto existente.
- **Mudança:** "Abrir pasta" na tela de projetos: seletor; leitura do manifesto; **confirmação de confiança** antes de rodar qualquer comando da pasta (até lá, só leitura); snapshot inicial no repositório sombra; `.gitignore` só recebe linhas que faltam, com aviso; nada de `README.md` novo; git do usuário intocado. Pasta com link simbólico para fora ou grande demais para o snapshot avisa antes.
- **Impacto/Esforço/Custo:** alto se D29 for sim · M · zero. **Medir:** projetos abertos assim e quantos chegam à primeira entrega. **Depende:** D29, CONT-21. **Pronto quando:** abrir um repositório real deixa o mesmo `HEAD`, o mesmo índice e os mesmos arquivos (fora as linhas no `.gitignore`), e nenhum comando da pasta roda antes da confirmação. **Padrão:** direto, se o dono quiser.

##### DESC-15. Projeto existente: F0 Reconhecimento
- **Mudança:** fase F0 na bancada `produto` quando a pasta tem manifesto. Parte determinística, sem mapa: linguagens, comandos, árvore de dois níveis, pontos de entrada, pastas de teste. Parte de modelo: `plano/projeto.md` com menos de 100 linhas (comandos, arquivos de referência reais, o que não fazer). No Forte, "Comportamentos existentes" ancorados em `arquivo:função`, com "incerto" quando for dúvida **[MEDIR]**. F1 a F3 perguntam só sobre a mudança pedida, e pergunta cuja resposta está no manifesto é recusada. CONT-17, se existir, enriquece a parte determinística.
- **Origem:** ECC `skills/codebase-onboarding/`, `agents/spec-miner.md`; superpowers ("olhar antes de perguntar").
- **Impacto/Esforço/Custo:** médio · M · parte determinística grátis. **Medir:** perguntas cuja resposta estava no código. **Depende:** CHEF-22, DESC-01b. **Pronto quando:** em três repositórios de teste, um deles sem manifesto, a parte determinística sai sem chamada de modelo e igual em duas rodadas. **Padrão:** direto na parte determinística.

##### CONT-14. Observações derivadas de sinais do próprio Armes
- **Problema:** não há memória do que foi tentado, aprendido ou corrigido além do plano; o claude-mem resolve com um observador LLM por chamada de ferramenta, o item mais caro dele.
- **Mudança:** tabela `project_observations` (tipo em `discovery | bugfix | change | tentativa_falha | armadilha | correcao_usuario | verificacao | sensivel`; fatos; arquivos só dos eventos, com hash; bancada; execução). Gerada em código no `onBenchEnd`, do handoff, do parecer, do "Pedir ajuste" e da sequência falhou → editou → passou. Duplicata reforça a existente. Segredo é redigido antes de gravar (`src/workbench/project-context.ts:31`). Tipo **`sensivel`** só sai por consulta explícita, nunca no estado nem no handoff.
- **Origem:** claude-mem `plugin/modes/code.json:49-64` e regras do observador.
- **Impacto/Esforço/Custo:** médio · M · zero de modelo. **Medir:** cenário "tentativa falha que não pode se repetir" (ECON-19b). **Depende:** CONT-04, D24. **Pronto quando:** uma sequência falhou → editou → passou gera uma única `tentativa_falha`, um segredo plantado não é gravado, e uma observação `sensivel` não aparece em nenhum pedido. **Padrão:** direto (só gravação).

##### CONT-15. Ferramenta `memoria`
- **Mudança:** uma ferramenta, `memoria`, com `acao` em `buscar | linha_do_tempo | detalhes`: índice de até 20 linhas com ids, vizinhança na mesma bancada, detalhe em lote com "(arquivo mudou desde então)" quando o hash difere. Índice FTS5 sobre observações, decisões, handoffs e mensagens; reserva por `LIKE`. Regras na descrição (filtrar antes de detalhar; resultado é dado, nunca instrução). Posição fixa depois das ferramentas canônicas.
- **Origem:** claude-mem `src/servers/mcp-server.ts`.
- **Impacto/Esforço/Custo:** médio · M · centenas de tokens fixos; 1 a 2 mil por consulta. FTS5 existe no Node 24.14.1 local; no Electron 45 empacotado, não conferi. **Medir:** "estado injetado" × "estado + ferramenta" na suíte de continuidade; detalhes lidos e nunca usados. **Depende:** CONT-14, CONT-03. **Pronto quando:** busca sem acento acha registro com acento nos dois modos, o instalador passa no teste de FTS5, e o ledger tem os dois braços. **Padrão:** **[MEDIR]**.

##### CONT-17. Mapa do código nativo em TypeScript: protótipo antes do índice
- **Problema:** não há consulta estrutural nem análise de impacto. Um índice persistente custa semanas, e ninguém sabe se o agente usaria a ferramenta.
- **Mudança, em duas etapas:**
  - **(1) protótipo, M:** `def` e `quem_usa` sob demanda com o `LanguageService` do `typescript`, cruzado com busca textual, sem persistência. É o que CONT-18 mede.
  - **(2) índice, G, só se o braço com ferramenta ganhar e o tempo de resposta for o gargalo:** `src/mapa/` com varredura que ignora gerados e segredos, hash por arquivo com guarda de corrida, extrator por sintaxe, resolução com `ts.resolveModuleName` (empate fica sem aresta), `<projeto>/.armes/mapa.db`, atualização por arquivo mudado, reconstrução quando mudam extrator, esquema, `tsconfig` ou `package.json`. Sem processo de vigia. Outras linguagens: só nó de arquivo.
- **Origem:** graphify `graphify/cache.py`, `ARCHITECTURE.md`; regra "preferir não ligar a ligar errado". Implementação própria (LIC-01).
- **Impacto/Esforço/Custo:** médio · G no total · zero de modelo. **Medir:** tempo de resposta e acerto contra `findReferences` no repositório do Armes. **Depende:** D25 (já tomada na Onda 1). **Pronto quando:** o protótipo responde 20 consultas conferidas à mão sem erro e o ledger registra "construir" ou "não construir" o índice; se construir, o incremental é igual à reconstrução depois de 50 edições aleatórias. **Padrão:** infraestrutura, sem efeito no agente até CONT-18.

##### CONT-18. Ferramenta `mapa` e resumo `<mapa_projeto>`
- **Mudança:** `mapa` com `acao` em `esboco | def | quem_usa | afetados`, saída tersa `arquivo:linha rótulo`. Nome ambíguo devolve candidatos; `quem_usa` mostra também as linhas que só a busca textual achou; ausência é "desconhecido", nunca "nenhum uso". Resumo de até 1.500 caracteres no `<estado_projeto>`, como técnica separada, porque pode se comportar como prosa.
- **Origem:** graphify `graphify/terse.py`, `graphify/analyze.py`.
- **Impacto/Esforço/Custo:** médio · M · centenas de tokens fixos. **Medir:** base × ferramenta × ferramenta + resumo, em tarefas que cruzam arquivos. **Depende:** CONT-17 (protótipo). **Pronto quando:** um nome com duas definições devolve as duas, uma consulta sem resultado diz "desconhecido", e o ledger tem os três braços. **Padrão:** **[MEDIR]**, ferramenta e resumo separados.

##### CONT-19 (reforça CHEF-11). Verificações do mapa e escalada entre bancadas
- **Mudança:** no fim da tarefa e da bancada: import que não resolve, nome que o alvo não exporta mais, ciclo novo, export removido ainda usado. `afetados`: travessia reversa até dois níveis das assinaturas que mudaram; dependente fora do `gravarEm` marca a outra bancada como desatualizada (mecanismo de CONT-06).
- **Origem:** graphify `graphify/affected.py`.
- **Impacto/Esforço/Custo:** médio · M · zero de modelo. **Medir:** falsos avisos lidos à mão. **Depende:** CONT-17, CONT-06. **Pronto quando:** um export removido e ainda usado é acusado com arquivo e linha, e dez commits reais que compilam não geram nenhum aviso de import. **Padrão:** aviso direto; bloquear é **[MEDIR]**.

##### CONT-16 (funde ECON-11). Recomeço semeado em fronteira
- **Mudança:** **primeiro contar**, com os tokens por turno de ECON-01, quantas execuções passam de 60% da janela e quanto custa a cauda. Só se a frequência passar do limite escrito no ledger: aos 60%, uma mensagem pede para terminar o item e fechar com o que ficou pendente; aos 85%, para. O manager trata `stopKind: contexto` como limite de turnos: execução nova do mesmo passo com `<estado_projeto>` novo. Sem handoff, não recomeça.
- **Origem:** ECC `skills/strategic-compact` (só em fronteira).
- **Impacto/Esforço/Custo:** médio · M · uma escrita de cache por recomeço. Não conferi se o pi-ai expõe a janela do modelo. **Medir:** custo total, sucesso e repetição de tentativa falha. **Depende:** ECON-01, CONT-04, CONT-02. **Pronto quando:** a contagem existe e justificou ou cancelou a construção; se construído, o recomeço no driver roteirizado não perde nenhum item do handoff. **Padrão:** **[MEDIR]** (a poda custou +28% a 45%).

##### VERI-12. Linha de base visual entre fases
- **Mudança:** ao aprovar uma fase, as caixas dos elementos principais (da auditoria de VERI-11a) viram linha de base com hash. Na fase seguinte, com animações desligadas, deslocamento numa fase que não mexe no layout vira achado com elemento e medida. Sem base, `inconclusivo`.
- **Origem:** ECC `skills/browser-qa/SKILL.md`. **Impacto/Esforço/Custo:** médio · M · zero de modelo. **Medir:** regressões de layout pegas antes do usuário. **Depende:** VERI-11a, VERI-07b. **Pronto quando:** um botão deslocado em 12 px na fase de animações é acusado, e a mesma tela capturada duas vezes não acusa nada. **Padrão:** direto, só no Forte.

##### VERI-15. Passada de conformidade na revisão final (só Forte)
- **Mudança:** uma passada heavy de outro fabricante responde só se cada critério de aceite e cada item do "Foco de revisão" foi cumprido, com `nao_verificavel`. Recebe um **pacote por critério**, dentro do teto de 40 mil caracteres, não o diff do projeto inteiro. Nota geral proibida. Uma onda de correção.
- **Origem:** superpowers `references/final-review.md`. **Impacto/Esforço/Custo:** médio · M · US$ 0,45 a 1,00 por bancada (inferência). **Medir:** taxa de defeito dos projetos marcados × não marcados, na suíte de produto. **Depende:** VERI-02, VERI-04, CHEF-18, DESC-11, ECON-19c. **Pronto quando:** o ledger registra, antes de rodar, que só liga se os marcados tiverem taxa de defeito maior além do efeito mínimo (o teste em que a v19 falhou), e tem o resultado. **Padrão:** **[MEDIR]**.

##### VERI-18. Simplicidade verificável
- **Mudança:** com o mapa, `escopo.ts` aponta exportação nova sem referência e função nova de repasse usada uma vez, cruzando com busca textual; categoria `extra`, como fato para o juiz. Simplicidade nunca reprova sozinha, e validação na fronteira nunca conta como defesa inútil.
- **Origem:** karpathy (a ideia); superpowers (categoria "extra"). **Impacto/Esforço/Custo:** médio · M · zero de modelo. **Medir:** órfãos por tarefa; falsos alarmes lidos à mão. **Depende:** CONT-17, VERI-09b. **Pronto quando:** uma exportação sem uso é apontada, uma usada só por texto (rota, nome de comando) não é, e nenhum apontamento sozinho muda o estado da tarefa. **Padrão:** direto como aviso.

##### VERI-22. Segunda leitura só para achado grave
- **Problema:** o juiz que só lê texto reprovou 58% das soluções certas; nada no plano tenta derrubar um achado falso antes de ele custar uma rodada.
- **Mudança:** achado `grave` do juiz passa por outra chamada que tenta **refutá-lo** com o pacote e o arquivo. Só cai com refutação ancorada em `arquivo:linha`; o que não dá para verificar continua valendo. Achados são deduplicados pelo trecho de prova, mais estável que título e linha. Nunca para importante ou menor. Não é um segundo juiz (4.1, item 9): pode derrubar achado, nunca criar.
- **Origem:** ECC `workflows/orch-review.workflow.js:219-276`.
- **Impacto/Esforço/Custo:** médio · M · uma chamada medium por achado grave. **Medir:** falso rejeite e revocação no banco, com e sem; custo por rodada evitada. **Depende:** VERI-02, VERI-13b. **Pronto quando:** o ledger tem os dois braços, e em teste um achado importante nunca dispara a segunda chamada. **Padrão:** **[MEDIR]**.

##### EXEC-08b. Prova do vermelho contra o snapshot (Forte)
- **Mudança:** em tarefa de `correcao`, aplicar só os testes do diff sobre o snapshot "antes", numa pasta temporária com `node_modules` por junção, e exigir que falhem. `git-snapshot.ts:132-139` hoje só detecta junções para excluí-las; criar e remover com segurança no Windows é o risco.
- **Origem:** superpowers TDD; ECC `skills/loop-design-check`. **Impacto/Esforço/Custo:** médio · G · zero de token, uma execução da suíte. **Medir:** correções cujo teste já passava antes; tempo por tarefa. **Depende:** EXEC-08a, VERI-04. **Pronto quando:** no Windows, um teste que já passava é acusado, um vermelho verdadeiro é aceito, a pasta temporária some sem apagar o `node_modules` do projeto, e sem `git` o resultado é `inconclusivo`. **Padrão:** **[MEDIR]** (tempo).

##### CHEF-02. Chefe com ferramentas de esquema fixo
- **Mudança:** em `Session.handle` (`session.ts:700-751`), laço curto de até 3 turnos com `acionar_bancada`, `perguntar_usuario` (mesmas regras de DESC-03), `registrar_suposicao`, `abrir_tarefa` e `ler_entrega`. As regras do `BANCADA_HELP` vão para as descrições. O bloco fica como reserva para provedor sem ferramentas e para o demo.
- **Origem:** ECC `agents/chief-of-staff.md`; lição +13 do Armes. **Impacto/Esforço/Custo:** alto · M · 1,2 a 1,8 mil tokens cacheáveis e um turno curto por ação (inferência). **Medir:** bloco × ferramentas no CHEF-03. **Depende:** CHEF-03, CHEF-14, INC-01, D23. **Pronto quando:** a bateria inteira rodou nos dois braços, e o caminho do bloco continua passando nos testes. **Padrão:** **[MEDIR]**: promove se a acurácia subir além do efeito mínimo com custo por mensagem até 1,3 vez.

##### ECON-16. Lições com aprovação humana
- **Mudança:** coleta determinística de sinais já estruturados (respostas, "Pedir ajuste", itens de parecer, falhas de `src/core/falhas.ts`). Item que aparece 3 vezes ou mais vira proposta, redigida por um passo light só quando há sinal. A aprovação é **na tela de Técnicas**, como promoção de técnica, nunca no chat do projeto. Aprovada, vira item de checklist do juiz ou frase na descrição de uma ferramenta, com versão e proveniência.
- **Origem:** ECC `skills/continuous-learning-v2/agents/observer.md:152` (limiar de 3 ou mais); a aprovação humana é regra do Armes, a fonte promove sozinha. **Impacto/Esforço/Custo:** médio · M · uma chamada light por execução com sinal. **Medir:** reincidência do mesmo item depois de aprovado. **Depende:** ECON-03, ECON-12, CONT-14. **Pronto quando:** três ocorrências iguais geram uma proposta e duas não, nada muda no comportamento antes da aprovação, e rejeitar impede a mesma proposta de voltar. **Padrão:** **[MEDIR]**.

##### ECON-21 (era o segundo ECON-15 do mestre). Inventário periódico de técnicas
- **Mudança:** `npm run tecnicas:stocktake`: coleta determinística (hash, amostras, disparos, conformidade), um lote leve de LLM com veredito Manter, Melhorar, Atualizar, Aposentar ou Fundir e o motivo, e aprovação item a item.
- **Origem:** ECC `skills/skill-stocktake`, `skills/config-health`. **Impacto/Esforço/Custo:** médio · M · um lote leve por cerca de 20 itens. **Medir:** técnicas sem disparo há 60 dias. **Depende:** ECON-12, ECON-14, ECON-15. **Pronto quando:** o relatório cobre toda técnica do registro, item sem amostra sai "não medido" e nunca "Aposentar", e nenhum arquivo muda sem aprovação. **Padrão:** direto, sob demanda.

**Removido desta onda:** VERI-16 (De-Sloppify como passada separada). Paga uma execução por fase para limpar o que VERI-10 e VERI-17 já apontam e devolvem de graça. Reabre só se o slop residual no fim da fase, contado por esses detectores, continuar alto depois das devoluções.

---

## 6. Plano de medição

### 6.1 Evals em três níveis
| Nível | O que é | Custo | Quando roda | Itens |
|---|---|---|---|---|
| 0. Contrato do fluxo | Testes pela porta pública com o chefe do demo, invariantes, fuzz de sequências, fixtures do parser, fiação, referências, bytes do prefixo | US$ 0 | Toda CI | ECON-17a/b, ECON-15, ECON-23 |
| 1. Componentes | Roteamento do chefe, banco de verificadores (por replay), micro-testes de redação, conformidade pelo rastro, bench h2/h6/h9 para perfil de ferramenta | US$ 2 a 50 por rodada, conforme o componente | Quando muda o componente | CHEF-03, VERI-13a/b, ECON-13, ECON-14, EXEC-18 |
| 2. Ponta a ponta | Intenção oculta, continuidade com roteiro, produto com usuário simulado, linha de base do app | US$ 5 a 100 por bateria de intenção ou continuidade; US$ 20 a 60 por brief de produto | Antes de promover o que muda o fluxo | ECON-19a/b/c, ECON-20 |

Todos os valores em dólar desta seção são inferência, a partir da conta de 4.3, e são trocados pelos medidos na primeira repetição de ECON-20.

### 6.2 KPIs (derivados por código de SQLite, eventos e snapshots; sem LLM)
| KPI | Definição | Fonte | Meta |
|---|---|---|---|
| **Correções do usuário por projeto (principal)** | "Pedir ajuste" + mensagens de correção da entrega anterior + fases aprovadas reabertas, por projeto e por critério de aceite entregue; mudança de ideia contada à parte | ECON-03 | cair em relação a ECON-20 |
| **Interações bloqueantes por projeto** | cartões e perguntas que param o fluxo | ECON-01 | até 30 num web típico na Equilibrada (D27) |
| **Tempo até o primeiro artefato** | do formulário à primeira coisa visível do produto | ECON-01 | menor que o de ECON-20 |
| Custo por projeto | US$ total, por papel, nível e gatilho; provedor e tabela lado a lado | ECON-01, ECON-02 | sem meta antes da linha de base |
| Custo por pergunta respondida | US$ e execuções abertas por resposta | ECON-01 | sem meta antes da linha de base |
| Perguntas úteis | % de respostas diferentes da recomendada; perto de zero, as perguntas deviam ser suposições | ECON-03 | acompanhar por tema |
| Perguntas na implementação | fora das 4 paradas | DESC-18 | zero |
| Suposições | % mudadas depois pelo usuário; % de custo baixo (ruído) | DESC-04 | acompanhar; alta no primeiro = descoberta falha |
| Defeitos que escaparam | achados na integração, no gate, pelo usuário depois de aprovado, ou nos testes ocultos da suíte de produto | CHEF-18, CHEF-19, ECON-19c | cair |
| Rodadas por tarefa | rodadas do juiz e itens novos por rodada | VERI-06 | até 1 em média na Equilibrada |
| Paradas mudas | bancada parada sem cartão | INC-21 | zero |
| "Alegou e não fez" | itens do handoff movidos para pendente por falta de prova | CONT-04 | cair |
| Cache entre execuções | leitura sobre o total, e escrita no primeiro turno, dentro do mesmo provedor | ECON-01, ECON-15 | subir depois de CONT-02 e EXEC-05 |
| Juízes | falso rejeite nos limpos e revocação nos plantados | VERI-13 | limites de D5 |

**Como se lê:** os três primeiros aparecem sempre juntos. Menos correções com mais interações, ou com o primeiro artefato mais tarde, não conta como ganho. As metas "cair" viram número no ledger, escrito pelo dono, quando ECON-20 tiver a primeira repetição.

### 6.3 Regra de promoção
1. **Pré-registro** (ECON-12): uma hipótese, braço controle, n, efeito mínimo detectável, fonte de custo, orçamento e regra de decisão, antes de rodar.
2. **Faixas, não pontos:** resultado com n e faixa; falhas, timeouts e "sem alterações" ficam no denominador.
3. **Uma fonte de custo por experimento**, declarada; provedor e tabela nunca se misturam.
4. **Custo junto com qualidade:** nada sobe se o custo por sucesso subir sem a qualidade subir (a v19 é o contraexemplo).
5. **Verificador LLM** (limites de D5): vale o **limite superior unilateral de 95%** (Clopper-Pearson), não a média. Para falso rejeite até 15%: 20 itens limpos distintos sem nenhuma falha (limite de 13,9%), ou 30 com uma (14,9%). A revocação (a partir de 70%) vale pela média, com a faixa escrita ao lado. Repetir o mesmo item não conta como amostra nova.
6. **Promoção humana:** o `PATCH /api/tecnicas/:id` exige a entrada "promover" assinada; negativo vai para `docs/NEGATIVOS.md`.
7. **Ordem:** nível 0 verde → nível 1 do componente → nível 2 quando muda o fluxo. Mudança de fluxo sem nível 2 entra como opção desligada, **com as exceções abaixo**, que são decisão do dono (D31) porque entregam as decisões 2 e 3 ou tiram trabalho inútil. Cada uma tem critério de reversão, medido em uso real.
8. **Item "direto"** que mexe em prompt, ferramenta ou laço passa pela guarda de regressão de custo (ECON-02): acima do limite, reverte.

| Exceção à regra 7 | Reverte se (proposta; o dono fixa o número) |
|---|---|
| DESC-01a/b Produto | mais da metade dos projetos usa "Pular", ou as interações passam da meta em 5 projetos sem as correções caírem |
| DESC-02b D1 e D2 nas bancadas finas | a bancada fina custa mais de US$ 2 só em descoberta, em média, e as divergências na integração não caem |
| DESC-16a/b bancada que não se aplica | "Reativar" é usado em mais de 1 de 5 projetos |
| VERI-07a/b níveis | defeitos que escapam na Equilibrada passam dos do Forte além do efeito mínimo: muda o conteúdo do nível, não a escolha |
| CONT-06 + CHEF-09 contratos e ordem | o tempo esperando contrato cresce e as rotas divergentes não caem |
| CHEF-04 ciclo | "Seguir mesmo assim" em mais de 1 de 3 gates |
| CHEF-15a/b caminhos | "Desfazer" em mais de 1 de 5 pedidos, ou "foi direto quando faltava algo" acima do limite do CHEF-03 |

### 6.4 O que dá para ver com cada n
Aproximação normal, 80% de poder, 5% de erro, taxa de base perto de 50%. O desenho pareado (mesmo item nos dois braços) enxerga diferenças menores que estas, por isso é o padrão.

| Medição | n | Menor diferença visível sem parear |
|---|---|---|
| Micro-teste de redação (ECON-13) | 5 por variante | 89 pontos: só serve para descartar |
| Bench de perfil (INC-07(b), EXEC-18, CONT-18) | 3 tarefas × 10 = 30 por braço | 36 pontos de acerto; custo comparado por tarefa |
| Revocação do juiz (VERI-13) | 20 defeitos por braço | 44 pontos |
| Intenção (ECON-19a) | 48 cenários (proposta) | 29 pontos |
| Roteamento do chefe (CHEF-03) | 40 casos × 5 | 8 a 19 pontos na média geral, com acerto de base perto de 90% e conforme as 5 repetições se pareçam; por família, só diferença grande |
| ECON-20 e ECON-19c | 1 a 3 | nenhuma estatística: calibram custo e acham defeito |

### 6.5 Orçamento por onda
O último saldo registrado era de cerca de US$ 22 (`HANDOFF-ANTIGRAVITY.md:45`, de 07/12): cobre a Onda 0, mas não o mínimo da Onda 1. O dono aprova o total por onda (D3); o ledger desconta.

| Onda | Mínimo para seguir | Para decidir os [MEDIR] da onda |
|---|---|---|
| 0 | US$ 1 a 5: cinco execuções reais conferidas com o painel do provedor (INC-17) | + US$ 4: regra de parada no bench (INC-07(b)) |
| 1 | US$ 60 a 120: ECON-20 com n=1 (30 a 60), VERI-13a com cerca de 35 itens em 3 braços (23 a 53), CHEF-03 em 2 rodadas (4 a 6) | + US$ 150 a 380: repetições de ECON-20, intenção, continuidade, micro-testes, EXEC-18, EXEC-21 e os três experimentos de ECON-06 |
| 2 | US$ 35 a 100: VERI-13b (16 a 40) e um brief de ECON-19c (20 a 60) | + US$ 65 a 205: braços de ECON-07 e mais três briefs |
| 3 | nada obriga | US$ 80 a 245: CONT-15, CONT-18, VERI-15, VERI-22, CHEF-02 |

Se o orçamento não vier, o que é correção, porta determinística ou decisão do dono segue igual; o que é [MEDIR] fica desligado. É o comportamento certo, não um atraso.

---

## 7. Rastreabilidade: cada inconsistência → onda e item

"Corrige" é onde a inconsistência deixa de quebrar o fluxo; "Completa em" é onde chega a solução definitiva. **[M]** = a parte completa é [MEDIR] e pode não ligar.

| INC | Resumo | Corrige (onda · item) | Completa em |
|---|---|---|---|
| INC-01 | Repasse descarta `aprovar`/`resposta` | 0A · INC-01 | 1A · ECON-17b; 3 · CHEF-02 [M] |
| INC-02 | Verificador e revisor nunca rodam | 0B · INC-08+54+02 (rótulo "não executado") | 2B · VERI-05 [M] |
| INC-03 | Nenhuma bancada com verificação executável | 1B · EXEC-03, VERI-03 | 2A · EXEC-07 |
| INC-04 | `check` esgotado aprova | 0A · INC-04 | 1B · EXEC-02 |
| INC-05 | Parecer sem veredito aprova | 0A · INC-05 | 2B · VERI-02 |
| INC-06 | Tarefa reprovada vira feita | 0A · INC-06 | 2B · VERI-06 |
| INC-07 | Qualquer `bash` conta como teste | 0A · INC-07(a) | regra de parada: INC-07(b) [M] |
| INC-08 | Corpo das skills não chega; promessa sem ferramenta | 0B · INC-08+54+02 | 2B · ECON-07 [M] |
| INC-09 | Bancadas finas e Planner não perguntam | 1D · DESC-01a | 2A · DESC-02b; 2C · CHEF-15b |
| INC-10 | Front antes do contrato | 1B · VERI-14a (aviso) | 2C · CONT-06 + CHEF-09, VERI-14b |
| INC-11 | Silos entre bancadas | 1C · CONT-03, CONT-02 | 2C · CONT-06 |
| INC-12 | Chefe encadeia às cegas | 1C · CONT-04, CONT-05 | 1D · CHEF-13 |
| INC-13 | TAREFA com teto de 8 chamadas | 0A · INC-13+27+26 | 2C · CHEF-15b |
| INC-14 | Conversa do chefe curta e volátil | 0A · INC-14+15+55 | 1D · CHEF-14 [M] |
| INC-15 | Contexto do chefe corta decisões primeiro | 0A · INC-14+15+55 | 1C · CONT-02, CONT-03 |
| INC-16 | Raciocínio e modelo medidos ≠ app | 1A · ECON-20 | 1D · ECON-06 |
| INC-17 | Sucesso = "terminou" | 0A · INC-17+19 | 1A · ECON-01 |
| INC-18 | Memória do projeto sem chamador | 1C · CONT-01 | 3 · DESC-15 |
| INC-19 | Técnica contada sem agir | 0A · INC-17+19 | 1A · ECON-15 |
| INC-20 | Ferramentas de fase furam a regra de parada | 0A · INC-20 | 2A · DESC-18, EXEC-07 + EXEC-11 |
| INC-21 | Paradas mudas | 0A · CHEF-21, INC-21 | 1C · CONT-05 |
| INC-22 | Infraestrutura não muda as bancadas | 1C · DESC-16a | 2A · DESC-16b |
| INC-23 | Restaurar não volta o estado | 1C · CHEF-17 | — |
| INC-24 | Verificador cobra "caráter" no layout | 0B · INC-24 | 1A · VERI-13a |
| INC-25 | Verificador heavy por tarefa, sem medir | 1D · ECON-06, VERI-07a | 2B · VERI-07b, VERI-13b |
| INC-26 | TAREFA sem contexto, snapshot, escopo | 0A · INC-13+27+26 | 2C · CHEF-15b |
| INC-27 | TAREFA sem ajuste | 0A · INC-13+27+26 | — |
| INC-28 | Resumo LLM e frase fixa por passo | 0B · ECON-05a | 1C · ECON-05b |
| INC-29 | Prompts proíbem o que `gravarEm` permite | 0B · INC-29+30+32+52 | 2A · EXEC-07 + EXEC-11 |
| INC-30 | Implementador do front com regras opostas | 0B · INC-29+30+32+52 | 2A · EXEC-05 |
| INC-31 | `write_file` proíbe testes no app | 0B · INC-31 | — |
| INC-32 | "Rode os testes" em bancada de documento | 0B · INC-29+30+32+52 | 1B · DESC-21 (`tipoEntrega`) |
| INC-33 | Etapas do ciclo são rótulos | 2C · CHEF-04 | 2C · CHEF-18, CHEF-19 |
| INC-34 | Bancada fina marca todas as etapas | 1C · CONT-04 | 2A · DESC-02b |
| INC-35 | Escopos sobrepostos em paralelo | 2C · CHEF-11 | depois de D18 |
| INC-36 | Aprovações empurram decisões para fora | 0A · INC-36 | 1C · CONT-03 |
| INC-37 | Prefixo do chefe não cacheável | 1D · CHEF-14 [M] | — |
| INC-38 | Afinidade de roteamento só no bench | 1D · ECON-04 [M] | — |
| INC-39 | `read_file` sem teto | 0C · ECON-10 | 1B · EXEC-18 [M] |
| INC-40 | Detectores, funil e proteção só no bench | 1B · VERI-03, EXEC-10, VERI-10 | 1B · EXEC-13 [M] |
| INC-41 | Roteamento morto; planejador sempre heavy | 0C · fiação (remove `routing:`) | 1D · ECON-06 (D10) |
| INC-42 | Orquestração testada com chefe de regex | 0A · ECON-17a | 1A · ECON-17b, CHEF-03 |
| INC-43 | Nenhuma medição do app desde 08/12 | 1A · ECON-20 | 2C · ECON-19c |
| INC-44 | README antigo | 0C · docs (`README.md:45`) | depois da Onda 2 |
| INC-45 | PARIDADE desatualizado | depois da Onda 2 · docs | — |
| INC-46 | Regra de git e contas antigas nos docs e na memória | 0C · docs, com D1 | — |
| INC-47 | Motor de fases com texto da Front-end | 1B · DESC-02a | — |
| INC-48 | Regras opostas para "arquitetura" e "plano" | 0B · INC-48+51 | 2C · CHEF-15b |
| INC-49 | Dois caminhos de plano | 1C · INC-49 | 2C · CONT-06 |
| INC-50 | Campo `workflow` aceito e ignorado | 0C · fiação | — |
| INC-51 | Responsivo × "sem celular" | 0B · INC-48+51, com D16 | 2B · VERI-11b |
| INC-52 | Número de opções diverge | 0B · INC-29+30+32+52 | 1C · DESC-03 |
| INC-53 | Chat global com `BANCADA_HELP` e identidade dupla | 0B · INC-53 | 2C · CHEF-20 |
| INC-54 | Cartões ECC atribuídos errado | 0B · INC-08+54+02 | 2B · ECON-07 [M] |
| INC-55 | Chefe vê um cartão por vez | 0A · INC-14+15+55 | 1D · CHEF-16a |
| INC-56 | Duas fontes de verdade para tarefas feitas e seções aprovadas | 2A · EXEC-07 + EXEC-11 | 2A · DESC-09 |
| INC-57 | Bloco duplicado some | 0A · INC-01 | — |
| INC-58 | `.scratch/` fora do `.gitignore` e nunca limpo | 0C · fiação | — |
| INC-59 | Release confere menos tipos que a CI | 0C · fiação | — |
| INC-60 | Lista de bloqueio do ECC duplicada | 0C · SEG-01 | — |
| INC-61 | Verificador só leitura recebe `propor_*` | 0C · fiação | 2B · VERI-05 |
| INC-62 | `BANCADAS.md`, `API.md` e comentário velhos | 0C · docs (linhas citadas) | depois da Onda 2 (tabela gerada) |
| INC-63 | Números velhos em docs do núcleo | 0C · docs | — |
| INC-64 | Docs de recomendação superados | 0C · docs (carimbo) | 1A · ECON-12 |

Refutadas na verificação e sem item: o uso de `/tmp` (DC I-27) e a parte de FX I-22/HT I8 sobre `OPC_PULAR` e `modeloPara`, mantidos de propósito (ver `inconsistencias-armes.md`).

**Fora do consolidado.** Os relatórios por repositório também acharam defeitos no Armes que nunca viraram INC (parecer de fontes, 5.2):

| # | Inconsistência | Evidência | Item |
|---|---|---|---|
| 1 | Cartões do ECC cujo exemplo "CORRETO" viola o próprio "Evite" | `02-authz-object-level-bola.md:24` × `:36-42`; `07-safe-db-migrations.md:25` × `:33-36`; `08-code-review-anti-slop.md:13, 18` | 0B · INC-08+54+02 |
| 2 | `--sync-manifest` regrava o cartão em silêncio | `scripts/import-ecc.mjs:222-225` | 0C · SEG-01 |
| 3 | `--import` contra o layout atual do ECC sobrescreve cartões curados | `ecc-arquitetura-catalogo.md` §3.5.4 (simulação do analista; não refiz) | 0C · SEG-01 |
| 4 | Limites de linha diferentes por comando (95 e 110) | `scripts/import-ecc.mjs:222, 323`; `ecc-sanitizer.ts:236` | 0C · SEG-01 |
| 5 | Corte silencioso em vez de recusa, também nas skills do usuário | `ecc-sanitizer.ts:257-258`; `registry.ts:83-84` | 0C · SEG-01 |
| 6 | Lista de bloqueio do ECC vale para técnica do usuário | `registry.ts:70` | 0C · SEG-01 |
| 7 | Aviso de copyright do ECC trocado | `bancadas/ecc/LICENSE` | 0C · LIC-01 |
| 8 | Cartão 09 não ligado a nenhuma bancada | busca em `bancadas/*/bancada.yaml` | 0B · INC-08+54+02 |
| 9 | Números dos guias de animação diferentes dos das fontes | `ecc-skills-frontend-qualidade.md` §8.0 (não conferi as fontes) | decisão D34 |

---

## 8. O que NÃO trazer dos repositórios, e por quê

| Não trazer | Onde está | Por quê | O que fica no lugar |
|---|---|---|---|
| Observador LLM por chamada de ferramenta | claude-mem (worker e prompts do observador) | É o item mais caro dele; o Armes já tem os sinais estruturados | CONT-14: observações derivadas em código |
| Servidores, hooks e scripts (Bun, Chroma, worker HTTP, Python do graphify, hooks do ECC) | claude-mem `src/servers/`, graphify `graphify/*.py`, ECC `scripts/hooks/` | Decisão 1 do dono e execução zero | `src/mapa/`, `project_observations`, índice no SQLite |
| Embeddings e busca vetorial agora | claude-mem (Chroma) | Nenhuma medição mostra ganho sobre FTS5 num projeto de um usuário | FTS5 com reserva `LIKE`; reavaliar com dado de CONT-15 |
| Injeção de contexto por turno | claude-mem (contexto por prompt), lembretes do graphify em toda leitura | Quebra o cache; orçamento a cada turno custou 2,8x no Armes | Estado congelado por execução (CONT-02) |
| Poda ou compressão contínua do histórico | claude-mem | Medida no Armes: +28% a 45% de custo. O próprio ECC é contra compactar no automático (`skills/strategic-compact`) | Recomeço só em fronteira (CONT-16, [MEDIR]) |
| Regras novas em prosa no prompt geral | Todos (CLAUDE.md, SKILL.md longos) | Quatro tentativas sem efeito no bench | Descrição de ferramenta, campo obrigatório, portão em código |
| GateGuard (nega a primeira edição até o agente apresentar fatos) | ECC `skills/gateguard/SKILL.md` | Na avaliação da própria fonte, 336 execuções pagas não confirmaram o benefício e o custo subiu 35% a 45% (`question-effectiveness.md:310-312, 551-556`); o ganho citado no SKILL.md vem de duas tarefas | Os fatos viram campos validados em `definir_tarefas`; do ECC fica o método de avaliação |
| Juiz genérico no fim e avaliador de 5 eixos | ECC `agents/agent-evaluator.md`; a v19 do Armes | A v19 dobrou o custo sem discriminar | Revisão final determinística; conformidade por critério só no Forte (VERI-15, [MEDIR]) |
| Revisão adversarial do plano por LLM | dimensão de descoberta (DESC-14); laço de revisão de especificação do superpowers | Juiz só de texto, a classe que reprovou 58% das soluções certas; a checagem do construtor já cobre a ambiguidade, com dúvidas em vez de veredito | DESC-10, uma passada |
| De-Sloppify como passada separada | ECC `skills/autonomous-loops/SKILL.md` | Uma execução por fase para limpar o que os detectores já apontam e devolvem | VERI-10, VERI-17; reabre se o slop residual medido continuar alto |
| Dois revisores que precisam aprovar ("Santa"), ou vários juízes sobre a mesma tarefa | ECC `skills/santa-method/SKILL.md` | Multiplica o custo e soma os falsos rejeites | Um juiz por tarefa, calibrado, com prova ancorada (4.1) |
| Laço gerador × avaliador (GAN) | ECC `skills/gan-style-harness/` | Rodadas abertas pagas por juiz LLM | Só "o que melhorou e o que regrediu" na releitura (VERI-06) |
| Revisor ou verificador em light | Configurações de economia de vários repositórios | No superpowers, revisor barato pegou 0 de 10 defeitos plantados | Tier-alvo medium (ECON-06) |
| Tetos altos de rodadas | superpowers `references/fix-loop.md:21` (até 5 por tarefa) | Cada rodada é uma execução paga; a própria fonte reduziu os laços de spec e plano de 5 para 3 (`RELEASE-NOTES.md:710`) | 0, 1 ou 2 por nível |
| Cerimônia igual para todo pedido | — | O superpowers **não** faz isso: o gate é proporcional ao tamanho (`skills/brainstorming/SKILL.md:243-259, 306-321`). O mestre dizia o contrário; corrigido. O risco é nosso, não da fonte | Triagem com catraca (CHEF-15), que é a ideia dele |
| Perguntas em lote e fase de evidência de mercado | ECC `commands/plan-prd.md:48` | Decisão 3: uma por vez, só o que muda o produto | `perguntar` e suposição "a validar" |
| Classificar a dificuldade antes de começar | Roteadores de vários repositórios | Medido no Armes: AUC 0,50 | Nível escolhido pelo usuário; caminho decidido depois de entender |
| Controlador LLM que despacha e lê tudo | superpowers SDD | No Armes o controlador é código (`ProjectManager`) | Manager determinístico; chefe só preenche campos |
| Playwright como dependência do Armes | ECC `skills/browser-qa`, `e2e` | Baixa navegador e pesa no instalador; a janela do Electron já existe | Script de auditoria e axe-core (VERI-11a) |
| Meta de cobertura de 80% | ECC `rules/common/code-review.md:37` | Alvo numérico incentiva teste que não testa nada | Critério com verificação, integridade de testes, primeiro movimento |
| "Tokens economizados" e o número 71,5x | graphify `docs/how-it-works.md:57-61` | Medido em outro corpus e outro fluxo | Custo medido no próprio app (ECON-01, ECON-02) |
| Autoaprovação por janela de tempo | ECC `skills/operator-approval-loop/SKILL.md:163` | Aprovação e promoção são humanas no Armes | Só hash da aprovação (DESC-09) |
| Worktrees e pull requests como fluxo padrão | superpowers `using-git-worktrees`, `finishing-a-development-branch` | O usuário do app não opera git; já existe repositório sombra | Snapshots e "Gerar versão" (CHEF-19) |
| Chefe lendo arquivos | — (tentação de desenho) | Multiplica o contexto de um agente que precisa ser barato | Chefe lê handoffs, registro e painel |
| Telemetria, marcas, mascotes e textos de marketing | claude-mem, ECC | Privacidade e ruído | Nada |
| Texto literal do `andrej-karpathy-skills` | repositório sem arquivo de licença no commit `2c60614` | Sem base formal para copiar | Só a ideia (LIC-01) |

---

## 9. Riscos e decisões do dono

### 9.1 Riscos principais
| # | Risco | Onde aparece | Mitigação no plano |
|---|---|---|---|
| R1 | **Falhar fechado aumenta as paradas visíveis** | Onda 0A | É o comportamento certo; "Aceitar assim" registrado; `inconclusivo` aparece e não bloqueia; retomada automática uma vez |
| R2 | **Repetir a v18** (parar só pelo resultado do teste derrubou 21/30 para 15/30) | INC-07, EXEC-07, EXEC-18 | Classificador só informa; regra de parada nova só por INC-07(b) [MEDIR]; teste de que a v17 não muda |
| R3 | **Mais cerimônia antes do primeiro código** | DESC-01, DESC-02, CONT-06 | Matriz de aprovações e meta de 30 interações (3d); F1, F2 e D1 sem cartão; "Pular"; `referencias` começa depois da F2 |
| R4 | **Detectores barulhentos** viram devolução inútil, sobretudo no Windows (CRLF, BOM, formatador) | VERI-09, VERI-10, EXEC-10 | Só linhas do diff; duro só para o inequívoco; taxa de falso alarme lida à mão antes de bloquear |
| R5 | **Quebra de cache por descuido** | CONT-02, EXEC-05, CHEF-14 | Teste de bytes idênticos entre tarefas e entre níveis (ECON-15); escrita de cache do primeiro turno medida |
| R6 | **Validação rígida demais** gera laço de recusas | DESC-03, DESC-11 | Erro com o conserto; depois de 2 recusas iguais, aceita com aviso; recusas medidas |
| R7 | **Equilibrada deixa passar o que o verificador heavy por tarefa pegava** | VERI-07 | VERI-13a mede heavy × medium antes; KPI de defeitos que escapam por nível |
| R8 | **Amostra pequena e KPI enganoso** | ECON-03 | KPI por projeto, sempre ao lado de interações e tempo até o primeiro artefato; efeito mínimo escrito antes (6.4) |
| R9 | **Usuário simulado não é o usuário** | ECON-19 | Fato decisivo único, respostas por roteiro, pré-registro, braço placebo |
| R10 | **Injeção de prompt por memória** (arquivos e saídas em handoffs, decisões, pacotes) | CONT-04, CONT-14, VERI-04 | Moldura de dado não confiável, delimitadores escapados, segredo redigido, tipo `sensivel` |
| R11 | **Empacotamento** (`typescript`, axe-core, FTS5 no Electron) | EXEC-18, VERI-11a, CONT-15 | Instalador medido antes; reserva por `LIKE`; axe-core só no pacote do desktop; avisos em LIC-01 |
| R12 | **O hash dos scripts não é barreira.** `npm test` executa código que o próprio agente escreveu, e `node <arquivo>` já roda sem pedido | EXEC-03 | Dito no item: é atrito contra mudança silenciosa; `--ignore-scripts`; rede só no comando de instalar; a proteção real é o snapshot e o `permissionMode` |
| R13 | **Projetos em andamento** (fases movidas, formatos antigos) | Ondas 0 a 2 | CONT-21 com fixture de cada formato; mensagem fixa ao abrir |
| R14 | **Peças que pedem a mesma correção** | Ondas 1B e 2B | Um juiz por tarefa; cada peça é técnica separada, medida sozinha e depois em conjunto |
| R15 | **Custo dos evals** | 6.5 | Orçamento por onda com mínimo separado; replay em vez de rodar de novo |
| R16 | **O plano é grande** (cerca de 350 dias somados, inferência) e pode parar no meio | todo | Cada onda entrega valor sozinha e termina com demo; a Onda 0 vale mesmo que nada mais aconteça; caminho mínimo da Onda 1 na seção 5 |
| R17 | **O modo demo quebra em silêncio** quando um texto de protocolo muda | CONT-02, CONT-04, VERI-02 | ECON-23: roteiro em dados e teste de ponta a ponta por onda |

### 9.2 Decisões do dono (perguntas objetivas, com recomendação)
| # | Pergunta | Opções | Recomendação | Por quê | Antes de |
|---|---|---|---|---|---|
| D1 | Qual é a regra de git vigente? A memória diz commit na `base-harness`; os commits recentes estão em `main` (INC-46) | `base-harness` / `main` / outra | Confirmar `main`, se for a prática, e atualizar memória e handoffs | Agente segue a regra escrita, e hoje ela contradiz a prática | 0C |
| D2 | O KPI principal é "correções por **projeto**", sempre lido com interações bloqueantes e tempo até o primeiro artefato? | Sim / por entrega / outro | Sim | Por entrega, o número cairia só por fatiar em mais cartões | 1A |
| D3 | Quanto gastar para medir, por onda (6.5)? | Só o mínimo / mínimo + [MEDIR] / nada | Aprovar agora a Onda 0 e o mínimo da Onda 1 (US$ 65 a 130, inferência) e decidir o resto com o resultado da primeira repetição | O último saldo registrado, cerca de US$ 22, não cobre a linha de base | 1A |
| D4 | Você confirma 20 entregas como limpas, escreve 3 a 5 briefs reais e rotula 50 mensagens de correção? | Sim / parcial | Sim, começando pelas 20 entregas | Só o dono tem esses rótulos | 1A |
| D5 | Limite para ligar um juiz LLM por padrão | falso rejeite até X%, revocação a partir de Y% | X = 15 pelo **limite superior unilateral de 95%** (20 itens limpos sem falha, ou 30 com uma); Y = 70, pela média | Média com n pequeno não certifica nada | 2B |
| D6 | Mudar padrão de técnica embutida exige ledger completo? | Sim / não | Sim | Evita que recomendação superada volte (INC-64) | 1A |
| D7 | Comandos de verificação e dependências previstas são aprovados **uma vez**, junto do plano, respeitando o modo de permissão do projeto? (absorve D8) | Uma vez com o plano / pedir sempre / livre | Uma vez com o plano, com `--ignore-scripts`; pacote fora da lista só pergunta no modo padrão | Hoje `npm` pede a cada chamada e a recusa contava como sucesso | 1B |
| D8 | — | — | Juntada à D7 | — | — |
| D9 | O juiz usa o tier-alvo medium, de outro fabricante, o melhor no banco ou o mais barato, e nunca light? | Sim / manter o mais caro / só o que eu fixar | Sim; o modelo que você fixar sempre vence | Hoje ele cai no heavy mais caro do catálogo (`manager.ts:1735-1736`) | 1D |
| D10 | Planejador e designer em medium? | Trocar já / medir antes | Medir antes, com a sua nota sobre o resultado | É provavelmente o maior custo da descoberta, mas a qualidade visual pesa | 1D |
| D11 | O raciocínio do perfil v17 passa a valer no app? | Aplicar / medir antes / tirar o campo | Medir antes, com os modelos do app | O único número é do Haiku: +88% de custo (`README.md:58`) | 1D |
| D12 | O implementador perde a escrita em `plano/**`? | Sim / não | Sim | Ele não pode editar o próprio critério (INC-56) | 2A |
| D13 | A infraestrutura é decidida no Produto, e bancada que não se aplica sai sozinha? | Sim / continuar na Front-end | Sim, com "Reativar"; bancada que você escolheu ao criar só sai se você confirmar | Projeto local deixa de rodar API e Banco | 1C (sair sozinha); 2A (no Produto) |
| D14 | A pergunta do nível sai logo depois de "Aprovar o produto"? O app lembra a última escolha? | Sim / outro momento; lembrar / não | Sim; mostrar "da última vez você escolheu X" só como informação | É o primeiro momento em que o risco é conhecido | 1D |
| D15 | Econômica sem nenhum revisor de IA (só a checagem do construtor do Produto)? | Sim / 1 por fase | Sim | A diferença fica nítida; as checagens automáticas e a auditoria de tela continuam | 1D |
| D16 | Responsivo no web: o que vale sem pedido? | Perguntar no Produto / sempre / nunca | Perguntar na F2; sem pedido, desktop, com overflow em 375 px como aviso | Uma regra só nos textos e nas capturas (INC-51) | 0B |
| D17 | A Front-end espera o contrato da API a partir de qual fase? | `layout` / `elementos` / fatia vertical | `elementos` | O `layout` é caixa neutra e não liga dados | 2C |
| D18 | Projeto web novo com pastas por bancada (`web/`, `api/`, `db/`)? | Sim / pasta única | Sim, só em projeto novo com API | É o que permite paralelo sem uma bancada gravar por cima da outra | 2C |
| D19 | Ao restaurar, as decisões que você tomou depois ficam? | Manter / desfazer | Manter, com a lista no chat | O que o usuário disse não se apaga sem resposta | 1C |
| D20 | O chefe segue por progresso, com teto de 12, no lugar dos 6 avisos fixos? | Sim / manter 6 | Sim, com "Pausar" | Para quando não há progresso e não para quando está verde | 1D |
| D21 | "Gerar versão" pode fazer `git init` e commit no projeto do usuário, sem push? | Sim / só exportar | Sim, só com o clique e mostrando a mensagem | Versão recuperável sem tocar o repositório sombra | 2C |
| D22 | axe-core (MPL-2.0) no pacote do desktop? | Sim / script próprio | Sim, com a licença conferida no empacotamento | Cobertura de acessibilidade que um script próprio não alcança cedo | 1B |
| D23 | Chefe com ferramentas só se ganhar no eval? | Só se ganhar / já | Só se ganhar | O bloco de texto já funciona e serve de reserva | 3 |
| D24 | Retenção da memória do projeto | Vive com o projeto / expira | Vive com o projeto, com "esquecer" por item | Nenhum dado justifica expiração | 3 |
| D25 | `typescript` vira dependência de produção do núcleo? | Sim / parser menor / baixar sob demanda | Sim, se o aumento do instalador medido for aceitável | Serve à checagem de sintaxe (EXEC-18) e ao mapa (CONT-17): decidir uma vez | 1B |
| D26 | Para quem é o Armes, e em que linguagem falam os cartões? | Quem programa / quem não programa / os dois | Os dois: linguagem de produto por padrão, detalhe técnico recolhido (glossário em 3d) | O plano fala com os dois públicos e nada fixava isso | 1D |
| D27 | Adotar a matriz de aprovações de 3(d), a meta de 30 interações bloqueantes e a pergunta de intenção **com hipóteses e recomendada**, em vez de aberta? | Sim / mudar linhas / pergunta aberta | Sim, revendo a meta depois de ECON-20 | Sem a matriz, o fluxo iria de 17 a 21 interações para 34 a 71 (3d) | 1C |
| D28 | Trocar o teto único de US$ 0,50 por execução por uma trava por tier (0,50 / 1,50 / 3,00, depois 3× a mediana)? | Sim / subir o teto único / manter | Sim | O teto corta passo heavy no meio e contradiz a decisão 2; o seu limite em Configurações continua mandando | 0A |
| D29 | O Armes abre pasta que já tem código? | Sim, na Onda 3 / antes / não | Sim, na Onda 3 | Hoje só cria pasta nova; sem isto, DESC-15 não existe | 3 |
| D30 | Contrato técnico (OpenAPI, esquema) é aprovado pelo código, e você só é chamado quando ele muda o produto? | Sim / aprovar cada contrato | Sim | Aprovar OpenAPI sem saber avaliar vira carimbo | 2C |
| D31 | Aceitar as exceções à regra 7 (6.3) e os números de reversão? | Sim / deixar atrás de opção | Sim | São as decisões 2 e 3, mais itens que tiram trabalho inútil; medir ponta a ponta antes custaria meses | 1C |
| D32 | O app pode usar descrições de ferramenta diferentes das medidas no bench? | Sim, como técnica separada / não | Sim, com ledger, sem tocar a v17 do bench | A regra "não grave testes" serve ao bench e atrapalha o app (INC-31) | 0B |
| D33 | Qual é a licença do próprio Armes? | Fechada / MIT / Apache-2.0 | Sem recomendação: depende de você querer abrir o código | As fontes aceitam produto fechado, desde que os avisos acompanhem (leitura minha, não é parecer jurídico) | 0C |
| D34 | Números de animação: ficam os dos guias do Armes ou os das fontes? | Armes / fontes / decidir por projeto | Os do Armes, gravados como tokens no plano da Front-end | Nenhum dos dois foi medido; o que importa é um valor só por projeto | 1B |

**Dois avisos, sem pergunta:**
1. **Decisão 1 chega em duas partes.** Registro de decisões, estado do projeto e handoff entram direto na Onda 1. Memória de busca (CONT-15) e mapa do código (CONT-17, CONT-18) são construídos na Onda 3 e só ligam se ganharem na medição.
2. **Bancada fina vai custar mais que hoje** em qualquer nível, porque hoje ela não pergunta, não planeja e não verifica.

---

## Apêndice A. Técnica → origem → destino no Armes

Origens conferidas como arquivos existentes nos clones do estudo (commits em LIC-01). "Novo" ainda não existe no Armes (inferência a partir de busca); os demais destinos existem no commit `1405cec`. As linhas dizem de onde veio a ideia; o que é porte e o que é implementação própria fica registrado em LIC-01.

| Técnica | Origem (repositório · arquivo) | Destino no Armes (arquivo · função) | Item |
|---|---|---|---|
| Entrada validada num lugar, recusada em vez de truncada; hash da aprovação | ECC · `skills/operator-approval-loop/SKILL.md` | `src/projects/orquestracao.ts` · `extrairBancadas`; `src/projects/manager.ts` · `lerPedidosDeBancada`, `decidirDescoberta` | INC-01, DESC-09 |
| Não executado é diferente de zero achados; veredito pelo código de saída | ECC · `skills/verification-loop/SKILL.md`, `skills/module-regression/SKILL.md` | `src/core/session.ts` · `runCheck` (`:1187`); `src/core/loop/comando.ts` (novo) · `classificarComando` | INC-04, INC-07, EXEC-02 |
| Esquema de parecer com prova exigida; falha fechada | ECC · `workflows/orch-review.workflow.js`, `agents/code-reviewer.md` | `src/projects/fases.ts` · `relatar_parecer` (nova), `lerParecer` | INC-05, VERI-02 |
| Refutar só achado grave; duplicata pelo trecho de prova | ECC · `workflows/orch-review.workflow.js:219-276` | `src/projects/fases.ts` · passo de refutação (novo) | VERI-22 |
| Dois vereditos, canal de não verificável, releitura escopada | superpowers · `skills/subagent-driven-development/task-reviewer-prompt.md`, `re-review-prompt.md` | `src/projects/fases.ts` · `depoisDoPasso`, passo `verificar` com revisor | VERI-05, VERI-06 |
| Disjuntor de rodadas com decisão registrada | superpowers · `skills/subagent-driven-development/references/fix-loop.md` | `src/projects/fases.ts` · `TarefaFase.estado` | INC-06, VERI-06 |
| Pacote de revisão a partir do diff | superpowers · `skills/subagent-driven-development/scripts/review-package`; medida em `docs/superpowers/specs/2026-06-09-sdd-task-scoped-review-dispatch-design.md:87` | `src/workbench/git-snapshot.ts` · `pacoteDeRevisao` (nova, sobre `diffSnapshot`, `:339`) | VERI-04, CHEF-18 |
| Brief da tarefa sem histórico colado | superpowers · `skills/subagent-driven-development/SKILL.md:225-229`, `scripts/task-brief` | `src/projects/fases.ts` · `briefDaTarefa` (nova), `pedidoDoPasso` | EXEC-05 |
| Conclusão só com saída 0 depois da última edição | superpowers · `skills/executing-plans/scripts/task-done`, `skills/verification-before-completion/SKILL.md` | `src/projects/fases.ts` · `concluir_tarefa` (nova) | EXEC-07 |
| Freio de três correções falhas | superpowers · `skills/systematic-debugging/SKILL.md`; ECC · `agents/loop-operator.md` | `src/core/loop/detectors.ts` · `CorrecaoFalhaDetector` (novo) | EXEC-13 |
| Resultado de ferramenta como fato, não ordem | graphify · `graphify/cli.py:28-32` | princípio da seção 2; par fato × ordem em `bench/micro/` (novo) | ECON-13, EXEC-07, EXEC-13, ECON-10 |
| Contestar revisão com evidência | superpowers · `skills/receiving-code-review/SKILL.md` | `src/projects/fases.ts` · `responder_parecer` (nova) | EXEC-15 |
| Primeiro movimento por tipo; teste novo falha antes e passa depois | ECC · `skills/orch-pipeline/SKILL.md`, `skills/orch-fix-defect/SKILL.md`; superpowers · `skills/test-driven-development/SKILL.md` | `src/core/loop/` · `primeiroMovimento` (novo), chamado por `concluir_tarefa` | EXEC-08a, EXEC-08b |
| Proteção de testes e configs; modos de falha de laço | ECC · `skills/loop-design-check/SKILL.md`, `skills/ai-regression-testing/SKILL.md` | `src/core/loop/protect.ts`, `cheat.ts` ligados por `SessionOptions.gates` (novo) | EXEC-10, VERI-03, EXEC-11 |
| Prova por reconciliação com um total de fora | ECC · `skills/loop-design-check/SKILL.md:56` | `src/projects/aceite.ts` (novo) · `reconciliacao` | DESC-06, DESC-11 |
| Contrato de erro das ferramentas; tipos em lote ao parar | ECC · `skills/agent-harness-construction/SKILL.md:41-46`, `scripts/hooks/stop-format-typecheck.js` | `src/agent/tools.ts`; técnica `perfil-ambiente` (nova) | EXEC-18 |
| Regra local e checável de CSS e componente na descrição de gravar | ECC · `skills/make-interfaces-feel-better/SKILL.md:107`, `skills/taste-application/SKILL.md:87` | técnica `tool-perfil` da Front-end (nova) | EXEC-21 |
| Limpeza de `console.log` e código comentado | ECC · `skills/autonomous-loops/SKILL.md`; o resto da lista é do cartão 08 do Armes | `src/core/loop/slop.ts` (novo) | VERI-10 |
| Gatilho de segurança por padrões do diff | ECC · `workflows/orch-review.workflow.js:58-61, 121` | `src/core/loop/` · `tocouSeguranca` (nova) | VERI-08 |
| Mudança cirúrgica e simplicidade como checagem | andrej-karpathy-skills · `CLAUDE.md` (só a ideia); ECC · `skills/change-impact/SKILL.md` | `src/core/loop/escopo.ts` (novo) · `escopoDoDiff` | VERI-09a, VERI-09b, VERI-18 |
| Ordem de implantação, compatibilidade e reversão declaradas | ECC · `skills/change-impact/SKILL.md:60, 70` | checagem de migrações no G0 do Banco (nova); campo da D2 | VERI-21 |
| Decidir e registrar em vez de parar | superpowers · `skills/subagent-driven-development/SKILL.md:19-25`; karpathy só para declarar a suposição | `src/projects/fases.ts` · `registrar_suposicao` (nova); tabela `project_decisions` (nova) | DESC-04, DESC-18 |
| Só perguntar o que muda o resultado; uma por vez | superpowers · `skills/brainstorming/SKILL.md:135-142`, `RELEASE-NOTES.md:9, 146` | `src/projects/fases.ts` · `validarPergunta`, esquema de `perguntar` | DESC-03 |
| Tamanho do trabalho dito antes, com catraca | superpowers · `skills/brainstorming/SKILL.md:22-27, 243-259`; ECC · `skills/orch-pipeline/SKILL.md` | triagem no bloco do chefe, `extrairBancadas` | CHEF-15a, CHEF-15b |
| Checagem do construtor | superpowers · `skills/brainstorming/builder-check-prompt.md` | `src/projects/fases.ts` · passo `checar`, `listar_duvidas` (nova) | DESC-10 |
| Critérios de aceite observáveis; regra de negócio só do usuário | ECC · `skills/intent-driven-development/SKILL.md` | `src/projects/aceite.ts` (novo) · `lerAceites`, executor de `Criterion` | DESC-06 |
| Especificação com "a definir" só com método de validação | ECC · `commands/plan-prd.md`, `skills/product-capability/SKILL.md` | `bancadas/produto/` (nova definição); `FaseDef.exige` em `src/workbench/bancada.ts` | DESC-01a, DESC-01b, DESC-08 |
| Seis estados por tela; não testado não é "não se aplica" | ECC · `skills/frontend-design-direction/SKILL.md:56-68` | `exige.estados` da fase `detalhes`; `relatar_parecer` | DESC-08, VERI-02 |
| Fatos que só o usuário sabe (resultado nulo na fonte) | ECC · `docs/gateguard/question-effectiveness.md:493-546` | `bancadas/produto/modelo-plano.md` (novo), catálogo de temas | DESC-07 |
| Plano como contrato (padrão a espelhar, consome/produz) | ECC · `commands/plan.md`, `skills/blueprint/SKILL.md`; superpowers · `skills/writing-plans/SKILL.md`, `references/preflight.md` | `src/projects/fases.ts` · `definir_tarefas` v2 | DESC-11, CONT-06 |
| Teto único de contexto com ordem de descarte, item inteiro | claude-mem · `src/services/context/ContextBudget.ts:44-73` (o orçamento por seção é desenho do Armes) | `src/projects/estado-projeto.ts` (novo) · `montarEstadoProjeto`; `src/projects/manager.ts` · `contextText` | CONT-02, INC-14, INC-15 |
| Handoff com tentativas falhas | claude-mem · `plugin/skills/handoff/SKILL.md`; ECC · `commands/save-session.md` | `src/projects/handoff.ts` (novo); `concluir_fase` estendida | CONT-04 |
| Evidência das ferramentas acima da declaração do modelo | claude-mem · `src/services/worker/agents/ResponseProcessor.ts` | `src/projects/evidencias.ts` (novo), alimentado em `onEvent` do manager | EXEC-06 |
| Memória única e decisões com tema | ECC · `skills/unified-memory/SKILL.md`, `skills/context-and-decisions/SKILL.md` | `src/projects/store.ts` · `project_decisions`; `bancadas/_base/temas.yaml` (novo) | CONT-03, CONT-11 |
| Dono canônico de documentação; checagem de ressurreição | ECC · `skills/living-docs-governance/SKILL.md`, `skills/docs-governance/` | `src/workbench/project-context.ts` · `loadProjectContext`; `src/agent/permissions.ts` · `decideTool` | CONT-01, CONT-10 |
| Compactar só em fronteira, com sinal real | ECC · `skills/strategic-compact/SKILL.md` | `src/agent/loop.ts` · sinal de contexto; `fases.ts` · `parouPorTurnos` | CONT-16 |
| Tipos de observação, inclusive sensíveis; duplicata reforça | claude-mem · `plugin/modes/code.json:49-64` | `src/projects/store.ts` · `project_observations` (nova) | CONT-14 |
| Busca em camadas (índice, linha do tempo, detalhes) | claude-mem · `src/servers/mcp-server.ts` | ferramenta `memoria` (nova) no `ProjectStore` | CONT-15 |
| Estados de progresso com uma definição só | claude-mem · `src/services/work-view/progress-states.mjs` | `src/projects/manager.ts` · `resumo()`; painel na tela | CHEF-16a, CHEF-16b |
| Rubrica com evidência, pior instância, empate na menor nota | claude-mem · `plugin/skills/design-is/SKILL.md` (a escala 1 a 5 é do Armes) | `bench/verificadores/` (novo); `FaseDef.criterios` | VERI-13a, VERI-13b, INC-24 |
| Custo medido × estimado | claude-mem · `plugin/skills/agent-cost-report/SKILL.md`; ECC · `skills/prompt-caching-strategy/SKILL.md` | `src/tecnicas/metricas.ts` · `Medicao`, `resumo()`; `src/tecnicas/custos.ts` (novo) | ECON-01, ECON-02 |
| Cache por arquivo com hash e guarda de corrida; atualização incremental | graphify · `graphify/cache.py`, `ARCHITECTURE.md` | `src/mapa/` (novo), só se o protótipo ganhar | CONT-17 |
| Consulta tersa cruzada com busca textual | graphify · `graphify/terse.py`, `graphify/analyze.py` | ferramenta `mapa` (nova); `<mapa_projeto>` | CONT-18, VERI-18 |
| Impacto por travessia reversa | graphify · `graphify/affected.py` | `src/mapa/verificacoes.ts` (novo) · `afetados` | CONT-19 |
| Reconhecimento do projeto existente, comportamento com âncora | ECC · `skills/codebase-onboarding/SKILL.md`, `agents/spec-miner.md` | `bancadas/produto/` · fase F0 | DESC-15 |
| Auditoria de tela medida; linha de base visual; inconclusivo sem base | ECC · `skills/browser-qa/SKILL.md`, `skills/accessibility/SKILL.md`, `skills/make-interfaces-feel-better/SKILL.md` | `desktop/src/captura.cjs` · script de auditoria; `src/projects/imagens.ts` · `capturar_tela` | VERI-11a, VERI-11b, VERI-12 |
| Lista de banimentos de texto | ECC · `skills/brand-voice/SKILL.md` | `src/core/loop/texto.ts` (novo); técnica `anti-slop-texto` | VERI-17 |
| Contrato primeiro entre consumidor e provedor | ECC · `skills/api-design/SKILL.md`, `skills/test-collaboration/SKILL.md` | `src/projects/contratos.ts` (novo); `src/projects/ciclo.ts` (novo) · `proximasProntas` | CONT-06, CHEF-09, VERI-14a, VERI-14b |
| Portões do pipeline; entre eles tudo flui | ECC · `skills/orch-pipeline/SKILL.md`, `skills/orch-build-mvp/SKILL.md` | `src/projects/ciclo.ts` · `avaliarCiclo` | CHEF-04, CHEF-18 |
| Paralelo só para domínios independentes | superpowers · `skills/dispatching-parallel-agents/SKILL.md` | `src/projects/manager.ts` · `startBench` com fila | CHEF-11 |
| Finalização com verde na árvore atual e menu fixo | superpowers · `skills/finishing-a-development-branch/SKILL.md` | `src/projects/entrega.ts` (novo) | CHEF-19 |
| Chefe com checklist imposto na ferramenta; fila de pendências | ECC · `agents/chief-of-staff.md` | `src/core/session.ts` · `handle` (`:700`); consulta `o_que_espera_por_mim` | CHEF-02, CHEF-20 |
| Conformidade de etapas pelo rastro, com cascata | ECC · `skills/skill-comply/scripts/grader.py` (a fonte classifica com LLM; aqui só evento tipado) | `bench/conformidade/` (novo), sobre `src/core/tool-events.ts` | ECON-14 |
| Inventário de técnicas; regra que nunca dispara | ECC · `skills/skill-stocktake/SKILL.md`, `skills/config-health/SKILL.md` | `test/fiacao.test.ts` (novo); `npm run tecnicas:stocktake` (novo) | ECON-15, ECON-21 |
| Pré-registro, negativos e laço de benchmark | ECC · `skills/benchmark-optimization-loop/SKILL.md`, `skills/eval-harness/SKILL.md` | `tecnicas/<id>/ledger.yaml` (novo); `docs/NEGATIVOS.md` (novo); `PATCH /api/tecnicas/:id` | ECON-12 |
| Micro-teste de redação; teste de tamanho | superpowers · `skills/writing-skills/SKILL.md`, `references/testing-skills-with-subagents.md`, `tests/skill-size/` | `bench/micro/` (novo); teste de tamanho do prefixo | ECON-13, ECON-15 |
| Decomposição de custo por componente | superpowers · `docs/superpowers/specs/2026-06-10-strict-cost-sdd-design.md` | `src/tecnicas/custos.ts` (novo) | ECON-02 |
| Lição a partir de 3 ocorrências | ECC · `skills/continuous-learning-v2/agents/observer.md:152` (a aprovação humana é do Armes) | `plano/licoes.yaml` (novo); tela de Técnicas | ECON-16 |
| Varredura que falha em vez de cortar, para conteúdo importado | ECC · `scripts/build-pi-core.js:14-30, 255-330` | `scripts/import-ecc.mjs`, `src/workbench/ecc-sanitizer.ts`, `src/tecnicas/registry.ts` | SEG-01 |
| O que melhorou e o que regrediu entre rodadas | ECC · `agents/gan-evaluator.md` (só a ideia) | `relatar_parecer.itens_anteriores` | VERI-06 |

---

## Registro da verificação

Este plano revisa o `PLANO-MESTRE.md` a partir de quatro pareceres independentes, cada um com uma lente. Aqui está o que mudou por causa de cada um e o que ficou como estava, com o motivo. Os pareceres leram código, clones e contas, sem executar nada; a conferência final, abaixo, executou os defeitos mais graves.

| Parecer | Linhas avaliadas | Manter | Ajustar | Remover | Mudar de onda |
|---|---|---|---|---|---|
| Viabilidade (`verif-viabilidade.md`) | 104 | 69 | 34 | 0 | 1 |
| Economia (`verif-economia.md`) | 113 | 68 | 37 | 2 | 6 |
| Objetivo e uso (`verif-objetivo.md`) | 123 | 74 | 40 | 1 | 8 |
| Fontes e completude (`verif-fontes-completude.md`) | 67 | 47 | 18 | 1 | 1 |

### O que mudou por causa da viabilidade
- **INC-07 foi dividido.** No código, o item "direto" do mestre era a própria v18 (parar só pelo resultado do teste), medida pior que a v17: 15/30 contra 21/30. O classificador fica como função pura (a); a regra de parada só muda se ganhar no bench (b).
- **Motor de cartões primeiro** (CHEF-21): INC-04, INC-21, EXEC-03, CONT-05 e o cartão do nível dependiam de uma peça que não existia.
- **DESC-02 foi dividido** e a parte estrutural veio para a Onda 1, para VERI-03, CONT-04 e os cartões de parada não serem feitos duas vezes.
- **Itens que faltavam:** DESC-21 (esquema do `bancada.yaml`, editor e versões arquivadas), CONT-21 (migrações), ECON-23 (modo demo), CHEF-23 (contrato núcleo × telas) e CHEF-22 (abrir pasta existente, antes de DESC-15).
- **Desenho corrigido:** G0 é passo sem modelo; o handoff é `concluir_fase` estendida, sem segunda ferramenta; o hash dos scripts é atrito, não barreira; VERI-09 e EXEC-08 separam o que não depende do mapa; paralelismo começa pela regra simples (uma bancada que grava código por vez).
- **Citações:** terceiro ponto que lê o veredito (`manager.ts:1671`), caminho de `session.ts` e nomes de funções do Apêndice A.

### O que mudou por causa da economia
- **Teto de US$ 0,50 por passo** virou item (ECON-22) e decisão (D28).
- **Tier do verificador:** o código escolhe o heavy mais caro do catálogo; agora há tier-alvo e regra de escolha (4.2, ECON-06, D9), e o primeiro experimento (VERI-13a) subiu para a Onda 1.
- **Os níveis ganharam conta de conferências pagas** (4.3), com a descoberta e as perguntas separadas. A estimativa do Forte subiu para 1,9 a 2,8 vezes o custo do autor, já com um juiz só por tarefa.
- **Removidos:** a revisão adversarial do plano por LLM e o VERI-16 (De-Sloppify como passada separada).
- **Antecipados:** VERI-11a, VERI-14a, DESC-16a e o teto de `read_file` do app.
- **Régua honesta:** custo do provedor e da tabela lado a lado; bytes idênticos do prefixo em teste; guarda de regressão para item "direto"; orçamento e efeito mínimo por onda (6.4, 6.5); D5 pelo limite superior do intervalo.
- **Protótipo ou contagem antes de construir:** CONT-17 e CONT-16.

### O que mudou por causa do objetivo e do uso
- **Orçamento de interações:** matriz de aprovações (3d), meta de 30 e o KPI principal por projeto, sempre lido com a carga do usuário (D2, D27).
- **As decisões 2 e 3 chegam na Onda 1**, em forma mínima: DESC-01a, DESC-03, DESC-04, VERI-07a, CHEF-15a e CHEF-16a.
- **Cartões no padrão que o dono firmou:** dois botões, ajuste pelo chat, falha interna nunca vira pergunta, um cartão só no Produto e um só na entrega. Contrato técnico é aprovado por código (D30).
- **Perguntas sem repetição:** catálogo de temas (CONT-03), `quem` nos checklists (DESC-07, DESC-02b) e uma pergunta aberta por projeto (DESC-22).
- **Interface virou trabalho planejado** (UI-01, UI-02, UI-03), cada onda diz o que o usuário passa a ver, e há glossário.
- **Estimativas somadas** na mesma escala, com caminho mínimo da Onda 1. O segundo ECON-15 virou ECON-21.

### O que mudou por causa das fontes e da completude
- **HARD-GATE:** o mestre dizia o contrário da fonte. O gate do superpowers é proporcional ao tamanho (`skills/brainstorming/SKILL.md:243-259, 306-321`); a linha da seção 8 foi corrigida e CHEF-15 cita a origem.
- **Força da evidência:** a pergunta de contrato externo teve resultado nulo na fonte (DESC-07); o GateGuard sai pelo motivo da própria fonte; `strategic-compact` é contra a poda automática.
- **Origens corrigidas** em DESC-03, DESC-04, VERI-04, VERI-10, VERI-17, EXEC-05, CONT-02, ECON-14 e ECON-16.
- **Técnicas que faltavam:** fato em vez de ordem no resultado de ferramenta, regras locais de CSS (EXEC-21), seis estados por tela, migração com reversão (VERI-21), varredura de importados (SEG-01), segunda leitura só de achado grave (VERI-22), reconciliação como prova e memória sensível.
- **Licenças** (LIC-01, D33), as nove inconsistências fora do consolidado e as partes perdidas de INC-56, INC-58, INC-62 e INC-63 (seção 7).

### Onde os pareceres discordaram entre si
| Ponto | Posições | O que ficou | Por quê |
|---|---|---|---|
| INC-07 | economia: manter; viabilidade: é a v18 | viabilidade | Conferido no código e no bench; regra de parada só com medição |
| Parecer ilegível (INC-05) | viabilidade: passo novo; economia: cobrar na mesma execução | economia | Um turno em cache custa muito menos que reabrir o verificador com capturas |
| VERI-16 | viabilidade e objetivo: manter; economia: remover | economia | Paga uma execução para achar o que os detectores já apontam; reabre se o slop residual continuar alto |
| Produto (DESC-01) | economia: exceção registrada com reversão, ou atrás de opção até medir; objetivo: versão mínima já na Onda 1 | as duas coisas: Onda 1, com exceção e reversão | É a decisão 3 do dono; o risco de custo fica em D31 e na meta de D27 |

### Mantido apesar do parecer
- **Itens de fluxo marcados "direto"** (DESC-01, DESC-02, DESC-16, VERI-07, CONT-06, CHEF-04, CHEF-15). A economia lembrou que violam a regra 7 e pediu DESC-02 atrás de opção até a suíte de intenção. Ficam todos diretos, como exceção assumida pelo dono (D31), com reversão escrita em 6.3: bancada que não pergunta nem planeja é justamente o defeito que o dono quer tirar.
- **Nota de 1 a 5 no design.** O parecer de fontes sugeriu 0 a 3; o piso 4 é regra do dono (`0f8e895`). Entram a pior instância citada e a menor nota no empate.
- **ECON-10 só em parte na Onda 0.** A economia queria o item inteiro. O teto do app entra já; o esquema novo de `read_file` mexe na ferramenta medida e espera EXEC-18.
- **`referencias` da Front-end começa depois da F2**, não da F1 como sugeriu o parecer de objetivo, porque é o escopo que diz quais telas existem.
- **Banco do verificador em duas partes.** Na Onda 1 só o experimento de tier, que depende de ECON-20 e VERI-04; formato novo e revisor de código continuam na 2B.
- **INC-31 entra direto no app**, sem esperar a comparação com a v17 pedida pela viabilidade: a regra errada impede o implementador de escrever testes, e o efeito é lido pela contagem de testes criados (D32).
- **Outro fabricante não é exigência no Forte.** É preferência; sem ele, o verificador roda no mesmo provedor com aviso, e a bancada não para.
- **README e PARIDADE** ficam para depois da Onda 2, salvo a linha que engana hoje (`README.md:45`), a regra de git e os avisos de licença: reescrever antes seria fazer duas vezes.

### Conferência final, em execução (18/12)
Com roteiro, em pasta temporária e sem rede; nenhum arquivo do Armes mudou.

| Item | O que foi executado | Resultado |
|---|---|---|
| INC-01 | `send` com o chefe respondendo pelo bloco, em cinco casos (`repro-inc-01.test.ts`, na pasta do estudo) | só o ajuste funciona; com a mudança proposta aplicada por fora, os cinco passam |
| INC-04 | o teste existente `test/nucleo-tools.test.ts:433` | passa, e exige `status: done` com a conferência falhando: o defeito está fixado em teste |
| INC-05 | `lerParecer` com texto vazio, com crítica em prosa sem `VEREDITO` e com "aprovado" de nota 2/5 e SLOP | os três contam como aprovado |
| INC-06 | `depoisDoPasso` com "corrigir" na última rodada | a tarefa fica `feita` e aparece em "Tarefas concluídas" |

As contas foram refeitas por script: esforço por onda, caminho mínimo da Onda 1, dependências (sem ciclo e sem onda posterior), limites estatísticos de 6.3 e 6.4 e preços de 4.3. Ajustes que saíram daqui: a linha da Onda 0 em 6.5, as decisões que faltavam no "Depende" de seis itens e a ressalva de origem do EXEC-21.

### O que não foi conferido
- Os outros defeitos da Onda 0 foram conferidos só por leitura do código.
- O conteúdo empacotado do instalador, o FTS5 no Electron 45 e a janela de contexto exposta pelo pi-ai (marcados nos itens).
- A simulação do `--import` do ECC e os números de animação das fontes (seção 7, linhas 3 e 9 da segunda tabela).
- Todos os custos em dólar e os dias somados são inferência, até ECON-20 e a Onda 0 darem números reais.
