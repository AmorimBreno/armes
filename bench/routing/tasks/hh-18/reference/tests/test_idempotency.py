import unittest

from shop.app import build_app
from shop.clock import ManualClock
from shop.http import Request

STOCK = {"pen": {"qty": 5, "price_cents": 150}}


class Idem(unittest.TestCase):
    def test_replay(self):
        app = build_app(clock=ManualClock(), stock=STOCK)
        req = lambda: app.handle(Request("POST", "/orders", {"Idempotency-Key": "k1"}, {"items": [{"sku": "pen", "qty": 1}]}, "a"))
        a, b = req(), req()
        self.assertEqual(a.body, b.body)
        self.assertEqual(b.headers["Idempotent-Replay"], "true")
        self.assertEqual(len(app.store.orders), 1)


if __name__ == "__main__":
    unittest.main()
