# checkout-pricing

Precificação de pedidos do checkout. `node --test` roda os testes.

- `src/index.mjs` é a API pública: `priceOrder(order)`, `resetInvoiceCounter()`, `quoteItems(items)`, `renderInvoice(result)`, `dailyReport(orders)`, `describeCoupon(order)`.
- `priceOrder` devolve `{invoice, lines, subtotal, discounts, shipping, tax, total}` ou lança `Error` com mensagem. Os números de nota (`INV-000001`...) vêm de um contador do processo.
- `src/catalog.mjs` tem as tabelas de alíquotas.

Pedido: `{customer: {id, tier, state, isCompany, ordersCount, taxExempt}, items: [{sku, qty, unitCents, category}], coupon, shipping: {method, zone}}`.
