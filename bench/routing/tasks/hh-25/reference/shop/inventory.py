from .models import OutOfStock
from .events import emit

LOW = 3
_stock = {}


def reset():
    _stock.clear()


def set_stock(sku, qty):
    _stock[sku] = qty


def available(sku):
    return _stock.get(sku, 0)


def reserve(sku, qty):
    if qty > available(sku):
        raise OutOfStock(sku)
    _stock[sku] = available(sku) - qty
    if _stock[sku] < LOW:
        emit("stock.low", {"sku": sku, "left": _stock[sku]})


def release(sku, qty):
    _stock[sku] = available(sku) + qty
