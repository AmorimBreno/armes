import os
import sys
import unittest
from datetime import date

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from billing.dates import add_months
from billing.schedule import build_schedule


class BillingTest(unittest.TestCase):
    def test_add_months_simples(self):
        self.assertEqual(add_months(date(2024, 5, 10), 2), date(2024, 7, 10))

    def test_clamp_fim_de_mes(self):
        self.assertEqual(add_months(date(2023, 1, 31), 1), date(2023, 2, 28))

    def test_schedule_simples(self):
        self.assertEqual(
            build_schedule(date(2024, 1, 15), 3),
            [date(2024, 1, 15), date(2024, 2, 15), date(2024, 3, 15)],
        )

    def test_schedule_dia_31(self):
        self.assertEqual(
            build_schedule(date(2023, 1, 31), 4),
            [date(2023, 1, 31), date(2023, 2, 28), date(2023, 3, 31), date(2023, 4, 30)],
        )


if __name__ == "__main__":
    unittest.main()
