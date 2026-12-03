O cronograma de cobrança (billing/schedule.py) está gerando datas erradas, e em dezembro chega a quebrar. Casos que o financeiro reportou:

1. Assinatura que começa em 31/01: as cobranças saem 31/01, 28/02, 28/03, 28/04... Era pra voltar ao dia 31 nos meses que têm 31 (31/03, 30/04, ...). Em ano bissexto fevereiro cai no 29.
2. Qualquer assinatura que passa por dezembro estoura com algo como:

```
Traceback (most recent call last):
  File "billing/schedule.py", line 9, in build_schedule
    out.append(add_months(start, i))
  File "billing/dates.py", line 8, in add_months
    day = min(d.day, calendar.monthrange(year, month)[1])
calendar.IllegalMonthError: bad month number 0; must be 1-12
```

3. add_months também precisa aceitar n negativo (voltar meses) sem erro.

Pode mexer em qualquer arquivo de billing/. Testes em tests/.
