import unittest

from bookstore.cli import run
from bookstore.storage import Library


class LibraryTest(unittest.TestCase):
    def test_add_and_roundtrip(self):
        lib = Library()
        lib.add("Dom Casmurro", "Machado de Assis")
        again = Library.loads(lib.dumps())
        self.assertEqual(again.books, lib.books)

    def test_cli(self):
        out, st = run(["add", "A", "B"])
        out, st = run(["list"], st)
        self.assertEqual(out, "1: A - B")

    def test_isbn(self):
        from bookstore.isbn import normalize_isbn
        self.assertEqual(normalize_isbn("0-306-40615-2"), "9780306406157")


if __name__ == "__main__":
    unittest.main()
