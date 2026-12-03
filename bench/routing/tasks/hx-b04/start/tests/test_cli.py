import io
import json
import os
import unittest
from contextlib import redirect_stdout

from app.cli import main

HERE = os.path.dirname(__file__)


class CliTests(unittest.TestCase):
    def test_sample(self):
        buf = io.StringIO()
        with redirect_stdout(buf):
            main([os.path.join(HERE, "..", "samples", "a.md")])
        out = buf.getvalue().split("\n")
        meta = json.loads(out[-2])
        self.assertEqual(meta["emails"], ["ana.silva@exemplo.com.br"])
        self.assertEqual(meta["urls"], ["https://x.org", "https://exemplo.com/a--b"])
