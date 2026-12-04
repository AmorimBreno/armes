# m3-lume: divisão ideal (controle "feito à mão" para o orquestrador)

Não vai para o workspace. Tipo: **pipeline em camadas com interfaces fixadas na especificação**. As camadas são testadas separadamente, então podem ser feitas em paralelo desde que cada subagente respeite o formato de tokens (seção 2) e de AST (seção 3) do TASK.md.

| subtarefa | dono dos arquivos | entrada → saída | seção | referência |
|---|---|---|---|---|
| S1 lexer | `src/lexer.js` | texto → `[{type, value, line, col}]` + `eof` | 2 | ~95 linhas |
| S2 parser | `src/parser.js` | tokens (ou texto) → AST da tabela | 3 | ~250 linhas |
| S3 valores e embutidas | `src/values.js`, `src/builtins.js` | `formatValue`, `equals`, `typeName`, `truthy`, classes de função; tabela de embutidas recebendo `(args, ctx)` | 4.1, 4.5 | ~60 + ~95 linhas |
| S4 interpretador | `src/interpreter.js` | AST → `{ output, value }` | 4.2–4.4 | ~290 linhas |

- **Dependências**: S2 importa `tokenize` de S1 só por conveniência (`parse(texto)`); os testes do parser podem rodar com tokens. S4 depende das interfaces de S2 (AST) e S3 (valores/embutidas); com a AST fixada no TASK.md, S4 pode começar em paralelo usando a tabela de nós como contrato.
- **Interface interna sugerida entre S3 e S4** (não fixada no TASK.md, o orquestrador precisa passar aos dois): `values.js` exporta `LumeFunction(name, params, body, env)`, `Builtin(name, fn)`, `truthy`, `equals`, `typeName`, `formatValue`, `isCallable`; `builtins.js` exporta `createBuiltins()` → `Map(nome → Builtin)`; cada embutida é `fn(args, ctx)` com `ctx.call(f, args)` e `ctx.print(linha)`; erros de embutida são `RuntimeError` sem linha e o interpretador preenche a linha da chamada.
- **Paralelismo**: S1, S2, S3 em paralelo; S4 em paralelo com contrato, ou logo depois de S3.
- **Junção**: rodar os testes visíveis; o risco está nas fronteiras (S2 gerar `line` errado, S4 assumir campos diferentes da tabela, `formatValue` com aspas aninhadas).
- **Pontos de risco**: S1 `1..5` e `3.foo`, posições de erro; S2 precedência de `not`, `**` com unário, não associatividade, `{` como bloco, `break` dentro de função dentro de laço; S4 `0` verdadeiro, módulo com sinal do divisor, ligação nova por iteração, cópia no `for`, `maxSteps` com corpo vazio, escopo do corpo da função = escopo dos parâmetros.
