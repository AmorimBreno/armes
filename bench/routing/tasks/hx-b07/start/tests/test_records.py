import unittest

from etl.records import parse_line, to_cents


class RecordsTests(unittest.TestCase):
    def test_cents(self):
        self.assertEqual([to_cents(x) for x in ["10", "10.5", "0.05", "-1.25"]], [1000, 1050, 5, -125])

    def test_reasons(self):
        self.assertEqual(parse_line("x"), ("rejected", "bad_json"))
        self.assertEqual(parse_line("[]"), ("rejected", "bad_json"))
        self.assertEqual(parse_line('{"id":"a"}'), ("rejected", "missing:category"))
        self.assertEqual(parse_line('{"id":"a","category":"c","amount":"1,5","ts":"2024-01-01"}'), ("rejected", "bad_amount"))
        self.assertEqual(parse_line('{"id":"a","category":"c","amount":"-1","ts":"2024-01-01"}'), ("rejected", "negative_amount"))
        self.assertEqual(parse_line('{"id":"a","category":"c","amount":"1","ts":"2024-13-01"}'), ("rejected", "bad_ts"))
        self.assertEqual(parse_line('{"id":" a ","category":" C","amount":"1.5","ts":"2024-01-01"}')[1]["category"], "c")
