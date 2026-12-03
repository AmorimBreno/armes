import unittest
from decimal import Decimal

from pricing import price_cart, use_tenant, set_price, reset_catalog, memoize


class Basic(unittest.TestCase):
    def setUp(self):
        reset_catalog()
        set_price("acme", "A", "10.00", tiers=[(10, "8.00")])
        set_price("acme", "B", "4.50")

    def test_simple_quote(self):
        with use_tenant("acme"):
            q = price_cart([{"sku": "A", "qty": 2}, {"sku": "B", "qty": 1}])
        self.assertEqual(q["subtotal"], Decimal("24.50"))
        self.assertEqual(q["tax"], Decimal("1.96"))
        self.assertEqual(q["total"], Decimal("26.46"))

    def test_tier_and_promo(self):
        with use_tenant("acme"):
            q = price_cart([{"sku": "A", "qty": 10}], promo_codes=["VIP10"])
        self.assertEqual(q["lines"][0]["unit"], Decimal("8.00"))
        self.assertEqual(q["discount"], Decimal("8.00"))

    def test_memoize_basic(self):
        calls = []

        @memoize()
        def f(x):
            calls.append(x)
            return x * 2

        self.assertEqual(f(2), 4)
        self.assertEqual(f(2), 4)
        self.assertEqual(calls, [2])


if __name__ == "__main__":
    unittest.main()
