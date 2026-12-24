# Cinco níveis no Armes: o que o repositório já tem e o que falta

Leitura de `C:/Users/breno/Projects/armes` em 24/12/2026 (commit `4ccad7e` mais mudanças não commitadas; `src/conversa/` e `agentes/` ainda não estão no git). Nada foi executado nem editado. Sem pesquisa web.

Marcas: **[código]** lido no código; **[medido]** número de medição já existente no repositório; **[inferência]** conclusão minha, não conferida rodando. Caminhos relativos à raiz do repositório.

## 1. Resposta curta

1. A base serve: principal com todas as ferramentas, `delegar`/`entregar`, tetos, paralelo, portões, revisão automática, conselho, reserva e registro por agente. **Falta um perfil por mensagem que ajuste tudo isso junto.** Hoje tetos e estratégia são constantes, iguais para qualquer escolha.
2. O seletor atual muda só **modelo e esforço do principal**. Não alcança especialistas, tetos, paralelismo nem verificação.
3. **Dois Implementadores não rodam em paralelo.** A trava compara as áreas fixas do arquivo do especialista, não os arquivos da tarefa. O prompt promete "um especialista por parte, em paralelo", mas o código põe em fila.
4. **Não há worktree nem cópia isolada.** Todos trabalham na mesma pasta, e a área de gravação não vale para o `bash`.
5. **O teto de custo dos especialistas não é rígido.** É conferido antes de começar e não reserva o gasto dos que já estão rodando.
6. **Uma execução interrompida não é retomada** no chat simples. O laço tem checkpoint; a conversa não o usa.
7. As medições próprias não mostram ganho de acerto com vários agentes. Mostram ganho com esforço médio e com subir de modelo **quando o verificador é bom**.

## 2. O que existe, peça por peça

### 2.1 Tetos e laço

| Limite | Valor | Onde |
|---|---|---|
| Delegações por mensagem | 8 | `src/conversa/conversa.ts:122` |
| Mesma tarefa, mesmo especialista | 2 | `conversa.ts:123` |
| Custo somado dos especialistas | US$ 3 | `conversa.ts:124` |
| Falhas até desligar o especialista na conversa | 2 | `conversa.ts:125`, `1005-1012` |
| Turnos do principal | 60 | `conversa.ts:126` |
| Devoluções por portão | 2 | `conversa.ts:127` |
| Custo do principal por mensagem | US$ 2 (`stop.chat.maxUsd`), ou o limite de Configurações | `armes.config.yaml` (bloco `stop.chat`), `src/projects/manager.ts:1694-1697`, `src/core/config.ts:97-104` |
| Custo do projeto | opcional; conferido só ao enviar mensagem | `manager.ts:2872-2877`, `4510` |

- `TETOS` é um objeto global, lido direto em cada ponto. Não passa pelo anfitrião nem pela mensagem. [código]
- `runAgentLoop` já recebe por execução `maxTurns`, `maxUsd`, `verifyBeforeStop`, `verifyResult`, `requireOwnCheck`, `showBudget`, `parallelTools`, `resume` e `onCheckpoint` (`src/agent/loop.ts:41-125`). Dá para variar por nível sem mexer no laço.
- O gasto é conferido **antes** de cada turno (`loop.ts:267`): o último turno pode passar do teto.
- **Não há limite de tempo** no chat simples. `stop.chat.maxSeconds: 600` existe na config, mas `src/conversa/` não lê esse campo. [código: busca sem resultado]

### 2.2 Especialistas (`agentes/*.md`)

| Especialista | Modelo / reserva | Teto US$ | Turnos | Grava em |
|---|---|---|---|---|
| explorador | leve / nenhuma | 0,15 | 25 | nada |
| implementador | médio / leve | 0,60 | 40 | `src`, `test`, `app`, `public`, `openapi`, `index.html`, `package.json` |
| revisor-codigo | médio / `openai/o3` | 0,40 | 25 | nada |
| designer | pesado / médio | 1,20 | 50 | `plano`, `artefatos`, `referencias` |
| verificador-design | `openai/o3` / pesado | 0,50 | 20 | nada |
| produto (conversa direta) | médio / leve | 0,80 | 60 | `plano` |
| api | médio / leve | 0,80 | 45 | `openapi`, `src`, `test`, `package.json` |
| banco-de-dados | médio / leve | 0,60 | 40 | `db`, `src/db`, `migrations`, ..., `test`, `package.json` |
| hardware (só projeto de hardware) | médio / leve | 0,60 | 35 | `hw`, `plano/hardware.md` |
| firmware (só projeto de hardware) | médio / leve | 0,60 | 40 | `fw`, `firmware`, `test` |

- O formato aceita modelo, reserva, ferramentas, áreas, skills, MCP, tetos e tipos de projeto (`src/conversa/especialistas.ts:16-41`). **Não aceita `esforco`** nem valores por nível.
- `delegar` não tem campo de modelo, esforço, teto ou arquivos permitidos (`src/conversa/entrega.ts:60-77`).
- Um só nível de profundidade: o especialista não recebe `delegar` (`conversa.ts:856`).
- Não existe pesquisador web.
- O arquivo do usuário sobrepõe o do Armes (`especialistas.ts:132-147`), então o nível precisa conviver com especialistas personalizados.

### 2.3 Entrega, conferências e níveis de verificação

- O pedido exige `tarefa` e `pronto_quando`. `ok` de quem gravou sem evidência válida volta uma vez. A evidência é comparada com os comandos rodados (`entrega.ts:83-136`, `conversa.ts:923-933`). A comparação confere que o comando **rodou**, não que passou nem que o resultado citado é verdadeiro (`entrega.ts:117-126`).
- Fim da mensagem (`conversa.ts:619-658`):

| Nível | O que roda |
|---|---|
| Econômica | portões do diff: segredo, integridade dos testes, slop duro |
| Equilibrada (padrão, `manager.ts:1658`) | mais tipos e testes do projeto |
| Forte | mais o Revisor automático, **uma vez por mensagem**; conselho se `chefe.conselho` estiver ligado |

- Depois que o principal corrige o que o Revisor achou, portões e testes rodam de novo, mas **não há segunda revisão** (`conversa.ts:642-645`).
- O Verificador de design **não** é chamado pelo código, embora o plano o citasse para o Forte. Só roda se o principal o chamar.
- As revisões automáticas não contam no limite de 8 delegações nem são barradas pelo teto de US$ 3 (`conversa.ts:756`), mas o gasto delas é somado (`784`).
- **Conselho:** o mesmo Revisor roda duas vezes em paralelo, a segunda forçando o modelo de reserva (`conversa.ts:648-651`, `871`). Fora do catálogo do provedor, um modelo explícito é trocado em silêncio pelo do nível médio (`src/ajustes/index.ts:155-169`, `especialistas.ts:54-56`). No perfil `anthropic`, `openai/o3` não está na tabela, então **os dois revisores tenderiam a ser o mesmo Sonnet**. [inferência a partir do código]

### 2.4 Modelos, esforço e o seletor

Caminho: `model-menu.js` → `global-chat.js:182` → `core-link.js:628-639` → `server.ts:468` → `manager.send` (`4509-4546`) → `Conversa.enviar` (`conversa.ts:324`) → driver do principal (`430`).

- A escolha fica no aparelho, por projeto (`localStorage`, chave `armes.chat.modelo.<id>`), e não no banco. O esforço padrão da tela é `medium`; sem escolha enviada, vale o da config, `low` no nível médio.
- Só o principal recebe modelo e esforço: `src/conversa/projeto.ts:81` filtra por `papel === "chefe"`. O esforço do especialista vem do tier: leve `minimal`, médio `low`, pesado `high` (`armes.config.yaml`). **Hoje o Revisor roda em `low`.**
- Esforços aceitos: `minimal, low, medium, high` (`conversa.ts:57`, `src/core/types.ts:247`). A biblioteca pi-ai 1.7.0 instalada já lista `xhigh` e `max` para Opus, Sonnet e Haiku 5.5, e **não** aceita `minimal` neles (sobe para `low`): `node_modules/@earendil-works/pi-ai/dist/providers/data/{openrouter,anthropic}.json` e `dist/models.js:729`.
- **O nível "leve" ativo não é Haiku.** O provedor padrão é `openrouter`, cujo leve é `deepseek/deepseek-v4.1-flash`. Haiku é o leve só nos perfis `anthropic` e `claude-cli`.
- `claude-cli` não roda agentes com ferramentas no app (`src/core/llm.ts:204-223`).
- **Precedência:** o modelo por papel definido em Configurações vence o tier do arquivo do especialista (`ajustes/index.ts:167-169`). É preciso decidir quem vence quando houver nível.
- Uma mensagem na fila não guarda a própria escolha: `this.escolha` é da conversa (`conversa.ts:280`, `324`). O nível teria de ficar em cada `Mensagem`.
- Id desconhecido pela biblioteca fica com custo zero no catálogo dela (`src/providers/pi.ts:231-236`), e o teto deixa de contar se nem o provedor nem a tabela derem o custo.

Preços de tabela, por milhão de tokens (entrada/saída): Opus 5.5 4/20; Sonnet 5.5 2/10; Haiku 5.5 0,10/0,50 até 100 mil tokens de prompt e 0,50/2,50 acima; DeepSeek v4.1 flash 0,05/0,20 (`src/providers/pricing.yaml`).

### 2.5 Peças do fluxo antigo que dá para reaproveitar

| Peça | Onde | Uso possível | Observação |
|---|---|---|---|
| Cascata leve→médio→pesado, com repasse do que falhou | `src/commander/cascade.ts:59-93` | subir o modelo quando os testes falham | genérica; usada em `src/core/session.ts:1589` |
| Dividir, rodar ramos, juntar, verificar, reparar | `src/commander/multi.ts:102-183` | nível mais pesado | arquivos com dono, máx. 4 ramos, junção por mapa de arquivos; só bench e teste a usam. Conflito é detectado, não resolvido |
| Grafo com ramos paralelos, junção e orçamento por ramo | `src/core/graph/types.ts:84-110` | checkpoint e orçamento | congelado pelo plano; não recomendo ressuscitar inteiro |
| Checkpoint e retomada | `src/core/session.ts:683-739`, `src/core/store.ts:248` | modelo para retomar execuções longas | só no fluxo antigo |
| Repositório sombra: criar, comparar, restaurar | `src/workbench/git-snapshot.ts:237-370` | base do isolamento | restauração é da **pasta inteira** |
| Snapshot materializado em pasta temporária, com junção de `node_modules` | `src/core/loop/prova-vermelho.ts:134-160`, `268-310` | **peça mais próxima de um worktree** | função interna; falta trazer o resultado de volta |
| Pacote de revisão (diff cortado e delimitado) | `src/projects/pacote-revisao.ts:87` | dar o diff exato ao Revisor | hoje ele recebe só a lista de até 30 arquivos (`conversa.ts:646-647`) |
| Escolha de verificador de outro fabricante, com aviso | `src/projects/verificacao.ts:419` | corrigir o conselho com modelos iguais | |
| Parecer estruturado, deduplicação e refutação de achados | `src/projects/parecer.ts:84`, `457`, `488`, `530` | níveis altos | técnica desligada, sem medição (`tecnicas/segunda-leitura-grave`) |
| Prova do vermelho | `src/core/loop/prova-vermelho.ts:241` | correção de defeito nos níveis altos | desligada, sem medição |

## 3. Restrições concretas

### 3.1 Dois agentes que gravam podem rodar juntos?

**Só com áreas de prefixos diferentes, e sem garantia total.**

- A trava usa `esp.escrita`, fixa por especialista (`conversa.ts:777`, `796-805`), e compara o prefixo antes do `*` (`160-163`).

| Par | Resultado |
|---|---|
| Implementador + Implementador | fila (há teste: `test/conversa.test.ts:160-169`) |
| Implementador + API, + Banco ou + Firmware | fila (`src`, `test` ou `package.json` em comum) |
| Designer + Produto; Produto + Hardware | fila (`plano`) |
| Implementador + Designer; Implementador + Hardware | paralelo |
| Quem só lê | paralelo, sem limite além das 8 delegações |

- **O `bash` escapa.** `writePaths` vale só para `write_file` e `edit_file` (`src/agent/permissions.ts:28-33`, `777`). "Só lê" com `bash` é instrução, não garantia.
- **O principal também pode gravar junto.** Com duas ou mais chamadas `delegar` no turno, elas começam primeiro e as outras ferramentas do mesmo turno rodam enquanto isso (`loop.ts:329-345`). O principal não entra na trava.
- Testes, portas, `node_modules` e arquivos gerados são compartilhados: o teste de um pode falhar pela edição pela metade do outro. [inferência]
- O portão do especialista filtra o diff pela área dele (`conversa.ts:963`). O que ele grava fora pelo `bash` só aparece na conferência final do principal.
- Os snapshots são criados em fila (`conversa.ts:734-738`). Os diffs não, embora usem índice temporário próprio (`git-snapshot.ts:349`), nomeado por processo e milissegundo: colisão possível, mas improvável. [inferência]
- **Desfazer um só:** o snapshot é tirado antes de cada especialista que grava (`conversa.ts:881`), mas restaurar volta a pasta toda e apagaria o que o outro fez em paralelo.

### 3.2 Worktree

Não existe. A busca em `src/` só acha `GIT_WORK_TREE`, que é o repositório sombra apontando para a mesma pasta. `docs/PARIDADE.md:43` lista o isolamento como pendente, e `docs/PLANO-FLUXO-DESENVOLVIMENTO.md:1359` recusou worktrees como fluxo do usuário. Isso não impede usar cópias internas, invisíveis para ele.

### 3.3 Custo por agente

- **Funciona:** cada delegação grava modelo, reserva, tokens, US$, turnos, ferramentas e disparos (`src/conversa/registro.ts:62-72`), em árvore por mensagem, em `GET /api/projects/:id/delegacoes`. Há custo ao vivo (`conversa.ts:955-957`) e medição por agente (`manager.ts:1789-1798`).
- **Furos:**
  1. O nó do principal grava `input: 0, output: 0` (`conversa.ts:511`); o US$ está certo.
  2. O cache não é registrado: `cacheRead` e `cacheWrite` vão zerados (`manager.ts:1795`). Sem isso não dá para explicar a diferença de custo entre níveis.
  3. Tentativas que falharam ficam em `apiErrorCostUsd`, fora de `costUsd` (`loop.ts:148`), e a conversa não as lê.
  4. Não há campo de esforço nem de nível no registro.
- **O teto de US$ 3 não segura um lote paralelo.** `custoEspecialistas` só sobe quando o especialista termina (`conversa.ts:784`), e a conferência vem antes, inclusive antes de esperar a vez de gravar (`767` contra `777`). Oito delegações no mesmo turno passam todas. Pior caso por conta: 8 × US$ 1,20 (Designer) = US$ 9,60, mais US$ 2 do principal e US$ 0,80 do conselho, fora o turno final de cada um. [cálculo sobre os tetos, não medido]

### 3.4 Retomar

- Uma mensagem interrompida **não continua** de onde parou. `onCheckpoint` não é passado (`conversa.ts:447-520`), e nós abertos viram `parado` ao reabrir (`registro.ts:118-121`).
- O histórico do principal só é salvo no fim (`conversa.ts:522`). Se o app fecha ou o provedor falha de vez, **o trabalho daquela mensagem some do histórico**; os arquivos ficam na pasta.
- A conversa de um especialista não é guardada: não dá para continuar o mesmo, só abrir outro do zero.
- A pausa por falta de rede existe (`loop.ts:83-88`), mas a conversa não passa `onlineProbe`.
- Quanto mais longo e caro o nível, mais isso pesa.

### 3.5 Outras

- A ferramenta `delegar` só entra se houver especialistas (`conversa.ts:429`), então **"o principal faz tudo" sai com uma lista vazia**. O método de delegar sai do prompt junto (`594`).
- Trocar de nível no meio da conversa muda ferramentas e prompt, o que quebra o cache e, conforme `docs/PLANO-AMBIENTE-AGENTICO.md` (4.2 e 4.3), pode invalidar blocos de raciocínio.
- Não há etapa de plano obrigatória nem aprovação antes de gastar. O principal decide sozinho se delega.

## 4. O que já foi medido aqui

| Achado | Número | Fonte |
|---|---|---|
| Tarefas difíceis, um agente | Haiku 88% a US$ 0,042; Sonnet 88% a US$ 0,134; Opus 100% (32/32) a US$ 0,656 | `bench/hard/RESULTADOS.md` |
| Cascata Haiku→Sonnet→Opus com verificador perfeito (simulada) | 100% a US$ 0,142, contra US$ 0,589 do Opus direto | idem |
| A mesma cascata só com testes visíveis | 89%: nunca subiu de modelo | idem |
| Funil de testes gerados + juiz | 91 a 94% a US$ 0,23 a 0,31; reprovou 48 a 58% das soluções boas; só 8 soluções ruins na amostra | `bench/hard/FUNIL.md` |
| Esforço no Haiku | sem raciocínio 57%, médio 74%; com descrições melhores, 81% (médio) e 85% (alto, dobro do custo; diferença dentro do ruído) | `bench/vs-claude-code/RODADAS.md`, rodadas 8 e 9 |
| Tarefas feitas para dividir | um Haiku sozinho passa em 6 de 6, até US$ 0,07 cada (n=1) | `bench/multi/DIFICULDADE.md` |
| Multiagente do Armes | uma execução de fumaça, 1 subtarefa, US$ 0,049; Haiku direto na mesma tarefa: US$ 0,012 | `bench/multi/data/runs-smoke.jsonl`, `bench/hard/RESULTADOS.md` |
| Classificar a dificuldade antes | acerto de 6 a 13%; sempre começar leve acerta 89% | `bench/routing/RESULTADOS.md` |
| Chat simples com modelo real | **nenhuma medição**; só demo, com 0 de 3 tarefas porque os roteiros são fixos | `bench/conversa/resultados/demo-2026-12-21.md` |

Limites: amostras pequenas; quase tudo com a CLI do Claude ou o agente do bench, não com `src/conversa`. O próprio repositório recomenda congelar o modo multi como padrão até haver tarefa que precise dele (`docs/ARQUITETURA-REVISAO.md:82-86`, `210-213`, `232`).

## 5. O que falta para cinco níveis

| # | Lacuna | Onde mexer |
|---|---|---|
| 1 | Objeto de perfil por mensagem (estratégia, agentes, modelo e esforço por papel, tetos, paralelismo, verificação) | novo módulo em `src/conversa/`; `Mensagem` e `MsgCtx` guardam o perfil |
| 2 | `TETOS` virar parte do perfil | `conversa.ts:121-128` e usos |
| 3 | Esforço dos especialistas, `xhigh` e `max` | `projeto.ts:81`, `conversa.ts:57`, `core/types.ts:247`, `core/llm.ts:83`, `model-menu.js:14` |
| 4 | Nível no envio e gravado no projeto | `server.ts:468`, `manager.ts:4509-4546`, `store.ts` |
| 5 | Reserva de orçamento ao iniciar, limite de simultâneos e de tempo | `conversa.ts:767-784` |
| 6 | Área de gravação por tarefa no `delegar` (subconjunto da do especialista) | `entrega.ts:60-96`, `conversa.ts:777`, `883` |
| 7 | Cópia isolada por agente que grava, com junção conferida | novo, a partir de `prova-vermelho.ts` e `multi.ts` |
| 8 | Checkpoint do principal e das entregas prontas | `conversa.ts:447`, `registro.ts` |
| 9 | Nível, esforço, cache e tokens do principal no registro | `registro.ts`, `conversa.ts:511`, `manager.ts:1795` |
| 10 | Conselho com fabricantes garantidamente diferentes; diff completo ao Revisor | `verificacao.ts:419`, `pacote-revisao.ts:87` |
| 11 | Régua com variável de nível e tarefas em que um agente sozinho falha | `bench/conversa/` |

## 6. Esboço por nível (proposta, não medida)

Serve para mostrar o encaixe no código. Os valores precisam da medição.

| Nível | Estratégia | Agentes | Verificação | Já dá hoje? |
|---|---|---|---|---|
| 1 Baixo | principal faz tudo | nenhum | portões do diff | sim, com lista vazia; falta o perfil |
| 2 Médio | principal faz; leitura longa sai do contexto | Explorador | portões + testes | sim, com filtro de agentes |
| 3 Alto | principal implementa; olhos novos no fim | + Revisor; Designer, Produto ou Hardware quando couber | Forte, 1 revisor | sim; falta o esforço do Revisor |
| 4 Extra | partes independentes a especialistas | todos os do tipo de projeto | Forte + conselho; Verificador de design se houver tela | em parte: implementadores vão em fila |
| 5 Máximo | plano com donos de arquivos, ramos isolados, junção, revisão, correção e nova revisão | todos, com cópias isoladas | conselho, refutação, segunda revisão | não: faltam itens 5 a 8 |

- Do 1 ao 3 é trabalho de configuração e fiação. Do 4 em diante depende de mecânica nova.
- Subir de modelo após falha de teste (cascata) combina com qualquer nível, e tem mais apoio nos números daqui que dividir o trabalho.
- Os portões do diff devem valer em todos os níveis: são código e não custam tokens, salvo quando devolvem o turno.

**Decisão de produto:** "nível" e "verificação" se sobrepõem. O mais simples é o nível definir a verificação e a tela antiga virar ajuste avançado. O modelo escolhido à mão pode trocar só o do principal, com o resto vindo do nível.

## 7. O que os níveis mudariam nos planos

**`docs/PLANO-AMBIENTE-AGENTICO.md`**
- 4.5 (modelos e esforço): a tabela tem um valor por agente; passaria a uma coluna por nível. O campo `esforco` do arquivo vira padrão, que o nível sobrepõe.
- 4.2 (prefixo fixo): trocar de nível muda ferramentas e prompt. Alternativa: manter a lista inteira, recusar no código e avisar no bloco de estado, como o plano já propõe para especialista desligado.
- Seção 3 ("quando o principal delega"): o texto passa a depender do nível.
- Seção 9: o perfil precisa do `esforco` da F0; os níveis 4 e 5 pedem uma etapa nova para isolamento, orçamento e checkpoint.
- Seção 10 e decisão 5: a régua roda por nível, o que multiplica o gasto e exige rever o teto.
- Decisão 1 (API e Banco viram skills): reduz os pares que gravam em `src/**` e simplifica os níveis.

**`docs/PLANO-VERSAO-SIMPLES.md`**
- Princípio 2 ("nenhum código obriga uma ordem"): o nível 5 seria a exceção consciente.
- 3.4, regra 5 (paralelo): precisa de áreas por tarefa ou cópia isolada. Regra 10 (tetos): passa a variar por nível.
- 3.6: o conselho, hoje opção separada do projeto e à espera de medição, viraria parte dos níveis 4 e 5.
- Seção 9 recusa fluxo fixo em código e hierarquia. O nível 5 reabre a primeira recusa; recomendo manter a segunda, com um nível só de profundidade.
- E6: medir níveis antes da E7. Apagar `src/commander/` e `src/core/graph/` levaria junto a cascata, o `runMulti` e o exemplo de checkpoint. Extrair antes o que for usado.

## 8. Não encontrado ou não conferido

- Custo, tempo ou acerto reais do chat simples em qualquer configuração.
- Comparação real entre um agente e vários em tarefas que o único erra.
- Ganho do conselho sobre um revisor só.
- Se `xhigh` e `max` chegam de fato ao modelo pelo OpenRouter: vi só o mapa da biblioteca.
- Comportamento real de dois escritores em paralelo sob carga: as conclusões vêm da leitura.
