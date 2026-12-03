def _check13(d12: str) -> str:
    s = sum(int(c) * (1 if i % 2 == 0 else 3) for i, c in enumerate(d12))
    return str((10 - s % 10) % 10)


def normalize_isbn(raw: str) -> str:
    if not isinstance(raw, str):
        raise ValueError("isbn must be a string")
    s = raw.replace("-", "").replace(" ", "").upper()
    if len(s) == 10:
        if not s[:9].isdigit() or not (s[9].isdigit() or s[9] == "X"):
            raise ValueError("invalid isbn-10 characters")
        total = sum((10 - i) * (10 if c == "X" else int(c)) for i, c in enumerate(s))
        if total % 11 != 0:
            raise ValueError("invalid isbn-10 checksum")
        base = "978" + s[:9]
        return base + _check13(base)
    if len(s) == 13:
        if not s.isdigit() or s[:3] not in ("978", "979"):
            raise ValueError("invalid isbn-13")
        if _check13(s[:12]) != s[12]:
            raise ValueError("invalid isbn-13 checksum")
        return s
    raise ValueError("invalid isbn length")
