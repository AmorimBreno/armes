# billing-core

Cálculo de ciclos de cobrança, pró-rata e fatura. Todo valor é inteiro em centavos.

## Regras

**Ciclos.** Cada assinatura tem um `anchorDay` (1..31) e um fuso IANA (`tz`). O ciclo mensal começa na data local
`anchorDay` do mês, limitada ao último dia do mês (âncora 31 => 31/jan, 28/fev (ou 29), 31/mar, 30/abr...). O ciclo é
`[start, end)` onde `end` é o início do ciclo seguinte. A âncora de cada mês é sempre calculada a partir de `anchorDay`
e não da data de início do ciclo anterior.

**Dias.** Um ciclo é medido em dias de calendário local (datas), nunca em horas: um dia de horário de verão com 23 ou 25
horas conta como 1 dia. `startOfLocalDay(data, tz)` devolve o primeiro instante daquela data local (se a meia-noite não
existe naquele dia, é o primeiro instante existente do dia).

**Pró-rata.** `prorateRemaining(price, anchorDay, tz, atMs)` = `price * restantes / total` arredondado com
`roundDiv`; `total` é o número de dias do ciclo e `restantes` o número de dias de `data local de atMs` (inclusive)
até o fim do ciclo (exclusive).

**Arredondamento.** `roundDiv(num, den)`: divisão inteira arredondada para o inteiro mais próximo; metades se afastam
de zero (2,5 -> 3 ; -2,5 -> -3).

**Troca de plano.** `quoteChange` devolve `credit` (<= 0, plano antigo), `charge` (plano novo) e `net`.

**Fatura.** `buildInvoice({lines, discountBps, taxBps})`. O desconto incide apenas sobre linhas positivas: o desconto
total é `roundDiv(somaPositivas * discountBps, 10000)` e é distribuído entre as linhas positivas, proporcionalmente ao
valor, com `allocate` (a soma dos `discountCents` das linhas é igual ao desconto total). `net = subtotal - discount`,
imposto `tax = roundDiv(net * taxBps, 10000)` sobre o total e `total = net + tax`.

## Testes

`node --test`
