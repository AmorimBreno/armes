import os
import tempfile
import unittest

from kvfile import Store, parse, serialize, FormatError


class RoundTrip(unittest.TestCase):
    def test_basic(self):
        d = {"a": "1", "b": "dois", "c": "três"}
        self.assertEqual(parse(serialize(d)), d)

    def test_escapes(self):
        d = {"k\tx": "linha1\nlinha2", "r": "a\rb"}
        self.assertEqual(parse(serialize(d)), d)

    def test_store(self):
        with tempfile.TemporaryDirectory() as t:
            p = os.path.join(t, "x.kv")
            s = Store(p)
            s.set("nome", "Ana")
            s.save()
            self.assertEqual(Store.load(p).get("nome"), "Ana")

    def test_bad_header(self):
        with self.assertRaises(FormatError):
            parse(b"oops\n")


if __name__ == "__main__":
    unittest.main()
