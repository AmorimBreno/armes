import unittest

from app import registry
from app.processor import process


class RegistryTests(unittest.TestCase):
    def test_orders(self):
        names = registry.ordered()
        self.assertEqual([o for _, o in names], list(range(100, 1400, 100)))
        self.assertEqual(names[0][0], "normalize")

    def test_duplicate(self):
        with self.assertRaises(ValueError):
            registry.register("normalize", lambda ctx: None, order=5)

    def test_extra_plugin_is_local(self):
        def shout(ctx):
            ctx.text = ctx.text.upper()
        r = process("oi", extra_plugins=[("shout", shout, 750)])
        self.assertIn("shout", r["meta"]["steps"])
        self.assertEqual(r["html"], "<p>OI</p>")
        self.assertNotIn("shout", [n for n, _ in registry.ordered()])
        self.assertNotIn("shout", process("oi")["meta"]["steps"])
