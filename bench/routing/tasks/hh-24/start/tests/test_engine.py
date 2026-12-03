import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rulesengine import Engine, evaluate, RuleError, RuleSyntaxError, RuleEvalError


class ExprTests(unittest.TestCase):
    def test_basic(self):
        d = {"user": {"age": 20, "name": "Ana"}}
        self.assertTrue(evaluate("user.age >= 18", d))
        self.assertTrue(evaluate("user.name in ['Ana', 'Bia']", d))
        self.assertIsNone(evaluate("user.zip", d))

    def test_errors(self):
        with self.assertRaises(RuleSyntaxError):
            evaluate("a ==", {})
        with self.assertRaises(RuleEvalError):
            evaluate("len(5)", {})


class EngineTests(unittest.TestCase):
    def test_run(self):
        e = Engine([{"name": "a", "priority": 1, "when": "total > 100", "set": {"d": 10}},
                    {"name": "b", "priority": 2, "when": "total > 50", "set": {"d": 5}}])
        r = e.run({"total": 120})
        self.assertEqual(r["fired"], ["b", "a"])
        self.assertEqual(r["fields"], {"d": 5})

    def test_bad_rules(self):
        with self.assertRaises(RuleError):
            Engine([{"name": "a"}, {"name": "a"}])


if __name__ == "__main__":
    unittest.main()
