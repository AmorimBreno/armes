import os
import tempfile
import unittest

from etl.pipeline import run

SAMPLE = os.path.join(os.path.dirname(__file__), "..", "data", "sample.jsonl")


class Crash(Exception):
    pass


class CrashAt:
    def __init__(self, n):
        self.n = n
        self.calls = 0

    def at(self, p, i):
        self.calls += 1
        if self.calls == self.n:
            raise Crash()


def read_all(d):
    return {n: open(os.path.join(d, "out", n), encoding="utf-8").read() for n in ("result.jsonl", "rejected.jsonl", "summary.json")}


class ResumeTests(unittest.TestCase):
    def test_every_crash_point(self):
        with tempfile.TemporaryDirectory() as clean:
            run(SAMPLE, clean)
            expected = read_all(clean)
        for n in range(1, 40):
            with tempfile.TemporaryDirectory() as d:
                try:
                    run(SAMPLE, d, CrashAt(n))
                except Crash:
                    pass
                run(SAMPLE, d)
                self.assertEqual(read_all(d), expected, n)

    def test_rerun_is_noop(self):
        with tempfile.TemporaryDirectory() as d:
            a = run(SAMPLE, d)
            before = read_all(d)
            self.assertEqual(run(SAMPLE, d), a)
            self.assertEqual(read_all(d), before)
