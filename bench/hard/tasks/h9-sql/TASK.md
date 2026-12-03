# Mini motor SQL com semântica do SQLite

Implemente em `src/sql.js` (ESM, Node 22, **sem dependências**; é proibido usar `node:sqlite` ou qualquer biblioteca SQL) a função:

```js
query(tables, sql) -> array de linhas (cada linha é um array de valores)
```

`tables` é `{ [nome]: { columns: ['id', 'a', ...], rows: [[1, 5, ...], ...] } }`. Valores: inteiros, números reais, strings ou `null`. `sql` é **um** `SELECT`. Os testes comparam o resultado com o do **SQLite real** (tabelas criadas sem tipos declarados, ou seja, sem afinidade de coluna) em milhares de consultas geradas aleatoriamente. A semântica é a do SQLite, inclusive nos detalhes:

- Inteiro dividido por inteiro é divisão inteira (trunca para zero: `7/2 = 3`, `-7/2 = -3`); com algum operando real, é real (`7/2.0 = 3.5`). Divisão ou módulo por zero dá `NULL`. `%` só em inteiros. Qualquer aritmética com `NULL` dá `NULL`. `||` concatena (e converte número em texto).
- Lógica de três valores: `NULL AND FALSE = FALSE`, `NULL OR TRUE = TRUE`, `NOT NULL = NULL`; `WHERE`/`HAVING`/`ON` só aceitam linhas cuja condição seja verdadeira. Comparações com `NULL` dão `NULL` (use `IS`, `IS NOT`, `IS NULL`, `IS NOT NULL`; `IS` compara `NULL IS NULL` como verdadeiro). Booleanos são os inteiros 1 e 0 (`SELECT 1 < 2` devolve `1`).
- Ordem entre tipos: `NULL` < números < texto; texto compara byte a byte (binário). Número com texto nunca são iguais. Em `ORDER BY` ascendente `NULL` vem primeiro, em descendente por último.
- `LIKE` não diferencia maiúsculas e minúsculas (só ASCII), com `%` e `_`; `x NOT LIKE y`. `IN (lista)` com `NULL` segue a lógica de três valores (`1 IN (2, NULL)` é `NULL`). `BETWEEN a AND b` é `x >= a AND x <= b`.
- Agregações: `COUNT(*)`, `COUNT(e)`, `COUNT(DISTINCT e)`, `SUM`, `AVG`, `MIN`, `MAX` (ignoram `NULL`; `SUM`/`AVG`/`MIN`/`MAX` de nada dá `NULL`, `COUNT` dá 0; `SUM` de inteiros é inteiro; `AVG` é sempre real). Sem `GROUP BY`, uma consulta com agregados devolve exatamente uma linha, mesmo com zero linhas de entrada. Grupos de `GROUP BY` tratam `NULL`s como iguais. `HAVING` pode usar agregados.
- Funções escalares: `COALESCE(...)`, `IFNULL(a,b)`, `NULLIF(a,b)`, `ABS`, `LENGTH` (caracteres), `UPPER`, `LOWER`, `SUBSTR(s, i)`, `SUBSTR(s, i, n)` (1-based, com as regras do SQLite para `i` ≤ 0 ou negativo e `n` negativo), `CASE WHEN ... THEN ... [ELSE ...] END` e `CASE x WHEN v THEN ...`.
- Sintaxe: `SELECT [DISTINCT] item, ... FROM t [[AS] alias] { [INNER|LEFT [OUTER]] JOIN t2 [[AS] a2] ON cond | , t3 } [WHERE ...] [GROUP BY ...] [HAVING ...] [ORDER BY expr [ASC|DESC], ...] [LIMIT n [OFFSET m]]`. Itens: `*`, `t.*`, `expr [AS alias]`. `ORDER BY`/`GROUP BY` aceitam número de coluna do resultado (`ORDER BY 2`), alias do SELECT e expressões. `UNION`/`UNION ALL` entre dois SELECTs também. Palavras-chave sem diferença de caixa; identificadores sem diferença de caixa; strings com aspas simples (`''` escapa).
- Erro de sintaxe, tabela ou coluna inexistente: lance `Error`.

Rode `node --test test/` para verificar o que já funciona; os testes definitivos são muito mais amplos.
