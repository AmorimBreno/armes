import unittest
from durations import format_duration


class FormatTest(unittest.TestCase):
    def test_basico(self):
        self.assertEqual(format_duration(3661), "1h1m1s")

    def test_zero(self):
        self.assertEqual(format_duration(0), "0s")


if __name__ == "__main__":
    unittest.main()
