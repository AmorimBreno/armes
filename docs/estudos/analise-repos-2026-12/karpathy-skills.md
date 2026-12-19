# andrej-karpathy-skills: análise e o que trazer para o Armes

Repositório: `multica-ai/andrej-karpathy-skills`, clonado em
`C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/repos/andrej-karpathy-skills`.
O clone é raso (um commit só, `2c60614`, de 20/04/2026), então não deu para ver o histórico de evolução.
Li todos os arquivos: `README.md`, `README.zh.md` (por cima: tem a mesma estrutura de seções, e a licença também diz MIT, linhas 169-171),
`CLAUDE.md`, `CURSOR.md`, `EXAMPLES.md`, `skills/karpathy-guidelines/SKILL.md`, `.cursor/rules/karpathy-guidelines.mdc`,
`.claude-plugin/plugin.json` e `.claude-plugin/marketplace.json`. São 38,8 KB no total, e 15 KB disso é o `EXAMPLES.md`.

Convenção: **[lido]** = conferi no arquivo; **[inferência]** = conclusão minha; **[não conferido]** = não verifiquei.

---

## 1. Objetivo e público

- **O que é.** Um conjunto de diretrizes de comportamento para agentes de código: um único `CLAUDE.md` com quatro princípios
  derivados de uma postagem de Andrej Karpathy sobre os vícios dos LLMs ao programar (`README.md:7`, `CLAUDE.md:1-5`).
- **Problemas que ataca** (`README.md:11-19`, paráfrase das três citações da postagem):
  1. o modelo assume coisas no lugar do usuário e segue sem checar, não administra a própria confusão, não pede
     esclarecimento, não expõe inconsistências nem tradeoffs e não discorda quando deveria;
  2. complica demais o código e as APIs, infla abstrações e não limpa código morto (mil linhas onde cem bastariam);
  3. muda ou apaga comentários e código que não entendeu, como efeito colateral, mesmo sem relação com a tarefa.
- **Público.** Quem usa Claude Code (como plugin ou `CLAUDE.md` por projeto) e Cursor (regra `.mdc` com `alwaysApply`)
  (`README.md:99-130`, `CURSOR.md`). O texto é genérico e serve a qualquer linguagem; os exemplos são em Python.
- **Propaganda.** O README abre divulgando o Multica, outra plataforma do mesmo autor para rodar agentes com skills (`README.md:3-5`).
  Isso não muda o conteúdo, mas mostra que o repositório também funciona como vitrine.

## 2. Como funciona: arquitetura, ciclo de vida, gatilhos

Não há código, hook, comando nem agente. É **texto puro** distribuído de três formas, com o mesmo conteúdo:

| Forma | Arquivo | Gatilho | Custo de contexto |
|---|---|---|---|
| Arquivo de instruções do projeto | `CLAUDE.md` | sempre carregado pelo Claude Code no início da sessão | ~2,4 KB (uns 600 tokens) em todo pedido |
| Regra do Cursor | `.cursor/rules/karpathy-guidelines.mdc` (`alwaysApply: true`, linha 3) | sempre ligada | o mesmo, ~2,7 KB |
| Skill do plugin | `skills/karpathy-guidelines/SKILL.md` + `.claude-plugin/plugin.json:10` | o Claude Code mostra só o `description` (`SKILL.md:3`) e carrega o corpo quando o modelo decide que a tarefa é escrever, revisar ou refatorar código | descrição sempre presente; corpo de ~2,6 KB sob demanda |

- O marketplace (`marketplace.json`) só declara um plugin, `andrej-karpathy-skills`, categoria `workflow`, versão 1.0.0.
- **Sincronização manual.** `CURSOR.md:26-28` pede que quem contribui mantenha as três cópias iguais. Elas já divergem um pouco
  [lido]: o `SKILL.md` não tem o rodapé com os sinais de que está funcionando (presente em `CLAUDE.md:63-65` e no `.mdc:68-70`),
  e tem uma linha de origem com link para a postagem (`SKILL.md:9`) que os outros não têm. É um exemplo pequeno do problema de
  continuidade que o Armes quer evitar: a mesma regra copiada em vários lugares começa a divergir.
- **Instalação com nome antigo.** O README instala de `forrestchang/andrej-karpathy-skills` (`README.md:105,119,125`), e o autor
  declarado é `forrestchang` (`plugin.json:5-7`). Já o repositório está em `multica-ai`. [inferência: foi transferido ou renomeado.]

## 3. Inventário do escopo

### 3.1 Os quatro princípios (`CLAUDE.md:7-61`; o mesmo texto em `SKILL.md:13-67` e no `.mdc:12-66`)

**P1 — Pensar antes de codar** (`CLAUDE.md:7-15`). Lema: não assumir, não esconder confusão, expor tradeoffs.
Antes de implementar:
- declarar as suposições; se houver dúvida, perguntar;
- se o pedido admite várias interpretações, apresentá-las em vez de escolher uma em silêncio;
- se existe um caminho mais simples, dizer e discordar quando couber;
- se algo está obscuro, parar, nomear o que confunde e perguntar.
*Ataca:* suposição errada seguida sem checar, confusão escondida, tradeoff omitido, falta de contestação.

**P2 — Simplicidade primeiro** (`CLAUDE.md:17-27`). Lema: o mínimo de código que resolve, nada especulativo.
- nada de funcionalidade além do pedido; nada de abstração para código de uso único;
- nada de "flexibilidade" ou configuração não pedida; nada de tratamento de erro para cenário impossível;
- se 200 linhas podiam ser 50, reescrever.
Teste: um engenheiro sênior acharia isto complicado demais? (`CLAUDE.md:27`).
*Ataca:* overengineering, abstração inchada, recurso especulativo.

**P3 — Mudanças cirúrgicas** (`CLAUDE.md:29-43`). Lema: mexer só no necessário e limpar só a própria bagunça.
- não "melhorar" código, comentário ou formatação vizinhos; não refatorar o que não está quebrado;
- seguir o estilo existente mesmo preferindo outro; código morto sem relação: mencionar, não apagar;
- órfãos criados pela própria mudança (imports, variáveis, funções): remover; código morto que já existia: só com pedido.
Teste: cada linha alterada tem que se ligar diretamente ao pedido (`CLAUDE.md:43`).
*Ataca:* refatoração de passagem, deriva de estilo, apagar o que não entendeu.

**P4 — Execução guiada por objetivo** (`CLAUDE.md:45-61`). Lema: definir critério de sucesso e repetir até verificar.
- transformar ordens em metas verificáveis: "validar" vira escrever testes de entradas inválidas e fazê-los passar;
  "corrigir o bug" vira escrever um teste que o reproduz e fazê-lo passar; "refatorar" vira testes passando antes e depois;
- em tarefas de vários passos, um plano curto com uma conferência por passo (formato `passo → verify: checagem`, linhas 54-59);
- critério forte deixa o agente iterar sozinho; critério fraco ("fazer funcionar") exige esclarecimento o tempo todo.
O README chama isto de insight principal: dar critério de sucesso em vez de dizer o que fazer (`README.md:132-138`).
*Ataca:* plano vago ("revisar, identificar, melhorar"), entrega sem conferência, laço sem condição de parada.

**Ressalva geral** (`CLAUDE.md:5`, `README.md:163-167`): as diretrizes favorecem cautela em vez de velocidade; em tarefa trivial
(erro de digitação, uma linha óbvia), usar o bom senso.

**Sinais de que funciona** (`README.md:140-147`): diffs com menos mudanças desnecessárias, menos reescritas por complicação,
perguntas de esclarecimento antes da implementação (não depois do erro), PRs limpos sem refatoração de passagem.
São sinais qualitativos: não há métrica nem eval (ver seção 7).

### 3.2 Exemplos de antes e depois (`EXAMPLES.md`)

| # | Princípio | Pedido | Errado | Certo | Linhas |
|---|---|---|---|---|---|
| 1 | P1 | exportar dados de usuários | exporta todos os usuários para um arquivo fixo, com campos escolhidos pelo modelo | lista as dúvidas (escopo e privacidade, forma de entrega, campos, volume), propõe o caminho mais simples e pergunta | 9-55 |
| 2 | P1 | "deixar a busca mais rápida" | cache, índice e async de uma vez, sem perguntar qual "rápido" | 3 interpretações (latência, vazão, percepção), cada uma com abordagem e esforço, e pergunta qual importa | 57-93 |
| 3 | P2 | função de desconto | padrão Strategy com classes abstratas e configuração | uma função de uma linha; complexidade só quando surgir o segundo tipo de desconto | 99-160 |
| 4 | P2 | salvar preferências | gerenciador com cache, validador, merge e notificação | uma função que grava; o resto "quando precisar" | 162-221 |
| 5 | P3 | bug de e-mail vazio | conserta e também "melhora" a validação de e-mail, cria validação de usuário, troca comentários e põe docstring | só as linhas do bug | 227-291 |
| 6 | P3 | adicionar logging | troca aspas, põe type hints e docstring, muda a lógica do retorno | só as linhas de log, no estilo existente | 293-366 |
| 7 | P4 | "consertar a autenticação" | plano genérico em 4 passos sem critério | pede o sintoma e, para um sintoma concreto, um plano em que cada passo tem uma conferência (teste falha, depois passa, bordas, regressão) | 372-411 |
| 8 | P4 | limitar taxa da API | 300 linhas com Redis, estratégias e monitoramento de uma vez | 4 incrementos, cada um com teste e checagem manual, cada um implantável | 413-451 |
| 9 | P4 | ordenação quebra com notas iguais | muda a ordenação sem reproduzir | primeiro um teste que reproduz, depois a correção | 454-494 |

A tabela de antipadrões (`EXAMPLES.md:498-505`) resume um por princípio. A conclusão (`EXAMPLES.md:507-522`) diz que os exemplos
complicados não estão errados em si: seguem padrões conhecidos. O erro é de **momento**: a complexidade entra antes de ser necessária.

**Falhas nos próprios exemplos** [lido + inferência], úteis como alerta para o Armes:
- **Exemplo 9 (teste que não discrimina).** O teste "que reproduz" só confere as notas (`EXAMPLES.md:482-484`), não a ordem
  dos nomes empatados. Como o `sorted` do Python é estável e determinístico [inferência sobre a linguagem], esse teste
  provavelmente passaria antes da correção. Ou seja, o exemplo de critério forte tem um critério fraco. É exatamente o modo de
  falha que o bench do Armes mediu: testes escritos pelo agente pegaram 0 de 8 defeitos (`C:/Users/breno/Projects/armes/docs/DESENHO-VERIFICADORES.md:20`).
- **Exemplo 2 (números inventados).** A resposta "certa" afirma a latência atual (~500 ms) e dá esforço em horas
  (`EXAMPLES.md:79-91`) sem ter medido nada. Num harness, isso é slop: número que parece medido e não foi.
- **Exemplo 1 (quatro perguntas de uma vez).** A resposta modelo faz quatro perguntas numa mensagem (`EXAMPLES.md:43-49`).
  Isso contraria a decisão 3 do dono (uma pergunta por vez, só o que muda o produto).

## 4. Fluxo de desenvolvimento que ele sugere e as decisões humanas

Não há fluxo imposto: não existem fases, cartões nem portões. O fluxo implícito é:
1. ler o pedido e listar suposições e interpretações → **decisão humana**: responder às perguntas ou escolher a interpretação;
2. propor o caminho mais simples (e discordar, se for o caso) → **decisão humana**: aceitar ou pedir mais;
3. transformar o pedido em critério verificável e num plano curto com uma conferência por passo → **decisão humana**
   implícita: confirmar o plano (o exemplo 8 termina perguntando se pode começar pelo passo 1, `EXAMPLES.md:451`);
4. implementar de forma cirúrgica, no estilo existente;
5. repetir até as conferências passarem; código morto sem relação é só mencionado, para o humano decidir.

Tudo depende de o modelo seguir o texto. Nada força as perguntas, o critério ou o escopo do diff.

## 5. Economia e eficiência

- **Tokens.** Uns 600 tokens fixos por pedido na forma `CLAUDE.md` ou `.mdc`. Na forma skill, só a descrição (uma frase, `SKILL.md:3`)
  fica sempre no contexto e o corpo entra sob demanda: é progressive disclosure, mas de um corpo pequeno.
- **Cache.** Por ser texto estático no começo do contexto, não quebra o cache de prefixo [inferência]. O custo é de atenção, não de dinheiro.
- **Economia indireta prometida.** Menos retrabalho (menos reescrita e menos refatoração de passagem). Não há medição.
- **Contrapeso.** A ressalva "cautela antes de velocidade" (`CLAUDE.md:5`) aumenta perguntas e conferências. A única válvula é
  "tarefa trivial: usar o bom senso" (`README.md:165`), sem critério do que é trivial.
- Não fala de escolha de modelo, limite de turnos nem orçamento.

## 6. Qualidade e verificação

| Problema | Como o repositório tenta evitar | Força real |
|---|---|---|
| Suposição errada, alucinação de requisito | P1: declarar suposições, apresentar interpretações, perguntar | fraca: depende do modelo obedecer |
| AI slop de código (abstração inchada, recurso especulativo) | P2 + exemplos 3 e 4 | fraca: "engenheiro sênior acharia complicado?" é subjetivo |
| Inconsistência e deriva de estilo | P3: seguir o estilo existente; exemplo 6 | fraca, mas é verificável por máquina (diff) |
| Erro de continuidade (mexer no que não entendeu) | P3: só linhas ligadas ao pedido; mencionar código morto, não apagar | fraca no texto; forte se o diff for checado |
| Entrega incompleta | P4: critério verificável e iteração até passar | média: só vale se o critério for bom (o exemplo 9 mostra que nem sempre é) |

Não há verificador, revisor, hook de parada nem checagem automática. A verificação é a autodisciplina do próprio agente.

## 7. Evidências de efeito

- **Não há eval, benchmark nem número.** A seção sobre saber se está funcionando (`README.md:140-147`) lista sinais esperados, sem medição.
- A base é a autoridade de uma postagem de Karpathy (`README.md:7,13-19,134-136`), não um experimento.
- **O que o Armes já mediu e se aplica aqui** [lido]:
  - regras em prosa no prompt geral não saíram do ruído em 4 tentativas (v7, v8, v13, v15) (`C:/Users/breno/Projects/armes/README.md:61`);
  - regras nas descrições das ferramentas: de 57% para 70%, com +10% de custo (mesma linha). Mas `docs/ESTUDOS-ANALISE.md:17`
    lembra que regra em descrição de ferramenta também disputa atenção (caso da v12). Então cada regra nova em descrição tem
    que entrar como variante medida, não por padrão;
  - no artigo AHE, mexer só no prompt regrediu 2,3 pontos, e os ganhos não se somam (`docs/ESTUDOS-ANALISE.md:12`);
  - regra de parada em código pega o erro grosseiro, não o sutil (`docs/DESENHO-VERIFICADORES.md:19`);
  - testes escritos pelo agente pegaram 0 de 8 defeitos, e o juiz LLM reprovou 58% das soluções certas (`docs/DESENHO-VERIFICADORES.md:20`).
- **Conclusão** [inferência forte]: colar o `CLAUDE.md` no prompt do Armes deve ter efeito perto de zero ou negativo.
  O valor do repositório está na **taxonomia** (quatro vícios bem nomeados, com testes de aceitação claros) e nos **exemplos**
  como casos de teste, não no texto como instrução.

## 8. O que trazer para o Armes

Princípio de adaptação: cada princípio vira (a) um **campo estruturado** numa ferramenta (validado em código),
(b) uma **checagem determinística** do núcleo, ou (c) uma **regra curta na descrição de uma ferramenta**, medida como variante.
Prosa no prompt geral fica de fora.

### 8.1 Onde os princípios já aparecem no Armes e onde faltam

| Princípio | Já existe | Falta |
|---|---|---|
| P1 suposições e perguntas | Designer: uma pergunta por vez, 2 a 4 opções, recomendação com o porquê (`bancadas/front-end/bancada.yaml:111-113`). `perguntar` exige que `recomendada` seja uma das opções (`src/projects/fases.ts:345-346`) e encerra a execução (`fases.ts:379`). O modelo do plano proíbe seção inventada e manda marcar "a definir" (`bancadas/front-end/modelo-plano.md:4-5`), e tem as seções Decisões e Pendências (`modelo-plano.md:61-65`). O chefe conhece decisões e pendências (`src/projects/chefe.ts:44-45`). | Não existe o conceito de **suposição**: nenhuma ocorrência em `src/`, `bancadas/`, `tecnicas/` ou `workflows/` [busca por "suposi"]. `perguntar` só existe nas bancadas com fases (`src/projects/manager.ts:1002`): API, banco, publicação etc. e o Planner do `TAREFA:` não têm pergunta estruturada. O plano do Planner pede objetivo, decisões, passos e riscos, mas não suposições (`workflows/plan-and-build.yaml:23-24`). Não há distinção entre pergunta de produto e decisão técnica. |
| P2 simplicidade | infra-front: o nível que basta, sem exagero (`bancada.yaml:138-139`). Implementador: não antecipar a fase seguinte (`bancada.yaml:152-153`). Cartão ECC 08: código morto e abstração vazia bloqueiam merge (`bancadas/ecc/skills/08-code-review-anti-slop.md`, "Proibições", item 4). | Nenhuma checagem objetiva: dependência nova não pedida, arquivo novo fora do foco, símbolo exportado sem uso. O guia de design tem lista de slop visual (`bancadas/front-end/guias/design-verificacao.md:6-24`), mas não há uma lista equivalente para **código**. |
| P3 cirúrgico | `gravarEm` vira `writePaths` e o núcleo nega escrita fora dele (`src/agent/permissions.ts:784`). `foco` da tarefa diz o que fazer e o que não fazer (`fases.ts:419`; `guias/implementacao.md:8`). Na rodada de correção, corrigir só os pontos do parecer (`fases.ts:304`). O Commander já recusa arquivos fora do escopo de cada ramo na junção (`src/commander/multi.ts:160-166`). | `arquivos` da tarefa é opcional e só informativo (`fases.ts:300,420,445`). **`diffSnapshot` existe e está testado, mas o app não usa**: só aparece em `test/git-snapshot.test.ts`; `onBenchEnd` já tem o snapshot de antes e só chama `sameTree` (`src/projects/manager.ts:1967-1972`). Nenhuma checagem de deriva de estilo, de comentário apagado ou de órfão criado pelo diff. |
| P4 critério verificável | `verifyBeforeStop`, `verifyResult` e `requireOwnCheck` no laço (`src/agent/loop.ts:57-64,285-295`). Técnica `verificar-antes-de-parar` (`tecnicas/verificar-antes-de-parar/tecnica.yaml`). Implementador só encerra com testes passando (`bancada.yaml:155`). O verificador da API escreve testes próprios em `.scratch/` (`bancadas/api/bancada.yaml:142-143`). Verificador de design com formato fixo de VEREDITO (`bancada.yaml:169-175`; `fases.ts:129-134`). | `TarefaFase` não tem critério de sucesso (`fases.ts:25-34`), e o esquema de `definir_tarefas` também não (`fases.ts:411-423`). As fases de implementação não têm `entrega` (`bancada.yaml:66-93`). O plano do Planner não tem uma conferência por passo. Quando o `check` esgota as tentativas, o nó termina `ok` assim mesmo (`docs/DESENHO-VERIFICADORES.md:22`). |

Inconsistências encontradas no Armes, no escopo destes princípios:
- O prompt do implementador do front-end diz para não gravar fora de `src/`, `app/`, `public/`, `test/` e `plano/` (`bancada.yaml:156`),
  mas o `gravarEm` também libera `index.html` e `package.json` (`bancada.yaml:148`), e o app ainda soma `artefatos/**` (`manager.ts:2629`).
  A regra em prosa e a regra em código dizem coisas diferentes. O que vale é a de código, então a frase do prompt pode sair ou ser gerada do `gravarEm`.
- O cartão ECC 08 trata código morto como bloqueio (item 4), e o P3 manda não apagar código morto que já existia.
  Para conciliar: o revisor só cobra código morto **criado pelo diff** e só menciona o que já existia.
- O P2 manda não tratar erro de cenário impossível, e o implementador e o cartão 06 exigem estados de carregando, vazio e erro
  (`bancada.yaml:154-155`). Não há conflito real (são estados reais), mas uma regra de "simplicidade" mal escrita pode fazer o
  modelo cortar validação na fronteira. Qualquer texto novo tem que deixar claro que a fronteira (entrada do usuário, rede, banco) sempre valida.

### 8.2 Propostas concretas (em ordem de custo/benefício)

**A. Verificador de escopo do diff (P3 + P2), custo zero de modelo** — *alta prioridade*
- **Forma.** Ao fim de cada passo de autor (e de cada execução de bancada sem fases), chamar `diffSnapshot(dir, antes)` e calcular:
  1. arquivos alterados fora de `tarefa.arquivos ∪ plano/**` (quando a tarefa declara arquivos) → "fora do foco";
  2. dependências novas em `package.json` (comparar `dependencies` e `devDependencies` antes e depois) → "dependência não pedida";
  3. hunks só de formatação (mudam no diff normal e somem com espaço ignorado, ou só trocam aspas) → "deriva de estilo";
  4. linhas de comentário apagadas em hunks que não mudam código → "comentário removido";
  5. tamanho do diff (linhas adicionadas) contra a mediana das tarefas da mesma fase → só um sinal, não reprova.
- **Onde.** Uma função pura nova (por exemplo `src/core/loop/escopo.ts`, ao lado de `protect.ts`) e a chamada em
  `ProjectManager.onBenchEnd` (`src/projects/manager.ts:1963`), que já tem o snapshot `antes`. Para o agente corrigir antes de parar,
  ligar no gancho `review` do laço (`src/agent/loop.ts:296`, o mesmo de `runCheck` em `src/core/session.ts:1105`), com no máximo
  1 devolução: o agente desfaz ou justifica numa linha. O resultado aparece no cartão da fase e no `TarefaFase.parecer`.
- **Arquivos.** `src/projects/manager.ts`, `src/projects/fases.ts` (o estado ganha `escopo?: {...}`), um módulo novo em `src/core/loop/`
  e uma técnica `tecnicas/escopo-do-diff/tecnica.yaml` (tipo `verificador`, `src/tecnicas/registry.ts:174`) para entrar versionada e medida.
- **Custo.** Um `git diff` no repositório sombra por passo (centenas de ms); zero token. Se devolver o turno ao agente, custa uma rodada a mais quando houver violação.
- **Como medir.** No bench: variante v17 + escopo contra v17, com taxa de acerto, custo e arquivos fora do foco por tarefa.
  Atenção: precisa de tarefas sobre código já existente (brownfield) [inferência: o bench atual parece ser de tarefas do zero,
  não conferido]. No app: número de "Pedir ajuste" por fase e de restaurações de snapshot.
- **Cuidado.** Formatador automático do projeto (Prettier num hook) gera deriva de estilo falsa: desligar o item 3 quando houver formatador configurado.

**B. Critério de sucesso obrigatório em `definir_tarefas` (P4)** — *alta prioridade*
- **Forma.** Cada tarefa ganha `criterio` (obrigatório: o que tem que ser verdade quando terminar, observável) e `comando`
  (opcional: a conferência executável, como teste, build ou script). Em implementação, `arquivos` passa a ser obrigatório
  (pode ser glob). A validação em código (`fases.ts:435-447`) recusa critério vazio ou vago com uma lista curta de expressões
  ("funcionar", "ficar bom", "melhorar") e devolve o erro ao agente, que é o mecanismo que já existe.
- **Onde.** `src/projects/fases.ts` (`TarefaFase`, esquema e validação de `definir_tarefas`, e `pedidoDoPasso`, que já mostra
  `Tarefa/Foco/Arquivos` em `fases.ts:300` e passa a mostrar `Critério`); `bancadas/front-end/guias/implementacao.md:6-10`
  (como escrever critério); `modelo-plano.md:87-97` (cada tarefa com o seu critério); a definição da fase pode ganhar `entrega`
  nas fases de implementação.
- **O gate é executável e independente.** O `comando` vira o `check` do nó (`src/core/session.ts:1105`, `runCheck`). O verificador
  recebe a lista de critérios e responde critério por critério, atendido ou não, com a evidência. Esgotado o `check`, o cartão
  mostra "critério não atendido" em vez de seguir em silêncio (corrige o problema de `docs/DESENHO-VERIFICADORES.md:22`).
  Teste escrito pelo próprio autor vale como disciplina de TDD, **não como prova** (0 de 8, `DESENHO-VERIFICADORES.md:20`).
- **Revisão humana do critério.** As tarefas com critério aparecem no cartão da fase Resumo, antes da implementação. É ali que o
  usuário pega um critério fraco como o do exemplo 9.
- **Custo.** Alguns tokens a mais por tarefa no pedido; rodar o `comando` (local). Sem chamada extra de modelo.
- **Como medir.** Porcentagem de tarefas com `comando`, taxa de rodadas de correção do verificador por tarefa, e acerto final
  das fases de implementação antes e depois.

**C. Suposições visíveis (P1 + decisão 3)** — *alta prioridade*
- **Forma.** Uma ferramenta `registrar_suposicao` (ou um campo `suposicoes` em `concluir_fase`) com `{texto, porque, reversivel}`.
  A **descrição da ferramenta** carrega a regra que distingue pergunta de suposição: se a escolha muda o que o usuário vê ou faz
  no produto, usar `perguntar`; se é decisão técnica menor, decidir, registrar a suposição e seguir. As suposições ficam no estado
  da bancada e numa seção nova "Suposições" do plano, aparecem no cartão da fase com um botão para revisar, e entram no resumo do
  chefe (`src/projects/chefe.ts:30-53` ganha `suposicoes`), para o chat global também ver.
- **`perguntar` mais rígido.** Novo campo obrigatório `porque` (por que isto muda o produto) e `recomendada` obrigatória
  (hoje é opcional, `fases.ts:345`). Opções podem ganhar um tradeoff curto, como no exemplo 2 (`EXAMPLES.md:73-92`), sem
  inventar números: só citar número que foi medido. Continua uma pergunta por chamada (a ferramenta já encerra a execução).
- **Estender a quem não tem.** `perguntar` e `registrar_suposicao` para as bancadas sem fases (hoje só nas com fases, `manager.ts:1002`)
  e um espaço de suposições no plano do Planner (`workflows/plan-and-build.yaml:23-24`: objetivo, suposições, passos com conferência, riscos).
- **Arquivos.** `src/projects/fases.ts`, `src/projects/manager.ts` (ganchos `cbDaFase`, `manager.ts:1571-1598`), `src/projects/chefe.ts`,
  `bancadas/front-end/modelo-plano.md`, `workflows/plan-and-build.yaml`, a UI do cartão [não conferido onde fica o componente].
- **Custo.** Uma ferramenta a mais no esquema (texto estável, não quebra o cache) e alguns tokens por suposição.
- **Como medir.** Perguntas por fase (deve cair), porcentagem de suposições que o usuário reverte (alta = o agente está
  decidindo o que devia perguntar), respostas do tipo "tanto faz" (indica pergunta técnica que devia ter virado suposição),
  e "Pedir ajuste" por fase.

**D. Regras curtas nas descrições de `edit_file` e `write_file` (P3 + P2), como variante medida** — *média prioridade*
- **Forma.** Em `RICH` (`src/agent/profile.ts:40-46`): `edit_file` ganha algo como "mexa só nas linhas da tarefa; mantenha o
  estilo do arquivo; não reformate nem reescreva comentários vizinhos"; `write_file`, algo como "arquivo novo só se a tarefa
  pede; nada de camada ou abstração para uso único".
- **Por que na ferramenta.** É onde o Armes mediu ganho (+13 pontos). Mas, pelo alerta da v12, entra como **perfil novo**
  (`tecnicas/ferramentas-ricas` v2 ou `perfil-v20`) medido contra a v17 antes de virar padrão: o próprio `tecnicas/perfil-v17/tecnica.yaml` prevê isso.
- **Custo.** Umas 40 palavras fixas no prefixo (cache).
- **Como medir.** Bench v17 contra v17 + descrições, com acerto, custo, linhas por diff e arquivos fora do foco (usando o A como instrumento).

**E. Órfãos criados pelo diff (P3), determinístico** — *média prioridade*
- **Forma.** Se o projeto tem `tsconfig`/ESLint, rodar a checagem de não usados só nos arquivos do diff e reportar só os
  símbolos não usados que estão em linhas adicionadas: são órfãos criados pela mudança. O que já existia, só mencionar.
  Com o mapa de código nativo em TS (decisão 1), dá para achar **exportação nova sem nenhuma referência** (abstração especulativa, P2).
- **Onde.** Junto do A (`src/core/loop/escopo.ts`); usa o mapa de código quando ele existir.
- **Custo.** Um `tsc --noEmit` ou ESLint local por passo (segundos). Zero token.

**F. Guia de verificação de código (lista de slop de código) para o verificador e o revisor** — *média prioridade*
- **Forma.** `bancadas/<compartilhado>/guias/codigo-verificacao.md`, no molde de `design-verificacao.md`: cada item verificável
  olhando o **diff**, com o exemplo errado reescrito em TS. Itens: abstração de uso único, parâmetro ou configuração não pedidos,
  tratamento de erro para o impossível (sem cortar a validação na fronteira), refatoração de passagem, deriva de estilo,
  comentário vizinho reescrito, docstring ou tipo acrescentados fora do pedido, órfão deixado, número inventado em texto ou
  comentário. O formato de parecer exige `[arquivo:linha] problema → correção` e um contraexemplo, como o cartão 08.
- **Por que no verificador, não no autor.** Para o autor, é prosa que não mediu ganho. Para o verificador, é checklist de
  conferência: dá critério concreto ao juiz, que é exatamente o que faltava no juiz que reprovou 58% das certas.
  Mesmo assim, nas fases sem verificação forte, o parecer dele é **consultivo** (vai para o cartão) e não reprova sozinho;
  o portão automático é o A, o B e o E.
- **Arquivos.** O guia novo; `guias:` das fases de implementação em `bancadas/front-end/bancada.yaml:66-93`; os prompts do
  `revisor` e do `verificador` das bancadas finas (`bancadas/api/bancada.yaml:137-148`, `banco-de-dados/bancada.yaml:177-181`).
- **Custo.** Tokens do guia no contexto do verificador (uns 2 a 3 mil caracteres), só quando ele roda.

**G. Exemplos do repositório como casos do bench (P1-P4)** — *baixa prioridade, alto valor de medição*
- **Forma.** Transformar os exemplos 3, 4, 5, 6 e 9 em tarefas do bench sobre código já existente, em TS, com oráculo
  determinístico: o diff não pode tocar nas linhas X, não pode criar classe, tem que manter as aspas simples, e o teste
  que reproduz tem que falhar antes da correção (o contrário do exemplo 9 original).
- **Onde.** `bench/` [não conferi a estrutura de tarefas].
- **Custo.** O de rodar o bench (com orçamento autorizado pelo dono, como pede `HANDOFF-ANTIGRAVITY.md:45`).

### 8.3 Como estes princípios entram nos três níveis de verificação (decisão 2)

Proposta para a parte que é deste escopo (a pergunta do nível é feita pelo chefe ao iniciar a primeira bancada do projeto,
com recomendação; vale para o projeto e pode ser trocada por bancada, guardada na instância projeto × bancada):

| Checagem | Econômica | Equilibrada | Forte |
|---|---|---|---|
| A escopo do diff (arquivos, dependências, estilo, comentários) | sim, só informa no cartão | sim, devolve 1 vez ao agente | sim, devolve 1 vez e bloqueia o cartão de aprovação até justificar |
| B critério obrigatório e `comando` como `check` | sim | sim | sim, e o verificador também escreve testes próprios em `.scratch/` contra o critério (padrão da API) |
| C suposições visíveis | sim | sim | sim, e o verificador confere se alguma suposição na verdade muda o produto |
| E órfãos e exportação sem uso | sim, se houver tsc/ESLint | sim | sim |
| F verificador LLM com o guia de código | não | nas fases com `verificar: true`, 1 rodada de correção | em toda tarefa, até `MAX_RODADAS` (2) |

A coluna Econômica usa só checagens de custo zero de token. É coerente com o que o bench mostrou: código pega o erro grosseiro
barato, e o LLM caro deve ficar onde o usuário escolheu pagar.

### 8.4 O que NÃO trazer

| Não trazer | Por quê |
|---|---|
| Colar o `CLAUDE.md` (ou a skill) no system prompt do chefe, das bancadas ou do Planner | Prosa no prompt geral não mediu ganho em 4 tentativas (`README.md:61` do Armes), e só prompt regrediu no AHE. Gasta atenção e tokens fixos. |
| A ressalva "cautela antes de velocidade" como regra global | Conflita com a economia, que é a origem do projeto. Quem escolhe o rigor é o usuário, pelo nível de verificação. |
| "Se estiver em dúvida, pergunte" sem filtro | Contraria a decisão 3: o resultado é um questionário técnico. O filtro é "muda o produto? pergunta; senão, suposição visível". |
| O formato do exemplo 1 (várias perguntas numa mensagem) | Contraria "uma por vez"; a ferramenta `perguntar` já impõe uma. |
| Juiz LLM que reprova sozinho por "complicado demais" | É subjetivo; o histórico é de 58% de falsos rejeites. Simplicidade entra como sinal (A5, E) e parecer consultivo (F). |
| Laço automático de reescrever se 200 linhas podiam ser 50 | Custa rodadas sem critério objetivo; fica como item do revisor, com contraexemplo. |
| Teste que o autor escreve como prova de que acabou | Pegou 0 de 8 defeitos. Serve como disciplina; a prova é o `comando`, o verificador independente ou o humano. |
| Plugin, marketplace e regra do Cursor | O Armes não é plugin do Claude Code e tem o próprio laço; não há o que reaproveitar no mecanismo. |
| Três cópias do mesmo texto sincronizadas à mão | O próprio repositório já diverge. No Armes, a regra mora num lugar (a ferramenta, o validador ou a técnica versionada). |

## 9. Riscos e antipadrões

1. **Perguntar demais ou de menos.** P1 empurra para perguntar; a decisão 3 para decidir. Sem o campo `porque` e as métricas
   de C, o agente pode virar questionário, ou esconder decisões de produto como suposição. Mitigação: medir a taxa de suposições
   revertidas e de respostas "tanto faz"; no nível Forte, o verificador revisa as suposições.
2. **Simplicidade que vira descuido.** "Nada de tratamento de erro para o impossível" pode cortar validação na fronteira,
   estados de erro e segurança (BOLA na API). O texto de qualquer regra tem que proteger a fronteira explicitamente.
3. **Cirúrgico que impede o necessário.** Às vezes a tarefa exige refatorar. Mitigação: o A permite justificar numa linha, e o
   `foco`/`arquivos` da tarefa pode declarar a refatoração.
4. **Critério que o agente consegue burlar.** O agente pode escrever critérios fáceis para passar (como o exemplo 9). Mitigação:
   o humano aprova as tarefas e critérios no cartão do Resumo; no Forte, testes do verificador independente.
5. **Laço sem fim ou caro.** "Repetir até verificar" precisa de teto: `verifyBeforeStop`, `MAX_RODADAS` e `MAX_RETOMADAS` já existem
   (`src/agent/profile.ts:26`, `fases.ts:19,60`); o A soma no máximo 1 devolução.
6. **Não aditividade.** Regras em vários lugares (descrição + guia + verificador) podem empurrar para a mesma checagem e gastar
   turnos em rechecagem (AHE). Mitigação: cada peça é uma técnica separada, medida sozinha e depois em conjunto.
7. **Falsos positivos de estilo.** Formatador do projeto, fim de linha (CRLF no Windows) e BOM geram diffs de formatação que não
   são do agente. O A precisa normalizar o fim de linha e reconhecer o formatador.
8. **Números inventados** (exemplo 2). Proibir número não medido em `perguntar` e nos resumos, e o guia F tem esse item.

## 10. Licença e cuidados para adaptar

- **Licença declarada: MIT**, em três lugares: `README.md:169-171`, `.claude-plugin/plugin.json:8` e o frontmatter do skill
  (`SKILL.md:4`). O `README.zh.md:169-171` também diz MIT.
- **Não há arquivo `LICENSE` na raiz** [lido: a listagem não tem]. Então não há o aviso de copyright com o nome do titular e o ano,
  que a MIT pede para acompanhar cópias substanciais. O autor declarado é `forrestchang` (`plugin.json:5-7`, `marketplace.json:4-6`).
- **Conteúdo de terceiros nas citações.** As frases entre aspas no README são da postagem de Karpathy no X, não do autor do repositório;
  a MIT do repositório não cobre esse texto [inferência]. Não copiar as citações.
- **Como adaptar com segurança.**
  1. Não copiar texto: as ideias (quatro vícios, testes de aceitação) não são protegidas. Reescrever em português, nas formas
     estruturadas da seção 8 (campos, validadores, checagens), e reescrever os exemplos em TS com código próprio.
  2. Registrar a origem na técnica (`tecnica.yaml`, campos `autor`/`fonte`) e, se algum trecho for adaptado de perto, incluir um
     aviso de atribuição ("baseado em andrej-karpathy-skills, MIT, forrestchang"), como o Armes já faz com `bancadas/ecc/LICENSE`.
  3. Política de execução zero: não há nada executável no repositório, então o risco é só de texto. Mesmo assim, o conteúdo entra
     como técnica importada, marcada como tal, e só é promovida depois de medida e com aprovação humana.
