import unittest

from shop.app import build_app
from shop.clock import ManualClock
from shop.http import Request

STOCK = {"pen": {"qty": 5, "price_cents": 150}, "ink": {"qty": 1, "price_cents": 900}}


def post(app, path, body, key=None, account="a1"):
    h = {"Idempotency-Key": key} if key else {}
    return app.handle(Request("POST", path, h, body, account))


class Orders(unittest.TestCase):
    def setUp(self):
        self.app = build_app(clock=ManualClock(), stock=STOCK)

    def test_create_and_pay(self):
        r = post(self.app, "/orders", {"items": [{"sku": "pen", "qty": 2}]})
        self.assertEqual(r.status, 201)
        self.assertEqual(r.body["total_cents"], 300)
        p = post(self.app, f"/orders/{r.body['id']}/pay", {"token": "tok_ok"})
        self.assertEqual(p.status, 200)
        self.assertEqual(p.body["status"], "paid")

    def test_out_of_stock(self):
        r = post(self.app, "/orders", {"items": [{"sku": "ink", "qty": 2}]})
        self.assertEqual((r.status, r.body["error"]), (409, "out_of_stock"))

    def test_other_account_404(self):
        r = post(self.app, "/orders", {"items": [{"sku": "pen", "qty": 1}]})
        g = self.app.handle(Request("GET", f"/orders/{r.body['id']}", {}, None, "a2"))
        self.assertEqual(g.status, 404)


if __name__ == "__main__":
    unittest.main()
