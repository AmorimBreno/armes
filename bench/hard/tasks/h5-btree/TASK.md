# B-tree com rank/select

Implemente em `src/btree.js` (ESM, Node 22, sem dependências) uma **B-tree** de grau mínimo `t` (CLRS) que mapeia chaves para valores, exportando `class BTree`.

```js
const tree = new BTree(t = 3, compare = (a, b) => a < b ? -1 : a > b ? 1 : 0);
```

Métodos e propriedades:
- `insert(key, value)`: insere; se a chave já existe, só troca o valor. Retorna `true` se a chave era nova, `false` se só atualizou.
- `get(key)` → valor ou `undefined`; `has(key)` → boolean.
- `delete(key)` → `true` se removeu, `false` se não existia.
- `size` (getter): número de chaves.
- `entries()` → array de `[chave, valor]` em ordem crescente; `keys()` e `values()` idem.
- `range(lo, hi)` → array de `[chave, valor]` com `lo <= chave < hi`, em ordem; `lo` ou `hi` `undefined` significa sem limite daquele lado. Deve pular subárvores fora do intervalo.
- `min()` / `max()` → `[chave, valor]` ou `undefined` se vazia.
- `rank(key)` → quantas chaves são **estritamente menores** que `key` (a chave não precisa existir).
- `select(i)` → `[chave, valor]` da i-ésima menor chave (0-based) ou `undefined` se `i` fora de `[0, size)`.
- `root` (propriedade): o nó raiz.
- `clear()`.

`rank` e `select` precisam ser **O(t · log n)** (guarde tamanhos de subárvore nos nós); os testes têm uma verificação de tempo que um percurso linear não passa.

## Forma dos nós (os testes inspecionam `tree.root` e verificam os invariantes)

Cada nó é um objeto com os arrays `keys`, `vals` e `children` (em folhas, `children` é `[]`). Invariantes que valem **depois de toda operação**:
- chaves de cada nó em ordem estritamente crescente, e as chaves das subárvores respeitam as separações (`children[i] < keys[i] < children[i+1]`);
- todo nó interno com `k` chaves tem exatamente `k + 1` filhos;
- todas as folhas na mesma profundidade;
- todo nó **não-raiz** tem entre `t - 1` e `2t - 1` chaves; a raiz tem entre 1 e `2t - 1` (ou 0 se a árvore está vazia, e então é uma folha);
- quando a raiz fica sem chaves após uma remoção e tem um filho, a árvore diminui de altura.

Rode `node --test test/` para verificar o que já funciona; os testes definitivos misturam milhares de operações aleatórias com várias escolhas de `t` e comparadores.
