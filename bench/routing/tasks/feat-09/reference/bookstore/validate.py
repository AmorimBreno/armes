from .isbn import normalize_isbn
from .model import Book


def validate_book(book: Book) -> list[str]:
    errors = []
    if not isinstance(book.id, int) or book.id < 1:
        errors.append("id must be a positive integer")
    if not book.title or not book.title.strip():
        errors.append("title is required")
    if not book.author or not book.author.strip():
        errors.append("author is required")
    if book.isbn is not None:
        try:
            if normalize_isbn(book.isbn) != book.isbn:
                errors.append("isbn must be stored as normalized isbn-13")
        except ValueError as e:
            errors.append(f"invalid isbn: {e}")
    return errors
