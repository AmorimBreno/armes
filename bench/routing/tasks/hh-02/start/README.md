# billing

Faturamento de assinaturas recorrentes. Testes: `python -m unittest` (a partir desta pasta).

## Modelo

Uma assinatura é um dicionário:

```python
{"price_cents": 1999, "interval_months": 1, "anchor": date(2024, 1, 31), "canceled_on": None}
```

- `anchor`: data da primeira cobrança. `interval_months`: 1, 3, 6 ou 12.
- `canceled_on`: `None` ou a data (`date`) do cancelamento.

## Períodos

O período `k` (k = 0, 1, 2, ...) é o intervalo semiaberto `[start_k, start_{k+1})` onde `start_k` é a data `anchor` avançada `k * interval_months` meses **contados a partir da âncora** (não a partir do período anterior). Se o mês de destino não tem o dia da âncora, usa-se o último dia do mês de destino. Exemplo: âncora 31/01, mensal: 31/01, 29/02 (2024), 31/03, 30/04, 31/05...

- `calendar_utils.add_months(d, n)`: `d` avançada `n` meses (n >= 0) com a regra acima.
- `schedule.period_start(anchor, interval_months, k)` -> `date` de início do período k.
- `schedule.periods_until(anchor, interval_months, as_of)` -> lista de `(start, end)` de todos os períodos com `start <= as_of`, em ordem.

## Dinheiro

Tudo em centavos inteiros. Todo arredondamento é "metade para longe de zero" (0,5 -> 1; -0,5 -> -1), feito em aritmética inteira, nunca com `float`.

- `money.round_div(num, den)` -> `num / den` arredondado assim (`den > 0`, `num` pode ser negativo).
- `money.apply_bps(amount_cents, bps)` -> `amount * bps / 10000` arredondado assim.

## Cancelamento e crédito

O cliente usa o serviço **inclusive no dia do cancelamento**. Para o período `[start, end)` em que cai o cancelamento (`start <= canceled_on < end`), os dias não utilizados são `end - (canceled_on + 1 dia)` e o crédito é `round_div(price_cents * dias_nao_usados, total_de_dias_do_periodo)` onde `total_de_dias_do_periodo = (end - start).days`.

- `proration.unused_days(period_start, period_end, cancel_date)` e `proration.credit_cents(price_cents, period_start, period_end, cancel_date)`.
- Se `cancel_date` está fora do período, ou no último dia, o crédito é 0.

## Fatura

`invoice.build_invoice(sub, as_of, tax_bps)` -> `{"lines": [...], "subtotal": int, "tax": int, "total": int}`.

- Uma linha `{"kind": "charge", "period_start", "period_end", "cents"}` para cada período com `start <= as_of` **e** que começou até o dia do cancelamento inclusive (períodos que começam depois de `canceled_on` não são cobrados).
- Se `canceled_on` não é `None`, `canceled_on <= as_of` e o crédito do período do cancelamento é maior que zero: uma linha `{"kind": "credit", "period_start", "period_end", "cents": -credito}` logo depois da cobrança desse período. Não há linha de crédito com valor zero.
- `subtotal` = soma de `cents` das linhas. `tax` = `apply_bps(subtotal, tax_bps)` (uma vez, sobre o subtotal, não por linha). `total` = `subtotal + tax`.
