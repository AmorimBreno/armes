Estamos com um bug de precificação que só aparece em produção e nunca no teste unitário. Cenário reportado pelo financeiro:

- Um carrinho com itens e devoluções (quantidade negativa) no tenant `acme` às vezes sai com preço do tenant `globex`, ou com preço de outro SKU/quantidade que ninguém pediu.
- Cotar o MESMO carrinho duas vezes seguidas devolve totais diferentes (a segunda cotação vem com desconto "aplicado em dobro" ou com linhas que não eram do carrinho).
- Se o consumidor da API mexe no dicionário que `price_cart` devolveu (o front adiciona campos de exibição), cotações posteriores de outros carrinhos passam a vir com esses campos.

Isso piora quando o processo fica no ar por muito tempo (cache aquecido). Preciso que `price_cart` fique correto e determinístico: mesma entrada, mesmo resultado, independente do histórico de chamadas, do tenant das chamadas anteriores e do que os chamadores fazem com os resultados. O contrato do cache está no README.md (pacote `pricing/`).

Python 3.13, só stdlib. Rode os testes com `python -m unittest`. Não mude as assinaturas públicas (`price_cart`, `memoize`, `use_tenant`, `set_price`); pode mexer no que for preciso por dentro. Se achar mais de uma causa, corrija todas e adicione testes de regressão.
