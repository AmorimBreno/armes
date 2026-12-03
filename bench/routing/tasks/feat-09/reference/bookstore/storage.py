import json

from .isbn import normalize_isbn
from .model import Book, book_from_dict, book_to_dict
from .validate import validate_book


class Library:
    def __init__(self):
        self.books: list[Book] = []
        self.next_id = 1

    def find_by_isbn(self, raw: str) -> Book | None:
        norm = normalize_isbn(raw)
        return next((b for b in self.books if b.isbn == norm), None)

    def add(self, title: str, author: str, isbn: str | None = None) -> Book:
        if isbn is not None:
            isbn = normalize_isbn(isbn)
        book = Book(id=self.next_id, title=title, author=author, isbn=isbn)
        errors = validate_book(book)
        if errors:
            raise ValueError("; ".join(errors))
        if isbn is not None and self.find_by_isbn(isbn) is not None:
            raise ValueError(f"duplicate isbn {isbn}")
        self.books.append(book)
        self.next_id += 1
        return book

    def dumps(self) -> str:
        return json.dumps({"next_id": self.next_id, "books": [book_to_dict(b) for b in self.books]})

    @classmethod
    def loads(cls, text: str) -> "Library":
        raw = json.loads(text)
        lib = cls()
        lib.next_id = raw["next_id"]
        for d in raw["books"]:
            book = book_from_dict(d)
            if book.isbn is not None:
                book.isbn = normalize_isbn(book.isbn)
            errors = validate_book(book)
            if errors:
                raise ValueError("; ".join(errors))
            lib.books.append(book)
        return lib
