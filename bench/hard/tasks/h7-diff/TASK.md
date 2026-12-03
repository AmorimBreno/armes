# Diff mínimo de linhas, patch e hunks

Implemente em `src/diff.js` (ESM, Node 22, sem dependências):

- `diff(a, b)`: recebe dois arrays de strings (linhas) e devolve um array de operações `{ type, line }`, com `type` em `'equal' | 'delete' | 'insert'`. Ao percorrer as operações em ordem: `equal` consome uma linha de `a` e uma de `b` (iguais), `delete` consome uma linha de `a`, `insert` consome uma linha de `b`. Todas as linhas de `a` e `b` devem ser consumidas, na ordem. O script deve ser **mínimo**: o número de `delete` + `insert` é o menor possível (igual a `|a| + |b| - 2·LCS(a, b)`). Em empate entre scripts mínimos, qualquer um serve, mas o resultado precisa ser sempre válido e mínimo.
- `patch(a, ops)`: aplica as operações a `a` e devolve o array `b` resultante. Deve lançar `Error` se as operações não casam com `a` (linha que não bate com `equal`/`delete`, ou `a` consumido a mais ou a menos).
- `invert(ops)`: troca `delete` por `insert` e vice-versa (então `patch(b, invert(diff(a, b)))` devolve `a`).
- `hunks(ops, context = 3)`: agrupa as operações em hunks no estilo do diff unificado. Cada hunk é `{ aStart, aCount, bStart, bCount, ops }`. Um hunk contém um grupo de alterações com até `context` linhas `equal` antes e depois; dois grupos de alterações entram no **mesmo** hunk quando o trecho de linhas iguais entre eles tem **no máximo `2 * context`** linhas (as linhas iguais do meio entram todas no hunk). `aStart`/`bStart` são índices **1-based** da primeira linha do hunk em `a`/`b`; quando `aCount` (ou `bCount`) é 0, o respectivo start é o número da linha **anterior** ao ponto de inserção (0 no topo), como no diff unificado do GNU. Sem alterações, devolve `[]`. `context = 0` é permitido.

**Desempenho**: os testes incluem arquivos de 20 000 linhas com poucas alterações (precisa rodar bem abaixo de 2 s e sem estourar a memória; uma tabela de programação dinâmica O(n·m) não passa) e dois arquivos de 1 500 linhas completamente diferentes (distância de edição 3 000; deve terminar em poucos segundos).

Rode `node --test test/` para verificar o que já funciona.
