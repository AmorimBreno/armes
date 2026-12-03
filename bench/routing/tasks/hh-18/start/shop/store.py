import copy
from contextlib import contextmanager


class Store:
    """Estado em memória. `transaction()` desfaz tudo se o bloco levantar."""

    def __init__(self, stock=None):
        self.orders = {}
        self.stock = copy.deepcopy(stock or {})
        self.events = []
        self.charges = {}
        self.seq = {"order": 0, "charge": 0, "event": 0}

    def next_id(self, kind):
        self.seq[kind] += 1
        return f"{kind[:3]}_{self.seq[kind]:05d}"

    def _state(self):
        return {"orders": self.orders, "stock": self.stock, "events": self.events, "charges": self.charges, "seq": self.seq}

    @contextmanager
    def transaction(self):
        snap = copy.deepcopy(self._state())
        try:
            yield self
        except BaseException:
            for name, value in snap.items():
                setattr(self, name, value)
            raise
