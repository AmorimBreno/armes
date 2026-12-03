# invoicing

`buildInvoice(orderId)` devolve `{ subtotalCents, discounts, taxCents, totalCents }`.
Descontos: regras em `src/pricing/rules/`. Imposto: `src/tax/`. Valores sempre em centavos inteiros.
