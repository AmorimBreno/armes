# shop-api

API de loja em memória (sem rede): `createApp({products})` devolve `{handle, webhooks, store}`. `handle({method, path, headers, body})`
devolve `{status, headers, body}` (headers em minúsculas).

## Contrato atual (v1)

Produto: `{id, name, price, currency, stock}` com `price` número em unidade maior (19.99).

* `GET /products` -> 200 `{items:[produto...]}` ordenado por id
* `GET /products/:id` -> 200 produto (cabeçalho `etag`; com `if-none-match` igual -> 304 sem corpo) | 404 `{error:"not_found"}`
* `POST /products` -> 201 produto | 400 `{error:"bad_request", field}` | 409 `{error:"conflict"}`; emite `product.created`
* `POST /orders` `{items:[{productId, qty}], discountPct?}` -> 201 pedido | 400 | 404 `{error:"not_found", productId}` |
  409 `{error:"out_of_stock", productId}` (estoque cumulativo por produto) | 422 `{error:"mixed_currency"}`.
  Baixa o estoque, invalida o cache e emite `order.placed`.
  Pedido: `{id, currency, lines:[{productId,name,qty,unitPrice,total}], subtotal, discount, total}`; desconto = `discountPct`%
  do subtotal arredondado ao centavo (metade para cima).
* `POST /subscriptions` `{url, events}` -> 201 `{id, url, events}`; cada evento emitido vai para `webhooks.outbox`
  como `{subscriptionId, url, event, body:{event, data}}`.

## SDK (`src/client.mjs`) e CLI (`src/cli.mjs`)

`createClient(handle)` devolve `listProducts, getProduct, createProduct, placeOrder, subscribe`.
`renderProduct(p, locale)` e `renderOrder(o, locale)` geram texto: `pt-BR` usa vírgula decimal e "estoque"/"Desconto";
qualquer outro locale usa ponto, "stock"/"Discount".

`node --test`
