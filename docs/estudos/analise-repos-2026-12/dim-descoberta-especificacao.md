# Dimensão: descoberta, esclarecimento de dúvidas, especificação e planejamento

Escopo: como o Armes descobre o que o usuário quer, tira dúvidas, especifica e planeja antes de construir, comparado com
superpowers (brainstorming 7.1, builder check, writing-plans), ECC (plan-prd, product-capability, intent-driven-development,
orch-pipeline, blueprint, /plan, codebase-onboarding, spec-miner, contract-first, avaliação do GateGuard), karpathy-skills
(P1 e P4) e, como apoio, claude-mem e graphify (memória e mapa, a reimplementar em TS pela decisão 1).

Base conferida: código do Armes no commit `1405cec` (`src/projects/fases.ts`, `chefe.ts`, `orquestracao.ts`, `manager.ts`,
`store.ts`, `src/core/session.ts`, `bancadas/*/bancada.yaml`, `bancadas/front-end/modelo-plano.md`,
`workflows/plan-and-build.yaml`) e as fontes dos repositórios clonados citadas em cada item. O que é inferência está marcado.

---

## 1. Como o Armes trata esta dimensão hoje

### 1.1 Entrada do projeto
- O projeto nasce com nome, tipo e um resumo livre opcional (até 2000 caracteres). A primeira fala do chefe é um texto fixo
  com um cartão "Por onde você quer começar?" (descoberta do Front-end, arquitetura, fluxo, plano), sem nenhuma etapa de
  requisitos (`src/projects/manager.ts:557-576`).
- As bancadas são fixas por tipo: web = Front-end, Banco, API (`manager.ts:87-91`), mesmo que a infraestrutura escolhida
  depois seja "local", em que o guia diz "Bancadas extras: nenhuma" (`bancadas/front-end/guias/infra.md:9`) (INC-22).

### 1.2 Descoberta só na Front-end, e só visual
- Só a Front-end tem `fases` (`bancadas/front-end/bancada.yaml:28-93`): Referências, Design system, Animações, Fluxo,
  Infraestrutura, Resumo e tarefas; depois 4 fases de implementação.
- As ferramentas `perguntar`/`concluir_fase`/`definir_tarefas` só existem para bancada com fases
  (`manager.ts:1002`). API, banco, publicação, esquemático, firmware e placa não perguntam nada; o Planner do `TAREFA:`
  só tem ferramentas de leitura (`workflows/plan-and-build.yaml:19`) (INC-09).
- As bancadas finas têm etapas com nome de descoberta ("Levantar os recursos e o contrato",
  `bancadas/api/bancada.yaml:9-14`), mas é uma execução só com um prompt de duas linhas; a etapa é rótulo e é marcada feita
  no fim (INC-34).
- O que a descoberta pergunta é quase todo visual e de navegação. Não há fase para público, regras de negócio, dados,
  papéis, integrações, requisitos não funcionais ou critério de pronto (lacuna G-09 de `armes-fluxo.md`).

### 1.3 A ferramenta `perguntar` e o que `validarPergunta` exige
- Esquema: `required: ["pergunta", "opcoes"]` (`src/projects/fases.ts:372`); `validarPergunta` recusa lista com menos de 1
  ou mais de 6 opções (`fases.ts:342`), aceita `recomendada` opcional que, se vier, tem de ser uma das opções (`fases.ts:345-346`),
  e `textoLivre` é ligado por padrão (`fases.ts:347`).
- Ou seja: **opções são obrigatórias** (mínimo 1) e **recomendação é opcional**. Não existe campo que diga por que a pergunta
  importa, nem filtro contra pergunta já respondida ou de enchimento.
- A prosa diz outra coisa: "sempre com opções (2 a 4)" no designer (`bancada.yaml:112`) e "2 a 4 opções, a recomendada marcada"
  no "Como terminar" (`fases.ts:294`) (INC-52). A regra que mudaria o comportamento (só perguntar o que muda o produto)
  não está em lugar nenhum.
- A descrição da ferramenta (`fases.ts:360-361`) fala de forma (uma pergunta, por último, resumo antes), não de conteúdo.

### 1.4 Plano, tarefas e aprovação
- O plano da Front-end (`modelo-plano.md`) tem Visão (o que é, para quem, o que não é), uma seção por fase, Tarefas,
  Decisões e Pendências. Tem a boa regra "o que não foi conversado fica `a definir`" (`modelo-plano.md:4-5`), mas **não tem**
  Suposições, Critérios de aceite, Restrições globais, Contratos externos nem Foco de revisão.
- `definir_tarefas` aceita só `id`, `titulo`, `foco` e `arquivos` opcional (`fases.ts:416-422`); `TarefaFase` não tem critério
  de sucesso nem interface (`fases.ts:25-34`). Nada liga tarefa a requisito.
- `concluir_fase` só exige `resumo` (`fases.ts:389-395`): não confere se o plano foi preenchido, se sobrou `a definir`, nem se há
  pergunta em aberto.
- A resposta em texto livre ao cartão de fase é descartada por `decidirFase` (`fases.ts:210`, `void texto`); o ajuste chega ao
  autor só pelo `extra` do passo (inferência pelo fluxo em `manager.ts:1842-1893`).
- O cartão de fase não guarda a versão do plano ou do artefato que foi mostrada.
- Toda resposta a cartão vira "decisão", inclusive "Aprovar e seguir" (`manager.ts:1854`), e o chefe só vê as 8 últimas
  (`manager.ts:1058`) (INC-36). As decisões ficam por bancada (`b.decisions`), e as bancadas finas não leem o plano das outras
  (`benchTask`, `manager.ts:2647-2662`) (INC-11).

### 1.5 Chefe e caminho TAREFA
- O chefe decide sem ferramentas entre "bloco bancada", "TAREFA:" e conversa (`src/projects/chefe.ts:20-21`). Não há triagem
  por tamanho nem por "o que falta saber": qualquer trabalho que nenhuma bancada cubra vai para Planner heavy (6 turnos) →
  aprovação → Implementer light (12 turnos) (`plan-and-build.yaml:14-44`).
- O `TAREFA:` executa a mensagem crua e descarta o resumo (`src/core/session.ts:736-737`) (INC-26). O Planner produz
  "objetivo, decisões principais, passos (máx. 6) e riscos" (`plan-and-build.yaml:23-24`): sem suposições, sem critério
  verificável. A aprovação só tem Aprovar/Rejeitar (`manager.ts:1298`) (INC-27).
- O bloco `bancada` carrega só `bench`, `pedido`, `aprovar`, `resposta` (`src/projects/orquestracao.ts:13-20`): nenhum escopo,
  critério ou nível.

### 1.6 Pontos fortes a preservar
- Uma pergunta por chamada e a execução encerra na pergunta (`fases.ts:379`): estruturalmente impede o questionário em lote.
- O plano em arquivo como memória entre execuções, com "a definir" em vez de seção inventada.
- Cartões determinísticos já existem para escolhas estruturadas (o menu inicial, `modeloPara` em `src/projects/store.ts:74`,
  o aviso de `checarOutroProvedor` em `manager.ts:1730-1760`): é o mecanismo certo para a pergunta do nível de verificação,
  sem custo de modelo.
- Verificador de outro provedor já é regra em código, não em prosa.

**Resumo do diagnóstico.** O Armes tem um bom motor de "uma pergunta por vez com cartão", mas ele só roda numa bancada e só
para decisões visuais. Não existe especificação do produto, nem critério de aceite, nem suposição explícita, nem ligação entre
tarefa e requisito, e as perguntas não têm filtro de conteúdo. O que muda o produto e não é visual (regras, dados, papéis,
contratos externos) é hoje decidido em silêncio pelas bancadas finas.

---

## 2. Melhores práticas dos repositórios, comparadas

### 2.1 Tabela comparativa

| Prática | Fonte (conferida) | O que faz | Força | Fraqueza | Serve ao Armes? |
|---|---|---|---|---|---|
| Brainstorming 7.1: checagem privada e saídas rápidas | `superpowers/skills/brainstorming/SKILL.md:17-44` | antes de responder, o agente vê o que já sabe: pedido completo → faz; ferramenta de 1 arquivo → faz e diz os defaults; mudança que cabe numa mensagem → mostra e pede um sim; senão, conversa | triagem por **o que falta saber**, não por dificuldade; medido (perguntas de enchimento 41 → 23; "por quê?" 15/35 → 6/35) | depende de o modelo seguir a prosa | **Sim, como estrutura** do chefe e do TAREFA (campos no bloco, não prosa) |
| "Olhar antes de perguntar", "acho que é para X", aberto até o porquê | `SKILL.md:56-104, 148-150` | lê o projeto antes; ecoa o pedido; pergunta aberta só para intenção; opções com recomendação só quando a escolha tem nome; processo é decisão do agente | ataca a pergunta já respondida e o menu que conduz | — | **Sim**: `perguntar` passa a aceitar pergunta de intenção sem opções |
| Builder check | `superpowers/skills/brainstorming/builder-check-prompt.md:1-23` | um agente novo lê o documento como construtor que não fala com o autor e lista só as dúvidas em que um chute errado importa; o autor separa em respondida / menor (decide e marca) / do usuário | uma passada, não é laço nem juiz; gera **uma** rodada de perguntas | sem número publicado de efeito | **Sim**, escalonado pelo nível de verificação |
| writing-plans: plano como contrato | relatório `superpowers-skills.md` §3.3; evolução v6.0-6.4.2 | Spec, Global Constraints com valores literais, Review Focus (5 entradas implícitas presas a testes), tarefas com Files, Interfaces consome/produz e Expected | medido: 1 rodada de correção contra 2 a 4; "plano registra decisões, não transcreve código" (1/3 dos tokens) | — | **Sim**, como campos obrigatórios de `definir_tarefas` |
| plan-prd FRAME / GROUND / DECIDE | `ECC/commands/plan-prd.md:23-75` | 3 portões de perguntas; o que falta vira "TBD, validar via método"; nunca requisito inventado | regra anti-enchimento forte | perguntas em conjunto (contraria "uma por vez"); GROUND (evidência de mercado) pouco útil para um dev construindo o próprio app | **Sim, adaptado**: fases da bancada produto, uma pergunta por vez, GROUND vira marcação "a validar" |
| product-capability | `ECC/skills/product-capability/SKILL.md` | capacidade em 1 frase; regras, invariantes, estados, dados, segurança, não objetivos; saída "pronto / precisa de arquitetura / precisa de produto"; separa política fixa, preferência e aberto | transforma o "o quê" em restrições que as bancadas técnicas consomem | sem execução | **Sim**: última fase do produto, entrada das bancadas finas |
| intent-driven-development: AC-NNN | `ECC/skills/intent-driven-development/SKILL.md:26-28, 234, 334-398` | AC com cenário, ação, resultado observável, "Must not", método de verificação, prioridade; vocabulário vago proibido; regra de negócio nunca inferida do código; Quick (3-7 AC) ou Full | critério verificável ligado à execução | depende de validador | **Sim**, validado em código |
| Avaliação do GateGuard | `ECC/docs/gateguard/question-effectiveness.md` (via `ecc-commands-hooks-rules.md` §7) | usuário simulado com fato decisivo oculto; nenhum teste passou sem o fato (0/21, 0/27); os fatos decisivos eram contratos externos (fuso, dialeto de CSV, idempotência, collation, cota) | metodologia de medição sólida; mostra **onde** o agente erra | o portão em si custou +35% a +45% de turnos sem ganho confirmado | **Só a lição e a metodologia**: checklist de contratos externos e bench de intenção oculta |
| orch-pipeline: porte e primeiro movimento | `ECC/skills/orch-pipeline/SKILL.md` | 3 sinais observáveis definem trivial/pequeno/padrão/grande e o porte escolhe as fases; defeito começa por teste vermelho etc. | cerimônia proporcional | classificação a priori | **Parcial**: o porte escolhe cerimônia, declarado e trocável; nunca modelo (AUC 0,50) |
| /plan: Patterns to Mirror | `ECC/commands/plan.md` | padrões com `arquivo:linha`; "não há padrão" em vez de inventar | ancora a tarefa no código real | — | **Sim**, campo `espelhar` na tarefa |
| blueprint: passo autossuficiente + revisão adversarial | `ECC/skills/blueprint/SKILL.md` (esboço) | cada passo executável por agente novo; revisão do plano por modelo forte | contexto completo por tarefa | o ECC só tem o esboço | **Parcial**: formato do passo sim; revisão adversarial só no nível Forte |
| codebase-onboarding e spec-miner | `ECC/skills/codebase-onboarding/`, `ECC/agents/spec-miner.md:29-125` | reconhecimento por Glob/Grep sem ler tudo; CLAUDE.md < 100 linhas; comportamentos WHEN/THEN e invariantes com `enforced` e "Last verified" com commit; dúvida vai para incerteza | brownfield sem inventar | — | **Sim**, sobre o mapa de código nativo em TS (decisão 1) |
| Aprovação presa à versão | `ECC/skills/story-lifecycle` (via `ecc-skills-planejamento.md` §8.2 P9) | aprovação vale para o hash mostrado; mudou, reapresenta | barato, evita aprovar versão velha | — | **Sim** |
| Karpathy P1 e P4 | `andrej-karpathy-skills/CLAUDE.md:7-15, 45-61` | declarar suposições, apresentar interpretações, perguntar quando obscuro; transformar ordens em metas verificáveis | princípios corretos | prosa, sem medição | **Sim, como estrutura**: `registrar_suposicao` e AC com verificação; nunca o texto no prompt |
| graphify: lacunas e perguntas sugeridas do mapa | relatório `graphify-conceito.md:41, 75` (`graphify/report.py:198-503`, não conferi a fonte) | o relatório do grafo lista God Nodes, lacunas e perguntas sugeridas | "olhar antes de perguntar" barato em projeto existente | Python externo | **Inspiração**, reimplementada em TS (decisão 1) |
| claude-mem: busca em 3 camadas (índice → linha do tempo → detalhe) | relatório `claudemem-recuperacao.md:68-90` | recuperar decisões antigas com custo progressivo | evita reperguntar o que já foi decidido em outra sessão | servidor externo | **Inspiração** para o registro de decisões com tema (decisão 1) |

### 2.2 Qual serve melhor e por quê

- **Para o conteúdo da descoberta de produto**: ECC (plan-prd + product-capability + intent-driven) é o mais completo, porque
  vai do problema a restrições e AC verificáveis. Mas a forma de perguntar do ECC (conjuntos de perguntas, GROUND de mercado)
  contraria a decisão 3.
- **Para a forma de perguntar e a triagem**: superpowers 7.1 é o melhor, e é o único com números: menos enchimento, porquê antes
  da abordagem, nada construído antes da aprovação. A regra dele ("pergunte só quando a resposta muda o que se constrói e nada a
  responde; processo é decisão sua") **é a decisão 3 do dono**, e o "decida e diga como proposta corrigível" é a suposição visível.
- **Para o plano**: superpowers writing-plans (Global Constraints, Interfaces, Review Focus, medido) somado ao /plan do ECC
  (padrões com `arquivo:linha`) e aos AC do intent-driven.
- **Para medir se as dúvidas certas foram tiradas**: a metodologia do GateGuard (ECC), que é a única avaliação séria do assunto
  nos cinco repositórios.
- **Karpathy** não traz mecanismo; vale como checagem de que cada princípio virou campo ou gate.

Combinação recomendada: **forma do superpowers + conteúdo do ECC + validação em código do Armes**. Cada regra vira campo
obrigatório de ferramenta, validação, gate de conclusão ou cartão determinístico, que é o tipo de mudança que o bench do Armes
mostrou funcionar (descrição de ferramenta +13 pontos; ambiente v17 maior ganho; prosa no prompt geral no ruído).

### 2.3 O fluxo-alvo proposto (visão geral)

```
Projeto novo ──► chefe inicia a bancada PRODUTO (sozinho)
                  F1 Intenção ─► F2 Escopo e MVP ─► F3 Capacidades, aceite e contratos externos (+ infraestrutura)
                  └ builder check (sempre, 1 passada) ─► perguntas "do usuário", uma por vez ─► cartão (hash)
              ──► cartão determinístico: NÍVEL DE VERIFICAÇÃO do projeto (forte / equilibrada / econômica)
              ──► bancadas necessárias (decisão estruturada) ─► chefe inicia na ordem de dependência
Cada bancada ─► D1 Contexto e dúvidas do domínio ─► D2 Contrato e tarefas (AC, consome/produz, verificação)
                 └ lint do plano (sempre) + builder check (equilibrada/forte) + revisão do plano (forte, porte grande)
              ──► Gate 1: cartão de plano (hash), mostra o nível; pode trocar o nível desta bancada
              ──► implementação: sem perguntas, só registrar_decisao (exceto 4 paradas)
Pedido avulso no chat ─► chefe faz triagem por "o que falta saber": direto | plano curto | bancada
Projeto existente ─► F0 Reconhecimento (mapa TS + projeto.md + comportamentos existentes) antes de F1
```

---

## 3. Propostas de mudança

Convenções: tipo segue o esquema pedido; esforço P (até 1 dia), M (2 a 4 dias), G (1 semana ou mais). "Custo" é o efeito em
tokens/US$ por execução ou por projeto.

### DESC-01. Etapa de produto do projeto: bancada nova `produto`, iniciada pelo chefe
- **Problema**: não há especificação do produto. O insumo é nome, tipo e um parágrafo opcional (`manager.ts:557-576`); a única
  "Visão" é a do plano do front, escopada à interface (`modelo-plano.md:7-10`); nada que todas as bancadas leiam (G-01).
- **Mudança**:
  - `bancadas/produto/bancada.yaml` (definição reutilizável fora do projeto, como manda o modelo de bancadas), com `fases`
    de tipo descoberta e um único agente `produto` (papel planejador, `gravarEm: [plano/**]`), e `modelo-plano.md` próprio que
    gera `plano/produto.md`.
  - Fases:
    1. **Intenção** (FRAME adaptado): eco do pedido nas palavras do usuário, "acho que é para X" quando o porquê é óbvio,
       pergunta aberta (sem opções) quando não é; quem usa e em que situação; anti-objetivos (o que seria fracasso mesmo
       funcionando). Evidência (GROUND) não vira fase: o que o usuário afirma sem base fica marcado "a validar: método".
    2. **Escopo e MVP** (DECIDE): o que entra na primeira versão, o que fica de fora, 2 ou 3 abordagens com troca e
       recomendação numa mensagem própria (superpowers `SKILL.md:193-201`).
    3. **Capacidades, aceite e contratos** (product-capability + intent-driven): capacidades em uma frase cada; regras de
       negócio, estados, dados, papéis; AC-NNN (DESC-06); checklist de contratos externos (DESC-07); nível de infraestrutura e
       bancadas necessárias (DESC-16); saída obrigatória `pronto | precisa de arquitetura | precisa de produto`.
  - `plano/produto.md` com seções fixas separadas: **Fatos do projeto** (lidos), **Decisões do usuário** (escritas pelo app,
    DESC-05), **Suposições** (DESC-04), **A validar** e **Fora de escopo**.
  - `BANCADAS_DO_TIPO` (`manager.ts:87-91`) passa a pôr `produto` como primeira bancada de todos os tipos (web, mobile, hardware).
    O menu inicial (`manager.ts:557-576`) recomenda "Começar pelo produto" e o chefe a inicia sozinho (regra em `BANCADA_HELP`,
    `orquestracao.ts:111`, trocando "a bancada com descoberta em fases" por "a bancada produto, se `plano/produto.md` não está
    aprovado").
  - **Por que bancada e não o chefe**: o chefe é uma chamada sem ferramentas (`chefe.ts:4-8`, `orquestracao.ts:3`), com contexto
    cortado em 2400 caracteres (`manager.ts:1066`, INC-15) e conversa de 8 falas voláteis (INC-14). Ele não consegue gravar o
    plano nem usar `perguntar`. Uma bancada reusa o motor de fases inteiro (`fases.ts`), mantém o chefe barato e cacheável, e
    respeita "o chefe inicia as bancadas sozinho".
- **Origem**: ECC `commands/plan-prd.md:23-75`, `skills/product-capability/SKILL.md`, `skills/intent-driven-development/SKILL.md`;
  superpowers `skills/brainstorming/SKILL.md:62-104, 160-201`.
- **Tipo**: nova-bancada. **Impacto**: alto. **Esforço**: G.
- **Custo**: 3 a 5 execuções curtas de planejador, uma vez por projeto (inferência: da ordem de uma fase de descoberta da
  Front-end cada). Pequeno perto da implementação; deve reduzir rodadas de correção depois.
- **Como medir**: por projeto, com e sem a bancada (bench de intenção oculta, DESC-20, e projetos reais): "Pedir ajuste" depois da
  implementação, perguntas feitas durante a implementação (deve ir a ~0), US$ total. Experimento: 6+ cenários com fato decisivo de
  produto, A/B pareado.
- **Depende de**: DESC-02 (motor genérico), DESC-03, DESC-04, DESC-05, DESC-06, DESC-08; INC-47.

### DESC-02. Descoberta genérica para todas as bancadas (fases-base herdadas)
- **Problema**: `perguntar`/`concluir_fase`/`definir_tarefas` só com `temFases(def)` (`manager.ts:1002`); as seis bancadas finas
  decidem tudo sozinhas (INC-09), marcam etapas no fim (INC-34) e o motor de fases tem texto da Front-end fixo no código
  (`fases.ts:280, 304, 406`; INC-47), então ligar fases em outra bancada daria prompts errados.
- **Mudança**:
  - Um arquivo-base `bancadas/_base/descoberta.yaml` com duas fases genéricas e um campo de herança na definição
    (`fasesBase: descoberta`, resolvido em `src/workbench/bancada.ts`/`src/projects/bancada-config.ts` ao carregar):
    - **D1 Contexto e dúvidas**: lê `plano/produto.md`, os contratos e planos das outras bancadas e o mapa do código; escreve no
      `plano/<bancada>.md` os fatos, as suposições do domínio e pergunta só o que muda o produto. Cada bancada declara um
      `checklist` de temas do domínio no YAML (API: autenticação, formato de erro, paginação, versionamento, limites; Banco:
      retenção e exclusão, multiusuário, histórico, volume; Publicação: lojas, identidade, privacidade; Esquemático: tensões,
      fonte, conectores, normas; Firmware: tempo real, consumo, atualização; Placa: camadas, fabricante, dimensões). O
      checklist alimenta o gate de conclusão (DESC-08), não a prosa.
    - **D2 Contrato e tarefas**: o contrato do domínio (OpenAPI em `openapi/`, esquema e migração, pinagem) e as tarefas via
      `definir_tarefas` v2 (DESC-11), terminando no Gate 1 (cartão do plano com hash, DESC-09).
    - Depois, a fase de implementação genérica que roda as tarefas.
  - Mover para o YAML por fase os textos hoje fixos em `fases.ts`: `leiaNoPlano` (hoje "design system aprovado, nível de
    animação, fluxo", `fases.ts:280`), `nomeDoVerificador` (`fases.ts:304`), `registraTarefas` (hoje `f.id === "resumo"`,
    `fases.ts:294`) e a lista de fases de implementação da descrição de `definir_tarefas` (`fases.ts:406`), gerada da definição.
  - `planoDe` vira a única função de caminho do plano (`plano/<bancada>.md`), apagando `planFileOf` (`manager.ts:2640-2644`) (INC-49).
  - A Front-end continua com as suas fases visuais, mas ganha D1 no começo (para ler o produto) e troca "Resumo e tarefas" por D2.
- **Origem**: ECC `orch-pipeline` e `intent-driven-development` (profundidade por risco); superpowers (descoberta antes de
  construir em todo trabalho criativo); karpathy P1.
- **Tipo**: fase-bancada. **Impacto**: alto. **Esforço**: G.
- **Custo**: +2 execuções curtas de planejador por bancada fina, uma vez por projeto. Em troca, cada bancada passa a rodar por
  tarefas focadas em vez de uma execução gigante (inferência: tende a baratear a implementação por reduzir retrabalho).
- **Como medir**: divergências entre bancadas na integração (front chama rota que a API não tem, campos diferentes), perguntas
  durante a implementação, "Pedir ajuste" por bancada, US$ por bancada antes e depois.
- **Depende de**: DESC-03, DESC-05, DESC-08, DESC-11; corrige INC-09, INC-34, INC-47, INC-49; ajuda INC-33.

### DESC-03. `perguntar` v2: só o que muda o produto, com campos obrigatórios
- **Problema**: opções obrigatórias e recomendação opcional (`fases.ts:342-346`); nenhum campo diz o que a resposta muda; números
  de opções divergentes entre ferramenta (1 a 6) e prosa (2 a 4) (INC-52); pergunta de intenção é forçada a virar menu, que o
  superpowers mediu que conduz o usuário às suposições do agente.
- **Mudança** em `src/projects/fases.ts` (`PerguntaArgs`, `validarPergunta`, esquema e descrição da ferramenta):
  - `tipo`: `"intencao" | "escolha"` (obrigatório).
    - `intencao`: `opcoes` opcional (0 a 3 atalhos); `textoLivre` forçado a `true`.
    - `escolha`: `opcoes` de 2 a 4, `recomendada` **obrigatória** e `porque_recomendo` (até 200 caracteres) obrigatório.
  - `muda` (obrigatório, 10 a 200 caracteres): o que muda no produto conforme a resposta ("se for multiusuário, entra login e a
    bancada API"). A validação recusa vazio e uma lista curta de respostas de processo ("onde salvar", "posso seguir",
    "quer que eu", "formato do arquivo") com a mensagem "decisão de processo é sua: decida e registre com registrar_suposicao".
  - `tema` (obrigatório, slug): chave da decisão que a resposta cria; usado para "já respondida" (DESC-05).
  - A **descrição** da ferramenta passa a carregar a regra de conteúdo (é onde regra mostrou efeito no Armes): pergunte só se a
    resposta muda o que o usuário vê ou faz e nada no projeto, no plano ou nas decisões responde; o que está no código, leia;
    regra de negócio, preço, prazo, público, retenção e contratos externos vêm só do usuário; decisão técnica menor é sua e vai
    para `registrar_suposicao`. Texto fixo e curto, no esquema (prefixo estável).
  - Tirar o número de opções da prosa do designer (`bancada.yaml:112`) e do "Como terminar" (`fases.ts:294`): o esquema manda.
  - A UI já mostra o campo livre (`livre`, `store.ts:60-61`); lista de opções vazia deve renderizar só o campo (não conferi o
    componente com `opts: []`; o render faz `a.opts.map`, `desktop/renderer/components/app/global-chat.js:296-297`, que com lista
    vazia não quebra, mas o visual precisa de teste).
- **Origem**: superpowers `brainstorming/SKILL.md:148-150` (aberto até o porquê, opções nomeadas depois) e o relatório de
  evolução (v7.0.2: enchimento 41 → 23; v7.1.0: porquê 15/35 → 6/35); ECC `intent-driven-development` regra 2 (negócio nunca
  inferido do código); lição do GateGuard (contratos externos); decisão 3 do dono.
- **Tipo**: ferramenta. **Impacto**: alto. **Esforço**: P.
- **Custo**: ~60 palavras fixas no esquema da ferramenta (cacheável); uma chamada extra quando a validação recusa.
- **Como medir**: perguntas por fase; recusas por `muda` vazio ou processo; taxa de respostas "tanto faz / você decide" (regex
  sobre a resposta, sinal de pergunta que devia ser suposição); no bench DESC-20, se o fato decisivo foi obtido. A/B da descrição
  nova contra a atual no protocolo de micro-teste (controle sem orientação, 5+ repetições).
- **Depende de**: DESC-04, DESC-05; corrige INC-52.

### DESC-04. Suposições visíveis: ferramenta `registrar_suposicao`, seção no plano e revisão no cartão
- **Problema**: o conceito não existe (nenhuma ocorrência de "suposi" em `src/`, `bancadas/`, `workflows/`, segundo
  `karpathy-skills.md` §8.1). O que o agente decide sozinho fica invisível; a decisão 3 exige o contrário.
- **Mudança**:
  - Ferramenta `registrar_suposicao` em `ferramentasDaFase` (`fases.ts:354`), **disponível para todo agente principal** e para o
    Planner do caminho curto: `{tema, suposicao, porque, custo_se_errado: "baixo"|"medio"|"alto"}`. Não encerra a execução.
  - Grava no registro do projeto (DESC-05) com `origem: "agente"`; o app (não o agente) reescreve a seção **Suposições** do plano.
  - O cartão de fase (`cartaoDaFase` em `manager.ts`) lista as suposições da fase, com as de custo alto primeiro, e ganha a opção
    "Revisar suposições": cada uma pode ser confirmada (vira decisão do usuário) ou trocada (vira pedido de ajuste com o tema).
  - `ResumoEstado` (`chefe.ts:30-53`) ganha `suposicoesAbertas` (contagem e as de custo alto), para o chefe e o chat global.
- **Origem**: karpathy `CLAUDE.md:7-15` (declarar suposições); superpowers `SKILL.md:327-331` (default não dito não pode ser
  recusado) e o ledger "Ruling: decisão — motivo — custo se errado"; ECC intent-driven (Fatos / Restrições / Suposições separados).
- **Tipo**: ferramenta. **Impacto**: alto. **Esforço**: M.
- **Custo**: uma ferramenta a mais no esquema (texto estável) e alguns tokens por suposição.
- **Como medir**: suposições por fase; % revertidas pelo usuário (alta = o agente está decidindo o que devia perguntar; muito
  baixa com muitas perguntas = o contrário); correções pós-implementação ligadas a tema de suposição não revisada.
- **Depende de**: DESC-05.

### DESC-05. Registro de decisões do projeto com tema e origem, separado das aprovações, lido por todas as bancadas
- **Problema**: aprovações viram decisões (`manager.ts:1854`) e empurram as de produto para fora das 8 que o chefe vê
  (`manager.ts:1058`) (INC-36); decisões ficam por bancada e as outras não leem (INC-11); o plano e o estado têm duas fontes de
  verdade (INC-56); nada impede reperguntar o que já foi decidido.
- **Mudança**:
  - Em `src/projects/store.ts`, `decisoes` do projeto com `{tema, pergunta, resposta, origem: "usuario"|"agente"|"chefe",
    bancada, fase, at, substitui?}`. Uma decisão nova com o mesmo `tema` substitui a anterior (guarda histórico). As aprovações
    de cartão vão para `aprovacoes` (outra lista).
  - `validarPergunta` recebe as decisões atuais: se `tema` já tem decisão do usuário, recusa com "já respondida: <resposta>; se
    mudou algo, explique no texto e use tema novo" (métrica "já respondida").
  - `pedidoDoPasso` (`fases.ts:305`) e `benchTask` (`manager.ts:2647-2662`) recebem as decisões **do projeto inteiro** agrupadas
    por tema, não só as da bancada.
  - O app reescreve as seções Decisões e Suposições de `plano/produto.md` e de `plano/<bancada>.md` a partir do registro, ao fim
    de cada passo (determinístico, sem LLM).
  - O contexto do chefe (`contextText`, `manager.ts:1053-1067`) passa a mostrar decisões do usuário por tema (não as 8 últimas
    linhas), antes do estado dinâmico (ajuda INC-15 e INC-37).
- **Origem**: ECC `story-lifecycle` (estado derivado, tabelas regeneradas da fonte); superpowers ledger; claude-mem (recuperar
  decisões por chave em vez de reler o histórico), reimplementado em TS (decisão 1).
- **Tipo**: nucleo. **Impacto**: alto. **Esforço**: M.
- **Custo**: zero tokens de modelo; o bloco de decisões no pedido cresce com o projeto (mitigar com corte por bancada relevante,
  inferência a medir).
- **Como medir**: perguntas recusadas por "já respondida"; decisões contraditórias entre bancadas (deve cair a 0); quantas vezes
  o usuário corrige "já falei isso".
- **Depende de**: nenhuma; corrige INC-36, INC-56, parte de INC-11 e INC-15.

### DESC-06. Critérios de aceite AC-NNN observáveis, validados em código
- **Problema**: nenhuma tarefa tem critério (`fases.ts:25-34`, `416-422`); o Planner não produz critério
  (`plan-and-build.yaml:23-24`); nenhum verificador tem contra o que conferir além de estética (G-01, G-06).
- **Mudança**:
  - Formato fixo no `plano/produto.md` (fase Capacidades) e nos contratos das bancadas: `AC-NNN [P0|P1|P2] Cenário / Ação /
    Esperado (observável) / Não pode / Verificação`. `Verificação` é um `Criterion` de `docs/DESENHO-VERIFICADORES.md:58`
    (`test`, `cmd`, `files`) ou `revisão humana`.
  - Função pura nova `lerAceites(texto)` em `src/projects/aceite.ts` que extrai os AC do plano e acusa: campo faltando, verbo vago
    sem evidência ("corretamente", "seguro", "rápido", "robusto", "bonito", "funcionar", "melhorar"), id duplicado, `[revised]`
    sem número de revisão.
  - Usada no gate de `concluir_fase` da fase Capacidades (DESC-08) e em `definir_tarefas` (DESC-11): cada tarefa declara os AC
    que cobre; o `definirTarefas` do `cbDaFase` (`manager.ts:1582-1595`) recusa a lista final se sobrar AC P0 sem tarefa.
  - AC que muda depois de aprovado vira `[revised N]` e o cartão mostra só o que mudou (intent-driven, revisão no meio do caminho).
  - Regra "regra de negócio nunca vem do código" fica na descrição de `perguntar` (DESC-03), não no prompt.
- **Origem**: ECC `skills/intent-driven-development/SKILL.md:26-28, 234, 334-398`; karpathy P4 (`CLAUDE.md:45-61`).
- **Tipo**: ferramenta. **Impacto**: alto. **Esforço**: M.
- **Custo**: quase zero (o modelo já escreve o plano); uma chamada extra por recusa.
- **Como medir**: % de AC com verificação executável nas bancadas de código; tarefas aprovadas pelo verificador na 1ª rodada;
  concordância verificador × usuário; reaberturas depois da aprovação.
- **Depende de**: DESC-08; alimenta a dimensão de verificação (o `Criterion` vira o gate executável).

### DESC-07. Checklist de contratos externos e de contexto faltante, com gate
- **Problema**: o Armes não pergunta sobre o que só o usuário sabe fora do repositório. Na avaliação do GateGuard, nenhum teste
  passou sem o fato decisivo, e esses fatos eram contratos externos (fuso, dialeto de CSV, idempotência, collation, cota). Hoje
  a única checagem desse tipo é a lista de segurança do guia de infra (`guias/infra.md:25-36`).
- **Mudança**:
  - Seção fixa **Contratos externos** em `plano/produto.md` e no modelo-base das bancadas, com itens fechados: fuso e calendário;
    formatos e dialetos trocados com terceiros (CSV, datas, decimais); unidades e moeda; limites e cotas (duros ou suaves);
    retenção e exclusão de dados; autorização e papéis; idempotência e reentrega; ordenação e collation; integrações externas
    (quem é dono do contrato); offline; privacidade e dados pessoais; critério de pronto do usuário.
  - Cada item tem um estado: `decidido (tema)`, `suposição (tema)`, `não se aplica (porquê)` ou `a validar`. O gate de
    `concluir_fase` da fase Capacidades (e da D1 de cada bancada, com o subconjunto que o `checklist` do YAML marca) recusa
    concluir com item sem estado.
  - O agente não pergunta item por item: marca `não se aplica` ou `suposição` no que é óbvio e só pergunta o que muda o produto
    (DESC-03). O gate só impede **esquecer**.
- **Origem**: lição do GateGuard (`ECC/docs/gateguard/question-effectiveness.md`, via `ecc-commands-hooks-rules.md` §7 e A1);
  ECC product-capability (fronteiras de confiança, dono dos dados).
- **Tipo**: fase-bancada. **Impacto**: alto. **Esforço**: P.
- **Custo**: algumas centenas de tokens de seção no plano; 0 a 3 perguntas a mais por projeto.
- **Como medir**: no bench DESC-20, taxa de fato decisivo obtido em cenários de contrato externo; em projetos reais, correções
  pós-implementação classificadas como "contrato externo".
- **Depende de**: DESC-08, DESC-04.

### DESC-08. Gate de conclusão de fase em código (o que a fase tem de entregar)
- **Problema**: `concluir_fase` só exige `resumo` (`fases.ts:389-395`); a fase "Resumo" registra tarefas por prosa
  (`fases.ts:294`); nada impede entregar com `a definir`, TBD sem método ou pergunta do usuário em aberto.
- **Mudança**:
  - Campo `exige` por fase no YAML (`FaseDef` em `src/workbench/bancada.ts:63-77`): `secoes` (títulos que não podem ficar
    `a definir`), `aceite: true` (passa no `lerAceites`), `contratos: true` (DESC-07), `tarefas: [fases]` (cada fase de
    implementação com tarefas registradas, substituindo o `f.id === "resumo"`).
  - O `concluir` do `cbDaFase` (`manager.ts:1575-1581`) lê o plano e devolve o erro em português listando o que falta, como
    `validarPergunta` já faz. Sem passar, a execução não encerra e o agente corrige.
  - `concluir_fase` ganha `suposicoes_novas` (ids) e `pendencias` estruturadas `{texto, quem_decide}`, mostradas no cartão.
  - TBD só é aceito com "a validar: <método>" (anti-enchimento do plan-prd).
- **Origem**: ECC `commands/plan-prd.md:23` (TBD, validar via método); ECC `agent-architecture-audit` ("código antes de prompt":
  exigir em código); superpowers v5.0.1 (passo de revisão que só existia em prosa era pulado).
- **Tipo**: ferramenta. **Impacto**: alto. **Esforço**: M.
- **Custo**: zero de modelo; uma chamada extra quando recusa.
- **Como medir**: recusas por fase e motivo; seções `a definir` que chegam à implementação (meta 0); "Pedir ajuste" no cartão
  da fase.
- **Depende de**: DESC-02 (texto por fase no YAML); ajuda INC-56.

### DESC-09. Aprovação presa à versão (hash) em cartões de fase, plano da bancada e caminho curto
- **Problema**: o cartão de fase e a aprovação do plano do TAREFA (`manager.ts:1298`) não guardam o que foi mostrado; o autor pode
  reescrever o plano ou o artefato entre mostrar e aprovar (inferência: acontece em retomadas e rodadas de correção).
- **Mudança**: ao abrir o cartão (`cartaoDaFase` e o evento `approval` em `manager.ts`), gravar no `Ask` (`store.ts`) o sha-256 do
  plano e dos artefatos da fase (`artefatos/<id>/index.html`). Em `decidirDescoberta` (`manager.ts:1842`), se o hash mudou,
  não aprova: reapresenta o cartão com "o plano mudou desde que foi mostrado". O nó `approval` de `src/core/graph/` ganha o mesmo
  campo para o caminho curto. A aprovação do Gate 1 vira a "versão aprovada" que as tarefas citam.
- **Origem**: ECC (aprovação por hash e época, `ecc-skills-planejamento.md` §8.2 P9); superpowers ("aprovação cobre o que foi
  mostrado", `SKILL.md` red flags).
- **Tipo**: nucleo. **Impacto**: médio. **Esforço**: P.
- **Custo**: zero.
- **Como medir**: cartões reapresentados por mudança de hash (log); deve ser raro, mas cada caso é uma aprovação errada evitada.
- **Depende de**: nenhuma.

### DESC-10. Checagem do construtor (builder check) no fim da especificação, escalonada pelo nível
- **Problema**: ninguém lê o plano como quem vai construir antes de construir; as dúvidas aparecem na implementação, onde custam
  rodadas de correção (no superpowers, a maior variância de custo vem de laços de revisão causados por ambiguidade do plano).
- **Mudança**:
  - Passo novo `tipo: "checar"` em `Passo` (`fases.ts:37-54`), disparado por `depoisDoPasso` (`fases.ts:147`) depois do
    `concluir_fase` das fases com `checar: true` no YAML (Capacidades do produto; D2 de cada bancada).
  - O agente checador (papel `verificador`, só leitura, `TURNOS_VERIFICADOR`) recebe o plano e responde pela ferramenta
    `listar_duvidas` com esquema `{duvidas: [{pergunta, por_que_muda_o_plano, importancia: 1-5}]}` ou `nada importante`. Prompt
    curto inspirado no `builder-check-prompt.md` (parafraseado, sem copiar).
  - O autor é retomado com a lista e faz a triagem por ferramenta: respondida no plano → atualiza o plano; menor → `registrar_suposicao`;
    do usuário → `perguntar` (uma por cartão, a mais importante primeiro). É a única rodada de perguntas que a checagem gera; não
    há segunda passada (não é laço nem juiz, evitando o erro da v19).
  - Nível: no produto roda sempre (uma vez por projeto; o nível ainda não foi escolhido, DESC-14). Nas bancadas: Econômica não
    roda (só o lint de DESC-06/08/11); Equilibrada roda com modelo medium (piso: nunca light); Forte roda em outro provedor
    (reusa `checarOutroProvedor`, `manager.ts:1730`) com modelo medium ou heavy.
- **Origem**: superpowers `skills/brainstorming/builder-check-prompt.md:1-23` e `SKILL.md` passo 11; guarda de julgamento na escolha
  de modelo (revisor barato advoga o defeito, relatório `superpowers-evolucao.md`).
- **Tipo**: fase-bancada. **Impacto**: alto. **Esforço**: M.
- **Custo**: 1 chamada medium por plano (Equilibrada) ou 1 medium/heavy de outro provedor (Forte); mais o passo de triagem do autor.
- **Como medir**: dúvidas listadas por plano e quantas viram pergunta ao usuário; perguntas durante a implementação e rodadas de
  correção por tarefa com e sem a checagem (bench de bancadas, A/B); % de "nada importante".
- **Depende de**: DESC-03, DESC-04, DESC-14.

### DESC-11. Plano como contrato: `definir_tarefas` v2 com tarefa autossuficiente
- **Problema**: tarefa = título + foco + arquivos opcionais (`fases.ts:416-422`); sem interface com as vizinhas, sem verificação,
  sem padrão do código a seguir; o implementador do front liga telas "pelo contrato que já existir" (`bancada.yaml:154`), que
  muitas vezes não existe (INC-10).
- **Mudança**:
  - Esquema de tarefa: `titulo`, `foco`, `aceite` (ids AC-NNN), `arquivos` (obrigatório em implementação; glob permitido),
    `consome` e `produz` (nomes e assinaturas: rota, tipo, componente, tabela), `verificacao` (`Criterion` ou `revisão humana`),
    `espelhar` (lista `arquivo:linha` de padrões do projeto, ou `"nenhum padrão"`), `nivel` (`mecanica|padrao|julgamento`, marcado
    pelo planejador para o roteamento por papel da dimensão de economia).
  - Validação em código no `run` de `definir_tarefas` (`fases.ts:429-450`): campos obrigatórios; cada `consome` tem de ser
    `produz` de uma tarefa anterior, do contrato aprovado de outra bancada ou de um arquivo existente (checagem por nome;
    com o mapa TS, por símbolo); `espelhar` aponta para arquivo que existe e linha dentro do tamanho dele (sem ler conteúdo);
    AC P0 cobertos (DESC-06).
  - Modelo-base do plano ganha **Restrições globais** (valores literais: versões, plataforma, nomes, limites) e **Foco de revisão**
    (até 5 entradas implícitas que nenhum AC cobre, cada uma presa a uma tarefa).
  - `pedidoDoPasso` (`fases.ts:300`) monta o brief da tarefa por código: restrições globais + tarefa inteira + `consome` resolvido
    (o texto do `produz` da vizinha) + decisões dos temas que tocam a tarefa. O implementador não precisa ler as tarefas anteriores.
  - `TarefaFase` guarda os campos novos e o verificador recebe `aceite` e `verificacao` (ponte com a dimensão de verificação).
- **Origem**: superpowers writing-plans (Global Constraints, Interfaces, Review Focus, Expected; medido: 1 rodada contra 2 a 4);
  ECC `commands/plan.md` (Patterns to Mirror, não inventar padrão) e `blueprint` (passo autossuficiente).
- **Tipo**: ferramenta. **Impacto**: alto. **Esforço**: M.
- **Custo**: tokens a mais por tarefa no plano e no brief (centenas); deve cortar re-exploração do implementador (inferência; no
  superpowers o artefato passado como arquivo cortou o revisor de 33 para 6 turnos).
- **Como medir**: rodadas de correção por tarefa; tarefas reabertas por falta de contexto; leituras de arquivo por tarefa (eventos
  `tool-events`); experimento de "execução a frio" (agente novo executa a tarefa N só com o brief).
- **Depende de**: DESC-06, DESC-02; ataca INC-10 junto com DESC-17.

### DESC-12. Triagem do chefe por "o que falta saber", com três caminhos e catraca
- **Problema**: o chefe só tem "bancada", "TAREFA" ou conversa (`chefe.ts:20-21`); todo trabalho fora das bancadas paga Planner
  heavy + aprovação + Implementer (`plan-and-build.yaml`), inclusive ajuste de uma linha; ou, ao contrário, pedido grande vira
  TAREFA de 6 passos sem descoberta. Regras contraditórias sobre "arquitetura" e "plano" (INC-48).
- **Mudança**:
  - O chefe passa a responder trabalho concreto sempre por bloco, com um campo `caminho`: `direto` (cabe numa mensagem: o
    implementador mostra a mudança inteira e pede um sim), `curto` (plano curto aprovado, DESC-13) ou `bancada` (inicia/retoma a
    bancada que cobre; se não cobre nenhuma e o pedido muda o produto, inicia `produto` com o pedido como feature nova).
  - Campo obrigatório `falta`: lista do que ainda não se sabe e muda o produto (pode ser vazia). Regra em código em
    `extrairBancadas` (`orquestracao.ts:26-73`): `falta` não vazia proíbe `direto` (vira `curto`, que pode perguntar).
  - O caminho aparece numa linha visível ao usuário ("Vou tratar como mudança direta: …"), que pode trocar respondendo.
  - Catraca: se o executor de `direto` ou `curto` precisar perguntar algo de produto, ele sobe de caminho (o `perguntar` no
    caminho direto devolve "isto não é direto: o chefe vai reabrir como plano curto"); nunca desce sozinho.
  - Isto é classificação **depois de entender**, por sinais observáveis (o que falta, toca contrato, toca outra bancada), e só
    escolhe cerimônia; não escolhe modelo (AUC 0,50 medido para dificuldade).
- **Origem**: superpowers brainstorming 7.1 (`SKILL.md:17-44`, saídas a/b/c; dimensionar em voz alta, catraca; HARD-GATE absoluto
  mediu 5/5 de cerimônia desnecessária); ECC orch-pipeline (porte → fases) e plan-orchestrate (falha fechada).
- **Tipo**: chefe. **Impacto**: alto. **Esforço**: M.
- **Custo**: corta Planner heavy nos pedidos triviais; zero tokens a mais no chefe (o bloco já existe).
- **Como medir**: custo por pedido em cada caminho; taxa de troca de caminho pelo usuário (alta = triagem ruim); pedidos `direto`
  que precisaram subir; correções depois de cada caminho.
- **Depende de**: DESC-13; resolve INC-48 (uma regra só).

### DESC-13. Caminho curto no lugar do TAREFA cru: Planner que pergunta, vê o projeto e entrega plano estruturado
- **Problema**: o `TAREFA:` executa a mensagem crua (`session.ts:736-737`) (INC-26); o Planner não pergunta (INC-09), só lê, tem 6
  turnos e o fluxo inteiro bate no teto de 8 iterações (INC-13); a aprovação não tem "Ajustar" (INC-27); sem snapshot nem escopo.
- **Mudança**:
  - `workflows/plan-and-build.yaml` vira `plano-curto.yaml`: o prompt do nó `plan` recebe o resumo do bloco + decisões do
    projeto por tema + `plano/produto.md` (só as capacidades e AC tocadas, se existir) + últimas falas (corrige INC-26).
  - O Planner ganha `perguntar` (mesmo mecanismo de espera de `ferramentasDaFase`) e `registrar_suposicao`, e entrega por uma
    ferramenta `entregar_plano` com esquema: `objetivo`, `suposicoes`, `passos` (até 6, cada um com `verificacao`), `aceite`
    (1 a 3 AC), `arquivos`. O nó `approval` mostra isso formatado.
  - Cartão de aprovação com três opções: Aprovar / Ajustar (texto livre → `{kind: "revise", feedback}`, já aceito pelo núcleo em
    `session.ts:927-934`) / Rejeitar (corrige INC-27). Aprovação presa ao hash (DESC-09).
  - Snapshot git antes do Implementer e `writePaths` dos `arquivos` declarados; limites próprios do chat do projeto (corrige INC-13).
- **Origem**: superpowers (mudança pequena = doc curto, aprovação sempre); karpathy P4 (passo → verificação); ECC /plan (portão
  de confirmação).
- **Tipo**: workflow. **Impacto**: médio. **Esforço**: M.
- **Custo**: igual ou menor que hoje para pedidos médios (o Planner deixa de explorar às cegas); +1 pergunta quando necessário.
- **Como medir**: TAREFAs que param no teto (meta 0); Ajustar × Rejeitar; correções depois do caminho curto.
- **Depende de**: DESC-03, DESC-04, DESC-09; corrige INC-09 (parte Planner), INC-13, INC-26, INC-27.

### DESC-14. A pergunta do nível de verificação: onde, quando e o que roda em cada nível (nesta dimensão)
- **Problema**: a decisão 2 pede que o agente pergunte forte / equilibrada / econômica. Hoje não há nível; o verificador de design
  roda sempre no modelo mais forte de outro fabricante (`manager.ts:1733-1755`), e o resto não roda (INC-02).
- **Mudança**:
  - **Onde e quando (projeto)**: logo depois que o usuário aprova a fase Capacidades da bancada produto. É o primeiro momento
    em que o risco é conhecido (dados pessoais, pagamento, contas e papéis, integrações), então a recomendação tem base. O manager
    abre um **cartão determinístico** (sem chamada de modelo, como o menu inicial e o aviso de outro provedor), tipo novo de `Ask`
    (`kind: "nivel"` em `store.ts`), com as três opções, uma linha cada do que roda, e a recomendada calculada por regra a partir das
    tags do contrato: tag de risco alto (pagamento, dados pessoais, multiusuário com papéis, migração de dados existentes) →
    Forte; app local de uma pessoa → Econômica; o resto → Equilibrada. A resposta grava `ProjectRow.verificacao`.
  - **Se o produto foi pulado**: o cartão aparece na primeira vez que o chefe inicia uma bancada que grava código ou o primeiro
    caminho `curto` (interceptado em `startBench`/no nó `plan`). O caminho `direto` nunca pergunta: usa o nível do projeto, ou, sem
    nível, só as checagens determinísticas (e registra isso como suposição visível).
  - **Por bancada**: a instância herda o nível do projeto (`BenchRow.verificacao?`, ausente = herda). O cartão do Gate 1 de cada
    bancada mostra "Verificação: Equilibrada (do projeto)" e ganha a opção "Mudar o nível desta bancada", que abre o mesmo cartão
    com escopo de bancada. O chefe pode mudar pelo chat (campo `verificacao` no bloco `bancada`). O manager **reabre a pergunta
    sozinho** só quando o contrato da bancada tem tag de risco alto e o nível efetivo é Econômica.
  - **O que roda em cada nível nesta dimensão** (a descoberta em si, as perguntas de produto e as suposições visíveis são iguais
    nos três: o nível controla verificação, não o direito de perguntar):

| Item da especificação | Econômica | Equilibrada | Forte |
|---|---|---|---|
| Perguntas de produto (decisão 3), suposições visíveis, contratos externos (DESC-03/04/07) | sim | sim | sim |
| Lint determinístico do plano: AC, termos vagos, cobertura AC→tarefa, consome/produz, `espelhar` existe, TBD com método (DESC-06/08/11) | sim | sim | sim |
| Builder check do produto (DESC-10) | sim (uma vez por projeto) | sim | sim, em outro provedor |
| Builder check do plano de cada bancada | não | 1 passada, medium | 1 passada, outro provedor, medium ou heavy |
| Revisão adversarial do plano (blueprint) | não | não | sim, se o plano tem 8+ tarefas ou tag de risco alto; 1 passada, corrige só críticos |
| Verificação exigida dos AC nas bancadas de código | `revisão humana` aceita | executável obrigatória para AC P0 | executável para todo AC de código, ou justificativa registrada como suposição de custo alto |
| Suposições no cartão | listadas | custo alto destacado e exige confirmação no Gate 1 | idem + o checador classifica se alguma suposição muda o produto (vira pergunta) |
| Projeto existente (DESC-15) | `projeto.md` só do mapa determinístico | + síntese light do `projeto.md` | + comportamentos existentes com âncora conferida por grep |

- **Origem**: decisão 2 do dono; karpathy §8.3 (proposta de tabela por nível); superpowers (piso de tier para julgamento).
- **Tipo**: ui. **Impacto**: alto. **Esforço**: M.
- **Custo**: a pergunta é zero tokens; cada nível tem custo previsível pela tabela.
- **Como medir**: distribuição dos níveis escolhidos; % de troca por bancada; por nível, correções pós-implementação e US$ por
  projeto (é o dado que permite ao dono calibrar a recomendação).
- **Depende de**: DESC-01, DESC-10; coordenar com a dimensão de verificação (o mesmo campo controla os verificadores).

### DESC-15. Projeto existente: reconhecimento e comportamentos existentes antes da descoberta
- **Problema**: a memória do projeto (`loadProjectContext`, `src/workbench/project-context.ts:186`) está implementada e nunca é
  chamada (INC-18); nenhuma fase lê o código existente antes de perguntar, então o agente pergunta o que o projeto já responde ou
  inventa convenções.
- **Mudança**:
  - Fase **F0 Reconhecimento** na bancada produto, ativada quando a pasta do projeto já tem código (detecção por manifesto:
    `package.json`, `pyproject`, `Cargo.toml` etc.; não conferi se o Armes já cria projeto sobre pasta existente: confirmar).
  - Parte determinística (zero tokens): o mapa de código nativo em TS (decisão 1; proposta da dimensão de memória/mapa) gera
    stack, comandos, árvore de 2 níveis, pontos de entrada, módulos mais ligados e lacunas (inspirado no relatório do graphify).
  - Parte de modelo, conforme o nível (DESC-14): `plano/projeto.md` com menos de 100 linhas (comandos, Golden Files reais,
    DONTs) e, no Forte, **Comportamentos existentes** no formato do spec-miner: WHEN/THEN e invariantes com `enforced:
    arquivo:função` e "verificado em <commit>"; dúvida vai para "incerto", nunca inventada; leitura limitada (amostra, até 15
    arquivos por capacidade).
  - Conflito de estilo com sinal forte vira `perguntar` (uma por vez, com evidência); minoria fraca vira DONT sozinha.
  - `projeto.md` entra no **prefixo estável** dos agentes (liga INC-18), atualizado só no fim de uma bancada, nunca por turno.
  - A descoberta F1-F3 passa a perguntar só sobre a mudança pedida.
- **Origem**: ECC `skills/codebase-onboarding/` (Glob/Grep sem ler tudo; < 100 linhas; "não deu para determinar"),
  `agents/spec-miner.md:29-125`, `inherit-legacy-style` (limiar de sinal); superpowers "olhar antes de perguntar" (`SKILL.md:56-60`).
- **Tipo**: fase-bancada. **Impacto**: médio. **Esforço**: G.
- **Custo**: uma execução de reconhecimento por projeto existente; prefixo fixo cacheável.
- **Como medir**: perguntas recusadas por "o projeto responde" (amostragem manual); "não foi assim que fizemos" do usuário;
  desvio de estilo apontado pelo revisor.
- **Depende de**: dimensão memória/mapa (mapa TS); DESC-01; corrige INC-18 em parte.

### DESC-16. Infraestrutura e bancadas necessárias decididas no produto, aplicadas pelo manager
- **Problema**: a infraestrutura é decidida dentro da Front-end (`bancada.yaml:54-59`), escrita em prosa no plano, e não muda as
  bancadas do projeto (INC-22): app local recebe API e banco; projeto pode nunca concluir.
- **Mudança**: a decisão de infraestrutura (nível local / pequena equipe / multiusuário, contas, onde ficam os dados) vai para a
  fase Capacidades do produto, com o guia `infra.md` movido para `bancadas/produto/guias/`. O `concluir_fase` dessa fase exige
  o campo estruturado `bancadas_necessarias: [{id, porque}]`; o manager aplica: marca as outras como "não se aplica" (não contam
  para "concluído", `manager.ts:829`) e propõe anexar as que faltam (cartão). A fase Infraestrutura sai da Front-end (ou vira
  leitura da decisão).
- **Origem**: ECC product-capability (saída de handoff estruturada); `armes-fluxo.md` G-02/INC-22.
- **Tipo**: fase-bancada. **Impacto**: médio. **Esforço**: M.
- **Custo**: neutro (a fase muda de lugar).
- **Como medir**: projetos com bancadas inúteis rodando (meta 0); projetos que chegam a "concluído".
- **Depende de**: DESC-01, DESC-08; corrige INC-22.

### DESC-17. Contrato entre bancadas antes da implementação, como dependência por artefato
- **Problema**: a ordem web é Front-end, Banco, API (`manager.ts:88`) e a Front-end vai da descoberta à implementação inteira antes
  de existir contrato (INC-10); a "ordem natural" é prosa no `BANCADA_HELP` (`orquestracao.ts:112`).
- **Mudança**: campo `requer` por fase no YAML (`requer: ["api:contrato", "banco-de-dados:contrato"]` nas fases de implementação
  da Front-end que chamam dados). O manager (`encadear`/`startBench`) não inicia a fase enquanto a fase D2 da bancada exigida não
  estiver aprovada (com hash), e diz ao chefe qual iniciar. A D2 da API grava `openapi/`; o brief do front cita o contrato aprovado
  em `consome` (DESC-11). Mudança de contrato depois de aprovado reabre o Gate 1 dos consumidores.
- **Origem**: ECC `skills/contract-first/SKILL.md` (nunca implementar antes do contrato; protocolo de mudança).
- **Tipo**: workflow. **Impacto**: alto. **Esforço**: M.
- **Custo**: zero de modelo; muda a ordem, não a quantidade.
- **Como medir**: rotas chamadas pelo front que não existem no contrato (checagem determinística na dimensão de verificação);
  retrabalho de integração.
- **Depende de**: DESC-02, DESC-11; corrige INC-10. (Sobreposição com a dimensão de orquestração: aqui só a regra de planejamento.)

### DESC-18. Perguntas concentradas na descoberta: na implementação, `registrar_decisao` em vez de `perguntar`
- **Problema**: o implementador pode perguntar no meio da tarefa (`fases.ts:295`), o que encerra a execução e fura o "testar antes
  de parar" (INC-20); dúvidas de implementação viram paradas, e as decisões tomadas não ficam registradas.
- **Mudança**: em fases `tipo: implementacao`, `ferramentasDaFase` entrega `registrar_decisao` (`{tema, decisao, porque,
  custo_se_errado}`, não encerra, grava no registro com `origem: "agente"`) e só entrega `perguntar` com `motivo` obrigatório entre
  quatro valores: `destrutiva`, `seguranca`, `efeito_externo`, `plano_impossivel`. O cartão de checkpoint lista "Decisões que tomei"
  e "Pendências menores" por inteiro. Uma pergunta de produto descoberta tarde (plano impossível) reabre o Gate 1 da bancada, em
  vez de virar conversa solta.
- **Origem**: superpowers "rulings, não paradas" (v6.3.0) e as quatro paradas; ECC intent-driven (revisão `[revised]` no meio).
- **Tipo**: ferramenta. **Impacto**: médio. **Esforço**: M.
- **Custo**: menos execuções interrompidas; decisões custam alguns tokens.
- **Como medir**: perguntas durante a implementação (meta: só as 4 paradas); decisões do agente revertidas pelo usuário.
- **Depende de**: DESC-04, DESC-05; ajuda INC-20.

### DESC-19. Métricas de perguntas e de especificação, determinísticas
- **Problema**: o Armes não mede se a descoberta tira as dúvidas certas; a métrica das técnicas é só "terminou" (INC-17) e não há
  medição do app desde 08/12 (INC-43).
- **Mudança**: em `src/tecnicas/metricas.ts` e eventos do `store`, sem LLM no cálculo:
  - perguntas por fase e por bancada; recusas de `perguntar` por motivo (`muda` vazio, processo, já respondida);
  - respostas "tanto faz / você decide / qualquer um" (regex) → enchimento;
  - suposições registradas e % revertidas; decisões substituídas por tema;
  - perguntas durante a implementação; Gate 1 com "Pedir ajuste"; correções pós-implementação por tema (ligadas a pergunta,
    suposição ou nada);
  - AC por capacidade, % com verificação executável, AC P0 sem tarefa (deve ser 0 por construção);
  - US$ e turnos da descoberta por projeto.
  - Painel por projeto e linha no `ResumoEstado` para o chat global.
- **Origem**: superpowers (métricas de brainstorming: enchimento, porquê antes da abordagem, construir antes da aprovação);
  ECC GateGuard (perguntou / obteve o fato / turnos / US$).
- **Tipo**: medicao. **Impacto**: médio. **Esforço**: P.
- **Custo**: zero tokens.
- **Como medir**: é o instrumento; validar com 2 projetos reais conferidos à mão.
- **Depende de**: DESC-03, DESC-04, DESC-05.

### DESC-20. Bench de intenção oculta com usuário simulado respondendo `perguntar`
- **Problema**: sem medir, as propostas acima são opinião; o bench atual mede problemas de uma função, sem usuário (inferência pelo
  relatório de história do Armes; não conferi a estrutura de `bench/`).
- **Mudança**: `bench/intencao/` com cenários YAML: pedido de ticket comum (sem sinalizar a ambiguidade), **um** fato decisivo só
  na cabeça do usuário (metade de contrato externo, metade de produto), um oráculo oculto determinístico (arquivo, teste ou seção
  do plano). Um modelo barato faz o usuário: responde só o que for perguntado, nunca se oferece, registra o fato revelado e
  responde "tanto faz" a pergunta de processo. Roda o fluxo real (bancada produto e uma bancada fina, ou caminho curto).
  Metodologia do ECC: hipóteses e tamanho fixados antes, pares por cenário e repetição, McNemar exato, braço placebo (perguntas
  genéricas), avaliador checado antes (versão ingênua tira < 1, referência tira 1), cenários escritos sem olhar a solução.
- **Origem**: ECC `docs/gateguard/question-effectiveness.md` (via `ecc-commands-hooks-rules.md` §7, A2); superpowers (cenários
  com usuário e nota cega).
- **Tipo**: medicao. **Impacto**: alto. **Esforço**: G.
- **Custo**: dinheiro de bench (ordem de US$ 10-15 por rodada confirmatória, como a do ECC: 96 sessões por US$ 12,42; com modelos
  do Armes pode ser menos). Precisa de orçamento autorizado pelo dono.
- **Como medir**: métrica primária, oráculo passou; secundárias: perguntou, obteve o fato, perguntas de enchimento, turnos, US$.
  Primeiro experimento: `perguntar` atual × `perguntar` v2 (DESC-03) + contratos externos (DESC-07).
- **Depende de**: DESC-03; usa DESC-19.

### 3.1 Ordem sugerida
1. DESC-03, DESC-05, DESC-09, DESC-19 (pequenos, estruturais, destravam o resto).
2. DESC-04, DESC-06, DESC-08, DESC-07 (suposições, AC e gates).
3. DESC-02 com DESC-11 (motor genérico e plano como contrato), DESC-13, DESC-12.
4. DESC-01 + DESC-16 + DESC-14 (bancada produto e a pergunta do nível), DESC-10.
5. DESC-17, DESC-18, DESC-15; DESC-20 em paralelo desde o passo 2 para medir cada degrau.

---

## 4. O que NÃO trazer, e por quê

| Não trazer | Por quê |
|---|---|
| Perguntas em conjunto do plan-prd (FRAME com 4 perguntas numa mensagem) | contraria "uma por vez" (decisão 3); a ferramenta `perguntar` já impõe uma, e isso é um ponto forte |
| Fase GROUND de evidência de mercado e o product-lens (nota de 0 a 10, ICE, jornada cronometrada) | o usuário do Armes constrói o próprio app; perguntar evidência é enchimento. O que não tem base vira "a validar" sem pergunta |
| HARD-GATE absoluto e cerimônia completa para todo pedido | o superpowers mediu que o texto absoluto empurra tarefa limitada para cerimônia completa (5/5); a aprovação fica, o artefato escala |
| O GateGuard em si (negar a primeira edição e exigir fatos) | o próprio ECC mediu +35% a +45% de turnos sem ganho confirmado (p = 0,21); só a lição (contratos externos) e a metodologia |
| Classificador de porte para escolher modelo | AUC 0,50 medido no Armes; a triagem (DESC-12) escolhe só cerimônia, é visível e trocável |
| Revisão de documento por subagente em laço, ou revisor de spec a cada fase | o superpowers trocou isso por builder check de uma passada (v7.0) e por autorrevisão (v5.0.6); a v19 do Armes mostrou verificador que dobra custo sem discriminar |
| Planner "deliberadamente ambicioso" (gan-planner, 12 a 16 features) | contraria MVP e "menos correções"; aumenta a superfície a verificar |
| Copiar `CLAUDE.md` do karpathy ou o texto das skills no prompt do chefe, das bancadas ou do Planner | prosa no prompt geral ficou no ruído em 4 tentativas; cada princípio vira campo ou gate |
| Sprints, pontos e velocidade do story-lifecycle | cerimônia de equipe; só a máquina de estados e "feito com evidência" interessam |
| Companheiro visual do superpowers e plan-canvas do ECC (servidores locais) | o Armes já tem artefatos HTML e captura no app; execução zero para conteúdo importado |
| Pesquisa externa obrigatória antes de planejar (search-first sempre) | caro e sem medição de ganho; usar só quando a tarefa adiciona dependência ou integração |
| Pedir "pronto? algum bloqueio?" antes de cada tarefa (story-lifecycle `implement`) | é pergunta de processo; contraria a decisão 3 |
| Mostrar a lista inteira de perguntas do builder check numa mensagem (como o superpowers faz) | no Armes vira cartões, um por vez, ordenados por importância |

---

## 5. Riscos e perguntas em aberto para o dono

### Riscos
- **Mais cerimônia no começo**: a bancada produto mais D1/D2 em cada bancada somam execuções antes do primeiro código. Mitigação:
  a triagem (DESC-12) mantém pedidos pequenos fora disso, e o caminho "Pular" (hoje `OPC_PULAR`) continua para quem quer ir direto,
  com as lacunas registradas como suposições.
- **Validação em código rígida demais**: termos vagos e `muda` podem recusar perguntas legítimas e gerar laço de recusas.
  Mitigação: listas curtas, mensagem de erro com o conserto, contador de recusas por passo nas métricas (DESC-19) e teto de 2
  recusas iguais antes de aceitar com aviso.
- **Bloco de decisões crescendo no pedido**: o registro do projeto inteiro em todo passo pode custar tokens e quebrar o cache se
  mudar a cada turno. Mitigação: injetar no pedido do passo (parte variável, como hoje), filtrado pelos temas da bancada; medir.
- **Builder check barato advogando o plano**: revisor fraco elogia defeito (superpowers: Haiku 0/10). Por isso o piso medium.
- **Mover infraestrutura para o produto** muda a Front-end que já funciona; precisa de migração do estado de projetos em andamento
  (fases aprovadas, `b.fase`).
- **AC escritos pelo próprio planejador** podem ser fracos e virar contrato ruim; o Gate 1 humano e o builder check são as defesas,
  e o bench (DESC-20) precisa medir isso.
- **Duas fontes de verdade** se o agente continuar editando as seções Decisões/Suposições à mão: o app precisa ser o único a
  escrevê-las (DESC-05), e o `gravarEm` do implementador não deveria incluir `plano/**` (hoje inclui, `bancada.yaml:148`).

### Perguntas em aberto (só o dono responde)
1. A etapa de produto deve ser **sempre** a primeira bancada (inclusive hardware), ou só em projeto novo e feature grande?
   Recomendação: sempre em projeto novo; em feature nova, quando a triagem marca `falta` com item de produto.
2. A Infraestrutura sai da Front-end para o produto (DESC-16), ou fica nas duas (o produto decide o nível; a Front-end detalha)?
3. Onde perguntar o nível de verificação quando o usuário pula o produto: no primeiro início de bancada que grava código (proposta)
   ou já no menu de criação do projeto?
4. Regra de recomendação do nível (tags de risco → Forte; local de uma pessoa → Econômica): aceita como ponto de partida, para
   calibrar com os dados de DESC-14/DESC-19?
5. No caminho `direto` sem nível escolhido, aceita rodar só as checagens determinísticas sem perguntar (proposta), ou prefere que
   pergunte sempre na primeira vez?
6. O chefe continua sem ferramentas (proposta: sim; a descoberta fica na bancada produto), ou ganha leitura de `plano/produto.md`
   para responder dúvidas com base no plano? (Afeta cache e custo do chefe.)
7. Para projeto existente, o Armes já abre pasta com código como projeto? Se não, DESC-15 depende de uma entrada nova
   ("Abrir projeto existente").
8. Orçamento para o bench de intenção oculta (DESC-20): pode-se gastar da ordem de US$ 15 a 30 nas primeiras rodadas?
