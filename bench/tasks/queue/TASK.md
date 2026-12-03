# Tarefa: corrigir bugs em uma fila de jobs (jobqueue)

Já existe `queue.mjs` (Node 22, ES modules, sem dependências) com uma fila de jobs assíncronos e `test/visible.test.mjs` (rode `node --test test/visible.test.mjs`; **todos passam**). Mesmo assim o código **tem bugs** em relação à especificação abaixo, e testes ocultos os exercitam, junto com o resto do comportamento. Encontre e corrija os bugs **sem mudar a API** nem o comportamento já correto. Você pode refatorar, mas mantenha as exportações.

## Especificação
`new JobQueue({ concurrency = 2, retries = 0, backoffMs = (tentativa) => 0, timeoutMs = 0 })`. Exporta também `TimeoutError` e `CancelError` (com `name` igual ao nome da classe).

- `add(fn, { priority = 0, id, retries, timeoutMs } = {})` → `Promise` com o resultado de `fn`. O `id` padrão é `"j1"`, `"j2"`, ... (contador da fila). `fn` recebe `{ attempt, signal }`; `attempt` começa em 1 e `signal` é um `AbortSignal`. `fn` pode ser síncrona, assíncrona ou lançar de forma síncrona.
- **Ordem**: roda primeiro o job pendente de **maior** `priority`; em empate, **FIFO** (ordem de chegada do `add`). Um job que volta de uma espera de retry mantém a posição de chegada original.
- **Concorrência**: no máximo `concurrency` jobs em execução ao mesmo tempo; um slot livre é preenchido imediatamente.
- **Retries**: se `fn` rejeitar (ou lançar, inclusive de forma síncrona) ou estourar o tempo, o job é tentado de novo, até `retries` **tentativas adicionais** (então no máximo `1 + retries` execuções), esperando `backoffMs(tentativa que acabou de falhar)` milissegundos antes de voltar à fila (durante a espera o job não ocupa slot). Na falha final, a `Promise` rejeita com o **último** erro.
- **Timeout**: se `timeoutMs > 0` e a tentativa não terminar nesse tempo, o `signal` é abortado e a tentativa falha com `TimeoutError` (conta como tentativa falha: retries se aplicam). Se a tentativa terminar a tempo, **o timeout não tem nenhum efeito depois**. Resultado tardio de uma tentativa que já estourou o tempo é ignorado.
- `cancel(id)` → `boolean`. Job pendente ou em espera de retry: sai da fila e a `Promise` rejeita com `CancelError`; job em execução: o `signal` é abortado, o slot é liberado na hora e a `Promise` rejeita com `CancelError`. Retorna `true`; para id desconhecido ou já terminado, `false`.
- `drain()` → `Promise` que resolve quando **não há** job em execução, pendente **nem em espera de retry** (resolve já, se estiver ocioso).
- `stats()` → `{ pending, running, waiting, done, failed, cancelled }`: `done` = jobs que terminaram com sucesso; `failed` = jobs que falharam de forma final (incluindo por timeout); `cancelled` = jobs cancelados; `waiting` = jobs esperando um retry.
