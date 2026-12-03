# mini-pedidos

Serviço em memória de pedidos. Roda com `node --test`.

## Contratos externos (NÃO MUDAR)

Consumidores externos dependem de tudo desta seção.

### API (`src/api.mjs`, função `handle({method, path, body})` -> `{status, body}`)

- `GET /products` -> `[{sku, name, price}]` com `price` decimal (ex.: `19.9`).
- `POST /orders` com `{customer, items:[{sku, qty}], discountPct?, taxRate?, installments?}` -> `201` com o pedido:
  `{id, customer, lines:[{sku, name, qty, unitPrice, total}], subtotal, discount, tax, total, installments:[...]}`.
  Todos os valores monetários são **números decimais JSON** com no máximo 2 casas (ex.: `1234.5`), nunca centavos.
  Erros: `400` com `{error}` para sku desconhecido, `qty` não inteira ou <= 0, `installments` fora de 1..12.
- `GET /orders`, `GET /orders/:id` (`404` se não existir), `GET /summary` -> `{count, revenue, averageTicket}`.
- `GET /report.csv` -> `{status:200, body:<string>}`.

### Regras de cálculo

1. `total` da linha = preço unitário × `qty`.
2. `discount` = `subtotal × discountPct / 100`, arredondado para o centavo **meio para cima** (half-up). `discountPct` e `taxRate` têm até 2 casas (ex.: `12.5`, `7.25`).
3. `tax` = `(subtotal − discount) × taxRate / 100`, também half-up.
4. `total` = `subtotal − discount + tax`.
5. Parcelas: `total` dividido em `installments` partes; a soma das parcelas é **exatamente** o `total`; os centavos que sobram são distribuídos **um a um, a partir da primeira parcela**.
6. `averageTicket` = `revenue / count` arredondado half-up ao centavo (`0` se não houver pedidos).

### Arquivos em `data/`

`products.json` (`[{sku,name,price}]`) e `orders.json` (pedidos no mesmo formato da resposta da API) usam valores decimais e são lidos/gerados por outros sistemas. Mantenha o formato.

### CSV (`GET /report.csv`)

Separador `;`, cabeçalho `id;cliente;subtotal;desconto;imposto;total`, uma linha por pedido, valores no formato brasileiro com ponto de milhar e vírgula decimal (`1.234,50`, `-0,05`), e uma última linha `TOTAL;;;;;<soma dos totais>`. Quebra de linha `\n`, com `\n` final.
