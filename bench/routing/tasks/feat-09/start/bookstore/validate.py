from .model import Book


def validate_book(book: Book) -> list[str]:
    errors = []
    if not isinstance(book.id, int) or book.id < 1:
        errors.append("id must be a positive integer")
    if not book.title or not book.title.strip():
        errors.append("title is required")
    if not book.author or not book.author.strip():
        errors.append("author is required")
    return errors
