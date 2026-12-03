import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from shop import orders, inventory, pricing, notify
from shop.models import OutOfStock


class ShopTests(unittest.TestCase):
    def setUp(self):
        orders.reset_subscribers()
        orders.reset()
        inventory.reset()
        pricing.reset()
        notify.clear()

    def test_place_and_cancel(self):
        pricing.set_price("A", 500)
        inventory.set_stock("A", 10)
        seen = []
        orders.subscribe("order.placed", lambda t, p: seen.append(p))
        o = orders.place_order([("A", 2)])
        self.assertEqual(o.total, 1000)
        self.assertEqual(o.status, orders.OrderStatus.PLACED)
        self.assertEqual(seen, [{"id": 1, "total": 1000}])
        self.assertEqual(inventory.available("A"), 8)
        orders.cancel_order(1)
        self.assertEqual(inventory.available("A"), 10)

    def test_reject_rolls_back(self):
        pricing.set_price("A", 1)
        pricing.set_price("B", 1)
        inventory.set_stock("A", 5)
        inventory.set_stock("B", 0)
        with self.assertRaises(OutOfStock):
            orders.place_order([("A", 2), ("B", 1)])
        self.assertEqual(inventory.available("A"), 5)
        self.assertEqual(orders.get_order(1).status, orders.OrderStatus.REJECTED)

    def test_queue_order(self):
        log = []
        def a(t, p):
            log.append(("a", t))
            if t == "x":
                orders.emit("y")
        orders.subscribe("x", a)
        orders.subscribe("y", lambda t, p: log.append(("y", t)))
        orders.subscribe("*", lambda t, p: log.append(("star", t)))
        orders.emit("x")
        self.assertEqual(log, [("a", "x"), ("star", "x"), ("y", "y"), ("star", "y")])

    def test_errors_isolated(self):
        def bad(t, p):
            raise RuntimeError("boom")
        got = []
        orders.subscribe("x", bad)
        orders.subscribe("x", lambda t, p: got.append(p))
        orders.emit("x", 1)
        self.assertEqual(got, [1])
        self.assertEqual(len(orders.handler_errors()), 1)

    def test_notify(self):
        notify.install()
        pricing.set_price("A", 3)
        self.assertEqual(notify.outbox, [("price.changed", {"sku": "A", "old": None, "new": 3})])


if __name__ == "__main__":
    unittest.main()
