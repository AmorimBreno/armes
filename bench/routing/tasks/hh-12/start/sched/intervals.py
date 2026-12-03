"""Utilitários de intervalos semiabertos [a, b) de inteiros (minutos)."""


def merge(intervals):
    """Une intervalos que se sobrepõem ou se tocam. Entrada em qualquer ordem."""
    out = []
    for a, b in sorted(intervals):
        if a >= b:
            continue
        if out and a <= out[-1][1]:
            if b > out[-1][1]:
                out[-1] = (out[-1][0], b)
        else:
            out.append((a, b))
    return out


def complement(merged, lo, hi):
    """Complemento de uma lista já unida e ordenada dentro de [lo, hi)."""
    out = []
    cur = lo
    for a, b in merged:
        if b <= lo or a >= hi:
            continue
        if a > cur:
            out.append((cur, min(a, hi)))
        cur = max(cur, b)
    if cur < hi:
        out.append((cur, hi))
    return out
