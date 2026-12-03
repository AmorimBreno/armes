# pool

Pool de execução assíncrona com limite de concorrência, retry com backoff e deduplicação por chave.

```js
import { createPool } from "./src/index.mjs";
const pool = createPool({ concurrency: 2, retries: 2, backoff: (n) => 100 * 2 ** n, sleep });
const v = await pool.run(({ signal, attempt }) => fetchThing(signal), { signal, key: "thing:42" });
pool.stats(); // { active, queued, flights }
```

## Contrato

- `createPool({ concurrency = 1, retries = 0, backoff = (n) => 10 * 2 ** n, sleep = defaultSleep })`.
  `sleep(ms)` devolve uma promise; **não** recebe signal e não é cancelável (pode ser trocado por um fake nos testes).
- `run(fn, { signal, key })` chama `fn({ signal, attempt })` (attempt começa em 0) e resolve/rejeita com o resultado da execução.
- No máximo `concurrency` execuções de `fn` ao mesmo tempo. A fila é FIFO.
- `stats()` devolve `{ active, queued, flights }`: execuções ocupando vaga, chamadas esperando vaga, e execuções compartilhadas por key ainda abertas.

### Cancelamento (`signal` passado em `run`)

- Cancelado na fila: `run` rejeita imediatamente com erro de `name === "AbortError"`, `fn` nunca é chamada, não consome vaga e some de `stats().queued`.
- Já cancelado ao chamar `run`: rejeita com AbortError sem chamar `fn`.
- Cancelado com `fn` executando: o `signal` recebido por `fn` é abortado, `run` rejeita imediatamente com AbortError, mas a vaga só é devolvida quando a promise de `fn` de fato terminar (o trabalho ainda está rodando). Uma falha de `fn` nesse estado não gera nova tentativa.
- Cancelado durante o backoff entre tentativas: `run` rejeita imediatamente com AbortError, a vaga é devolvida imediatamente, e nenhuma tentativa nova acontece, mesmo que o `sleep` termine depois.

### Retry

- Se `fn` rejeitar e ainda restarem tentativas (`retries` = tentativas extras) e o erro não tiver `permanent === true`, espera `backoff(n)` ms (n = índice 0-based da tentativa que falhou) e tenta de novo, mantendo a vaga.
- Esgotadas as tentativas, rejeita com o último erro.

### Deduplicação (`key`)

- Chamadas simultâneas com a mesma `key` compartilham UMA execução (`fn` da primeira chamada); todas recebem o mesmo resultado/erro.
- Cada chamador tem seu próprio signal: cancelar um chamador rejeita só aquele chamador. A execução compartilhada só é abortada quando TODOS os chamadores que estavam nela cancelaram.
- Quando a execução compartilhada é abortada por falta de interessados, ela deixa de aceitar novos chamadores: uma chamada nova com a mesma `key` começa uma execução nova.
- Terminada a execução (sucesso ou erro), a `key` é liberada e a próxima chamada executa `fn` de novo.
