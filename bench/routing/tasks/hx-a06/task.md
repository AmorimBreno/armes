Quero um mini avaliador de expressões em `src/expr.mjs` para as regras de configuração do nosso painel (ex.: `user.age >= 18 && (plan == "pro" || credits > 10 * 2) ? "ok" : "negado"`).

Exporte `evaluate(src, vars = {})` e a classe `ExprError`. Tem que suportar: números (`3`, `2.5`, `1e3`), strings com aspas simples ou duplas e escapes, `true`/`false`/`null`, variáveis e acesso a campos (`user.address.city`), parênteses, unários `-` e `!`, `**` , `* / %`, `+ -`, comparações, `== !=`, `&&`, `||` (com curto-circuito) e o ternário `? :`. A tabela de precedência, as regras de tipo e — importante — exatamente onde cada tipo de erro é apontado estão no README.md.

Erros: sempre `ExprError`, com `line` e `col` (1-based) e a mensagem contendo `linha:coluna`, ex.: `3:14`. A expressão pode ter várias linhas. Os testes de exemplo estão em test/; eles cobrem o básico, mas vou rodar uma bateria bem maior com expressões bizarras e entradas inválidas.
