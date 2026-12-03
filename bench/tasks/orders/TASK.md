# Tarefa: cupons, estoque e imposto em uma base de código existente (orders)

Já existe uma pequena base de código (Node 22, ES modules, sem dependências) com `Catalog`, `Cart`, `price`, `taxOn`, `checkout` em `src/` e `index.mjs` (rode `node --test test/visible.test.mjs`). Implemente o que está abaixo **sem quebrar** o comportamento existente (`checkout(cart, catalog, { taxRate })` continua devolvendo `{ subtotal, tax, total }` em centavos; essas três chaves precisam continuar existindo e coerentes). Há testes ocultos para tudo. Todo valor é **inteiro em centavos**.

## 1. Estoque
`Catalog.add(sku, { name, priceCents, stock })`: `stock` (inteiro ≥ 0) é opcional; sem `stock` o estoque é **ilimitado**. `catalog.stockOf(sku)` devolve o estoque atual (`Infinity` se ilimitado). Estoque inválido (negativo ou não inteiro) lança `RangeError`.
`checkout(cart, catalog, opts)` lança `InsufficientStockError` (exportada de `index.mjs`, com `name = "InsufficientStockError"` e as propriedades `sku`, `requested`, `available`) se alguma linha pede mais que o estoque; nesse caso **nada** é alterado. Com `opts.commit === true` e sem erro, o estoque dos itens com estoque limitado é decrementado; sem `commit`, o estoque nunca muda.

## 2. Cupons
`opts.coupons` é um array de `{ code, type, value, sku?, minSubtotalCents? }`, aplicados **na ordem dada**, cada um sobre o subtotal corrente (que já inclui os descontos dos cupons anteriores). Cupom com `code` repetido é ignorado a partir da segunda ocorrência. Tipos:
- `"percent"`: `value` em pontos percentuais (inteiro 1..100). Sem `sku`: desconto = `roundHalfUp(subtotalCorrente * value / 100)`. Com `sku`: aplica-se só às linhas desse `sku`, sobre o valor da(s) linha(s) **original(is)** (preço × quantidade, sem descontos de cupons anteriores), `roundHalfUp(valorDasLinhas * value / 100)`; se não há linha desse `sku`, o desconto é 0.
- `"fixed"`: desconto = `min(value, subtotalCorrente)` (centavos).
- `"bogo"` (leve 2, pague 1): exige `sku`; unidades grátis = `floor(qty / 2)` da linha desse `sku`; desconto = unidades grátis × preço unitário.
- `minSubtotalCents`: o cupom só vale se o subtotal corrente **antes** dele for ≥ esse valor; senão o desconto é 0.
- O desconto de um cupom nunca passa do subtotal corrente (o subtotal nunca fica negativo). Cupom de tipo desconhecido ou `value` inválido → `RangeError` lançado pelo `checkout`.
`roundHalfUp(x)` arredonda metade para cima (`Math.floor(x + 0.5)` para valores não negativos).

## 3. Imposto
`opts.taxRate` (decimal, ex.: `0.0825`) incide sobre o valor **depois dos descontos**. O arredondamento passa a ser **banker's rounding** (metade para o par: 2,5 → 2; 3,5 → 4; 0,5 → 0; 1,5 → 2) em `taxOn`, que continua sendo a função usada.
Com `opts.taxIncluded === true`, os preços já incluem imposto: `liquido = roundHalfEven(descontado / (1 + taxRate))`, `tax = descontado - liquido`, `total = descontado` (o imposto não é somado de novo).
Cuidado com erros de ponto flutuante: `0.1 * 3`, `1.005 * 100` etc. O resultado deve ser o do cálculo exato em decimal.

## 4. Resultado
`checkout` devolve, além de `subtotal`, `tax`, `total`:
`{ subtotal, discounts: [{ code, cents }], discountTotal, taxable, tax, total }` onde `subtotal` é o subtotal **sem** descontos, `discounts` só lista os cupons com desconto > 0 (na ordem de aplicação), `discountTotal` é a soma, `taxable = subtotal - discountTotal`, e `total = taxable + tax` (ou `taxable` quando `taxIncluded`). Sem cupons: `discounts: []`, `discountTotal: 0`.
`fmt(cents)` continua formatando `R$ 12,34`; milhares passam a usar ponto: `fmt(123456789)` → `"R$ 1.234.567,89"`.
