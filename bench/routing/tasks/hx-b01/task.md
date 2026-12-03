Nosso módulo de pedidos faz toda a conta de dinheiro com `number` de ponto flutuante e já estamos vendo centavo sumindo (descontos de 12,5%, parcelas que não fecham com o total, etc.). Preciso que o modelo interno passe a usar **centavos inteiros** em tudo: domínio, API, serialização, relatórios, testes e fixtures.

Critérios de aceitação:

- Nenhum valor monetário interno pode ser float: os objetos de domínio guardam centavos inteiros (por exemplo `unitCents`, `subtotalCents`, `totalCents`; escolha nomes coerentes, mas `createOrder` em `src/order.mjs` precisa devolver `subtotalCents`, `discountCents`, `taxCents`, `totalCents`, `installmentsCents` e linhas com `unitCents`/`totalCents`).
- `src/money.mjs` deve exportar `toCents(decimal)` e `fromCents(cents)`.
- **Os contratos externos documentados no README não podem mudar**: formato JSON da API, formato dos arquivos em `data/`, saída do CSV, regras de arredondamento e de parcelas. Quem consome isso não vai mudar nada do lado dele.
- Os testes em `test/` devem continuar passando (ajuste o que for preciso, inclusive o teste de `money`).
- Sem dependências novas.

Leia o README antes de mexer, tem regra importante lá.
