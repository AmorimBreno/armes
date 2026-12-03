import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from textwrap_opt import wrap


class WrapTests(unittest.TestCase):
    def test_simple(self):
        self.assertEqual(wrap("aaa bbb ccc", 7), ["aaa bbb", "ccc"])

    def test_empty(self):
        self.assertEqual(wrap("", 10), [""])
        self.assertEqual(wrap("a\n\nb", 5), ["a", "", "b"])

    def test_long_word(self):
        self.assertEqual(wrap("abcdefghij", 4), ["abcd", "efgh", "ij"])

    def test_whitespace(self):
        self.assertEqual(wrap("  a   b \t c ", 10), ["a b c"])

    def test_bad_width(self):
        for w in (0, -1, 2.5, "3"):
            with self.assertRaises(ValueError):
                wrap("x", w)


if __name__ == "__main__":
    unittest.main()
