from .storage import Library


def run(argv: list[str], state: str | None = None) -> tuple[str, str]:
    """Executa um comando. Devolve (saida, estado_serializado)."""
    lib = Library.loads(state) if state else Library()
    cmd, *rest = argv
    if cmd == "add":
        isbn = rest[rest.index("--isbn") + 1] if "--isbn" in rest else None
        book = lib.add(rest[0], rest[1], isbn)
        out = f"added {book.id}"
    elif cmd == "find":
        book = lib.find_by_isbn(rest[rest.index("--isbn") + 1])
        out = f"{book.id}: {book.title} ({book.author})" if book else "not found"
    elif cmd == "list":
        out = "\n".join(f"{b.id}: {b.title} - {b.author}" + (f" [{b.isbn}]" if b.isbn else "") for b in lib.books)
    else:
        raise ValueError(f"unknown command: {cmd}")
    return out, lib.dumps()
