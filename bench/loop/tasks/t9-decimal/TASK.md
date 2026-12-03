# Tarefa: aritmética decimal exata com strings

Em `src/decimal.js` exporte `add(a, b)`, `sub(a, b)`, `mul(a, b)` e `div(a, b, escala)`. Entradas e saídas são strings decimais (sem notação científica, sem BigInt de ponto flutuante: use BigInt para os dígitos ou aritmética de strings; nunca `Number`).

Formato de entrada: `[+-]?\d+(\.\d+)?` (ex.: "12", "-0.50", "+3.140"). Qualquer outra coisa (incluindo ".5", "5.", "1e3", "", espaços): `SyntaxError`.

Escala = número de casas decimais da string. Regras de saída:
- `add`/`sub`: escala do resultado = max(escala a, escala b). `add("1.5","2.25") = "3.75"`, `add("1.50","2.5") = "4.00"`.
- `mul`: escala do resultado = escala a + escala b, sem remover zeros. `mul("1.5","2.0") = "3.00"`.
- `div(a, b, escala)`: resultado com exatamente `escala` casas decimais (inteiro >= 0, senão `RangeError`), arredondado por HALF_EVEN (empate vai para o dígito par). `b` zero (qualquer escala): `RangeError`. `div("1","3",4) = "0.3333"`, `div("2","3",2) = "0.67"`, `div("1","8",2) = "0.12"`, `div("3","8",2) = "0.38"`, `div("7","2",0) = "4"`, `div("5","2",0) = "2"`.
- Sem sinal `+` na saída. Zero nunca é negativo: `sub("1.0","1.0") = "0.0"`, `mul("-0","5") = "0"`, `div("-1","3",0) = "0"`.
- Resultado negativo: prefixo "-" (ex.: `sub("1","2.5") = "-1.5"`).
- Sem zeros à esquerda na parte inteira (exceto o próprio "0"): `add("007","1") = "8"`.
