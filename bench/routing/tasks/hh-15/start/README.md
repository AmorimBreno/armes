# mini-web

Micro framework (estilo Koa/Express) sem dependências: `createApp()` -> `{use, get, post, on, once, off, emit, handle}`.

## Semântica

**Cadeia (`compose`)**: cada camada é `(ctx, next)`. O código antes de `await next()` roda na ordem de registro e o código
depois roda na ordem inversa; `next()` devolve uma promise que só resolve quando todo o restante da cadeia terminou.
Chamar `next()` duas vezes na mesma camada rejeita a segunda chamada com `Error("next() called multiple times")` e **não**
executa o restante de novo. Erros síncronos ou assíncronos viram rejeição de `next()` e do `compose`.

**Router**: `use`, `get` e `post` formam uma pilha única na ordem de registro. Uma rota que casa executa seus handlers e,
se o último chamar `next()`, a cadeia segue para as camadas registradas depois. `use("/api", x)` só vale para caminhos
iguais ao prefixo ou que começam com `prefixo + "/"`; enquanto o código dessa camada roda (inclusive depois de `await`
e depois de `await next()`), `ctx.path` é relativo ao prefixo (`"/"` quando é igual) e `ctx.baseUrl` o acumula. Enquanto o
código **a jusante do mount** roda (camadas registradas depois), `ctx.path` e `ctx.baseUrl` voltam a ser os originais, e
ao sair, inclusive por erro, tudo é restaurado.

**Emitter**: `emit` chama os listeners na ordem de registro sobre uma cópia da lista (listeners adicionados ou removidos
durante o `emit` não alteram a rodada em curso). `once` remove o listener antes de chamá-lo. `off(evento, fn)` remove
uma instância, a registrada mais recentemente, inclusive se foi registrada com `once`. `emit("error")` sem listeners
lança o erro. `emitAsync` chama os listeners **em sequência**, esperando cada um terminar antes de chamar o próximo; se um
rejeitar, os seguintes não são chamados e a promise rejeita.

**App.handle(req)**: `emitAsync("request", ctx)`, cadeia, e sempre `emitAsync("response", ctx)` no fim (depois que todo o
código pós-`next` terminou). Erro na cadeia ou em listener de `request`: status `err.status ?? 500`, corpo
`{error: "internal_error"}` (ou a mensagem se `err.expose`) e `emit("error", err, ctx)`.

`node --test`
