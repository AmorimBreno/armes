# Álgebra de conjuntos de intervalos

Implemente em `src/intervals.js` (ESM, Node 22, sem dependências) uma pequena biblioteca de **conjuntos de números reais** formados por intervalos com extremos abertos ou fechados e limites infinitos.

Um intervalo é um objeto `{ lo, hi, loClosed, hiClosed }` (`lo` e `hi` são números, podendo ser `-Infinity`/`Infinity`). Um conjunto é um array de intervalos. As **entradas** podem estar fora de ordem, sobrepostas, vazias ou com flags de fechado em extremo infinito (um extremo infinito é sempre aberto, trate `loClosed: true` com `lo = -Infinity` como aberto). Um intervalo é **vazio** se `lo > hi`, ou se `lo === hi` e não for fechado nos dois lados (`[2,2]` é o ponto `{2}`; `(2,2)`, `[2,2)` e `[3,1]` são vazios).

Funções a exportar:
- `normalize(set)`: forma **canônica**: sem intervalos vazios, ordenados por `lo`, e **fundidos o máximo possível**: dois intervalos se fundem se se sobrepõem ou se se tocam e pelo menos um deles contém o ponto de contato (`[1,2) ∪ [2,3]` vira `[1,3]`; `[1,2) ∪ (2,3]` **não** se funde, pois falta o ponto 2). Extremos infinitos sempre com flag `false`. Cada objeto de saída tem exatamente as quatro propriedades. Não modifique a entrada.
- `union(a, b)`, `intersect(a, b)`, `difference(a, b)` (pontos de `a` que não estão em `b`), `symmetricDifference(a, b)`, `complement(a)` (em ℝ): todas retornam o resultado canônico.
- `contains(set, x)`: booleano para um número `x`.
- `isSubset(a, b)`: `a ⊆ b`.
- `measure(set)`: comprimento total (soma dos `hi - lo` do conjunto normalizado; `Infinity` se ilimitado; `0` se vazio ou só pontos).
- `format(set)`: texto do conjunto normalizado. Intervalos separados por `" ∪ "`, no formato `[1, 3)`, `(-∞, 2]`, `(5, +∞)`; um ponto é `{3}`; o conjunto vazio é `∅`. Números com `String(n)`.
- `parse(text)`: inverso de `format`, devolvendo o conjunto normalizado. Aceita espaços extras em qualquer lugar, `U` ou `∪` como união, `∞`, `+∞`, `-∞`, `inf`, `+inf`, `-inf`, números decimais e negativos, e `∅`. Entrada inválida lança `SyntaxError`.

Rode `node --test test/` para verificar o que já funciona; os testes definitivos são bem mais extensos.
