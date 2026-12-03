import unittest
from reactive import Engine


class T(unittest.TestCase):
    def make(self):
        e = Engine()
        e.source("a", 1)
        e.source("b", 2)
        e.computed("sum", lambda a, b: a + b, ["a", "b"])
        e.computed("dbl", lambda s: s * 2, ["sum"])
        return e

    def test_basic(self):
        e = self.make()
        e.set_many({"a": 10})
        self.assertEqual(e.get("sum"), 12)
        self.assertEqual(e.get("dbl"), 24)

    def test_notification_order_same_level(self):
        e = Engine()
        e.source("x", 0)
        names = [f"c{i}" for i in range(8)]
        for n in names:
            e.computed(n, lambda x: x + 1, ["x"])
        seen = []
        for n in names:
            e.subscribe(n, lambda name, o, nw: seen.append(name))
        e.set_many({"x": 5})
        self.assertEqual(seen, names)

    def test_cutoff(self):
        e = Engine()
        e.source("a", 1)
        calls = []
        e.computed("par", lambda a: a % 2, ["a"])
        e.computed("txt", lambda p: calls.append(p) or str(p), ["par"])
        calls.clear()
        e.set_many({"a": 3})
        self.assertEqual(calls, [])

    def test_errors(self):
        e = self.make()
        with self.assertRaises(KeyError):
            e.set_many({"zzz": 1})
        with self.assertRaises(TypeError):
            e.set_many({"sum": 1})


if __name__ == "__main__":
    unittest.main()
