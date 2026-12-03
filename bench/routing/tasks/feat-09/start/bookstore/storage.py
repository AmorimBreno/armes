import json

from .model import Book, book_from_dict, book_to_dict
from .validate import validate_book


class Library:
    def __init__(self):
        self.books: list[Book] = []
        self.next_id = 1

    def add(self, title: str, author: str) -> Book:
        book = Book(id=self.next_id, title=title, author=author)
        errors = validate_book(book)
        if errors:
            raise ValueError("; ".join(errors))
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
            errors = validate_book(book)
            if errors:
                raise ValueError("; ".join(errors))
            lib.books.append(book)
        return lib
