# pathing

Roteamento sobre grafos dirigidos. Testes: `python -m unittest` (nesta pasta).

## `pathing.graph.build_graph(edges)`

Recebe um iterável de `(u, v, w)` e devolve `(adj, radj)`, dicionários de dicionários: `adj[u][v] = w` e `radj[v][u] = w`. Arestas paralelas ficam com o menor peso; laços (`u == v`) são descartados. Todo nó que aparece em alguma aresta tem entrada (possivelmente vazia) nos dois dicionários. Peso negativo ou não inteiro levanta `ValueError`.

## `pathing.ksp.k_shortest_paths(edges, source, target, k)`

Devolve uma lista com até `k` tuplas `(custo, caminho)` onde `caminho` é uma **lista** de nós de `source` a `target`.

- Só caminhos simples (nenhum nó repetido). Dois caminhos são o mesmo se tiverem a mesma sequência de nós (arestas paralelas não geram caminhos distintos; vale a de menor peso).
- Ordem: custo crescente; empate de custo: lista de nós em ordem lexicográfica crescente (comparação normal do Python entre nós, que são todos `int` ou todos `str`).
- Se existirem menos de `k` caminhos, devolve todos. `k <= 0` -> `[]`. Sem caminho -> `[]`.
- `source == target`: o único caminho simples é `[source]` com custo 0 (mesmo que o nó não apareça em nenhuma aresta).
- `source` ou `target` ausentes do grafo (e `source != target`): `[]`.
- Pesos negativos: `ValueError`.
- `edges` pode ser um gerador (só pode ser consumido uma vez).
