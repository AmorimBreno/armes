import json
import os
import tempfile
import unittest

from etl.pipeline import run

HERE = os.path.dirname(__file__)
SAMPLE = os.path.join(HERE, "..", "data", "sample.jsonl")


class PipelineTests(unittest.TestCase):
    def test_sample(self):
        with tempfile.TemporaryDirectory() as d:
            s = run(SAMPLE, d)
            self.assertEqual((s["total_lines"], s["ok"], s["rejected"], s["duplicates"]), (7, 3, 3, 1))
            self.assertEqual(s["by_category"], {"food": 1350, "toys": 5})
            with open(os.path.join(d, "out", "result.jsonl"), encoding="utf-8") as f:
                ids = [json.loads(l)["id"] for l in f]
            self.assertEqual(ids, ["a1", "a2", "a5"])
            with open(os.path.join(d, "out", "rejected.jsonl"), encoding="utf-8") as f:
                self.assertEqual([json.loads(l)["line"] for l in f], [4, 5, 6])

    def test_hook_points(self):
        calls = []

        class H:
            def at(self, p, i):
                calls.append((p, i))

        with tempfile.TemporaryDirectory() as d:
            run(SAMPLE, d, H())
        self.assertEqual(calls[:5], [("read", 0), ("transform", 0), ("load", 0), ("post_load", 0), ("commit", 0)])
        self.assertEqual(calls[-2:], [("finalize", 7), ("done", 7)])
