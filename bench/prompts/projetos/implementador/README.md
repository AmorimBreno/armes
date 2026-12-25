# Loja de móveis: vendas parceladas

- Todo valor é inteiro, em centavos. Estorno é valor negativo.
- Venda em 1 a 12 parcelas, sem juros.
- `npm run extrato` escreve o arquivo que o banco lê: uma linha por parcela, `venda;parcela;centavos`.
- `dados/vendas.json` guarda as vendas já feitas, com as parcelas como foram calculadas no dia. O cliente recebeu o carnê com esses valores.
