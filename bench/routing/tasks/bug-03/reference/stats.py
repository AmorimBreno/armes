def mean(xs):
    if not xs:
        raise ValueError("lista vazia")
    return sum(xs) / len(xs)


def median(xs):
    if not xs:
        raise ValueError("lista vazia")
    s = sorted(xs)
    n = len(s)
    mid = n // 2
    if n % 2:
        return s[mid]
    return (s[mid - 1] + s[mid]) / 2
