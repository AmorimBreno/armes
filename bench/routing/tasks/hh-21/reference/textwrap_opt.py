"""Quebra de linha de texto (custo mínimo). Ver README.md."""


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
    n = len(words)
    if n == 0:
        return [""]
    lens = [len(w) for w in words]
    INF = float("inf")
    dp = [INF] * (n + 1)
    nxt = [0] * (n + 1)
    dp[n] = 0
    for i in range(n - 1, -1, -1):
        total = -1
        best = INF
        bj = -1
        j = i
        while j < n:
            total += lens[j] + 1
            if total > width:
                break
            j += 1
            cost = 0 if j == n else (width - total) ** 2
            c = cost + dp[j]
            if c <= best:  # j crescente: empate prefere o maior j
                best = c
                bj = j
        dp[i] = best
        nxt[i] = bj
    lines = []
    i = 0
    while i < n:
        j = nxt[i]
        lines.append(" ".join(words[i:j]))
        i = j
    return lines


def wrap(text, width):
    if not isinstance(width, int) or isinstance(width, bool) or width < 1:
        raise ValueError("width must be an int >= 1")
    out = []
    for para in text.split("\n"):
        out.extend(_wrap_paragraph(para, width))
    return out
