"""Quebra de linha de texto. Ver README.md."""


def _tokens(paragraph, width):
    out = []
    for w in paragraph.split():
        if len(w) > width:
            out.extend(w[i:i + width] for i in range(0, len(w), width))
        else:
            out.append(w)
    return out


def _wrap_paragraph(paragraph, width):
    words = _tokens(paragraph, width)
    if not words:
        return [""]
    lines = []
    cur = words[0]
    for w in words[1:]:
        if len(cur) + 1 + len(w) <= width:
            cur += " " + w
        else:
            lines.append(cur)
            cur = w
    lines.append(cur)
    return lines


def wrap(text, width):
    if not isinstance(width, int) or isinstance(width, bool) or width < 1:
        raise ValueError("width must be an int >= 1")
    out = []
    for para in text.split("\n"):
        out.extend(_wrap_paragraph(para, width))
    return out
