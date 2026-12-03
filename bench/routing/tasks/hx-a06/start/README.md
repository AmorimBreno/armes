# expr

`evaluate(src, vars = {})` -> valor (number | string | boolean | null). `ExprError extends Error` com `line`, `col` (1-based, contados em unidades UTF-16; `\n` incrementa a linha e volta a coluna para 1) e `message` contendo `"<line>:<col>"`.

## Léxico
- Espaços (` `, `\t`, `\r`, `\n`) são ignorados.
- Número: `\d+(\.\d+)?([eE][+-]?\d+)?`. (`.5` e `5.` não são números válidos: o `.` vira token e dá erro de sintaxe.)
- String: `"..."` ou `'...'`. Escapes: `\n \t \r \\ \" \' \uXXXX` (4 hex). Qualquer outro escape é erro na posição da barra invertida. Quebra de linha crua dentro da string = string não terminada.
- Identificador: `[A-Za-z_][A-Za-z0-9_]*`; `true`, `false`, `null` são literais.
- Operadores (casamento do mais longo): `** && || == != <= >= + - * / % < > ! ? : ( ) .`. Qualquer outro caractere (ex.: `&`, `=`, `@`) é erro de sintaxe nele.

## Gramática (da menor para a maior precedência)
1. ternário `c ? a : b` (associativo à direita; `a` e `b` são expressões completas)
2. `||`   3. `&&`   4. `==` `!=` (assoc. à esquerda)   5. `<` `<=` `>` `>=` (assoc. à esquerda)
6. `+` `-` (esq.)   7. `*` `/` `%` (esq.)
8. unário prefixo `-` e `!` (operando é outro unário ou potência)
9. `**` (assoc. à direita; operando esquerdo é um postfix, o direito é um unário): `-2 ** 2` = -4, `2 ** -1` = 0.5, `2 ** 3 ** 2` = 512
10. postfix: `ident.campo.campo` (só em identificadores) e primários: literal, identificador, `( expr )`.

O código é todo analisado ANTES de avaliar: erro de sintaxe vence qualquer erro de avaliação, mesmo em ramo que seria curto-circuitado.
Sintaxe: token inesperado -> posição do token; fim da entrada inesperado (inclusive entrada vazia) -> posição logo APÓS o último caractere;
tokens sobrando depois da expressão completa -> posição do primeiro token sobrando; string não terminada -> posição da aspa de abertura.

## Avaliação (da esquerda para a direita; operandos são avaliados antes de checar o operador)
- Variável inexistente em `vars` (só propriedades próprias; `toString`, `__proto__` etc. NÃO existem) -> erro na posição do identificador.
  `a.b`: se `a` não é objeto (ou é null) ou não tem `b` próprio -> erro na posição do identificador depois do ponto (`b`).
- `+`: number+number ou string+string; qualquer outra combinação -> erro na posição do `+`. `- * / % **`: só number.
  `/` ou `%` com divisor 0 -> erro na posição do operador. Resultado não finito (ex.: `2 ** 2000`) -> erro na posição do operador. `%` segue o JS (sinal do dividendo).
- Unário `-`: number; `!`: boolean; erro na posição do operador unário.
- `< <= > >=`: dois numbers ou duas strings (ordem por unidade de código); senão erro na posição do operador.
- `==` / `!=`: igualdade estrita; tipos diferentes dão false/true sem erro.
- `&&` / `||`: operandos boolean (senão erro na posição do operador); o lado direito só é avaliado se necessário. Resultado boolean.
  O erro de tipo do lado esquerdo vale mesmo se o direito não seria avaliado; para o lado direito avaliado, também vale.
- Ternário: condição boolean (senão erro na posição do `?`); só o ramo escolhido é avaliado.
