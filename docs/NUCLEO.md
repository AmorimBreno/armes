# Núcleo de eventos para a UI (T16) e ferramentas no app (L1)

> **Histórico (26/12/2026).** O fluxo de bancadas, o Commander e o grafo de workflows saíram do app (etapa E7). O que este documento diz deles não vale mais; o chat atual está em [API.md](API.md) e [PLANO-VERSAO-SIMPLES.md](PLANO-VERSAO-SIMPLES.md).

Estado em 2026-12-06. Código: `src/server/server.ts` (rotas), `src/core/types.ts` (tipos do contrato), `src/core/session.ts` (quando cada evento sai), `src/agent/loop.ts` (loop com ferramentas), `src/agent/tools.ts` (Workspace), `src/agent/permissions.ts` (política e modos). Testes: `test/nucleo-*.test.ts` (43, todos sem chave de API).

**Resumo do que mudou para a UI**: o app agora executa ferramentas de verdade (nó `task` com `tools`), pede aprovação de ferramenta pela UI (evento `permission` + `POST /api/permission`), separa o log em sessões (conversas) com numeração própria, enfileira mensagens durante uma execução e o Parar também mata o bash. Tudo **aditivo**: o protocolo continua `1`.

## 1. Protocolo e compatibilidade

- `GET /api/info` → `protocol: 1` e `features: ["tools","permission","permission-mode","sessions","queue","graph-events"]`.
- Dentro do mesmo `protocol`, só mudanças aditivas: tipo de evento novo, campo opcional novo, rota nova. Remover campo ou mudar o sentido exige `protocol: 2` e aviso com um dia de antecedência (regra 4.0 do `DIVISAO-CONTAS.md`).
- A UI deve ignorar `type` e campos que não conhece. **Atenção**: o reducer do protótipo (`ui/src/state.ts`) não tem `default` no `switch` e devolve `undefined` para tipo desconhecido; com eventos `tool`/`permission`/`session` no log ele quebra. Pedido à conta B: `default: return s`. Até isso entrar, o workflow padrão continua sendo o sem ferramentas (`plan-and-implement.yaml`).
- Para a checagem de tipos da UI atual não quebrar, os eventos novos ficam em `CoreEvent` (`ArmesEvent | ToolEvent | PermissionEvent | SessionEvent`); `ArmesEvent` continua com os 8 tipos de antes. UI nova: use `CoreEvent`.
- Detecção de recurso: prefira `features.includes("tools")` a comparar versões.

## 2. Rotas

Transporte igual ao de antes (HTTP + SSE em `127.0.0.1`, todo `POST` com `content-type: application/json`, corpo até 1 MB, origem própria, Electron ou Vite `:5173`).

| Rota | Entrada | Saída | Observação |
|---|---|---|---|
| `GET /api/info` | | campos antigos + `protocol`, `features`, `session` (id atual), `project` (pasta do projeto), `permissionMode`, `permissionModes`, `queue` (mensagens na fila), `pendingPermissions` (ids) | |
| `GET /events?after=<seq>` | também `Last-Event-ID` | log **global** (todas as sessões), `seq` global | igual a antes; cada evento agora traz `session` e `sseq` |
| `GET /events?session=<id>&after=<n>` | também `Last-Event-ID` | só a sessão `<id>`; `seq` e `id:` = número **dentro da sessão** (1, 2, 3...) | `404` se a sessão não existe. Eventos não gravados (`delta`, mensagem em streaming) também são filtrados pela sessão |
| `POST /api/message` | `{ text }` | `202 {ok:true}` ou, durante execução, `202 {ok:true, queued:true, position:n}` | antes: o Commander respondia "ainda estou trabalhando"; agora a mensagem entra na fila |
| `POST /api/stop` | `{}` | `200 {ok:true, discarded:n}` | aborta modelo, loop de ferramentas e bash (grupo de processos), nega permissões abertas, rejeita aprovação pendente e descarta a fila |
| `POST /api/permission` | `{ id, allow: boolean, remember?: "session" }` | `200 {ok:true}`; `404` pedido inexistente/já decidido; `400` corpo inválido | responde a um evento `permission` pendente |
| `POST /api/mode` | `{ mode: "default"\|"acceptEdits"\|"plan"\|"autonomous" }` | `200 {ok:true, mode}` ou `400` | vale já na próxima chamada de ferramenta, inclusive no meio da execução (exceto nós com `mode` fixo no YAML) |
| `GET /api/sessions` | | `[SessionInfo]`, mais recente primeiro | |
| `POST /api/sessions/:id/resume` | `{}` | `200 {ok:true, session}`; `409` execução em andamento; `404` | a sessão vira a atual; a memória curta do Commander é recarregada dela |
| `POST /api/new`, `POST /api/decision` | como antes | como antes | `/api/new` agora abre uma **sessão nova** |

## 3. Eventos novos e campos novos

Todos os eventos gravados chegam como `StoredEvent` = evento + `seq` + `ts` + `session` + `sseq`.

### 3.1 `tool` (upsert por `callId`)

Sai com `status: "running"` antes de executar e de novo com o resultado (`ok`, `error`, `denied`). `args` vem resumido (texto acima de 300 caracteres cortado, `argsTruncated: true`); `output` cortado em 4.000 caracteres (início e fim, `truncated: true`, `outputChars` = tamanho real). `path` = arquivo tocado (ferramentas de arquivo). `interrupted: true` quando o Parar matou o comando. Exemplo real (modo demo, `npm run cli`):

```json
{"type":"tool","runId":"c6d2d934","agentId":"build-1","stepId":"build","callId":"tool:1796551594252:eg61ooeb2u7","name":"write_file",
 "args":{"path":"ola.txt","content":"Olá! Arquivo criado pelo Armes (modo demo).\nTarefa: criar o arquivo ola.txt com uma saudação\n"},
 "path":"ola.txt","status":"ok","output":"ok: 93 bytes gravados em ola.txt","ms":7,"outputChars":32,"seq":37,"ts":1796551594718}
```

`denied` = negado pela política, pelo humano, por tempo esgotado ou ferramenta fora da lista do nó. Erro do comando (`[exit 1]`) = `error`. `ms` conta do início ao fim da chamada, **incluindo** a espera pela aprovação humana.

### 3.2 `permission` (upsert por `id`)

```json
{"type":"permission","id":"f3a5a6fa-a55d-4056-a07d-306b6c74b434","runId":"c6d2d934","agentId":"build-1","stepId":"build",
 "callId":"tool:1796551594252:eg61ooeb2u7","tool":"write_file","args":{"path":"ola.txt","content":"..."},
 "reason":"write_file exige aprovação","createdAt":1796551594711,"timeoutMs":300000,"status":"pending"}
```

Depois sai de novo com `status`: `allowed` (`decidedBy: "human"` ou `"remembered"`), `denied` (`"human"` ou `"stop"`) ou `expired` (`"timeout"`, nega). `remember: "session"` aparece quando a liberação vale para a sessão. Enquanto houver pedido pendente: execução em `waiting_approval`, agente em `waiting`, relógio de tempo ativo parado (como na aprovação do plano). `id` = `tool_calls.ask_id` da auditoria SQLite (no mesmo arquivo `.armes/armes.db`).

"Lembrar na sessão" vale para a mesma ferramenta (`write_file`) ou, no bash, para a mesma primeira palavra do comando (`rm`). Só dentro da sessão atual e só enquanto o app está aberto.

### 3.3 `session`

`{ "type": "session", "action": "resumed", "info": SessionInfo }` quando `POST /api/sessions/:id/resume` troca a sessão atual. `SessionInfo`:

```json
{"id":"1aea7092-dc33-4a48-8169-1a1d0cc78b8d","title":"criar o arquivo ola.txt com uma saudação","startedAt":1796551591852,
 "lastEventAt":1796551596169,"totalUsd":0.0071,"status":"idle","current":true,"runs":1,"project":"/caminho/do/projeto"}
```

`status`: `running`/`waiting` só na sessão atual com execução em andamento; o resto é `idle`. `totalUsd` = execuções + conversa com o Commander.

### 3.4 Campos novos em eventos existentes

| Evento | Campo | Sentido |
|---|---|---|
| `message` | `queued?: true` | mensagem do usuário na fila; quando é atendida, o **mesmo `id`** volta sem `queued` (upsert) |
| `message` | `discarded?: true` | mensagem da fila descartada pelo Parar |
| `agent` | `tools?: string[]`, `turns?: number` | agente com ferramentas e quantos turnos (chamadas ao modelo) já fez |
| `agent.usage` | `cacheRead?`, `cacheWrite?` | tokens de prompt lidos/gravados no cache, **já contados em `input`** |
| `run` | `session?` | sessão da execução |
| `agent.output` | linhas `[ferramenta] write_file ola.txt` / `[ferramenta] → ok` | para a UI protótipo mostrar as chamadas sem tratar `tool` |

## 4. Ferramentas no grafo (L1)

Qualquer nó `task` ganha ferramentas com `tools`:

```yaml
- id: build
  type: task
  agent: Implementer
  tier: light
  tools: true          # true/all = read_file, write_file, edit_file, list_dir, bash; read = só leitura; ou lista
  maxTurns: 12         # padrão 12
  mode: plan           # opcional: fixa o modo deste nó (ex.: Planner só leitura mesmo com a sessão em acceptEdits)
  system: ...
  prompt: ...
```

- Roda o mesmo loop do bench (`runAgentLoop`; `runLive` virou um invólucro e o teste de prefixo de cache continua passando) na **pasta do projeto**: `--project` na CLI, opção `project` do servidor, `ARMES_PROJECT`, `project:` na config ou `.armes/projeto` (criada se não existir). Cada sessão guarda a pasta com que nasceu.
- Cada turno do modelo é uma chamada paga: conta no `stop.maxIterations`, no teto em US$, no orçamento do ramo paralelo e no detector de repetição (turnos idênticos seguidos param o agente). `maxUsd` do loop fica com o `StopGuard`.
- O texto final do agente é a saída do nó (vai para `writes`).
- Modos (`policyForMode` em `permissions.ts`, nomes do Claude Code): `default` (gravar/editar pede aprovação; bash como `DEFAULT_POLICY`: `rm`, `mv`, `git`, `npm`... pedem), `acceptEdits` (edição liberada; bash igual), `plan` (só leitura: gravar, editar e bash negados sem perguntar), `autonomous` (nada pergunta; proibições valem). Padrão: `permissions.mode` da config ou `default`.
- Validador: `tools` inválido, `maxTurns < 1`, `mode` inválido e `cascade` junto com `tools` são recusados (código `esquema`). O formato antigo (`steps: type: agent`) aceita os mesmos campos.
- Provedores: modo demo usa o provedor falso do pi-ai com roteiro determinístico (`demoToolTurn`): o Planner lista a pasta, o Implementer grava o arquivo citado na tarefa, relê e resume; cache simulado pelo pi-ai (lidos/gravados aparecem no `Usage`). Modo live usa `PiProvider.turn` (ferramentas nativas do pi-ai: openrouter, anthropic, openai-compatible, ollama) do **primeiro** perfil da cadeia com modelo para o papel/nível, sem novas tentativas nem fallback no meio do loop. `claude-cli` não roda ferramentas no app (o nó falha com mensagem clara).
- Workflow pronto: `workflows/plan-and-build.yaml` (Planner com `tools: read` → aprovação → Implementer com `tools: true`). **Não** é o padrão da config ainda (ver 1, reducer da UI).

## 5. Interrupção

`POST /api/stop` (e Ctrl+C na CLI): aborta o `AbortController` da execução. No loop: o turno do modelo em andamento é cortado (custo estimado, `estimated: true`); o bash em andamento recebe `SIGKILL` no **grupo de processos** (`detached` + `kill(-pid)`; no Windows, `taskkill /T /F`), então filhos em segundo plano (`sleep 30 &`) também morrem; pedido de permissão aberto vira `denied` com `decidedBy: "stop"` (auditoria `decided_by = aborted`). O que já foi gravado fica (como o Esc do Claude Code). A execução termina como `interrupted`.

O bash no app roda assíncrono (`execAsync`), então não trava o servidor; o síncrono (`exec`) continua igual para o bench.

## 6. Sessões e fila

- Cada evento gravado leva `session` e `sseq`. A tabela `sessions` (id, título = 1ª mensagem do usuário, início, último evento, custo da conversa, pasta do projeto) e a coluna `runs.session_id` são criadas na abertura do banco; bancos antigos têm os eventos sem sessão migrados para a sessão `legado`, numerados na ordem do log.
- Ao abrir o app, a sessão atual é a do evento mais recente. `POST /api/new` abre uma nova. Execuções reabertas por `recover()` voltam na sessão delas.
- Fila: mensagem durante execução (ou resposta do Commander) é gravada com `queued: true` e atendida em ordem quando o trabalho termina (cada uma passa pelo Commander como uma mensagem nova). Parar descarta a fila.

## 7. Demo reproduzível (sem chave)

```bash
ARMES_MODE=demo npm run cli -- "criar o arquivo ola.txt com uma saudação" \
  --workflow workflows/plan-and-build.yaml --project .armes/demo-projeto
# Aprovar o plano? s  →  [permissão] write_file ola.txt (write_file exige aprovação). Permitir? [s]im / [n]ão / [t]odas desta sessão: s
# [ferramenta] write_file ola.txt → ok   [ferramenta] read_file ola.txt → ok
# Status: done · 6 chamadas · US$ 0.0071 (simulado)
cat .armes/demo-projeto/ola.txt
```

Com `--yes` aprova o plano e as permissões sozinho; `--mode plan` mostra a recusa (`write_file → denied`, nada gravado). Saída real medida em 2026-12-06: Planner 2 turnos (408→216 tokens, 192 lidos do cache), Implementer 3 turnos (1.882→94 tokens, 1.204 lidos e 678 gravados no cache), 6 chamadas, US$ 0,0071 **simulados** (preços `demoPricing`).

## 8. Limites conhecidos

- **Medido só com provedor falso.** Nenhum agente com ferramentas rodou no app com modelo real (a nuvem não tem chave). Comando pendente para o PC: `OPENROUTER_API_KEY=... npm run cli -- "criar o arquivo ola.txt com uma saudação" --workflow workflows/plan-and-build.yaml --project .armes/teste`.
- A UI protótipo ainda não mostra `tool`/`permission`/`session` e quebra com tipo desconhecido (seção 1); o workflow padrão segue sem ferramentas até a conta B ajustar o reducer.
- Sem eventos `change` (diff) e sem `graph`/`node` no formato proposto em 4.3: o evento `node` de T9 continua como está.
- "Lembrar" só na sessão e em memória; não há `remember: "project"` (regra persistente).
- Ferramentas só no `task` sem `cascade`; o agente de `join` não tem ferramentas.
- Loop com ferramentas não tem compactação (L10) nem poda ligada no app (`pruneKeep: 0`); saída de bash acima de 12.000 caracteres é cortada antes de voltar ao modelo.
- Live: sem novas tentativas/fallback dentro do loop (um erro de provedor no meio falha o nó).
- A retomada após queda (`recover`) refaz o nó com ferramentas inteiro: o que o agente já gravou no projeto fica, e o agente recomeça a conversa (pode regravar).
- Fila: cada mensagem enfileirada passa pelo Commander depois que a execução termina; não há "redirecionar a execução em andamento" (o Claude Code injeta a mensagem no turno seguinte).
- O SSE por sessão filtra os eventos ao vivo pela sessão **atual** de cada evento; depois de `resume`, um cliente ligado na sessão antiga não recebe mais nada (correto), e um cliente na sessão retomada recebe o evento `session` como primeiro evento novo.
- Matar o grupo de processos não pega um filho que criou o próprio grupo (`setsid`, que a política já proíbe no bash).
