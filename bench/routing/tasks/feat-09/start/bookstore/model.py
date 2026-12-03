from dataclasses import dataclass


@dataclass
class Book:
    id: int
    title: str
    author: str


def book_to_dict(book: Book) -> dict:
    return {"id": book.id, "title": book.title, "author": book.author}


def book_from_dict(d: dict) -> Book:
    return Book(id=d["id"], title=d["title"], author=d["author"])
