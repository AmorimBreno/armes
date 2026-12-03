from .errors import ApiError


def _public(o):
    return {k: o[k] for k in ("id", "status", "total_cents", "items") + (("charge_id",) if "charge_id" in o else ())}


class OrderService:
    def __init__(self, store, inventory, payments, outbox):
        self.store = store
        self.inventory = inventory
        self.payments = payments
        self.outbox = outbox

    def _get(self, account, order_id):
        o = self.store.orders.get(order_id)
        if o is None or o["account"] != account:
            raise ApiError(404, "not_found", "order not found")
        return o

    def create(self, account, body):
        items = body.get("items") if isinstance(body, dict) else None
        if not isinstance(items, list) or not 1 <= len(items) <= 20:
            raise ApiError(400, "bad_request", "items must be a list of 1..20")
        for it in items:
            if not isinstance(it, dict) or not isinstance(it.get("sku"), str) or type(it.get("qty")) is not int or it["qty"] < 1:
                raise ApiError(400, "bad_request", "invalid item")
        with self.store.transaction():
            total = sum(self.inventory.reserve(it["sku"], it["qty"]) for it in items)
            order = {"id": self.store.next_id("order"), "account": account, "status": "pending", "total_cents": total, "items": [dict(sku=i["sku"], qty=i["qty"]) for i in items]}
            self.store.orders[order["id"]] = order
            self.outbox.emit("order.created", {"order_id": order["id"], "account": account})
        return 201, _public(order)

    def pay(self, account, order_id, body):
        token = body.get("token") if isinstance(body, dict) else None
        if not isinstance(token, str) or not token:
            raise ApiError(400, "bad_request", "token required")
        order = self._get(account, order_id)
        if order["status"] != "pending":
            raise ApiError(409, "order_not_payable", f"order is {order['status']}")
        with self.store.transaction():
            order = self.store.orders[order_id]
            order["charge_id"] = self.payments.charge(order, token)
            order["status"] = "paid"
            self.outbox.emit("order.paid", {"order_id": order_id, "charge_id": order["charge_id"]})
        return 200, _public(order)

    def get(self, account, order_id):
        return 200, _public(self._get(account, order_id))
