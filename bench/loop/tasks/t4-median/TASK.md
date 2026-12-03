# Tarefa: estatísticas básicas

Em `src/stats.js` exporte `mean(xs)` e `median(xs)` (ESM).
- `mean`: média aritmética. Lista vazia: `RangeError`.
- `median`: mediana. Com quantidade par de elementos é a **média dos dois do meio** (ex.: `median([1,2,3,4]) === 2.5`). Lista vazia: `RangeError`.
- Não pode alterar o array recebido (nem ordenar no lugar). A ordenação deve ser numérica (`[10, 9, 2]` -> mediana 9).
- Elementos que não são números finitos: `TypeError`.
