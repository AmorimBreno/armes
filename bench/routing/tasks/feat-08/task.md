Nosso módulo de faturas (`src/`) só conhece reais. Os clientes agora têm itens em outras moedas e eu preciso que isso funcione de ponta a ponta: cálculo, validação, exportação e o resumo impresso.

Contexto: os valores são sempre inteiros na menor unidade da moeda (`unitMinor`: centavos para BRL/USD/EUR, ienes inteiros para JPY). A fatura é sempre fechada em BRL.

Critérios de aceitação:

1. Moedas suportadas: `BRL` (2 casas, símbolo `R$`), `USD` (2, `US$`), `EUR` (2, `€`), `JPY` (0 casas, `¥`). Cada item tem um campo opcional `currency`; ausente significa `BRL` (faturas antigas, inclusive as salvas em JSON, precisam continuar funcionando).
2. A fatura ganha `rates`: um objeto `{ USD: 5.2, JPY: 0.035 }` com quantos reais vale 1 unidade MAIOR da moeda (1 dólar, 1 iene). BRL não precisa de taxa.
3. O total de cada linha em BRL é `qty * unitMinor` convertido pela taxa e arredondado para o centavo mais próximo, meio para cima, linha por linha. O total da fatura é a soma das linhas já arredondadas (não arredonde a soma). `computeTotal(invoice)` devolve centavos de BRL como inteiro.
4. `validateInvoice` deve acusar: moeda desconhecida (mensagem com o código e a palavra `currency`), moeda estrangeira sem taxa ou com taxa não positiva/não finita (mensagem com o código e a palavra `rate`), e manter os erros que já existem.
5. `toCSV` passa a ter as colunas `desc,qty,currency,unit,line_total_brl`; `unit` é formatado na moeda do item com as casas dela (`12.34`, ou `1500` para JPY) e `line_total_brl` em reais com 2 casas.
6. `toJSON`/`fromJSON` (em `src/export.mjs`) preservam `currency` e `rates`; `fromJSON` de um JSON antigo (sem esses campos) devolve itens em BRL e `rates` vazio.
7. `renderSummary`: itens em BRL continuam como `desc x qty = R$ 12,34`; itens em outra moeda saem como `desc x qty = US$ 12,34 (R$ 62,93)` (valor da linha na moeda original e, entre parênteses, a conversão). A última linha é `TOTAL R$ ...`. Formato brasileiro (`.` milhar, `,` decimal; JPY sem casas decimais, ex. `¥ 1.500`).
8. Atualize os testes em `test/`.
