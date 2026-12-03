Estamos com divergência de centavos no carrinho. O teste que o QA escreveu falha assim:

```
$ node --test
✖ desconto de 15% arredonda para cima (meio centavo)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

  1.27 !== 1.28

      at TestContext.<anonymous> (file:///app/test/cart.test.mjs:12:10)
```

Item de R$ 1,50 com 15% de desconto dá R$ 1,275, que tem que ir para R$ 1,28 (arredonda meio centavo para cima). O mesmo vale para outros valores: pode haver imprecisão de ponto flutuante em somas como 0.1 + 0.2 também.

Além disso, `formatBRL` precisa usar separador de milhar: 1234.5 vira "R$ 1.234,50". Tudo em src/cart.mjs. `cartTotal` continua devolvendo um number em reais com 2 casas.
