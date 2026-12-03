# pricing

Cotação de carrinhos multi-tenant.

```python
from pricing import price_cart, use_tenant, set_price

with use_tenant("acme"):
    q = price_cart([{"sku": "A", "qty": 3}, {"sku": "B", "qty": -1}], promo_codes=["VIP10"])
```

## `price_cart(items, promo_codes=None)`

Devolve `{"lines": [...], "subtotal", "discount", "tax", "total", "applied": [...]}` com valores `Decimal` (2 casas, ROUND_HALF_UP).
Cada linha: `{"sku", "qty", "unit", "gross", "discount", "net"}`. Quantidade negativa é devolução e usa a faixa de preço de `abs(qty)`, com valores negativos.
O resultado é função apenas de `(items, promo_codes, tenant atual, tabela de preços)`.

## `memoize(ttl=None, clock=time.monotonic)`

Decorador de cache para funções puras do pacote.

- A chave distingue os argumentos por **valor** (igualdade), posicionais e nomeados; `f(1, b=2)` e `f(1, **{"b": 2})` são o mesmo hit, e a ordem dos kwargs não importa.
- Argumentos não hasheáveis (list, dict, set) são aceitos e comparados por valor.
- A chave inclui o tenant ativo (`current_tenant()`): o mesmo chamado em tenants diferentes nunca compartilha entrada.
- Resultados (inclusive `None`) são cacheados; com `ttl`, a entrada expira quando `clock() - criado >= ttl`.
- O valor devolvido NUNCA é compartilhado entre chamadores: o chamador pode modificar o que recebeu sem afetar o cache nem outros chamadores.
- `f.cache_clear()` esvazia o cache; `f.cache_info()` devolve `{"hits", "misses", "size"}`.

## Preços

`set_price(tenant, sku, unit, tiers=())` define o preço unitário base e faixas `(min_qty, unit_price)`; invalida o cache. O preço para uma quantidade `q > 0` é o da maior faixa com `min_qty <= q`, ou o preço base.

## Promoções

Códigos: `VIP10` (10% sobre o bruto de linhas com qty > 0), `BULK5` (5% extra em linhas com qty >= 10), `FLAT5` (5.00 de desconto no total, uma vez, só se subtotal >= 50). Códigos desconhecidos são ignorados. Cada código só vale uma vez por cotação, mesmo repetido.
Imposto: 8% sobre (subtotal - desconto) com ROUND_HALF_UP.
