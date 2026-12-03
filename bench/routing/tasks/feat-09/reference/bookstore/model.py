from dataclasses import dataclass
from typing import Optional


@dataclass
class Book:
    id: int
    title: str
    author: str
    isbn: Optional[str] = None


def book_to_dict(book: Book) -> dict:
    return {"id": book.id, "title": book.title, "author": book.author, "isbn": book.isbn}


def book_from_dict(d: dict) -> Book:
    return Book(id=d["id"], title=d["title"], author=d["author"], isbn=d.get("isbn"))
