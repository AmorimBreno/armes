# saga-runner

Workflows são listas **sequenciais** de passos. Cada passo: `{ name, run(ctx), compensate?(ctx), retry?: {max, baseMs, capMs} }`.

## Módulos
- `registry.mjs`: `createRegistry()` -> `{ define(name, steps), get(name) }` (`get` lança `UnknownWorkflowError`).
- `storage.mjs`: interface assíncrona `{ append(key, text), read(key) -> string ('' se não existe), write(key, text) }`. `append` pode falhar no meio (processo morre); `write` substitui o conteúdo de forma atômica. `createMemoryStorage()` e `createFileStorage(dir)`. Em arquivo, a chave é o nome do arquivo dentro de `dir`; chaves com `/`, `\`, `..` ou vazias lançam `TypeError`; `dir` é criado se não existir.
- `journal.mjs`: `openJournal(storage, runId)` -> `{ records, append(rec) }`. Um registro = uma linha JSON terminada em `\n`, gravada num único `append`. Ao abrir, uma cauda sem `\n` final é descartada (é lixo de escrita interrompida) e o arquivo é reescrito sem ela; linha inválida no meio lança `JournalCorruptError`.
- `state.mjs`: `initialState()`, `reduce(state, rec)` (puro) e `toView(state)`.
- `retry.mjs`: `normalizePolicy`, `backoffMs(policy, attempt)`.
- `clock.mjs`: `now()`, `sleep(ms)`.

## Registros do journal
`run{wf,input}`, `step_start{step,attempt}`, `step_ok{step,output}`, `step_fail{step,attempt,error,retryAt,final}`, `comp_start{step}`, `comp_ok{step}`, `done`, `rolled_back`, `stuck{step,error}`.

## Motor
- `start(runId, wfName, input)`: erro `RunExistsError` se o journal da execução já tem registros (um journal vazio, ou só com cauda descartada, conta como inexistente). Grava `run` e executa até um estado terminal. Devolve `toView` do estado final.
- `resume(runId)`: reconstrói o estado do journal e continua. `UnknownRunError` se não há registros. Execução já terminal (`completed`, `rolled_back`) devolve a view sem chamar nada. `stuck` tenta de novo a compensação que falhou. Duas chamadas concorrentes de `resume` no MESMO motor para a mesma execução compartilham a mesma execução em andamento (uma só rodada de ações); `start` durante uma execução em andamento da mesma id lança `RunExistsError`.
- `status(runId)`: view do journal, sem executar nada (`UnknownRunError` se não existir).
- Passo `run(ctx)` recebe `ctx = { runId, input, outputs, attempt, key }` onde `outputs` é uma cópia (mutá-la não afeta nada), `key = "<runId>:<step>"`. Compensação recebe o mesmo `ctx` mais `output` (saída do passo) e `key = "<runId>:<step>:comp"`.
- Fluxo normal: `step_start` antes de chamar `run`; `step_ok` depois, com a saída. Ao fim de todos os passos, `done`.
- Falha de `run`: se `error.retryable === false` ou `attempt >= policy.max`, é final; senão grava `step_fail` com `retryAt = clock.now() + backoffMs(policy, attempt)`, espera até `retryAt` (`clock.sleep(retryAt - clock.now())` só se for positivo) e tenta de novo com `attempt + 1`. O `error` gravado é `{name, message}`.
- Falha final: grava `step_fail` com `final: true` e compensa, na ordem inversa de conclusão, apenas os passos concluídos que têm `compensate`: `comp_start`, chama, `comp_ok`. Terminando, `rolled_back`. Se uma compensação lança, grava `stuck` e para (a view tem status `stuck`).
- Tudo que o motor devolve/expõe (saídas, erros) deve ser idêntico ao que se obtém reconstruindo do journal (ou seja: o que passa por JSON; `undefined` vira `null`, `Date` vira string).

## Garantias de retomada
- Passo com `step_ok` no journal nunca é chamado de novo; compensação com `comp_ok` idem.
- Passo com `step_start` sem resultado é chamado de novo com o MESMO `attempt` e a mesma `key` (as ações são idempotentes pela `key`), sem gravar outro `step_start`.
- Depois de `step_fail` não final, a retomada espera só o que falta de `retryAt` e continua com `attempt + 1`.
- Compensação com `comp_start` sem `comp_ok` é chamada de novo.
- Cauda de journal truncada (escrita interrompida) é ignorada, e o que ela representava é simplesmente refeito.
