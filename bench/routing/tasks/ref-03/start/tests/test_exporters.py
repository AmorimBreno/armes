import unittest

from report.exporters import export_csv, export_markdown, export_tsv

ROWS = [
    {"name": "banana", "qty": 5, "price": 2.5},
    {"name": "Apple", "qty": 3, "price": 4.0},
]


class ExportersTest(unittest.TestCase):
    def test_csv(self):
        self.assertEqual(export_csv(ROWS), "name,qty,price\nApple,3,4.00\nbanana,5,2.50\n")

    def test_tsv_ordena_maiusculas_primeiro(self):
        self.assertEqual(export_tsv(ROWS), "name\tqty\tprice\nApple\t3\t4.00\nbanana\t5\t2.50\n")

    def test_markdown_total(self):
        self.assertIn("| **Total** | 8 | 6.50 |", export_markdown(ROWS))


if __name__ == "__main__":
    unittest.main()
