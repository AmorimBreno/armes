# checkout-core

Módulos: `memo` (memoização), `pricing` (cotação), `cart` (resumo para a tela), `rates` (câmbio, assíncrono), `format`.

## Contrato de `memoize(fn, opts)`

Opções: `key(...args) -> string` (opcional), `ttl` em ms (padrão `Infinity`), `max` entradas (padrão `Infinity`), `now()` relógio (padrão `Date.now`).

- **Chave padrão.** Duas chamadas só compartilham cache se seus argumentos forem equivalentes por VALOR: `undefined` != `null`, `1` != `"1"`, `NaN` == `NaN`, `0` == `-0`, `Set`/`Map` comparados pelo conteúdo (sem importar a ordem de inserção), `Date` pelo instante, objetos simples sem importar a ordem das chaves, arrays pela ordem. Nenhuma combinação de argumentos diferentes pode colidir (ex.: `f("a|b")` vs `f("a","b")`). Argumentos não serializáveis (funções) ou circulares levantam `TypeError`.
- **Isolamento.** O valor guardado é um instantâneo do que `fn` devolveu no momento da chamada (se `fn` alterar o objeto depois, o cache não muda). Cada chamada, inclusive a que causou o cálculo, recebe sua própria cópia: alterar o resultado recebido nunca afeta chamadas futuras nem outros chamadores. Vale também para o valor de promises resolvidas (cada `await` recebe uma cópia).
- **TTL.** Uma entrada é válida enquanto `now() - guardadoEm < ttl` (no instante exato `ttl` já expirou). Para funções assíncronas `guardadoEm` é o momento em que a promise LIQUIDOU, e uma chamada em andamento nunca expira.
- **Concorrência.** Chamadas com a mesma chave enquanto a primeira ainda está em andamento compartilham a mesma execução (`fn` roda uma vez).
- **Erros.** Exceção síncrona ou promise rejeitada nunca fica em cache: a chamada seguinte executa `fn` de novo. Todos os chamadores que estavam esperando a execução que falhou recebem o erro.
- **Limite.** Com `max`, quando passa do limite sai a entrada usada há mais tempo (leitura que acerta o cache conta como uso). Entradas em andamento contam.
- `memoized.clear()` esvazia o cache (execuções em andamento continuam e entregam seu resultado aos seus chamadores, mas não repovoam o cache); `memoized.size` é o número de entradas.
- Se `fn` devolve uma promise (ou thenable), `memoized` sempre devolve uma promise.
