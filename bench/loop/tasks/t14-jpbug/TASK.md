# Tarefa: corrigir o JSONPath simplificado

O arquivo `src/jp.js` já implementa `query`, mas tem BUGS. Corrija-o para cumprir a especificação abaixo. Não reescreva do zero sem necessidade.

Em `src/jp.js` exporte `query(doc, path)` -> array com os valores encontrados, em ORDEM DE DOCUMENTO (busca em profundidade; chaves de objeto na ordem de inserção; arrays por índice).

Sintaxe de `path` (sempre começa com `$`):
- `.nome` ou `['nome']`/`["nome"]`: propriedade de objeto (nome com `[A-Za-z0-9_]` após o ponto; entre colchetes qualquer texto).
- `[n]`: índice de array (n >= 0; índice negativo `[-1]` conta do fim).
- `[*]` ou `.*`: todos os elementos de um array OU todos os valores de um objeto.
- `..nome` (descida recursiva): aplica `.nome` ao nó atual e a todos os descendentes (o nó atual primeiro, depois filhos em ordem de documento). `..*` e `..[n]` também valem, com a mesma ideia.
- `[a:b]`: fatia de array, `a` inclusive, `b` exclusive, ambos opcionais, aceitam negativos como em `Array.prototype.slice`.
- `[?(@.campo)]`: filtro: mantém os elementos (de array ou valores de objeto) cujo `campo` existe e é "truthy" em JS; `[?(@.campo==valor)]`/`!=`/`<`/`>`/`<=`/`>=` com valor literal número, string entre aspas simples ou duplas, `true`, `false` ou `null` (comparação estrita; `<`/`>` só entre números ou só entre strings, senão falso). `@.campo` aceita um único nível de propriedade.
Passos que não casam produzem vazio (sem erro). Valores `null` encontrados SÃO incluídos no resultado. `$` sozinho devolve `[doc]`.
Path inválido (não começa com `$`, colchete não fechado, token desconhecido): `SyntaxError`.
