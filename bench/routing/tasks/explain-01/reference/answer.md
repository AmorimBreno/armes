`Array.prototype.map` chama o callback com três argumentos: `(elemento, índice, array)`. Como `parseInt(string, radix)` aceita um segundo parâmetro (a base), o índice vira a base:

- índice 0 -> `parseInt("10", 0)`: base 0 é tratada como 10 -> `10`
- índice 1 -> `parseInt("10", 1)`: base 1 não existe (inválida) -> `NaN`
- índice 2 -> `parseInt("10", 2)`: base 2 (binário) -> `2`
- índice 3 -> `parseInt("10", 3)`: base 3 -> `3`

Correção: `entradas.map((s) => parseInt(s, 10))` ou `entradas.map(Number)`.
