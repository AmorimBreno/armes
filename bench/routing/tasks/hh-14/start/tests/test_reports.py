import unittest
from ledger import csv_report, json_report, text_report

DATA = """date;description;amount
2024-03-01;Uber centro;-23,50
2024-03-02;Mercado Bom;-120.10
02/03/2024;Salario;5.000,00
2024-03-05;Presente;12
"""


class Reports(unittest.TestCase):
    def test_csv(self):
        out = csv_report(DATA)
        self.assertIn("transporte,2024-03,1,-23.50", out)
        self.assertTrue(out.endswith("TOTAL,,4,4868.40\n"))

    def test_json(self):
        import json
        r = json.loads(json_report(DATA))
        self.assertEqual(r["count"], 3)
        self.assertEqual(r["skipped"], 1)
        self.assertEqual(r["categories"]["transporte"]["2024-03"]["total"], -2350)

    def test_text(self):
        out = text_report(DATA)
        self.assertIn("== renda (1) ==", out)
        self.assertIn("R$ 5.000,00", out)


if __name__ == "__main__":
    unittest.main()
