from .events import emit
from .models import OrderStatus

_prices = {}


def reset():
    _prices.clear()


def set_price(sku, cents):
    old = _prices.get(sku)
    _prices[sku] = cents
    emit("price.changed", {"sku": sku, "old": old, "new": cents})


def unit_price(sku):
    return _prices[sku]


def total(lines):
    return sum(unit_price(sku) * qty for sku, qty in lines)


def open_total(orders):
    return sum(o.total for o in orders if o.status is OrderStatus.PLACED)
