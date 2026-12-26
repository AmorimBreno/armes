# Resiliência: o que o Pi faz, o que o Armes herda e o que falta

> Desde 26/12/2026 o app não tem mais `Session` nem grafo: quem guarda e retoma o trabalho do chat é `src/conversa/`. Os trechos sobre eles são históricos.

Análise de 2026-12-07, **somente leitura**. Motivo: a internet/PC caiu no meio das medições e a chave do OpenRouter ficou sem créditos (HTTP 402).
Legenda: **[L]** = li no código (Pi `earendil-works/pi` clonado em 2026-12-07; Armes na `base-harness`); **[I]** = inferi, não testei.

## 1. O que o Pi faz por padrão

| Situação | Comportamento do Pi | Onde [L] |
|---|---|---|
| **Rede caiu / reset / DNS / timeout / stream cortado** | Classificado como transitório por **regex sobre o texto do erro** (ECONNRESET, ETIMEDOUT, ENOTFOUND, EAI_AGAIN, "fetch failed", "socket hang up", "stream ended before message_stop", "ended without", "returned an empty response", "cut short"...). Repete a *chamada inteira* ao modelo. | `ai/src/utils/retry.ts` (`RETRYABLE_PROVIDER_ERROR_PATTERN`, `isRetryableAssistantError`) |
| **429, 5xx, 408, 409, 529/overloaded** | Duas camadas: (1) no pedido HTTP, `retryProviderRequest` (respeita `retry-after`/`retry-after-ms`, abortável; se o servidor pedir mais que `maxRetryDelayMs`=60 s, **falha na hora**); (2) no agente, `AgentSession._prepareRetry` repete o turno com `baseDelayMs*2^(n-1)`, teto `maxAgentDelayMs` (60 s), `settings.retry.{enabled,maxRetries,baseDelayMs}`. Eventos `auto_retry_start/end`. | `ai/src/utils/provider-retry.ts`; `coding-agent/src/core/agent-session.ts:3989` |
| **Jitter** | Só na camada HTTP (até −25%). Na camada do agente **não há jitter**. | `provider-retry.ts` `getRetryDelayMs`; `retry.ts` `retryDelayMs` |
| **402 / cota / saldo** | Padrões "insufficient_quota", "billing", "quota exceeded", "out of budget"... são **não repetíveis** (falha rápida). **A mensagem do OpenRouter para 402 ("Insufficient credits"/"requires more credits") não casa com nenhum padrão**, então cai em "não repetível" por omissão (regex positiva), sem tratamento especial: o erro sobe cru. **[I]** (não testei contra o 402 real) | `retry.ts` linhas 7-45, 322-327 |
| **Resposta truncada (limite de saída)** | Se `stopReason: "length"`, as chamadas de ferramenta da mensagem **não são executadas**; o modelo recebe "Tool call … was not executed: the response hit the output token limit … Re-issue with complete arguments". Não é retry de rede, é correção em conversa. | `agent/src/agent-loop.ts:274-503` |
| **Estouro de contexto** | Não repete; vai para compactação. | `agent-session.ts:3936` |
| **Abort (Esc)** | Nunca repete; aborta também o sono do backoff; mensagem vira `stopReason: "aborted"`. | `retry.ts`, `provider-retry.ts` |
| **Erro depois de esgotar tentativas** | Turno termina com `stopReason: "error"`; a mensagem de erro fica no histórico bruto, mas a tentativa falha é **omitida da projeção ao modelo** (não polui o contexto). | `agent-session.ts` `_omitRecoveryAttempt` |
| **Ferramenta em andamento quando algo cai** | Bash tem `timeout` opcional (segundos, só se o modelo passar) e cancela por `AbortSignal`. **Não há timeout padrão por ferramenta.** Sem retry de ferramenta. | `coding-agent/src/core/tools/bash.ts`, `bash-executor.ts` |
| **Timeout de rede** | `httpIdleTimeoutMs` padrão **300 s** (ocioso, não total); opções `timeoutMs`, `maxRetries`, `maxRetryDelayMs` por provedor. `maxRetries` de provedor padrão = **0** (só a camada do agente repete). | `http-dispatcher.ts:4`; `provider-retry.ts`; `openai-completions.ts:294-301` |
| **Sessão: persistência** | JSONL em árvore (`id`/`parentId`), **uma linha por entrada, `appendFileSync` na hora**; primeira escrita só quando já há conversa. Sem fsync. | `session-manager.ts:1200-1226` |
| **Sessão: retomada** | `pi -c` (última do diretório) e `pi -r` (escolher). Linha corrompida (corte no meio da escrita) é **ignorada** silenciosamente no carregamento. | `cli/args.ts:155-159`; `session-manager.ts:352-368` |
| **Chamada de ferramenta sem resultado (queda no meio)** | Ao montar o pedido, `transform-messages` insere resultado sintético **"No result provided"** para cada chamada órfã. O trabalho de arquivo já feito fica; o modelo é informado de que a ferramenta não terminou. | `ai/src/api/transform-messages.ts:179-250` |
| **Queda do próprio processo** | `crashes.json` (últimos 5, 7 dias) com tipo, stack e arquivo de sessão; o próximo início avisa. | `core/crash-log.ts` |

Lacunas do Pi: sem checkpoint de arquivos, sem relatório de "o que estava acontecendo", sem distinção persistida entre erro de infraestrutura e falha de tarefa, sem orçamento/parada limpa por saldo, sem retomada de lote (não é função dele).

## 2. O que o Armes herda e o que falta

**Já existe [L]**
- `src/providers/chain.ts`: retry com backoff exponencial + jitter (até 20%), `retryAfterMs`, classificação (`transient/rate_limit/auth/unavailable/bad_request/refusal/budget`), fallback entre perfis, não repete depois de texto parcial. Vale para chamadas **sem ferramentas** (`generate`).
- `src/core/session.ts:468` `recover()`/`tryResume`: execução do app interrompida volta do último checkpoint do grafo (SQLite); órfãs viram `interrupted`. Bash morre por grupo de processos no Stop (`docs/NUCLEO.md`).
- Bench `bench/vs-claude-code/run.mjs:17-19,88-95`: pula pares já gravados (`done`) e repete até 4× quando há erro de API; `bench/multi/run-single.mjs:51-72` separa `apiErrorCost` e marca `discarded`.

**Buracos [L]**
1. **O laço com ferramentas não repete nada.** `src/agent/loop.ts:127-128` faz `throw new Error(errorMessage)` no primeiro `stopReason: "error"`; `driver.turn` chama o pi-ai direto (não passa pela `AgentSession` do Pi, que é quem tem o auto-retry) e o `maxRetries` do provedor é 0. Um 502 no turno 12 de 15 mata a execução e descarta o custo já gasto na contabilidade. É o caso que mais pesa em benchmark e no app.
2. **402 vira `unknown`** (`types.ts` `kindFromStatus` não conhece 402). Sem repetir, mas **cai para o próximo perfil** (`fallbackable`) e, no bench, **é repetido 4× com a mesma chave** (`run.mjs:88`), cada vez refazendo a tarefa do zero, e por fim `DESCARTADA` sem registro em arquivo.
3. **Bench: erro de infra é detectado por "qualquer `err`"**, sem classes. 401/402/400 deveriam **parar o lote** (não adianta repetir); só rede/5xx/429 deveriam repetir. A espera é linear (15 s × n), sem jitter e sem respeitar `retry-after`.
4. **Execuções descartadas somem** do `runs.jsonl` (só `bench/multi` grava `discarded`). Não há como auditar quanto foi perdido por infraestrutura nem diferenciar "queda" de "tarefa falhou" depois.
5. **Sem checkpoint dentro de um nó com ferramentas**: `docs/NUCLEO.md:140` — a retomada refaz o nó inteiro; o agente recomeça a conversa. Não persiste o histórico de mensagens do laço (**[I]**: só o que o store registra de eventos).
6. **Sem timeout padrão por ferramenta nem por turno do modelo** (herda os 300 s ociosos do Pi). Um comando pendurado ou um stream parado ocupa a execução até o limite de turnos/tempo ativo.
7. **Sem parada limpa por saldo**: o limite existente (`maxUsd`) é do gasto da execução, não do saldo da conta.
8. **Sem relatório ao reiniciar** além do aviso de execução órfã; o lote do bench não imprime "N concluídos, M pendentes, K descartados por infra, gasto".

## 3. Proposta, por prioridade

**P0: baratas e evitam o que aconteceu hoje**
1. **Classe de erro compartilhada** (`infra` = rede/timeout/5xx/429/408/529/stream cortado; `fatal_conta` = 401/402/403 e padrões de cota; `tarefa` = tudo que é resultado do agente). Usar os **mesmos padrões do Pi** (`isRetryableAssistantError` é exportado de `pi-ai`: reaproveitar em vez de reescrever) e acrescentar 402/"insufficient credits"/"requires more credits" (OpenRouter) como `fatal_conta`. `kindFromStatus(402) → "budget"` (hoje "unknown").
2. **Bench**: erro `infra` repete com backoff exponencial + jitter (3 a 5 tentativas, 5 s a 60 s), **não conta nada na amostra**, e fica registrado em `bench/.../infra-erros.jsonl` (tarefa, braço, classe, custo perdido). `fatal_conta` **para o lote inteiro** com mensagem "saldo/chave: aborte, nada foi descartado", em vez de queimar 4 tentativas por job. Falha de tarefa (testes ocultos, limite de turnos/custo) **conta** como resultado, como já é a regra do `run-single.mjs`.
3. **Parada limpa em 402/saldo**: antes de começar um lote, ler o saldo (a chave do OpenRouter tem endpoint de créditos; não testado aqui, nuvem não alcança) e recusar iniciar se saldo < estimativa; durante o lote, conferir a cada N jobs. Imprimir o resumo e sair com código próprio.

**P1: retry dentro do laço do agente**
4. `loop.ts`: em `stopReason: "error"` classe `infra`, **repetir o turno** (mesma lista de mensagens, sem a mensagem de erro no histórico, igual `_omitRecoveryAttempt` do Pi), backoff exponencial **com jitter** (o do Pi não tem na camada do agente), máximo 3 a 5, teto 60 s, `retry-after` respeitado, abortável. Custo do turno falho entra em `apiErrorCost`, não em `costUsd` do agente (compara justo com Claude Code). Chamada órfã/resposta truncada: já resolvido pelo pi-ai (resultado sintético) e por `stopReason: "length"`; só conferir que o `loop.ts` não executa chamadas de uma mensagem cortada. **[I]**: validar com teste usando o provedor falso do pi-ai que devolve erro no turno N.
5. **Timeouts**: por ferramenta (padrão bash 120 s com dica de recuperação, já listado como item 12 em `docs/ESTUDOS-ANALISE.md`) e **ociosidade de stream** por turno (60 a 120 s sem token → abortar e tratar como `infra`).

**P2: retomada**
6. **Checkpoint por turno do laço**: gravar no SQLite (`.armes/armes.db`) após cada turno completo o histórico de mensagens e o gasto; `recover()` retoma do último turno completo, não do início do nó. Como no Pi, chamada sem resultado recebe "No result provided". Também trocar `appendFileSync` sem fsync por escrita atômica no ponto de checkpoint (**[I]**: o Pi aceita perder a última linha; para nós, melhor não).
7. **Retomada de lote do bench**: já pula o que está em `runs.jsonl`; acrescentar **lock/heartbeat** (arquivo com PID e hora) para detectar "lote anterior morreu", e **relatório de estado ao iniciar**: concluídos, pendentes, descartados por infra, gasto acumulado contra o teto, saldo, ordem em que vai retomar.
8. **Relatório ao reiniciar o app**: ampliar a mensagem do `recover()` com causa provável (queda, saldo, erro de API) lendo o último evento.

**P3: depois**
9. Fila offline: se a rede caiu, pausar (não falhar) e voltar sozinho com sondagem de rede, avisando na UI.
10. Teste de caos: provedor falso que injeta 429/502/stream cortado/402 em turnos aleatórios; critério de aceite = tarefa conclui, `costUsd` do agente igual ao do caso sem falha, `apiErrorCost` separado.

## 4. Comparação rápida

- **Claude Code** (`docs/CLAUDE-CODE-POR-DENTRO.md`, `docs/PARIDADE.md` linhas 7, 8 e 19): retomada de conversa (`--continue/--resume`), interrupção sem perder trabalho, **checkpoints de arquivo com `/rewind`**, Bash com `timeout` e execução em segundo plano. O próprio CLI repete erros de API antes de devolver o JSON (por isso `is_error` com `subtype: "success"` já chega depois das tentativas, **[I]**). O Armes tem só a retomada por grafo; checkpoint de arquivo é a lacuna L8.
- **Pi**: melhor classificação de erros do trio (lista longa de padrões reais de gateways, aprendida com issues), retry em duas camadas, sessão JSONL tolerante a linha quebrada. Pior em: sem jitter na camada do agente, sem tratamento próprio de 402, sem checkpoint de arquivo.
- **Pesquisa** (`docs/ESTUDOS-ANALISE.md`, itens 8 e 12): só trata **detectores de timeout repetido** e **timeout por chamada de shell**; não cobre erro de infraestrutura. Esta análise é o que fecha esse buraco.

## 5. Decisão que depende do Breno
Nenhuma bloqueante. Sugestão de ordem: P0 (itens 1 a 3) antes de gastar mais saldo em v17/v18/v19; P1 em seguida, porque erros de rede no meio do laço **distorcem a taxa de acerto do Armes contra o Claude Code**, que repete sozinho.

## 6. O que foi implementado (2026-12-07)

- P0 itens 1 a 3: `src/providers/failure.ts` (classes `infra`, `fatal_conta`, `tarefa` e `desconhecido`), `kindFromStatus(402) → budget`, regras do lote em `bench/vs-claude-code/batch.mjs`, usadas por `run.mjs` (saída 3 quando para; `infra-erros.jsonl` ao lado do `--out`).
- P1 item 4: `runAgentLoop` repete o turno em falha de infraestrutura (3 vezes, 5 s a 60 s); o custo falho vai para `apiErrorCostUsd`. Não repete se texto parcial já foi para a tela.
- `desconhecido` (erro não reconhecido, ex.: 400) não repete nem entra na amostra; o lote segue.
- P1 item 5, parte do stream (2026-12-08): `idleTimeoutMs` em `runAgentLoop` (padrão 180 s, 0 desliga). Sem nenhum evento do stream (texto, raciocínio ou chamada de ferramenta, via `onActivity` nos drivers) o turno é abortado e tratado como `infra`: repete com backoff e o custo do turno vai para `apiErrorCostUsd`. Parar continua sendo interrupção, não repetição. Timeout de bash (120 s padrão, `timeout_ms` até 600 s) já existia. Testes em `test/resiliencia.test.ts`.
- P2 (2026-12-08):
  - Item 6: `runAgentLoop` ganhou `resume` e o gancho `onCheckpoint`; o `toolTask` grava o histórico do laço no SQLite (`loop_checkpoints`) ao fim de cada turno completo e o apaga quando o nó termina por qualquer caminho que não seja queda. Depois de uma queda o nó volta com o histórico restaurado (aviso `[retomado do turno N]`). O motor de grafo agora grava um checkpoint inicial, para que a queda no primeiro nó também permita retomar. O turno que estava em andamento na queda é refeito; o que já foi gravado no projeto fica.
  - Item 7: `bench/vs-claude-code/batch.mjs` e `run.mjs` com `<out>.lock` (PID e heartbeat de 10 s; recusa se o outro lote está vivo, retoma se morreu) e relatório de estado ao iniciar e ao terminar (concluídos, pendentes, descartados por infra, gasto contra o teto). Testes em `test/batch-lock.test.ts`. O relatório do fim aproxima os pendentes pelos últimos `skipped`.
  - Item 8: o aviso ao reiniciar o app diz a última atividade gravada (ferramenta ou agente e a hora).
  - Limites: o checkpoint não guarda o `nudges` nem outros contadores do laço, só o histórico; sem escrita atômica além da transação do SQLite; não foi testado com queda real do processo, só com a Session simulada.
- `bench/hard/run.mjs` e `bench/multi/run-single.mjs` (2026-12-08): usam `classifyFailure` e `apiErrorDecision` (em `batch.mjs`). Erro de infraestrutura repete com espera exponencial e variação (antes: 20 s lineares), erro de conta/chave para o lote (saída 3), erro desconhecido descarta sem repetir; tudo registrado em `infra-erros.jsonl` ao lado do `--out`. Não rodei com a CLI do Claude: só carreguei os scripts sem tarefas e testei a decisão.
- P3 (2026-12-08):
  - Item 9: fila offline. Se as tentativas acabam por falha de **conectividade** (`isConnectivityFailure`: ECONNRESET, ENOTFOUND, EAI_AGAIN, fetch failed, timeout de stream etc.), `runAgentLoop` pausa em vez de falhar e consulta `onlineProbe` (padrão no app: conexão TCP com 1.1.1.1:443) a cada 5 s, dobrando até 30 s, por até 30 min (`offlineMaxMs`). Quando a rede volta, as tentativas recomeçam. O texto do agente mostra `[sem rede: ...]` e `[rede de volta ...]`. Erro de servidor (5xx) não pausa; Parar interrompe a pausa. Falta avisar a UI com um evento próprio (hoje só vai para o texto do agente).
  - Item 10: teste de caos em `test/resiliencia.test.ts` (8 sementes): 429, 502, conexão caída, stream cortado e stream parado em turnos aleatórios; critério cumprido: mesma conclusão, mesmo número de turnos, `costUsd` igual ao do caso sem falhas e o gasto das falhas em `apiErrorCostUsd`. Há também o caso de 402 no meio (para na hora, gasto guardado). É provedor falso: não prova nada sobre a rede real.
- Falta: aviso de offline como evento da UI (conta B) e medir o comportamento com queda de rede real.
