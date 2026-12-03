Estou revisando um PR em que alguém trocou `JSON.parse(JSON.stringify(x))` por `{ ...x }` "pra ficar mais rápido", e outra pessoa sugeriu `structuredClone`. Rodei `copias.mjs` e não entendi direito as três saídas.

Explica no `answer.md`, linha por linha, o que cada `console.log` imprime e por que, e qual a diferença prática entre os três jeitos de copiar (o que cada um preserva e o que quebra). No fim, diz qual você usaria nesse objeto.
