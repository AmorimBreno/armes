# Tarefa: avaliador de expressões

Implemente `evaluate(expr, vars = {})` em `src/expr.js` (export nomeado, ESM, sem usar `eval`/`Function`).

- Números (inclusive decimais como `2.5`), operadores `+ - * / ^`, parênteses, variáveis (identificadores `[a-zA-Z_]\w*` buscados em `vars`).
- Precedência: `^` > `* /` > `+ -`. `^` é associativo à direita (`2^3^2 = 512`). `* / + -` associam à esquerda.
- Menos unário: `-3`, `2*-3`, `-(1+2)`, `--3 = 3`. Atenção: `-2^2 = -4` (o `^` liga mais forte que o menos unário).
- Espaços são ignorados.
- Erros: expressão malformada (token inesperado, parêntese sem par, vazia) lança `SyntaxError`; variável inexistente lança `ReferenceError`; divisão por zero lança `RangeError`.
