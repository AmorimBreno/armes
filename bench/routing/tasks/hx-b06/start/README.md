# items-api

API em memória de itens. `node --test` roda os testes.

`createStore(items)` -> `{all, insert(item), remove(id), update(id, patch)}`.
`createApi(store)` -> `{list(query), get(id)}`; `list` devolve `{status, body}`. `query` é um objeto simples: valores são strings, ou arrays de strings quando o parâmetro se repete.

Item: `{id, name, status, tags, price, rating, createdAt, owner}`. `price` e `rating` podem ser `null`. `createdAt` é ISO UTC `YYYY-MM-DDTHH:MM:SSZ`. `status` é `active`, `archived` ou `draft`.

## Listagem (`list(query)`)

Resposta de sucesso: `{status: 200, body: {items, total, nextCursor}}`. `total` = quantos itens casam com os filtros (independe da página). `nextCursor` é `null` quando não há mais itens depois do último devolvido; caso contrário, uma string opaca.

Erros: `{status: 400, body: {error: "bad_request", field: "<parâmetro>"}}`; para cursor de outra consulta, `error: "cursor_mismatch"` e `field: "cursor"`. Parâmetro desconhecido é erro (`field` = nome dele). Valores inválidos de qualquer parâmetro também.

### Paginação

- `limit`: inteiro 1..100, padrão 20.
- `offset` (legado): inteiro >= 0. Posicional, como sempre foi. Não pode ser usado junto com `cursor` (`field: "cursor"`).
- `cursor`: valor de `nextCursor` de uma resposta anterior. A página seguinte começa no **primeiro item da consulta atual que vem estritamente depois, na ordem total, do último item devolvido** na página anterior (keyset). Assim, inserir, remover ou alterar itens entre as páginas não repete nem pula itens que continuam existindo na posição certa. Um cursor adulterado/ilegível dá `bad_request` (`field: "cursor"`).
- O cursor só vale para a mesma consulta (mesmos filtros e mesma ordenação); `limit` pode mudar entre páginas. Consultas equivalentes contam como iguais (ordem dos valores em `status`, `tag` e `tagAny` não importa, nem repetir o mesmo valor). Em outra consulta: `cursor_mismatch`.

### Ordenação

`sort`: lista separada por vírgula de campos entre `price`, `rating`, `createdAt`, `name`; prefixo `-` = decrescente. Campo repetido é erro. Padrão: `-createdAt`.

- A ordem é **total**: depois dos campos pedidos, sempre desempata por `id` crescente (comparação de strings simples).
- `name` é comparado sem diferenciar maiúsculas/minúsculas nem acentos (normalização NFD sem marcas combinantes, minúsculas); empate cai no próximo campo / `id`.
- `price` e `rating` nulos ficam **sempre no fim**, tanto em ordem crescente quanto decrescente.

### Filtros (todos combinam com E)

- `status`: um ou mais valores separados por vírgula (OU entre eles). Valor fora do enum é erro.
- `tag`: o item precisa ter **todas** as tags listadas (vírgula e/ou parâmetro repetido). `tagAny`: pelo menos uma. As tags são comparadas exatamente.
- `minPrice`, `maxPrice`: inclusivos; número finito. Se qualquer um estiver presente, itens com `price` nulo são excluídos.
- `q`: busca por substring no `name`, sem diferenciar maiúsculas/minúsculas nem acentos (mesma normalização de `name`). `q` vazio não filtra.
- `createdAfter` (inclusivo) e `createdBefore` (exclusivo): data `YYYY-MM-DD` interpretada como 00:00:00Z desse dia.
- `owner`: igualdade exata.
