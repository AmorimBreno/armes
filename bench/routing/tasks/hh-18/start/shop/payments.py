from .errors import ApiError


class GatewayTimeout(Exception):
    pass


class LocalGateway:
    """Gateway de desenvolvimento: aprova tudo, exceto o token tok_decline."""

    def __init__(self):
        self.calls = 0

    def charge(self, order_id, amount_cents, token):
        self.calls += 1
        if token == "tok_decline":
            raise ApiError(402, "payment_declined", "card declined")
        return f"ch_{order_id}_{self.calls}"


class Payments:
    def __init__(self, store, gateway):
        self.store = store
        self.gateway = gateway

    def charge(self, order, token):
        charge_id = self.gateway.charge(order["id"], order["total_cents"], token)
        self.store.charges[charge_id] = {"order_id": order["id"], "amount_cents": order["total_cents"]}
        return charge_id
