import unittest
from datetime import date

from billing.calendar_utils import add_months
from billing.schedule import period_start, periods_until
from billing.money import round_div, apply_bps
from billing.proration import credit_cents
from billing.invoice import build_invoice


class BillingTests(unittest.TestCase):
    def test_add_months_basic(self):
        self.assertEqual(add_months(date(2024, 1, 15), 1), date(2024, 2, 15))
        self.assertEqual(add_months(date(2024, 1, 31), 1), date(2024, 2, 29))
        self.assertEqual(add_months(date(2023, 1, 31), 1), date(2023, 2, 28))
        self.assertEqual(add_months(date(2024, 3, 10), 3), date(2024, 6, 10))

    def test_period_start_simple(self):
        self.assertEqual(period_start(date(2024, 1, 10), 1, 0), date(2024, 1, 10))
        self.assertEqual(period_start(date(2024, 1, 10), 1, 2), date(2024, 3, 10))

    def test_periods_until(self):
        ps = periods_until(date(2024, 1, 10), 1, date(2024, 3, 10))
        self.assertEqual(ps[0], (date(2024, 1, 10), date(2024, 2, 10)))
        self.assertEqual(len(ps), 3)

    def test_money(self):
        self.assertEqual(round_div(10, 5), 2)
        self.assertEqual(round_div(7, 3), 2)
        self.assertEqual(apply_bps(1000, 1000), 100)

    def test_credit(self):
        self.assertEqual(credit_cents(3000, date(2024, 4, 1), date(2024, 5, 1), date(2024, 5, 3)), 0)
        self.assertEqual(credit_cents(3000, date(2024, 4, 1), date(2024, 5, 1), date(2024, 3, 3)), 0)

    def test_invoice_simple(self):
        sub = {"price_cents": 1000, "interval_months": 1, "anchor": date(2024, 4, 1), "canceled_on": None}
        inv = build_invoice(sub, date(2024, 5, 1), 1000)
        self.assertEqual(inv["subtotal"], 2000)
        self.assertEqual(inv["tax"], 200)
        self.assertEqual(inv["total"], 2200)


if __name__ == "__main__":
    unittest.main()
