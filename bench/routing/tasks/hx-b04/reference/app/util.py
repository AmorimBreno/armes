import re
import unicodedata

DEFAULT_ABBREV = {"TCC": "Trabalho de Conclusão de Curso", "API": "Application Programming Interface"}
_TAG = re.compile(r"(<[^>]+>)")


def slug(text):
    t = unicodedata.normalize("NFKD", text)
    t = "".join(c for c in t if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def outside_tags(text, fn):
    parts = _TAG.split(text)
    for i in range(0, len(parts), 2):
        parts[i] = fn(parts[i])
    return "".join(parts)
