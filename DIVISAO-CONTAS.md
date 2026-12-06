# DIVISAO-CONTAS: duas contas do Claude, um só projeto (Armes)

> **Aviso da base (2026-12-06, T16 + L1 entregues, `protocol: 1`, tudo aditivo).** Já existem de verdade: eventos `tool`, `permission` e `session`; `Usage.cacheRead/cacheWrite`; rotas `POST /api/permission`, `POST /api/mode`, `GET /api/sessions`, `POST /api/sessions/:id/resume`, `GET /events?session=`, fila (`queued: true`) e `POST /api/stop` que mata o bash. Forma final e exemplos JSON em **`docs/NUCLEO.md`**. Divergências do que estava proposto em 4.x: (a) o modo de permissão vem em `/api/info` como **`permissionMode`** (não `mode`, que já é demo/live) e há um 4º modo `autonomous`; (b) `remember` só aceita `"session"` (`"project"` ainda não existe); (c) `change` (diff) ainda não existe. **Pedido à conta B**: o reducer de `ui/src/state.ts` precisa de `default: return s` (hoje um tipo desconhecido devolve `undefined` e derruba a tela); por isso o workflow padrão continua sem ferramentas e o com ferramentas é `workflows/plan-and-build.yaml`.

Decisão do Breno (2026-12-03): usar **duas contas do Claude como se fossem duas pessoas** no mesmo repositório (`AmorimBreno/armes`, branch **`base-harness`**, commit direto, **nada na `main`**).

| | Conta A: BASE | Conta B: FRONT-END |
|---|---|---|
| Onde roda | nuvem (claude.ai/code), threads do projeto "AI Agentic Harness" | desktop do Breno (Windows), conta com bastante limite e reset grátis até **10/12/2026** |
| Dona de | o núcleo, o harness multiagente, as técnicas de custo e qualidade, os benchmarks e a comparação com Claude Code e Pi (fases A e B do `HANDOFF.md`) | o app Electron + React: entrevista, mapa de telas, mockups aprovados, implementação (fase C) |
| Fala com o Breno por | threads do projeto | a própria sessão no desktop |
| Chave de API | não tem (o proxy bloqueia OpenRouter, OpenAI, Google); só agentes Claude via CLI | o PC dele tem a `OPENROUTER_API_KEY`; pode rodar o app em modo real |

**Se você é a conta B: leia nesta ordem** (1) este arquivo inteiro, (2) `HANDOFF.md` seções 0, 2 e 5 (Fase C: T19 a T21) e 4.5 (como medir "sem slop"), (3) `docs/ui/PESQUISA-STACK.md`, (4) `docs/PARIDADE.md` seção 0 (o app ainda não executa ferramentas), (5) `HANDOFF-PROGRESSO.md`.
**Se você é a conta A:** este arquivo substitui a seção 9 do `HANDOFF.md` (a divisão antiga, em que a outra conta pegava T14 a T17). Agora a conta A faz **toda a base**, inclusive T14, T15, T17 e as ablações de T11; a conta B faz **só a interface** (T19, T20, T21).

---

## 1. Estado em 2026-12-03, ~21:50 UTC (topo da `base-harness`: `ace384e`)

- `npm run typecheck`: verde. `npm test`: **355 de 355** passam (medido em `4b9d1c4`, Linux). Em `ace384e` havia 1 falha de permissões no Linux; a conta A a corrigiu em T15.
- Feito e medido: T0 a T7, T13 e o núcleo de T15 (protocolo `ask`, 134 casos adversariais barrados; `docs/PERMISSOES.md`). Detalhes em `HANDOFF-PROGRESSO.md`. Cache real 85% a 89%; roteador `light-first`; cascata única `runCascade` no bench e no workflow; permissões das ferramentas (só no bench); paridade com o Claude Code.
- Em andamento (conta A): T8, T9, T10, T11, T12, T16 (thread "Construir infraestrutura multiagente do Armes (fase A)"); T18 e T28 (suíte de comparação e polyglot) pararam no meio: existem `bench/vs-claude-code/run.mjs`, adaptador via CLI e `bench/industria/polyglot-30.json`; falta modo `single|multi` completo, usuário simulado, checklist 4.5 e adaptador Pi. A thread da fase B falhou e precisa ser retomada.
- **Fato que o front precisa saber**: o app **ainda não executa ferramentas**. `src/core/session.ts` (usado pelo servidor, pela UI e pela CLI) só faz chamadas de texto: o Planner devolve um plano, o Implementer devolve código em markdown. O loop com ferramentas reais (`read_file`, `write_file`, `edit_file`, `list_dir`, `bash`), as permissões (`allow/ask/deny`) e o verificador existem, mas só são chamados pelo bench (`src/agent/live.ts`, `src/agent/permissions.ts`, `src/core/loop/`). Ligar tudo ao app é o item **L1** (`docs/PARIDADE.md`), da conta A. Até lá, a UI mostra o que existe e usa mocks para o que ainda não existe (seção 4).

### Como rodar (as duas contas)

Requisitos: Node 22.13 ou mais novo; Windows, Mac ou Linux.

```bash
git clone https://github.com/AmorimBreno/armes && cd armes
git checkout base-harness
npm ci
npm run typecheck && npm test            # base verde (ver a falha conhecida acima no Linux)
npm run serve                            # núcleo + UI compilada em http://127.0.0.1:4317 (modo demo se não houver chave)
npm run ui:dev                           # Vite com hot reload em :5173 (precisa do `serve` rodando)
npm run app                              # compila tudo e abre o Electron
npm run cli -- "criar uma CLI de tarefas" --yes   # núcleo pela CLI
```

- **Modo demo** (sem chave): provedor `faux` do pi-ai, texto simulado, mas Commander, workflow, aprovação, regras de parada, custo e log SQLite são reais. Dá para desenvolver a UI inteira nos eventos que existem hoje sem gastar nada. `ARMES_MODE=demo` força o demo mesmo com chave.
- **Modo real**: `OPENROUTER_API_KEY` no ambiente ou num `.env` na raiz (já está no `.gitignore`). Modelos por nível em `armes.config.yaml`.
- **Electron fixado em 45.3.1** (sem `^`): a 45.6.0 é bloqueada pelo Smart App Control do Windows. Não suba a versão sem testar no Windows.
- Banco: `.armes/armes.db` (CLI e `serve`) ou a pasta de dados do Electron. Erros do Electron: `.armes/electron.log`.

---

## 2. Quem é dono de quê (para não haver conflito)

Regra de ouro: **cada pasta tem um dono; quem não é o dono não edita.** Se precisar de uma mudança na pasta do outro, escreva um pedido (seção 5), não edite.

| Dono | Pastas e arquivos |
|---|---|
| **Conta A (base)** | `src/**` (inclui `src/server/` e **`src/core/types.ts`**, que é o contrato), `test/**` (menos `test/ui/`), `bench/**`, `workflows/**`, `armes.config.yaml`, `.github/**`, `tsconfig.json` (raiz), `docs/**` **exceto** `docs/ui/` e `docs/screenshots/`, `HANDOFF.md`, `DIVISAO-CONTAS.md`, `README.md` |
| **Conta B (front)** | `ui/**` (inclui `ui/mockups/`, `ui/__screens__/`, `ui/src/mock/`, `ui/tsconfig.json`, `ui/vite.config.ts`), `electron/**`, `scripts/launch.mjs`, `scripts/criar-atalho.ps1`, `scripts/preparar.cmd`, `Armes.cmd`, `Armes.vbs`, `Criar-atalho.cmd`, `assets/**`, `docs/ui/**`, `docs/screenshots/**`, `test/ui/**` (testes de interface, Playwright) |
| **Compartilhados** | `HANDOFF-PROGRESSO.md` (cada conta escreve **só na própria seção**), `package.json` e `package-lock.json` (ver abaixo) |

- **`package.json`**: cada conta só adiciona dependência do próprio lado (B: bibliotecas de UI; A: núcleo) e registra no `HANDOFF-PROGRESSO.md`. **`package-lock.json` nunca se resolve à mão**: em conflito, aceite a versão de quem já está na `base-harness`, rode `npm install` e commite o resultado.
- **Importações**: a UI só pode usar `import type { ... } from "../../src/core/types"` (somente tipos, apagados na compilação). **Nada de importar código de `src/`** dentro de `ui/`; a UI fala com o núcleo só por HTTP/SSE (seção 3).
- **Exceção de bloqueio**: se a conta B estiver travada por um defeito pequeno em `src/server/` (ex.: cabeçalho de CORS), pode corrigir com uma linha, commit com prefixo `contrato-ui:` e aviso no próprio registro. Qualquer coisa maior vira pedido.
- **README**: só a conta A edita. A conta B deixa em `docs/ui/README-UI.md` o texto de uso da interface, e A incorpora.

### O que cada conta faz agora

**Conta A (base):** continua a ordem do `HANDOFF.md` seção 6, sem a Fase C: T8 (verificador v2), T9 (motor de grafo), T10 (subagentes), T11 (técnicas com ablação), T12 (provedores), **T14** (tarefas difíceis), **T15** (permissões completas; a parte de tela é da B), **T16** (núcleo de eventos para a UI), **T17** (revisão de código), **L1** (ligar ferramentas ao app), L2 (`CLAUDE.md`), L3 a L10 conforme `docs/PARIDADE.md`, T18, T22, T23, T24, T28 e depois a Fase D (bancadas). **Compromisso com o front**: publicar cada evento/endpoint da seção 4 na ordem de prioridade abaixo e avisar em `HANDOFF-PROGRESSO.md` ("Entregas da base para o front").

Prioridade de entrega do contrato (do que mais destrava a UI): (1) `protocol` no `/api/info` e regra de compatibilidade; (2) L1 + eventos de ferramenta; (3) permissão `ask` com diálogo (T15); (4) estado do grafo (T9); (5) subagentes e cache no `Usage` (T10); (6) sessões (T16); (7) configuração e modelos (T12); (8) contexto/`CLAUDE.md` (L2); (9) plano editável (L3); (10) checkpoints (L8).

**Conta B (front), nesta ordem:**
1. **T19, entrevista com o Breno** (roteiro de 10 a 15 perguntas, 20 min; ele está na máquina da conta B). Saída: `docs/ui/ROTEIRO-ENTREVISTA.md` e `docs/ui/DESCOBERTA.md`. Inclua no fim um bloco **"Insumos para a base"** com o que a conta A precisa ouvir: marcas de "AI slop" que ele odeia (decisão 4 do HANDOFF), briefings de app que ele escreveria (decisão 6), recursos do Claude Code que ele não quer (decisão 8), o que acha de tarefas em segundo plano (L12), e se prefere mockup em HTML ou Figma (decisão 5).
2. **T20, mapa de telas e mockups**: `docs/ui/MAPA-DE-TELAS.md` com **uma função por tela** (regra anti-tela-repetida) e, para cada botão, **o evento ou endpoint do núcleo que ele dispara** (regra anti-botão-morto; ver seção 3 e 4: se o evento ainda não existe, use o nome proposto na seção 4 e marque "mock"). Mockups clicáveis em `ui/mockups/`. **O Breno aprova ou corrige cada tela antes de qualquer código de tela nova.** Telas mínimas: nova ideia/brainstorm, plano e aprovação, execução (grafo e agentes ao vivo), custo e orçamento, revisão de diff, comparação de modelos, memória e contexto, configurações.
3. **T21, implementar a UI aprovada** (casca de painéis, chat, grafo, diff, terminal, preview em iframe sandbox, custo), ligada ao núcleo real onde o evento existe e a `ui/src/mock/` onde ainda não existe (mock sempre marcado na tela de desenvolvimento, nunca disfarçado de dado real). Pronto quando o teste de interface de `HANDOFF.md` 4.5 (item 4) passa: zero botão morto, zero tela duplicada, capturas em `ui/__screens__/`.
4. Pode usar a stack de `docs/ui/PESQUISA-STACK.md` ou propor outra; **registre a escolha** no `HANDOFF-PROGRESSO.md`. A pesquisa é proposta, não decisão do Breno.

Perguntas só do Breno que o front pode fechar na entrevista e registrar: decisões 4, 5, 8 e 12 do `HANDOFF.md` (seção 8). As outras (chave de API, juiz de outra família, amostra cega, critério de merge, benchmarks no PC, orçamento de ablação) são da base; a conta B só repassa se o Breno comentar.

---

## 3. Contrato real hoje (o que a UI consome e o que o núcleo entrega)

Fonte da verdade: `src/server/server.ts` (rotas), `src/core/types.ts` (tipos), `src/core/session.ts` (quando cada evento sai), `ui/src/state.ts` (como a UI atual os consome). Tudo abaixo foi lido do código em 2026-12-03.

### 3.1 Transporte

- O núcleo roda **dentro do processo principal do Electron** (`electron/main.ts`), em `http://127.0.0.1:<porta aleatória>`; a janela carrega essa mesma origem. **Não há IPC nem preload**: tudo vai por HTTP e SSE (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`).
- Fora do Electron: `npm run serve` abre `http://127.0.0.1:4317` (`ARMES_PORT` muda). Em desenvolvimento, o Vite roda em `:5173` e o servidor aceita essa origem (`DEV_ORIGIN`); qualquer outra origem recebe 403.
- Todo `POST` exige `content-type: application/json` (senão 415). Corpo máximo de 1 MB.
- A UI estática vem de `ui-dist/` (saída de `npm run build:ui`); rota desconhecida cai no `index.html`.

### 3.2 Rotas

| Rota | Entrada | Saída | Observação |
|---|---|---|---|
| `GET /api/info` | | `{ mode: "demo"\|"live", workflow, steps:[{id,type,label,tier?}], tiers:{heavy,medium,light}→modelo, stop:{maxIterations,maxUsd,maxSeconds,repeatWindow}, busy }` | estado estático e flag `busy` (há execução em andamento) |
| `GET /events?after=<seq>` | também `Last-Event-ID` | SSE; cada evento é `id: <seq>` + `data: <JSON>`; ping `: ping` a cada 15 s | ao conectar, reenvia o histórico persistido com `seq > after` (padrão 0 = tudo) e depois segue ao vivo |
| `POST /api/message` | `{ text }` | `202 {ok:true}` | o Commander decide se é conversa (só responde) ou trabalho (abre o workflow) |
| `POST /api/new` | `{}` | `200 {ok:true}` ou `409 {ok:false}` | nova conversa; recusa (409) se há execução em andamento |
| `POST /api/decision` | `{ kind: "approve" }` \| `{ kind: "reject" }` \| `{ kind: "revise", feedback }` | `200 {ok:true}` ou `409 {ok:false}` | só vale com aprovação pendente; `revise` volta ao passo `plan` |
| `POST /api/stop` | `{}` | `200 {ok:true}` | interrompe; a chamada cortada conta no custo (estimado, marcado `~`) |

Erros: `400 {error}`; origem não permitida `403`; rota POST inexistente `404`.

### 3.3 Eventos (`ArmesEvent`, em `src/core/types.ts`). No SSE, os persistidos chegam como `StoredEvent` = evento + `seq` + `ts`

| `type` | Campos | Quando sai / como a UI deve tratar |
|---|---|---|
| `message` | `id`, `role: user\|commander\|system`, `text`, `streaming?` | mensagem do chat. **Mesmo `id` substitui** a anterior (o texto final troca o rascunho). `streaming: true` = em andamento (esse evento **não é persistido**) |
| `delta` | `target: "message"\|"agent"`, `id`, `text` | pedaço de texto para **anexar** à mensagem ou à saída do agente com esse `id`. **Nunca persistido**: ao reconectar, só o texto final aparece |
| `agent` | `agent: AgentInfo` | cria ou atualiza (por `id`) um agente: `name`, `role`, `tier`, `model`, `status`, `output?`, `error?`, `usage{input,output,costUsd,estimated?}`, `startedAt`, `endedAt`, `runId`, `stepId?`. O Commander também aparece como agente (`id: "commander"`) |
| `run` | `run: RunInfo` | cria ou atualiza uma execução: `status`, `iterations`, `totalUsd`, `activeMs` (tempo ativo, **sem** a espera de aprovação), `stopReason?`, `costEstimated?` |
| `approval` | `runId`, `stepId`, `message`, `content?`, `status: pending\|approved\|revised\|rejected` | pede (ou registra) a decisão humana; `content` é o plano a aprovar. Responder com `POST /api/decision` |
| `chat` | `usage`, `model` | custo acumulado da **conversa** do Commander (separado do custo das execuções) |
| `conversation` | | nova conversa: a UI limpa mensagens e seleção |

Estados: `AgentStatus = idle\|running\|waiting\|done\|error\|stopped`; `RunStatus = running\|waiting_approval\|done\|stopped\|interrupted\|rejected\|error` (finais: todos menos `running` e `waiting_approval`); níveis `heavy\|medium\|light`.

### 3.4 Regras de comportamento que a UI deve respeitar

1. **Reconstruir tudo pelo log**: ao abrir ou reconectar, a UI recebe o histórico e monta o estado só com os eventos (é o que `ui/src/state.ts` faz). Nenhum estado de verdade fica só na tela.
2. **Upsert por id** em `message`, `agent` e `run`. `delta` só anexa.
3. **Ignorar `type` e campos desconhecidos** sem quebrar (a base vai acrescentar; ver 4.0).
4. **Reabrir o app**: execução que esperava aprovação volta com `approval.status = "pending"` (botões ativos, sem refazer o plano); execução que estava no meio de uma chamada vira `interrupted` com aviso no chat.
5. **Uma execução por vez**, passos em sequência (hoje). `busy` e o 409 de `/api/new` dizem quando não dá para começar outra.
6. Custo com `estimated: true` (ou `costEstimated`) deve ser exibido com `~`.

### 3.5 O que a UI atual (`ui/`) já faz

`ui/src/App.tsx` (chat com markdown, faixa do workflow, painel de agentes com resultado e custo ao vivo, cartão do Commander, histórico de execuções, botões Aprovar/Revisar/Rejeitar/Parar/Nova conversa) e `ui/src/state.ts` (reducer dos eventos acima). É um protótipo funcional (capturas em `docs/screenshots/`), **não** o design final: a conta B pode reescrever à vontade.

### 3.6 O que **não** existe hoje (não invente tela sobre isso sem mock marcado)

Diff; terminal; grafo além da lista linear de passos; subagentes; leitura e edição de configuração; contexto de projeto (`CLAUDE.md`); checkpoints. **Desde 2026-12-06 já existem** (ver aviso no topo e `docs/NUCLEO.md`): execução de ferramentas com arquivos tocados (`tool.path`), permissão `ask`, cache no `Usage`, sessões com retomada e fila de mensagens.

---

## 4. Contrato proposto (a conta A implementa; a conta B pode mockar)

**4.1, 4.2, 4.5 e o cache de 4.4 já existem (2026-12-06; forma final em `docs/NUCLEO.md`, marcada "FEITO" abaixo).** O resto ainda não existe no código. São formas **propostas** para a UI poder começar; a conta A **confirma ou ajusta** ao implementar (e registra a forma final em `HANDOFF-PROGRESSO.md`, "Entregas da base para o front"). Se mudar, a base atualiza este arquivo e a UI muda o mock.

**4.0 Regras de compatibilidade (valem desde já).**
- `GET /api/info` ganha `protocol: <inteiro>` (hoje implícito = 1). Dentro da mesma versão, só mudanças **aditivas**: novos tipos de evento, campos novos opcionais, rotas novas. Remover ou mudar o sentido de campo exige `protocol` novo e aviso em `HANDOFF-PROGRESSO.md` com um dia de antecedência.
- A UI **ignora** tipos e campos que não conhece (3.4 item 3).
- Nome de evento em inglês curto, campos em camelCase, como hoje. Ids são strings; `ts` em milissegundos.
- Sem segredos na API: chave de provedor nunca trafega (a UI só vê `keyPresent: true|false`).

**4.1 Ferramentas (L1).** Evento `tool`: `{ runId, agentId, callId, name: "read_file"|"write_file"|"edit_file"|"list_dir"|"bash"|..., args (resumido), status: "running"|"ok"|"error"|"denied", output? (cortado), ms?, path? }`, upsert por `callId`. Arquivos tocados saem de `path`. **FEITO** com campos a mais: `stepId`, `argsTruncated`, `truncated`, `outputChars`, `interrupted`; `ms` inclui a espera pela aprovação. Ainda proposto: o diff, evento `change` `{ runId, agentId, path, before?, after?, patch }` (formato unificado).

**4.2 Permissão `ask` (T15).** O núcleo já tem o protocolo (`AskRequest { id, tool, args, reason, createdAt, timeoutMs }`, `AskDecision "allow"|"deny"`, `onAsk(req, signal)`; ver `docs/PERMISSOES.md`), **mas ainda não há evento nem rota**. Plano da base (`docs/PERMISSOES.md`): evento SSE `permission.ask` com o `AskRequest`, e a UI responde por POST com o mesmo `id`; o `signal` retira o diálogo quando expira (padrão 5 min, depois nega). Forma proposta: evento `permission` `{ ...AskRequest, runId, agentId, status: "pending"|"allowed"|"denied"|"expired" }` e `POST /api/permission { id, allow: boolean, remember?: "session"\|"project" }` → `{ok}`. Enquanto `pending`, o grafo fica em pausa (nó em `waiting`). Modos `default`/`acceptEdits`/`plan` trocáveis: `POST /api/mode { mode }` e campo `mode` no `/api/info`. **FEITO**, com ajustes: o campo no `/api/info` é `permissionMode` (+ `permissionModes`, `pendingPermissions`), há o modo `autonomous`, `remember` aceita só `"session"`, o evento traz `callId`, `stepId` e `decidedBy` (`human`, `timeout`, `stop`, `remembered`), e a execução fica em `waiting_approval` enquanto houver pedido pendente.

**4.3 Grafo (T9).** Evento `graph`: `{ runId, nodes:[{ id, type: "task"\|"route"\|"parallel"\|"join"\|"loop"\|"approval"\|"subflow"\|"end", label, status: "pending"\|"running"\|"waiting"\|"done"\|"error"\|"skipped", tier?, agentId?, parentId? }], edges:[{ from, to, label? }] }` na criação, e `node` `{ runId, id, status, ... }` para cada mudança. `GET /api/graph?run=<id>` devolve o último estado. Checkpoint: `checkpoint { runId, id }`.

**4.4 Subagentes e custo (T10, T1).** `AgentInfo` ganha `parentId?`, `branchId?` e `summary?` (o resumo que o subagente devolve ao pai); `Usage` ganha `cacheRead?` e `cacheWrite?` (tokens; **FEITO** nos agentes com ferramentas, já contados em `input`). `RunInfo` ganha `mode: "single"\|"multi"`. Orçamento por ramo: `budgetUsd?` no agente.

**4.5 Sessões (T16).** `GET /api/sessions` → `[{ id, title, startedAt, lastEventAt, totalUsd, status }]`; `POST /api/sessions/:id/resume`; `GET /events?session=<id>&after=<seq>` com `seq` por sessão. Fila: `POST /api/message` durante execução enfileira em vez de falhar (campo `queued: true` na resposta). **FEITO**, com: `SessionInfo` também tem `current`, `runs`, `project` e `status: running|waiting|idle`; evento `session { action: "resumed", info }`; `message.queued`/`message.discarded`; `POST /api/stop` devolve `discarded`; `seq` no SSE com `?session=` é o número dentro da sessão (sem `?session=`, continua o global).

**4.6 Configuração e modelos (T12).** `GET /api/config` → níveis, regras de parada, política de roteamento, perfis de provedor (`keyPresent`); `PUT /api/config` com o mesmo formato (valida e devolve erros por campo); `GET /api/models` → lista de modelos por provedor com preço. **A chave nunca passa por aqui.**

**4.7 Contexto e memória (L2, L9).** `GET /api/context` → `{ windowTokens, usedTokens, parts:[{ name: "system"\|"tools"\|"project"\|"history", tokens }], projectFiles:[{ path, tokens }] }` (`CLAUDE.md`/`AGENTS.md`); evento `todo` `{ runId, items:[{ id, text, status }] }`.

**4.8 Plano editável (L3).** `POST /api/decision { kind: "approve", content?: "<plano editado>" }`.

**4.9 Checkpoints (L8).** Evento `checkpoint` `{ runId, id, label, files }`; `POST /api/restore { id }`.

**Como a UI trabalha enquanto isso não existe**: `ui/src/mock/` com fixtures dos eventos acima e uma troca por variável (`VITE_MOCK=1`) ou por `?mock=1`; **tela com dado de mock mostra um selo "mock" visível**. Cada botão aponta no `MAPA-DE-TELAS.md` para o evento/rota **real** (3.2/3.3) ou **proposto** (4.x). Um botão que não aponta para nenhum não entra.

---

## 5. Como sincronizar (sem se atropelar)

As duas contas **não conversam entre si**: o canal é o **git** (e o Breno, quando precisar). Por isso tudo vai para arquivos.

**Fluxo de uma sessão (as duas contas):**
1. `git fetch origin && git checkout base-harness && git pull --rebase origin base-harness`.
2. Leia `HANDOFF-PROGRESSO.md`: o que o outro lado entregou ("Entregas da base para o front") e o que pediu ("Pedidos de contrato"), e `git log --oneline -20`.
3. Trabalhe só nas **suas** pastas (seção 2). Commits pequenos, com prefixo: **`base:`** (conta A) ou **`front:`** (conta B). Ex.: `front: mapa de telas v1`, `base: evento tool do L1`.
4. Antes de empurrar: `git pull --rebase origin base-harness`, depois `npm run typecheck && npm test` (a conta B também roda `npm run build:ui`), depois `git push origin base-harness`. **Nunca force-push.** Se o push for rejeitado, repita o rebase.
5. Ao fechar uma tarefa: atualize a sua seção do `HANDOFF-PROGRESSO.md` (data, commit, resultado real, o que falta) e empurre.
6. **Nunca na `main`.** Merge na `main` só com tudo medido e o ok do Breno (critério em T24).

**Pedidos entre as contas** (tabela no `HANDOFF-PROGRESSO.md`, seção "Pedidos de contrato"): uma linha por pedido, `data | de | para | o que a tela precisa | evento ou rota proposto | estado (aberto, aceito, feito, recusado)`. Quem **responde** muda só o estado e acrescenta a forma final. A conta A **lê os pedidos abertos como primeira coisa de cada thread**, e a B lê "Entregas da base" ao começar cada sessão.

**Conflitos prováveis** e o que fazer: `package-lock.json` (regerar com `npm install`, ver seção 2); `HANDOFF-PROGRESSO.md` (seções separadas; em conflito, mantenha as duas versões); `docs/ui/*` contra `docs/*` (pastas separadas, não deve acontecer). Se der conflito em arquivo do outro dono, **a versão dele vence** e você refaz o pedido.

**Limite**: a conta com reset em **10/12** gasta o máximo em trabalho útil (na conta B, o que tem ao lado o Breno: entrevista, mockups, telas). Se qualquer conta chegar ao limite: commit, estado exato no `HANDOFF-PROGRESSO.md`, parar.

**Regras que valem para as duas** (do `HANDOFF.md` seção 2): português do Brasil em tudo que o Breno lê; nunca expor chaves nem dados pessoais dele em serviços externos; honestidade de medição (real × simulado × estimado) em qualquer número; reversível, decida e avise; irreversível (apagar dados dele, gastar API sem teto, publicar fora do repo, merge na `main`), pare e pergunte.

---

## 6. Prompt para iniciar a conta B (cole na primeira sessão do desktop)

> Você é a conta B do projeto Armes (front-end). Clone `https://github.com/AmorimBreno/armes`, entre na branch `base-harness` e leia `DIVISAO-CONTAS.md` inteiro, depois `HANDOFF.md` (seções 0, 2, 4.5 e 5), `docs/ui/PESQUISA-STACK.md` e `HANDOFF-PROGRESSO.md`. Siga a seção 2 (pastas que você possui) e a seção 5 (sincronização): commits com prefixo `front:` direto na `base-harness`, `git pull --rebase` antes de cada push, nunca na `main`. Rode `npm ci`, `npm run serve` e `npm run ui:dev` para ver o app atual em modo demo. Comece pela entrevista com o Breno (T19): faça as perguntas, escreva `docs/ui/ROTEIRO-ENTREVISTA.md` e `docs/ui/DESCOBERTA.md`, depois o mapa de telas (T20) com todo botão apontando para um evento ou rota do contrato (seções 3 e 4). **Não escreva código de tela nova antes de o Breno aprovar o mockup dela.** Registre progresso, escolhas e pedidos à base no `HANDOFF-PROGRESSO.md`, na seção "Registro da conta B".
