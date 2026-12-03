from .storage import Library


def run(argv: list[str], state: str | None = None) -> tuple[str, str]:
    """Executa um comando. Devolve (saida, estado_serializado)."""
    lib = Library.loads(state) if state else Library()
    cmd, *rest = argv
    if cmd == "add":
        book = lib.add(rest[0], rest[1])
        out = f"added {book.id}"
    elif cmd == "list":
        out = "\n".join(f"{b.id}: {b.title} - {b.author}" for b in lib.books)
    else:
        raise ValueError(f"unknown command: {cmd}")
    return out, lib.dumps()
