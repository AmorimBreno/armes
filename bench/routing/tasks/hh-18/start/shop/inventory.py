from .errors import ApiError


class Inventory:
    def __init__(self, store):
        self.store = store

    def reserve(self, sku, qty):
        row = self.store.stock.get(sku)
        if row is None:
            raise ApiError(400, "unknown_sku", f"unknown sku {sku}")
        if row["qty"] < qty:
            raise ApiError(409, "out_of_stock", f"not enough {sku}")
        row["qty"] -= qty
        return row["price_cents"] * qty
