from decimal import Decimal

from .cache import memoize
from .context import current_tenant

_PRICES = {}


def reset_catalog():
    _PRICES.clear()
    price_for.cache_clear()


def set_price(tenant, sku, unit, tiers=()):
    _PRICES.setdefault(tenant, {})[sku] = {
        "unit": Decimal(str(unit)),
        "tiers": sorted((int(q), Decimal(str(p))) for q, p in tiers),
    }
    price_for.cache_clear()


@memoize()
def price_for(sku, qty):
    """Preço unitário de `sku` para `qty` (qty != 0; negativa usa abs)."""
    table = _PRICES.get(current_tenant(), {}).get(sku)
    if table is None:
        raise KeyError(f"sem preço para {sku!r} no tenant {current_tenant()!r}")
    q = abs(qty)
    unit = table["unit"]
    for min_qty, price in table["tiers"]:
        if q >= min_qty:
            unit = price
    return {"sku": sku, "unit": unit, "tier_applied": unit != table["unit"]}
