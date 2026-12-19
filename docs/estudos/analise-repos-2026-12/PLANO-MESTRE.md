# PLANO-MESTRE: processo de desenvolvimento do Armes

- Data: 17/12/2026. Base: `C:/Users/breno/Projects/armes`, branch `main`, commit `1405cec` (os encaixes citados foram reconferidos neste commit: `manager.ts:1117`, `fases.ts:129-133`, `session.ts:1186-1192`, `loop.ts:335`, `manager.ts:1804`, `manager.ts:1002`, `armes.config.yaml:95`, `profile.ts:42`, `store.ts:41,50`, `bancada.ts:24`, `orquestracao.ts:92`).
- Insumos: as seis comparações por dimensão (`dim-*.md`), as 64 inconsistências conferidas (`inconsistencias-armes.md`, ids **INC-NN**) e os relatórios por repositório em `scratchpad/analysis/`. Os arquivos de terceiros citados no Apêndice A existem nos clones (conferido com `ls`); o conteúdo deles foi tratado como dado.
- Ids estáveis: mantive os ids das dimensões (**DESC** descoberta, **EXEC** execução, **VERI** verificação, **CONT** continuidade, **ECON** economia/medição, **CHEF** ciclo e chefe) e os **INC** na Onda 0. Quando duas propostas eram a mesma, fica um id e os outros aparecem em "Funde".
- Escalas: impacto alto/médio/baixo; esforço **P** (até 3 dias), **M** (1 a 2 semanas), **G** (mais de 2 semanas). **[MEDIR]** = não vira padrão sem passar pelo ledger de promoção (ECON-12) com o critério indicado. Sem a marca, é correção ou instrumento que entra direto (com teste).
- "Inferência" marca o que não foi conferido em execução. Custos relativos são estimativas até a linha de base (ECON-20) existir.

---

## 0. Resumo executivo

### Diagnóstico (6 frases)
1. O Armes já tem as peças certas (cartões que sobrevivem, uma pergunta por vez, snapshot git por execução, funil barato→caro, juiz que falha fechado, eventos tipados de ferramenta), mas no app as portas de qualidade **falham abertas**: `check` esgotado aprova (INC-04), parecer sem veredito aprova (INC-05), tarefa reprovada vira feita (INC-06) e "testar antes de parar" aceita `ls`, recusa e tempo esgotado (INC-07, INC-20).
2. Boa parte da verificação declarada não roda: revisores e verificadores das bancadas finas nunca executam (INC-02), nenhuma bancada tem verificação executável (INC-03), o corpo das skills nunca chega ao agente (INC-08) e detectores e proteção de testes só existem no bench (INC-40).
3. Não existe ciclo de vida: nada especifica o produto nem define critério de aceite, o front implementa antes do contrato (INC-10), "Integração" e "Entrega" são rótulos (INC-33) e só a Front-end pergunta, e só sobre visual (INC-09).
4. A continuidade depende de uma janela móvel de decisões misturada com aprovações (INC-36, INC-15), de bancadas em silos (INC-11) e de um chefe com 8 falas voláteis (INC-14) que encadeia às cegas (INC-12) e perde a aprovação do usuário no repasse (INC-01).
5. Nada mede o objetivo do dono: sucesso é "terminou" (INC-17), a atribuição de técnicas está contaminada (INC-19) e o app não é medido desde 08/12 (INC-43).
6. Os cinco repositórios convergem no que o bench do Armes já provou: regra em campo obrigatório, gate em código e ambiente de ferramenta; evidência tirada dos eventos e nunca do relato; laço de correção escopado ao diff; juiz LLM só atrás das portas determinísticas e só onde o usuário escolhe pagar.

### Fluxo-alvo
```
PROJETO NOVO ──(código)──► chefe inicia a bancada PRODUTO          [projeto existente: F0 Reconhecimento antes]
E1 PRODUTO   F1 Intenção → F2 Escopo/MVP → F3 Capacidades + AC + contratos externos + infraestrutura
             checagem do construtor (1 passada) → perguntas do usuário, 1 por vez, só o que muda o produto
             GATE P: cartão do plano/produto.md (aprovação presa ao hash) + suposições visíveis
             CARTÃO DO NÍVEL (código, sem LLM): Forte | Equilibrada | Econômica, recomendação por regra
             manager aplica bancadas_necessarias (as demais ficam "não se aplica")
E2 ARQUITETURA E CONTRATOS   cada bancada necessária: D1 Contexto e dúvidas → D2 Contrato e tarefas
             ordem calculada por produz/consome; contrato-api e esquema aprovados antes dos consumidores
             GATE A por bancada: plano + tarefas (AC, verificação, arquivos) com hash; nível visível e trocável
E3 CONSTRUÇÃO   por tarefa: brief por código → autor → concluir_tarefa (G0 com saída 0)
             → portões grátis (escopo, integridade, slop, segurança) → revisor LLM conforme o nível
             → laço convergente (só o diff da rodada) → aprovada | aceita com pendência | reprovada (cartão)
             fim de bancada: concluir_bancada (handoff com evidência) → PORTÃO DE ENCADEAMENTO → chefe
E4 INTEGRAÇÃO   rotas × OpenAPI, modelos × migrações, plano × entregue, build/test na raiz, smoke (ou e2e)
E5 REVISÃO FINAL   determinística em todos os níveis + passada de conformidade só no Forte [MEDIR]
E6 ENTREGA   gate na árvore atual + lista exaustiva de suposições → Gerar versão | Publicar | Manter
PEDIDO AVULSO ──► chefe declara o caminho: direto | curto | bancada (+ campo "falta"); a catraca só sobe
```

### As 10 mudanças de maior impacto
| # | Mudança | Ids | Por que |
|---|---|---|---|
| 1 | Portas que falham abertas passam a falhar fechadas | INC-04/05/06/07/20 (EXEC-01, EXEC-02, VERI-02, VERI-06 na forma mínima) | Hoje "Concluído" pode ser mentira; tudo o que vem depois herda o erro |
| 2 | Régua honesta e linha de base do app | ECON-01, ECON-03, ECON-17, ECON-20, CHEF-03 | Sem ela nenhuma mudança de fluxo pode ser promovida (princípio do projeto) |
| 3 | Funil determinístico G0 ligado e conclusão de tarefa só com saída 0 | VERI-03, EXEC-03, EXEC-02, EXEC-06, EXEC-07 | Custo zero de token; pega o erro grosseiro antes de qualquer LLM |
| 4 | Registro de decisões com tema e status, suposições visíveis, `perguntar` v2 | CONT-03, DESC-04, DESC-03, DESC-18 | Implementa a decisão 3 e acaba com a janela móvel e os silos |
| 5 | Handoff com evidência validada e portão de encadeamento | CONT-04, CONT-05, CONT-02 | O chefe deixa de encadear às cegas; entrega vazia ou com pendência para |
| 6 | Bancada `produto` com AC observáveis, contratos externos e gate de fase | DESC-01, DESC-06, DESC-07, DESC-08, DESC-10 | Tira as dúvidas que mudam o produto antes de construir |
| 7 | Três níveis de verificação: política em código e cartão determinístico | VERI-07 (funde ECON-09, CHEF-06, DESC-14, CONT-20) | Decisão 2; dá ao usuário o controle do custo sem afrouxar as portas |
| 8 | Contratos entre bancadas com hash e ordem calculada | CONT-06, CHEF-09, VERI-14 | Acaba com o front inventando rotas e com a divergência entre bancadas |
| 9 | Descoberta genérica e plano como contrato em todas as bancadas | DESC-02, DESC-11, EXEC-05 | Bancadas finas passam a perguntar, planejar e rodar por tarefa |
| 10 | Ciclo de vida em código com integração e gate de entrega | CHEF-04, CHEF-18, CHEF-19, CHEF-16 | "Concluído" passa a significar app que sobe, testes verdes e AC cumpridos |

### O que fazer primeiro, e por quê
1. **Onda 0 (1 a 2 semanas, quase tudo P).** Corrigir as aprovações silenciosas, o repasse do chefe, o classificador de comandos, os tetos do TAREFA e as contradições de texto. Motivo: hoje o app afirma sucesso sobre entrega reprovada e perde respostas do usuário; qualquer medição feita antes mede o defeito.
2. **Régua antes de fluxo (início da Onda 1).** ECON-01 (métrica completa), ECON-17 (contrato do fluxo na CI, US$ 0) e ECON-20 (linha de base com os modelos reais do app). Motivo: "medir antes de promover" só existe com régua; a última medição do app é de 08/12.
3. **Depois, fundações baratas:** portas determinísticas (G0, evidências, integridade, escopo) e memória de passagem (registro, `<estado_projeto>`, handoff). Só então o fluxo completo (produto, níveis, contratos, ciclo), que depende das duas.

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
| P1 | Portas que falham abertas | INC-04 (`session.ts:1190`), INC-05 (`fases.ts:131`), INC-06 (`fases.ts:175-178`), INC-07 (`loop.ts:335`), INC-20 (`loop.ts:347-348`); achado novo: o chat usa outro regex (`manager.ts:1804`) e pode dizer "reprovado" enquanto o estado registra "aprovado" | Erro segue adiante como sucesso; o chefe encadeia sobre base quebrada |
| P2 | Verificação declarada que não roda | INC-02, INC-03, INC-08, INC-40, INC-19 | O anti-slop de código e a revisão independente não existem no app |
| P3 | Sem especificação, critério de aceite ou suposição; perguntas sem filtro | INC-09, INC-52; nenhuma ocorrência de "suposi" em `src/`; `perguntar` exige opções e deixa a recomendação opcional (`fases.ts:342-346`) | Dúvidas viram decisões silenciosas das bancadas finas |
| P4 | Continuidade frágil | INC-11, INC-12, INC-14, INC-15, INC-18, INC-23, INC-36, INC-49, INC-55 | Erros de continuidade entre bancadas e sessões; usuário repete o que já disse |
| P5 | Sem ordem nem contrato entre bancadas | INC-10, INC-22, INC-33, INC-34, INC-35 | Retrabalho de integração; projeto que nunca conclui |
| P6 | Caminho TAREFA frágil | INC-13 (teto de 8 chamadas), INC-26, INC-27, INC-48 | Tarefa real para no meio; "faz aquilo que falamos" vira tarefa vazia |
| P7 | Custo sem régua | INC-25 (verificador heavy por tarefa), INC-41 (planejador sempre heavy), INC-28 (resumo LLM por passo), INC-37 (prefixo do chefe não cacheável), INC-39 (`read_file` sem teto), INC-38 (sem afinidade de sessão), INC-16 (perfil medido ≠ o que roda) | Os maiores centros de custo rodam sem escolha do usuário |
| P8 | Medição e documentação que enganam | INC-17, INC-19, INC-42, INC-43; INC-44, INC-45, INC-46, INC-62, INC-63, INC-64 | Decisões tomadas sobre números que não valem para o app |
| P9 | Textos que se contradizem | INC-24, INC-29, INC-30, INC-31 (no canal de ferramenta, o de maior peso medido), INC-32, INC-47, INC-51, INC-53, INC-54 | Regras opostas, rodadas de correção inúteis |

Causa comum: as peças existem, mas nenhuma camada junta "o que foi decidido, o que foi entregue, como se sabe, o que ficou pendente e quem precisa ler", e as regras moram em prosa, o canal que o bench mediu como sem efeito.

---

## 2. Princípios do novo fluxo

| Princípio | Origem | Consequência prática |
|---|---|---|
| Memória e mapa nativos em TypeScript | Decisão 1 do dono | Registro, handoffs, observações e índice FTS5 no SQLite do Armes (`src/projects/store.ts`); mapa em `src/mapa/` com a API do compilador TS; nada de processo graphify ou claude-mem; ideias e formatos copiados, nunca executáveis |
| O agente pergunta o nível (Forte, Equilibrada, Econômica) | Decisão 2 | Cartão determinístico `Ask.kind = "verificacao"` criado por código; política única em `src/projects/verificacao.ts`; sem teto de custo; trocável por bancada e a qualquer momento, valendo no passo seguinte |
| Perguntar só o que muda o produto, uma por vez, com opções e recomendação; o resto vira suposição visível | Decisão 3 | `perguntar` v2 com `muda` e `tema` obrigatórios e recusa de pergunta de processo; `registrar_suposicao` para todo agente principal; suposições listadas de forma exaustiva nos cartões e no gate de entrega |
| Medir antes de promover; promoção sempre humana | Princípio do projeto | Técnicas novas nascem `ativa: false`; ledger com hipótese e regra de decisão escritas antes (ECON-12); itens [MEDIR] neste plano |
| Execução zero para conteúdo importado | Princípio do projeto | Nada dos repositórios roda; scripts do projeto do usuário só rodam sem aprovação quando o hash do script foi aprovado uma vez (EXEC-03) |
| Bancada é definição reutilizável fora do projeto | Princípio do projeto | Campos novos (`fasesBase`, `verificacao`, `tipoEntrega`, `produz`/`consome`, `checklist`, `criterios`, `exige`, `verificacaoRecomendada`) vão no `bancada.yaml`; escolhas do projeto (nível, estado, versões consumidas) ficam na instância (`BenchRow`) |
| Cada projeto tem um chefe que inicia as bancadas sozinho | Princípio do projeto | O código calcula o que está pronto (`proximasProntas()`) e o que bloqueia; o chefe aciona e explica; os portões de encadeamento são código, não prosa |
| O chat global consulta os chefes | Princípio do projeto | Consulta só de estado, sem textos de orquestração (CHEF-20); pendências entre projetos derivadas sem LLM |
| Prosa no prompt geral não ajudou (4 tentativas) | Bench | Nenhuma regra nova vai para o prompt geral de chefe, bancada ou Planner; regra vira campo obrigatório, validação, gate ou descrição de ferramenta |
| Regra na descrição de ferramenta ajudou (+13) | Bench | Regras de conteúdo vão nas descrições de `perguntar`, `registrar_suposicao`, `concluir_tarefa`, `relatar_parecer`, `verificar`, `concluir_bancada` (texto fixo, no prefixo cacheável) |
| Corrigir o ambiente das ferramentas foi o maior ganho (v17) | Bench | Classificador de comandos, erros com recuperação, tetos de leitura, sintaxe por edição, comandos de verificação sem aprovação travando (EXEC-01, EXEC-03, EXEC-18, ECON-10) |
| Verificador genérico no fim dobrou o custo sem discriminar (v19); juiz que só lê texto reprovou 58% das certas | Bench | Nenhum juiz LLM genérico no fim; revisor LLM só depois do G0, com critério, pacote de diff e prova ancorada, veredito calculado em código, piso medium, outro provedor; revisão final só no Forte, escopada e [MEDIR] |
| Fuzz gerado verifica melhor, mas custa caro | Bench | Testes próprios do verificador só no Forte e só onde há contrato executável (OpenAPI, esquema) |
| Podar histórico (+28% a 45%) e orçamento por turno (2,8x) quebram o cache | Bench | Nada de poda; `<estado_projeto>` montado uma vez por execução e nunca reescrito; nível e custo nunca entram no prompt por turno; recomeço semeado só em fronteira (CONT-16) |
| Classificar dificuldade antes não discrimina (AUC 0,50) | Bench | Nada escolhe modelo ou nível por classificação prévia; a triagem do chefe decide só a cerimônia, depois de entender, dita em uma linha e trocável pelo usuário |

---

## 3. Fluxo-alvo

### 3(a) Ciclo de vida do projeto

Estado em código: `ProjectRow.ciclo = { etapa, faltas: Record<etapa, string[]> }`, com `etapa ∈ produto | arquitetura | construcao | integracao | revisao | entrega | entregue`, avaliado pela função pura `avaliarCiclo(projeto, bancadas, registro)` em `src/projects/ciclo.ts` (CHEF-04). O chefe recebe "Etapa: X; para avançar falta: ..." derivado, sem LLM. O usuário pode "Seguir mesmo assim" em qualquer gate; isso vira decisão registrada (tema `ciclo:<etapa>`).

| Etapa | Quem conduz | Perguntas ao usuário (só o que muda o produto) | Artefatos | Gate de saída (código) | Suposições visíveis | Nível de verificação |
|---|---|---|---|---|---|---|
| E0 Criação | UI + chefe (mensagem fixa) | nenhuma além do formulário | `ProjectRow` com `brownfield` detectado por manifesto (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`) | — | — | ainda não existe |
| E1 Produto | bancada `produto` (agente `produto`, papel planejador, medium por padrão), iniciada pelo chefe | F1: o porquê, quem usa e em que situação, o que seria fracasso (pergunta aberta, `tipo: intencao`); F2: o que entra na v1, abordagem (escolha com recomendação); F3: regras de negócio, papéis, retenção, contratos externos que importam | `plano/produto.md` (seções fixas abaixo) | `concluir_fase` de F3 passa em `exige` (DESC-08): nenhuma seção obrigatória "a definir", AC válidos (`lerAceites`), todo item de contratos externos com estado, `bancadas_necessarias` preenchido; depois GATE P (cartão com hash) aprovado | seção Suposições gerada do registro; cartão lista custo alto primeiro, com "Revisar" | cartão do nível logo após o GATE P |
| E2 Arquitetura e contratos | cada bancada necessária, na ordem de `produz`/`consome` | D1: só temas do domínio que mudam o produto (ex.: API com conta e papéis; banco com exclusão de dados) | `plano/<bancada>.md`; contratos declarados em `produz` (`openapi/openapi.yaml`, `db/schema.*`, `plano/front-end.md`) | toda bancada necessária com GATE A aprovado (plano + tarefas com hash); todo contrato consumido aprovado | suposições do domínio no cartão do GATE A | builder check do plano conforme o nível; cartão mostra o nível da bancada |
| E3 Construção | bancadas, por tarefa; chefe encadeia | nenhuma, salvo as 4 paradas (destrutiva, segurança, efeito externo, plano impossível) | código, testes, evidências por tarefa, handoff por bancada (`project_handoffs`) | toda bancada necessária com `concluir_bancada` sem pendência bloqueante e G0 verde | "Decisões que tomei por você" no checkpoint de fase e no fim da bancada | portões e revisores conforme a tabela da seção 4 |
| E4 Integração | código (checagens) + bancada dona de cada falha | nenhuma | relatório de integração (cartão + `ResumoEstado`) | checagens cruzadas verdes (VERI-14), build e testes na raiz, migrações do zero, smoke (Equilibrada) ou e2e dos AC (Forte) | — | seção 4 |
| E5 Revisão final | código; no Forte, um revisor de outro provedor | nenhuma | pacote de diff do projeto desde o início da construção | parte determinística verde; no Forte, uma onda de correção e re-revisão escopada | suposições ainda abertas listadas | seção 4 |
| E6 Entrega | código + usuário | uma: o que fazer com a versão (menu) | `README` com "como rodar", `.env.example` sem segredo, versão | gate de entrega (CHEF-19) na árvore atual | lista exaustiva, com "aceitar todas" ou revisar | igual em todos |

**E0 Criação.** O usuário cria o projeto. O manager detecta código existente (`brownfield = true`). O chefe publica uma mensagem fixa (sem LLM), "Vou começar entendendo o produto", e chama `startBench(pid, "produto", { peloChefe: true })`. O cartão oferece "Pular o produto": vira decisão registrada; o que faltaria saber vira suposição das bancadas, e o nível passa a ser perguntado no primeiro `startBench` que grava (fallback da seção 4.4). Projeto existente começa por F0 Reconhecimento (Onda 3, DESC-15); até lá, D1 lê `AGENTS.md`/`CLAUDE.md` via CONT-01.

**E1 Produto.** Bancada reutilizável `bancadas/produto/bancada.yaml` (DESC-01), com `modelo-plano.md` próprio:
- F1 Intenção: eco do pedido nas palavras do usuário; "acho que é para X" quando o porquê é óbvio, pergunta aberta quando não é; público e situação de uso; anti-objetivos. O que o usuário afirma sem base fica em "A validar: <método>", sem pergunta extra.
- F2 Escopo e MVP: dentro e fora da v1; 2 ou 3 abordagens com troca e recomendação.
- F3 Capacidades, aceite e contratos: capacidades em uma frase cada; regras de negócio, estados, dados, papéis; AC-NNN (DESC-06); checklist de contratos externos (DESC-07); nível de infraestrutura e `bancadas_necessarias` (DESC-16, via `definir_infraestrutura`); saída `pronto | precisa de arquitetura | precisa de produto`.
- Seções fixas de `plano/produto.md`: Visão; Público e situação; Anti-objetivos; Escopo v1; Fora de escopo; Capacidades; Regras, estados, dados e papéis; Critérios de aceite; Contratos externos; Infraestrutura e bancadas necessárias; A validar. Geradas pelo Armes a partir do registro (CONT-03), nunca editadas pelo agente: Decisões do usuário, Suposições, Glossário.
- Depois do `concluir_fase` de F3: checagem do construtor (DESC-10), uma passada, medium, outro provedor quando houver; o autor faz a triagem (respondida no plano / menor → suposição / do usuário → `perguntar`, a mais importante primeiro). Então o GATE P (cartão com hash, DESC-09), o cartão do nível (seção 4.4) e a aplicação de `bancadas_necessarias` (as demais viram `nao_se_aplica`; as que faltam viram cartão "Adicionar?").

**E2 Arquitetura e contratos.** Cada bancada necessária roda as fases-base D1 e D2 (DESC-02) e, se tiver, as fases do domínio. Front-end: D1 → `referencias` → `design-system` → `animacoes` → `fluxo` → D2 (substitui `resumo`; a decisão de infraestrutura sai da Front-end e vai para o Produto, ver 9.2). API: D1 → D2 com `openapi/openapi.yaml`. Banco: D1 → D2 com esquema e plano de migração. Publicação, Esquemático, Firmware e Placa: D1 → D2 com seus artefatos. A ordem sai de `produz`/`consome` (CONT-06, CHEF-09): para web com servidor, Produto → descoberta do front até `fluxo` → D2 de Banco e API aprovados → implementação do front e da API (em paralelo só com escopos disjuntos, CHEF-11). O GATE A de cada bancada mostra tarefas, critérios, cobertura de AC P0, suposições e "Verificação: Equilibrada (do projeto)" com "Mudar o nível desta bancada".

**E3 Construção.** Cada tarefa é uma execução nova com brief montado por código (EXEC-05). O autor registra decisões técnicas por `registrar_suposicao` e só usa `perguntar` com `parada` em `destrutiva | seguranca | efeito_externo | plano_impossivel` (DESC-18). A tarefa só fecha por `concluir_tarefa` (EXEC-07), que roda o G0 e o comando da tarefa e exige saída 0 depois da última edição. Seguem os portões grátis, o revisor LLM conforme o nível e o laço convergente. Resultado por tarefa: `aprovada | aceita-com-pendencias | reprovada`; reprovada com achado grave para a cadeia num cartão da tarefa. No fim da fase, cartão de checkpoint; no fim da bancada, `concluir_bancada` (CONT-04) e o portão de encadeamento (CONT-05).

**E4 Integração.** Rodada pelo código quando a última bancada necessária fecha: rotas chamadas pelo front ⊆ caminhos do OpenAPI; tabelas e colunas usadas pela API × migrações; tarefas aprovadas × arquivos tocados; telas do plano × arquivos; `build` e `test` na raiz; migrações do zero; smoke do fluxo principal de `produto.md` com `capturar_tela` (Equilibrada) ou e2e de todos os AC com teste (Forte). Cada falha vira item roteado pelo chefe para a bancada dona do arquivo (por `gravarEm` e `produz`), com o texto literal da falha.

**E5 Revisão final.** Sempre: G0 completo na árvore toda, detectores sobre o diff desde o primeiro snapshot de construção, pendências e suposições abertas. Só no Forte: uma passada heavy de outro provedor que responde apenas conformidade aos AC e ao "Foco de revisão" do plano, sem nota geral (VERI-15, [MEDIR]); uma onda de correção, uma re-revisão escopada.

**E6 Entrega.** Gate em `src/projects/entrega.ts` (CHEF-19), sempre na árvore atual: relatórios sem pendência bloqueante; cada AC com evidência (ou "manual" confirmado no cartão); `install`, `build`, `test`, `lint` com saída 0; o app sobe e o smoke passa; `README` com "como rodar" e `.env.example` sem segredo; nenhum slop duro; lista exaustiva de suposições. Menu: "Gerar versão" (git real do projeto, nunca o repositório sombra), "Publicar" (se houver a bancada) ou "Manter como está". Nada é apagado sem resposta explícita.

**Pedido avulso (qualquer etapa, e depois da entrega).** O chefe declara `caminho` e `falta` (CHEF-15, funde DESC-12/DESC-13/EXEC-20):
- `direto`: cabe numa mensagem e `falta` vazio. O executor mostra o diff inteiro num cartão "Aplicar / Ajustar"; snapshot antes; G0 do nível do projeto. Nunca pergunta o nível (sem nível: só portas determinísticas, registrado como suposição).
- `curto`: Planner com o resumo do chefe e a fala literal do usuário, decisões ativas e AC tocados; pode `perguntar` (v2) e `registrar_suposicao`; termina em `definir_tarefas` v2; cartão Aprovar / Ajustar / Rejeitar com hash; executa no mesmo motor de tarefas das bancadas.
- `bancada`: aciona ou retoma a bancada dona. Pedido que muda o produto (`falta` com item de produto) reabre o Produto só no delta (F2/F3 da feature), com GATE P parcial.
- Catraca: se o executor de `direto` ou `curto` precisar perguntar algo de produto, o caminho sobe (nunca desce). `falta` não vazio proíbe `direto` (validado em `extrairBancadas`).

### 3(b) Ciclo de vida genérico de uma bancada (vale para todas)

Definição (`bancadas/<id>/bancada.yaml`, lida por `src/workbench/bancada.ts`): agentes por papel com `gravarEm` (implementadores sem `plano/**`, EXEC-11); `fasesBase: descoberta` (D1, D2); fases do domínio opcionais com `criterios`, `exige`, `requer`; fases de implementação por tarefas; `tipoEntrega: codigo | documento`; `verificacao: { build?, tipos?, lint?, testes?, protegidos? }` ou autodetecção; `produz`/`consome`; `checklist` de temas do domínio; `verificacaoRecomendada`. Instância (`BenchRow`): `verificacao?` (ausente = herda do projeto), estado das fases, handoffs, versões dos artefatos consumidos.

| Passo | O que acontece | Onde |
|---|---|---|
| B1 Pré-condições | `startBench` recusa com mensagem legível se: a etapa do ciclo não permite; artefato consumido obrigatório ausente ou não aprovado; `gravarEm` cruza com bancada `running` do mesmo projeto (entra em fila); nível efetivo indefinido (abre o cartão do nível e espera) | `manager.ts:2209` (`startBench`), `src/projects/ciclo.ts` |
| B2 Ponto de restauração | snapshot "antes" + carimbo de estado (fases, etapas e estado de todas as bancadas, último id do registro e do handoff, versões de artefatos) | `git-snapshot.ts`, `.armes/estado/<snapId>.json` (CHEF-17) |
| B3 Contexto | system estável (papel + índice de skills + `toolNote` + `<ambiente>` + `<memoria_projeto>`); ferramentas em ordem fixa; mensagem 1 = `<estado_projeto>` congelado (decisões ativas por id, glossário, zona de exclusão, artefatos de passagem com versão e hash, resumo do mapa, último handoff desta bancada e das que ela consome, com o que mudou desde então) + pedido do passo | `src/projects/estado-projeto.ts` (CONT-02), `session.ts:1071` |
| B4 D1 Contexto e dúvidas | lê `plano/produto.md`, contratos consumidos e planos vizinhos; cada tema do `checklist` termina com estado (`decidido`, `suposição`, `não se aplica`, `a validar`); pergunta só o que muda o produto | `fases.ts` (`ferramentasDaFase`, `pedidoDoPasso`) |
| B5 D2 Contrato e tarefas | grava o artefato de `produz`; `definir_tarefas` v2 (AC cobertos, `consome`/`produz` resolvidos, `verificacao`, `arquivos`, `espelhar`, `tipo`); lint determinístico; builder check conforme o nível; GATE A com hash | `fases.ts:404-450`, `src/projects/aceite.ts` |
| B6 Fases do domínio | ex.: fases visuais da Front-end, com `criterios` por fase e verificador de design conforme o nível | `bancada.yaml`, `fases.ts:147` (`depoisDoPasso`) |
| B7 Tarefas | brief por código → autor → `concluir_tarefa` (G0 + comando, saída 0) → portões grátis → revisor LLM do nível com pacote de diff → laço convergente; estado final por tarefa | EXEC-05/07, VERI-03/04/05/06 |
| B8 Checkpoint de fase | cartão: tarefas por estado com evidência ("comando · resultado · última linha"), suposições e decisões do agente, pendências menores | `cartaoDaFase` em `manager.ts` |
| B9 Fechamento | `concluir_bancada` (handoff com evidência validada); G0 completo; hash dos artefatos de `produz` (sobe versão; consumidores ganham "desatualizada"); métricas; portão de encadeamento; aviso ao chefe com o handoff | `onBenchEnd` (`manager.ts:1963`), CONT-04/05/06, ECON-01 |

- Paradas: toda parada antes da entrega tem `stopKind` (`maxTurns | iterations | time | usd | repeat | error | user | contexto | check-fail`) e cartão "Continuar de onde parou / Ajustar o pedido / Parar aqui"; retomada automática uma vez só para `maxTurns`, `time` e `contexto`; nunca para `usd` nem `repeat` (CHEF-12).
- Bancadas de documento (`tipoEntrega: documento`: Publicação, Esquemático, Placa): G0 = completude das seções exigidas + anti-slop de texto; nenhum empurrão de testes (INC-32).
- O que nunca acontece numa bancada: perguntar processo; marcar tarefa sem evidência; editar o critério da própria tarefa; encerrar por `concluir_*` sem passar pela regra de parada; encadear com pendência bloqueante.

### 3(c) O papel do chefe e o que ele sabe a cada momento

O chefe orquestra, explica e repassa; não lê código, não executa e não decide o nível por LLM. Fontes do que ele sabe: system estável (identidade, protocolo do bloco ou descrições das ferramentas, `<memoria_projeto>`); estado por seções com orçamento fixo (produto ≤ 600 caracteres, etapa e faltas, decisões ativas por tema, **todos** os cartões abertos com o id da bancada, até 3 handoffs recentes ≤ 400 cada, paradas com motivo, prontas e esperando); conversa restaurada da tabela de mensagens (falas do usuário inteiras até 2.000 caracteres); avisos como seção "Entregas desde a sua última resposta", fora da janela da conversa.

| Momento | O que o chefe sabe | O que faz | O que não faz |
|---|---|---|---|
| Criação | tipo, resumo, brownfield | mensagem fixa e início do Produto (código) | não abre menu genérico |
| Durante o Produto | etapa, fase atual, cartão aberto | repassa respostas e aprovações (`aprovar`, `resposta`, `fala_do_usuario` literal) | não pergunta produto por conta própria; não reescreve a pergunta |
| Cartão do nível | recomendação calculada e motivo | escreve a frase de contexto do cartão | não escolhe o nível |
| Arquitetura | prontas, esperando (falta contrato-x) | inicia as prontas na ordem calculada | não inicia consumidor sem contrato aprovado |
| Construção | handoffs, pendências, suposições abertas | segue sozinho se o portão passou; senão explica o cartão aberto | não encadeia sobre pendência bloqueante, entrega vazia ou `stopKind` ≠ `done` |
| Parada | `stopKind`, custo, arquivos | explica e oferece as três opções | não retoma sozinho `usd` ou `repeat` |
| Integração e entrega | falhas e bancada dona | roteia cada falha com o texto literal | não "conserta" escrevendo código |
| Pedido avulso | decisões ativas, etapa | declara `caminho` e `falta` em uma linha visível | não usa `direto` com `falta` não vazio |
| Consulta do chat global | só estado (modo consulta) | responde sem LLM quando a pergunta é de estado | não recebe instruções de orquestração |

Autonomia (CHEF-13): segue sozinho enquanto a última entrega tem handoff sem pendência bloqueante, os portões passaram e há bancada pronta; para e abre cartão com duas execuções seguidas sem progresso, parada `usd`/`repeat`, uma das 4 paradas ou etapa que exige aprovação do usuário. Teto de segurança alto (12) só contra laço. A linha "Sigo para X porque Y" fica visível com "Pausar".

Protocolo: o bloco `bancada` ganha os campos `acao`, `fala_do_usuario`, `caminho`, `falta`, `verificacao` (validados em `extrairBancadas`, `orquestracao.ts:26-73`). Migrar para ferramentas de esquema fixo (`acionar_bancada`, `abrir_tarefa`, `ajustar_verificacao`, `ler_entrega`) só se o A/B do CHEF-03 mostrar ganho (CHEF-02, [MEDIR]); o bloco continua como reserva para provedores sem chamada de ferramenta.

### 3(d) O que o usuário vê e decide

| Cartão | Quando | Opções |
|---|---|---|
| Pergunta (v2) | descoberta; na construção só as 4 paradas | 2 a 4 opções com recomendada e "por que recomendo", campo livre; o cartão mostra "o que muda" |
| Aprovação de fase / GATE P / GATE A | fim de fase de descoberta, do produto e do plano da bancada | Aprovar e seguir / Pedir ajuste / Revisar suposições; aprovação presa ao hash mostrado |
| Nível de verificação | fim do Produto (ou primeiro `startBench` que grava) | Forte / Equilibrada / Econômica, uma linha do que roda em cada uma, recomendada por regra, custo medido ou "ainda não medido" |
| Plano do caminho curto | antes de executar um `curto` | Aprovar / Ajustar (texto livre) / Rejeitar |
| Mudança direta | caminho `direto` | Aplicar / Ajustar |
| Tarefa reprovada no teto | achado grave aberto | Aceitar assim / Pedir ajuste / Pular |
| Parada | qualquer `stopKind` antes da entrega | Continuar / Ajustar o pedido / Parar |
| Portão de encadeamento | pendência bloqueante, entrega vazia, artefato obrigatório ausente | Pedir à bancada que resolva / Seguir mesmo assim / Parar |
| Suposições | checkpoint de fase, fim de bancada, entrega | Manter / Mudar (vira ajuste roteado à bancada dona); "aceitar todas" na entrega |
| Integração e entrega | falhas e gate final | correção roteada; menu Gerar versão / Publicar / Manter |
| Permissões de projeto | primeira vez que o G0 roda `npm test` etc. ou instala pacote | Permitir (preso ao hash do script) / Negar |

O usuário nunca recebe pergunta de processo (onde salvar, formato de arquivo, "posso seguir?"). Painel "Andamento do projeto" (CHEF-16): etapa e faltas; estado por bancada com definição única (`rodando | esperando você | parada: <motivo> | concluída | não se aplica`); último handoff e pendências; cartões abertos; "Decisões e suposições" com filtro "não revisadas"; custo por etapa e por nível; ações Continuar, Pausar o chefe, Revisar. No chat global, "o que espera por mim" lista cartões, suposições não revisadas e paradas de todos os projetos (sem LLM).

---

## 4. Os três níveis de verificação

Unifica as cinco tabelas das dimensões (DESC-14, EXEC §4, VERI §3.0, CONT-20, ECON-09, CHEF-06). Onde divergiam, a escolha e o porquê estão na coluna "Decisão".

### 4.1 O que nunca muda (invariantes nos três níveis)
1. **Funil G0** (VERI-03) roda sempre, antes de qualquer LLM, e falha fechado: arquivos protegidos, build, tipos e lint quando existirem, testes do projeto, classificador único de comandos (EXEC-01).
2. **Conclusão por evidência:** tarefa só fecha por `concluir_tarefa` com saída 0 depois da última edição (EXEC-07); sem prova executável o estado é `inconclusivo`, visível, nunca "aprovado".
3. **Achados duros bloqueiam em qualquer nível:** segredo no diff; teste existente apagado sem justificativa registrada; `.only`/`.skip`/`.todo` novos; config de verificação (`tsconfig*`, lint, config de teste, `scripts.test`) alterada sem tarefa que a declare; `catch {}` mudo, `as any`/`as unknown as`, `@ts-ignore` em linhas adicionadas de `src/`; quando medidos (VERI-11): contraste abaixo de AA em texto, overflow horizontal na viewport-alvo, erro de console; lorem ou placeholder visível na fase de detalhes.
4. **Fail-closed:** rodadas esgotadas viram `aceita-com-pendencias` ou `reprovada`, nunca "feita"; o chefe só segue sozinho com veredito `pass`.
5. **Descoberta igual:** perguntas de produto, suposições visíveis, contratos externos, lint do plano e AC rodam igual. O nível controla verificação, não o direito de perguntar.
6. **Continuidade igual:** `<estado_projeto>`, registro de decisões, handoff com evidência validada, portão de encadeamento para pendência bloqueante e entrega vazia, checagens cruzadas determinísticas (VERI-14), gate de entrega.
7. **O prompt do autor não muda com o nível** (preserva o prefixo cacheável); o nível só muda quais passos rodam depois.
8. **Pisos de modelo:** verificador e revisor nunca em light; outro provedor preferido quando houver.
9. **Todo parecer LLM** sai por `relatar_parecer` com esquema e prova ancorada; o veredito é calculado em código (VERI-02).
10. **Gatilho de segurança** é calculado sempre (VERI-08); o nível só muda o que ele dispara.
11. Cartões de aprovação humana por fase continuam; promoção de técnica continua humana.

### 4.2 O que roda em cada nível
| Peça | Econômica | Equilibrada (recomendada por padrão) | Forte | Decisão entre as dimensões |
|---|---|---|---|---|
| Checagem do construtor no Produto (DESC-10) | sim, 1 passada | sim, 1 passada | sim, 1 passada | Roda antes do cartão do nível: igual nos três (DESC-14) |
| Checagem do construtor no plano de cada bancada (D2) | não | 1 passada, medium | 1 passada, outro provedor, medium ou heavy | DESC-10 e CHEF-06 contra ECON-09 (só Forte): a ambiguidade do plano é a maior fonte de rodadas, então fica na Equilibrada |
| Revisão adversarial do plano | não | não | se 8+ tarefas ou tag de risco alto; corrige só críticos | DESC-14 |
| Verificação exigida dos AC de código | `revisão humana` aceita | executável obrigatória para AC P0 | executável para todo AC de código, ou justificativa como suposição de custo alto | DESC-14 |
| Modelo do planejador (descoberta) | medium | medium | heavy | ECON-09; hoje é sempre heavy (INC-41). **[MEDIR]** designer heavy × medium (ECON-06) |
| Devoluções do G0 ao autor | até 2 | até 3 | até 3 | VERI §3.0 |
| Primeiro movimento por tipo (EXEC-08) | registra e mostra | ordem dos eventos (vermelho antes do verde); devolve 1 vez | prova o vermelho contra o snapshot "antes" **[MEDIR custo]** | EXEC §4 |
| Escopo do diff (VERI-09) | informa no cartão | devolve 1 vez: desfazer ou justificar | bloqueia a conclusão até justificar | EXEC §4 = VERI §3.0 |
| Integridade de testes, sinais não duros (EXEC-10) | avisa | devolve 1 vez | bloqueia | Sinais inequívocos são duros nos três (4.1, item 3); EXEC-10 previa só aviso na Econômica, VERI-03 fail-closed: venceu o fail-closed para o inequívoco |
| Avisos de slop de código e texto (VERI-10, VERI-17) | só no cartão | devolve 1 vez | devolve 1 vez | VERI §3.0 |
| `tsc`/lint em lote ao parar (EXEC-18) | só com `tsconfig` e comando abaixo de 60 s | sim | sim | EXEC §4 |
| Auditoria de UI medida (VERI-11) | sim | sim | sim + clique exploratório + linha de base visual (VERI-12) | VERI §3.0 |
| Verificador de design com captura | não (cartão: "sem verificação independente") | 1 por fase visual, sobre a entrega final da fase | 1 por tarefa nas fases visuais | VERI/EXEC contra ECON-09 (1 por fase na Econômica): Econômica fica só com o que custa zero token; ver pergunta 9.2-6 |
| Revisor de código com dois vereditos (VERI-05) | não | 1 por fase de implementação, sobre o diff acumulado (bancada fina: 1 por bancada) | 1 por tarefa, sobre o diff da tarefa | VERI §3.0; o custo fixo por despacho domina, então por fase na Equilibrada |
| Outro provedor no revisor/verificador | — | preferir; sem catálogo, mesmo provedor com aviso no cartão | exigir; sem catálogo, cartão "rodar sem outro provedor / configurar", nunca parada muda | VERI §3.0 |
| Piso de tier do revisor/verificador | — | medium | medium por tarefa; heavy na revisão de fim de fase e na final | VERI §3.0; hoje o verificador pega o heavy (INC-25) |
| Rodadas de correção pedidas por LLM (só grave/importante) | 0 | 1 + re-verificação escopada | 2 + re-verificação escopada; na última o autor sobe um tier | VERI/ECON (1/2) contra EXEC/CHEF (2/3): cada rodada é uma execução paga; teto menor até medir |
| Gatilho de segurança casou (VERI-08) | sem pergunta no meio; o cartão de fim de bancada sugere "Forte para esta bancada" com botão | seção de segurança dentro da mesma chamada do revisor (cartões 02 e 04) | passada separada de outro provedor com prova obrigatória | CHEF-06 contra VERI-08 (pergunta opt-in): pergunta de segurança no meio do fluxo não muda o produto (decisão 3) |
| Testes próprios do verificador em `.scratch/` | não | não | sim, onde há contrato executável (OpenAPI, esquema) | Lição "fuzz verifica melhor e custa caro" |
| Portão de encadeamento (CONT-05) | pendência bloqueante e entrega vazia | + artefato obrigatório ausente ou desatualizado | + suposição de tema de produto não revisada | CONT-20 |
| Suposições no cartão | listadas | custo alto destacado e confirmação exigida no GATE A | idem + o checador marca as que mudam o produto (viram pergunta) | DESC-14 |
| Integração (E4) | determinística | + smoke do fluxo principal | + e2e de todos os AC com teste | CHEF-06 |
| Revisão final (E5) | determinística | determinística | + 1 passada de conformidade heavy de outro provedor, sem nota geral **[MEDIR]** | VERI-15 contra CHEF-06 (revisor final na Equilibrada): lição v19 |
| De-Sloppify (VERI-16) | não | não | 1 por fase, só depois de medido **[MEDIR]** | VERI §3.0 |
| Verificações do mapa (Onda 3) | imports e exports em uso como aviso | + `afetados` com escalada entre bancadas | + modo preciso (`findReferences`) | CONT-20 |
| Guarda do plano (CHEF-17) | aviso | restaura a seção | restaura e abre cartão | CONT-20 |

Memória (`memoria`) e mapa (`mapa`) não variam por nível: são contexto, ligados por promoção de técnica, não verificação (simplifica CONT-20 e evita prefixos diferentes por nível).

### 4.3 Custo relativo estimado
Unidade **U** = custo do autor numa tarefa de implementação. Estimativas da dimensão de verificação (inferência, a substituir pela medição de ECON-01/ECON-20): **Econômica 1,05 a 1,2 U; Equilibrada 1,2 a 1,5 U; Forte 1,8 a 2,5 U**. Inferência adicional: a Front-end de hoje equivale a um "Forte com verificador heavy por tarefa e falhando aberto"; com Equilibrada por padrão o custo dela deve cair. O cartão só mostra número medido (custo médio por entrega aprovada, por nível, nos projetos do próprio usuário); sem amostra, mostra "ainda não medido".

### 4.4 Quem pergunta e quando
- **Quem:** o código (`ProjectManager`) cria o cartão `Ask.kind = "verificacao"` (novo valor no tipo de `store.ts:50`) em nome do chefe. O chefe só escreve a frase de contexto. Custo de modelo zero; não depende de o LLM lembrar.
- **Quando (ponto principal):** logo depois que o usuário aprova o GATE P do Produto. É o primeiro momento em que o risco é conhecido (contas, pagamentos, dados de terceiros) e nada foi gasto em construção. A transição `arquitetura → construcao` exige nível definido (CHEF-04).
- **Fallback:** em `startBench` (`manager.ts:2209`) de bancada que grava código ou artefato, e no início de um caminho `curto`, se o projeto ainda não tem nível (Produto pulado ou projeto anterior a esta mudança). O caminho `direto` nunca pergunta: usa o nível do projeto ou, sem nível, só as portas determinísticas, registrado como suposição visível.
- **Recomendação por regra (sem LLM)**, a partir das tags que F3 grava: Forte se houver pagamento, dados pessoais de terceiros, contas com papéis ou autorização por objeto, ou migração de dados existentes; Econômica se o usuário declarou protótipo/spike e a infra é local de uma pessoa; Equilibrada nos demais casos. O cartão mostra qual regra disparou.
- **Gravação:** `ProjectRow.verificacao = { nivel, at, origem }` (estender o tipo `extras` de `store.ts:41` ou coluna nova com o `ALTER TABLE` tolerante de `store.ts:195`) e decisão no registro com tema `verificacao`.

### 4.5 Por bancada
- A definição pode declarar `verificacaoRecomendada` (só recomenda; a escolha é do projeto).
- A instância guarda `BenchRow.verificacao` (ausente = herda do projeto).
- O manager só reabre a pergunta para uma bancada quando a recomendação dela, ou uma tag de risco do contrato dela, é mais forte que o nível efetivo (ex.: API com autenticação num projeto Econômica). Fora disso, não pergunta por bancada (fadiga).
- O GATE A mostra "Verificação: Equilibrada (do projeto)" e oferece "Mudar o nível desta bancada", que abre o mesmo cartão com escopo de bancada.

### 4.6 Como mudar no meio do projeto
- Pelo chat ("use forte na API"): o chefe emite `verificacao` no bloco (ou `ajustar_verificacao` se CHEF-02 for promovido). Pelo painel do projeto ou da bancada.
- Vale a partir do próximo passo, nunca no meio de uma execução. Registra decisão (tema `verificacao` ou `verificacao:<bancada>`) que substitui a anterior; as métricas gravam o nível por execução (ECON-01).
- Subir de nível não refaz o que já passou: oferece a ação opcional "verificar agora as tarefas aprovadas desta fase". Descer não desfaz verificações feitas.

### 4.7 Onde mora a política
- Módulo puro `src/projects/verificacao.ts`: `type Nivel = "forte" | "equilibrada" | "economica"` e `politicaDe(nivel, def, fase?)`, que devolve exatamente a tabela 4.2 (`g0Tentativas`, `primeiroMovimento`, `escopo`, `integridade`, `avisos`, `verificadorDesign`, `revisorCodigo`, `outroProvedor`, `pisoTier`, `maxRodadas`, `seguranca`, `builderCheck`, `revisaoAdversarial`, `aceiteExigido`, `encadeamento`, `integracao`, `revisaoFinal`, `desloppify`, `uiExploratoria`, `linhaDeBase`). Teste unitário da tabela inteira.
- Consultada por `depoisDoPasso` (`fases.ts:147`), `benchWorkflow` (`manager.ts:2601`), `checarOutroProvedor` (`manager.ts:1730`), `concluir_tarefa`, `avisarChefe` e `avaliarCiclo`. `MAX_RODADAS` (`fases.ts:19`) deixa de ser constante global.
- Cada nível também é uma técnica versionada `tecnicas/verificacao-<nivel>/` v1: a tabela é hipótese; mudar o conteúdo de um nível exige entrada no ledger (ECON-12) com dados de ECON-19.

---

## 5. Mudanças por onda

Formato de cada item: problema (evidência) · mudança (arquivos e funções) · origem · impacto / esforço / efeito no custo · como medir · dependências · critério de pronto · padrão (entra direto ou [MEDIR]). "Funde" lista as propostas equivalentes de outras dimensões; os detalhes completos delas continuam nos `dim-*.md`.

Visão das ondas:
| Onda | Objetivo | Duração estimada (inferência) | Saída |
|---|---|---|---|
| 0 | Corrigir o que quebra o fluxo atual ou mente ao usuário | 1 a 2 semanas | Portas fechadas, repasse correto, TAREFA sem teto artificial, textos sem contradição, docs honestas |
| 1 | Fundações: régua, portas determinísticas, memória de passagem, chefe estável | 4 a 6 semanas | Linha de base do app; G0, evidências e handoff ligados; registro de decisões; `<estado_projeto>` |
| 2 | Fluxo completo: produto, descoberta genérica, níveis, contratos, ciclo, entrega | 6 a 10 semanas | O ciclo E0 a E6 da seção 3 funcionando, medido por ECON-19 |
| 3 | Capacidades avançadas: memória longa, mapa, verificações caras e só-Forte, chefe com ferramentas | contínuo, item a item | Cada peça entra só se ganhar no ledger |

### Onda 0: corrigir o que quebra o fluxo atual

#### 0A. Bugs que quebram o fluxo

##### INC-01 (+INC-57, INC-42 em parte; funde CHEF-01). Repasse do chefe preserva `aprovar` e `resposta`
- **Problema:** `lerPedidosDeBancada` refaz o pedido só com `bench` e `pedido` (`manager.ts:1117`), descartando `aprovar` e `resposta` lidos em `orquestracao.ts:63-64`; "pode seguir" vira "Pedir ajuste" e refaz a fase aprovada (`manager.ts:1156-1164`). Bloco duplicado some sem aviso (`orquestracao.ts:62`). Os testes chamam `iniciarPedidos` direto (`test/descoberta-fases.test.ts:209, 491`).
- **Mudança:** em `lerPedidosDeBancada`, `ok.push({ ...p, bench: b.id })`; `extrairBancadas` devolve o objeto final validado e o manager só resolve o id; duplicado vai para `erros`. `demoBancadaReply` (`src/core/demo.ts:60`) passa a emitir `aprovar: true` quando houver "Aprovação aberta" e `resposta` quando houver "Pergunta aberta".
- **Origem:** ECC `skills/operator-approval-loop` (entrada validada num lugar, recusada em vez de truncada).
- **Impacto/Esforço/Custo:** alto · P · reduz (evita fase refeita paga).
- **Medir:** teste pela porta pública `m.send(pid, "pode seguir")` até o cartão da fase seguinte; contar nos eventos fases reabertas por ajuste com texto de aprovação.
- **Depende:** —. **Pronto quando:** o teste público passa e o teste antigo de chamada privada é removido. **Padrão:** direto.

##### INC-04 (funde VERI-01 e EXEC-02 na forma mínima). `check` esgotado deixa de aprovar
- **Problema:** `runCheck` devolve `null` quando acabam as tentativas (`session.ts:1190`) e o nó termina `ok`; o manager marca as etapas, avisa o chefe e grava sucesso (`manager.ts:2027-2029, 1424`).
- **Mudança:** `runCheck` devolve `{ veredito: "pass" | "fail" | "inconclusive", tentativas, saida }`, gravado em `RunInfo.verificacao`; com `fail`, a execução termina com `stopKind: "check-fail"` e a bancada fica `waiting` num cartão "Aceitar assim / Pedir correção / Parar" com a cauda da saída; `avisarChefe` (`manager.ts:1130`) só com `pass` ou com a decisão do usuário.
- **Origem:** ECC `skills/verification-loop` (NOT RUN ≠ zero achados), `skills/module-regression` (veredito = código de saída).
- **Impacto/Esforço/Custo:** alto · P · zero de modelo; devoluções que hoje passam em silêncio.
- **Medir:** teste com `scriptDriver` e comando que sempre falha; replay dos eventos gravados contando quantas execuções antigas terminariam `fail`.
- **Depende:** —. **Pronto quando:** nenhuma execução com `check` reprovado aparece como "Concluído" nem chega ao chefe. **Padrão:** direto.

##### INC-05 (+achado novo de `manager.ts:1804`; funde VERI-02 e EXEC-14 na forma mínima). Parecer ilegível não aprova
- **Problema:** sem a linha `VEREDITO`, `lerParecer` aprova quando não há itens "- " (`fases.ts:131`); notas `N/5` e "SLOP" não são conferidos; o chat usa um segundo regex (`manager.ts:1804`) e pode anunciar reprovação enquanto o estado registra aprovação.
- **Mudança:** `lerParecer` sem veredito legível devolve `corrigir` com motivo "parecer ilegível" e dispara um passo curto pedindo o formato; repetindo, cartão "parecer ilegível". Conferir em código: nota abaixo de 4 ou `SLOP` diferente de "nenhum" força `corrigir`. A mensagem de chat usa o resultado de `lerParecer` (uma fonte só). A troca por ferramenta com esquema vem em VERI-02 (Onda 2).
- **Origem:** juiz do próprio Armes (`src/core/loop/judge.ts:37-43`, ilegível reprova); ECC `workflows/orch-review.workflow.js` (fail-closed).
- **Impacto/Esforço/Custo:** alto · P · uma chamada curta a mais só quando o parecer vem fora do formato.
- **Medir:** testes com `""`, prosa sem itens, notas 3/5; contagem de pareceres ilegíveis no app.
- **Depende:** —. **Pronto quando:** os três testes passam e chat e estado concordam sempre. **Padrão:** direto.

##### INC-06 (funde VERI-06 e EXEC-16 na forma mínima). Tarefa reprovada no teto não vira feita
- **Problema:** `fases.ts:175-178` chama `marcarFeita` mesmo com "corrigir" na última rodada; `resumoDasTarefas` (`fases.ts:186-189`) lista tudo como concluído; `e.parecer` é sobrescrito.
- **Mudança:** `TarefaFase` ganha `estado: "aberta" | "aprovada" | "aceita-com-pendencias" | "reprovada"` e o parecer por tarefa; reprovada no teto para num cartão da tarefa (Aceitar assim / Pedir ajuste / Pular); o checkpoint separa aprovadas, aceitas com pendência e reprovadas.
- **Origem:** superpowers `skills/subagent-driven-development/references/fix-loop.md` (disjuntor com decisão registrada).
- **Impacto/Esforço/Custo:** alto · P · neutro.
- **Medir:** teste com verificador roteirizado que reprova sempre; tarefas reprovadas por fase no app.
- **Depende:** INC-05. **Pronto quando:** nenhuma tarefa reprovada aparece como concluída. **Padrão:** direto.

##### INC-07 (funde EXEC-01 e VERI-01 em parte). Classificador único de resultado de comando
- **Problema:** em `loop.ts:335` qualquer `bash` zera `dirty` (até `ls`); recusa (`tools.ts:48`) e tempo esgotado (`[exit null]`, `tools.ts:213-214`) não contam como falha; `error(\[E\d+\])?:` casa texto comum; `rodar_comando` não conta. É a principal porta ligada no app.
- **Mudança:** `src/core/loop/comando.ts` com `classificarComando(nome, args, saida) → { verificacao: boolean, resultado: "passou" | "falhou" | "recusado" | "tempo" | "interrompido" }`, reaproveitando `testPassed` (`loop.ts:158-160`) e `toolOutcome` (`src/core/tool-events.ts:53-54`); `verificacao` só para `TEST_CMD` (`loop.ts:152`), comandos detectados do projeto (EXEC-03) ou `rodar_comando` marcado `verifica: true`. `loop.ts:335` passa a zerar `dirty` só com verificação; `runCheck` usa a mesma função.
- **Origem:** ECC `verification-loop`; superpowers `skills/verification-before-completion` (ler o código de saída, não o relato).
- **Impacto/Esforço/Custo:** alto · P · zero; pode somar um turno quando o agente tentava parar depois de teste recusado.
- **Medir:** testes unitários com saídas reais (recusa, `[exit null]`, `0 failed`, `console.error:` num `cat`); replay do SQLite; bench h2/h6/h9 v17 × v17+classificador, n=10 por célula, para garantir que não repete a queda da v18.
- **Depende:** —. **Pronto quando:** testes passam e o bench não cai além do ruído. **Padrão:** direto no app com o replay; **[MEDIR]** no bench antes de chamar de "perfil medido" (não é a v18: mantém a semântica da v17 e corrige só o ambiente da regra).

##### INC-20. `concluir_fase`/`perguntar` não furam a regra de parada
- **Problema:** as ferramentas de fase vão a todo agente não verificador, inclusive o implementador (`manager.ts:1002`); `encerrar` termina o laço sem passar pelo `verifyBeforeStop` nem pelo `review` (`loop.ts:283-305, 347-348`).
- **Mudança:** em `runAgentLoop`, quando uma ferramenta pede `encerrar` num agente que gravou (`dirty`), aplicar a regra de parada antes de encerrar; nas tarefas de implementação, não oferecer `concluir_fase` ao implementador (substituído por `concluir_tarefa` na Onda 2).
- **Origem:** INC-20; superpowers `executing-plans` (conclusão só com verificação).
- **Impacto/Esforço/Custo:** médio · P · zero.
- **Medir:** teste: implementador que grava e chama `concluir_fase` sem rodar testes recebe a cutucada.
- **Depende:** INC-07. **Pronto quando:** o teste passa. **Padrão:** direto.

##### INC-13 + INC-27 + INC-26 (parte). TAREFA sem teto artificial, com "Ajustar", contexto e snapshot
- **Problema:** o chat do projeto usa `maxIterations: 8` (`armes.config.yaml:95`) contra 6 + 12 turnos do workflow (`plan-and-build.yaml:20, 44`); o cartão só tem Aprovar/Rejeitar (`manager.ts:1298`) embora o núcleo aceite `revise` (`session.ts:927-934`); `execute(text)` recebe a mensagem crua e descarta o resumo do `TAREFA:` (`session.ts:736-737`); não há snapshot.
- **Mudança:** limites próprios do chat do projeto (como `limitesDaBancada`, `manager.ts:997-998`) aplicados em `manager.ts:970-973`; terceira opção "Ajustar" com texto livre enviando `{ kind: "revise", feedback }` em `decide` (`manager.ts:2173`); `{{task}}` recebe o resumo do chefe **e** a fala literal do usuário e as decisões ativas; snapshot antes do Implementer.
- **Origem:** superpowers (paráfrase derruba regras; aprovação sempre com ajuste); ECC `commands/plan.md` (portão de confirmação).
- **Impacto/Esforço/Custo:** alto · P · evita TAREFA interrompida e refeita.
- **Medir:** teste no modo demo com roteiro de 10+ turnos; TAREFAs que param por limite (meta: zero).
- **Depende:** —. **Pronto quando:** roteiro longo termina, "Ajustar" reabre o plano e há snapshot restaurável. **Padrão:** direto.

##### INC-14 (parte) + INC-15 + INC-55. Chefe não esquece a conversa nem corta o produto
- **Problema:** conversa de 8 falas de 600 caracteres, só em memória, perdida ao recriar a sessão (`session.ts:354-357, 537-553`; `manager.ts:326, 426-438`); avisos entram como fala do usuário (`session.ts:705`); `clip(head + rest, 2400)` corta o resumo do projeto e as decisões primeiro (`manager.ts:1065-1066`); só um cartão aberto aparece (`manager.ts:1072-1093`).
- **Mudança:** ao criar a sessão do chat, restaurar as últimas falas da tabela de mensagens (a lógica de `resumeSession`); avisos fora da janela; falas do usuário inteiras até 2.000 caracteres; `contextText` com orçamento por seção (resumo do projeto e decisões nunca cortados; aprovação aberta por último); `aprovacaoParaOChefe` lista todos os cartões abertos com o id da bancada. A reorganização completa do contexto (system fixo, cache) fica em CHEF-14 (Onda 1), atrás do eval CHEF-03.
- **Origem:** claude-mem `src/services/context/ContextBudget.ts` (orçamento por seção, nunca cortar item ao meio).
- **Impacto/Esforço/Custo:** alto · P · neutro.
- **Medir:** teste: trocar o modelo nas Configurações e conferir que a conversa volta; teste com decisões longas e aprovação aberta.
- **Depende:** —. **Pronto quando:** os dois testes passam. **Padrão:** direto.

##### INC-21 (funde CHEF-12). Toda parada tem motivo estruturado, cartão e aviso
- **Problema:** só o limite de turnos tem retomada, detectado por regex (`fases.ts:61-62`); tempo, US$, repetição e erro levam a `idle` sem aviso (`manager.ts:1134, 2017`); motivos são strings (`src/core/guard.ts:58-73`).
- **Mudança:** `StopGuard.check`/`repeated` devolvem `{ kind, msg }`; `RunInfo.stopKind` gravado em `b.lastRun`; `onBenchEnd` trata bancadas com e sem fases igual: nota de continuação e cartão "Continuar / Ajustar / Parar" com motivo, custo e arquivos; retomada automática uma vez para `maxTurns` e `time`, nunca para `usd` e `repeat`; `avisarChefe` também nas paradas (e, só para registro, nas bancadas iniciadas pelo usuário).
- **Origem:** ECC `agents/loop-operator.md` (escalada sem progresso; retomar só depois de verificar).
- **Impacto/Esforço/Custo:** alto · M · neutro.
- **Medir:** teste com `scriptDriver` simulando cada `kind`; % de paradas que voltam a andar em até uma interação.
- **Depende:** —. **Pronto quando:** nenhum estado "Parado" sem cartão. **Padrão:** direto.

##### INC-17 + INC-19 (ECON-01 na forma mínima). Medição deixa de contar "terminou" como sucesso
- **Problema:** `sucesso: run.status === "done"` (`manager.ts:1424`); `verificar-antes-de-parar` é contado como usado sem estar ligado (`src/ajustes/index.ts:246`); `trackAgent` descarta tokens (`manager.ts:1404`).
- **Mudança:** `sucesso = done && veredito !== "fail" && tarefa não reprovada`; atribuição pelas `usadas` efetivas da sessão (remover a terceira cláusula de `index.ts:246`) e pelo perfil efetivo do nó (`manager.ts:2604, 2631`); gravar tokens de entrada, saída, leitura e escrita de cache. O esquema completo vem em ECON-01.
- **Origem:** ECC `skills/prompt-caching-strategy` (denominadores explícitos); claude-mem `plugin/skills/agent-cost-report` (medido × estimado).
- **Impacto/Esforço/Custo:** alto · P · zero.
- **Medir:** teste com execução sintética; conferência de 5 execuções reais contra o painel do provedor.
- **Depende:** INC-04. **Pronto quando:** a métrica não conta `fail` como sucesso e os tokens batem com o laço. **Padrão:** direto.

##### INC-36 (parte; prepara CONT-03). Aprovações saem da lista de decisões
- **Problema:** toda resposta a cartão vira decisão, inclusive "Aprovar e seguir" (`manager.ts:1853-1854`), e o chefe vê as 8 últimas (`manager.ts:1058`).
- **Mudança:** respostas de cartão de fase vão para `aprovacoes` no estado da fase; `decisions` recebe só respostas a `perguntar` e decisões ditas pelo usuário. O registro com tema e status vem em CONT-03.
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** teste: aprovar 10 fases não empurra decisões de produto para fora. **Pronto quando:** o teste passa. **Padrão:** direto.

#### 0B. Contradições de texto e promessas falsas

##### INC-31. A descrição de `write_file` deixa de proibir testes no app
- **Problema:** "Não grave nos arquivos de teste visíveis" (`profile.ts:42`), herdado do bench, vale para bancadas e chat, no canal que mediu +13 pontos; os implementadores precisam escrever testes.
- **Mudança:** um `tool-perfil` do app com a frase "não apague nem afrouxe teste existente para fazê-lo passar; teste novo vai em `test/`"; o bench mantém a v17 intocada (perfis comparáveis lado a lado, `docs/TECNICAS.md:73`).
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** testes criados por tarefa de implementação antes e depois. **Pronto quando:** o app usa o perfil novo e o bench o antigo. **Padrão:** direto no app.

##### INC-29 + INC-30 + INC-32 + INC-52. Prompts sem regras opostas
- **Problema:** listas de pastas nos prompts contradizem o `gravarEm` (`api/bancada.yaml:29-31`, `banco-de-dados/bancada.yaml:25,28`, `front-end/bancada.yaml:148,156`); o implementador do front recebe "só a tarefa da vez" e "toda tela com tudo e testes" (`front-end/bancada.yaml:152-155`); bancadas de documento recebem "rode os testes" (`manager.ts:2604`, `loop.ts:289`); opções da pergunta: 2 a 4 na prosa, 1 a 6 na ferramenta (`fases.ts:23, 294, 342, 366`).
- **Mudança:** tirar as listas de pastas dos YAMLs (fica só a frase gerada do `gravarEm`, `manager.ts:2659`, `fases.ts:310`); exigências por fase vão para o `objetivo` da fase; campo `tipoEntrega: codigo | documento` no YAML desliga o empurrão de testes nas bancadas de documento; tirar o número de opções da prosa (o esquema manda; DESC-03 redefine na Onda 2).
- **Origem:** superpowers `skills/writing-skills` (doutrina forma × falha).
- **Impacto/Esforço/Custo:** médio · P · menos tokens fixos. **Medir:** teste de referências de ECON-15 (texto × `gravarEm`). **Pronto quando:** nenhuma contradição apontada pelo teste. **Padrão:** direto.

##### INC-08 (parte) + INC-54 + INC-02 (etapa 1). O app para de prometer o que não roda
- **Problema:** o índice de skills manda "peça o conteúdo pelo nome" sem ferramenta (`src/workbench/bancada.ts:369`); cartões atribuídos com stack errada (`front-end/bancada.yaml:147`, `firmware/bancada.yaml:24,33`); verificador e revisor declarados nunca rodam (`manager.ts:2601-2637`; comentário falso em `bancada.ts:35`).
- **Mudança:** texto do índice sem promessa de leitura; revisar a atribuição dos cartões; agentes que não executam ficam rotulados "não executado" na UI e na doc até VERI-05. A entrega do corpo das skills é ECON-07 (Onda 2, [MEDIR]).
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** teste de referências (ECON-15). **Pronto quando:** nenhum texto promete ferramenta inexistente. **Padrão:** direto.

##### INC-24. Verificador de design com critérios da fase
- **Problema:** a fase `layout` pede caixas neutras (`front-end/bancada.yaml:70`), mas o verificador cobra "caráter" (`:167-171`); ele só recebe guias que casam `/verifica/` (`manager.ts:1774`), ficando sem `implementacao.md` e `animacao.md`.
- **Mudança:** campo `criterios` por fase em `FaseDef` (`src/workbench/bancada.ts:63-77`); no `layout`: estrutura, fluxo, estados e fidelidade, sem caráter nem tipografia; `pedidoDaFase` passa todos os guias da fase ao verificador.
- **Origem:** claude-mem `plugin/skills/design-is` (critério explícito por avaliação).
- **Impacto/Esforço/Custo:** médio · P · reduz rodadas inúteis. **Medir:** rodadas por fase de layout antes e depois. **Pronto quando:** o pedido do verificador do layout não cita caráter. **Padrão:** direto.

##### INC-53 (funde CHEF-20 em parte). Chat global consulta só estado
- **Problema:** `consultarChefe` envia o `contextText` com `BANCADA_HELP` e um bloco `bancada` pode voltar cru (`global.ts:240-251`); identidade dupla no system (`global.ts:390-395`).
- **Mudança:** `contextoDoChefe` em modo `consulta` (estado sem textos de orquestração); identidade única. A ferramenta `o_que_espera_por_mim` vem com o painel (CHEF-16).
- **Impacto/Esforço/Custo:** baixo · P · cerca de 700 tokens a menos por consulta (inferência). **Medir:** teste: a consulta nunca devolve bloco `bancada`. **Pronto quando:** o teste passa. **Padrão:** direto.

##### INC-48 + INC-51 (forma mínima). Uma regra só para "arquitetura" e para "responsivo"
- **Problema:** o menu manda desenhar a arquitetura (`manager.ts:561`), o system manda a bancada "planejar ou projetar" (`chefe.ts:20`), o contexto diz que arquitetura é bloco de diagrama (`manager.ts:1066`) e o `BANCADA_HELP` manda abrir a descoberta do front (`orquestracao.ts:111`). O guia de implementação e a fase `detalhes` pedem responsivo (`bancadas/front-end/guias/implementacao.md:33`), mas `plataformaDoProjeto("web")` proíbe versão de celular sem pedido (`fases.ts:254-255`).
- **Mudança:** arquitetura = bloco de diagrama, e o diagrama aprovado passa a entrar no pedido da bancada (`benchTask`); "planejar/construir o app" = descoberta (a bancada `produto` quando existir, DESC-01). Responsivo: uma regra só nos três textos e nos tamanhos de `capturar_tela`, conforme a decisão do dono (9.2); até lá, vale a regra de `fases.ts` e o guia passa a dizer "se o plano pedir".
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** família "arquitetura" no CHEF-03. **Pronto quando:** os textos citados dizem a mesma coisa. **Padrão:** direto; a triagem completa vem em CHEF-15.

#### 0C. Higiene e documentação

##### INC-58, INC-59, INC-60, INC-61, INC-50, INC-41 (configuração). Pequenas correções de fiação
- **Mudança:** `ensureGitignore` acrescenta `.scratch/` (`manager.ts:2585-2596`); release usa `npm run typecheck` (`.github/workflows/release.yml:47`); `ECC_BLOCKLIST` em um só lugar (`scripts/import-ecc.mjs:21`, `src/workbench/ecc-sanitizer.ts:15`) com teste de igualdade; `ferramentasDaBancada(..., { propor: a.principal })` (`manager.ts:1004`); recusar o campo `workflow` da bancada até existir (`bancada.ts:256-257`); remover o bloco `routing:` e o comentário light-first (`armes.config.yaml:31, 106-109`) e marcar `src/commander/` como biblioteca do bench.
- **Impacto/Esforço/Custo:** baixo · P · zero. **Pronto quando:** cada item tem teste ou checagem na CI. **Padrão:** direto.

##### INC-44, INC-45, INC-46, INC-62, INC-63, INC-64 (documentação)
- **Mudança:** `README.md` reescrito em torno do produto atual, com a seção de técnicas medidas e as divergências bench × app (INC-16); `docs/PARIDADE.md` com coluna "estado em dezembro"; handoffs antigos congelados em `docs/historico/` com um único `ROTEIRO.md` vivo; regra de git confirmada com o dono (ver 9.2) e memória atualizada; tabela de bancadas gerada dos YAMLs; números de `NUCLEO.md`, `PERMISSOES.md`, `IMPLEMENTACAO.md` apontando para `src/agent/profile.ts`; carimbo "superado por" nos docs de recomendação medidos como errados (`ARQUITETURA-REVISAO.md`, `ESTUDOS-ANALISE.md`, `CLAUDE-CODE-POR-DENTRO.md`); índice de `docs/` gerado; linha da CI do `bench/README.md` corrigida.
- **Impacto/Esforço/Custo:** médio (evita que agentes sigam regra velha) · P · zero. **Pronto quando:** `docs/NEGATIVOS.md` (ECON-12) e o índice gerado existem e nenhum doc recomenda o que foi medido como negativo. **Padrão:** direto.

### Onda 1: fundações

Ordem interna: 1A começa junto com o fim da Onda 0 (ECON-20 só depois de INC-04, INC-17 e INC-19); 1B e 1C em paralelo; 1D depois de CHEF-03.

#### 1A. Régua de medição

##### ECON-01 (funde VERI-20 e parte de DESC-19). Esquema v2 de métricas por execução
- **Problema:** `metricas.ts:12-25, 65-71` guarda custo, sucesso, turnos e status; não há tokens, cache, veredito, rodadas, ajustes nem nível (INC-17, INC-19).
- **Mudança:** `Medicao` ganha `tokensInput`, `tokensOutput`, `cacheLeitura`, `cacheEscrita`, `origemContadores` (provedor; medido × estimado via `usage.estimated`), `veredito` (`pass | fail | inconclusive | sem-check`), `rodadasVerificador`, `aprovadoPeloVerificador`, `semAlteracoes`, `ajustesPedidos`, `classeFalha` (`src/core/falhas.ts`), `nivelVerificacao`, custo da verificação separado do custo do autor; tabela filha `metricas_agentes` (execução, agente, papel, tier, modelo, tokens, custo, turnos). `resumo()` (`metricas.ts:45`) ganha `custoPorSucesso`, `taxaCacheTokens = cacheLeitura / (input + cacheLeitura + cacheEscrita)` e `amostras`; sem amostra mostra "não medido". Migração com `ALTER TABLE` tolerante como em `store.ts:195`.
- **Origem:** ECC `skills/prompt-caching-strategy/SKILL.md:178-180`, `skills/skill-stocktake/SKILL.md:121`; claude-mem `plugin/skills/agent-cost-report/SKILL.md:34-44`.
- **Impacto/Esforço/Custo:** alto · P · zero. **Medir:** teste com execução sintética; 5 execuções reais conferidas com o painel do provedor. **Depende:** INC-04, INC-17, INC-19. **Pronto quando:** os campos são gravados em toda execução de bancada, TAREFA e chefe. **Padrão:** direto.

##### ECON-03 (funde DESC-19). KPI "menos correções" e métricas de perguntas
- **Problema:** o objetivo do dono não tem métrica; os sinais (Pedir ajuste, rodadas, `check` falho, retomadas, paradas, perguntas) existem no SQLite e não viram número.
- **Mudança:** `src/tecnicas/retrabalho.ts`, determinístico, por entrega aprovada: **KPI principal** = "Pedir ajuste" + mensagens de correção da entrega anterior (heurística: mensagem do usuário depois do aviso de fim que cita a bancada e não é aprovação) + fases aprovadas reabertas. Secundários: rodadas do verificador, `check` falho ao encerrar, retrabalho em arquivo (arquivos de entrega aprovada regravados depois, via `diffSnapshot`), perguntas por fase, recusas de `perguntar` por motivo, respostas "tanto faz / você decide" (enchimento), suposições revertidas, perguntas na implementação, paradas por motivo, custo por entrega aprovada. Coluna no painel e linha no `ResumoEstado`.
- **Origem:** superpowers (métricas de brainstorming: enchimento, porquê antes da abordagem); `HANDOFF.md` §4.4 do Armes (intervenção do usuário como métrica central); ECC GateGuard (classes de falha).
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** precisão da heurística de correção em 50 mensagens rotuladas pelo dono (meta ≥ 0,8 antes de usar em promoção). **Depende:** ECON-01, INC-06, INC-36. **Pronto quando:** o relatório sai por projeto e a precisão foi medida. **Padrão:** direto (instrumento).

##### ECON-17. Eval nível 0: contrato do fluxo na CI (US$ 0)
- **Problema:** testes de fluxo chamam métodos privados e pulam o parser (INC-42); as aprovações silenciosas e as paradas mudas não têm teste.
- **Mudança:** testes só pela porta pública (`m.send`, `m.decide`) com o chefe do demo estendido; invariantes conferidos depois de cada teste e num fuzz de sequências (`send`, `decide`, parar, reiniciar, restaurar): todo cartão aberto tem bancada `waiting`; nenhuma tarefa feita sem parecer aprovado ou marca de reprovação; o pedido em `iniciarPedidos` é igual ao produzido por `extrairBancadas`; custo não duplica no reinício; nenhuma execução com `check` reprovado conta como sucesso. Respostas reais do chefe (locais, com consentimento) viram fixtures do parser.
- **Origem:** `armes-historia-testes.md` §7 nível 0; superpowers (gates estáticos na CI).
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** os testes falham no commit `1405cec` nos INC citados e passam depois da Onda 0. **Depende:** Onda 0. **Pronto quando:** roda na CI do Windows. **Padrão:** direto.

##### ECON-12. Ledger de promoção com pré-registro
- **Problema:** o ciclo de `docs/TECNICAS.md:71-76` não exige hipótese nem regra escrita antes; recomendações superadas voltaram (INC-64).
- **Mudança:** `tecnicas/<id>/ledger.yaml` (só acréscimo): hipótese única, controle, amostra e regra de decisão escritas antes; resultado em faixa com n; falhas e timeouts no denominador; decisão e assinatura humana. `PATCH /api/tecnicas/:id` que muda versão padrão ou `ativa` de técnica embutida exige entrada "promover". `docs/NEGATIVOS.md` gerado dos ledgers (poda, showBudget, v18, v19, classificar antes, juiz textual). pass^3 nas tarefas críticas do bench para perfis que viram padrão.
- **Origem:** ECC `skills/benchmark-optimization-loop`, `skills/eval-harness`; superpowers (pré-registro, negativos registrados).
- **Impacto/Esforço/Custo:** alto · P · zero. **Medir:** teste de CI: técnica embutida com versão > 1 tem entrada "promover". **Depende:** ECON-01. **Pronto quando:** o gate do PATCH e o teste existem. **Padrão:** direto (atrito aceito pelo dono, ver 9.2).

##### ECON-15. Higiene contínua: fiação, referências, tamanho e disparos
- **Problema:** cinco peças prontas e nunca chamadas (INC-08, INC-18, INC-40, INC-41, INC-50) e uma técnica contada sem agir (INC-19) mostram que nada pega "pronto mas desligado".
- **Mudança:** `test/fiacao.test.ts` (exports de `src/**` sem importador fora de `test/`, exceto os listados com motivo em `test/fiacao.permitidos.json`); teste de referências (skill citada existe no manifesto, guia citado existe, prompt não contradiz `gravarEm`, blocklist igual); teste de tamanho do prefixo por passo; contador de disparos por técnica (empurrão emitido, gate que recusou, check rodado). O stocktake com LLM fica para a Onda 3.
- **Origem:** ECC `skills/skill-stocktake`, `skills/config-health`; superpowers `tests/skill-size`.
- **Impacto/Esforço/Custo:** médio · P · zero. **Pronto quando:** os testes rodam na CI com a lista de permitidos revisada. **Padrão:** direto.

##### ECON-13. Micro-testes de redação com controle
- **Problema:** prompts e descrições mudam sem medição desde 08/12; o bench completo é caro para testar uma frase.
- **Mudança:** `bench/micro/` (TypeScript): variante de texto, cenário real (pedido montado por `pedidoDoPasso` ou `contextText`), n ≥ 5, extrator de placar por regex, todas as amostras gravadas para leitura; braço controle obrigatório (se o controle não falha, "nada a corrigir"). Doutrina em `docs/TECNICAS.md`: falha de disciplina → regra de tropeço; forma errada → receita positiva ou campo obrigatório; omissão → campo obrigatório; empate fica com o texto mais curto. Cenários de pressão fora de `bancadas/`.
- **Origem:** superpowers `skills/writing-skills/SKILL.md` (micro-teste, forma × falha), `references/testing-skills-with-subagents.md`.
- **Impacto/Esforço/Custo:** médio · M · poucos dólares por pergunta de redação (inferência). **Pronto quando:** a descrição nova de `perguntar` (DESC-03) passa por ele. **Padrão:** direto (instrumento).

##### CHEF-03 (funde a parte "chefe" de ECON-18). Eval do roteamento do chefe com modelo real
- **Problema:** a orquestração só é testada contra um chefe de regex (`demo.ts:60-85`); três bugs de repasse saíram de uso real.
- **Mudança:** `bench/chefe/` com cerca de 40 casos YAML: contexto real de `contextText`, conversa, mensagem e ação esperada (`{acao, bench, aprovar?, resposta?}`, `responder`, `tarefa`). Famílias: dúvida sobre a entrega, ajuste, aprovação implícita, resposta por posição ("a recomendada"), dois cartões abertos, aviso com pendência, aviso "sem alterações", pedido coberto, TAREFA, "Do chat global:", pedido que contradiz decisão ativa. Grader determinístico; 5 repetições; modelos light e medium do app.
- **Origem:** superpowers (micro-teste, variância como métrica); ECC GateGuard (pré-registro).
- **Impacto/Esforço/Custo:** alto · M · centavos por rodada no light (inferência). **Medir:** acurácia por família, falsos "aprovar" (o mais caro), falsos "ajuste". **Depende:** INC-01. **Pronto quando:** roda sob demanda e tem linha de base registrada no ledger. **Padrão:** instrumento; decide CHEF-02 e CHEF-14.

##### ECON-02. Livro de custo por componente
- **Problema:** não se sabe se o caro é o designer heavy, o verificador heavy, o resumo por passo ou o chefe.
- **Mudança:** `src/tecnicas/custos.ts` agrega `metricas_agentes` + eventos por projeto, bancada, fase, papel, rodada e chamadas de serviço (resumo, chefe, chat global): participação por papel, custo por entrega aprovada, rodadas por entrega, maiores resultados de ferramenta, turnos sem ferramenta, execuções que gastaram e não entregaram. `GET /api/projects/:id/custos`; o chefe responde "por que custou isso?" citando só esse relatório.
- **Origem:** superpowers (decomposição de custo por componente, `docs/superpowers/specs/2026-06-10-strict-cost-sdd-design.md`); ECC `ecc-tools-cost-audit`.
- **Impacto/Esforço/Custo:** alto · M · zero. **Pronto quando:** a linha de base (ECON-20) produz a tabela de participação. **Padrão:** direto.

##### ECON-20. Linha de base do app atual
- **Problema:** nenhuma medição do app desde 08/12 (INC-43); os números do README são do bench com Haiku e o app usa outro light (INC-16).
- **Mudança:** bateria congelada em `bench/app/`: 1 TAREFA, 1 bancada Front-end completa (cartões respondidos por roteiro ou pelo simulador de ECON-19) e 1 bancada fina (API), com os modelos configurados no app, 3 repetições; grava pelo ECON-01 e produz ECON-02, ECON-03 e a taxa de cache.
- **Origem:** `README.md:140` ("portar a v17 e medir de novo"); superpowers (linha de base antes de cada degrau).
- **Impacto/Esforço/Custo:** alto · M · dezenas de dólares no total (inferência; precisa do ok do dono). **Depende:** ECON-01, Onda 0A. **Pronto quando:** a régua está gravada e toda proposta de custo passa a ser comparada com ela. **Padrão:** instrumento.

##### ECON-19 (funde DESC-20, CONT-08 e a família B de CHEF-04). Eval nível 2: intenção oculta, continuidade e produto
- **Problema:** nada mede "tirar as dúvidas certas" (`tasks/ambig` saturada), a continuidade nem o produto final.
- **Mudança:** três suítes que crescem durante as Ondas 1 e 2. `bench/intencao/`: ticket comum, um fato decisivo só na cabeça do usuário simulado (metade contrato externo, metade produto), oráculo determinístico oculto; o simulador responde a `perguntar` só o que foi perguntado e diz "tanto faz" a pergunta de processo; pré-registro, McNemar pareado, braço placebo, grader conferido antes (referência = 1, ingênuo < 1). `bench/continuidade/`: decisão com valor exato na mensagem 3 usada na terceira bancada; contrato que muda depois de consumido; tentativa falha que não pode se repetir; caminho removido que o agente tenta recriar; restauração no meio; app fechado entre bancadas. `bench/produto/`: 3 a 5 briefs do dono, persona com preferências escondidas, chefe e bancadas reais numa pasta temporária, teto de US$ do experimento; métricas de produto (aceitação oculta, build/testes, axe, plano × código) e de processo (KPI de ECON-03, perguntas redundantes, rodadas, custo por fase).
- **Origem:** ECC `docs/gateguard/question-effectiveness.md`; superpowers (usuário simulado, defeito plantado, pós-checagens determinísticas); claude-mem (o cenário precisa tornar a memória necessária).
- **Impacto/Esforço/Custo:** alto · G · intenção cerca de US$ 1 a 3 por 48 sessões; produto US$ 3 a 10 por rodada (inferências; precisa do ok do dono). **Depende:** ECON-01, ECON-03, ECON-17. **Pronto quando:** a suíte de intenção tem linha de base antes de DESC-03; as outras duas antes de ligar o ciclo (CHEF-04). **Padrão:** instrumento; é o juiz das Ondas 2 e 3.

#### 1B. Portas determinísticas e evidência

##### EXEC-03. Ambiente de comandos: verificação sem aprovação travando e instalação com aprovação por pacote
- **Problema:** `npm`/`npx` pedem aprovação a cada vez (`src/agent/permissions.ts:85`) e a recusa contava como sucesso; `npm install` é bloqueado com a rede desligada (`permissions.ts:374, 586`); nenhum comando de verificação é detectado.
- **Mudança:** `src/projects/verificacao-projeto.ts` com `detectarComandos(dir)` (`package.json` scripts `test`/`typecheck`/`lint`/`build`, `tsconfig.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`). Ferramenta `verificar({ quais? })` roda os comandos detectados com `Workspace` em `AUTONOMOUS_POLICY` (como `runCheck`, `session.ts:1193`), com tempo limite, saída cortada e detecção de `--watch`, sem aprovação desde que o hash de `scripts.*` e das configs de teste seja o aprovado uma vez por projeto (cartão de permissão; se o agente mudar o script, volta a pedir). `instalar_dependencia({ pacotes, dev, motivo })` abre cartão; aprovado, roda `npm install --save[-dev] --ignore-scripts` com rede liberada só para esse processo e devolve o diff do `package.json`. A descrição de `verificar` diz "verde é a suíte do projeto".
- **Origem:** ECC `verification-loop`; superpowers TDD ("verde é a suíte do projeto"); execução zero do Armes.
- **Impacto/Esforço/Custo:** alto · M · zero de token. **Medir:** paradas com teste recusado ou não rodado; pedidos de aprovação por execução; tempo ocioso esperando aprovação. **Depende:** INC-07. **Pronto quando:** uma tarefa roda `npm test` sem prompt depois da aprovação única e volta a pedir se o script mudar. **Padrão:** direto (decisão do dono 9.2).

##### VERI-03 (funde INC-03 e parte de EXEC-03). Funil determinístico G0 ligado nas bancadas
- **Problema:** nenhuma bancada tem verificação executável (`tecnicas/verificar-antes-de-parar/tecnica.yaml` sem `comando`; `bancada-config.ts:114-121`); o funil só roda no bench (INC-40).
- **Mudança:** bloco opcional `verificacao: { build, tipos, lint, testes, protegidos }` no `bancada.yaml` (lido em `src/workbench/bancada.ts`); sem bloco, autodetecção de EXEC-03, registrada como suposição visível ("usei `npm test`"). `benchWorkflow` (`manager.ts:2601`) converte o funil em `check` do nó do implementador; nas fases, `depoisDoPasso` (`fases.ts:147`) passa a ser autor → G0 → verificador LLM (entrega que não compila volta sem pagar o verificador). Protegidos por padrão: `tsconfig*`, configs de lint/formatador/teste, `scripts.test`. Testes não por hash (que proibiria escrever testes): o diff de `test/**` não pode reduzir casos, acrescentar `.skip/.only/.todo` nem apagar arquivo sem justificativa. Motor: `runVerifiers` (`src/core/loop/verifier.ts:21`) com `cost: free | cheap | expensive`.
- **Origem:** `src/core/loop/funnel.ts` do próprio Armes; ECC `ai-regression-testing` e Plankton; superpowers (11 de 12 sondas rodavam só o próprio arquivo).
- **Impacto/Esforço/Custo:** alto · M · zero de modelo; segundos a um minuto por tarefa. **Medir:** falhas de G0 por fase; verificadores LLM poupados porque o G0 reprovou antes; bench v17 × v17+G0 (acerto e custo por tarefa resolvida). **Depende:** INC-07, INC-04, EXEC-03. **Pronto quando:** toda bancada de código tem G0 (declarado ou detectado) e a Front-end não chama o verificador sobre build quebrado. **Padrão:** direto no app; o efeito no bench vai ao ledger.

##### EXEC-02 (completa INC-04; funde VERI-01). Portões no gancho de parada
- **Problema:** o gancho `review` só existe com `check` (`session.ts:1105`); as peças do funil não têm chamador.
- **Mudança:** `SessionOptions.gates?: (info) => Verifier[]` (mesma forma de `extraTools`); o `review` do laço chama `runVerifiers` sobre os portões do nó mais o `check`; cada portão devolve `{ ok, feedback, bloqueante, veredito }`; esgotadas as devoluções (contador por portão), o `TaskResult` leva `verificacao: { veredito, portao, saida }`; `onBenchEnd` (`manager.ts:2022-2029`) decide etapas, aviso e cartão pelo veredito.
- **Origem:** ECC `module-regression`; superpowers `executing-plans/scripts/task-done`.
- **Impacto/Esforço/Custo:** alto · M · zero no caminho feliz. **Medir:** execuções com `fail` que hoje seriam "Concluído" (replay). **Depende:** INC-07, INC-04. **Pronto quando:** G0, integridade e escopo rodam como portões do mesmo gancho. **Padrão:** direto.

##### EXEC-06 (funde partes de CONT-04 e VERI-19). Livro de evidências por execução
- **Problema:** não se guarda quais verificações rodaram, com que resultado e em que ordem em relação às edições; o manager só conta gravações (`manager.ts:1336`).
- **Mudança:** `src/projects/evidencias.ts`, alimentado no `case "tool"` de `onEvent` (`manager.ts:1331`) e no fim de `runCheck`/`verificar`/`concluir_tarefa`: linhas `{ seq, tipo: edicao | verificacao, caminho?, comando?, resultado, ultimaLinha, ehTeste }`; resumo por tarefa (base antes da primeira edição, primeiro vermelho depois de editar teste, último verde depois da última edição, falhas seguidas no mesmo comando); gravado em `TarefaFase.evidencia` e nas métricas. O cartão mostra "comando · resultado · última linha" ou "sem evidência executável".
- **Origem:** claude-mem (`src/services/worker/agents/ResponseProcessor.ts:380, 1137`: evidência das ferramentas acima da declaração do modelo); superpowers `task-done`.
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** % de tarefas com verde final depois da última edição × veredito do verificador × "Pedir ajuste". **Depende:** INC-07. **Pronto quando:** toda tarefa tem resumo de evidência derivado só dos eventos. **Padrão:** direto.

##### VERI-04 (funde parte de ECON-08 e de EXEC-05). Pacote de revisão a partir dos snapshots
- **Problema:** o verificador recebe o resumo do autor e os últimos 40 arquivos (`fases.ts:278-282`) e relê tudo a cada rodada; `diffSnapshot` (`git-snapshot.ts:339`) não tem chamador no app.
- **Mudança:** `pacoteDeRevisao(dir, antes, depois?)` (em `git-snapshot.ts` ou `src/core/loop/pacote.ts`): arquivos com status, `--stat`, diff `-U10`, resultado do G0, achados dos detectores e relatório de escopo; teto de 40 mil caracteres com corte por arquivo e aviso, excedente em `.scratch/revisao/<passo>.diff` (`.armes/` é proibida ao agente, `permissions.ts:359-364`). O pacote entra direto no pedido do revisor; `Passo` guarda o snapshot do início de cada tarefa e de cada rodada. O resumo do autor sai do pedido do verificador.
- **Origem:** superpowers `skills/subagent-driven-development/scripts/review-package`, `references/final-review.md` (revisor final de 33 para 6 turnos com pacote).
- **Impacto/Esforço/Custo:** alto · P · reduz turnos do verificador. **Medir:** turnos e tokens de entrada do verificador por passo. **Depende:** INC-58. **Pronto quando:** o verificador de design e o futuro revisor recebem pacote em vez do relato. **Padrão:** direto.

##### EXEC-10 (funde a parte de protegidos de VERI-03; corrige INC-40 em parte). Integridade de testes e configs no app
- **Problema:** `snapshotHashes`/`violations`/`detectCheating` só rodam no bench (`src/core/loop/protect.ts`, `cheat.ts`); implementadores gravam em `test/**`.
- **Mudança:** no início da tarefa, hashes dos testes existentes e das configs de verificação; portão `integridade` (custo free): teste apagado, asserções removidas a mais que adicionadas, `.skip/.only/.todo` novos (`cheat.ts:47`), config alterada, sinais de `detectCheating`. Duros conforme 4.1; os demais conforme o nível. Exceção explícita: tarefa `alteracao` que lista o teste em `arquivos`.
- **Origem:** ECC `skills/loop-design-check/SKILL.md:105-121`, Plankton; `protect.ts`/`cheat.ts` do Armes.
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** violações por tarefa; falsos alarmes lidos à mão; tarefa do bench em que passar exige mexer no teste. **Depende:** EXEC-02. **Pronto quando:** o portão roda em toda tarefa de código. **Padrão:** direto para os duros; sinais heurísticos começam como aviso até a taxa de falso alarme ser medida.

##### EXEC-13. Freio de três correções falhas
- **Problema:** o laço só para por 3 saídas finais idênticas (`loop.ts:336, 360-363`); não pega "editar → o mesmo teste falha com erro diferente"; `ErrorRecurrenceDetector` e `RepetitionDetector` existem sem uso.
- **Mudança:** `CorrecaoFalhaDetector` em `src/core/loop/detectors.ts` (ciclos "edição de produção → verificação falhou" por comando normalizado); `RepetitionDetector` alimentado por `onToolStart`. Na 3ª falha seguida, um bloco curto anexado **à saída daquela ferramenta** (parar de remendar, ler o erro inteiro, escrever uma hipótese e testá-la; causa de desenho vira suposição ou `parada: plano_impossivel`). Na 5ª, para com motivo "travado em <comando>" e cartão com as tentativas (Pedir ajuste / Subir o nível do modelo / Pular).
- **Origem:** superpowers `skills/systematic-debugging/SKILL.md:194-198`; ECC `agents/loop-operator.md`.
- **Impacto/Esforço/Custo:** médio · P · poupa turnos de remendo. **Medir:** turnos depois da 3ª falha, com e sem o freio (replay e bug de desenho plantado). **Depende:** INC-07, EXEC-06. **Pronto quando:** o aviso aparece só no resultado da ferramenta. **Padrão:** **[MEDIR]** (texto no canal de ferramenta).

##### VERI-10. Detectores baratos de slop de código
- **Problema:** a lista de slop de código só existe em prosa no cartão 08, entregue a ninguém (INC-02, INC-08).
- **Mudança:** `src/core/loop/slop.ts`, só sobre linhas adicionadas: duros (4.1) e avisos (`TODO`/`FIXME`/"not implemented" novos, `console.log` em `src/`, bloco comentado de 3+ linhas, handler vazio em `onClick`/`onSubmit`/`onChange`, `href="#"`, rota que devolve literal fixo sem acesso a dados, promessa sem `await`). Variante separada, não padrão: as 4 proibições do cartão 08 numa frase cada nas descrições de `write_file`/`edit_file`.
- **Origem:** ECC `skills/autonomous-loops/SKILL.md:324-380` (lista do De-Sloppify); cartão 08 do Armes.
- **Impacto/Esforço/Custo:** médio-alto · P · zero. **Medir:** detecções por tarefa e modelo; recall no banco de VERI-13. **Depende:** VERI-04. **Pronto quando:** os detectores rodam como portão free. **Padrão:** detectores direto; variante de descrição **[MEDIR]** contra a v17.

##### VERI-09 (funde EXEC-09 e a parte sem mapa de VERI-18). Escopo do diff determinístico
- **Problema:** `arquivos` da tarefa é opcional e só informativo (`fases.ts:30, 420`); nada confere o que mudou contra o que foi declarado.
- **Mudança:** `escopoDoDiff(pacote, tarefa, gravarEm, pkgAntes, pkgDepois)` em `src/core/loop/escopo.ts`: arquivos fora de `tarefa.arquivos ∪ plano/**`; dependência nova sem `instalar_dependencia` aprovada; hunks só de formatação (normalizando CRLF/BOM; desligado com formatador configurado); comentários apagados sem mudança de código; testes apagados; tamanho contra a mediana da fase (só sinal); símbolos não usados criados pelo diff (`tsc --noUnusedLocals` só nos arquivos tocados). Efeito por nível (4.2).
- **Origem:** karpathy `CLAUDE.md` (mudança cirúrgica); ECC `skills/change-impact/SKILL.md:30, 81`.
- **Impacto/Esforço/Custo:** médio-alto · P · zero, salvo a devolução. **Medir:** arquivos fora do foco por tarefa; falsos alarmes no Windows. **Depende:** VERI-04. **Pronto quando:** o relatório de escopo entra no pacote e no cartão. **Padrão:** informar direto; devolver/bloquear conforme o nível depois de medir a taxa de falso alarme.

##### VERI-08. Gatilho determinístico de segurança
- **Problema:** o cartão `04-api-security-owasp` só está em agentes que não rodam; nada sinaliza quando a mudança toca auth, SQL, `exec` ou segredos.
- **Mudança:** `tocouSeguranca(pacote)` em `src/core/loop/` com o regex adaptado do ECC (auth, token, session, cookie, jwt, sql, query, exec, eval, crypto, `fs.`, fetch, subprocess) sobre linhas adicionadas e caminhos, mais detector de segredo (formatos conhecidos de chave, `.env` no diff). Segredo é duro em todos os níveis; o resto dispara conforme 4.2. O texto do diff entra no pedido marcado como dado não confiável.
- **Origem:** ECC `workflows/orch-review.workflow.js:58-61, 121, 182-189`.
- **Impacto/Esforço/Custo:** médio-alto · P · zero quando não casa. **Medir:** taxa de disparo por bancada; achados confirmados por disparo. **Depende:** VERI-04. **Pronto quando:** o cálculo roda sempre e o segredo bloqueia. **Padrão:** direto.

##### EXEC-18. Perfil v18 candidato: ambiente das ferramentas
- **Problema:** só `edit_file` tem erro com dica de recuperação (`tools.ts:202`); nada roda depois de uma edição; `tsc`/lint só aparecem se o agente lembrar.
- **Mudança:** técnica `perfil-v18` (id novo, lado a lado com a v17): contrato de erro (causa provável, retentativa segura, condição de parada; recusa diz se foi política ou usuário e qual alternativa existe); checagem de sintaxe por edição anexada ao resultado de `write_file`/`edit_file` (`JSON.parse`, `node --check`, parse sem tipos para `.ts/.tsx`); `tsc --noEmit` e lint em lote ao tentar parar (no máximo 10 diagnósticos e 4.000 caracteres, com orçamento de tempo).
- **Origem:** ECC `skills/agent-harness-construction/SKILL.md:38-46`, `scripts/hooks/stop-format-typecheck.js:29-33`.
- **Impacto/Esforço/Custo:** alto (é a classe de mudança que deu o maior ganho medido) · M · poucos tokens por erro; descrições estáveis. **Medir:** bench h2/h6/h9 v17 × v18, n=10 por célula, e replay do app (retentativas, comandos repetidos, turnos até o primeiro verde). **Depende:** EXEC-02, EXEC-03. **Pronto quando:** existe como técnica `ativa: false` com ledger. **Padrão:** **[MEDIR]** (promover só se ganhar sem subir o custo por tarefa resolvida).

##### ECON-10 (corrige INC-39; funde o item 4 de EXEC-18). Tetos de leitura e saída em todas as ferramentas
- **Problema:** `read_file` lê o arquivo inteiro (`tools.ts:187`); o corte de 30 mil vale só para `bash` (`loop.ts:337`).
- **Mudança:** `read_file` com `offset`/`limit` e teto padrão (2.000 linhas ou 30 mil caracteres), aviso no próprio resultado e spill em `.scratch/`; `truncateChars` + spill para todo `toolResult` (MCP, `rodar_comando`); regra de uso na descrição do `read_file`.
- **Origem:** claude-mem (tetos rígidos por resposta); graphify (aviso de orçamento na própria saída).
- **Impacto/Esforço/Custo:** médio · P · evita arquivos grandes pagos em todo turno seguinte. **Medir:** maior `toolResult` por execução; acerto do bench (`tasks` + `multi`) inalterado. **Depende:** INC-58. **Pronto quando:** nenhum resultado de ferramenta passa do teto. **Padrão:** **[MEDIR]** leve (sem queda no bench).

#### 1C. Estado do projeto, decisões e passagem entre bancadas

##### CONT-03 (funde DESC-05 e CHEF-07; completa INC-36, corrige parte de INC-11 e INC-15). Registro de decisões com tema e status
- **Problema:** decisões são pares `{q, a, at}` sem id nem status (`store.ts:31, 133`), cortadas em tetos diferentes (8 no chefe, `manager.ts:1058`; 8 no resumo, `:2406`; 40 no passo, `:1784`; sem teto na bancada fina, `:2649`) e presas à bancada (`b.decisions`).
- **Mudança:** tabela `project_decisions` no `ProjectStore`: `id` (`D-0001`), `tema` (slug), `texto`, `tipo` (`decisao | suposicao | termo | exclusao | restricao`), `origem` (`usuario | agente:<bancada>/<papel> | chefe`), `status` (`ativa | substituida | precisa_confirmar | rejeitada`), `substitui`/`substituidaPor`, `bancada`, `fase`, `fonte`, `porque`, `custoSeErrado`, `at`. Migração: pares antigos entram como `decisao`, `usuario`, `ativa`, tema `geral`. Resposta do usuário no mesmo tema substitui a anterior (explícito e humano); resposta livre repassada pelo chefe que bate num tema ativo entra `precisa_confirmar` ("isto substitui D-0007?"). O Armes (não o agente) reescreve as seções Decisões, Suposições e Glossário dos planos a partir do registro, ao fim de cada passo. Visão "Decisões e suposições" na UI e no `resumo()`, sem teto escondido.
- **Origem:** ECC `skills/unified-memory/SKILL.md:93, 170`, `skills/context-and-decisions/SKILL.md:43`; superpowers (registro "decisão — porquê — custo se errado").
- **Impacto/Esforço/Custo:** alto · M · cerca de 1.500 tokens com 40 decisões ativas, em posição estável; substituídas saem do prompt. **Medir:** cenário de ECON-19 (decisão nº 3 necessária no passo final); "usuário repetiu informação" (ECON-03). **Depende:** INC-36. **Pronto quando:** todos os caminhos leem decisões só do registro. **Padrão:** direto.

##### CONT-01 (corrige INC-18). Memória do projeto no system de bancadas, TAREFA e chefe
- **Problema:** `loadProjectContext` (`src/workbench/project-context.ts:186`) está pronto e testado, sem chamador.
- **Mudança:** o manager calcula o bloco uma vez por execução em `startBench` e passa por `SessionOptions.memoriaProjeto`; `toolTask` (`session.ts:1071`) anexa depois do `<ambiente>`; `systemDoChefe` (`chefe.ts:16-28`) também; UI mostra `files`, `chars`, `truncated`. A descoberta grava um `AGENTS.md` curto no projeto do usuário que só aponta para `plano/` e para a aba de decisões.
- **Origem:** ECC `living-docs-governance` (dono canônico, apontadores).
- **Impacto/Esforço/Custo:** médio · P · até cerca de 3 mil tokens cacheados; zero sem `AGENTS.md`. **Medir:** `test/cache-prefix.test.ts` estendido (bytes idênticos entre turnos); tarefa do bench com convenção só no `AGENTS.md`, n ≥ 5. **Pronto quando:** os dois testes passam. **Padrão:** direto.

##### CONT-02 (funde a parte de estado de EXEC-19; corrige parte de INC-11, INC-15, INC-26). Montador único de `<estado_projeto>`, congelado por execução
- **Problema:** cada caminho monta contexto do seu jeito (`benchTask` `manager.ts:2647-2662`, `pedidoDaFase` `:1760-1793`, `contextText` `:1053-1067`, TAREFA sem nada).
- **Mudança:** `src/projects/estado-projeto.ts` com `montarEstadoProjeto(pid, { bancada?, papel, orcamento })`: seções fixas na ordem de volatilidade (decisões ativas por id → glossário → zona de exclusão → artefatos de passagem com versão e hash → resumo do mapa → último handoff desta bancada e das que ela consome, embrulhado como histórico com data absoluta e o que mudou desde o snapshot dele). Orçamento por seção à moda do `ContextBudget` (descarta na ordem de menor perda, nunca decisão do usuário, nunca item pela metade, e diz o que ficou de fora e como recuperar). Calculado uma vez em `startBench`; entra como primeira parte do pedido; os cortes avulsos (`slice(-8)`, `slice(-40)`, sem teto) somem.
- **Origem:** claude-mem `src/services/context/ContextBudget.ts`; ECC `skills/strategic-compact` (o que atravessa a fronteira é estado, não resumo).
- **Impacto/Esforço/Custo:** alto · M · reduz em projetos longos; cacheável. **Medir:** teste de determinismo (mesma entrada, mesmos bytes, ordem por id); teste de cache por turno. **Depende:** CONT-03. **Pronto quando:** `benchTask`, `pedidoDoPasso` e o Planner usam só o montador. **Padrão:** direto.

##### INC-49 (preparação de CONT-06). Um só caminho de plano
- **Mudança:** `planoDe` vira a única função (`plano/<bancada>.md`), `planFileOf` (`manager.ts:2640-2644`) sai; migração dos projetos com `src/PLANO-<id>.md`. **Impacto/Esforço/Custo:** baixo · P · zero. **Pronto quando:** nenhum plano fora de `plano/`. **Padrão:** direto.

##### CONT-04 (funde CHEF-08; corrige INC-34 e parte de INC-12). Handoff estruturado com evidência validada por código
- **Problema:** `concluir_fase` aceita texto livre (`fases.ts:384-399`); bancadas sem fases não têm ferramenta de conclusão e o manager marca todas as etapas (`manager.ts:2027`).
- **Mudança:** esquema `Handoff` em `src/projects/handoff.ts`, usado por `concluir_fase` (estendida) e pela ferramenta nova `concluir_bancada` (bancadas finas e último passo das com fases). O agente preenche: `resumo` (até 600), `entregue[]` com `evidencia { tipo: comando | arquivo | artefato | captura, ref }`, `pendente[]` com `bloqueante`, `naoFuncionou[]` (abordagem, motivo), `aprendido[]` (até 8 fatos autocontidos). O código preenche: arquivos (`diffSnapshot`), comandos de verificação depois da última escrita e resultados (eventos com `toolOutcome`), suposições e decisões da execução, artefatos produzidos, modelo e custo. Validação com uma chance de correção: evidência `comando` precisa casar com um comando desta execução que passou depois da última escrita; `arquivo` precisa estar no diff; na segunda chamada, itens sem prova vão para `pendente` com a marca "sem evidência". Persistência em `project_handoffs` (`H-0001`); derivado legível em `plano/entregas/<bancada>.md`. Etapas da bancada fina marcadas pelos itens entregues. Bancada fina sem `concluir_bancada` não fica `done`: cartão "terminou sem relatório".
- **Origem:** claude-mem `plugin/skills/handoff/SKILL.md` (a seção de tentativas falhas é a principal); ECC `commands/save-session.md`; superpowers (confiar no ledger e no git).
- **Impacto/Esforço/Custo:** alto · M · algumas centenas de tokens por passo; dispensa reler o plano inteiro para saber onde parou. **Medir:** taxa de "alegou e não fez" (itens movidos para pendente); tarefas refeitas depois de retomada. **Depende:** INC-20, EXEC-06. **Pronto quando:** toda bancada fecha por handoff validado. **Padrão:** direto.

##### CONT-05 (funde as regras de encadeamento de CHEF-08; corrige INC-12 e parte de INC-21). Aviso ao chefe com o handoff e portão de encadeamento
- **Problema:** `avisoDeFim` leva nome e uma frase (`orquestracao.ts:95-97`); bancada vazia ou com pendência encadeia (`manager.ts:2029`, `orquestracao.ts:113`).
- **Mudança:** `avisoDeFim` recebe o `Handoff` e monta texto compacto (entregue, pendências bloqueantes primeiro, artefatos com versão, suposições abertas, bancadas que consomem o que mudou). Portão em `avisarChefe` (`manager.ts:1130`), conforme o nível (4.2): com pendência bloqueante, entrega vazia em bancada que devia gravar, artefato obrigatório ausente ou `stopKind` ≠ `done`, o chefe não recebe "siga": o usuário recebe o cartão "Pedir à bancada que resolva / Seguir mesmo assim / Parar", e o chefe recebe a escolha. O pedido da bancada seguinte é complementado pelo código com os handoffs das bancadas que ela consome (via CONT-02), sem paráfrase do chefe.
- **Origem:** superpowers (só quatro motivos param; paráfrase derruba regras); ECC (handoff como insumo do próximo).
- **Impacto/Esforço/Custo:** alto · P · evita execuções inteiras sobre entrega quebrada. **Medir:** bancadas encadeadas sobre pendência bloqueante (meta: zero). **Depende:** CONT-04, INC-21. **Pronto quando:** o portão tem teste para cada condição. **Padrão:** direto.

##### CHEF-17 (funde CONT-13; corrige INC-23). Restauração coerente e guarda do plano
- **Problema:** `restoreBench` (`manager.ts:2315-2360`) volta a pasta inteira, mas não `b.fase`, decisões nem o estado das outras bancadas; o plano pode encolher sem ninguém perceber.
- **Mudança:** em `startBench` e `onBenchEnd`, gravar `.armes/estado/<snapId>.json` com `b.fase`, `b.steps` e o estado de todas as bancadas, último id do registro e do handoff e versões dos artefatos; `restoreBench` restaura, marca handoffs posteriores como `revertido`, recalcula versões pelo hash e volta a "não concluída" toda bancada afetada, listando-as no chat. Decisões do usuário não são revertidas por padrão: cartão "Manter estas decisões? (recomendado) / Desfazer também"; suposições do agente posteriores ficam `desfeitas`. Guarda do plano em `onBenchEnd`: seção aprovada que sumiu ou encolheu mais de 50% sem "Pedir ajuste" é tratada conforme o nível (aviso, restaura, restaura e abre cartão).
- **Origem:** graphify (guarda de encolhimento); superpowers `finishing-a-development-branch` (o que o usuário disse não se apaga sem resposta).
- **Impacto/Esforço/Custo:** médio · M · zero. **Medir:** teste: restaurar antes do design system deixa a fase não aprovada e as outras bancadas no estado do snapshot; cenário de ECON-19. **Depende:** CONT-03. **Pronto quando:** o teste passa. **Padrão:** direto.

##### ECON-05 (funde CONT-12 e a parte de resumo de CHEF-16; corrige INC-28). Resumo determinístico no lugar do resumo por LLM
- **Problema:** todo fim de execução chama `summarize` em medium (`session.ts:865, 1387-1426`) e diz "Entendi como uma tarefa" (`session.ts:810`), também nas bancadas, que já têm cartões montados pelo manager.
- **Mudança:** opção de sessão `resumo: "template" | "llm"`; bancadas, fases e TAREFA usam `template` (montado do handoff, do `RunInfo` e dos fatos que `demoFacts` já tem); a frase inicial sai das sessões de bancada. Cartão "desde a sua última mensagem" (sem LLM) quando o usuário volta depois de um intervalo.
- **Origem:** superpowers ("cite, não narre"); claude-mem (`shouldShowSummary`).
- **Impacto/Esforço/Custo:** médio · P · elimina uma chamada medium por passo (dezenas por bancada Front-end, inferência). **Medir:** participação das chamadas de resumo no livro de custo (ECON-02); teste de que os mesmos campos aparecem no cartão. **Pronto quando:** nenhuma sessão de bancada chama `summarize`. **Padrão:** direto.

#### 1D. Chefe estável e econômico

##### CHEF-14 (funde CONT-07 e a parte de prefixo de ECON-04; completa INC-14 e corrige INC-37). Contexto do chefe estável, por seções
- **Problema:** textos fixos (`BANCADA_HELP`, `DIAGRAM_HELP`, `ARTEFATO_HELP_BLOCO`) vão no prompt depois do estado dinâmico (`manager.ts:1066`, `session.ts:723-724`); o system do chefe é curto (`chefe.ts:15-27`); prompt único remontado a cada mensagem.
- **Mudança:** textos fixos para o `systemDoChefe` em ordem estável, junto com `<memoria_projeto>`; `contextText` usa o montador de CONT-02 com as seções de 3(c); histórico como mensagens (append-only, restaurado da tabela) e o bloco de estado por último, como o laço já faz (`loop.ts:263-270`); avisos como seção "Entregas desde a sua última resposta".
- **Origem:** superpowers (estabilidade da primeira mensagem); claude-mem (bloco anexável no fim; alerta de que a ordem muda a qualidade).
- **Impacto/Esforço/Custo:** alto · M · cerca de 1,4 mil tokens fixos passam a cachear (inferência; o system atual pode estar abaixo do mínimo cacheável). **Medir:** `taxaCacheTokens` e custo por mensagem do chefe em 30 mensagens reais; acurácia no CHEF-03 antes e depois (não pode cair). **Depende:** CHEF-03, CONT-02. **Pronto quando:** o A/B do CHEF-03 não piora e o cache sobe. **Padrão:** **[MEDIR]**.

##### ECON-04 (corrige INC-38). Afinidade de sessão
- **Problema:** `sessionId` só existe no bench e no demo (`src/agent/live.ts:67`, `src/core/agent-driver.ts:50`); `PiProvider.options()` não o passa (`src/providers/pi.ts:153-176`).
- **Mudança:** um `sessionId` por agente e execução (fixo por projeto para o chefe) levado no `TurnRequest` até `options()`; o campo por provedor fica no provedor.
- **Impacto/Esforço/Custo:** médio · P · menos perda de cache por roteamento (inferência sobre o OpenRouter). **Medir:** `cacheLeitura/(cacheLeitura+cacheEscrita)` antes e depois, comparado só dentro do mesmo provedor. **Depende:** ECON-01. **Pronto quando:** a taxa foi medida nos dois braços. **Padrão:** **[MEDIR]** (sem perda de qualidade; quase certo de manter).

##### CHEF-13. Autonomia por progresso observável
- **Problema:** o chefe segue sozinho até 6 avisos (`MAX_AVISOS_SEGUIDOS`, `orquestracao.ts:92`), haja progresso ou não, e para no 7º mesmo com tudo verde.
- **Mudança:** regra em `avisarChefe` (3(c)): segue com handoff sem pendência bloqueante, portões verdes e bancada pronta; para com duas execuções sem progresso, `usd`/`repeat`, uma das 4 paradas ou etapa que exige aprovação; teto de segurança 12; linha "Sigo para X porque Y; Pausar".
- **Origem:** ECC `agents/loop-operator.md`; superpowers (as 4 paradas).
- **Impacto/Esforço/Custo:** médio · P · neutro. **Medir:** encadeamentos depois de entrega sem progresso (meta: zero); interações do usuário só para "continuar". **Depende:** CONT-05, INC-21. **Pronto quando:** `MAX_AVISOS_SEGUIDOS` sai e a regra tem teste. **Padrão:** direto.

##### ECON-06 (funde EXEC-17; trata INC-16 e a decisão pendente de INC-41). Modelo por papel com guarda de julgamento
- **Problema:** planejador sempre heavy (`bancada.ts:24`); verificador pega o mais forte de outro fabricante (`manager.ts:1735-1749`); Implementer do TAREFA em light com raciocínio `minimal` sobre plano em prosa; `defaultReasoning: "medium"` do perfil não é lido (`profile.ts:28` × `llm.ts:215-220`).
- **Mudança:** `PAPEL_PADRAO` ganha `pisoTier` (verificador e revisor nunca abaixo de medium, com explicação no cartão de escolha de modelo); `checarOutroProvedor` respeita o `pisoTier` da política do nível (medium por padrão, heavy só no Forte), recusa light e grava tier e modelo; Implementer do TAREFA sobe para medium; raciocínio: aplicar `max(nível, perfil.defaultReasoning)` nos nós com ferramentas ou remover o campo do perfil e corrigir `test/profile.test.ts:13` (decisão do dono, 9.2); modelo e tier efetivos por tarefa nas métricas.
- **Origem:** superpowers (Haiku revisor pegou 0 de 10 defeitos plantados; "turnos vencem preço").
- **Impacto/Esforço/Custo:** alto · M · sobe por turno, deve cair por tarefa resolvida (hipótese). **Medir:** designer heavy × medium com o mesmo brief (KPI de correções, nota do dono, custo); Implementer do TAREFA light × medium (n ≥ 10); verificador por tier no banco de VERI-13. **Depende:** ECON-01, VERI-13 (para o tier do verificador). **Pronto quando:** pisos ativos e os dois experimentos registrados. **Padrão:** pisos direto; planejador medium por padrão e raciocínio **[MEDIR]**.

### Onda 2: fluxo completo

Ordem interna: 2A (ferramentas e gates da especificação) → DESC-02 e DESC-01 → 2B (níveis; VERI-13 antes de ligar revisor LLM por padrão) → 2C (contratos, ciclo, entrega). ECON-19 mede cada degrau.

#### 2A. Descoberta, especificação e plano como contrato

##### DESC-03 (corrige INC-52; incorpora `tema` de CONT-03 e `muda_o_que` de CHEF-02). `perguntar` v2: só o que muda o produto
- **Problema:** opções obrigatórias e recomendação opcional (`fases.ts:342-346`); nenhum campo diz o que a resposta muda; pergunta de intenção é forçada a virar menu; nada impede reperguntar.
- **Mudança:** em `PerguntaArgs`, `validarPergunta` e no esquema de `fases.ts`: `tipo: "intencao" | "escolha"` obrigatório (intenção: 0 a 3 atalhos, campo livre forçado; escolha: 2 a 4 opções, `recomendada` e `porque_recomendo` obrigatórios); `muda` obrigatório (10 a 200 caracteres); `tema` obrigatório (slug). Recusas com mensagem de conserto: `muda` vazio; padrões de pergunta de processo ("onde salvar", "posso seguir", "quer que eu", "formato do arquivo") → "decisão de processo é sua: registre com `registrar_suposicao`"; tema com decisão ativa do usuário → "já respondida: <resposta>". A regra de conteúdo vai na descrição da ferramenta (texto fixo): pergunte só se a resposta muda o que o usuário vê ou faz e nada no projeto responde; regra de negócio, preço, prazo, público, retenção e contratos externos vêm só do usuário. Teto de 2 recusas iguais por passo antes de aceitar com aviso. O cartão mostra "o que muda".
- **Origem:** superpowers `skills/brainstorming/SKILL.md:17-44, 148-150` (enchimento 41 → 23; porquê 15/35 → 6/35); ECC `skills/intent-driven-development` (regra de negócio nunca inferida do código).
- **Impacto/Esforço/Custo:** alto · P · cerca de 60 palavras fixas cacheáveis. **Medir:** perguntas por fase, recusas por motivo, respostas "tanto faz"; A/B no micro-teste (ECON-13) e na suíte de intenção (ECON-19): fato decisivo obtido. **Depende:** CONT-03, ECON-19 (linha de base). **Pronto quando:** esquema e validação com testes; A/B registrado. **Padrão:** esquema e validação direto; texto da descrição **[MEDIR]**.

##### DESC-04 (funde CONT-09, a parte de ferramenta de EXEC-12 e DESC-18, e CHEF-07). `registrar_suposicao`: suposição visível com portão de conflito
- **Problema:** o conceito não existe (nenhuma ocorrência de "suposi" em `src/`, `bancadas/`, `workflows/`); o que o agente decide sozinho some.
- **Mudança:** uma única ferramenta, `registrar_suposicao({ tema, suposicao, porque, custo_se_errado: baixo|medio|alto, reversivel, arquivos?, muda_produto })`, para todo agente principal, o Planner do caminho curto e o chefe; não encerra a execução. Grava `tipo: suposicao, origem: agente` em `project_decisions`. Portão: tema com decisão ativa do usuário → recusa "conflita com D-0007: use perguntar". `muda_produto: true` é alarme (lacuna da descoberta) destacado no cartão. Cartões de fase, de fim de bancada e de entrega listam todas, custo alto primeiro, com "Manter / Mudar" ("Mudar" vira ajuste roteado à bancada dona e decisão do usuário no tema). `ResumoEstado` (`chefe.ts:30-53`) ganha `suposicoesAbertas`. Teto por execução (ex.: 15) com agrupamento por tema.
- **Origem:** karpathy `CLAUDE.md:7-15`; superpowers `skills/subagent-driven-development/SKILL.md:19-27` ("Rulings, not stalls").
- **Impacto/Esforço/Custo:** alto · M · dezenas de tokens por registro. **Medir:** suposições por fase; % mudadas pelo usuário (alta: o agente decide o que devia perguntar); correções ligadas a suposição não revisada. **Depende:** CONT-03. **Pronto quando:** toda bancada registra e o usuário revisa pelos cartões. **Padrão:** direto (descrição da ferramenta pelo micro-teste).

##### DESC-18 (funde EXEC-12). Na construção, só quatro paradas
- **Problema:** o implementador pode perguntar no meio da tarefa (`fases.ts:295`), encerrando a execução e furando a verificação (INC-20).
- **Mudança:** em fases `tipo: implementacao`, `perguntar` exige `parada ∈ destrutiva | seguranca | efeito_externo | plano_impossivel` (lacuna de produto entra em `plano_impossivel`); o resto vai para `registrar_suposicao`. `plano_impossivel` reabre o GATE A da bancada em vez de virar conversa solta.
- **Origem:** superpowers (as quatro paradas; uma sessão ficou cerca de 9 h parada numa pergunta decidível).
- **Impacto/Esforço/Custo:** médio · P · menos execuções paradas. **Medir:** perguntas por tarefa de implementação (meta: só as 4). **Depende:** DESC-04. **Pronto quando:** validação com teste. **Padrão:** direto.

##### DESC-09. Aprovação presa ao hash
- **Problema:** cartões de fase e de plano não guardam o que foi mostrado; o autor pode mudar o plano entre mostrar e aprovar.
- **Mudança:** ao abrir o cartão, gravar no `Ask` o sha-256 do plano e dos artefatos da fase; em `decidirDescoberta` (`manager.ts:1842`), hash diferente reapresenta o cartão com "o plano mudou desde que foi mostrado"; o nó `approval` de `src/core/graph/` ganha o mesmo campo; a aprovação do GATE A vira a "versão aprovada" que as tarefas citam.
- **Origem:** ECC `skills/operator-approval-loop` (hash e época); superpowers (aprovação cobre o que foi mostrado).
- **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** cartões reapresentados por mudança de hash. **Pronto quando:** teste com plano alterado entre abrir e aprovar. **Padrão:** direto.

##### DESC-06. Critérios de aceite AC-NNN validados em código
- **Problema:** nenhuma tarefa tem critério (`fases.ts:25-34, 416-422`); o Planner não produz critério; o verificador só tem estética para conferir.
- **Mudança:** formato `AC-NNN [P0|P1|P2] Cenário / Ação / Esperado (observável) / Não pode / Verificação` (Verificação = `Criterion` de `docs/DESENHO-VERIFICADORES.md:58` ou `revisão humana`); `lerAceites(texto)` em `src/projects/aceite.ts` acusa campo faltando, verbo vago sem evidência ("corretamente", "seguro", "rápido", "robusto", "bonito", "funcionar", "melhorar"), id duplicado, revisão sem número; AC alterado depois de aprovado vira `[revised N]` e o cartão mostra só o que mudou.
- **Origem:** ECC `skills/intent-driven-development/SKILL.md:26-28, 234, 334-398`; karpathy P4.
- **Impacto/Esforço/Custo:** alto · M · quase zero. **Medir:** % de AC com verificação executável; tarefas aprovadas na 1ª rodada; reaberturas. **Depende:** DESC-08. **Pronto quando:** `lerAceites` com testes e usado no gate de F3 e em `definir_tarefas`. **Padrão:** direto.

##### DESC-08. Gate de conclusão de fase (`exige`)
- **Problema:** `concluir_fase` só exige `resumo` (`fases.ts:389-395`); nada impede entregar com "a definir" ou pergunta aberta.
- **Mudança:** campo `exige` por fase em `FaseDef` (`src/workbench/bancada.ts:63-77`): `secoes` (não podem ficar "a definir"), `aceite: true`, `contratos: true`, `tarefas: [fases]` (substitui o `f.id === "resumo"`, `fases.ts:294`). O `concluir` do `cbDaFase` (`manager.ts:1575-1581`) lê o plano e devolve em português o que falta. TBD só com "a validar: <método>". `concluir_fase` ganha `pendencias { texto, quem_decide }`.
- **Origem:** ECC `commands/plan-prd.md:23` (TBD com método); superpowers v5.0.1 (passo só em prosa era pulado).
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** recusas por fase e motivo; seções "a definir" que chegam à implementação (meta: zero). **Depende:** DESC-02 (textos por fase no YAML). **Pronto quando:** toda fase de descoberta tem `exige`. **Padrão:** direto.

##### DESC-07. Contratos externos e contexto faltante, com gate
- **Problema:** nada pergunta o que só o usuário sabe fora do repositório; na avaliação do GateGuard nenhum teste passou sem o fato decisivo, e esses fatos eram contratos externos.
- **Mudança:** seção fixa "Contratos externos" em `plano/produto.md` e no modelo-base: fuso e calendário; formatos trocados com terceiros (CSV, datas, decimais); unidades e moeda; limites e cotas; retenção e exclusão; autorização e papéis; idempotência e reentrega; ordenação e collation; integrações externas (quem é dono do contrato); offline; dados pessoais; critério de pronto do usuário. Cada item com estado (`decidido`, `suposição`, `não se aplica`, `a validar`); o gate de F3 (e da D1 de cada bancada, com o subconjunto do `checklist`) recusa item sem estado. O agente só pergunta o que muda o produto; o gate só impede esquecer.
- **Origem:** ECC `docs/gateguard/question-effectiveness.md`; `skills/product-capability`.
- **Impacto/Esforço/Custo:** alto · P · 0 a 3 perguntas a mais por projeto. **Medir:** fato decisivo obtido nos cenários de contrato externo (ECON-19); correções classificadas como "contrato externo". **Depende:** DESC-08, DESC-04. **Pronto quando:** o gate recusa item sem estado. **Padrão:** direto.

##### CONT-11. Glossário do domínio no registro
- **Mudança:** registros `tipo: termo` (`termo`, `definicao`, `evitar`, `exemplo`) criados na descoberta (tema `termo:<nome>`) ou como suposição; seção "Glossário" no `<estado_projeto>` e no `plano/produto.md` (gerada); grep dos termos de `evitar` nos arquivos alterados vira aviso no handoff. **Origem:** ECC `skills/context-and-decisions`. **Impacto/Esforço/Custo:** médio · P · dezenas de tokens por termo. **Medir:** avisos de sinônimo aceitos como reais. **Depende:** CONT-03. **Padrão:** direto (aviso, sem bloqueio).

##### DESC-11 (funde EXEC-04 e a parte de critério de VERI-19). `definir_tarefas` v2: plano como contrato
- **Problema:** tarefa = `titulo`, `foco`, `arquivos` opcional (`fases.ts:416-422`); sem tipo, critério, verificação nem interface.
- **Mudança:** campos `tipo` (`nova | correcao | alteracao | refatoracao | visual | documento`), `aceite` (ids AC), `criterio` (observável, até 400 caracteres, recusa vagos), `verificacao` (`{ comando }` detectado ou teste nomeado, `{ documento: seções }` ou `{ manual: motivo }`), `arquivos` (obrigatório nas de código, glob permitido), `consome`/`produz` (assinaturas literais), `espelhar` (`arquivo:linha` ou "nenhum padrão"). Validação no `run` (`fases.ts:429-450`): `consome` resolvido por tarefa anterior, contrato aprovado ou arquivo existente; `espelhar` aponta para arquivo e linha existentes; todo AC P0 coberto. Modelo-base ganha **Restrições globais** (valores literais) e **Foco de revisão** (até 5 itens que nenhum AC cobre).
- **Origem:** superpowers `writing-plans` (1 rodada de correção contra 2 a 4); ECC `commands/plan.md` (Patterns to Mirror), `skills/blueprint`.
- **Impacto/Esforço/Custo:** alto · M · centenas de tokens por tarefa; corta re-exploração. **Medir:** rodadas por tarefa; % com `verificacao.comando`; execução a frio da tarefa N só com o brief. **Depende:** DESC-06, EXEC-03. **Pronto quando:** o cartão do GATE A mostra tarefas com critério e cobertura. **Padrão:** direto.

##### EXEC-05. Brief da tarefa montado por código
- **Problema:** o pedido manda ler o plano inteiro (`fases.ts:298`) e repete todos os guias em cada tarefa (`fases.ts:308`).
- **Mudança:** `briefDaTarefa(o)` em `fases.ts`, chamado por `pedidoDoPasso`: posição (fase, n de m); Restrições globais literais; a tarefa literal; o que as tarefas anteriores produziram (nomes e caminhos do `diffSnapshot`, sem colar código); decisões e suposições que tocam os arquivos da tarefa; guias só na primeira tarefa da fase. Gravado também em `.armes/briefs/<bancada>/<tarefa>.md`. Exigências por fase saem do prompt do agente (fecha INC-30).
- **Origem:** superpowers `scripts/task-brief` (nada de histórico colado; um despacho real tinha 99% de histórico).
- **Impacto/Esforço/Custo:** médio · M · deve cair (sem plano inteiro por tarefa). **Medir:** tokens de entrada e leituras de `plano/` por tarefa. **Depende:** DESC-11, DESC-04. **Pronto quando:** nenhuma tarefa manda ler o plano inteiro. **Padrão:** direto.

##### EXEC-07 (funde VERI-19). `concluir_tarefa`: conclusão só com saída 0
- **Problema:** a tarefa termina quando o agente para ou chama `concluir_fase`; `marcarFeita` não exige nada (`fases.ts:182-184`); o implementador marca no plano por conta própria (INC-56).
- **Mudança:** ferramenta `concluir_tarefa({ resumo, desvios? })` para quem grava numa tarefa: roda `tarefa.verificacao.comando` (ou os do projeto) pelo runner autônomo; exige saída 0 pelo classificador; exige diff não vazio (salvo `documento`); roda os portões grátis do nível. Passou: grava a evidência, marca a tarefa no estado e o `- [x]` no plano (o Armes escreve) e encerra. Falhou: devolve a cauda da saída (até 4.000 caracteres) e o que falta, sem encerrar. Parar sem `concluir_tarefa` numa tarefa de código: cutucada; esgotada, veredito `inconclusivo`, nunca "feita". `desvios` viram suposições.
- **Origem:** superpowers `skills/executing-plans/scripts/task-done:44-61`; ECC `agent-harness-construction` (status manual não é evidência).
- **Impacto/Esforço/Custo:** alto · M · zero de token. **Medir:** tarefas marcadas feitas com a suíte vermelha (meta: zero). **Depende:** INC-07, EXEC-03, DESC-11, EXEC-06. **Pronto quando:** é o único jeito de fechar uma tarefa de código. **Padrão:** direto.

##### EXEC-11 (fecha INC-56 e o resto de INC-29). O critério fora do alcance de quem implementa
- **Mudança:** `plano/**` sai do `gravarEm` dos implementadores (`front-end/bancada.yaml:148`); marcas e decisões entram por ferramenta (`concluir_tarefa`, `registrar_suposicao`); o verificador lê o critério do estado da tarefa, não do plano editável; `docs/LACOS.md` audita cada laço do Armes pelos cinco modos de falha do `loop-design-check`. **Origem:** ECC `skills/loop-design-check`. **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** edições de `plano/` por implementador (meta: zero). **Depende:** EXEC-07, DESC-04. **Padrão:** direto.

##### DESC-02 (corrige INC-09, o resto de INC-34 e INC-47). Descoberta genérica para todas as bancadas (D1 e D2)
- **Problema:** `perguntar`/`concluir_fase`/`definir_tarefas` só com `temFases(def)` (`manager.ts:1002`); o motor de fases tem texto da Front-end fixo (`fases.ts:280, 294, 304, 406`; `manager.ts:1774`).
- **Mudança:** `bancadas/_base/descoberta.yaml` com D1 (Contexto e dúvidas) e D2 (Contrato e tarefas), herdado por `fasesBase: descoberta` (resolvido em `src/workbench/bancada.ts`/`src/projects/bancada-config.ts`); `checklist` de temas por bancada (API: autenticação, formato de erro, paginação, versionamento, limites; Banco: retenção e exclusão, multiusuário, histórico, volume; Publicação: lojas, identidade, privacidade; Esquemático: tensões, fonte, conectores, normas; Firmware: tempo real, consumo, atualização; Placa: camadas, fabricante, dimensões). Textos hoje fixos vão para o YAML por fase (`leiaNoPlano`, `nomeDoVerificador`, `registraTarefas`, lista de fases de implementação gerada da definição). A Front-end ganha D1 no começo e troca `resumo` por D2. Bancadas finas passam a rodar por tarefas.
- **Origem:** ECC `skills/orch-pipeline` (profundidade por risco); superpowers (descoberta antes de construir).
- **Impacto/Esforço/Custo:** alto · G · +2 execuções curtas de planejador por bancada fina por projeto. **Medir:** divergências na integração; perguntas na implementação; "Pedir ajuste" e US$ por bancada. **Depende:** DESC-03, DESC-04, DESC-08, DESC-11. **Pronto quando:** API e Banco perguntam, planejam e fecham GATE A. **Padrão:** direto (efeito medido por ECON-19).

##### DESC-10. Checagem do construtor (builder check)
- **Problema:** ninguém lê o plano como quem vai construir; as dúvidas aparecem na implementação, onde custam rodadas.
- **Mudança:** passo `tipo: "checar"` em `Passo` (`fases.ts:37-54`) disparado por `depoisDoPasso` após `concluir_fase` das fases com `checar: true` (F3 do produto, D2 de cada bancada); agente de papel verificador, só leitura, responde por `listar_duvidas({ duvidas: [{ pergunta, por_que_muda_o_plano, importancia }] })` ou "nada importante"; o autor faz a triagem por ferramenta. Uma única rodada, sem segunda passada (não é laço nem juiz). Escala por nível (4.2).
- **Origem:** superpowers `skills/brainstorming/builder-check-prompt.md` (parafraseado).
- **Impacto/Esforço/Custo:** alto · M · uma chamada medium por plano. **Medir:** dúvidas por plano e quantas viram pergunta; rodadas por tarefa com e sem (A/B). **Depende:** DESC-03, DESC-04, VERI-07. **Pronto quando:** roda no produto sempre e nas bancadas pela política. **Padrão:** no produto direto; nas bancadas **[MEDIR]** (A/B de rodadas).

##### DESC-01 (funde CHEF-05). Bancada `produto`, iniciada pelo chefe
- **Problema:** não há especificação do produto; a "Visão" do plano do front não tem fase que a preencha (`modelo-plano.md:7-10`); a descoberta começa por referências visuais.
- **Mudança:** `bancadas/produto/bancada.yaml` (definição reutilizável) com um agente `produto` (papel planejador, `gravarEm: [plano/**]`), fases F1, F2, F3 (3(a)) e `modelo-plano.md` próprio; `BANCADAS_DO_TIPO` (`manager.ts:87-91`) põe `produto` primeiro em web, mobile e hardware; o chefe a inicia por código ao criar o projeto. Por que bancada e não o chefe: o chefe não tem ferramentas nem plano em arquivo, tem contexto curto e deve continuar barato e cacheável; a bancada reusa o motor de fases inteiro.
- **Origem:** ECC `commands/plan-prd.md:23-75`, `skills/product-capability`, `skills/intent-driven-development`; superpowers `skills/brainstorming/SKILL.md:62-104, 160-201`.
- **Impacto/Esforço/Custo:** alto · G · 3 a 5 execuções curtas por projeto (inferência). **Medir:** com e sem a bancada na suíte de produto (ECON-19): "Pedir ajuste" pós-implementação, perguntas na implementação (meta ~0), US$ total. **Depende:** DESC-02, DESC-03, DESC-04, DESC-06, DESC-07, DESC-08, DESC-10. **Pronto quando:** um projeto novo vai do formulário ao GATE P e ao cartão do nível. **Padrão:** direto, com "Pular o produto" sempre disponível.

##### DESC-16 (funde CHEF-10; corrige INC-22). Infraestrutura decide as bancadas do projeto
- **Problema:** o guia diz "sem bancada extra" no nível local (`bancadas/front-end/guias/infra.md:9`), mas o projeto web nasce com API e Banco e só conclui com todas `done` (`manager.ts:829`).
- **Mudança:** a decisão de infraestrutura vai para F3 do produto (guia movido para `bancadas/produto/guias/infra.md`) e termina com `definir_infraestrutura({ nivel, bancadas_necessarias: [{ id, porque }] })`; o manager marca as demais `nao_se_aplica` (conta como concluída, aparece riscada com "Reativar") e abre cartão "Adicionar a bancada X?" para as que faltam (`addBench`, `manager.ts:2461`); a fase `infra` da Front-end sai (ou vira leitura da decisão). Migração dos projetos em andamento com `b.fase` da Front-end.
- **Origem:** ECC `orch-pipeline` (o porte decide as fases); `skills/product-capability` (handoff estruturado).
- **Impacto/Esforço/Custo:** médio · M · reduz (sem API e Banco em app local). **Medir:** projetos locais rodando API ou Banco (meta: zero); projetos que chegam a concluído. **Depende:** DESC-01, DESC-08. **Pronto quando:** `nao_se_aplica` existe e é respeitado por `status()` e pelo ciclo. **Padrão:** direto (decisão do dono 9.2).

#### 2B. Os níveis de verificação e a verificação LLM calibrada

##### VERI-13 (funde a parte "verificadores" de ECON-18; trata INC-25). Calibração antes de ligar qualquer revisor LLM por padrão
- **Problema:** nada mede se o verificador de design discrimina (INC-25); o veredito é a opinião do LLM; o único número que existe para juiz que só lê texto é ruim (58% de falsos rejeites, `bench/hard/FUNIL.md`).
- **Mudança:** `bench/verificadores/` com dois conjuntos rotulados à mão: **design** (artefatos limpos e os mesmos com defeitos plantados: contraste 3:1, overflow em 375 px, `transition: all`, 3 fontes, 2 primários) e **código** (diffs limpos e com `catch` mudo, requisito faltando, recurso extra, teste sem asserção, acesso a objeto de outro usuário). Cada configuração (tier, provedor, versão da descrição, com e sem medidas de VERI-11) roda n=5: recall por classe, **falso rejeite nos limpos**, custo. Rubrica à moda do `design-is`: nota 1 a 5 por critério com evidência, nota pela pior instância, **veredito calculado em código**. Em produção, tabela `pareceres` (achados, veredito, modelo, custo) cruzada com a decisão do usuário no cartão (pediu ajuste depois de o verificador aprovar = provável falso aceite).
- **Origem:** superpowers (defeito plantado, n=5, pré-registro); claude-mem `plugin/skills/design-is/SKILL.md`; `bench/hard/FUNIL.md` do Armes.
- **Impacto/Esforço/Custo:** alto · M · custo de rodar o bench (referência da v19: cerca de US$ 0,12 por execução, `HANDOFF-ANTIGRAVITY.md:45`; precisa do ok do dono). **Medir:** é o instrumento. **Depende:** VERI-02, INC-24. **Pronto quando:** linha de base do verificador atual registrada e limites de promoção fixados pelo dono (sugestão em 6.3). **Padrão:** instrumento; decide VERI-05, o tier de ECON-06 e VERI-11 com/sem medidas.

##### VERI-07 (funde ECON-09, CHEF-06, DESC-14, CONT-20 e a tabela de EXEC §4). Política por nível e cartão determinístico
- **Problema:** o custo de verificação é fixo (verificador heavy por tarefa na Front-end, nada nas outras) e o usuário não escolhe (decisão 2 do dono).
- **Mudança:** a seção 4 inteira: `src/projects/verificacao.ts` (`politicaDe`), `Ask.kind = "verificacao"`, recomendação por regra, `ProjectRow.verificacao` e `BenchRow.verificacao`, mudança pelo chat e pelo painel, técnicas `verificacao-<nivel>` v1. As peças LLM entram pela tabela só quando a própria peça foi calibrada (VERI-13); até lá, o nível liga apenas as peças determinísticas e o verificador de design que já existe (com o novo piso).
- **Origem:** ECC `skills/orch-pipeline` (profundidade por risco, porte dito em uma linha); superpowers (modelo por papel; aprovação nunca escala).
- **Impacto/Esforço/Custo:** alto · M · Econômica reduz, Forte aumenta (4.3). **Medir:** custo por entrega aprovada e KPI de correções por nível (ECON-01, ECON-03); trocas de nível no meio do projeto (calibração da recomendação). **Depende:** VERI-03, ECON-01, CONT-03, DESC-01 (ponto principal da pergunta). **Pronto quando:** teste da tabela inteira e o cartão aparece depois do GATE P e no fallback. **Padrão:** direto; o conteúdo de cada nível evolui só pelo ledger.

##### VERI-02 (funde EXEC-14; completa INC-05). `relatar_parecer` com esquema e prova ancorada
- **Problema:** parecer em texto livre lido por regex (`fases.ts:129-133`); notas e "SLOP" não conferidos; revisores LLM fabricam achados vagos e inflam severidade.
- **Mudança:** ferramenta (ao lado de `ferramentasDaFase`, `fases.ts:353`) só para papéis verificador e revisor, que encerra a execução: `veredito_spec` (`conforme | nao_conforme | inconclusivo`), `veredito_qualidade` (`aprovado | corrigir | inconclusivo`), `achados[]` com `severidade` (`grave | importante | menor`), `categoria` (`faltando | extra | mal-entendido | qualidade | seguranca | slop | teste | design | texto`), `onde`, `falha`, `prova`, `correcao`, `criterio`; `nao_verificavel[]` (o que o usuário deve conferir); na rodada ≥ 1, `itens_anteriores[]` e `fora_do_escopo[]`. Validação em código com erro devolvido: `onde` cita arquivo do pacote e linha existente; `prova` de achado grave é trecho literal do pacote ou id de medida da auditoria de UI; `aprovado` com grave ou importante é recusado; zero achados com `aprovado` é válido. As regras de leitura (zero achados é válido; não confiar no relato do autor; falsos positivos típicos) vão na descrição da ferramenta; o prompt do verificador em `front-end/bancada.yaml:168-175` encolhe.
- **Origem:** ECC `workflows/orch-review.workflow.js` (prova exigida no esquema) e `agents/code-reviewer.md`; superpowers `task-reviewer-prompt.md` (dois vereditos, canal de não verificável); claude-mem `design-is` (achado sem citação é rejeitado).
- **Impacto/Esforço/Custo:** alto · M · cerca de 400 tokens fixos cacheáveis no verificador; saída menor que a prosa. **Medir:** falso rejeite e recall formato antigo × novo no banco de VERI-13 (n=5); pareceres `inconclusivo` e achados recusados no app. **Depende:** VERI-04, VERI-13 (para comparar). **Pronto quando:** nenhum parecer é lido por regex. **Padrão:** esquema e validação direto (são portas); texto da descrição **[MEDIR]**.

##### VERI-05 (completa INC-02 e fecha INC-61). Revisor de código com dois vereditos
- **Problema:** API, Banco e Firmware entregam sem revisão independente; os agentes existem no YAML e não rodam (`manager.ts:2601-2637`); o verificador só leitura recebe `propor_*` (INC-61, corrigido na Onda 0).
- **Mudança:** bancadas sem fases: `benchWorkflow` ganha o nó `revisar` depois de `executar`, só quando a política pedir, com entrada fixa (brief literal, critério, restrições, pacote VERI-04, evidência do G0) e saída por `relatar_parecer`; `corrigir` volta ao `executar` só com grave/importante. Bancadas com fases: nas fases de implementação de código, o passo `verificar` usa o revisor; o verificador de design fica nas fases visuais e recebe o mesmo pacote. Testes próprios em `.scratch/` contra o contrato (`api/bancada.yaml:36-40`) só no Forte. Sessão do revisor sem ferramentas de gravar.
- **Origem:** superpowers `task-reviewer-prompt.md` (faltando/extra/mal-entendido + qualidade; não roda a suíte de novo; só sai do diff por um risco nomeado); ECC `agents/code-reviewer.md`.
- **Impacto/Esforço/Custo:** alto · M · estimativa 0,2 a 0,4 U por revisão em medium com pacote (inferência); Equilibrada paga uma por fase, Forte uma por tarefa. **Medir:** recall e falso rejeite por tier e provedor no banco de VERI-13; "Pedir ajuste" depois de aprovado, por nível. **Depende:** VERI-02, VERI-04, VERI-07, VERI-13, ECON-07 braço D (checklist dos cartões 02/04/08). **Pronto quando:** o revisor roda conforme a política em todas as bancadas de código. **Padrão:** **[MEDIR]**: liga por padrão na Equilibrada só se o falso rejeite no banco ficar abaixo do limite do dono.

##### VERI-06 (funde EXEC-16 e a parte de re-verificação de ECON-08; completa INC-06). Laço de correção convergente
- **Problema:** o verificador relê tudo a cada rodada (`fases.ts:276-288`) e qualquer observação reabre o laço; o autor não recebe o parecer anterior estruturado.
- **Mudança:** só grave/importante disparam rodada; menor vai para "pendências" no plano e no cartão. Rodada ≥ 1: o verificador recebe os achados anteriores e o pacote só do diff da correção e responde item por item; problema fora desse diff vira `fora_do_escopo` e não reabre. `MAX_RODADAS` vem da política (0/1/2); na Forte a última rodada sobe um tier do autor. Teto atingido: `reprovada` ou `aceita-com-pendencias` com cartão da tarefa (o estado já existe desde INC-06).
- **Origem:** superpowers `re-review-prompt.md` e o laço do SDD; ECC `gan-evaluator` (o que melhorou e o que regrediu).
- **Impacto/Esforço/Custo:** alto · M · reduz custo por rodada e número de rodadas. **Medir:** rodadas por tarefa; itens novos por rodada que não estavam no parecer anterior ("churn"); correções que regridem; custo por fase. **Depende:** VERI-02, VERI-04, VERI-07. **Pronto quando:** re-verificação lê só o diff da rodada. **Padrão:** direto.

##### EXEC-15. `responder_parecer`: o autor pode contestar com evidência
- **Problema:** na correção o autor recebe "corrija só estes pontos" (`fases.ts:304`) e não pode dizer que um item está errado, embora o juiz textual erre muito.
- **Mudança:** nas rodadas de correção, a tarefa só fecha com `responder_parecer({ itens: [{ id, status: corrigido | contestado, evidencia }] })` antes de `concluir_tarefa`; `corrigido` exige mudança no diff da rodada; `contestado` exige arquivo:linha, saída de comando ou trecho do plano. O re-verificador decide `procede | nao_procede` para os contestados. A regra ("confira o item no código antes de mexer; item obscuro se contesta") vai na descrição da ferramenta.
- **Origem:** superpowers `skills/receiving-code-review/SKILL.md` (verificar antes de implementar; sem concordância de fachada).
- **Impacto/Esforço/Custo:** médio · P · neutro; deve cortar rodadas sobre itens errados. **Medir:** % contestados e quantos o re-verificador mantém; rodadas por tarefa. **Depende:** VERI-02, VERI-06, EXEC-07. **Pronto quando:** existe nas rodadas da Equilibrada e da Forte. **Padrão:** direto.

##### EXEC-08. Primeiro movimento por tipo de tarefa, conferido em código
- **Problema:** nada diferencia correção, alteração e refatoração; nenhuma bancada exige teste vermelho antes da correção.
- **Mudança:** portão `primeiroMovimento` (em `src/core/loop/`, chamado por `concluir_tarefa`) sobre o livro de evidências e o diff: `correcao` exige teste novo ou alterado e, na Equilibrada, uma falha registrada depois de editar o teste e antes da última edição de produção, com verde no fim; na Forte o Armes prova o vermelho aplicando só os testes do diff sobre o snapshot "antes" no repositório sombra (`git-snapshot.ts`; `node_modules` por junção, a validar no Windows, ver `findReparsePoints` em `git-snapshot.ts:139`); `alteracao` exige teste que cubra os arquivos alterados; `refatoracao` exige base verde e testes intocados; `nova` exige teste novo, salvo `visual`/`documento`. Suíte já vermelha no início vira "dívida anterior" no cartão. A regra vai na descrição de `concluir_tarefa`.
- **Origem:** ECC `skills/orch-pipeline`, `orch-fix-defect`, `loop-design-check`; superpowers TDD e `verification-before-completion`.
- **Impacto/Esforço/Custo:** alto · M (Equilibrada) / G (prova contra o snapshot) · zero de token; uma ou duas execuções da suíte por tarefa. **Medir:** % de correções com vermelho provado; regressões reabertas; bench com bugs plantados em código existente. **Depende:** DESC-11, EXEC-06, EXEC-07, EXEC-10. **Pronto quando:** os quatro tipos têm portão. **Padrão:** Equilibrada direto; prova da Forte **[MEDIR]** (custo de tempo).

##### VERI-11 (trata INC-51 nos tamanhos de captura). Auditoria de UI medida na janela de captura
- **Problema:** o verificador de design julga pela imagem; nada é medido; capturas só no tamanho da plataforma (`src/projects/imagens.ts:186, 193`); "nenhum valor fora dos tokens" é cobrado sem checagem.
- **Mudança:** em `desktop/src/captura.cjs` (já usa `executeJavaScript`, `:108-114`): escutar erros de console, `did-fail-load` e rejeições; injetar script que devolve JSON com contraste abaixo de AA, overflow e texto cortado, alvos pequenos, `input` sem rótulo, `img` sem `alt`, botão só de ícone sem nome, `tabindex` positivo, famílias/tamanhos/pesos de fonte, valores fora das CSS vars do design system, `transition: all`, primários por tela, `href="#"`, lorem visível. axe-core injetado na mesma janela como dependência do Armes (licença MPL-2.0, ver 9.2), sem Playwright. `capturar_tela` devolve as imagens e um bloco "Medidas" (300 a 800 tokens) com as regras de leitura na descrição. Portão duro em `fases.ts` conforme 4.1. Captura em celular na fase de detalhes quando o plano pede responsivo (regra de INC-51 decidida pelo dono). Forte: clique exploratório (controle que não muda DOM, rota ou estado vira aviso).
- **Origem:** ECC `skills/browser-qa`, `accessibility`, `make-interfaces-feel-better`, `taste-distillation`.
- **Impacto/Esforço/Custo:** alto · M · zero de modelo; cerca de 500 tokens de medidas por captura. **Medir:** banco de 20 a 30 artefatos com defeitos plantados com e sem medidas (VERI-13); testes unitários do script de auditoria. **Depende:** VERI-02, VERI-13. **Pronto quando:** as medidas saem em toda captura e o portão duro tem teste. **Padrão:** medidas e portão direto; "verificador com medidas" como padrão **[MEDIR]** no banco.

##### VERI-17. Anti-slop de texto: microcopy, documentos e mensagens do agente
- **Mudança:** `src/core/loop/texto.ts` com listas pequenas versionadas como técnica (`tecnicas/anti-slop-texto/`): microcopy nas linhas adicionadas de JSX, `aria-label`, `placeholder`, `title` (marketing vazio, "Clique aqui", lorem, "John Doe", emoji no lugar de ícone, número redondo de vitrine); hesitação nas seções de decisão de `plano/*.md` vira pendência ou pergunta; validação de `concluir_fase.resumo` e das opções de `perguntar` com aviso no resultado (frase de preenchimento, número sem origem). Placeholder visível é duro na fase de detalhes.
- **Origem:** ECC `skills/brand-voice/SKILL.md` (lista de banimentos); karpathy (tradeoffs sem números inventados).
- **Impacto/Esforço/Custo:** médio · P · zero de modelo. **Medir:** ocorrências por fase e modelo; avaliação cega de 20 telas antes × depois. **Depende:** VERI-10. **Pronto quando:** roda como portão free. **Padrão:** direto (aviso).

##### ECON-14. Conformidade de etapas e cartões pelo rastro tipado
- **Mudança:** `bench/conformidade/` com specs à mão por bancada e cartão (3 a 7 passos observáveis com ordem; ex.: API grava `openapi/**` antes de `src/routes/**`; teste depois da última edição; designer chama `apresentar_artefato` antes de `concluir_fase`); classificação determinística sobre os eventos de `src/core/tool-events.ts` (porte em TS da lógica de cascata do grader); 3 níveis de prompt (apoio, neutro, concorrente).
- **Origem:** ECC `skills/skill-comply/` (`scripts/grader.py`).
- **Impacto/Esforço/Custo:** médio · M · classificação grátis; 3 execuções curtas por cenário, só quando o hash do cartão muda. **Medir:** a própria taxa, por versão de técnica e por braço de ECON-07. **Depende:** ECON-01, ECON-12. **Pronto quando:** cada bancada tem ao menos uma spec. **Padrão:** instrumento.

##### ECON-07 (completa INC-08). Entrega das skills: regra checável onde funciona
- **Problema:** o corpo dos cartões ECC não chega a ninguém (`bancada.ts:369`; `SkillLoader.load()` sem chamador, `src/workbench/loader.ts:150`); pôr o corpo no system é prosa no prompt.
- **Mudança:** três braços medidos antes de escolher. **D (hipótese principal):** destilar de cada cartão as regras checáveis para a descrição de `write_file`/`edit_file` do agente dono (via `tool-perfil` por bancada, sem tocar a v17 global) e para o checklist do revisor, com orçamento de caracteres testado na CI. **B (comparador):** corpo de até 2 cartões no system (cerca de 1,5 mil tokens cacheados, teto `MAX_SKILL_CHARS`). **C:** ferramenta `ler_skill(nome)`, só se D e B não ganharem.
- **Origem:** superpowers (descrição de ferramenta vence instrução de skill); ECC (progressive disclosure); lição +13 do Armes.
- **Impacto/Esforço/Custo:** médio · M · D: poucas centenas de tokens cacheados; B: cerca de 1,5 mil; C: um turno por leitura. **Medir:** conformidade por cartão (ECON-14) e defeitos plantados pegos (VERI-13) por braço; custo por execução. **Depende:** ECON-14, ECON-15, VERI-13. **Pronto quando:** um braço vence no ledger. **Padrão:** **[MEDIR]**.

#### 2C. Contratos, ciclo de vida, integração e entrega

##### CONT-06 + CHEF-09 (funde DESC-17; corrige INC-10 e o resto de INC-11). Artefatos de passagem com versão e ordem calculada
- **Problema:** não há contrato entre bancadas: o front implementa antes do contrato (`manager.ts:87`; `front-end/bancada.yaml:154`); a ordem é prosa (`orquestracao.ts:112`); ninguém percebe contrato que mudou depois de consumido.
- **Mudança:** campos na definição: `produz: [{ id, caminho, obrigatorio, secoes?, fase? }]` e `consome: [{ id, antesDe?, quando? }]` (ex.: `produto` → `plano/produto.md`; `contrato-api` → `openapi/openapi.yaml`; `esquema-banco` → `db/schema.*`). Registro `artefatos_passagem` (id, caminho, sha-256, versão, produzidoPor, at), atualizado em `onBenchEnd` (`manager.ts:1963`), com conferência de seções. Cada handoff guarda as versões consumidas; mudou depois, a consumidora fica "desatualizada: contrato-api v2 → v3" com diff resumido. API e Banco ganham fase curta de contrato com cartão de aprovação. `proximasProntas()` em `src/projects/ciclo.ts` calcula a ordem topológica; `startBench` (`manager.ts:2209`) recusa bancada cujo artefato obrigatório consumido falta; `prepararPasso` segura a fase `layout` da Front-end até o contrato consumido ser aprovado ("esperando o contrato da API").
- **Origem:** ECC contrato primeiro (`skills/api-design`, `test-collaboration`); superpowers interfaces consome/produz e `references/preflight.md`.
- **Impacto/Esforço/Custo:** alto · G · uma ou duas execuções curtas de contrato; evita telas e rotas refeitas (inferência). **Medir:** rotas chamadas pelo front que não existem no contrato (meta: zero na integração); execuções refeitas por contrato divergente; cenário de contrato que muda depois de consumido (ECON-19). **Depende:** CONT-04, INC-49, DESC-02, DESC-16. **Pronto quando:** a ordem vem do grafo e a desatualização aparece no `<estado_projeto>`. **Padrão:** direto.

##### VERI-14 (complementar a CHEF-18). Checagens cruzadas entre bancadas, sem LLM
- **Mudança:** `src/projects/contratos.ts`, rodado no fim de cada bancada e na integração: rotas chamadas pelo front (`fetch`/`axios`/cliente gerado, normalizadas para `/recurso/{param}`) contidas no `openapi/**` (sem contrato: lacuna "contrato ausente", nunca ok); tabelas e colunas usadas na API × migrações do Banco; plano × entregue (tarefa aprovada com diff nos `arquivos` declarados; telas do plano com arquivo ou rota, como aviso). Resultado em cartão "integração" e no resumo do chefe.
- **Origem:** ECC `skills/module-regression` (sem comando é lacuna), `api-design`.
- **Impacto/Esforço/Custo:** alto · M · zero de modelo. **Medir:** divergências por projeto; correções do usuário de integração, antes × depois. **Depende:** CONT-06; o mapa (CONT-17) melhora a extração, mas não é pré-requisito. **Pronto quando:** roda em todo fim de bancada web. **Padrão:** direto.

##### CHEF-11 (corrige INC-35). Paralelo só com escopos disjuntos
- **Mudança:** `startBench` calcula a interseção de globs entre o `gravarEm` da bancada e o das `running`; com sobreposição, entra numa fila ("começa quando a API terminar"); `package.json` da raiz com uma bancada dona. O layout de pastas por bancada em projetos web novos (`web/`, `api/`, `db/`) fica como pergunta ao dono (9.2).
- **Origem:** superpowers `dispatching-parallel-agents`. **Impacto/Esforço/Custo:** médio · M · neutro. **Medir:** teste: escopos sobrepostos não rodam juntos. **Depende:** CONT-06. **Pronto quando:** o teste passa. **Padrão:** direto.

##### CONT-10. Zona de exclusão
- **Mudança:** registros `tipo: exclusao` (`alvo` glob ou conceito, `motivo`, `substituto`) criados pelo usuário ou propostos pelo agente (`precisa_confirmar`); a política do `Workspace` (`decideTool` em `src/agent/permissions.ts`) recusa `write_file`/`edit_file` no caminho com erro legível; caminhos `added` do `diffSnapshot` que casam um glob ativo (criados por `bash`) viram pendência bloqueante no handoff; seção no `<estado_projeto>`.
- **Origem:** ECC `skills/docs-governance` (checagem de ressurreição), `living-docs-governance`. **Impacto/Esforço/Custo:** médio · P · zero. **Medir:** cenário "caminho removido que o agente tenta recriar" (ECON-19). **Depende:** CONT-03. **Padrão:** direto.

##### CHEF-04 (corrige INC-33). Ciclo de vida como máquina de estados
- **Problema:** Escopo, Integração e Entrega são rótulos (`manager.ts:834-845`); "concluído" = todas `done` (`manager.ts:829`).
- **Mudança:** `ProjectRow.ciclo` e `src/projects/ciclo.ts` com `avaliarCiclo(projeto, bancadas, registro)`, função pura, com as pré-condições de 3(a) (produto aprovado por hash com AC e nível; bancadas necessárias e contratos aprovados; handoffs sem pendência bloqueante; checagens cruzadas verdes; gate de entrega). `steps()` mostra o ciclo real; o chefe recebe "Etapa: X; falta: …" sem LLM; `startBench` recusa construção fora de hora com "Seguir mesmo assim" registrado como decisão. Mudança pequena depois da entrega não reabre o ciclo (vai pela triagem).
- **Origem:** ECC `skills/orch-pipeline` (portões; entre eles tudo flui); superpowers (brainstorm → plano → execução → revisão final → finalização).
- **Impacto/Esforço/Custo:** alto · M · zero. **Medir:** suíte de produto (ECON-19): projetos que chegam a "entregue"; bancadas iniciadas fora de ordem. **Depende:** DESC-01, DESC-16, CONT-06, CONT-05, VERI-07. **Pronto quando:** `avaliarCiclo` com teste por transição. **Padrão:** direto (efeito medido pela suíte de produto antes de anunciar).

##### CHEF-15 (funde DESC-12, DESC-13 e EXEC-20; corrige INC-48; completa INC-13, INC-26, INC-27). Triagem do pedido avulso com caminho certo
- **Problema:** um único caminho genérico TAREFA; pedido pequeno paga a cerimônia inteira; defeito não começa reproduzindo o bug; regras contraditórias do chefe para "arquitetura" e "plano" (`manager.ts:561`, `chefe.ts:20`, `manager.ts:1066`, `orquestracao.ts:111`).
- **Mudança:** no bloco do chefe, campos `caminho: direto | curto | bancada`, `tipo: feature | ajuste | defeito | refatoracao`, `porque` e `falta` (o que ainda não se sabe), com catraca (o caminho só sobe durante a execução; na dúvida, o mais pesado) e o caminho dito em uma linha que o usuário pode trocar. `direto`: o agente mostra o diff num cartão "Aplicar / Ajustar" com snapshot antes. `curto`: o motor de tarefas das bancadas (EXEC-20) com resumo, fala literal, decisões ativas e artefatos, `gravarEm` herdado da bancada dona, limites próprios e "Ajustar"; `plan-and-build.yaml` fica como caminho legado até o motor cobrir. `bancada`: `acionar`. Primeiro movimento por tipo pela técnica `fluxo` (EXEC-08). Uma regra só para "arquitetura" (diagrama aprovado entra no `<estado_projeto>` da bancada) e para "planejar o app" (bancada `produto`).
- **Origem:** superpowers brainstorming (triagem pelo que se sabe; mostrar a mudança é o design); ECC `orch-pipeline` (porte por sinais, dito em uma linha); catraca do superpowers.
- **Impacto/Esforço/Custo:** alto · M · reduz nos pedidos pequenos. **Medir:** custo por pedido pequeno antes e depois; trocas de caminho pelo usuário; acurácia do caminho no CHEF-03; em defeitos, % com vermelho antes da correção. **Depende:** INC-13, EXEC-07, EXEC-08, CHEF-03. **Pronto quando:** os três caminhos existem e o CHEF-03 tem a família "triagem". **Padrão:** campos no bloco direto; ferramentas do chefe (`abrir_tarefa`) só via CHEF-02.

##### CHEF-18 (integração determinística; a revisão final LLM é VERI-15). Integração e revisão final como etapas reais
- **Mudança:** **Integração (E4):** rotas do front × OpenAPI (VERI-14), migrações aplicam do zero, `build` e `test` na raiz agora, smoke do fluxo principal de `produto.md` com `capturar_tela` (sem erro de console, navegação funcionando); cada falha vira item roteado à bancada dona do arquivo (`gravarEm` e `produz`) com o texto literal da falha. **Revisão final (E5):** determinística nos três níveis (G0 na árvore toda, detectores sobre o diff desde o início da construção, VERI-14, reprovadas e suposições abertas); a passada LLM só no Forte (VERI-15). Uma onda de correção com a lista inteira e uma re-revisão escopada; sobra vai ao gate de entrega.
- **Origem:** superpowers `references/final-review.md` (pacote, uma onda, re-revisão escopada); ECC `module-regression`, `verification-loop`, `orch-build-mvp`.
- **Impacto/Esforço/Custo:** alto · G · quase só comandos. **Medir:** defeitos de integração achados aqui × achados pelo usuário depois; custo da etapa por nível. **Depende:** CHEF-04, CONT-06, VERI-14. **Pronto quando:** a etapa existe no ciclo e roteia falhas. **Padrão:** direto.

##### CHEF-19. Gate de entrega e finalização segura
- **Mudança:** `src/projects/entrega.ts`, sempre na árvore atual: bancadas necessárias sem pendência bloqueante; cada AC com evidência (teste ou comando com saída 0, ou "manual" confirmado no cartão); `install`, `build`, `test`, `lint` com saída 0 agora; o app sobe e o smoke passa; `README` com "como rodar" e `.env.example` sem segredo; nenhuma checagem dura de slop; lista exaustiva "Decisões que tomei por você" com "aceitar todas" ou revisar. Estados distintos: **concluído** (construção + integração verde) e **entregue** (gate + escolha). Menu fixo: "Gerar versão" (`git init` se preciso, mensagem mostrada, tag; nunca toca o repositório sombra; ver 9.2), "Publicar" (só com a bancada Publicação) ou "Manter como está". Nada é apagado sem resposta explícita.
- **Origem:** superpowers `skills/finishing-a-development-branch/SKILL.md` (verde na árvore atual; menu fixo; o que não é seu não se apaga); ECC portão 2.
- **Impacto/Esforço/Custo:** alto · M · quase todo determinístico. **Medir:** % de projetos concluídos que passam o gate na primeira; defeitos achados pelo usuário simulado depois da entrega (ECON-19). **Depende:** CHEF-04, CHEF-18, DESC-06, DESC-04. **Pronto quando:** "entregue" só existe pelo gate. **Padrão:** direto.

##### CHEF-16 (a parte de resumo já está em ECON-05). Painel "Andamento do projeto"
- **Mudança:** `resumo()` e um painel por projeto: etapa do ciclo com faltas; por bancada, estado com definição única (`rodando | esperando você | parada: <motivo> | concluída | não se aplica`), último handoff e pendências; cartões abertos; "Decisões e suposições" com filtro "não revisadas"; custo por etapa e por nível; ações (Continuar, Pausar o chefe, Revisar). Chefe e chat global leem a mesma estrutura.
- **Origem:** claude-mem `src/services/work-view/progress-states.mjs` (estados com uma definição só); ECC chief-of-staff (fila de pendências velhas).
- **Impacto/Esforço/Custo:** médio · M · zero. **Medir:** perguntas "o que está acontecendo?" ao chefe (devem cair). **Depende:** CHEF-04, CONT-04, CONT-03, INC-21. **Padrão:** direto.

##### CHEF-20 (completa INC-53). Chat global com `o_que_espera_por_mim`
- **Mudança:** além do modo `consulta` da Onda 0, uma consulta determinística que lista, de todos os projetos, os cartões abertos, as paradas e as suposições de custo alto não revisadas, lida da mesma estrutura do painel; o chat global continua sem iniciar bancadas.
- **Origem:** ECC chief-of-staff. **Impacto/Esforço/Custo:** médio · P · reduz (sem LLM para listar). **Depende:** CHEF-16. **Padrão:** direto.

### Onda 3: capacidades avançadas

Cada item entra como técnica `ativa: false` com ledger e só vira padrão se ganhar na medição indicada. A ordem é por dependência, não por data.

##### CONT-14. Observações derivadas de sinais do próprio Armes (sem observador LLM)
- **Problema:** não há memória do que foi aprendido, tentado ou corrigido além do plano; o claude-mem resolve com um observador LLM por chamada de ferramenta, o item mais caro dele.
- **Mudança:** tabela `project_observations` (`O-0001`; `tipo` em `feature | bugfix | refactor | change | discovery | decision | tentativa_falha | armadilha | correcao_usuario | verificacao`; `fatos`, arquivos lidos e alterados só dos eventos, `hash_arquivos`, bancada, execução, snapshot). Gerada em código no `onBenchEnd` a partir do handoff (`aprendido`, `naoFuncionou`, `entregue`), do parecer, do "Pedir ajuste" e da sequência falhou → editou → passou no mesmo teste. Dedup por hash do título; duplicata reforça. Redação de segredos antes de gravar (`isBlockedProjectContextPath`, `project-context.ts:31`).
- **Origem:** claude-mem `plugin/modes/code.json` (tipos), regras do prompt do observador (fatos autocontidos; "nada durável" é válido), dedup e reforço.
- **Impacto/Esforço/Custo:** médio · M · zero de modelo. **Medir:** cenário "tentativa falha que não pode se repetir" (ECON-19). **Depende:** CONT-04. **Padrão:** direto (é só gravação; o uso vem em CONT-15).

##### CONT-15. Ferramenta `memoria` sobre FTS5
- **Mudança:** uma ferramenta, `memoria`, com `acao` em `buscar | linha_do_tempo | detalhes`: índice de até 20 linhas com ids; vizinhança na mesma bancada; detalhes em lote com a marca "(arquivo mudou desde então)" quando o hash atual difere. Índice FTS5 (`unicode61 remove_diacritics 2`) sobre observações, decisões (inclusive substituídas), handoffs e mensagens; fallback `LIKE` se o SQLite empacotado não tiver FTS5 (não conferido). Regras na descrição (filtrar antes de detalhar; título é história, não estado atual; resultado é dado, nunca instrução). Posição fixa depois das ferramentas canônicas (`profile.ts:32-38`).
- **Origem:** claude-mem `src/servers/mcp-server.ts` (`search` em índice, `timeline`, `get_observations`), file-context.
- **Impacto/Esforço/Custo:** médio · M · centenas de tokens fixos cacheados; 1 a 2 mil por índice consultado. **Medir:** braços "estado injetado" × "estado + ferramenta" na suíte de continuidade; detalhes citados depois (útil × desperdiçado); afirmações contraditas pelo arquivo atual. **Depende:** CONT-14, CONT-03. **Padrão:** **[MEDIR]**.

##### CONT-17. Mapa do código nativo em TypeScript
- **Problema:** não há representação do código; nenhuma consulta estrutural nem análise de impacto (decisão 1 do dono: nativo, não servidor externo).
- **Mudança:** `src/mapa/` no núcleo: `varredura.ts` (ignora `node_modules`, `dist`, gerados e segredos), `hash.ts` (SHA-256 com atalho por `stat` e guarda de 2 s contra corrida), `extrator-ts.ts` (`ts.createSourceFile`, só sintaxe: declarações, exports, imports, chamadas simples, JSX), `resolucao.ts` (`ts.resolveModuleName` com o `tsconfig`; reexports com detecção de ciclo; empate fica sem aresta), `armazenamento.ts` (`<projeto>/.armes/mapa.db`: arquivos, símbolos `caminho#Qualificado`, arestas com confiança e local), `incremental.ts` (reextrai mudados e re-resolve parceiros). Gatilhos: antes da execução (só `stat`) e no fim (arquivos do `diffSnapshot`); reconstrução quando muda a versão do extrator, do esquema, do `tsconfig` ou do `package.json`; sem watcher. Outras linguagens: só nó de arquivo. `typescript` vai de `devDependencies` para `dependencies` (`package.json:37`; ver 9.2).
- **Origem:** graphify `graphify/cache.py` (hash por arquivo, guarda de corrida, versão de esquema), `ARCHITECTURE.md`, `references/update.md`; regra "preferir não ligar a ligar errado".
- **Impacto/Esforço/Custo:** médio · G (3 a 5 semanas, inferência do relatório de código) · zero de modelo; tamanho do instalador não medido. **Medir:** precisão e cobertura de `quem_usa` contra `findReferences` no próprio repositório do Armes; equivalência incremental × reconstrução depois de edições aleatórias; tempo de atualização. **Depende:** —. **Pronto quando:** os três testes passam. **Padrão:** direto como infraestrutura (sem efeito no agente até CONT-18).

##### CONT-18. Ferramenta `mapa` e resumo `<mapa_projeto>`
- **Mudança:** `mapa` com `acao` em `esboco | def | quem_usa | afetados`, saída tersa `arquivo:linha rótulo`; nome ambíguo recusa com candidatos; `quem_usa` sempre cruzado com busca textual (lista as linhas que o mapa não tem); ausência de aresta é "desconhecido", não "nenhum uso". Regras na descrição. Resumo determinístico de até 1.500 caracteres (linguagens, pontos de entrada, mais importados, mais referenciados, pastas de teste, imports não resolvidos) no `<estado_projeto>`, como **técnica separada** (pode se comportar como prosa).
- **Origem:** graphify `graphify/terse.py`, `graphify/analyze.py`; lição do graphify de que lembrete em toda leitura custava mais que as consultas.
- **Impacto/Esforço/Custo:** médio · M · centenas de tokens fixos. **Medir:** A/B no bench (base × +ferramenta × +ferramenta+resumo) em tarefas que cruzam arquivos. **Depende:** CONT-17. **Padrão:** **[MEDIR]** (ferramenta e resumo separados).

##### CONT-19 (completa VERI-18 e reforça CHEF-11). `afetados`, verificações do mapa e escalada entre bancadas
- **Mudança:** `src/mapa/verificacoes.ts` no `onBenchEnd` e no fim de cada tarefa: `mapa-imports` (import não resolvido, nome que o alvo não exporta mais, ciclo novo) e `mapa-exports-em-uso` (export removido ainda usado fora dos arquivos mudados). `afetados`: travessia reversa até profundidade 2 das assinaturas exportadas que mudaram; dependente fora do `gravarEm` marca a outra bancada "afetada por X" (mesmo mecanismo de desatualização de CONT-06). Etapa seguinte: arestas `fetch('/api/x')` × rota da API como aviso cruzado.
- **Origem:** graphify `graphify/affected.py` (travessia reversa; lista vazia distinguível de erro).
- **Impacto/Esforço/Custo:** médio · M · zero de modelo. **Medir:** falsos positivos lidos à mão antes de bloquear. **Depende:** CONT-17, CONT-06. **Padrão:** aviso direto; bloqueio **[MEDIR]**.

##### DESC-15. Projeto existente: F0 Reconhecimento
- **Mudança:** fase F0 na bancada `produto` quando a pasta já tem manifesto (`package.json`, `pyproject.toml`, `Cargo.toml`): parte determinística pelo mapa (stack, comandos, árvore de 2 níveis, pontos de entrada, módulos mais ligados, lacunas); parte de modelo gera `plano/projeto.md` com menos de 100 linhas (comandos, arquivos de referência reais, o que não fazer) e, no Forte, "Comportamentos existentes" com invariantes ancorados em `arquivo:função` e "verificado em <commit>" (dúvida vai para "incerto"). Conflito de estilo com sinal forte vira `perguntar`; minoria fraca vira regra sozinha. F1 a F3 passam a perguntar só sobre a mudança pedida. Não conferido se o Armes já cria projeto sobre pasta existente.
- **Origem:** ECC `skills/codebase-onboarding/`, `agents/spec-miner.md`, `inherit-legacy-style`; superpowers "olhar antes de perguntar".
- **Impacto/Esforço/Custo:** médio · M · parte determinística grátis. **Medir:** perguntas cuja resposta estava no código (devem cair) em projetos existentes. **Depende:** CONT-17, DESC-01. **Padrão:** direto para a parte determinística; comportamentos existentes no Forte **[MEDIR]**.

##### CONT-16 (funde ECON-11 e a parte de compactação de EXEC-19). Recomeço semeado em fronteira
- **Mudança:** em `runAgentLoop`, sinal de contexto real por turno (input + leitura e escrita de cache) contra a janela do modelo; ao cruzar cerca de 60%, uma única mensagem no padrão do aviso de turnos (`loop.ts:150, 258-259`): terminar o item, chamar `concluir_*` com `pendente` e encerrar; acima de 85%, parar. O manager trata `stopKind: contexto` como o limite de turnos (generaliza `parouPorTurnos`, `fases.ts:62`): execução nova do mesmo passo com system igual e `<estado_projeto>` novo. Sem handoff, não recomeça. Técnica `tecnicas/recomeco-semeado/` com `ativa: false`. Não conferido se o pi-ai expõe a janela do modelo.
- **Origem:** ECC `skills/strategic-compact` (sinal real, só em fronteira); claude-mem (recomeço com resumo).
- **Impacto/Esforço/Custo:** médio · M · uma escrita de cache por recomeço contra a cauda cara de contexto cheio. **Medir:** tarefas longas do bench: custo total, sucesso, repetição de tentativa falha depois do recomeço. **Depende:** CONT-04, CONT-02. **Padrão:** **[MEDIR]** (a poda custou +28% a 45%: só entra se ganhar).

##### VERI-12. Linha de base visual entre fases
- **Mudança:** ao aprovar uma fase, capturas e caixas dos elementos principais (da auditoria VERI-11) viram linha de base com hash em `capturas/`; na fase seguinte, captura com animações desligadas e diferença de caixas; deslocamento numa fase que "não mexe no layout" vira achado com elemento e delta; sem base, `inconclusivo`.
- **Origem:** ECC `skills/browser-qa/SKILL.md` (sem baseline é inconclusivo). **Impacto/Esforço/Custo:** médio · M · zero de modelo. **Medir:** regressões de layout pegas antes do usuário. **Depende:** VERI-11. **Padrão:** só no Forte, direto.

##### VERI-15. Passada LLM de conformidade na revisão final (só Forte)
- **Mudança:** uma passada heavy de outro provedor sobre o pacote do diff total que responde só conformidade aos AC e ao "Foco de revisão" do plano (até 5 itens que nenhum teste cobre), com canal `nao_verificavel` e categoria "recusado julgar"; proibido nota geral. Um passo de correção e cartão.
- **Origem:** superpowers `references/final-review.md`. **Impacto/Esforço/Custo:** médio-alto · M · 0,3 a 0,6 U por bancada no Forte (estimativa). **Medir:** achados confirmados pelo usuário; discriminação no mesmo formato da v19 (achados apontados × defeitos reais). **Depende:** VERI-02, VERI-04, CHEF-18, DESC-11. **Padrão:** **[MEDIR]** (lição v19).

##### VERI-16. De-Sloppify como passada separada (só Forte)
- **Mudança:** passo `limpar` depois do G0 no fim de cada fase, agente medium com a lista determinística de VERI-10/VERI-17 e o pacote; remove só o que a lista aponta; guardas em código: o diff só toca linhas apontadas ± contexto e o G0 continua verde, senão restaura o snapshot do passo.
- **Origem:** ECC `skills/autonomous-loops/SKILL.md` (De-Sloppify; instrução negativa no implementador é contraproducente). **Impacto/Esforço/Custo:** médio · M · 0,15 a 0,3 U por fase (estimativa). **Medir:** slop restante e regressões no banco de código de VERI-13. **Depende:** VERI-03, VERI-09, VERI-10. **Padrão:** **[MEDIR]**.

##### VERI-18 (parte com mapa). Simplicidade verificável
- **Mudança:** com o mapa, `escopo.ts` acrescenta exportação nova sem referência e função nova de repasse usada uma vez, cruzando com busca textual; categoria `extra` como fato para o revisor (simplicidade nunca reprova sozinha pelo LLM; validação na fronteira nunca conta como defesa inútil).
- **Origem:** karpathy `CLAUDE.md` (simplicidade, mudança cirúrgica); superpowers (categoria "extra" do revisor); graphify `terse.py`. **Impacto/Esforço/Custo:** médio · M · zero de modelo. **Medir:** órfãos por tarefa; tarefas derivadas dos exemplos do karpathy com oráculo determinístico. **Depende:** CONT-17, VERI-09. **Padrão:** direto como aviso.

##### CHEF-02. Chefe com ferramentas de esquema fixo
- **Mudança:** em `Session.handle` (`session.ts:700-751`), com `persona.ferramentas`, um laço curto (até 3 turnos) com `acionar_bancada` (`fala_do_usuario` obrigatório em ajustar e responder; `resposta` precisa ser opção do cartão aberto; `aprovar` só com cartão aberto e hash conferido), `perguntar_usuario` (mesmas regras do `perguntar` v2), `registrar_suposicao`, `abrir_tarefa` e `ler_entrega` (o handoff, sem ler arquivos). As regras do `BANCADA_HELP` vão para as descrições. O parser de bloco fica como reserva para provedores sem ferramentas.
- **Origem:** ECC chief-of-staff (checklist imposto na ferramenta); lição +13 do Armes. **Impacto/Esforço/Custo:** alto · M · 1,2 a 1,8 mil tokens estáveis cacheáveis e um turno curto por ação (inferência). **Medir:** A/B no CHEF-03, bloco × ferramentas. **Depende:** CHEF-03, CHEF-14, INC-01. **Padrão:** **[MEDIR]**: promover só se a acurácia subir com custo por mensagem até 1,3x.

##### ECON-16. Lições do projeto com aprovação humana
- **Mudança:** coleta determinística de sinais já estruturados (respostas a `perguntar`, "Pedir ajuste" com comentário, itens de parecer, falhas de `src/core/falhas.ts`); item que aparece 3+ vezes vira proposta pendente em `plano/licoes.yaml` (gatilho, ação, evidência, escopo), redigida por um passo light só quando há sinal; nada entra em vigor sem aprovação; aprovada, vira item do checklist do revisor ou frase na descrição de uma ferramenta, como versão nova de técnica.
- **Origem:** ECC continuous-learning v2 (instintos com 3+ ocorrências), `hookify` (regra só com aprovação). **Impacto/Esforço/Custo:** médio · M · uma chamada light por execução com sinal. **Medir:** reincidência do mesmo item do revisor nos projetos seguintes. **Depende:** ECON-03, ECON-12, CONT-14. **Padrão:** **[MEDIR]**.

##### ECON-15 (stocktake). Inventário periódico de técnicas
- **Mudança:** `npm run tecnicas:stocktake`: coleta determinística (hashes, amostras, disparos, conformidade), um lote leve de LLM com veredito Manter/Melhorar/Atualizar/Aposentar/Fundir e justificativa, aprovação humana item a item; "não medido" nunca é motivo para aposentar.
- **Origem:** ECC `skills/skill-stocktake`, `config-health`. **Impacto/Esforço/Custo:** baixo-médio · M · um lote leve por cerca de 20 itens. **Depende:** ECON-15 (testes), ECON-12, ECON-14. **Padrão:** direto (sob demanda).

---

## 6. Plano de medição

### 6.1 Evals em três níveis
| Nível | O que é | Custo | Quando roda | Itens |
|---|---|---|---|---|
| 0. Contrato do fluxo | Testes pela porta pública com o chefe do demo, invariantes, fuzz de sequências, fixtures do parser, teste de fiação, referências e tamanho | US$ 0 | Toda CI | ECON-17, ECON-15 |
| 1. Componentes | Roteamento do chefe (CHEF-03), banco rotulado de verificadores (VERI-13), micro-testes de redação (ECON-13), conformidade pelo rastro (ECON-14), bench h2/h6/h9 para perfis de ferramenta | Centavos a poucos dólares por rodada (inferência) | Sob demanda, quando muda o componente | CHEF-03, VERI-13, ECON-13, ECON-14, EXEC-18 |
| 2. Ponta a ponta | Intenção oculta, continuidade e produto com usuário simulado (ECON-19); linha de base do app (ECON-20) | Dezenas de dólares por bateria (inferência; precisa do ok do dono) | Antes de cada degrau das Ondas 2 e 3 e depois de mudanças de padrão | ECON-19, ECON-20 |

### 6.2 KPIs (todos derivados por código de SQLite, eventos e snapshots; sem LLM)
| KPI | Definição | Fonte | Meta inicial |
|---|---|---|---|
| **Correções do usuário por entrega aprovada (principal)** | "Pedir ajuste" + mensagens de correção da entrega anterior + fases aprovadas reabertas, por entrega aprovada | ECON-03 | Cair em relação à linha de base (ECON-20); decisão do dono sobre ser o principal (9.2) |
| Correções por fase | O mesmo, por fase e bancada | ECON-03 | Descer nas fases de implementação depois da Onda 2 |
| Perguntas de enchimento | Respostas "tanto faz / você decide", recusas de `perguntar` por motivo, perguntas de processo | DESC-03, ECON-03 | Tender a zero |
| Perguntas na implementação | `perguntar` em fases `implementacao` fora das 4 paradas | DESC-18 | Zero |
| Suposições revertidas | % de suposições mudadas pelo usuário; `muda_produto: true` registradas | DESC-04 | Baixa; alta indica descoberta falha |
| Defeitos que escaparam | Falhas achadas na integração, no gate de entrega ou pelo usuário depois de aprovado; na suíte de produto, aceitação oculta reprovada | CHEF-18, CHEF-19, ECON-19 | Cair |
| Custo por projeto e por sucesso | US$ total; US$ por entrega aprovada; participação por papel e por passo de verificação | ECON-01, ECON-02 | Medido por nível; nenhuma meta antes da linha de base |
| Taxa de cache | `cacheLeitura / (input + cacheLeitura + cacheEscrita)` por papel, comparada só dentro do mesmo provedor | ECON-01, ECON-04 | Subir no chefe depois de CHEF-14 |
| Rodadas por tarefa e churn | Rodadas do verificador; itens novos por rodada | VERI-06 | Rodadas ≤ 1 em média na Equilibrada (inferência) |
| Paradas mudas | Bancadas paradas sem cartão | INC-21 | Zero |
| "Alegou e não fez" | Itens do handoff movidos para pendente por falta de prova | CONT-04 | Cair |
| Discriminação dos verificadores | Falso rejeite nos limpos e recall nos plantados | VERI-13 | Limites do dono (sugestão abaixo) |

### 6.3 Regra de promoção
1. **Pré-registro no ledger** (ECON-12): hipótese única, braço controle, amostra, métrica principal e regra de decisão escritas antes de rodar.
2. **Faixas, não pontos:** resultado com n e faixa; falhas, timeouts e "sem alterações" ficam no denominador.
3. **Variância:** pass@3 e pass^3 nas tarefas críticas do bench para perfis que viram padrão; n=5 por configuração no banco de verificadores; McNemar pareado na suíte de intenção.
4. **Custo junto com qualidade:** nada é promovido se subir o custo por sucesso sem subir a qualidade (a v19 é o contraexemplo).
5. **Limites sugeridos para verificadores LLM** (o dono decide): falso rejeite ≤ 15% nos limpos e recall ≥ 70% nos plantados, ambos com n ≥ 5 por item.
6. **Promoção humana:** o `PATCH /api/tecnicas/:id` que muda versão padrão ou `ativa` de técnica embutida exige entrada "promover" assinada; negativos vão para `docs/NEGATIVOS.md`.
7. **Ordem:** nível 0 verde → nível 1 do componente → nível 2 quando a mudança altera o fluxo. Mudança de fluxo sem nível 2 só entra atrás de opção desligada.

---
## 7. Rastreabilidade: cada inconsistência → onda e item

Legenda: a primeira célula de destino é onde a INC deixa de quebrar o fluxo; "completa em" é onde a solução definitiva chega.

| INC | Resumo | Corrige (onda · item) | Completa em |
|---|---|---|---|
| INC-01 | Repasse descarta `aprovar`/`resposta` | 0A · INC-01 (= CHEF-01) | 1A · ECON-17 (teste público); 3 · CHEF-02 |
| INC-02 | Verificador e revisor nunca rodam | 0B · INC-08+54+02 (rótulo "não executado") | 2B · VERI-05 |
| INC-03 | Nenhuma bancada com verificação executável | 1B · VERI-03 | 1B · EXEC-03 |
| INC-04 | `check` esgotado aprova | 0A · INC-04 | 1B · EXEC-02 |
| INC-05 | Parecer sem veredito aprova | 0A · INC-05 | 2B · VERI-02 |
| INC-06 | Tarefa reprovada vira feita | 0A · INC-06 | 2B · VERI-06 |
| INC-07 | Qualquer bash conta como teste | 0A · INC-07 (EXEC-01) | 1B · EXEC-18 [MEDIR] |
| INC-08 | Corpo das skills não chega; promessa sem ferramenta | 0B · INC-08+54+02 (texto) | 2B · ECON-07 [MEDIR] |
| INC-09 | Bancadas finas e Planner não perguntam | 2A · DESC-02 | 2C · CHEF-15 (caminho curto) |
| INC-10 | Front antes do contrato | 2C · CONT-06 + CHEF-09 | 2C · VERI-14 |
| INC-11 | Silos entre bancadas | 1C · CONT-03, CONT-02 | 2C · CONT-06 |
| INC-12 | Chefe encadeia às cegas | 1C · CONT-04, CONT-05 | 1D · CHEF-13 |
| INC-13 | TAREFA com teto de 8 chamadas | 0A · INC-13+27+26 | 2C · CHEF-15 |
| INC-14 | Conversa do chefe curta e volátil | 0A · INC-14+15+55 | 1D · CHEF-14 [MEDIR] |
| INC-15 | Contexto do chefe corta decisões primeiro | 0A · INC-14+15+55 | 1C · CONT-02, CONT-03 |
| INC-16 | Raciocínio e modelo medidos ≠ app | 0C · docs (divergências no README) | 1D · ECON-06; 1A · ECON-20 |
| INC-17 | Sucesso = "terminou" | 0A · INC-17+19 | 1A · ECON-01 |
| INC-18 | Memória do projeto sem chamador | 1C · CONT-01 | 3 · DESC-15 |
| INC-19 | Técnica contada sem agir | 0A · INC-17+19 | 1A · ECON-15 (contador de disparos) |
| INC-20 | Ferramentas de fase furam a regra de parada | 0A · INC-20 | 2A · EXEC-07, DESC-18 |
| INC-21 | Paradas mudas | 0A · INC-21 (= CHEF-12) | 1C · CONT-05 |
| INC-22 | Infra não muda as bancadas | 2A · DESC-16 (= CHEF-10) | 2C · CHEF-04 |
| INC-23 | Restaurar não volta o estado | 1C · CHEF-17 (= CONT-13) | — |
| INC-24 | Verificador cobra "caráter" no layout | 0B · INC-24 | 2B · VERI-13 |
| INC-25 | Verificador heavy sem medir | 1D · ECON-06 (piso e tier) | 2B · VERI-13, VERI-07 |
| INC-26 | TAREFA sem contexto, snapshot, escopo | 0A · INC-13+27+26 (contexto e snapshot) | 2C · CHEF-15 (`gravarEm`) |
| INC-27 | TAREFA sem "Ajustar" | 0A · INC-13+27+26 | — |
| INC-28 | Resumo LLM e frase fixa por passo | 1C · ECON-05 | 2C · CHEF-16 |
| INC-29 | Prompts proíbem o que `gravarEm` permite | 0B · INC-29+30+32+52 | 2A · EXEC-11 |
| INC-30 | Implementador do front com regras opostas | 0B · INC-29+30+32+52 | 2A · EXEC-05 |
| INC-31 | `write_file` proíbe testes no app | 0B · INC-31 | — |
| INC-32 | "Rode os testes" em bancada de documento | 0B · INC-29+30+32+52 (`tipoEntrega`) | — |
| INC-33 | Etapas do ciclo são rótulos | 2C · CHEF-04 | 2C · CHEF-18, CHEF-19 |
| INC-34 | Bancada fina marca todas as etapas | 1C · CONT-04 | 2A · DESC-02 |
| INC-35 | Escopos sobrepostos em paralelo | 2C · CHEF-11 | 3 · CONT-19 |
| INC-36 | Aprovações empurram decisões para fora | 0A · INC-36 | 1C · CONT-03 |
| INC-37 | Prefixo do chefe não cacheável | 1D · CHEF-14 [MEDIR] | — |
| INC-38 | `sessionId` só no bench | 1D · ECON-04 [MEDIR] | — |
| INC-39 | `read_file` sem teto | 1B · ECON-10 [MEDIR leve] | — |
| INC-40 | Detectores, funil e proteção só no bench | 1B · VERI-03, EXEC-10, EXEC-13, VERI-10 | 3 · CONT-19 |
| INC-41 | Roteamento morto; planejador sempre heavy | 0C · fiação (remove `routing:`) | 1D · ECON-06; 4.2 (planejador por nível) |
| INC-42 | Orquestração testada com chefe de regex | 0A · INC-01 (teste público) | 1A · ECON-17, CHEF-03 |
| INC-43 | Nenhuma medição do app desde 08/12 | 1A · ECON-20 | 1A · ECON-19 |
| INC-44 | README antigo | 0C · docs | — |
| INC-45 | PARIDADE desatualizado | 0C · docs | — |
| INC-46 | Regra de git e contas antigas nos docs e na memória | 0C · docs + decisão 9.2 | — |
| INC-47 | Motor de fases com texto da Front-end | 2A · DESC-02 | — |
| INC-48 | Regras opostas para "arquitetura" e "plano" | 0B · INC-48+51 | 2C · CHEF-15 |
| INC-49 | Dois caminhos de plano | 1C · INC-49 | 2C · CONT-06 |
| INC-50 | Campo `workflow` aceito e ignorado | 0C · fiação | — |
| INC-51 | Responsivo × "sem celular" | 0B · INC-48+51 + decisão 9.2 | 2B · VERI-11 (tamanhos de captura) |
| INC-52 | Número de opções diverge | 0B · INC-29+30+32+52 | 2A · DESC-03 |
| INC-53 | Chat global com `BANCADA_HELP` e identidade dupla | 0B · INC-53 | 2C · CHEF-20 |
| INC-54 | Cartões ECC atribuídos errado | 0B · INC-08+54+02 | 2B · ECON-07 |
| INC-55 | Chefe vê um cartão por vez | 0A · INC-14+15+55 | 2C · CHEF-16 |
| INC-56 | Duas fontes de verdade para tarefas feitas | 2A · EXEC-07 | 2A · EXEC-11 |
| INC-57 | Bloco duplicado some | 0A · INC-01 | — |
| INC-58 | `.scratch/` fora do `.gitignore` | 0C · fiação | — |
| INC-59 | Release confere menos tipos que a CI | 0C · fiação | — |
| INC-60 | Blocklist do ECC duplicada | 0C · fiação | 1A · ECON-15 (teste de igualdade) |
| INC-61 | Verificador só leitura recebe `propor_*` | 0C · fiação | 2B · VERI-05 |
| INC-62 | `BANCADAS.md` e `API.md` velhos | 0C · docs (tabela gerada dos YAMLs) | — |
| INC-63 | Números velhos em docs do núcleo | 0C · docs | — |
| INC-64 | Docs de recomendação superados | 0C · docs | 1A · ECON-12 (`NEGATIVOS.md`) |

Refutadas na verificação e sem item: o uso de `/tmp` (DC I-27) e a parte de FX I-22/HT I8 sobre `OPC_PULAR` e `modeloPara`, mantidos de propósito (ver `inconsistencias-armes.md`).

---

## 8. O que NÃO trazer dos repositórios, e por quê

| Não trazer | Onde está | Por quê | O que fica no lugar |
|---|---|---|---|
| Observador LLM por chamada de ferramenta | claude-mem (worker e prompts do observador) | É o item mais caro do claude-mem; o Armes já tem os sinais estruturados (eventos, handoff, parecer) | CONT-14: observações derivadas em código |
| Servidores, hooks e scripts (Bun, Chroma, worker HTTP, Python do graphify, hooks do ECC) | claude-mem `src/servers/`, graphify `graphify/*.py`, ECC `scripts/hooks/` | Decisão 1 do dono (nativo em TS) e princípio de execução zero para conteúdo importado | `src/mapa/`, `project_observations`, FTS5 |
| Embeddings e busca vetorial agora | claude-mem (Chroma) | Sem medição que mostre ganho sobre FTS5 num projeto de um usuário; dependência pesada | FTS5 com fallback `LIKE`; reavaliar só com dado de CONT-15 |
| Injeção de contexto por turno | claude-mem (contexto por prompt), lembretes do graphify em toda leitura | Quebra o cache; orçamento a cada turno custou 2,8x no Armes | Estado congelado por execução (CONT-02) e ferramentas sob demanda |
| Poda ou compressão contínua do histórico | claude-mem, ECC `strategic-compact` em modo automático | Medida no Armes: +28% a 45% de custo | Recomeço semeado só em fronteira (CONT-16, [MEDIR]) |
| Regras novas em prosa no prompt geral | Todos (CLAUDE.md, SKILL.md longos) | Quatro tentativas sem efeito no bench | Descrição de ferramenta, campo obrigatório, portão em código |
| GateGuard (nega a primeira edição até o agente apresentar fatos) | ECC `skills/gateguard/SKILL.md` | É hook de terceiro; acrescenta um turno inteiro por arquivo; o A/B dele é de outro harness | Os fatos viram campos (`consome`, `espelhar`, `arquivos`) validados em `definir_tarefas`; aproveita-se só o método de avaliação (`docs/gateguard/question-effectiveness.md`) |
| Juiz genérico no fim e avaliador de 5 eixos | ECC `agents/agent-evaluator.md`; a v19 do Armes | A v19 dobrou o custo sem discriminar; juiz textual reprovou 58% das certas | Revisão final determinística; passada LLM só de conformidade no Forte (VERI-15, [MEDIR]) |
| Dois revisores que precisam aprovar ("Santa") | ECC `skills/santa-method/SKILL.md`, `commands/santa-loop.md` | Multiplica o custo e soma os falsos rejeites de dois juízes não calibrados | Um revisor calibrado (VERI-13) com prova ancorada |
| Laço gerador × avaliador (GAN) | ECC `skills/gan-style-harness/`, `agents/gan-*.md` | Rodadas abertas pagas por juiz LLM | Só a ideia "o que melhorou e o que regrediu" na re-verificação (VERI-06) |
| Revisor ou verificador em tier light | Configurações de economia de vários repositórios | No superpowers, revisor barato pegou 0 de 10 defeitos plantados | Piso medium (ECON-06) |
| Tetos altos de rodadas | superpowers `skills/subagent-driven-development/references/fix-loop.md:21` (até 5 por tarefa) | Cada rodada é uma execução paga; o próprio superpowers reduziu os laços de spec e plano de 5 para 3 (`RELEASE-NOTES.md:710`) | 0/1/2 por nível, disjuntor com cartão |
| HARD-GATE absoluto ("nada de código antes do design aprovado", para todo pedido) | superpowers `skills/brainstorming/SKILL.md:306-321` | Pedido pequeno pagaria a cerimônia inteira | Triagem `direto | curto | bancada` com catraca (CHEF-15) |
| Perguntas em lote e fase GROUND de evidência | ECC `commands/plan-prd.md:48` | Decisão 3: uma pergunta por vez, só o que muda o produto; pedir evidência de mercado não muda o app de quem constrói para si | `perguntar` v2 e suposição visível "a validar" |
| Classificar a dificuldade antes de começar | Roteadores de vários repositórios | Medido no Armes: AUC 0,50 | Nível escolhido pelo usuário; caminho decidido depois de entender |
| Controlador LLM que despacha e lê tudo | superpowers SDD (sessão controladora) | No Armes o controlador é código (`ProjectManager`); um LLM controlador repete contexto e custo | Manager determinístico; chefe só preenche campos |
| Laço de revisão do documento de especificação | superpowers brainstorming (revisor de spec) | Rodadas sobre texto, sem execução | Uma passada de builder check (DESC-10) |
| Playwright como dependência do Armes | ECC `skills/browser-qa`, `e2e` | Baixa navegador, pesa no instalador, a janela do Electron já existe | axe-core e script de auditoria em `captura.cjs` (VERI-11); Playwright só se o projeto do usuário já tiver |
| Meta de cobertura de 80% | ECC `rules/common/code-review.md:37` | Alvo numérico incentiva teste que não testa nada (Goodhart) | AC com verificação, integridade de testes, primeiro movimento por tipo |
| "Tokens economizados" e o número 71,5x | graphify `docs/how-it-works.md:57-61` | Medido em outro corpus e outro fluxo; não vale para o Armes | Custo medido no próprio app (ECON-01, ECON-02) |
| Autoaprovação por janela de tempo do operator-approval-loop | ECC `skills/operator-approval-loop/SKILL.md:163` | Promoção e aprovação são humanas no Armes | Só hash e época da aprovação (DESC-09) |
| Worktrees e pull requests como fluxo padrão | superpowers `using-git-worktrees`, `finishing-a-development-branch` (parte de PR) | O usuário do app não opera git; o Armes já tem repositório sombra | Snapshots + menu "Gerar versão" (CHEF-19) |
| Chefe lendo arquivos | — (tentação de desenho) | Chefe barato e cacheável; ler arquivos multiplica o contexto | Chefe lê handoffs, registro e painel |
| Telemetria, marcas, mascotes e textos de marketing | claude-mem (UI e telemetria), ECC (marcas) | Privacidade e ruído | Nada |

---
## 9. Riscos e decisões do dono

### 9.1 Riscos principais
| # | Risco | Onde aparece | Mitigação no plano |
|---|---|---|---|
| R1 | **Fail-closed aumenta paradas visíveis.** Corrigir as aprovações silenciosas faz o usuário ver mais cartões "não passou" | Onda 0A | É o comportamento certo; cartões com "Aceitar assim" registrado; `inconclusivo` nunca bloqueia, só aparece |
| R2 | **Repetir a v18** (parar só pelo resultado derrubou 21/30 para 15/30) | INC-07, EXEC-07, EXEC-18 | EXEC-01 mantém a semântica da v17 e corrige só recusa, tempo e `ls`; bench antes de chamar de perfil medido |
| R3 | **Mais cerimônia antes do primeiro código** (produto, D1/D2, contrato) | DESC-01, DESC-02, CHEF-09 | Triagem `direto | curto | bancada`; "Pular o produto" sempre disponível com lacunas como suposições; a suíte de produto mede interações totais, não só qualidade |
| R4 | **Detectores barulhentos** (slop, segurança, escopo, integridade) viram devolução inútil, sobretudo no Windows (CRLF, BOM, formatador) | VERI-09, VERI-10, EXEC-10 | Só linhas adicionadas; duro só para o inequívoco; normalização antes de comparar; taxa de falso alarme lida à mão antes de bloquear |
| R5 | **Quebra de cache por descuido** (campo volátil no `<estado_projeto>` ou no system) | CONT-02, CHEF-14 | Teste de bytes idênticos entre turnos em `test/cache-prefix.test.ts` como trava na CI |
| R6 | **Validação rígida demais** gera laço de recusas em `perguntar` e `definir_tarefas` | DESC-03, DESC-11 | Mensagem de erro com o conserto; teto de 2 recusas iguais antes de aceitar com aviso; recusas medidas |
| R7 | **Equilibrada mais barata que o comportamento atual** deixa passar o que o verificador heavy por tarefa pegava | VERI-07 | O cartão diz o que cada nível roda; Forte ≈ comportamento atual até haver dados; KPI de defeitos que escaparam por nível |
| R8 | **Amostra pequena e Goodhart no KPI** (menos correções porque o agente pergunta demais ou o usuário desiste de ajustar) | ECON-03 | Ler o KPI junto com perguntas por fase, enchimento e qualidade oculta; decidir por faixas e pelo nível 2 |
| R9 | **Usuário simulado não é o usuário** | ECON-19 | Fato decisivo único, respostas determinísticas quando possível, pré-registro, braço placebo |
| R10 | **Injeção de prompt por memória** (conteúdo de arquivos e saídas em fatos, handoffs, pacote de diff) | CONT-04, CONT-14, VERI-04 | Moldura de "dado não confiável", delimitadores escapados, segredos redigidos antes de gravar |
| R11 | **Empacotamento** (`typescript` em runtime, axe-core, FTS5 no Node do Electron não conferido) | CONT-15, CONT-17, VERI-11 | Medir o instalador; fallback `LIKE`; licença conferida antes de empacotar |
| R12 | **Scripts autônomos e instalação** (agente reescreve `scripts.test`; `postinstall` de pacote) | EXEC-03 | Aprovação presa ao hash dos scripts e configs; `--ignore-scripts` por padrão |
| R13 | **Migração de projetos em andamento** (infra movida para o produto, `b.fase` da Front-end, planos em `src/PLANO-*.md`) | DESC-16, INC-49, DESC-02 | Migração explícita com teste por formato antigo; projetos antigos sem nível caem no fallback do cartão |
| R14 | **Não aditividade**: detector, descrição, revisor e De-Sloppify pedem a mesma correção várias vezes | Ondas 1B, 2B, 3 | Cada peça é técnica separada, medida sozinha e depois em conjunto |
| R15 | **Custo recorrente dos evals** | ECON-13, ECON-19, ECON-20, VERI-13 | Nível 0 sempre na CI; níveis 1 e 2 só quando muda o componente ou o fluxo, com ledger e teto do dono |

### 9.2 Decisões do dono (perguntas objetivas, com recomendação)
| # | Pergunta | Opções | Recomendação | Por quê | Precisa antes de |
|---|---|---|---|---|---|
| D1 | Qual é a regra de git vigente? A memória diz commit na `base-harness`; os commits recentes estão em `main` (INC-46) | `base-harness` / `main` / outra | Confirmar `main` se for a prática atual e atualizar memória e handoffs | Agentes seguem a regra escrita; hoje ela contradiz a prática | Onda 0C |
| D2 | O KPI principal é "correções do usuário por entrega aprovada"? | Sim / outro | Sim | É o objetivo declarado ("menos correções") e sai de sinais que já existem | Onda 1A |
| D3 | Orçamento para medir: linha de base (ECON-20, dezenas de dólares, inferência) e teto mensal para os níveis 1 e 2 | Valor | Aprovar a linha de base agora e fixar um teto mensal | Sem régua nada pode ser promovido; a última medição do app é de 08/12 | Onda 1A |
| D4 | Você escreve 3 a 5 briefs reais e rotula 10 a 15 pares de verificação e 50 mensagens de correção? | Sim / parcial | Sim | São os insumos que só o dono tem (suíte de produto, VERI-13, precisão do KPI) | Onda 1A |
| D5 | Limites para promover verificador LLM | Falso rejeite ≤ X%, recall ≥ Y% | X = 15, Y = 70, com n ≥ 5 | Ponto de partida conservador diante dos 58% de falsos rejeites medidos | Onda 2B |
| D6 | Gate humano no `PATCH` de técnica embutida (ledger obrigatório) | Sim / não | Sim | Evita que recomendação superada volte (INC-64); o atrito é baixo | Onda 1A |
| D7 | Comandos de verificação do projeto rodam sem aprovação depois de uma aprovação única presa ao hash dos scripts? | Sim / pedir sempre | Sim | A recusa travava a regra de parada; o hash cobre reescrita de `scripts.test` | Onda 1B |
| D8 | Instalação de dependência: cartão por pacote, com `--ignore-scripts`? | Por pacote / por lote / livre | Por pacote (lote no mesmo cartão), com `--ignore-scripts` | Execução zero para conteúdo de terceiros; dependência nova é decisão visível | Onda 1B |
| D9 | Piso de tier imposto: verificador e revisor nunca em light? | Imposto / só recomendado | Imposto, com explicação no cartão de modelo | Revisor barato pegou 0 de 10 defeitos no superpowers | Onda 1D |
| D10 | Planejador em medium por padrão (heavy só na Forte)? | Trocar já / medir antes | Medir antes (ECON-06, designer heavy × medium com o mesmo brief) e trocar se a sua nota não cair | É o maior centro de custo provável da descoberta, mas a qualidade visual pesa | Onda 1D |
| D11 | Raciocínio do perfil v17 (`defaultReasoning: medium`) passa a valer no app ou o campo sai? | Aplicar / remover | Aplicar nos nós com ferramentas e medir o custo | O perfil foi medido com esse raciocínio (INC-16) | Onda 1D |
| D12 | O implementador perde a escrita em `plano/**` (marcas e decisões só por ferramenta)? | Sim / não | Sim | Fecha a segunda fonte de verdade (INC-56) e o critério editável por quem implementa | Onda 2A |
| D13 | A decisão de infraestrutura vai para a F3 do produto (`definir_infraestrutura`), e bancadas que não se aplicam ficam "não se aplica" automaticamente? | Sim / continuar na Front-end | Sim, com "Reativar" visível | Corrige INC-22; projeto local deixa de nascer com API e Banco | Onda 2A |
| D14 | A pergunta do nível sai logo depois do GATE P, com Equilibrada recomendada quando não há tag de risco? O app lembra a última escolha? | Sim / outra posição; lembrar / não | Sim; mostrar "da última vez você escolheu X" só como informação, a recomendação continua por regra | É o primeiro momento em que o risco é conhecido; lembrar cegamente ignora o risco do projeto novo | Onda 2B |
| D15 | Econômica sem nenhuma verificação LLM (só o builder check do produto)? | Sim / 1 verificador por fase | Sim | Deixa a diferença entre níveis nítida e o custo previsível; as portas determinísticas continuam | Onda 2B |
| D16 | Responsivo no web (INC-51): perguntar na F2 do produto? Sem pedido, o que vale? | Perguntar / sempre / nunca | Perguntar na F2 (é decisão de produto); sem pedido, desktop com overflow em 375 px conferido como aviso | Uma regra só nos textos e nas capturas | Onda 0B (texto), 2B (capturas) |
| D17 | A Front-end para antes do layout esperando o contrato da API, ou constrói por fatia vertical? | Esperar contrato / fatia vertical | Esperar só quando há API (infra ≥ 2), com o aviso visível | Acaba com rotas inventadas; a fatia vertical fica como alternativa medida depois | Onda 2C |
| D18 | Projetos web novos com pastas por bancada (`web/`, `api/`, `db/`)? | Sim / pasta única | Sim só para projetos novos com API | Permite paralelo depois do contrato sem sobrescrita; projetos existentes não mudam | Onda 2C |
| D19 | Ao restaurar snapshot, as decisões do usuário posteriores são mantidas? | Manter / desfazer | Manter por padrão, com cartão para desfazer | O que o usuário disse não se apaga sem resposta | Onda 1C |
| D20 | Autonomia do chefe por progresso com teto de segurança 12, no lugar dos 6 avisos fixos? | Sim / manter 6 | Sim | Para quando não há progresso e não para quando tudo está verde | Onda 1D |
| D21 | "Gerar versão" pode rodar `git init` e commit no projeto do usuário (sem push)? | Sim / só exportar | Sim, só com o clique e mostrando a mensagem | Entrega uma versão recuperável sem tocar o repositório sombra | Onda 2C |
| D22 | axe-core (MPL-2.0) como dependência do Armes? | Sim / script próprio | Sim, depois de conferir a licença no empacotamento | Cobertura de acessibilidade que um script próprio levaria meses para alcançar | Onda 2B |
| D23 | Chefe com ferramentas (CHEF-02) só se ganhar no eval de roteamento? | Sim / já | Só se ganhar (acurácia maior, custo por mensagem até 1,3x) | Bloco de texto funciona como reserva e já existe | Onda 3 |
| D24 | Retenção da memória do projeto (observações e índice) | Vive com o projeto / expira | Vive com o projeto; apagar o projeto apaga; botão "esquecer" por item | Projeto de um usuário; sem dado que justifique expiração | Onda 3 |
| D25 | `typescript` passa a dependência de runtime para o mapa? | Sim / pacote opcional | Sim, se o aumento do instalador medido for aceitável; senão, download sob demanda com hash | Decisão 1 (mapa nativo em TS) depende do compilador | Onda 3 |

---

## Apêndice A. Técnica → origem → destino no Armes

Todos os arquivos de origem foram conferidos como existentes em `scratchpad/repos/` (17/12/2026). Os destinos marcados "novo" ainda não existem no Armes (inferência a partir das buscas feitas; os existentes foram conferidos no commit `1405cec`).

| Técnica | Origem (repositório · arquivo) | Destino no Armes (arquivo · função) | Item |
|---|---|---|---|
| Entrada validada num lugar, recusada em vez de truncada; hash e época da aprovação | ECC · `skills/operator-approval-loop/SKILL.md` | `src/projects/orquestracao.ts` · `extrairBancadas`; `src/projects/manager.ts` · `lerPedidosDeBancada`, `decidirDescoberta` | INC-01, DESC-09 |
| NOT RUN ≠ zero achados; veredito pelo código de saída | ECC · `skills/verification-loop/SKILL.md`, `skills/module-regression/SKILL.md` | `src/agent/session.ts` · `runCheck`; `src/core/loop/comando.ts` (novo) · `classificarComando` | INC-04, INC-07, EXEC-02 |
| Esquema de parecer com prova exigida; fail-closed | ECC · `workflows/orch-review.workflow.js`, `agents/code-reviewer.md` | `src/projects/fases.ts` · `relatar_parecer` (nova), `lerParecer` | INC-05, VERI-02 |
| Dois vereditos (spec e qualidade), canal de não verificável, re-revisão escopada | superpowers · `skills/subagent-driven-development/task-reviewer-prompt.md`, `re-review-prompt.md` | `src/projects/manager.ts` · `benchWorkflow` (nó `revisar`); `src/projects/fases.ts` · `depoisDoPasso` | VERI-05, VERI-06 |
| Disjuntor de rodadas com decisão registrada | superpowers · `skills/subagent-driven-development/references/fix-loop.md` | `src/projects/fases.ts` · `TarefaFase.estado`, `depoisDoPasso` | INC-06, VERI-06 |
| Pacote de revisão a partir do diff | superpowers · `skills/subagent-driven-development/scripts/review-package`, `references/final-review.md` | `src/workbench/git-snapshot.ts` · `pacoteDeRevisao` (nova, sobre `diffSnapshot`) | VERI-04, CHEF-18 |
| Brief da tarefa sem histórico colado | superpowers · `skills/subagent-driven-development/scripts/task-brief` | `src/projects/fases.ts` · `briefDaTarefa` (nova), `pedidoDoPasso` | EXEC-05 |
| Conclusão só com saída 0 depois da última edição | superpowers · `skills/executing-plans/scripts/task-done`, `skills/verification-before-completion/SKILL.md` | `src/projects/fases.ts` · `concluir_tarefa` (nova) | EXEC-07 |
| Freio de três correções falhas; hipótese antes de remendar | superpowers · `skills/systematic-debugging/SKILL.md`; ECC · `agents/loop-operator.md` | `src/core/loop/detectors.ts` · `CorrecaoFalhaDetector` (novo); `src/agent/loop.ts` · `runAgentLoop` | EXEC-13 |
| Contestar revisão com evidência | superpowers · `skills/receiving-code-review/SKILL.md` | `src/projects/fases.ts` · `responder_parecer` (nova) | EXEC-15 |
| Primeiro movimento por tipo; teste novo falha antes e passa depois | ECC · `skills/orch-pipeline/SKILL.md`, `skills/orch-fix-defect/SKILL.md`, `skills/loop-design-check/SKILL.md`; superpowers · `skills/test-driven-development/SKILL.md` | `src/core/loop/` · `primeiroMovimento` (novo), chamado por `concluir_tarefa` | EXEC-08 |
| Proteção de testes e configs; modos de falha de laço | ECC · `skills/loop-design-check/SKILL.md`, `skills/ai-regression-testing/SKILL.md` | `src/core/loop/protect.ts`, `cheat.ts` (existentes) ligados por `SessionOptions.gates` | EXEC-10, VERI-03 |
| Contrato de erro das ferramentas; typecheck em lote ao parar | ECC · `skills/agent-harness-construction/SKILL.md`, `scripts/hooks/stop-format-typecheck.js` | `src/agent/tools.ts` · resultados de `write_file`/`edit_file`; técnica `perfil-v18` (nova) | EXEC-18 |
| Lista De-Sloppify e passada separada | ECC · `skills/autonomous-loops/SKILL.md` | `src/core/loop/slop.ts` (novo); passo `limpar` em `src/projects/fases.ts` | VERI-10, VERI-16 |
| Gatilho de segurança por padrões do diff | ECC · `workflows/orch-review.workflow.js` | `src/core/loop/` · `tocouSeguranca` (nova) | VERI-08 |
| Mudança cirúrgica e simplicidade como checagem | andrej-karpathy-skills · `CLAUDE.md`, `EXAMPLES.md`; ECC · `skills/change-impact/SKILL.md` | `src/core/loop/escopo.ts` (novo) · `escopoDoDiff` | VERI-09, VERI-18 |
| Suposição visível e "decisões, não paradas" | andrej-karpathy-skills · `CLAUDE.md`; superpowers · `skills/subagent-driven-development/SKILL.md` | `src/projects/fases.ts` · `registrar_suposicao` (nova); `src/projects/store.ts` · `project_decisions` | DESC-04, DESC-18 |
| Só perguntar o que muda o produto; uma por vez; porquê antes da abordagem | superpowers · `skills/brainstorming/SKILL.md` | `src/projects/fases.ts` · `validarPergunta`, esquema de `perguntar` | DESC-03 |
| Checagem do construtor (builder check) | superpowers · `skills/brainstorming/builder-check-prompt.md` | `src/projects/fases.ts` · `Passo.tipo = "checar"`, `listar_duvidas` (nova) | DESC-10 |
| Critérios de aceite observáveis; regra de negócio só do usuário | ECC · `skills/intent-driven-development/SKILL.md` | `src/projects/aceite.ts` (novo) · `lerAceites` | DESC-06 |
| PRD com TBD só com método de validação; capacidades e contratos | ECC · `commands/plan-prd.md`, `skills/product-capability/SKILL.md` | `bancadas/produto/` (nova definição) · fases F1 a F3; `FaseDef.exige` em `src/workbench/bancada.ts` | DESC-01, DESC-08 |
| Contratos externos como fonte de falha decisiva | ECC · `docs/gateguard/question-effectiveness.md` | `bancadas/produto/modelo-plano.md` (novo) · seção "Contratos externos"; gate da F3 | DESC-07 |
| Plano como contrato (padrões a espelhar, interfaces consome/produz) | ECC · `commands/plan.md`, `skills/blueprint/SKILL.md`; superpowers · `skills/writing-plans/SKILL.md`, `skills/subagent-driven-development/references/preflight.md` | `src/projects/fases.ts` · `definir_tarefas` v2 | DESC-11, CONT-06 |
| Orçamento de contexto por seção | claude-mem · `src/services/context/ContextBudget.ts` | `src/projects/estado-projeto.ts` (novo) · `montarEstadoProjeto`; `src/projects/manager.ts` · `contextText` | CONT-02, INC-15 |
| Handoff com tentativas falhas | claude-mem · `plugin/skills/handoff/SKILL.md`; ECC · `commands/save-session.md` | `src/projects/handoff.ts` (novo); `concluir_bancada` (nova) | CONT-04 |
| Evidência das ferramentas acima da declaração do modelo | claude-mem · `src/services/worker/agents/ResponseProcessor.ts` | `src/projects/evidencias.ts` (novo), alimentado em `onEvent` do manager | EXEC-06 |
| Memória unificada e decisões com tema | ECC · `skills/unified-memory/SKILL.md`, `skills/context-and-decisions/SKILL.md` | `src/projects/store.ts` · tabela `project_decisions` | CONT-03, CONT-11 |
| Dono canônico de documentação; checagem de ressurreição | ECC · `skills/living-docs-governance/SKILL.md`, `skills/docs-governance/scripts/audit-docs.py` | `src/workbench/project-context.ts` · `loadProjectContext` ligado; `src/agent/permissions.ts` · `decideTool` (zona de exclusão) | CONT-01, CONT-10 |
| Compactação só em fronteira com sinal real | ECC · `skills/strategic-compact/SKILL.md` | `src/agent/loop.ts` · sinal de contexto; `src/projects/fases.ts` · generalização de `parouPorTurnos` | CONT-16 |
| Tipos de observação, dedup e reforço | claude-mem · `plugin/modes/code.json` | `src/projects/store.ts` · `project_observations` (nova), gerada em `onBenchEnd` | CONT-14 |
| Busca em camadas (índice → linha do tempo → detalhes) | claude-mem · `src/servers/mcp-server.ts` | ferramenta `memoria` (nova) sobre FTS5 no `ProjectStore` | CONT-15 |
| Estados de progresso com uma definição só | claude-mem · `src/services/work-view/progress-states.mjs` | `src/projects/manager.ts` · `resumo()`; painel na UI | CHEF-16 |
| Rubrica com evidência, pior instância e veredito em código | claude-mem · `plugin/skills/design-is/SKILL.md` | `bench/verificadores/` (novo); `FaseDef.criterios` | VERI-13, INC-24 |
| Custo medido × estimado | claude-mem · `plugin/skills/agent-cost-report/SKILL.md`; ECC · `skills/prompt-caching-strategy/SKILL.md` | `src/tecnicas/metricas.ts` · `Medicao` v2, `resumo()`; `src/tecnicas/custos.ts` (novo) | ECON-01, ECON-02 |
| Cache por arquivo com hash, guarda de corrida e versão de esquema; atualização incremental | graphify · `graphify/cache.py`, `ARCHITECTURE.md`, `graphify/skills/claude/references/update.md` | `src/mapa/hash.ts`, `incremental.ts`, `armazenamento.ts` (novos) | CONT-17 |
| Consultas tersas cruzadas com busca textual; nós mais conectados | graphify · `graphify/terse.py`, `graphify/analyze.py` | ferramenta `mapa` (nova); resumo `<mapa_projeto>` | CONT-18, VERI-18 |
| Impacto por travessia reversa | graphify · `graphify/affected.py` | `src/mapa/verificacoes.ts` (novo) · `afetados` | CONT-19 |
| Reconhecimento do projeto existente e comportamentos com âncora | ECC · `skills/codebase-onboarding/SKILL.md`, `agents/spec-miner.md`, `skills/inherit-legacy-style/SKILL.md` | `bancadas/produto/` · fase F0 | DESC-15 |
| Auditoria de UI medida, linha de base visual, inconclusivo sem base | ECC · `skills/browser-qa/SKILL.md`, `skills/accessibility/SKILL.md`, `skills/make-interfaces-feel-better/SKILL.md`, `skills/taste-distillation/SKILL.md` | `desktop/src/captura.cjs` · script de auditoria; `capturar_tela` com bloco "Medidas" | VERI-11, VERI-12 |
| Lista de banimentos de texto | ECC · `skills/brand-voice/SKILL.md` | `src/core/loop/texto.ts` (novo); técnica `anti-slop-texto` | VERI-17 |
| Contrato primeiro entre consumidor e provedor | ECC · `skills/api-design/SKILL.md`, `skills/test-collaboration/SKILL.md` | `src/projects/contratos.ts` (novo); `src/projects/ciclo.ts` · `proximasProntas` | CONT-06, CHEF-09, VERI-14 |
| Portões do pipeline; porte dito em uma linha; primeiro caminho ponta a ponta | ECC · `skills/orch-pipeline/SKILL.md`, `skills/orch-build-mvp/SKILL.md` | `src/projects/ciclo.ts` (novo) · `avaliarCiclo`; triagem no bloco do chefe | CHEF-04, CHEF-15, CHEF-18 |
| Paralelo só para domínios independentes | superpowers · `skills/dispatching-parallel-agents/SKILL.md` | `src/projects/manager.ts` · `startBench` (fila por interseção de `gravarEm`) | CHEF-11 |
| Finalização com verde na árvore atual e menu fixo | superpowers · `skills/finishing-a-development-branch/SKILL.md` | `src/projects/entrega.ts` (novo) · gate de entrega | CHEF-19 |
| Chefe com checklist imposto na ferramenta; fila de pendências | ECC · `agents/chief-of-staff.md` | `src/agent/session.ts` · `handle` com ferramentas; consulta `o_que_espera_por_mim` | CHEF-02, CHEF-20 |
| Conformidade de etapas pelo rastro, com cascata | ECC · `skills/skill-comply/scripts/grader.py` | `bench/conformidade/` (novo), classificação sobre `src/core/tool-events.ts` | ECON-14 |
| Inventário de técnicas; regra que nunca dispara | ECC · `skills/skill-stocktake/SKILL.md`, `skills/config-health/SKILL.md` | `test/fiacao.test.ts` (novo); `npm run tecnicas:stocktake` | ECON-15 |
| Pré-registro, negativos e loop de benchmark | ECC · `skills/benchmark-optimization-loop/SKILL.md`, `skills/eval-harness/SKILL.md` | `tecnicas/<id>/ledger.yaml` (novo); `docs/NEGATIVOS.md`; gate no `PATCH /api/tecnicas/:id` | ECON-12 |
| Micro-teste de redação e doutrina forma × falha; teste de tamanho | superpowers · `skills/writing-skills/SKILL.md`, `skills/writing-skills/references/testing-skills-with-subagents.md`, `tests/skill-size/test-skill-size.sh` | `bench/micro/` (novo); teste de tamanho do prefixo | ECON-13, ECON-15 |
| Decomposição de custo por componente | superpowers · `docs/superpowers/specs/2026-06-10-strict-cost-sdd-design.md` | `src/tecnicas/custos.ts` (novo) | ECON-02 |
| Lições com 3+ ocorrências e aprovação humana | ECC · `skills/continuous-learning-v2/SKILL.md` | `plano/licoes.yaml` (novo) e passo light em `onBenchEnd` | ECON-16 |
| O que melhorou e o que regrediu entre rodadas | ECC · `agents/gan-evaluator.md` (só a ideia) | `relatar_parecer.itens_anteriores` | VERI-06 |
