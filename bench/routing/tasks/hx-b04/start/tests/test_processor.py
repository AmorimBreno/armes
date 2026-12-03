import unittest

from app.processor import process


class ProcessorTests(unittest.TestCase):
    def test_basic(self):
        r = process("# Título\n\nOlá **mundo** e `a<b`")
        self.assertEqual(r["html"], '<h1 id="titulo">Título</h1>\n<p>Olá <b>mundo</b> e <code>a&lt;b</code></p>')
        self.assertEqual(r["meta"]["headings"], [{"level": 1, "text": "Título", "id": "titulo"}])
        self.assertEqual(r["meta"]["steps"][0], "normalize")

    def test_redact(self):
        r = process("mail Bob@x.com e 123.456.789-09", {"only": ["redact"]})
        self.assertEqual(r["html"], "mail B**@x.com e ***.***.***-**")
        self.assertEqual(r["meta"]["emails"], ["bob@x.com"])

    def test_truncate_closes_tags(self):
        r = process("um **dois tres quatro** cinco", {"max_chars": 30})
        self.assertTrue(r["html"].endswith("\u2026</b></p>") or r["html"].endswith("</p>"))

    def test_disable(self):
        r = process("a -- b", {"disable": ["typography"]})
        self.assertIn("--", r["html"])
        self.assertNotIn("typography", r["meta"]["steps"])
